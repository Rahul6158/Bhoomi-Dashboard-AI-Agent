# Civit AI Agent — Complete A-to-Z Documentation

> **System:** APDPMS Scrutiny Management Portal + Bhoomi AI Agent (`bhoomi-agent` v1.0.0)  
> **Stack:** FastAPI · Google GenAI SDK (`google-genai`) · Gemini Live API · React 19 · ECharts · Google Sheets (Apps Script)

---

## A. Architecture Overview

Civit is a dashboard-grounded conversational and voice AI agent embedded into the APDPMS Scrutiny Management Portal. It connects live Google Sheets data, Python analytics, Gemini Function Calling / Live Audio, and React UI state into a closed-loop control system.

```mermaid
flowchart TB
    User["User (Text / Dictation / Live Voice)"] --> AP["AssistantPanel.jsx\n(Chat Drawer, Mic Mute, Smooth TTS, Live WS)"]
    AP <-->|"POST /api/assistant/chat\nPOST /api/assistant/confirm"| API_A["api/assistant.py"]
    AP <-->|"WS /api/voice/live\n(PCM16 16kHz/24kHz + Context)"| API_V["api/voice.py"]
    API_A --> ORCH["agent/orchestrator.py\n(SYSTEM_INSTRUCTION + Tool Loop)"]
    API_V --> ORCH
    ORCH <-->|"Function Calling"| TR["tools/tool_registry.py\n(17 Tools: L1 Read | L2 UI | L3 Write)"]
    TR --> PROV["providers/sheets_provider.py\n(GoogleSheetsProvider)"]
    PROV --> STORE["integrations/sheet_store.py\n(RLock + TTL Cache)"]
    STORE <-->|"HTTPS GET/POST"| GAS["apps_script/Code.gs\n(Google Sheets)"]
    AP -->|"onExecuteActions()"| AL["AppLayout.jsx\n(Router, Action Spotlight, Context Bridge)"]
    AL -->|"bhoomi:ui-actions"| UD["UnifiedDashboard.jsx\n(Filters, Dates, Section Tabs, KPI Pulse, Modals)"]
    UD -->|"bhoomi:context-sync"| AL
```

---

## B. Backend Core (`backend/`)

### 1. Entrypoint & Middleware
- **[`app/main.py`](../backend/app/main.py)**:
  - Initializes FastAPI (`title=settings.app_name`, `version=settings.app_version`).
  - Registers `ProductionMiddleware` and `CORSMiddleware` (`settings.allowed_origins`).
  - Runs `sheet_store.sync()` on startup (with lazy-sync fallback on first request).
  - Exposes `GET /api/health` returning status, version, spreadsheet name, and per-tab row counts.
  - Mounts `assistant_router`, `analytics_router`, and `voice_router`.
- **[`app/middleware/security.py`](../backend/app/middleware/security.py)**:
  - Attaches `X-Request-ID` to every request/response and logs latency.
  - Enforces per-IP sliding-window rate limiting (`SlidingWindowRateLimiter`, configured via `RATE_LIMIT_RPM`).
  - Optional Bearer / `X-API-Key` authentication when `API_AUTH_TOKEN` is set.

