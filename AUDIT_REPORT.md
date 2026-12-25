# Scrutiny Reporter — Performance, Codebase & KPI Audit Report

> **Scope:** Read-only audit of `backend/*.gs`, `frontend/src/**`, `frontend/dist/**`, and `Scny-rpt - Sheet1.csv`. No code or data files were modified.

---

## Executive Summary

The application is slow primarily because **every API request reads and re-evaluates the entire `Scrutiny_Records` Google Sheet from scratch** (no server-side record caching, multiple waterfall requests on page load, and ~12,000+ redundant spreadsheet timezone lookups per request), while the frontend ships a **~1.22 MB monolithic JS bundle** with no code splitting.

In addition, there are **critical data-mapping mismatches** between the live CSV/Sheet headers (`Scny-rpt - Sheet1.csv`) and `backend/Config.gs` / `backend/Records.gs` (e.g. `Scruitny Support Reason` vs `Scrutiny Support Reason`, `BP`/`Layout`/`OC` vs `Building Permit`/`Layout Approval`/`Occupancy Certificate`), which can silently drop support reasons and resubmission counts or split analytics categories.

Finally, while several of your target KPIs are partially covered, **key analytics are missing**—most notably **time consumed per support reason (overall/monthly/yearly)**, **Permit Type × Support Reason cross-breakdown**, a dedicated **Tickets Today** KPI, **per-employee task specialization ("what each one does")**, and ranking by **most tickets resolved**.

---

## Part 1: Performance Flaws (Why the App is Slow)

### 1.1 Full-Sheet Read & Re-Evaluation on Every Single Request (Critical)
- **Where:** `backend/Records.gs` (`readAllRecords_`), called by `Analytics.gs` (`handleGetDashboardSummary`, `handleGetChartData`, `handleGetEmployeeAnalytics`, `handleGetSLAReport`, `handleExportReport`) and `Records.gs` (`handleSearchTicket`, `handleGetMyRecords`, `handleGetTicketDetails`, `handleCreateRecord`, `handleUpdateRecord`).
- **What happens:** Every API call executes `sheet.getDataRange().getValues()` over all rows (2,073+ rows in `Scny-rpt - Sheet1.csv`), loops through every row, and runs `evaluateRecordSLA(rec, now)` on every row.
- **Compounding bottlenecks inside the loop:**
  - `formatDateOnly()` and `formatTimeOnly()` in `backend/Config.gs` (lines 184–203) call `getSpreadsheet().getSpreadsheetTimeZone()` for **every date/time cell** (~6 calls per row × 2,073 rows = **12,000+ `PropertiesService` / `SpreadsheetApp` lookups per request**).
  - `evaluateRecordSLA()` in `backend/SLA.gs` calls `getSLAConfig()` on every resolved row.
- **Multiplied by frontend waterfalls:**
  - On initial load (`frontend/src/context/AuthContext.jsx`), `verifySession` is awaited *before* `getDropdownOptions` is called.
  - On the dashboard (`frontend/src/pages/shared/UnifiedDashboard.jsx`, lines 104–113), `getDashboardSummary` and `getEmployeeAnalytics` run first, and only *after* they finish does `getChartData` fire.
  - Result: **3 full-sheet scans** (`getDashboardSummary`, `getEmployeeAnalytics`, `getChartData`) + `verifySession` + `getDropdownOptions` = **5 sequential/overlapping Apps Script round-trips** just to render the Overview page.

### 1.2 Zero Caching for Records or Pre-Aggregated Dashboard Data
- **Where:** `backend/Config.gs`, `backend/DatabaseInit.gs`, `backend/Analytics.gs`.
- `CacheService` is used for `Employees`, `Dropdown_Master`, `SLA_Config`, and Google ID tokens, but **`Scrutiny_Records` and aggregated KPI/chart results are never cached**.
- `DatabaseInit.gs` (line 24) creates a `Dashboard_Data` sheet (`['Metric Key', 'Metric Value', 'Updated At']`), but **nothing in the codebase ever writes to or reads from it**.

