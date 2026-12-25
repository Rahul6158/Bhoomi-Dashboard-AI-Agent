/**
 * slaPreview.js
 * Client-side preview for Total Hours & SLA category while filling forms.
 * Authoritative SLA calculations always run on the Apps Script backend.
 */

export function parseLocalDateTime(dateStr, timeStr) {
  if (!dateStr) return null;
  const parts = dateStr.split('-');
  if (parts.length !== 3) return null;
  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);

  let hours = 0;
  let minutes = 0;
  if (timeStr) {
    const tParts = timeStr.split(':');
    hours = Number(tParts[0]) || 0;
    minutes = Number(tParts[1]) || 0;
  }

  const dt = new Date(year, month, day, hours, minutes, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function formatDurationHours(hours) {
  if (hours === null || hours === undefined || Number.isNaN(Number(hours))) return '—';
  const totalMinutes = Math.round(Math.max(0, Number(hours)) * 60);
  const totalDays = Math.floor(totalMinutes / (24 * 60));
  const months = Math.floor(totalDays / 30);
  const days = totalDays % 30;
  const remAfterDays = totalMinutes % (24 * 60);
  const hrs = Math.floor(remAfterDays / 60);
  const mins = remAfterDays % 60;

  const parts = [];
  if (months > 0) parts.push(`${months} ${months === 1 ? 'month' : 'months'}`);
  if (days > 0) parts.push(`${days} ${days === 1 ? 'day' : 'days'}`);
  if (hrs > 0) parts.push(`${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`);
  if (months === 0 && (mins > 0 || parts.length === 0)) parts.push(`${mins} ${mins === 1 ? 'min' : 'mins'}`);
  return parts.join(' ');
}

export function computeSLAScore(hours) {
  if (hours === null || hours === undefined || Number.isNaN(Number(hours))) return null;
  const h = Math.max(0, Number(hours));
  if (h < 2) return 100;
  if (h < 4) return Math.round((90 - ((h - 2) / 2) * 15) * 10) / 10;
  if (h <= 8) return Math.round((75 - ((h - 4) / 4) * 25) * 10) / 10;
  return Math.max(0, Math.round((40 - (h - 8) * 1.5) * 10) / 10);
}

function matchSLABand(hours, bands) {
  if (hours === null || hours === undefined || Number.isNaN(Number(hours))) return null;
  let matched = bands[bands.length - 1];
  for (const b of bands) {
    const aboveMin = hours >= b.minHours;
    const belowMax = b.maxHours === null || b.maxHours === undefined ? true : hours < b.maxHours;
    if (aboveMin && belowMax) {
      matched = b;
      break;
    }
  }
  return matched;
}

export function computeSLAPreview(startDate, startTime, endDate, endTime, fileStatus, slaBands = [], fileSentDate = '') {
  const status = (fileStatus || '').trim();
  const isResolved = status.toLowerCase() === 'resolved';
  const startDt = parseLocalDateTime(startDate, startTime);
  const endDt = parseLocalDateTime(endDate, endTime);

  if (!startDt && !fileSentDate) {
    const pendingLabel = status || 'Pending';
    return {
      totalHours: null,
      slaLabel: pendingLabel,
      scrutinySla: { hours: null, slaLabel: pendingLabel, compliant: null, slaScore: null },
      resolutionSla: { hours: null, slaLabel: pendingLabel, compliant: null, slaScore: null },
      error: null,
    };
  }

  if (!isResolved || !endDt) {
    const pendingLabel = isResolved ? 'End Date & Time required' : `${status || 'Pending'} (In Progress)`;
    return {
      totalHours: null,
      slaLabel: pendingLabel,
      scrutinySla: { hours: null, slaLabel: pendingLabel, compliant: null, slaScore: null },
      resolutionSla: { hours: null, slaLabel: pendingLabel, compliant: null, slaScore: null },
      error: null,
    };
  }

  const bands = slaBands.length > 0 ? slaBands : [
    { label: 'Less than 2 hours', minHours: 0, maxHours: 2, compliant: true },
    { label: '2 to 4 hours', minHours: 2, maxHours: 4, compliant: true },
    { label: '4 to 8 hours', minHours: 4, maxHours: 8, compliant: true },
    { label: 'More than 8 hours', minHours: 8, maxHours: null, compliant: false },
  ];

  let sentToEndHours = null;
  if (fileSentDate && endDate) {
    const sentTime = fileSentDate === startDate && startTime ? startTime : '09:00';
    const sentDt = parseLocalDateTime(fileSentDate, sentTime);
    const endDtSent = parseLocalDateTime(endDate, endTime || '18:00');
    if (sentDt && endDtSent && endDtSent.getTime() >= sentDt.getTime()) {
      sentToEndHours = Math.round(((endDtSent.getTime() - sentDt.getTime()) / 3600000) * 100) / 100;
    }
  }
  const scrutinyBand = sentToEndHours !== null ? matchSLABand(sentToEndHours, bands) : null;
  const scrutinySla = {
    hours: sentToEndHours,
    slaLabel: scrutinyBand
      ? scrutinyBand.label
      : fileSentDate
        ? 'End before Sent Date'
        : 'File Sent Date required',
    compliant: scrutinyBand ? scrutinyBand.compliant : null,
    slaScore: sentToEndHours !== null ? computeSLAScore(sentToEndHours) : null,
  };

  let supportHours = null;
  if (startDt) {
    const diffMs = endDt.getTime() - startDt.getTime();
    if (diffMs < 0) {
      return {
        totalHours: null,
        slaLabel: 'Invalid Range',
        scrutinySla,
        resolutionSla: { hours: null, slaLabel: 'Invalid Range', compliant: false, slaScore: null },
        error: 'End Date/Time cannot be earlier than Start Date/Time.',
      };
    }
    supportHours = Math.round((diffMs / 3600000) * 100) / 100;
  }
  const resolutionBand = supportHours !== null ? matchSLABand(supportHours, bands) : null;
  const resolutionSla = {
    hours: supportHours,
    slaLabel: resolutionBand ? resolutionBand.label : 'Start Date & Time required',
    compliant: resolutionBand ? resolutionBand.compliant : null,
    slaScore: supportHours !== null ? computeSLAScore(supportHours) : null,
  };

  const totalHours =
    supportHours !== null && sentToEndHours !== null
      ? Math.max(supportHours, sentToEndHours)
      : sentToEndHours !== null
        ? sentToEndHours
        : supportHours;

  if (totalHours === null) {
    return {
      totalHours: null,
      slaLabel: 'End Date & Time required',
      scrutinySla,
      resolutionSla,
      error: null,
    };
  }

  const matched = matchSLABand(totalHours, bands);

  return {
    totalHours,
    supportHours,
    sentToEndHours,
    slaScore: computeSLAScore(totalHours),
    slaLabel: matched.label,
    compliant: matched.compliant,
    scrutinySla,
    resolutionSla,
    error: null,
  };
}
