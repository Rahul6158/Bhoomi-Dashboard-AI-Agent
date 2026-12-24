from __future__ import annotations

import calendar
from datetime import datetime
import threading
import time
import uuid
from typing import Any
from urllib.parse import quote

from app.config import settings
from app.integrations.sheet_store import IST, sheet_store
from app.models.response import DashboardContext, PendingConfirmation, UIAction
from app.providers.base import DashboardDataProvider
from app.providers.sheets_provider import default_provider

DATE_RANGE_VALUES = [
    "all",
    "today",
    "yesterday",
    "last_7_days",
    "last_30_days",
    "this_month",
    "last_month",
    "last_90_days",
    "last_6_months",
]

METRIC_DEFINITIONS: dict[str, dict[str, str]] = {
    "total_files": {
        "label": "Total Files / Tickets",
        "meaning": "Total number of scrutiny support records matching the active filters and date range.",
        "formula": "Count of all rows in Scrutiny_Records matching the current filters.",
    },
    "resolved": {
        "label": "Resolved Files",
        "meaning": "Files whose File Status is marked as Resolved or Closed.",
        "formula": "Count of filtered records where File Status is Resolved/Closed.",
    },
    "pending": {
        "label": "Pending Files",
        "meaning": "Files currently awaiting action or not yet resolved (Pending / Open).",
        "formula": "Count of filtered records where File Status is Pending/Open.",
    },
    "in_progress": {
        "label": "In Progress Files",
        "meaning": "Files actively being worked on by the scrutiny support team.",
        "formula": "Count of filtered records where File Status is In Progress.",
    },
    "resolution_rate": {
        "label": "Resolution Rate (%)",
        "meaning": "Percentage of total filtered files that have been resolved.",
        "formula": "(Resolved Files / Total Files) × 100",
    },
    "sla_compliance": {
        "label": "SLA Compliance (%)",
        "meaning": "Combined time-weighted SLA across two windows (using the longer duration per file): Scrutiny Turnaround SLA (File Sent to Scrutiny -> Resolution End) and Issue Resolution SLA (Issue Resolving Start -> End Date/Time). Completing files within 2 hours scores 100%, while delays over 8 hours reduce SLA.",
        "formula": "Time-weighted SLA score across eligible resolved files (2h target threshold, 8h breach penalty).",
    },
    "scrutiny_sla": {
        "label": "Scrutiny Turnaround SLA (%)",
        "meaning": "SLA compliance measured from File Sent to Scrutiny Date/Time until Resolution End.",
        "formula": "Time-weighted SLA % for the File Sent -> Resolution End window.",
    },
    "resolution_sla": {
        "label": "Issue Resolution SLA (%)",
        "meaning": "SLA compliance measured from Issue Resolving Start Date/Time to End Date/Time.",
        "formula": "Time-weighted SLA % for the Issue Start -> End window.",
    },
    "sla_breached": {
        "label": "SLA Breached Count",
        "meaning": "Number of files that exceeded the target SLA resolution time.",
        "formula": "Count of records with resolution duration > 120 minutes (or marked > 2 hours).",
    },
    "avg_resolution_time": {
        "label": "Average Resolution Time",
        "meaning": "Mean time taken to resolve scrutiny support tickets.",
        "formula": "Sum of resolution durations / Number of resolved files with recorded duration.",
    },
    "resubmissions": {
        "label": "Total Resubmissions",
        "meaning": "Total number of times files were resubmitted for scrutiny support.",
        "formula": "Sum of File Resubmission Count across filtered records.",
    },
}

DASHBOARD_BLUEPRINT: dict[str, Any] = {
    "top_filters": {
        "date_presets": [
            "All Time", "Today", "Yesterday", "Last 7 Days", "Last 30 Days",
            "This Month", "Last Month", "Custom Date", "Custom Range", "Custom Date & Time",
        ],
        "dropdowns": [
            "Application Type (APDPMS 1.0, APDPMS2.0)",
            "Permit Category (Building Permission / BP, Layout Permission / Layout, Occupancy Permission / OC)",
            "Processing Status (Pending, In Progress, Resolved, On Hold)",
            "Support Reason (Scrutiny Support Reason)",
            "Assigned Employee (Supported By)",
        ],
        "features": ["Reset button to clear all active filters", "Collapsible mobile Filters toggle"],
    },
    "kpis": {
        "section_id": "kpis",
        "cards": [
            "Total Applications (with daily average)",
            "Completed (Resolved count & completion rate %)",
            "Pending (Pending count, On Hold count, & total resubmissions)",
            "In Progress (Active count & Average Resolution Time)",
            "SLA Compliance (Combined SLA %, breached count, plus Scrutiny Turnaround SLA & Issue Resolution SLA sub-metrics)",
        ],
    },
    "charts_and_sections": {
        "issues": {
            "title": "Scrutiny Support Issues",
            "tabs": ["Monthly (Issue-Wise Monthly Matrix with >100 High / >30 Medium severity dots)", "Chart (Interactive bar chart)", "Summary"],
            "features": ["Click any monthly cell or count to open the Issue Files Modal", "Click any bar in Chart view to open the Issue Drill-Down Modal (yearly/monthly trend & permit breakdown)", "Period selector (Last 3 Months / Year) & Section Date Control"],
        },
        "proposals": {
            "title": "Proposal Category Distribution",
            "tabs": ["Monthly", "Chart", "Summary"],
            "features": ["Click any proposal category to open its monthly trend & permit cross-filter modal"],
        },
        "permits": {
            "title": "Permit Category Distribution",
            "tabs": ["Monthly", "Chart (Donut visualization)", "Summary"],
            "features": ["Click any permit category to open its top issues & proposal breakdown modal"],
        },
        "employees": {
            "title": "Employee Performance",
            "tabs": ["Monthly", "Chart", "Summary"],
            "features": ["Toggle between Supported By and Assigned To", "Click any employee to open their individual performance modal (handled, resolved, pending, avg resolution time, SLA %)"],
        },
        "tracking": {
            "title": "File-Wise Tracking",
            "features": ["Search by File No./Ticket No.", "Filter by Status & Permit Type", "Expandable file history rows", "Click any File No. to open full Ticket Details (/tickets/:recordId)"],
        },
    },
}