### 1.3 Full-Sheet Scan on `Audit_Log` & Script Lock Contention
- **Where:** `backend/Audit.gs` (`getAuditLogsForRecord`, lines 42–73) and `backend/Records.gs` (`handleCreateRecord`, `handleUpdateRecord`).
- Opening any ticket's detail view reads the **entire `Audit_Log` sheet** (`getDataRange().getValues()`) and runs `JSON.parse` on matching rows.
- Every create/update holds `LockService.getScriptLock()` for up to 25 seconds while doing a full-sheet read, row write, and audit log append.

### 1.4 Token Verification Network Call (`Auth.gs`)
- **Where:** `backend/Auth.gs` (`verifyGoogleIdToken_`, lines 27–31).
- Every 10 minutes (or on cache eviction), `doPost` makes a synchronous `UrlFetchApp.fetch` to `https://oauth2.googleapis.com/tokeninfo` before processing the request.

### 1.5 Monolithic 1.22 MB Frontend Bundle & Slow Mock Mode
- **Where:** `frontend/src/App.jsx`, `frontend/vite.config.js`, `frontend/dist/assets/index-B28Q_I91.js` (**1,219,675 bytes**).
- No `React.lazy()` / route-based code splitting or manual chunking is configured. Every page—including unused admin routes and heavy libraries (`recharts`, `xlsx`)—is downloaded and parsed on initial load.
- In local/demo mode (`frontend/src/services/mockBackend.js`), `frontend/public/apdpms-data.json` (**1.21 MB**) is fetched and **all 2,073+ records are re-evaluated via `records.map(evalRecord)` on every single API call** (every search, filter change, or page switch).

---

## Part 2: Other Flaws (Correctness, Data Integrity, Security & UX)

### 2.1 Critical Column Header Mismatches (`Config.gs` vs `Scny-rpt - Sheet1.csv`)
`Records.gs` maps columns by exact header name (case-insensitive). Comparing `backend/Config.gs` against `Scny-rpt - Sheet1.csv` reveals **3 breaking header mismatches**:

| CSV Header (`Scny-rpt - Sheet1.csv`) | Expected in `Config.gs` / `Records.gs` | Impact if Live Sheet Uses CSV Headers |
| :--- | :--- | :--- |
| `S.No` | `S.No.` | `sNo` reads as `""`; `maxSNo` stays `0`, resetting `S.No.` numbering. |
| `Scruitny Support Reason` *(typo)* | `Scrutiny Support Reason` | `supportReason` reads as **empty (`""`) for all historical rows**. |
| `File Rubmission Count` *(typo)* | `File Resubmission Count` | `resubmissionCount` reads as **`0` for all historical rows**. |

### 2.2 Permit Type & Dropdown Vocabulary Mismatch
- **CSV Reality (`Scny-rpt - Sheet1.csv`):** Uses `BP`, `Layout`, `OC` (and some blank values).
- **`Config.gs` Defaults (`DEFAULT_DROPDOWNS`):** Seeds `'Building Permit'`, `'Layout Approval'`, `'Occupancy Certificate'`, `'Completion Certificate'`, `'Sub-Division'`, `'Land Use Change'`, `'Other'`.
- **Impact:** New entries created from default dropdowns will not match historical `BP` / `Layout` / `OC` records, splitting Permit Type charts and filters.

### 2.3 Overly Strict `ticketNo` Validation vs Real Data
- `Records.gs` (`validateRecordInput_`, line 128) and `NewSupportEntry.jsx` (line 74) require `Ticket No./Tracker No.`.
- In `Scny-rpt - Sheet1.csv` (rows 13–22+), many real entries have **blank** `Ticket No./Tracker No.` or text like `"On Teams"` / `"Web Portal"`. Attempting to update such historical records via `UpdateTicket` will fail validation unless a dummy ticket number is entered.

