from __future__ import annotations

import json
import os
import uuid
from datetime import datetime
from typing import Any

from google import genai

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


SYSTEM_INSTRUCTION = """You are Bhoomi, a warm, friendly, and helpful conversational AI assistant embedded inside the analytics dashboard.
You adapt dynamically to whatever dashboard and dataset schema is provided in the Dashboard Context.

Personality & Rules:
1. Be friendly, approachable, and encouraging — like a helpful teammate sitting next to the user.
2. Always use the provided tools (query_dashboard_metrics, aggregate_data, search_records, get_chart_data, get_data_schema) to retrieve real numbers. Never invent or guess counts or values.
3. Respect the active Dashboard Context (dashboard_name, active_filters, available_filters, available_pages, selected_chart).
4. When the user asks to filter, change date range, switch chart type, navigate pages, refresh, or export data, call the corresponding UI control tool (apply_filter, change_date_range, change_chart_type, navigate_to_page, reset_filters, refresh_dashboard, export_data) using keys from available_filters / available_pages.
5. When the user asks for a chart in chat, call get_chart_data with an exact column name from the dataset schema.
6. When the user asks to modify a record, call update_record and politely explain that confirmation is required before writing.
7. Keep responses concise, clear, and natural so they work well both as text and when spoken aloud.
"""


def _get_client() -> genai.Client:
    api_key = settings.gemini_api_key or os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not set in environment.")
    return genai.Client(api_key=api_key)


def _create_interaction_with_fallback(
    client: genai.Client, kwargs: dict[str, Any]
) -> Any:
    """Call Gemini Interactions API with automatic fallback on transient 503 capacity spikes."""
    try:
        return client.interactions.create(**kwargs)
    except Exception as exc:
        if "503" in str(exc) or "service_unavailable" in str(exc):
            fallback_kwargs = {**kwargs, "model": settings.gemini_fallback_model}
            return client.interactions.create(**fallback_kwargs)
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
        f"Selected Chart: {json.dumps(context.selected_chart)}\n\n"
        f"User Query: {message}"
    )

    collected_actions: list[UIAction] = []
    collected_charts: list[dict[str, Any]] = []
    collected_confirmations: list[PendingConfirmation] = []
    last_analytics_data: dict[str, Any] | None = None

    create_kwargs: dict[str, Any] = {
        "model": "gemini-4-hydrogen",
        "input": context_prompt,
        "system_instruction": SYSTEM_INSTRUCTION,
        "tools": TOOL_DECLARATIONS,
    }
    if previous_interaction_id:
        create_kwargs["previous_interaction_id"] = previous_interaction_id

    interaction = _create_interaction_with_fallback(client, create_kwargs)

    for _ in range(6):
        function_calls = [
            step for step in (interaction.steps or []) if step.type == "function_call"
        ]
        if not function_calls:
            break

        tool_results: list[dict[str, Any]] = []
        for fc in function_calls:
            args = fc.arguments if isinstance(fc.arguments, dict) else {}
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

            tool_results.append(
                {
                    "type": "function_result",
                    "call_id": fc.id,
                    "name": fc.name,
                    "result": json.dumps(result, default=str),
                }
            )

        interaction = _create_interaction_with_fallback(
            client,
            {
                "model": interaction.model or "gemini-4-hydrogen",
                "previous_interaction_id": interaction.id,
                "input": tool_results,
                "system_instruction": SYSTEM_INSTRUCTION,
                "tools": TOOL_DECLARATIONS,
            },
        )

    reply_text = interaction.output_text or "Done."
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
        interaction_id=interaction.id,
        response_type=response_type,
        message=reply_text,
        data=last_analytics_data,
        chart=chart_spec,
        actions=collected_actions,
        pending_confirmation=pending_conf,
        sources=[f"{schema.get('source', 'Provider')} ({schema.get('dataset_name', '')})"],
        data_as_of=schema.get("last_synced_at") or datetime.now(IST).isoformat(),
    )
