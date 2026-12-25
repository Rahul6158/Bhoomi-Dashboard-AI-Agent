/**
 * Analytics.gs
 * KPIs, chart data, employee analytics, and SLA reporting (RBAC-filtered).
 */

function computeKpis_(records) {
  var resolved = 0;
  var pending = 0;
  var pendingUnder24 = 0;
  var pendingOver48 = 0;
  var inProgress = 0;
  var onHold = 0;
  var totalResub = 0;
  var withResub = 0;
  var hoursSum = 0;
  var hoursCount = 0;
  var slaEligible = 0;
  var slaScoreSum = 0;
  var slaBreached = 0;
  var sentEligible = 0;
  var sentScoreSum = 0;
  var sentBreached = 0;
  var sentHoursSum = 0;
  var supportEligible = 0;
  var supportScoreSum = 0;
  var supportBreached = 0;
  var supportHoursSum = 0;

  for (var i = 0; i < records.length; i++) {
    var r = records[i];
    var s = String(r.fileStatus || '').toLowerCase();
    if (s === 'resolved') {
      resolved++;
      if (r.computedHours !== null && r.computedHours !== undefined) {
        hoursSum += Number(r.computedHours);
        hoursCount++;
      }
      if (r.sentToEndHours !== '' && r.sentToEndHours !== null && r.sentToEndHours !== undefined) {
        var sh = Number(r.sentToEndHours);
        if (!isNaN(sh)) {
          sentEligible++;
          sentHoursSum += sh;
          sentScoreSum += computeSlaScore_(sh);
          if (sh > 8) sentBreached++;
        }
      }
      if (r.supportHours !== '' && r.supportHours !== null && r.supportHours !== undefined) {
        var suh = Number(r.supportHours);
        if (!isNaN(suh)) {
          supportEligible++;
          supportHoursSum += suh;
          supportScoreSum += computeSlaScore_(suh);
          if (suh > 8) supportBreached++;
        }
      }
      if (r.slaCompliant !== null && r.slaCompliant !== undefined) {
        slaEligible++;
        var scoreVal = (r.slaScore !== null && r.slaScore !== undefined) ? Number(r.slaScore) : (r.slaCompliant ? 100 : 0);
        slaScoreSum += scoreVal;
        if (!r.slaCompliant) slaBreached++;
      }
    } else if (s === 'in progress') {
      inProgress++;
    } else if (s === 'on hold') {
      onHold++;
    } else {
      pending++;
      if (r.pendingAgingHours !== null && r.pendingAgingHours !== undefined) {
        if (Number(r.pendingAgingHours) < 24) pendingUnder24++;
        else if (Number(r.pendingAgingHours) > 48) pendingOver48++;
      }
    }

    var resub = Number(r.resubmissionCount) || 0;
    totalResub += resub;
    if (resub > 0) withResub++;
  }

  var total = records.length;
  return {
    totalTickets: total,
    resolvedTickets: resolved,
    pendingTickets: pending,
    pendingUnder24: pendingUnder24,
    pendingOver48: pendingOver48,
    inProgressTickets: inProgress,
    onHoldTickets: onHold,
    avgResolutionTime: hoursCount > 0 ? Math.round((hoursSum / hoursCount) * 100) / 100 : 0,
    slaAchievementPct: slaEligible > 0 ? Math.round((slaScoreSum / slaEligible) * 10) / 10 : 0,
    slaBreachedTickets: slaBreached,
    sentSlaPct: sentEligible > 0 ? Math.round((sentScoreSum / sentEligible) * 10) / 10 : 0,
    sentBreachedCount: sentBreached,
    sentAvgHours: sentEligible > 0 ? Math.round((sentHoursSum / sentEligible) * 100) / 100 : 0,
    supportSlaPct: supportEligible > 0 ? Math.round((supportScoreSum / supportEligible) * 10) / 10 : 0,
    supportBreachedCount: supportBreached,
    supportAvgHours: supportEligible > 0 ? Math.round((supportHoursSum / supportEligible) * 100) / 100 : 0,
    totalResubmissions: totalResub,
    resolutionRate: total > 0 ? Math.round((resolved / total) * 1000) / 10 : 0,
    resubmissionRate: total > 0 ? Math.round((withResub / total) * 1000) / 10 : 0,
  };
}

function getFilteredAccessibleRecords_(user, filters) {
  var all = readAllRecords_();
  var accessible = all.filter(function (r) { return canAccessRecord_(user, r); });
  return filterRecords_(accessible, filters);
}

