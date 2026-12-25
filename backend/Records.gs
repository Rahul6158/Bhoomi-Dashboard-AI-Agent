/**
 * Records.gs
 * CRUD, chunked CacheService caching, RBAC record filtering, search & pagination.
 */

var RECORDS_CACHE_KEY = 'RECORDS_CACHE_V4';
var RECORDS_CACHE_CHUNKS_KEY = 'RECORDS_CACHE_V4_CHUNKS';
var _memoizedRecords = null;

function invalidateRecordsCache_() {
  _memoizedRecords = null;
  try {
    var cache = CacheService.getScriptCache();
    var chunksStr = cache.get(RECORDS_CACHE_CHUNKS_KEY);
    if (chunksStr) {
      var count = parseInt(chunksStr, 10) || 0;
      var keys = [RECORDS_CACHE_CHUNKS_KEY];
      for (var i = 0; i < count; i++) {
        keys.push(RECORDS_CACHE_KEY + '_' + i);
      }
      cache.removeAll(keys);
    }
  } catch (e) {}
}

function upsertRecordInCache_(rec) {
  if (!rec) return;
  try {
    var cached = _memoizedRecords || readRecordsFromCache_();
    if (!cached) {
      invalidateRecordsCache_();
      return;
    }
    var replaced = false;
    for (var i = 0; i < cached.length; i++) {
      if (cached[i].recordId === rec.recordId) {
        cached[i] = rec;
        replaced = true;
        break;
      }
    }
    if (!replaced) {
      if (!rec.rowNumber) {
        rec.rowNumber = cached.length > 0 ? (cached[cached.length - 1].rowNumber || cached.length + 1) + 1 : 2;
      }
      cached.push(rec);
    }
    _memoizedRecords = cached;
    writeRecordsToCache_(cached);
  } catch (e) {
    invalidateRecordsCache_();
  }
}

function removeRecordFromCache_(recordId, deletedRowNumber) {
  if (!recordId) return;
  try {
    var cached = _memoizedRecords || readRecordsFromCache_();
    if (!cached) {
      invalidateRecordsCache_();
      return;
    }
    var next = [];
    for (var i = 0; i < cached.length; i++) {
      var item = cached[i];
      if (item.recordId === recordId) continue;
      if (deletedRowNumber && item.rowNumber && item.rowNumber > deletedRowNumber) {
        item.rowNumber = item.rowNumber - 1;
      }
      next.push(item);
    }
    _memoizedRecords = next;
    writeRecordsToCache_(next);
  } catch (e) {
    invalidateRecordsCache_();
  }
}

function writeRecordsToCache_(records) {
  try {
    var json = JSON.stringify(records);
    var chunkSize = 85000; // safely below 100KB CacheService limit
    var chunks = [];
    for (var i = 0; i < json.length; i += chunkSize) {
      chunks.push(json.slice(i, i + chunkSize));
    }
    if (chunks.length > 60) return; // avoid exceeding cache quota on huge sheets
    var map = {};
    map[RECORDS_CACHE_CHUNKS_KEY] = String(chunks.length);
    for (var j = 0; j < chunks.length; j++) {
      map[RECORDS_CACHE_KEY + '_' + j] = chunks[j];
    }
    CacheService.getScriptCache().putAll(map, CONFIG.CACHE_TTL_SECONDS);
  } catch (e) {}
}

function readRecordsFromCache_() {
  try {
    var cache = CacheService.getScriptCache();
    var chunksStr = cache.get(RECORDS_CACHE_CHUNKS_KEY);
    if (!chunksStr) return null;
    var count = parseInt(chunksStr, 10) || 0;
    if (count <= 0) return null;
    var keys = [];
    for (var i = 0; i < count; i++) {
      keys.push(RECORDS_CACHE_KEY + '_' + i);
    }
    var map = cache.getAll(keys);
    var joined = '';
    for (var j = 0; j < count; j++) {
      var part = map[RECORDS_CACHE_KEY + '_' + j];
      if (!part) return null;
      joined += part;
    }
    return JSON.parse(joined);
  } catch (e) {
    return null;
  }
}

