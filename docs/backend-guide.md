# DashTalk Backend — Complete Architecture, Visual Diagrams & File Guide

> **Package:** `dashtalk-agent` (`v1.0.0`)  
> **Purpose:** A standalone, production-ready, dashboard-agnostic AI Agent backend (FastAPI + Gemini Interactions API + Gemini Live API) that plugs into **any React frontend**.

---

## 1. High-Level Request & Layer Architecture

```mermaid
flowchart LR
    UI["React Dashboard\n(Any Frontend)"] -->|"HTTP / WS + DashboardContext"| MW["Layer 1: Middleware\nProductionMiddleware\n(Auth, Rate Limit, X-Request-ID)"]
    MW --> API["Layer 2: API Routers\nassistant.py | voice.py | analytics.py"]
    API --> AG["Layer 3: AI Agent\norchestrator.py\n(Gemini 4 Hydrogen / Live)"]
    AG <-->|"Function Calling"| TR["Layer 4: Tool Registry\ntool_registry.py\n(L1 Read | L2 UI | L3 Write)"]
    TR --> PR["Layer 5: Data Provider\nDashboardDataProvider\n(base.py -> sheets_provider.py)"]
    PR --> ST["Layer 6: Store & Sync\nsheet_store.py\n(RLock + TTL Cache)"]
    ST <-->|"GET / POST JSON"| GS["Google Sheets\napps_script/Code.gs"]
```

---

## 2. Folder & Subfolder Hierarchy Diagram

```mermaid
flowchart TD
    ROOT["backend/"] --> PKG["pyproject.toml · requirements.txt · README.md · guide.md · guide.pdf"]
    ROOT --> APP["app/"]
    ROOT --> TESTS["tests/\ntest_backend.py"]

    APP --> CORE["main.py · config.py"]
    APP --> MW["middleware/\nsecurity.py"]
    APP --> API["api/\nassistant.py · voice.py · analytics.py"]
    APP --> AGENT["agent/\norchestrator.py"]
    APP --> TOOLS["tools/\ntool_registry.py"]
    APP --> PROV["providers/\nbase.py · sheets_provider.py"]
    APP --> INT["integrations/\nsheet_store.py"]
    APP --> AN["analytics/\nquery_engine.py · comparisons.py\ninvestigations.py · chart_builder.py"]
    APP --> MOD["models/\nresponse.py"]
```

---

## 3. 3-Tier Action Execution Flow

```mermaid
sequenceDiagram
    actor User
    participant React as React Frontend
    participant API as FastAPI + Middleware
    participant Agent as Gemini Orchestrator
    participant Tools as Tool Registry
    participant Provider as DataProvider / Sheets

    User->>React: Asks question or gives voice command
    React->>API: POST /api/assistant/chat (message + DashboardContext)
    API->>Agent: run_chat_turn()
    Agent->>Provider: get_schema()
    Agent->>Tools: Gemini requests tool call

    alt Level 1: Read-Only Analytics
        Tools->>Provider: query_metrics / aggregate_by / search_rows
        Provider-->>Tools: Verified dataset results
        Tools-->>Agent: function_result
        Agent-->>React: Answer + optional ECharts ChartSpec
    else Level 2: Frontend UI Control
        Tools-->>Agent: Queues UIAction (apply_filter, navigate_to_page, etc.)
        Agent-->>React: AssistantResponse.actions[]
        React->>React: Dashboard Action Controller updates UI state
    else Level 3: Data-Changing Write
        Tools-->>Agent: Creates PendingConfirmation (TTL-locked)
        Agent-->>React: Shows Confirm / Cancel card
        User->>React: Clicks Confirm
        React->>API: POST /api/assistant/confirm
        API->>Provider: update_record() -> Code.gs doPost
    end
```

---

## 4. Complete Folder, Subfolder & File Breakdown

### Root (`backend/`)

| File | Description & Key Responsibilities |
| :--- | :--- |
| `pyproject.toml` | PEP 621 package manifest (`dashtalk-agent`) enabling `pip install -e ./backend` or standalone deployment. |
| `requirements.txt` | Pinned runtime dependencies (`fastapi`, `uvicorn`, `pydantic`, `python-dotenv`, `google-genai`, `websockets`, `httpx`). |
| `README.md` | Standalone setup guide and JSON integration contract for any React frontend. |
| `guide.md` / `guide.pdf` | Hierarchical architecture reference with visual diagrams and file-by-file documentation. |

### Core Application (`backend/app/`)