function handleGetDashboardSummary_(user, payload, preloadedFiltered) {
  requirePermission_(user, 'view_assigned_records');
  var filtered = preloadedFiltered || getFilteredAccessibleRecords_(user, payload);
  var f1 = [];
  var f2 = [];
  for (var i = 0; i < filtered.length; i++) {
    var appStr = String(filtered[i].application || '').toLowerCase();
    if (appStr.indexOf('1.0') !== -1) f1.push(filtered[i]);
    else if (appStr.indexOf('2.0') !== -1) f2.push(filtered[i]);
  }
  return {
    role: user.role,
    kpis: computeKpis_(filtered),
    kpis1: computeKpis_(f1),
    kpis2: computeKpis_(f2),
    recentSubmissions: filtered.slice(0, 15),
  };
}

function handleGetChartData_(user, payload, preloadedFiltered) {
  requirePermission_(user, 'view_assigned_records');
  var filtered = preloadedFiltered || getFilteredAccessibleRecords_(user, payload);

  var statusMap = { Resolved: 0, Pending: 0, 'In Progress': 0, 'On Hold': 0 };
  var dailyMap = {};
  var monthlyMap = {};
  var supMap = {};
  var asgMap = {};
  var permitMap = {};
  var proposalMap = {};
  var proposalMonthlyByYear = {};
  var proposalPermitsByPeriod = {};
  var proposalIssuesByPeriod = {};
  var permitMonthlyMap = {};
  var permitMonthlyByYearMap = {};
  var permitIssueCross = {};
  var issuePermitCross = {};
  var permitIssuesByPeriod = {};
  var issuePermitsByPeriod = {};
  var issueProposalsByPeriod = {};
  var permitProposalsByPeriod = {};
  var proposalPermitIssuesByPeriod = {};
  var issuePermitProposalsByPeriod = {};
  var permitIssueProposalsByPeriod = {};
  var reasonMap = {};
  var issueMonthlyMap = {};
  var issueMonthlyByYearMap = {};
  var issueAppMonthlyByYearMap = { '1.0': {}, '2.0': {} };
  var yearsSet = {};
  var MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var resubMap = { '0 Resubmissions': 0, '1 Resubmission': 0, '2+ Resubmissions': 0 };

  for (var i = 0; i < filtered.length; i++) {
    var r = filtered[i];
    statusMap[r.fileStatus] = (statusMap[r.fileStatus] || 0) + 1;

    if (r.startDate) {
      if (!dailyMap[r.startDate]) {
        dailyMap[r.startDate] = { date: r.startDate, received: 0, resolved: 0, hoursSum: 0, hoursCount: 0 };
      }
      dailyMap[r.startDate].received++;

      var m = r.startDate.slice(0, 7);
      if (!monthlyMap[m]) {
        monthlyMap[m] = { month: m, received: 0, resolved: 0, slaScoreSum: 0, slaTotal: 0 };
      }
      monthlyMap[m].received++;
    }

    if (String(r.fileStatus).toLowerCase() === 'resolved') {
      var d = r.endDate || r.startDate;
      if (d) {
        if (!dailyMap[d]) {
          dailyMap[d] = { date: d, received: 0, resolved: 0, hoursSum: 0, hoursCount: 0 };
        }
        dailyMap[d].resolved++;
        if (r.computedHours !== null && r.computedHours !== undefined) {
          dailyMap[d].hoursSum += Number(r.computedHours);
          dailyMap[d].hoursCount++;
        }
        var rm = d.slice(0, 7);
        if (!monthlyMap[rm]) {
          monthlyMap[rm] = { month: rm, received: 0, resolved: 0, slaScoreSum: 0, slaTotal: 0 };
        }
        monthlyMap[rm].resolved++;
        if (r.slaCompliant !== null && r.slaCompliant !== undefined) {
          monthlyMap[rm].slaTotal++;
          var mScore = (r.slaScore !== null && r.slaScore !== undefined) ? Number(r.slaScore) : (r.slaCompliant ? 100 : 0);
          monthlyMap[rm].slaScoreSum += mScore;
        }
      }
    }

    var sup = r.supportedBy || 'Unassigned';
    if (!supMap[sup]) supMap[sup] = { name: sup, handled: 0, resolved: 0, pending: 0 };
    supMap[sup].handled++;
    if (String(r.fileStatus).toLowerCase() === 'resolved') supMap[sup].resolved++;
    else supMap[sup].pending++;

    var asg = r.assignedTo || 'Unassigned';
    if (!asgMap[asg]) asgMap[asg] = { name: asg, resolved: 0, pending: 0 };
    if (String(r.fileStatus).toLowerCase() === 'resolved') asgMap[asg].resolved++;
    else asgMap[asg].pending++;

    if (r.proposalCategory) {
      proposalMap[r.proposalCategory] = (proposalMap[r.proposalCategory] || 0) + 1;
      if (!proposalMonthlyByYear[r.proposalCategory]) {
        proposalMonthlyByYear[r.proposalCategory] = { all: MONTH_NAMES.map(function (mn) { return { month: mn, count: 0 }; }) };
      }
      var prYr = (r.startDate && r.startDate.length >= 4) ? r.startDate.slice(0, 4) : '';
      var prMIdx = (r.startDate && r.startDate.length >= 7) ? (Number(r.startDate.slice(5, 7)) - 1) : -1;
      var prMonth = (prMIdx >= 0 && prMIdx < 12) ? MONTH_NAMES[prMIdx] : '';
      if (prMonth) {
        proposalMonthlyByYear[r.proposalCategory].all[prMIdx].count++;
      }
      if (prYr) {
        if (!proposalMonthlyByYear[r.proposalCategory][prYr]) {
          proposalMonthlyByYear[r.proposalCategory][prYr] = MONTH_NAMES.map(function (mn) { return { month: mn, count: 0 }; });
        }
        if (prMonth) {
          proposalMonthlyByYear[r.proposalCategory][prYr][prMIdx].count++;
        }
      }
      var addPropPeriod = function (store, cat, yrKey, mKey, innerKey) {
        if (!innerKey) return;
        if (!store[cat]) store[cat] = {};
        if (!store[cat][yrKey]) store[cat][yrKey] = {};
        if (!store[cat][yrKey][mKey]) store[cat][yrKey][mKey] = {};
        store[cat][yrKey][mKey][innerKey] = (store[cat][yrKey][mKey][innerKey] || 0) + 1;
      };
      if (r.permitType) {
        addPropPeriod(proposalPermitsByPeriod, r.proposalCategory, 'all', 'all', r.permitType);
        if (prMonth) addPropPeriod(proposalPermitsByPeriod, r.proposalCategory, 'all', prMonth, r.permitType);
        if (prYr) {
          addPropPeriod(proposalPermitsByPeriod, r.proposalCategory, prYr, 'all', r.permitType);
          if (prMonth) addPropPeriod(proposalPermitsByPeriod, r.proposalCategory, prYr, prMonth, r.permitType);
        }
      }
      if (r.supportReason) {
        addPropPeriod(proposalIssuesByPeriod, r.proposalCategory, 'all', 'all', r.supportReason);
        if (prMonth) addPropPeriod(proposalIssuesByPeriod, r.proposalCategory, 'all', prMonth, r.supportReason);
        if (prYr) {
          addPropPeriod(proposalIssuesByPeriod, r.proposalCategory, prYr, 'all', r.supportReason);
          if (prMonth) addPropPeriod(proposalIssuesByPeriod, r.proposalCategory, prYr, prMonth, r.supportReason);
        }
        addPropPeriod(issueProposalsByPeriod, r.supportReason, 'all', 'all', r.proposalCategory);
        if (prMonth) addPropPeriod(issueProposalsByPeriod, r.supportReason, 'all', prMonth, r.proposalCategory);
        if (prYr) {
          addPropPeriod(issueProposalsByPeriod, r.supportReason, prYr, 'all', r.proposalCategory);
          if (prMonth) addPropPeriod(issueProposalsByPeriod, r.supportReason, prYr, prMonth, r.proposalCategory);
        }
      }
      if (r.permitType) {
        addPropPeriod(permitProposalsByPeriod, r.permitType, 'all', 'all', r.proposalCategory);
        if (prMonth) addPropPeriod(permitProposalsByPeriod, r.permitType, 'all', prMonth, r.proposalCategory);
        if (prYr) {
          addPropPeriod(permitProposalsByPeriod, r.permitType, prYr, 'all', r.proposalCategory);
          if (prMonth) addPropPeriod(permitProposalsByPeriod, r.permitType, prYr, prMonth, r.proposalCategory);
        }
      }
      if (r.permitType && r.supportReason) {
        var addTriplePeriod = function (store, k1, k2, yrKey, mKey, k3) {
          if (!store[k1]) store[k1] = {};
          if (!store[k1][k2]) store[k1][k2] = {};
          if (!store[k1][k2][yrKey]) store[k1][k2][yrKey] = {};
          if (!store[k1][k2][yrKey][mKey]) store[k1][k2][yrKey][mKey] = {};
          store[k1][k2][yrKey][mKey][k3] = (store[k1][k2][yrKey][mKey][k3] || 0) + 1;
        };
        addTriplePeriod(proposalPermitIssuesByPeriod, r.proposalCategory, r.permitType, 'all', 'all', r.supportReason);
        addTriplePeriod(issuePermitProposalsByPeriod, r.supportReason, r.permitType, 'all', 'all', r.proposalCategory);
        addTriplePeriod(permitIssueProposalsByPeriod, r.permitType, r.supportReason, 'all', 'all', r.proposalCategory);
        if (prMonth) {
          addTriplePeriod(proposalPermitIssuesByPeriod, r.proposalCategory, r.permitType, 'all', prMonth, r.supportReason);
          addTriplePeriod(issuePermitProposalsByPeriod, r.supportReason, r.permitType, 'all', prMonth, r.proposalCategory);
          addTriplePeriod(permitIssueProposalsByPeriod, r.permitType, r.supportReason, 'all', prMonth, r.proposalCategory);
        }
        if (prYr) {
          addTriplePeriod(proposalPermitIssuesByPeriod, r.proposalCategory, r.permitType, prYr, 'all', r.supportReason);
          addTriplePeriod(issuePermitProposalsByPeriod, r.supportReason, r.permitType, prYr, 'all', r.proposalCategory);
          addTriplePeriod(permitIssueProposalsByPeriod, r.permitType, r.supportReason, prYr, 'all', r.proposalCategory);
          if (prMonth) {
            addTriplePeriod(proposalPermitIssuesByPeriod, r.proposalCategory, r.permitType, prYr, prMonth, r.supportReason);
            addTriplePeriod(issuePermitProposalsByPeriod, r.supportReason, r.permitType, prYr, prMonth, r.proposalCategory);
            addTriplePeriod(permitIssueProposalsByPeriod, r.permitType, r.supportReason, prYr, prMonth, r.proposalCategory);
          }
        }
      }
    }

    if (r.permitType) {
      permitMap[r.permitType] = (permitMap[r.permitType] || 0) + 1;
      if (!permitMonthlyMap[r.permitType]) {
        permitMonthlyMap[r.permitType] = MONTH_NAMES.map(function (mn) { return { month: mn, count: 0 }; });
      }
      if (!permitMonthlyByYearMap[r.permitType]) {
        permitMonthlyByYearMap[r.permitType] = {};
      }
      if (r.startDate && r.startDate.length >= 7) {
        var pYr = r.startDate.slice(0, 4);
        yearsSet[pYr] = true;
        if (!permitMonthlyByYearMap[r.permitType][pYr]) {
          permitMonthlyByYearMap[r.permitType][pYr] = MONTH_NAMES.map(function (mn) { return { month: mn, count: 0 }; });
        }
        var pMIdx = Number(r.startDate.slice(5, 7)) - 1;
        if (pMIdx >= 0 && pMIdx < 12) {
          permitMonthlyMap[r.permitType][pMIdx].count++;
          permitMonthlyByYearMap[r.permitType][pYr][pMIdx].count++;
        }
      }
      if (r.supportReason) {
        if (!permitIssueCross[r.permitType]) permitIssueCross[r.permitType] = {};
        permitIssueCross[r.permitType][r.supportReason] = (permitIssueCross[r.permitType][r.supportReason] || 0) + 1;
        if (!issuePermitCross[r.supportReason]) issuePermitCross[r.supportReason] = {};
        issuePermitCross[r.supportReason][r.permitType] = (issuePermitCross[r.supportReason][r.permitType] || 0) + 1;

        var cYr = (r.startDate && r.startDate.length >= 4) ? r.startDate.slice(0, 4) : '';
        var cMIdx = (r.startDate && r.startDate.length >= 7) ? (Number(r.startDate.slice(5, 7)) - 1) : -1;
        var cMonth = (cMIdx >= 0 && cMIdx < 12) ? MONTH_NAMES[cMIdx] : '';

        var addPeriodCount = function (store, outerKey, yrKey, mKey, innerKey) {
          if (!store[outerKey]) store[outerKey] = {};
          if (!store[outerKey][yrKey]) store[outerKey][yrKey] = {};
          if (!store[outerKey][yrKey][mKey]) store[outerKey][yrKey][mKey] = {};
          store[outerKey][yrKey][mKey][innerKey] = (store[outerKey][yrKey][mKey][innerKey] || 0) + 1;
        };

        addPeriodCount(permitIssuesByPeriod, r.permitType, 'all', 'all', r.supportReason);
        addPeriodCount(issuePermitsByPeriod, r.supportReason, 'all', 'all', r.permitType);
        if (cMonth) {
          addPeriodCount(permitIssuesByPeriod, r.permitType, 'all', cMonth, r.supportReason);
          addPeriodCount(issuePermitsByPeriod, r.supportReason, 'all', cMonth, r.permitType);
        }
        if (cYr) {
          addPeriodCount(permitIssuesByPeriod, r.permitType, cYr, 'all', r.supportReason);
          addPeriodCount(issuePermitsByPeriod, r.supportReason, cYr, 'all', r.permitType);
          if (cMonth) {
            addPeriodCount(permitIssuesByPeriod, r.permitType, cYr, cMonth, r.supportReason);
            addPeriodCount(issuePermitsByPeriod, r.supportReason, cYr, cMonth, r.permitType);
          }
        }
      }
    }

    if (r.supportReason) {
      reasonMap[r.supportReason] = (reasonMap[r.supportReason] || 0) + 1;
      if (!issueMonthlyMap[r.supportReason]) {
        issueMonthlyMap[r.supportReason] = MONTH_NAMES.map(function (mn) { return { month: mn, count: 0 }; });
      }
      if (!issueMonthlyByYearMap[r.supportReason]) {
        issueMonthlyByYearMap[r.supportReason] = {};
      }
      if (r.startDate && r.startDate.length >= 7) {
        var yr = r.startDate.slice(0, 4);
        yearsSet[yr] = true;
        if (!issueMonthlyByYearMap[r.supportReason][yr]) {
          issueMonthlyByYearMap[r.supportReason][yr] = MONTH_NAMES.map(function (mn) { return { month: mn, count: 0 }; });
        }
        var mIdx = Number(r.startDate.slice(5, 7)) - 1;
        if (mIdx >= 0 && mIdx < 12) {
          issueMonthlyMap[r.supportReason][mIdx].count++;
          issueMonthlyByYearMap[r.supportReason][yr][mIdx].count++;
          var appStr = String(r.application || '').toLowerCase();
          var appVer = appStr.indexOf('1.0') !== -1 ? '1.0' : (appStr.indexOf('2.0') !== -1 ? '2.0' : '');
          if (appVer) {
            if (!issueAppMonthlyByYearMap[appVer][r.supportReason]) {
              issueAppMonthlyByYearMap[appVer][r.supportReason] = {};
            }
            if (!issueAppMonthlyByYearMap[appVer][r.supportReason][yr]) {
              issueAppMonthlyByYearMap[appVer][r.supportReason][yr] = MONTH_NAMES.map(function (mn) { return { month: mn, count: 0 }; });
            }
            issueAppMonthlyByYearMap[appVer][r.supportReason][yr][mIdx].count++;
          }
        }
      }
    }

    var rc = Number(r.resubmissionCount) || 0;
    if (rc === 0) resubMap['0 Resubmissions']++;
    else if (rc === 1) resubMap['1 Resubmission']++;
    else resubMap['2+ Resubmissions']++;
  }

  var dailyVolume = Object.keys(dailyMap).sort().map(function (k) {
    var d = dailyMap[k];
    return {
      date: d.date,
      received: d.received,
      resolved: d.resolved,
      avgResolutionHours: d.hoursCount > 0 ? Math.round((d.hoursSum / d.hoursCount) * 100) / 100 : 0,
    };
  });

  var monthlyTrends = Object.keys(monthlyMap).sort().map(function (k) {
    var m = monthlyMap[k];
    return {
      month: m.month,
      received: m.received,
      resolved: m.resolved,
      slaAchievementPct: m.slaTotal > 0 ? Math.round((m.slaScoreSum / m.slaTotal) * 10) / 10 : 0,
    };
  });

  var mapToSortedArr = function (obj, desc) {
    var arr = Object.keys(obj).map(function (k) { return { name: k, value: obj[k] }; });
    if (desc) arr.sort(function (a, b) { return b.value - a.value; });
    return arr;
  };

  var crossToSorted = function (crossObj) {
    var out = {};
    Object.keys(crossObj).forEach(function (k) {
      out[k] = mapToSortedArr(crossObj[k], true);
    });
    return out;
  };

  var periodCrossToSorted = function (store) {
    var out = {};
    Object.keys(store).forEach(function (outerKey) {
      out[outerKey] = {};
      Object.keys(store[outerKey]).forEach(function (yrKey) {
        out[outerKey][yrKey] = {};
        Object.keys(store[outerKey][yrKey]).forEach(function (mKey) {
          out[outerKey][yrKey][mKey] = mapToSortedArr(store[outerKey][yrKey][mKey], true);
        });
      });
    });
    return out;
  };

  var triplePeriodToSorted = function (store) {
    var out = {};
    Object.keys(store).forEach(function (k1) {
      out[k1] = periodCrossToSorted(store[k1]);
    });
    return out;
  };

  return {
    statusDistribution: mapToSortedArr(statusMap, false),
    dailyVolume: dailyVolume,
    monthlyTrends: monthlyTrends,
    employeePerformance: Object.keys(supMap).map(function (k) { return supMap[k]; }),
    permitTypeDistribution: mapToSortedArr(permitMap, true),
    proposalCategoryDistribution: mapToSortedArr(proposalMap, true),
    proposalMonthlyByYear: proposalMonthlyByYear,
    proposalPermitsByPeriod: periodCrossToSorted(proposalPermitsByPeriod),
    proposalIssuesByPeriod: periodCrossToSorted(proposalIssuesByPeriod),
    permitMonthlyBreakdown: permitMonthlyMap,
    permitMonthlyByYear: permitMonthlyByYearMap,
    permitTopIssues: crossToSorted(permitIssueCross),
    issueTopPermits: crossToSorted(issuePermitCross),
    permitIssuesByPeriod: periodCrossToSorted(permitIssuesByPeriod),
    issuePermitsByPeriod: periodCrossToSorted(issuePermitsByPeriod),
    issueProposalsByPeriod: periodCrossToSorted(issueProposalsByPeriod),
    permitProposalsByPeriod: periodCrossToSorted(permitProposalsByPeriod),
    proposalPermitIssuesByPeriod: triplePeriodToSorted(proposalPermitIssuesByPeriod),
    issuePermitProposalsByPeriod: triplePeriodToSorted(issuePermitProposalsByPeriod),
    permitIssueProposalsByPeriod: triplePeriodToSorted(permitIssueProposalsByPeriod),
    supportReasonDistribution: mapToSortedArr(reasonMap, true),
    issueMonthlyBreakdown: issueMonthlyMap,
    issueMonthlyByYear: issueMonthlyByYearMap,
    issueAppMonthlyByYear: issueAppMonthlyByYearMap,
    availableYears: Object.keys(yearsSet).sort().reverse(),
    resubmissionAnalytics: mapToSortedArr(resubMap, false),
    assignedWorkload: Object.keys(asgMap).map(function (k) { return asgMap[k]; }),
  };
}