### 2. Configuration (`app/config.py`)
Environment variables loaded from `backend/.env` (or workspace root `.env`):

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | `""` | Google Gemini API key |
| `GEMINI_MODEL` | `gemini-4-hydrogen` | Primary model setting |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.5-flash-lite` | Text chat model with fallback |
| `GEMINI_LIVE_MODEL` | `gemini-4-live` | Gemini Live WebSocket model |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Allowed CORS origins (CSV) |
| `API_AUTH_TOKEN` | `""` | Optional shared auth token |
| `RATE_LIMIT_RPM` | `60` | Requests per minute per IP |
| `SHEET_CACHE_TTL_SEC` | `300` | Google Sheet in-memory cache TTL (seconds) |
| `CONFIRMATION_TTL_SEC` | `600` | Level-3 pending confirmation expiry (seconds) |
| `MAX_TOOL_ROUNDS` | `6` | Max tool-calling rounds per chat turn |
| `GOOGLE_SHEET_SCRIPT_URL` | — | Apps Script Web App `/exec` URL |

### 3. Data & Sync Layer
- **[`app/integrations/sheet_store.py`](../backend/app/integrations/sheet_store.py)**: Thread-safe (`RLock`) in-memory store with `TTL` caching, IST (`UTC+05:30`) timestamps, and audit logging.
- **[`app/providers/base.py`](../backend/app/providers/base.py)** & **[`app/providers/sheets_provider.py`](../backend/app/providers/sheets_provider.py)**:
  - `GoogleSheetsProvider` implements `DashboardDataProvider`.
  - Supports relative presets (`today`, `yesterday`, `last_7_days`, `last_30_days`, `this_month`, `last_month`, `last_90_days`, `last_6_months`, `all`) and exact `start_date`/`end_date` bounds.
  - Maps frontend filter keys (`application`, `permit_type`, `supported_by`, `file_status`, `support_reason`) via `FILTER_ALIASES` and case-insensitive column resolution.
  - `find_record()` searches `Record ID`, `File No.`, `Ticket No./Tracker No.`, and `S.No` (exact priority match, then partial match).
  - `get_daily_updates()` summarizes today's (or a target date's) records, status breakdown, top reasons, and recent files, plus `latest_active_date` if today has zero rows.
- **[`app/analytics/`](../backend/app/analytics/)**:
  - `query_engine.py`: `parse_iso_date` (ISO + `%Y-%m-%d`, `%d-%b-%y`, `%d-%b-%Y`, `%d/%m/%Y`, `%m/%d/%Y`), `parse_duration_minutes`, `filter_rows`, `fetch_summary_metrics`.
  - `comparisons.py`, `investigations.py`, `chart_builder.py`: Used by `GET /api/analytics/overview`.

---

## C. Agent Orchestration & Grounding

### 1. Models & Contracts (`app/models/response.py`)
- **`DashboardContext`**: `dashboard_id`, `dashboard_name`, `language`, `active_filters`, `available_filters`, `available_pages`, `selected_metric`, `selected_chart`, `visible_metrics`.
- **`UIAction`**: `{ type, payload, label }` executed by the frontend.
- **`PendingConfirmation`**: `{ confirmation_id, action_name, summary, arguments, affected_count }` for Level-3 writes.
- **`ChartSpec`**: `{ type: "bar" | "line" | "pie", title, x_axis, y_axis, data }` rendered via ECharts in chat.
- **`AssistantResponse`**: Structured reply containing `conversation_id`, `interaction_id`, `response_type`, `message`, `data`, `chart`, `actions`, `pending_confirmation`, `sources`, `data_as_of`.

### 2. Orchestrator (`app/agent/orchestrator.py`)
- **`SYSTEM_INSTRUCTION` Rules**:
  1. **Strict Dashboard Grounding**: Answers only questions related to the APDPMS Scrutiny Management Portal (KPIs, charts, filters, pages, records, SLA, team metrics). Politely declines off-topic queries.
  2. **Live Dashboard Visibility**: Reads `[Dashboard Context]` and `get_dashboard_state()` so it always knows the active page, filters, and visible KPIs.
  3. **Dashboard-First Priority**:
     - *Priority 1*: Show built-in KPIs, issues, permits, proposals, employees, filters, daily updates, and files directly on the dashboard UI.
     - *Priority 2*: Only call `get_chart_data` to draw a chart in chat when the requested metric/grouping is not present on the main dashboard.
  4. **Dashboard Walkthroughs**: Uses `give_dashboard_walkthrough` to tour KPIs, interactive charts, filters, and features.
  5. **Specific Explanations**: Cites exact KPI names, formulas, chart tabs, and live numbers.

---

## D. Complete Tool Reference (`app/tools/tool_registry.py`)

### Level 1 — Read & Analytics Tools
| Tool | Purpose | Key Parameters |
| :--- | :--- | :--- |
| `query_dashboard_metrics` | Row counts & categorical breakdowns (auto-focuses `kpis`) | `filters`, `date_range`, `month`, `year`, `start_date`, `end_date` |
| `aggregate_data` | Group & count by any column (auto-focuses matching dashboard chart) | `group_by`, `filters`, `date_range`, `month`, `year`, `start_date`, `end_date`, `limit` |
| `get_chart_data` | Generate a custom ECharts spec (`bar`, `line`, `pie`) in chat | `chart_type`, `group_by`, `title`, `filters`, `date_range`, `month`, `year`, `start_date`, `end_date` |
| `search_records` | Search individual records by keyword/filters/dates | `search`, `filters`, `date_range`, `month`, `year`, `start_date`, `end_date`, `limit` |
| `get_data_schema` | Dataset name, column headers, row count, last sync timestamp | — |
| `get_dashboard_state` | Inspect current page, `active_filters`, `available_filters`, `available_pages`, `visible_metrics` | — |
| `explain_metric` | Return metric definition, formula, live value, and highlight the KPI card | `metric_name` |

### Level 2 — Dashboard UI Control Tools
| Tool | Purpose | UI Action Emitted |
| :--- | :--- | :--- |
| `apply_filter` | Apply top-bar filters (`application`, `permit_type`, `file_status`, `support_reason`, `supported_by`) | `apply_filter` |
| `change_date_range` | Set relative date preset or specific `month`/`year`/`start_date`/`end_date` | `change_date_range` |
| `change_chart_type` | Switch trend view mode (`bar` / `line`) | `change_chart_type` |
| `navigate_to_page` | Navigate to any permitted route (`overview`, `entry`, `data`, `explorer`, `analytics`, `employees`, `sla`, `pending`, `reports`, `my_tickets`, `new`, `update`, `management`, `users`, `audit_logs`) | `navigate_to_page` |
| `reset_filters` | Reset all top-bar filters and date preset to `all` | `reset_filters` |
| `refresh_dashboard` | Sync fresh data from Google Sheets and reload the dashboard | `refresh_dashboard` |
| `export_data` | Trigger CSV export | `export_data` |
| `get_daily_updates` | Summarize today's (or `date`'s) updates, navigate to `overview`, and filter to `today` | `navigate_to_page` + `change_date_range` |
| `open_file` | Find a file by ID/File No./Ticket No./S.No, open `/tickets/:recordId`, and return all fields | `open_file` |
| `focus_dashboard_section` | Scroll to a section (`kpis`, `issues`, `proposals`, `permits`, `employees`, `tracking`), switch tab (`monthly`/`summary`/`chart`), and open drill-down modal (`item_name`, `show_files`) | `focus_section` |
| `explain_issues` | Analyze top issues or a specific `issue_name`, focus `#section-issues` (`chart` or `monthly`), and optionally open files modal | `focus_section` |
| `give_dashboard_walkthrough` | Guided tour of `full` dashboard or a specific section using `DASHBOARD_BLUEPRINT` | `focus_section` |

