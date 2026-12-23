from __future__ import annotations

import unittest
from typing import Any
from fastapi.testclient import TestClient

from app.main import app
from app.middleware.security import SlidingWindowRateLimiter
from app.models.response import DashboardContext, PendingConfirmation, UIAction
from app.providers.base import DashboardDataProvider
from app.tools.tool_registry import execute_confirmed_action, execute_tool


class MockProvider(DashboardDataProvider):
    def __init__(self) -> None:
        self.rows = [
            {"id": "T-1", "region": "North", "status": "Open"},
            {"id": "T-2", "region": "South", "status": "Closed"},
        ]

    def get_schema(self) -> dict[str, Any]:
        return {
            "source": "MockDB",
            "dataset_name": "Tickets",
            "columns": ["id", "region", "status"],
            "total_rows": len(self.rows),
            "last_synced_at": "2026-12-22T00:00:00Z",
        }

    def query_metrics(self, filters: dict[str, Any], date_range: str = "all") -> dict[str, Any]:
        return {"matched_rows": len(self.rows), "filters": filters, "date_range": date_range}

    def aggregate_by(
        self,
        group_by: str,
        metric: str = "count",
        filters: dict[str, Any] | None = None,
        date_range: str = "all",
        limit: int = 12,
    ) -> list[dict[str, Any]]:
        return [{"region": "North", "count": 1}, {"region": "South", "count": 1}]

    def search_rows(
        self,
        filters: dict[str, Any] | None = None,
        search: str | None = None,
        date_range: str = "all",
        limit: int = 20,
    ) -> dict[str, Any]:
        return {"matched_count": len(self.rows), "rows": self.rows[:limit]}

    def refresh(self) -> dict[str, Any]:
        return {"ok": True}

    def find_record(self, identifier: str) -> dict[str, Any] | None:
        return next((r for r in self.rows if r["id"] == identifier), None)

    def update_record(self, record_ref: dict[str, Any], column: str, value: Any) -> dict[str, Any]:
        record_ref[column] = value
        return {"ok": True}


class BackendProductionTests(unittest.TestCase):
    def test_health_and_request_id(self) -> None:
        client = TestClient(app)
        resp = client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.headers.get("X-Request-ID"))
        self.assertEqual(resp.json()["status"], "ok")

    def test_rate_limiter(self) -> None:
        limiter = SlidingWindowRateLimiter(max_requests_per_minute=2)
        self.assertEqual(limiter.allow("1.2.3.4")[0], True)
        self.assertEqual(limiter.allow("1.2.3.4")[0], True)
        allowed, retry = limiter.allow("1.2.3.4")
        self.assertFalse(allowed)
        self.assertGreaterEqual(retry, 1)

    def test_provider_tools_and_confirmation_flow(self) -> None:
        provider = MockProvider()
        ctx = DashboardContext(
            dashboard_id="tickets",
            dashboard_name="Support Tickets",
            available_filters={"region": ["All", "North", "South"]},
            available_pages=["tickets"],
        )
        actions: list[UIAction] = []
        charts: list[dict[str, Any]] = []
        confs: list[PendingConfirmation] = []

        # Level 1
        chart_res = execute_tool(
            "get_chart_data",
            {"chart_type": "bar", "group_by": "region"},
            ctx,
            actions,
            charts,
            confs,
            provider=provider,
        )
        self.assertEqual(chart_res["type"], "bar")
        self.assertEqual(len(charts), 1)

        # Level 2
        execute_tool(
            "apply_filter",
            {"filters": {"region": "North"}},
            ctx,
            actions,
            charts,
            confs,
            provider=provider,
        )
        self.assertEqual(actions[0].type, "apply_filter")

        # Level 3
        upd = execute_tool(
            "update_record",
            {"identifier": "T-1", "column": "status", "value": "Closed"},
            ctx,
            actions,
            charts,
            confs,
            provider=provider,
        )
        self.assertEqual(upd["status"], "requires_confirmation")
        conf_id = confs[0].confirmation_id

        res = execute_confirmed_action(conf_id, approved=True)
        self.assertTrue(res["ok"])
        self.assertTrue(res["executed"])
        self.assertEqual(provider.rows[0]["status"], "Closed")

    def test_dashboard_control_tools(self) -> None:
        provider = MockProvider()
        ctx = DashboardContext(
            dashboard_id="data",
            dashboard_name="Source Data",
            active_filters={"region": "North", "date_range": "today"},
            available_filters={"region": ["All", "North", "South"]},
            available_pages=["overview", "data", "sla", "pending"],
            visible_metrics={"total_files": 2},
        )
        actions: list[UIAction] = []
        charts: list[dict[str, Any]] = []
        confs: list[PendingConfirmation] = []

        state = execute_tool("get_dashboard_state", {}, ctx, actions, charts, confs, provider=provider)
        self.assertEqual(state["active_filters"]["region"], "North")
        self.assertEqual(state["visible_metrics"]["total_files"], 2)

        metric = execute_tool(
            "explain_metric",
            {"metric_name": "sla_compliance"},
            ctx,
            actions,
            charts,
            confs,
            provider=provider,
        )
        self.assertEqual(metric["metric_key"], "sla_compliance")
        self.assertIn("formula", metric["definition"])
        self.assertEqual(actions[-1].type, "focus_section")
        self.assertEqual(actions[-1].payload["item_name"], "sla_compliance")

        actions.clear()
        updates = execute_tool(
            "get_daily_updates",
            {"navigate_and_filter": True},
            ctx,
            actions,
            charts,
            confs,
            provider=provider,
        )
        self.assertEqual(updates["date_range"], "today")
        self.assertEqual([a.type for a in actions], ["navigate_to_page", "change_date_range"])
        self.assertEqual(actions[0].payload["page"], "overview")
        self.assertEqual(actions[1].payload["date_range"], "today")

        opened = execute_tool(
            "open_file",
            {"identifier": "T-1"},
            ctx,
            actions,
            charts,
            confs,
            provider=provider,
        )
        self.assertEqual(opened["status"], "opened")
        self.assertEqual(opened["route"], "/tickets/T-1")
        self.assertEqual(actions[-1].type, "open_file")

        focused = execute_tool(
            "focus_dashboard_section",
            {"section": "employees", "tab": "chart", "item_name": "Riya"},
            ctx,
            actions,
            charts,
            confs,
            provider=provider,
        )
        self.assertEqual(focused["status"], "focused")
        self.assertEqual(actions[-1].type, "focus_section")
        self.assertEqual(actions[-1].payload["section"], "employees")
        self.assertEqual(actions[-1].payload["tab"], "chart")

        issues = execute_tool(
            "explain_issues",
            {"issue_name": "Printing Failed", "show_chart": True, "open_files": True},
            ctx,
            actions,
            charts,
            confs,
            provider=provider,
        )
        self.assertEqual(issues["issue_name"], "Printing Failed")
        self.assertEqual(actions[-1].type, "focus_section")
        self.assertTrue(actions[-1].payload["show_files"])

        walkthrough = execute_tool(
            "give_dashboard_walkthrough",
            {"section": "full"},
            ctx,
            actions,
            charts,
            confs,
            provider=provider,
        )
        self.assertEqual(walkthrough["walkthrough_scope"], "full")
        self.assertIn("kpis", walkthrough["blueprint"])
        self.assertIn("charts_and_sections", walkthrough["blueprint"])
        self.assertEqual(actions[-1].type, "focus_section")


if __name__ == "__main__":
    unittest.main()
