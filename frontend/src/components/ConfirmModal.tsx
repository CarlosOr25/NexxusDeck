import React, { useEffect, useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'info';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  variant = 'danger',
  onConfirm,
  onCancel,
}) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const t = setTimeout(() => setVisible(true), 10);
      return () => clearTimeout(t);
    } else {
      setVisible(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const variantConfig = {
    danger: {
      iconColor: '#f43f5e',
      iconBg: 'rgba(244, 63, 94, 0.12)',
      borderColor: 'rgba(244, 63, 94, 0.3)',
      confirmClass: 'btn btn-danger',
      icon: <Trash2 size={22} />,
    },
    warning: {
      iconColor: '#f59e0b',
      iconBg: 'rgba(245, 158, 11, 0.12)',
      borderColor: 'rgba(245, 158, 11, 0.3)',
      confirmClass: 'btn',
      icon: <AlertTriangle size={22} />,
    },
    info: {
      iconColor: '#06b6d4',
      iconBg: 'rgba(6, 182, 212, 0.12)',
      borderColor: 'rgba(6, 182, 212, 0.3)',
      confirmClass: 'btn btn-cyan',
      icon: <AlertTriangle size={22} />,
    },
  };

  const cfg = variantConfig[variant];

  return (
    <div
      className="modal-backdrop"
      onClick={onCancel}
      style={{
        opacity: visible ? 1 : 0,
        transition: 'opacity 0.2s ease',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'rgba(17, 24, 39, 0.97)',
          backdropFilter: 'blur(24px)',
          WebkitBackdropFilter: 'blur(24px)',
          border: `1px solid ${cfg.borderColor}`,
          borderRadius: 'var(--radius-lg)',
          boxShadow: `0 24px 64px -8px rgba(0,0,0,0.8), 0 0 32px rgba(244, 63, 94, 0.08)`,
          width: '100%',
          maxWidth: 440,
          overflow: 'hidden',
          transform: visible ? 'scale(1)' : 'scale(0.95)',
          transition: 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
          fontFamily: 'var(--font-sans)',
        }}
      >
        {/* Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '20px 24px',
          borderBottom: `1px solid rgba(255,255,255,0.06)`,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              width: 40,
              height: 40,
              borderRadius: 'var(--radius-md)',
              background: cfg.iconBg,
              border: `1px solid ${cfg.borderColor}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: cfg.iconColor,
              flexShrink: 0,
            }}>
              {cfg.icon}
            </div>
            <h3 style={{
              fontSize: '1rem',
              fontWeight: 700,
              color: 'var(--text-main)',
              margin: 0,
            }}>
              {title}
            </h3>
          </div>

          <button
            onClick={onCancel}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-dim)',
              padding: 4,
              borderRadius: 'var(--radius-sm)',
              display: 'flex',
              alignItems: 'center',
              transition: 'color 0.15s',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-main)')}
            onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-dim)')}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '20px 24px' }}>
          <p style={{
            color: 'var(--text-muted)',
            fontSize: '0.9rem',
            lineHeight: 1.6,
            margin: 0,
          }}>
            {message}
          </p>
        </div>

        {/* Footer */}
        <div style={{
          padding: '16px 24px',
          borderTop: `1px solid rgba(255,255,255,0.06)`,
          display: 'flex',
          justifyContent: 'flex-end',
          gap: 10,
        }}>
          <button
            onClick={onCancel}
            className="btn btn-secondary btn-sm"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            className={`${cfg.confirmClass} btn-sm`}
            style={variant === 'danger' ? {
              background: 'rgba(244, 63, 94, 0.2)',
              color: '#fda4af',
              border: '1px solid rgba(244, 63, 94, 0.4)',
            } : undefined}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
