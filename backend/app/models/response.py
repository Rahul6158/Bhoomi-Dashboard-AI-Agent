from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


class DashboardContext(BaseModel):
    """Dashboard-agnostic context sent by any frontend dashboard."""

    dashboard_id: str = "overview"
    dashboard_name: str = "Analytics Dashboard"
    language: str = "en-US"
    active_filters: dict[str, Any] = Field(default_factory=dict)
    available_filters: dict[str, list[str]] = Field(default_factory=dict)
    available_pages: list[str] = Field(default_factory=lambda: ["overview", "data"])
    selected_metric: str | None = None
    selected_chart: dict[str, Any] | None = None
    visible_metrics: dict[str, Any] = Field(default_factory=dict)


class ChatRequest(BaseModel):
    """Incoming chat message from the frontend assistant panel."""

    message: str
    conversation_id: str | None = None
    previous_interaction_id: str | None = None
    context: DashboardContext = Field(default_factory=DashboardContext)


class UIAction(BaseModel):
    """Approved frontend action instruction for the Dashboard Action Controller."""

    type: str
    payload: dict[str, Any] = Field(default_factory=dict)
    label: str = ""


class PendingConfirmation(BaseModel):
    """Level-3 data-changing action awaiting explicit user approval."""

    confirmation_id: str
    action_name: str
    summary: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    affected_count: int = 0


class ChartSpec(BaseModel):
    """Validated chart specification rendered by ECharts."""

    type: Literal["bar", "line", "pie"] = "bar"
    title: str
    x_axis: str
    y_axis: str
    data: list[dict[str, Any]] = Field(default_factory=list)


class AssistantResponse(BaseModel):
    """Structured response contract returned to the frontend."""

    conversation_id: str
    interaction_id: str | None = None
    response_type: Literal["text", "metric", "chart", "analysis", "action"] = "text"
    message: str
    data: dict[str, Any] | None = None
    chart: ChartSpec | None = None
    insights: list[str] = Field(default_factory=list)
    actions: list[UIAction] = Field(default_factory=list)
    pending_confirmation: PendingConfirmation | None = None
    sources: list[str] = Field(default_factory=list)
    data_as_of: str


class ConfirmActionRequest(BaseModel):
    """User confirmation or cancellation for a Level-3 action."""

    confirmation_id: str
    approved: bool
