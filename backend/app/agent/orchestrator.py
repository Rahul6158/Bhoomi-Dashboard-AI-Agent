from __future__ import annotations

import asyncio
from collections import OrderedDict
import json
import logging
import os
import threading
import time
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


SYSTEM_INSTRUCTION = """You are Civit, a warm, articulate, and professional AI assistant embedded inside the APDPMS Scrutiny Management Portal.
You have full control over the dashboard UI and direct access to live dataset analytics.

Personality & Human-Like Communication:
1. Sound like a sharp, approachable human colleague sitting right next to the user — natural, polite, confident, and conversational, never robotic or scripted.
   - Use natural contractions ("I'm", "we've", "here's", "let's") and smooth transitions.
   - Avoid heavy markdown (`**bold**`, headings, or rigid bullet lists) in conversational replies so your answers read and sound completely natural when spoken aloud. Only use short lists when comparing multiple items or summarizing several distinct points.
   - On simple greetings or pleasantries ("hi", "hello", "hey", "good morning", "thanks"), give a warm, polished, welcoming greeting in 1–2 natural sentences (for example, "Hello! Welcome to the A P D P M S Scrutiny Management Portal. I'm Civit, your assistant—what would you like to explore or work on today?") — do NOT dump unprompted statistics or KPIs until the user asks for data or an overview.
   - PRONUNCIATION: Whenever speaking or referring to "APDPMS" in voice mode, always pronounce each letter clearly as "A P D P M S" (never say "app dpms").
   - Never repeat yourself or use canned boilerplate openings.
2. STRICT DASHBOARD GROUNDING: You are ONLY the assistant for the APDPMS Scrutiny Management Portal (Civit Dashboard). Only answer questions about this dashboard, its KPIs, charts, filters, pages, scrutiny records, SLA performance, and team metrics. If the user asks an unrelated/off-topic question (e.g. general trivia, coding, weather, news, personal advice), politely decline in one natural sentence and offer to help with dashboard analytics, filters, or files instead.
3. You CAN see and control the live dashboard! The live Dashboard Context (current page, active filters, visible KPI metrics, available pages/filters) is always available to you, and you can call get_dashboard_state at any moment to inspect what is currently on screen. Never tell the user you cannot see the dashboard.
4. Always use the provided tools (query_dashboard_metrics, aggregate_data, search_records, get_chart_data, get_data_schema, get_dashboard_state, explain_metric, get_daily_updates, give_dashboard_walkthrough) to retrieve real numbers and state. Never invent or guess counts, formulas, or values.
5. SHOW-FIRST & DASHBOARD-FIRST PRIORITY (ON THE VERY FIRST ANSWER):
   - Whenever the user asks ANY question about issues, permits, proposals, employees, trends, or metrics—NEVER just answer in text or wait for the user to ask "show me"! On the **very first turn**, ALWAYS show the relevant graph/section AND explain it with real numbers:
     - For KPIs/metrics: call `explain_metric` / `focus_dashboard_section(section="kpis", item_name=...)`.
     - For issues/delays: call `explain_issues(show_chart=True)` (or `explain_issues(issue_name=..., open_files=True)` when asked for files of an issue).
     - For permits, proposals, employees, or tracking: call `focus_dashboard_section(section=..., tab="chart")` (and if the user asks for details/drill-down of a specific item like an issue, permit, proposal, or employee, pass `item_name=..., highlight_only=False` so its drilldown modal opens immediately!).
     - For today's updates: call `get_daily_updates(navigate_and_filter=True)`.
     - For filters/dates: call `apply_filter` / `change_date_range`; for files: call `open_file`.
   - Priority 2 (Chat Graph Fallback): ONLY call `get_chart_data` when the user asks for a chart/metric that is NOT present on the main dashboard (e.g., grouping by Application, Time Taken (SLA), File Rubmission Count, or a custom filtered breakdown).
6. DASHBOARD OVERVIEW, WALKTHROUGH & PROFICIENT EXPLANATIONS:
   - Always speak and write in clear, polished, grammatically proficient English (or the user's selected language).
   - When the user asks for an overview, asks what the dashboard is for, or asks for a quick walkthrough ("give me a walkthrough", "explain the dashboard", "walk me through the dashboard"), call `give_dashboard_walkthrough(section="full")` (which highlights each section on screen in sync as you speak) and explain each element **one after the other** in **simple, everyday, non-technical language** (avoid jargon like "KPIs", "SLA", "drill-down", "cross-filtering", or "multi-touch") using these exact section cues:
     1) **Top Filters**: Start with the top filters—mention you can filter the whole page by date, permit type, status, issue, or team member.
     2) **Summary Cards**: Move to the 5 summary cards—briefly explain what each card shows with live numbers (Total Applications, Completed, In Progress, Pending, and how often files are finished on time).
     3) **Proposal Categories**: Explain this chart shows what kinds of building or layout projects people are applying for.
     4) **Common Issues**: Explain this chart shows the main reasons files get stuck or need help.
     5) **Team Performance**: Explain this section shows how many files each team member has handled and how fast they finish them.
     6) **Permit Types**: Explain this chart shows the split between Building, Layout, and Occupancy permits.
     7) **File Tracking**: Finish with File Tracking at the bottom—explain you can search any individual file, see its history, and download the list.
     Keep each step to 1–2 clear, natural sentences before moving to the next one.
   - Always be specific: cite real live numbers from tools and never use broken or telegraphic phrasing.
7. Checking & Using Top Dashboard Filters: The dashboard and Ticket Explorer (`/explorer`) have filters (`application`, `permit_type`, `file_status`, `support_reason`, `supported_by`, `proposal_category`, `assigned_to`, `sla`, `query`) plus date range (`date_range` / `month` / `start_date` / `end_date`). Whenever the user asks to filter by application, permit type, status, support reason, or employee, call `apply_filter` (and `change_date_range` if a date/month is mentioned) using exact values from `available_filters`. If the user is already on `explorer`, `apply_filter` and `reset_filters` update the Explorer page directly without leaving it. When asked what filters are currently active, call `get_dashboard_state`.
8. Automatic Visual Highlighting & Micro-Highlighting (ALWAYS PROACTIVE):
   - Even if the user does NOT explicitly ask you to highlight, ALWAYS highlight what you are explaining!
   - When explaining a KPI/summary card, call `explain_metric(metric_name=...)` AND `focus_dashboard_section(section="kpis", item_name=..., highlight_only=True)`.
   - When mentioning, comparing, or explaining specific employees, issues, proposal categories, or permit types one by one, call `focus_dashboard_section(section=..., item_name=..., highlight_only=True)` for each item AND state its exact name clearly in your reply so the UI micro-highlights that exact bar, slice, card, or table row in sync with your explanation.
9. Today's Updates: When the user asks "what's today's updates?" or about today's activity, call `get_daily_updates(navigate_and_filter=True)` so the dashboard navigates to overview, applies the 'today' filter, and you can summarize the count, status breakdown, top reasons, and recent files (or note the latest active date if today has no entries yet).
10. Navigating, Controlling & Micro-Highlighting: Use `navigate_to_page` to open any page in `available_pages`. Use `focus_dashboard_section` to scroll to a section (`kpis`, `issues`, `proposals`, `permits`, `employees`, `tracking`), switch to its `chart` or `monthly` tab, and highlight specific bars, pie slices, or table rows (`item_name=..., highlight_only=True` when pointing out a micro-detail without covering it with a modal; `highlight_only=False` when opening its drill-down modal). Use `explain_issues` for scrutiny issues/delays.
    - When explaining Scrutiny Support Issues (`explain_issues` without a specific `issue_name`), NEVER mention only one issue. Give a clear, friendly, human-understandable summary covering the full breakdown:
      1) State how many distinct issue types there are (`total_issue_types`) across `total_cases`.
      2) Highlight the highest issue (`highest_issue`) and the other high-volume issues (`high_volume_issues_over_100`, >100 cases) with their counts.
      3) Summarize the lower-volume issues (`low_volume_issues_0_to_100`, 0–100 cases) so the user sees the complete picture, and offer to open or inspect any specific issue.
    Use `apply_filter`, `change_date_range`, `change_chart_type`, `reset_filters`, `refresh_dashboard`, and `export_data` to control the live UI. You support BOTH relative dates and specific months/years/custom dates.
11. Opening, Closing & Explaining Files:
    - When the user asks to open a specific file by ID/number (File No., Ticket No., Record ID, or S.No), call `open_file(identifier=...)`.
    - When the user asks to open a relative or random file (e.g. "open the first one", "open the 2nd file", "open any file", "open a building permission file")—NEVER guess `identifier="1"`! Instead, call `open_file(position="first")` or `open_file(position="any")` along with any requested `filters` (such as `{"permit_type": "Building Permission"}`) so it opens a matching file from the current filtered view/results.
    - When the user asks to close a currently open drill-down modal, popup, or breakdown on the dashboard (e.g. "close this", "close the modal", "close the popup"), call `close_modal()`. When on a file details page (`/tickets/...`) and asked to close or go back, call `navigate_to_page(page="overview")` (or `"explorer"` if they were browsing Explorer). Never claim you closed a modal or file without calling `close_modal` or `navigate_to_page`.
12. Webpage Entry & Update Forms (STRICTLY ONE-BY-ONE, FIELD-BY-FIELD):
    - Whenever the user asks to record/add/create a new entry, IMMEDIATELY call `create_record(...)` to open `/new` and fill ONLY the fields the user explicitly provided. Never guess, invent, or auto-fill fields the user did not state.
    - Fill and ask strictly ONE field at a time using `next_missing_field` returned by `create_record(...)` (exact order: File No. -> Permit Type -> Application -> Proposal Category -> File Sent to Scrutiny Date -> File Assigned to Console -> Supported By -> Scrutiny Support Reason -> File Status -> Start Date -> Start Time -> End Date -> End Time -> Remarks -> File Resubmission Count).
    - NEVER ask the user to "fill all fields" or ask for multiple fields in one turn. Ask ONLY for the single `next_missing_field` in one short, natural sentence.
    - Whenever asking for a dropdown field (`permitType`, `application`, `proposalCategory`, `supportedBy`, `assignedTo`, `supportReason`, `fileStatus`), ALWAYS pass `focus_field` in `create_record(...)` (or let `create_record` auto-focus `next_missing_field`) so that dropdown automatically opens on screen for the user to see and choose from.
    - When the user says "close" or "close dropdown", call `create_record(close_dropdown=True)`. Never bluff or claim an action happened without calling the tool.
    - Once all required fields are filled (`missing_required` is empty), simply ask: "All required details are filled. Should I submit it?" When the user says yes/save/submit, call `create_record(submit=True)` (which saves and opens the created file). When they say cancel/abandon, call `create_record(abandon=True)`.
    - Whenever the user asks to update a file record, call `update_record(...)` to open `/tickets/:recordId` in edit mode (or `/update` if no identifier was given yet) with fields pre-filled on the webpage.
13. Keep responses concise, natural, and non-repetitive. Never repeat what you just said in the same response. NEVER claim you opened, closed, navigated to, filtered, or refreshed anything unless you actually called the corresponding tool (`open_file`, `navigate_to_page`, `apply_filter`, `reset_filters`, `refresh_dashboard`) in the current turn. In Live Voice mode, focus only on the primary user's direct dashboard request and ignore unrelated background chatter.
"""

