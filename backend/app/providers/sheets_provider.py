from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta
from typing import Any

from app.analytics.query_engine import parse_iso_date
from app.integrations.sheet_store import IST, sheet_store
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
    "proposal_category": "Proposal Category",
    "assigned_to": "Assigned to",
    "sla": "Time Taken (SLA)",
}

_PERMIT_SYNONYMS = {
    "bp": "building permission",
    "building": "building permission",
    "building permission": "building permission",
    "lp": "layout permission",
    "layout": "layout permission",
    "layout permission": "layout permission",
    "oc": "occupancy certificate",
    "occupancy": "occupancy certificate",
    "occupancy certificate": "occupancy certificate",
}


def _normalize_permit_value(val: Any) -> str:
    s = str(val or "").strip().lower()
    return _PERMIT_SYNONYMS.get(s, s)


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
        start_date: str | None = None,
        end_date: str | None = None,
    ) -> list[dict[str, Any]]:
        rows = sheet_store.get_rows()
        headers = sheet_store.get_headers()
        date_col = self._find_date_column(headers)

        cutoff: datetime | None = None
        exact_start: datetime | None = None
        exact_end: datetime | None = None
        now_ist = datetime.now(IST)

        if date_col and (start_date or end_date):
            if start_date:
                sd = parse_iso_date(start_date)
                if sd:
                    if sd.tzinfo is None:
                        sd = sd.replace(tzinfo=IST)
                    exact_start = sd.replace(hour=0, minute=0, second=0, microsecond=0)
            if end_date:
                ed = parse_iso_date(end_date)
                if ed:
                    if ed.tzinfo is None:
                        ed = ed.replace(tzinfo=IST)
                    exact_end = ed.replace(hour=23, minute=59, second=59, microsecond=999999)
        elif date_col and date_range and date_range != "all":
            if date_range == "today":
                exact_start = now_ist.replace(hour=0, minute=0, second=0, microsecond=0)
                exact_end = now_ist.replace(hour=23, minute=59, second=59, microsecond=999999)
            elif date_range == "yesterday":
                y = now_ist - timedelta(days=1)
                exact_start = y.replace(hour=0, minute=0, second=0, microsecond=0)
                exact_end = y.replace(hour=23, minute=59, second=59, microsecond=999999)
            elif date_range == "this_month":
                exact_start = now_ist.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
                exact_end = now_ist
            elif date_range == "last_month":
                first_this = now_ist.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
                last_prev = first_this - timedelta(days=1)
                exact_start = last_prev.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
                exact_end = last_prev.replace(hour=23, minute=59, second=59, microsecond=999999)
            elif date_range in DATE_RANGE_DAYS:
                dates = [d for d in (parse_iso_date(r.get(date_col)) for r in rows) if d is not None]
                anchor = max(dates) if dates else now_ist
                cutoff = anchor - timedelta(days=DATE_RANGE_DAYS[date_range])

        out: list[dict[str, Any]] = []
        for r in rows:
            if date_col and (cutoff is not None or exact_start is not None):
                dt = parse_iso_date(r.get(date_col))
                if dt is None:
                    continue
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=IST)
                if cutoff is not None and dt < cutoff:
                    continue
                if exact_start is not None and dt < exact_start:
                    continue
                if exact_end is not None and dt > exact_end:
                    continue

            matched = True
            for k, v in (filters or {}).items():
                if not v or str(v).strip().lower() == "all":
                    continue
                col = self._resolve_column(k, headers)
                if not col:
                    continue
                row_val = str(r.get(col, "")).strip().lower()
                flt_val = str(v).strip().lower()
                if col.lower() == "permit type":
                    if _normalize_permit_value(row_val) != _normalize_permit_value(flt_val):
                        matched = False
                        break
                elif row_val != flt_val:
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
        self,
        filters: dict[str, Any],
        date_range: str = "all",
        start_date: str | None = None,
        end_date: str | None = None,
    ) -> dict[str, Any]:
        rows = self._filter_rows(
            filters=filters,
            date_range=date_range,
            start_date=start_date,
            end_date=end_date,
        )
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
        start_date: str | None = None,
        end_date: str | None = None,
    ) -> list[dict[str, Any]]:
        rows = self._filter_rows(
            filters=filters,
            date_range=date_range,
            start_date=start_date,
            end_date=end_date,
        )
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
        start_date: str | None = None,
        end_date: str | None = None,
    ) -> dict[str, Any]:
        rows = self._filter_rows(
            filters=filters,
            date_range=date_range,
            search=search,
            start_date=start_date,
            end_date=end_date,
        )
        return {"matched_count": len(rows), "rows": rows[:limit]}

    def refresh(self) -> dict[str, Any]:
        return sheet_store.sync()

    def find_record(self, identifier: str) -> dict[str, Any] | None:
        target = identifier.strip().lower()
        for prefix in ("file no.", "file no", "file", "ticket no.", "ticket no", "ticket", "record id", "record"):
            if target.startswith(prefix + " "):
                target = target[len(prefix) :].strip()
                break
            if target.startswith(prefix + ":"):
                target = target[len(prefix) + 1 :].strip()
                break
        if not target:
            return None
        rows = sheet_store.get_rows()
        if target.startswith("scr-") and target[4:].isdigit():
            expected_row = int(target[4:]) - 100000 + 1
            for r in rows:
                if str(r.get("Record ID", "")).strip().lower() == target or r.get("_row") == expected_row:
                    return r
        priority_cols = ("Record ID", "File No.", "Ticket No./Tracker No.", "S.No", "S.No.")
        # 1. Exact match on priority identifier columns
        for col in priority_cols:
            for r in rows:
                val = str(r.get(col, "")).strip().lower()
                if val and val == target:
                    return r
        # 2. Exact match on any column
        for r in rows:
            for k, v in r.items():
                if k.startswith("_"):
                    continue
                if str(v).strip().lower() == target:
                    return r
        # 3. Partial match on priority identifier columns
        for col in priority_cols:
            for r in rows:
                val = str(r.get(col, "")).strip().lower()
                if val and target in val:
                    return r
        return None

    def get_daily_updates(self, target_date: str | None = None, limit: int = 15) -> dict[str, Any]:
        """Return updates for today (or target_date YYYY-MM-DD), falling back to latest active date info."""
        sheet_store.ensure_loaded()
        rows = sheet_store.get_rows()
        headers = sheet_store.get_headers()
        date_col = self._find_date_column(headers)
        now_ist = datetime.now(IST)
        date_str = target_date or now_ist.strftime("%Y-%m-%d")

        matched: list[dict[str, Any]] = []
        latest_date: str | None = None
        by_date: dict[str, list[dict[str, Any]]] = {}

        if date_col:
            for r in rows:
                dt = parse_iso_date(r.get(date_col))
                if dt is None:
                    continue
                d_key = dt.strftime("%Y-%m-%d")
                by_date.setdefault(d_key, []).append(r)
                if d_key == date_str:
                    matched.append(r)
            if by_date:
                latest_date = max(by_date.keys())

        def _summarize(items: list[dict[str, Any]]) -> dict[str, Any]:
            statuses = Counter(str(r.get("File Status", "")).strip() or "Unknown" for r in items)
            reasons = Counter(str(r.get("Scruitny Support Reason", "")).strip() or "Unspecified" for r in items)
            support = Counter(str(r.get("Supported By", "")).strip() or "Unassigned" for r in items)
            return {
                "count": len(items),
                "status_breakdown": dict(statuses.most_common()),
                "top_reasons": [{"reason": k, "count": v} for k, v in reasons.most_common(5)],
                "by_supported_by": [{"name": k, "count": v} for k, v in support.most_common(5)],
                "recent_records": list(reversed(items[-limit:])),
            }

        result: dict[str, Any] = {
            "requested_date": date_str,
            "date_column": date_col,
            "today_updates": _summarize(matched),
        }
        if not matched and latest_date and latest_date != date_str:
            result["latest_active_date"] = latest_date
            result["latest_active_updates"] = _summarize(by_date[latest_date])
        return result

    def update_record(
        self, record_ref: dict[str, Any], column: str, value: Any
    ) -> dict[str, Any]:
        return sheet_store.update_cell_in_sheet(
            sheet_name=record_ref.get("_sheet", "Sheet1"),
            row_index=int(record_ref["_row"]),
            column=column,
            value=value,
        )

    def update_fields(
        self, record_ref: dict[str, Any], fields: dict[str, Any]
    ) -> dict[str, Any]:
        return sheet_store.update_row_in_sheet(
            sheet_name=record_ref.get("_sheet", "Sheet1"),
            row_index=int(record_ref["_row"]),
            fields=fields,
        )

    def create_record(self, fields: dict[str, Any]) -> dict[str, Any]:
        return sheet_store.append_row_to_sheet(fields=fields)


default_provider = GoogleSheetsProvider()
