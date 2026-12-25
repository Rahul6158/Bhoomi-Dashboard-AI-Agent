/**
 * Config.gs
 * Central configuration, sheet names, header aliases, RBAC permissions, and JSON response helpers.
 */

var CONFIG = {
  SHEETS: {
    RECORDS: 'Scrutiny_Records',
    USERS: 'Users',
    DROPDOWNS: 'Dropdown_Master',
    AUDIT: 'Audit_Log',
    SLA: 'SLA_Config',
  },
  CACHE_TTL_SECONDS: 600,
  SESSION_TTL_SECONDS: 28800, // 8 hours
  DEFAULT_TIMEZONE: 'Asia/Kolkata',
};

// System columns appended safely if missing from the records sheet
var SYSTEM_RECORD_COLUMNS = [
  'Record ID',
  'Parent Record ID',
  'Activity Type',
  'Created At',
  'Updated At',
  'Created By',
  'Updated By',
];

// Header mapping supporting both Scny-rpt - Sheet1.csv headers (including typos) and clean headers
var RECORD_HEADER_ALIASES = {
  sNo: ['S.No', 'S.No.', 'SNo'],
  fileNo: ['File No.', 'File No'],
  fileSentDate: ['File Sent to Scrutiny Date'],
  fileAssignedConsole: ['File Assigned to Scrutiny Console'],
  startDate: ['Start Date'],
  startTime: ['Start Time'],
  ticketNo: ['Ticket No./Tracker No.', 'Ticket No.', 'Tracker No.'],
  permitType: ['Permit Type'],
  application: ['Application'],
  proposalCategory: ['Proposal Category'],
  supportReason: ['Scruitny Support Reason', 'Scrutiny Support Reason'],
  supportedBy: ['Supported By'],
  fileStatus: ['File Status'],
  endDate: ['End Date'],
  endTime: ['End Time'],
  rawTotalHours: ['Total Hours'],
  remarks: ['Remarks'],
  sla: ['Time Taken (SLA)'],
  resubmissionCount: ['File Rubmission Count', 'File Resubmission Count'],
  assignedTo: ['Assigned to', 'Assigned To'],
  recordId: ['Record ID'],
  parentRecordId: ['Parent Record ID'],
  activityType: ['Activity Type'],
  createdAt: ['Created At'],
  updatedAt: ['Updated At'],
  createdBy: ['Created By'],
  updatedBy: ['Updated By'],
};

var ROLE_PERMISSIONS = {
  super_admin: {
    create_records: true,
    edit_records: true,
    delete_records: true,
    view_assigned_records: true,
    view_all_records: true,
    review_records: true,
    export_records: true,
    manage_users: true,
    view_audit_logs: true,
  },
  administrator: {
    create_records: true,
    edit_records: true,
    delete_records: true,
    view_assigned_records: true,
    view_all_records: true,
    review_records: true,
    export_records: true,
    manage_users: false,
    view_audit_logs: true,
  },
  scrutiny_officer: {
    create_records: true,
    edit_records: true,
    delete_records: false,
    view_assigned_records: true,
    view_all_records: false,
    review_records: false,
    export_records: true,
    manage_users: false,
    view_audit_logs: false,
  },
  reviewer: {
    create_records: false,
    edit_records: false,
    delete_records: false,
    view_assigned_records: true,
    view_all_records: true,
    review_records: false,
    export_records: true,
    manage_users: false,
    view_audit_logs: false,
  },
  read_only: {
    create_records: false,
    edit_records: false,
    delete_records: false,
    view_assigned_records: true,
    view_all_records: true,
    review_records: false,
    export_records: true,
    manage_users: false,
    view_audit_logs: false,
  },
};

var DEFAULT_DROPDOWNS = {
  'Permit Type': ['Building Permission', 'Layout Permission', 'Occupancy Permission'],
  'Application': ['APDPMS2.0', 'APDPMS 1.0'],
  'Proposal Category': [
    'Low rise building Single Building',
    'Low rise building Mutiple Building',
    'Layout Application (< =25 acres)',
    'Group development (>=4000 sqm (net plot area) , <=24 m height)',
    'High Rise Building',
  ],
  'Scrutiny Support Reason': [
    'Scrutiny Passed, Printing Failed',
    'File Not Responding/ Scrutiny Stuck',
    'Scrutiny Failed Details',
    'PDF Editing',
    'Fatal Error during Scrutiny',
  ],
  'File Status': ['Resolved', 'Pending', 'In Progress', 'On Hold'],
};

var SLA_BANDS = [
  { key: 'UNDER_2H', label: 'Less than 2 hours', minHours: 0, maxHours: 2, compliant: true },
  { key: '2_TO_4H', label: '2 to 4 hours', minHours: 2, maxHours: 4, compliant: true },
  { key: '4_TO_8H', label: '4 to 8 hours', minHours: 4, maxHours: 8, compliant: true },
  { key: 'OVER_8H', label: 'More than 8 hours', minHours: 8, maxHours: null, compliant: false },
];

