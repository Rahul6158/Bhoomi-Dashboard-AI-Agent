/**
 * api.js
 * Central client communicating with the Google Apps Script Web App backend
 * backed by Google Sheets (Scrutiny_Records + Users RBAC).
 */

const APPS_SCRIPT_URL = (import.meta.env.VITE_APPS_SCRIPT_URL || '').trim();
const BACKEND_BASE_URL = (import.meta.env.VITE_BACKEND_URL || '').trim().replace(/\/$/, '');
const TOKEN_STORAGE_KEY = 'scrutiny_apps_script_token';
const DEMO_TOKEN = 'demo-session-token';

function backendUrl(path) {
  return BACKEND_BASE_URL ? `${BACKEND_BASE_URL}${path}` : path;
}

async function fetchDemoOverview(payload = {}) {
  const f = payload?.filters || payload || {};
  const params = new URLSearchParams();
  if (f.application && f.application !== 'All') params.set('application', f.application);
  if (f.permitType && f.permitType !== 'All') params.set('permit_type', f.permitType);
  if (f.supportedBy && f.supportedBy !== 'All') params.set('supported_by', f.supportedBy);
  if (f.fileStatus && f.fileStatus !== 'All') params.set('file_status', f.fileStatus);
  if (f.supportReason && f.supportReason !== 'All') params.set('support_reason', f.supportReason);
  if (f.dateRange && f.dateRange !== 'all') params.set('date_range', f.dateRange);
  const qs = params.toString();
  const res = await fetch(qs ? `/api/analytics/overview?${qs}` : '/api/analytics/overview');
  if (!res.ok) return null;
  return res.json();
}

