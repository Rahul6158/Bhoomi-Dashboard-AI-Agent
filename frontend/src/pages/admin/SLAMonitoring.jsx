import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ShieldAlert, Clock } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from 'recharts';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { DateRangeFilter } from '../../components/common/DateRangeFilter';
import { KpiCard } from '../../components/common/KpiCard';
import { ChartCard } from '../../components/charts/ChartCard';
import { StatusBadge, SLABadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';

export function SLAMonitoring() {
  const toast = useToast();
  const [dateRange, setDateRange] = useState({ startDate: '', endDate: '' });
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadSLA = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getSLAReport(dateRange);
      setReport(res);
    } catch (err) {
      toast.error(err.message || 'Failed to load SLA report.');
    } finally {
      setLoading(false);
    }
  }, [dateRange, toast]);

  useEffect(() => {
    loadSLA();
  }, [loadSLA]);

  const bands = report?.bandBreakdown || [];
  const breached = report?.breachedTickets || [];
  const aging = report?.pendingAgingTickets || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">SLA Monitoring & Aging</h2>
          <p className="text-xs text-slate-500">
            Unfinished tickets are tracked by Pending Aging and never counted as SLA successes.
          </p>
        </div>
        <DateRangeFilter
          startDate={dateRange.startDate}
          endDate={dateRange.endDate}
          onChange={setDateRange}
          onReset={() => setDateRange({ startDate: '', endDate: '' })}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          title="SLA Achievement %"
          value={`${report?.slaAchievementPct ?? 0}%`}
          subtitle={`${report?.compliantCount ?? 0} of ${report?.eligibleResolved ?? 0} resolved`}
          icon={ShieldCheck}
          tone="green"
          loading={loading}
        />
        <KpiCard
          title="SLA Breached Tickets"
          value={report?.breachedCount ?? 0}
          subtitle="Exceeded threshold (> 8 hrs)"
          icon={ShieldAlert}
          tone="red"
          loading={loading}
        />
        <KpiCard
          title="Unfinished Tickets Aging"
          value={aging.length}
          subtitle="Currently Pending / In Progress"
          icon={Clock}
          tone="orange"
          loading={loading}
        />
      </div>

      <ChartCard
        title="SLA Threshold Band Breakdown (Resolved Tickets)"
        loading={loading}
        isEmpty={bands.every((b) => b.count === 0)}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={bands}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Bar dataKey="count" name="Tickets" radius={[4, 4, 0, 0]}>
              {bands.map((b) => (
                <Cell key={b.label} fill={b.compliant ? '#10b981' : '#ef4444'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* Breached Tickets */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-red-700">SLA Breached Tickets ({breached.length})</h3>
        </div>
        {breached.length === 0 ? (
          <div className="p-6"><EmptyState title="No SLA breaches in this period" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Record ID</th>
                  <th className="px-4 py-3 font-semibold">Ticket No.</th>
                  <th className="px-4 py-3 font-semibold">Supported By</th>
                  <th className="px-4 py-3 font-semibold">Total Hours</th>
                  <th className="px-4 py-3 font-semibold">SLA</th>
                  <th className="px-4 py-3 font-semibold text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {breached.map((t) => (
                  <tr key={t.recordId} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs">{t.recordId}</td>
                    <td className="px-4 py-3 font-medium">{t.ticketNo}</td>
                    <td className="px-4 py-3">{t.supportedBy}</td>
                    <td className="px-4 py-3 font-semibold text-red-700 tabular-nums">{t.totalHours}h</td>
                    <td className="px-4 py-3"><SLABadge sla={t.sla} breached /></td>
                    <td className="px-4 py-3 text-right">
                      <Link to={`/tickets/${encodeURIComponent(t.recordId)}`} className="text-xs font-semibold text-blue-600 hover:underline">
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pending Aging */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Unfinished Tickets — Current Pending Aging</h3>
        </div>
        {aging.length === 0 ? (
          <div className="p-6"><EmptyState title="No unfinished tickets" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Record ID</th>
                  <th className="px-4 py-3 font-semibold">Ticket No.</th>
                  <th className="px-4 py-3 font-semibold">Supported By</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Start Date/Time</th>
                  <th className="px-4 py-3 font-semibold">Pending Aging</th>
                  <th className="px-4 py-3 font-semibold text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {aging.map((t) => (
                  <tr key={t.recordId} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs">{t.recordId}</td>
                    <td className="px-4 py-3 font-medium">{t.ticketNo}</td>
                    <td className="px-4 py-3">{t.supportedBy}</td>
                    <td className="px-4 py-3"><StatusBadge status={t.fileStatus} /></td>
                    <td className="px-4 py-3 text-slate-600">{t.startDate} {t.startTime}</td>
                    <td className="px-4 py-3 font-semibold text-amber-700 tabular-nums">
                      {t.pendingAgingHours !== null ? `${t.pendingAgingHours}h` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link to={`/tickets/${encodeURIComponent(t.recordId)}`} className="text-xs font-semibold text-blue-600 hover:underline">
                        View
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
