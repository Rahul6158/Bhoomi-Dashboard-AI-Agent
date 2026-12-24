/**
 * DashTalk Google Sheets Connector (Google Apps Script)
 *
 * Setup:
 * 1. Open your Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this code into Code.gs and save.
 * 3. Click Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone (or Anyone with Google account; for backend fetch use "Anyone")
 * 4. Copy the Web App URL and add to your .env file:
 *    GOOGLE_SHEET_SCRIPT_URL=https://script.google.com/macros/s/.../exec
 *    (Optional) Set Script Property API_TOKEN and add GOOGLE_SHEET_SCRIPT_TOKEN=... to .env
 */

const SPREADSHEET_ID = "1WKoDTric0ffLk7wFwS6U9dwenANEpO0RlbHoINRI-Zo";

function _isAuthorized(e) {
  const expected = PropertiesService.getScriptProperties().getProperty("API_TOKEN");
  if (!expected) return true; // No token configured
  const provided = (e && e.parameter && e.parameter.token) || "";
  return provided === expected;
}

function _jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * GET: Returns all sheets/tabs as structured JSON { sheets: { tabName: { headers, rows } } }.
 */
function doGet(e) {
  if (!_isAuthorized(e)) {
    return _jsonResponse({ ok: false, error: "Unauthorized" });
  }

  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const targetTab = e && e.parameter && e.parameter.sheet;
  const allSheets = ss.getSheets();
  const result = {};

  allSheets.forEach(function (sheet) {
    const name = sheet.getName();
    if (targetTab && name !== targetTab) return;

    const values = sheet.getDataRange().getValues();
    if (values.length === 0) {
      result[name] = { headers: [], rows: [] };
      return;
    }

    const headers = values[0].map(function (h) {
      return String(h).trim();
    });

    const rows = [];
    for (var i = 1; i < values.length; i++) {
      var rowArr = values[i];
      // Skip completely empty rows
      var hasValue = rowArr.some(function (cell) {
        return cell !== "" && cell !== null && cell !== undefined;
      });
      if (!hasValue) continue;

      var obj = {};
      for (var c = 0; c < headers.length; c++) {
        var key = headers[c] || ("col_" + c);
        var val = rowArr[c];
        if (val instanceof Date) {
          obj[key] = val.toISOString();
        } else {
          obj[key] = val;
        }
      }
      rows.push(obj);
    }

    result[name] = { headers: headers, rows: rows };
  });

  return _jsonResponse({
    ok: true,
    spreadsheet_id: SPREADSHEET_ID,
    spreadsheet_name: ss.getName(),
    synced_at: new Date().toISOString(),
    sheets: result,
  });
}

/**
 * POST: Write-back endpoint for confirmed Level-3 actions (update_cell, update_row, append_row).
 */
function _findHeaderIndex(headers, colName) {
  var target = String(colName || "").trim().toLowerCase();
  for (var i = 0; i < headers.length; i++) {
    if (String(headers[i] || "").trim().toLowerCase() === target) {
      return i + 1;
    }
  }
  return -1;
}

function doPost(e) {
  if (!_isAuthorized(e)) {
    return _jsonResponse({ ok: false, error: "Unauthorized" });
  }

  try {
    const body = JSON.parse(e.postData.contents || "{}");
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = body.sheet ? ss.getSheetByName(body.sheet) : ss.getSheets()[0];
    if (!sheet) {
      return _jsonResponse({ ok: false, error: "Sheet not found" });
    }

    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];

    if (body.action === "update_cell") {
      const colIdx = _findHeaderIndex(headers, body.column);
      if (colIdx <= 0) {
        return _jsonResponse({ ok: false, error: "Column not found: " + body.column });
      }
      sheet.getRange(Number(body.row_index), colIdx).setValue(body.value);
      return _jsonResponse({ ok: true, updated: true });
    }

    if (body.action === "update_row") {
      const fields = body.fields || {};
      const rowIdx = Number(body.row_index);
      const updatedCols = [];
      Object.keys(fields).forEach(function (colName) {
        const colIdx = _findHeaderIndex(headers, colName);
        if (colIdx > 0) {
          sheet.getRange(rowIdx, colIdx).setValue(fields[colName]);
          updatedCols.push(colName);
        }
      });
      if (updatedCols.length === 0) {
        return _jsonResponse({ ok: false, error: "No matching columns found to update." });
      }
      return _jsonResponse({ ok: true, updated: true, columns: updatedCols });
    }

    if (body.action === "append_row") {
      const fields = body.fields || {};
      const fieldMap = {};
      Object.keys(fields).forEach(function (k) {
        fieldMap[String(k).trim().toLowerCase()] = fields[k];
      });
      const newRow = headers.map(function (h) {
        const key = String(h || "").trim().toLowerCase();
        return Object.prototype.hasOwnProperty.call(fieldMap, key) ? fieldMap[key] : "";
      });
      sheet.appendRow(newRow);
      return _jsonResponse({ ok: true, created: true, row_index: sheet.getLastRow() });
    }

    return _jsonResponse({ ok: false, error: "Unsupported action" });
  } catch (err) {
    return _jsonResponse({ ok: false, error: String(err) });
  }
}
