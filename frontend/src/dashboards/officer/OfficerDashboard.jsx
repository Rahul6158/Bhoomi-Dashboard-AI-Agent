import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, ExternalLink } from 'lucide-react';
import { UnifiedDashboard } from '../../pages/shared/UnifiedDashboard';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function OfficerDashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadAssigned = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getMyRecords({ pageSize: 25 });
      setRecords(res.records || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load assigned applications.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAssigned();
  }, [loadAssigned]);

  return (
    <div className="space-y-6">
      <UnifiedDashboard />

      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs overflow-x-auto">
        <div className="flex items-center gap-2 mb-3">
          <ClipboardList className="h-5 w-5 text-blue-600" />
          <h2 className="text-sm font-bold text-slate-900">My Assigned Applications ({records.length})</h2>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500 py-3">Loading assigned applications...</p>
        ) : records.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">No applications currently assigned to your account.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">App ID</th>
                <th className="py-2 pr-3">File No.</th>
                <th className="py-2 pr-3">Permit Type</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((r) => (
                <tr key={r.recordId}>
                  <td className="py-2 pr-3 font-mono font-semibold">{r.recordId}</td>
                  <td className="py-2 pr-3">{r.fileNo}</td>
                  <td className="py-2 pr-3">{r.permitType || '-'}</td>
                  <td className="py-2 pr-3">{r.fileStatus || 'Pending'}</td>
                  <td className="py-2 text-right">
                    <Link
                      to={`/tickets/${encodeURIComponent(r.recordId)}`}
                      className="inline-flex items-center gap-1 text-blue-600 hover:underline font-semibold"
                    >
                      Open <ExternalLink className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
