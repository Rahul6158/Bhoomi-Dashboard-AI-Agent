from __future__ import annotations

from collections import Counter
from typing import Any

from app.analytics.query_engine import fetch_summary_metrics, filter_rows


def compare_entities(
    metric: str = "total_files",
    dimension: str = "supported_by",
    values: list[str] | None = None,
    date_range: str = "all",
) -> dict[str, Any]:
    """Compare metrics across Supported By engineers, Permit Types, or File Statuses."""
    all_rows = filter_rows(date_range=date_range)

    col_map = {
        "supported_by": "Supported By",
        "permit_type": "Permit Type",
        "file_status": "File Status",
        "sla": "Time Taken (SLA)",
        "application": "Application",
    }
    col = col_map.get(dimension, "Supported By")

    if not values:
        counts = Counter(str(r.get(col, "")).strip() or "Unspecified" for r in all_rows)
        targets = [k for k, _ in counts.most_common(10)]
    else:
        targets = values

    results = []
    for item in targets:
        summary = fetch_summary_metrics(
            permit_type=item if dimension == "permit_type" else None,
            supported_by=item if dimension == "supported_by" else None,
            file_status=item if dimension == "file_status" else None,
            date_range=date_range,
        )
        if dimension in ("sla", "application"):
            matched = [
                r for r in all_rows if (str(r.get(col, "")).strip() or "Unspecified").lower() == item.lower()
            ]
            val = len(matched)
        else:
            val = summary.get(metric, summary["total_files"])

        results.append({dimension: item, "value": val, "summary": summary})

    results.sort(key=lambda x: x["value"], reverse=True)
    return {
        "dimension": dimension,
        "metric": metric,
        "date_range": date_range,
        "comparison": results,
    }
