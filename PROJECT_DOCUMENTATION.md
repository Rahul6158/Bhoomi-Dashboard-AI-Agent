# APDPMS Scrutiny Management Portal — Project Documentation

## 1. Executive Summary
The **APDPMS Scrutiny Management Portal** is a full-stack internal analytics, SLA tracking, and operations management web application built on **React + Vite + Tailwind CSS** and deployed as a **Google Apps Script Web App** backed by **Google Sheets**.

It enables leadership, operations owners, and support engineers to log scrutiny support requests, track multi-touch file resubmissions, monitor SLA compliance, analyze bottlenecks by issue/permit/proposal category, and enforce strict **Role-Based Access Control (RBAC)** without external server hosting costs.

---

## 2. System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend (React 19 + Vite + Tailwind CSS v4 + Recharts)"]
        UI["Unified Dashboard, Data Management, Source Data, User & Audit Panels"]
        Cache["Client Cache (In-Memory + Token-Scoped sessionStorage)"]
        API["api.js Transport Layer"]
    end

    subgraph Transport["Google Apps Script Bridge"]
        RPC["google.script.run.apiCall (Hosted /exec)"]
        HTTP["HTTP POST text/plain (Local Dev)"]
    end

    subgraph Backend["Backend (Google Apps Script — backend/*.gs)"]
        Router["Code.gs (doGet / doPost / dispatchApiAction_)"]
        Auth["Auth.gs (Salted SHA-256, Username/Email Login, Sessions)"]
        RBAC["Config.gs (ROLE_PERMISSIONS, SLA_BANDS, Normalizers)"]
        Rec["Records.gs (CRUD, Chunked CacheService, Write-Through Upsert)"]
        Ana["Analytics.gs (getDashboardBundle, Charts, Employee Metrics)"]
        Aud["Audit.gs (Audit Trail) & Employees.gs (Dropdowns)"]
    end

    subgraph Data["Database Layer (Google Sheets)"]
        S1["Scrutiny_Records / Sheet1"]
        S2["Users (RBAC & Credentials)"]
        S3["Dropdown_Master"]
        S4["Audit_Log"]
        S5["SLA_Config"]
    end

    UI --> Cache --> API
    API --> RPC --> Router
    API --> HTTP --> Router
    Router --> Auth --> RBAC
    Router --> Rec
    Router --> Ana
    Router --> Aud
    Rec <--> S1
    Auth <--> S2
    Aud <--> S3
    Aud <--> S4
    Rec <--> S5
```

### Technology Stack
| Layer | Technology |
| :--- | :--- |
| **Frontend UI** | React 19, Vite, Tailwind CSS v4, Lucide Icons, Recharts |
| **Packaging** | `npm run build:gas` bundles JS/CSS into a single `backend/Index.html` |
| **Backend Runtime** | Google Apps Script (V8 Runtime) |
| **Database & Auth Store** | Google Sheets (`Users`, `Scrutiny_Records` / `Sheet1`, `Dropdown_Master`, `Audit_Log`, `SLA_Config`) |
| **Caching** | Chunked `CacheService` + in-execution memoization + `PropertiesService` (sessions) + client `sessionStorage` |
| **Deployment** | `@google/clasp` automated via `deploy-gas.ps1` |

---

## 3. Role-Based Access Control (RBAC)

Authentication supports **Username or Email + Password** (salted SHA-256 hashes stored in the `Users` sheet) with 8-hour session tokens.

| Role | Internal Key | Dashboard Scope | Data Management (Add / Edit) | Delete Records | Source Data & Export | User Management & Audit Logs |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Admin** | `super_admin` | All records & employees | Yes (any employee) | Yes | Yes | Full access (Add, Edit, Deactivate, Reset Password, Delete, Audit Logs) |
| **Owner** | `administrator` | All records & employees | Yes (any employee) | Yes | Yes | Audit Logs only (No User Management) |
| **Support Engineer** | `scrutiny_officer` | Own records only | Yes (`Supported By` locked to own name) | No | Own records only | No |
| **Reviewer** | `reviewer` | Read-only Dashboard (all records) | Restricted | No | Restricted | Restricted |

---

## 4. Key Features & Capabilities

### 4.1 Executive Analytics Dashboard (`UnifiedDashboard.jsx`)
- **KPI Summary Cards**: Total Applications, Resolved, Pending, In Progress, and SLA Compliance (%) with modal descriptions.
- **Application Volume & Resolution Trend**: Daily / Monthly area chart comparing Received vs. Resolved volumes.
- **Scrutiny Support Issues**: Split-scale High-Volume (`>= 100`) and Low-Volume (`< 100`) horizontal bar charts with interactive drill-down modal.
- **Permit Category Distribution**: Interactive Donut chart (unifying `LP` and `Layout` into `Layout`) with drill-down modal.
- **Proposal Category Distribution**: Category-wise horizontal bar chart with drill-down modal.
- **Interactive Cross-Filtered Drill-Down Modals**: Every chart opens a no-scroll modal with Year selector, clickable 12-month grid (`Jan–Dec`), and two side-by-side cross-filtered breakdown tables.
- **Employee Performance**: Sortable engineer metrics with day-wise/custom date-time filtering and per-employee monthly/issue/permit drill-down modal.
- **File-Wise Tracking**: Grouped by `File No.` with multi-touch history expansion (`Initial`, `Touch #2`, `Touch #3`), repeat-issue badges, search, permit/status/date-time filters, and **one-click CSV export**.

