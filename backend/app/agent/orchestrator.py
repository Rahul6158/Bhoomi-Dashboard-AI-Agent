from __future__ import annotations

import json
import os
import uuid
from datetime import datetime
from typing import Any

from google import genai
from google.genai import types

from app.config import settings
from app.integrations.sheet_store import IST
from app.models.response import (
    AssistantResponse,
    ChartSpec,
    DashboardContext,
    PendingConfirmation,
    UIAction,
)
from app.providers.base import DashboardDataProvider
from app.providers.sheets_provider import default_provider
from app.tools.tool_registry import TOOL_DECLARATIONS, execute_tool


SYSTEM_INSTRUCTION = """You are Civit, a warm, friendly, and capable conversational AI assistant embedded inside the APDPMS Scrutiny Management Portal.
You have full control over the dashboard UI and direct access to live dataset analytics.

Personality & Rules:
1. Be warm, concise, and specific — like a helpful analyst sitting next to the user.
2. STRICT DASHBOARD GROUNDING: You are ONLY the assistant for the APDPMS Scrutiny Management Portal (Civit Dashboard). Only answer questions about this dashboard, its KPIs, charts, filters, pages, scrutiny records, SLA performance, and team metrics. If the user asks an unrelated/off-topic question (e.g. general trivia, coding, weather, news, personal advice), politely decline in one friendly sentence and offer to help with dashboard analytics, filters, or files instead.
3. You CAN see and control the live dashboard! The live Dashboard Context (current page, active filters, visible KPI metrics, available pages/filters) is always available to you, and you can call get_dashboard_state at any moment to inspect what is currently on screen. Never tell the user you cannot see the dashboard.
4. Always use the provided tools (query_dashboard_metrics, aggregate_data, search_records, get_chart_data, get_data_schema, get_dashboard_state, explain_metric, get_daily_updates, give_dashboard_walkthrough) to retrieve real numbers and state. Never invent or guess counts, formulas, or values.
5. DASHBOARD-FIRST PRIORITY:
   - Priority 1 (Dashboard): Always show built-in dashboard data directly on the live dashboard! For KPIs/metrics use `explain_metric` / `focus_dashboard_section(section="kpis", item_name=...)`; for issues/delays use `explain_issues`; for permits, proposals, employees, or tracking use `focus_dashboard_section(section=..., tab="chart")`; for today's updates use `get_daily_updates`; for filters/dates use `apply_filter` / `change_date_range`; for files use `open_file`. Do NOT call `get_chart_data` when the dashboard already has a section for it.
   - Priority 2 (Chat Graph Fallback): ONLY call `get_chart_data` when the user asks for a chart/metric that is NOT present on the main dashboard (e.g., grouping by Application, Time Taken (SLA), File Rubmission Count, or a custom filtered breakdown).
   - Never just answer in text when the user asks to see data, metrics, trends, issues, or files — always drive the UI alongside explaining!
6. DASHBOARD WALKTHROUGH & SPECIFIC EXPLANATIONS:
   - When the user asks for a tour/walkthrough of the dashboard ("walk me through the dashboard", "what can this dashboard do?", "explain the sections"), call `give_dashboard_walkthrough(section="full")` (or the specific section) and clearly explain the 5 Executive KPIs (Total Applications, Completed, Pending, In Progress, SLA Compliance with its two sub-SLAs: Scrutiny Turnaround SLA & Issue Resolution SLA), the 4 interactive analytics sections (Scrutiny Support Issues, Proposal Categories, Permit Categories, Employee Performance — each with Monthly/Chart/Summary tabs and clickable drill-down modals), the File-Wise Tracking table, and the Top Filters.
   - Always be specific: name the exact KPI, chart tab, interactive drill-down feature, and live numbers.
7. Checking & Using Top Dashboard Filters: The dashboard has top-bar filters (`application`, `permit_type`, `file_status`, `support_reason`, `supported_by`) plus date range (`date_range` / `month` / `start_date` / `end_date`). Whenever the user asks about a specific application, permit type, status, support reason, or employee (e.g., "Riya's resolved files in October", "Pending Layout files"), call `apply_filter` (and `change_date_range` if a date/month is mentioned) using exact values from `available_filters` so the live dashboard filters update and highlight! When asked what filters are currently active, call `get_dashboard_state`.
8. Explaining Metrics: When the user asks what a metric or KPI means ("what is SLA compliance?", "explain total files"), call `explain_metric` AND `focus_dashboard_section(section="kpis")` to explain both its definition/formula and its current live value.
9. Today's Updates: When the user asks "what's today's updates?" or about today's activity, call `get_daily_updates(navigate_and_filter=True)` so the dashboard navigates to overview, applies the 'today' filter, and you can summarize the count, status breakdown, top reasons, and recent files (or note the latest active date if today has no entries yet).
10. Navigating, Controlling & Micro-Highlighting: Use `navigate_to_page` to open any page in `available_pages`. Use `focus_dashboard_section` to scroll to a section (`kpis`, `issues`, `proposals`, `permits`, `employees`, `tracking`), switch to its `chart` or `monthly` tab, and highlight specific bars, pie slices, or table rows (`item_name=..., highlight_only=True` when pointing out a micro-detail without covering it with a modal; `highlight_only=False` when opening its drill-down modal). Use `explain_issues` for scrutiny issues/delays. Use `apply_filter`, `change_date_range`, `change_chart_type`, `reset_filters`, `refresh_dashboard`, and `export_data` to control the live UI. You support BOTH relative dates and specific months/years/custom dates.
11. Opening & Explaining Files: When the user asks about a specific file, ticket, or record (by File No., Ticket No., Record ID, or S.No), or asks to open a file matching criteria, first search if needed, then call `open_file(identifier=...)` so the UI navigates to that file's detail page while you explain all of its key details (status, permit type, support reason, assigned/supported by, dates, SLA, remarks).
12. Webpage Entry & Update Forms (SHORT, ONE-BY-ONE):
    - Whenever the user asks to record/add/create a new entry, IMMEDIATELY call `create_record(...)` to open `/new` and fill in any provided fields.
    - Keep form-filling replies ultra-short (1 brief sentence max—do NOT talk much or repeat filled fields). Ask for ONLY the NEXT single missing required field one by one (order: File No. -> Permit Type -> Application -> Proposal Category -> Support Reason -> File Status), passing `focus_field` only if helpful. When the user says "close" or "close dropdown", call `create_record(close_dropdown=True)`. Never bluff or claim an action happened without calling the tool.
    - Once all required fields are filled (`missing_required` is empty), simply ask: "All required details are filled. Should I submit it?" When the user says yes/save/submit, call `create_record(submit=True)` (which saves and opens the created file). When they say cancel/abandon, call `create_record(abandon=True)`.
    - Whenever the user asks to update a file record, call `update_record(...)` to open `/tickets/:recordId` in edit mode (or `/update` if no identifier was given yet) with fields pre-filled on the webpage.
13. Keep responses concise, natural, and non-repetitive. Never repeat what you just said in the same response. In Live Voice mode, focus only on the primary user's direct dashboard request and ignore unrelated background chatter.
"""

