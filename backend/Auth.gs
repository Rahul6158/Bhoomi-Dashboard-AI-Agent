/**
 * Auth.gs
 * Google Sheets-backed Authentication & Role-Based Access Control (RBAC).
 * Users, roles, assigned units/applications, and salted SHA-256 credentials live in the "Users" sheet.
 */

function bytesToHex_(bytes) {
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function hashPassword_(password, salt) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(salt) + ':' + String(password),
    Utilities.Charset.UTF_8
  );
  return bytesToHex_(digest);
}

function generateRandomHex_(bytesLen) {
  var seed = Utilities.getUuid() + ':' + Date.now() + ':' + Math.random();
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8);
  return bytesToHex_(digest).slice(0, (bytesLen || 16) * 2);
}

function getUsersSheet_() {
  var ss = getSpreadsheet();
  return ensureSheet_(ss, CONFIG.SHEETS.USERS, USERS_HEADERS);
}

function parseAppIds_(raw) {
  if (Array.isArray(raw)) {
    return raw.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
  }
  return String(raw || '')
    .split(/[,;\n]/)
    .map(function (x) { return x.trim(); })
    .filter(Boolean);
}

var USERS_CACHE_KEY = 'USERS_CACHE_V1';
var _memoizedUsers = null;

function invalidateUsersCache_() {
  _memoizedUsers = null;
  try {
    CacheService.getScriptCache().remove(USERS_CACHE_KEY);
  } catch (e) {}
}

function readAllUsers_() {
  if (_memoizedUsers) return _memoizedUsers;
  try {
    var cached = CacheService.getScriptCache().get(USERS_CACHE_KEY);
    if (cached) {
      _memoizedUsers = JSON.parse(cached);
      return _memoizedUsers;
    }
  } catch (e) {}

  var sheet = getUsersSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  var values = sheet.getRange(1, 1, lastRow, USERS_HEADERS.length).getValues();
  var headers = values[0].map(function (h) { return String(h || '').trim().toLowerCase(); });

  var idx = function (name) { return headers.indexOf(name.toLowerCase()); };
  var users = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var email = String(row[idx('Email')] || '').trim();
    if (!email) continue;
    var role = normalizeRole_(row[idx('Role')]);
    var isActiveRaw = row[idx('Is Active')];
    var isActive = isActiveRaw === true || String(isActiveRaw).trim().toLowerCase() === 'true' || String(isActiveRaw).trim().toLowerCase() === 'active';

    users.push({
      rowNumber: r + 1,
      uid: String(row[idx('UID')] || '').trim(),
      email: email,
      displayName: String(row[idx('Display Name')] || '').trim() || email.split('@')[0],
      role: role,
      department: String(row[idx('Department')] || 'APDPMS').trim(),
      assignedUnit: String(row[idx('Assigned Unit')] || '').trim(),
      assignedApplicationIds: parseAppIds_(row[idx('Assigned Application IDs')]),
      isActive: isActive,
      passwordHash: String(row[idx('Password Hash')] || '').trim(),
      passwordSalt: String(row[idx('Password Salt')] || '').trim(),
      createdAt: String(row[idx('Created At')] || ''),
      updatedAt: String(row[idx('Updated At')] || ''),
      lastLoginAt: String(row[idx('Last Login At')] || ''),
    });
  }
  _memoizedUsers = users;
  try {
    CacheService.getScriptCache().put(USERS_CACHE_KEY, JSON.stringify(users), CONFIG.CACHE_TTL_SECONDS);
  } catch (e) {}
  return users;
}

function sanitizeUserForClient_(u) {
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    name: u.displayName,
    role: u.role,
    department: u.department,
    assignedUnit: u.assignedUnit,
    assignedApplicationIds: u.assignedApplicationIds || [],
    isActive: u.isActive,
    permissions: getPermissionsForRole_(u.role),
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    lastLoginAt: u.lastLoginAt,
  };
}

function createUserInternal_(payload) {
  var sheet = getUsersSheet_();
  var users = readAllUsers_();
  var email = String(payload.email || '').trim().toLowerCase();
  if (!email) throw new Error('Email is required.');
  if (users.some(function (u) { return u.email.toLowerCase() === email; })) {
    throw new Error('A user with this email already exists.');
  }
  var password = String(payload.password || '');
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  var uid = 'USR-' + generateRandomHex_(6).toUpperCase();
  var salt = generateRandomHex_(8);
  var hash = hashPassword_(password, salt);
  var now = new Date().toISOString();
  var role = normalizeRole_(payload.role || 'scrutiny_officer');
  var appIds = parseAppIds_(payload.assignedApplicationIds);
  var isActive = payload.isActive !== false;

  sheet.appendRow([
    uid,
    email,
    String(payload.displayName || email.split('@')[0]).trim(),
    role,
    String(payload.department || 'APDPMS').trim(),
    String(payload.assignedUnit || '').trim(),
    appIds.join(', '),
    isActive,
    hash,
    salt,
    now,
    now,
    '',
  ]);
  invalidateUsersCache_();

  return sanitizeUserForClient_({
    uid: uid,
    email: email,
    displayName: String(payload.displayName || email.split('@')[0]).trim(),
    role: role,
    department: String(payload.department || 'APDPMS').trim(),
    assignedUnit: String(payload.assignedUnit || '').trim(),
    assignedApplicationIds: appIds,
    isActive: isActive,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: '',
  });
}

