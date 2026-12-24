import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';

export function CustomSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Select an option',
  hasError = false,
  allowEmpty = true,
  compact = false,
  highlighted = false,
  forceOpen = false,
  onClose,
}) {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [maxListHeight, setMaxListHeight] = useState(256);
  const containerRef = useRef(null);

  const openMenu = () => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setAlignRight(window.innerWidth - rect.left < 340);
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const shouldOpenUp = spaceBelow < 220 && spaceAbove > spaceBelow;
      setOpenUp(shouldOpenUp);
      const available = shouldOpenUp ? spaceAbove : spaceBelow;
      setMaxListHeight(Math.min(256, Math.max(120, Math.floor(available - 16))));
    }
    setOpen(true);
  };

  useEffect(() => {
    if (forceOpen) {
      openMenu();
    } else {
      setOpen(false);
    }
  }, [forceOpen]);

  useEffect(() => {
    const onCloseAll = () => setOpen(false);
    window.addEventListener('civit:close-dropdowns', onCloseAll);
    return () => window.removeEventListener('civit:close-dropdowns', onCloseAll);
  }, []);

  const toggleOpen = () => {
    if (!open) {
      openMenu();
    } else {
      setOpen(false);
      onClose?.();
    }
  };

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        onClose?.();
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        onClose?.();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  const normalized = options.map((opt) =>
    typeof opt === 'string' ? { value: opt, label: opt } : opt
  );
  const selectedItem = normalized.find((o) => o.value === value);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={toggleOpen}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2 rounded-lg border ${
          compact ? 'px-2.5 py-1.5 text-[13px]' : 'px-3 py-2 text-sm'
        } font-normal text-left transition-all cursor-pointer focus:outline-none ${
          hasError
            ? 'border-red-400 bg-red-50/40'
            : highlighted
              ? 'border-blue-500 bg-blue-50/40 ring-2 ring-blue-500/30'
              : open
                ? 'border-slate-900 bg-white ring-2 ring-slate-900/10'
                : 'border-slate-200 bg-white hover:border-slate-300'
        }`}
      >
        <span className={`truncate ${selectedItem ? 'text-[#141414] font-medium' : 'text-slate-400'}`}>
          {selectedItem ? selectedItem.label : placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 text-slate-500 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-blue-600' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          style={{ maxHeight: `${maxListHeight}px` }}
          className={`custom-scrollbar absolute ${
            alignRight ? 'right-0' : 'left-0'
          } ${
            openUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } z-50 min-w-full w-max max-w-[min(340px,calc(100vw-2rem))] overflow-y-auto rounded-xl bg-white border border-slate-200 shadow-[0_12px_32px_rgba(15,23,42,0.14)] py-1.5 pr-1`}
        >
          {allowEmpty && (
            <li
              role="option"
              aria-selected={!value}
              onClick={() => {
                onChange('');
                setOpen(false);
                onClose?.();
              }}
              className={`px-3.5 py-2 text-sm cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                !value
                  ? 'text-slate-500'
                  : 'text-slate-400 hover:bg-slate-50'
              }`}
            >
              <span className="whitespace-normal leading-snug">{placeholder}</span>
            </li>
          )}
          {normalized.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                  onClose?.();
                }}
                className={`px-3.5 py-2 text-sm cursor-pointer flex items-center justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'bg-blue-50 text-blue-700 font-medium'
                    : 'text-[#141414] hover:bg-slate-50'
                }`}
              >
                <span className="whitespace-normal leading-snug">{opt.label}</span>
                {isSelected && <Check className="h-4 w-4 text-blue-600 shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
