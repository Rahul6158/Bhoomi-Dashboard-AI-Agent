# Bhoomi Dashboard & DashTalk AI Agent

A full-stack analytics, SLA tracking, and operations management dashboard (**APDPMS Scrutiny Management Portal**) integrated with **DashTalk** (`dashtalk-agent`), a conversational and voice AI assistant powered by FastAPI and Gemini.

## Project Structure

```text
├── apps_script/
│   └── Code.gs                  # Google Apps Script connector for Google Sheets sync
├── backend/                     # FastAPI + Gemini AI Agent (dashtalk-agent)
│   ├── app/
│   │   ├── agent/               # Gemini orchestrator
│   │   ├── analytics/           # Query engine, comparisons, investigations, chart builder
│   │   ├── api/                 # assistant, voice, analytics routers
│   │   ├── integrations/        # Thread-safe TTL-cached Google Sheets store
│   │   ├── middleware/          # Auth, rate limiting, request ID & latency logging
│   │   ├── models/              # Pydantic request/response schemas
│   │   ├── providers/           # Pluggable DashboardDataProvider & GoogleSheetsProvider
│   │   ├── tools/               # Agent tool registry (read, UI actions, write confirmations)
│   │   ├── config.py            # Environment-driven settings
│   │   └── main.py              # FastAPI entrypoint
│   ├── tests/                   # Backend unit tests
│   ├── pyproject.toml
│   ├── requirements.txt
│   └── README.md
├── frontend/                    # React 19 + Vite + Tailwind CSS v4 + ECharts/Recharts
│   ├── public/                  # Static assets (favicon.svg, icons.svg)
│   ├── scripts/                 # Apps Script single-file bundler (build-apps-script.mjs)
│   └── src/
│       ├── auth/                # Role definitions & route helpers
│       ├── components/          # Assistant panel, EChart, Auth, Layout & common UI
│       ├── context/             # AuthContext & ToastContext
│       ├── dashboards/          # Role-specific dashboards (admin, officer, reviewer, viewer)
│       ├── firebase/            # Firebase configuration
│       ├── pages/               # Login, admin, team, and shared pages
│       ├── services/            # Backend & Apps Script API client
│       └── utils/               # Export & SLA preview helpers
├── data/                        # Reference CSV data exports
├── docs/                        # Architecture, audit report, backend guide & design mockup
└── deploy-gas.ps1               # PowerShell helper for Google Apps Script deployment
```

## Quick Start

### 1. Backend (`dashtalk-agent`)

```powershell
cd backend
pip install -r requirements.txt
# Configure backend/.env (GEMINI_API_KEY, GOOGLE_SHEET_SCRIPT_URL, etc.)
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Run backend tests:

```powershell
cd backend
python -m unittest discover -s tests -v
```

### 2. Frontend

```powershell
cd frontend
npm install
# Configure frontend/.env (see frontend/.env.example)
npm run dev
```

Build for production:

```powershell
cd frontend
npm run build
```

## Documentation

- [AI Agent Complete A-to-Z Documentation](docs/AI_AGENT_DOCUMENTATION.md)
- [Backend Guide](docs/backend-guide.md)
- [Architecture](docs/architecture.md)
- [Project Documentation](docs/PROJECT_DOCUMENTATION.md)
- [Audit Report](docs/AUDIT_REPORT.md)
