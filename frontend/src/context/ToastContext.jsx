import React, { useCallback, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { ToastContext } from './useAppContext';

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    ({ title, message, type = 'info', duration = 4200 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, title, message, type }]);
      if (duration > 0) {
        setTimeout(() => {
          removeToast(id);
        }, duration);
      }
    },
    [removeToast]
  );

  const renderIcon = (type) => {
    if (type === 'success') return <CheckCircle2 size={18} color="var(--success)" />;
    if (type === 'error') return <AlertCircle size={18} color="var(--danger)" />;
    return <Info size={18} color="var(--accent-primary)" />;
  };

  return (
    <ToastContext.Provider value={{ addToast }}>
      {children}
      <div className="fl-toast-container" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`fl-toast fl-toast-${toast.type}`}>
            <span style={{ flexShrink: 0, marginTop: '1px' }}>{renderIcon(toast.type)}</span>
            <div className="fl-toast-body">
              {toast.title && <div className="fl-toast-title">{toast.title}</div>}
              {toast.message && <div className="fl-toast-message">{toast.message}</div>}
            </div>
            <button
              type="button"
              className="fl-toast-close"
              onClick={() => removeToast(toast.id)}
              aria-label="Dismiss notification"
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};
