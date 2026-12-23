import { useCallback, useEffect, useState } from 'react';
import { FileText, RefreshCw } from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';

export function AuditLogsPanel() {
  const toast = useToast();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const items = await api.getAuditLogs(100);
      setLogs(items);
    } catch (err) {
      toast.error(err.message || 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs overflow-x-auto">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <FileText className="h-5 w-5 text-slate-700" />
          <h3 className="text-sm font-bold text-slate-900">Security & Activity Audit Logs</h3>
        </div>
        <button
          type="button"
          onClick={loadLogs}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {loading ? (
        <p className="text-xs text-slate-500 py-4">Loading audit logs...</p>
      ) : logs.length === 0 ? (
        <p className="text-xs text-slate-500 py-4">No audit events recorded yet.</p>
      ) : (
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2 pr-3">Timestamp</th>
              <th className="py-2 pr-3">User UID</th>
              <th className="py-2 pr-3">Role</th>
              <th className="py-2 pr-3">Action</th>
              <th className="py-2 pr-3">App ID</th>
              <th className="py-2">Result</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((log) => (
              <tr key={log.id || `${log.timestampIso}-${log.action}`}>
                <td className="py-2 pr-3 whitespace-nowrap text-slate-600">{log.timestampIso || log.timestamp}</td>
                <td className="py-2 pr-3 font-mono text-[11px]">{log.userUid}</td>
                <td className="py-2 pr-3">{log.userRole}</td>
                <td className="py-2 pr-3 font-semibold text-slate-800">{log.action}</td>
                <td className="py-2 pr-3">{log.applicationId || '-'}</td>
                <td className="py-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      log.result === 'SUCCESS'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {log.result}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
