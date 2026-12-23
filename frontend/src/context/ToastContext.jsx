import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [successModal, setSuccessModal] = useState(null);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((message, type = 'info', duration = 4500) => {
    if (type === 'success') {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setSuccessModal({ id, message });
      setTimeout(() => {
        setSuccessModal((curr) => (curr && curr.id === id ? null : curr));
      }, 1800);
      return;
    }

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    if (duration > 0) {
      setTimeout(() => {
        removeToast(id);
      }, duration);
    }
  }, [removeToast]);

  const toast = useMemo(() => ({
    success: (msg) => addToast(msg, 'success'),
    error: (msg) => addToast(msg, 'error', 6500),
    warning: (msg) => addToast(msg, 'warning', 5500),
    info: (msg) => addToast(msg, 'info'),
  }), [addToast]);

  const icons = {
    success: <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />,
    error: <XCircle className="h-5 w-5 text-red-600 shrink-0" />,
    warning: <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />,
    info: <Info className="h-5 w-5 text-blue-600 shrink-0" />,
  };

  const styles = {
    success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    error: 'border-red-200 bg-red-50 text-red-900',
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
    info: 'border-blue-200 bg-blue-50 text-blue-900',
  };

  return (
    <ToastContext.Provider value={toast}>
      {children}

      {/* Centered Tick-Round Save Animation Overlay */}
      {successModal && (
        <div
          onClick={() => setSuccessModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 backdrop-blur-[1px] p-4"
        >
          <div className="animate-pop-in bg-white rounded-2xl border border-emerald-200 shadow-2xl px-8 py-7 flex flex-col items-center text-center max-w-xs w-full">
            <div className="h-16 w-16 mb-3">
              <svg viewBox="0 0 52 52" className="h-full w-full">
                <circle
                  cx="26"
                  cy="26"
                  r="24"
                  fill="#ecfdf5"
                  stroke="#10b981"
                  strokeWidth="2.5"
                  className="animate-circle-draw"
                />
                <path
                  fill="none"
                  stroke="#059669"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 27l7 7 15-15"
                  className="animate-check-draw"
                />
              </svg>
            </div>
            <h3 className="text-base font-bold text-slate-900">Saved Successfully</h3>
            {successModal.message && (
              <p className="mt-1 text-xs text-slate-500">{successModal.message}</p>
            )}
          </div>
        </div>
      )}

      {/* Non-blocking Toasts for Error / Warning / Info */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-lg border px-4 py-3 shadow-lg transition-all ${styles[t.type] || styles.info}`}
          >
            {icons[t.type] || icons.info}
            <p className="text-sm font-medium flex-1">{t.message}</p>
            <button
              onClick={() => removeToast(t.id)}
              className="text-slate-400 hover:text-slate-700"
              aria-label="Close notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
