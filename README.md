# DashTalk — Conversational AI Dashboard Assistant

DashTalk is a full-stack **conversational, voice-enabled, action-capable AI assistant** embedded inside an analytics dashboard (built for APCRDA municipal application tracking). Users can ask analytical questions by text or voice, hear spoken replies, generate inline charts, control dashboard filters/tabs via natural language, and execute confirmation-gated data actions.

---

## Key Capabilities

- **Conversational Analytics**: Powered by `google-genai` (`gemini-4-hydrogen` with automatic fallback to `gemini-3.5-flash-lite` on transient `503` capacity spikes) and stateful `previous_interaction_id` multi-turn memory.
- **Talk Back (Voice)**:
  - **Live Voice Mode**: Real-time bidirectional audio over WebSockets (`/api/voice/live`) using **Gemini Live API (`gemini-4-live`)** with tool calling and UI action forwarding.
  - **Quick Speech Mode**: Browser `SpeechRecognition` mic input + `speechSynthesis` auto-speak toggle.
- **3-Tier Action Execution**:
  - **Level 1 (Read-only)**: Analytics queries, comparisons, delay investigations, chart generation, and Google Sheet queries execute automatically.
  - **Level 2 (Dashboard UI Control)**: Filter changes, date range updates, chart type switches, page navigation, refresh, and CSV export execute in React via the `Dashboard Action Controller`.
  - **Level 3 (Data-Changing)**: Escalating/flagging delayed applications requires explicit user confirmation before mutating the database.
- **Google Sheets Integration (`.gs`)**: Connects directly to your Google Sheet via a Google Apps Script Web App (`apps_script/Code.gs`) without requiring public sheet sharing or service-account JSON keys.

---

## Prerequisites

- **Python** 3.10+
- **Node.js** 18+ (tested with v24.15.0) & **npm**
- A **Gemini API Key** (`GEMINI_API_KEY`)

---

## Environment Configuration (`.env`)

Create or update `.env` in the workspace root (`e:\MYAPPS\APCRDA\dashTalk\.env`):

```env
GEMINI_API_KEY=your_gemini_api_key_here

# Optional: Google Apps Script Web App URL for Google Sheets sync
GOOGLE_SHEET_SCRIPT_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec

# Optional: Shared secret if you set API_TOKEN in Apps Script Properties
GOOGLE_SHEET_SCRIPT_TOKEN=

# Optional: Override default SQLite database (backend/dashTalk.db)
# DATABASE_URL=sqlite:///./dashTalk.db
```

---

## Google Sheets Setup (`.gs` Web App)

1. Open your Google Sheet (`1WKoDTric0ffLk7wFwS6U9dwenANEpO0RlbHoINRI-Zo`).
2. Go to **Extensions → Apps Script**.
3. Paste the contents of [`apps_script/Code.gs`](apps_script/Code.gs) into `Code.gs` and save.
4. Click **Deploy → New deployment → Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
5. Copy the generated Web App URL and set `GOOGLE_SHEET_SCRIPT_URL` in `.env`.
6. *(Optional)* To require token auth, add `API_TOKEN` in **Project Settings → Script Properties** and set the same value as `GOOGLE_SHEET_SCRIPT_TOKEN` in `.env`.
7. Click **Refresh** on the dashboard (or ask *"Refresh the dashboard"*) to sync your sheet into SQLite.

---

## Installation & Running Locally

### 1. Backend (FastAPI — no venv required)

```powershell
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
```

The backend loads live rows directly from your Google Sheet (`Scny-rpt`) via `GOOGLE_SHEET_SCRIPT_URL` (no SQLite or local database).

### 2. Frontend (React + Vite + TypeScript)

Open a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. Vite proxies `/api/*` (including WebSocket `/api/voice/live`) to `http://127.0.0.1:8000`.

### Production Frontend Build Check

```powershell
cd frontend
npm run build
```

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Health check (`{"status": "ok"}`). |
| `GET` | `/api/analytics/overview` | Returns KPIs, ECharts specs, delay investigations, municipality comparisons, table rows, sync states, and audit logs. |
| `POST` | `/api/data/refresh` | Syncs Google Sheets (via `.gs` if configured) and updates sync timestamps. |
| `POST` | `/api/assistant/chat` | Sends user query + `DashboardContext` to Gemini, runs tool calls, and returns structured `AssistantResponse`. |
| `POST` | `/api/assistant/confirm` | Executes or cancels a pending Level-3 action (`confirmation_id`, `approved`). |
| `WS` | `/api/voice/live` | Bidirectional audio/text WebSocket bridge to Gemini Live API (`gemini-4-live`). |

---

## Project Structure & File-by-File Reference

### Root & Documentation

| File | Purpose |
| :--- | :--- |
| `.env` | Stores `GEMINI_API_KEY`, `GOOGLE_SHEET_SCRIPT_URL`, and optional `GOOGLE_SHEET_SCRIPT_TOKEN` / `DATABASE_URL`. Loaded by `backend/app/main.py`. |
| `architecture.md` | Complete system architecture specification (layers, tool registry, 3-tier action approval, voice flow, roadmap). |
| `idea.md` | Initial architectural notes and revised scope definition. |
| `README.md` | Project setup guide, API reference, and file/function documentation. |