function handleGetEmployeeAnalytics_(user, payload, preloadedFiltered) {
  requirePermission_(user, 'view_assigned_records');
  var filtered = preloadedFiltered || getFilteredAccessibleRecords_(user, payload);
  var sup = {};
  var asg = {};
  var MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var empMonthlyByYear = {};
  var empAppMonthlyByYear = { '1.0': {}, '2.0': {} };
  var empIssuesByPeriod = {};
  var empPermitsByPeriod = {};
  var empYearsSet = {};

  var addEmpPeriodCount = function (store, empName, yrKey, mKey, itemKey) {
    if (!itemKey) return;
    if (!store[empName]) store[empName] = {};
    if (!store[empName][yrKey]) store[empName][yrKey] = {};
    if (!store[empName][yrKey][mKey]) store[empName][yrKey][mKey] = {};
    store[empName][yrKey][mKey][itemKey] = (store[empName][yrKey][mKey][itemKey] || 0) + 1;
  };

  for (var i = 0; i < filtered.length; i++) {
    var r = filtered[i];
    var sName = r.supportedBy || 'Unassigned';
    if (!sup[sName]) {
      sup[sName] = {
        employeeName: sName,
        totalHandled: 0,
        resolvedTickets: 0,
        pendingTickets: 0,
        inProgressTickets: 0,
        hoursSum: 0,
        hoursCount: 0,
        slaScoreSum: 0,
        slaEligible: 0,
        resubmissionCount: 0,
        days: {},
        months: {},
      };
    }
    var s = sup[sName];
    s.totalHandled++;
    if (r.startDate) {
      s.days[r.startDate] = true;
      s.months[r.startDate.slice(0, 7)] = true;
    }
    if (r.fileStatus === 'Resolved') {
      s.resolvedTickets++;
      if (r.computedHours !== null && r.computedHours !== undefined) {
        s.hoursSum += Number(r.computedHours);
        s.hoursCount++;
      }
      if (r.slaCompliant !== null && r.slaCompliant !== undefined) {
        s.slaEligible++;
        var empScore = (r.slaScore !== null && r.slaScore !== undefined) ? Number(r.slaScore) : (r.slaCompliant ? 100 : 0);
        s.slaScoreSum += empScore;
      }
    } else if (r.fileStatus === 'In Progress') {
      s.inProgressTickets++;
    } else {
      s.pendingTickets++;
    }
    s.resubmissionCount += Number(r.resubmissionCount) || 0;

    if (!empMonthlyByYear[sName]) {
      empMonthlyByYear[sName] = { all: MONTH_NAMES.map(function (mn) { return { month: mn, count: 0 }; }) };
    }
    var eYr = (r.startDate && r.startDate.length >= 4) ? r.startDate.slice(0, 4) : '';
    var eMIdx = (r.startDate && r.startDate.length >= 7) ? (Number(r.startDate.slice(5, 7)) - 1) : -1;
    var eMonth = (eMIdx >= 0 && eMIdx < 12) ? MONTH_NAMES[eMIdx] : '';
    if (eMonth) {
      empMonthlyByYear[sName].all[eMIdx].count++;
    }
    if (eYr) {
      empYearsSet[eYr] = true;
      if (!empMonthlyByYear[sName][eYr]) {
        empMonthlyByYear[sName][eYr] = MONTH_NAMES.map(function (mn) { return { month: mn, count: 0 }; });
      }
      if (eMonth) {
        empMonthlyByYear[sName][eYr][eMIdx].count++;
        var empAppStr = String(r.application || '').toLowerCase();
        var empAppVer = empAppStr.indexOf('1.0') !== -1 ? '1.0' : (empAppStr.indexOf('2.0') !== -1 ? '2.0' : '');
        if (empAppVer) {
          if (!empAppMonthlyByYear[empAppVer][sName]) {
            empAppMonthlyByYear[empAppVer][sName] = {};
          }
          if (!empAppMonthlyByYear[empAppVer][sName][eYr]) {
            empAppMonthlyByYear[empAppVer][sName][eYr] = MONTH_NAMES.map(function (mn) { return { month: mn, count: 0 }; });
          }
          empAppMonthlyByYear[empAppVer][sName][eYr][eMIdx].count++;
        }
      }
    }

    if (r.supportReason) {
      addEmpPeriodCount(empIssuesByPeriod, sName, 'all', 'all', r.supportReason);
      if (eMonth) addEmpPeriodCount(empIssuesByPeriod, sName, 'all', eMonth, r.supportReason);
      if (eYr) {
        addEmpPeriodCount(empIssuesByPeriod, sName, eYr, 'all', r.supportReason);
        if (eMonth) addEmpPeriodCount(empIssuesByPeriod, sName, eYr, eMonth, r.supportReason);
      }
    }
    if (r.permitType) {
      addEmpPeriodCount(empPermitsByPeriod, sName, 'all', 'all', r.permitType);
      if (eMonth) addEmpPeriodCount(empPermitsByPeriod, sName, 'all', eMonth, r.permitType);
      if (eYr) {
        addEmpPeriodCount(empPermitsByPeriod, sName, eYr, 'all', r.permitType);
        if (eMonth) addEmpPeriodCount(empPermitsByPeriod, sName, eYr, eMonth, r.permitType);
      }
    }

    if (r.assignedTo) {
      var aName = r.assignedTo;
      if (!asg[aName]) {
        asg[aName] = {
          employeeName: aName,
          totalAssigned: 0,
          resolvedTickets: 0,
          pendingTickets: 0,
          inProgressTickets: 0,
          resubmissionCount: 0,
        };
      }
      asg[aName].totalAssigned++;
      if (r.fileStatus === 'Resolved') asg[aName].resolvedTickets++;
      else if (r.fileStatus === 'In Progress') asg[aName].inProgressTickets++;
      else asg[aName].pendingTickets++;
      asg[aName].resubmissionCount += Number(r.resubmissionCount) || 0;
    }
  }

  var supportPerformance = Object.keys(sup).map(function (k) {
    var s = sup[k];
    var daysCount = Object.keys(s.days).length || 1;
    var monthsCount = Object.keys(s.months).length || 1;
    var avgResolutionTime = s.hoursCount > 0 ? Math.round((s.hoursSum / s.hoursCount) * 100) / 100 : 0;
    var slaAchievementPct = s.slaEligible > 0 ? Math.round((s.slaScoreSum / s.slaEligible) * 10) / 10 : 0;
    var resRate = s.totalHandled > 0 ? (s.resolvedTickets / s.totalHandled) * 100 : 0;
    return {
      employeeName: s.employeeName,
      totalHandled: s.totalHandled,
      resolvedTickets: s.resolvedTickets,
      pendingTickets: s.pendingTickets,
      inProgressTickets: s.inProgressTickets,
      avgResolutionTime: avgResolutionTime,
      slaAchievementPct: slaAchievementPct,
      resubmissionCount: s.resubmissionCount,
      dailyWorkload: Math.round((s.totalHandled / daysCount) * 10) / 10,
      monthlyWorkload: Math.round((s.totalHandled / monthsCount) * 10) / 10,
      productivityIndex: Math.round((slaAchievementPct * 0.5 + resRate * 0.5) * 10) / 10,
    };
  });

  var sortPeriodMap = function (store) {
    var out = {};
    Object.keys(store).forEach(function (empKey) {
      out[empKey] = {};
      Object.keys(store[empKey]).forEach(function (yrKey) {
        out[empKey][yrKey] = {};
        Object.keys(store[empKey][yrKey]).forEach(function (mKey) {
          out[empKey][yrKey][mKey] = Object.keys(store[empKey][yrKey][mKey])
            .map(function (k) { return { name: k, value: store[empKey][yrKey][mKey][k] }; })
            .sort(function (a, b) { return b.value - a.value; });
        });
      });
    });
    return out;
  };

  return {
    supportPerformance: supportPerformance,
    assignedPerformance: Object.keys(asg).map(function (k) { return asg[k]; }),
    empMonthlyByYear: empMonthlyByYear,
    empAppMonthlyByYear: empAppMonthlyByYear,
    empIssuesByPeriod: sortPeriodMap(empIssuesByPeriod),
    empPermitsByPeriod: sortPeriodMap(empPermitsByPeriod),
    availableYears: Object.keys(empYearsSet).sort().reverse(),
  };
}

