import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FolderKanban,
  CheckCircle2,
  Clock,
  Loader2,
  ShieldCheck,
  Users,
  X,
  RotateCcw,
  Award,
  Calendar,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  FileText,
  SlidersHorizontal,
  Eye,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Sector,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  LabelList,
} from 'recharts';
import { api, getCachedResult, invalidateReadCache } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { KpiCard } from '../../components/common/KpiCard';
import { StatusBadge, SLABadge } from '../../components/common/StatusBadge';
import { EmptyState } from '../../components/common/EmptyState';
import { formatDurationHours } from '../../utils/slaPreview';

const KIND_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#6366f1', '#0ea5e9', '#ec4899', '#14b8a6'];
const MONTHS_LIST = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CURRENT_YEAR = String(new Date().getFullYear());

function formatPermitLabel(val) {
  const s = String(val || '').trim();
  if (!s) return '—';
  const low = s.toLowerCase();
  if (low === 'bp' || low === 'building' || low === 'building permission' || low === 'building permit') {
    return 'Building Permission';
  }
  if (low === 'lp' || low === 'layout' || low === 'layout permission' || low === 'layout approval') {
    return 'Layout Permission';
  }
  if (low === 'oc' || low === 'occupancy' || low === 'occupancy permission' || low === 'occupancy certificate') {
    return 'Occupancy Permission';
  }
  return s;
}