### Level 3 — Write-Back Tool (Confirmation Required)
| Tool | Purpose | Flow |
| :--- | :--- | :--- |
| `update_record` | Stage an update to a record column (`identifier`, `column`, `value`) | Queues `PendingConfirmation` (`CONFIRMATION_TTL_SEC`); executed only after `POST /api/assistant/confirm` with `approved: true` |

---

## E. API & WebSocket Endpoints

| Endpoint | Method / Protocol | Purpose |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Health check and synced tab counts |
| `/api/assistant/chat` | `POST` | Run one conversational turn (`ChatRequest` → `AssistantResponse`) |
| `/api/assistant/confirm` | `POST` | Approve or cancel a Level-3 `PendingConfirmation` |
| `/api/voice/live` | `WebSocket` | Real-time Gemini Live voice (`audio` PCM16, `text`, `context` ↔ `audio`, `input_transcript`, `output_transcript`, `ui_action`, `chart`, `pending_confirmation`) |
| `/api/analytics/overview` | `GET` | Filtered overview metrics, charts, comparisons, and recent records |
| `/api/analytics/records` | `GET` | Paginated record search |
| `/api/analytics/record/{record_id}` | `GET` | Single record lookup for `/tickets/:recordId` fallback |
| `/api/data/refresh` | `POST` | Force immediate Google Sheets sync |

