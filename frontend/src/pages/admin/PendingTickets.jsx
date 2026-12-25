import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';
import { formatDurationHours } from '../../utils/slaPreview';

export function PendingTickets() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.getSLAReport({});
        if (active) setItems(res.pendingAgingTickets || []);
      } catch (err) {
        if (active) toast.error(err.message || 'Failed to load pending tickets.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [toast]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Pending & Active Tickets</h2>
        <p className="text-xs text-slate-500">All unfinished scrutiny tickets ordered by highest aging duration.</p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-10 bg-slate-100 rounded" />)}
          </div>
        ) : items.length === 0 ? (
          <div className="p-6"><EmptyState title="All tickets are resolved" description="There are currently no pending or in-progress tickets." /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Record ID</th>
                  <th className="px-4 py-3 font-semibold">Ticket No.</th>
                  <th className="px-4 py-3 font-semibold">File No.</th>
                  <th className="px-4 py-3 font-semibold">Supported By</th>
                  <th className="px-4 py-3 font-semibold">Assigned To</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Started</th>
                  <th className="px-4 py-3 font-semibold">Aging</th>
                  <th className="px-4 py-3 font-semibold text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((t) => (
                  <tr key={t.recordId} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs">{t.recordId}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{t.ticketNo}</td>
                    <td className="px-4 py-3 text-slate-600">{t.fileNo}</td>
                    <td className="px-4 py-3 text-slate-600">{t.supportedBy}</td>
                    <td className="px-4 py-3 text-slate-600">{t.assignedTo || '—'}</td>
                    <td className="px-4 py-3"><StatusBadge status={t.fileStatus} /></td>
                    <td className="px-4 py-3 text-slate-600">{t.startDate} {t.startTime}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {t.pendingAgingHours !== null && t.pendingAgingHours !== undefined ? (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border tabular-nums ${
                            Number(t.pendingAgingHours) < 24
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : Number(t.pendingAgingHours) > 48
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {formatDurationHours(t.pendingAgingHours)}
                        </span>
                      ) : (
                        '—'
                      )}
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