function buildHeaderIndexMap_(headerRow) {
  var lowerHeaders = headerRow.map(function (h) { return String(h || '').trim().toLowerCase(); });
  var map = {};
  Object.keys(RECORD_HEADER_ALIASES).forEach(function (field) {
    var aliases = RECORD_HEADER_ALIASES[field];
    var foundIdx = -1;
    for (var i = 0; i < aliases.length; i++) {
      var idx = lowerHeaders.indexOf(aliases[i].toLowerCase());
      if (idx !== -1) { foundIdx = idx; break; }
    }
    map[field] = foundIdx;
  });
  return map;
}

function readAllRecords_() {
  if (_memoizedRecords) return _memoizedRecords;
  var cached = readRecordsFromCache_();
  if (cached) {
    _memoizedRecords = cached;
    return cached;
  }

  var sheet = getRecordsSheet_();
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) return [];

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var colMap = buildHeaderIndexMap_(values[0]);
  var tz = getSpreadsheetTimeZone_();
  var nowMs = Date.now();
  var records = [];

  var getVal = function (row, field) {
    var idx = colMap[field];
    return idx !== -1 && idx < row.length ? row[idx] : '';
  };

  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var fileNo = String(getVal(row, 'fileNo') || '').trim();
    var ticketNo = String(getVal(row, 'ticketNo') || '').trim();
    var recIdRaw = String(getVal(row, 'recordId') || '').trim();
    if (!fileNo && !ticketNo && !recIdRaw) continue;

    var rec = {
      rowNumber: r + 1,
      sNo: getVal(row, 'sNo') !== '' ? Number(getVal(row, 'sNo')) || r : r,
      fileNo: fileNo,
      fileSentDate: formatDateOnly_(getVal(row, 'fileSentDate'), tz),
      fileAssignedConsole: formatDateOnly_(getVal(row, 'fileAssignedConsole'), tz),
      startDate: formatDateOnly_(getVal(row, 'startDate'), tz),
      startTime: formatTimeOnly_(getVal(row, 'startTime'), tz),
      ticketNo: ticketNo,
      permitType: normalizePermitType_(getVal(row, 'permitType')),
      application: String(getVal(row, 'application') || '').trim(),
      proposalCategory: String(getVal(row, 'proposalCategory') || '').trim(),
      supportReason: String(getVal(row, 'supportReason') || '').trim(),
      supportedBy: String(getVal(row, 'supportedBy') || '').trim(),
      fileStatus: String(getVal(row, 'fileStatus') || 'Pending').trim(),
      endDate: formatDateOnly_(getVal(row, 'endDate'), tz),
      endTime: formatTimeOnly_(getVal(row, 'endTime'), tz),
      rawTotalHours: getVal(row, 'rawTotalHours'),
      remarks: String(getVal(row, 'remarks') || '').trim(),
      sla: String(getVal(row, 'sla') || '').trim(),
      resubmissionCount: Number(getVal(row, 'resubmissionCount')) || 0,
      assignedTo: String(getVal(row, 'assignedTo') || '').trim(),
      recordId: recIdRaw || ('SCR-' + (100000 + r)),
      parentRecordId: String(getVal(row, 'parentRecordId') || '').trim(),
      activityType: String(getVal(row, 'activityType') || 'Initial').trim(),
      createdAt: String(getVal(row, 'createdAt') || ''),
      updatedAt: String(getVal(row, 'updatedAt') || ''),
      createdBy: String(getVal(row, 'createdBy') || ''),
      updatedBy: String(getVal(row, 'updatedBy') || ''),
    };

    evaluateRecordSLA_(rec, nowMs);
    records.push(rec);
  }

  _memoizedRecords = records;
  writeRecordsToCache_(records);
  return records;
}