async function handleDemoAction(action, payload = {}) {
  if (action === 'logout') return {};
  if (action === 'getDropdownOptions') {
    try {
      const data = await fetchDemoOverview();
      const fo = data?.filter_options || {};
      const stripAll = (arr) => (Array.isArray(arr) ? arr.filter((x) => x !== 'All') : []);
      return {
        options: {
          application: stripAll(fo.applications),
          permitType: stripAll(fo.permit_types),
          fileStatus: stripAll(fo.file_statuses),
          supportReason: stripAll(fo.support_reasons),
          supportedBy: stripAll(fo.supported_by),
        },
        employees: stripAll(fo.supported_by).map((name) => ({ name, role: 'scrutiny_officer' })),
      };
    } catch {
      return { options: {}, employees: [] };
    }
  }
  if (action === 'listUsers') return { users: [] };
  if (action === 'getAuditLogs') return { logs: [] };
  if (action === 'searchRecords' || action === 'getMyRecords') {
    try {
      const params = new URLSearchParams();
      if (payload.query) params.set('search', payload.query);
      if (payload.fileStatus && payload.fileStatus !== 'All') params.set('file_status', payload.fileStatus);
      if (payload.permitType && payload.permitType !== 'All') params.set('permit_type', payload.permitType);
      if (payload.application && payload.application !== 'All') params.set('application', payload.application);
      if (payload.supportedBy && payload.supportedBy !== 'All') params.set('supported_by', payload.supportedBy);
      if (payload.supportReason && payload.supportReason !== 'All') params.set('support_reason', payload.supportReason);
      if (payload.page) params.set('page', String(payload.page));
      if (payload.pageSize) params.set('page_size', String(payload.pageSize));
      const res = await fetch(`/api/analytics/records?${params.toString()}`);
      if (res.ok) return res.json();
    } catch {
      // backend optional in offline demo mode
    }
    return { items: [], total: 0, totalPages: 1 };
  }
  if (action === 'getTicketDetails' && payload.recordId) {
    try {
      const res = await fetch(`/api/analytics/record/${encodeURIComponent(payload.recordId)}`);
      if (res.ok) return res.json();
    } catch {
      // backend optional in offline demo mode
    }
    return {};
  }
  if (action === 'getEmployeeAnalytics') {
    return { supportPerformance: [], assignedPerformance: [] };
  }
  if (action === 'getSLAReport') {
    return {
      slaAchievementPct: 0,
      eligibleResolved: 0,
      compliantCount: 0,
      breachedCount: 0,
      bandBreakdown: [],
      breachedTickets: [],
      pendingAgingTickets: [],
    };
  }
  if (action === 'getDashboardBundle' || action === 'getDashboardSummary') {
    let kpis = {
      totalTickets: 0,
      resolvedTickets: 0,
      resolutionRate: 0,
      pendingTickets: 0,
      totalResubmissions: 0,
      inProgressTickets: 0,
      avgResolutionTime: 0,
      slaAchievementPct: 0,
      slaBreachedTickets: 0,
      sentSlaPct: 0,
      sentAvgHours: 0,
      supportSlaPct: 0,
      supportAvgHours: 0,
    };
    let charts = {};
    let supportPerformance = [];
    try {
      const data = await fetchDemoOverview(payload);
      const s = data?.summary || {};
      const total = s.total_files || 0;
      const resolved = s.resolved || 0;
      const avgHours = Math.round(((s.avg_resolution_minutes || 0) / 60) * 100) / 100;
      kpis = {
        totalTickets: total,
        resolvedTickets: resolved,
        resolutionRate: total > 0 ? Math.round((resolved / total) * 1000) / 10 : 0,
        pendingTickets: s.pending || 0,
        totalResubmissions: s.resubmissions || 0,
        inProgressTickets: s.in_progress || 0,
        avgResolutionTime: avgHours,
        slaAchievementPct: s.overall_sla_pct ?? s.sla_compliance_pct ?? 0,
        slaBreachedTickets: s.sla_breached_count || 0,
        sentSlaPct: s.scrutiny_sla_pct ?? 0,
        sentAvgHours: s.scrutiny_avg_hours ?? 0,
        supportSlaPct: s.resolution_sla_pct ?? s.sla_compliance_pct ?? 0,
        supportAvgHours: avgHours,
      };
      const permitData = data?.charts?.by_permit_type?.data || [];
      const reasonData = (data?.investigation?.top_support_reasons || []).map((r) => ({
        name: r.reason,
        value: r.count,
      }));
      charts = {
        permitTypeDistribution: permitData.map((d) => ({
          name: d.permit_type ?? d[data?.charts?.by_permit_type?.x_axis] ?? '',
          value: Number(d.count ?? d[data?.charts?.by_permit_type?.y_axis] ?? 0),
        })),
        supportReasonDistribution: reasonData,
      };
      supportPerformance = (data?.team_comparison?.comparison || []).map((t) => ({
        employeeName: t.supported_by,
        totalHandled: t.summary?.total_files || t.value || 0,
        resolvedTickets: t.summary?.resolved || 0,
        pendingTickets: t.summary?.pending || 0,
        inProgressTickets: t.summary?.in_progress || 0,
        avgResolutionTime: Math.round(((t.summary?.avg_resolution_minutes || 0) / 60) * 100) / 100,
        slaAchievementPct: t.summary?.overall_sla_pct ?? t.summary?.sla_compliance_pct ?? 0,
        resubmissionCount: t.summary?.resubmissions || 0,
      }));
    } catch {
      // backend optional in offline demo mode
    }
    if (action === 'getDashboardSummary') return { kpis };
    return {
      summary: { kpis },
      charts,
      employeeAnalytics: { supportPerformance, assignedPerformance: [] },
      tracking: { items: [], total: 0, totalPages: 1 },
    };
  }
  return {};
}

const readCache = new Map();
const SESSION_CACHE_PREFIX = 'scrutiny_rc_v2:';

function getScopedCacheKey(action, payload = {}) {
  const tok = getSessionToken();
  const tokTag = tok ? tok.slice(0, 8) : 'anon';
  return `${tokTag}:${action}:${JSON.stringify(payload || {})}`;
}

const CACHEABLE_ACTIONS = new Set([
  'getDashboardBundle',
  'getDashboardSummary',
  'getChartData',
  'getEmployeeAnalytics',
  'getSLAReport',
  'getDropdownOptions',
]);