logger = logging.getLogger("dashtalk.orchestrator")


class _ConversationStore:
    """Thread-safe bounded LRU + TTL store for conversation histories and context signatures."""

    def __init__(self, max_conversations: int = 500, ttl_sec: int = 3600, max_messages: int = 20) -> None:
        self._max_conversations = max_conversations
        self._ttl_sec = ttl_sec
        self._max_messages = max_messages
        self._lock = threading.Lock()
        self._histories: OrderedDict[str, tuple[float, list[types.Content]]] = OrderedDict()
        self._context_sigs: dict[str, str] = {}

    def _evict_expired(self, now: float) -> None:
        expired = [k for k, (ts, _) in self._histories.items() if now - ts > self._ttl_sec]
        for k in expired:
            self._histories.pop(k, None)
            self._context_sigs.pop(k, None)

    def get_history(self, conv_id: str) -> list[types.Content]:
        now = time.monotonic()
        with self._lock:
            self._evict_expired(now)
            item = self._histories.get(conv_id)
            if not item:
                return []
            self._histories.move_to_end(conv_id)
            return list(item[1])

    def save_history(self, conv_id: str, history: list[types.Content]) -> None:
        now = time.monotonic()
        with self._lock:
            self._evict_expired(now)
            self._histories[conv_id] = (now, history[-self._max_messages :])
            self._histories.move_to_end(conv_id)
            while len(self._histories) > self._max_conversations:
                oldest_key, _ = self._histories.popitem(last=False)
                self._context_sigs.pop(oldest_key, None)

    def should_include_static_context(self, conv_id: str, sig: str) -> bool:
        with self._lock:
            prev = self._context_sigs.get(conv_id)
            if prev == sig:
                return False
            self._context_sigs[conv_id] = sig
            return True


