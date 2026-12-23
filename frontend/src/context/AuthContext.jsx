import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  api,
  getSessionToken,
  invalidateReadCache,
  isBackendConfigured,
  setSessionToken,
} from '../services/api';

const AuthContext =
  globalThis.__SCRUTINY_AUTH_CONTEXT__ ||
  (globalThis.__SCRUTINY_AUTH_CONTEXT__ = createContext(null));

const SESSION_SNAPSHOT_KEY = 'scrutiny_session_cache_v1';
const DEMO_USER_ID = (import.meta.env.VITE_DEMO_USER || '').trim();
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD || '';
const DEMO_TOKEN = 'demo-session-token';

function buildDemoUser() {
  return {
    id: 'demo-admin',
    email: DEMO_USER_ID,
    displayName: 'Demo Admin',
    role: 'super_admin',
    assignedUnit: '*',
    permissions: {
      view_all_records: true,
      view_assigned_records: true,
      create_records: true,
      edit_records: true,
      delete_records: true,
      export_records: true,
      manage_users: true,
      view_audit_logs: true,
    },
  };
}

function readSessionSnapshot(token) {
  if (!token) return null;
  try {
    const raw = sessionStorage.getItem(SESSION_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.tokenTag === token.slice(0, 12) && parsed.exp > Date.now() && parsed.user) {
      return parsed;
    }
    sessionStorage.removeItem(SESSION_SNAPSHOT_KEY);
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeSessionSnapshot(token, user, dropdowns) {
  if (!token || !user) return;
  try {
    sessionStorage.setItem(
      SESSION_SNAPSHOT_KEY,
      JSON.stringify({
        tokenTag: token.slice(0, 12),
        user,
        dropdowns: dropdowns || null,
        exp: Date.now() + 15 * 60 * 1000,
      })
    );
  } catch {
    // ignore storage errors
  }
}

function clearSessionSnapshot() {
  try {
    sessionStorage.removeItem(SESSION_SNAPSHOT_KEY);
  } catch {
    // ignore storage errors
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [dropdowns, setDropdowns] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const hydrateSession = useCallback(async () => {
    const token = getSessionToken();
    if (token === DEMO_TOKEN && DEMO_USER_ID) {
      const demoUser = buildDemoUser();
      setUser(demoUser);
      setLoading(false);
      return;
    }
    if (!isBackendConfigured() || !token) {
      clearSessionSnapshot();
      setUser(null);
      setDropdowns(null);
      setLoading(false);
      return;
    }

    const snapshot = readSessionSnapshot(token);
    if (snapshot) {
      setUser(snapshot.user);
      if (snapshot.dropdowns) setDropdowns(snapshot.dropdowns);
      setLoading(false);
    } else {
      setLoading(true);
    }

    setAuthError('');
    try {
      const res = await api.verifySession(token);
      const dd = res.dropdowns || (await api.getDropdownOptions().catch(() => null));
      setUser(res.user);
      setDropdowns(dd);
      writeSessionSnapshot(token, res.user, dd);
    } catch (err) {
      clearSessionSnapshot();
      setSessionToken('');
      setUser(null);
      setDropdowns(null);
      setAuthError(err.message || 'Session expired. Please sign in again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    hydrateSession();
  }, [hydrateSession]);

  const signInWithEmail = useCallback(async (email, password) => {
    if (DEMO_USER_ID && DEMO_PASSWORD && email === DEMO_USER_ID && password === DEMO_PASSWORD) {
      setAuthError('');
      const demoUser = buildDemoUser();
      setSessionToken(DEMO_TOKEN);
      setUser(demoUser);
      writeSessionSnapshot(DEMO_TOKEN, demoUser, null);
      return;
    }
    if (!isBackendConfigured()) {
      throw new Error('Google Apps Script URL is not configured. Set VITE_APPS_SCRIPT_URL in frontend/.env.');
    }
    setAuthError('');
    try {
      const res = await api.login(email, password);
      const dd = res.dropdowns || (await api.getDropdownOptions().catch(() => null));
      setUser(res.user);
      setDropdowns(dd);
      writeSessionSnapshot(res.token || getSessionToken(), res.user, dd);
    } catch (err) {
      await api.reportLoginFailure(email, err.message || 'login_failed');
      throw err;
    }
  }, []);

  const refreshDropdowns = useCallback(async () => {
    try {
      const dd = await api.getDropdownOptions();
      setDropdowns(dd);
    } catch {
      // ignore
    }
  }, []);

  const signOut = useCallback(async () => {
    clearSessionSnapshot();
    invalidateReadCache();
    await api.logoutSessionCookie().catch(() => { });
    setUser(null);
    setDropdowns(null);
    setAuthError('');
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        dropdowns,
        loading,
        authError,
        isConfigured: isBackendConfigured(),
        mfaRequired: false,
        signInWithEmail,
        verifyMfaTotp: async () => { },
        sendPasswordReset: async () => {
          throw new Error('Password resets are managed by your Super Admin in the Users Google Sheet.');
        },
        refreshDropdowns,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
