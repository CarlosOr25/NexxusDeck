import React, { useState, useCallback, useEffect } from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';

// ── Types ────────────────────────────────────────────────────────────────────
export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
}

// ── Context ──────────────────────────────────────────────────────────────────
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

// ── Hook ─────────────────────────────────────────────────────────────────────
export const useToast = () => React.useContext(ToastContext);

// ── Toast config ─────────────────────────────────────────────────────────────
const TOAST_CONFIG: Record<ToastType, {
  icon: React.ReactNode;
  borderColor: string;
  iconColor: string;
  bgGlow: string;
}> = {
  success: {
    icon: <CheckCircle2 size={18} />,
    borderColor: 'rgba(16, 185, 129, 0.5)',
    iconColor: '#10b981',
    bgGlow: 'rgba(16, 185, 129, 0.08)',
  },
  error: {
    icon: <XCircle size={18} />,
    borderColor: 'rgba(244, 63, 94, 0.5)',
    iconColor: '#f43f5e',
    bgGlow: 'rgba(244, 63, 94, 0.08)',
  },
  warning: {
    icon: <AlertTriangle size={18} />,
    borderColor: 'rgba(245, 158, 11, 0.5)',
    iconColor: '#f59e0b',
    bgGlow: 'rgba(245, 158, 11, 0.08)',
  },
  info: {
    icon: <Info size={18} />,
    borderColor: 'rgba(6, 182, 212, 0.5)',
    iconColor: '#06b6d4',
    bgGlow: 'rgba(6, 182, 212, 0.08)',
  },
};

// ── Single Toast Item ────────────────────────────────────────────────────────
const ToastItem: React.FC<{
  toast: Toast;
  onDismiss: (id: string) => void;
}> = ({ toast, onDismiss }) => {
  const [visible, setVisible] = useState(false);
  const cfg = TOAST_CONFIG[toast.type];

  useEffect(() => {
    // Entrada animada
    const t1 = setTimeout(() => setVisible(true), 10);
    // Auto-dismiss
    const duration = toast.duration ?? (toast.type === 'error' ? 8000 : 4000);
    const t2 = setTimeout(() => {
      setVisible(false);
      setTimeout(() => onDismiss(toast.id), 300);
    }, duration);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 12,
        padding: '14px 16px',
        background: `rgba(17, 24, 39, 0.97)`,
        backdropFilter: 'blur(16px)',
        border: `1px solid ${cfg.borderColor}`,
        borderLeft: `3px solid ${cfg.iconColor}`,
        borderRadius: 'var(--radius-md)',
        boxShadow: `0 8px 32px -4px rgba(0,0,0,0.7), 0 0 16px ${cfg.bgGlow}`,
        minWidth: 300,
        maxWidth: 420,
        position: 'relative',
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateX(0)' : 'translateX(40px)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      {/* Icon */}
      <div style={{ color: cfg.iconColor, flexShrink: 0, marginTop: 1 }}>
        {cfg.icon}
      </div>

      {/* Content */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{
          fontSize: '0.88rem',
          fontWeight: 700,
          color: 'var(--text-main)',
          marginBottom: toast.message ? 4 : 0,
          lineHeight: 1.3,
        }}>
          {toast.title}
        </p>
        {toast.message && (
          <p style={{
            fontSize: '0.78rem',
            color: 'var(--text-muted)',
            lineHeight: 1.4,
            wordBreak: 'break-word',
          }}>
            {toast.message}
          </p>
        )}
      </div>

      {/* Close button */}
      <button
        onClick={() => { setVisible(false); setTimeout(() => onDismiss(toast.id), 300); }}
        style={{
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          color: 'var(--text-dim)',
          padding: 2,
          flexShrink: 0,
          lineHeight: 1,
          transition: 'color 0.15s',
        }}
        onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-main)')}
        onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-dim)')}
      >
        <X size={14} />
      </button>
    </div>
  );
};

// ── Provider ─────────────────────────────────────────────────────────────────
export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((opts: Omit<Toast, 'id'>) => {
    const id = Math.random().toString(36).substring(2, 10);
    setToasts((prev) => [...prev, { ...opts, id }]);
  }, []);

  const showError = useCallback((title: string, message?: string) => {
    showToast({ type: 'error', title, message });
  }, [showToast]);

  const showSuccess = useCallback((title: string, message?: string) => {
    showToast({ type: 'success', title, message });
  }, [showToast]);

  const showWarning = useCallback((title: string, message?: string) => {
    showToast({ type: 'warning', title, message });
  }, [showToast]);

  const showInfo = useCallback((title: string, message?: string) => {
    showToast({ type: 'info', title, message });
  }, [showToast]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, showError, showSuccess, showWarning, showInfo }}>
      {children}
      {/* Toast Container */}
      <div
        style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          zIndex: 9999,
          pointerEvents: 'none',
        }}
      >
        {toasts.map((t) => (
          <div key={t.id} style={{ pointerEvents: 'all' }}>
            <ToastItem toast={t} onDismiss={dismiss} />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};
