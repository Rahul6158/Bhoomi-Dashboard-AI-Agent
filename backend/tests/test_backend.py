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


if __name__ == "__main__":
    unittest.main()
