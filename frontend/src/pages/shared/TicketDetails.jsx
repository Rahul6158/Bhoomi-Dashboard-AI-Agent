import { Fragment, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown, Eye, GitBranch, History, Loader2, Pencil, Save, X } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { StatusBadge, SLABadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';
import { computeSLAPreview, formatDurationHours } from '../../utils/slaPreview';

export function TicketDetails() {
  const { recordId } = useParams();
  const navigate = useNavigate();
  const { dropdowns } = useAuth();
  const toast = useToast();

  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(null);
  const [expandedRelatedIds, setExpandedRelatedIds] = useState({});

  const options = dropdowns?.options || {};
  const employees = dropdowns?.employees || [];

  const loadDetails = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getTicketDetails(decodeURIComponent(recordId));
      setDetails(res);
      setForm(res.record);
    } catch (err) {
      toast.error(err.message || 'Failed to load file details.');
    } finally {
      setLoading(false);
    }
  }, [recordId, toast]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      await api.updateRecord({
        ...form,
        directEdit: true,
        modificationReason: 'Edited from File Details view',
      });
      toast.success(`Updated file ${form.fileNo} in data sheet.`);
      setEditing(false);
      await loadDetails();
    } catch (err) {
      toast.error(err.message || 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="w-full max-w-5xl mx-auto bg-white rounded-2xl border border-[#DFD6C5] p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex items-center gap-3 text-slate-700">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600 shrink-0" />
          <div>
            <div className="text-sm font-semibold text-[#141414]">Loading application details...</div>
            <div className="text-xs text-[#57534E]">Fetching record timeline, SLA metrics, and audit history</div>
          </div>
        </div>
        <div className="animate-pulse space-y-4">
          <div className="h-6 bg-slate-200 rounded-lg w-1/3" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-16 bg-slate-100 rounded-xl border border-slate-200/60" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!details?.record) {
    return (
      <div className="w-full max-w-5xl mx-auto">
        <EmptyState title="File record not found" description="The requested file record does not exist." />
      </div>
    );
  }

  const { record: r, relatedActivities = [], auditLogs = [] } = details;

  const formatDurationDaysHours = (hrsVal) => {
    if (hrsVal === '' || hrsVal === null || hrsVal === undefined || Number.isNaN(Number(hrsVal))) return '—';
    return formatDurationHours(Number(hrsVal));
  };

  const formatTime12h = (timeStr) => {
    if (!timeStr) return '—';
    const [hRaw, mRaw] = String(timeStr).split(':');
    const h = Number(hRaw);
    const m = Number(mRaw);
    if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
    const period = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
  };

  const toneForCompliant = (compliant) =>
    compliant === false
      ? 'border-red-200 bg-red-50/60 text-red-700'
      : compliant === true
        ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800'
        : 'border-amber-200 bg-amber-50/50 text-amber-800';

  const buildRecordViewData = (rec) => {
    const sla = computeSLAPreview(
      rec.startDate,
      rec.startTime,
      rec.endDate,
      rec.endTime,
      rec.fileStatus,
      dropdowns?.slaBands || [],
      rec.fileSentDate
    );
    const sHours =
      rec.sentToEndHours !== '' && rec.sentToEndHours !== null && rec.sentToEndHours !== undefined
        ? Number(rec.sentToEndHours)
        : sla.scrutinySla?.hours ?? null;
    const rHours =
      rec.supportHours !== '' && rec.supportHours !== null && rec.supportHours !== undefined
        ? Number(rec.supportHours)
        : sla.resolutionSla?.hours ?? null;
    const sLabel = sla.scrutinySla?.slaLabel || rec.sla || '—';
    const rLabel = sla.resolutionSla?.slaLabel || rec.sla || '—';
    const sCompliant =
      sla.scrutinySla?.compliant !== null && sla.scrutinySla?.compliant !== undefined
        ? sla.scrutinySla.compliant
        : sHours !== null
          ? sHours <= 8
          : rec.slaCompliant;
    const rCompliant =
      sla.resolutionSla?.compliant !== null && sla.resolutionSla?.compliant !== undefined
        ? sla.resolutionSla.compliant
        : rHours !== null
          ? rHours <= 8
          : rec.slaCompliant;

    const cards = [
      {
        label: 'File Number',
        value: rec.fileNo || '—',
        cls: 'border-blue-200 bg-blue-50/50 text-blue-900',
      },
      {
        label: 'Support Reason (Issue)',
        value: rec.supportReason || '—',
        cls: 'border-indigo-200 bg-indigo-50/50 text-indigo-950',
      },
      {
        label: 'Handled By',
        value: rec.supportedBy || '—',
        cls: 'border-slate-300 bg-slate-50 text-slate-900',
      },
      {
        label: 'Total Scrutiny SLA',
        value: formatDurationDaysHours(sHours),
        sub: sLabel,
        cls: toneForCompliant(sCompliant),
      },
      {
        label: 'Actual Scrutiny SLA',
        value: formatDurationDaysHours(rHours),
        sub: rLabel,
        cls: toneForCompliant(rCompliant),
      },
    ];

    const recordFields = [
      ['Permit Type', rec.permitType || '—'],
      ['Proposal Category', rec.proposalCategory || '—'],
      ['Application', rec.application || '—'],
      ['File Status', rec.fileStatus || '—'],
      ['File Sent to Scrutiny Date', rec.fileSentDate || '—'],
      ['File Assigned to Console', rec.fileAssignedConsole || '—'],
      ['Start Date', rec.startDate || '—'],
      ['Start Time', formatTime12h(rec.startTime)],
      ['End Date', rec.endDate || '—'],
      ['End Time', formatTime12h(rec.endTime)],
      ['Total Scrutiny SLA (Sent → End)', `${formatDurationDaysHours(sHours)} · ${sLabel}`],
      ['Actual Scrutiny SLA (Start → End)', `${formatDurationDaysHours(rHours)} · ${rLabel}`],
      ['Resubmission Count', String(rec.resubmissionCount ?? 0)],
      ['Assigned To', rec.assignedTo || '—'],
      ['Activity Type', rec.activityType || 'Initial'],
      ['Parent Record ID', rec.parentRecordId || '—'],
    ];

    return { cards, recordFields, sHours, rHours };
  };

  const { cards: highlightCards, recordFields: fields } = buildRecordViewData(r);

  return (
    <div className="w-full max-w-[1440px] mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
        <div className="flex items-center gap-2">
          <StatusBadge status={r.fileStatus} />
          <SLABadge sla={r.sla} breached={r.slaBreached} compliant={r.slaCompliant} />
        </div>
      </div>

      {/* Main File Details Card */}
      <div className="bg-white rounded-xl border border-[#E7E0D3] p-5 shadow-xs">
        <div className="border-b border-slate-200 pb-3 mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="shrink-0">
            <h2 className="text-lg font-bold tracking-tight text-slate-900">File No: {r.fileNo}</h2>
            <p className="text-xs text-slate-500 font-mono">
              Ticket No: {r.ticketNo || '—'} · Record ID: {r.recordId}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 flex-1 min-w-0">
            <div className="max-w-md rounded-lg bg-amber-50 border border-amber-300 px-3.5 py-1.5 shadow-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 mr-1.5">
                Remarks:
              </span>
              <span className="text-xs font-semibold text-amber-950 break-words">
                {r.remarks || ''}
              </span>
            </div>
            {r.pendingAgingHours !== null && r.pendingAgingHours !== undefined && (
              <span className="text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1 rounded-full shrink-0 whitespace-nowrap">
                Pending Aging: {formatDurationHours(r.pendingAgingHours)}
              </span>
            )}
            {!editing ? (
              <button
                type="button"
                onClick={() => { setForm(r); setEditing(true); }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-xs shrink-0"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
            )}
          </div>
        </div>

        {editing && form ? (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">File No.</label>
                <input
                  type="text"
                  value={form.fileNo}
                  onChange={(e) => setForm({ ...form, fileNo: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ticket / Tracker No.</label>
                <input
                  type="text"
                  value={form.ticketNo || ''}
                  onChange={(e) => setForm({ ...form, ticketNo: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Permit Type</label>
                <select
                  value={form.permitType}
                  onChange={(e) => setForm({ ...form, permitType: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {(options['Permit Type'] || []).map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">File Status</label>
                <select
                  value={form.fileStatus}
                  onChange={(e) => setForm({ ...form, fileStatus: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {(options['File Status'] || ['Pending', 'In Progress', 'Resolved']).map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Supported By</label>
                <select
                  value={form.supportedBy}
                  onChange={(e) => setForm({ ...form, supportedBy: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {employees.map((e) => <option key={e.name} value={e.name}>{e.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned To</label>
                <select
                  value={form.assignedTo || ''}
                  onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Unassigned</option>
                  {employees.map((e) => <option key={e.name} value={e.name}>{e.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Support Reason</label>
                <select
                  value={form.supportReason || ''}
                  onChange={(e) => setForm({ ...form, supportReason: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Select Reason</option>
                  {(options['Scrutiny Support Reason'] || []).map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date</label>
                <input
                  type="date"
                  value={form.startDate || ''}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time</label>
                <input
                  type="time"
                  value={form.startTime || ''}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">End Date</label>
                <input
                  type="date"
                  value={form.endDate || ''}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">End Time</label>
                <input
                  type="time"
                  value={form.endTime || ''}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Resubmission Count</label>
                <input
                  type="number"
                  min="0"
                  value={form.resubmissionCount ?? 0}
                  onChange={(e) => setForm({ ...form, resubmissionCount: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Remarks</label>
                <textarea
                  rows={3}
                  value={form.remarks || ''}
                  onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 shadow-xs disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Updating...' : 'Save Changes'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {highlightCards.map((hc) => (
                <div key={hc.label} className={`rounded-xl border px-4 py-3 ${hc.cls}`}>
                  <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">
                    {hc.label}
                  </div>
                  <div className="text-sm font-bold mt-1 break-words">{hc.value}</div>
                  {hc.sub && <div className="text-[11px] font-semibold mt-0.5 opacity-85">{hc.sub}</div>}
                </div>
              ))}
            </div>
            <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {fields.map(([label, val]) => (
              <div key={label} className="rounded-lg border border-slate-100 bg-slate-50/60 px-3.5 py-2">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</dt>
                <dd className="mt-0.5 text-sm font-semibold text-slate-900 break-words">{val}</dd>
              </div>
            ))}
          </dl>
          </div>
        )}
      </div>

      {/* Related Files & Audit Logs */}
      {!editing && (
        <div className="space-y-4">
          {/* Related Files Table */}
          <div className="bg-white rounded-xl border border-[#E7E0D3] shadow-xs overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-blue-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Related Files ({relatedActivities.length})
              </h3>
            </div>
            {relatedActivities.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">No linked records found for this file.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Record ID</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Activity</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Date</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Time</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Handled By</th>
                      <th className="px-3 py-2 font-semibold">Support Reason</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Status</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Total Scrutiny SLA</th>
                      <th className="px-3 py-2 font-semibold whitespace-nowrap">Actual Scrutiny SLA</th>
                      <th className="px-3 py-2 font-semibold">Remarks</th>
                      <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {relatedActivities.map((act) => {
                      const { cards: actCards, recordFields: actFields, sHours: actScrutinyHrs, rHours: actResolutionHrs } =
                        buildRecordViewData(act);
                      const timeRange =
                        act.startTime || act.endTime
                          ? `${formatTime12h(act.startTime)} – ${formatTime12h(act.endTime)}`
                          : '—';
                      const isExpanded = Boolean(expandedRelatedIds[act.recordId]);
                      const toggleRelated = () =>
                        setExpandedRelatedIds((prev) => ({
                          ...prev,
                          [act.recordId]: !prev[act.recordId],
                        }));
                      return (
                        <Fragment key={act.recordId}>
                          <tr
                            onClick={toggleRelated}
                            className={`cursor-pointer transition-colors ${isExpanded ? 'bg-blue-50/70' : 'hover:bg-[#FAF7F2]'}`}
                          >
                            <td className="px-3 py-2 font-mono text-[11px] font-semibold text-blue-700 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform ${isExpanded ? '' : '-rotate-90'}`} />
                                {act.recordId}
                              </span>
                            </td>
                            <td className="px-3 py-2 font-medium text-slate-800 whitespace-nowrap">{act.activityType || 'Initial'}</td>
                            <td className="px-3 py-2 text-slate-600 whitespace-nowrap tabular-nums">{act.startDate || '—'}</td>
                            <td className="px-3 py-2 text-slate-600 whitespace-nowrap tabular-nums">{timeRange}</td>
                            <td className="px-3 py-2 font-medium text-slate-800 whitespace-nowrap">{act.supportedBy || '—'}</td>
                            <td className="px-3 py-2 text-slate-700 max-w-[200px] truncate" title={act.supportReason || '—'}>
                              {act.supportReason || '—'}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap"><StatusBadge status={act.fileStatus} /></td>
                            <td className="px-3 py-2 whitespace-nowrap text-slate-700 font-medium">
                              {formatDurationDaysHours(actScrutinyHrs)}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap text-slate-700 font-medium">
                              {formatDurationDaysHours(actResolutionHrs)}
                            </td>
                            <td className="px-3 py-2 text-slate-600 max-w-[220px] truncate" title={act.remarks || ''}>
                              {act.remarks || ''}
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleRelated();
                                }}
                                title={isExpanded ? 'Hide details' : 'View details'}
                                aria-label={isExpanded ? 'Hide details' : 'View details'}
                                className={`inline-flex items-center justify-center h-7 w-7 rounded-lg transition-colors cursor-pointer ${
                                  isExpanded
                                    ? 'bg-blue-600 text-white'
                                    : 'text-blue-600 hover:bg-blue-50 hover:text-blue-700'
                                }`}
                              >
                                <Eye className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr className="bg-blue-50/40">
                              <td colSpan={11} className="p-4">
                                <div className="bg-white rounded-xl border border-[#E7E0D3] p-5 shadow-xs space-y-4">
                                  <div className="border-b border-slate-200 pb-3 flex flex-wrap items-center justify-between gap-3">
                                    <div className="shrink-0">
                                      <h4 className="text-base font-bold tracking-tight text-slate-900">
                                        File No: {act.fileNo || r.fileNo}
                                      </h4>
                                      <p className="text-xs text-slate-500 font-mono">
                                        Ticket No: {act.ticketNo || '—'} · Record ID: {act.recordId}
                                      </p>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-end gap-2">
                                      <div className="max-w-md rounded-lg bg-amber-50 border border-amber-300 px-3.5 py-1.5 shadow-xs">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 mr-1.5">
                                          Remarks:
                                        </span>
                                        <span className="text-xs font-semibold text-amber-950 break-words">
                                          {act.remarks || ''}
                                        </span>
                                      </div>
                                      <Link
                                        to={`/tickets/${encodeURIComponent(act.recordId)}`}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-xs shrink-0"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                        Edit
                                      </Link>
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                                    {actCards.map((hc) => (
                                      <div key={hc.label} className={`rounded-xl border px-4 py-3 ${hc.cls}`}>
                                        <div className="text-[11px] font-bold uppercase tracking-wider opacity-75">
                                          {hc.label}
                                        </div>
                                        <div className="text-sm font-bold mt-1 break-words">{hc.value}</div>
                                        {hc.sub && <div className="text-[11px] font-semibold mt-0.5 opacity-85">{hc.sub}</div>}
                                      </div>
                                    ))}
                                  </div>
                                  <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                                    {actFields.map(([lbl, val]) => (
                                      <div key={lbl} className="rounded-lg border border-slate-100 bg-slate-50/60 px-3.5 py-2">
                                        <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{lbl}</dt>
                                        <dd className="mt-0.5 text-sm font-semibold text-slate-900 break-words">{val}</dd>
                                      </div>
                                    ))}
                                  </dl>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Audit Log History */}
          <div className="bg-white rounded-xl border border-[#E7E0D3] shadow-xs overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
              <History className="h-4 w-4 text-slate-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Audit Log History ({auditLogs.length})
              </h3>
            </div>
            {auditLogs.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">No audit history recorded for this file yet.</div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {auditLogs.map((log) => (
                  <div key={log.logId} className="p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-semibold">
                          {log.action}
                        </span>
                        <span className="font-medium text-slate-700">{log.user}</span>
                      </div>
                      <span className="text-[11px] text-slate-400 font-mono">{log.timestamp}</span>
                    </div>
                    {log.reason && <p className="mt-1 text-slate-600">Reason: {log.reason}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
