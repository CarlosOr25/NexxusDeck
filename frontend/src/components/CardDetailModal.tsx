import React, { useState, useEffect } from 'react';
import {
  X,
  Sparkles,
  Copy,
  Check,
  Image as ImageIcon,
  Zap,
  CheckCircle2,
  RotateCcw,
  Layers,
  Save,
  Maximize2,
  Edit3,
} from 'lucide-react';
import { Card, CardGeneration } from '../types';
import { ImageLightboxModal } from './ImageLightboxModal';

interface CardDetailModalProps {
  card: Card | null;
  onClose: () => void;
  onGenerateSinglePrompt: (cardId: string) => Promise<void>;
  onApproveCard?: (cardId: string) => Promise<void>;
  onRejectCard?: (cardId: string) => Promise<void>;
  onSelectGeneration?: (cardId: string, genId: string) => Promise<void>;
  onSavePrompt?: (cardId: string, prompt: string) => Promise<void>;
  onRenderSingleCard?: (cardId: string) => Promise<void>;
}

export const CardDetailModal: React.FC<CardDetailModalProps> = ({
  card,
  onClose,
  onGenerateSinglePrompt,
  onApproveCard,
  onRejectCard,
  onSelectGeneration,
  onSavePrompt,
  onRenderSingleCard,
}) => {
  const [copied, setCopied] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [renderingSingle, setRenderingSingle] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [qcActionLoading, setQcActionLoading] = useState(false);
  const [selectedGenIndex, setSelectedGenIndex] = useState<number>(0);
  const [activeImageTab, setActiveImageTab] = useState<'RENDER' | 'ORIGINAL'>('RENDER');
  const [editablePrompt, setEditablePrompt] = useState<string>('');
  const [isSavedPrompt, setIsSavedPrompt] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const generations = card?.generations ?? [];
  const activeGen: CardGeneration | undefined =
    generations.length > 0
      ? generations[Math.min(selectedGenIndex, generations.length - 1)]
      : undefined;

  const danbooruPrompt = activeGen?.danbooruPrompt ?? '';
  const renderedImageUrl = activeGen?.imagePath;

  // Sincronizar el prompt editable cuando cambia la carta o la variante
  useEffect(() => {
    setEditablePrompt(danbooruPrompt);
    setIsSavedPrompt(false);
  }, [card?.id, selectedGenIndex, danbooruPrompt]);

  if (!card) return null;

  const handleCopyPrompt = () => {
    if (!editablePrompt) return;
    navigator.clipboard.writeText(editablePrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSavePrompt = async () => {
    if (!onSavePrompt) return;
    setSavingPrompt(true);
    try {
      await onSavePrompt(card.id, editablePrompt);
      setIsSavedPrompt(true);
      setTimeout(() => setIsSavedPrompt(false), 2500);
    } finally {
      setSavingPrompt(false);
    }
  };

  const handleTriggerSingle = async () => {
    setGenerating(true);
    try {
      await onGenerateSinglePrompt(card.id);
    } finally {
      setGenerating(false);
    }
  };

  const handleRenderSingle = async () => {
    if (!onRenderSingleCard) return;
    setRenderingSingle(true);
    try {
      // Guardamos primero si se modificó
      if (editablePrompt !== danbooruPrompt && onSavePrompt) {
        await onSavePrompt(card.id, editablePrompt);
      }
      await onRenderSingleCard(card.id);
    } finally {
      setRenderingSingle(false);
    }
  };

  const handleApprove = async () => {
    if (!onApproveCard) return;
    setQcActionLoading(true);
    try {
      await onApproveCard(card.id);
    } finally {
      setQcActionLoading(false);
    }
  };

  const handleReject = async () => {
    if (!onRejectCard) return;
    setQcActionLoading(true);
    try {
      await onRejectCard(card.id);
    } finally {
      setQcActionLoading(false);
    }
  };

  const handlePickGeneration = async (gen: CardGeneration, idx: number) => {
    setSelectedGenIndex(idx);
    if (onSelectGeneration) {
      await onSelectGeneration(card.id, gen.id);
    }
  };

  const activeLightboxImage =
    activeImageTab === 'RENDER' && renderedImageUrl
      ? renderedImageUrl
      : card.artCropUrl || null;

  return (
    <>
      <div className="modal-backdrop" onClick={onClose}>
        <div
          className="glass-panel"
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: 1040,
            maxHeight: '94vh',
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
                <h2 style={{ fontSize: '1.25rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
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
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, marginTop: 2 }}>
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
            gridTemplateColumns: '380px 1fr',
            gap: 24,
            padding: 24,
            overflowY: 'auto',
            flex: 1,
          }}>
            {/* Left Column: Image Preview & Variants */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                {renderedImageUrl ? (
                  <div style={{ display: 'flex', gap: 4, background: 'rgba(0,0,0,0.3)', padding: 2, borderRadius: 6 }}>
                    <button
                      onClick={() => setActiveImageTab('RENDER')}
                      style={{
                        padding: '3px 8px',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        borderRadius: 4,
                        border: 'none',
                        cursor: 'pointer',
                        background: activeImageTab === 'RENDER' ? 'var(--accent-primary)' : 'transparent',
                        color: activeImageTab === 'RENDER' ? '#fff' : 'var(--text-dim)',
                      }}
                    >
                      🎨 Forge Render
                    </button>
                    <button
                      onClick={() => setActiveImageTab('ORIGINAL')}
                      style={{
                        padding: '3px 8px',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        borderRadius: 4,
                        border: 'none',
                        cursor: 'pointer',
                        background: activeImageTab === 'ORIGINAL' ? 'var(--accent-cyan)' : 'transparent',
                        color: activeImageTab === 'ORIGINAL' ? '#042f2e' : 'var(--text-dim)',
                      }}
                    >
                      Scryfall
                    </button>
                  </div>
                ) : (
                  <h4 style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
                    <ImageIcon size={14} />
                    <span>Arte Original (Scryfall)</span>
                  </h4>
                )}

                {/* Lightbox / Zoom Trigger Button */}
                {activeLightboxImage && (
                  <button
                    onClick={() => setIsLightboxOpen(true)}
                    className="btn btn-secondary btn-sm"
                    style={{ padding: '3px 8px', fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: 4 }}
                    title="Ver en pantalla completa con zoom"
                  >
                    <Maximize2 size={12} />
                    <span>Zoom Completo</span>
                  </button>
                )}
              </div>

              {/* Main Image Container (Clickable for Fullscreen) */}
              <div
                onClick={() => activeLightboxImage && setIsLightboxOpen(true)}
                title="Haz clic para abrir pantalla completa y hacer zoom"
                style={{
                  width: '100%',
                  aspectRatio: renderedImageUrl && activeImageTab === 'RENDER' ? '832/1216' : '4/3',
                  borderRadius: 'var(--radius-md)',
                  overflow: 'hidden',
                  background: '#000',
                  border: '1px solid var(--border-subtle)',
                  position: 'relative',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                  cursor: activeLightboxImage ? 'zoom-in' : 'default',
                  transition: 'border-color 0.2s ease',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--accent-cyan)')}
                onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--border-subtle)')}
              >
                {renderedImageUrl && activeImageTab === 'RENDER' ? (
                  <img
                    src={renderedImageUrl}
                    alt={`Render Forge - ${card.name}`}
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                ) : card.artCropUrl ? (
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

                {/* Hover indicator for zoom */}
                {activeLightboxImage && (
                  <div style={{
                    position: 'absolute',
                    bottom: 8,
                    right: 8,
                    background: 'rgba(0,0,0,0.7)',
                    backdropFilter: 'blur(4px)',
                    padding: '4px 8px',
                    borderRadius: 4,
                    fontSize: '0.7rem',
                    color: '#67e8f9',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}>
                    <Maximize2 size={11} />
                    <span>Clic para Zoom</span>
                  </div>
                )}
              </div>

              {/* Gallery of Variants (if multiple generations exist) */}
              {generations.length > 1 && (
                <div style={{ marginTop: 12 }}>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4, marginBottom: 6 }}>
                    <Layers size={12} />
                    <span>Variantes Generadas ({generations.length}):</span>
                  </span>
                  <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
                    {generations.map((g, idx) => (
                      <div
                        key={g.id}
                        onClick={() => handlePickGeneration(g, idx)}
                        style={{
                          width: 54,
                          height: 78,
                          borderRadius: 4,
                          overflow: 'hidden',
                          cursor: 'pointer',
                          border: selectedGenIndex === idx ? '2px solid var(--accent-cyan)' : '1px solid var(--border-subtle)',
                          opacity: selectedGenIndex === idx ? 1 : 0.6,
                          flexShrink: 0,
                          position: 'relative',
                          background: '#000',
                        }}
                      >
                        {g.imagePath ? (
                          <img src={g.imagePath} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <div style={{ fontSize: '0.6rem', color: '#666', padding: 4 }}>#{idx + 1}</div>
                        )}
                        {g.isSelected && (
                          <div style={{ position: 'absolute', top: 2, right: 2, background: '#10b981', borderRadius: '50%', width: 10, height: 10 }} />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Control de Calidad (Aprobar / Rechazar) */}
              {renderedImageUrl && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 16 }}>
                  <button
                    onClick={handleApprove}
                    disabled={qcActionLoading}
                    className="btn btn-sm"
                    style={{
                      background: 'rgba(16, 185, 129, 0.15)',
                      border: '1px solid rgba(16, 185, 129, 0.4)',
                      color: '#6ee7b7',
                      fontWeight: 700,
                    }}
                  >
                    <CheckCircle2 size={15} />
                    <span>Aprobar</span>
                  </button>
                  <button
                    onClick={handleReject}
                    disabled={qcActionLoading}
                    className="btn btn-danger btn-sm"
                    style={{ fontWeight: 700 }}
                  >
                    <RotateCcw size={15} />
                    <span>Rechazar</span>
                  </button>
                </div>
              )}

              {/* Single Card Actions */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                <button
                  onClick={handleRenderSingle}
                  disabled={renderingSingle || generating || !editablePrompt.trim()}
                  className="btn btn-cyan"
                  style={{ width: '100%' }}
                >
                  <Sparkles size={16} />
                  <span>{renderingSingle ? 'Renderizando en Forge...' : 'Renderizar en Forge con este Prompt'}</span>
                </button>

                <button
                  onClick={handleTriggerSingle}
                  disabled={generating || renderingSingle}
                  className="btn btn-secondary"
                  style={{ width: '100%' }}
                >
                  <Zap size={16} />
                  <span>{generating ? 'Generando con Gemini...' : 'Regenerar Prompt con Gemini VLM'}</span>
                </button>
              </div>
            </div>

            {/* Right Column: Editable Danbooru Prompt & Metadatos */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Editable Prompt Danbooru Box */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Edit3 size={15} color="var(--accent-cyan)" />
                    <h4 style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-main)', margin: 0 }}>
                      Editor de Prompt Danbooru
                    </h4>
                    {isSavedPrompt && (
                      <span style={{ fontSize: '0.72rem', color: '#10b981', background: 'rgba(16, 185, 129, 0.15)', padding: '2px 8px', borderRadius: 4, fontWeight: 600 }}>
                        ¡Guardado!
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {editablePrompt && (
                      <button
                        onClick={handleCopyPrompt}
                        className="btn btn-secondary btn-sm"
                        style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                      >
                        {copied ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                        <span>{copied ? 'Copiado!' : 'Copiar'}</span>
                      </button>
                    )}
                    <button
                      onClick={handleSavePrompt}
                      disabled={savingPrompt || !editablePrompt.trim()}
                      className="btn btn-primary btn-sm"
                      style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                    >
                      <Save size={13} />
                      <span>{savingPrompt ? 'Guardando...' : 'Guardar Cambios'}</span>
                    </button>
                  </div>
                </div>

                <textarea
                  value={editablePrompt}
                  onChange={(e) => setEditablePrompt(e.target.value)}
                  placeholder="Aquí puedes editar, agregar o quitar tags para esta carta..."
                  rows={6}
                  style={{
                    width: '100%',
                    padding: 14,
                    background: 'var(--bg-app)',
                    border: '1px solid var(--border-bright)',
                    borderRadius: 'var(--radius-md)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.84rem',
                    lineHeight: 1.6,
                    color: '#c4b5fd',
                    resize: 'vertical',
                    minHeight: 140,
                    outline: 'none',
                    transition: 'border-color 0.2s ease',
                  }}
                  onFocus={(e) => (e.currentTarget.style.borderColor = 'var(--accent-cyan)')}
                  onBlur={(e) => (e.currentTarget.style.borderColor = 'var(--border-bright)')}
                />
                <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', marginTop: 4, display: 'block' }}>
                  💡 Puedes editar cualquier tag o añadir modificadores y hacer clic en <b>"Renderizar en Forge"</b> para ver el resultado.
                </span>
              </div>

              {/* Danbooru Tag Chips */}
              {editablePrompt && (
                <div>
                  <h5 style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-dim)', marginBottom: 6 }}>
                    Vista Previa de Tags:
                  </h5>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 110, overflowY: 'auto' }}>
                    {editablePrompt
                      .split(',')
                      .map((t) => t.trim())
                      .filter((t) => t.length > 0)
                      .map((tag, idx) => (
                        <span
                          key={idx}
                          style={{
                            padding: '2px 8px',
                            background: 'rgba(139, 92, 246, 0.15)',
                            border: '1px solid rgba(139, 92, 246, 0.25)',
                            borderRadius: 'var(--radius-full)',
                            fontSize: '0.74rem',
                            color: '#e9d5ff',
                          }}
                        >
                          {tag}
                        </span>
                      ))}
                  </div>
                </div>
              )}

              {/* Negative Prompt & Seed details if available */}
              {activeGen && (
                <div style={{
                  background: 'rgba(15, 23, 42, 0.6)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: 14,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: 10,
                }}>
                  <div>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-dim)', display: 'block' }}>Semilla (Seed)</span>
                    <span style={{ fontSize: '0.82rem', fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>
                      {String(activeGen.seed)}
                    </span>
                  </div>
                  <div>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-dim)', display: 'block' }}>Variante Activa</span>
                    <span style={{ fontSize: '0.82rem', fontWeight: 600, color: activeGen.isSelected ? '#10b981' : 'var(--text-dim)' }}>
                      {activeGen.isSelected ? '✅ Seleccionada para exportar' : 'Alternativa'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Lightbox Fullscreen Modal */}
      <ImageLightboxModal
        isOpen={isLightboxOpen}
        imageUrl={activeLightboxImage}
        cardName={card.name}
        onClose={() => setIsLightboxOpen(false)}
      />
    </>
  );
};