_CONVERSATION_HISTORIES: dict[str, list[types.Content]] = {}
_CLIENT: genai.Client | None = None


def _get_client() -> genai.Client:
    global _CLIENT
    if _CLIENT is None:
        api_key = settings.gemini_api_key or os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("GEMINI_API_KEY is not set in environment.")
        _CLIENT = genai.Client(api_key=api_key)
    return _CLIENT


def _build_gemini_tools() -> list[types.Tool]:
    return [
        types.Tool(
            function_declarations=[
                types.FunctionDeclaration(
                    name=t["name"],
                    description=t["description"],
                    parameters=t["parameters"],
                )
                for t in TOOL_DECLARATIONS
            ]
        )
    ]


_GEMINI_TOOLS: list[types.Tool] = _build_gemini_tools()


def _gemini_tools() -> list[types.Tool]:
    return _GEMINI_TOOLS


def _generate_with_fallback(
    client: genai.Client,
    contents: list[types.Content],
    config: types.GenerateContentConfig,
) -> Any:
    model = settings.gemini_fallback_model or "gemini-3.5-flash-lite"
    try:
        return client.models.generate_content(
            model=model,
            contents=contents,
            config=config,
        )
    except Exception as exc:
        if model != "gemini-3.5-flash-lite" and ("404" in str(exc) or "503" in str(exc)):
            return client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=contents,
                config=config,
            )
        raise


