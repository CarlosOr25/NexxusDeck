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
    }
    setVisible(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const isDanger = variant === 'danger';

  return (
    <div
      className="modal-backdrop"
      onClick={onCancel}
      style={{ opacity: visible ? 1 : 0, transition: 'opacity 0.16s ease' }}
    >
      <div
        className="ivory-panel"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 440,
          overflow: 'hidden',
          boxShadow: '0 28px 64px rgba(0, 0, 0, 0.78)',
          transform: visible ? 'scale(1)' : 'scale(0.97)',
          transition: 'transform 0.16s ease',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
            padding: '20px 22px 14px',
            borderBottom: '1px solid rgba(20, 19, 17, 0.14)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 6,
                background: isDanger ? 'rgba(184, 56, 71, 0.14)' : 'rgba(126, 75, 139, 0.16)',
                color: isDanger ? 'var(--danger)' : 'var(--accent)',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              {isDanger ? <Trash2 size={17} /> : <AlertTriangle size={17} />}
            </div>
            <h3
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 24,
                fontWeight: 700,
                lineHeight: 1.1,
                color: 'var(--ink-on-ivory)',
              }}
            >
              {title}
            </h3>
          </div>

          <button
            type="button"
            onClick={onCancel}
            style={{
              width: 30,
              height: 30,
              borderRadius: 6,
              border: '1px solid rgba(20, 19, 17, 0.2)',
              background: 'transparent',
              color: 'var(--ink-on-ivory)',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
            }}
            aria-label="Cerrar"
          >
            <X size={15} />
          </button>
        </div>

        <div style={{ padding: '18px 22px' }}>
          <p style={{ color: 'var(--ink-on-ivory)', fontSize: 13.5, lineHeight: 1.55 }}>
            {message}
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 10,
            padding: '12px 22px 20px',
          }}
        >
          <button type="button" onClick={onCancel} className="btn btn-ivory-outline">
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`btn ${isDanger ? 'btn-danger' : 'btn-accent'}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