### 4.2 Data Management (`EntryBoard.jsx`, `NewSupportEntry.jsx`, `UpdateTicket.jsx`)
- **New Entry & Update Existing** workflows with automatic duplicate `File No.` detection and resubmission pre-fill.
- **Custom `"Others"` Input**: Proposal Category and Scrutiny Support Reason dropdowns support `"Others"` with inline custom text capture.
- **Live SLA Preview**: Real-time calculation of total resolution hours and SLA compliance status before submission.

### 4.3 Responsive Mobile & Desktop Experience
- **Desktop**: Top navigation bar, full 5-column filter bar, and rich multi-column tables.
- **Mobile (`< md`)**: Meta/Instagram-style bottom navigation bar (`Dashboard`, `Data Mgmt`, `Records`, `Users`), collapsible **Filters** tab with active filter count badge, 2-column KPI grid, and stacked mobile cards for **File-Wise Tracking**.

### 4.4 Performance & Data Freshness
- **Single-Pass Bundled Load (`getDashboardBundle`)**: Fetches KPIs, all charts, employee analytics, and initial tracking data in one Apps Script call.
- **Write-Through Server Cache (`upsertRecordInCache_`)**: Creating or updating a record updates the chunked `CacheService` array directly without forcing a full 2,000+ row Google Sheet re-read.
- **Client Cache & Auto-Revalidation**: Token-scoped `sessionStorage` cache for instant page loads, automatic cache invalidation on writes, manual **Refresh** button, and background tab-focus revalidation.

---

## 5. Repository Structure

```text
DashboardV1/
├── deploy-gas.ps1                 # One-command build, push, and live Web App deploy
├── backend/
│   ├── appsscript.json            # Apps Script manifest (V8, Execute as Me, Anyone access)
│   ├── Code.gs                    # Web App router (doGet / doPost / apiCall)
│   ├── Config.gs                  # Sheet config, role permissions, SLA bands, normalizers
│   ├── Auth.gs                    # Salted SHA-256 auth, sessions, user CRUD
│   ├── Records.gs                 # Record CRUD, chunked cache, write-through upsert, filtering
│   ├── Analytics.gs               # Single-pass dashboard bundle, charts, employee analytics
│   ├── Employees.gs               # Dropdown options & employee roster
│   ├── Audit.gs                   # Audit log writer & reader
│   ├── DatabaseInit.gs            # Sheet initialization & resetToFourDefaultUsers()
│   └── Index.html                 # Generated single-file frontend bundle
└── frontend/
    ├── package.json
    ├── scripts/build-apps-script.mjs
    └── src/
        ├── auth/roles.js
        ├── components/            # AppLayout, KpiCard, CustomSelect, StatusBadge, LoginForm
        ├── context/               # AuthContext, ToastContext
        ├── dashboards/            # Admin, Owner, Support Engineer, Reviewer dashboards
        ├── pages/                 # UnifiedDashboard, EntryBoard, DataSheetView, TicketDetails
        └── services/api.js        # Apps Script RPC / HTTP client + sessionStorage cache
```

---

## 6. Deployment & Maintenance

1. **Build & Deploy to Google Apps Script**:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\deploy-gas.ps1
   ```
2. **Apps Script Web App Settings** (in Apps Script Editor → **Deploy → Manage deployments**):
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
3. **Seed Default Role Accounts** (optional, one-time):
   - Open `DatabaseInit.gs` in the Apps Script Editor and run `resetToFourDefaultUsers()`.
