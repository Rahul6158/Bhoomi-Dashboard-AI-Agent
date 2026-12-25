import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, isBackendConfigured } from '../services/api';

const AuthContext =
  globalThis.__SCRUTINY_AUTH_CONTEXT__ ||
  (globalThis.__SCRUTINY_AUTH_CONTEXT__ = createContext(null));

const DROPDOWNS_CACHE_KEY = 'scrutiny_dropdowns_cache_v1';

const DEFAULT_PORTAL_USER = {
  uid: 'OPEN_PORTAL',
  email: 'portal@apdpms.local',
  displayName: 'APDPMS Portal',
  name: '',
  role: 'super_admin',
  department: 'APDPMS',
  assignedUnit: '*',
  assignedApplicationIds: [],
  isActive: true,
  permissions: {
    create_records: true,
    edit_records: true,
    delete_records: true,
    view_assigned_records: true,
    view_all_records: true,
    review_records: true,
    export_records: true,
    manage_users: true,
    view_audit_logs: true,
  },
};

function readCachedDropdowns() {
  try {
    const raw = sessionStorage.getItem(DROPDOWNS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.exp > Date.now() && parsed.dropdowns) {
      return parsed.dropdowns;
    }
    sessionStorage.removeItem(DROPDOWNS_CACHE_KEY);
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedDropdowns(dropdowns) {
  if (!dropdowns) return;
  try {
    sessionStorage.setItem(
      DROPDOWNS_CACHE_KEY,
      JSON.stringify({ dropdowns, exp: Date.now() + 15 * 60 * 1000 })
    );
  } catch {
    // ignore storage errors
  }
}

export function AuthProvider({ children }) {
  const [dropdowns, setDropdowns] = useState(() => readCachedDropdowns());
  const [loading] = useState(false);

  const refreshDropdowns = useCallback(async () => {
    if (!isBackendConfigured()) return;
    try {
      const dd = await api.getDropdownOptions();
      setDropdowns(dd);
      writeCachedDropdowns(dd);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshDropdowns();
  }, [refreshDropdowns]);

  return (
    <AuthContext.Provider
      value={{
        user: DEFAULT_PORTAL_USER,
        dropdowns,
        loading,
        authError: '',
        isConfigured: isBackendConfigured(),
        mfaRequired: false,
        signInWithEmail: async () => {},
        verifyMfaTotp: async () => {},
        sendPasswordReset: async () => {},
        refreshDropdowns,
        signOut: async () => {},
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
