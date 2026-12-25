/**
 * SLA.gs
 * SLA calculation, legacy duration parsing, and pending aging engine.
 */

function parseRawDurationHours_(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && !isNaN(raw)) return Math.round(raw * 100) / 100;
  var s = String(raw).trim().toLowerCase();
  if (!s) return null;

  var hrMinMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours|h)\s+(\d+(?:\.\d+)?)\s*(?:min|mins|m)/);
  if (hrMinMatch) {
    return Math.round((parseFloat(hrMinMatch[1]) + parseFloat(hrMinMatch[2]) / 60) * 100) / 100;
  }
  var minMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:min|mins|m)/);
  if (minMatch) {
    return Math.round((parseFloat(minMatch[1]) / 60) * 100) / 100;
  }
  var hrMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours|h)/);
  if (hrMatch) {
    return Math.round(parseFloat(hrMatch[1]) * 100) / 100;
  }
  var num = Number(s);
  return !isNaN(num) && num >= 0 ? Math.round(num * 100) / 100 : null;
}

function classifySlaBand_(hours) {
  if (hours === null || hours === undefined || isNaN(hours)) {
    return { label: 'End Date & Time required', compliant: null };
  }
  if (hours < 2) return { label: 'Less than 2 hours', compliant: true };
  if (hours < 4) return { label: '2 to 4 hours', compliant: true };
  if (hours <= 8) return { label: '4 to 8 hours', compliant: true };
  return { label: 'More than 8 hours', compliant: false };
}

function computeSlaScore_(hours) {
  if (hours === null || hours === undefined || isNaN(hours)) return null;
  var h = Math.max(0, Number(hours));
  if (h < 2) return 100;
  if (h < 4) return Math.round((90 - ((h - 2) / 2) * 15) * 10) / 10;
  if (h <= 8) return Math.round((75 - ((h - 4) / 4) * 25) * 10) / 10;
  return Math.max(0, Math.round((40 - (h - 8) * 1.5) * 10) / 10);
}

function evaluateRecordSLA_(rec, nowMs) {
  var statusNorm = String(rec.fileStatus || '').trim().toLowerCase();
  var supportHours = null;
  var sentToEndHours = null;
  var computedHours = null;

  if (statusNorm === 'resolved') {
    if (rec.startDate && rec.endDate) {
      var startDt = new Date(rec.startDate + 'T' + (rec.startTime || '00:00') + ':00');
      var endDt = new Date(rec.endDate + 'T' + (rec.endTime || '00:00') + ':00');
      if (!isNaN(startDt.getTime()) && !isNaN(endDt.getTime()) && endDt.getTime() >= startDt.getTime()) {
        supportHours = Math.round(((endDt.getTime() - startDt.getTime()) / 3600000) * 100) / 100;
      }
    }
    if (rec.fileSentDate && rec.endDate) {
      var sentTime = (rec.fileSentDate === rec.startDate && rec.startTime) ? rec.startTime : '09:00';
      var sentDt = new Date(rec.fileSentDate + 'T' + sentTime + ':00');
      var endDtSent = new Date(rec.endDate + 'T' + (rec.endTime || '18:00') + ':00');
      if (!isNaN(sentDt.getTime()) && !isNaN(endDtSent.getTime()) && endDtSent.getTime() >= sentDt.getTime()) {
        sentToEndHours = Math.round(((endDtSent.getTime() - sentDt.getTime()) / 3600000) * 100) / 100;
      }
    }
    if (supportHours !== null && sentToEndHours !== null) {
      computedHours = Math.max(supportHours, sentToEndHours);
    } else if (sentToEndHours !== null) {
      computedHours = sentToEndHours;
    } else if (supportHours !== null) {
      computedHours = supportHours;
    }
    if (computedHours === null && rec.rawTotalHours) {
      computedHours = parseRawDurationHours_(rec.rawTotalHours);
    }
  }

  var slaLabel = rec.fileStatus || 'Pending';
  var slaCompliant = null;
  var slaScore = null;

  if (statusNorm === 'resolved') {
    var band = classifySlaBand_(computedHours);
    slaLabel = band.label;
    slaCompliant = band.compliant;
    slaScore = computeSlaScore_(computedHours);
    if (rec.sla && (computedHours === null || slaLabel === 'End Date & Time required')) {
      slaLabel = rec.sla;
      slaCompliant = String(rec.sla).toLowerCase().indexOf('more than 8') === -1;
      var lowLabel = String(rec.sla).toLowerCase();
      if (lowLabel.indexOf('less than 2') !== -1) slaScore = 100;
      else if (lowLabel.indexOf('2 to 4') !== -1) slaScore = 82.5;
      else if (lowLabel.indexOf('4 to 8') !== -1) slaScore = 62.5;
      else if (lowLabel.indexOf('more than 8') !== -1) slaScore = 25;
      else slaScore = slaCompliant ? 100 : 0;
    }
  }

  var pendingAgingHours = null;
  if (statusNorm !== 'resolved' && (rec.startDate || rec.fileSentDate)) {
    var agingBaseDate = rec.fileSentDate || rec.startDate;
    var agingBaseTime = (agingBaseDate === rec.startDate && rec.startTime) ? rec.startTime : '09:00';
    var sDt = new Date(agingBaseDate + 'T' + agingBaseTime + ':00');
    if (!isNaN(sDt.getTime())) {
      pendingAgingHours = Math.max(0, Math.round((((nowMs || Date.now()) - sDt.getTime()) / 3600000) * 100) / 100);
    }
  }

  rec.supportHours = statusNorm === 'resolved' && supportHours !== null ? supportHours : '';
  rec.sentToEndHours = statusNorm === 'resolved' && sentToEndHours !== null ? sentToEndHours : '';
  rec.totalHours = statusNorm === 'resolved' && computedHours !== null ? computedHours : '';
  rec.computedHours = computedHours;
  rec.sla = slaLabel;
  rec.slaCompliant = slaCompliant;
  rec.slaScore = slaScore;
  rec.slaBreached = statusNorm === 'resolved' ? slaCompliant === false : false;
  rec.pendingAgingHours = pendingAgingHours;
  return rec;
}