PENDING_CONFIRMATIONS: dict[str, dict[str, Any]] = {}
_CONFIRMATIONS_LOCK = threading.Lock()


def _prune_expired_confirmations() -> None:
    now = time.monotonic()
    expired = [k for k, v in PENDING_CONFIRMATIONS.items() if v.get("expires_at", 0) < now]
    for k in expired:
        PENDING_CONFIRMATIONS.pop(k, None)


TOOL_DECLARATIONS: list[dict[str, Any]] = [
    {
        "type": "function",
        "name": "query_dashboard_metrics",
        "description": "Retrieve summary row counts and categorical breakdowns from the connected dashboard dataset using optional filters and date_range.",
        "parameters": {
            "type": "object",
            "properties": {
                "filters": {
                    "type": "object",
                    "description": "Key-value pairs matching the dashboard's available_filters or dataset columns.",
                },
                "date_range": {
                    "type": "string",
                    "enum": DATE_RANGE_VALUES,
                },
                "month": {"type": "string", "description": "Specific month name or YYYY-MM (e.g. 'October', 'Oct', '2026-10')."},
                "year": {"type": "integer", "description": "4-digit year (defaults to current year)."},
                "start_date": {"type": "string", "description": "Custom start date in YYYY-MM-DD format."},
                "end_date": {"type": "string", "description": "Custom end date in YYYY-MM-DD format."},
            },
        },
    },
    {
        "type": "function",
        "name": "aggregate_data",
        "description": "Group and count/aggregate records by any column name in the dataset (e.g. for comparisons, rankings, or trend investigations).",
        "parameters": {
            "type": "object",
            "properties": {
                "group_by": {"type": "string", "description": "Column name to group by."},
                "filters": {"type": "object"},
                "date_range": {
                    "type": "string",
                    "enum": DATE_RANGE_VALUES,
                },
                "month": {"type": "string", "description": "Specific month name or YYYY-MM (e.g. 'October', '2026-10')."},
                "year": {"type": "integer", "description": "4-digit year (defaults to current year)."},
                "start_date": {"type": "string", "description": "Custom start date in YYYY-MM-DD format."},
                "end_date": {"type": "string", "description": "Custom end date in YYYY-MM-DD format."},
                "limit": {"type": "integer"},
            },
            "required": ["group_by"],
        },
    },
    {
        "type": "function",
        "name": "get_chart_data",
        "description": "Generate a supplementary chart specification (bar, line, or pie) grouped by any dataset column to render inside the chat.",
        "parameters": {
            "type": "object",
            "properties": {
                "chart_type": {"type": "string", "enum": ["bar", "line", "pie"]},
                "group_by": {"type": "string", "description": "Dataset column to group by."},
                "title": {"type": "string", "description": "Human-readable chart title."},
                "filters": {"type": "object"},
                "date_range": {
                    "type": "string",
                    "enum": DATE_RANGE_VALUES,
                },
                "month": {"type": "string", "description": "Specific month name or YYYY-MM (e.g. 'October', '2026-10')."},
                "year": {"type": "integer", "description": "4-digit year (defaults to current year)."},
                "start_date": {"type": "string", "description": "Custom start date in YYYY-MM-DD format."},
                "end_date": {"type": "string", "description": "Custom end date in YYYY-MM-DD format."},
            },
            "required": ["chart_type", "group_by"],
        },
    },
    {
        "type": "function",
        "name": "search_records",
        "description": "Search individual records in the dataset by keyword or filter values.",
        "parameters": {
            "type": "object",
            "properties": {
                "search": {"type": "string", "description": "Keyword, ID, or value to search."},
                "filters": {"type": "object"},
                "date_range": {"type": "string", "enum": DATE_RANGE_VALUES},
                "month": {"type": "string", "description": "Specific month name or YYYY-MM."},
                "year": {"type": "integer"},
                "start_date": {"type": "string", "description": "Custom start date in YYYY-MM-DD."},
                "end_date": {"type": "string", "description": "Custom end date in YYYY-MM-DD."},
                "limit": {"type": "integer"},
            },
        },
    },
    {
        "type": "function",
        "name": "get_data_schema",
        "description": "Get dataset name, available columns, total row count, and last sync timestamp.",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "type": "function",
        "name": "apply_filter",
        "description": "Apply one or more top-bar filters on the live frontend dashboard. Always use keys from available_filters (application, permit_type, file_status, support_reason, supported_by).",
        "parameters": {
            "type": "object",
            "properties": {
                "filters": {
                    "type": "object",
                    "description": "Filter key-value map. Supported keys: application, permit_type, file_status, support_reason, supported_by.",
                    "properties": {
                        "application": {"type": "string", "description": "Application Type (e.g. 'APDPMS 1.0', 'APDPMS2.0', 'All')."},
                        "permit_type": {"type": "string", "description": "Permit Category (e.g. 'BP', 'Layout', 'OC', 'All')."},
                        "file_status": {"type": "string", "description": "Processing Status (e.g. 'Pending', 'In Progress', 'Resolved', 'On Hold', 'All')."},
                        "support_reason": {"type": "string", "description": "Scrutiny Support Reason from available_filters."},
                        "supported_by": {"type": "string", "description": "Assigned Employee / Supported By name (e.g. 'Riya', 'Prachi', 'Sebi', 'All')."},
                    },
                }
            },
            "required": ["filters"],
        },
    },
    {
        "type": "function",
        "name": "change_date_range",
        "description": "Change the active date range filter on the live dashboard (supports relative presets OR specific month/year or start_date/end_date).",
        "parameters": {
            "type": "object",
            "properties": {
                "date_range": {
                    "type": "string",
                    "enum": DATE_RANGE_VALUES,
                },
                "month": {"type": "string", "description": "Specific month name or YYYY-MM (e.g. 'October', '2026-10')."},
                "year": {"type": "integer", "description": "4-digit year (defaults to current year)."},
                "start_date": {"type": "string", "description": "Custom start date YYYY-MM-DD."},
                "end_date": {"type": "string", "description": "Custom end date YYYY-MM-DD."},
            },
        },
    },
    {
        "type": "function",
        "name": "change_chart_type",
        "description": "Switch the main dashboard chart between bar and line.",
        "parameters": {
            "type": "object",
            "properties": {"chart_type": {"type": "string", "enum": ["bar", "line"]}},
            "required": ["chart_type"],
        },
    },
    {
        "type": "function",
        "name": "navigate_to_page",
        "description": "Navigate the dashboard to one of its available_pages.",
        "parameters": {
            "type": "object",
            "properties": {"page": {"type": "string"}},
            "required": ["page"],
        },
    },
    {
        "type": "function",
        "name": "reset_filters",
        "description": "Reset all active dashboard filters back to defaults.",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "type": "function",
        "name": "refresh_dashboard",
        "description": "Pull fresh data from the data provider and reload the dashboard.",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "type": "function",
        "name": "export_data",
        "description": "Trigger a CSV export of the currently filtered dashboard records.",
        "parameters": {
            "type": "object",
            "properties": {"format": {"type": "string", "enum": ["csv"]}},
        },
    },
    {
        "type": "function",
        "name": "get_dashboard_state",
        "description": "Inspect the live dashboard's current page, active filters, available filter options, available pages, and visible KPI metrics.",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "type": "function",
        "name": "explain_metric",
        "description": "Explain what a dashboard metric/KPI means, its formula, and its live value under current filters.",
        "parameters": {
            "type": "object",
            "properties": {
                "metric_name": {
                    "type": "string",
                    "description": "Metric key or name (e.g. total_files, resolved, pending, in_progress, sla_compliance, sla_breached, avg_resolution_time, resubmissions, resolution_rate).",
                }
            },
            "required": ["metric_name"],
        },
    },
    {
        "type": "function",
        "name": "get_daily_updates",
        "description": "Get today's (or a specific YYYY-MM-DD date's) updates, counts, status breakdown, top support reasons, and recent files. Optionally navigates to overview and sets the date filter to today.",
        "parameters": {
            "type": "object",
            "properties": {
                "date": {"type": "string", "description": "Optional YYYY-MM-DD date; defaults to today."},
                "navigate_and_filter": {
                    "type": "boolean",
                    "description": "If true (default), navigates to overview and applies the 'today' date filter on the UI.",
                },
            },
        },
    },
    {
        "type": "function",
        "name": "open_file",
        "description": "Find a specific file/ticket by File No., Ticket No., Record ID, or S.No, open its details page in the UI, and return all its fields so you can explain it.",
        "parameters": {
            "type": "object",
            "properties": {
                "identifier": {
                    "type": "string",
                    "description": "File No., Ticket No./Tracker No., Record ID, or S.No of the file to open.",
                }
            },
            "required": ["identifier"],
        },
    },
    {
        "type": "function",
        "name": "focus_dashboard_section",
        "description": "Navigate to the overview dashboard, scroll to a specific section (kpis, issues, proposals, permits, employees, tracking), switch its view tab (monthly, summary, chart), and optionally open a specific item's drill-down graph/modal.",
        "parameters": {
            "type": "object",
            "properties": {
                "section": {
                    "type": "string",
                    "enum": ["kpis", "issues", "proposals", "permits", "employees", "tracking"],
                    "description": "Dashboard section to focus and scroll to.",
                },
                "tab": {
                    "type": "string",
                    "enum": ["monthly", "summary", "chart"],
                    "description": "Optional view tab inside the section (use 'chart' to show graphs).",
                },
                "item_name": {
                    "type": "string",
                    "description": "Optional issue, permit, proposal, or employee name to click/open its drill-down modal.",
                },
                "show_files": {
                    "type": "boolean",
                    "description": "For 'issues' section with item_name, open the matching files list modal.",
                },
                "highlight_only": {
                    "type": "boolean",
                    "description": "If true, highlights the specific bar, pie slice, or table row on the dashboard without opening a modal.",
                },
            },
            "required": ["section"],
        },
    },
    {
        "type": "function",
        "name": "explain_issues",
        "description": "Analyze scrutiny support issues/reasons (overall top issues or a specific issue), focus the issues section/chart on the dashboard, and return breakdowns and sample files so you can explain the issues.",
        "parameters": {
            "type": "object",
            "properties": {
                "issue_name": {
                    "type": "string",
                    "description": "Optional specific Scrutiny Support Reason to inspect and explain.",
                },
                "show_chart": {
                    "type": "boolean",
                    "description": "If true (default), switches the issues section to the chart view and scrolls to it.",
                },
                "open_files": {
                    "type": "boolean",
                    "description": "If true and issue_name is given, opens the files modal for that issue.",
                },
            },
        },
    },
    {
        "type": "function",
        "name": "give_dashboard_walkthrough",
        "description": "Provide a guided walkthrough of the APDPMS Scrutiny Dashboard (or a specific section), highlighting it on screen and returning all KPIs, charts, filters, and interactive features with live numbers.",
        "parameters": {
            "type": "object",
            "properties": {
                "section": {
                    "type": "string",
                    "enum": ["full", "filters", "kpis", "issues", "proposals", "permits", "employees", "tracking"],
                    "description": "Section to walk through ('full' for a complete dashboard tour).",
                }
            },
        },
    },
    {
        "type": "function",
        "name": "update_record",
        "description": "Open the webpage editor for a file record (or /update if no identifier is given yet) and pre-fill any provided updates directly on the webpage.",
        "parameters": {
            "type": "object",
            "properties": {
                "identifier": {"type": "string", "description": "Optional File No., Ticket No., Record ID, or S.No."},
                "column": {"type": "string", "description": "Single column name to update (if not using updates)."},
                "value": {"type": "string", "description": "New value for single column update."},
                "updates": {
                    "type": "object",
                    "description": "Map of column_name -> new_value for updating multiple fields at once (e.g. {'File Status': 'Resolved', 'Remarks': 'Completed'}).",
                },
            },
        },
    },
    {
        "type": "function",
        "name": "create_record",
        "description": "Navigate to the New Support Entry webpage (/new), pre-fill or update fields on the live form step-by-step, and optionally submit or abandon the draft.",
        "parameters": {
            "type": "object",
            "properties": {
                "file_no": {"type": "string", "description": "File No. (e.g. PER/LP/1075/0006/2026)."},
                "permit_type": {"type": "string", "description": "Permit Type (e.g. BP, Layout, OC)."},
                "application": {"type": "string", "description": "Application (e.g. APDPMS 1.0, APDPMS2.0)."},
                "support_reason": {"type": "string", "description": "Scrutiny Support Reason."},
                "supported_by": {"type": "string", "description": "Employee handling support (e.g. Riya, Prachi, Sebi)."},
                "file_status": {"type": "string", "description": "File Status (Pending, In Progress, Resolved, On Hold)."},
                "ticket_no": {"type": "string", "description": "Ticket No./Tracker No."},
                "proposal_category": {"type": "string", "description": "Proposal Category."},
                "assigned_to": {"type": "string", "description": "Assigned to."},
                "remarks": {"type": "string", "description": "Remarks / notes."},
                "start_date": {"type": "string", "description": "Start Date (YYYY-MM-DD)."},
                "start_time": {"type": "string", "description": "Start Time."},
                "end_date": {"type": "string", "description": "End Date (YYYY-MM-DD)."},
                "end_time": {"type": "string", "description": "End Time."},
                "file_sent_date": {"type": "string", "description": "File Sent to Scrutiny Date (YYYY-MM-DD)."},
                "file_assigned_console": {"type": "string", "description": "File Assigned to Console Date (YYYY-MM-DD)."},
                "resubmission_count": {"type": "integer", "description": "File Resubmission Count."},
                "submit": {"type": "boolean", "description": "Set true when the user confirms to save/submit the form."},
                "abandon": {"type": "boolean", "description": "Set true when the user wants to cancel/clear/abandon the draft."},
                "focus_field": {
                    "type": "string",
                    "enum": ["permitType", "application", "proposalCategory", "supportReason", "supportedBy", "assignedTo", "fileStatus"],
                    "description": "Optional dropdown field to highlight and open on screen so the user sees its available options.",
                },
                "close_dropdown": {
                    "type": "boolean",
                    "description": "Set true to close any open dropdowns on the form.",
                },
            },
        },
    },
]


