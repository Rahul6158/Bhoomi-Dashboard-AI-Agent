import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AppLayout } from './components/common/AppLayout';

import { UserManagementPanel } from './dashboards/admin/UserManagementPanel';
import { AuditLogsPanel } from './dashboards/admin/AuditLogsPanel';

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

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <HashRouter>
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/login" element={<Navigate to="/dashboard" replace />} />

            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<UnifiedDashboard />} />
              <Route path="/overview" element={<UnifiedDashboard />} />
              <Route path="/admin/dashboard" element={<UnifiedDashboard />} />
              <Route path="/administrator/dashboard" element={<UnifiedDashboard />} />
              <Route path="/officer/dashboard" element={<UnifiedDashboard />} />
              <Route path="/reviewer/dashboard" element={<UnifiedDashboard />} />
              <Route path="/viewer/dashboard" element={<UnifiedDashboard />} />

              <Route path="/entry" element={<EntryBoard />} />
              <Route path="/data" element={<DataSheetView />} />
              <Route path="/new" element={<NewSupportEntry />} />
              <Route path="/update" element={<UpdateTicket />} />
              <Route path="/my-tickets" element={<MyTickets />} />
              <Route path="/explorer" element={<TicketExplorer />} />
              <Route path="/analytics" element={<TicketAnalytics />} />
              <Route path="/employees" element={<EmployeePerformance />} />
              <Route path="/sla" element={<SLAMonitoring />} />
              <Route path="/pending" element={<PendingTickets />} />
              <Route path="/reports" element={<ReportsExport />} />
              <Route path="/tickets/:recordId" element={<TicketDetails />} />
              <Route path="/admin/users" element={<UserManagementPanel />} />
              <Route path="/admin/audit-logs" element={<AuditLogsPanel />} />
              <Route path="/management" element={<EmployeeManagement />} />
            </Route>

            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </HashRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
