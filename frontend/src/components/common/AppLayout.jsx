import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ClipboardEdit,
  FileSpreadsheet,
  Settings,
  FileText,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from './BrandLogo';
import { AssistantPanel } from '../assistant/AssistantPanel';
import { invalidateReadCache } from '../../services/api';

const ROUTE_META = {
  '/dashboard': { id: 'overview', name: 'APDPMS Scrutiny Dashboard' },
  '/overview': { id: 'overview', name: 'APDPMS Scrutiny Dashboard' },
  '/entry': { id: 'entry', name: 'Data Entry' },
  '/data': { id: 'data', name: 'Source Data' },
  '/new': { id: 'new', name: 'New Support Entry' },
  '/update': { id: 'update', name: 'Update Ticket' },
  '/my-tickets': { id: 'my_tickets', name: 'My Tickets' },
  '/explorer': { id: 'explorer', name: 'Ticket Explorer' },
  '/analytics': { id: 'analytics', name: 'Ticket Analytics' },
  '/employees': { id: 'employees', name: 'Employee Performance' },
  '/sla': { id: 'sla', name: 'SLA Monitoring' },
  '/pending': { id: 'pending', name: 'Pending Tickets' },
  '/reports': { id: 'reports', name: 'Reports & Export' },
  '/management': { id: 'management', name: 'Employee Management' },
  '/admin/users': { id: 'users', name: 'User & Role Management' },
  '/admin/audit-logs': { id: 'audit_logs', name: 'Audit Logs' },
};