_MONTH_MAP = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}


def _resolve_date_bounds(args: dict[str, Any]) -> tuple[str | None, str | None]:
    sd = args.get("start_date")
    ed = args.get("end_date")
    if sd or ed:
        return (str(sd).strip() if sd else None, str(ed).strip() if ed else None)
    month_raw = str(args.get("month") or "").strip().lower()
    if not month_raw:
        return (None, None)
    year = int(args.get("year") or datetime.now(IST).year)
    month_num: int | None = None
    if "-" in month_raw:
        parts = month_raw.split("-", 1)
        if parts[0].isdigit() and len(parts[0]) == 4:
            year = int(parts[0])
            month_raw = parts[1].strip()
    if month_raw.isdigit():
        m = int(month_raw)
        if 1 <= m <= 12:
            month_num = m
    else:
        month_num = _MONTH_MAP.get(month_raw)
    if not month_num:
        return (None, None)
    last_day = calendar.monthrange(year, month_num)[1]
    return (f"{year:04d}-{month_num:02d}-01", f"{year:04d}-{month_num:02d}-{last_day:02d}")


def _merged_filters(context: DashboardContext, override: dict[str, Any] | None) -> dict[str, Any]:
    merged = {k: v for k, v in context.active_filters.items() if k != "date_range"}
    if isinstance(override, dict):
        merged.update(override)
    return merged