function handleGetSLAReport_(user, payload) {
  requirePermission_(user, 'view_assigned_records');
  var filtered = getFilteredAccessibleRecords_(user, payload);
  var breachedTickets = filtered.filter(function (r) { return r.slaBreached; });
  var pendingAgingTickets = filtered.filter(function (r) { return String(r.fileStatus).toLowerCase() !== 'resolved'; });
  var eligible = filtered.filter(function (r) {
    return String(r.fileStatus).toLowerCase() === 'resolved' && r.slaCompliant !== null && r.slaCompliant !== undefined;
  });
  var compliant = eligible.filter(function (r) { return r.slaCompliant; }).length;
  var slaScoreSum = eligible.reduce(function (sum, r) {
    return sum + ((r.slaScore !== null && r.slaScore !== undefined) ? Number(r.slaScore) : (r.slaCompliant ? 100 : 0));
  }, 0);

  var bandCounts = {};
  SLA_BANDS.forEach(function (b) { bandCounts[b.label] = 0; });
  filtered.forEach(function (r) {
    if (bandCounts[r.sla] !== undefined) bandCounts[r.sla]++;
  });

  return {
    slaAchievementPct: eligible.length > 0 ? Math.round((slaScoreSum / eligible.length) * 10) / 10 : 0,
    eligibleResolved: eligible.length,
    compliantCount: compliant,
    breachedCount: breachedTickets.length,
    bandBreakdown: SLA_BANDS.map(function (b) {
      return { label: b.label, compliant: b.compliant, count: bandCounts[b.label] || 0 };
    }),
    breachedTickets: breachedTickets,
    pendingAgingTickets: pendingAgingTickets,
  };
}

function handleGetDashboardBundle_(user, payload) {
  requirePermission_(user, 'view_assigned_records');
  payload = payload || {};
  var filters = payload.filters || payload;
  var filtered = getFilteredAccessibleRecords_(user, filters);

  var summary = handleGetDashboardSummary_(user, filters, filtered);
  var charts = handleGetChartData_(user, filters, filtered);
  var employeeAnalytics = handleGetEmployeeAnalytics_(user, filters, filtered);

  var trackingParams = Object.assign({}, filters, payload.tracking || {}, {
    groupByFile: true,
    sortBy: 'startDate',
    sortDir: 'desc',
  });
  var tracking = handleSearchRecords_(user, trackingParams, filtered);

  return {
    summary: summary,
    charts: charts,
    employeeAnalytics: employeeAnalytics,
    tracking: tracking,
  };
}