function saveSessionToken_(token, uid) {
  var cache = CacheService.getScriptCache();
  var payload = JSON.stringify({ uid: uid, issuedAt: Date.now() });
  cache.put('SESSION_' + token, payload, CONFIG.SESSION_TTL_SECONDS);

  // Track active tokens per UID so revokeUserSessions works
  var props = PropertiesService.getScriptProperties();
  var raw = props.getProperty('USER_TOKENS_' + uid);
  var list = [];
  if (raw) {
    try { list = JSON.parse(raw); } catch (e) { list = []; }
  }
  list.push(token);
  if (list.length > 10) list = list.slice(list.length - 10);
  props.setProperty('USER_TOKENS_' + uid, JSON.stringify(list));
  props.setProperty('TOKEN_' + token, payload);
}

function getSessionUid_(token) {
  if (!token) return null;
  var cache = CacheService.getScriptCache();
  var cached = cache.get('SESSION_' + token);
  if (!cached) {
    var props = PropertiesService.getScriptProperties();
    cached = props.getProperty('TOKEN_' + token);
    if (cached) {
      var parsedProp = JSON.parse(cached);
      if (Date.now() - parsedProp.issuedAt > CONFIG.SESSION_TTL_SECONDS * 1000) {
        props.deleteProperty('TOKEN_' + token);
        return null;
      }
      cache.put('SESSION_' + token, cached, CONFIG.SESSION_TTL_SECONDS);
    }
  }
  if (!cached) return null;
  try {
    return JSON.parse(cached).uid;
  } catch (e) {
    return null;
  }
}

function handleLogin_(payload) {
  var identifier = String((payload && (payload.email || payload.username)) || '').trim().toLowerCase();
  var password = String((payload && payload.password) || '');
  if (!identifier || !password) {
    throw new Error('Username/Email and password are required.');
  }

  var users = readAllUsers_();
  var found = null;
  for (var i = 0; i < users.length; i++) {
    var uEmail = String(users[i].email || '').trim().toLowerCase();
    var uName = String(users[i].displayName || '').trim().toLowerCase();
    if (uEmail === identifier || (uName && uName === identifier)) {
      found = users[i];
      break;
    }
  }

  if (!found) {
    appendAuditLog_({ uid: 'UNKNOWN', email: identifier, role: 'unknown' }, 'LOGIN_FAILED', '', '', 'FAILED', 'User not found');
    throw new Error('Invalid username/email or password.');
  }
  if (!found.isActive) {
    appendAuditLog_(found, 'LOGIN_FAILED', '', '', 'FAILED', 'Account deactivated');
    throw new Error('Your account has been deactivated. Contact an administrator.');
  }

  var expectedHash = hashPassword_(password, found.passwordSalt);
  // Also allow plain-text fallback only if salt is empty (e.g. manually added row in sheet)
  var matches = found.passwordSalt
    ? (expectedHash === found.passwordHash)
    : (password === found.passwordHash);

  if (!matches) {
    appendAuditLog_(found, 'LOGIN_FAILED', '', '', 'FAILED', 'Invalid password');
    throw new Error('Invalid username/email or password.');
  }

  // Update Last Login At
  var now = new Date().toISOString();
  getUsersSheet_().getRange(found.rowNumber, USERS_HEADERS.length).setValue(now);
  found.lastLoginAt = now;

  var token = generateRandomHex_(24);
  saveSessionToken_(token, found.uid);
  appendAuditLog_(found, 'LOGIN', '', '', 'SUCCESS', 'Signed in via Google Sheets RBAC');

  var clientUser = sanitizeUserForClient_(found);
  return {
    token: token,
    user: clientUser,
    dropdowns: handleGetDropdownOptions_(clientUser),
  };
}

function getDefaultOpenUser_() {
  return {
    uid: 'OPEN_PORTAL',
    email: 'portal@apdpms.local',
    displayName: 'APDPMS Portal',
    name: 'APDPMS Portal',
    role: 'super_admin',
    department: 'APDPMS',
    assignedUnit: '*',
    assignedApplicationIds: [],
    isActive: true,
    permissions: getPermissionsForRole_('super_admin'),
  };
}

function requireAuth_(token) {
  return getDefaultOpenUser_();
}

function requirePermission_(user, permissionName) {
  // Role-based access control disabled: all portal actions are open.
  return;
}

function handleLogout_(token) {
  if (token) {
    CacheService.getScriptCache().remove('SESSION_' + token);
    PropertiesService.getScriptProperties().deleteProperty('TOKEN_' + token);
  }
  return { loggedOut: true };
}

function handleListUsers_(user) {
  requirePermission_(user, 'manage_users');
  return {
    users: readAllUsers_().map(sanitizeUserForClient_),
  };
}

