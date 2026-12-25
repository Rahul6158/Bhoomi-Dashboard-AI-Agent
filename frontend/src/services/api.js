/**
 * api.js
 * Central client communicating with the FastAPI backend
 * backed by Scny-rpt - Sheet1.csv.
 */

const API_URL = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_URL ||
  'http://127.0.0.1:8000/api'
).trim();
const TOKEN_STORAGE_KEY = 'scrutiny_apps_script_token';

const readCache = new Map();
const SESSION_CACHE_PREFIX = 'scrutiny_rc_v1:';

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
  'getTicketDetails',
  'searchTicket',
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
  return isAppsScriptHosted() || Boolean(API_URL);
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

async function callBackend(action, payload = {}, { tokenOverride = null, skipCache = false } = {}) {
  const hosted = isAppsScriptHosted();
  if (!hosted && !API_URL) {
    throw new Error('VITE_API_URL is not configured in frontend/.env.');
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

  let json;
  if (hosted) {
    json = await runViaGoogleScript(action, token, payload);
    if (json.success === false) {
      const err = new Error(String(json.message || 'Request failed'));
      err.status = json.status || 400;
      throw err;
    }
  } else {
    const bodyStr = JSON.stringify({ action, token, payload });
    let res;
    try {
      res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyStr,
      });
    } catch (firstErr) {
      await new Promise((r) => setTimeout(r, 300));
      try {
        res = await fetch(API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: bodyStr,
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
    const data = await callBackend('login', { email, password }, { tokenOverride: '' });
    if (data?.token) {
      setSessionToken(data.token);
    }
    return data;
  },
  verifySession: (tokenOverride = null) =>
    callBackend('verifySession', {}, { tokenOverride }),
  logoutSessionCookie: async () => {
    const token = getSessionToken();
    setSessionToken('');
    readCache.clear();
    if (token && API_URL) {
      await callBackend('logout', {}, { tokenOverride: token }).catch(() => { });
    }
  },
  reportLoginFailure: (email, reason = 'invalid_credentials') =>
    API_URL
      ? callBackend('reportLoginFailure', { email, reason }, { tokenOverride: '' }).catch(() => { })
      : Promise.resolve(),

  // Analytics & Dashboard (server-filtered by user role/unit/assigned applications)
  getDashboardBundle: (payload = {}) => callBackend('getDashboardBundle', payload),
  getDashboardSummary: (filters = {}) => callBackend('getDashboardSummary', filters),
  getChartData: (filters = {}) => callBackend('getChartData', filters),
  getEmployeeAnalytics: (filters = {}) => callBackend('getEmployeeAnalytics', filters),
  getSLAReport: (filters = {}) => callBackend('getSLAReport', filters),
  getDropdownOptions: () => callBackend('getDropdownOptions', {}),

  // Application Records (record-level isolation enforced in Apps Script)
  searchTicket: (params = {}) => callBackend('searchRecords', params),
  getMyRecords: (params = {}) => callBackend('getMyRecords', params),
  getTicketDetails: (recordId) => callBackend('getTicketDetails', { recordId }),
  createRecord: (payload) => callBackend('createRecord', payload),
  updateRecord: (recordIdOrPayload, maybePayload) => {
    const payload =
      typeof recordIdOrPayload === 'string'
        ? { ...(maybePayload || {}), recordId: recordIdOrPayload }
        : recordIdOrPayload;
    return callBackend('updateRecord', payload);
  },
  reviewRecord: (recordId, payload) =>
    callBackend('reviewRecord', { ...(payload || {}), recordId }),
  deleteRecord: (recordId) => callBackend('deleteRecord', { recordId }),
  exportReport: (params = {}) => callBackend('exportReport', params),

  // Admin & RBAC Management (Users tab in Google Sheets)
  listUsers: () => callBackend('listUsers', {}).then((d) => d.users || []),
  createUser: (payload) => callBackend('createUser', payload).then((d) => d.user),
  updateUser: (uid, payload) =>
    callBackend('updateUser', { ...(payload || {}), uid }).then((d) => d.user),
  deleteUser: (uid) => callBackend('deleteUser', { uid }),
  revokeUserSessions: (uid) => callBackend('revokeUserSessions', { uid }),
  resetUserPassword: (uid, newPassword) =>
    callBackend('resetUserPassword', { uid, newPassword }),
  assignApplications: (targetUid, applicationIds) =>
    callBackend('assignApplications', { targetUid, applicationIds }),
  getAuditLogs: (limit = 100, action = '') =>
    callBackend('getAuditLogs', { limit, action }).then((d) => d.logs || []),

  // Legacy Management Helpers
  getEmployees: () => callBackend('getEmployees', {}),
  saveEmployee: (payload) => callBackend('saveEmployee', payload),
  saveDropdownOption: (payload) => callBackend('saveDropdownOption', payload),
  initializeDatabase: () => callBackend('initializeDatabase', {}),
};