### 2.4 Duration Parsing & Date/Timezone Bugs
- **Legacy `Total Hours` ignored on backend (`Records.gs`):** `Scny-rpt - Sheet1.csv` stores durations like `"20 min"`, `"1 hr 0 min"`, `"8 min"`. While `mockBackend.js` has `parseRawDurationHours()`, `Records.gs` does **not**—if a resolved historical row lacks `startTime` or `endTime`, `computedHours` becomes `null` and is excluded from averages.
- **UTC Date Bug on New Entry (`NewSupportEntry.jsx`, line 28):** `startDate: new Date().toISOString().slice(0, 10)` uses UTC instead of local IST (`Asia/Kolkata`). Between **00:00 and 05:30 AM IST**, the form defaults `Start Date` to **yesterday**.
- **Date Range Filter Only Checks `startDate` (`Records.gs`, line 477):** `filterRecords_` filters by `r.startDate` only; tickets started earlier and resolved within the selected date range are excluded.
- **Distinct Ticket Counting (`Analytics.gs`, line 54):** `totalTickets` counts distinct `recordId`s (which is 1 per row), meaning linked follow-up activities (`ACT-...`) on the same `File No.` / `Ticket No.` are counted as separate tickets in KPIs.

### 2.5 Broken RBAC & Hidden UI Controls
- **Silent Failure for `TEAM` Users (`App.jsx` & `UnifiedDashboard.jsx`):** `App.jsx` allows `TEAM` users to access `/dashboard`, `/analytics`, `/employees`, `/sla`, `/pending`, `/reports`, `/explorer`. However, `handleGetEmployeeAnalytics` in `Analytics.gs` calls `requireAdmin(user)`. On `UnifiedDashboard.jsx` (line 106), this error is silently swallowed (`.catch(() => ...)`), leaving `TEAM` users with an empty Employee Performance table.
- **Unreachable `Assigned To` Tab on `UnifiedDashboard.jsx`:** `UnifiedDashboard.jsx` maintains `empTab` state (`'supported'` / `'assigned'`) and renders `empTab === 'assigned'` tables/charts, **but has no tab buttons to switch to `'assigned'`** (only `EmployeePerformance.jsx` has the tab switcher).
- **Hardcoded Y-Axis Cap (`UnifiedDashboard.jsx`, lines 782–783):** The Employee Performance bar chart hardcodes `domain={[0, 500]}` and fixed ticks `[0, 25, 50, 100, ..., 500]`, which clips bars above 500 and compresses smaller counts.

### 2.6 Security & Maintainability
- **OAuth Client Secret in Repo Root:** `client_secret_902326104649-u6dmffal97ak3a6bl5sdotqp1sac3o3d.apps.googleusercontent.com.json` is present in the workspace root. Credentials files should not live in the project root.
- **Code Duplication & Dead Code:** `UnifiedDashboard.jsx` is **1,191 lines** long, and several standalone pages (`AdminOverview.jsx`, `TicketAnalytics.jsx`, `EmployeePerformance.jsx`, `SLAMonitoring.jsx`, `PendingTickets.jsx`, `ReportsExport.jsx`, `TicketExplorer.jsx`) are no longer linked in `AppLayout.jsx`'s 3-tab navbar.

---

## Part 3: KPI Gap Analysis (Your KPIs vs Current App)