const MUTATING_ACTIONS = new Set([
  'logout',
  'createRecord',
  'updateRecord',
  'reviewRecord',
  'deleteRecord',
  'createUser',
  'updateUser',
  'deleteUser',
  'revokeUserSessions',
  'resetUserPassword',
  'assignApplications',
  'saveEmployee',
  'saveDropdownOption',
  'initializeDatabase',
]);

export function getCachedResult(action, payload = {}) {
  const key = getScopedCacheKey(action, payload);
  if (readCache.has(key)) return readCache.get(key);
  try {
    const raw = sessionStorage.getItem(SESSION_CACHE_PREFIX + key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.exp > Date.now()) {
        readCache.set(key, parsed.data);
        return parsed.data;
      }
      sessionStorage.removeItem(SESSION_CACHE_PREFIX + key);
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function invalidateReadCache() {
  readCache.clear();
  try {
    const toRemove = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(SESSION_CACHE_PREFIX)) toRemove.push(k);
    }
    toRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

export function isAppsScriptHosted() {
  return Boolean(typeof window !== 'undefined' && window.google?.script?.run);
}

export function isBackendConfigured() {
  return isAppsScriptHosted() || Boolean(APPS_SCRIPT_URL);
}

export function getSessionToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setSessionToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function runViaGoogleScript(action, token, payload) {
  return new Promise((resolve, reject) => {
    window.google.script.run
      .withSuccessHandler((res) => resolve(res || {}))
      .withFailureHandler((err) => reject(new Error(err?.message || String(err))))
      .apiCall(action, token, payload);
  });
}

async function callAppsScript(action, payload = {}, { tokenOverride = null, skipCache = false } = {}) {
  const hosted = isAppsScriptHosted();
  if (!hosted && !APPS_SCRIPT_URL) {
    throw new Error('VITE_APPS_SCRIPT_URL is not configured in frontend/.env.');
  }

  const isCacheable = CACHEABLE_ACTIONS.has(action);
  const cacheKey = getScopedCacheKey(action, payload);

  if (MUTATING_ACTIONS.has(action)) {
    invalidateReadCache();
  } else if (isCacheable && !skipCache) {
    const cached = getCachedResult(action, payload);
    if (cached) return cached;
  }

  const token = tokenOverride !== null ? tokenOverride : getSessionToken();

  if (token === DEMO_TOKEN) {
    return handleDemoAction(action, payload);
  }

  let json;
  if (hosted) {
    json = await runViaGoogleScript(action, token, payload);
    if (json.success === false) {
      const err = new Error(String(json.message || 'Request failed'));
      err.status = json.status || 400;
      throw err;
    }
  } else {
    // text/plain avoids CORS preflight (OPTIONS) which Google Apps Script does not handle
    const bodyStr = JSON.stringify({ action, token, payload });
    let res;
    try {
      res = await fetch(APPS_SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: bodyStr,
        redirect: 'follow',
      });
    } catch (firstErr) {
      // Retry once after a brief delay for transient Apps Script redirect/network hiccups
      await new Promise((r) => setTimeout(r, 450));
      try {
        res = await fetch(APPS_SCRIPT_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: bodyStr,
          redirect: 'follow',
        });
      } catch {
        throw firstErr;
      }
    }

    json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) {
      const msg = json.message || json.detail || `Request failed (${res.status})`;
      const err = new Error(String(msg));
      err.status = json.status || res.status;
      throw err;
    }
  }

  if (isCacheable) {
    readCache.set(cacheKey, json.data);
    try {
      sessionStorage.setItem(
        SESSION_CACHE_PREFIX + cacheKey,
        JSON.stringify({ exp: Date.now() + 5 * 60 * 1000, data: json.data })
      );
    } catch {
      // ignore quota/storage errors
    }
  }

  return json.data;
}