### Google Apps Script (`apps_script/`)

#### `apps_script/Code.gs`
Connector deployed inside Google Sheets as a Web App.
- `_isAuthorized(e)`: Checks `e.parameter.token` against Script Property `API_TOKEN` (allows requests if `API_TOKEN` is unset).
- `_jsonResponse(obj)`: Serializes an object as `ContentService` JSON output.
- `doGet(e)`: Reads all tabs (or `?sheet=TabName`) from `SPREADSHEET_ID` and returns `{ ok, spreadsheet_id, spreadsheet_name, synced_at, sheets: { tabName: { headers, rows } } }`.
- `doPost(e)`: Handles optional write-back (`action: "update_cell"`) to update a cell by sheet name, `row_index`, and `column`.

---

### Backend (`backend/`)

#### `backend/requirements.txt`
Python dependencies: `fastapi`, `uvicorn[standard]`, `sqlalchemy`, `pydantic`, `python-dotenv`, `google-genai`, and `websockets`.

#### `backend/app/main.py`
FastAPI application entrypoint.
- Loads `.env` from the workspace root (`parents[2] / ".env"`).
- Configures CORS middleware and mounts `assistant_router`, `analytics_router`, and `voice_router`.
- `on_startup()`: Calls `init_db_and_seed()` when the server starts.
- `health()`: `GET /api/health` liveness endpoint.

#### `backend/app/models/response.py`
Pydantic request/response contracts:
- `DashboardContext`: Active page, filters, selected metric, and selected chart sent from React.
- `ChatRequest`: Incoming chat payload (`message`, `conversation_id`, `previous_interaction_id`, `context`).
- `UIAction`: Frontend action instruction (`type`, `payload`, `label`).
- `PendingConfirmation`: Level-3 action awaiting user approval (`confirmation_id`, `action_name`, `summary`, `arguments`, `affected_count`).
- `ChartSpec`: Validated ECharts spec (`type`, `title`, `x_axis`, `y_axis`, `data`).
- `AssistantResponse`: Structured response contract returned by `/api/assistant/chat`.
- `ConfirmActionRequest`: Confirmation payload (`confirmation_id`, `approved`).

#### `backend/app/integrations/database.py`
SQLAlchemy setup, ORM models, and deterministic seed data.
- `ApplicationRecord`: `applications` table (`application_code`, `municipality`, `department`, `status`, `processing_days`, `sla_limit_days`, `sla_breached`, `flagged`, `delay_reason`, `source`, `submitted_at`).
- `SyncState`: `sync_state` table tracking last sync time, status, and record count per source.
- `ActionAuditLog`: `action_audit_logs` table recording every tool call, tier, arguments, and status.
- `SheetRow`: `sheet_rows` table storing raw JSON rows synced from Google Sheets.
- `get_db()`: FastAPI dependency yielding and closing a SQLAlchemy `Session`.
- `init_db_and_seed()`: Creates tables and seeds 6 months of deterministic sample data if `applications` is empty.

#### `backend/app/integrations/google_sheets.py`
Google Sheets `.gs` Web App sync & query helper.
- `sync_google_sheet_via_apps_script(db)`: Fetches JSON from `GOOGLE_SHEET_SCRIPT_URL`, replaces `sheet_rows` in SQLite, and updates `SyncState` for `"Google Sheets"`.
- `query_synced_sheet_rows(db, sheet_name, search, limit)`: Queries synced rows from `sheet_rows` with optional tab and keyword filtering.

#### `backend/app/analytics/query_engine.py`
Core parameterized SQLAlchemy queries.
- `resolve_date_cutoff(date_range)`: Converts named ranges (`last_7_days`, `last_30_days`, `last_90_days`, `last_6_months`) to a timezone-aware `datetime`.
- `build_filtered_query(db, municipality, department, status, date_range)`: Builds a filtered `ApplicationRecord` query.
- `fetch_summary_metrics(db, municipality, department, date_range)`: Computes `total_applications`, `approved`, `pending`, `rejected`, `sla_breached`, `flagged_count`, `avg_processing_days`, and `sla_compliance_pct`.

#### `backend/app/analytics/comparisons.py`
- `compare_entities(db, metric, dimension, values, date_range)`: Compares a metric across municipalities, departments, or current vs. previous time period (`percentage_change`).

#### `backend/app/analytics/investigations.py`
- `investigate_delays_and_trends(db, municipality, date_range)`: Aggregates top delay reasons, top pending departments/municipalities, SLA breach counts, and period-over-period changes.

#### `backend/app/analytics/chart_builder.py`
- `build_chart_spec(db, chart_type, metric, group_by, municipality, date_range)`: Builds a validated `ChartSpec` (`bar`, `line`, `pie`) grouped by `municipality`, `department`, `month`, `week`, or `status`.

