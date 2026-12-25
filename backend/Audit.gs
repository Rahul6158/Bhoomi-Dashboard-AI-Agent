/**
 * Audit.gs
 * Audit_Log recording and retrieval.
 */

function appendAuditLog_(user, action, applicationId, recordId, result, reason) {
  try {
    var ss = getSpreadsheet();
    var sheet = ensureSheet_(ss, CONFIG.SHEETS.AUDIT, AUDIT_HEADERS);
    var logId = 'LOG-' + Date.now() + '-' + Math.floor(100 + Math.random() * 900);
    var now = new Date().toISOString();
    sheet.appendRow([
      logId,
      now,
      (user && user.uid) || '',
      (user && user.email) || '',
      (user && user.role) || '',
      String(action || ''),
      String(applicationId || ''),
      String(recordId || ''),
      String(result || 'SUCCESS'),
      String(reason || ''),
    ]);
  } catch (e) {
    // Non-fatal: do not block main operation if audit append fails
  }
}

function handleGetAuditLogs_(user, payload) {
  requirePermission_(user, 'view_audit_logs');
  var limit = Math.min(Number((payload && payload.limit) || 100), 500);
  var actionFilter = String((payload && payload.action) || '').trim().toLowerCase();

  var ss = getSpreadsheet();
  var sheet = ensureSheet_(ss, CONFIG.SHEETS.AUDIT, AUDIT_HEADERS);
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return { logs: [] };

  var values = sheet.getRange(2, 1, lastRow - 1, AUDIT_HEADERS.length).getValues();
  var logs = [];
  for (var i = values.length - 1; i >= 0; i--) {
    var row = values[i];
    var act = String(row[5] || '');
    if (actionFilter && act.toLowerCase() !== actionFilter) continue;
    logs.push({
      id: String(row[0] || ''),
      timestampIso: String(row[1] || ''),
      timestamp: String(row[1] || ''),
      userUid: String(row[2] || ''),
      userEmail: String(row[3] || ''),
      userRole: String(row[4] || ''),
      action: act,
      applicationId: String(row[6] || ''),
      recordId: String(row[7] || ''),
      result: String(row[8] || 'SUCCESS'),
      reason: String(row[9] || ''),
    });
    if (logs.length >= limit) break;
  }
  return { logs: logs };
}

function getAuditLogsForRecord_(recordId) {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.SHEETS.AUDIT);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, AUDIT_HEADERS.length).getValues();
  var out = [];
  for (var i = values.length - 1; i >= 0; i--) {
    var row = values[i];
    if (String(row[7] || '') === String(recordId)) {
      out.push({
        logId: String(row[0] || ''),
        timestamp: String(row[1] || ''),
        user: String(row[3] || row[2] || ''),
        action: String(row[5] || ''),
        recordId: String(row[7] || ''),
        result: String(row[8] || ''),
        reason: String(row[9] || ''),
      });
    }
  }
  return out;
}
