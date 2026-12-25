import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, GitBranch, Save, Info, Pencil, Trash2, X, User, RotateCcw, AlertTriangle } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../auth/roles';
import { useToast } from '../../context/ToastContext';
import { computeSLAPreview, formatDurationHours } from '../../utils/slaPreview';
import { StatusBadge, SLABadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { CustomSelect } from '../../components/common/CustomSelect';

function parseReEditChanges(activityType) {
  const act = String(activityType || '').trim();
  if (!act.toLowerCase().startsWith('re-edited:')) return '';
  return act.slice('re-edited:'.length).trim();
}

export function UpdateTicket() {
  const { user, dropdowns } = useAuth();
  const toast = useToast();
  const canDelete = hasPermission(user, 'delete_records');

  const [searchText, setSearchText] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [tickets, setTickets] = useState([]);

  const [resolvedWarningRec, setResolvedWarningRec] = useState(null);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(null);
  const [createLinkedActivity, setCreateLinkedActivity] = useState(false);
  const [modificationReason, setModificationReason] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const options = dropdowns?.options || {};
  const employees = dropdowns?.employees || [];
  const slaBands = dropdowns?.slaBands || [];

  const fetchTickets = useCallback(async (q = '') => {
    setLoadingList(true);
    try {
      const res = await api.searchTicket({
        query: q.trim(),
        sortBy: 'startDate',
        sortDir: 'desc',
        page: 1,
        pageSize: q.trim() ? 30 : 15,
      });
      setTickets(res.items || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load tickets.');
    } finally {
      setLoadingList(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchTickets('');
  }, [fetchTickets]);

  const handleSearch = async (e) => {
    e.preventDefault();
    const q = searchText.trim();
    setActiveQuery(q);
    await fetchTickets(q);
  };

  const handleResetSearch = async () => {
    setSearchText('');
    setActiveQuery('');
    await fetchTickets('');
  };

  const openEditorForRecord = (rec) => {
    setSelected(rec);
    setCreateLinkedActivity(false);
    setModificationReason('');
    setForm({ ...rec });
  };

  const handleUpdateClick = (rec) => {
    const isResolved = String(rec.fileStatus || '').toLowerCase() === 'resolved';
    if (isResolved) {
      setResolvedWarningRec(rec);
    } else {
      openEditorForRecord(rec);
    }
  };

  const handleProceedResolvedEdit = () => {
    const rec = resolvedWarningRec;
    setResolvedWarningRec(null);
    if (rec) openEditorForRecord(rec);
  };

  const closeUpdateModal = () => {
    if (saving) return;
    setSelected(null);
    setForm(null);
    setConfirmOpen(false);
  };

  const slaPreview = useMemo(() => {
    if (!form) return { totalHours: null, slaLabel: '—', error: null };
    return computeSLAPreview(
      form.startDate,
      form.startTime,
      form.endDate,
      form.endTime,
      form.fileStatus,
      slaBands,
      form.fileSentDate
    );
  }, [form, slaBands]);

  const handleSave = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const res = await api.updateRecord({
        ...form,
        directEdit: !createLinkedActivity,
        createLinkedActivity,
        modificationReason: modificationReason || 'Updated via Data Management',
      });
      setConfirmOpen(false);
      setSelected(null);
      setForm(null);
      if (res.mode === 'linked_activity_created') {
        toast.success(`Linked follow-up activity created (${res.record.recordId}). Original record preserved.`);
      } else {
        toast.success(`Ticket ${res.record.recordId} updated successfully.`);
      }
      await fetchTickets(activeQuery);
    } catch (err) {
      toast.error(err.message || 'Failed to update record.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.deleteRecord(deleteTarget.recordId);
      toast.success(`Record ${deleteTarget.fileNo || deleteTarget.recordId} deleted.`);
      setDeleteTarget(null);
      await fetchTickets(activeQuery);
    } catch (err) {
      toast.error(err.message || 'Failed to delete record.');
    } finally {
      setDeleting(false);
    }
  };

  const isSelectedResolved = selected && String(selected.fileStatus || '').toLowerCase() === 'resolved';
  const selectedChangesText = selected ? parseReEditChanges(selected.activityType) : '';

  const inputCls =
    'w-full rounded-lg border-[1.5px] border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm font-normal text-[#141414] placeholder:font-normal placeholder:text-slate-400 hover:border-slate-400 hover:bg-white focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 transition-colors';
  const labelCls = 'block text-xs font-bold text-[#141414] mb-1.5 truncate';

  return (
    <div className="space-y-4">
      {/* Search Bar */}
      <form
        onSubmit={handleSearch}
        className="bg-white rounded-2xl border border-[#DFD6C5] p-4 shadow-xs flex flex-wrap items-end gap-3"
      >
        <div className="flex-1 min-w-[240px]">
          <label className={labelCls}>Search File No., Ticket No., or Employee</label>
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Enter File No., Ticket No., Record ID, or Employee..."
              className={`${inputCls} pl-9`}
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loadingList}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#141414] text-sm font-semibold text-[#FAF7F2] hover:bg-[#27272A] disabled:opacity-50"
        >
          <Search className="h-4 w-4" />
          {loadingList ? 'Searching...' : 'Search'}
        </button>

        {(activeQuery || searchText) && (
          <button
            type="button"
            onClick={handleResetSearch}
            disabled={loadingList}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-4 w-4" />
            Show Recent
          </button>
        )}
      </form>

      {/* Recent Tickets / Search Results Table */}
      <div className="bg-white rounded-2xl border border-[#DFD6C5] shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
          <div>
            <h3 className="text-sm font-bold text-[#141414]">
              {activeQuery ? `Search Results for "${activeQuery}"` : 'Recent Tickets Added'}
            </h3>
            <p className="text-xs text-[#57534E]">
              {activeQuery
                ? `Showing ${tickets.length} matching record${tickets.length === 1 ? '' : 's'}`
                : 'Latest tickets added to the system — click Update to edit details'}
            </p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white border border-[#E7E0D3] text-[#141414]">
            {tickets.length} {tickets.length === 1 ? 'Ticket' : 'Tickets'}
          </span>
        </div>

        {loadingList ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-11 bg-slate-100 rounded-lg" />)}
          </div>
        ) : tickets.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching tickets found"
              description="Try another File Number, Ticket Number, Record ID, or reset to view recent tickets."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">File No.</th>
                  <th className="px-4 py-3 font-semibold">Ticket No.</th>
                  <th className="px-4 py-3 font-semibold">Permit Type</th>
                  <th className="px-4 py-3 font-semibold">Support Reason</th>
                  <th className="px-4 py-3 font-semibold">Person Handling</th>
                  <th className="px-4 py-3 font-semibold">Status &amp; Edits</th>
                  <th className="px-4 py-3 font-semibold">Start Date</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {tickets.map((rec) => {
                  const reEditChanges = parseReEditChanges(rec.activityType);
                  return (
                    <tr key={rec.recordId} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 font-semibold text-[#141414] whitespace-nowrap">
                        {rec.fileNo || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {rec.ticketNo || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {rec.permitType || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-[200px] truncate" title={rec.supportReason}>
                        {rec.supportReason || '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200">
                            <User className="h-3 w-3 text-indigo-600" />
                            {rec.supportedBy || 'Unassigned'}
                          </span>
                          {rec.assignedTo && rec.assignedTo !== rec.supportedBy && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                              Owner: {rec.assignedTo}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={rec.fileStatus} activityType={rec.activityType} />
                          {reEditChanges && (
                            <span
                              className="text-[11px] text-teal-800 bg-teal-50/70 border border-teal-200 rounded px-1.5 py-0.5 max-w-[260px] truncate"
                              title={reEditChanges}
                            >
                              {reEditChanges}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap tabular-nums">
                        {rec.startDate || '—'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUpdateClick(rec)}
                            title="Update record"
                            aria-label="Update record"
                            className="inline-flex items-center justify-center h-8 w-8 rounded-lg bg-[#141414] text-[#FAF7F2] hover:bg-[#27272A] shadow-xs cursor-pointer transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(rec)}
                              title="Delete record"
                              aria-label="Delete record"
                              className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white hover:border-red-600 shadow-xs cursor-pointer transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Warning Modal for Already Resolved Tickets */}
      {resolvedWarningRec && (
        <div
          onClick={() => setResolvedWarningRec(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-amber-200 shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-100 text-amber-700 shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#141414]">Ticket Already Resolved</h3>
                <p className="text-xs text-[#57534E] mt-1 leading-relaxed">
                  <strong>{resolvedWarningRec.fileNo}</strong> is already marked as{' '}
                  <strong className="text-emerald-700">Resolved</strong>. Do you want to proceed with re-editing it?
                </p>
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-2.5">
                  Any edits made will be recorded and this ticket will display as{' '}
                  <strong>Resolved (Re-edited)</strong> along with the exact changes made.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setResolvedWarningRec(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleProceedResolvedEdit}
                className="px-4 py-2 rounded-lg bg-amber-600 text-xs font-semibold text-white hover:bg-amber-700 shadow-xs"
              >
                Proceed to Edit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Wide Update Entry Modal */}
      {selected && form && (
        <div
          onClick={closeUpdateModal}
          className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/50 backdrop-blur-[1px] p-2 sm:p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-[#DFD6C5] shadow-2xl max-w-[1360px] w-full max-h-[94vh] lg:max-h-none flex flex-col my-auto"
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-[#FAF7F2] rounded-t-2xl">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="text-base font-bold text-[#141414]">
                    {isSelectedResolved ? 'Re-edit Resolved Ticket' : 'Update Ticket Details'}
                  </h3>
                  <span className="font-mono text-xs bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-700">
                    {selected.recordId}
                  </span>
                  <StatusBadge status={selected.fileStatus} activityType={selected.activityType} />
                </div>
                <p className="text-xs text-[#57534E] mt-0.5">
                  File: <strong className="text-[#141414]">{selected.fileNo}</strong>
                  {selected.ticketNo ? ` · Ticket: ${selected.ticketNo}` : ''}
                  {selected.supportedBy ? ` · Handled by: ${selected.supportedBy}` : ''}
                  {selectedChangesText ? (
                    <span className="text-teal-800 ml-2">
                      · <strong>Previous Edits:</strong> {selectedChangesText}
                    </span>
                  ) : null}
                </p>
              </div>
              <button
                type="button"
                onClick={closeUpdateModal}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#141414] hover:bg-[#EFE9DD] transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="custom-scrollbar p-5 sm:p-6 space-y-4 overflow-y-auto lg:overflow-visible">
              {isSelectedResolved ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                    <span>
                      Re-editing this resolved ticket will mark it as <strong>Resolved (Re-edited)</strong> and log all field changes.
                    </span>
                  </div>
                  <label className="flex items-center gap-2 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createLinkedActivity}
                      onChange={(e) => setCreateLinkedActivity(e.target.checked)}
                      className="rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                    />
                    <GitBranch className="h-3.5 w-3.5 text-amber-700" />
                    <span>Or create as a linked follow-up activity instead</span>
                  </label>
                </div>
              ) : (
                <label className="flex items-center gap-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createLinkedActivity}
                    onChange={(e) => setCreateLinkedActivity(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    Create a <strong>linked new support activity</strong> instead of updating this record in place
                  </span>
                </label>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-x-4 gap-y-4">
                {/* Row 1 */}
                <div>
                  <label className={labelCls}>File No.</label>
                  <input
                    type="text"
                    value={form.fileNo || ''}
                    onChange={(e) => setForm({ ...form, fileNo: e.target.value })}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Ticket No. / Tracker No.</label>
                  <input
                    type="text"
                    value={form.ticketNo || ''}
                    onChange={(e) => setForm({ ...form, ticketNo: e.target.value })}
                    placeholder="Optional"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Permit Type</label>
                  <CustomSelect
                    value={form.permitType || ''}
                    onChange={(val) => setForm({ ...form, permitType: val })}
                    options={options['Permit Type'] || []}
                    placeholder="Select Permit Type"
                  />
                </div>

                <div>
                  <label className={labelCls}>Application</label>
                  <CustomSelect
                    value={form.application || ''}
                    onChange={(val) => setForm({ ...form, application: val })}
                    options={options['Application'] || []}
                    placeholder="Select Application"
                  />
                </div>

                <div>
                  <label className={labelCls}>Proposal Category</label>
                  <CustomSelect
                    value={form.proposalCategory || ''}
                    onChange={(val) => setForm({ ...form, proposalCategory: val })}
                    options={options['Proposal Category'] || []}
                    placeholder="Select Proposal Category"
                  />
                </div>

                {/* Row 2 */}
                <div>
                  <label className={labelCls}>Supported By (Person Handling)</label>
                  <CustomSelect
                    value={form.supportedBy || ''}
                    onChange={(val) => setForm({ ...form, supportedBy: val })}
                    options={employees.map((emp) => emp.name)}
                    placeholder="Select Support Employee"
                  />
                </div>

                <div>
                  <label className={labelCls}>Assigned To (File Owner)</label>
                  <CustomSelect
                    value={form.assignedTo || ''}
                    onChange={(val) => setForm({ ...form, assignedTo: val })}
                    options={employees.map((emp) => emp.name)}
                    placeholder="Select Assigned Employee"
                  />
                </div>

                <div>
                  <label className={labelCls}>Support Reason</label>
                  <CustomSelect
                    value={form.supportReason || ''}
                    onChange={(val) => setForm({ ...form, supportReason: val })}
                    options={options['Scrutiny Support Reason'] || []}
                    placeholder="Select Reason"
                  />
                </div>

                <div>
                  <label className={labelCls}>File Status</label>
                  <CustomSelect
                    value={form.fileStatus || ''}
                    onChange={(val) => setForm({ ...form, fileStatus: val })}
                    options={options['File Status'] || ['Pending', 'In Progress', 'Resolved', 'On Hold']}
                    placeholder="Select Status"
                    allowEmpty={false}
                  />
                </div>

                <div>
                  <label className={labelCls}>File Resubmission Count</label>
                  <input
                    type="number"
                    min="0"
                    value={form.resubmissionCount ?? 0}
                    onChange={(e) => setForm({ ...form, resubmissionCount: Math.max(0, Number(e.target.value) || 0) })}
                    className={inputCls}
                  />
                </div>

                {/* Row 3 */}
                <div>
                  <label className={labelCls}>Start Date</label>
                  <input
                    type="date"
                    value={form.startDate || ''}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Start Time</label>
                  <input
                    type="time"
                    value={form.startTime || ''}
                    onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>End Date</label>
                  <input
                    type="date"
                    value={form.endDate || ''}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>End Time</label>
                  <input
                    type="time"
                    value={form.endTime || ''}
                    onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Reason for Modification</label>
                  <input
                    type="text"
                    value={modificationReason}
                    onChange={(e) => setModificationReason(e.target.value)}
                    placeholder="Audit log note..."
                    className={inputCls}
                  />
                </div>

                {/* Row 4 */}
                <div className="sm:col-span-2 md:col-span-3 lg:col-span-5">
                  <label className={labelCls}>Remarks</label>
                  <input
                    type="text"
                    value={form.remarks || ''}
                    onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                    placeholder="Enter scrutiny observations or resolution notes..."
                    className={inputCls}
                  />
                </div>
              </div>
            </div>

            {/* Modal Footer: Dual SLA Preview + Actions */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 rounded-b-2xl flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <div className="flex items-center gap-1.5 text-xs text-slate-600" title="File Sent to Scrutiny → Resolution End">
                  <span className="font-semibold text-slate-700">Total Scrutiny SLA:</span>
                  <strong className="text-slate-900 tabular-nums">
                    {formatDurationHours(slaPreview.scrutinySla?.hours)}
                  </strong>
                  <SLABadge
                    sla={slaPreview.scrutinySla?.slaLabel || slaPreview.slaLabel}
                    compliant={slaPreview.scrutinySla?.compliant}
                    breached={slaPreview.scrutinySla?.compliant === false}
                  />
                </div>
                <span className="hidden sm:inline-block h-4 w-px bg-slate-200" aria-hidden="true" />
                <div className="flex items-center gap-1.5 text-xs text-slate-600" title="Start Date/Time → End Date/Time">
                  <span className="font-semibold text-slate-700">Actual Scrutiny SLA:</span>
                  <strong className="text-slate-900 tabular-nums">
                    {formatDurationHours(slaPreview.resolutionSla?.hours)}
                  </strong>
                  <SLABadge
                    sla={slaPreview.resolutionSla?.slaLabel || slaPreview.slaLabel}
                    compliant={slaPreview.resolutionSla?.compliant}
                    breached={slaPreview.resolutionSla?.compliant === false}
                  />
                </div>
                {slaPreview.error && (
                  <span className="text-xs text-red-600 flex items-center gap-1 font-medium">
                    <Info className="h-3.5 w-3.5" /> {slaPreview.error}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={closeUpdateModal}
                  disabled={saving}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  disabled={Boolean(slaPreview.error) || saving}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#141414] text-xs sm:text-sm font-semibold text-[#FAF7F2] hover:bg-[#27272A] disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {createLinkedActivity ? 'Create Linked Activity' : 'Save Ticket Update'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={createLinkedActivity ? 'Confirm Linked Activity' : 'Confirm Ticket Update'}
        message={
          createLinkedActivity
            ? 'This will preserve the original record and create a new linked support activity in Google Sheets. Continue?'
            : isSelectedResolved
              ? 'This will save your re-edits to the resolved ticket, mark it as Resolved (Re-edited), and record all changes in the Audit Log. Continue?'
              : 'This will update the active ticket record and write an entry to the Audit Log. Continue?'
        }
        confirmLabel="Yes, Save"
        onConfirm={handleSave}
        onCancel={() => setConfirmOpen(false)}
        loading={saving}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Ticket Record"
        message={
          deleteTarget
            ? `Are you sure you want to permanently delete "${deleteTarget.fileNo || deleteTarget.recordId}" (${deleteTarget.recordId})? This will remove the record from Google Sheets and update the Dashboard.`
            : ''
        }
        confirmLabel="Yes, Delete"
        variant="danger"
        onConfirm={handleDeleteConfirm}
        onCancel={() => !deleting && setDeleteTarget(null)}
        loading={deleting}
      />
    </div>
  );
}
