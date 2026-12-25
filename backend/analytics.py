from typing import Any, Dict, List, Optional

from config import SLA_BANDS
from csv_store import can_access_record, filter_records, read_all_records, search_records
from sla import compute_sla_score

MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def compute_kpis(records: List[Dict[str, Any]]) -> Dict[str, Any]:
    resolved = 0
    pending = 0
    pending_under_24 = 0
    pending_over_48 = 0
    in_progress = 0
    on_hold = 0
    total_resub = 0
    with_resub = 0
    hours_sum = 0.0
    hours_count = 0
    sla_eligible = 0
    sla_score_sum = 0.0
    sla_breached = 0
    sent_eligible = 0
    sent_score_sum = 0.0
    sent_breached = 0
    sent_hours_sum = 0.0
    support_eligible = 0
    support_score_sum = 0.0
    support_breached = 0
    support_hours_sum = 0.0

    for r in records:
        s = str(r.get("fileStatus") or "").lower()
        if s == "resolved":
            resolved += 1
            ch = r.get("computedHours")
            if ch is not None and ch != "":
                hours_sum += float(ch)
                hours_count += 1

            sh = r.get("sentToEndHours")
            if sh is not None and sh != "":
                sh_f = float(sh)
                sent_eligible += 1
                sent_hours_sum += sh_f
                sent_score_sum += compute_sla_score(sh_f) or 0.0
                if sh_f > 8:
                    sent_breached += 1

            suh = r.get("supportHours")
            if suh is not None and suh != "":
                suh_f = float(suh)
                support_eligible += 1
                support_hours_sum += suh_f
                support_score_sum += compute_sla_score(suh_f) or 0.0
                if suh_f > 8:
                    support_breached += 1

            if r.get("slaCompliant") is not None:
                sla_eligible += 1
                score_val = (
                    float(r["slaScore"])
                    if r.get("slaScore") is not None
                    else (100.0 if r.get("slaCompliant") else 0.0)
                )
                sla_score_sum += score_val
                if not r.get("slaCompliant"):
                    sla_breached += 1
        elif s == "in progress":
            in_progress += 1
        elif s == "on hold":
            on_hold += 1
        else:
            pending += 1
            pa = r.get("pendingAgingHours")
            if pa is not None:
                if float(pa) < 24:
                    pending_under_24 += 1
                elif float(pa) > 48:
                    pending_over_48 += 1

        resub = int(r.get("resubmissionCount") or 0)
        total_resub += resub
        if resub > 0:
            with_resub += 1

    total = len(records)
    return {
        "totalTickets": total,
        "resolvedTickets": resolved,
        "pendingTickets": pending,
        "pendingUnder24": pending_under_24,
        "pendingOver48": pending_over_48,
        "inProgressTickets": in_progress,
        "onHoldTickets": on_hold,
        "avgResolutionTime": round(hours_sum / hours_count, 2) if hours_count > 0 else 0,
        "slaAchievementPct": round(sla_score_sum / sla_eligible, 1) if sla_eligible > 0 else 0,
        "slaBreachedTickets": sla_breached,
        "sentSlaPct": round(sent_score_sum / sent_eligible, 1) if sent_eligible > 0 else 0,
        "sentBreachedCount": sent_breached,
        "sentAvgHours": round(sent_hours_sum / sent_eligible, 2) if sent_eligible > 0 else 0,
        "supportSlaPct": round(support_score_sum / support_eligible, 1) if support_eligible > 0 else 0,
        "supportBreachedCount": support_breached,
        "supportAvgHours": round(support_hours_sum / support_eligible, 2) if support_eligible > 0 else 0,
        "totalResubmissions": total_resub,
        "resolutionRate": round((resolved / total) * 100, 1) if total > 0 else 0,
        "resubmissionRate": round((with_resub / total) * 100, 1) if total > 0 else 0,
    }


def get_filtered_accessible_records(user: Dict[str, Any], filters: Optional[Dict[str, Any]]) -> List[Dict[str, Any]]:
    all_recs = read_all_records()
    accessible = [r for r in all_recs if can_access_record(user, r)]
    return filter_records(accessible, filters)


