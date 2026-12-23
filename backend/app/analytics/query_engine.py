from __future__ import annotations

import re
from datetime import datetime, timedelta
from typing import Any

from app.integrations.sheet_store import sheet_store

DATE_RANGE_DAYS = {
    "last_7_days": 7,
    "last_30_days": 30,
    "last_90_days": 90,
    "last_6_months": 180,
}


def parse_iso_date(val: Any) -> datetime | None:
    if not val:
        return None
    s = str(val).strip()
    if not s:
        return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        pass
    for fmt in ("%Y-%m-%d", "%d-%b-%y", "%d-%b-%Y", "%d/%m/%Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    return None


def parse_duration_minutes(val: Any) -> float:
    """Parse '20 min', '2 hr 10 min', or numeric hours/mins into minutes."""
    if val is None:
        return 0.0
    s = str(val).strip().lower()
    if not s:
        return 0.0
    mins = 0.0
    hr_m = re.search(r"(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours|h)", s)
    min_m = re.search(r"(\d+(?:\.\d+)?)\s*(?:min|mins|minute|minutes|m)", s)
    if hr_m:
        mins += float(hr_m.group(1)) * 60.0
    if min_m:
        mins += float(min_m.group(1))
    if not hr_m and not min_m:
        try:
            mins = float(s)
        except ValueError:
            return 0.0
    return mins


def filter_rows(
    permit_type: str | None = None,
    supported_by: str | None = None,
    file_status: str | None = None,
    application: str | None = None,
    support_reason: str | None = None,
    date_range: str | None = "all",
    search: str | None = None,
) -> list[dict[str, Any]]:
    """Filter live Google Sheet rows by Application, Permit Type, File Status, Support Reason, Supported By, and Date Range."""
    rows = sheet_store.get_rows()

    cutoff: datetime | None = None
    if date_range and date_range != "all" and date_range in DATE_RANGE_DAYS:
        dates = [d for d in (parse_iso_date(r.get("Start Date")) for r in rows) if d is not None]
        anchor = max(dates) if dates else datetime.now().astimezone()
        cutoff = anchor - timedelta(days=DATE_RANGE_DAYS[date_range])

    out: list[dict[str, Any]] = []
    for r in rows:
        if cutoff is not None:
            dt = parse_iso_date(r.get("Start Date"))
            if dt is not None and dt < cutoff:
                continue

        if application and application.lower() != "all":
            if str(r.get("Application", "")).strip().lower() != application.strip().lower():
                continue

        if permit_type and permit_type.lower() != "all":
            if str(r.get("Permit Type", "")).strip().lower() != permit_type.strip().lower():
                continue

        if supported_by and supported_by.lower() != "all":
            if str(r.get("Supported By", "")).strip().lower() != supported_by.strip().lower():
                continue

        if file_status and file_status.lower() != "all":
            if str(r.get("File Status", "")).strip().lower() != file_status.strip().lower():
                continue

        if support_reason and support_reason.lower() != "all":
            if str(r.get("Scruitny Support Reason", "")).strip().lower() != support_reason.strip().lower():
                continue

        if search:
            q = search.strip().lower()
            haystack = " ".join(str(v) for v in r.values()).lower()
            if q not in haystack:
                continue

        out.append(r)

    return out


def fetch_summary_metrics(
    permit_type: str | None = None,
    supported_by: str | None = None,
    file_status: str | None = None,
    application: str | None = None,
    support_reason: str | None = None,
    date_range: str | None = "all",
) -> dict[str, Any]:
    """Compute core KPI metrics directly from Google Sheet rows."""
    rows = filter_rows(
        permit_type=permit_type,
        supported_by=supported_by,
        file_status=file_status,
        application=application,
        support_reason=support_reason,
        date_range=date_range,
    )

    total = len(rows)
    resolved = sum(1 for r in rows if str(r.get("File Status", "")).strip().lower() == "resolved")
    in_progress = sum(
        1 for r in rows if str(r.get("File Status", "")).strip().lower() == "in progress"
    )
    pending = sum(1 for r in rows if str(r.get("File Status", "")).strip().lower() == "pending")
    sla_under_2h = sum(
        1
        for r in rows
        if str(r.get("Time Taken (SLA)", "")).strip().lower() == "less than 2 hours"
    )
    sla_over_2h = sum(
        1
        for r in rows
        if str(r.get("Time Taken (SLA)", "")).strip()
        and str(r.get("Time Taken (SLA)", "")).strip().lower() != "less than 2 hours"
    )
    resubmission_total = 0
    unique_dates: set[str] = set()
    scrutiny_compliant = 0
    scrutiny_total = 0
    scrutiny_hours_list: list[float] = []
    sla_breached_count = 0

    for r in rows:
        dt = parse_iso_date(r.get("Start Date"))
        end_dt = parse_iso_date(r.get("End Date"))
        sent_dt = parse_iso_date(r.get("File Sent to Scrutiny Date"))
        if dt:
            unique_dates.add(dt.strftime("%Y-%m-%d"))
        raw_resub = str(r.get("File Rubmission Count", "0")).strip()
        if raw_resub.isdigit():
            resubmission_total += int(raw_resub)

        # Scrutiny window: File Sent to Scrutiny Date -> End Date (<= 8 hours / same-day compliant)
        if sent_dt and end_dt:
            diff_hours = max(0.0, (end_dt - sent_dt).total_seconds() / 3600.0)
            scrutiny_hours_list.append(diff_hours)
            scrutiny_total += 1
            if diff_hours <= 8.0:
                scrutiny_compliant += 1
            else:
                sla_breached_count += 1
        elif str(r.get("Time Taken (SLA)", "")).strip() and str(r.get("Time Taken (SLA)", "")).strip().lower() != "less than 2 hours":
            sla_breached_count += 1

    durations = [parse_duration_minutes(r.get("Total Hours")) for r in rows]
    non_zero = [d for d in durations if d > 0]
    avg_minutes = round(sum(non_zero) / len(non_zero), 1) if non_zero else 0.0
    recorded_sla = sla_under_2h + sla_over_2h
    resolution_sla_pct = round((sla_under_2h / recorded_sla) * 100, 1) if recorded_sla else 100.0
    scrutiny_sla_pct = round((scrutiny_compliant / scrutiny_total) * 100, 1) if scrutiny_total else 100.0
    overall_sla_pct = round((scrutiny_sla_pct + resolution_sla_pct) / 2, 1) if scrutiny_total else resolution_sla_pct
    scrutiny_avg_hours = round(sum(scrutiny_hours_list) / len(scrutiny_hours_list), 1) if scrutiny_hours_list else 0.0
    daily_avg = round(total / len(unique_dates), 1) if unique_dates else 0.0

    return {
        "total_files": total,
        "resolved": resolved,
        "in_progress": in_progress,
        "pending": pending,
        "sla_under_2h": sla_under_2h,
        "sla_over_2h": sla_over_2h,
        "sla_breached_count": sla_breached_count,
        "scrutiny_sla_pct": scrutiny_sla_pct,
        "scrutiny_avg_hours": scrutiny_avg_hours,
        "resolution_sla_pct": resolution_sla_pct,
        "overall_sla_pct": overall_sla_pct,
        "resubmissions": resubmission_total,
        "daily_avg": daily_avg,
        "avg_resolution_minutes": avg_minutes,
        "sla_compliance_pct": resolution_sla_pct,
        "filters": {
            "permit_type": permit_type or "All",
            "supported_by": supported_by or "All",
            "file_status": file_status or "All",
            "date_range": date_range or "all",
        },
    }
