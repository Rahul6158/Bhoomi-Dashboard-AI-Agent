import { useState } from 'react';
import { X } from 'lucide-react';

export function KpiCard({ title, value, subtitle, description, subMetrics = null, icon: Icon, tone = 'blue', loading = false }) {
  const [open, setOpen] = useState(false);

  const toneStyles = {
    blue: {
      accent: 'bg-blue-600',
      iconBox: 'bg-blue-50 text-blue-600 ring-1 ring-blue-100',
    },
    green: {
      accent: 'bg-emerald-600',
      iconBox: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100',
    },
    orange: {
      accent: 'bg-amber-500',
      iconBox: 'bg-amber-50 text-amber-600 ring-1 ring-amber-100',
    },
    indigo: {
      accent: 'bg-indigo-600',
      iconBox: 'bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100',
    },
    red: {
      accent: 'bg-red-600',
      iconBox: 'bg-red-50 text-red-600 ring-1 ring-red-100',
    },
    slate: {
      accent: 'bg-slate-600',
      iconBox: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
    },
  };

  const style = toneStyles[tone] || toneStyles.blue;
  const formattedValue = typeof value === 'number' ? value.toLocaleString() : value;

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs animate-pulse">
        <div className="flex items-center justify-between mb-3">
          <div className="h-3.5 bg-slate-200 rounded w-24" />
          <div className="h-10 w-10 bg-slate-200 rounded-xl" />
        </div>
        <div className="h-7 bg-slate-200 rounded w-16 mb-2" />
        <div className="h-3 bg-slate-100 rounded w-28" />
      </div>
    );
  }

  return (
    <>
      <div
        onClick={() => description && setOpen(true)}
        className={`apple-card relative overflow-hidden rounded-xl border border-[#E7E0D3] bg-[#FFFDF9] p-5 shadow-xs hover:border-[#DFD6C5] flex flex-col justify-between h-full ${
          description ? 'cursor-pointer' : ''
        }`}
      >
        <div className={`absolute top-0 left-0 right-0 h-[3px] ${style.accent}`} />
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 truncate">
              {title}
            </span>
            {Icon && (
              <button
                type="button"
                onClick={() => description && setOpen(true)}
                title={description ? `Click for ${title} details` : undefined}
                className={`p-2 rounded-lg shrink-0 ${style.iconBox} ${
                  description ? 'cursor-pointer hover:scale-105 active:scale-95 transition-transform' : 'cursor-default'
                }`}
                aria-label={`View ${title} description`}
              >
                <Icon className="h-4 w-4" />
              </button>
            )}
          </div>
          {subMetrics && subMetrics.length > 0 ? (
            <div className="mt-2 grid grid-cols-2 gap-2">
              {subMetrics.map((sm) => {
                const isRed = sm.tone === 'red';
                const isOrange = sm.tone === 'orange';
                const boxCls = isRed
                  ? 'bg-red-50/70 border-red-200/80 text-red-700'
                  : isOrange
                    ? 'bg-amber-50/70 border-amber-200/80 text-amber-800'
                    : 'bg-emerald-50/70 border-emerald-200/80 text-emerald-700';
                const barCls = isRed ? 'bg-red-500' : isOrange ? 'bg-amber-500' : 'bg-emerald-500';
                const pctNum = Math.min(100, Math.max(0, parseFloat(String(sm.value)) || 0));
                return (
                  <div
                    key={sm.label}
                    title={sm.subtitle || sm.label}
                    className={`rounded-xl border px-2.5 py-1.5 ${boxCls}`}
                  >
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-85 truncate">
                      {sm.shortLabel || sm.label}
                    </div>
                    <div className="mt-0.5 text-lg leading-tight font-bold tabular-nums">
                      {sm.value}
                    </div>
                    <div className="mt-1.5 h-1 w-full rounded-full bg-black/10 overflow-hidden">
                      <div className={`h-full rounded-full ${barCls}`} style={{ width: `${pctNum}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-2.5 text-[28px] leading-none font-bold tracking-tight tabular-nums text-slate-900">
              {formattedValue}
            </div>
          )}
        </div>
        {subtitle && (
          <p className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] leading-4 font-medium text-slate-500 flex items-center justify-between gap-2 min-h-[26px]">
            <span className="truncate">{subtitle}</span>
            {subMetrics && subMetrics.length > 0 && (
              <span className="font-semibold text-slate-700 tabular-nums shrink-0">Overall {formattedValue}</span>
            )}
          </p>
        )}
      </div>

      {/* KPI Description Popup Modal */}
      {open && (
        <div
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[1px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`bg-[#FFFDF9] rounded-2xl border border-[#DFD6C5] shadow-2xl w-full p-6 space-y-4 ${
              subMetrics && subMetrics.length > 0 ? 'max-w-lg' : 'max-w-md'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                {Icon && (
                  <div className={`p-2.5 rounded-xl shrink-0 ${style.iconBox}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                )}
                <div>
                  <h3 className="text-base font-bold text-[#141414]">{title}</h3>
                  <p className="text-xs text-[#57534E]">{subtitle || 'KPI Metric Overview'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-[#57534E] hover:text-[#141414] hover:bg-[#EFE9DD]"
                aria-label="Close popup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E0D3] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                Current Value
              </div>
              <div className="mt-1 text-2xl font-bold text-[#141414] tabular-nums">{value}</div>
            </div>

            {subMetrics && subMetrics.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {subMetrics.map((sm) => {
                  const smBorder =
                    sm.tone === 'red'
                      ? 'border-red-200 bg-red-50/40'
                      : sm.tone === 'orange'
                        ? 'border-amber-200 bg-amber-50/40'
                        : 'border-emerald-200 bg-emerald-50/40';
                  const smValueCls =
                    sm.tone === 'red'
                      ? 'text-red-600'
                      : sm.tone === 'orange'
                        ? 'text-amber-700'
                        : 'text-emerald-700';
                  return (
                    <div key={sm.label} className={`rounded-xl border p-3.5 ${smBorder}`}>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#141414]">
                        {sm.label}
                      </div>
                      {sm.hint && (
                        <div className="text-[11px] text-[#57534E] mt-0.5">
                          {sm.hint}
                        </div>
                      )}
                      <div className={`mt-1.5 text-xl font-bold tabular-nums ${smValueCls}`}>
                        {sm.value}
                      </div>
                      {sm.subtitle && (
                        <div className="mt-1 text-[11px] font-medium text-[#57534E]">
                          {sm.subtitle}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <p className="text-sm text-[#44403C] leading-relaxed">{description}</p>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-2 rounded-lg bg-[#141414] text-[#FAF7F2] text-xs font-semibold hover:bg-[#27272A]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