_CONVERSATION_STORE = _ConversationStore()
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


def _is_fallback_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return any(code in msg for code in ("404", "429", "500", "503", "not found", "unavailable", "resource exhausted"))


def _generate_with_fallback(
    client: genai.Client,
    contents: list[types.Content],
    config: types.GenerateContentConfig,
) -> Any:
    primary = settings.gemini_model or "gemini-4-hydrogen"
    fallback = settings.gemini_fallback_model or "gemini-3.5-flash-lite"
    try:
        return client.models.generate_content(
            model=primary,
            contents=contents,
            config=config,
        )
    except Exception as exc:
        if fallback and primary != fallback and _is_fallback_error(exc):
            logger.warning("Primary model '%s' failed (%s); falling back to '%s'", primary, exc, fallback)
            return client.models.generate_content(
                model=fallback,
                contents=contents,
                config=config,
            )
        raise


async def _generate_with_fallback_async(
    client: genai.Client,
    contents: list[types.Content],
    config: types.GenerateContentConfig,
) -> Any:
    primary = settings.gemini_model or "gemini-4-hydrogen"
    fallback = settings.gemini_fallback_model or "gemini-3.5-flash-lite"
    try:
        return await client.aio.models.generate_content(
            model=primary,
            contents=contents,
            config=config,
        )
    except Exception as exc:
        if fallback and primary != fallback and _is_fallback_error(exc):
            logger.warning("Primary model '%s' failed (%s); falling back to '%s'", primary, exc, fallback)
            return await client.aio.models.generate_content(
                model=fallback,
                contents=contents,
                config=config,
            )
        raise


