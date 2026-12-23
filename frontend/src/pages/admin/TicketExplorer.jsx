import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ArrowUpDown, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { StatusBadge, SLABadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';

const INITIAL_FILTERS = {
  query: '',
  startDate: '',
  endDate: '',
  permitType: '',
  application: '',
  proposalCategory: '',
  supportReason: '',
  fileStatus: '',
  sla: '',
  supportedBy: '',
  assignedTo: '',
};

export function TicketExplorer() {
  const { dropdowns } = useAuth();
  const toast = useToast();

  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [sortBy, setSortBy] = useState('startDate');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  const options = dropdowns?.options || {};
  const employees = dropdowns?.employees || [];
  const slaBands = dropdowns?.slaBands || [];

  const fetchResults = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.searchTicket({
        ...filters,
        sortBy,
        sortDir,
        page,
        pageSize: 20,
      });
      setData(res);
    } catch (err) {
      toast.error(err.message || 'Failed to search tickets.');
    } finally {
      setLoading(false);
    }
  }, [filters, sortBy, sortDir, page, toast]);

  useEffect(() => {
    fetchResults();
  }, [fetchResults]);

  const toggleSort = (col) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
    setPage(1);
  };

  const updateFilter = (key, val) => {
    setFilters((prev) => ({ ...prev, [key]: val }));
    setPage(1);
  };

  return (
    <div className="space-y-5">
      {/* Advanced Search & Filter Panel */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[260px]">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.query}
              onChange={(e) => updateFilter('query', e.target.value)}
              placeholder="Search by Ticket No., File No., Record ID, Employee Name, or Remarks..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <button
            type="button"
            onClick={() => { setFilters(INITIAL_FILTERS); setPage(1); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          <input
            type="date"
            value={filters.startDate}
            onChange={(e) => updateFilter('startDate', e.target.value)}
            title="Start Date From"
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-2"
          />
          <input
            type="date"
            value={filters.endDate}
            onChange={(e) => updateFilter('endDate', e.target.value)}
            title="Start Date To"
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-2"
          />
          <select
            value={filters.fileStatus}
            onChange={(e) => updateFilter('fileStatus', e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
          >
            <option value="">All Statuses</option>
            {(options['File Status'] || ['Pending', 'In Progress', 'Resolved', 'On Hold']).map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
          <select
            value={filters.permitType}
            onChange={(e) => updateFilter('permitType', e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
          >
            <option value="">All Permit Types</option>
            {(options['Permit Type'] || []).map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
          <select
            value={filters.application}
            onChange={(e) => updateFilter('application', e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
          >
            <option value="">All Applications</option>
            {(options['Application'] || []).map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
          <select
            value={filters.proposalCategory}
            onChange={(e) => updateFilter('proposalCategory', e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
          >
            <option value="">All Proposal Categories</option>
            {(options['Proposal Category'] || []).map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
          <select
            value={filters.supportReason}
            onChange={(e) => updateFilter('supportReason', e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
          >
            <option value="">All Support Reasons</option>
            {(options['Scrutiny Support Reason'] || []).map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
          <select
            value={filters.sla}
            onChange={(e) => updateFilter('sla', e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
          >
            <option value="">All SLA Categories</option>
            {slaBands.map((b) => (
              <option key={b.label} value={b.label}>{b.label}</option>
            ))}
          </select>
          <select
            value={filters.supportedBy}
            onChange={(e) => updateFilter('supportedBy', e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
          >
            <option value="">All Supported By</option>
            {employees.map((e) => (
              <option key={e.name} value={e.name}>{e.name}</option>
            ))}
          </select>
          <select
            value={filters.assignedTo}
            onChange={(e) => updateFilter('assignedTo', e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
          >
            <option value="">All Assigned To</option>
            {employees.map((e) => (
              <option key={e.name} value={e.name}>{e.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-10 bg-slate-100 rounded" />)}
          </div>
        ) : data.items.length === 0 ? (
          <div className="p-6"><EmptyState title="No matching tickets" /></div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    {[
                      ['recordId', 'Record ID'],
                      ['ticketNo', 'Ticket No.'],
                      ['fileNo', 'File No.'],
                      ['permitType', 'Permit Type'],
                      ['supportedBy', 'Supported By'],
                      ['assignedTo', 'Assigned To'],
                      ['fileStatus', 'Status'],
                      ['startDate', 'Start Date'],
                      ['totalHours', 'Hours'],
                    ].map(([key, label]) => (
                      <th key={key} className="px-4 py-3 font-semibold">
                        <button
                          type="button"
                          onClick={() => toggleSort(key)}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          {label}
                          <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                    ))}
                    <th className="px-4 py-3 font-semibold">SLA</th>
                    <th className="px-4 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.items.map((rec) => (
                    <tr key={rec.recordId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs">{rec.recordId}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{rec.ticketNo}</td>
                      <td className="px-4 py-3 text-slate-600">{rec.fileNo}</td>
                      <td className="px-4 py-3 text-slate-600">{rec.permitType}</td>
                      <td className="px-4 py-3 text-slate-600">{rec.supportedBy}</td>
                      <td className="px-4 py-3 text-slate-600">{rec.assignedTo || '—'}</td>
                      <td className="px-4 py-3"><StatusBadge status={rec.fileStatus} /></td>
                      <td className="px-4 py-3 text-slate-600">{rec.startDate}</td>
                      <td className="px-4 py-3 tabular-nums">
                        {rec.totalHours !== '' && rec.totalHours !== null ? `${rec.totalHours}h` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <SLABadge sla={rec.sla} breached={rec.slaBreached} compliant={rec.slaCompliant} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link to={`/tickets/${encodeURIComponent(rec.recordId)}`} className="text-xs font-semibold text-blue-600 hover:underline">
                          Details
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>
                Page <strong>{data.page}</strong> of <strong>{data.totalPages}</strong> ({data.total} records)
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
