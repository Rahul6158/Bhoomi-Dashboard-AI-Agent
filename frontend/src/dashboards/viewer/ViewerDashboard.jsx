import { Eye } from 'lucide-react';
import { UnifiedDashboard } from '../../pages/shared/UnifiedDashboard';

export function ViewerDashboard() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Eye className="h-5 w-5 text-slate-700" />
        <div>
          <h1 className="text-xl font-bold text-slate-900">Read-Only Viewer Dashboard</h1>
          <p className="text-xs text-slate-500">
            Permitted dashboard analytics and application status overview (read-only access).
          </p>
        </div>
      </div>

      <UnifiedDashboard />
    </div>
  );
}
