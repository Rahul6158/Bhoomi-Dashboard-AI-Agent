import { Calendar, RotateCcw } from 'lucide-react';

export function DateRangeFilter({ startDate, endDate, onChange, onReset }) {
  return (
    <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-xs">
      <Calendar className="h-4 w-4 text-slate-400 shrink-0" />
      <label className="text-xs font-medium text-slate-500">From</label>
      <input
        type="date"
        value={startDate}
        onChange={(e) => onChange({ startDate: e.target.value, endDate })}
        className="text-sm border border-slate-200 rounded-md px-2 py-1 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
      <label className="text-xs font-medium text-slate-500">To</label>
      <input
        type="date"
        value={endDate}
        onChange={(e) => onChange({ startDate, endDate: e.target.value })}
        className="text-sm border border-slate-200 rounded-md px-2 py-1 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
      {(startDate || endDate) && (
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1 rounded hover:bg-slate-100"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      )}
    </div>
  );
}