var _cachedSpreadsheet = null;
var _cachedTimeZone = null;

function getSpreadsheet() {
  if (_cachedSpreadsheet) return _cachedSpreadsheet;
  var props = PropertiesService.getScriptProperties();
  var ssId = props.getProperty('SCRUTINY_SPREADSHEET_ID');
  if (ssId) {
    _cachedSpreadsheet = SpreadsheetApp.openById(ssId);
  } else {
    _cachedSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  }
  if (!_cachedSpreadsheet) {
    throw new Error('Spreadsheet not found. Bind this script to your Google Sheet or set SCRUTINY_SPREADSHEET_ID in Script Properties.');
  }
  return _cachedSpreadsheet;
}

function getRecordsSheet_() {
  var ss = getSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  var customName = props.getProperty('SCRUTINY_RECORDS_SHEET');
  if (customName && ss.getSheetByName(customName)) {
    return ss.getSheetByName(customName);
  }
  var sheet = ss.getSheetByName(CONFIG.SHEETS.RECORDS);
  if (sheet) return sheet;
  // Fallback to Sheet1 or first non-system sheet
  var sheet1 = ss.getSheetByName('Sheet1');
  if (sheet1) return sheet1;
  return ss.getSheets()[0];
}

function getSpreadsheetTimeZone_() {
  if (_cachedTimeZone) return _cachedTimeZone;
  try {
    _cachedTimeZone = getSpreadsheet().getSpreadsheetTimeZone() || CONFIG.DEFAULT_TIMEZONE;
  } catch (e) {
    _cachedTimeZone = CONFIG.DEFAULT_TIMEZONE;
  }
  return _cachedTimeZone;
}

function normalizePermitType_(val) {
  var s = String(val || '').trim();
  if (!s) return '';
  var lower = s.toLowerCase();
  if (lower === 'bp' || lower === 'building' || lower === 'building permission' || lower === 'building permit') {
    return 'Building Permission';
  }
  if (lower === 'lp' || lower === 'layout' || lower === 'layout permission' || lower === 'layout approval') {
    return 'Layout Permission';
  }
  if (lower === 'oc' || lower === 'occupancy' || lower === 'occupancy permission' || lower === 'occupancy certificate') {
    return 'Occupancy Permission';
  }
  return s;
}

function normalizeRole_(role) {
  var r = String(role || '').trim().toLowerCase();
  if (r === 'admin' || r === 'super admin' || r === 'super_admin') return 'super_admin';
  if (r === 'owner' || r === 'administrator') return 'administrator';
  if (
    r === 'team' ||
    r === 'user' ||
    r === 'support engineer' ||
    r === 'support_engineer' ||
    r === 'it support' ||
    r === 'scrutiny officer' ||
    r === 'scrutiny_officer'
  ) {
    return 'scrutiny_officer';
  }
  if (r === 'reviewer' || r === 'viewer' || r === 'read only' || r === 'read_only') return 'reviewer';
  return 'reviewer';
}

function getPermissionsForRole_(role) {
  var norm = normalizeRole_(role);
  return ROLE_PERMISSIONS[norm] || ROLE_PERMISSIONS.read_only;
}

function jsonSuccess_(data) {
  return ContentService.createTextOutput(JSON.stringify({ success: true, data: data }))
    .setMimeType(ContentService.MimeType.JSON);
}

function jsonError_(message, status) {
  return ContentService.createTextOutput(JSON.stringify({
    success: false,
    message: String(message || 'Unknown error'),
    status: status || 400,
  })).setMimeType(ContentService.MimeType.JSON);
}

function formatDateOnly_(val, tz) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz || getSpreadsheetTimeZone_(), 'yyyy-MM-dd');
  }
  var s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  var parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, tz || getSpreadsheetTimeZone_(), 'yyyy-MM-dd');
  }
  return s;
}

function formatTimeOnly_(val, tz) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, tz || getSpreadsheetTimeZone_(), 'HH:mm');
  }
  var s = String(val).trim();
  // Convert "9:20 AM" / "2:05 PM" -> "09:20" / "14:05"
  var m = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (m) {
    var hh = parseInt(m[1], 10);
    var mm = m[2];
    var ap = m[3].toUpperCase();
    if (ap === 'PM' && hh < 12) hh += 12;
    if (ap === 'AM' && hh === 12) hh = 0;
    return (hh < 10 ? '0' : '') + hh + ':' + mm;
  }
  if (/^\d{1,2}:\d{2}/.test(s)) {
    var parts = s.split(':');
    return (parts[0].length === 1 ? '0' + parts[0] : parts[0]) + ':' + parts[1].slice(0, 2);
  }
  return s;
}
