import { useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { exportToCSV, exportToExcel } from '../../utils/exportUtils';

export function ReportsExport() {
  const { dropdowns } = useAuth();
  const toast = useToast();

  const [reportType, setReportType] = useState('tickets');
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    supportedBy: '',
    permitType: '',
    fileStatus: '',
  });
  const [exporting, setExporting] = useState(false);

  const options = dropdowns?.options || {};
  const employees = dropdowns?.employees || [];

  const handleExport = async (format) => {
    setExporting(true);
    try {
      const res = await api.exportReport({
        reportType,
        ...filters,
      });

      let rows = [];
      let baseName = `scrutiny-${reportType}-${new Date().toISOString().slice(0, 10)}`;

      if (reportType === 'tickets') {
        rows = (res.records || []).map((r) => ({
          'Record ID': r.recordId,
          'S.No.': r.sNo,
          'Ticket No./Tracker No.': r.ticketNo,
          'File No.': r.fileNo,
          'Permit Type': r.permitType,
          'Application': r.application,
          'Proposal Category': r.proposalCategory,
          'Scrutiny Support Reason': r.supportReason,
          'Supported By': r.supportedBy,
          'Assigned To': r.assignedTo,
          'File Status': r.fileStatus,
          'Start Date': r.startDate,
          'Start Time': r.startTime,
          'End Date': r.endDate,
          'End Time': r.endTime,
          'Total Hours': r.totalHours,
          'Time Taken (SLA)': r.sla,
          'File Resubmission Count': r.resubmissionCount,
          'Remarks': r.remarks,
        }));
      } else if (reportType === 'employee_performance') {
        rows = res.supportPerformance || [];
      } else if (reportType === 'sla_report') {
        rows = (res.breachedTickets || []).length > 0 ? res.breachedTickets : (res.bandBreakdown || []);
      } else if (reportType === 'monthly_summary') {
        rows = res.monthlyTrends || [];
      }

      if (!rows || rows.length === 0) {
        toast.warning('No matching data available to export.');
        return;
      }

      if (format === 'csv') {
        exportToCSV(rows, `${baseName}.csv`);
      } else {
        exportToExcel(rows, reportType, `${baseName}.xlsx`);
      }
      toast.success(`Exported ${rows.length} rows as ${format.toUpperCase()}.`);
    } catch (err) {
      toast.error(err.message || 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Reports & Data Export</h2>
        <p className="text-xs text-slate-500">
          Generate authorized CSV or Excel reports filtered by date range, employee, permit type, and status.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-2">Report Type</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              ['tickets', 'Ticket Records Report'],
              ['employee_performance', 'Employee Performance'],
              ['sla_report', 'SLA Compliance & Breaches'],
              ['monthly_summary', 'Monthly Summary'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setReportType(key)}
                className={`px-3 py-2.5 rounded-lg border text-xs font-semibold text-left transition-colors ${
                  reportType === key
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2 border-t border-slate-200">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">From Date</label>
            <input
              type="date"
              value={filters.startDate}
              onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">To Date</label>
            <input
              type="date"
              value={filters.endDate}
              onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Employee (Supported By)</label>
            <select
              value={filters.supportedBy}
              onChange={(e) => setFilters({ ...filters, supportedBy: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">All Employees</option>
              {employees.map((e) => (
                <option key={e.name} value={e.name}>{e.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Permit Type</label>
            <select
              value={filters.permitType}
              onChange={(e) => setFilters({ ...filters, permitType: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">All Permit Types</option>
              {(options['Permit Type'] || []).map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">File Status</label>
            <select
              value={filters.fileStatus}
              onChange={(e) => setFilters({ ...filters, fileStatus: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">All Statuses</option>
              {(options['File Status'] || ['Pending', 'In Progress', 'Resolved', 'On Hold']).map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-slate-200">
          <button
            type="button"
            disabled={exporting}
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <FileText className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 shadow-xs disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <Download className="h-4 w-4" />
            {exporting ? 'Generating...' : 'Export Excel (.xlsx)'}
          </button>
        </div>
      </div>
    </div>
  );
}
