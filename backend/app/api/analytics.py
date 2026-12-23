from __future__ import annotations

from collections import Counter, defaultdict
from fastapi import APIRouter, HTTPException, Query

from app.analytics.chart_builder import build_chart_spec
from app.analytics.comparisons import compare_entities
from app.analytics.investigations import investigate_delays_and_reasons
from app.analytics.query_engine import fetch_summary_metrics, filter_rows, parse_iso_date
from app.integrations.sheet_store import sheet_store
from app.providers.sheets_provider import default_provider

router = APIRouter(prefix="/api", tags=["analytics"])


@router.get("/analytics/overview")
def get_overview(
    application: str = Query("All"),
    permit_type: str = Query("All"),
    supported_by: str = Query("All"),
    file_status: str = Query("All"),
    support_reason: str = Query("All"),
    date_range: str = Query("all"),
    chart_type: str = Query("line"),
):
    sheet_store.ensure_loaded()
    all_rows = sheet_store.get_rows()

    summary = fetch_summary_metrics(
        permit_type=permit_type,
        supported_by=supported_by,
        file_status=file_status,
        application=application,
        support_reason=support_reason,
        date_range=date_range,
    )
    filtered = filter_rows(
        permit_type=permit_type,
        supported_by=supported_by,
        file_status=file_status,
        application=application,
        support_reason=support_reason,
        date_range=date_range,
    )

    # Issue-wise monthly summary (last 3 active months in dataset)
    month_keys: set[str] = set()
    issue_month_counts: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    monthly_totals: Counter[str] = Counter()
    for r in filtered:
        dt = parse_iso_date(r.get("Start Date"))
        mk = dt.strftime("%Y-%m") if dt else "Unknown"
        if mk != "Unknown":
            month_keys.add(mk)
            monthly_totals[mk] += 1
        reason = str(r.get("Scruitny Support Reason", "")).strip() or "Unspecified"
        issue_month_counts[reason][mk] += 1

    last_3_months = sorted(month_keys)[-3:]
    issue_rows = []
    for reason, counts in issue_month_counts.items():
        total = sum(counts.get(m, 0) for m in last_3_months)
        if total == 0:
            total = sum(counts.values())
        issue_rows.append(
            {
                "issue_type": reason,
                "months": {m: counts.get(m, 0) for m in last_3_months},
                "total": total,
            }
        )
    issue_rows.sort(key=lambda x: x["total"], reverse=True)

    monthly_chart = {
        "type": chart_type if chart_type in ("bar", "line") else "line",
        "title": "Monthly File Volume",
        "x_axis": "month",
        "y_axis": "files",
        "data": [{"month": m, "files": monthly_totals[m]} for m in last_3_months],
    }

    trend_chart = build_chart_spec(
        chart_type=chart_type,
        metric="total",
        group_by="date",
        permit_type=permit_type,
        supported_by=supported_by,
        file_status=file_status,
        date_range=date_range,
    )
    support_chart = build_chart_spec(
        chart_type="bar",
        metric="total",
        group_by="supported_by",
        permit_type=permit_type,
        supported_by="All",
        file_status=file_status,
        date_range=date_range,
    )
    permit_chart = build_chart_spec(
        chart_type="pie",
        metric="total",
        group_by="permit_type",
        permit_type="All",
        supported_by=supported_by,
        file_status=file_status,
        date_range=date_range,
    )
    investigation = investigate_delays_and_reasons(
        permit_type=permit_type,
        supported_by=supported_by,
        date_range=date_range,
    )
    team_comparison = compare_entities(
        metric="total_files",
        dimension="supported_by",
        date_range=date_range,
    )

    recent = list(reversed(filtered[-100:]))

    filter_options = {
        "applications": ["All"]
        + sorted({str(r.get("Application", "")).strip() for r in all_rows if str(r.get("Application", "")).strip()}),
        "permit_types": ["All"]
        + sorted({str(r.get("Permit Type", "")).strip() for r in all_rows if str(r.get("Permit Type", "")).strip()}),
        "supported_by": ["All"]
        + sorted({str(r.get("Supported By", "")).strip() for r in all_rows if str(r.get("Supported By", "")).strip()}),
        "file_statuses": ["All"]
        + sorted({str(r.get("File Status", "")).strip() for r in all_rows if str(r.get("File Status", "")).strip()}),
        "support_reasons": ["All"]
        + sorted({str(r.get("Scruitny Support Reason", "")).strip() for r in all_rows if str(r.get("Scruitny Support Reason", "")).strip()}),
    }

    return {
        "spreadsheet_name": sheet_store.spreadsheet_name,
        "last_synced_at": sheet_store.last_synced_at.isoformat() if sheet_store.last_synced_at else None,
        "summary": summary,
        "filter_options": filter_options,
        "issue_summary": {
            "months": last_3_months,
            "rows": issue_rows[:10],
            "monthly_chart": monthly_chart,
        },
        "charts": {
            "trend": trend_chart,
            "by_supported_by": support_chart,
            "by_permit_type": permit_chart,
        },
        "investigation": investigation,
        "team_comparison": team_comparison,
        "records": recent,
        "audit_logs": sheet_store.audit_logs[:15],
    }


