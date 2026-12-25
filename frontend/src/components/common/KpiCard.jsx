import { useState } from 'react';
import { X } from 'lucide-react';

export function KpiCard({ title, value, subtitle, description, subMetrics = null, versionSplit = null, agingBadges = null, onClick = null, icon: Icon, tone = 'blue', loading = false, highlighted = false }) {
  const [open, setOpen] = useState(false);
  const canOpen = Boolean(onClick || description);
  const handleOpen = () => {
    if (onClick) onClick();
    else if (description) setOpen(true);
  };

  const toneStyles = {
    blue: {
      accent: 'bg-blue-600',
      iconBox: 'bg-blue-50 text-blue-600 ring-1 ring-blue-200/80',
      titleCls: 'text-blue-800 border-blue-600',
      cardBg: 'bg-gradient-to-b from-white to-blue-50/20 border-blue-200/70 hover:border-blue-300',
    },
    green: {
      accent: 'bg-emerald-600',
      iconBox: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/80',
      titleCls: 'text-emerald-800 border-emerald-600',
      cardBg: 'bg-gradient-to-b from-white to-emerald-50/20 border-emerald-200/70 hover:border-emerald-300',
    },
    orange: {
      accent: 'bg-amber-500',
      iconBox: 'bg-amber-50 text-amber-600 ring-1 ring-amber-200/80',
      titleCls: 'text-amber-800 border-amber-500',
      cardBg: 'bg-gradient-to-b from-white to-amber-50/20 border-amber-200/70 hover:border-amber-300',
    },
    indigo: {
      accent: 'bg-indigo-600',
      iconBox: 'bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/80',
      titleCls: 'text-indigo-800 border-indigo-600',
      cardBg: 'bg-gradient-to-b from-white to-indigo-50/20 border-indigo-200/70 hover:border-indigo-300',
    },
    red: {
      accent: 'bg-red-600',
      iconBox: 'bg-red-50 text-red-600 ring-1 ring-red-200/80',
      titleCls: 'text-red-800 border-red-600',
      cardBg: 'bg-gradient-to-b from-white to-red-50/20 border-red-200/70 hover:border-red-300',
    },
    slate: {
      accent: 'bg-slate-600',
      iconBox: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
      titleCls: 'text-slate-800 border-slate-600',
      cardBg: 'bg-gradient-to-b from-white to-slate-50/30 border-slate-200/80 hover:border-slate-300',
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
        onClick={handleOpen}
        className={`apple-card relative overflow-hidden rounded-2xl border px-4 py-3.5 shadow-sm hover:shadow-md transition-all duration-200 flex flex-col justify-between h-full ${style.cardBg} ${canOpen ? 'cursor-pointer' : ''} ${highlighted ? 'ring-2 ring-blue-600 ring-offset-2 shadow-lg scale-[1.02]' : ''}`}
      >
        <div className="relative z-10 flex items-center justify-between gap-2">
          <span className={`border-l-[3px] pl-2 text-[11px] font-extrabold uppercase tracking-wider truncate ${style.titleCls}`}>
            {title}
          </span>
          {Icon && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleOpen();
              }}
              title={canOpen ? `Click for ${title} details` : undefined}
              className={`p-1.5 rounded-lg shrink-0 ${style.iconBox} ${canOpen ? 'cursor-pointer hover:scale-105 active:scale-95 transition-transform' : 'cursor-default'
                }`}
              aria-label={`View ${title} description`}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {subMetrics && subMetrics.length > 0 ? (
          <div className="relative z-10 mt-2.5 flex flex-col gap-1.5">
            {subMetrics.map((sm) => {
              const isRed = sm.tone === 'red';
              const isOrange = sm.tone === 'orange';
              const boxCls = isRed
                ? 'bg-red-50/80 border-red-200/80 text-red-700'
                : isOrange
                  ? 'bg-amber-50/80 border-amber-200/80 text-amber-800'
                  : 'bg-emerald-50/80 border-emerald-200/80 text-emerald-700';
              const barCls = isRed ? 'bg-red-500' : isOrange ? 'bg-amber-500' : 'bg-emerald-500';
              const pctNum = Math.min(100, Math.max(0, parseFloat(String(sm.value)) || 0));
              return (
                <div
                  key={sm.label}
                  title={sm.subtitle || sm.label}
                  className={`rounded-xl border px-2.5 py-1.5 ${boxCls}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wide opacity-90 whitespace-nowrap">
                      {sm.shortLabel || sm.label}
                    </span>
                    <span className="text-xs font-extrabold tabular-nums leading-none">
                      {sm.value}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-black/10 overflow-hidden">
                    <div className={`h-full rounded-full ${barCls}`} style={{ width: `${pctNum}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="relative z-10 flex flex-col justify-between flex-1">
            <div className="my-auto pt-2.5 pb-1.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-[28px] leading-none font-extrabold tracking-tight tabular-nums text-slate-900">
                  {formattedValue}
                </div>
                <div className={`mt-1.5 h-[3px] w-8 rounded-full ${style.accent}`} />
              </div>
              {agingBadges && (
                <div className="flex flex-col items-end gap-1">
                  <span
                    title="Pending less than 24 hours"
                    className="inline-flex items-center px-1.5 py-0.5 rounded-md border border-emerald-200 bg-emerald-50 text-[10px] font-bold tabular-nums text-emerald-700"
                  >
                    &lt;24h: {Number(agingBadges.under24 ?? 0).toLocaleString()}
                  </span>
                  <span
                    title="Pending more than 48 hours"
                    className="inline-flex items-center px-1.5 py-0.5 rounded-md border border-red-200 bg-red-50 text-[10px] font-bold tabular-nums text-red-700"
                  >
                    &gt;48h: {Number(agingBadges.over48 ?? 0).toLocaleString()}
                  </span>
                </div>
              )}
            </div>
            {versionSplit && (
              <div className="-mx-4 -mb-3.5 mt-2.5 rounded-t-[20px] border-t border-slate-200/70 bg-slate-50/75 grid grid-cols-2 divide-x divide-slate-200/70 overflow-hidden">
                <div className="flex flex-col items-center justify-center px-3 py-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Version 1.0</span>
                  <span className="mt-0.5 text-sm font-bold tabular-nums text-slate-800 leading-tight">
                    {Number(versionSplit.v1 ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="flex flex-col items-center justify-center px-3 py-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Version 2.0</span>
                  <span className="mt-0.5 text-sm font-bold tabular-nums text-slate-800 leading-tight">
                    {Number(versionSplit.v2 ?? 0).toLocaleString()}
                  </span>
                </div>
              </div>
            )}
          </div>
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
            className={`bg-[#FFFDF9] rounded-2xl border border-[#DFD6C5] shadow-2xl w-full p-6 space-y-4 ${subMetrics && subMetrics.length > 0 ? 'max-w-lg' : 'max-w-md'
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