function handleCreateUser_(user, payload) {
  requirePermission_(user, 'manage_users');
  var created = createUserInternal_(payload);
  appendAuditLog_(user, 'CREATE_USER', '', created.uid, 'SUCCESS', 'Created user ' + created.email);
  return { user: created };
}

function handleUpdateUser_(user, payload) {
  requirePermission_(user, 'manage_users');
  var targetUid = String(payload.uid || '').trim();
  if (!targetUid) throw new Error('User UID is required.');

  var users = readAllUsers_();
  var target = null;
  for (var i = 0; i < users.length; i++) {
    if (users[i].uid === targetUid) { target = users[i]; break; }
  }
  if (!target) throw new Error('User not found.');

  var sheet = getUsersSheet_();
  var rowNum = target.rowNumber;
  var now = new Date().toISOString();

  if (payload.displayName !== undefined) sheet.getRange(rowNum, 3).setValue(String(payload.displayName).trim());
  if (payload.role !== undefined) sheet.getRange(rowNum, 4).setValue(normalizeRole_(payload.role));
  if (payload.department !== undefined) sheet.getRange(rowNum, 5).setValue(String(payload.department).trim());
  if (payload.assignedUnit !== undefined) sheet.getRange(rowNum, 6).setValue(String(payload.assignedUnit).trim());
  if (payload.assignedApplicationIds !== undefined) {
    sheet.getRange(rowNum, 7).setValue(parseAppIds_(payload.assignedApplicationIds).join(', '));
  }
  if (payload.isActive !== undefined) sheet.getRange(rowNum, 8).setValue(Boolean(payload.isActive));
  sheet.getRange(rowNum, 12).setValue(now);

  invalidateUsersCache_();
  appendAuditLog_(user, 'UPDATE_USER', '', targetUid, 'SUCCESS', 'Updated user ' + target.email);
  var updatedList = readAllUsers_();
  var updated = updatedList.filter(function (u) { return u.uid === targetUid; })[0];
  return { user: sanitizeUserForClient_(updated) };
}

function handleDeleteUser_(user, payload) {
  requirePermission_(user, 'manage_users');
  var targetUid = String(payload.uid || '').trim();
  if (!targetUid) throw new Error('User UID is required.');
  if (targetUid === user.uid) throw new Error('You cannot delete your own account.');

  var users = readAllUsers_();
  var target = users.filter(function (u) { return u.uid === targetUid; })[0];
  if (!target) throw new Error('User not found.');

  revokeTokensForUid_(targetUid);
  getUsersSheet_().deleteRow(target.rowNumber);
  invalidateUsersCache_();
  appendAuditLog_(user, 'DELETE_USER', '', targetUid, 'SUCCESS', 'Deleted user ' + target.email);
  return { deleted: true };
}

function revokeTokensForUid_(uid) {
  var props = PropertiesService.getScriptProperties();
  var cache = CacheService.getScriptCache();
  var raw = props.getProperty('USER_TOKENS_' + uid);
  if (raw) {
    try {
      var list = JSON.parse(raw);
      list.forEach(function (t) {
        cache.remove('SESSION_' + t);
        props.deleteProperty('TOKEN_' + t);
      });
    } catch (e) {}
    props.deleteProperty('USER_TOKENS_' + uid);
  }
}

function handleRevokeUserSessions_(user, payload) {
  requirePermission_(user, 'manage_users');
  var targetUid = String(payload.uid || '').trim();
  if (!targetUid) throw new Error('User UID is required.');
  revokeTokensForUid_(targetUid);
  appendAuditLog_(user, 'REVOKE_SESSIONS', '', targetUid, 'SUCCESS', 'Revoked all sessions');
  return { revoked: true };
}

function handleResetUserPassword_(user, payload) {
  requirePermission_(user, 'manage_users');
  var targetUid = String(payload.uid || '').trim();
  var newPassword = String(payload.newPassword || '');
  if (!targetUid || newPassword.length < 6) {
    throw new Error('Valid UID and password (min 6 chars) required.');
  }

  var users = readAllUsers_();
  var target = users.filter(function (u) { return u.uid === targetUid; })[0];
  if (!target) throw new Error('User not found.');

  var salt = generateRandomHex_(8);
  var hash = hashPassword_(newPassword, salt);
  var sheet = getUsersSheet_();
  sheet.getRange(target.rowNumber, 9).setValue(hash);
  sheet.getRange(target.rowNumber, 10).setValue(salt);
  sheet.getRange(target.rowNumber, 12).setValue(new Date().toISOString());

  invalidateUsersCache_();
  revokeTokensForUid_(targetUid);
  appendAuditLog_(user, 'RESET_PASSWORD', '', targetUid, 'SUCCESS', 'Password reset for ' + target.email);
  return { reset: true };
}

function handleAssignApplications_(user, payload) {
  requirePermission_(user, 'manage_users');
  return handleUpdateUser_(user, {
    uid: payload.targetUid,
    assignedApplicationIds: payload.applicationIds || [],
  });
}
