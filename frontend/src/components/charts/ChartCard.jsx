import { EmptyState } from '../common/EmptyState';

export function ChartCard({ title, subtitle, loading = false, isEmpty = false, children }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      <div className="flex-1 min-h-[260px] flex items-center justify-center">
        {loading ? (
          <div className="w-full h-[240px] bg-slate-100 rounded-lg animate-pulse" />
        ) : isEmpty ? (
          <div className="w-full">
            <EmptyState title="No chart data" description="No records match the selected date range." />
          </div>
        ) : (
          <div className="w-full h-[260px]">{children}</div>
        )}
      </div>
    </div>
  );
}
