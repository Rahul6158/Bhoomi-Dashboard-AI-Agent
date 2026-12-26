import { useEffect, useMemo, useRef, useState } from 'react';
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

const FIELD_ORDER = [
  'fileNo',
  'ticketNo',
  'permitType',
  'application',
  'proposalCategory',
  'fileSentDate',
  'fileAssignedConsole',
  'supportedBy',
  'assignedTo',
  'supportReason',
  'fileStatus',
  'startDate',
  'startTime',
  'endDate',
  'endTime',
  'remarks',
  'resubmissionCount',
];

const DROPDOWN_FIELDS = new Set([
  'permitType',
  'application',
  'proposalCategory',
  'supportedBy',
  'assignedTo',
  'supportReason',
  'fileStatus',
]);

const FILL_STEP_MS = 160;

function normalizeTimeHHMM(val) {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (s.toLowerCase() === 'now') {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  const m = s.match(/^(\d{1,2})(?:[:.\s](\d{2}))?(?::\d{2})?\s*(am|pm)?$/i);
  if (!m) return s;
  let hh = Number(m[1]);
  const mm = Number(m[2] || 0);
  const ampm = (m[3] || '').toLowerCase();
  if (ampm === 'pm' && hh < 12) hh += 12;
  else if (ampm === 'am' && hh === 12) hh = 0;
  if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  return s;
}

const MONTH_NAMES = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function normalizeDateISO(val) {
  const s = String(val ?? '').trim();
  if (!s) return '';
  const low = s.toLowerCase();
  if (low === 'today') return getLocalISODate(new Date());
  if (low === 'yesterday') {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return getLocalISODate(d);
  }
  if (low === 'tomorrow') {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return getLocalISODate(d);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    return `${m[3]}-${String(Number(m[2])).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`;
  }
  const cleaned = s.replace(/(\d+)(?:st|nd|rd|th)\b/gi, '$1').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  const dmyText = cleaned.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (dmyText) {
    const mon = MONTH_NAMES[dmyText[2].toLowerCase()];
    if (mon) return `${dmyText[3]}-${String(mon).padStart(2, '0')}-${String(Number(dmyText[1])).padStart(2, '0')}`;
  }
  const mdyText = cleaned.match(/^([A-Za-z]+)\s+(\d{1,2})\s+(\d{4})$/);
  if (mdyText) {
    const mon = MONTH_NAMES[mdyText[1].toLowerCase()];
    if (mon) return `${mdyText[3]}-${String(mon).padStart(2, '0')}-${String(Number(mdyText[2])).padStart(2, '0')}`;
  }
  return s;
}

function resolveDropdownMatch(val, optionList = [], fallbackToOthers = false) {
  const s = String(val ?? '').trim();
  if (!s) return { value: '', custom: '' };
  const exact = optionList.find((o) => String(o).trim().toLowerCase() === s.toLowerCase());
  if (exact) return { value: exact, custom: '' };
  const partial = optionList.find((o) => String(o).trim().toLowerCase().includes(s.toLowerCase()));
  if (partial) return { value: partial, custom: '' };
  if (fallbackToOthers) return { value: 'Others', custom: s };
  return { value: s, custom: '' };
}

function normalizeIncomingField(key, val) {
  if (key === 'startTime' || key === 'endTime') return normalizeTimeHHMM(val);
  if (key === 'startDate' || key === 'endDate' || key === 'fileSentDate' || key === 'fileAssignedConsole') {
    return normalizeDateISO(val);
  }
  return val;
}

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
  const [openDropdown, setOpenDropdown] = useState(null);
  const [activeField, setActiveField] = useState(null);
  const formRef = useRef(null);
  const fillTimersRef = useRef([]);
  const pendingFieldsRef = useRef({});
  const inputRefs = useRef({});

  const optionsRef = useRef({});
  const proposalOptsRef = useRef([]);
  const supportReasonOptsRef = useRef([]);
  const supportedByOptsRef = useRef([]);
  const empNamesRef = useRef([]);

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

  optionsRef.current = options;
  proposalOptsRef.current = proposalCategoryOptions;
  supportReasonOptsRef.current = supportReasonOptions;
  supportedByOptsRef.current = supportedByOptions;
  empNamesRef.current = employees.map((emp) => (typeof emp === 'string' ? emp : emp?.name)).filter(Boolean);

  useEffect(() => {
    const isEntryRoute = typeof window !== 'undefined' && window.location.hash.includes('/entry');
    window.dispatchEvent(
      new CustomEvent('bhoomi:context-sync', {
        detail: {
          dashboard_id: isEntryRoute ? 'entry' : 'new',
          visible_metrics: {
            entry_draft: form,
            form_options: {
              permitType: options['Permit Type'] || [],
              application: options['Application'] || [],
              proposalCategory: proposalCategoryOptions,
              supportReason: supportReasonOptions,
              supportedBy: supportedByOptions,
              assignedTo: empNamesRef.current,
              fileStatus: options['File Status'] || ['Pending', 'In Progress', 'Resolved', 'On Hold'],
            },
          },
        },
      })
    );
  }, [form, options, proposalCategoryOptions, supportReasonOptions, supportedByOptions]);

  useEffect(() => {
    const clearFillTimers = (flushPending = false) => {
      fillTimersRef.current.forEach((id) => clearTimeout(id));
      fillTimersRef.current = [];
      if (flushPending && Object.keys(pendingFieldsRef.current).length > 0) {
        const toFlush = { ...pendingFieldsRef.current };
        pendingFieldsRef.current = {};
        setForm((prev) => ({ ...prev, ...toFlush }));
        setErrors((prev) => {
          const next = { ...prev };
          Object.keys(toFlush).forEach((k) => delete next[k]);
          return next;
        });
      }
    };

    const applyActions = (actions) => {
      if (!Array.isArray(actions) || actions.length === 0) return;
      let fillDurationMs = 0;

      for (const act of actions) {
        if (act.type === 'prefill_new_entry' && act.payload) {
          clearFillTimers(true);
          const { focusField, ...rawFields } = act.payload;
          const resolveField = (k, v) => {
            const norm = normalizeIncomingField(k, v);
            if (k === 'permitType') return resolveDropdownMatch(norm, optionsRef.current['Permit Type'] || []).value;
            if (k === 'application') return resolveDropdownMatch(norm, optionsRef.current['Application'] || []).value;
            if (k === 'fileStatus') {
              return resolveDropdownMatch(
                norm,
                optionsRef.current['File Status'] || ['Pending', 'In Progress', 'Resolved', 'On Hold']
              ).value;
            }
            if (k === 'supportedBy') return resolveDropdownMatch(norm, supportedByOptsRef.current).value;
            if (k === 'assignedTo') return resolveDropdownMatch(norm, empNamesRef.current).value;
            if (k === 'proposalCategory') {
              const m = resolveDropdownMatch(norm, proposalOptsRef.current, true);
              if (m.custom) setCustomProposalCategory(m.custom);
              return m.value;
            }
            if (k === 'supportReason') {
              const m = resolveDropdownMatch(norm, supportReasonOptsRef.current, true);
              if (m.custom) setCustomSupportReason(m.custom);
              return m.value;
            }
            return norm;
          };
          const fields = Object.fromEntries(
            Object.entries(rawFields).map(([k, v]) => [k, resolveField(k, v)])
          );
          const entries = Object.entries(fields).sort(([a], [b]) => {
            const ia = FIELD_ORDER.indexOf(a);
            const ib = FIELD_ORDER.indexOf(b);
            return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
          });

          if (entries.length === 1) {
            const [key, val] = entries[0];
            pendingFieldsRef.current = {};
            setForm((prev) => ({ ...prev, [key]: val }));
            setErrors((prev) => {
              if (!prev[key]) return prev;
              const next = { ...prev };
              delete next[key];
              return next;
            });
            if (focusField && DROPDOWN_FIELDS.has(focusField)) {
              setActiveField(focusField);
              setOpenDropdown(focusField);
            } else if (focusField) {
              setOpenDropdown(null);
              setActiveField(focusField);
              inputRefs.current[focusField]?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
              inputRefs.current[focusField]?.focus?.();
            } else {
              setActiveField(null);
              setOpenDropdown(null);
            }
          } else {
            pendingFieldsRef.current = { ...fields };

            entries.forEach(([key, val], idx) => {
              const startAt = idx * FILL_STEP_MS;
              const t1 = setTimeout(() => {
                setActiveField(key);
                if (DROPDOWN_FIELDS.has(key)) {
                  setOpenDropdown(key);
                } else {
                  setOpenDropdown(null);
                  inputRefs.current[key]?.focus?.();
                }
              }, startAt);

              const t2 = setTimeout(() => {
                delete pendingFieldsRef.current[key];
                setForm((prev) => ({ ...prev, [key]: val }));
                setErrors((prev) => {
                  if (!prev[key]) return prev;
                  const next = { ...prev };
                  delete next[key];
                  return next;
                });
              }, startAt + Math.floor(FILL_STEP_MS * 0.55));

              fillTimersRef.current.push(t1, t2);
            });

            const finishAt = entries.length * FILL_STEP_MS + 100;
            fillDurationMs = Math.max(fillDurationMs, finishAt);

            const tDone = setTimeout(() => {
              pendingFieldsRef.current = {};
              if (focusField && DROPDOWN_FIELDS.has(focusField)) {
                setActiveField(focusField);
                setOpenDropdown(focusField);
              } else if (focusField) {
                setOpenDropdown(null);
                setActiveField(focusField);
                inputRefs.current[focusField]?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
                inputRefs.current[focusField]?.focus?.();
              } else {
                setActiveField(null);
                setOpenDropdown(null);
              }
            }, finishAt);
            fillTimersRef.current.push(tDone);
          }
        } else if (act.type === 'scroll_form_dropdown') {
          window.dispatchEvent(
            new CustomEvent('bhoomi:scroll-dropdown', {
              detail: { direction: act.payload?.direction || 'down' },
            })
          );
        } else if (act.type === 'close_form_dropdown') {
          setOpenDropdown(null);
          setActiveField(null);
        } else if (act.type === 'abandon_new_entry') {
          pendingFieldsRef.current = {};
          clearFillTimers(false);
          setOpenDropdown(null);
          setActiveField(null);
          setForm({ ...INITIAL_FORM, supportedBy: user?.name || '' });
          setCustomProposalCategory('');
          setCustomSupportReason('');
          setErrors({});
          setMatchedFile(null);
          setClientRequestId(makeClientRequestId());
        } else if (act.type === 'submit_new_entry') {
          const submitTimer = setTimeout(() => {
            setOpenDropdown(null);
            setActiveField(null);
            formRef.current?.requestSubmit();
          }, fillDurationMs + 150);
          fillTimersRef.current.push(submitTimer);
        }
      }
    };

    if (Array.isArray(window.__bhoomiPendingActions) && window.__bhoomiPendingActions.length > 0) {
      const pending = window.__bhoomiPendingActions;
      window.__bhoomiPendingActions = [];
      applyActions(pending);
    }

    const onUiActions = (e) => applyActions(e.detail);
    window.addEventListener('bhoomi:ui-actions', onUiActions);
    return () => {
      clearFillTimers();
      window.removeEventListener('bhoomi:ui-actions', onUiActions);
    };
  }, [user?.name]);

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
    const isClosedStatus = ['resolved', 'closed'].includes(String(form.fileStatus || '').trim().toLowerCase());
    if (!form.startDate) nextErrors.startDate = 'Required';
    if (!form.startTime) nextErrors.startTime = 'Required';
    if (isClosedStatus && !form.endDate) nextErrors.endDate = 'Required';
    if (isClosedStatus && !form.endTime) nextErrors.endTime = 'Required';
    if (isClosedStatus && !form.remarks.trim()) nextErrors.remarks = 'Required';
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
    `w-full rounded-lg border px-3 py-2 text-sm font-normal transition-all placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 ${isEmpty ? 'text-slate-400' : 'text-[#141414]'
    } ${errors[field]
      ? 'border-red-400 bg-red-50/40'
      : activeField === field
        ? 'border-amber-500 bg-amber-50/30 ring-2 ring-amber-400/30'
        : 'border-slate-200 bg-white hover:border-slate-300'
    }`;

  const labelCls = 'block text-xs font-semibold tracking-tight text-slate-700 mb-1.5 truncate';

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="flex-1 flex flex-col justify-between bg-white rounded-2xl border border-[#DFD6C5] p-5 sm:p-6 shadow-xs gap-4">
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
            ref={(el) => { inputRefs.current.fileNo = el; }}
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
            isOpen={openDropdown === 'permitType'}
            onOpenChange={(next) => setOpenDropdown(next ? 'permitType' : null)}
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
            isOpen={openDropdown === 'application'}
            onOpenChange={(next) => setOpenDropdown(next ? 'application' : null)}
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
            isOpen={openDropdown === 'proposalCategory'}
            onOpenChange={(next) => setOpenDropdown(next ? 'proposalCategory' : null)}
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
            ref={(el) => { inputRefs.current.fileSentDate = el; }}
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
            ref={(el) => { inputRefs.current.fileAssignedConsole = el; }}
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
            isOpen={openDropdown === 'supportedBy'}
            onOpenChange={(next) => setOpenDropdown(next ? 'supportedBy' : null)}
          />
        </div>

        <div>
          <label className={labelCls}>Assigned To (File Owner)</label>
          <CustomSelect
            value={form.assignedTo}
            onChange={(val) => handleChange('assignedTo', val)}
            options={employees.map((emp) => (typeof emp === 'string' ? emp : emp?.name)).filter(Boolean)}
            placeholder="Choose assigned owner"
            isOpen={openDropdown === 'assignedTo'}
            onOpenChange={(next) => setOpenDropdown(next ? 'assignedTo' : null)}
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
            isOpen={openDropdown === 'supportReason'}
            onOpenChange={(next) => setOpenDropdown(next ? 'supportReason' : null)}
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
            isOpen={openDropdown === 'fileStatus'}
            onOpenChange={(next) => setOpenDropdown(next ? 'fileStatus' : null)}
          />
        </div>

        <div>
          <label className={labelCls}>
            Start Date <span className="text-red-500">*</span>
            {errors.startDate && <span className="ml-1 text-[10px] text-red-600">({errors.startDate})</span>}
          </label>
          <input
            ref={(el) => { inputRefs.current.startDate = el; }}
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
            ref={(el) => { inputRefs.current.startTime = el; }}
            type="time"
            value={form.startTime}
            onChange={(e) => handleChange('startTime', e.target.value)}
            className={inputCls('startTime', !form.startTime)}
          />
        </div>

        <div>
          <label className={labelCls}>
            End Date {['resolved', 'closed'].includes(String(form.fileStatus || '').trim().toLowerCase()) && <span className="text-red-500">*</span>}
            {errors.endDate && <span className="ml-1 text-[10px] text-red-600">({errors.endDate})</span>}
          </label>
          <input
            ref={(el) => { inputRefs.current.endDate = el; }}
            type="date"
            value={form.endDate}
            onChange={(e) => handleChange('endDate', e.target.value)}
            className={inputCls('endDate', !form.endDate && ['resolved', 'closed'].includes(String(form.fileStatus || '').trim().toLowerCase()))}
          />
        </div>

        <div>
          <label className={labelCls}>
            End Time {['resolved', 'closed'].includes(String(form.fileStatus || '').trim().toLowerCase()) && <span className="text-red-500">*</span>}
            {errors.endTime && <span className="ml-1 text-[10px] text-red-600">({errors.endTime})</span>}
          </label>
          <input
            ref={(el) => { inputRefs.current.endTime = el; }}
            type="time"
            value={form.endTime}
            onChange={(e) => handleChange('endTime', e.target.value)}
            className={inputCls('endTime', !form.endTime && ['resolved', 'closed'].includes(String(form.fileStatus || '').trim().toLowerCase()))}
          />
        </div>

        {/* Row 4: Remarks + Resubmission Count */}
        <div className="sm:col-span-2 md:col-span-3 lg:col-span-4">
          <label className={labelCls}>
            Remarks {['resolved', 'closed'].includes(String(form.fileStatus || '').trim().toLowerCase()) && <span className="text-red-500">*</span>}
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

          <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-600" title="Start Date/Time → End Date/Time">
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
            <div className="flex items-center gap-1 text-xs text-red-600 font-medium">
              <AlertCircle className="h-3.5 w-3.5" />
              {slaPreview.error}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 sm:mr-16">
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