| File | Key Classes & Functions | Description |
| :--- | :--- | :--- |
| `app/main.py` | `on_startup()`, `health()` | FastAPI entrypoint; configures logging, CORS (`ALLOWED_ORIGINS`), `ProductionMiddleware`, startup sync, and `/api/health`. |
| `app/config.py` | `Settings`, `settings` | Frozen dataclass loading `GEMINI_API_KEY`, model names, `API_AUTH_TOKEN`, `RATE_LIMIT_RPM`, and TTLs from `.env`. |

### Middleware (`backend/app/middleware/`)

| File | Key Classes & Functions | Description |
| :--- | :--- | :--- |
| `middleware/security.py` | `SlidingWindowRateLimiter`, `ProductionMiddleware` | Attaches `X-Request-ID`, enforces optional Bearer/`X-API-Key` auth, per-IP rate limiting (`429`), and latency logs. |

### API Routers (`backend/app/api/`)

| File | Endpoints & Handlers | Description |
| :--- | :--- | :--- |
| `api/assistant.py` | `POST /api/assistant/chat`, `POST /api/assistant/confirm` | Text chat entrypoint and Level-3 confirmation endpoint. |
| `api/voice.py` | `WS /api/voice/live` (`voice_live_ws`) | Bidirectional 16 kHz / 24 kHz audio bridge to Gemini Live API (`gemini-4-live`) with live tool calling & UI action relay. |
| `api/analytics.py` | `GET /api/analytics/overview`, `POST /api/data/refresh` | Serves pre-aggregated KPIs, issue summaries, and manual Google Sheet refresh. |

### AI Agent (`backend/app/agent/`)

| File | Key Functions | Description |
| :--- | :--- | :--- |
| `agent/orchestrator.py` | `_get_client()`, `_create_interaction_with_fallback()`, `run_chat_turn()` | Dashboard-agnostic Gemini orchestrator; injects live schema + `DashboardContext`, handles `503` fallback to `gemini-3.5-flash-lite`, and runs the multi-turn tool loop. |

### Tool Registry (`backend/app/tools/`)

| File | Key Symbols & Functions | Description |
| :--- | :--- | :--- |
| `tools/tool_registry.py` | `TOOL_DECLARATIONS`, `execute_tool()`, `execute_confirmed_action()` | Defines 13 generic tools across Level 1 (Read), Level 2 (UI Actions), and Level 3 (TTL-locked Confirmation Writes). |

### Data Providers (`backend/app/providers/`)

| File | Key Classes & Methods | Description |
| :--- | :--- | :--- |
| `providers/base.py` | `DashboardDataProvider` (ABC) | Abstract contract (`get_schema`, `query_metrics`, `aggregate_by`, `search_rows`, `refresh`, `find_record`, `update_record`) for swapping any backend (SQL, REST, Sheets). |
| `providers/sheets_provider.py` | `GoogleSheetsProvider`, `default_provider` | Dynamic Google Sheets implementation of `DashboardDataProvider` with automatic column resolution and categorical breakdowns. |

### External Integrations (`backend/app/integrations/`)

| File | Key Classes & Methods | Description |
| :--- | :--- | :--- |
| `integrations/sheet_store.py` | `SheetStore`, `sheet_store` | Thread-safe (`RLock`), TTL-cached store fetching/updating Google Sheets via `GOOGLE_SHEET_SCRIPT_URL` (`Code.gs`). |

### Domain Analytics (`backend/app/analytics/`)

| File | Key Functions | Description |
| :--- | :--- | :--- |
| `analytics/query_engine.py` | `filter_rows()`, `fetch_summary_metrics()`, `parse_duration_minutes()` | Filters Sheet rows and computes KPIs, SLA buckets, and average resolution time. |
| `analytics/comparisons.py` | `compare_entities()` | Compares metrics across support engineers, permit types, or statuses. |
| `analytics/investigations.py` | `investigate_delays_and_reasons()` | Summarizes top support reasons, proposal categories, and SLA > 2h cases. |
| `analytics/chart_builder.py` | `build_chart_spec()` | Produces validated `bar`, `line`, and `pie` ECharts specifications. |

### Pydantic Contracts (`backend/app/models/`)

| File | Key Models | Description |
| :--- | :--- | :--- |
| `models/response.py` | `DashboardContext`, `ChatRequest`, `UIAction`, `PendingConfirmation`, `ChartSpec`, `AssistantResponse` | Strict request/response schemas shared across API routers, orchestrator, and React frontend. |

### Automated Tests (`backend/tests/`)

| File | Key Classes & Tests | Description |
| :--- | :--- | :--- |
| `tests/test_backend.py` | `MockProvider`, `BackendProductionTests` | Unit tests verifying `/api/health`, `X-Request-ID`, `SlidingWindowRateLimiter`, and Level 1–3 provider tool flows. |