@router.post("/data/refresh")
def refresh_data():
    return sheet_store.sync()


def _normalize_record_for_ui(row: dict) -> dict:
    rec_id = str(row.get("Record ID") or row.get("File No.") or row.get("S.No") or row.get("_row") or "").strip()
    return {
        "recordId": rec_id,
        "sNo": row.get("S.No", ""),
        "fileNo": row.get("File No.", ""),
        "ticketNo": row.get("Ticket No./Tracker No.", ""),
        "permitType": row.get("Permit Type", ""),
        "application": row.get("Application", ""),
        "proposalCategory": row.get("Proposal Category", ""),
        "supportReason": row.get("Scruitny Support Reason", ""),
        "supportedBy": row.get("Supported By", ""),
        "assignedTo": row.get("Assigned to", ""),
        "fileStatus": row.get("File Status", ""),
        "startDate": row.get("Start Date", ""),
        "startTime": row.get("Start Time", ""),
        "endDate": row.get("End Date", ""),
        "endTime": row.get("End Time", ""),
        "totalHours": row.get("Total Hours", ""),
        "timeTakenSla": row.get("Time Taken (SLA)", ""),
        "resubmissionCount": row.get("File Rubmission Count", 0),
        "remarks": row.get("Remarks", ""),
        "fileSentDate": row.get("File Sent to Scrutiny Date", ""),
        "fileAssignedDate": row.get("File Assigned to Scrutiny Console", ""),
    }


@router.get("/analytics/records")
def list_records(
    search: str = Query(""),
    file_status: str = Query("All"),
    permit_type: str = Query("All"),
    application: str = Query("All"),
    supported_by: str = Query("All"),
    support_reason: str = Query("All"),
    date_range: str = Query("all"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
):
    sheet_store.ensure_loaded()
    filtered = filter_rows(
        permit_type=permit_type,
        supported_by=supported_by,
        file_status=file_status,
        application=application,
        support_reason=support_reason,
        date_range=date_range,
        search=search or None,
    )
    total = len(filtered)
    total_pages = max(1, (total + page_size - 1) // page_size)
    ordered = list(reversed(filtered))
    start = (page - 1) * page_size
    items = [_normalize_record_for_ui(r) for r in ordered[start : start + page_size]]
    return {"items": items, "total": total, "page": page, "totalPages": total_pages}


@router.get("/analytics/record/{record_id:path}")
def get_record_details(record_id: str):
    sheet_store.ensure_loaded()
    row = default_provider.find_record(record_id)
    if not row:
        raise HTTPException(status_code=404, detail=f"Record '{record_id}' not found.")
    return {"record": _normalize_record_for_ui(row), "linkedActivities": [], "auditHistory": []}
