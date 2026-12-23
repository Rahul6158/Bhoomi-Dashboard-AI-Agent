import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/protected/ProtectedRoute';
import { AppLayout } from './components/common/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { ROLES, getDashboardRouteForRole } from './auth/roles';

import { SuperAdminDashboard } from './dashboards/admin/SuperAdminDashboard';
import { UserManagementPanel } from './dashboards/admin/UserManagementPanel';
import { AuditLogsPanel } from './dashboards/admin/AuditLogsPanel';
import { AdministratorDashboard } from './dashboards/administrator/AdministratorDashboard';
import { OfficerDashboard } from './dashboards/officer/OfficerDashboard';
import { ReviewerDashboard } from './dashboards/reviewer/ReviewerDashboard';
import { ViewerDashboard } from './dashboards/viewer/ViewerDashboard';

import { UnifiedDashboard } from './pages/shared/UnifiedDashboard';
import { EntryBoard } from './pages/shared/EntryBoard';
import { DataSheetView } from './pages/shared/DataSheetView';
import { NewSupportEntry } from './pages/team/NewSupportEntry';
import { UpdateTicket } from './pages/team/UpdateTicket';
import { MyTickets } from './pages/team/MyTickets';
import { TicketAnalytics } from './pages/admin/TicketAnalytics';
import { EmployeePerformance } from './pages/admin/EmployeePerformance';
import { SLAMonitoring } from './pages/admin/SLAMonitoring';
import { PendingTickets } from './pages/admin/PendingTickets';
import { TicketExplorer } from './pages/admin/TicketExplorer';
import { ReportsExport } from './pages/admin/ReportsExport';
import { EmployeeManagement } from './pages/admin/EmployeeManagement';
import { TicketDetails } from './pages/shared/TicketDetails';

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={getDashboardRouteForRole(user.role)} replace />;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <HashRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<RootRedirect />} />

            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              {/* Role-Specific Dashboards */}
              <Route
                path="/admin/dashboard"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]}>
                    <SuperAdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/users"
                element={
                  <ProtectedRoute requiredPermission="manage_users">
                    <UserManagementPanel />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/audit-logs"
                element={
                  <ProtectedRoute requiredPermission="view_audit_logs">
                    <AuditLogsPanel />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/administrator/dashboard"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.ADMINISTRATOR, ROLES.SUPER_ADMIN]}>
                    <AdministratorDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/officer/dashboard"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.SCRUTINY_OFFICER, ROLES.SUPER_ADMIN]}>
                    <OfficerDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/reviewer/dashboard"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.REVIEWER, ROLES.SUPER_ADMIN]}>
                    <ReviewerDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/viewer/dashboard"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.READ_ONLY, ROLES.SUPER_ADMIN]}>
                    <ViewerDashboard />
                  </ProtectedRoute>
                }
              />

              {/* Existing Workspace Routes (protected by permissions) */}
              <Route path="/dashboard" element={<RootRedirect />} />
              <Route path="/overview" element={<UnifiedDashboard />} />
              <Route
                path="/entry"
                element={
                  <ProtectedRoute requiredPermission="edit_records">
                    <EntryBoard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/data"
                element={
                  <ProtectedRoute requiredPermission="create_records">
                    <DataSheetView />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/new"
                element={
                  <ProtectedRoute requiredPermission="create_records">
                    <NewSupportEntry />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/update"
                element={
                  <ProtectedRoute requiredPermission="edit_records">
                    <UpdateTicket />
                  </ProtectedRoute>
                }
              />
              <Route path="/my-tickets" element={<MyTickets />} />
              <Route path="/explorer" element={<TicketExplorer />} />
              <Route path="/analytics" element={<TicketAnalytics />} />
              <Route path="/employees" element={<EmployeePerformance />} />
              <Route path="/sla" element={<SLAMonitoring />} />
              <Route path="/pending" element={<PendingTickets />} />
              <Route
                path="/reports"
                element={
                  <ProtectedRoute requiredPermission="export_records">
                    <ReportsExport />
                  </ProtectedRoute>
                }
              />
              <Route path="/tickets/:recordId" element={<TicketDetails />} />

              <Route
                path="/management"
                element={
                  <ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMINISTRATOR]} requiredPermission="manage_users">
                    <EmployeeManagement />
                  </ProtectedRoute>
                }
              />
            </Route>

            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </HashRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