function canAccessRecord_(user, rec) {
  if (!user || !user.permissions) return false;
  if (user.permissions.view_all_records) return true;

  var uName = String(user.displayName || '').trim().toLowerCase();
  var uEmail = String(user.email || '').trim().toLowerCase();
  var assignedIds = user.assignedApplicationIds || [];

  if (
    assignedIds.indexOf(rec.recordId) !== -1 ||
    assignedIds.indexOf(rec.fileNo) !== -1 ||
    (rec.ticketNo && assignedIds.indexOf(rec.ticketNo) !== -1) ||
    (rec.application && assignedIds.indexOf(rec.application) !== -1)
  ) {
    return true;
  }

  return (
    (uName && String(rec.supportedBy || '').trim().toLowerCase() === uName) ||
    (uName && String(rec.assignedTo || '').trim().toLowerCase() === uName) ||
    (uEmail && String(rec.createdBy || '').trim().toLowerCase() === uEmail)
  );
}

function filterRecords_(records, filters) {
  filters = filters || {};
  var q = String(filters.query || '').trim().toLowerCase();
  return records.filter(function (r) {
    if (q) {
      var hay = [r.recordId, r.ticketNo, r.fileNo, r.supportedBy, r.assignedTo, r.remarks, r.supportReason]
        .join(' ')
        .toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    if (filters.ticketNo && String(r.ticketNo).toLowerCase().indexOf(String(filters.ticketNo).toLowerCase()) === -1) return false;
    if (filters.fileNo && String(r.fileNo).toLowerCase().indexOf(String(filters.fileNo).toLowerCase()) === -1) return false;
    if (filters.recordId && String(r.recordId).toLowerCase().indexOf(String(filters.recordId).toLowerCase()) === -1) return false;
    if (filters.permitType) {
      var ptList = Array.isArray(filters.permitType) ? filters.permitType : [filters.permitType];
      if (ptList.length > 0) {
        var ptMatch = false;
        for (var pi = 0; pi < ptList.length; pi++) {
          if (r.permitType === normalizePermitType_(ptList[pi])) { ptMatch = true; break; }
        }
        if (!ptMatch) return false;
      }
    }
    if (filters.application) {
      var appList = Array.isArray(filters.application) ? filters.application : [filters.application];
      if (appList.length > 0 && appList.indexOf(r.application) === -1) return false;
    }
    if (filters.proposalCategory) {
      var pcList = Array.isArray(filters.proposalCategory) ? filters.proposalCategory : [filters.proposalCategory];
      if (pcList.length > 0 && pcList.indexOf(r.proposalCategory) === -1) return false;
    }
    if (filters.supportReason) {
      var srList = Array.isArray(filters.supportReason) ? filters.supportReason : [filters.supportReason];
      if (srList.length > 0 && srList.indexOf(r.supportReason) === -1) return false;
    }
    if (filters.fileStatus) {
      var fsList = Array.isArray(filters.fileStatus) ? filters.fileStatus : [filters.fileStatus];
      if (fsList.length > 0 && fsList.indexOf(r.fileStatus) === -1) return false;
    }
    if (filters.sla) {
      var slaList = Array.isArray(filters.sla) ? filters.sla : [filters.sla];
      if (slaList.length > 0 && slaList.indexOf(r.sla) === -1) return false;
    }
    if (filters.supportedBy) {
      var sbList = Array.isArray(filters.supportedBy) ? filters.supportedBy : [filters.supportedBy];
      if (sbList.length > 0 && sbList.indexOf(r.supportedBy) === -1) return false;
    }
    if (filters.assignedTo) {
      var atList = Array.isArray(filters.assignedTo) ? filters.assignedTo : [filters.assignedTo];
      if (atList.length > 0 && atList.indexOf(r.assignedTo) === -1) return false;
    }
    if (filters.startDate && (!r.startDate || r.startDate < filters.startDate)) return false;
    if (filters.endDate && (!r.startDate || r.startDate > filters.endDate)) return false;
    if (filters.startTime) {
      var rTimeStart = r.startTime || '00:00';
      if (filters.startDate) {
        if (r.startDate === filters.startDate && rTimeStart < filters.startTime) return false;
      } else if (rTimeStart < filters.startTime) {
        return false;
      }
    }
    if (filters.endTime) {
      var rTimeEnd = r.startTime || '00:00';
      if (filters.endDate) {
        if (r.startDate === filters.endDate && rTimeEnd > filters.endTime) return false;
      } else if (rTimeEnd > filters.endTime) {
        return false;
      }
    }
    return true;
  });
}

function handleSearchRecords_(user, payload, preloadedFiltered) {
  requirePermission_(user, 'view_assigned_records');
  var filtered;
  if (preloadedFiltered) {
    filtered = preloadedFiltered.slice();
  } else {
    var all = readAllRecords_();
    var accessible = all.filter(function (r) { return canAccessRecord_(user, r); });
    filtered = filterRecords_(accessible, payload);
  }

  var sortDir = String((payload && payload.sortDir) || 'desc').toLowerCase() === 'asc' ? 1 : -1;
  filtered.sort(function (a, b) {
    var da = (a.startDate || '') + ' ' + (a.startTime || '');
    var db = (b.startDate || '') + ' ' + (b.startTime || '');
    if (da !== db) return da < db ? -1 * sortDir : 1 * sortDir;
    return ((Number(a.sNo) || 0) - (Number(b.sNo) || 0)) * sortDir;
  });

  var page = Math.max(1, Number((payload && payload.page) || 1));
  var pageSize = Math.min(200, Math.max(1, Number((payload && payload.pageSize) || 20)));

  if (payload && payload.groupByFile) {
    var groupsMap = {};
    var groupKeys = [];
    for (var i = 0; i < filtered.length; i++) {
      var rec = filtered[i];
      var key = String(rec.fileNo || rec.recordId || '').trim().toLowerCase();
      if (!groupsMap[key]) {
        groupsMap[key] = [];
        groupKeys.push(key);
      }
      groupsMap[key].push(rec);
    }

    var groupedItems = groupKeys.map(function (k) {
      var list = groupsMap[k];
      var latest = list[0];
      var handlers = [];
      var issues = [];
      var maxResub = 0;
      list.forEach(function (item) {
        if (item.supportedBy && handlers.indexOf(item.supportedBy) === -1) {
          handlers.push(item.supportedBy);
        }
        if (item.supportReason && issues.indexOf(item.supportReason) === -1) {
          issues.push(item.supportReason);
        }
        var rc = Number(item.resubmissionCount) || 0;
        if (rc > maxResub) maxResub = rc;
      });
      return {
        recordId: latest.recordId,
        fileNo: latest.fileNo,
        ticketNo: latest.ticketNo,
        permitType: latest.permitType,
        supportReason: latest.supportReason,
        issues: issues,
        supportedBy: handlers.join(', ') || latest.supportedBy,
        handlers: handlers,
        startDate: latest.startDate,
        resubmissionCount: maxResub,
        fileStatus: latest.fileStatus,
        sla: latest.sla,
        slaBreached: latest.slaBreached,
        slaCompliant: latest.slaCompliant,
        entryCount: list.length,
        history: list.map(function (h) {
          return {
            recordId: h.recordId,
            ticketNo: h.ticketNo,
            supportReason: h.supportReason,
            supportedBy: h.supportedBy,
            startDate: h.startDate,
            startTime: h.startTime,
            endDate: h.endDate,
            endTime: h.endTime,
            totalHours: h.totalHours,
            resubmissionCount: h.resubmissionCount || 0,
            fileStatus: h.fileStatus,
            sla: h.sla,
            slaBreached: h.slaBreached,
            slaCompliant: h.slaCompliant,
            remarks: h.remarks,
          };
        }),
      };
    });

    var gTotal = groupedItems.length;
    var gTotalPages = Math.max(1, Math.ceil(gTotal / pageSize));
    var gItems = groupedItems.slice((page - 1) * pageSize, page * pageSize);
    return { items: gItems, total: gTotal, page: page, pageSize: pageSize, totalPages: gTotalPages };
  }

  var total = filtered.length;
  var totalPages = Math.max(1, Math.ceil(total / pageSize));
  var items = filtered.slice((page - 1) * pageSize, page * pageSize);

  return { items: items, total: total, page: page, pageSize: pageSize, totalPages: totalPages };
}

function handleGetRecordDetails_(user, payload) {
  requirePermission_(user, 'view_assigned_records');
  var recordId = String((payload && payload.recordId) || '').trim();
  if (!recordId) throw new Error('Record ID is required.');

  var all = readAllRecords_();
  var record = null;
  for (var i = 0; i < all.length; i++) {
    if (all[i].recordId === recordId) { record = all[i]; break; }
  }
  if (!record) throw new Error('Ticket not found.');
  if (!canAccessRecord_(user, record)) throw new Error('Access denied for this record.');

  var rootId = record.parentRecordId || record.recordId;
  var normFileNo = String(record.fileNo || '').trim().toLowerCase();
  var relatedActivities = all.filter(function (r) {
    return (
      r.recordId !== record.recordId &&
      canAccessRecord_(user, r) &&
      (r.recordId === rootId ||
        r.parentRecordId === rootId ||
        (r.ticketNo && r.ticketNo === record.ticketNo) ||
        (normFileNo && String(r.fileNo || '').trim().toLowerCase() === normFileNo))
    );
  });

  var auditLogs = getAuditLogsForRecord_(record.recordId);
  return { record: record, relatedActivities: relatedActivities, auditLogs: auditLogs };
}

function writeRecordRow_(sheet, colMap, totalCols, rowNumber, rec) {
  var row = new Array(totalCols);
  for (var i = 0; i < totalCols; i++) row[i] = '';

  var setCol = function (field, val) {
    var idx = colMap[field];
    if (idx !== -1 && idx < totalCols) {
      row[idx] = val === undefined || val === null ? '' : val;
    }
  };

  setCol('sNo', rec.sNo);
  setCol('fileNo', rec.fileNo);
  setCol('fileSentDate', rec.fileSentDate);
  setCol('fileAssignedConsole', rec.fileAssignedConsole);
  setCol('startDate', rec.startDate);
  setCol('startTime', rec.startTime);
  setCol('ticketNo', rec.ticketNo);
  setCol('permitType', rec.permitType);
  setCol('application', rec.application);
  setCol('proposalCategory', rec.proposalCategory);
  setCol('supportReason', rec.supportReason);
  setCol('supportedBy', rec.supportedBy);
  setCol('fileStatus', rec.fileStatus);
  setCol('endDate', rec.endDate);
  setCol('endTime', rec.endTime);
  setCol('rawTotalHours', rec.totalHours !== '' ? rec.totalHours : rec.rawTotalHours);
  setCol('remarks', rec.remarks);
  setCol('sla', rec.sla);
  setCol('resubmissionCount', rec.resubmissionCount);
  setCol('assignedTo', rec.assignedTo);
  setCol('recordId', rec.recordId);
  setCol('parentRecordId', rec.parentRecordId);
  setCol('activityType', rec.activityType);
  setCol('createdAt', rec.createdAt);
  setCol('updatedAt', rec.updatedAt);
  setCol('createdBy', rec.createdBy);
  setCol('updatedBy', rec.updatedBy);

  if (rowNumber) {
    sheet.getRange(rowNumber, 1, 1, totalCols).setValues([row]);
  } else {
    sheet.appendRow(row);
  }
}

function handleCreateRecord_(user, payload) {
  requirePermission_(user, 'create_records');
  if (!payload || !String(payload.fileNo || '').trim()) {
    throw new Error('File No. is required.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = getRecordsSheet_();
    var lastCol = sheet.getLastColumn();
    var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var colMap = buildHeaderIndexMap_(headerRow);
    var all = readAllRecords_();
    var maxSNo = all.reduce(function (m, r) { return Math.max(m, Number(r.sNo) || 0); }, 0);
    var now = new Date().toISOString();
    var normNewFileNo = String(payload.fileNo || '').trim().toLowerCase();
    var existingForFile = all.filter(function (r) {
      return String(r.fileNo || '').trim().toLowerCase() === normNewFileNo;
    });
    var autoParentId = String(payload.parentRecordId || '').trim();
    var autoActivityType = String(payload.activityType || '').trim();
    if (existingForFile.length > 0) {
      if (!autoParentId) {
        var firstMatch = existingForFile[0];
        autoParentId = firstMatch.parentRecordId || firstMatch.recordId;
      }
      if (!autoActivityType || autoActivityType === 'Initial') {
        autoActivityType = 'Touch #' + (existingForFile.length + 1);
      }
    }

    var newRec = {
      sNo: maxSNo + 1,
      fileNo: String(payload.fileNo || '').trim(),
      fileSentDate: String(payload.fileSentDate || '').trim(),
      fileAssignedConsole: String(payload.fileAssignedConsole || '').trim(),
      startDate: String(payload.startDate || '').trim(),
      startTime: String(payload.startTime || '').trim(),
      ticketNo: String(payload.ticketNo || '').trim(),
      permitType: normalizePermitType_(payload.permitType),
      application: String(payload.application || '').trim(),
      proposalCategory: String(payload.proposalCategory || '').trim(),
      supportReason: String(payload.supportReason || '').trim(),
      supportedBy: String(payload.supportedBy || user.displayName || '').trim(),
      fileStatus: String(payload.fileStatus || 'Pending').trim(),
      endDate: String(payload.endDate || '').trim(),
      endTime: String(payload.endTime || '').trim(),
      rawTotalHours: '',
      remarks: String(payload.remarks || '').trim(),
      sla: '',
      resubmissionCount: Number(payload.resubmissionCount) || 0,
      assignedTo: String(payload.assignedTo || '').trim(),
      recordId: 'SCR-' + Date.now().toString().slice(-6) + '-' + Math.floor(100 + Math.random() * 900),
      parentRecordId: autoParentId,
      activityType: autoActivityType || 'Initial',
      createdAt: now,
      updatedAt: now,
      createdBy: user.email,
      updatedBy: user.email,
    };

    evaluateRecordSLA_(newRec, Date.now());
    writeRecordRow_(sheet, colMap, lastCol, null, newRec);
    upsertRecordInCache_(newRec);
    appendAuditLog_(user, 'CREATE', newRec.fileNo, newRec.recordId, 'SUCCESS', 'Created record');
    return newRec;
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateRecord_(user, payload) {
  requirePermission_(user, 'edit_records');
  var recordId = String((payload && payload.recordId) || '').trim();
  if (!recordId) throw new Error('Record ID is required.');

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var all = readAllRecords_();
    var existing = null;
    for (var i = 0; i < all.length; i++) {
      if (all[i].recordId === recordId) { existing = all[i]; break; }
    }
    if (!existing) throw new Error('Record not found.');
    if (!canAccessRecord_(user, existing)) throw new Error('Access denied for this record.');

    var sheet = getRecordsSheet_();
    var lastCol = sheet.getLastColumn();
    var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var colMap = buildHeaderIndexMap_(headerRow);
    var now = new Date().toISOString();
    var isExistingResolved = String(existing.fileStatus || '').toLowerCase() === 'resolved';

    if (!payload.directEdit && (isExistingResolved || payload.createLinkedActivity)) {
      var maxSNo = all.reduce(function (m, r) { return Math.max(m, Number(r.sNo) || 0); }, 0);
      var linked = {
        sNo: maxSNo + 1,
        fileNo: String(payload.fileNo || existing.fileNo).trim(),
        fileSentDate: String(payload.fileSentDate !== undefined ? payload.fileSentDate : existing.fileSentDate).trim(),
        fileAssignedConsole: String(payload.fileAssignedConsole !== undefined ? payload.fileAssignedConsole : existing.fileAssignedConsole).trim(),
        startDate: String(payload.startDate !== undefined ? payload.startDate : existing.startDate).trim(),
        startTime: String(payload.startTime !== undefined ? payload.startTime : existing.startTime).trim(),
        ticketNo: String(payload.ticketNo !== undefined ? payload.ticketNo : existing.ticketNo).trim(),
        permitType: String(payload.permitType !== undefined ? payload.permitType : existing.permitType).trim(),
        application: String(payload.application !== undefined ? payload.application : existing.application).trim(),
        proposalCategory: String(payload.proposalCategory !== undefined ? payload.proposalCategory : existing.proposalCategory).trim(),
        supportReason: String(payload.supportReason !== undefined ? payload.supportReason : existing.supportReason).trim(),
        supportedBy: String(payload.supportedBy !== undefined ? payload.supportedBy : existing.supportedBy).trim(),
        fileStatus: String(payload.fileStatus || 'Pending').trim(),
        endDate: String(payload.endDate || '').trim(),
        endTime: String(payload.endTime || '').trim(),
        rawTotalHours: '',
        remarks: String(payload.remarks || '').trim(),
        sla: '',
        resubmissionCount: Number(payload.resubmissionCount !== undefined ? payload.resubmissionCount : existing.resubmissionCount) || 0,
        assignedTo: String(payload.assignedTo !== undefined ? payload.assignedTo : existing.assignedTo).trim(),
        recordId: 'ACT-' + Date.now().toString().slice(-6) + '-' + Math.floor(100 + Math.random() * 900),
        parentRecordId: existing.parentRecordId || existing.recordId,
        activityType: 'Follow-up',
        createdAt: now,
        updatedAt: now,
        createdBy: user.email,
        updatedBy: user.email,
      };
      evaluateRecordSLA_(linked, Date.now());
      writeRecordRow_(sheet, colMap, lastCol, null, linked);
      upsertRecordInCache_(linked);
      appendAuditLog_(user, 'LINKED_ACTIVITY', linked.fileNo, linked.recordId, 'SUCCESS', payload.modificationReason || 'Linked activity');
      return { mode: 'linked_activity_created', record: linked };
    }

    var updated = Object.assign({}, existing, payload, {
      recordId: existing.recordId,
      rowNumber: existing.rowNumber,
      permitType: normalizePermitType_(payload.permitType !== undefined ? payload.permitType : existing.permitType),
      updatedAt: now,
      updatedBy: user.email,
    });
    evaluateRecordSLA_(updated, Date.now());
    writeRecordRow_(sheet, colMap, lastCol, existing.rowNumber, updated);
    upsertRecordInCache_(updated);
    appendAuditLog_(
      user,
      existing.fileStatus !== updated.fileStatus ? 'STATUS_CHANGE' : 'UPDATE',
      updated.fileNo,
      updated.recordId,
      'SUCCESS',
      payload.modificationReason || 'Updated record'
    );
    return { mode: 'updated_in_place', record: updated };
  } finally {
    lock.releaseLock();
  }
}

function handleReviewRecord_(user, payload) {
  requirePermission_(user, 'review_records');
  return handleUpdateRecord_(user, Object.assign({}, payload, {
    directEdit: true,
    modificationReason: (payload && payload.modificationReason) || 'Reviewed by ' + user.displayName,
  }));
}

function handleDeleteRecord_(user, payload) {
  requirePermission_(user, 'delete_records');
  var recordId = String((payload && payload.recordId) || '').trim();
  if (!recordId) throw new Error('Record ID is required.');

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var all = readAllRecords_();
    var target = null;
    for (var i = 0; i < all.length; i++) {
      if (all[i].recordId === recordId) { target = all[i]; break; }
    }
    if (!target) throw new Error('Record not found.');
    getRecordsSheet_().deleteRow(target.rowNumber);
    removeRecordFromCache_(recordId, target.rowNumber);
    appendAuditLog_(user, 'DELETE', target.fileNo, target.recordId, 'SUCCESS', 'Deleted record');
    return { deleted: true, recordId: recordId };
  } finally {
    lock.releaseLock();
  }
}

function handleExportReport_(user, payload) {
  requirePermission_(user, 'export_records');
  var all = readAllRecords_();
  var accessible = all.filter(function (r) { return canAccessRecord_(user, r); });
  var filtered = filterRecords_(accessible, payload);
  appendAuditLog_(user, 'EXPORT', '', '', 'SUCCESS', 'Exported ' + filtered.length + ' records');
  return { records: filtered };
}
