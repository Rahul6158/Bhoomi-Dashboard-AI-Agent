# DashTalk Backend Package (`dashtalk-agent`)

A standalone, production-ready, dashboard-agnostic AI Agent backend (FastAPI + Gemini Interactions API + Gemini Live API) that you can drop into **any React frontend**.

## Features

- **Dashboard-Agnostic Agent**: Adapts dynamically to any dashboard's `DashboardContext` (`available_filters`, `available_pages`, `active_filters`, `selected_chart`) and any `DashboardDataProvider`.
- **Pluggable Data Providers (`app/providers/base.py`)**: Includes `GoogleSheetsProvider` out of the box; implement `DashboardDataProvider` for SQL, BigQuery, or REST APIs without touching agent code.
- **Production Middleware (`app/middleware/security.py`)**:
  - `X-Request-ID` tracing & latency logging
  - Sliding-window per-IP rate limiting (`RATE_LIMIT_RPM`)
  - Optional Bearer / `X-API-Key` authentication (`API_AUTH_TOKEN`)
  - Explicit CORS origins (`ALLOWED_ORIGINS`)
- **Thread-Safe & TTL-Cached**: `RLock`-protected data store (`SHEET_CACHE_TTL_SEC`) and auto-expiring Level-3 confirmations (`CONFIRMATION_TTL_SEC`).

## Quick Start

1. Configure `.env`:
   ```env
   GEMINI_API_KEY=your_key
   ALLOWED_ORIGINS=http://localhost:5173,https://your-prod-domain.com
   API_AUTH_TOKEN=optional_shared_secret
   RATE_LIMIT_RPM=60
   GOOGLE_SHEET_SCRIPT_URL=https://script.google.com/macros/s/.../exec
   ```

2. Install as a package (or run directly):
   ```powershell
   pip install -e ./backend
   cd backend
   python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```

3. Run tests:
   ```powershell
   cd backend
   python -m unittest discover -s tests -v
   ```

## Integrating with Any React Frontend

Send `POST /api/assistant/chat` with your dashboard's context:

```json
{
  "message": "Filter to North region and show a pie chart by status",
  "context": {
    "dashboard_id": "sales",
    "dashboard_name": "Sales Dashboard",
    "active_filters": { "region": "All" },
    "available_filters": { "region": ["All", "North", "South"] },
    "available_pages": ["sales", "reports"]
  }
}
```

Execute returned `actions[]` in your React state, render `chart` with ECharts, and confirm any `pending_confirmation` via `POST /api/assistant/confirm`.