---

## F. Frontend Integration (`frontend/src/`)

### 1. Assistant Panel (`components/assistant/AssistantPanel.jsx`)
- **Auto-Open / Auto-Close Drawer**:
  - Closes the chat drawer (`setIsOpen(false)`) when Bhoomi performs dashboard UI actions (`navigate_to_page`, `open_file`, `focus_section`, `apply_filter`, `change_date_range`, etc.) so the dashboard is unobstructed.
  - Opens the chat drawer (`setIsOpen(true)`) whenever a custom chat `chart` or `pending_confirmation` is shown.
- **Voice Input & Mic Mute**:
  - **Dictation**: Uses `SpeechRecognition` / `webkitSpeechRecognition`; clicking while listening stops recognition cleanly.
  - **Live Voice**: Streams 16kHz PCM16 audio over `/api/voice/live` and plays 24kHz PCM16 audio responses.
  - **Mic Mute (`micMuted`)**: Disables `MediaStream` audio tracks and stops sending PCM frames over the WebSocket (`!micMutedRef.current`).
- **Smooth Fallback TTS (`speakText`)**:
  - Cleans markdown/symbols (`cleanTextForSpeech`), selects the highest-ranked natural/neural/online voice matching the selected language (`pickSmoothVoice`), and speaks sentence-by-sentence (`rate: 0.98`, `pitch: 1.02`, `volume: 0.95`).
- **Stale-Closure-Safe Refs**: Uses `onExecuteActionsRef` and `onDataMutatedRef` inside `ws.onmessage` so Live Voice always calls the latest navigation/action handlers.

### 2. Global Context Bridge & Action Spotlight (`components/common/AppLayout.jsx`)
- Dynamically builds `available_pages` (from user RBAC permissions) and `available_filters` (from both Apps Script `opts['...']` and camelCase keys).
- Listens to `bhoomi:context-sync` from active pages to keep `active_filters`, `visible_metrics`, and `selected_chart` up to date.
- Executes `navigate_to_page`, `open_file`, `refresh_dashboard`, and forwards page-level actions via `bhoomi:ui-actions` (or `window.__bhoomiPendingActions` across route transitions).
- Displays `.bhoomi-action-spotlight` at the top-center of the screen whenever Bhoomi executes an action.

### 3. Dashboard UI Execution & Animations (`pages/shared/UnifiedDashboard.jsx` & `assistant.css`)
- **Section Anchors**: `#section-kpis`, `#section-issues`, `#section-proposals`, `#section-permits`, `#section-employees`, `#section-tracking`.
- **Visual Highlights**: `.bhoomi-section-highlight` (`bhoomiSectionPulse` glow) highlights focused sections, the top filter bar (`highlightedFilters`), and individual KPI cards (`highlightedKpi`, either targeted or sequential 5-card sweep).
- **Deferred Drill-Downs**: `pendingDrilldownRef` opens item modals (`selectedIssue`, `issueFilesModal`, `selectedPermit`, `selectedProposal`, `selectedEmpModal`) even if charts finish loading after navigation.

---

## G. Running & Testing

### Backend
```powershell
cd backend
pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```
Run unit tests:
```powershell
cd backend
python -m unittest discover -s tests -v
```

### Frontend
```powershell
cd frontend
npm install
npm run dev
```
Lint & production build:
```powershell
cd frontend
npm run lint
npm run build
```
