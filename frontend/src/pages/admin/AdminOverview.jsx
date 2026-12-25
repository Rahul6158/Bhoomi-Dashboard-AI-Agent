import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Ticket,
  CheckCircle2,
  Clock,
  Loader2,
  Timer,
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  LineChart,
  Line,
} from 'recharts';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { KpiCard } from '../../components/common/KpiCard';
import { DateRangeFilter } from '../../components/common/DateRangeFilter';
import { ChartCard } from '../../components/charts/ChartCard';
import { StatusBadge, SLABadge } from '../../components/common/StatusBadge';

const STATUS_COLORS = {
  Resolved: '#10b981',
  Pending: '#3b82f6',
  'In Progress': '#f59e0b',
  'On Hold': '#f97316',
};

export function AdminOverview() {
  const toast = useToast();
  const [dateRange, setDateRange] = useState({ startDate: '', endDate: '' });
  const [summary, setSummary] = useState(null);
  const [charts, setCharts] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sumRes, chartRes] = await Promise.all([
        api.getDashboardSummary(dateRange),
        api.getChartData(dateRange),
      ]);
      setSummary(sumRes);
      setCharts(chartRes);
    } catch (err) {
      toast.error(err.message || 'Failed to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [dateRange, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const kpis = summary?.kpis || {};
  const recent = summary?.recentSubmissions || [];
  const statusData = (charts?.statusDistribution || []).filter((d) => d.value > 0);
  const dailyData = charts?.dailyVolume || [];
  const monthlyData = charts?.monthlyTrends || [];

  return (
    <div className="space-y-6">
      {/* Header & Date Filter */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Executive Operations Overview</h2>
          <p className="text-xs text-slate-500">Real-time metrics synchronized from Scrutiny_Records</p>
        </div>
        <DateRangeFilter
          startDate={dateRange.startDate}
          endDate={dateRange.endDate}
          onChange={setDateRange}
          onReset={() => setDateRange({ startDate: '', endDate: '' })}
        />
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Total Tickets" value={kpis.totalTickets ?? 0} icon={Ticket} tone="blue" loading={loading} />
        <KpiCard
          title="Resolved Tickets"
          value={kpis.resolvedTickets ?? 0}
          subtitle={`${kpis.resolutionRate ?? 0}% resolution rate`}
          icon={CheckCircle2}
          tone="green"
          loading={loading}
        />
        <KpiCard title="Pending Tickets" value={kpis.pendingTickets ?? 0} icon={Clock} tone="orange" loading={loading} />
        <KpiCard title="In Progress Tickets" value={kpis.inProgressTickets ?? 0} icon={Loader2} tone="slate" loading={loading} />
        <KpiCard
          title="Avg Resolution Time"
          value={`${kpis.avgResolutionTime ?? 0} hrs`}
          subtitle="Completed activities"
          icon={Timer}
          tone="blue"
          loading={loading}
        />
        <KpiCard
          title="SLA Achievement %"
          value={`${kpis.slaAchievementPct ?? 0}%`}
          subtitle="Resolved within SLA"
          icon={ShieldCheck}
          tone="green"
          loading={loading}
        />
        <KpiCard
          title="SLA Breached Tickets"
          value={kpis.slaBreachedTickets ?? 0}
          subtitle="Exceeded threshold"
          icon={ShieldAlert}
          tone="red"
          loading={loading}
        />
        <KpiCard
          title="Total Resubmissions"
          value={kpis.totalResubmissions ?? 0}
          subtitle={`${kpis.resubmissionRate ?? 0}% of tickets`}
          icon={RefreshCw}
          tone="orange"
          loading={loading}
        />
      </div>

      {/* Overview Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <ChartCard
          title="Ticket Status Distribution"
          subtitle="Current breakdown by file status"
          loading={loading}
          isEmpty={statusData.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3}>
                {statusData.map((entry) => (
                  <Cell key={entry.name} fill={STATUS_COLORS[entry.name] || '#64748b'} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Daily Ticket Volume"
          subtitle="Tickets received vs resolved"
          loading={loading}
          isEmpty={dailyData.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dailyData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="received" name="Received" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="resolved" name="Resolved" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="SLA Achievement Trends"
          subtitle="Monthly SLA compliance %"
          loading={loading}
          isEmpty={monthlyData.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={monthlyData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
              <Tooltip />
              <Legend />
              <Line
                type="monotone"
                dataKey="slaAchievementPct"
                name="SLA Achievement %"
                stroke="#10b981"
                strokeWidth={2.5}
                dot={{ r: 4 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Recent Activity Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Recent Tickets</h3>
          <Link to="/admin/explorer" className="text-xs font-semibold text-blue-600 hover:underline">
            Open Ticket Explorer
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Record ID</th>
                <th className="px-4 py-3 font-semibold">Ticket No.</th>
                <th className="px-4 py-3 font-semibold">Supported By</th>
                <th className="px-4 py-3 font-semibold">Assigned To</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">SLA</th>
                <th className="px-4 py-3 font-semibold text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {recent.map((rec) => (
                <tr key={rec.recordId} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs">{rec.recordId}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{rec.ticketNo}</td>
                  <td className="px-4 py-3 text-slate-600">{rec.supportedBy}</td>
                  <td className="px-4 py-3 text-slate-600">{rec.assignedTo || '—'}</td>
                  <td className="px-4 py-3"><StatusBadge status={rec.fileStatus} /></td>
                  <td className="px-4 py-3">
                    <SLABadge sla={rec.sla} breached={rec.slaBreached} compliant={rec.slaCompliant} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link to={`/tickets/${encodeURIComponent(rec.recordId)}`} className="text-xs font-semibold text-blue-600 hover:underline">
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
