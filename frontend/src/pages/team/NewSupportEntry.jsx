import { useEffect, useMemo, useState } from 'react';
import { Save, RotateCcw, Clock, AlertCircle, GitBranch } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { computeSLAPreview, formatDurationHours } from '../../utils/slaPreview';
import { SLABadge } from '../../components/common/StatusBadge';
import { CustomSelect } from '../../components/common/CustomSelect';

function makeClientRequestId() {
  return `REQ-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getLocalISODate() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

const INITIAL_FORM = {
  fileNo: '',
  fileSentDate: '',
  fileAssignedConsole: '',
  ticketNo: '',
  permitType: '',
  application: '',
  proposalCategory: '',
  supportedBy: '',
  assignedTo: '',
  supportReason: '',
  fileStatus: '',
  resubmissionCount: '',
  remarks: '',
  startDate: getLocalISODate(),
  startTime: '',
  endDate: '',
  endTime: '',
};

export function NewSupportEntry() {
  const { user, dropdowns } = useAuth();
  const toast = useToast();

  const [form, setForm] = useState(() => ({
    ...INITIAL_FORM,
    supportedBy: user?.name || '',
  }));
  const [customProposalCategory, setCustomProposalCategory] = useState('');
  const [customSupportReason, setCustomSupportReason] = useState('');
  const [clientRequestId, setClientRequestId] = useState(makeClientRequestId);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const [matchedFile, setMatchedFile] = useState(null);

  useEffect(() => {
    const q = form.fileNo.trim();
    if (q.length < 5) {
      setMatchedFile(null);
      return undefined;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await api.searchTicket({ fileNo: q, groupByFile: true, page: 1, pageSize: 5 });
        const exact = (res?.items || []).find(
          (item) => String(item.fileNo || '').trim().toLowerCase() === q.toLowerCase()
        );
        setMatchedFile(exact || null);
      } catch {
        setMatchedFile(null);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [form.fileNo]);

  const options = dropdowns?.options || {};
  const employees = dropdowns?.employees || [];
  const slaBands = dropdowns?.slaBands || [];
  const canSelectAnyEmployee = user?.role === 'super_admin' || user?.role === 'administrator';

  const supportedByOptions = useMemo(() => {
    if (canSelectAnyEmployee) {
      return employees.map((emp) => (typeof emp === 'string' ? emp : emp?.name)).filter(Boolean);
    }
    const selfName = user?.displayName || user?.name || '';
    return selfName ? [selfName] : [];
  }, [canSelectAnyEmployee, employees, user]);

  const proposalCategoryOptions = useMemo(() => {
    const base = options['Proposal Category'] || [];
    return base.some((o) => String(o).toLowerCase() === 'others') ? base : [...base, 'Others'];
  }, [options]);

  const supportReasonOptions = useMemo(() => {
    const base = options['Scrutiny Support Reason'] || [];
    return base.some((o) => String(o).toLowerCase() === 'others') ? base : [...base, 'Others'];
  }, [options]);

  const slaPreview = useMemo(
    () =>
      computeSLAPreview(
        form.startDate,
        form.startTime,
        form.endDate,
        form.endTime,
        form.fileStatus,
        slaBands,
        form.fileSentDate
      ),
    [form.startDate, form.startTime, form.endDate, form.endTime, form.fileStatus, form.fileSentDate, slaBands]
  );

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (field === 'proposalCategory' && value !== 'Others') {
      setCustomProposalCategory('');
      if (errors.customProposalCategory) {
        setErrors((prev) => ({ ...prev, customProposalCategory: '' }));
      }
    }
    if (field === 'supportReason' && value !== 'Others') {
      setCustomSupportReason('');
      if (errors.customSupportReason) {
        setErrors((prev) => ({ ...prev, customSupportReason: '' }));
      }
    }
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const validate = () => {
    const nextErrors = {};
    if (!form.fileNo.trim()) nextErrors.fileNo = 'Required';
    if (!form.permitType) nextErrors.permitType = 'Required';
    if (!form.application) nextErrors.application = 'Required';
    if (!form.proposalCategory) nextErrors.proposalCategory = 'Required';
    if (form.proposalCategory === 'Others' && !customProposalCategory.trim()) {
      nextErrors.customProposalCategory = 'Required';
    }
    if (!form.fileSentDate) nextErrors.fileSentDate = 'Required';
    if (!form.fileAssignedConsole) nextErrors.fileAssignedConsole = 'Required';
    if (!form.supportedBy) nextErrors.supportedBy = 'Required';
    if (!form.supportReason) nextErrors.supportReason = 'Required';
    if (form.supportReason === 'Others' && !customSupportReason.trim()) {
      nextErrors.customSupportReason = 'Required';
    }
    if (!form.fileStatus) nextErrors.fileStatus = 'Required';
    if (!form.startDate) nextErrors.startDate = 'Required';
    if (!form.startTime) nextErrors.startTime = 'Required';
    if (!form.endDate) nextErrors.endDate = 'Required';
    if (!form.endTime) nextErrors.endTime = 'Required';
    if (!form.remarks.trim()) nextErrors.remarks = 'Required';
    if (form.resubmissionCount === '' || form.resubmissionCount === null || Number(form.resubmissionCount) < 0) {
      nextErrors.resubmissionCount = 'Required';
    }

    if (slaPreview.error) {
      nextErrors.endTime = slaPreview.error;
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!validate()) {
      toast.error('Please complete all required fields.');
      return;
    }

    setSubmitting(true);
    try {
      const resolvedProposalCategory =
        form.proposalCategory === 'Others' ? customProposalCategory.trim() : form.proposalCategory;
      const resolvedSupportReason =
        form.supportReason === 'Others' ? customSupportReason.trim() : form.supportReason;
      const created = await api.createRecord({
        ...form,
        proposalCategory: resolvedProposalCategory,
        supportReason: resolvedSupportReason,
        resubmissionCount: Number(form.resubmissionCount) || 0,
        clientRequestId,
      });
      sessionStorage.setItem(
        'scrutiny_new_highlight',
        JSON.stringify({ recordId: created.recordId, expiresAt: Date.now() + 20000 })
      );
      toast.success(`Support entry created (${created.recordId}).`);
      handleReset();
    } catch (err) {
      toast.error(err.message || 'Failed to submit support entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setForm({ ...INITIAL_FORM, supportedBy: user?.name || '' });
    setCustomProposalCategory('');
    setCustomSupportReason('');
    setErrors({});
    setMatchedFile(null);
    setClientRequestId(makeClientRequestId());
  };

  const applyMatchedFilePrefill = () => {
    if (!matchedFile) return;
    setForm((prev) => ({
      ...prev,
      permitType: matchedFile.permitType || prev.permitType,
      ticketNo: matchedFile.ticketNo || prev.ticketNo,
      resubmissionCount: (Number(matchedFile.resubmissionCount) || 0) + 1,
      parentRecordId: matchedFile.recordId,
      activityType: `Touch #${(matchedFile.entryCount || 1) + 1}`,
    }));
    toast.success(`Pre-filled from ${matchedFile.fileNo} (Touch #${(matchedFile.entryCount || 1) + 1}).`);
  };

  const inputCls = (field, isEmpty = false) =>
    `w-full rounded-lg border px-3 py-2 text-sm font-normal transition-colors placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 ${
      isEmpty ? 'text-slate-400' : 'text-[#141414]'
    } ${
      errors[field]
        ? 'border-red-400 bg-red-50/40'
        : 'border-slate-200 bg-white hover:border-slate-300'
    }`;

  const labelCls = 'block text-xs font-semibold tracking-tight text-slate-700 mb-1.5 truncate';

  return (
    <form onSubmit={handleSubmit} className="flex-1 flex flex-col justify-between bg-white rounded-2xl border border-[#DFD6C5] p-5 sm:p-6 shadow-xs gap-4">
      {matchedFile && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-xs text-indigo-950">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-indigo-600 shrink-0" />
            <span>
              Existing file detected: <strong>{matchedFile.fileNo}</strong> ({matchedFile.entryCount || 1}{' '}
              {(matchedFile.entryCount || 1) === 1 ? 'entry' : 'entries'} · last handled by{' '}
              <strong>{matchedFile.supportedBy || '—'}</strong> · {matchedFile.fileStatus} on{' '}
              {matchedFile.startDate || '—'}). Submitting will link as{' '}
              <strong>Touch #{(matchedFile.entryCount || 1) + 1}</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={applyMatchedFilePrefill}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 shrink-0"
          >
            Pre-fill &amp; Increment Resubmission (+1)
          </button>
        </div>
      )}
      <div className="flex-1 content-evenly grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-x-4 gap-y-4">
        {/* Row 1: Application Details */}
        <div>
          <label className={labelCls}>
            File No. <span className="text-red-500">*</span>
            {errors.fileNo && <span className="ml-1 text-[10px] text-red-600">({errors.fileNo})</span>}
          </label>
          <input
            type="text"
            value={form.fileNo}
            onChange={(e) => handleChange('fileNo', e.target.value)}
            placeholder="PER/1086/5458/2026"
            className={inputCls('fileNo')}
          />
        </div>

        <div>
          <label className={labelCls}>Ticket No. / Tracker No.</label>
          <input
            type="text"
            value={form.ticketNo}
            onChange={(e) => handleChange('ticketNo', e.target.value)}
            placeholder="e.g. 3083"
            className={inputCls('ticketNo')}
          />
        </div>

        <div>
          <label className={labelCls}>
            Permit Type <span className="text-red-500">*</span>
            {errors.permitType && <span className="ml-1 text-[10px] text-red-600">({errors.permitType})</span>}
          </label>
          <CustomSelect
            value={form.permitType}
            onChange={(val) => handleChange('permitType', val)}
            options={options['Permit Type'] || []}
            placeholder="Choose permit type"
            hasError={Boolean(errors.permitType)}
          />
        </div>

        <div>
          <label className={labelCls}>
            Application <span className="text-red-500">*</span>
            {errors.application && <span className="ml-1 text-[10px] text-red-600">({errors.application})</span>}
          </label>
          <CustomSelect
            value={form.application}
            onChange={(val) => handleChange('application', val)}
            options={options['Application'] || []}
            placeholder="Choose application"
            hasError={Boolean(errors.application)}
          />
        </div>

        <div>
          <label className={labelCls}>
            Proposal Category <span className="text-red-500">*</span>
            {errors.proposalCategory && <span className="ml-1 text-[10px] text-red-600">({errors.proposalCategory})</span>}
          </label>
          <CustomSelect
            value={form.proposalCategory}
            onChange={(val) => handleChange('proposalCategory', val)}
            options={proposalCategoryOptions}
            placeholder="Choose proposal category"
            hasError={Boolean(errors.proposalCategory)}
          />
          {form.proposalCategory === 'Others' && (
            <input
              type="text"
              value={customProposalCategory}
              onChange={(e) => {
                setCustomProposalCategory(e.target.value);
                if (errors.customProposalCategory) setErrors((prev) => ({ ...prev, customProposalCategory: '' }));
              }}
              placeholder="Enter custom proposal category"
              className={`mt-1.5 ${inputCls('customProposalCategory')}`}
            />
          )}
        </div>

        {/* Row 2: Dates & Assignment */}
        <div>
          <label className={labelCls}>
            File Sent to Scrutiny Date <span className="text-red-500">*</span>
            {errors.fileSentDate && <span className="ml-1 text-[10px] text-red-600">({errors.fileSentDate})</span>}
          </label>
          <input
            type="date"
            value={form.fileSentDate}
            onChange={(e) => handleChange('fileSentDate', e.target.value)}
            className={inputCls('fileSentDate', !form.fileSentDate)}
          />
        </div>

        <div>
          <label className={labelCls}>
            File Assigned to Console <span className="text-red-500">*</span>
            {errors.fileAssignedConsole && <span className="ml-1 text-[10px] text-red-600">({errors.fileAssignedConsole})</span>}
          </label>
          <input
            type="date"
            value={form.fileAssignedConsole}
            onChange={(e) => handleChange('fileAssignedConsole', e.target.value)}
            className={inputCls('fileAssignedConsole', !form.fileAssignedConsole)}
          />
        </div>

        <div>
          <label className={labelCls}>
            Supported By <span className="text-red-500">*</span>
            {errors.supportedBy && <span className="ml-1 text-[10px] text-red-600">({errors.supportedBy})</span>}
          </label>
          <CustomSelect
            value={form.supportedBy}
            onChange={(val) => handleChange('supportedBy', val)}
            options={supportedByOptions}
            placeholder="Choose support employee"
            hasError={Boolean(errors.supportedBy)}
            allowEmpty={canSelectAnyEmployee}
          />
        </div>

        <div>
          <label className={labelCls}>Assigned To (File Owner)</label>
          <CustomSelect
            value={form.assignedTo}
            onChange={(val) => handleChange('assignedTo', val)}
            options={employees.map((emp) => (typeof emp === 'string' ? emp : emp?.name)).filter(Boolean)}
            placeholder="Choose assigned owner"
          />
        </div>

        <div>
          <label className={labelCls}>
            Scrutiny Support Reason <span className="text-red-500">*</span>
            {errors.supportReason && <span className="ml-1 text-[10px] text-red-600">({errors.supportReason})</span>}
          </label>
          <CustomSelect
            value={form.supportReason}
            onChange={(val) => handleChange('supportReason', val)}
            options={supportReasonOptions}
            placeholder="Choose support reason"
            hasError={Boolean(errors.supportReason)}
          />
          {form.supportReason === 'Others' && (
            <input
              type="text"
              value={customSupportReason}
              onChange={(e) => {
                setCustomSupportReason(e.target.value);
                if (errors.customSupportReason) setErrors((prev) => ({ ...prev, customSupportReason: '' }));
              }}
              placeholder="Enter custom support reason"
              className={`mt-1.5 ${inputCls('customSupportReason')}`}
            />
          )}
        </div>

        {/* Row 3: Status & Time Tracking */}
        <div>
          <label className={labelCls}>
            File Status <span className="text-red-500">*</span>
            {errors.fileStatus && <span className="ml-1 text-[10px] text-red-600">({errors.fileStatus})</span>}
          </label>
          <CustomSelect
            value={form.fileStatus}
            onChange={(val) => handleChange('fileStatus', val)}
            options={options['File Status'] || ['Pending', 'In Progress', 'Resolved', 'On Hold']}
            placeholder="Choose file status"
            hasError={Boolean(errors.fileStatus)}
          />
        </div>

        <div>
          <label className={labelCls}>
            Start Date <span className="text-red-500">*</span>
            {errors.startDate && <span className="ml-1 text-[10px] text-red-600">({errors.startDate})</span>}
          </label>
          <input
            type="date"
            value={form.startDate}
            onChange={(e) => handleChange('startDate', e.target.value)}
            className={inputCls('startDate', !form.startDate)}
          />
        </div>

        <div>
          <label className={labelCls}>
            Start Time <span className="text-red-500">*</span>
            {errors.startTime && <span className="ml-1 text-[10px] text-red-600">({errors.startTime})</span>}
          </label>
          <input
            type="time"
            value={form.startTime}
            onChange={(e) => handleChange('startTime', e.target.value)}
            className={inputCls('startTime', !form.startTime)}
          />
        </div>

        <div>
          <label className={labelCls}>
            End Date <span className="text-red-500">*</span>
            {errors.endDate && <span className="ml-1 text-[10px] text-red-600">({errors.endDate})</span>}
          </label>
          <input
            type="date"
            value={form.endDate}
            onChange={(e) => handleChange('endDate', e.target.value)}
            className={inputCls('endDate', !form.endDate)}
          />
        </div>

        <div>
          <label className={labelCls}>
            End Time <span className="text-red-500">*</span>
            {errors.endTime && <span className="ml-1 text-[10px] text-red-600">({errors.endTime})</span>}
          </label>
          <input
            type="time"
            value={form.endTime}
            onChange={(e) => handleChange('endTime', e.target.value)}
            className={inputCls('endTime', !form.endTime)}
          />
        </div>

        {/* Row 4: Remarks + Resubmission Count */}
        <div className="sm:col-span-2 md:col-span-3 lg:col-span-4">
          <label className={labelCls}>
            Remarks <span className="text-red-500">*</span>
            {errors.remarks && <span className="ml-1 text-[10px] text-red-600">({errors.remarks})</span>}
          </label>
          <input
            type="text"
            value={form.remarks}
            onChange={(e) => handleChange('remarks', e.target.value)}
            placeholder="Enter scrutiny observations, clarifications, or resolution notes..."
            className={inputCls('remarks')}
          />
        </div>

        <div>
          <label className={labelCls}>
            File Resubmission Count <span className="text-red-500">*</span>
            {errors.resubmissionCount && <span className="ml-1 text-[10px] text-red-600">({errors.resubmissionCount})</span>}
          </label>
          <input
            type="number"
            min="0"
            value={form.resubmissionCount}
            onChange={(e) => handleChange('resubmissionCount', e.target.value === '' ? '' : Math.max(0, Number(e.target.value)))}
            placeholder="0"
            className={inputCls('resubmissionCount')}
          />
        </div>
      </div>

      {/* Bottom Bar: Live Dual SLA Preview + Actions */}
      <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-600" title="File Sent to Scrutiny → Resolution End">
            <Clock className="h-4 w-4 text-slate-400 shrink-0" />
            <span className="font-semibold text-slate-700">Scrutiny SLA:</span>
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

          <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-600" title="Start Date/Time → End Date/Time">
            <span className="font-semibold text-slate-700">Resolution SLA:</span>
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
            <div className="flex items-center gap-1 text-xs text-red-600 font-medium">
              <AlertCircle className="h-3.5 w-3.5" />
              {slaPreview.error}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleReset}
            disabled={submitting}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" />
            Reset
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#141414] text-sm font-semibold text-[#FAF7F2] hover:bg-[#27272A] shadow-xs disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {submitting ? 'Submitting...' : 'Submit Entry'}
          </button>
        </div>
      </div>
    </form>
  );
}
