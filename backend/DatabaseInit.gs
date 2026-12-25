/**
 * DatabaseInit.gs
 * Idempotent spreadsheet inspection & safe initialization.
 * Run setupSystemWithFirstAdmin() once from the Apps Script editor.
 */

var USERS_HEADERS = [
  'UID',
  'Email',
  'Display Name',
  'Role',
  'Department',
  'Assigned Unit',
  'Assigned Application IDs',
  'Is Active',
  'Password Hash',
  'Password Salt',
  'Created At',
  'Updated At',
  'Last Login At',
];

var DROPDOWN_HEADERS = ['Category', 'Value', 'Sort Order', 'Active'];

var AUDIT_HEADERS = [
  'Log ID',
  'Timestamp',
  'User UID',
  'User Email',
  'User Role',
  'Action',
  'Application ID',
  'Record ID',
  'Result',
  'Reason',
];

var SLA_HEADERS = ['Band Key', 'Label', 'Min Hours', 'Max Hours', 'Compliant'];

function ensureSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function initializeDatabase_() {
  var ss = getSpreadsheet();
  var recSheet = getRecordsSheet_();

  // 1. Ensure system columns exist on Records sheet without touching existing 20 columns
  var lastCol = Math.max(recSheet.getLastColumn(), 1);
  var existingHeaders = recSheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });
  var existingLower = existingHeaders.map(function (h) { return h.toLowerCase(); });

  var missingCols = SYSTEM_RECORD_COLUMNS.filter(function (col) {
    return existingLower.indexOf(col.toLowerCase()) === -1;
  });

  if (missingCols.length > 0) {
    recSheet.getRange(1, lastCol + 1, 1, missingCols.length).setValues([missingCols]);
    recSheet.getRange(1, lastCol + 1, 1, missingCols.length).setFontWeight('bold');
  }

  // Backfill Record IDs for historical rows if missing
  var allCols = recSheet.getLastColumn();
  var updatedHeaders = recSheet.getRange(1, 1, 1, allCols).getValues()[0].map(function (h) {
    return String(h || '').trim().toLowerCase();
  });
  var recIdColIdx = updatedHeaders.indexOf('record id');
  var lastRow = recSheet.getLastRow();
  if (recIdColIdx !== -1 && lastRow > 1) {
    var idRange = recSheet.getRange(2, recIdColIdx + 1, lastRow - 1, 1);
    var idVals = idRange.getValues();
    var changed = false;
    for (var i = 0; i < idVals.length; i++) {
      if (!String(idVals[i][0] || '').trim()) {
        idVals[i][0] = 'SCR-' + (100000 + i + 1);
        changed = true;
      }
    }
    if (changed) {
      idRange.setValues(idVals);
    }
  }

  // 2. Ensure RBAC Users sheet
  ensureSheet_(ss, CONFIG.SHEETS.USERS, USERS_HEADERS);

  // 3. Ensure Dropdown_Master sheet and seed defaults if empty
  var ddSheet = ensureSheet_(ss, CONFIG.SHEETS.DROPDOWNS, DROPDOWN_HEADERS);
  if (ddSheet.getLastRow() <= 1) {
    var ddRows = [];
    Object.keys(DEFAULT_DROPDOWNS).forEach(function (cat) {
      DEFAULT_DROPDOWNS[cat].forEach(function (val, idx) {
        ddRows.push([cat, val, idx + 1, true]);
      });
    });
    if (ddRows.length > 0) {
      ddSheet.getRange(2, 1, ddRows.length, 4).setValues(ddRows);
    }
  }

  // 4. Ensure Audit_Log sheet
  ensureSheet_(ss, CONFIG.SHEETS.AUDIT, AUDIT_HEADERS);

  // 5. Ensure SLA_Config sheet
  var slaSheet = ensureSheet_(ss, CONFIG.SHEETS.SLA, SLA_HEADERS);
  if (slaSheet.getLastRow() <= 1) {
    var slaRows = SLA_BANDS.map(function (b) {
      return [b.key, b.label, b.minHours, b.maxHours === null ? '' : b.maxHours, b.compliant];
    });
    slaSheet.getRange(2, 1, slaRows.length, 5).setValues(slaRows);
  }

  invalidateRecordsCache_();
  return {
    spreadsheetName: ss.getName(),
    recordsSheet: recSheet.getName(),
    totalRows: Math.max(0, recSheet.getLastRow() - 1),
  };
}

/**
 * Run this once manually from the Apps Script Editor!
 * Creates all required sheets/columns and registers the active Google user (or fallback) as Super Admin.
 */
function setupSystemWithFirstAdmin() {
  var result = initializeDatabase_();
  var activeEmail = '';
  try {
    activeEmail = Session.getActiveUser().getEmail();
  } catch (e) {
    activeEmail = '';
  }
  var adminEmail = activeEmail || 'admin@apdpms.gov.in';
  var defaultPassword = 'Admin@12345';

  var users = readAllUsers_();
  var exists = users.some(function (u) {
    return u.email.toLowerCase() === adminEmail.toLowerCase();
  });

  if (!exists) {
    createUserInternal_({
      email: adminEmail,
      password: defaultPassword,
      displayName: adminEmail.split('@')[0],
      role: 'super_admin',
      department: 'APDPMS',
      assignedUnit: 'Admin',
      assignedApplicationIds: [],
      isActive: true,
    });
    Logger.log('Created initial Super Admin: ' + adminEmail + ' with temporary password: ' + defaultPassword);
  } else {
    Logger.log('Super Admin already exists: ' + adminEmail);
  }

  Logger.log('Setup complete: ' + JSON.stringify(result));
  return result;
}

