import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, X } from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { DateRangeFilter } from '../../components/common/DateRangeFilter';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge, SLABadge } from '../../components/common/StatusBadge';

export function EmployeePerformance() {
  const toast = useToast();
  const [dateRange, setDateRange] = useState({ startDate: '', endDate: '' });
  const [tab, setTab] = useState('supported');
  const [data, setData] = useState({ supportPerformance: [], assignedPerformance: [] });
  const [loading, setLoading] = useState(true);

  const [selectedEmp, setSelectedEmp] = useState(null);
  const [empTickets, setEmpTickets] = useState([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getEmployeeAnalytics(dateRange);
      setData(res);
    } catch (err) {
      toast.error(err.message || 'Failed to load employee analytics.');
    } finally {
      setLoading(false);
    }
  }, [dateRange, toast]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const openEmployeeTickets = async (employeeName, roleType) => {
    setSelectedEmp({ name: employeeName, roleType });
    setTicketsLoading(true);
    try {
      const payload = {
        ...dateRange,
        page: 1,
        pageSize: 50,
      };
      if (roleType === 'supported') payload.supportedBy = employeeName;
      else payload.assignedTo = employeeName;

      const res = await api.searchTicket(payload);
      setEmpTickets(res.items || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load employee tickets.');
    } finally {
      setTicketsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Employee Performance Analytics</h2>
          <p className="text-xs text-slate-500">
            Metrics for <strong>Supported By</strong> (scrutiny support) and <strong>Assigned To</strong> (file ownership) are tracked separately.
          </p>
        </div>
        <DateRangeFilter
          startDate={dateRange.startDate}
          endDate={dateRange.endDate}
          onChange={setDateRange}
          onReset={() => setDateRange({ startDate: '', endDate: '' })}
        />
      </div>

      {/* Role Metric Tabs */}
      <div className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab('supported')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
            tab === 'supported'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Supported By (Scrutiny Support Team)
        </button>
        <button
          type="button"
          onClick={() => setTab('assigned')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
            tab === 'assigned'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Assigned To (File Owners)
        </button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-10 bg-slate-100 rounded" />)}
          </div>
        ) : tab === 'supported' ? (
          data.supportPerformance.length === 0 ? (
            <div className="p-6"><EmptyState title="No support performance data" /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Employee Name</th>
                    <th className="px-4 py-3 font-semibold">Handled</th>
                    <th className="px-4 py-3 font-semibold">Resolved</th>
                    <th className="px-4 py-3 font-semibold">Pending</th>
                    <th className="px-4 py-3 font-semibold">In Progress</th>
                    <th className="px-4 py-3 font-semibold">Avg Resolution</th>
                    <th className="px-4 py-3 font-semibold">SLA %</th>
                    <th className="px-4 py-3 font-semibold">Resubmissions</th>
                    <th className="px-4 py-3 font-semibold">Daily / Monthly</th>
                    <th className="px-4 py-3 font-semibold">Productivity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.supportPerformance.map((emp) => (
                    <tr
                      key={emp.employeeName}
                      onClick={() => openEmployeeTickets(emp.employeeName, 'supported')}
                      className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3 font-semibold text-blue-700">{emp.employeeName}</td>
                      <td className="px-4 py-3 tabular-nums">{emp.totalHandled}</td>
                      <td className="px-4 py-3 tabular-nums text-emerald-700 font-medium">{emp.resolvedTickets}</td>
                      <td className="px-4 py-3 tabular-nums text-amber-700">{emp.pendingTickets}</td>
                      <td className="px-4 py-3 tabular-nums">{emp.inProgressTickets}</td>
                      <td className="px-4 py-3 tabular-nums">{emp.avgResolutionTime}h</td>
                      <td className="px-4 py-3 tabular-nums font-semibold">{emp.slaAchievementPct}%</td>
                      <td className="px-4 py-3 tabular-nums">{emp.resubmissionCount}</td>
                      <td className="px-4 py-3 tabular-nums text-xs text-slate-600">
                        {emp.dailyWorkload}/day · {emp.monthlyWorkload}/mo
                      </td>
                      <td className="px-4 py-3 tabular-nums font-semibold text-slate-900">
                        {emp.productivityIndex}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : data.assignedPerformance.length === 0 ? (
          <div className="p-6"><EmptyState title="No assigned owner data" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Assigned Employee</th>
                  <th className="px-4 py-3 font-semibold">Total Assigned</th>
                  <th className="px-4 py-3 font-semibold">Resolved</th>
                  <th className="px-4 py-3 font-semibold">Pending</th>
                  <th className="px-4 py-3 font-semibold">In Progress</th>
                  <th className="px-4 py-3 font-semibold">Resubmissions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {data.assignedPerformance.map((emp) => (
                  <tr
                    key={emp.employeeName}
                    onClick={() => openEmployeeTickets(emp.employeeName, 'assigned')}
                    className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3 font-semibold text-blue-700">{emp.employeeName}</td>
                    <td className="px-4 py-3 tabular-nums">{emp.totalAssigned}</td>
                    <td className="px-4 py-3 tabular-nums text-emerald-700 font-medium">{emp.resolvedTickets}</td>
                    <td className="px-4 py-3 tabular-nums text-amber-700">{emp.pendingTickets}</td>
                    <td className="px-4 py-3 tabular-nums">{emp.inProgressTickets}</td>
                    <td className="px-4 py-3 tabular-nums">{emp.resubmissionCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Employee Tickets Drilldown Panel */}
      {selectedEmp && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Tickets for {selectedEmp.name} ({selectedEmp.roleType === 'supported' ? 'Supported By' : 'Assigned To'})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedEmp(null)}
              className="p-1 rounded hover:bg-slate-200 text-slate-500"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {ticketsLoading ? (
            <div className="p-6 text-sm text-slate-500">Loading tickets...</div>
          ) : empTickets.length === 0 ? (
            <div className="p-6"><EmptyState title="No tickets found for this employee" /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Record ID</th>
                    <th className="px-4 py-3 font-semibold">Ticket No.</th>
                    <th className="px-4 py-3 font-semibold">File No.</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Total Hours</th>
                    <th className="px-4 py-3 font-semibold">SLA</th>
                    <th className="px-4 py-3 font-semibold text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {empTickets.map((t) => (
                    <tr key={t.recordId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs">{t.recordId}</td>
                      <td className="px-4 py-3 font-medium">{t.ticketNo}</td>
                      <td className="px-4 py-3 text-slate-600">{t.fileNo}</td>
                      <td className="px-4 py-3"><StatusBadge status={t.fileStatus} /></td>
                      <td className="px-4 py-3 tabular-nums">{t.totalHours !== '' && t.totalHours !== null ? `${t.totalHours}h` : '—'}</td>
                      <td className="px-4 py-3"><SLABadge sla={t.sla} breached={t.slaBreached} compliant={t.slaCompliant} /></td>
                      <td className="px-4 py-3 text-right">
                        <Link to={`/tickets/${encodeURIComponent(t.recordId)}`} className="text-xs font-semibold text-blue-600 hover:underline">
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