#### `backend/app/tools/tool_registry.py`
Central tool declarations and execution dispatcher.
- `TOOL_DECLARATIONS`: JSON schema definitions for all 14 tools exposed to Gemini (`query_analytics`, `compare_metrics`, `investigate_trend`, `get_chart_data`, `get_data_freshness`, `query_google_sheet`, `apply_filter`, `change_date_range`, `change_chart_type`, `navigate_to_page`, `reset_filters`, `refresh_dashboard`, `export_data`, `flag_delayed_applications`).
- `_log_audit(db, action_name, tier, args, status)`: Persists an `ActionAuditLog` entry.
- `execute_tool(...)`: Executes Level-1 backend tools, queues Level-2 `UIAction` instructions for React, or creates a Level-3 `PendingConfirmation` entry.
- `execute_confirmed_action(confirmation_id, approved, db)`: Executes or cancels a pending Level-3 `flag_delayed_applications` mutation after user confirmation.

#### `backend/app/agent/orchestrator.py`
Gemini Interactions API orchestration loop.
- `_get_client()`: Initializes `genai.Client` using `GEMINI_API_KEY`.
- `_latest_data_timestamp(db)`: Returns the most recent `SyncState` ISO timestamp.
- `_create_interaction_with_fallback(client, kwargs)`: Calls `client.interactions.create` with `gemini-4-hydrogen` and automatically falls back to `gemini-3.5-flash-lite` on `503` / `service_unavailable`.
- `run_chat_turn(message, context, db, conversation_id, previous_interaction_id)`: Runs the multi-round tool-calling loop (up to 6 rounds) and returns an `AssistantResponse`.

#### `backend/app/api/assistant.py`
- `chat_with_assistant(req, db)`: `POST /api/assistant/chat` handler invoking `run_chat_turn`.
- `confirm_action(req, db)`: `POST /api/assistant/confirm` handler invoking `execute_confirmed_action`.

#### `backend/app/api/analytics.py`
- `get_overview(municipality, department, date_range, chart_type, db)`: `GET /api/analytics/overview` handler returning summary KPIs, 3 ECharts specs, investigation data, municipality comparison, recent records, sync states, and audit logs.
- `refresh_data(db)`: `POST /api/data/refresh` handler running `sync_google_sheet_via_apps_script` and updating `SyncState`.

#### `backend/app/api/voice.py`
- `_live_tool_declarations()`: Converts `TOOL_DECLARATIONS` into Live API `function_declarations`.
- `voice_live_ws(websocket)`: `WS /api/voice/live` handler bridging browser 16 kHz PCM microphone audio and context updates to `gemini-4-live` (`v1beta`), streaming back 24 kHz PCM audio, transcripts, interruptions, UI actions, charts, and Level-3 confirmations.

---

### Frontend (`frontend/`)

#### `frontend/index.html`, `package.json`, `tsconfig.json`, `vite.config.ts`
Vite + React + TypeScript configuration. `vite.config.ts` proxies `/api` (HTTP and WebSocket) to `http://127.0.0.1:8000`.

#### `frontend/src/main.tsx` & `frontend/src/styles.css`
React entry point mounting `<App />` and dark-slate responsive CSS layout (dashboard + 410px assistant sidebar).

#### `frontend/src/types.ts`
TypeScript interfaces mirroring the backend contracts (`DashboardPage`, `DateRange`, `ChartType`, `ChartSpec`, `UIAction`, `PendingConfirmation`, `AssistantResponse`, `OverviewData`, `ChatMessage`).

#### `frontend/src/components/EChart.tsx`
- `EChart({ spec, height })`: Initializes and updates an Apache ECharts instance for `bar`, `line`, and `pie` `ChartSpec` objects with automatic window resize handling.

#### `frontend/src/components/AssistantPanel.tsx`
Conversational & voice assistant sidebar.
- `float32ToPcm16Base64` / `pcm16Base64ToFloat32`: Audio PCM conversion helpers for Gemini Live API streaming.
- `speakText(text)`: Speaks assistant replies via `window.speechSynthesis` when auto-speak is enabled.
- `sendMessage(textOverride)`: Calls `POST /api/assistant/chat`, maintains `conversation_id` and `previous_interaction_id`, triggers `onExecuteActions`, and renders inline charts and confirmation cards.
- `handleConfirmAction(msgId, confirmation, approved)`: Calls `POST /api/assistant/confirm` for Level-3 actions.
- `toggleDictation()`: Uses browser `SpeechRecognition` for push-to-talk voice input.
- `toggleLiveVoice()` / `stopLiveVoice()`: Manages the `/api/voice/live` WebSocket session, 16 kHz mic capture, 24 kHz audio playback, interruption handling, and live context synchronization.

#### `frontend/src/App.tsx`
Main analytics dashboard and **Dashboard Action Controller**.
- `fetchOverview()`: Fetches `/api/analytics/overview` whenever filters or chart type change.
- `showToast(msg)`: Displays a temporary banner when the AI executes a dashboard action.
- `exportCsv()`: Exports the currently visible records to a `.csv` file.
- `executeActions(actions)`: **Dashboard Action Controller** handling `apply_filter`, `change_date_range`, `change_chart_type`, `navigate_to_page`, `reset_filters`, `refresh_dashboard`, and `export_data`.
- `handleManualRefresh()`: Calls `POST /api/data/refresh` and reloads dashboard data.
