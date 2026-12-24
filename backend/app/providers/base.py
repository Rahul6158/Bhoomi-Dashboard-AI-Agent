from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any


class DashboardDataProvider(ABC):
    """Abstract interface that any dashboard backend (Sheets, SQL, REST) can implement."""

    @abstractmethod
    def get_schema(self) -> dict[str, Any]:
        """Return dataset name, columns, row count, and last sync timestamp."""

    @abstractmethod
    def query_metrics(
        self, filters: dict[str, Any], date_range: str = "all"
    ) -> dict[str, Any]:
        """Return summary counts and numeric aggregations for the active filters."""

    @abstractmethod
    def aggregate_by(
        self,
        group_by: str,
        metric: str = "count",
        filters: dict[str, Any] | None = None,
        date_range: str = "all",
        limit: int = 12,
    ) -> list[dict[str, Any]]:
        """Group rows by any column name and return sorted buckets."""

    @abstractmethod
    def search_rows(
        self,
        filters: dict[str, Any] | None = None,
        search: str | None = None,
        date_range: str = "all",
        limit: int = 20,
    ) -> dict[str, Any]:
        """Search and filter individual records."""

    @abstractmethod
    def refresh(self) -> dict[str, Any]:
        """Refresh data from the underlying source."""

    @abstractmethod
    def find_record(self, identifier: str) -> dict[str, Any] | None:
        """Locate a single record by any ID/code/ticket value for Level-3 updates."""

    @abstractmethod
    def update_record(
        self, record_ref: dict[str, Any], column: str, value: Any
    ) -> dict[str, Any]:
        """Persist a confirmed Level-3 field update."""

    def update_fields(
        self, record_ref: dict[str, Any], fields: dict[str, Any]
    ) -> dict[str, Any]:
        """Persist multiple confirmed Level-3 field updates on a record."""
        for col, val in fields.items():
            res = self.update_record(record_ref, col, val)
            if not res.get("ok"):
                return res
        return {"ok": True, "updated": True, "columns": list(fields.keys())}

    def create_record(self, fields: dict[str, Any]) -> dict[str, Any]:
        """Persist a confirmed Level-3 new record creation."""
        return {"ok": False, "error": "Record creation is not supported by this provider."}