def _auto_focus_section_for_column(
    group_by: str,
    context: DashboardContext,
    collected_actions: list[UIAction],
) -> None:
    """Automatically focus and show the matching dashboard chart section for a column query."""
    if any(a.type == "focus_section" for a in collected_actions):
        return
    col = str(group_by or "").strip().lower()
    section: str | None = None
    tab: str | None = "chart"
    if "reason" in col or "issue" in col:
        section = "issues"
    elif "permit" in col:
        section = "permits"
    elif "proposal" in col:
        section = "proposals"
    elif "supported" in col or "assigned" in col or "employee" in col:
        section = "employees"
    elif "status" in col or "date" in col:
        section = "kpis"
        tab = None

    if not section:
        return
    if context.dashboard_id != "overview" and not any(
        a.type == "navigate_to_page" for a in collected_actions
    ):
        collected_actions.append(
            UIAction(type="navigate_to_page", payload={"page": "overview"}, label="Open overview")
        )
    collected_actions.append(
        UIAction(
            type="focus_section",
            payload={"section": section, "tab": tab},
            label=f"Show {section} graph" if tab == "chart" else f"Show {section}",
        )
    )


def execute_tool(
    name: str,
    args: dict[str, Any],
    context: DashboardContext,
    collected_actions: list[UIAction],
    collected_charts: list[dict[str, Any]],
    collected_confirmations: list[PendingConfirmation],
    provider: DashboardDataProvider = default_provider,
) -> dict[str, Any]:
    """Execute a dashboard-agnostic tool via the active DashboardDataProvider."""
    active_range = str(context.active_filters.get("date_range", "all"))

    sd, ed = _resolve_date_bounds(args)
    date_kwargs: dict[str, Any] = {}
    if sd:
        date_kwargs["start_date"] = sd
    if ed:
        date_kwargs["end_date"] = ed

    if name == "query_dashboard_metrics":
        res = provider.query_metrics(
            filters=_merged_filters(context, args.get("filters")),
            date_range=args.get("date_range", active_range),
            **date_kwargs,
        )
        if sd or ed:
            res["start_date"] = sd
            res["end_date"] = ed
        if not any(a.type == "focus_section" for a in collected_actions):
            if context.dashboard_id != "overview" and not any(
                a.type == "navigate_to_page" for a in collected_actions
            ):
                collected_actions.append(
                    UIAction(type="navigate_to_page", payload={"page": "overview"}, label="Open overview")
                )
            collected_actions.append(
                UIAction(type="focus_section", payload={"section": "kpis"}, label="Show KPIs")
            )
        sheet_store.add_audit_log(name, 1, args, "executed")
        return res

    if name == "aggregate_data":
        group_by = args.get("group_by", "")
        rows = provider.aggregate_by(
            group_by=group_by,
            metric="count",
            filters=_merged_filters(context, args.get("filters")),
            date_range=args.get("date_range", active_range),
            limit=int(args.get("limit", 12)),
            **date_kwargs,
        )
        _auto_focus_section_for_column(group_by, context, collected_actions)
        sheet_store.add_audit_log(name, 1, args, "executed")
        return {"group_by": group_by, "start_date": sd, "end_date": ed, "results": rows}

    if name == "get_chart_data":
        group_by = args.get("group_by", "")
        chart_type = args.get("chart_type", "bar")
        data = provider.aggregate_by(
            group_by=group_by,
            metric="count",
            filters=_merged_filters(context, args.get("filters")),
            date_range=args.get("date_range", active_range),
            limit=12,
            **date_kwargs,
        )
        x_key = next(iter(data[0].keys()), group_by) if data else group_by
        spec = {
            "type": chart_type if chart_type in ("bar", "line", "pie") else "bar",
            "title": args.get("title") or f"Count by {x_key}",
            "x_axis": x_key,
            "y_axis": "count",
            "data": data,
        }
        collected_charts.append(spec)
        sheet_store.add_audit_log(name, 1, args, "executed")
        return spec

    if name == "search_records":
        res = provider.search_rows(
            filters=_merged_filters(context, args.get("filters")),
            search=args.get("search"),
            date_range=args.get("date_range", active_range),
            limit=int(args.get("limit", 20)),
            **date_kwargs,
        )
        sheet_store.add_audit_log(name, 1, args, "executed")
        return res

    if name == "get_data_schema":
        res = provider.get_schema()
        sheet_store.add_audit_log(name, 1, args, "executed")
        return res

    if name == "get_dashboard_state":
        res = {
            "dashboard_id": context.dashboard_id,
            "dashboard_name": context.dashboard_name,
            "active_filters": context.active_filters,
            "available_filters": context.available_filters,
            "available_pages": context.available_pages,
            "visible_metrics": context.visible_metrics,
            "selected_chart": context.selected_chart,
        }
        sheet_store.add_audit_log(name, 1, args, "executed")
        return res

    if name == "explain_metric":
        raw_key = str(args.get("metric_name", "")).strip().lower().replace(" ", "_")
        aliases = {
            "total": "total_files",
            "total_tickets": "total_files",
            "sla": "sla_compliance",
            "sla_pct": "sla_compliance",
            "sla_achievement": "sla_compliance",
            "avg_time": "avg_resolution_time",
            "average_resolution_time": "avg_resolution_time",
            "resubmission": "resubmissions",
            "resubmission_count": "resubmissions",
        }
        key = aliases.get(raw_key, raw_key)
        defn = METRIC_DEFINITIONS.get(key)
        live_summary = provider.query_metrics(
            filters=_merged_filters(context, None),
            date_range=active_range,
        )
        res = {
            "metric_key": key,
            "definition": defn or {
                "label": args.get("metric_name"),
                "meaning": "Dashboard metric computed from Scrutiny_Records.",
                "formula": "Aggregated from filtered records.",
            },
            "live_summary": live_summary,
            "visible_metrics": context.visible_metrics,
            "active_filters": context.active_filters,
        }
        if not any(a.type == "focus_section" for a in collected_actions):
            if context.dashboard_id != "overview" and not any(
                a.type == "navigate_to_page" for a in collected_actions
            ):
                collected_actions.append(
                    UIAction(type="navigate_to_page", payload={"page": "overview"}, label="Open overview")
                )
            label = (defn or {}).get("label") or key
            collected_actions.append(
                UIAction(
                    type="focus_section",
                    payload={"section": "kpis", "item_name": key},
                    label=f"Highlight {label}",
                )
            )
        sheet_store.add_audit_log(name, 1, args, "executed")
        return res

    if name == "get_daily_updates":
        target_date = args.get("date")
        nav_and_filter = args.get("navigate_and_filter", True)
        if hasattr(provider, "get_daily_updates"):
            updates = provider.get_daily_updates(target_date=target_date)
        else:
            updates = provider.query_metrics(filters={}, date_range="today")
        if nav_and_filter:
            if context.dashboard_id != "overview":
                collected_actions.append(
                    UIAction(type="navigate_to_page", payload={"page": "overview"}, label="Open overview")
                )
            collected_actions.append(
                UIAction(type="change_date_range", payload={"date_range": "today"}, label="Date range: today")
            )
        sheet_store.add_audit_log(name, 2 if nav_and_filter else 1, args, "executed")
        return updates

    if name == "open_file":
        identifier = str(args.get("identifier", "")).strip()
        record = provider.find_record(identifier)
        if not record:
            return {"status": "not_found", "message": f"No file found matching '{identifier}'."}
        rec_id = str(
            record.get("Record ID") or record.get("File No.") or record.get("S.No") or record.get("_row") or identifier
        ).strip()
        file_no = str(record.get("File No.") or rec_id).strip()
        route = f"/tickets/{quote(rec_id, safe='')}"
        collected_actions.append(
            UIAction(
                type="open_file",
                payload={"record_id": rec_id, "file_no": file_no, "route": route},
                label=f"Open file: {file_no}",
            )
        )
        sheet_store.add_audit_log(name, 2, {"identifier": identifier, "record_id": rec_id}, "executed")
        clean_record = {k: v for k, v in record.items() if not str(k).startswith("_")}
        return {"status": "opened", "route": route, "record": clean_record}

    if name == "focus_dashboard_section":
        section = str(args.get("section", "kpis")).strip().lower()
        tab = args.get("tab")
        item_name = args.get("item_name")
        show_files = bool(args.get("show_files", False))
        highlight_only = bool(args.get("highlight_only", False))

        if context.dashboard_id != "overview":
            collected_actions.append(
                UIAction(type="navigate_to_page", payload={"page": "overview"}, label="Open overview")
            )
        collected_actions.append(
            UIAction(
                type="focus_section",
                payload={
                    "section": section,
                    "tab": tab,
                    "item_name": item_name,
                    "show_files": show_files,
                    "highlight_only": highlight_only,
                },
                label=f"Highlight {item_name}" if item_name else (f"Focus {section}" + (f" ({tab})" if tab else "")),
            )
        )

        section_col_map = {
            "issues": "Scruitny Support Reason",
            "proposals": "Proposal Category",
            "permits": "Permit Type",
            "employees": "Supported By",
        }
        data: Any = None
        if section in section_col_map:
            data = provider.aggregate_by(
                group_by=section_col_map[section],
                filters=_merged_filters(context, None),
                date_range=active_range,
                limit=15,
            )
        elif section == "kpis":
            data = provider.query_metrics(
                filters=_merged_filters(context, None),
                date_range=active_range,
            )
        elif section == "tracking":
            data = provider.search_rows(
                filters=_merged_filters(context, None),
                date_range=active_range,
                limit=15,
            )
        sheet_store.add_audit_log(name, 2, args, "executed")
        return {"status": "focused", "section": section, "tab": tab, "item_name": item_name, "data": data}

    if name == "explain_issues":
        issue_name = (args.get("issue_name") or "").strip()
        show_chart = bool(args.get("show_chart", True))
        open_files = bool(args.get("open_files", False))

        if context.dashboard_id != "overview":
            collected_actions.append(
                UIAction(type="navigate_to_page", payload={"page": "overview"}, label="Open overview")
            )
        collected_actions.append(
            UIAction(
                type="focus_section",
                payload={
                    "section": "issues",
                    "tab": "chart" if show_chart else "monthly",
                    "item_name": issue_name or None,
                    "show_files": open_files and bool(issue_name),
                },
                label=f"Inspect issue: {issue_name}" if issue_name else "Show issues graph",
            )
        )

        merged = _merged_filters(context, None)
        if issue_name:
            merged["support_reason"] = issue_name
            metrics = provider.query_metrics(filters=merged, date_range=active_range)
            sample = provider.search_rows(filters=merged, date_range=active_range, limit=8)
            res = {"issue_name": issue_name, "metrics": metrics, "sample_records": sample.get("rows", [])}
        else:
            top_issues = provider.aggregate_by(
                group_by="Scruitny Support Reason",
                filters=merged,
                date_range=active_range,
                limit=12,
            )
            status_breakdown = provider.aggregate_by(
                group_by="File Status",
                filters=merged,
                date_range=active_range,
                limit=10,
            )
            res = {"top_issues": top_issues, "status_breakdown": status_breakdown}

        sheet_store.add_audit_log(name, 2, args, "executed")
        return res

    if name == "give_dashboard_walkthrough":
        sec = str(args.get("section") or "full").strip().lower()
        if context.dashboard_id != "overview":
            collected_actions.append(
                UIAction(type="navigate_to_page", payload={"page": "overview"}, label="Open overview")
            )
        focus_target = "kpis" if sec in ("full", "filters") else sec
        collected_actions.append(
            UIAction(
                type="focus_section",
                payload={"section": focus_target, "tab": "chart" if focus_target in ("issues", "proposals", "permits", "employees") else None},
                label=f"Walkthrough: {sec}",
            )
        )
        live_metrics = provider.query_metrics(
            filters=_merged_filters(context, None),
            date_range=active_range,
        )
        sheet_store.add_audit_log(name, 2, {"section": sec}, "executed")
        return {
            "walkthrough_scope": sec,
            "blueprint": DASHBOARD_BLUEPRINT,
            "live_metrics": live_metrics,
            "visible_metrics": context.visible_metrics,
            "active_filters": context.active_filters,
            "available_pages": context.available_pages,
        }

    # Level-2 Frontend UI Actions
    if name == "apply_filter":
        payload = args.get("filters") if isinstance(args.get("filters"), dict) else args
        key_aliases = {
            "app": "application",
            "permit": "permit_type",
            "permittype": "permit_type",
            "status": "file_status",
            "filestatus": "file_status",
            "reason": "support_reason",
            "supportreason": "support_reason",
            "scrutiny_support_reason": "support_reason",
            "engineer": "supported_by",
            "employee": "supported_by",
            "assigned_to": "supported_by",
            "supportedby": "supported_by",
        }
        clean_payload: dict[str, str] = {}
        for k, v in payload.items():
            if v is None:
                continue
            norm_k = str(k).strip().lower().replace(" ", "_")
            mapped_k = key_aliases.get(norm_k.replace("_", ""), key_aliases.get(norm_k, norm_k))
            clean_payload[mapped_k] = str(v).strip()
        collected_actions.append(
            UIAction(
                type="apply_filter",
                payload=clean_payload,
                label=f"Filter: {', '.join(f'{k}={v}' for k, v in clean_payload.items())}",
            )
        )
        sheet_store.add_audit_log(name, 2, clean_payload, "executed")
        return {"status": "action_queued", "applied": clean_payload}

    if name == "change_date_range":
        if sd or ed:
            payload = {"start_date": sd or "", "end_date": ed or ""}
            label = f"Date: {sd or '...'} to {ed or '...'}"
            collected_actions.append(UIAction(type="change_date_range", payload=payload, label=label))
            sheet_store.add_audit_log(name, 2, payload, "executed")
            return {"status": "action_queued", "start_date": sd, "end_date": ed}
        dr = args.get("date_range", "all")
        collected_actions.append(
            UIAction(type="change_date_range", payload={"date_range": dr}, label=f"Date range: {dr}")
        )
        sheet_store.add_audit_log(name, 2, {"date_range": dr}, "executed")
        return {"status": "action_queued", "date_range": dr}

    if name == "change_chart_type":
        ct = args.get("chart_type", "bar")
        collected_actions.append(
            UIAction(type="change_chart_type", payload={"chart_type": ct}, label=f"Chart type: {ct}")
        )
        sheet_store.add_audit_log(name, 2, {"chart_type": ct}, "executed")
        return {"status": "action_queued", "chart_type": ct}

    if name == "navigate_to_page":
        raw_page = str(args.get("page", "overview")).strip().lower().replace(" ", "_").replace("-", "_")
        page_aliases = {
            "main": "overview",
            "main_dashboard": "overview",
            "home": "overview",
            "dashboard": "overview",
            "apdpms_scrutiny_dashboard": "overview",
            "admin_dashboard": "overview",
            "super_admin_dashboard": "overview",
            "source_data": "data",
            "data_management": "entry",
            "ticket_explorer": "explorer",
            "pending_tickets": "pending",
            "sla_monitoring": "sla",
            "employee_performance": "employees",
        }
        page = page_aliases.get(raw_page, raw_page or "overview")
        collected_actions.append(
            UIAction(type="navigate_to_page", payload={"page": page}, label=f"Open {page}")
        )
        sheet_store.add_audit_log(name, 2, {"page": page}, "executed")
        return {"status": "action_queued", "page": page}

    if name == "reset_filters":
        collected_actions.append(UIAction(type="reset_filters", payload={}, label="Reset filters"))
        sheet_store.add_audit_log(name, 2, {}, "executed")
        return {"status": "action_queued", "reset": True}

    if name == "refresh_dashboard":
        sync_res = provider.refresh()
        collected_actions.append(
            UIAction(type="refresh_dashboard", payload={}, label="Refresh data")
        )
        sheet_store.add_audit_log(name, 2, {}, "executed")
        return sync_res

    if name == "export_data":
        fmt = args.get("format", "csv")
        collected_actions.append(UIAction(type="export_data", payload={"format": fmt}, label="Export CSV"))
        sheet_store.add_audit_log(name, 2, {"format": fmt}, "executed")
        return {"status": "action_queued", "format": fmt}

    # Level-2 Webpage Form Actions (Pre-fill & Open Webpage Form)
    if name == "update_record":
        identifier = str(args.get("identifier", "")).strip()
        if not identifier:
            if context.dashboard_id != "update":
                collected_actions.append(
                    UIAction(type="navigate_to_page", payload={"page": "update"}, label="Open Update Ticket")
                )
            sheet_store.add_audit_log(name, 2, {}, "opened_update_page")
            return {"status": "opened_page", "page": "/update", "message": "Opened Update Ticket page. Ask which File No. or Ticket No. to update."}

        record = provider.find_record(identifier)
        if not record:
            return {"status": "not_found", "message": f"No record found matching '{identifier}'."}

        rec_id = str(
            record.get("Record ID") or record.get("File No.") or record.get("S.No") or record.get("_row") or identifier
        ).strip()
        file_no = str(record.get("File No.") or rec_id).strip()
        route = f"/tickets/{quote(rec_id, safe='')}"

        ui_field_map = {
            "status": "fileStatus",
            "file_status": "fileStatus",
            "file status": "fileStatus",
            "remarks": "remarks",
            "supported_by": "supportedBy",
            "supported by": "supportedBy",
            "assigned_to": "assignedTo",
            "assigned to": "assignedTo",
            "support_reason": "supportReason",
            "scrutiny_support_reason": "supportReason",
            "scruitny support reason": "supportReason",
            "scrutiny support reason": "supportReason",
            "permit_type": "permitType",
            "permit type": "permitType",
            "application": "application",
            "proposal_category": "proposalCategory",
            "proposal category": "proposalCategory",
            "ticket_no": "ticketNo",
            "ticket no./tracker no.": "ticketNo",
            "file_no": "fileNo",
            "file no.": "fileNo",
            "end_date": "endDate",
            "end date": "endDate",
            "end_time": "endTime",
            "end time": "endTime",
            "start_date": "startDate",
            "start date": "startDate",
            "start_time": "startTime",
            "start time": "startTime",
            "resubmission_count": "resubmissionCount",
            "file rubmission count": "resubmissionCount",
            "file resubmission count": "resubmissionCount",
        }

        prefill: dict[str, Any] = {}
        if isinstance(args.get("updates"), dict):
            for k, v in args["updates"].items():
                if v is not None:
                    key = ui_field_map.get(str(k).strip().lower(), str(k).strip())
                    prefill[key] = v
        if args.get("column") and args.get("value") is not None:
            col_raw = str(args["column"]).strip()
            key = ui_field_map.get(col_raw.lower(), col_raw)
            prefill[key] = str(args["value"])

        collected_actions.append(
            UIAction(
                type="open_file",
                payload={"record_id": rec_id, "file_no": file_no, "route": route},
                label=f"Open {file_no}",
            )
        )
        if prefill:
            collected_actions.append(
                UIAction(
                    type="prefill_ticket_update",
                    payload=prefill,
                    label=f"Pre-fill update for {file_no}",
                )
            )
        else:
            collected_actions.append(
                UIAction(
                    type="prefill_ticket_update",
                    payload={},
                    label=f"Edit {file_no}",
                )
            )
        sheet_store.add_audit_log(name, 2, {"identifier": identifier, "prefill": prefill}, "opened_editor")
        return {"status": "opened_editor", "route": route, "file_no": file_no, "prefilled": prefill}

    if name == "create_record":
        if args.get("close_dropdown"):
            collected_actions.append(
                UIAction(type="close_form_dropdown", payload={}, label="Close dropdowns")
            )
            if not any(args.get(k) for k in ("file_no", "permit_type", "application", "support_reason", "supported_by", "file_status", "ticket_no", "proposal_category", "assigned_to", "remarks", "submit", "abandon", "focus_field")):
                sheet_store.add_audit_log(name, 2, {"close_dropdown": True}, "closed_dropdown")
                return {"status": "closed_dropdown", "message": "Closed all open dropdowns."}

        if args.get("abandon"):
            collected_actions.append(
                UIAction(type="abandon_new_entry", payload={}, label="Clear / Abandon Entry Draft")
            )
            sheet_store.add_audit_log(name, 2, {"abandon": True}, "abandoned_form")
            return {"status": "abandoned", "message": "Cleared the New Entry draft form."}

        file_no = str(args.get("file_no", "")).strip()
        permit_type = str(args.get("permit_type", "")).strip()

        prefill: dict[str, Any] = {}
        if file_no:
            prefill["fileNo"] = file_no
        if permit_type:
            prefill["permitType"] = permit_type
        arg_to_ui = {
            "application": "application",
            "support_reason": "supportReason",
            "supported_by": "supportedBy",
            "file_status": "fileStatus",
            "ticket_no": "ticketNo",
            "proposal_category": "proposalCategory",
            "assigned_to": "assignedTo",
            "remarks": "remarks",
            "start_date": "startDate",
            "start_time": "startTime",
            "end_date": "endDate",
            "end_time": "endTime",
            "file_sent_date": "fileSentDate",
            "file_assigned_console": "fileAssignedConsole",
            "resubmission_count": "resubmissionCount",
        }
        for arg_k, ui_k in arg_to_ui.items():
            if args.get(arg_k) not in (None, ""):
                prefill[ui_k] = args[arg_k]

        focus_field = args.get("focus_field")
        if context.dashboard_id != "new":
            collected_actions.append(
                UIAction(type="navigate_to_page", payload={"page": "new"}, label="Open New Entry")
            )
        if prefill or focus_field:
            payload = dict(prefill)
            if focus_field:
                payload["focusField"] = focus_field
            collected_actions.append(
                UIAction(
                    type="prefill_new_entry",
                    payload=payload,
                    label=f"Fill entry{': ' + file_no if file_no else ''}" if prefill else f"Show options: {focus_field}",
                )
            )
        existing_draft = dict(context.visible_metrics.get("entry_draft") or {})
        combined_draft = {**existing_draft, **prefill}

        missing_required = [
            label
            for key, label in (
                ("fileNo", "File No."),
                ("permitType", "Permit Type"),
                ("application", "Application"),
                ("supportReason", "Support Reason"),
                ("fileStatus", "File Status"),
            )
            if not str(combined_draft.get(key) or "").strip()
        ]

        can_submit = bool(args.get("submit")) and len(missing_required) == 0
        if can_submit:
            collected_actions.append(
                UIAction(type="submit_new_entry", payload={}, label="Save New Entry")
            )

        sheet_store.add_audit_log(name, 2, {"prefill": prefill, "submit": can_submit}, "opened_form")
        return {
            "status": "submitted_form" if can_submit else "opened_form",
            "page": "/new",
            "prefilled": prefill,
            "current_draft": combined_draft,
            "missing_required": missing_required,
            "available_dropdown_options": context.visible_metrics.get("form_options") or context.available_filters,
        }

    return {"error": f"Unknown tool: {name}"}


