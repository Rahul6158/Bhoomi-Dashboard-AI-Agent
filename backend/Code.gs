/**
 * Code.gs
 * Google Apps Script Web App Router (doGet / doPost / google.script.run apiCall).
 */

function doGet(e) {
  var action = e && e.parameter && e.parameter.action;
  if (action === 'health') {
    return jsonSuccess_({
      status: 'ok',
      service: 'Scrutiny Support Management (Google Apps Script)',
      timestamp: new Date().toISOString(),
    });
  }
  var output = HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Dashboard')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');

  var faviconUrl =
    PropertiesService.getScriptProperties().getProperty('APP_FAVICON_URL') ||
    'https://lh3.googleusercontent.com/d/1RknT3ZRoYWjrdReyOYyVrHCqZgR_UHl8';
  var driveMatch = faviconUrl && faviconUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (driveMatch) {
    faviconUrl = 'https://lh3.googleusercontent.com/d/' + driveMatch[1];
  }
  if (faviconUrl && /^https:\/\//i.test(faviconUrl)) {
    try {
      output.setFaviconUrl(faviconUrl.trim());
    } catch (e) {
      // Ignore unsupported favicon format so the app still loads
    }
  }
  return output;
}

function dispatchApiAction_(action, token, payload) {
  action = String(action || '').trim();
  token = String(token || '').trim();
  payload = payload || {};

  if (!action) {
    throw new Error('Missing action.');
  }

  // Public auth actions
  if (action === 'login') {
    return handleLogin_(payload);
  }
  if (action === 'logout') {
    return handleLogout_(token);
  }
  if (action === 'reportLoginFailure') {
    appendAuditLog_(
      { uid: 'ANON', email: payload.email || '', role: 'unknown' },
      'LOGIN_FAILED',
      '',
      '',
      'FAILED',
      payload.reason || 'login_failed'
    );
    return { recorded: true };
  }

  // All other actions require a valid session token from Google Sheets Users RBAC
  var user = requireAuth_(token);

  switch (action) {
    case 'verifySession':
      return { user: user, dropdowns: handleGetDropdownOptions_(user) };
    case 'getDashboardBundle':
      return handleGetDashboardBundle_(user, payload);
    case 'getDropdownOptions':
      return handleGetDropdownOptions_(user);
    case 'getDashboardSummary':
      return handleGetDashboardSummary_(user, payload);
    case 'getChartData':
      return handleGetChartData_(user, payload);
    case 'getEmployeeAnalytics':
      return handleGetEmployeeAnalytics_(user, payload);
    case 'getSLAReport':
      return handleGetSLAReport_(user, payload);
    case 'searchRecords':
    case 'searchTicket':
    case 'getMyRecords':
      return handleSearchRecords_(user, payload);
    case 'getTicketDetails':
      return handleGetRecordDetails_(user, payload);
    case 'createRecord':
      return handleCreateRecord_(user, payload);
    case 'updateRecord':
      return handleUpdateRecord_(user, payload);
    case 'reviewRecord':
      return handleReviewRecord_(user, payload);
    case 'deleteRecord':
      return handleDeleteRecord_(user, payload);
    case 'exportReport':
      return handleExportReport_(user, payload);
    case 'listUsers':
      return handleListUsers_(user);
    case 'createUser':
      return handleCreateUser_(user, payload);
    case 'updateUser':
      return handleUpdateUser_(user, payload);
    case 'deleteUser':
      return handleDeleteUser_(user, payload);
    case 'revokeUserSessions':
      return handleRevokeUserSessions_(user, payload);
    case 'resetUserPassword':
      return handleResetUserPassword_(user, payload);
    case 'assignApplications':
      return handleAssignApplications_(user, payload);
    case 'getAuditLogs':
      return handleGetAuditLogs_(user, payload);
    case 'getEmployees':
      return handleGetEmployees_(user);
    case 'saveEmployee':
      return handleCreateUser_(user, {
        email: payload.email,
        displayName: payload.name,
        role: payload.role || 'scrutiny_officer',
        department: payload.department || 'Scrutiny Support',
        isActive: payload.status !== 'Inactive',
        password: payload.password || 'Welcome@123',
      });
    case 'saveDropdownOption':
      return handleSaveDropdownOption_(user, payload);
    case 'initializeDatabase':
      requirePermission_(user, 'manage_users');
      return initializeDatabase_();
    default:
      throw new Error('Unknown action: ' + action);
  }
}

/**
 * Direct RPC entry point for google.script.run when hosted inside Apps Script HtmlService.
 */
function apiCall(action, token, payload) {
  try {
    var data = dispatchApiAction_(action, token, payload);
    return { success: true, data: data };
  } catch (err) {
    var msg = (err && err.message) ? err.message : String(err);
    var status = msg.indexOf('Session expired') !== -1 || msg.indexOf('Invalid email') !== -1 ? 401 : 400;
    if (msg.indexOf('Permission denied') !== -1 || msg.indexOf('Access denied') !== -1) status = 403;
    return { success: false, message: msg, status: status };
  }
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var body = JSON.parse(raw);
    var data = dispatchApiAction_(body.action, body.token, body.payload);
    return jsonSuccess_(data);
  } catch (err) {
    var msg = (err && err.message) ? err.message : String(err);
    var status = msg.indexOf('Session expired') !== -1 || msg.indexOf('Invalid email') !== -1 ? 401 : 400;
    if (msg.indexOf('Permission denied') !== -1 || msg.indexOf('Access denied') !== -1) status = 403;
    return jsonError_(msg, status);
  }
}

/**
 * Keeps the Apps Script runtime and RECORDS_CACHE_V4 warm.
 * Run setupWarmupTrigger() once in the Apps Script editor to schedule every 5 minutes.
 */
function warmCache() {
  try {
    readAllRecords_();
    return { warmed: true, timestamp: new Date().toISOString() };
  } catch (err) {
    return { warmed: false, error: err && err.message ? err.message : String(err) };
  }
}

/**
 * Idempotently creates a 5-minute time-driven trigger for warmCache().
 */
function setupWarmupTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'warmCache') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('warmCache').timeBased().everyMinutes(5).create();
  warmCache();
  return { scheduled: true, intervalMinutes: 5 };
}

/**
 * Removes any warmCache() time-driven triggers.
 */
function removeWarmupTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  var removed = 0;
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'warmCache') {
      ScriptApp.deleteTrigger(triggers[i]);
      removed++;
    }
  }
  return { removed: removed };
}
