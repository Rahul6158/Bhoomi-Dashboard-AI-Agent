import { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  FolderKanban,
  LayoutGrid,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { AssistantPanel } from "./components/AssistantPanel";
import { EChart } from "./components/EChart";
import type {
  ChartType,
  DashboardPage,
  DateRange,
  OverviewData,
  UIAction,
} from "./types";

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-");
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const idx = Number(m) - 1;
  return idx >= 0 && idx < 12 ? `${months[idx]} '${y.slice(2)}` : ym;
}

export function App() {
  const [page, setPage] = useState<DashboardPage>("overview");
  const [application, setApplication] = useState<string>("All");
  const [permitType, setPermitType] = useState<string>("All");
  const [fileStatus, setFileStatus] = useState<string>("All");
  const [supportReason, setSupportReason] = useState<string>("All");
  const [supportedBy, setSupportedBy] = useState<string>("All");
  const [dateRange, setDateRange] = useState<DateRange>("all");
  const [chartType, setChartType] = useState<ChartType>("line");
  const [summaryMode, setSummaryMode] = useState<"monthly" | "charts" | "summary">("monthly");
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [toast, setToast] = useState<string>("");

  const fetchOverview = useCallback(async () => {
    const params = new URLSearchParams({
      application,
      permit_type: permitType,
      supported_by: supportedBy,
      file_status: fileStatus,
      support_reason: supportReason,
      date_range: dateRange,
      chart_type: chartType,
    });
    const res = await fetch(`/api/analytics/overview?${params.toString()}`);
    if (res.ok) {
      const data: OverviewData = await res.json();
      setOverview(data);
    }
  }, [application, permitType, supportedBy, fileStatus, supportReason, dateRange, chartType]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const exportCsv = () => {
    if (!overview?.records.length) return;
    const headers = Object.keys(overview.records[0]).filter((h) => !h.startsWith("_"));
    const csvRows = [
      headers.join(","),
      ...overview.records.map((r) =>
        headers.map((h) => JSON.stringify(r[h] ?? "")).join(",")
      ),
    ];
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `scny_rpt_${permitType}_${supportedBy}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const executeActions = (actions: UIAction[]) => {
    const labels: string[] = [];
    for (const act of actions) {
      if (act.type === "apply_filter") {
        if (act.payload.application) setApplication(act.payload.application);
        if (act.payload.permit_type) setPermitType(act.payload.permit_type);
        if (act.payload.supported_by) setSupportedBy(act.payload.supported_by);
        if (act.payload.file_status) setFileStatus(act.payload.file_status);
        if (act.payload.support_reason) setSupportReason(act.payload.support_reason);
      } else if (act.type === "change_date_range" && act.payload.date_range) {
        setDateRange(act.payload.date_range as DateRange);
      } else if (act.type === "change_chart_type" && act.payload.chart_type) {
        setChartType(act.payload.chart_type as ChartType);
      } else if (act.type === "navigate_to_page" && act.payload.page) {
        setPage(act.payload.page === "overview" ? "overview" : "data");
      } else if (act.type === "reset_filters") {
        setApplication("All");
        setPermitType("All");
        setFileStatus("All");
        setSupportReason("All");
        setSupportedBy("All");
        setDateRange("all");
      } else if (act.type === "refresh_dashboard") {
        void fetchOverview();
      } else if (act.type === "export_data") {
        exportCsv();
      }
      labels.push(act.label || act.type);
    }
    if (labels.length) {
      showToast(`AI Action: ${labels.join(" · ")}`);
    }
  };

  const handleManualRefresh = async () => {
    await fetch("/api/data/refresh", { method: "POST" });
    await fetchOverview();
    showToast("Synced live from Google Sheets");
  };

  const summary = overview?.summary;
  const opts = overview?.filter_options;
  const issueMonths = overview?.issue_summary?.months || [];
  const monthlyData = overview?.issue_summary?.monthly_chart?.data || [];
  const peakPoint = monthlyData.reduce(
    (best, cur) => (Number(cur.files || 0) > Number(best.files || 0) ? cur : best),
    { month: "", files: 0 }
  );
  const totalIssueSum = monthlyData.reduce((acc, cur) => acc + Number(cur.files || 0), 0);
  const avgMonthly = monthlyData.length ? Math.round(totalIssueSum / monthlyData.length) : 0;
  const latestMonthPoint = monthlyData[monthlyData.length - 1] || { month: "", files: 0 };

  return (
    <div className="page-shell">
      {/* Top Navigation Bar */}
      <header className="top-nav">
        <div className="brand">
          <div className="brand-badge">AP</div>
          <div>
            <div className="brand-name">APDPMS</div>
            <div className="brand-sub">Scrutiny Portal</div>
          </div>
        </div>

        <nav className="nav-pills">
          <button
            className={`nav-pill ${page === "overview" ? "active" : ""}`}
            onClick={() => setPage("overview")}
          >
            <LayoutGrid size={15} /> Dashboard
          </button>
          <button
            className={`nav-pill ${page === "data" ? "active" : ""}`}
            onClick={() => setPage("data")}
          >
            <FileText size={15} /> Data Management
          </button>
        </nav>

        <div className="nav-right">
          <div className="user-chip">
            <span className="avatar">S</span>
            <div>
              <div className="user-name">Saran</div>
              <div className="user-role">Admin</div>
            </div>
          </div>
          <button
            className="circle-btn"
            onClick={handleManualRefresh}
            title="Sync Google Sheet"
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </header>

      <main className="main-container">
        {/* Greeting + Global Period */}
        <div className="hero-row">
          <div>
            <h1>Hello Saran, have a great day!</h1>
            <p className="hero-sub">
              Overview of application volumes, permit categories, processing trends, and SLA performance
            </p>
          </div>
          <div className="date-pill">
            <Calendar size={15} />
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as DateRange)}
            >
              <option value="all">All Time</option>
              <option value="last_7_days">Last 7 Days</option>
              <option value="last_30_days">Last 30 Days</option>
              <option value="last_90_days">Last 90 Days</option>
              <option value="last_6_months">Last 6 Months</option>
            </select>
          </div>
        </div>

        {/* 5-Column Filter Bar */}
        <section className="filter-card">
          <label>
            Application Type
            <select value={application} onChange={(e) => setApplication(e.target.value)}>
              {(opts?.applications || ["All"]).map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </label>
          <label>
            Permit Category
            <select value={permitType} onChange={(e) => setPermitType(e.target.value)}>
              {(opts?.permit_types || ["All"]).map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>
          <label>
            Processing Status
            <select value={fileStatus} onChange={(e) => setFileStatus(e.target.value)}>
              {(opts?.file_statuses || ["All"]).map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Support Reason
            <select value={supportReason} onChange={(e) => setSupportReason(e.target.value)}>
              {(opts?.support_reasons || ["All"]).map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </label>
          <label>
            Assigned Employee
            <select value={supportedBy} onChange={(e) => setSupportedBy(e.target.value)}>
              {(opts?.supported_by || ["All"]).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </label>
        </section>

        {toast && <div className="action-toast">{toast}</div>}

        {/* 5 KPI Cards */}
        {summary && (
          <section className="kpi-row">
            <div className="kpi-card accent-blue">
              <div className="kpi-top">
                <span>TOTAL APPLICATIONS</span>
                <span className="kpi-icon blue"><FolderKanban size={15} /></span>
              </div>
              <div className="kpi-num">{summary.total_files.toLocaleString()}</div>
              <div className="kpi-foot">{summary.daily_avg ?? 0} / day avg</div>
            </div>

            <div className="kpi-card accent-green">
              <div className="kpi-top">
                <span>COMPLETED</span>
                <span className="kpi-icon green"><CheckCircle2 size={15} /></span>
              </div>
              <div className="kpi-num">{summary.resolved.toLocaleString()}</div>
              <div className="kpi-foot">
                {summary.total_files ? ((summary.resolved / summary.total_files) * 100).toFixed(1) : 0}% completion rate
              </div>
            </div>

            <div className="kpi-card accent-amber">
              <div className="kpi-top">
                <span>PENDING</span>
                <span className="kpi-icon amber"><Clock size={15} /></span>
              </div>
              <div className="kpi-num">{summary.pending.toLocaleString()}</div>
              <div className="kpi-foot">{summary.resubmissions.toLocaleString()} total resubmissions</div>
            </div>

            <div className="kpi-card accent-indigo">
              <div className="kpi-top">
                <span>IN PROGRESS</span>
                <span className="kpi-icon indigo"><Loader2 size={15} /></span>
              </div>
              <div className="kpi-num">{summary.in_progress.toLocaleString()}</div>
              <div className="kpi-foot">Avg resolution: {summary.avg_resolution_minutes} mins</div>
            </div>

            <div className="kpi-card accent-red">
              <div className="kpi-top">
                <span>SLA COMPLIANCE</span>
                <span className="kpi-icon red"><ShieldCheck size={15} /></span>
              </div>
              <div className="sla-split">
                <div className={`sla-box ${(summary.scrutiny_sla_pct ?? 100) < 80 ? "bad" : "ok"}`}>
                  <div className="sla-lbl">SCRUTINY</div>
                  <div className="sla-val">{summary.scrutiny_sla_pct ?? 100}%</div>
                </div>
                <div className="sla-box ok">
                  <div className="sla-lbl">RESOLUTION</div>
                  <div className="sla-val">{summary.resolution_sla_pct ?? summary.sla_compliance_pct}%</div>
                </div>
              </div>
              <div className="kpi-foot">
                {(summary.sla_breached_count ?? summary.sla_over_2h).toLocaleString()} SLA breached · Overall {summary.overall_sla_pct ?? summary.sla_compliance_pct}%
              </div>
            </div>
          </section>
        )}

        {overview && page === "overview" && (
          <section className="summary-card">
            <div className="summary-header">
              <div className="summary-title-row">
                <h2>Issue-Wise Monthly Summary</h2>
                <span className="legend-dot high">● &gt;100 High</span>
                <span className="legend-dot low">● 0–100 Low</span>
              </div>
              <div className="summary-tabs">
                <button
                  className={summaryMode === "monthly" ? "active" : ""}
                  onClick={() => setSummaryMode("monthly")}
                >
                  Monthly
                </button>
                <button
                  className={summaryMode === "charts" ? "active" : ""}
                  onClick={() => setSummaryMode("charts")}
                >
                  Charts
                </button>
                <button
                  className={summaryMode === "summary" ? "active" : ""}
                  onClick={() => setSummaryMode("summary")}
                >
                  Team
                </button>
              </div>
            </div>

            {summaryMode === "monthly" && (
              <div className="summary-grid">
                <div className="issue-table-wrap">
                  <table className="issue-table">
                    <thead>
                      <tr>
                        <th>ISSUE TYPE</th>
                        {issueMonths.map((m) => (
                          <th key={m} className="num">{formatMonthLabel(m)}</th>
                        ))}
                        <th className="num">TOTAL</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.issue_summary.rows.map((row) => (
                        <tr key={row.issue_type}>
                          <td className="issue-name">{row.issue_type}</td>
                          {issueMonths.map((m) => {
                            const val = row.months[m] || 0;
                            return (
                              <td key={m} className={`num ${val > 100 ? "high" : "low"}`}>
                                {val.toLocaleString()}
                              </td>
                            );
                          })}
                          <td className="num high">{row.total.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="spike-card">
                  <div className="spike-header">
                    <div>
                      <div className="spike-title">All Issues Total</div>
                      <div className="spike-sub">Monthly Volume Analysis</div>
                    </div>
                    <span className="total-pill">Total: {totalIssueSum.toLocaleString()}</span>
                  </div>
                  <div className="spike-stats">
                    <div className="mini-stat">
                      <span>PEAK MONTH</span>
                      <strong>
                        {peakPoint.month ? formatMonthLabel(String(peakPoint.month)) : "—"} (
                        {Number(peakPoint.files || 0).toLocaleString()})
                      </strong>
                    </div>
                    <div className="mini-stat">
                      <span>MONTHLY AVG</span>
                      <strong>{avgMonthly.toLocaleString()} / mo</strong>
                    </div>
                    <div className="mini-stat">
                      <span>LATEST MONTH</span>
                      <strong>{Number(latestMonthPoint.files || 0).toLocaleString()}</strong>
                    </div>
                  </div>
                  <EChart spec={overview.issue_summary.monthly_chart} height={220} />
                </div>
              </div>
            )}

            {summaryMode === "charts" && (
              <div className="charts-2col">
                <div className="chart-box">
                  <h3>{overview.charts.by_supported_by.title}</h3>
                  <EChart spec={overview.charts.by_supported_by} height={260} />
                </div>
                <div className="chart-box">
                  <h3>{overview.charts.by_permit_type.title}</h3>
                  <EChart spec={overview.charts.by_permit_type} height={260} />
                </div>
                <div className="chart-box">
                  <h3>Top Proposal Categories</h3>
                  <ul className="issue-table" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                    {overview.investigation.top_proposal_categories.map((item) => (
                      <li
                        key={item.category}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          padding: "8px 6px",
                          borderBottom: "1px solid #e5e7eb",
                          fontSize: 13,
                        }}
                      >
                        <span>{item.category}</span>
                        <strong>{item.count.toLocaleString()}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="chart-box">
                  <h3>SLA Threshold Band Breakdown</h3>
                  <ul className="issue-table" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                    {overview.investigation.sla_breakdown.map((item) => (
                      <li
                        key={item.sla_bucket}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          padding: "8px 6px",
                          borderBottom: "1px solid #e5e7eb",
                          fontSize: 13,
                        }}
                      >
                        <span>{item.sla_bucket}</span>
                        <strong>{item.count.toLocaleString()}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {summaryMode === "summary" && (
              <table className="issue-table">
                <thead>
                  <tr>
                    <th>SUPPORTED BY</th>
                    <th className="num">TOTAL</th>
                    <th className="num">RESOLVED</th>
                    <th className="num">OPEN</th>
                    <th className="num">SLA &lt; 2H</th>
                    <th className="num">AVG TIME</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.team_comparison.comparison.map((row) => (
                    <tr key={row.supported_by}>
                      <td className="issue-name">{row.supported_by}</td>
                      <td className="num">{row.summary.total_files}</td>
                      <td className="num">{row.summary.resolved}</td>
                      <td className="num">{row.summary.pending + row.summary.in_progress}</td>
                      <td className="num">{row.summary.sla_compliance_pct}%</td>
                      <td className="num">{row.summary.avg_resolution_minutes}m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}

        {overview && page === "data" && (
          <section className="summary-card">
            <div className="summary-header">
              <h2>Google Sheet Records ({overview.spreadsheet_name})</h2>
              <button className="btn-outline" onClick={exportCsv}>
                <Download size={14} /> Export CSV
              </button>
            </div>
            <div className="issue-table-wrap">
              <table className="issue-table">
                <thead>
                  <tr>
                    <th>TICKET</th>
                    <th>FILE NO.</th>
                    <th>PERMIT</th>
                    <th>SUPPORTED BY</th>
                    <th>STATUS</th>
                    <th>DURATION</th>
                    <th>SUPPORT REASON</th>
                    <th>ASSIGNED TO</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.records.slice(0, 30).map((r, i) => (
                    <tr key={`${r["S.No"]}-${i}`}>
                      <td>{String(r["Ticket No./Tracker No."] || "—")}</td>
                      <td>{String(r["File No."] || "—")}</td>
                      <td>{String(r["Permit Type"] || "—")}</td>
                      <td>{String(r["Supported By"] || "—")}</td>
                      <td>{String(r["File Status"] || "—")}</td>
                      <td>{String(r["Total Hours"] || "—")}</td>
                      <td>{String(r["Scruitny Support Reason"] || "—")}</td>
                      <td>{String(r["Assigned to"] || "—")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      <AssistantPanel
        context={{
          dashboard_id: page,
          dashboard_name: page === "overview" ? "APDPMS Scrutiny Dashboard" : "Data Management",
          active_filters: {
            application,
            permit_type: permitType,
            file_status: fileStatus,
            support_reason: supportReason,
            supported_by: supportedBy,
            date_range: dateRange,
          },
          available_filters: {
            application: opts?.applications || ["All"],
            permit_type: opts?.permit_types || ["All"],
            file_status: opts?.file_statuses || ["All"],
            support_reason: opts?.support_reasons || ["All"],
            supported_by: opts?.supported_by || ["All"],
          },
          available_pages: ["overview", "data"],
          selected_chart: {
            title: overview?.issue_summary.monthly_chart.title || "Monthly File Volume",
            type: chartType,
          },
        }}
        onExecuteActions={executeActions}
        onDataMutated={() => void fetchOverview()}
      />
    </div>
  );
}
export default App;
