# Scrutiny Support Management System

A full-stack, production-oriented web application for managing, monitoring, and analyzing scrutiny support tickets, synchronized with an existing Google Spreadsheet via Google Apps Script.

## Architecture

- **Frontend**: React.js + Vite + Tailwind CSS + Recharts + React Router + Lucide React + SheetJS (`xlsx`)
- **Backend**: Google Apps Script Web App (`backend/*.gs`)
- **Database**: Existing Google Spreadsheet (`Scrutiny_Records` + `Employees`, `Dropdown_Master`, `Audit_Log`, `SLA_Config`, `Dashboard_Data`)
- **Authentication**: Google Identity Services (ID Token) verified server-side in `Auth.gs` against `Employees` sheet

## Project Structure

```text
├── backend/
│   ├── Config.gs          # Sheet names, headers, SLA defaults, response helpers
│   ├── DatabaseInit.gs    # Idempotent spreadsheet inspection & safe initialization
│   ├── Auth.gs            # Server-side Google ID token verification & RBAC
│   ├── SLA.gs             # Configurable SLA calculation & pending aging engine
│   ├── Audit.gs           # Audit_Log recording & history retrieval
│   ├── Employees.gs       # Employees directory & Dropdown_Master with caching
│   ├── Records.gs         # CRUD, duplicate guard, linked activities, search & pagination
│   ├── Analytics.gs       # KPIs, 10-chart data, employee analytics, SLA & exports
│   └── Code.gs            # Web App router (doGet / doPost) & setupSystemWithFirstAdmin()
└── frontend/
    ├── .env.example       # Environment variable template
    ├── vercel.json        # SPA routing configuration for Vercel
    └── src/
        ├── context/       # AuthContext & ToastContext
        ├── services/      # Apps Script API client
        ├── utils/         # SLA preview & CSV/Excel export helpers
        ├── components/    # AppLayout, ProtectedRoute, KpiCard, ChartCard, Badges
        └── pages/         # Team Portal, Admin Portal, Shared Ticket Details, Login
```

## 1. Google Apps Script Backend Setup

1. Open [Google Apps Script](https://script.google.com/) and create a new project.
2. Create script files matching each `.gs` file in `backend/` (`Config`, `DatabaseInit`, `Auth`, `SLA`, `Audit`, `Employees`, `Records`, `Analytics`, `Code`) and paste the corresponding code.
3. In Apps Script **Project Settings -> Script Properties**, add:
   - `SCRUTINY_SPREADSHEET_ID`: Your existing Google Spreadsheet ID (from the spreadsheet URL).
   - `GOOGLE_CLIENT_ID`: Your Google OAuth 2.0 Web Client ID (see Step 2).
4. In the Apps Script editor, select `setupSystemWithFirstAdmin` from the function dropdown and click **Run**:
   - This safely inspects `Scrutiny_Records`, preserves all 20 original columns and existing rows, appends missing system columns (`Record ID`, `Parent Record ID`, `Activity Type`, `Created At`, `Updated At`, `Created By`, `Updated By`), backfills `Record ID` for historical rows, creates `Employees`, `Dropdown_Master`, `Audit_Log`, `SLA_Config`, and `Dashboard_Data` if missing, and registers your Google account as the first `ADMIN`.
5. Click **Deploy -> New deployment -> Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone** (authentication is enforced by `Auth.gs` via verified Google ID tokens on every `doPost` call).
   - Copy the **Web app URL** (ends with `/exec`).

## 2. Google OAuth 2.0 Client ID Setup

1. Open [Google Cloud Console -> Credentials](https://console.cloud.google.com/apis/credentials).
2. Create an **OAuth 2.0 Client ID** (Application type: **Web application**).
3. Add **Authorized JavaScript origins**:
   - `http://localhost:5173` (local development)
   - `https://your-vercel-domain.vercel.app` (production)
4. Copy the Client ID into both:
   - Apps Script Script Property `GOOGLE_CLIENT_ID`
   - Frontend `.env` as `VITE_GOOGLE_CLIENT_ID`

## 3. Frontend Setup & Local Development

```bash
cd frontend
cp .env.example .env
```

Edit `frontend/.env`:

```env
VITE_APPS_SCRIPT_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
VITE_GOOGLE_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com
```

Run locally:

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

## 4. Deploying Frontend to Vercel

1. Import the `frontend/` directory into [Vercel](https://vercel.com/).
2. Framework Preset: **Vite**.
3. Add Environment Variables in Vercel Project Settings:
   - `VITE_APPS_SCRIPT_URL`
   - `VITE_GOOGLE_CLIENT_ID`
4. Deploy. `frontend/vercel.json` handles SPA client-side routing automatically.
