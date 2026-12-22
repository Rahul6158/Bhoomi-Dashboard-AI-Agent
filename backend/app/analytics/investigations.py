from __future__ import annotations

from collections import Counter
from typing import Any

from app.analytics.query_engine import filter_rows


def investigate_delays_and_reasons(
    permit_type: str | None = None,
    supported_by: str | None = None,
    date_range: str = "all",
) -> dict[str, Any]:
    """Analyze scrutiny support reasons, SLA > 2h cases, and open/pending files."""
    rows = filter_rows(
        permit_type=permit_type, supported_by=supported_by, date_range=date_range
    )

    open_rows = [
        r
        for r in rows
        if str(r.get("File Status", "")).strip().lower() in ("pending", "in progress")
    ]
    sla_over_2h = [
        r
        for r in rows
        if str(r.get("Time Taken (SLA)", "")).strip()
        and str(r.get("Time Taken (SLA)", "")).strip().lower() != "less than 2 hours"
    ]

    reason_counts = Counter(
        str(r.get("Scruitny Support Reason", "")).strip() or "Unspecified" for r in rows
    )
    category_counts = Counter(
        str(r.get("Proposal Category", "")).strip() or "Unspecified" for r in rows
    )
    sla_counts = Counter(
        str(r.get("Time Taken (SLA)", "")).strip() or "Not Recorded" for r in rows
    )

    return {
        "scope": {
            "permit_type": permit_type or "All",
            "supported_by": supported_by or "All",
            "date_range": date_range,
        },
        "total_records": len(rows),
        "open_or_pending_count": len(open_rows),
        "sla_over_2h_count": len(sla_over_2h),
        "top_support_reasons": [
            {"reason": k, "count": v} for k, v in reason_counts.most_common(6)
        ],
        "top_proposal_categories": [
            {"category": k, "count": v} for k, v in category_counts.most_common(6)
        ],
        "sla_breakdown": [
            {"sla_bucket": k, "count": v} for k, v in sla_counts.most_common(6)
        ],
    }
