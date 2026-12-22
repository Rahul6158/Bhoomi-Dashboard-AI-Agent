from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta
from typing import Any

from app.analytics.query_engine import parse_iso_date
from app.integrations.sheet_store import sheet_store
from app.providers.base import DashboardDataProvider

DATE_RANGE_DAYS = {
    "last_7_days": 7,
    "last_30_days": 30,
    "last_90_days": 90,
    "last_6_months": 180,
}

# Maps common frontend filter keys to actual sheet column names (case-insensitive fallback)
FILTER_ALIASES = {
    "application": "Application",
    "permit_type": "Permit Type",
    "supported_by": "Supported By",
    "file_status": "File Status",
    "support_reason": "Scruitny Support Reason",
}


class GoogleSheetsProvider(DashboardDataProvider):
    """Generic Google Sheets implementation of DashboardDataProvider."""

    def _resolve_column(self, key: str, headers: list[str]) -> str | None:
        if key in headers:
            return key
        alias = FILTER_ALIASES.get(key)
        if alias and alias in headers:
            return alias
        lower_map = {h.lower(): h for h in headers}
        return lower_map.get(key.lower())

    def _find_date_column(self, headers: list[str]) -> str | None:
        for candidate in ("Start Date", "Date", "Created At", "Submitted At", "Timestamp"):
            if candidate in headers:
                return candidate
        for h in headers:
            if "date" in h.lower():
                return h
        return None

    def _filter_rows(
        self,
        filters: dict[str, Any] | None = None,
        date_range: str = "all",
        search: str | None = None,
    ) -> list[dict[str, Any]]:
        rows = sheet_store.get_rows()
        headers = sheet_store.get_headers()
        date_col = self._find_date_column(headers)

        cutoff: datetime | None = None
        if date_col and date_range and date_range != "all" and date_range in DATE_RANGE_DAYS:
            dates = [d for d in (parse_iso_date(r.get(date_col)) for r in rows) if d is not None]
            anchor = max(dates) if dates else datetime.now().astimezone()
            cutoff = anchor - timedelta(days=DATE_RANGE_DAYS[date_range])

        out: list[dict[str, Any]] = []
        for r in rows:
            if cutoff is not None and date_col:
                dt = parse_iso_date(r.get(date_col))
                if dt is not None and dt < cutoff:
                    continue

            matched = True
            for k, v in (filters or {}).items():
                if not v or str(v).strip().lower() == "all":
                    continue
                col = self._resolve_column(k, headers)
                if col and str(r.get(col, "")).strip().lower() != str(v).strip().lower():
                    matched = False
                    break
            if not matched:
                continue

            if search:
                q = search.strip().lower()
                if q not in " ".join(str(val) for val in r.values()).lower():
                    continue

            out.append(r)
        return out

    def get_schema(self) -> dict[str, Any]:
        sheet_store.ensure_loaded()
        return {
            "source": "Google Sheets",
            "dataset_name": sheet_store.spreadsheet_name,
            "columns": sheet_store.get_headers(),
            "total_rows": len(sheet_store.get_rows()),
            "last_synced_at": sheet_store.last_synced_at.isoformat()
            if sheet_store.last_synced_at
            else None,
        }

    def query_metrics(
        self, filters: dict[str, Any], date_range: str = "all"
    ) -> dict[str, Any]:
        rows = self._filter_rows(filters=filters, date_range=date_range)
        headers = sheet_store.get_headers()

        # Automatically summarize top categorical distributions
        breakdowns: dict[str, list[dict[str, Any]]] = {}
        for col in headers:
            if col.lower() in ("s.no", "file no.", "remarks", "ticket no./tracker no."):
                continue
            vals = [str(r.get(col, "")).strip() for r in rows if str(r.get(col, "")).strip()]
            if 1 < len(set(vals)) <= 25:
                breakdowns[col] = [
                    {"value": k, "count": c} for k, c in Counter(vals).most_common(6)
                ]

        return {
            "matched_rows": len(rows),
            "filters": filters,
            "date_range": date_range,
            "breakdowns": breakdowns,
        }

    def aggregate_by(
        self,
        group_by: str,
        metric: str = "count",
        filters: dict[str, Any] | None = None,
        date_range: str = "all",
        limit: int = 12,
    ) -> list[dict[str, Any]]:
        rows = self._filter_rows(filters=filters, date_range=date_range)
        headers = sheet_store.get_headers()
        col = self._resolve_column(group_by, headers) or group_by

        counts: Counter[str] = Counter()
        for r in rows:
            raw = str(r.get(col, "")).strip()
            if "date" in col.lower() and "T" in raw:
                raw = raw[:10]
            counts[raw or "Unspecified"] += 1

        if "date" in col.lower():
            items = sorted(counts.items(), key=lambda x: x[0])[-limit:]
        else:
            items = counts.most_common(limit)

        return [{col: k, metric: v} for k, v in items]

    def search_rows(
        self,
        filters: dict[str, Any] | None = None,
        search: str | None = None,
        date_range: str = "all",
        limit: int = 20,
    ) -> dict[str, Any]:
        rows = self._filter_rows(filters=filters, date_range=date_range, search=search)
        return {"matched_count": len(rows), "rows": rows[:limit]}

    def refresh(self) -> dict[str, Any]:
        return sheet_store.sync()

    def find_record(self, identifier: str) -> dict[str, Any] | None:
        target = identifier.strip().lower()
        for r in sheet_store.get_rows():
            for k, v in r.items():
                if k.startswith("_"):
                    continue
                if str(v).strip().lower() == target:
                    return r
        return None

    def update_record(
        self, record_ref: dict[str, Any], column: str, value: Any
    ) -> dict[str, Any]:
        return sheet_store.update_cell_in_sheet(
            sheet_name=record_ref.get("_sheet", "Sheet1"),
            row_index=int(record_ref["_row"]),
            column=column,
            value=value,
        )


default_provider = GoogleSheetsProvider()
