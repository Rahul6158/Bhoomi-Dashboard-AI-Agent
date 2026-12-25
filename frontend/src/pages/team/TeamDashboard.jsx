import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Ticket,
  CheckCircle2,
  Clock,
  Loader2,
  Timer,
  FilePlus2,
  FileEdit,
  ArrowRight,
} from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { KpiCard } from '../../components/common/KpiCard';
import { StatusBadge, SLABadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';

export function TeamDashboard() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.getDashboardSummary({});
        if (active) setData(res);
      } catch (err) {
        if (active) toast.error(err.message || 'Failed to load team dashboard.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [toast]);

  const kpis = data?.kpis || {};
  const recent = data?.recentSubmissions || [];

  return (
    <div className="space-y-6">
      {/* Quick Actions Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Scrutiny Team Workspace</h2>
          <p className="text-sm text-slate-500">
            Track your assigned and supported scrutiny tickets, log new entries, or update active files.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/team/update"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileEdit className="h-4 w-4" />
            Update Ticket
          </Link>
          <Link
            to="/team/new"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-sm font-medium text-white hover:bg-blue-700 shadow-xs"
          >
            <FilePlus2 className="h-4 w-4" />
            New Support Entry
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <KpiCard
          title="My Total Tickets"
          value={kpis.totalTickets ?? 0}
          icon={Ticket}
          tone="blue"
          loading={loading}
        />
        <KpiCard
          title="My Resolved"
          value={kpis.resolvedTickets ?? 0}
          subtitle={`${kpis.resolutionRate ?? 0}% resolution rate`}
          icon={CheckCircle2}
          tone="green"
          loading={loading}
        />
        <KpiCard
          title="My Pending"
          value={kpis.pendingTickets ?? 0}
          icon={Clock}
          tone="orange"
          loading={loading}
        />
        <KpiCard
          title="My In Progress"
          value={kpis.inProgressTickets ?? 0}
          icon={Loader2}
          tone="slate"
          loading={loading}
        />
        <KpiCard
          title="Avg Resolution Time"
          value={`${kpis.avgResolutionTime ?? 0} hrs`}
          subtitle="Completed activities"
          icon={Timer}
          tone="blue"
          loading={loading}
        />
      </div>

      {/* Recent Submissions */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Recent Submissions</h3>
          <Link
            to="/team/my-tickets"
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
          >
            View all my tickets
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded" />
            ))}
          </div>
        ) : recent.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No recent submissions"
              description="Submit your first scrutiny support ticket to see it here."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Record ID</th>
                  <th className="px-4 py-3 font-semibold">Ticket No.</th>
                  <th className="px-4 py-3 font-semibold">File No.</th>
                  <th className="px-4 py-3 font-semibold">Permit Type</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Start Date</th>
                  <th className="px-4 py-3 font-semibold">SLA</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {recent.map((rec) => (
                  <tr key={rec.recordId} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{rec.recordId}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{rec.ticketNo}</td>
                    <td className="px-4 py-3 text-slate-600">{rec.fileNo}</td>
                    <td className="px-4 py-3 text-slate-600">{rec.permitType}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={rec.fileStatus} />
                    </td>
                    <td className="px-4 py-3 text-slate-600">{rec.startDate}</td>
                    <td className="px-4 py-3">
                      <SLABadge sla={rec.sla} breached={rec.slaBreached} compliant={rec.slaCompliant} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/tickets/${encodeURIComponent(rec.recordId)}`}
                        className="text-xs font-medium text-blue-600 hover:underline"
                      >
                        Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