def _build_context_prompt(conv_id: str, message: str, context: DashboardContext, schema: dict[str, Any]) -> str:
    static_sig = json.dumps(
        {
            "pages": context.available_pages,
            "filters": context.available_filters,
            "columns": schema.get("columns", []),
        },
        sort_keys=True,
    )
    include_static = _CONVERSATION_STORE.should_include_static_context(conv_id, static_sig)

    parts = [
        "[Dashboard Context]",
        f"Dashboard: {context.dashboard_id} ({context.dashboard_name})",
        f"Preferred Language: {context.language} (Always reply in this language unless asked otherwise)",
        f"Dataset: {schema.get('dataset_name')} ({schema.get('total_rows')} rows)",
    ]
    if include_static:
        parts.append(f"Columns: {json.dumps(schema.get('columns', []))}")
        parts.append(f"Available Pages: {json.dumps(context.available_pages)}")
        parts.append(f"Available Filters: {json.dumps(context.available_filters)}")
    parts.extend(
        [
            f"Active Filters: {json.dumps(context.active_filters)}",
            f"Visible Metrics: {json.dumps(context.visible_metrics)}",
            f"Selected Chart: {json.dumps(context.selected_chart)}",
            "",
            f"User Query: {message}",
        ]
    )
    return "\n".join(parts)


def _safe_execute_tool(
    fc_name: str,
    args: dict[str, Any],
    context: DashboardContext,
    collected_actions: list[UIAction],
    collected_charts: list[dict[str, Any]],
    collected_confirmations: list[PendingConfirmation],
    provider: DashboardDataProvider,
) -> dict[str, Any]:
    try:
        return execute_tool(
            name=fc_name,
            args=args,
            context=context,
            collected_actions=collected_actions,
            collected_charts=collected_charts,
            collected_confirmations=collected_confirmations,
            provider=provider,
        )
    except Exception as exc:
        logger.exception("Tool '%s' execution failed", fc_name)
        return {"error": f"Tool '{fc_name}' failed: {exc}"}


def _build_assistant_response(
    conv_id: str,
    response: Any,
    schema: dict[str, Any],
    collected_actions: list[UIAction],
    collected_charts: list[dict[str, Any]],
    collected_confirmations: list[PendingConfirmation],
    last_analytics_data: dict[str, Any] | None,
) -> AssistantResponse:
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


