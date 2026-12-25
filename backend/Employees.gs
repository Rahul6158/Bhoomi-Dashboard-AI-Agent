/**
 * Employees.gs
 * Dropdown_Master & Employees directory helpers.
 */

var DROPDOWNS_CACHE_KEY = 'DROPDOWNS_CACHE_V1';
var _memoizedDropdowns = null;

function invalidateDropdownsCache_() {
  _memoizedDropdowns = null;
  try {
    CacheService.getScriptCache().remove(DROPDOWNS_CACHE_KEY);
  } catch (e) {}
}

function readDropdownMasterCached_() {
  if (_memoizedDropdowns) return _memoizedDropdowns;
  try {
    var cached = CacheService.getScriptCache().get(DROPDOWNS_CACHE_KEY);
    if (cached) {
      _memoizedDropdowns = JSON.parse(cached);
      return _memoizedDropdowns;
    }
  } catch (e) {}

  var ss = getSpreadsheet();
  var ddSheet = ensureSheet_(ss, CONFIG.SHEETS.DROPDOWNS, DROPDOWN_HEADERS);
  var lastRow = ddSheet.getLastRow();

  var options = {};
  var allItems = {};

  Object.keys(DEFAULT_DROPDOWNS).forEach(function (cat) {
    options[cat] = DEFAULT_DROPDOWNS[cat].slice();
    allItems[cat] = [];
  });

  if (lastRow > 1) {
    var values = ddSheet.getRange(2, 1, lastRow - 1, 4).getValues();
    var temp = {};
    values.forEach(function (row) {
      var cat = String(row[0] || '').trim();
      var val = String(row[1] || '').trim();
      var sortOrder = Number(row[2]) || 999;
      var active = row[3] === true || String(row[3]).trim().toLowerCase() === 'true';
      if (!cat || !val) return;
      if (!temp[cat]) temp[cat] = [];
      temp[cat].push({ category: cat, value: val, sortOrder: sortOrder, active: active });
    });

    Object.keys(temp).forEach(function (cat) {
      temp[cat].sort(function (a, b) { return a.sortOrder - b.sortOrder; });
      allItems[cat] = temp[cat];
      var vals = temp[cat].filter(function (x) { return x.active; }).map(function (x) { return x.value; });
      if (cat === 'Permit Type') {
        var seenPermit = {};
        vals = vals
          .map(function (v) { return normalizePermitType_(v); })
          .filter(function (v) {
            if (!v || seenPermit[v]) return false;
            seenPermit[v] = true;
            return true;
          });
      }
      options[cat] = vals;
    });
  }

  _memoizedDropdowns = { options: options, allItems: allItems };
  try {
    CacheService.getScriptCache().put(DROPDOWNS_CACHE_KEY, JSON.stringify(_memoizedDropdowns), CONFIG.CACHE_TTL_SECONDS);
  } catch (e) {}
  return _memoizedDropdowns;
}

function handleGetDropdownOptions_(user) {
  var ddData = readDropdownMasterCached_();

  var users = readAllUsers_();
  var employees = users
    .filter(function (u) {
      return u.isActive && u.role !== 'super_admin' && u.role !== 'reviewer' && u.role !== 'read_only';
    })
    .map(function (u) {
      return {
        employeeId: u.uid,
        name: u.displayName,
        email: u.email,
        role: u.role,
        department: u.department,
        assignedUnit: u.assignedUnit,
        status: u.isActive ? 'Active' : 'Inactive',
      };
    });

  return {
    options: ddData.options,
    allItems: user && user.permissions && user.permissions.manage_users ? ddData.allItems : undefined,
    employees: employees,
    slaBands: SLA_BANDS,
  };
}

function handleGetEmployees_(user) {
  requirePermission_(user, 'view_assigned_records');
  return readAllUsers_().map(function (u) {
    return {
      employeeId: u.uid,
      name: u.displayName,
      email: u.email,
      role: u.role,
      department: u.department,
      assignedUnit: u.assignedUnit,
      status: u.isActive ? 'Active' : 'Inactive',
    };
  });
}

function handleSaveDropdownOption_(user, payload) {
  requirePermission_(user, 'manage_users');
  var category = String((payload && payload.category) || '').trim();
  var value = String((payload && payload.value) || '').trim();
  if (!category || !value) throw new Error('Category and value are required.');

  var ss = getSpreadsheet();
  var sheet = ensureSheet_(ss, CONFIG.SHEETS.DROPDOWNS, DROPDOWN_HEADERS);
  sheet.appendRow([
    category,
    value,
    Number(payload.sortOrder) || 10,
    payload.active !== false,
  ]);
  invalidateDropdownsCache_();
  appendAuditLog_(user, 'SAVE_DROPDOWN', '', '', 'SUCCESS', category + ': ' + value);
  return { category: category, value: value };
}
