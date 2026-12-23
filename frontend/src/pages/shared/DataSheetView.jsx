import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Download, ChevronLeft, ChevronRight, FileSpreadsheet, Sparkles, ChevronDown, FileText, RotateCcw } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { StatusBadge, SLABadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';
import { exportToCSV, exportToExcel } from '../../utils/exportUtils';

function getActiveHighlightId() {
  try {
    const raw = sessionStorage.getItem('scrutiny_new_highlight');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.expiresAt > Date.now()) {
      return parsed.recordId;
    }
    sessionStorage.removeItem('scrutiny_new_highlight');
  } catch {
    // ignore
  }
  return null;
}

export function DataSheetView() {
  const { dropdowns } = useAuth();
  const toast = useToast();

  const [query, setQuery] = useState('');
  const [fileStatus, setFileStatus] = useState('');
  const [permitType, setPermitType] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [data, setData] = useState({ items: [], total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const downloadMenuRef = useRef(null);
  const [highlightId, setHighlightId] = useState(getActiveHighlightId);

  const options = dropdowns?.options || {};

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(e.target)) {
        setDownloadMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!highlightId) return;
    const raw = sessionStorage.getItem('scrutiny_new_highlight');
    let remaining = 20000;
    try {
      const parsed = JSON.parse(raw);
      remaining = Math.max(0, (parsed?.expiresAt || 0) - Date.now());
    } catch {
      // ignore
    }
    const timer = setTimeout(() => {
      setHighlightId(null);
      sessionStorage.removeItem('scrutiny_new_highlight');
    }, remaining);
    return () => clearTimeout(timer);
  }, [highlightId]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.searchTicket({
        query,
        fileStatus,
        permitType,
        startDate,
        endDate,
        sortBy: 'startDate',
        sortDir: 'desc',
        page,
        pageSize,
      });
      setData(res);
    } catch (err) {
      toast.error(err.message || 'Failed to load data sheet.');
    } finally {
      setLoading(false);
    }
  }, [query, fileStatus, permitType, startDate, endDate, page, pageSize, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleDownload = async (format) => {
    setDownloadMenuOpen(false);
    setExporting(true);
    try {
      const res = await api.exportReport({ query, fileStatus, permitType, startDate, endDate });
      const rows = (res.records || []).map((r, idx) => ({
        'S.No.': r.sNo || idx + 1,
        'File No.': r.fileNo,
        'File Sent to Scrutiny Date': r.fileSentDate,
        'File Assigned to Scrutiny Console': r.fileAssignedConsole,
        'Start Date': r.startDate,
        'Start Time': r.startTime,
        'Ticket No./Tracker No.': r.ticketNo,
        'Permit Type': r.permitType,
        'Application': r.application,
        'Proposal Category': r.proposalCategory,
        'Scrutiny Support Reason': r.supportReason,
        'Supported By': r.supportedBy,
        'File Status': r.fileStatus,
        'End Date': r.endDate,
        'End Time': r.endTime,
        'Total Hours': r.totalHours,
        'Remarks': r.remarks,
        'Time Taken (SLA)': r.sla,
        'File Resubmission Count': r.resubmissionCount,
        'Assigned To': r.assignedTo,
      }));
      const baseName = `APDPMS-Scrutiny-Log-${new Date().toISOString().slice(0, 10)}`;
      if (format === 'csv') {
        exportToCSV(rows, `${baseName}.csv`);
        toast.success(`Downloaded CSV with ${rows.length} records.`);
      } else {
        exportToExcel(rows, 'APDPMS', `${baseName}.xlsx`);
        toast.success(`Downloaded Excel with ${rows.length} records.`);
      }
    } catch (err) {
      toast.error(err.message || 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#141414] flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-[#141414]" />
            Source Data
          </h2>
          <p className="text-xs text-[#57534E] mt-0.5">
            All {data.total.toLocaleString()} records. Newly added entries appear at the top row with a green highlight.
          </p>
        </div>

        <div className="relative" ref={downloadMenuRef}>
          <button
            type="button"
            onClick={() => setDownloadMenuOpen((o) => !o)}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shadow-xs disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {exporting ? 'Preparing...' : 'Download'}
            <ChevronDown className="h-3.5 w-3.5" />
          </button>

          {downloadMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-white border border-slate-200 shadow-lg py-1 z-20">
              <button
                type="button"
                onClick={() => handleDownload('xlsx')}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                Download Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => handleDownload('csv')}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
              >
                <FileText className="h-4 w-4 text-blue-600" />
                Download CSV (.csv)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-end gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Search</label>
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(1); }}
              placeholder="Search by File No., Ticket No., Employee, Remarks..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="w-full sm:w-auto">
          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Start Date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
            className="w-full sm:w-auto text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white"
          />
        </div>

        <div className="w-full sm:w-auto">
          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">End Date</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
            className="w-full sm:w-auto text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white"
          />
        </div>

        <div className="w-full sm:w-auto">
          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Status</label>
          <select
            value={fileStatus}
            onChange={(e) => { setFileStatus(e.target.value); setPage(1); }}
            className="w-full sm:w-auto text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white"
          >
            <option value="">All Statuses</option>
            {(options['File Status'] || ['Pending', 'In Progress', 'Resolved']).map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>

        <div className="w-full sm:w-auto">
          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Permit Type</label>
          <select
            value={permitType}
            onChange={(e) => { setPermitType(e.target.value); setPage(1); }}
            className="w-full sm:w-auto text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white"
          >
            <option value="">All Permit Types</option>
            {(options['Permit Type'] || []).map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>

        {(query || fileStatus || permitType || startDate || endDate) && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFileStatus('');
              setPermitType('');
              setStartDate('');
              setEndDate('');
              setPage(1);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        )}
      </div>

      {/* Proper Full-Column Data Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => <div key={i} className="h-9 bg-slate-100 rounded" />)}
          </div>
        ) : data.items.length === 0 ? (
          <div className="p-6"><EmptyState title="No matching records found" /></div>
        ) : (
          <>
            <div className="overflow-auto max-h-[70vh]">
              <table className="w-max min-w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-[11px] uppercase tracking-wider text-slate-600 border-b border-slate-300 sticky top-0 z-20">
                  <tr>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap sm:sticky sm:left-0 sm:z-30 bg-slate-100 w-16">S.No.</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap sm:sticky sm:left-16 sm:z-30 bg-slate-100 sm:shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">File No.</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">File Sent to Scrutiny Date</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">File Assigned to Scrutiny Console</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">Start Date</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">Start Time</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">Ticket No./Tracker No.</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">Permit Type</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">Application</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">Proposal Category</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">Scrutiny Support Reason</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">Supported By</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">File Status</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">End Date</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">End Time</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap text-right">Total Hours</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">Remarks</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">Time Taken (SLA)</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap text-right">Resubmission Count</th>
                    <th className="px-3 py-3 font-semibold border-r border-slate-200 whitespace-nowrap">Assigned To</th>
                    <th className="px-3 py-3 font-semibold text-right whitespace-nowrap sm:sticky sm:right-0 sm:z-30 bg-slate-100 sm:shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.08)]">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.items.map((rec, idx) => {
                    const isNew = highlightId && rec.recordId === highlightId;
                    const rowBg = isNew
                      ? 'bg-emerald-100 hover:bg-emerald-100'
                      : idx % 2 === 1
                        ? 'bg-slate-50/60 hover:bg-blue-50/50'
                        : 'bg-white hover:bg-blue-50/50';
                    const stickyBg = isNew
                      ? 'bg-emerald-100'
                      : idx % 2 === 1
                        ? 'bg-slate-50'
                        : 'bg-white';

                    return (
                      <tr
                        key={rec.recordId}
                        className={`transition-colors ${rowBg} ${isNew ? 'border-l-4 border-l-emerald-600' : ''}`}
                      >
                        <td className={`px-3 py-2.5 tabular-nums text-slate-500 border-r border-slate-200 whitespace-nowrap sm:sticky sm:left-0 sm:z-10 ${stickyBg}`}>
                          {rec.sNo || ((data.page - 1) * pageSize + idx + 1)}
                        </td>
                        <td className={`px-3 py-2.5 font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap sm:sticky sm:left-16 sm:z-10 sm:shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)] ${stickyBg}`}>
                          <div className="flex items-center gap-2">
                            <span>{rec.fileNo || '—'}</span>
                            {isNew && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">
                                <Sparkles className="h-2.5 w-2.5" /> NEW
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 border-r border-slate-200 whitespace-nowrap tabular-nums">{rec.fileSentDate || '—'}</td>
                        <td className="px-3 py-2.5 text-slate-600 border-r border-slate-200 whitespace-nowrap tabular-nums">{rec.fileAssignedConsole || '—'}</td>
                        <td className="px-3 py-2.5 text-slate-700 border-r border-slate-200 whitespace-nowrap tabular-nums">{rec.startDate || '—'}</td>
                        <td className="px-3 py-2.5 text-slate-600 border-r border-slate-200 whitespace-nowrap tabular-nums">{rec.startTime || '—'}</td>
                        <td className="px-3 py-2.5 text-slate-600 border-r border-slate-200 whitespace-nowrap">{rec.ticketNo || '—'}</td>
                        <td className="px-3 py-2.5 text-slate-700 font-medium border-r border-slate-200 whitespace-nowrap">{rec.permitType || '—'}</td>
                        <td className="px-3 py-2.5 text-slate-600 border-r border-slate-200 whitespace-nowrap">{rec.application || '—'}</td>
                        <td className="px-3 py-2.5 text-slate-600 border-r border-slate-200 max-w-[220px] truncate" title={rec.proposalCategory}>
                          {rec.proposalCategory || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 border-r border-slate-200 max-w-[220px] truncate" title={rec.supportReason}>
                          {rec.supportReason || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-800 font-medium border-r border-slate-200 whitespace-nowrap">{rec.supportedBy || '—'}</td>
                        <td className="px-3 py-2.5 border-r border-slate-200 whitespace-nowrap"><StatusBadge status={rec.fileStatus} activityType={rec.activityType} /></td>
                        <td className="px-3 py-2.5 text-slate-600 border-r border-slate-200 whitespace-nowrap tabular-nums">{rec.endDate || '—'}</td>
                        <td className="px-3 py-2.5 text-slate-600 border-r border-slate-200 whitespace-nowrap tabular-nums">{rec.endTime || '—'}</td>
                        <td className="px-3 py-2.5 tabular-nums text-slate-700 font-medium border-r border-slate-200 whitespace-nowrap text-right">
                          {rec.totalHours !== '' && rec.totalHours !== null && rec.totalHours !== undefined
                            ? (typeof rec.totalHours === 'number' ? `${rec.totalHours}h` : rec.totalHours)
                            : (rec.rawTotalHours || '—')}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 border-r border-slate-200 max-w-[240px] truncate" title={rec.remarks}>
                          {rec.remarks || '—'}
                        </td>
                        <td className="px-3 py-2.5 border-r border-slate-200 whitespace-nowrap">
                          <SLABadge sla={rec.sla} breached={rec.slaBreached} compliant={rec.slaCompliant} />
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-slate-700 border-r border-slate-200 whitespace-nowrap text-right">
                          {rec.resubmissionCount ?? 0}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 border-r border-slate-200 whitespace-nowrap">{rec.assignedTo || '—'}</td>
                        <td className={`px-3 py-2.5 text-right whitespace-nowrap sm:sticky sm:right-0 sm:z-10 sm:shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.06)] ${stickyBg}`}>
                          <Link
                            to={`/tickets/${encodeURIComponent(rec.recordId)}`}
                            className="text-xs font-semibold text-blue-600 hover:underline"
                          >
                            View
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 bg-slate-50/50">
              <div className="flex items-center gap-3">
                <span>
                  Page <strong>{data.page}</strong> of <strong>{data.totalPages}</strong> ({data.total.toLocaleString()} records)
                </span>
                <div className="flex items-center gap-1.5">
                  <label htmlFor="page-size-select" className="text-slate-500">Rows:</label>
                  <select
                    id="page-size-select"
                    value={pageSize}
                    onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                    className="border border-slate-300 rounded px-2 py-1 bg-white text-xs font-medium text-slate-700"
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={250}>250</option>
                    <option value={10000}>All ({data.total.toLocaleString()})</option>
                  </select>
                </div>
              </div>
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
