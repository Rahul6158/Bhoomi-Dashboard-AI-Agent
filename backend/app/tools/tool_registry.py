from __future__ import annotations

import threading
import time
import uuid
from typing import Any

from app.config import settings
from app.integrations.sheet_store import sheet_store
from app.models.response import DashboardContext, PendingConfirmation, UIAction
from app.providers.base import DashboardDataProvider
from app.providers.sheets_provider import default_provider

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
                    "enum": ["all", "last_7_days", "last_30_days", "last_90_days", "last_6_months"],
                },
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
                    "enum": ["all", "last_7_days", "last_30_days", "last_90_days", "last_6_months"],
                },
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
                    "enum": ["all", "last_7_days", "last_30_days", "last_90_days", "last_6_months"],
                },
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
        "description": "Apply one or more filters on the live frontend dashboard using keys from available_filters.",
        "parameters": {
            "type": "object",
            "properties": {
                "filters": {
                    "type": "object",
                    "description": "Map of filter_key -> selected_value.",
                }
            },
            "required": ["filters"],
        },
    },
    {
        "type": "function",
        "name": "change_date_range",
        "description": "Change the active date range filter on the live dashboard.",
        "parameters": {
            "type": "object",
            "properties": {
                "date_range": {
                    "type": "string",
                    "enum": ["all", "last_7_days", "last_30_days", "last_90_days", "last_6_months"],
                }
            },
            "required": ["date_range"],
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
        "name": "update_record",
        "description": "Level-3 data-changing action: Update a specific column value on a record identified by ID/code/ticket. Requires explicit user confirmation.",
        "parameters": {
            "type": "object",
            "properties": {
                "identifier": {"type": "string", "description": "Unique ID, file no., or ticket no."},
                "column": {"type": "string", "description": "Exact column name to update."},
                "value": {"type": "string", "description": "New value to write."},
            },
            "required": ["identifier", "column", "value"],
        },
    },
]


def _merged_filters(context: DashboardContext, override: dict[str, Any] | None) -> dict[str, Any]:
    merged = {k: v for k, v in context.active_filters.items() if k != "date_range"}
    if isinstance(override, dict):
        merged.update(override)
    return merged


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

    if name == "query_dashboard_metrics":
        res = provider.query_metrics(
            filters=_merged_filters(context, args.get("filters")),
            date_range=args.get("date_range", active_range),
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
        )
        sheet_store.add_audit_log(name, 1, args, "executed")
        return {"group_by": group_by, "results": rows}

    if name == "get_chart_data":
        group_by = args.get("group_by", "")
        chart_type = args.get("chart_type", "bar")
        data = provider.aggregate_by(
            group_by=group_by,
            metric="count",
            filters=_merged_filters(context, args.get("filters")),
            date_range=args.get("date_range", active_range),
            limit=12,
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
            date_range=active_range,
            limit=int(args.get("limit", 20)),
        )
        sheet_store.add_audit_log(name, 1, args, "executed")
        return res

    if name == "get_data_schema":
        res = provider.get_schema()
        sheet_store.add_audit_log(name, 1, args, "executed")
        return res

    # Level-2 Frontend UI Actions
    if name == "apply_filter":
        payload = args.get("filters") if isinstance(args.get("filters"), dict) else args
        clean_payload = {str(k): str(v) for k, v in payload.items() if v is not None}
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
        page = args.get("page", "overview")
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

    # Level-3 Write-Back Action (Confirmation Required)
    if name == "update_record":
        identifier = str(args.get("identifier", "")).strip()
        column = str(args.get("column", "")).strip()
        value = str(args.get("value", "")).strip()

        record = provider.find_record(identifier)
        if not record:
            return {"status": "not_found", "message": f"No record found matching '{identifier}'."}

        conf_id = f"conf_{uuid.uuid4().hex[:10]}"
        with _CONFIRMATIONS_LOCK:
            _prune_expired_confirmations()
            PENDING_CONFIRMATIONS[conf_id] = {
                "action_name": name,
                "record_ref": record,
                "column": column,
                "value": value,
                "identifier": identifier,
                "provider": provider,
                "expires_at": time.monotonic() + settings.confirmation_ttl_sec,
            }
        summary = f"Update record '{identifier}': set '{column}' to '{value}'."
        collected_confirmations.append(
            PendingConfirmation(
                confirmation_id=conf_id,
                action_name=name,
                summary=summary,
                arguments={"identifier": identifier, "column": column, "value": value},
                affected_count=1,
            )
        )
        sheet_store.add_audit_log(name, 3, args, "pending_confirmation")
        return {
            "status": "requires_confirmation",
            "confirmation_id": conf_id,
            "affected_count": 1,
            "summary": summary,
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
    res = provider.update_record(
        record_ref=item["record_ref"],
        column=item["column"],
        value=item["value"],
    )
    if not res.get("ok"):
        return {"ok": False, "message": res.get("error", "Failed to update record.")}

    sheet_store.add_audit_log(item["action_name"], 3, {"identifier": item["identifier"]}, "executed")
    return {
        "ok": True,
        "executed": True,
        "message": f"Updated '{item['column']}' to '{item['value']}' for {item['identifier']}.",
    }
