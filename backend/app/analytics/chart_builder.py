from __future__ import annotations

from collections import defaultdict
from typing import Any

from app.analytics.query_engine import filter_rows, parse_iso_date


def build_chart_spec(
    chart_type: str = "bar",
    metric: str = "total",
    group_by: str = "supported_by",
    permit_type: str | None = None,
    supported_by: str | None = None,
    file_status: str | None = None,
    date_range: str = "all",
) -> dict[str, Any]:
    """Build a validated ChartSpec dictionary from live Google Sheet rows."""
    valid_type = chart_type if chart_type in ("bar", "line", "pie") else "bar"
    rows = filter_rows(
        permit_type=permit_type,
        supported_by=supported_by,
        file_status=file_status,
        date_range=date_range,
    )

    buckets: dict[str, int] = defaultdict(int)
    for r in rows:
        status_val = str(r.get("File Status", "")).strip().lower()
        sla_val = str(r.get("Time Taken (SLA)", "")).strip().lower()

        if metric == "pending" and status_val not in ("pending", "in progress"):
            continue
        if metric == "resolved" and status_val != "resolved":
            continue
        if metric == "sla_over_2h" and (not sla_val or sla_val == "less than 2 hours"):
            continue

        if group_by == "date":
            dt = parse_iso_date(r.get("Start Date"))
            key = dt.strftime("%Y-%m-%d") if dt else "Unknown"
        elif group_by == "month":
            dt = parse_iso_date(r.get("Start Date"))
            key = dt.strftime("%Y-%m") if dt else "Unknown"
        elif group_by == "permit_type":
            key = str(r.get("Permit Type", "")).strip() or "Unspecified"
        elif group_by == "file_status":
            key = str(r.get("File Status", "")).strip() or "Unspecified"
        elif group_by == "sla":
            key = str(r.get("Time Taken (SLA)", "")).strip() or "Not Recorded"
        elif group_by == "reason":
            key = str(r.get("Scruitny Support Reason", "")).strip() or "Unspecified"
        else:
            key = str(r.get("Supported By", "")).strip() or "Unspecified"

        buckets[key] += 1

    if group_by in ("date", "month"):
        ordered_keys = sorted(k for k in buckets.keys() if k != "Unknown")
    else:
        ordered_keys = sorted(buckets.keys(), key=lambda k: buckets[k], reverse=True)[:12]

    y_key = f"{metric}_count"
    data = [{group_by: k, y_key: buckets[k]} for k in ordered_keys]

    return {
        "type": valid_type,
        "title": f"{metric.replace('_', ' ').title()} by {group_by.replace('_', ' ').title()}",
        "x_axis": group_by,
        "y_axis": y_key,
        "data": data,
    }