function toISODate(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getDateRangeForPreset(preset) {
  const now = new Date();
  const today = toISODate(now);
  if (preset === 'all') return { startDate: '', endDate: '', startTime: '', endTime: '' };
  if (preset === 'today') return { startDate: today, endDate: today, startTime: '', endTime: '' };
  if (preset === 'yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const yStr = toISODate(y);
    return { startDate: yStr, endDate: yStr, startTime: '', endTime: '' };
  }
  if (preset === 'last7') {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    return { startDate: toISODate(d), endDate: today, startTime: '', endTime: '' };
  }
  if (preset === 'last30') {
    const d = new Date(now);
    d.setDate(d.getDate() - 29);
    return { startDate: toISODate(d), endDate: today, startTime: '', endTime: '' };
  }
  if (preset === 'thisMonth') {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    return { startDate: toISODate(first), endDate: today, startTime: '', endTime: '' };
  }
  if (preset === 'lastMonth') {
    const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const last = new Date(now.getFullYear(), now.getMonth(), 0);
    return { startDate: toISODate(first), endDate: toISODate(last), startTime: '', endTime: '' };
  }
  return null;
}

function SectionDateControl({ value, onPresetChange, onApplyCustom, ariaLabel }) {
  const today = toISODate(new Date());
  const [range, setRange] = useState({
    startDate: today,
    startTime: '00:00',
    endDate: today,
    endTime: '23:59',
  });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center gap-2 bg-[#FAF7F2] border border-[#E7E0D3] rounded-xl px-3 py-1.5">
        <Calendar className="h-3.5 w-3.5 text-[#57534E] shrink-0" />
        <select
          value={value}
          onChange={(e) => onPresetChange(e.target.value)}
          aria-label={ariaLabel}
          className="text-xs font-semibold text-[#141414] bg-transparent focus:outline-none cursor-pointer"
        >
          <option value="all">All Time</option>
          <option value="today">Today</option>
          <option value="yesterday">Yesterday</option>
          <option value="last7">Last 7 Days</option>
          <option value="last30">Last 30 Days</option>
          <option value="thisMonth">This Month</option>
          <option value="lastMonth">Last Month</option>
          <option value="customDateTime">Custom Date &amp; Time</option>
        </select>
      </div>
      {value === 'customDateTime' && (
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="date"
            value={range.startDate}
            onChange={(e) => setRange((r) => ({ ...r, startDate: e.target.value }))}
            aria-label={`${ariaLabel} start date`}
            className="text-xs border border-[#E7E0D3] bg-[#FFFDF9] rounded-lg px-2 py-1"
          />
          <input
            type="time"
            value={range.startTime}
            onChange={(e) => setRange((r) => ({ ...r, startTime: e.target.value }))}
            aria-label={`${ariaLabel} start time`}
            className="text-xs border border-[#E7E0D3] bg-[#FFFDF9] rounded-lg px-2 py-1"
          />
          <span className="text-[11px] text-[#57534E]">to</span>
          <input
            type="date"
            value={range.endDate}
            onChange={(e) => setRange((r) => ({ ...r, endDate: e.target.value }))}
            aria-label={`${ariaLabel} end date`}
            className="text-xs border border-[#E7E0D3] bg-[#FFFDF9] rounded-lg px-2 py-1"
          />
          <input
            type="time"
            value={range.endTime}
            onChange={(e) => setRange((r) => ({ ...r, endTime: e.target.value }))}
            aria-label={`${ariaLabel} end time`}
            className="text-xs border border-[#E7E0D3] bg-[#FFFDF9] rounded-lg px-2 py-1"
          />
          <button
            type="button"
            onClick={() => onApplyCustom(range)}
            className="px-2.5 py-1 rounded-lg bg-[#141414] text-[#FAF7F2] text-xs font-semibold hover:bg-[#27272A]"
          >
            Apply
          </button>
        </div>
      )}
    </div>
  );
}

export function UnifiedDashboard() {
  const { user, dropdowns } = useAuth();
  const toast = useToast();
  const firstName = (user?.displayName || user?.email || 'User').split(/[\s@]+/)[0];

  const [datePreset, setDatePreset] = useState('all');
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    startTime: '',
    endTime: '',
    supportReason: '',
    application: '',
    permitType: '',
    fileStatus: '',
    supportedBy: '',
  });
  const [trendMode, setTrendMode] = useState('day'); // 'day' | 'month'
  const [kindMode, setKindMode] = useState('permit'); // 'permit' | 'reason'

  const [summary, setSummary] = useState(() => getCachedResult('getDashboardSummary', filters));
  const [charts, setCharts] = useState(() => getCachedResult('getChartData', filters));
  const [empAnalytics, setEmpAnalytics] = useState(
    () => getCachedResult('getEmployeeAnalytics', filters) || { supportPerformance: [], assignedPerformance: [] }
  );
  const [empTab, setEmpTab] = useState('supported');
  const [empDatePreset, setEmpDatePreset] = useState(null);
  const [empAnalyticsOverride, setEmpAnalyticsOverride] = useState(null);
  const [hoveredEmp, setHoveredEmp] = useState(null);
  const [selectedEmpModal, setSelectedEmpModal] = useState(null);
  const [empModalYear, setEmpModalYear] = useState(CURRENT_YEAR);
  const [empModalMonth, setEmpModalMonth] = useState('all');
  const [trackQuery, setTrackQuery] = useState('');
  const [trackStatus, setTrackStatus] = useState('');
  const [trackPermit, setTrackPermit] = useState('');
  const [trackDatePreset, setTrackDatePreset] = useState(null);
  const [trackDateRange, setTrackDateRange] = useState(null);
  const [trackPage, setTrackPage] = useState(1);
  const [trackData, setTrackData] = useState({ items: [], total: 0, totalPages: 1 });
  const [trackLoading, setTrackLoading] = useState(true);
  const [expandedTrackFile, setExpandedTrackFile] = useState(null);
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [hoveredIssue, setHoveredIssue] = useState(null);
  const [selectedPermit, setSelectedPermit] = useState(null);
  const [hoveredPermit, setHoveredPermit] = useState(null);
  const [issueYear, setIssueYear] = useState(CURRENT_YEAR);
  const [issueMatrixYear, setIssueMatrixYear] = useState('3m');
  const [issueSectionTab, setIssueSectionTab] = useState('monthly');
  const [proposalMatrixYear, setProposalMatrixYear] = useState('3m');
  const [proposalSectionTab, setProposalSectionTab] = useState('monthly');
  const [permitMatrixYear, setPermitMatrixYear] = useState('3m');
  const [permitSectionTab, setPermitSectionTab] = useState('monthly');
  const [empMatrixYear, setEmpMatrixYear] = useState('3m');
  const [empSectionTab, setEmpSectionTab] = useState('monthly');
  const [issueFilesModal, setIssueFilesModal] = useState(null);
  const [issueMonth, setIssueMonth] = useState('all');
  const [permitYear, setPermitYear] = useState(CURRENT_YEAR);
  const [permitMonth, setPermitMonth] = useState('all');
  const [issueDatePreset, setIssueDatePreset] = useState(null);
  const [issueChartsOverride, setIssueChartsOverride] = useState(null);
  const [permitDatePreset, setPermitDatePreset] = useState(null);
  const [permitChartsOverride, setPermitChartsOverride] = useState(null);
  const [proposalDatePreset, setProposalDatePreset] = useState(null);
  const [proposalChartsOverride, setProposalChartsOverride] = useState(null);
  const [hoveredProposal, setHoveredProposal] = useState(null);
  const [selectedProposal, setSelectedProposal] = useState(null);
  const [proposalYear, setProposalYear] = useState(CURRENT_YEAR);
  const [proposalMonth, setProposalMonth] = useState('all');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [proposalPermitFilter, setProposalPermitFilter] = useState(null);
  const [permitIssueFilter, setPermitIssueFilter] = useState(null);
  const [issuePermitFilter, setIssuePermitFilter] = useState(null);
  const [highlightedSection, setHighlightedSection] = useState(null);
  const [highlightedFilters, setHighlightedFilters] = useState(false);
  const [highlightedKpi, setHighlightedKpi] = useState(null);
  const [highlightedTrackFile, setHighlightedTrackFile] = useState(null);
  const pendingDrilldownRef = useRef(null);
  const [lastSyncedAt, setLastSyncedAt] = useState(() => new Date());
  const [loading, setLoading] = useState(
    () => !getCachedResult('getDashboardBundle', { filters, tracking: { page: 1, pageSize: 15 } })
  );

  const options = dropdowns?.options || {};
  const employees = useMemo(
    () =>
      (dropdowns?.employees || []).filter(
        (e) => e.role !== 'super_admin' && e.role !== 'reviewer' && e.role !== 'read_only'
      ),
    [dropdowns?.employees]
  );

  const loadData = useCallback(async (forceRefresh = false) => {
    const bundlePayload = { filters, tracking: { page: 1, pageSize: 15 } };
    const cachedBundle = forceRefresh ? null : getCachedResult('getDashboardBundle', bundlePayload);
    if (cachedBundle) {
      setSummary(cachedBundle.summary);
      setCharts(cachedBundle.charts);
      setEmpAnalytics(cachedBundle.employeeAnalytics || { supportPerformance: [], assignedPerformance: [] });
      if (cachedBundle.tracking) {
        setTrackData({
          items: cachedBundle.tracking.items || [],
          total: cachedBundle.tracking.total || 0,
          totalPages: cachedBundle.tracking.totalPages || 1,
        });
        setTrackLoading(false);
      }
      setLoading(false);
      return;
    }

    setLoading(true);
    setTrackLoading(true);
    try {
      const bundle = await api.getDashboardBundle(bundlePayload);
      setSummary(bundle.summary);
      setCharts(bundle.charts);
      setEmpAnalytics(bundle.employeeAnalytics || { supportPerformance: [], assignedPerformance: [] });
      if (bundle.tracking) {
        setTrackData({
          items: bundle.tracking.items || [],
          total: bundle.tracking.total || 0,
          totalPages: bundle.tracking.totalPages || 1,
        });
        setTrackLoading(false);
      }
      setLastSyncedAt(new Date());
    } catch (err) {
      if (String(err?.message || '').includes('Unknown action: getDashboardBundle')) {
        try {
          const [sumRes, empRes] = await Promise.all([
            api.getDashboardSummary(filters),
            api.getEmployeeAnalytics(filters).catch(() => ({ supportPerformance: [], assignedPerformance: [] })),
          ]);
          const [chartRes, trackRes] = await Promise.all([
            api.getChartData(filters),
            api.searchTicket({ ...filters, groupByFile: true, sortBy: 'startDate', sortDir: 'desc', page: 1, pageSize: 15 }),
          ]);
          setSummary(sumRes);
          setEmpAnalytics(empRes);
          setCharts(chartRes);
          setTrackData({
            items: trackRes?.items || [],
            total: trackRes?.total || 0,
            totalPages: trackRes?.totalPages || 1,
          });
          setTrackLoading(false);
          return;
        } catch (fallbackErr) {
          toast.error(fallbackErr.message || 'Failed to load dashboard.');
        }
      } else {
        toast.error(err.message || 'Failed to load dashboard.');
      }
      setTrackLoading(false);
    } finally {
      setLoading(false);
    }
  }, [filters, toast]);

  const openIssueFilesModal = useCallback(
    async (issueName, year, month = 'all') => {
      const mIdx = month !== 'all' ? MONTHS_LIST.indexOf(month) : -1;
      let startDate = filters.startDate || '';
      let endDate = filters.endDate || '';
      if (year && year !== 'all') {
        if (mIdx >= 0) {
          const mm = String(mIdx + 1).padStart(2, '0');
          const lastDay = new Date(Number(year), mIdx + 1, 0).getDate();
          startDate = `${year}-${mm}-01`;
          endDate = `${year}-${mm}-${String(lastDay).padStart(2, '0')}`;
        } else if (year === '2026') {
          startDate = '2026-10-01';
          endDate = '2026-12-31';
        } else {
          startDate = `${year}-01-01`;
          endDate = `${year}-12-31`;
        }
      }
      setIssueFilesModal({ issueName, year, month, loading: true, items: [], total: 0 });
      try {
        const res = await api.searchTicket({
          ...filters,
          supportReason: issueName,
          startDate,
          endDate,
          page: 1,
          pageSize: 100,
          sortBy: 'startDate',
          sortDir: 'desc',
        });
        setIssueFilesModal((prev) =>
          prev && prev.issueName === issueName
            ? { ...prev, loading: false, items: res?.items || [], total: res?.total || 0 }
            : prev
        );
      } catch (err) {
        toast.error(err.message || 'Failed to load issue files.');
        setIssueFilesModal((prev) => (prev ? { ...prev, loading: false } : null));
      }
    },
    [filters, toast]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastSyncedAt.getTime() > 5 * 60 * 1000) {
        invalidateReadCache();
        loadData(true);
      }
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [lastSyncedAt, loadData]);

  const loadTrackingFiles = useCallback(async () => {
    setTrackLoading(true);
    try {
      const res = await api.searchTicket({
        ...filters,
        ...(trackDateRange || {}),
        query: trackQuery.trim(),
        fileStatus: trackStatus || filters.fileStatus,
        permitType: trackPermit || filters.permitType,
        groupByFile: true,
        sortBy: 'startDate',
        sortDir: 'desc',
        page: trackPage,
        pageSize: 15,
      });
      setTrackData({
        items: res?.items || [],
        total: res?.total || 0,
        totalPages: res?.totalPages || 1,
      });
    } catch (err) {
      toast.error(err.message || 'Failed to load file tracking.');
    } finally {
      setTrackLoading(false);
    }
  }, [filters, trackDateRange, trackQuery, trackStatus, trackPermit, trackPage, toast]);

  useEffect(() => {
    if (!trackQuery.trim() && !trackStatus && !trackPermit && !trackDateRange && trackPage === 1) {
      return undefined;
    }
    const timer = setTimeout(() => {
      loadTrackingFiles();
    }, trackQuery ? 300 : 0);
    return () => clearTimeout(timer);
  }, [loadTrackingFiles, trackQuery, trackStatus, trackPermit, trackDateRange, trackPage]);

  const kpis = summary?.kpis || {};
  const dailyData = charts?.dailyVolume || [];

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('bhoomi:context-sync', {
        detail: {
          dashboard_id: 'overview',
          active_filters: {
            application: filters.application || 'All',
            permit_type: filters.permitType || 'All',
            file_status: filters.fileStatus || 'All',
            support_reason: filters.supportReason || 'All',
            supported_by: filters.supportedBy || 'All',
            date_range: datePreset || 'all',
            start_date: filters.startDate || '',
            end_date: filters.endDate || '',
          },
          visible_metrics: {
            total_files: kpis.totalTickets ?? 0,
            resolved: kpis.resolvedTickets ?? 0,
            pending: kpis.pendingTickets ?? 0,
            in_progress: kpis.inProgressTickets ?? 0,
            resolution_rate_pct: kpis.resolutionRate ?? 0,
            sla_compliance_pct: kpis.slaAchievementPct ?? 0,
            sla_breached: kpis.slaBreachedTickets ?? 0,
            avg_resolution_hours: kpis.avgResolutionTime ?? 0,
            resubmissions: kpis.totalResubmissions ?? 0,
          },
          selected_chart: { trendMode, kindMode },
        },
      })
    );
  }, [filters, datePreset, kpis, trendMode, kindMode]);

  useEffect(() => {
    const applyActions = (actions) => {
      if (!Array.isArray(actions) || actions.length === 0) return;
      const presetMap = {
        all: 'all',
        today: 'today',
        yesterday: 'yesterday',
        last_7_days: 'last7',
        last7: 'last7',
        last_30_days: 'last30',
        last30: 'last30',
        this_month: 'thisMonth',
        thisMonth: 'thisMonth',
        last_month: 'lastMonth',
        lastMonth: 'lastMonth',
      };

      for (const act of actions) {
        if (act.type === 'apply_filter' && act.payload) {
          setHighlightedFilters(true);
          setTimeout(() => setHighlightedFilters(false), 2600);
          const p = act.payload;
          const matchOption = (val, list) => {
            const s = String(val || '').trim();
            if (!s || s.toLowerCase() === 'all') return '';
            if (!Array.isArray(list) || list.length === 0) return s;
            const exact = list.find((o) => String(o).toLowerCase() === s.toLowerCase());
            if (exact) return exact;
            const partial = list.find((o) => String(o).toLowerCase().includes(s.toLowerCase()) || s.toLowerCase().includes(String(o).toLowerCase()));
            return partial || s;
          };
          const appOpts = options['Application'] || options.application || [];
          const permitOpts = options['Permit Type'] || options.permitType || [];
          const statusOpts = options['File Status'] || options.fileStatus || ['Pending', 'In Progress', 'Resolved', 'On Hold'];
          const reasonOpts = options['Scrutiny Support Reason'] || options['Scruitny Support Reason'] || options.supportReason || [];
          const empOpts = employees.map((e) => e.name);

          setFilters((prev) => {
            const next = { ...prev };
            if ('application' in p) next.application = matchOption(p.application, appOpts);
            if ('permit_type' in p) next.permitType = matchOption(p.permit_type, permitOpts);
            if ('permitType' in p) next.permitType = matchOption(p.permitType, permitOpts);
            if ('file_status' in p) next.fileStatus = matchOption(p.file_status, statusOpts);
            if ('fileStatus' in p) next.fileStatus = matchOption(p.fileStatus, statusOpts);
            if ('support_reason' in p) next.supportReason = matchOption(p.support_reason, reasonOpts);
            if ('supportReason' in p) next.supportReason = matchOption(p.supportReason, reasonOpts);
            if ('supported_by' in p) next.supportedBy = matchOption(p.supported_by, empOpts);
            if ('supportedBy' in p) next.supportedBy = matchOption(p.supportedBy, empOpts);
            return next;
          });
        } else if (act.type === 'change_date_range' && (act.payload?.date_range || act.payload?.start_date || act.payload?.end_date)) {
          setHighlightedFilters(true);
          setTimeout(() => setHighlightedFilters(false), 2600);
          if (act.payload.start_date || act.payload.end_date) {
            setDatePreset('customRange');
            setFilters((prev) => ({
              ...prev,
              startDate: act.payload.start_date || '',
              endDate: act.payload.end_date || '',
              startTime: '',
              endTime: '',
            }));
          } else {
            const mapped = presetMap[act.payload.date_range] || 'all';
            setDatePreset(mapped);
            const range = getDateRangeForPreset(mapped);
            if (range) {
              setFilters((prev) => ({ ...prev, ...range }));
            }
          }
        } else if (act.type === 'reset_filters') {
          setHighlightedFilters(true);
          setTimeout(() => setHighlightedFilters(false), 2600);
          setDatePreset('all');
          setFilters({
            startDate: '',
            endDate: '',
            startTime: '',
            endTime: '',
            supportReason: '',
            application: '',
            permitType: '',
            fileStatus: '',
            supportedBy: '',
          });
        } else if (act.type === 'change_chart_type' && act.payload?.chart_type) {
          setTrendMode(act.payload.chart_type === 'bar' ? 'month' : 'day');
        } else if (act.type === 'focus_section' && act.payload?.section) {
          const { section, tab, item_name: itemName, show_files: showFiles, highlight_only: highlightOnly } = act.payload;
          if (tab && ['monthly', 'summary', 'chart'].includes(tab)) {
            if (section === 'issues') setIssueSectionTab(tab);
            if (section === 'proposals') setProposalSectionTab(tab);
            if (section === 'permits') setPermitSectionTab(tab);
            if (section === 'employees') setEmpSectionTab(tab);
          }

          setTimeout(() => {
            const el = document.getElementById(`section-${section}`);
            if (el) {
              el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              setHighlightedSection(section);
              setTimeout(() => setHighlightedSection((cur) => (cur === section ? null : cur)), 2800);
            }
          }, 80);

          if (section === 'kpis') {
            const kpiAlias = {
              total_files: 'total_files',
              total_tickets: 'total_files',
              resolved: 'resolved',
              resolution_rate: 'resolved',
              pending: 'pending',
              resubmissions: 'pending',
              in_progress: 'in_progress',
              avg_resolution_time: 'in_progress',
              sla_compliance: 'sla_compliance',
              sla_breached: 'sla_compliance',
            };
            const targetKpi = itemName ? kpiAlias[String(itemName).toLowerCase()] : null;
            if (targetKpi) {
              setHighlightedKpi(targetKpi);
              setTimeout(() => setHighlightedKpi((cur) => (cur === targetKpi ? null : cur)), 3200);
            } else {
              const seq = ['total_files', 'resolved', 'pending', 'in_progress', 'sla_compliance'];
              seq.forEach((k, idx) => {
                setTimeout(() => setHighlightedKpi(k), idx * 550);
              });
              setTimeout(() => setHighlightedKpi(null), seq.length * 550 + 400);
            }
          }

          if (itemName) {
            const q = String(itemName).trim().toLowerCase();
            if (section === 'issues') {
              const issues = charts?.supportReasonDistribution || [];
              const found = issues.find((i) => String(i.name || '').toLowerCase().includes(q));
              if (!charts && !showFiles) {
                pendingDrilldownRef.current = { section, itemName, showFiles, highlightOnly };
              } else {
                const resolvedName = found?.name || itemName;
                setHoveredIssue(resolvedName);
                setTimeout(() => setHoveredIssue((cur) => (cur === resolvedName ? null : cur)), 4500);
                if (!highlightOnly) {
                  if (showFiles) {
                    openIssueFilesModal(resolvedName, issueMatrixYear === '3m' ? 'all' : issueMatrixYear);
                  } else {
                    setIssueYear(CURRENT_YEAR);
                    setIssueMonth('all');
                    setSelectedIssue(found || { name: resolvedName, value: 0 });
                  }
                }
              }
            } else if (section === 'permits') {
              const permits = charts?.permitTypeDistribution || [];
              const found = permits.find((p) => String(p.name || '').toLowerCase().includes(q));
              if (found) {
                setHoveredPermit(found.name);
                setTimeout(() => setHoveredPermit((cur) => (cur === found.name ? null : cur)), 4500);
                if (!highlightOnly) {
                  setPermitYear(CURRENT_YEAR);
                  setPermitMonth('all');
                  setSelectedPermit(found);
                }
              } else if (!charts) {
                pendingDrilldownRef.current = { section, itemName, showFiles, highlightOnly };
              }
            } else if (section === 'proposals') {
              const proposals = charts?.proposalCategoryDistribution || [];
              const found = proposals.find((p) => String(p.name || '').toLowerCase().includes(q));
              if (found) {
                setHoveredProposal(found.name);
                setTimeout(() => setHoveredProposal((cur) => (cur === found.name ? null : cur)), 4500);
                if (!highlightOnly) {
                  setProposalYear(CURRENT_YEAR);
                  setProposalMonth('all');
                  setSelectedProposal(found);
                }
              } else if (!charts) {
                pendingDrilldownRef.current = { section, itemName, showFiles, highlightOnly };
              }
            } else if (section === 'employees') {
              const emps = empAnalytics?.supportPerformance || [];
              const found = emps.find((e) => String(e.employeeName || '').toLowerCase().includes(q));
              if (found) {
                setHoveredEmp(found.employeeName);
                setTimeout(() => setHoveredEmp((cur) => (cur === found.employeeName ? null : cur)), 4500);
                if (!highlightOnly) {
                  setSelectedEmpModal(found);
                }
              } else if (emps.length === 0) {
                pendingDrilldownRef.current = { section, itemName, showFiles, highlightOnly };
              }
            } else if (section === 'tracking') {
              const rows = trackData?.items || [];
              const found = rows.find(
                (r) =>
                  String(r.fileNo || '').toLowerCase().includes(q) ||
                  String(r.ticketNo || '').toLowerCase().includes(q) ||
                  String(r.recordId || '').toLowerCase().includes(q)
              );
              const targetKey = found?.fileNo || found?.recordId || itemName;
              setHighlightedTrackFile(targetKey);
              setTimeout(() => setHighlightedTrackFile((cur) => (cur === targetKey ? null : cur)), 4500);
            }
          }
        }
      }
    };

    if (Array.isArray(window.__bhoomiPendingActions) && window.__bhoomiPendingActions.length > 0) {
      const pending = window.__bhoomiPendingActions;
      window.__bhoomiPendingActions = [];
      applyActions(pending);
    }

    const onUiActions = (e) => applyActions(e.detail);
    const onDataMutated = () => loadData(true);

    window.addEventListener('bhoomi:ui-actions', onUiActions);
    window.addEventListener('bhoomi:data-mutated', onDataMutated);
    return () => {
      window.removeEventListener('bhoomi:ui-actions', onUiActions);
      window.removeEventListener('bhoomi:data-mutated', onDataMutated);
    };
  }, [loadData, charts, empAnalytics, issueMatrixYear, openIssueFilesModal]);

  useEffect(() => {
    const pending = pendingDrilldownRef.current;
    if (!pending) return;
    const q = String(pending.itemName || '').trim().toLowerCase();
    if (pending.section === 'issues' && charts) {
      const found = (charts.supportReasonDistribution || []).find((i) =>
        String(i.name || '').toLowerCase().includes(q)
      );
      pendingDrilldownRef.current = null;
      setIssueYear(CURRENT_YEAR);
      setIssueMonth('all');
      setSelectedIssue(found || { name: pending.itemName, value: 0 });
    } else if (pending.section === 'permits' && charts) {
      const found = (charts.permitTypeDistribution || []).find((p) =>
        String(p.name || '').toLowerCase().includes(q)
      );
      if (found) {
        pendingDrilldownRef.current = null;
        setPermitYear(CURRENT_YEAR);
        setPermitMonth('all');
        setSelectedPermit(found);
      }
    } else if (pending.section === 'proposals' && charts) {
      const found = (charts.proposalCategoryDistribution || []).find((p) =>
        String(p.name || '').toLowerCase().includes(q)
      );
      if (found) {
        pendingDrilldownRef.current = null;
        setProposalYear(CURRENT_YEAR);
        setProposalMonth('all');
        setSelectedProposal(found);
      }
    } else if (pending.section === 'employees' && (empAnalytics?.supportPerformance || []).length > 0) {
      const found = empAnalytics.supportPerformance.find((e) =>
        String(e.employeeName || '').toLowerCase().includes(q)
      );
      if (found) {
        pendingDrilldownRef.current = null;
        setSelectedEmpModal(found);
      }
    }
  }, [charts, empAnalytics]);

  const filesPerDayAvg = useMemo(() => {
    if (dailyData.length === 0) return 0;
    const sum = dailyData.reduce((acc, d) => acc + (d.received || 0), 0);
    return Math.round((sum / dailyData.length) * 10) / 10;
  }, [dailyData]);

  const activeEmpAnalytics = empAnalyticsOverride || empAnalytics;

  const sortedSupportEmployees = useMemo(() => {
    return [...(activeEmpAnalytics.supportPerformance || [])].sort((a, b) =>
      String(a.employeeName || '').localeCompare(String(b.employeeName || ''), undefined, { sensitivity: 'base' })
    );
  }, [activeEmpAnalytics.supportPerformance]);

  const kindData = kindMode === 'permit'
    ? (charts?.permitTypeDistribution || [])
    : (charts?.supportReasonDistribution || []);

  const activeIssueCharts = issueChartsOverride || charts;
  const activePermitCharts = permitChartsOverride || charts;
  const activeProposalCharts = proposalChartsOverride || charts;

  const proposalTypes = activeProposalCharts?.proposalCategoryDistribution || [];
  const proposalTotal = useMemo(
    () => proposalTypes.reduce((sum, item) => sum + (item.value || 0), 0),
    [proposalTypes]
  );
  const selectedProposalMonths = useMemo(() => {
    if (!selectedProposal) return [];
    const byYear = activeProposalCharts?.proposalMonthlyByYear?.[selectedProposal.name];
    return byYear?.[proposalYear] || MONTHS_LIST.map((m) => ({ month: m, count: 0 }));
  }, [selectedProposal, proposalYear, activeProposalCharts]);
  const selectedProposalYearTotal = useMemo(
    () => selectedProposalMonths.reduce((sum, m) => sum + (m.count || 0), 0),
    [selectedProposalMonths]
  );
  const selectedProposalPermits = useMemo(() => {
    if (!selectedProposal) return [];
    return activeProposalCharts?.proposalPermitsByPeriod?.[selectedProposal.name]?.[proposalYear]?.[proposalMonth] || [];
  }, [selectedProposal, proposalYear, proposalMonth, activeProposalCharts]);
  const selectedProposalIssues = useMemo(() => {
    if (!selectedProposal) return [];
    if (proposalPermitFilter) {
      return activeProposalCharts?.proposalPermitIssuesByPeriod?.[selectedProposal.name]?.[proposalPermitFilter]?.[proposalYear]?.[proposalMonth] || [];
    }
    return activeProposalCharts?.proposalIssuesByPeriod?.[selectedProposal.name]?.[proposalYear]?.[proposalMonth] || [];
  }, [selectedProposal, proposalYear, proposalMonth, proposalPermitFilter, activeProposalCharts]);

  const issueTypes = activeIssueCharts?.supportReasonDistribution || [];
  const issueTotal = useMemo(
    () => issueTypes.reduce((sum, item) => sum + (item.value || 0), 0),
    [issueTypes]
  );
  const issueComboData = useMemo(
    () =>
      issueTypes.map((item) => ({
        ...item,
        sharePct: issueTotal > 0 ? Math.round((item.value / issueTotal) * 1000) / 10 : 0,
      })),
    [issueTypes, issueTotal]
  );
  const permitTypes = activePermitCharts?.permitTypeDistribution || [];
  const permitTotal = useMemo(
    () => permitTypes.reduce((sum, item) => sum + (item.value || 0), 0),
    [permitTypes]
  );
  const permitMonthlyMap = activePermitCharts?.permitMonthlyBreakdown || {};
  const permitMonthlyByYear = activePermitCharts?.permitMonthlyByYear || {};
  const permitTopIssuesMap = activePermitCharts?.permitTopIssues || {};
  const permitIssuesByPeriod = activePermitCharts?.permitIssuesByPeriod || {};
  const permitProposalsByPeriod = activePermitCharts?.permitProposalsByPeriod || {};
  const issueTopPermitsMap = activeIssueCharts?.issueTopPermits || {};
  const issuePermitsByPeriod = activeIssueCharts?.issuePermitsByPeriod || {};
  const issueProposalsByPeriod = activeIssueCharts?.issueProposalsByPeriod || {};
  const selectedIssuePermits = useMemo(() => {
    if (!selectedIssue) return [];
    const byPeriod = issuePermitsByPeriod[selectedIssue.name]?.[issueYear]?.[issueMonth];
    if (byPeriod !== undefined) return byPeriod;
    if (issuePermitsByPeriod[selectedIssue.name]) return [];
    return issueYear === 'all' && issueMonth === 'all' ? (issueTopPermitsMap[selectedIssue.name] || []) : [];
  }, [selectedIssue, issueYear, issueMonth, issuePermitsByPeriod, issueTopPermitsMap]);
  const selectedIssueProposals = useMemo(() => {
    if (!selectedIssue) return [];
    if (issuePermitFilter) {
      return activeIssueCharts?.issuePermitProposalsByPeriod?.[selectedIssue.name]?.[issuePermitFilter]?.[issueYear]?.[issueMonth] || [];
    }
    return issueProposalsByPeriod[selectedIssue.name]?.[issueYear]?.[issueMonth] || [];
  }, [selectedIssue, issueYear, issueMonth, issuePermitFilter, issueProposalsByPeriod, activeIssueCharts]);
  const selectedPermitMonths = useMemo(() => {
    if (!selectedPermit) return [];
    if (permitYear === 'all') {
      return permitMonthlyMap[selectedPermit.name] || MONTHS_LIST.map((m) => ({ month: m, count: 0 }));
    }
    return (
      permitMonthlyByYear[selectedPermit.name]?.[permitYear] ||
      MONTHS_LIST.map((m) => ({ month: m, count: 0 }))
    );
  }, [selectedPermit, permitYear, permitMonthlyMap, permitMonthlyByYear]);
  const selectedPermitYearTotal = useMemo(
    () => selectedPermitMonths.reduce((sum, m) => sum + (m.count || 0), 0),
    [selectedPermitMonths]
  );
  const selectedPermitIssues = useMemo(() => {
    if (!selectedPermit) return [];
    const byPeriod = permitIssuesByPeriod[selectedPermit.name]?.[permitYear]?.[permitMonth];
    if (byPeriod !== undefined) return byPeriod;
    if (permitIssuesByPeriod[selectedPermit.name]) return [];
    return permitYear === 'all' && permitMonth === 'all' ? (permitTopIssuesMap[selectedPermit.name] || []) : [];
  }, [selectedPermit, permitYear, permitMonth, permitIssuesByPeriod, permitTopIssuesMap]);
  const selectedPermitProposals = useMemo(() => {
    if (!selectedPermit) return [];
    if (permitIssueFilter) {
      return activePermitCharts?.permitIssueProposalsByPeriod?.[selectedPermit.name]?.[permitIssueFilter]?.[permitYear]?.[permitMonth] || [];
    }
    return permitProposalsByPeriod[selectedPermit.name]?.[permitYear]?.[permitMonth] || [];
  }, [selectedPermit, permitYear, permitMonth, permitIssueFilter, permitProposalsByPeriod, activePermitCharts]);
  const issueMonthlyMap = activeIssueCharts?.issueMonthlyBreakdown || {};
  const issueMonthlyByYear = activeIssueCharts?.issueMonthlyByYear || {};
  const availableYears = useMemo(() => {
    const base = new Set(['2025', '2026', '2027', CURRENT_YEAR, ...(charts?.availableYears || [])]);
    return Array.from(base).sort();
  }, [charts?.availableYears]);
  const getPeriodMonthSlots = (periodVal) => {
    if (periodVal === '3m') {
      const now = new Date();
      const curYr = now.getFullYear();
      const curM = now.getMonth();
      const slots = [];
      for (let offset = 2; offset >= 0; offset -= 1) {
        const dt = new Date(curYr, curM - offset, 1);
        const yr = String(dt.getFullYear());
        const mn = MONTHS_LIST[dt.getMonth()];
        slots.push({ key: `${yr}-${mn}`, year: yr, month: mn, label: `${mn} '${yr.slice(2)}` });
      }
      return slots;
    }
    return MONTHS_LIST.map((mn) => ({
      key: `${periodVal}-${mn}`,
      year: periodVal,
      month: mn,
      label: mn,
    }));
  };

  const buildMonthlyMatrix = (names, byYear, slots, preserveOrder = false) => {
    const rows = names.map((name) => {
      const counts = slots.map((slot) => {
        const yearArr = byYear?.[name]?.[slot.year] || [];
        const found = yearArr.find((m) => m.month === slot.month);
        return found ? (found.count || 0) : 0;
      });
      const total = counts.reduce((sum, c) => sum + c, 0);
      return { name, counts, total };
    });
    if (!preserveOrder) {
      rows.sort((a, b) => b.total - a.total);
    }
    const colTotals = slots.map((_, idx) => rows.reduce((sum, r) => sum + (r.counts[idx] || 0), 0));
    return { rows, colTotals };
  };

  const issueMatrixSlots = useMemo(() => getPeriodMonthSlots(issueMatrixYear), [issueMatrixYear]);
  const issueMatrixMonths = useMemo(() => issueMatrixSlots.map((s) => s.label), [issueMatrixSlots]);
  const issueMatrix = useMemo(() => {
    const names = (charts?.supportReasonDistribution || []).map((r) => r.name);
    return buildMonthlyMatrix(names, charts?.issueMonthlyByYear, issueMatrixSlots);
  }, [charts?.supportReasonDistribution, charts?.issueMonthlyByYear, issueMatrixSlots]);
  const issueMatrixRows = issueMatrix.rows;
  const issueMatrixColTotals = issueMatrix.colTotals;

  const proposalMatrixSlots = useMemo(() => getPeriodMonthSlots(proposalMatrixYear), [proposalMatrixYear]);
  const proposalMatrixMonths = useMemo(() => proposalMatrixSlots.map((s) => s.label), [proposalMatrixSlots]);
  const proposalMatrix = useMemo(() => {
    const names = (charts?.proposalCategoryDistribution || []).map((r) => r.name);
    return buildMonthlyMatrix(names, charts?.proposalMonthlyByYear, proposalMatrixSlots);
  }, [charts?.proposalCategoryDistribution, charts?.proposalMonthlyByYear, proposalMatrixSlots]);

  const permitMatrixSlots = useMemo(() => getPeriodMonthSlots(permitMatrixYear), [permitMatrixYear]);
  const permitMatrixMonths = useMemo(() => permitMatrixSlots.map((s) => s.label), [permitMatrixSlots]);
  const permitMatrix = useMemo(() => {
    const names = (charts?.permitTypeDistribution || []).map((r) => r.name);
    return buildMonthlyMatrix(names, charts?.permitMonthlyByYear, permitMatrixSlots);
  }, [charts?.permitTypeDistribution, charts?.permitMonthlyByYear, permitMatrixSlots]);

  const empMatrixSlots = useMemo(() => getPeriodMonthSlots(empMatrixYear), [empMatrixYear]);
  const empMatrixMonths = useMemo(() => empMatrixSlots.map((s) => s.label), [empMatrixSlots]);
  const empMatrix = useMemo(() => {
    const names = (empAnalytics?.supportPerformance || [])
      .map((e) => e.employeeName)
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
    return buildMonthlyMatrix(names, empAnalytics?.empMonthlyByYear, empMatrixSlots, true);
  }, [empAnalytics?.supportPerformance, empAnalytics?.empMonthlyByYear, empMatrixSlots]);

  const renderThreeMonthTrendPanel = ({
    months,
    colTotals,
    label,
    gradId,
    positiveIsGood = false,
    variant = 'area',
    neutralBadge = false,
  }) => {
    const data = months.map((mn, i) => ({
      month: mn,
      count: colTotals[i] || 0,
    }));
    const total3M = colTotals.reduce((a, b) => a + (b || 0), 0);
    const avgPerMonth = months.length > 0 ? Math.round(total3M / months.length) : 0;
    let peakIdx = 0;
    colTotals.forEach((v, i) => {
      if ((v || 0) > (colTotals[peakIdx] || 0)) peakIdx = i;
    });
    const peakMonth = months[peakIdx] || '—';
    const peakVal = colTotals[peakIdx] || 0;
    const latestMonth = months[months.length - 1] || '—';
    const prev = colTotals.length >= 2 ? colTotals[colTotals.length - 2] : 0;
    const curr = colTotals.length >= 1 ? colTotals[colTotals.length - 1] : 0;
    const delta = curr - prev;

    let strokeColor = neutralBadge ? '#2563EB' : '#4F46E5';
    if (!neutralBadge) {
      if (delta > 0) strokeColor = positiveIsGood ? '#059669' : '#DC2626';
      else if (delta < 0) strokeColor = positiveIsGood ? '#DC2626' : '#059669';
    }

    const subtitleByVariant = {
      area: `${months[0]} – ${months[months.length - 1]} Spike Analysis`,
      bar: `${months[0]} – ${months[months.length - 1]} Monthly Comparison`,
      donut: `${months[0]} – ${months[months.length - 1]} Monthly Share`,
      line: `${months[0]} – ${months[months.length - 1]} Files Solved Trend`,
    };
    const monthColors = ['#6366F1', '#0EA5E9', '#10B981'];

    const renderTooltip = ({ active, payload }) => {
      if (!active || !payload || !payload.length) return null;
      const p = payload[0]?.payload;
      if (!p) return null;
      return (
        <div className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-3 py-2 shadow-lg text-xs">
          <div className="font-bold text-slate-900">{p.month}</div>
          <div className="text-slate-600 mt-0.5">
            Total Files: <strong className="text-slate-900 tabular-nums">{Number(p.count || 0).toLocaleString()}</strong>
          </div>
        </div>
      );
    };

    return (
      <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/40 p-4 flex flex-col gap-3 h-full">
        <div className="flex items-center justify-between gap-2 min-h-[38px]">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-[#141414] truncate" title={label}>
              {label}
            </div>
            <div className="text-[11px] font-medium text-[#57534E] mt-0.5 truncate">
              {subtitleByVariant[variant] || subtitleByVariant.area}
            </div>
          </div>
          <span className="shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums bg-white text-[#141414] border border-[#E7E0D3]">
            Total: {total3M.toLocaleString()}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg border border-[#E7E0D3] bg-white px-2.5 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">Peak Month</div>
            <div className="text-xs font-bold text-[#141414] mt-0.5 tabular-nums">
              {peakMonth} <span className="text-blue-700">({peakVal.toLocaleString()})</span>
            </div>
          </div>
          <div className="rounded-lg border border-[#E7E0D3] bg-white px-2.5 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">Monthly Avg</div>
            <div className="text-xs font-bold text-[#141414] mt-0.5 tabular-nums">
              {avgPerMonth.toLocaleString()} / mo
            </div>
          </div>
          <div className="rounded-lg border border-[#E7E0D3] bg-white px-2.5 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">{latestMonth} Files</div>
            <div className="text-xs font-bold text-[#141414] mt-0.5 tabular-nums">
              {curr.toLocaleString()}
            </div>
          </div>
        </div>

        <div className="w-full flex-1 min-h-[240px] relative">
          {variant === 'donut' && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">Total</span>
              <span className="text-lg font-bold tabular-nums text-[#141414]">{total3M.toLocaleString()}</span>
            </div>
          )}
          <ResponsiveContainer width="100%" height="100%">
            {variant === 'bar' ? (
              <BarChart data={data} margin={{ top: 20, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7E0D3" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 12, fill: '#1C1917', fontWeight: 600 }}
                  axisLine={{ stroke: '#E7E0D3' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  width={46}
                  tick={{ fontSize: 11, fill: '#57534E' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={renderTooltip} />
                <Bar dataKey="count" barSize={44} radius={[8, 8, 0, 0]}>
                  <LabelList
                    dataKey="count"
                    position="top"
                    offset={6}
                    formatter={(v) => Number(v || 0).toLocaleString()}
                    style={{ fontSize: 11, fontWeight: 700, fill: '#141414' }}
                  />
                  {data.map((entry, idx) => (
                    <Cell key={entry.month} fill={monthColors[idx % monthColors.length]} />
                  ))}
                </Bar>
              </BarChart>
            ) : variant === 'donut' ? (
              <PieChart>
                <Pie
                  data={data}
                  dataKey="count"
                  nameKey="month"
                  cx="50%"
                  cy="46%"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={3}
                >
                  {data.map((entry, idx) => (
                    <Cell key={entry.month} fill={monthColors[idx % monthColors.length]} stroke="#FFFFFF" strokeWidth={2} />
                  ))}
                </Pie>
                <Tooltip content={renderTooltip} />
                <Legend
                  verticalAlign="bottom"
                  height={26}
                  formatter={(value) => {
                    const found = data.find((d) => d.month === value);
                    return <span className="text-xs font-semibold text-[#141414]">{value}: {(found?.count || 0).toLocaleString()}</span>;
                  }}
                />
              </PieChart>
            ) : variant === 'line' ? (
              <AreaChart data={data} margin={{ top: 22, right: 20, left: 0, bottom: 4 }}>
                <defs>
                  <linearGradient id={`${gradId}_smooth`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.26} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7E0D3" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 12, fill: '#1C1917', fontWeight: 600 }}
                  axisLine={{ stroke: '#E7E0D3' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  width={46}
                  tick={{ fontSize: 11, fill: '#57534E' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={renderTooltip} />
                <Area
                  type="monotone"
                  dataKey="count"
                  stroke="#2563EB"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill={`url(#${gradId}_smooth)`}
                  dot={{ r: 5, fill: '#2563EB', stroke: '#FFFFFF', strokeWidth: 2 }}
                  activeDot={{ r: 7, fill: '#1D4ED8', stroke: '#FFFFFF', strokeWidth: 2 }}
                >
                  <LabelList
                    dataKey="count"
                    position="top"
                    offset={8}
                    formatter={(v) => Number(v || 0).toLocaleString()}
                    style={{ fontSize: 11, fontWeight: 700, fill: '#1E3A8A' }}
                  />
                </Area>
              </AreaChart>
            ) : (
              <AreaChart data={data} margin={{ top: 20, right: 20, left: 0, bottom: 4 }}>
                <defs>
                  <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={strokeColor} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={strokeColor} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7E0D3" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 12, fill: '#1C1917', fontWeight: 600 }}
                  axisLine={{ stroke: '#E7E0D3' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  width={46}
                  tick={{ fontSize: 11, fill: '#57534E' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={renderTooltip} />
                <Area
                  type="linear"
                  dataKey="count"
                  stroke={strokeColor}
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill={`url(#${gradId})`}
                  dot={{ r: 5, fill: strokeColor, stroke: '#FFFFFF', strokeWidth: 2 }}
                  activeDot={{ r: 7, fill: strokeColor, stroke: '#FFFFFF', strokeWidth: 2 }}
                >
                  <LabelList
                    dataKey="count"
                    position="top"
                    offset={8}
                    formatter={(v) => Number(v || 0).toLocaleString()}
                    style={{ fontSize: 11, fontWeight: 700, fill: '#141414' }}
                  />
                </Area>
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>
    );
  };

  const renderSectionTabHeaderControls = ({
    tab,
    setTab,
    year,
    setYear,
    datePresetVal,
    onPresetChange,
    onApplyCustom,
    dateAriaLabel,
    yearAriaLabel,
  }) => (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center gap-1 bg-[#FAF7F2] p-1 rounded-xl border border-[#E7E0D3]">
        {[
          { key: 'monthly', label: 'Monthly' },
          { key: 'chart', label: 'Charts' },
          { key: 'summary', label: 'Summary' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              tab === item.key ? 'bg-[#141414] text-[#FAF7F2]' : 'text-[#57534E] hover:text-[#141414]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {tab === 'chart' ? (
        <SectionDateControl
          value={datePresetVal}
          onPresetChange={onPresetChange}
          onApplyCustom={onApplyCustom}
          ariaLabel={dateAriaLabel}
        />
      ) : (
        <div className="inline-flex items-center gap-2 bg-[#FAF7F2] border border-[#E7E0D3] rounded-xl px-3 py-1.5">
          <Calendar className="h-3.5 w-3.5 text-[#57534E] shrink-0" />
          <select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            aria-label={yearAriaLabel}
            className="text-xs font-semibold text-[#141414] bg-transparent focus:outline-none cursor-pointer"
          >
            <option value="3m">Last 3 Months</option>
            {availableYears
              .filter((yr) => Number(yr) >= 2026)
              .map((yr) => (
                <option key={yr} value={yr}>Full Year {yr}</option>
              ))}
          </select>
        </div>
      )}
    </div>
  );

  const renderMonthlyOrSummaryBody = ({
    tab,
    months,
    rows,
    colTotals,
    entityLabel,
    pluralLabel,
    emptyTitle,
    useThresholds = true,
    chartVariant = 'area',
    sectionKind = 'generic',
    empDetailsList = [],
    hoveredRowName,
    setHoveredRowName,
    onRowClick,
  }) => {
    if (loading) {
      return (
        <div className="p-5 space-y-2.5 animate-pulse">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-9 bg-slate-100 rounded" />)}
        </div>
      );
    }
    if (rows.length === 0) {
      return <div className="p-6"><EmptyState title={emptyTitle} /></div>;
    }

    if (tab === 'summary') {
      const grandTotal = colTotals.reduce((a, b) => a + b, 0);
      const sortedForSummary = [...rows].sort((a, b) => b.total - a.total);
      const topItem = sortedForSummary[0];
      let peakIdx = 0;
      colTotals.forEach((v, i) => {
        if (v > (colTotals[peakIdx] || 0)) peakIdx = i;
      });
      const peakMonth = months[peakIdx];
      const peakCount = colTotals[peakIdx] || 0;

      if (sectionKind === 'employee') {
        const empMap = {};
        empDetailsList.forEach((e) => {
          empMap[e.employeeName] = e;
        });
        const activeEmpCount = sortedForSummary.filter((r) => r.total > 0).length;
        const totalHandledAll = empDetailsList.reduce((s, e) => s + (e.totalHandled || 0), 0);
        const totalResolvedAll = empDetailsList.reduce((s, e) => s + (e.resolvedTickets || 0), 0);
        const teamResRate = totalHandledAll > 0 ? Math.round((totalResolvedAll / totalHandledAll) * 1000) / 10 : 0;
        const empWithTime = empDetailsList.filter((e) => (e.avgResolutionTime || 0) > 0);
        const avgResTime =
          empWithTime.length > 0
            ? Math.round((empWithTime.reduce((s, e) => s + e.avgResolutionTime, 0) / empWithTime.length) * 100) / 100
            : 0;
        const avgPerEmp = activeEmpCount > 0 ? Math.round(grandTotal / activeEmpCount) : 0;

        return (
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/50 p-3">
                <div className="text-[11px] font-semibold uppercase text-[#57534E]">Files Handled ({months[0]}–{months[months.length - 1]})</div>
                <div className="mt-1 text-xl font-bold tabular-nums text-[#141414]">
                  {grandTotal.toLocaleString()}
                </div>
                <div className="text-[11px] text-[#57534E] mt-0.5">
                  Across {activeEmpCount} active employees
                </div>
              </div>
              <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3">
                <div className="text-[11px] font-semibold uppercase text-blue-700">Top Performer</div>
                <div className="mt-1 text-lg font-bold text-[#141414] truncate" title={topItem?.name}>
                  {topItem?.name || '—'}
                </div>
                <div className="text-[11px] font-semibold text-blue-700 mt-0.5">
                  {(topItem?.total || 0).toLocaleString()} files
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
                <div className="text-[11px] font-semibold uppercase text-emerald-700">Team Resolution Rate</div>
                <div className="mt-1 text-xl font-bold tabular-nums text-emerald-700">
                  {teamResRate}%
                </div>
                <div className="text-[11px] text-emerald-700/80 mt-0.5">
                  {totalResolvedAll.toLocaleString()} of {totalHandledAll.toLocaleString()} resolved
                </div>
              </div>
              <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/50 p-3">
                <div className="text-[11px] font-semibold uppercase text-[#57534E]">Avg / Employee</div>
                <div className="mt-1 text-xl font-bold tabular-nums text-[#141414]">
                  {avgPerEmp.toLocaleString()} files
                </div>
                <div className="text-[11px] text-[#57534E] mt-0.5">
                  Avg resolution: {avgResTime}h
                </div>
              </div>
            </div>

            {topItem && (
              <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/60 px-4 py-2.5 text-xs text-[#57534E] flex flex-wrap items-center justify-between gap-2">
                <span>
                  Top Contributor: <strong className="text-[#141414]">{topItem.name}</strong> —{' '}
                  <strong className="text-blue-700">{topItem.total.toLocaleString()}</strong> files in {months[0]}–{months[months.length - 1]} • Peak Month: <strong className="text-[#141414]">{peakMonth}</strong> ({peakCount.toLocaleString()} files)
                </span>
                <button
                  type="button"
                  onClick={() => onRowClick(topItem)}
                  className="font-semibold text-blue-600 hover:underline cursor-pointer"
                >
                  View Details →
                </button>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-3.5 py-2 font-semibold">Employee Name</th>
                    <th className="px-3.5 py-2 font-semibold text-right">Files ({months[0]}–{months[months.length - 1]})</th>
                    <th className="px-3.5 py-2 font-semibold text-right">Resolved</th>
                    <th className="px-3.5 py-2 font-semibold text-right">Pending / Active</th>
                    <th className="px-3.5 py-2 font-semibold text-right">Avg Time</th>
                    <th className="px-3.5 py-2 font-semibold text-right">SLA %</th>
                    <th className="px-3.5 py-2 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedForSummary.map((r) => {
                    const emp = empMap[r.name] || {};
                    const activePending = (emp.pendingTickets || 0) + (emp.inProgressTickets || 0);
                    return (
                      <tr key={r.name} className="hover:bg-[#FAF7F2]">
                        <td className="px-3.5 py-2 font-semibold text-[#141414]">{r.name}</td>
                        <td className="px-3.5 py-2 text-right font-bold tabular-nums text-[#141414]">
                          {r.total.toLocaleString()}
                        </td>
                        <td className="px-3.5 py-2 text-right tabular-nums text-emerald-700 font-semibold">
                          {(emp.resolvedTickets ?? 0).toLocaleString()}
                        </td>
                        <td className="px-3.5 py-2 text-right tabular-nums text-[#57534E]">
                          {activePending.toLocaleString()}
                        </td>
                        <td className="px-3.5 py-2 text-right tabular-nums text-[#57534E]">
                          {emp.avgResolutionTime ?? 0}h
                        </td>
                        <td className="px-3.5 py-2 text-right tabular-nums font-semibold text-blue-700">
                          {emp.slaAchievementPct ?? 0}%
                        </td>
                        <td className="px-3.5 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => onRowClick(r)}
                            className="font-semibold text-blue-600 hover:underline cursor-pointer"
                          >
                            View Details
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      }

      const avgPerItem = rows.length > 0 ? Math.round(grandTotal / rows.length) : 0;

      return (
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/50 p-3">
              <div className="text-[11px] font-semibold uppercase text-[#57534E]">
                {sectionKind === 'permit' ? 'Total Permits' : 'Total Applications'}
              </div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[#141414]">
                {grandTotal.toLocaleString()}
              </div>
              <div className="text-[11px] text-[#57534E] mt-0.5">
                Across {rows.length} {pluralLabel}
              </div>
            </div>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
              <div className="text-[11px] font-semibold uppercase text-indigo-700">
                {sectionKind === 'permit' ? 'Primary Permit' : 'Leading Category'}
              </div>
              <div className="mt-1 text-base font-bold text-[#141414] truncate" title={sectionKind === 'permit' ? formatPermitLabel(topItem?.name) : topItem?.name}>
                {topItem?.name ? (sectionKind === 'permit' ? formatPermitLabel(topItem.name) : topItem.name) : '—'}
              </div>
              <div className="text-[11px] font-semibold text-indigo-700 mt-0.5">
                {(topItem?.total || 0).toLocaleString()} files
              </div>
            </div>
            <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/50 p-3">
              <div className="text-[11px] font-semibold uppercase text-[#57534E]">Peak Month</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[#141414]">{peakMonth}</div>
              <div className="text-[11px] font-semibold text-blue-700 mt-0.5">
                {peakCount.toLocaleString()} files
              </div>
            </div>
            <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/50 p-3">
              <div className="text-[11px] font-semibold uppercase text-[#57534E]">
                Avg / {entityLabel}
              </div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[#141414]">
                {avgPerItem.toLocaleString()}
              </div>
              <div className="text-[11px] text-[#57534E] mt-0.5">
                files per {entityLabel.toLowerCase()}
              </div>
            </div>
          </div>

          {topItem && (
            <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/60 px-4 py-2.5 text-xs text-[#57534E] flex flex-wrap items-center justify-between gap-2">
              <span>
                Top {entityLabel}: <strong className="text-[#141414]">{sectionKind === 'permit' ? formatPermitLabel(topItem.name) : topItem.name}</strong> —{' '}
                <strong className="text-indigo-700">
                  {topItem.total.toLocaleString()}
                </strong>{' '}
                files
              </span>
              <button
                type="button"
                onClick={() => onRowClick(topItem)}
                className="font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                View Details →
              </button>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2 font-semibold">{entityLabel}</th>
                  <th className="px-3.5 py-2 font-semibold text-right">Files</th>
                  <th className="px-3.5 py-2 font-semibold text-right">Peak Month</th>
                  <th className="px-3.5 py-2 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedForSummary.map((r) => {
                  let rowPeakIdx = 0;
                  (r.counts || []).forEach((v, i) => {
                    if (v > (r.counts[rowPeakIdx] || 0)) rowPeakIdx = i;
                  });
                  const rowPeakMonth = months[rowPeakIdx] || '—';
                  const rowPeakVal = r.counts?.[rowPeakIdx] || 0;
                  return (
                    <tr key={r.name} className="hover:bg-[#FAF7F2]">
                      <td className="px-3.5 py-2 font-medium text-[#141414]">{sectionKind === 'permit' ? formatPermitLabel(r.name) : r.name}</td>
                      <td className="px-3.5 py-2 text-right font-bold tabular-nums text-[#141414]">
                        {r.total.toLocaleString()}
                      </td>
                      <td className="px-3.5 py-2 text-right tabular-nums text-[#57534E]">
                        {rowPeakVal > 0 ? `${rowPeakMonth} (${rowPeakVal.toLocaleString()})` : '—'}
                      </td>
                      <td className="px-3.5 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => onRowClick(r)}
                          className="font-semibold text-blue-600 hover:underline cursor-pointer"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    const activeHoverRow = hoveredRowName ? rows.find((r) => r.name === hoveredRowName) : null;
    const trendTotals = activeHoverRow ? activeHoverRow.counts : colTotals;
    const capPlural = pluralLabel ? `${pluralLabel.charAt(0).toUpperCase()}${pluralLabel.slice(1)}` : 'Items';
    const trendLabel = activeHoverRow ? activeHoverRow.name : `All ${capPlural} Total`;
    const isFullYearView = months.length > 3;

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 items-stretch">
        <div className={`${isFullYearView ? 'lg:col-span-12' : 'lg:col-span-7'} overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white`}>
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-semibold">{entityLabel}</th>
                {months.map((mn) => (
                  <th key={mn} className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                    {mn}
                  </th>
                ))}
                <th className="px-4 py-2.5 font-semibold text-right bg-slate-100/70">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((row) => {
                const isHovered = hoveredRowName === row.name;
                return (
                <tr
                  key={row.name}
                  onMouseEnter={() => setHoveredRowName?.(row.name)}
                  onMouseLeave={() => setHoveredRowName?.(null)}
                  onClick={() => onRowClick(row)}
                  title={`Click to view details for ${row.name}`}
                  className={`cursor-pointer transition-colors ${isHovered ? 'bg-blue-50/80' : 'hover:bg-[#FAF7F2]'}`}
                >
                  <td className="px-4 py-2.5 font-medium text-[#141414]">{sectionKind === 'permit' ? formatPermitLabel(row.name) : row.name}</td>
                  {row.counts.map((cnt, mIdx) => {
                    const mn = months[mIdx];
                    const countColorCls = useThresholds
                      ? cnt > 100
                        ? 'font-bold text-red-600'
                        : cnt > 0
                          ? 'font-semibold text-orange-600'
                          : 'text-slate-400'
                      : cnt > 0
                        ? 'font-semibold text-[#141414]'
                        : 'text-slate-400';
                    return (
                      <td
                        key={mn}
                        className={`px-3 py-2.5 text-right tabular-nums ${countColorCls}`}
                      >
                        {cnt}
                      </td>
                    );
                  })}
                  <td className="px-4 py-2.5 text-right font-bold tabular-nums text-[#141414] bg-slate-50/60">
                    {row.total.toLocaleString()}
                  </td>
                </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-[#141414]">
              <tr>
                <td className="px-4 py-2.5">Total</td>
                {colTotals.map((colSum, mIdx) => (
                  <td key={months[mIdx]} className="px-3 py-2.5 text-right tabular-nums">
                    {colSum.toLocaleString()}
                  </td>
                ))}
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {colTotals.reduce((a, b) => a + b, 0).toLocaleString()}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className={isFullYearView ? 'lg:col-span-12' : 'lg:col-span-5'}>
          {renderThreeMonthTrendPanel({
            months,
            colTotals: trendTotals,
            label: trendLabel,
            gradId: `trendGrad_${entityLabel.replace(/\s+/g, '')}`,
            positiveIsGood: entityLabel === 'Employee Name',
            variant: chartVariant,
            neutralBadge: !useThresholds,
          })}
        </div>
      </div>
    );
  };
  const selectedIssueMonths = useMemo(() => {
    if (!selectedIssue) return [];
    if (issueYear === 'all') {
      return issueMonthlyMap[selectedIssue.name] || MONTHS_LIST.map((m) => ({ month: m, count: 0 }));
    }
    return (
      issueMonthlyByYear[selectedIssue.name]?.[issueYear] ||
      MONTHS_LIST.map((m) => ({ month: m, count: 0 }))
    );
  }, [selectedIssue, issueYear, issueMonthlyMap, issueMonthlyByYear]);
  const selectedIssueYearTotal = useMemo(
    () => selectedIssueMonths.reduce((sum, m) => sum + (m.count || 0), 0),
    [selectedIssueMonths]
  );

  const selectedEmpMonths = useMemo(() => {
    if (!selectedEmpModal) return [];
    const byYear = activeEmpAnalytics?.empMonthlyByYear?.[selectedEmpModal.employeeName];
    return byYear?.[empModalYear] || MONTHS_LIST.map((m) => ({ month: m, count: 0 }));
  }, [selectedEmpModal, empModalYear, activeEmpAnalytics]);

  const selectedEmpYearTotal = useMemo(
    () => selectedEmpMonths.reduce((sum, m) => sum + (m.count || 0), 0),
    [selectedEmpMonths]
  );

  const selectedEmpIssues = useMemo(() => {
    if (!selectedEmpModal) return [];
    return activeEmpAnalytics?.empIssuesByPeriod?.[selectedEmpModal.employeeName]?.[empModalYear]?.[empModalMonth] || [];
  }, [selectedEmpModal, empModalYear, empModalMonth, activeEmpAnalytics]);

  const selectedEmpPermits = useMemo(() => {
    if (!selectedEmpModal) return [];
    return activeEmpAnalytics?.empPermitsByPeriod?.[selectedEmpModal.employeeName]?.[empModalYear]?.[empModalMonth] || [];
  }, [selectedEmpModal, empModalYear, empModalMonth, activeEmpAnalytics]);

  const hasFilters = Object.values(filters).some(Boolean);

  const handlePresetChange = (preset) => {
    setDatePreset(preset);
    setIssueDatePreset(null);
    setIssueChartsOverride(null);
    setPermitDatePreset(null);
    setPermitChartsOverride(null);
    setProposalDatePreset(null);
    setProposalChartsOverride(null);
    setEmpDatePreset(null);
    setEmpAnalyticsOverride(null);
    setTrackDatePreset(null);
    setTrackDateRange(null);
    if (preset === 'customDate') {
      const today = toISODate(new Date());
      setFilters((f) => ({ ...f, startDate: f.startDate || today, endDate: f.startDate || today, startTime: '', endTime: '' }));
      return;
    }
    if (preset === 'customDateTime') {
      const today = toISODate(new Date());
      setFilters((f) => ({
        ...f,
        startDate: f.startDate || today,
        endDate: f.endDate || today,
        startTime: f.startTime || '00:00',
        endTime: f.endTime || '23:59',
      }));
      return;
    }
    const range = getDateRangeForPreset(preset);
    if (range) {
      setFilters((f) => ({ ...f, ...range }));
    }
  };

  const applySectionDateRange = async (section, range) => {
    try {
      if (section === 'employee') {
        const res = await api.getEmployeeAnalytics({ ...filters, ...range });
        setEmpAnalyticsOverride(res);
        return;
      }
      const res = await api.getChartData({ ...filters, ...range });
      if (section === 'issue') {
        setIssueChartsOverride(res);
      } else if (section === 'permit') {
        setPermitChartsOverride(res);
      } else {
        setProposalChartsOverride(res);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to update section date range.');
    }
  };

  const handleSectionPresetChange = async (section, preset) => {
    if (section === 'issue') {
      setIssueDatePreset(preset);
    } else if (section === 'permit') {
      setPermitDatePreset(preset);
    } else if (section === 'proposal') {
      setProposalDatePreset(preset);
    } else {
      setEmpDatePreset(preset);
    }
    if (preset === 'customDateTime') return;
    const range = getDateRangeForPreset(preset);
    if (!range) return;
    await applySectionDateRange(section, range);
  };

  return (
    <div className="space-y-6">
      {/* Header + Quick Date Preset Dropdown */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#141414]">
              Hello {firstName}, have a great day!
            </h2>
            <p className="text-sm text-[#57534E] mt-0.5">
              Overview of application volumes, permit categories, processing trends, and SLA performance
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 bg-[#FFFDF9] border border-[#E7E0D3] rounded-xl px-3 py-2 shadow-xs">
              <Calendar className="h-4 w-4 text-[#57534E] shrink-0" />
              <select
                value={datePreset}
                onChange={(e) => handlePresetChange(e.target.value)}
                aria-label="Date range preset"
                className="text-xs sm:text-sm font-semibold text-[#141414] bg-transparent focus:outline-none cursor-pointer"
              >
                <option value="all">All Time</option>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="last7">Last 7 Days</option>
                <option value="last30">Last 30 Days</option>
                <option value="thisMonth">This Month</option>
                <option value="lastMonth">Last Month</option>
                <option value="customDate">Custom Date</option>
                <option value="customRange">Custom Range</option>
                <option value="customDateTime">Custom Date &amp; Time</option>
              </select>
            </div>

            {datePreset === 'customDate' && (
              <input
                type="date"
                value={filters.startDate}
                onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value, endDate: e.target.value }))}
                className="text-xs sm:text-sm border border-[#E7E0D3] bg-[#FFFDF9] rounded-xl px-3 py-2 shadow-xs"
              />
            )}

            {datePreset === 'customRange' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={filters.startDate}
                  onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
                  aria-label="Range start date"
                  className="text-xs border border-[#E7E0D3] bg-[#FFFDF9] rounded-xl px-2.5 py-2 shadow-xs"
                />
                <span className="text-xs text-[#57534E]">to</span>
                <input
                  type="date"
                  value={filters.endDate}
                  onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
                  aria-label="Range end date"
                  className="text-xs border border-[#E7E0D3] bg-[#FFFDF9] rounded-xl px-2.5 py-2 shadow-xs"
                />
              </div>
            )}

            {datePreset === 'customDateTime' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="date"
                  value={filters.startDate}
                  onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
                  aria-label="Start date"
                  className="text-xs border border-[#E7E0D3] bg-[#FFFDF9] rounded-xl px-2.5 py-2 shadow-xs"
                />
                <input
                  type="time"
                  value={filters.startTime}
                  onChange={(e) => setFilters((f) => ({ ...f, startTime: e.target.value }))}
                  aria-label="Start time"
                  className="text-xs border border-[#E7E0D3] bg-[#FFFDF9] rounded-xl px-2.5 py-2 shadow-xs"
                />
                <span className="text-xs text-[#57534E]">to</span>
                <input
                  type="date"
                  value={filters.endDate}
                  onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
                  aria-label="End date"
                  className="text-xs border border-[#E7E0D3] bg-[#FFFDF9] rounded-xl px-2.5 py-2 shadow-xs"
                />
                <input
                  type="time"
                  value={filters.endTime}
                  onChange={(e) => setFilters((f) => ({ ...f, endTime: e.target.value }))}
                  aria-label="End time"
                  className="text-xs border border-[#E7E0D3] bg-[#FFFDF9] rounded-xl px-2.5 py-2 shadow-xs"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              className={`md:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border shadow-xs transition-colors ${mobileFiltersOpen || filters.application || filters.permitType || filters.fileStatus || filters.supportReason || filters.supportedBy
                ? 'bg-[#141414] text-[#FAF7F2] border-[#141414]'
                : 'bg-[#FFFDF9] text-[#141414] border-[#E7E0D3]'
                }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filters</span>
              {[filters.application, filters.permitType, filters.fileStatus, filters.supportReason, filters.supportedBy].filter(Boolean).length > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-white/20 text-[10px] font-bold">
                  {[filters.application, filters.permitType, filters.fileStatus, filters.supportReason, filters.supportedBy].filter(Boolean).length}
                </span>
              )}
            </button>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setDatePreset('all');
                  setIssueSectionTab('monthly');
                  setProposalSectionTab('monthly');
                  setPermitSectionTab('monthly');
                  setEmpSectionTab('monthly');
                  setIssueMatrixYear('3m');
                  setProposalMatrixYear('3m');
                  setPermitMatrixYear('3m');
                  setEmpMatrixYear('3m');
                  setFilters({
                    startDate: '',
                    endDate: '',
                    startTime: '',
                    endTime: '',
                    supportReason: '',
                    application: '',
                    permitType: '',
                    fileStatus: '',
                    supportedBy: '',
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#44403C] bg-[#FFFDF9] border border-[#E7E0D3] hover:bg-[#EFE9DD]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Filter Bar with Labels Above Dropdowns (Collapsible Filters tab on mobile) */}
        <div
          className={`${mobileFiltersOpen ? 'grid' : 'hidden'
            } md:grid bg-[#FFFDF9] rounded-xl border border-[#E7E0D3] px-3.5 py-2.5 shadow-xs grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 transition-all duration-300 ${highlightedFilters ? 'bhoomi-section-highlight' : ''}`}
        >
          <div>
            <label className="block text-[11px] font-semibold text-[#57534E] mb-1">Application Type</label>
            <select
              aria-label="Application Type"
              value={filters.application}
              onChange={(e) => setFilters({ ...filters, application: e.target.value })}
              className="w-full text-xs font-medium text-[#141414] border border-[#DFD6C5] rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#141414]"
            >
              <option value="">All</option>
              {(options['Application'] || []).map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#57534E] mb-1">Permit Category</label>
            <select
              aria-label="Permit Category"
              value={filters.permitType}
              onChange={(e) => setFilters({ ...filters, permitType: e.target.value })}
              className="w-full text-xs font-medium text-[#141414] border border-[#DFD6C5] rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#141414]"
            >
              <option value="">All</option>
              {(options['Permit Type'] || []).map((v) => (
                <option key={v} value={v}>{formatPermitLabel(v)}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#57534E] mb-1">Processing Status</label>
            <select
              aria-label="Processing Status"
              value={filters.fileStatus}
              onChange={(e) => setFilters({ ...filters, fileStatus: e.target.value })}
              className="w-full text-xs font-medium text-[#141414] border border-[#DFD6C5] rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#141414]"
            >
              <option value="">All</option>
              {(options['File Status'] || ['Pending', 'In Progress', 'Resolved', 'On Hold']).map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#57534E] mb-1">Support Reason</label>
            <select
              aria-label="Support Reason"
              value={filters.supportReason}
              onChange={(e) => setFilters({ ...filters, supportReason: e.target.value })}
              className="w-full text-xs font-medium text-[#141414] border border-[#DFD6C5] rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#141414]"
            >
              <option value="">All</option>
              {(options['Scrutiny Support Reason'] || []).map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>

          {user?.role !== 'scrutiny_officer' && (
            <div>
              <label className="block text-[11px] font-semibold text-[#57534E] mb-1">Assigned Employee</label>
              <select
                aria-label="Assigned Employee"
                value={filters.supportedBy}
                onChange={(e) => setFilters({ ...filters, supportedBy: e.target.value })}
                className="w-full text-xs font-medium text-[#141414] border border-[#DFD6C5] rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#141414]"
              >
                <option value="">All</option>
                {employees.map((e) => (
                  <option key={e.name} value={e.name}>{e.name}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* 5 Executive KPI Cards */}
      <div
        id="section-kpis"
        className={`grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4 scroll-mt-20 rounded-2xl transition-all duration-300 ${highlightedSection === 'kpis' ? 'bhoomi-section-highlight' : ''}`}
      >
        <div className={`rounded-2xl transition-all duration-300 ${highlightedKpi === 'total_files' ? 'bhoomi-section-highlight' : ''}`}>
          <KpiCard
            title="Total Applications"
            value={kpis.totalTickets ?? 0}
            subtitle={`${filesPerDayAvg} / day avg`}
            description="Total distinct application support records matching your active date and category filters, including initial entries and linked follow-up activities."
            icon={FolderKanban}
            tone="blue"
            loading={loading}
          />
        </div>
        <div className={`rounded-2xl transition-all duration-300 ${highlightedKpi === 'resolved' ? 'bhoomi-section-highlight' : ''}`}>
          <KpiCard
            title="Completed"
            value={kpis.resolvedTickets ?? 0}
            subtitle={`${kpis.resolutionRate ?? 0}% completion rate`}
            description="Total applications marked as Resolved. The completion rate is calculated as Completed Applications divided by Total Applications."
            icon={CheckCircle2}
            tone="green"
            loading={loading}
          />
        </div>
        <div className={`rounded-2xl transition-all duration-300 ${highlightedKpi === 'pending' ? 'bhoomi-section-highlight' : ''}`}>
          <KpiCard
            title="Pending"
            value={kpis.pendingTickets ?? 0}
            subtitle={
              kpis.onHoldTickets
                ? `${kpis.onHoldTickets.toLocaleString()} on hold • ${(kpis.totalResubmissions ?? 0).toLocaleString()} resubmissions`
                : `${(kpis.totalResubmissions ?? 0).toLocaleString()} total resubmissions`
            }
            description="Applications currently in Pending status awaiting processing, along with any On Hold count and cumulative resubmissions across filtered records."
            icon={Clock}
            tone="orange"
            loading={loading}
          />
        </div>
        <div className={`rounded-2xl transition-all duration-300 ${highlightedKpi === 'in_progress' ? 'bhoomi-section-highlight' : ''}`}>
          <KpiCard
            title="In Progress"
            value={kpis.inProgressTickets ?? 0}
            subtitle={`Avg resolution: ${formatDurationHours(kpis.supportAvgHours ?? kpis.avgResolutionTime)}`}
            description="Applications actively being processed. Average Resolution Time represents the mean issue resolution duration (Start → End) across completed applications."
            icon={Loader2}
            tone="indigo"
            loading={loading}
          />
        </div>
        <div className={`rounded-2xl transition-all duration-300 ${highlightedKpi === 'sla_compliance' ? 'bhoomi-section-highlight' : ''}`}>
          <KpiCard
            title="SLA Compliance"
            value={`${kpis.slaAchievementPct ?? 0}%`}
            subtitle={`${(kpis.slaBreachedTickets ?? 0).toLocaleString()} SLA breached`}
            description="Combined time-weighted SLA across both windows (using the longer duration per file). Completing files within 2h scores 100% (increases SLA), while delays over 8h reduce SLA."
            subMetrics={[
              {
                label: 'Scrutiny Turnaround SLA',
                shortLabel: 'Scrutiny',
                hint: 'File Sent to Scrutiny → Resolution End',
                value: `${kpis.sentSlaPct ?? 0}%`,
                subtitle: `${(kpis.sentBreachedCount ?? 0).toLocaleString()} breached • Avg ${formatDurationHours(kpis.sentAvgHours ?? 0)}`,
                tone: (kpis.sentSlaPct ?? 0) >= 80 ? 'green' : (kpis.sentSlaPct ?? 0) >= 50 ? 'orange' : 'red',
              },
              {
                label: 'Issue Resolution SLA',
                shortLabel: 'Resolution',
                hint: 'Issue Resolving Start → End Date/Time',
                value: `${kpis.supportSlaPct ?? 0}%`,
                subtitle: `${(kpis.supportBreachedCount ?? 0).toLocaleString()} breached • Avg ${formatDurationHours(kpis.supportAvgHours ?? 0)}`,
                tone: (kpis.supportSlaPct ?? 0) >= 80 ? 'green' : (kpis.supportSlaPct ?? 0) >= 50 ? 'orange' : 'red',
              },
            ]}
            icon={ShieldCheck}
            tone={kpis.slaBreachedTickets > 0 && kpis.slaAchievementPct < 80 ? 'red' : 'green'}
            loading={loading}
          />
        </div>
      </div>

      {/* Issue-Wise Monthly Matrix Table (Rows: Issues, Columns: Months) */}
      <div
        id="section-issues"
        className={`apple-reveal apple-card bg-white rounded-xl border border-[#E7E0D3] shadow-xs overflow-hidden scroll-mt-20 transition-all duration-300 ${highlightedSection === 'issues' ? 'bhoomi-section-highlight' : ''}`}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <h3 className="text-lg font-bold tracking-tight text-[#141414]">
              {issueSectionTab === 'chart'
                ? 'Scrutiny Support Issues'
                : issueSectionTab === 'summary'
                  ? `Issue-Wise Summary (${issueMatrixYear === '3m' ? 'Last 3 Months' : issueMatrixYear})`
                  : `Issue-Wise Monthly Summary (${issueMatrixYear === '3m' ? 'Last 3 Months' : issueMatrixYear})`}
            </h3>
            <div className="hidden md:flex items-center gap-3 text-[11px] font-medium text-[#57534E]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-red-600" />
                &gt;100 High
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-orange-500" />
                0–100 Low
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 bg-[#FAF7F2] p-1 rounded-xl border border-[#E7E0D3]">
              <button
                type="button"
                onClick={() => setIssueSectionTab('monthly')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  issueSectionTab === 'monthly' ? 'bg-[#141414] text-[#FAF7F2]' : 'text-[#57534E] hover:text-[#141414]'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setIssueSectionTab('chart')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  issueSectionTab === 'chart' ? 'bg-[#141414] text-[#FAF7F2]' : 'text-[#57534E] hover:text-[#141414]'
                }`}
              >
                Charts
              </button>
              <button
                type="button"
                onClick={() => setIssueSectionTab('summary')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  issueSectionTab === 'summary' ? 'bg-[#141414] text-[#FAF7F2]' : 'text-[#57534E] hover:text-[#141414]'
                }`}
              >
                Summary
              </button>
            </div>
            {issueSectionTab === 'chart' ? (
              <SectionDateControl
                value={issueDatePreset ?? datePreset}
                onPresetChange={(p) => handleSectionPresetChange('issue', p)}
                onApplyCustom={(r) => applySectionDateRange('issue', r)}
                ariaLabel="Issue section date range"
              />
            ) : (
              <div className="inline-flex items-center gap-2 bg-[#FAF7F2] border border-[#E7E0D3] rounded-xl px-3 py-1.5">
                <Calendar className="h-3.5 w-3.5 text-[#57534E] shrink-0" />
                <select
                  value={issueMatrixYear}
                  onChange={(e) => setIssueMatrixYear(e.target.value)}
                  aria-label="Select year for issue monthly summary"
                  className="text-xs font-semibold text-[#141414] bg-transparent focus:outline-none cursor-pointer"
                >
                  <option value="3m">Last 3 Months</option>
                  {availableYears
                    .filter((yr) => Number(yr) >= 2026)
                    .map((yr) => (
                      <option key={yr} value={yr}>Full Year {yr}</option>
                    ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {issueSectionTab === 'chart' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 items-stretch gap-6 p-4">
          {/* Left: Type of Issue & Count Table */}
          <div className="flex flex-col">

            {loading ? (
              <div className="p-5 space-y-2.5 animate-pulse">
                {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-9 bg-slate-100 rounded" />)}
              </div>
            ) : issueTypes.length === 0 ? (
              <div className="p-6"><EmptyState title="No issue types found" /></div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Issue Type</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Count</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {issueTypes.map((item) => {
                      const isHighlighted = hoveredIssue === item.name;
                      return (
                        <tr
                          key={item.name}
                          onMouseEnter={() => setHoveredIssue(item.name)}
                          onMouseLeave={() => setHoveredIssue(null)}
                          onClick={() => { setIssueYear(CURRENT_YEAR); setIssueMonth('all'); setSelectedIssue(item); }}
                          title="Click for full-year monthly report"
                          className={`cursor-pointer transition-colors ${isHighlighted ? 'bg-blue-50/80' : 'hover:bg-[#FAF7F2]'
                            }`}
                        >
                          <td className="px-4 py-2.5 font-medium text-[#141414]">{item.name}</td>
                          <td className="px-4 py-2.5 text-right font-bold tabular-nums text-[#141414]">
                            {item.value}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right: Split-Scale Two-Panel Issue Visualization */}
          <div className="flex flex-col justify-center">
            {loading ? (
              <div className="w-full h-[360px] bg-slate-100 rounded-lg animate-pulse" />
            ) : issueTypes.length === 0 ? (
              <div className="w-full h-[320px] flex items-center justify-center">
                <EmptyState title="No visualization data" />
              </div>
            ) : (() => {
              const maxVal = Math.max(0, ...issueComboData.map((d) => d.value || 0));
              const highData = maxVal > 100 ? issueComboData.filter((d) => (d.value || 0) > 100) : issueComboData;
              const lowData = maxVal > 100 ? issueComboData.filter((d) => (d.value || 0) <= 100) : [];
              const hasSplit = highData.length > 0 && lowData.length > 0;

              const renderPanel = (panelData, { gradId, activeGradId, cStart, cEnd, cActiveStart, cActiveEnd, labelFill, dotClass }) => (
                <div className="w-full" style={{ height: Math.max(160, panelData.length * 40 + 48) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      layout="vertical"
                      data={panelData}
                      margin={{ top: 8, right: 54, left: 8, bottom: 14 }}
                    >
                      <defs>
                        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor={cStart} stopOpacity={0.82} />
                          <stop offset="100%" stopColor={cEnd} stopOpacity={0.98} />
                        </linearGradient>
                        <linearGradient id={activeGradId} x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor={cActiveStart} stopOpacity={0.95} />
                          <stop offset="100%" stopColor={cActiveEnd} stopOpacity={1} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E7E0D3" horizontal={false} />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#57534E' }}
                        axisLine={{ stroke: '#E7E0D3' }}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={185}
                        interval={0}
                        tick={{ fontSize: 11.5, fill: '#1C1917', fontWeight: 500 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => (v.length > 26 ? `${v.slice(0, 24)}…` : v)}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(13, 148, 136, 0.06)' }}
                        content={({ active, payload }) => {
                          if (!active || !payload || !payload.length) return null;
                          const p = payload[0]?.payload;
                          if (!p) return null;
                          return (
                            <div className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-lg text-xs min-w-[190px]">
                              <div className="font-bold text-slate-900 border-b border-slate-100 pb-1.5 mb-1.5">
                                {p.name}
                              </div>
                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-4">
                                  <span className="flex items-center gap-1.5 text-slate-600">
                                    <span className={`h-2 w-2 rounded-full ${dotClass}`} />
                                    Applications
                                  </span>
                                  <span className="font-bold tabular-nums text-slate-900">
                                    {Number(p.value || 0).toLocaleString()}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Bar
                        dataKey="value"
                        name="Tickets"
                        barSize={20}
                        radius={[0, 8, 8, 0]}
                        className="cursor-pointer"
                        onMouseEnter={(barData) => setHoveredIssue(barData?.name || null)}
                        onMouseLeave={() => setHoveredIssue(null)}
                        onClick={(barData) => {
                          if (barData) {
                            setIssueYear(CURRENT_YEAR);
                            setIssueMonth('all');
                            setSelectedIssue({ name: barData.name, value: barData.value });
                          }
                        }}
                      >
                        <LabelList
                          dataKey="value"
                          position="right"
                          content={({ x, y, width, height, value }) => (
                            <text
                              x={(Number(x) || 0) + (Number(width) || 0) + 8}
                              y={(Number(y) || 0) + (Number(height) || 0) / 2 + 4}
                              fill={labelFill}
                              fontSize={11}
                              fontWeight={600}
                            >
                              {Number(value).toLocaleString()}
                            </text>
                          )}
                        />
                        {panelData.map((entry) => {
                          const isMatch = hoveredIssue === entry.name;
                          const opacity = hoveredIssue ? (isMatch ? 1 : 0.48) : 1;
                          return (
                            <Cell
                              key={entry.name}
                              fill={isMatch ? `url(#${activeGradId})` : `url(#${gradId})`}
                              fillOpacity={opacity}
                            />
                          );
                        })}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              );

              if (!hasSplit) {
                return maxVal > 100
                  ? renderPanel(issueComboData, {
                      gradId: 'issueBarGrad',
                      activeGradId: 'issueBarGradActive',
                      cStart: '#F87171',
                      cEnd: '#DC2626',
                      cActiveStart: '#DC2626',
                      cActiveEnd: '#B91C1C',
                      labelFill: '#991B1B',
                      dotClass: 'bg-red-600',
                    })
                  : renderPanel(issueComboData, {
                      gradId: 'issueBarGradLow',
                      activeGradId: 'issueBarGradLowActive',
                      cStart: '#FBBF24',
                      cEnd: '#EA580C',
                      cActiveStart: '#F59E0B',
                      cActiveEnd: '#C2410C',
                      labelFill: '#9A3412',
                      dotClass: 'bg-orange-500',
                    });
              }

              const highMin = Math.min(...highData.map((d) => d.value || 0));
              const highMax = Math.max(...highData.map((d) => d.value || 0));
              const lowMin = Math.min(...lowData.map((d) => d.value || 0));
              const lowMax = Math.max(...lowData.map((d) => d.value || 0));

              return (
                <div className="space-y-4">
                  <div>
                    <div className="text-xs font-bold text-red-800 mb-1 px-2">
                      High Volume Cases (Above 100)
                    </div>
                    {renderPanel(highData, {
                      gradId: 'issueHighGrad',
                      activeGradId: 'issueHighGradActive',
                      cStart: '#F87171',
                      cEnd: '#DC2626',
                      cActiveStart: '#DC2626',
                      cActiveEnd: '#B91C1C',
                      labelFill: '#991B1B',
                      dotClass: 'bg-red-600',
                    })}
                  </div>
                  <div className="border-t border-slate-100 pt-3">
                    <div className="text-xs font-bold text-orange-800 mb-1 px-2">
                      Low Volume Cases (0 - 100)
                    </div>
                    {renderPanel(lowData, {
                      gradId: 'issueLowGrad',
                      activeGradId: 'issueLowGradActive',
                      cStart: '#FBBF24',
                      cEnd: '#EA580C',
                      cActiveStart: '#F59E0B',
                      cActiveEnd: '#C2410C',
                      labelFill: '#9A3412',
                      dotClass: 'bg-orange-500',
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
        ) : issueSectionTab === 'summary' ? (() => {
          const grandTotal = issueMatrixColTotals.reduce((a, b) => a + b, 0);
          const topIssue = issueMatrixRows[0];
          let peakIdx = 0;
          issueMatrixColTotals.forEach((v, i) => {
            if (v > (issueMatrixColTotals[peakIdx] || 0)) peakIdx = i;
          });
          const peakMonth = issueMatrixMonths[peakIdx];
          const peakCount = issueMatrixColTotals[peakIdx] || 0;
          const highIssues = issueMatrixRows.filter((r) => r.total > 100);
          const lowIssues = issueMatrixRows.filter((r) => r.total > 0 && r.total <= 100);

          return loading ? (
            <div className="p-5 space-y-2.5 animate-pulse">
              {[1, 2, 3, 4].map((i) => <div key={i} className="h-9 bg-slate-100 rounded" />)}
            </div>
          ) : issueMatrixRows.length === 0 ? (
            <div className="p-6"><EmptyState title="No issue records found" /></div>
          ) : (
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/50 p-3">
                  <div className="text-[11px] font-semibold uppercase text-[#57534E]">Total Files</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-[#141414]">
                    {grandTotal.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-[#57534E] mt-0.5">
                    Across {issueMatrixRows.length} issue types
                  </div>
                </div>
                <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/50 p-3">
                  <div className="text-[11px] font-semibold uppercase text-[#57534E]">Peak Month</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-[#141414]">{peakMonth}</div>
                  <div className="text-[11px] font-semibold text-red-600 mt-0.5">
                    {peakCount.toLocaleString()} files reported
                  </div>
                </div>
                <div className="rounded-xl border border-red-200 bg-red-50/40 p-3">
                  <div className="text-[11px] font-semibold uppercase text-red-700">High Issues (&gt;100)</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-red-600">
                    {highIssues.length} <span className="text-xs font-semibold">Issue Types</span>
                  </div>
                  <div className="text-[11px] text-red-700/80 mt-0.5">
                    {highIssues.reduce((s, r) => s + r.total, 0).toLocaleString()} files total
                  </div>
                </div>
                <div className="rounded-xl border border-orange-200 bg-orange-50/40 p-3">
                  <div className="text-[11px] font-semibold uppercase text-orange-800">Low Issues (0–100)</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-orange-600">
                    {lowIssues.length} <span className="text-xs font-semibold">Issue Types</span>
                  </div>
                  <div className="text-[11px] text-orange-700/80 mt-0.5">
                    {lowIssues.reduce((s, r) => s + r.total, 0).toLocaleString()} files total
                  </div>
                </div>
              </div>

              {topIssue && (
                <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/60 px-4 py-2.5 text-xs text-[#57534E] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Top Issue: <strong className="text-[#141414]">{topIssue.name}</strong> —{' '}
                    <strong className={topIssue.total > 100 ? 'text-red-600' : 'text-orange-600'}>
                      {topIssue.total.toLocaleString()}
                    </strong>{' '}
                    files
                  </span>
                  <button
                    type="button"
                    onClick={() => openIssueFilesModal(topIssue.name, issueMatrixYear === '3m' ? 'all' : issueMatrixYear, 'all')}
                    className="font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    View Files →
                  </button>
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3.5 py-2 font-semibold">Issue Type</th>
                      <th className="px-3.5 py-2 font-semibold text-right">Files</th>
                      <th className="px-3.5 py-2 font-semibold text-right">Severity</th>
                      <th className="px-3.5 py-2 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {issueMatrixRows.map((r) => {
                      const sev =
                        r.total > 100
                          ? { label: 'High', cls: 'text-red-600 font-bold' }
                          : { label: 'Low', cls: 'text-orange-600 font-semibold' };
                      return (
                        <tr key={r.name} className="hover:bg-[#FAF7F2]">
                          <td className="px-3.5 py-2 font-medium text-[#141414]">{r.name}</td>
                          <td className={`px-3.5 py-2 text-right tabular-nums ${sev.cls}`}>
                            {r.total.toLocaleString()}
                          </td>
                          <td className={`px-3.5 py-2 text-right ${sev.cls}`}>{sev.label}</td>
                          <td className="px-3.5 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => openIssueFilesModal(r.name, issueMatrixYear === '3m' ? 'all' : issueMatrixYear, 'all')}
                              className="font-semibold text-blue-600 hover:underline cursor-pointer"
                            >
                              View Files
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })() : (
          <>
        {loading ? (
          <div className="p-5 space-y-2.5 animate-pulse">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-9 bg-slate-100 rounded" />)}
          </div>
        ) : issueMatrixRows.length === 0 ? (
          <div className="p-6"><EmptyState title="No issue records found" /></div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 items-stretch">
            <div className={`${issueMatrixMonths.length > 3 ? 'lg:col-span-12' : 'lg:col-span-7'} overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white`}>
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Issue Type</th>
                    {issueMatrixMonths.map((mn) => (
                      <th key={mn} className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                        {mn}
                      </th>
                    ))}
                    <th className="px-4 py-2.5 font-semibold text-right bg-slate-100/70">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {issueMatrixRows.map((row) => {
                    const isHovered = hoveredIssue === row.name;
                    return (
                    <tr
                      key={row.name}
                      onMouseEnter={() => setHoveredIssue(row.name)}
                      onMouseLeave={() => setHoveredIssue(null)}
                      onClick={() => openIssueFilesModal(row.name, issueMatrixYear === '3m' ? 'all' : issueMatrixYear, 'all')}
                      title="Click to view files for this issue"
                      className={`cursor-pointer transition-colors ${isHovered ? 'bg-blue-50/80' : 'hover:bg-[#FAF7F2]'}`}
                    >
                      <td className="px-4 py-2.5 font-medium text-[#141414]">{row.name}</td>
                      {row.counts.map((cnt, mIdx) => {
                        const slot = issueMatrixSlots[mIdx];
                        const countColorCls =
                          cnt > 100
                            ? 'font-bold text-red-600'
                            : cnt > 0
                              ? 'font-semibold text-orange-600'
                              : 'text-slate-400';
                        return (
                          <td
                            key={slot.key}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (cnt > 0) openIssueFilesModal(row.name, slot.year, slot.month);
                            }}
                            title={cnt > 0 ? `View ${slot.month} ${slot.year} files` : undefined}
                            className={`px-3 py-2.5 text-right tabular-nums ${countColorCls} ${
                              cnt > 0 ? 'hover:underline' : ''
                            }`}
                          >
                            {cnt}
                          </td>
                        );
                      })}
                      <td
                        className={`px-4 py-2.5 text-right font-bold tabular-nums bg-slate-50/70 ${
                          row.total > 100
                            ? 'text-red-600'
                            : row.total > 0
                              ? 'text-orange-600'
                              : 'text-slate-400'
                        }`}
                      >
                        {row.total.toLocaleString()}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-[#FAF7F2] border-t-2 border-slate-200 font-bold text-[#141414]">
                  <tr>
                    <td className="px-4 py-2.5">Total</td>
                    {issueMatrixColTotals.map((colSum, mIdx) => (
                      <td key={issueMatrixMonths[mIdx]} className="px-3 py-2.5 text-right tabular-nums">
                        {colSum.toLocaleString()}
                      </td>
                    ))}
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {issueMatrixColTotals.reduce((a, b) => a + b, 0).toLocaleString()}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className={issueMatrixMonths.length > 3 ? 'lg:col-span-12' : 'lg:col-span-5'}>
              {(() => {
                const activeRow = hoveredIssue ? issueMatrixRows.find((r) => r.name === hoveredIssue) : null;
                return renderThreeMonthTrendPanel({
                  months: issueMatrixMonths,
                  colTotals: activeRow ? activeRow.counts : issueMatrixColTotals,
                  label: activeRow ? activeRow.name : 'All Issues Total',
                  gradId: 'trendGrad_Issues',
                  positiveIsGood: false,
                });
              })()}
            </div>
          </div>
        )}
          </>
        )}
      </div>

      {/* Issue-Wise Monthly Summary Files Popup (Breakdown + Files, No Calendar) */}
      {issueFilesModal && (() => {
        const mKey = issueFilesModal.month || 'all';
        const yrKey = issueFilesModal.year || 'all';
        const modalPermits = charts?.issuePermitsByPeriod?.[issueFilesModal.issueName]?.[yrKey]?.[mKey] || [];
        const modalProposals = issueFilesModal.permitFilter
          ? charts?.issuePermitProposalsByPeriod?.[issueFilesModal.issueName]?.[issueFilesModal.permitFilter]?.[yrKey]?.[mKey] || []
          : charts?.issueProposalsByPeriod?.[issueFilesModal.issueName]?.[yrKey]?.[mKey] || [];
        const visibleFiles = issueFilesModal.permitFilter
          ? issueFilesModal.items.filter((r) => r.permitType === issueFilesModal.permitFilter)
          : issueFilesModal.items;

        return (
          <div
            onClick={() => setIssueFilesModal(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[1px] p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-[#FFFDF9] rounded-2xl border border-[#DFD6C5] shadow-2xl max-w-6xl w-full p-5 max-h-[90vh] flex flex-col"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#E7E0D3] pb-3 shrink-0">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                    Breakdown &amp; Files ({issueFilesModal.year}{issueFilesModal.month !== 'all' ? ` · ${issueFilesModal.month}` : ''})
                  </span>
                  <h3 className="text-lg font-bold text-[#141414] mt-0.5">{issueFilesModal.issueName}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIssueFilesModal(null)}
                  className="p-1.5 rounded-lg text-[#57534E] hover:bg-[#EFE9DD] hover:text-[#141414]"
                  aria-label="Close popup"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="overflow-y-auto flex-1 space-y-4 pt-4 pr-1">
              {/* Permit Types + Proposal Categories Side-by-Side */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#57534E]">
                      Permit Types
                    </span>
                    <span className="text-[11px] text-[#8A8178]">Click row to filter categories &amp; files</span>
                  </div>
                  {modalPermits.length === 0 ? (
                    <p className="text-xs text-[#57534E]">No permit types recorded.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-1.5 font-semibold">#</th>
                            <th className="px-3 py-1.5 font-semibold">Permit Type</th>
                            <th className="px-3 py-1.5 font-semibold text-right">Files</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {modalPermits.map((perm, idx) => {
                            const isSelected = issueFilesModal.permitFilter === perm.name;
                            return (
                              <tr
                                key={perm.name}
                                onClick={() =>
                                  setIssueFilesModal((prev) =>
                                    prev
                                      ? { ...prev, permitFilter: prev.permitFilter === perm.name ? null : perm.name }
                                      : null
                                  )
                                }
                                className={`cursor-pointer transition-colors ${
                                  isSelected ? 'bg-indigo-50 ring-1 ring-inset ring-indigo-500/40' : 'hover:bg-slate-50'
                                }`}
                              >
                                <td className="px-3 py-1.5 font-semibold text-slate-500">{idx + 1}</td>
                                <td className="px-3 py-1.5 font-medium text-[#141414]">{perm.name}</td>
                                <td className="px-3 py-1.5 text-right font-bold tabular-nums text-[#141414]">
                                  {perm.value}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#57534E]">
                      Proposal Categories{issueFilesModal.permitFilter ? ` · ${issueFilesModal.permitFilter}` : ''}
                    </span>
                    {issueFilesModal.permitFilter && (
                      <button
                        type="button"
                        onClick={() =>
                          setIssueFilesModal((prev) => (prev ? { ...prev, permitFilter: null } : null))
                        }
                        className="text-xs font-semibold text-indigo-600 hover:underline shrink-0"
                      >
                        Clear filter
                      </button>
                    )}
                  </div>
                  {modalProposals.length === 0 ? (
                    <p className="text-xs text-[#57534E]">No proposal categories recorded.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-1.5 font-semibold">#</th>
                            <th className="px-3 py-1.5 font-semibold">Proposal Category</th>
                            <th className="px-3 py-1.5 font-semibold text-right">Files</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {modalProposals.map((prop, idx) => (
                            <tr key={prop.name} className="hover:bg-slate-50">
                              <td className="px-3 py-1.5 font-semibold text-slate-500">{idx + 1}</td>
                              <td className="px-3 py-1.5 font-medium text-[#141414]">{prop.name}</td>
                              <td className="px-3 py-1.5 text-right font-bold tabular-nums text-[#141414]">
                                {prop.value}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Files List Below */}
              <div className="flex items-center justify-between gap-2 border-t border-[#E7E0D3] pt-3">
                <span className="text-xs font-bold uppercase tracking-wider text-[#57534E]">
                  Files{issueFilesModal.permitFilter ? ` · ${issueFilesModal.permitFilter}` : ''}
                  {!issueFilesModal.loading ? ` (${visibleFiles.length})` : ''}
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
                {issueFilesModal.loading ? (
                  <div className="p-5 space-y-2.5 animate-pulse">
                    {[1, 2, 3, 4].map((i) => <div key={i} className="h-9 bg-slate-100 rounded" />)}
                  </div>
                ) : visibleFiles.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#57534E]">
                    No files found for this selection.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200 sticky top-0">
                      <tr>
                        <th className="px-3 py-2 font-semibold">File No.</th>
                        <th className="px-3 py-2 font-semibold">Ticket ID</th>
                        <th className="px-3 py-2 font-semibold">Permit</th>
                        <th className="px-3 py-2 font-semibold">Handled By</th>
                        <th className="px-3 py-2 font-semibold">Date</th>
                        <th className="px-3 py-2 font-semibold">Status</th>
                        <th className="px-3 py-2 font-semibold">SLA</th>
                        <th className="px-3 py-2 font-semibold text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleFiles.map((rec) => (
                        <tr key={rec.recordId} className="hover:bg-[#FAF7F2]">
                          <td className="px-3 py-2 font-semibold text-blue-700 whitespace-nowrap">
                            <Link
                              to={`/tickets/${encodeURIComponent(rec.recordId)}`}
                              onClick={() => setIssueFilesModal(null)}
                              className="hover:underline"
                            >
                              {rec.fileNo || '—'}
                            </Link>
                          </td>
                          <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{rec.ticketNo || '—'}</td>
                          <td className="px-3 py-2 font-medium text-[#141414] whitespace-nowrap">{rec.permitType || '—'}</td>
                          <td className="px-3 py-2 font-medium text-[#141414] whitespace-nowrap">{rec.supportedBy || '—'}</td>
                          <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{rec.startDate || '—'}</td>
                          <td className="px-3 py-2 whitespace-nowrap"><StatusBadge status={rec.fileStatus} /></td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <SLABadge sla={rec.sla} breached={rec.slaBreached} compliant={rec.slaCompliant} />
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <Link
                              to={`/tickets/${encodeURIComponent(rec.recordId)}`}
                              onClick={() => setIssueFilesModal(null)}
                              title="View details"
                              aria-label="View details"
                              className="inline-flex items-center justify-center h-7 w-7 rounded-lg text-blue-600 hover:bg-blue-50 hover:text-blue-700 transition-colors"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Proposal Category Distribution Container */}
      <div
        id="section-proposals"
        className={`apple-reveal apple-card bg-white rounded-xl border border-[#E7E0D3] shadow-xs overflow-hidden scroll-mt-20 transition-all duration-300 ${highlightedSection === 'proposals' ? 'bhoomi-section-highlight' : ''}`}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <h3 className="text-lg font-bold tracking-tight text-[#141414]">
              {proposalSectionTab === 'chart'
                ? 'Proposal Category Distribution'
                : proposalSectionTab === 'summary'
                  ? `Proposal Category Summary (${proposalMatrixYear === '3m' ? 'Last 3 Months' : proposalMatrixYear})`
                  : `Proposal Category Monthly Summary (${proposalMatrixYear === '3m' ? 'Last 3 Months' : proposalMatrixYear})`}
            </h3>
            <div className="hidden md:flex items-center gap-3 text-[11px] font-medium text-[#57534E]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-red-600" />
                &gt;100 High
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-orange-500" />
                0–100 Low
              </span>
            </div>
          </div>
          {renderSectionTabHeaderControls({
            tab: proposalSectionTab,
            setTab: setProposalSectionTab,
            year: proposalMatrixYear,
            setYear: setProposalMatrixYear,
            datePresetVal: proposalDatePreset ?? datePreset,
            onPresetChange: (p) => handleSectionPresetChange('proposal', p),
            onApplyCustom: (r) => applySectionDateRange('proposal', r),
            dateAriaLabel: 'Proposal category date range',
            yearAriaLabel: 'Select year for proposal category monthly summary',
          })}
        </div>

        {proposalSectionTab !== 'chart' ? (
          renderMonthlyOrSummaryBody({
            tab: proposalSectionTab,
            months: proposalMatrixMonths,
            rows: proposalMatrix.rows,
            colTotals: proposalMatrix.colTotals,
            entityLabel: 'Proposal Category',
            pluralLabel: 'categories',
            emptyTitle: 'No proposal categories found',
            chartVariant: 'bar',
            sectionKind: 'proposal',
            hoveredRowName: hoveredProposal,
            setHoveredRowName: setHoveredProposal,
            onRowClick: (row) => {
              const found = proposalTypes.find((p) => p.name === row.name) || { name: row.name, value: row.total };
              setProposalYear(proposalMatrixYear === '3m' ? CURRENT_YEAR : proposalMatrixYear);
              setProposalMonth('all');
              setProposalPermitFilter(null);
              setSelectedProposal(found);
            },
          })
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 items-stretch gap-6 p-4">
          {/* Left: Proposal Category Table */}
          <div className="flex flex-col">
            {loading ? (
              <div className="p-5 space-y-2.5 animate-pulse">
                {[1, 2, 3, 4].map((i) => <div key={i} className="h-9 bg-slate-100 rounded" />)}
              </div>
            ) : proposalTypes.length === 0 ? (
              <div className="p-6"><EmptyState title="No proposal categories found" /></div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Proposal Category</th>
                      <th className="px-4 py-2.5 font-semibold text-right">File Count</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {proposalTypes.map((item, idx) => {
                      const isHighlighted = hoveredProposal === item.name;
                      return (
                        <tr
                          key={item.name}
                          onMouseEnter={() => setHoveredProposal(item.name)}
                          onMouseLeave={() => setHoveredProposal(null)}
                          onClick={() => {
                            setProposalYear(CURRENT_YEAR);
                            setProposalMonth('all');
                            setSelectedProposal(item);
                          }}
                          title="Click for monthly breakdown, permit types & issues"
                          className={`cursor-pointer transition-colors ${isHighlighted ? 'bg-blue-50/80' : 'hover:bg-[#FAF7F2]'}`}
                        >
                          <td className="px-4 py-2.5 font-medium text-[#141414] flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: KIND_COLORS[idx % KIND_COLORS.length] }}
                            />
                            <span>{item.name}</span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold tabular-nums text-[#141414]">
                            {Number(item.value || 0).toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right: Horizontal Bar Chart (Category Wise) */}
          <div className="flex flex-col justify-center">
            <div className="w-full" style={{ height: Math.max(260, proposalTypes.length * 50 + 30) }}>
              {loading ? (
                <div className="w-full h-[260px] bg-slate-100 rounded-lg animate-pulse" />
              ) : proposalTypes.length === 0 ? (
                <EmptyState title="No proposal chart data" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    layout="vertical"
                    data={proposalTypes}
                    margin={{ top: 8, right: 54, left: 8, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E0D3" horizontal={false} />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#57534E' }}
                      axisLine={{ stroke: '#E7E0D3' }}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={175}
                      interval={0}
                      tick={{ fontSize: 11, fill: '#1C1917', fontWeight: 500 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => (v.length > 25 ? `${v.slice(0, 23)}…` : v)}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(59, 130, 246, 0.06)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const p = payload[0]?.payload;
                        if (!p) return null;
                        return (
                          <div className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-lg text-xs max-w-[260px]">
                            <div className="font-bold text-slate-900 mb-1">{p.name}</div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-600">Files</span>
                              <span className="font-bold tabular-nums text-slate-900">
                                {Number(p.value || 0).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="value"
                      name="Files"
                      barSize={22}
                      radius={[0, 6, 6, 0]}
                      className="cursor-pointer"
                      onMouseEnter={(d) => setHoveredProposal(d?.name || null)}
                      onMouseLeave={() => setHoveredProposal(null)}
                      onClick={(d) => {
                        if (d?.name) {
                          setProposalYear(CURRENT_YEAR);
                          setProposalMonth('all');
                          setProposalPermitFilter(null);
                          setSelectedProposal({ name: d.name, value: d.value });
                        }
                      }}
                    >
                      <LabelList
                        dataKey="value"
                        position="right"
                        fontSize={11}
                        fontWeight={600}
                        fill="#1E293B"
                        formatter={(v) => Number(v || 0).toLocaleString()}
                      />
                      {proposalTypes.map((entry, idx) => (
                        <Cell
                          key={entry.name}
                          fill={KIND_COLORS[idx % KIND_COLORS.length]}
                          fillOpacity={hoveredProposal ? (hoveredProposal === entry.name ? 1 : 0.42) : 0.94}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
        )}
      </div>

      {/* Unified Permit Category & Donut Visualization Container */}
      <div
        id="section-permits"
        className={`apple-reveal apple-card bg-white rounded-xl border border-[#E7E0D3] shadow-xs overflow-hidden scroll-mt-20 transition-all duration-300 ${highlightedSection === 'permits' ? 'bhoomi-section-highlight' : ''}`}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <h3 className="text-lg font-bold tracking-tight text-[#141414]">
              {permitSectionTab === 'chart'
                ? 'Permit Category Distribution'
                : permitSectionTab === 'summary'
                  ? `Permit Category Summary (${permitMatrixYear === '3m' ? 'Last 3 Months' : permitMatrixYear})`
                  : `Permit Category Monthly Summary (${permitMatrixYear === '3m' ? 'Last 3 Months' : permitMatrixYear})`}
            </h3>
            <div className="hidden md:flex items-center gap-3 text-[11px] font-medium text-[#57534E]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-red-600" />
                &gt;100 High
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-orange-500" />
                0–100 Low
              </span>
            </div>
          </div>
          {renderSectionTabHeaderControls({
            tab: permitSectionTab,
            setTab: setPermitSectionTab,
            year: permitMatrixYear,
            setYear: setPermitMatrixYear,
            datePresetVal: permitDatePreset ?? datePreset,
            onPresetChange: (p) => handleSectionPresetChange('permit', p),
            onApplyCustom: (r) => applySectionDateRange('permit', r),
            dateAriaLabel: 'Permit category date range',
            yearAriaLabel: 'Select year for permit category monthly summary',
          })}
        </div>

        {permitSectionTab !== 'chart' ? (
          renderMonthlyOrSummaryBody({
            tab: permitSectionTab,
            months: permitMatrixMonths,
            rows: permitMatrix.rows,
            colTotals: permitMatrix.colTotals,
            entityLabel: 'Permit Type',
            pluralLabel: 'permit types',
            emptyTitle: 'No permit categories found',
            chartVariant: 'donut',
            sectionKind: 'permit',
            hoveredRowName: hoveredPermit,
            setHoveredRowName: setHoveredPermit,
            onRowClick: (row) => {
              const found = permitTypes.find((p) => p.name === row.name) || { name: row.name, value: row.total };
              setPermitYear(permitMatrixYear === '3m' ? CURRENT_YEAR : permitMatrixYear);
              setPermitMonth('all');
              setSelectedPermit(found);
            },
          })
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 items-stretch gap-6 p-4">
          {/* Left: Permit Type & File Count Table */}
          <div className="flex flex-col">
            {loading ? (
              <div className="p-5 space-y-2.5 animate-pulse">
                {[1, 2, 3, 4].map((i) => <div key={i} className="h-9 bg-slate-100 rounded" />)}
              </div>
            ) : permitTypes.length === 0 ? (
              <div className="p-6"><EmptyState title="No permit categories found" /></div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Permit Type</th>
                      <th className="px-4 py-2.5 font-semibold text-right">File Count</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {permitTypes.map((item, idx) => {
                      const isHighlighted = hoveredPermit === item.name;
                      return (
                        <tr
                          key={item.name}
                          onMouseEnter={() => setHoveredPermit(item.name)}
                          onMouseLeave={() => setHoveredPermit(null)}
                          onClick={() => { setPermitYear(CURRENT_YEAR); setPermitMonth('all'); setSelectedPermit(item); }}
                          title="Click for month-wise breakdown & top issues"
                          className={`cursor-pointer transition-colors ${isHighlighted ? 'bg-blue-50/80' : 'hover:bg-[#FAF7F2]'
                            }`}
                        >
                          <td className="px-4 py-2.5 font-medium text-[#141414] flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: KIND_COLORS[idx % KIND_COLORS.length] }}
                            />
                            {item.name}
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold tabular-nums text-[#141414]">
                            {item.value}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right: Donut Chart with Center Total & Callout Leader Lines */}
          <div className="flex flex-col justify-center items-center">
            <div className="w-full h-[330px] relative">
              {loading ? (
                <div className="w-full h-full bg-slate-100 rounded-lg animate-pulse" />
              ) : permitTypes.length === 0 ? (
                <EmptyState title="No permit chart data" />
              ) : (
                <>
                  {/* Center Total Readout */}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums leading-none">
                      {permitTotal.toLocaleString()}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 mt-1">
                      Total Permits
                    </span>
                  </div>

                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={permitTypes}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        startAngle={90}
                        endAngle={-270}
                        innerRadius={62}
                        outerRadius={94}
                        paddingAngle={1.5}
                        minAngle={4}
                        labelLine={false}
                        label={({ cx, cy, midAngle, outerRadius, name, index }) => {
                          const RADIAN = Math.PI / 180;
                          const sin = Math.sin(-midAngle * RADIAN);
                          const cos = Math.cos(-midAngle * RADIAN);
                          const sx = cx + (outerRadius + 2) * cos;
                          const sy = cy + (outerRadius + 2) * sin;
                          const mx = cx + (outerRadius + 22) * cos;
                          const my = cy + (outerRadius + 22) * sin;
                          const isRight = cos >= -0.02;
                          const ex = mx + (isRight ? 18 : -18);
                          const ey = my;
                          const textAnchor = isRight ? 'start' : 'end';
                          const color = KIND_COLORS[index % KIND_COLORS.length];
                          return (
                            <g>
                              <path
                                d={`M${sx},${sy}L${mx},${my}L${ex},${ey}`}
                                stroke={color}
                                strokeWidth={1.5}
                                fill="none"
                              />
                              <text
                                x={ex + (isRight ? 6 : -6)}
                                y={ey + 4}
                                textAnchor={textAnchor}
                                fill="#1E293B"
                                fontSize={12}
                                fontWeight={700}
                              >
                                {name}
                              </text>
                            </g>
                          );
                        }}
                        activeIndex={hoveredPermit ? permitTypes.findIndex((p) => p.name === hoveredPermit) : -1}
                        activeShape={(props) => {
                          const { cx, cy, innerRadius, outerRadius, startAngle, endAngle, fill } = props;
                          return (
                            <Sector
                              cx={cx}
                              cy={cy}
                              innerRadius={innerRadius - 2}
                              outerRadius={outerRadius + 6}
                              startAngle={startAngle}
                              endAngle={endAngle}
                              fill={fill}
                              stroke="#FFFFFF"
                              strokeWidth={2}
                            />
                          );
                        }}
                        onMouseEnter={(entry) => setHoveredPermit(entry?.name || null)}
                        onMouseLeave={() => setHoveredPermit(null)}
                        onClick={(entry) => {
                          if (entry?.name) {
                            setPermitYear(CURRENT_YEAR);
                            setPermitMonth('all');
                            setSelectedPermit({ name: entry.name, value: entry.value });
                          }
                        }}
                        className="cursor-pointer"
                      >
                        {permitTypes.map((entry, idx) => {
                          const isMatch = hoveredPermit === entry.name;
                          const opacity = hoveredPermit ? (isMatch ? 1 : 0.45) : 0.96;
                          return (
                            <Cell
                              key={entry.name}
                              fill={KIND_COLORS[idx % KIND_COLORS.length]}
                              fillOpacity={opacity}
                              stroke="#FFFFFF"
                              strokeWidth={2}
                            />
                          );
                        })}
                      </Pie>
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload || !payload.length) return null;
                          const p = payload[0];
                          const idx = permitTypes.findIndex((item) => item.name === p?.name);
                          const color = KIND_COLORS[(idx >= 0 ? idx : 0) % KIND_COLORS.length];
                          const val = Number(p?.value || 0);
                          const pct = permitTotal > 0 ? Math.round((val / permitTotal) * 1000) / 10 : 0;
                          return (
                            <div className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-lg text-xs min-w-[165px]">
                              <div className="font-bold text-slate-900 border-b border-slate-100 pb-1.5 mb-1.5 flex items-center gap-2">
                                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                                {p?.name}
                              </div>
                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-4">
                                  <span className="text-slate-600">Files</span>
                                  <span className="font-bold tabular-nums text-slate-900">
                                    {val.toLocaleString()}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </>
              )}
            </div>
          </div>
        </div>
        )}
      </div>

      {/* Proposal Category Monthly Report Modal */}
      {selectedProposal && (
        <div
          onClick={() => setSelectedProposal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[1px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FFFDF9] rounded-2xl border border-[#DFD6C5] shadow-2xl max-w-6xl w-full p-5 space-y-3.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E7E0D3] pb-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                  Proposal Category Monthly Report (Jan – Dec)
                </span>
                <h3 className="text-lg font-bold text-[#141414] mt-0.5">{selectedProposal.name}</h3>
                <p className="text-xs text-[#57534E]">
                  Files ({proposalYear === 'all' ? 'All Years' : proposalYear}):{' '}
                  <strong className="text-[#141414]">{selectedProposalYearTotal}</strong>{' '}
                  <span className="text-[#8A8178]">(Filtered total: {selectedProposal.value})</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Select Proposal Report Year"
                  value={proposalYear}
                  onChange={(e) => { setProposalYear(e.target.value); setProposalMonth('all'); }}
                  className="text-xs font-semibold text-[#141414] bg-white border border-[#DFD6C5] rounded-lg px-3 py-1.5 focus:outline-none focus:border-[#141414]"
                >
                  <option value="all">All Years</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setSelectedProposal(null)}
                  className="p-1.5 rounded-lg text-[#57534E] hover:text-[#141414] hover:bg-[#EFE9DD]"
                  aria-label="Close proposal popup"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* 12-Month Breakdown Grid (Single Row) */}
            <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2">
              {selectedProposalMonths.map((m) => {
                const isSelected = proposalMonth === m.month;
                return (
                  <button
                    type="button"
                    key={m.month}
                    onClick={() => setProposalMonth((prev) => (prev === m.month ? 'all' : m.month))}
                    className={`rounded-xl border px-2 py-2 text-center transition-all cursor-pointer ${isSelected
                      ? 'bg-emerald-100 border-emerald-600 ring-2 ring-emerald-500/40'
                      : m.count > 0
                        ? 'bg-emerald-50/50 border-emerald-200 hover:border-emerald-400'
                        : 'bg-[#FAF7F2]/60 border-[#E7E0D3]/70 opacity-65 hover:opacity-100'
                      }`}
                  >
                    <div className="text-[10px] font-semibold uppercase text-[#57534E]">{m.month}</div>
                    <div className={`mt-0.5 text-sm font-bold tabular-nums ${m.count > 0 || isSelected ? 'text-emerald-950' : 'text-[#57534E]'}`}>
                      {m.count}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Permit Types & Issues Breakdown */}
            <div className="border-t border-[#E7E0D3] pt-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#57534E]">
                  Showing breakdown for {proposalYear === 'all' ? 'All Years' : proposalYear}
                  {proposalMonth !== 'all' ? ` · ${proposalMonth}` : ''}
                </span>
                {proposalMonth !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setProposalMonth('all')}
                    className="text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    Show all months
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Permit Types */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h4 className="text-sm font-bold text-[#141414]">Permit Types</h4>
                    <span className="text-[11px] text-[#8A8178]">Click row to filter issues</span>
                  </div>
                  {selectedProposalPermits.length === 0 ? (
                    <p className="text-xs text-[#57534E]">No permit types recorded for this period.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2 font-semibold">#</th>
                            <th className="px-3 py-2 font-semibold">Permit Type</th>
                            <th className="px-3 py-2 font-semibold text-right">Files</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedProposalPermits.map((perm, idx) => {
                            const isSelected = proposalPermitFilter === perm.name;
                            return (
                              <tr
                                key={perm.name}
                                onClick={() => setProposalPermitFilter((prev) => (prev === perm.name ? null : perm.name))}
                                className={`cursor-pointer transition-colors ${isSelected ? 'bg-emerald-50 ring-1 ring-inset ring-emerald-500/40' : 'hover:bg-slate-50'}`}
                              >
                                <td className="px-3 py-1.5 font-semibold text-slate-500">{idx + 1}</td>
                                <td className="px-3 py-1.5 font-medium text-[#141414]">{perm.name}</td>
                                <td className="px-3 py-1.5 text-right font-bold tabular-nums text-[#141414]">{perm.value}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Issues Occurred */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h4 className="text-sm font-bold text-[#141414]">
                      Issues Occurred{proposalPermitFilter ? ` · ${proposalPermitFilter}` : ''}
                    </h4>
                    {proposalPermitFilter && (
                      <button
                        type="button"
                        onClick={() => setProposalPermitFilter(null)}
                        className="text-xs font-semibold text-emerald-700 hover:underline"
                      >
                        Clear filter
                      </button>
                    )}
                  </div>
                  {selectedProposalIssues.length === 0 ? (
                    <p className="text-xs text-[#57534E]">No issues recorded for this period.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2 font-semibold">#</th>
                            <th className="px-3 py-2 font-semibold">Issue Type</th>
                            <th className="px-3 py-2 font-semibold text-right">Files</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedProposalIssues.map((iss, idx) => (
                            <tr key={iss.name} className="hover:bg-slate-50">
                              <td className="px-3 py-1.5 font-semibold text-slate-500">{idx + 1}</td>
                              <td className="px-3 py-1.5 font-medium text-[#141414]">{iss.name}</td>
                              <td className="px-3 py-1.5 text-right font-bold tabular-nums text-[#141414]">{iss.value}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => { setSelectedProposal(null); setProposalPermitFilter(null); }}
                className="px-4 py-2 rounded-lg bg-[#141414] text-[#FAF7F2] text-xs font-semibold hover:bg-[#27272A]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Year Report Popup Modal for Selected Permit Type */}
      {selectedPermit && (
        <div
          onClick={() => setSelectedPermit(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[1px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FFFDF9] rounded-2xl border border-[#DFD6C5] shadow-2xl max-w-6xl w-full p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E7E0D3] pb-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                  Permit Category Monthly Report &amp; Breakdown
                </span>
                <h3 className="text-lg font-bold text-[#141414] mt-0.5">{selectedPermit.name}</h3>
                <p className="text-xs text-[#57534E] mt-0.5">
                  {permitYear === 'all' ? 'All Years' : `Year ${permitYear}`} Total:{' '}
                  <strong className="text-[#141414]">{selectedPermitYearTotal}</strong>{' '}
                  <span className="text-[#8A8178]">(All-time total: {selectedPermit.value})</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={permitYear}
                  onChange={(e) => { setPermitYear(e.target.value); setPermitMonth('all'); }}
                  aria-label="Select permit report year"
                  className="text-xs font-semibold text-[#141414] border border-[#DFD6C5] rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#141414]"
                >
                  <option value="all">All Years</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => { setSelectedPermit(null); setPermitIssueFilter(null); }}
                  className="p-1.5 rounded-lg text-[#57534E] hover:bg-[#EFE9DD] hover:text-[#141414]"
                  aria-label="Close"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Single-row 12-Month Breakdown Grid */}
            <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2">
              {selectedPermitMonths.map((m) => {
                const isSelected = permitMonth === m.month;
                return (
                  <button
                    type="button"
                    key={m.month}
                    onClick={() => setPermitMonth((prev) => (prev === m.month ? 'all' : m.month))}
                    className={`rounded-xl border px-2 py-2 text-center transition-all cursor-pointer ${isSelected
                      ? 'bg-blue-100 border-blue-600 ring-2 ring-blue-500/40'
                      : m.count > 0
                        ? 'bg-blue-50/50 border-blue-200 hover:border-blue-400'
                        : 'bg-[#FAF7F2]/60 border-[#E7E0D3]/70 opacity-65 hover:opacity-100'
                      }`}
                  >
                    <div className="text-[11px] font-semibold uppercase text-[#57534E]">{m.month}</div>
                    <div className={`mt-0.5 text-sm font-bold tabular-nums ${m.count > 0 || isSelected ? 'text-blue-950' : 'text-[#57534E]'}`}>
                      {m.count}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Breakdown Tables: Issues Occurred + Proposal Categories */}
            <div className="border-t border-[#E7E0D3] pt-3">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <h4 className="text-sm font-bold text-[#141414]">
                  Breakdown ({permitYear === 'all' ? 'All Years' : permitYear}{permitMonth !== 'all' ? ` · ${permitMonth}` : ''})
                </h4>
                {permitMonth !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setPermitMonth('all')}
                    className="text-xs font-semibold text-blue-600 hover:underline shrink-0"
                  >
                    Show all months
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                {/* Issues Occurred Table */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#57534E]">
                      Issues Occurred
                    </div>
                    <span className="text-[11px] text-[#8A8178]">Click row to filter categories</span>
                  </div>
                  {selectedPermitIssues.length === 0 ? (
                    <p className="text-xs text-[#57534E]">
                      No issue reasons recorded for {permitYear === 'all' ? 'All Years' : permitYear}{permitMonth !== 'all' ? ` (${permitMonth})` : ''}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-1.5 font-semibold">#</th>
                            <th className="px-3 py-1.5 font-semibold">Issue Type</th>
                            <th className="px-3 py-1.5 font-semibold text-right">Files</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedPermitIssues.map((iss, idx) => {
                            const isSelected = permitIssueFilter === iss.name;
                            return (
                              <tr
                                key={iss.name}
                                onClick={() => setPermitIssueFilter((prev) => (prev === iss.name ? null : iss.name))}
                                className={`cursor-pointer transition-colors ${isSelected ? 'bg-blue-50 ring-1 ring-inset ring-blue-500/40' : 'hover:bg-slate-50'}`}
                              >
                                <td className="px-3 py-1.5 font-semibold text-slate-500">{idx + 1}</td>
                                <td className="px-3 py-1.5 font-medium text-[#141414]">{iss.name}</td>
                                <td className="px-3 py-1.5 text-right font-bold tabular-nums text-[#141414]">
                                  {iss.value}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Proposal Categories Table */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#57534E]">
                      Proposal Categories{permitIssueFilter ? ` · ${permitIssueFilter}` : ''}
                    </div>
                    {permitIssueFilter && (
                      <button
                        type="button"
                        onClick={() => setPermitIssueFilter(null)}
                        className="text-xs font-semibold text-blue-600 hover:underline shrink-0"
                      >
                        Clear filter
                      </button>
                    )}
                  </div>
                  {selectedPermitProposals.length === 0 ? (
                    <p className="text-xs text-[#57534E]">
                      No proposal categories recorded for {permitYear === 'all' ? 'All Years' : permitYear}{permitMonth !== 'all' ? ` (${permitMonth})` : ''}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-1.5 font-semibold">#</th>
                            <th className="px-3 py-1.5 font-semibold">Proposal Category</th>
                            <th className="px-3 py-1.5 font-semibold text-right">Files</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedPermitProposals.map((prop, idx) => (
                            <tr key={prop.name} className="hover:bg-slate-50">
                              <td className="px-3 py-1.5 font-semibold text-slate-500">{idx + 1}</td>
                              <td className="px-3 py-1.5 font-medium text-[#141414]">{prop.name}</td>
                              <td className="px-3 py-1.5 text-right font-bold tabular-nums text-[#141414]">
                                {prop.value}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Year Report Popup Modal for Selected Issue Type */}
      {selectedIssue && (
        <div
          onClick={() => setSelectedIssue(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[1px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FFFDF9] rounded-2xl border border-[#DFD6C5] shadow-2xl max-w-6xl w-full p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E7E0D3] pb-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                  Full Year Monthly Report (Jan – Dec)
                </span>
                <h3 className="text-lg font-bold text-[#141414] mt-0.5">{selectedIssue.name}</h3>
                <p className="text-xs text-[#57534E]">
                  Total Applications ({issueYear === 'all' ? 'All Years' : issueYear}):{' '}
                  <strong className="text-[#141414]">{selectedIssueYearTotal}</strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Select Year"
                  value={issueYear}
                  onChange={(e) => { setIssueYear(e.target.value); setIssueMonth('all'); }}
                  className="text-xs font-semibold text-[#141414] bg-white border border-[#DFD6C5] rounded-lg px-3 py-1.5 focus:outline-none focus:border-[#141414]"
                >
                  <option value="all">All Years</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setSelectedIssue(null)}
                  className="p-1.5 rounded-lg text-[#57534E] hover:text-[#141414] hover:bg-[#EFE9DD]"
                  aria-label="Close popup"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Single-row 12-Month Breakdown Grid */}
            <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2">
              {selectedIssueMonths.map((m) => {
                const isSelected = issueMonth === m.month;
                return (
                  <button
                    type="button"
                    key={m.month}
                    onClick={() => setIssueMonth((prev) => (prev === m.month ? 'all' : m.month))}
                    className={`rounded-xl border px-2 py-2 text-center transition-all cursor-pointer ${isSelected
                      ? 'bg-indigo-100 border-indigo-600 ring-2 ring-indigo-500/40'
                      : m.count > 0
                        ? 'bg-indigo-50/50 border-indigo-200 hover:border-indigo-400'
                        : 'bg-[#FAF7F2]/60 border-[#E7E0D3]/70 opacity-65 hover:opacity-100'
                      }`}
                  >
                    <div className="text-[11px] font-semibold uppercase text-[#57534E]">{m.month}</div>
                    <div className={`mt-0.5 text-sm font-bold tabular-nums ${m.count > 0 || isSelected ? 'text-indigo-950' : 'text-[#57534E]'}`}>
                      {m.count}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Breakdown Tables: Permit Types + Proposal Categories */}
            <div className="border-t border-[#E7E0D3] pt-3">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <h4 className="text-sm font-bold text-[#141414]">
                  Breakdown ({issueYear === 'all' ? 'All Years' : issueYear}{issueMonth !== 'all' ? ` · ${issueMonth}` : ''})
                </h4>
                {issueMonth !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setIssueMonth('all')}
                    className="text-xs font-semibold text-indigo-600 hover:underline shrink-0"
                  >
                    Show all months
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                {/* Permit Types Table */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#57534E]">
                      Permit Types
                    </div>
                    <span className="text-[11px] text-[#8A8178]">Click row to filter categories</span>
                  </div>
                  {selectedIssuePermits.length === 0 ? (
                    <p className="text-xs text-[#57534E]">
                      No permit types recorded for {issueYear === 'all' ? 'All Years' : issueYear}{issueMonth !== 'all' ? ` (${issueMonth})` : ''}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-1.5 font-semibold">#</th>
                            <th className="px-3 py-1.5 font-semibold">Permit Type</th>
                            <th className="px-3 py-1.5 font-semibold text-right">Files</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedIssuePermits.map((perm, idx) => {
                            const isSelected = issuePermitFilter === perm.name;
                            return (
                              <tr
                                key={perm.name}
                                onClick={() => setIssuePermitFilter((prev) => (prev === perm.name ? null : perm.name))}
                                className={`cursor-pointer transition-colors ${isSelected ? 'bg-indigo-50 ring-1 ring-inset ring-indigo-500/40' : 'hover:bg-slate-50'}`}
                              >
                                <td className="px-3 py-1.5 font-semibold text-slate-500">{idx + 1}</td>
                                <td className="px-3 py-1.5 font-medium text-[#141414]">{perm.name}</td>
                                <td className="px-3 py-1.5 text-right font-bold tabular-nums text-[#141414]">
                                  {perm.value}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Proposal Categories Table */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#57534E]">
                      Proposal Categories{issuePermitFilter ? ` · ${issuePermitFilter}` : ''}
                    </div>
                    {issuePermitFilter && (
                      <button
                        type="button"
                        onClick={() => setIssuePermitFilter(null)}
                        className="text-xs font-semibold text-indigo-600 hover:underline shrink-0"
                      >
                        Clear filter
                      </button>
                    )}
                  </div>
                  {selectedIssueProposals.length === 0 ? (
                    <p className="text-xs text-[#57534E]">
                      No proposal categories recorded for {issueYear === 'all' ? 'All Years' : issueYear}{issueMonth !== 'all' ? ` (${issueMonth})` : ''}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-1.5 font-semibold">#</th>
                            <th className="px-3 py-1.5 font-semibold">Proposal Category</th>
                            <th className="px-3 py-1.5 font-semibold text-right">Files</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedIssueProposals.map((prop, idx) => (
                            <tr key={prop.name} className="hover:bg-slate-50">
                              <td className="px-3 py-1.5 font-semibold text-slate-500">{idx + 1}</td>
                              <td className="px-3 py-1.5 font-medium text-[#141414]">{prop.name}</td>
                              <td className="px-3 py-1.5 text-right font-bold tabular-nums text-[#141414]">
                                {prop.value}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedIssue(null)}
                className="px-4 py-2 rounded-lg bg-[#141414] text-[#FAF7F2] text-xs font-semibold hover:bg-[#27272A]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Employee Performance Modal */}
      {selectedEmpModal && (
        <div
          onClick={() => setSelectedEmpModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[1px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FFFDF9] rounded-2xl border border-[#DFD6C5] shadow-2xl max-w-6xl w-full p-5 space-y-3.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E7E0D3] pb-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                  Employee Monthly Report (Jan – Dec)
                </span>
                <h3 className="text-lg font-bold text-[#141414] mt-0.5">{selectedEmpModal.employeeName}</h3>
                <p className="text-xs text-[#57534E]">
                  Files Handled ({empModalYear === 'all' ? 'All Years' : empModalYear}):{' '}
                  <strong className="text-[#141414]">{selectedEmpYearTotal}</strong>{' '}
                  <span className="text-[#8A8178]">(Filtered total: {selectedEmpModal.totalHandled})</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Select Employee Report Year"
                  value={empModalYear}
                  onChange={(e) => { setEmpModalYear(e.target.value); setEmpModalMonth('all'); }}
                  className="text-xs font-semibold text-[#141414] bg-white border border-[#DFD6C5] rounded-lg px-3 py-1.5 focus:outline-none focus:border-[#141414]"
                >
                  <option value="all">All Years</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setSelectedEmpModal(null)}
                  className="p-1.5 rounded-lg text-[#57534E] hover:text-[#141414] hover:bg-[#EFE9DD]"
                  aria-label="Close employee popup"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* 12-Month Breakdown Grid */}
            <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2">
              {selectedEmpMonths.map((m) => {
                const isSelected = empModalMonth === m.month;
                return (
                  <button
                    type="button"
                    key={m.month}
                    onClick={() => setEmpModalMonth((prev) => (prev === m.month ? 'all' : m.month))}
                    className={`rounded-xl border px-2 py-2 text-center transition-all cursor-pointer ${isSelected
                      ? 'bg-blue-100 border-blue-600 ring-2 ring-blue-500/40'
                      : m.count > 0
                        ? 'bg-blue-50/50 border-blue-200 hover:border-blue-400'
                        : 'bg-[#FAF7F2]/60 border-[#E7E0D3]/70 opacity-65 hover:opacity-100'
                      }`}
                  >
                    <div className="text-[10px] font-semibold uppercase text-[#57534E]">{m.month}</div>
                    <div className={`mt-0.5 text-sm font-bold tabular-nums ${m.count > 0 || isSelected ? 'text-blue-950' : 'text-[#57534E]'}`}>
                      {m.count}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Issues & Permit Types Breakdown */}
            <div className="border-t border-[#E7E0D3] pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#57534E]">
                  Showing breakdown for {empModalYear === 'all' ? 'All Years' : empModalYear}
                  {empModalMonth !== 'all' ? ` · ${empModalMonth}` : ''}
                </span>
                {empModalMonth !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setEmpModalMonth('all')}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Show all months
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Issues Handled */}
                <div>
                  <h4 className="text-sm font-bold text-[#141414] mb-2">Issues Handled</h4>
                  {selectedEmpIssues.length === 0 ? (
                    <p className="text-xs text-[#57534E]">No issues recorded for this period.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2 font-semibold">#</th>
                            <th className="px-3 py-2 font-semibold">Issue Type</th>
                            <th className="px-3 py-2 font-semibold text-right">Files</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedEmpIssues.map((iss, idx) => (
                            <tr key={iss.name}>
                              <td className="px-3 py-1.5 font-semibold text-slate-500">{idx + 1}</td>
                              <td className="px-3 py-1.5 font-medium text-[#141414]">{iss.name}</td>
                              <td className="px-3 py-1.5 text-right font-bold tabular-nums text-[#141414]">{iss.value}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Permit Types Handled */}
                <div>
                  <h4 className="text-sm font-bold text-[#141414] mb-2">File Permit Types</h4>
                  {selectedEmpPermits.length === 0 ? (
                    <p className="text-xs text-[#57534E]">No permit types recorded for this period.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="px-3 py-2 font-semibold">#</th>
                            <th className="px-3 py-2 font-semibold">Permit Type</th>
                            <th className="px-3 py-2 font-semibold text-right">Files</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedEmpPermits.map((perm, idx) => (
                            <tr key={perm.name}>
                              <td className="px-3 py-1.5 font-semibold text-slate-500">{idx + 1}</td>
                              <td className="px-3 py-1.5 font-medium text-[#141414]">{perm.name}</td>
                              <td className="px-3 py-1.5 text-right font-bold tabular-nums text-[#141414]">{perm.value}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedEmpModal(null)}
                className="px-4 py-2 rounded-lg bg-[#141414] text-[#FAF7F2] text-xs font-semibold hover:bg-[#27272A]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Employee Performance Main Section */}
      <div
        id="section-employees"
        className={`apple-reveal apple-card bg-white rounded-xl border border-[#E7E0D3] shadow-xs overflow-hidden scroll-mt-20 transition-all duration-300 ${highlightedSection === 'employees' ? 'bhoomi-section-highlight' : ''}`}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <h3 className="text-lg font-bold tracking-tight text-[#141414] flex items-center gap-2">
              <Users className="h-5 w-5 text-blue-600" />
              {empSectionTab === 'chart'
                ? 'Employee Performance'
                : empSectionTab === 'summary'
                  ? `Employee Performance Summary (${empMatrixYear === '3m' ? 'Last 3 Months' : empMatrixYear})`
                  : `Employee Performance Monthly Summary (${empMatrixYear === '3m' ? 'Last 3 Months' : empMatrixYear})`}
            </h3>
          </div>
          {renderSectionTabHeaderControls({
            tab: empSectionTab,
            setTab: setEmpSectionTab,
            year: empMatrixYear,
            setYear: setEmpMatrixYear,
            datePresetVal: empDatePreset ?? datePreset,
            onPresetChange: (p) => handleSectionPresetChange('employee', p),
            onApplyCustom: (r) => applySectionDateRange('employee', r),
            dateAriaLabel: 'Employee performance date range',
            yearAriaLabel: 'Select year for employee monthly summary',
          })}
        </div>

        {empSectionTab !== 'chart' ? (
          renderMonthlyOrSummaryBody({
            tab: empSectionTab,
            months: empMatrixMonths,
            rows: empMatrix.rows,
            colTotals: empMatrix.colTotals,
            entityLabel: 'Employee Name',
            pluralLabel: 'employees',
            emptyTitle: 'No employee performance data',
            useThresholds: false,
            chartVariant: 'line',
            sectionKind: 'employee',
            empDetailsList: sortedSupportEmployees,
            hoveredRowName: hoveredEmp,
            setHoveredRowName: setHoveredEmp,
            onRowClick: (row) => {
              const found =
                sortedSupportEmployees.find((e) => e.employeeName === row.name) ||
                { employeeName: row.name, totalHandled: row.total, resolvedTickets: 0, pendingTickets: 0, inProgressTickets: 0 };
              setEmpModalYear(empMatrixYear === '3m' ? CURRENT_YEAR : empMatrixYear);
              setEmpModalMonth('all');
              setSelectedEmpModal(found);
            },
          })
        ) : loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-10 bg-slate-100 rounded" />)}
          </div>
        ) : sortedSupportEmployees.length === 0 ? (
          <div className="p-6"><EmptyState title="No employee performance data" /></div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 items-stretch gap-6 p-4">
            {/* Left: Clean 5-Column Employee Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Employee Name</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Files Handled</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Resolved</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Pending</th>
                    <th className="px-4 py-2.5 font-semibold text-right">In Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortedSupportEmployees.map((emp) => {
                    const isHighlighted = hoveredEmp === emp.employeeName;
                    return (
                      <tr
                        key={emp.employeeName}
                        onMouseEnter={() => setHoveredEmp(emp.employeeName)}
                        onMouseLeave={() => setHoveredEmp(null)}
                        onClick={() => {
                          setEmpModalYear(CURRENT_YEAR);
                          setEmpModalMonth('all');
                          setSelectedEmpModal(emp);
                        }}
                        title="Click for monthly files, issues & permit types"
                        className={`cursor-pointer transition-colors ${isHighlighted ? 'bg-blue-50/80' : 'hover:bg-[#FAF7F2]'
                          }`}
                      >
                        <td className="px-4 py-2.5 font-semibold text-blue-700">{emp.employeeName}</td>
                        <td className="px-4 py-2.5 text-right font-bold tabular-nums text-[#141414]">
                          {emp.totalHandled}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-emerald-700">
                          {emp.resolvedTickets}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-amber-700 font-medium">
                          {emp.pendingTickets}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">
                          {emp.inProgressTickets}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Right: Executive Column Chart Beside Table */}
            <div className="flex flex-col justify-center">
              <div className="w-full h-[380px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={sortedSupportEmployees}
                    margin={{ top: 26, right: 16, left: 0, bottom: 24 }}
                  >
                    <defs>
                      <linearGradient id="empBarGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#4F46E5" stopOpacity={0.95} />
                        <stop offset="100%" stopColor="#818CF8" stopOpacity={0.75} />
                      </linearGradient>
                      <linearGradient id="empBarGradActive" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#3730A3" stopOpacity={1} />
                        <stop offset="100%" stopColor="#4F46E5" stopOpacity={0.95} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E0D3" vertical={false} />
                    <XAxis
                      dataKey="employeeName"
                      interval={0}
                      angle={-20}
                      textAnchor="end"
                      height={50}
                      tick={{ fontSize: 11.5, fill: '#1C1917', fontWeight: 500 }}
                      axisLine={{ stroke: '#E7E0D3' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#57534E' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(79, 70, 229, 0.06)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const p = payload[0]?.payload;
                        if (!p) return null;
                        return (
                          <div className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-lg text-xs min-w-[175px]">
                            <div className="font-bold text-slate-900 border-b border-slate-100 pb-1.5 mb-1.5">
                              {p.employeeName}
                            </div>
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-4">
                                <span className="flex items-center gap-1.5 text-slate-600">
                                  <span className="h-2 w-2 rounded-full bg-indigo-600" />
                                  Files Handled
                                </span>
                                <span className="font-bold tabular-nums text-indigo-700">
                                  {Number(p.totalHandled || 0).toLocaleString()}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="flex items-center gap-1.5 text-slate-600">
                                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                  Resolved
                                </span>
                                <span className="font-semibold tabular-nums text-emerald-600">
                                  {Number(p.resolvedTickets || 0).toLocaleString()}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="flex items-center gap-1.5 text-slate-600">
                                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                                  Pending
                                </span>
                                <span className="font-semibold tabular-nums text-amber-600">
                                  {Number(p.pendingTickets || 0).toLocaleString()}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="flex items-center gap-1.5 text-slate-600">
                                  <span className="h-2 w-2 rounded-full bg-blue-500" />
                                  In Progress
                                </span>
                                <span className="font-semibold tabular-nums text-blue-600">
                                  {Number(p.inProgressTickets || 0).toLocaleString()}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="totalHandled"
                      name="Files Handled"
                      barSize={30}
                      radius={[8, 8, 0, 0]}
                      className="cursor-pointer"
                      onMouseEnter={(barData) => setHoveredEmp(barData?.employeeName || null)}
                      onMouseLeave={() => setHoveredEmp(null)}
                      onClick={(barData) => {
                        if (barData?.employeeName) {
                          setEmpModalYear(CURRENT_YEAR);
                          setEmpModalMonth('all');
                          setSelectedEmpModal(barData);
                        }
                      }}
                    >
                      {sortedSupportEmployees.map((entry) => {
                        const isMatch = hoveredEmp === entry.employeeName;
                        const opacity = hoveredEmp ? (isMatch ? 1 : 0.48) : 1;
                        return (
                          <Cell
                            key={entry.employeeName}
                            fill={isMatch ? 'url(#empBarGradActive)' : 'url(#empBarGrad)'}
                            fillOpacity={opacity}
                          />
                        );
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* File-Wise Tracking (Admin: all files | User: files taken up by user) */}
      <div
        id="section-tracking"
        className={`apple-reveal apple-card bg-white rounded-xl border border-[#E7E0D3] shadow-xs overflow-hidden scroll-mt-20 transition-all duration-300 ${highlightedSection === 'tracking' ? 'bhoomi-section-highlight' : ''}`}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold tracking-tight text-[#141414] flex items-center gap-2">
            <FileText className="h-5 w-5 text-indigo-600" />
            {user?.role === 'scrutiny_officer' ? 'My File Tracking' : 'File-Wise Tracking'}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#57534E] absolute left-3 top-2.5" />
              <input
                type="text"
                value={trackQuery}
                onChange={(e) => {
                  setTrackQuery(e.target.value);
                  setTrackPage(1);
                }}
                placeholder="Search File No., Ticket, Issue..."
                className="pl-8 pr-3 py-1.5 text-xs border border-[#DFD6C5] rounded-lg bg-[#FAF7F2] focus:bg-white focus:outline-none focus:border-[#141414] w-56"
              />
            </div>
            <select
              aria-label="Filter tracking by permit type"
              value={trackPermit}
              onChange={(e) => {
                setTrackPermit(e.target.value);
                setTrackPage(1);
              }}
              className="text-xs font-medium text-[#141414] border border-[#DFD6C5] rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#141414]"
            >
              <option value="">All Permits</option>
              {(options['Permit Type'] || []).map((v) => (
                <option key={v} value={v}>{formatPermitLabel(v)}</option>
              ))}
            </select>
            <select
              aria-label="Filter tracking by status"
              value={trackStatus}
              onChange={(e) => {
                setTrackStatus(e.target.value);
                setTrackPage(1);
              }}
              className="text-xs font-medium text-[#141414] border border-[#DFD6C5] rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#141414]"
            >
              <option value="">All Statuses</option>
              {(options['File Status'] || ['Resolved', 'Pending', 'In Progress', 'On Hold']).map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
            <SectionDateControl
              value={trackDatePreset ?? datePreset}
              onPresetChange={(p) => {
                setTrackDatePreset(p);
                setTrackPage(1);
                if (p === 'customDateTime') return;
                const r = getDateRangeForPreset(p);
                if (r) setTrackDateRange(r);
              }}
              onApplyCustom={(r) => {
                setTrackPage(1);
                setTrackDateRange(r);
              }}
              ariaLabel="File tracking date range"
            />
          </div>
        </div>

        {trackLoading ? (
          <div className="p-6 space-y-2.5 animate-pulse">
            {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-10 bg-slate-100 rounded" />)}
          </div>
        ) : trackData.items.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No matching files found"
              description="Try clearing the search query or adjusting the filters."
            />
          </div>
        ) : issueSectionTab === 'summary' ? (() => {
          const grandTotal = issueMatrixColTotals.reduce((a, b) => a + b, 0);
          const topIssue = issueMatrixRows[0];
          let peakIdx = 0;
          issueMatrixColTotals.forEach((v, i) => {
            if (v > (issueMatrixColTotals[peakIdx] || 0)) peakIdx = i;
          });
          const peakMonth = issueMatrixMonths[peakIdx];
          const peakCount = issueMatrixColTotals[peakIdx] || 0;
          const highIssues = issueMatrixRows.filter((r) => r.total > 100);
          const lowIssues = issueMatrixRows.filter((r) => r.total > 0 && r.total <= 100);

          return loading ? (
            <div className="p-5 space-y-2.5 animate-pulse">
              {[1, 2, 3, 4].map((i) => <div key={i} className="h-9 bg-slate-100 rounded" />)}
            </div>
          ) : issueMatrixRows.length === 0 ? (
            <div className="p-6"><EmptyState title="No issue records found" /></div>
          ) : (
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/50 p-3">
                  <div className="text-[11px] font-semibold uppercase text-[#57534E]">Total Files</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-[#141414]">
                    {grandTotal.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-[#57534E] mt-0.5">
                    Across {issueMatrixRows.length} issue types
                  </div>
                </div>
                <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/50 p-3">
                  <div className="text-[11px] font-semibold uppercase text-[#57534E]">Peak Month</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-[#141414]">{peakMonth}</div>
                  <div className="text-[11px] font-semibold text-red-600 mt-0.5">
                    {peakCount.toLocaleString()} files reported
                  </div>
                </div>
                <div className="rounded-xl border border-red-200 bg-red-50/40 p-3">
                  <div className="text-[11px] font-semibold uppercase text-red-700">High Issues (&gt;100)</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-red-600">
                    {highIssues.length} <span className="text-xs font-semibold">Issue Types</span>
                  </div>
                  <div className="text-[11px] text-red-700/80 mt-0.5">
                    {highIssues.reduce((s, r) => s + r.total, 0).toLocaleString()} files total
                  </div>
                </div>
                <div className="rounded-xl border border-orange-200 bg-orange-50/40 p-3">
                  <div className="text-[11px] font-semibold uppercase text-orange-800">Low Issues (0–100)</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-orange-600">
                    {lowIssues.length} <span className="text-xs font-semibold">Issue Types</span>
                  </div>
                  <div className="text-[11px] text-orange-700/80 mt-0.5">
                    {lowIssues.reduce((s, r) => s + r.total, 0).toLocaleString()} files total
                  </div>
                </div>
              </div>

              {topIssue && (
                <div className="rounded-xl border border-[#E7E0D3] bg-[#FAF7F2]/60 px-4 py-2.5 text-xs text-[#57534E] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Top Issue: <strong className="text-[#141414]">{topIssue.name}</strong> —{' '}
                    <strong className={topIssue.total > 100 ? 'text-red-600' : 'text-orange-600'}>
                      {topIssue.total.toLocaleString()}
                    </strong>{' '}
                    files
                  </span>
                  <button
                    type="button"
                    onClick={() => openIssueFilesModal(topIssue.name, issueMatrixYear === '3m' ? 'all' : issueMatrixYear, 'all')}
                    className="font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    View Files →
                  </button>
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-[#E7E0D3] bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3.5 py-2 font-semibold">Issue Type</th>
                      <th className="px-3.5 py-2 font-semibold text-right">Files</th>
                      <th className="px-3.5 py-2 font-semibold text-right">Severity</th>
                      <th className="px-3.5 py-2 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {issueMatrixRows.map((r) => {
                      const sev =
                        r.total > 100
                          ? { label: 'High', cls: 'text-red-600 font-bold' }
                          : { label: 'Low', cls: 'text-orange-600 font-semibold' };
                      return (
                        <tr key={r.name} className="hover:bg-[#FAF7F2]">
                          <td className="px-3.5 py-2 font-medium text-[#141414]">{r.name}</td>
                          <td className={`px-3.5 py-2 text-right tabular-nums ${sev.cls}`}>
                            {r.total.toLocaleString()}
                          </td>
                          <td className={`px-3.5 py-2 text-right ${sev.cls}`}>{sev.label}</td>
                          <td className="px-3.5 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => openIssueFilesModal(r.name, issueMatrixYear === '3m' ? 'all' : issueMatrixYear, 'all')}
                              className="font-semibold text-blue-600 hover:underline cursor-pointer"
                            >
                              View Files
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })() : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="sticky left-0 z-10 bg-slate-50 px-2.5 py-2.5 font-semibold border-r border-slate-200/70">
                      File No.
                    </th>
                    <th className="px-2 py-2.5 font-semibold whitespace-nowrap">Ticket</th>
                    <th className="px-2 py-2.5 font-semibold whitespace-nowrap">Permit</th>
                    <th className="px-2 py-2.5 font-semibold">Issue / Reason</th>
                    {user?.role !== 'scrutiny_officer' && (
                      <th className="px-2 py-2.5 font-semibold whitespace-nowrap">Handled By</th>
                    )}
                    <th className="px-2 py-2.5 font-semibold text-center whitespace-nowrap">Resub.</th>
                    <th className="px-2 py-2.5 font-semibold">Status</th>
                    <th className="px-2 py-2.5 font-semibold">SLA</th>
                    <th className="sticky right-0 z-10 bg-slate-50 px-2.5 py-2.5 font-semibold text-right border-l border-slate-200/70">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {trackData.items.map((rec) => {
                    const hasMultiple = (rec.entryCount || 1) > 1 && Array.isArray(rec.history);
                    const isExpanded = expandedTrackFile === rec.fileNo;
                    const isTrackHighlighted =
                      highlightedTrackFile &&
                      (String(rec.fileNo || '').toLowerCase() === String(highlightedTrackFile).toLowerCase() ||
                        String(rec.recordId || '').toLowerCase() === String(highlightedTrackFile).toLowerCase());
                    const isRepeat = (rec.entryCount || 0) >= 3 || (Number(rec.resubmissionCount) || 0) >= 3;
                    const extraIssues = Array.isArray(rec.issues) && rec.issues.length > 1 ? rec.issues.length - 1 : 0;
                    const colCount = user?.role !== 'scrutiny_officer' ? 9 : 8;
                    return (
                      <Fragment key={rec.fileNo || rec.recordId}>
                        <tr
                          onClick={() => hasMultiple && setExpandedTrackFile(isExpanded ? null : rec.fileNo)}
                          className={`group transition-colors ${hasMultiple ? 'cursor-pointer' : ''} ${
                            isTrackHighlighted
                              ? 'bg-blue-50/90 ring-2 ring-inset ring-blue-500'
                              : isExpanded
                                ? 'bg-indigo-50/50'
                                : 'hover:bg-[#FAF7F2]'
                          }`}
                        >
                          <td
                            className={`sticky left-0 z-10 px-2.5 py-2 font-semibold text-blue-700 whitespace-nowrap border-r border-slate-200/70 transition-colors ${
                              isExpanded ? 'bg-indigo-50' : 'bg-white group-hover:bg-[#FAF7F2]'
                            }`}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <Link
                                to={`/tickets/${encodeURIComponent(rec.recordId)}`}
                                onClick={(e) => e.stopPropagation()}
                                className="hover:underline"
                              >
                                {rec.fileNo}
                              </Link>
                              {hasMultiple && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700">
                                  {rec.entryCount}
                                  <ChevronDown
                                    className={`h-3 w-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                                  />
                                </span>
                              )}
                              {isRepeat && (
                                <span
                                  title="Repeat issue / high resubmission count"
                                  className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200"
                                >
                                  Repeat
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-xs text-slate-600 whitespace-nowrap">
                            {rec.ticketNo || '—'}
                          </td>
                          <td className="px-2 py-2 text-xs font-medium text-slate-700 max-w-[125px] truncate" title={rec.permitType || '—'}>
                            {rec.permitType || '—'}
                          </td>
                          <td className="px-2 py-2 text-xs text-slate-700 max-w-[180px]" title={(rec.issues || [rec.supportReason]).join(' · ')}>
                            <div className="flex items-center gap-1">
                              <span className="truncate">{rec.supportReason || '—'}</span>
                              {extraIssues > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold shrink-0">
                                  +{extraIssues}
                                </span>
                              )}
                            </div>
                          </td>
                          {user?.role !== 'scrutiny_officer' && (
                            <td className="px-2 py-2 text-xs font-medium text-slate-800 max-w-[125px] truncate" title={rec.supportedBy || '—'}>
                              {rec.supportedBy || '—'}
                            </td>
                          )}
                          <td className="px-2 py-2 text-xs font-semibold tabular-nums text-center text-slate-700 whitespace-nowrap">
                            {rec.resubmissionCount ?? 0}
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap">
                            <StatusBadge status={rec.fileStatus} />
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap">
                            <SLABadge sla={rec.sla} breached={rec.slaBreached} compliant={rec.slaCompliant} />
                          </td>
                          <td
                            className={`sticky right-0 z-10 px-2.5 py-2 text-right whitespace-nowrap border-l border-slate-200/70 transition-colors ${
                              isExpanded ? 'bg-indigo-50' : 'bg-white group-hover:bg-[#FAF7F2]'
                            }`}
                          >
                            <Link
                              to={`/tickets/${encodeURIComponent(rec.recordId)}`}
                              onClick={(e) => e.stopPropagation()}
                              title="View details"
                              aria-label="View details"
                              className="inline-flex items-center justify-center h-7 w-7 rounded-lg text-blue-600 hover:bg-blue-50 hover:text-blue-700 transition-colors"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>
                          </td>
                        </tr>
                        {hasMultiple && isExpanded && (
                          <tr className="bg-indigo-50/30">
                            <td colSpan={colCount} className="px-3 py-2.5">
                              <div className="bg-white rounded-lg border border-indigo-200 overflow-hidden shadow-xs">
                                <div className="px-3 py-1.5 bg-indigo-50/60 border-b border-indigo-100 text-[11px] font-bold uppercase tracking-wider text-indigo-900">
                                  History for {rec.fileNo} ({rec.entryCount} entries)
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-left text-xs">
                                    <thead className="bg-slate-50 text-[11px] text-slate-500 uppercase border-b border-slate-200">
                                      <tr>
                                        <th className="sticky left-0 z-10 bg-slate-50 px-2.5 py-1.5 font-semibold border-r border-slate-200/70">
                                          Stage
                                        </th>
                                        <th className="px-2 py-1.5 font-semibold whitespace-nowrap">Date</th>
                                        <th className="px-2 py-1.5 font-semibold whitespace-nowrap">Ticket</th>
                                        <th className="px-2 py-1.5 font-semibold">Issue / Reason</th>
                                        <th className="px-2 py-1.5 font-semibold whitespace-nowrap">Handled By</th>
                                        <th className="px-2 py-1.5 font-semibold text-center whitespace-nowrap">Resub.</th>
                                        <th className="px-2 py-1.5 font-semibold">Status</th>
                                        <th className="px-2 py-1.5 font-semibold">SLA</th>
                                        <th className="sticky right-0 z-10 bg-slate-50 px-2.5 py-1.5 font-semibold text-right border-l border-slate-200/70">
                                          Action
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {[...rec.history].reverse().map((h, hIdx) => {
                                        const touchNum = hIdx + 1;
                                        const stageLabel = touchNum === 1 ? 'Initial' : `Touch #${touchNum}`;
                                        return (
                                          <tr key={h.recordId} className="group/hist hover:bg-slate-50">
                                            <td className="sticky left-0 z-10 bg-white group-hover/hist:bg-slate-50 px-2.5 py-1.5 whitespace-nowrap border-r border-slate-200/70">
                                              <span
                                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${touchNum === 1
                                                  ? 'bg-slate-100 text-slate-700'
                                                  : 'bg-indigo-100 text-indigo-700'
                                                  }`}
                                              >
                                                {stageLabel}
                                              </span>
                                            </td>
                                            <td className="px-2 py-1.5 text-slate-600 whitespace-nowrap">{h.startDate || '—'}</td>
                                            <td className="px-2 py-1.5 text-slate-600 whitespace-nowrap">{h.ticketNo || '—'}</td>
                                            <td className="px-2 py-1.5 text-slate-800 max-w-[190px] truncate" title={h.supportReason || '—'}>{h.supportReason || '—'}</td>
                                            <td className="px-2 py-1.5 font-medium text-slate-800 max-w-[110px] truncate" title={h.supportedBy || '—'}>{h.supportedBy || '—'}</td>
                                            <td className="px-2 py-1.5 text-center tabular-nums text-slate-700">{h.resubmissionCount ?? 0}</td>
                                            <td className="px-2 py-1.5 whitespace-nowrap"><StatusBadge status={h.fileStatus} /></td>
                                            <td className="px-2 py-1.5 whitespace-nowrap">
                                              <SLABadge sla={h.sla} breached={h.slaBreached} compliant={h.slaCompliant} />
                                            </td>
                                            <td className="sticky right-0 z-10 bg-white group-hover/hist:bg-slate-50 px-2.5 py-1.5 text-right whitespace-nowrap border-l border-slate-200/70">
                                              <Link
                                                to={`/tickets/${encodeURIComponent(h.recordId)}`}
                                                title="View details"
                                                aria-label="View details"
                                                className="inline-flex items-center justify-center h-7 w-7 rounded-lg text-blue-600 hover:bg-blue-50 hover:text-blue-700 transition-colors"
                                              >
                                                <Eye className="h-4 w-4" />
                                              </Link>
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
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

            {/* Pagination Footer */}
            <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-[#57534E] bg-[#FAF7F2]/60">
              <span>
                Page <strong className="text-[#141414]">{trackPage}</strong> of{' '}
                <strong className="text-[#141414]">{trackData.totalPages}</strong> ·{' '}
                <strong className="text-[#141414]">{trackData.total.toLocaleString()}</strong> files
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={trackPage <= 1}
                  onClick={() => setTrackPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DFD6C5] bg-white font-semibold text-[#141414] disabled:opacity-40 hover:bg-[#FAF7F2]"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={trackPage >= trackData.totalPages}
                  onClick={() => setTrackPage((p) => Math.min(trackData.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DFD6C5] bg-white font-semibold text-[#141414] disabled:opacity-40 hover:bg-[#FAF7F2]"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