| # | Your Requested KPI | Current App Status | What Exists Now | What is Missing / Wrong |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **How many tickets occurred today** | **Partial (Manual)** | `UnifiedDashboard.jsx` has a `"Today"` option in the Date Preset dropdown. | **No dedicated "Tickets Today" KPI card** (with today's count always visible alongside overall/filtered totals without changing the whole dashboard filter). |
| **2** | **Permit types (`BP`, `LP`, `OC`) & which type has the most tickets** | **Partial (Mismatched)** | `permitTypeDistribution` in `Analytics.gs` + Pie chart in `UnifiedDashboard.jsx` + Bar chart in `TicketAnalytics.jsx`. | 1. **No KPI/callout** highlighting which permit type has the most tickets.<br>2. **Naming mismatch:** CSV uses `BP`, `Layout`, `OC`; `Config.gs` seeds `Building Permit`, `Layout Approval`, `Occupancy Certificate` (and neither standardizes `LP` = Layout Permission). |
| **3** | **Most occurred support reason, which permit has which reason, & highest reason** | **Partial (Missing Cross-Breakdown)** | `supportReasonDistribution` is sorted descending; `UnifiedDashboard.jsx` shows "Type of Issue & Count" table + bar chart (top item = most occurred). | 1. **No dedicated KPI card** for "Most Occurred Support Reason".<br>2. **Missing Permit × Support Reason breakdown:** No table/chart showing which reasons occur under `BP` vs `LP`/`Layout` vs `OC`, or the **highest reason per permit type**. |
| **4.1** | **Support team: Performance monitoring** | **Implemented** *(Admin-only)* | `EmployeePerformance` table/chart in `UnifiedDashboard.jsx` & `EmployeePerformance.jsx` (Handled, Resolved, Pending, In Progress, Avg Resolution, SLA %, Resubmissions, Daily/Monthly Workload, Productivity Index). | Fails silently for `TEAM` users on `UnifiedDashboard.jsx` because `getEmployeeAnalytics` requires `ADMIN`. |
| **4.2** | **Support team: Who took what** | **Implemented** | Clicking any employee row in `UnifiedDashboard.jsx` or `EmployeePerformance.jsx` opens their assigned/supported files list with links to `TicketDetails`. | Limited to 50 rows per click (`pageSize: 50`) with no pagination inside the inline drawer. |
| **4.3** | **Support team: Auto calculation of time taken to complete a ticket** | **Implemented** *(with gaps)* | `SLA.gs` (`evaluateRecordSLA`) and `slaPreview.js` (`computeSLAPreview`) auto-calculate `totalHours` from `Start Date/Time` & `End Date/Time` (including overnight). | 1. Backend does not parse legacy `"20 min"` / `"1 hr 0 min"` text when `endTime` is missing.<br>2. Displays decimal hours (`0.33h`) instead of readable `20m` / `1h 20m`. |
| **4.4** | **Support team: Performance dashboard, who has most tickets resolved & what each one does** | **Partial (Missing Specialization & Top Resolver)** | Shows `resolvedTickets` per employee in table & bar chart. | 1. Sorted by `productivityIndex` instead of `resolvedTickets` (a 1-ticket employee with 100% SLA outranks a 300-ticket resolver).<br>2. **No "Top Resolver" KPI.**<br>3. **Missing "What each one does":** No per-employee breakdown of Support Reasons or Permit Types handled. |
| **5** | **Time taken for each support reason (overall, monthly, yearly), most time-consuming reason, & file count vs time consumed** | **Missing** | `Analytics.gs` (`issueMonthlyMap`, `issueMonthlyByYearMap`) and the `UnifiedDashboard.jsx` popup modal only track **ticket/file count** per support reason. | **Completely missing time aggregation by support reason:**<br>- No total hours or avg hours per support reason (overall, monthly, or yearly).<br>- No ranking of **most time-consuming support reason**.<br>- No side-by-side comparison of **file count vs total time consumed** per reason. |

---

## Part 4: Recommended Next Steps (For When You Are Ready to Make Changes)

1. **Fix Data Integrity First:** Normalize header matching in `Records.gs` (alias `S.No` / `Scruitny Support Reason` / `File Rubmission Count`), standardize Permit Type labels (`BP`, `LP`, `OC`), and add legacy duration parsing (`"20 min"`, `"1 hr 0 min"`) in `SLA.gs`.
2. **Eliminate Backend Bottlenecks:** Cache `Scrutiny_Records` in `CacheService` (or chunked cache / `Dashboard_Data` pre-aggregation) and combine dashboard reads into a single endpoint (`getDashboardBundle`) so the Overview page makes **1 API call instead of 3–5**.
3. **Add the Missing KPIs:**
   - Dedicated **Tickets Today** KPI card, **Top Permit Type** card, **Top Support Reason** card, and **Top Resolver** card.
   - **Permit Type × Support Reason** matrix/breakdown (showing top reason per `BP`, `LP`, `OC`).
   - **Support Reason Time Analytics** (File Count + Total Hours + Avg Hours, with Overall / Monthly / Yearly breakdown and "Most Time-Consuming Reason" ranking).
   - **Employee Specialization** breakdown ("what each one does" by support reason / permit type).
4. **Frontend Optimization:** Add `React.lazy` route splitting, fix IST date default in `NewSupportEntry.jsx`, and remove the OAuth `client_secret_*.json` file from the repository root.