export const api = {
  // Authentication & Session (Google Sheets Users RBAC)
  login: async (email, password) => {
    const data = await callAppsScript('login', { email, password }, { tokenOverride: '' });
    if (data?.token) {
      setSessionToken(data.token);
    }
    return data;
  },
  verifySession: (tokenOverride = null) =>
    callAppsScript('verifySession', {}, { tokenOverride }),
  logoutSessionCookie: async () => {
    const token = getSessionToken();
    setSessionToken('');
    readCache.clear();
    if (token && APPS_SCRIPT_URL) {
      await callAppsScript('logout', {}, { tokenOverride: token }).catch(() => {});
    }
  },
  reportLoginFailure: (email, reason = 'invalid_credentials') =>
    APPS_SCRIPT_URL
      ? callAppsScript('reportLoginFailure', { email, reason }, { tokenOverride: '' }).catch(() => {})
      : Promise.resolve(),

  // Analytics & Dashboard (server-filtered by user role/unit/assigned applications)
  getDashboardBundle: (payload = {}) => callAppsScript('getDashboardBundle', payload),
  getDashboardSummary: (filters = {}) => callAppsScript('getDashboardSummary', filters),
  getChartData: (filters = {}) => callAppsScript('getChartData', filters),
  getEmployeeAnalytics: (filters = {}) => callAppsScript('getEmployeeAnalytics', filters),
  getSLAReport: (filters = {}) => callAppsScript('getSLAReport', filters),
  getDropdownOptions: () => callAppsScript('getDropdownOptions', {}),

  // Application Records (record-level isolation enforced in Apps Script)
  searchTicket: (params = {}) => callAppsScript('searchRecords', params),
  getMyRecords: (params = {}) => callAppsScript('getMyRecords', params),
  getTicketDetails: async (recordId) => {
    try {
      const res = await callAppsScript('getTicketDetails', { recordId });
      if (res?.record) return res;
    } catch {
      // Fall back to FastAPI backend record lookup (supports File No., Ticket No., S.No, Record ID)
    }
    const resp = await fetch(backendUrl(`/api/analytics/record/${encodeURIComponent(recordId)}`));
    if (resp.ok) {
      return resp.json();
    }
    throw new Error('Ticket not found.');
  },
  createRecord: (payload) => callAppsScript('createRecord', payload),
  updateRecord: (recordIdOrPayload, maybePayload) => {
    const payload =
      typeof recordIdOrPayload === 'string'
        ? { ...(maybePayload || {}), recordId: recordIdOrPayload }
        : recordIdOrPayload;
    return callAppsScript('updateRecord', payload);
  },
  reviewRecord: (recordId, payload) =>
    callAppsScript('reviewRecord', { ...(payload || {}), recordId }),
  deleteRecord: (recordId) => callAppsScript('deleteRecord', { recordId }),
  exportReport: (params = {}) => callAppsScript('exportReport', params),

  // Admin & RBAC Management (Users tab in Google Sheets)
  listUsers: () => callAppsScript('listUsers', {}).then((d) => d.users || []),
  createUser: (payload) => callAppsScript('createUser', payload).then((d) => d.user),
  updateUser: (uid, payload) =>
    callAppsScript('updateUser', { ...(payload || {}), uid }).then((d) => d.user),
  deleteUser: (uid) => callAppsScript('deleteUser', { uid }),
  revokeUserSessions: (uid) => callAppsScript('revokeUserSessions', { uid }),
  resetUserPassword: (uid, newPassword) =>
    callAppsScript('resetUserPassword', { uid, newPassword }),
  assignApplications: (targetUid, applicationIds) =>
    callAppsScript('assignApplications', { targetUid, applicationIds }),
  getAuditLogs: (limit = 100, action = '') =>
    callAppsScript('getAuditLogs', { limit, action }).then((d) => d.logs || []),

  // Legacy Management Helpers
  getEmployees: () => callAppsScript('getEmployees', {}),
  saveEmployee: (payload) => callAppsScript('saveEmployee', payload),
  saveDropdownOption: (payload) => callAppsScript('saveDropdownOption', payload),
  initializeDatabase: () => callAppsScript('initializeDatabase', {}),
};