/**
 * Replaces all rows in the Users sheet with only the 4 standard role accounts:
 * Admin, Owner, SupportEngineer, and Reviewer.
 * Run this once from the Apps Script Editor after deploying.
 */
function resetToFourDefaultUsers() {
  initializeDatabase_();
  var sheet = getUsersSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.deleteRows(2, lastRow - 1);
  }

  var accounts = [
    {
      displayName: 'Admin',
      email: 'admin@gmail.com',
      password: 'Admin@12#',
      role: 'super_admin',
      assignedUnit: 'Admin',
    },
    {
      displayName: 'Owner',
      email: 'owner@gmail.com',
      password: 'Owner@12#',
      role: 'administrator',
      assignedUnit: 'Owner',
    },
    {
      displayName: 'SupportEngineer',
      email: 'supportengineer@gmail.com',
      password: 'Support@12#',
      role: 'scrutiny_officer',
      assignedUnit: 'Support Engineer',
    },
    {
      displayName: 'Reviewer',
      email: 'reviewer@gmail.com',
      password: 'Reviewer@12#',
      role: 'reviewer',
      assignedUnit: 'Reviewer',
    },
  ];

  for (var i = 0; i < accounts.length; i++) {
    var acc = accounts[i];
    createUserInternal_({
      email: acc.email,
      password: acc.password,
      displayName: acc.displayName,
      role: acc.role,
      department: 'APDPMS',
      assignedUnit: acc.assignedUnit,
      assignedApplicationIds: [],
      isActive: true,
    });
    Logger.log('Seeded user: ' + acc.displayName + ' (' + acc.email + ') / ' + acc.password);
  }

  return { seeded: accounts.length };
}

/**
 * Replaces all rows in the Users sheet with the exact team roster:
 * - Admins: Sandhya, Saran, Rahul
 * - Support Engineers: Akhila, Diksha, Gayatri, Lavanya, Prachi, Riya, Rucha, Sebi, Yogesh
 * - Reviewer: Tom Hacks
 * Pattern: <name>@gmail.com / <Name>@12#
 * Run this once from the Apps Script Editor after deploying.
 */
function resetTeamUsers() {
  initializeDatabase_();
  var sheet = getUsersSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.deleteRows(2, lastRow - 1);
  }

  var accounts = [
    // Admins
    { displayName: 'Sandhya', email: 'sandhya@gmail.com', password: 'Sandhya@12#', role: 'super_admin', assignedUnit: 'Admin' },
    { displayName: 'Saran', email: 'saran@gmail.com', password: 'Saran@12#', role: 'super_admin', assignedUnit: 'Admin' },
    { displayName: 'Rahul', email: 'rahul@gmail.com', password: 'Rahul@12#', role: 'super_admin', assignedUnit: 'Admin' },
    // Support Engineers
    { displayName: 'Akhila', email: 'akhila@gmail.com', password: 'Akhila@12#', role: 'scrutiny_officer', assignedUnit: 'Support Engineer' },
    { displayName: 'Diksha', email: 'diksha@gmail.com', password: 'Diksha@12#', role: 'scrutiny_officer', assignedUnit: 'Support Engineer' },
    { displayName: 'Gayatri', email: 'gayatri@gmail.com', password: 'Gayatri@12#', role: 'scrutiny_officer', assignedUnit: 'Support Engineer' },
    { displayName: 'Lavanya', email: 'lavanya@gmail.com', password: 'Lavanya@12#', role: 'scrutiny_officer', assignedUnit: 'Support Engineer' },
    { displayName: 'Prachi', email: 'prachi@gmail.com', password: 'Prachi@12#', role: 'scrutiny_officer', assignedUnit: 'Support Engineer' },
    { displayName: 'Riya', email: 'riya@gmail.com', password: 'Riya@12#', role: 'scrutiny_officer', assignedUnit: 'Support Engineer' },
    { displayName: 'Rucha', email: 'rucha@gmail.com', password: 'Rucha@12#', role: 'scrutiny_officer', assignedUnit: 'Support Engineer' },
    { displayName: 'Sebi', email: 'sebi@gmail.com', password: 'Sebi@12#', role: 'scrutiny_officer', assignedUnit: 'Support Engineer' },
    { displayName: 'Yogesh', email: 'yogesh@gmail.com', password: 'Yogesh@12#', role: 'scrutiny_officer', assignedUnit: 'Support Engineer' },
    // Reviewer
    { displayName: 'Tom Hacks', email: 'tomhacks@gmail.com', password: 'TomHacks@12#', role: 'reviewer', assignedUnit: 'Reviewer' },
  ];

  for (var i = 0; i < accounts.length; i++) {
    var acc = accounts[i];
    createUserInternal_({
      email: acc.email,
      password: acc.password,
      displayName: acc.displayName,
      role: acc.role,
      department: 'APDPMS',
      assignedUnit: acc.assignedUnit,
      assignedApplicationIds: [],
      isActive: true,
    });
    Logger.log('Seeded user: ' + acc.displayName + ' (' + acc.email + ') / ' + acc.password);
  }

  return { seeded: accounts.length };
}