export function AppLayout() {
  const { dropdowns } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const homeRoute = '/dashboard';
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [liveState, setLiveState] = useState(null);
  const [actionSpotlight, setActionSpotlight] = useState(null);
  const lastNavTimeRef = useRef(0);
  const spotlightTimerRef = useRef(null);

  useEffect(() => {
    const onContextSync = (e) => {
      if (e.detail && typeof e.detail === 'object') {
        setLiveState(e.detail);
      }
    };
    window.addEventListener('bhoomi:context-sync', onContextSync);
    return () => window.removeEventListener('bhoomi:context-sync', onContextSync);
  }, []);

  const availablePages = useMemo(
    () => [
      'overview',
      'my_tickets',
      'explorer',
      'analytics',
      'employees',
      'sla',
      'pending',
      'entry',
      'update',
      'data',
      'new',
      'reports',
      'management',
      'users',
      'audit_logs',
    ],
    []
  );

  const availableFilters = useMemo(() => {
    const opts = dropdowns?.options || {};
    const empNames = (dropdowns?.employees || [])
      .filter((e) => e.role !== 'super_admin' && e.role !== 'reviewer' && e.role !== 'read_only')
      .map((e) => e.name)
      .filter(Boolean);
    return {
      application: ['All', ...(opts['Application'] || opts.application || [])],
      permit_type: ['All', ...(opts['Permit Type'] || opts.permitType || [])],
      proposal_category: ['All', ...(opts['Proposal Category'] || opts.proposalCategory || [])],
      file_status: ['All', ...(opts['File Status'] || opts.fileStatus || ['Pending', 'In Progress', 'Resolved', 'On Hold'])],
      support_reason: ['All', ...(opts['Scrutiny Support Reason'] || opts['Scruitny Support Reason'] || opts.supportReason || [])],
      supported_by: ['All', ...(opts['Supported By'] || opts.supportedBy || empNames)],
      date_range: ['all', 'today', 'yesterday', 'last_7_days', 'last_30_days', 'this_month', 'last_month'],
    };
  }, [dropdowns]);

  const assistantContext = useMemo(() => {
    const meta = ROUTE_META[location.pathname] || (
      location.pathname.startsWith('/tickets/')
        ? { id: 'ticket_details', name: 'File / Ticket Details' }
        : { id: 'overview', name: 'APDPMS Scrutiny Dashboard' }
    );
    const sameDash =
      liveState &&
      (liveState.dashboard_id === meta.id || (meta.id === 'entry' && liveState.dashboard_id === 'new'));
    return {
      dashboard_id: meta.id,
      dashboard_name: meta.name,
      active_filters: sameDash && liveState.active_filters
        ? liveState.active_filters
        : {
          application: 'All',
          permit_type: 'All',
          file_status: 'All',
          support_reason: 'All',
          supported_by: 'All',
          date_range: 'all',
        },
      available_filters: availableFilters,
      available_pages: availablePages,
      visible_metrics: sameDash && liveState.visible_metrics ? liveState.visible_metrics : {},
      selected_chart: sameDash ? liveState.selected_chart || null : null,
    };
  }, [location.pathname, liveState, availableFilters, availablePages]);

  const showActionSpotlight = (label) => {
    if (!label) return;
    setActionSpotlight(label);
    if (spotlightTimerRef.current) clearTimeout(spotlightTimerRef.current);
    spotlightTimerRef.current = setTimeout(() => {
      setActionSpotlight(null);
    }, 2800);
  };

  const handleAssistantActions = (actions) => {
    if (!Array.isArray(actions) || actions.length === 0) return;

    const labels = actions.map((a) => a.label || a.type).filter(Boolean);
    if (labels.length > 0) {
      showActionSpotlight(`Civit: ${labels.join(' · ')}`);
    }

    const pageRoutes = {
      overview: homeRoute,
      dashboard: homeRoute,
      main: homeRoute,
      main_dashboard: homeRoute,
      home: homeRoute,
      apdpms_scrutiny_dashboard: homeRoute,
      admin_dashboard: homeRoute,
      super_admin_dashboard: homeRoute,
      entry: '/entry',
      data_entry: '/entry',
      data_management: '/entry',
      entry_board: '/entry',
      data: '/data',
      source_data: '/data',
      records: '/data',
      new: '/new',
      new_entry: '/new',
      new_support_entry: '/new',
      update: '/update',
      update_ticket: '/update',
      my_tickets: '/my-tickets',
      explorer: '/explorer',
      ticket_explorer: '/explorer',
      analytics: '/analytics',
      ticket_analytics: '/analytics',
      employees: '/employees',
      employee_performance: '/employees',
      sla: '/sla',
      sla_monitoring: '/sla',
      pending: '/pending',
      pending_tickets: '/pending',
      reports: '/reports',
      reports_export: '/reports',
      management: '/management',
      employee_management: '/management',
      users: '/admin/users',
      user_management: '/admin/users',
      admin_users: '/admin/users',
      audit_logs: '/admin/audit-logs',
      audit_log: '/admin/audit-logs',
      admin_audit_logs: '/admin/audit-logs',
    };

    let navigated = false;
    const deferred = [];
    const currentRoute = location.pathname;

    for (const act of actions) {
      if ((act.type === 'navigate_to_page' || act.type === 'navigate_page') && act.payload?.page) {
        const rawPage = String(act.payload.page).trim();
        const key = rawPage.replace(/^\/+/, '').toLowerCase().replace(/[\s-]+/g, '_');
        const target = pageRoutes[key] || (rawPage.startsWith('/') ? rawPage : homeRoute);
        if (target && target !== currentRoute) {
          navigate(target);
          navigated = true;
          lastNavTimeRef.current = Date.now();
        } else if (target === currentRoute) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      } else if (act.type === 'open_file') {
        const route = act.payload?.route || (act.payload?.record_id ? `/tickets/${encodeURIComponent(act.payload.record_id)}` : null);
        if (route) {
          navigate(route);
          navigated = true;
          lastNavTimeRef.current = Date.now();
        }
      } else if (act.type === 'refresh_dashboard') {
        invalidateReadCache();
        window.dispatchEvent(new CustomEvent('bhoomi:data-mutated'));
      } else {
        deferred.push(act);
      }
    }

    if (deferred.length > 0) {
      const recentlyNavigated = navigated || Date.now() - lastNavTimeRef.current < 250;
      if (recentlyNavigated) {
        window.__bhoomiPendingActions = [...(window.__bhoomiPendingActions || []), ...deferred];
        setTimeout(() => {
          if (Array.isArray(window.__bhoomiPendingActions) && window.__bhoomiPendingActions.length > 0) {
            const pending = window.__bhoomiPendingActions;
            window.__bhoomiPendingActions = [];
            window.dispatchEvent(new CustomEvent('bhoomi:ui-actions', { detail: pending }));
          }
        }, 180);
      } else {
        window.dispatchEvent(new CustomEvent('bhoomi:ui-actions', { detail: deferred }));
      }
    }
  };

  const handleDataMutated = () => {
    invalidateReadCache();
    window.dispatchEvent(new CustomEvent('bhoomi:data-mutated'));
  };

  useEffect(() => {
    const elements = Array.from(document.querySelectorAll('.apple-reveal'));
    if (elements.length === 0) return undefined;

    if (typeof IntersectionObserver === 'undefined') {
      elements.forEach((el) => el.classList.add('is-visible'));
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.05, rootMargin: '0px 0px -24px 0px' }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [location.pathname]);

  const centerTabs = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/entry', label: 'Data Entry', icon: ClipboardEdit },
  ];

  const settingsItems = [
    { to: '/data', label: 'Source Data', icon: FileSpreadsheet },
    { to: '/admin/audit-logs', label: 'Audit Logs', icon: FileText },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#141414]">
      {actionSpotlight && (
        <div className="bhoomi-action-spotlight" role="status" aria-live="polite">
          <span className="bhoomi-spotlight-dot" />
          <span>{actionSpotlight}</span>
        </div>
      )}
      {/* Full-width Enterprise Navbar */}
      <header className="sticky top-0 z-30 w-full bg-white/85 backdrop-blur-xl border-b border-[#141414]/10 shadow-xs">
        <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between md:grid md:grid-cols-3 gap-4">
          {/* Left: Brand */}
          <div className="flex items-center gap-2.5 justify-self-start">
            <BrandLogo size="sm" />
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-tight text-slate-900">APDPMS</div>
              <div className="text-[11px] font-medium text-slate-500 hidden sm:block">Scrutiny Portal</div>
            </div>
          </div>

          {/* Center: Dashboard & Data Management (Desktop) */}
          <nav className="hidden md:inline-flex justify-self-center items-center gap-1 bg-[#FAF7F2] p-1 rounded-full border border-[#141414]/10">
            {centerTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors duration-150 ${isActive
                      ? 'bg-[#141414] text-[#FAF7F2] font-semibold shadow-sm'
                      : 'text-[#44403C] hover:text-[#141414] hover:bg-[#141414]/6'
                    }`
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{tab.label}</span>
                </NavLink>
              );
            })}
          </nav>

          {/* Right: Settings hover menu */}
          <div className="flex items-center gap-2.5 justify-self-end">
            {settingsItems.length > 0 && (
              <div
                className="relative"
                onMouseEnter={() => setSettingsOpen(true)}
                onMouseLeave={() => setSettingsOpen(false)}
              >
                <button
                  type="button"
                  onClick={() => setSettingsOpen((prev) => !prev)}
                  aria-label="Settings"
                  className="inline-flex items-center justify-center h-9 w-9 rounded-full border border-[#141414]/12 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition"
                >
                  <Settings className="h-4 w-4" />
                </button>

                {settingsOpen && (
                  <div className="absolute right-0 top-full pt-1.5 w-56 z-50">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-lg py-1.5">
                      <div className="px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Settings & Data
                      </div>
                      {settingsItems.map((item) => {
                        const Icon = item.icon;
                        return (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            onClick={() => setSettingsOpen(false)}
                            className={({ isActive }) =>
                              `flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium transition ${isActive
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                              }`
                            }
                          >
                            <Icon className="h-4 w-4 shrink-0" />
                            <span>{item.label}</span>
                          </NavLink>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col p-3.5 sm:p-5 pb-20 md:pb-5 max-w-[1440px] w-full mx-auto">
        <Outlet />
      </main>

      {/* Mobile Bottom Navigation Bar (Meta / Instagram style) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-xl border-t border-[#141414]/10 shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
      >
        <div className="flex items-center justify-around h-14 px-2">
          {[
            ...centerTabs.map((t) => ({
              ...t,
              shortLabel: t.label,
            })),
            { to: '/data', label: 'Source Data', shortLabel: 'Records', icon: FileSpreadsheet },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center gap-0.5 flex-1 h-full text-[10px] font-semibold transition-colors ${isActive ? 'text-[#141414]' : 'text-slate-400 hover:text-slate-700'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="absolute top-0 w-8 h-0.5 rounded-full bg-[#141414]" />
                    )}
                    <Icon className={`h-5 w-5 ${isActive ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                    <span className="truncate max-w-[76px]">{item.shortLabel}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      <AssistantPanel
        context={assistantContext}
        onExecuteActions={handleAssistantActions}
        onDataMutated={handleDataMutated}
      />
    </div>
  );
}
