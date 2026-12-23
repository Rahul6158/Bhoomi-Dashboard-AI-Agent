import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { StatusBadge, SLABadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';

export function MyTickets() {
  const { dropdowns } = useAuth();
  const toast = useToast();

  const [query, setQuery] = useState('');
  const [fileStatus, setFileStatus] = useState('');
  const [permitType, setPermitType] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  const options = dropdowns?.options || {};

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getMyRecords({
        query,
        fileStatus,
        permitType,
        page,
        pageSize: 15,
      });
      setData(res);
    } catch (err) {
      toast.error(err.message || 'Failed to load tickets.');
    } finally {
      setLoading(false);
    }
  }, [query, fileStatus, permitType, page, toast]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(1); }}
            placeholder="Search by Record ID, Ticket No., File No..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <select
          value={fileStatus}
          onChange={(e) => { setFileStatus(e.target.value); setPage(1); }}
          className="text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white"
        >
          <option value="">All Statuses</option>
          {(options['File Status'] || ['Pending', 'In Progress', 'Resolved', 'On Hold']).map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>

        <select
          value={permitType}
          onChange={(e) => { setPermitType(e.target.value); setPage(1); }}
          className="text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white"
        >
          <option value="">All Permit Types</option>
          {(options['Permit Type'] || []).map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded" />
            ))}
          </div>
        ) : data.items.length === 0 ? (
          <div className="p-6">
            <EmptyState title="No tickets match your filters" />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Record ID</th>
                    <th className="px-4 py-3 font-semibold">Ticket No.</th>
                    <th className="px-4 py-3 font-semibold">File No.</th>
                    <th className="px-4 py-3 font-semibold">Permit Type</th>
                    <th className="px-4 py-3 font-semibold">Assigned To</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Start Date</th>
                    <th className="px-4 py-3 font-semibold">Total Hours</th>
                    <th className="px-4 py-3 font-semibold">SLA</th>
                    <th className="px-4 py-3 font-semibold text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.items.map((rec) => (
                    <tr key={rec.recordId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">{rec.recordId}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{rec.ticketNo}</td>
                      <td className="px-4 py-3 text-slate-600">{rec.fileNo}</td>
                      <td className="px-4 py-3 text-slate-600">{rec.permitType}</td>
                      <td className="px-4 py-3 text-slate-600">{rec.assignedTo || '—'}</td>
                      <td className="px-4 py-3"><StatusBadge status={rec.fileStatus} /></td>
                      <td className="px-4 py-3 text-slate-600">{rec.startDate}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-700">
                        {rec.totalHours !== '' && rec.totalHours !== null ? `${rec.totalHours}h` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <SLABadge sla={rec.sla} breached={rec.slaBreached} compliant={rec.slaCompliant} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/tickets/${encodeURIComponent(rec.recordId)}`}
                          className="text-xs font-semibold text-blue-600 hover:underline"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>
                Showing page <strong>{data.page}</strong> of <strong>{data.totalPages}</strong> ({data.total} total)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={page >= data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
