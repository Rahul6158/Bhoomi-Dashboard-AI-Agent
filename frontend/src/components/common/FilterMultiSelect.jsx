import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

/**
 * Multi-select filter dropdown with a built-in search bar and checkboxes.
 * Normalizes value: '' when empty, string when 1 selected, string[] when multiple selected.
 */
export function FilterMultiSelect({
  label,
  value,
  onChange,
  options = [],
  placeholder = 'All',
  searchPlaceholder = 'Search...',
  icon: Icon = null,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef(null);

  const selectedList = useMemo(() => {
    if (Array.isArray(value)) return value.filter(Boolean);
    if (value) return [String(value)];
    return [];
  }, [value]);

  const normalizedOptions = useMemo(
    () =>
      options.map((opt) =>
        typeof opt === 'string'
          ? { value: opt, label: opt }
          : { value: opt.value, label: opt.label ?? opt.value }
      ),
    [options]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalizedOptions;
    return normalizedOptions.filter(
      (opt) =>
        String(opt.label).toLowerCase().includes(q) ||
        String(opt.value).toLowerCase().includes(q)
    );
  }, [normalizedOptions, query]);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const emitSelection = (nextList) => {
    if (nextList.length === 0 || (normalizedOptions.length > 0 && nextList.length >= normalizedOptions.length)) {
      onChange('');
    } else if (nextList.length === 1) {
      onChange(nextList[0]);
    } else {
      onChange(nextList);
    }
  };

  const toggleOption = (optVal) => {
    const exists = selectedList.includes(optVal);
    const next = exists
      ? selectedList.filter((v) => v !== optVal)
      : [...selectedList, optVal];
    emitSelection(next);
  };

  const selectAllFiltered = () => {
    const merged = Array.from(
      new Set([...selectedList, ...filteredOptions.map((o) => o.value)])
    );
    emitSelection(merged);
  };

  const hasSelection = selectedList.length > 0;
  const singleLabel = useMemo(() => {
    if (selectedList.length !== 1) return null;
    const found = normalizedOptions.find((o) => o.value === selectedList[0]);
    return found ? found.label : selectedList[0];
  }, [selectedList, normalizedOptions]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between gap-2 text-left text-xs rounded-xl px-3 py-2 border transition-all duration-150 cursor-pointer ${
          open
            ? 'bg-white border-slate-900 ring-2 ring-slate-900/10 shadow-xs text-slate-900 font-semibold'
            : hasSelection
              ? 'bg-blue-50/70 border-blue-300 text-blue-900 font-semibold shadow-2xs hover:bg-blue-50'
              : 'bg-slate-50/60 border-slate-200/90 text-slate-600 font-medium hover:bg-white hover:border-slate-300 hover:text-slate-900'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {Icon && (
            <Icon
              className={`h-3.5 w-3.5 shrink-0 ${
                hasSelection ? 'text-blue-600' : 'text-slate-400'
              }`}
            />
          )}
          <span className="truncate">
            {selectedList.length === 0
              ? placeholder
              : selectedList.length === 1
                ? singleLabel
                : `${selectedList.length} selected`}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {selectedList.length > 1 && (
            <span className="px-1.5 py-0.5 rounded-md bg-blue-600 text-white text-[10px] font-bold tabular-nums leading-none">
              {selectedList.length}
            </span>
          )}
          {hasSelection && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange('');
                }
              }}
              title="Clear filter"
              className="p-0.5 rounded-md hover:bg-blue-200/60 text-blue-600 hover:text-blue-900 transition-colors"
            >
              <X className="h-3 w-3" />
            </span>
          )}
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-150 ${
              hasSelection ? 'text-blue-600' : 'text-slate-400'
            } ${open ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1.5 min-w-[270px] rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
          {/* Search bar */}
          <div className="p-2 border-b border-slate-100 bg-slate-50/80">
            <div className="relative flex items-center">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                autoFocus
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900/10"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* Checkboxes */}
          <div className="max-h-[380px] overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden p-1.5 space-y-0.5">
            {filteredOptions.length === 0 ? (
              <div className="px-2.5 py-4 text-center text-[11px] text-slate-400">
                No matching options
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selectedList.includes(opt.value);
                return (
                  <label
                    key={opt.value}
                    className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-blue-50/90 text-blue-900 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`h-4 w-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3 stroke-[3]" />}
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleOption(opt.value)}
                      className="sr-only"
                    />
                    <span className="truncate">{opt.label}</span>
                  </label>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="px-2.5 py-1.5 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between text-[11px]">
            <button
              type="button"
              onClick={selectAllFiltered}
              className="font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Select all
            </button>
            <div className="flex items-center gap-2.5">
              {hasSelection && (
                <button
                  type="button"
                  onClick={() => onChange('')}
                  className="font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  Clear ({selectedList.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-semibold hover:bg-slate-800 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