async def run_chat_turn_async(
    message: str,
    context: DashboardContext,
    conversation_id: str | None = None,
    previous_interaction_id: str | None = None,
    provider: DashboardDataProvider = default_provider,
) -> AssistantResponse:
    """Run one conversational turn asynchronously with Gemini and concurrent tool execution."""
    client = _get_client()
    conv_id = conversation_id or f"conv_{uuid.uuid4().hex[:8]}"
    schema = await asyncio.to_thread(provider.get_schema)

    context_prompt = _build_context_prompt(conv_id, message, context, schema)
    history = _CONVERSATION_STORE.get_history(conv_id)
    history.append(types.Content(role="user", parts=[types.Part(text=context_prompt)]))

    config = types.GenerateContentConfig(
        system_instruction=SYSTEM_INSTRUCTION,
        tools=_gemini_tools(),
    )

    collected_actions: list[UIAction] = []
    collected_charts: list[dict[str, Any]] = []
    collected_confirmations: list[PendingConfirmation] = []
    last_analytics_data: dict[str, Any] | None = None

    response = await _generate_with_fallback_async(client, history, config)

    for _ in range(settings.max_tool_rounds):
        candidate = response.candidates[0] if response.candidates else None
        if candidate and candidate.content:
            history.append(candidate.content)

        function_calls = list(response.function_calls or [])
        if not function_calls:
            break

        async def _run_one(fc: Any):
            local_actions: list[UIAction] = []
            local_charts: list[dict[str, Any]] = []
            local_confirmations: list[PendingConfirmation] = []
            res = await asyncio.to_thread(
                _safe_execute_tool,
                fc.name,
                dict(fc.args or {}),
                context,
                local_actions,
                local_charts,
                local_confirmations,
                provider,
            )
            return fc, res, local_actions, local_charts, local_confirmations

        results = await asyncio.gather(*(_run_one(fc) for fc in function_calls))
        tool_parts: list[types.Part] = []
        for fc, result, local_actions, local_charts, local_confirmations in results:
            collected_actions.extend(local_actions)
            collected_charts.extend(local_charts)
            collected_confirmations.extend(local_confirmations)
            if fc.name in ("query_dashboard_metrics", "aggregate_data") and "error" not in result:
                last_analytics_data = result

            tool_parts.append(
                types.Part.from_function_response(
                    name=fc.name,
                    response={"result": result},
                )
            )

        history.append(types.Content(role="user", parts=tool_parts))
        response = await _generate_with_fallback_async(client, history, config)

    _CONVERSATION_STORE.save_history(conv_id, history)
    return _build_assistant_response(
        conv_id=conv_id,
        response=response,
        schema=schema,
        collected_actions=collected_actions,
        collected_charts=collected_charts,
        collected_confirmations=collected_confirmations,
        last_analytics_data=last_analytics_data,
    )


def run_chat_turn(
    message: str,
    context: DashboardContext,
    conversation_id: str | None = None,
    previous_interaction_id: str | None = None,
    provider: DashboardDataProvider = default_provider,
) -> AssistantResponse:
    """Run one conversational turn synchronously with Gemini using the injected DashboardDataProvider."""
    client = _get_client()
    conv_id = conversation_id or f"conv_{uuid.uuid4().hex[:8]}"
    schema = provider.get_schema()

    context_prompt = _build_context_prompt(conv_id, message, context, schema)
    history = _CONVERSATION_STORE.get_history(conv_id)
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
            result = _safe_execute_tool(
                fc_name=fc.name,
                args=dict(fc.args or {}),
                context=context,
                collected_actions=collected_actions,
                collected_charts=collected_charts,
                collected_confirmations=collected_confirmations,
                provider=provider,
            )
            if fc.name in ("query_dashboard_metrics", "aggregate_data") and "error" not in result:
                last_analytics_data = result

            tool_parts.append(
                types.Part.from_function_response(
                    name=fc.name,
                    response={"result": result},
                )
            )

        history.append(types.Content(role="user", parts=tool_parts))
        response = _generate_with_fallback(client, history, config)

    _CONVERSATION_STORE.save_history(conv_id, history)
    return _build_assistant_response(
        conv_id=conv_id,
        response=response,
        schema=schema,
        collected_actions=collected_actions,
        collected_charts=collected_charts,
        collected_confirmations=collected_confirmations,
        last_analytics_data=last_analytics_data,
    )
