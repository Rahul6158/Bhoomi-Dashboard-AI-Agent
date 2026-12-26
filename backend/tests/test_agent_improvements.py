from __future__ import annotations

import asyncio
import types as py_types
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from starlette.requests import Request

from app.agent.orchestrator import (
    _ConversationStore,
    _generate_with_fallback,
    run_chat_turn_async,
)
from app.api.voice import consume_ws_ticket, issue_ws_ticket
from app.middleware.security import _extract_client_ip
from app.models.response import DashboardContext
from app.tools.tool_registry import _norm_date, _norm_time, execute_tool


class DummyProvider:
    def get_schema(self):
        return {"dataset_name": "Scrutiny_Records", "total_rows": 10, "columns": ["File No."], "source": "Test"}

    def find_record(self, identifier: str):
        if identifier == "FILE-123":
            return {"Record ID": "REC-1", "File No.": "FILE-123"}
        return None


class AgentImprovementsTests(unittest.TestCase):
    def test_conversation_store_lru_and_context_dedup(self):
        store = _ConversationStore(max_conversations=2, ttl_sec=60, max_messages=3)
        store.save_history("c1", ["m1", "m2", "m3", "m4"])
        self.assertEqual(store.get_history("c1"), ["m2", "m3", "m4"])

        store.save_history("c2", ["a"])
        store.save_history("c3", ["b"])
        # c1 should be evicted as least recently used
        self.assertEqual(store.get_history("c1"), [])
        self.assertEqual(store.get_history("c2"), ["a"])

        self.assertTrue(store.should_include_static_context("c2", "sig1"))
        self.assertFalse(store.should_include_static_context("c2", "sig1"))
        self.assertTrue(store.should_include_static_context("c2", "sig2"))

    def test_generate_with_fallback_uses_primary_then_fallback(self):
        mock_client = MagicMock()
        mock_client.models.generate_content.side_effect = [
            RuntimeError("404 model not found"),
            py_types.SimpleNamespace(text="fallback ok"),
        ]
        res = _generate_with_fallback(mock_client, [], MagicMock())
        self.assertEqual(res.text, "fallback ok")
        self.assertEqual(mock_client.models.generate_content.call_count, 2)
        first_model = mock_client.models.generate_content.call_args_list[0].kwargs["model"]
        second_model = mock_client.models.generate_content.call_args_list[1].kwargs["model"]
        self.assertNotEqual(first_model, second_model)

    def test_run_chat_turn_async_handles_tool_errors_and_parallel_calls(self):
        fc_bad = py_types.SimpleNamespace(name="unknown_or_crashing_tool", args={})
        fc_nav = py_types.SimpleNamespace(name="navigate_to_page", args={"page": "new"})

        first_resp = py_types.SimpleNamespace(
            candidates=[py_types.SimpleNamespace(content=py_types.SimpleNamespace(role="model", parts=[]))],
            function_calls=[fc_bad, fc_nav],
            text="",
        )
        second_resp = py_types.SimpleNamespace(
            candidates=[],
            function_calls=[],
            text="Recovered and opened New Entry.",
        )

        mock_client = MagicMock()
        mock_client.aio.models.generate_content = AsyncMock(side_effect=[first_resp, second_resp])

        def _fake_exec(name, **kwargs):
            if name == "unknown_or_crashing_tool":
                raise ValueError("boom")
            return execute_tool(name=name, **kwargs)

        with (
            patch("app.agent.orchestrator._get_client", return_value=mock_client),
            patch("app.agent.orchestrator.execute_tool", side_effect=_fake_exec),
        ):
            ctx = DashboardContext(dashboard_id="overview", available_pages=["overview", "new"])
            resp = asyncio.run(run_chat_turn_async("open new", ctx, provider=DummyProvider()))

        self.assertEqual(resp.message, "Recovered and opened New Entry.")
        self.assertEqual(resp.response_type, "action")
        self.assertEqual(len(resp.actions), 1)
        self.assertEqual(resp.actions[0].type, "navigate_to_page")

    def test_ws_ticket_single_use_and_client_ip(self):
        ticket = issue_ws_ticket()
        self.assertTrue(consume_ws_ticket(ticket))
        self.assertFalse(consume_ws_ticket(ticket))
        self.assertFalse(consume_ws_ticket(""))

        req = Request(
            {
                "type": "http",
                "method": "GET",
                "path": "/api/health",
                "headers": [(b"x-forwarded-for", b"203.0.113.5, 10.0.0.1")],
                "client": ("127.0.0.1", 12345),
            }
        )
        self.assertEqual(_extract_client_ip(req), "203.0.113.5")

    def test_date_time_normalizers(self):
        self.assertEqual(_norm_date("25/12/2026"), "2026-12-25")
        self.assertEqual(_norm_date("12th Oct 2026"), "2026-10-12")
        self.assertRegex(_norm_date("today"), r"^\d{4}-\d{2}-\d{2}$")
        self.assertRegex(_norm_date("yesterday"), r"^\d{4}-\d{2}-\d{2}$")
        self.assertEqual(_norm_time("2:30 pm"), "14:30")
        self.assertEqual(_norm_time("12:05 am"), "00:05")
        self.assertEqual(_norm_time("10 am"), "10:00")
        self.assertEqual(_norm_time("3pm"), "15:00")
        self.assertEqual(_norm_time("10 30 pm"), "22:30")

    def test_scroll_dropdown_action(self):
        ctx = DashboardContext(dashboard_id="new")
        actions = []
        res = execute_tool(
            name="create_record",
            args={"scroll_dropdown": "down"},
            context=ctx,
            collected_actions=actions,
            collected_charts=[],
            collected_confirmations=[],
            provider=DummyProvider(),
        )
        self.assertEqual(res["status"], "scrolled_dropdown")
        self.assertEqual(actions[0].type, "scroll_form_dropdown")
        self.assertEqual(actions[0].payload["direction"], "down")

    def test_create_record_conditional_required_and_dropdown_validation(self):
        ctx = DashboardContext(
            dashboard_id="new",
            available_filters={
                "permitType": ["BP", "Layout", "OC"],
                "fileStatus": ["Pending", "In Progress", "Resolved", "On Hold"],
            },
        )
        actions = []
        # Pending ticket without endDate/endTime/remarks/resubmissionCount should be submittable
        res = execute_tool(
            name="create_record",
            args={
                "file_no": "FILE-999",
                "permit_type": "bp",
                "application": "APDPMS 1.0",
                "proposal_category": "Residential",
                "file_sent_date": "25/12/2026",
                "file_assigned_console": "25/12/2026",
                "supported_by": "Riya",
                "support_reason": "Drawing Error",
                "file_status": "pending",
                "start_date": "25/12/2026",
                "start_time": "2:15 pm",
                "submit": True,
            },
            context=ctx,
            collected_actions=actions,
            collected_charts=[],
            collected_confirmations=[],
            provider=DummyProvider(),
        )
        self.assertEqual(res["status"], "submitted_form")
        self.assertEqual(res["missing_required"], [])
        self.assertEqual(res["prefilled"]["permitType"], "BP")
        self.assertEqual(res["prefilled"]["fileStatus"], "Pending")
        self.assertEqual(res["prefilled"]["startTime"], "14:15")
        self.assertEqual(res["validation_warnings"], [])
        self.assertTrue(any(a.type == "submit_new_entry" for a in actions))

        # Resolved ticket MUST require endDate and endTime
        res_resolved = execute_tool(
            name="create_record",
            args={
                "file_no": "FILE-999",
                "permit_type": "UnknownType",
                "application": "APDPMS 1.0",
                "proposal_category": "Residential",
                "file_sent_date": "2026-12-25",
                "file_assigned_console": "2026-12-25",
                "supported_by": "Riya",
                "support_reason": "Drawing Error",
                "file_status": "Resolved",
                "start_date": "2026-12-25",
                "start_time": "10:00",
                "submit": True,
            },
            context=ctx,
            collected_actions=[],
            collected_charts=[],
            collected_confirmations=[],
            provider=DummyProvider(),
        )
        self.assertEqual(res_resolved["status"], "opened_form")
        self.assertEqual(res_resolved["missing_required"], ["End Date", "End Time"])
        self.assertEqual(len(res_resolved["validation_warnings"]), 1)

    def test_update_record_normalizes_and_supports_submit(self):
        ctx = DashboardContext(
            dashboard_id="tickets",
            available_filters={"fileStatus": ["Pending", "In Progress", "Resolved", "On Hold"]},
        )
        actions = []
        res = execute_tool(
            name="update_record",
            args={
                "identifier": "FILE-123",
                "updates": {
                    "File Status": "resolved",
                    "End Date": "26/12/2026",
                    "End Time": "4:45 pm",
                },
                "submit": True,
            },
            context=ctx,
            collected_actions=actions,
            collected_charts=[],
            collected_confirmations=[],
            provider=DummyProvider(),
        )
        self.assertEqual(res["status"], "submitted_update")
        self.assertEqual(res["prefilled"]["fileStatus"], "Resolved")
        self.assertEqual(res["prefilled"]["endDate"], "2026-12-26")
        self.assertEqual(res["prefilled"]["endTime"], "16:45")
        self.assertEqual([a.type for a in actions], ["open_file", "prefill_ticket_update", "submit_ticket_update"])

    def test_open_file_by_position_and_explorer_filter(self):
        from app.providers.sheets_provider import _normalize_permit_value

        self.assertEqual(_normalize_permit_value("BP"), "building permission")
        self.assertEqual(_normalize_permit_value("LP"), "layout permission")

        # 1. apply_filter on explorer should NOT force navigate back to overview
        ctx_explorer = DashboardContext(dashboard_id="explorer", active_filters={"permit_type": "All"})
        filter_actions = []
        execute_tool(
            name="apply_filter",
            args={"permit_type": "Building Permission"},
            context=ctx_explorer,
            collected_actions=filter_actions,
            collected_charts=[],
            collected_confirmations=[],
            provider=DummyProvider(),
        )
        self.assertEqual([a.type for a in filter_actions], ["apply_filter"])

        # 2. open_file(position="first") uses visible_records on explorer
        class ExplorerProvider(DummyProvider):
            def find_record(self, identifier: str):
                if identifier == "SCR-100042":
                    return {"_row": 43, "Record ID": "SCR-100042", "File No.": "BP-FILE-42", "Permit Type": "Building Permission"}
                return None

            def search_rows(self, **kwargs):
                return {"matched_count": 1, "rows": [{"_row": 43, "Record ID": "SCR-100042", "File No.": "BP-FILE-42", "Permit Type": "Building Permission"}]}

        ctx_vis = DashboardContext(
            dashboard_id="explorer",
            active_filters={"permit_type": "Building Permission"},
            visible_metrics={"visible_records": [{"recordId": "SCR-100042", "fileNo": "BP-FILE-42"}]},
        )
        open_actions = []
        res_open = execute_tool(
            name="open_file",
            args={"position": "first"},
            context=ctx_vis,
            collected_actions=open_actions,
            collected_charts=[],
            collected_confirmations=[],
            provider=ExplorerProvider(),
        )
        self.assertEqual(res_open["status"], "opened")
        self.assertEqual(res_open["record"]["File No."], "BP-FILE-42")
        self.assertEqual(open_actions[0].type, "open_file")
        self.assertEqual(open_actions[0].payload["route"], "/tickets/SCR-100042")


if __name__ == "__main__":
    unittest.main()
