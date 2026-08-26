import React, { useState } from 'react';
import { X, Sparkles, Copy, Check, ExternalLink, Image as ImageIcon, Zap } from 'lucide-react';
import { Card } from '../types';

interface CardDetailModalProps {
  card: Card | null;
  onClose: () => void;
  onGenerateSinglePrompt: (cardId: string) => Promise<void>;
}

export const CardDetailModal: React.FC<CardDetailModalProps> = ({
  card,
  onClose,
  onGenerateSinglePrompt,
}) => {
  const [copied, setCopied] = useState(false);
  const [generating, setGenerating] = useState(false);

  if (!card) return null;

  const latestGen = card.generations && card.generations.length > 0
    ? card.generations[card.generations.length - 1]
    : null;

  const danbooruPrompt = latestGen?.danbooruPrompt ?? '';

  const handleCopyPrompt = () => {
    if (!danbooruPrompt) return;
    navigator.clipboard.writeText(danbooruPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleTriggerSingle = async () => {
    setGenerating(true);
    try {
      await onGenerateSinglePrompt(card.id);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="glass-panel"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 900,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 48px -12px rgba(0, 0, 0, 0.8), 0 0 32px rgba(6, 182, 212, 0.2)',
          border: '1px solid var(--border-bright)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{
          padding: '16px 24px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{
              padding: '2px 8px',
              background: 'rgba(6, 182, 212, 0.15)',
              border: '1px solid rgba(6, 182, 212, 0.3)',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.78rem',
              fontWeight: 700,
              color: '#67e8f9',
              fontFamily: 'var(--font-mono)',
            }}>
              #{String(card.orderIndex).padStart(3, '0')}
            </span>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                {card.name}
                {card.isDfc && (
                  <span style={{ fontSize: '0.72rem', background: '#3b82f6', color: '#fff', padding: '2px 6px', borderRadius: 4 }}>
                    DFC Cara {card.dfcFace}
                  </span>
                )}
                {card.isToken && (
                  <span style={{ fontSize: '0.72rem', background: '#a855f7', color: '#fff', padding: '2px 6px', borderRadius: 4 }}>
                    TOKEN
                  </span>
                )}
              </h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {card.typeLine} {card.colors.length > 0 ? `• [${card.colors.join(', ')}]` : ''}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className={`status-pill status-${card.status}`}>
              {card.status.replace('_', ' ')}
            </span>
            <button
              onClick={onClose}
              style={{ background: 'none', border: 'none', color: 'var(--text-dim)', cursor: 'pointer' }}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Content Body (2 Columns) */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '320px 1fr',
          gap: 24,
          padding: 24,
          overflowY: 'auto',
        }}>
          {/* Left: Scryfall Art Crop Preview */}
          <div>
            <h4 style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
              <ImageIcon size={14} />
              <span>Arte Original (Scryfall)</span>
            </h4>
            <div style={{
              width: '100%',
              aspectRatio: '4/3',
              borderRadius: 'var(--radius-md)',
              overflow: 'hidden',
              background: '#000',
              border: '1px solid var(--border-subtle)',
              position: 'relative',
            }}>
              {card.artCropUrl ? (
                <img
                  src={card.artCropUrl}
                  alt={card.name}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-dim)' }}>
                  Sin imagen oficial
                </div>
              )}
            </div>

            {/* Quick Action */}
            <button
              onClick={handleTriggerSingle}
              disabled={generating}
              className="btn btn-primary"
              style={{ width: '100%', marginTop: 16 }}
            >
              <Zap size={16} />
              <span>{generating ? 'Generando con Gemini...' : 'Generar Prompt Danbooru'}</span>
            </button>
          </div>

          {/* Right: Danbooru Prompt & Metadatos */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Prompt Danbooru Box */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <h4 style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={14} color="var(--accent-primary)" />
                  <span>Prompt Danbooru Generado</span>
                </h4>
                {danbooruPrompt && (
                  <button
                    onClick={handleCopyPrompt}
                    className="btn btn-secondary btn-sm"
                    style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                  >
                    {copied ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                    <span>{copied ? 'Copiado!' : 'Copiar Tags'}</span>
                  </button>
                )}
              </div>

              <div style={{
                padding: 14,
                background: 'var(--bg-app)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                minHeight: 100,
                fontFamily: 'var(--font-mono)',
                fontSize: '0.82rem',
                lineHeight: 1.6,
                color: danbooruPrompt ? '#c4b5fd' : 'var(--text-dim)',
              }}>
                {danbooruPrompt || 'Aún no se ha generado el prompt Danbooru para esta carta. Haz clic en "Generar Prompt Danbooru" para procesarla con Gemini.'}
              </div>
            </div>

            {/* Danbooru Tag Chips */}
            {danbooruPrompt && (
              <div>
                <h5 style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-dim)', marginBottom: 6 }}>
                  Tags Desglosados:
                </h5>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {danbooruPrompt.split(',').map((t, idx) => {
                    const tag = t.trim();
                    if (!tag) return null;
                    return (
                      <span
                        key={idx}
                        style={{
                          padding: '3px 8px',
                          background: 'rgba(139, 92, 246, 0.12)',
                          border: '1px solid rgba(139, 92, 246, 0.25)',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.74rem',
                          color: '#ddd6fe',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {tag}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Raw VLM Output */}
            {latestGen?.vlmRawOutput && latestGen.vlmRawOutput !== danbooruPrompt && (
              <div>
                <h5 style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-dim)', marginBottom: 4 }}>
                  Respuesta Bruta de Gemini (Debug):
                </h5>
                <pre style={{
                  padding: 10,
                  background: 'rgba(0,0,0,0.3)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '0.74rem',
                  maxHeight: 120,
                  overflowY: 'auto',
                  whiteSpace: 'pre-wrap',
                  color: 'var(--text-muted)',
                }}>
                  {latestGen.vlmRawOutput}
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