def get_dashboard_summary(
    user: Dict[str, Any],
    payload: Optional[Dict[str, Any]] = None,
    preloaded_filtered: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    filtered = preloaded_filtered if preloaded_filtered is not None else get_filtered_accessible_records(user, payload)
    f1 = [r for r in filtered if "1.0" in str(r.get("application") or "").lower()]
    f2 = [r for r in filtered if "2.0" in str(r.get("application") or "").lower()]
    return {
        "role": user.get("role"),
        "kpis": compute_kpis(filtered),
        "kpis1": compute_kpis(f1),
        "kpis2": compute_kpis(f2),
        "recentSubmissions": filtered[:15],
    }


def _blank_months() -> List[Dict[str, Any]]:
    return [{"month": mn, "count": 0} for mn in MONTH_NAMES]


def _map_to_sorted_arr(obj: Dict[str, int], desc: bool = True) -> List[Dict[str, Any]]:
    arr = [{"name": k, "value": v} for k, v in obj.items()]
    if desc:
        arr.sort(key=lambda x: x["value"], reverse=True)
    return arr


def _cross_to_sorted(cross: Dict[str, Dict[str, int]]) -> Dict[str, List[Dict[str, Any]]]:
    return {k: _map_to_sorted_arr(v, True) for k, v in cross.items()}


def _period_cross_to_sorted(store: Dict[str, Dict[str, Dict[str, Dict[str, int]]]]) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for outer_k, yr_map in store.items():
        out[outer_k] = {}
        for yr_k, m_map in yr_map.items():
            out[outer_k][yr_k] = {}
            for m_k, inner_map in m_map.items():
                out[outer_k][yr_k][m_k] = _map_to_sorted_arr(inner_map, True)
    return out


def _triple_period_to_sorted(store: Dict[str, Any]) -> Dict[str, Any]:
    return {k1: _period_cross_to_sorted(v) for k1, v in store.items()}


def _add_period_count(store: Dict[str, Any], outer_k: str, yr_k: str, m_k: str, inner_k: str) -> None:
    if not inner_k:
        return
    yr_map = store.setdefault(outer_k, {})
    m_map = yr_map.setdefault(yr_k, {})
    inner_map = m_map.setdefault(m_k, {})
    inner_map[inner_k] = inner_map.get(inner_k, 0) + 1


def _add_triple_period(store: Dict[str, Any], k1: str, k2: str, yr_k: str, m_k: str, k3: str) -> None:
    k2_map = store.setdefault(k1, {})
    yr_map = k2_map.setdefault(k2, {})
    m_map = yr_map.setdefault(yr_k, {})
    inner_map = m_map.setdefault(m_k, {})
    inner_map[k3] = inner_map.get(k3, 0) + 1


def get_chart_data(
    user: Dict[str, Any],
    payload: Optional[Dict[str, Any]] = None,
    preloaded_filtered: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    filtered = preloaded_filtered if preloaded_filtered is not None else get_filtered_accessible_records(user, payload)

    status_map: Dict[str, int] = {"Resolved": 0, "Pending": 0, "In Progress": 0, "On Hold": 0}
    daily_map: Dict[str, Dict[str, Any]] = {}
    monthly_map: Dict[str, Dict[str, Any]] = {}
    sup_map: Dict[str, Dict[str, Any]] = {}
    asg_map: Dict[str, Dict[str, Any]] = {}
    permit_map: Dict[str, int] = {}
    proposal_map: Dict[str, int] = {}
    proposal_monthly_by_year: Dict[str, Dict[str, List[Dict[str, Any]]]] = {}
    proposal_permits_by_period: Dict[str, Any] = {}
    proposal_issues_by_period: Dict[str, Any] = {}
    permit_monthly_map: Dict[str, List[Dict[str, Any]]] = {}
    permit_monthly_by_year_map: Dict[str, Dict[str, List[Dict[str, Any]]]] = {}
    permit_issue_cross: Dict[str, Dict[str, int]] = {}
    issue_permit_cross: Dict[str, Dict[str, int]] = {}
    permit_issues_by_period: Dict[str, Any] = {}
    issue_permits_by_period: Dict[str, Any] = {}
    issue_proposals_by_period: Dict[str, Any] = {}
    permit_proposals_by_period: Dict[str, Any] = {}
    proposal_permit_issues_by_period: Dict[str, Any] = {}
    issue_permit_proposals_by_period: Dict[str, Any] = {}
    permit_issue_proposals_by_period: Dict[str, Any] = {}
    reason_map: Dict[str, int] = {}
    issue_monthly_map: Dict[str, List[Dict[str, Any]]] = {}
    issue_monthly_by_year_map: Dict[str, Dict[str, List[Dict[str, Any]]]] = {}
    issue_app_monthly_by_year_map: Dict[str, Dict[str, Dict[str, List[Dict[str, Any]]]]] = {"1.0": {}, "2.0": {}}
    years_set = set()
    resub_map = {"0 Resubmissions": 0, "1 Resubmission": 0, "2+ Resubmissions": 0}

    for r in filtered:
        fs = r.get("fileStatus") or "Pending"
        status_map[fs] = status_map.get(fs, 0) + 1

        start_date = r.get("startDate") or ""
        if start_date:
            dm = daily_map.setdefault(
                start_date, {"date": start_date, "received": 0, "resolved": 0, "hoursSum": 0.0, "hoursCount": 0}
            )
            dm["received"] += 1

            m = start_date[:7]
            mm = monthly_map.setdefault(
                m, {"month": m, "received": 0, "resolved": 0, "slaScoreSum": 0.0, "slaTotal": 0}
            )
            mm["received"] += 1

        if str(fs).lower() == "resolved":
            d = r.get("endDate") or start_date
            if d:
                dm = daily_map.setdefault(
                    d, {"date": d, "received": 0, "resolved": 0, "hoursSum": 0.0, "hoursCount": 0}
                )
                dm["resolved"] += 1
                if r.get("computedHours") is not None:
                    dm["hoursSum"] += float(r["computedHours"])
                    dm["hoursCount"] += 1

                rm = d[:7]
                mm = monthly_map.setdefault(
                    rm, {"month": rm, "received": 0, "resolved": 0, "slaScoreSum": 0.0, "slaTotal": 0}
                )
                mm["resolved"] += 1
                if r.get("slaCompliant") is not None:
                    mm["slaTotal"] += 1
                    m_score = (
                        float(r["slaScore"])
                        if r.get("slaScore") is not None
                        else (100.0 if r.get("slaCompliant") else 0.0)
                    )
                    mm["slaScoreSum"] += m_score

        sup = r.get("supportedBy") or "Unassigned"
        sm = sup_map.setdefault(sup, {"name": sup, "handled": 0, "resolved": 0, "pending": 0})
        sm["handled"] += 1
        if str(fs).lower() == "resolved":
            sm["resolved"] += 1
        else:
            sm["pending"] += 1

        asg = r.get("assignedTo") or "Unassigned"
        am = asg_map.setdefault(asg, {"name": asg, "resolved": 0, "pending": 0})
        if str(fs).lower() == "resolved":
            am["resolved"] += 1
        else:
            am["pending"] += 1

        yr = start_date[:4] if len(start_date) >= 4 else ""
        m_idx = (int(start_date[5:7]) - 1) if (len(start_date) >= 7 and start_date[5:7].isdigit()) else -1
        m_name = MONTH_NAMES[m_idx] if (0 <= m_idx < 12) else ""

        prop_cat = r.get("proposalCategory") or ""
        permit_type = r.get("permitType") or ""
        support_reason = r.get("supportReason") or ""

        if prop_cat:
            proposal_map[prop_cat] = proposal_map.get(prop_cat, 0) + 1
            pmb = proposal_monthly_by_year.setdefault(prop_cat, {"all": _blank_months()})
            if m_name:
                pmb["all"][m_idx]["count"] += 1
            if yr:
                pmb.setdefault(yr, _blank_months())
                if m_name:
                    pmb[yr][m_idx]["count"] += 1

            if permit_type:
                _add_period_count(proposal_permits_by_period, prop_cat, "all", "all", permit_type)
                if m_name:
                    _add_period_count(proposal_permits_by_period, prop_cat, "all", m_name, permit_type)
                if yr:
                    _add_period_count(proposal_permits_by_period, prop_cat, yr, "all", permit_type)
                    if m_name:
                        _add_period_count(proposal_permits_by_period, prop_cat, yr, m_name, permit_type)

                _add_period_count(permit_proposals_by_period, permit_type, "all", "all", prop_cat)
                if m_name:
                    _add_period_count(permit_proposals_by_period, permit_type, "all", m_name, prop_cat)
                if yr:
                    _add_period_count(permit_proposals_by_period, permit_type, yr, "all", prop_cat)
                    if m_name:
                        _add_period_count(permit_proposals_by_period, permit_type, yr, m_name, prop_cat)

            if support_reason:
                _add_period_count(proposal_issues_by_period, prop_cat, "all", "all", support_reason)
                if m_name:
                    _add_period_count(proposal_issues_by_period, prop_cat, "all", m_name, support_reason)
                if yr:
                    _add_period_count(proposal_issues_by_period, prop_cat, yr, "all", support_reason)
                    if m_name:
                        _add_period_count(proposal_issues_by_period, prop_cat, yr, m_name, support_reason)

                _add_period_count(issue_proposals_by_period, support_reason, "all", "all", prop_cat)
                if m_name:
                    _add_period_count(issue_proposals_by_period, support_reason, "all", m_name, prop_cat)
                if yr:
                    _add_period_count(issue_proposals_by_period, support_reason, yr, "all", prop_cat)
                    if m_name:
                        _add_period_count(issue_proposals_by_period, support_reason, yr, m_name, prop_cat)

            if permit_type and support_reason:
                _add_triple_period(proposal_permit_issues_by_period, prop_cat, permit_type, "all", "all", support_reason)
                _add_triple_period(issue_permit_proposals_by_period, support_reason, permit_type, "all", "all", prop_cat)
                _add_triple_period(permit_issue_proposals_by_period, permit_type, support_reason, "all", "all", prop_cat)
                if m_name:
                    _add_triple_period(proposal_permit_issues_by_period, prop_cat, permit_type, "all", m_name, support_reason)
                    _add_triple_period(issue_permit_proposals_by_period, support_reason, permit_type, "all", m_name, prop_cat)
                    _add_triple_period(permit_issue_proposals_by_period, permit_type, support_reason, "all", m_name, prop_cat)
                if yr:
                    _add_triple_period(proposal_permit_issues_by_period, prop_cat, permit_type, yr, "all", support_reason)
                    _add_triple_period(issue_permit_proposals_by_period, support_reason, permit_type, yr, "all", prop_cat)
                    _add_triple_period(permit_issue_proposals_by_period, permit_type, support_reason, yr, "all", prop_cat)
                    if m_name:
                        _add_triple_period(proposal_permit_issues_by_period, prop_cat, permit_type, yr, m_name, support_reason)
                        _add_triple_period(issue_permit_proposals_by_period, support_reason, permit_type, yr, m_name, prop_cat)
                        _add_triple_period(permit_issue_proposals_by_period, permit_type, support_reason, yr, m_name, prop_cat)

        if permit_type:
            permit_map[permit_type] = permit_map.get(permit_type, 0) + 1
            permit_monthly_map.setdefault(permit_type, _blank_months())
            permit_monthly_by_year_map.setdefault(permit_type, {})
            if yr and m_name:
                years_set.add(yr)
                permit_monthly_by_year_map[permit_type].setdefault(yr, _blank_months())
                permit_monthly_map[permit_type][m_idx]["count"] += 1
                permit_monthly_by_year_map[permit_type][yr][m_idx]["count"] += 1

            if support_reason:
                pic = permit_issue_cross.setdefault(permit_type, {})
                pic[support_reason] = pic.get(support_reason, 0) + 1
                ipc = issue_permit_cross.setdefault(support_reason, {})
                ipc[permit_type] = ipc.get(permit_type, 0) + 1

                _add_period_count(permit_issues_by_period, permit_type, "all", "all", support_reason)
                _add_period_count(issue_permits_by_period, support_reason, "all", "all", permit_type)
                if m_name:
                    _add_period_count(permit_issues_by_period, permit_type, "all", m_name, support_reason)
                    _add_period_count(issue_permits_by_period, support_reason, "all", m_name, permit_type)
                if yr:
                    _add_period_count(permit_issues_by_period, permit_type, yr, "all", support_reason)
                    _add_period_count(issue_permits_by_period, support_reason, yr, "all", permit_type)
                    if m_name:
                        _add_period_count(permit_issues_by_period, permit_type, yr, m_name, support_reason)
                        _add_period_count(issue_permits_by_period, support_reason, yr, m_name, permit_type)

        if support_reason:
            reason_map[support_reason] = reason_map.get(support_reason, 0) + 1
            issue_monthly_map.setdefault(support_reason, _blank_months())
            issue_monthly_by_year_map.setdefault(support_reason, {})
            if yr and m_name:
                years_set.add(yr)
                issue_monthly_by_year_map[support_reason].setdefault(yr, _blank_months())
                issue_monthly_map[support_reason][m_idx]["count"] += 1
                issue_monthly_by_year_map[support_reason][yr][m_idx]["count"] += 1

                app_str = str(r.get("application") or "").lower()
                app_ver = "1.0" if "1.0" in app_str else ("2.0" if "2.0" in app_str else "")
                if app_ver:
                    issue_app_monthly_by_year_map[app_ver].setdefault(support_reason, {}).setdefault(yr, _blank_months())
                    issue_app_monthly_by_year_map[app_ver][support_reason][yr][m_idx]["count"] += 1

        rc = int(r.get("resubmissionCount") or 0)
        if rc == 0:
            resub_map["0 Resubmissions"] += 1
        elif rc == 1:
            resub_map["1 Resubmission"] += 1
        else:
            resub_map["2+ Resubmissions"] += 1

    daily_volume = [
        {
            "date": d["date"],
            "received": d["received"],
            "resolved": d["resolved"],
            "avgResolutionHours": round(d["hoursSum"] / d["hoursCount"], 2) if d["hoursCount"] > 0 else 0,
        }
        for d in (daily_map[k] for k in sorted(daily_map.keys()))
    ]

    monthly_trends = [
        {
            "month": m["month"],
            "received": m["received"],
            "resolved": m["resolved"],
            "slaAchievementPct": round(m["slaScoreSum"] / m["slaTotal"], 1) if m["slaTotal"] > 0 else 0,
        }
        for m in (monthly_map[k] for k in sorted(monthly_map.keys()))
    ]

    return {
        "statusDistribution": _map_to_sorted_arr(status_map, False),
        "dailyVolume": daily_volume,
        "monthlyTrends": monthly_trends,
        "employeePerformance": list(sup_map.values()),
        "permitTypeDistribution": _map_to_sorted_arr(permit_map, True),
        "proposalCategoryDistribution": _map_to_sorted_arr(proposal_map, True),
        "proposalMonthlyByYear": proposal_monthly_by_year,
        "proposalPermitsByPeriod": _period_cross_to_sorted(proposal_permits_by_period),
        "proposalIssuesByPeriod": _period_cross_to_sorted(proposal_issues_by_period),
        "permitMonthlyBreakdown": permit_monthly_map,
        "permitMonthlyByYear": permit_monthly_by_year_map,
        "permitTopIssues": _cross_to_sorted(permit_issue_cross),
        "issueTopPermits": _cross_to_sorted(issue_permit_cross),
        "permitIssuesByPeriod": _period_cross_to_sorted(permit_issues_by_period),
        "issuePermitsByPeriod": _period_cross_to_sorted(issue_permits_by_period),
        "issueProposalsByPeriod": _period_cross_to_sorted(issue_proposals_by_period),
        "permitProposalsByPeriod": _period_cross_to_sorted(permit_proposals_by_period),
        "proposalPermitIssuesByPeriod": _triple_period_to_sorted(proposal_permit_issues_by_period),
        "issuePermitProposalsByPeriod": _triple_period_to_sorted(issue_permit_proposals_by_period),
        "permitIssueProposalsByPeriod": _triple_period_to_sorted(permit_issue_proposals_by_period),
        "supportReasonDistribution": _map_to_sorted_arr(reason_map, True),
        "issueMonthlyBreakdown": issue_monthly_map,
        "issueMonthlyByYear": issue_monthly_by_year_map,
        "issueAppMonthlyByYear": issue_app_monthly_by_year_map,
        "availableYears": sorted(years_set, reverse=True),
        "resubmissionAnalytics": _map_to_sorted_arr(resub_map, False),
        "assignedWorkload": list(asg_map.values()),
    }


def get_employee_analytics(
    user: Dict[str, Any],
    payload: Optional[Dict[str, Any]] = None,
    preloaded_filtered: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    filtered = preloaded_filtered if preloaded_filtered is not None else get_filtered_accessible_records(user, payload)
    sup: Dict[str, Dict[str, Any]] = {}
    asg: Dict[str, Dict[str, Any]] = {}
    emp_monthly_by_year: Dict[str, Dict[str, List[Dict[str, Any]]]] = {}
    emp_app_monthly_by_year: Dict[str, Dict[str, Dict[str, List[Dict[str, Any]]]]] = {"1.0": {}, "2.0": {}}
    emp_issues_by_period: Dict[str, Any] = {}
    emp_permits_by_period: Dict[str, Any] = {}
    emp_years_set = set()

    for r in filtered:
        s_name = r.get("supportedBy") or "Unassigned"
        if s_name not in sup:
            sup[s_name] = {
                "employeeName": s_name,
                "totalHandled": 0,
                "resolvedTickets": 0,
                "pendingTickets": 0,
                "inProgressTickets": 0,
                "hoursSum": 0.0,
                "hoursCount": 0,
                "slaScoreSum": 0.0,
                "slaEligible": 0,
                "resubmissionCount": 0,
                "days": set(),
                "months": set(),
            }
        s = sup[s_name]
        s["totalHandled"] += 1
        start_date = r.get("startDate") or ""
        if start_date:
            s["days"].add(start_date)
            s["months"].add(start_date[:7])

        fs = r.get("fileStatus") or ""
        if fs == "Resolved":
            s["resolvedTickets"] += 1
            if r.get("computedHours") is not None:
                s["hoursSum"] += float(r["computedHours"])
                s["hoursCount"] += 1
            if r.get("slaCompliant") is not None:
                s["slaEligible"] += 1
                emp_score = (
                    float(r["slaScore"])
                    if r.get("slaScore") is not None
                    else (100.0 if r.get("slaCompliant") else 0.0)
                )
                s["slaScoreSum"] += emp_score
        elif fs == "In Progress":
            s["inProgressTickets"] += 1
        else:
            s["pendingTickets"] += 1
        s["resubmissionCount"] += int(r.get("resubmissionCount") or 0)

        emb = emp_monthly_by_year.setdefault(s_name, {"all": _blank_months()})
        e_yr = start_date[:4] if len(start_date) >= 4 else ""
        e_m_idx = (int(start_date[5:7]) - 1) if (len(start_date) >= 7 and start_date[5:7].isdigit()) else -1
        e_month = MONTH_NAMES[e_m_idx] if (0 <= e_m_idx < 12) else ""
        if e_month:
            emb["all"][e_m_idx]["count"] += 1
        if e_yr:
            emp_years_set.add(e_yr)
            emb.setdefault(e_yr, _blank_months())
            if e_month:
                emb[e_yr][e_m_idx]["count"] += 1
                app_str = str(r.get("application") or "").lower()
                app_ver = "1.0" if "1.0" in app_str else ("2.0" if "2.0" in app_str else "")
                if app_ver:
                    emp_app_monthly_by_year[app_ver].setdefault(s_name, {}).setdefault(e_yr, _blank_months())
                    emp_app_monthly_by_year[app_ver][s_name][e_yr][e_m_idx]["count"] += 1

        sr = r.get("supportReason") or ""
        if sr:
            _add_period_count(emp_issues_by_period, s_name, "all", "all", sr)
            if e_month:
                _add_period_count(emp_issues_by_period, s_name, "all", e_month, sr)
            if e_yr:
                _add_period_count(emp_issues_by_period, s_name, e_yr, "all", sr)
                if e_month:
                    _add_period_count(emp_issues_by_period, s_name, e_yr, e_month, sr)

        pt = r.get("permitType") or ""
        if pt:
            _add_period_count(emp_permits_by_period, s_name, "all", "all", pt)
            if e_month:
                _add_period_count(emp_permits_by_period, s_name, "all", e_month, pt)
            if e_yr:
                _add_period_count(emp_permits_by_period, s_name, e_yr, "all", pt)
                if e_month:
                    _add_period_count(emp_permits_by_period, s_name, e_yr, e_month, pt)

        a_name = r.get("assignedTo") or ""
        if a_name:
            a = asg.setdefault(
                a_name,
                {
                    "employeeName": a_name,
                    "totalAssigned": 0,
                    "resolvedTickets": 0,
                    "pendingTickets": 0,
                    "inProgressTickets": 0,
                    "resubmissionCount": 0,
                },
            )
            a["totalAssigned"] += 1
            if fs == "Resolved":
                a["resolvedTickets"] += 1
            elif fs == "In Progress":
                a["inProgressTickets"] += 1
            else:
                a["pendingTickets"] += 1
            a["resubmissionCount"] += int(r.get("resubmissionCount") or 0)

    support_performance = []
    for s in sup.values():
        days_count = len(s["days"]) or 1
        months_count = len(s["months"]) or 1
        avg_res = round(s["hoursSum"] / s["hoursCount"], 2) if s["hoursCount"] > 0 else 0
        sla_pct = round(s["slaScoreSum"] / s["slaEligible"], 1) if s["slaEligible"] > 0 else 0
        res_rate = (s["resolvedTickets"] / s["totalHandled"]) * 100 if s["totalHandled"] > 0 else 0
        support_performance.append(
            {
                "employeeName": s["employeeName"],
                "totalHandled": s["totalHandled"],
                "resolvedTickets": s["resolvedTickets"],
                "pendingTickets": s["pendingTickets"],
                "inProgressTickets": s["inProgressTickets"],
                "avgResolutionTime": avg_res,
                "slaAchievementPct": sla_pct,
                "resubmissionCount": s["resubmissionCount"],
                "dailyWorkload": round(s["totalHandled"] / days_count, 1),
                "monthlyWorkload": round(s["totalHandled"] / months_count, 1),
                "productivityIndex": round(sla_pct * 0.5 + res_rate * 0.5, 1),
            }
        )

    return {
        "supportPerformance": support_performance,
        "assignedPerformance": list(asg.values()),
        "empMonthlyByYear": emp_monthly_by_year,
        "empAppMonthlyByYear": emp_app_monthly_by_year,
        "empIssuesByPeriod": _period_cross_to_sorted(emp_issues_by_period),
        "empPermitsByPeriod": _period_cross_to_sorted(emp_permits_by_period),
        "availableYears": sorted(emp_years_set, reverse=True),
    }


def get_sla_report(user: Dict[str, Any], payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    filtered = get_filtered_accessible_records(user, payload)
    breached_tickets = [r for r in filtered if r.get("slaBreached")]
    pending_aging_tickets = [r for r in filtered if str(r.get("fileStatus") or "").lower() != "resolved"]
    eligible = [
        r
        for r in filtered
        if str(r.get("fileStatus") or "").lower() == "resolved" and r.get("slaCompliant") is not None
    ]
    compliant = sum(1 for r in eligible if r.get("slaCompliant"))
    sla_score_sum = sum(
        float(r["slaScore"]) if r.get("slaScore") is not None else (100.0 if r.get("slaCompliant") else 0.0)
        for r in eligible
    )

    band_counts = {b["label"]: 0 for b in SLA_BANDS}
    for r in filtered:
        sla_lbl = r.get("sla")
        if sla_lbl in band_counts:
            band_counts[sla_lbl] += 1

    return {
        "slaAchievementPct": round(sla_score_sum / len(eligible), 1) if eligible else 0,
        "eligibleResolved": len(eligible),
        "compliantCount": compliant,
        "breachedCount": len(breached_tickets),
        "bandBreakdown": [
            {"label": b["label"], "compliant": b["compliant"], "count": band_counts.get(b["label"], 0)}
            for b in SLA_BANDS
        ],
        "breachedTickets": breached_tickets,
        "pendingAgingTickets": pending_aging_tickets,
    }


def get_dashboard_bundle(user: Dict[str, Any], payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    payload = payload or {}
    filters = payload.get("filters") or payload
    filtered = get_filtered_accessible_records(user, filters)

    summary = get_dashboard_summary(user, filters, filtered)
    charts = get_chart_data(user, filters, filtered)
    employee_analytics = get_employee_analytics(user, filters, filtered)

    tracking_params = dict(filters)
    tracking_params.update(payload.get("tracking") or {})
    tracking_params.update({"groupByFile": True, "sortBy": "startDate", "sortDir": "desc"})
    tracking = search_records(user, tracking_params, filtered)

    return {
        "summary": summary,
        "charts": charts,
        "employeeAnalytics": employee_analytics,
        "tracking": tracking,
    }
