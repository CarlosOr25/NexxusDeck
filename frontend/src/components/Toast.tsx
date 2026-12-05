import React, { useState, useCallback, useEffect } from 'react';
import { X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
}

interface ToastContextValue {
  showToast: (opts: Omit<Toast, 'id'>) => void;
  showError: (title: string, message?: string) => void;
  showSuccess: (title: string, message?: string) => void;
  showWarning: (title: string, message?: string) => void;
  showInfo: (title: string, message?: string) => void;
}

export const ToastContext = React.createContext<ToastContextValue>({
  showToast: () => {},
  showError: () => {},
  showSuccess: () => {},
  showWarning: () => {},
  showInfo: () => {},
});

export const useToast = () => React.useContext(ToastContext);

const DOT_COLOR: Record<ToastType, string> = {
  success: 'var(--ok)',
  error: 'var(--danger)',
  warning: 'var(--warn)',
  info: 'var(--accent)',
};

const ToastItem: React.FC<{ toast: Toast; onDismiss: (id: string) => void }> = ({
  toast,
  onDismiss,
}) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setVisible(true), 10);
    const duration = toast.duration ?? (toast.type === 'error' ? 8000 : 4000);
    const t2 = setTimeout(() => {
      setVisible(false);
      setTimeout(() => onDismiss(toast.id), 250);
    }, duration);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        padding: '12px 14px',
        background: 'var(--piano-1)',
        border: '1px solid var(--piano-line-strong)',
        borderRadius: 6,
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.72)',
        minWidth: 280,
        maxWidth: 400,
        transition: 'opacity 0.22s ease, transform 0.22s ease',
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateX(0)' : 'translateX(24px)',
      }}
    >
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: DOT_COLOR[toast.type],
          marginTop: 6,
          flexShrink: 0,
        }}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--ivory-ink)', lineHeight: 1.3 }}>
          {toast.title}
        </p>
        {toast.message && (
          <p
            style={{
              fontSize: 12,
              color: 'var(--ivory-muted)',
              lineHeight: 1.4,
              marginTop: 3,
              wordBreak: 'break-word',
            }}
          >
            {toast.message}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => {
          setVisible(false);
          setTimeout(() => onDismiss(toast.id), 200);
        }}
        style={{
          background: 'none',
          border: 'none',
          color: 'var(--ivory-dim)',
          cursor: 'pointer',
          padding: 2,
          flexShrink: 0,
        }}
        aria-label="Cerrar notificación"
      >
        <X size={14} />
      </button>
    </div>
  );
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((opts: Omit<Toast, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-4), { ...opts, id }]);
  }, []);

  const showError = useCallback(
    (title: string, message?: string) => showToast({ type: 'error', title, message, duration: 9000 }),
    [showToast],
  );
  const showSuccess = useCallback(
    (title: string, message?: string) => showToast({ type: 'success', title, message, duration: 4000 }),
    [showToast],
  );
  const showWarning = useCallback(
    (title: string, message?: string) => showToast({ type: 'warning', title, message, duration: 6000 }),
    [showToast],
  );
  const showInfo = useCallback(
    (title: string, message?: string) => showToast({ type: 'info', title, message, duration: 4000 }),
    [showToast],
  );

  return (
    <ToastContext.Provider value={{ showToast, showError, showSuccess, showWarning, showInfo }}>
      {children}
      <div
        style={{
          position: 'fixed',
          top: 20,
          right: 20,
          zIndex: 99999,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          pointerEvents: 'none',
        }}
      >
        {toasts.map((t) => (
          <div key={t.id} style={{ pointerEvents: 'auto' }}>
            <ToastItem toast={t} onDismiss={dismiss} />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};