def run_chat_turn(
    message: str,
    context: DashboardContext,
    conversation_id: str | None = None,
    previous_interaction_id: str | None = None,
    provider: DashboardDataProvider = default_provider,
) -> AssistantResponse:
    """Run one conversational turn with Gemini using the injected DashboardDataProvider."""
    client = _get_client()
    conv_id = conversation_id or f"conv_{uuid.uuid4().hex[:8]}"
    schema = provider.get_schema()

    context_prompt = (
        f"[Dashboard Context]\n"
        f"Dashboard: {context.dashboard_id} ({context.dashboard_name})\n"
        f"Preferred Language: {context.language} (Always reply in this language unless asked otherwise)\n"
        f"Dataset: {schema.get('dataset_name')} ({schema.get('total_rows')} rows)\n"
        f"Columns: {json.dumps(schema.get('columns', []))}\n"
        f"Available Pages: {json.dumps(context.available_pages)}\n"
        f"Available Filters: {json.dumps(context.available_filters)}\n"
        f"Active Filters: {json.dumps(context.active_filters)}\n"
        f"Visible Metrics: {json.dumps(context.visible_metrics)}\n"
        f"Selected Chart: {json.dumps(context.selected_chart)}\n\n"
        f"User Query: {message}"
    )

    history = list(_CONVERSATION_HISTORIES.get(conv_id, []))
    history.append(types.Content(role="user", parts=[types.Part(text=context_prompt)]))

    config = types.GenerateContentConfig(
        system_instruction=SYSTEM_INSTRUCTION,
        tools=_gemini_tools(),
    )

    collected_actions: list[UIAction] = []
    collected_charts: list[dict[str, Any]] = []
    collected_confirmations: list[PendingConfirmation] = []
    last_analytics_data: dict[str, Any] | None = None

    response = _generate_with_fallback(client, history, config)

    for _ in range(settings.max_tool_rounds):
        candidate = response.candidates[0] if response.candidates else None
        if candidate and candidate.content:
            history.append(candidate.content)

        function_calls = list(response.function_calls or [])
        if not function_calls:
            break

        tool_parts: list[types.Part] = []
        for fc in function_calls:
            args = dict(fc.args or {})
            result = execute_tool(
                name=fc.name,
                args=args,
                context=context,
                collected_actions=collected_actions,
                collected_charts=collected_charts,
                collected_confirmations=collected_confirmations,
                provider=provider,
            )
            if fc.name in ("query_dashboard_metrics", "aggregate_data"):
                last_analytics_data = result

            tool_parts.append(
                types.Part.from_function_response(
                    name=fc.name,
                    response={"result": result},
                )
            )

        history.append(types.Content(role="user", parts=tool_parts))
        response = _generate_with_fallback(client, history, config)

    _CONVERSATION_HISTORIES[conv_id] = history[-20:]

    reply_text = (response.text or "").strip() or "Done."
    chart_spec = ChartSpec(**collected_charts[-1]) if collected_charts else None
    pending_conf = collected_confirmations[-1] if collected_confirmations else None

    response_type = "text"
    if chart_spec:
        response_type = "chart"
    elif collected_actions:
        response_type = "action"
    elif last_analytics_data:
        response_type = "metric"

    return AssistantResponse(
        conversation_id=conv_id,
        interaction_id=f"int_{uuid.uuid4().hex[:8]}",
        response_type=response_type,
        message=reply_text,
        data=last_analytics_data,
        chart=chart_spec,
        actions=collected_actions,
        pending_confirmation=pending_conf,
        sources=[f"{schema.get('source', 'Provider')} ({schema.get('dataset_name', '')})"],
        data_as_of=schema.get("last_synced_at") or datetime.now(IST).isoformat(),
    )