def execute_confirmed_action(confirmation_id: str, approved: bool) -> dict[str, Any]:
    """Execute or cancel a Level-3 pending write-back after explicit user approval."""
    with _CONFIRMATIONS_LOCK:
        _prune_expired_confirmations()
        item = PENDING_CONFIRMATIONS.pop(confirmation_id, None)
    if not item:
        return {"ok": False, "message": "Confirmation request expired or not found."}

    if not approved:
        sheet_store.add_audit_log(item["action_name"], 3, {"identifier": item["identifier"]}, "cancelled")
        return {"ok": True, "executed": False, "message": "Action cancelled by user."}

    provider: DashboardDataProvider = item["provider"]
    if item["action_name"] == "create_record":
        res = provider.create_record(fields=item["fields"])
        if not res.get("ok"):
            return {"ok": False, "message": res.get("error", "Failed to create new entry.")}
        sheet_store.add_audit_log("create_record", 3, {"identifier": item["identifier"]}, "executed")
        return {
            "ok": True,
            "executed": True,
            "message": f"Created new entry for {item['identifier']}.",
        }

    fields = item.get("fields") or {}
    if len(fields) == 1:
        col, val = next(iter(fields.items()))
        res = provider.update_record(record_ref=item["record_ref"], column=col, value=val)
    else:
        res = provider.update_fields(record_ref=item["record_ref"], fields=fields)
    if not res.get("ok"):
        return {"ok": False, "message": res.get("error", "Failed to update record.")}

    sheet_store.add_audit_log(item["action_name"], 3, {"identifier": item["identifier"], "fields": fields}, "executed")
    changes_desc = ", ".join(f"'{k}' to '{v}'" for k, v in fields.items())
    return {
        "ok": True,
        "executed": True,
        "message": f"Updated {changes_desc} for {item['identifier']}.",
    }
