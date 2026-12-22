from __future__ import annotations

import os
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from app.config import settings

IST = timezone(timedelta(hours=5, minutes=30))


class SheetStore:
    """Thread-safe, TTL-cached in-memory store backed 100% by Google Sheets (.gs)."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.spreadsheet_name: str = "Scny-rpt"
        self.sheets: dict[str, dict[str, Any]] = {}
        self.last_synced_at: datetime | None = None
        self._last_sync_mono: float = 0.0
        self.status: str = "not_synced"
        self.audit_logs: list[dict[str, Any]] = []

    def _script_url(self) -> str:
        url = os.getenv("GOOGLE_SHEET_SCRIPT_URL", "").strip()
        if not url:
            raise RuntimeError("GOOGLE_SHEET_SCRIPT_URL is not set in .env.")
        return url

    def _auth_params(self) -> dict[str, str]:
        token = os.getenv("GOOGLE_SHEET_SCRIPT_TOKEN", "").strip()
        return {"token": token} if token else {}

    def sync(self) -> dict[str, Any]:
        """Fetch all tabs and rows directly from the Google Apps Script Web App."""
        url = self._script_url()
        resp = httpx.get(url, params=self._auth_params(), follow_redirects=True, timeout=30.0)
        resp.raise_for_status()
        payload = resp.json()
        if not payload.get("ok"):
            raise RuntimeError(payload.get("error", "Apps Script returned an error."))

        with self._lock:
            self.spreadsheet_name = payload.get("spreadsheet_name", "Google Sheet")
            self.sheets = payload.get("sheets", {})
            self.last_synced_at = datetime.now(IST)
            self._last_sync_mono = time.monotonic()
            self.status = "healthy"

            total_rows = 0
            tab_counts: dict[str, int] = {}
            for tab_name, tab_data in self.sheets.items():
                rows = tab_data.get("rows", [])
                for idx, r in enumerate(rows, start=2):
                    r["_row"] = idx
                    r["_sheet"] = tab_name
                tab_counts[tab_name] = len(rows)
                total_rows += len(rows)

        return {
            "ok": True,
            "spreadsheet_name": self.spreadsheet_name,
            "total_rows": total_rows,
            "sheets": tab_counts,
            "synced_at": self.last_synced_at.isoformat(),
        }

    def ensure_loaded(self) -> None:
        """Thread-safe lazy-load and TTL refresh."""
        with self._lock:
            expired = (
                settings.sheet_cache_ttl_sec > 0
                and (time.monotonic() - self._last_sync_mono) > settings.sheet_cache_ttl_sec
            )
            if not self.sheets or expired:
                self.sync()

    def get_rows(self, sheet_name: str | None = None) -> list[dict[str, Any]]:
        """Return rows from the primary (or named) sheet tab."""
        self.ensure_loaded()
        if sheet_name and sheet_name in self.sheets:
            return self.sheets[sheet_name].get("rows", [])
        if "Sheet1" in self.sheets:
            return self.sheets["Sheet1"].get("rows", [])
        first_key = next(iter(self.sheets), None)
        return self.sheets[first_key].get("rows", []) if first_key else []

    def get_headers(self, sheet_name: str | None = None) -> list[str]:
        self.ensure_loaded()
        if sheet_name and sheet_name in self.sheets:
            return self.sheets[sheet_name].get("headers", [])
        if "Sheet1" in self.sheets:
            return self.sheets["Sheet1"].get("headers", [])
        first_key = next(iter(self.sheets), None)
        return self.sheets[first_key].get("headers", []) if first_key else []

    def update_cell_in_sheet(
        self, sheet_name: str, row_index: int, column: str, value: Any
    ) -> dict[str, Any]:
        """Write back a cell update directly to Google Sheets via Code.gs doPost."""
        url = self._script_url()
        resp = httpx.post(
            url,
            params=self._auth_params(),
            json={
                "action": "update_cell",
                "sheet": sheet_name,
                "row_index": row_index,
                "column": column,
                "value": value,
            },
            follow_redirects=True,
            timeout=20.0,
        )
        resp.raise_for_status()
        res = resp.json()
        if res.get("ok"):
            # Update local cache immediately
            for r in self.get_rows(sheet_name):
                if r.get("_row") == row_index:
                    r[column] = value
                    break
        return res

    def add_audit_log(self, action_name: str, tier: int, args: dict[str, Any], status: str) -> None:
        self.audit_logs.insert(
            0,
            {
                "id": len(self.audit_logs) + 1,
                "action_name": action_name,
                "tier": tier,
                "arguments": args,
                "status": status,
                "created_at": datetime.now(IST).isoformat(),
            },
        )
        if len(self.audit_logs) > 100:
            self.audit_logs = self.audit_logs[:100]


sheet_store = SheetStore()
