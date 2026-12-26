from __future__ import annotations

import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from app.config import settings

IST = timezone(timedelta(hours=5, minutes=30))


class SheetStore:
    """Thread-safe, TTL-cached store connected directly to Google Sheets via Apps Script."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.spreadsheet_id: str = ""
        self.spreadsheet_name: str = ""
        self.sheets: dict[str, dict[str, Any]] = {}
        self.last_synced_at: datetime | None = None
        self._last_sync_mono: float = 0.0
        self.status: str = "not_synced"
        self.audit_logs: list[dict[str, Any]] = []

    def _script_url(self) -> str:
        url = settings.google_sheet_script_url.strip()
        if not url:
            raise RuntimeError("GOOGLE_SHEET_SCRIPT_URL is not configured.")
        return url

    def sync(self) -> dict[str, Any]:
        """Fetch all sheets/rows from GOOGLE_SHEET_SCRIPT_URL."""
        url = self._script_url()
        try:
            resp = httpx.get(
                url,
                params={"action": "health"},
                follow_redirects=True,
                timeout=30.0,
            )
            resp.raise_for_status()
            data = resp.json()
        except Exception as exc:
            with self._lock:
                self.status = "error"
            raise RuntimeError(f"Failed to sync Google Sheet: {exc}") from exc

        if not isinstance(data, dict) or not data.get("ok"):
            with self._lock:
                self.status = "error"
            err = data.get("error", "Unknown Apps Script error") if isinstance(data, dict) else "Invalid response"
            raise RuntimeError(f"Google Sheet sync failed: {err}")

        raw_sheets = data.get("sheets") or {}
        normalized_sheets: dict[str, dict[str, Any]] = {}
        total_rows = 0

        for tab_name, tab_data in raw_sheets.items():
            headers = list((tab_data or {}).get("headers") or [])
            rows = list((tab_data or {}).get("rows") or [])
            for idx, row in enumerate(rows):
                if isinstance(row, dict):
                    row.setdefault("_row", idx + 2)
                    row.setdefault("_sheet", tab_name)
            normalized_sheets[tab_name] = {
                "headers": headers,
                "rows": rows,
            }
            total_rows += len(rows)

        with self._lock:
            self.spreadsheet_id = str(data.get("spreadsheet_id") or "")
            self.spreadsheet_name = str(data.get("spreadsheet_name") or "Google Sheet")
            self.sheets = normalized_sheets
            self.last_synced_at = datetime.now(IST)
            self._last_sync_mono = time.monotonic()
            self.status = "healthy"

        return {
            "ok": True,
            "spreadsheet_id": self.spreadsheet_id,
            "spreadsheet_name": self.spreadsheet_name,
            "total_rows": total_rows,
            "sheets": {k: len(v.get("rows", [])) for k, v in normalized_sheets.items()},
            "synced_at": self.last_synced_at.isoformat(),
        }

    def ensure_loaded(self) -> None:
        """Thread-safe lazy-load and TTL refresh."""
        with self._lock:
            expired = (time.monotonic() - self._last_sync_mono) >= settings.sheet_cache_ttl_sec
            if not self.sheets or expired:
                self.sync()

    def get_rows(self, sheet_name: str | None = None) -> list[dict[str, Any]]:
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

    def _post_action(self, payload: dict[str, Any]) -> dict[str, Any]:
        url = self._script_url()
        resp = httpx.post(
            url,
            json=payload,
            follow_redirects=True,
            timeout=30.0,
        )
        resp.raise_for_status()
        data = resp.json()
        if not isinstance(data, dict):
            return {"ok": False, "error": "Invalid JSON response from Apps Script"}
        return data

    def update_cell_in_sheet(
        self, sheet_name: str, row_index: int, column: str, value: Any
    ) -> dict[str, Any]:
        target_sheet = sheet_name or "Sheet1"
        res = self._post_action(
            {
                "action": "update_cell",
                "sheet": target_sheet,
                "row": int(row_index),
                "column": column,
                "value": value,
            }
        )
        if not res.get("ok"):
            return {"ok": False, "error": res.get("error", "Failed to update cell.")}
        self.sync()
        return {
            "ok": True,
            "updated": True,
            "sheet": target_sheet,
            "row": int(row_index),
            "column": column,
            "value": value,
        }

    def update_row_in_sheet(
        self, sheet_name: str, row_index: int, fields: dict[str, Any]
    ) -> dict[str, Any]:
        target_sheet = sheet_name or "Sheet1"
        updated_cols: list[str] = []
        for col, val in fields.items():
            res = self._post_action(
                {
                    "action": "update_cell",
                    "sheet": target_sheet,
                    "row": int(row_index),
                    "column": col,
                    "value": val,
                }
            )
            if not res.get("ok"):
                return {
                    "ok": False,
                    "error": res.get("error", f"Failed to update column '{col}'."),
                    "updated_columns": updated_cols,
                }
            updated_cols.append(col)
        self.sync()
        return {"ok": True, "updated": True, "columns": updated_cols}

    def append_row_to_sheet(
        self, fields: dict[str, Any], sheet_name: str | None = None
    ) -> dict[str, Any]:
        target_sheet = sheet_name or "Sheet1"
        res = self._post_action(
            {
                "action": "append_row",
                "sheet": target_sheet,
                "fields": fields,
            }
        )
        if not res.get("ok"):
            return {"ok": False, "error": res.get("error", "Failed to append row.")}
        self.sync()
        return {"ok": True, "appended": True, "sheet": target_sheet, "result": res}

    def upsert_local_row(self, fields: dict[str, Any], sheet_name: str | None = None) -> None:
        """Immediately reflect a newly created or updated record in the in-memory sheet cache."""
        with self._lock:
            if not self.sheets:
                return
            target_sheet = sheet_name if (sheet_name and sheet_name in self.sheets) else next(iter(self.sheets.keys()))
            tab = self.sheets[target_sheet]
            rows = tab.setdefault("rows", [])
            rec_id = str(fields.get("Record ID") or "").strip().lower()
            if rec_id:
                for idx, existing in enumerate(rows):
                    if str(existing.get("Record ID") or "").strip().lower() == rec_id:
                        rows[idx] = {**existing, **fields}
                        return
            row_copy = dict(fields)
            row_copy.setdefault("_row", len(rows) + 2)
            row_copy.setdefault("_sheet", target_sheet)
            rows.append(row_copy)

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
