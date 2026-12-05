import React, { useState, useEffect } from 'react';
import {
  X,
  Sparkles,
  Copy,
  Check,
  Zap,
  RotateCcw,
  Save,
  Maximize2,
  Trash2,
} from 'lucide-react';
import { Card, CardGeneration } from '../types';
import { ImageLightboxModal } from './ImageLightboxModal';
import { ConfirmModal } from './ConfirmModal';

interface CardDetailModalProps {
  card: Card | null;
  onClose: () => void;
  onGenerateSinglePrompt: (cardId: string) => Promise<void>;
  onApproveCard?: (cardId: string) => Promise<void>;
  onRejectCard?: (cardId: string) => Promise<void>;
  onSelectGeneration?: (cardId: string, genId: string) => Promise<void>;
  onSavePrompt?: (cardId: string, prompt: string) => Promise<void>;
  onSaveDirective?: (cardId: string, customDirective: string) => Promise<void>;
  onRenderSingleCard?: (cardId: string) => Promise<void>;
  onDeleteGeneration?: (generationId: string) => Promise<void>;
  onClearCardRenders?: (cardId: string) => Promise<void>;
  onClearCardPrompts?: (cardId: string) => Promise<void>;
}

export const CardDetailModal: React.FC<CardDetailModalProps> = ({
  card,
  onClose,
  onGenerateSinglePrompt,
  onApproveCard,
  onRejectCard,
  onSelectGeneration,
  onSavePrompt,
  onSaveDirective,
  onRenderSingleCard,
  onDeleteGeneration,
  onClearCardPrompts,
}) => {
  const [copied, setCopied] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [renderingSingle, setRenderingSingle] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [savingDirective, setSavingDirective] = useState(false);
  const [confirmDeleteRenderGenId, setConfirmDeleteRenderGenId] = useState<string | null>(null);
  const [confirmDeletePrompt, setConfirmDeletePrompt] = useState(false);
  const [qcActionLoading, setQcActionLoading] = useState(false);
  const [selectedGenIndex, setSelectedGenIndex] = useState<number>(0);
  const [activeImageTab, setActiveImageTab] = useState<'RENDER' | 'ORIGINAL'>('RENDER');
  const [editablePrompt, setEditablePrompt] = useState<string>('');
  const [customDirective, setCustomDirective] = useState<string>('');
  const [isSavedPrompt, setIsSavedPrompt] = useState(false);
  const [isSavedDirective, setIsSavedDirective] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const generations: CardGeneration[] = card?.generations ?? [];
  const activeGen = generations[selectedGenIndex] ?? generations[0];
  const danbooruPrompt = activeGen?.danbooruPrompt ?? '';
  const renderedImageUrl = activeGen?.imagePath;

  useEffect(() => {
    setEditablePrompt(danbooruPrompt);
    setCustomDirective(card?.customDirective ?? '');
    setIsSavedPrompt(false);
    setIsSavedDirective(false);
  }, [card?.id, card?.customDirective, selectedGenIndex, danbooruPrompt]);

  useEffect(() => {
    if (card) {
      const selIdx = (card.generations ?? []).findIndex((g) => g.isSelected);
      setSelectedGenIndex(selIdx >= 0 ? selIdx : 0);
      setActiveImageTab(renderedImageUrl ? 'RENDER' : 'ORIGINAL');
    }
  }, [card?.id]);

  if (!card) return null;

  const displayImage =
    activeImageTab === 'RENDER' && renderedImageUrl ? renderedImageUrl : card.artCropUrl;

  const handleCopyPrompt = () => {
    if (!editablePrompt) return;
    navigator.clipboard.writeText(editablePrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSavePrompt = async () => {
    if (!onSavePrompt || !editablePrompt.trim()) return;
    setSavingPrompt(true);
    try {
      await onSavePrompt(card.id, editablePrompt.trim());
      setIsSavedPrompt(true);
      setTimeout(() => setIsSavedPrompt(false), 2000);
    } finally {
      setSavingPrompt(false);
    }
  };

  const handleSaveDirective = async () => {
    if (!onSaveDirective) return;
    setSavingDirective(true);
    try {
      await onSaveDirective(card.id, customDirective);
      setIsSavedDirective(true);
      setTimeout(() => setIsSavedDirective(false), 2000);
    } finally {
      setSavingDirective(false);
    }
  };

  const handleTriggerSingle = async () => {
    setGenerating(true);
    try {
      if (onSaveDirective && customDirective !== (card.customDirective ?? '')) {
        await onSaveDirective(card.id, customDirective);
      }
      await onGenerateSinglePrompt(card.id);
    } finally {
      setGenerating(false);
    }
  };

  const handleRenderSingle = async () => {
    if (!onRenderSingleCard) return;
    setRenderingSingle(true);
    try {
      if (onSavePrompt && editablePrompt.trim()) {
        await onSavePrompt(card.id, editablePrompt.trim());
      }
      await onRenderSingleCard(card.id);
      setActiveImageTab('RENDER');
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

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="inspector-split" onClick={(e) => e.stopPropagation()}>
        {/* Left: Piano Black Darkroom Stage */}
        <section className="inspector-darkroom">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div
              style={{
                display: 'inline-flex',
                background: 'var(--piano-1)',
                border: '1px solid var(--piano-line)',
                borderRadius: 6,
                padding: 3,
              }}
            >
              <button
                type="button"
                onClick={() => setActiveImageTab('RENDER')}
                disabled={!renderedImageUrl}
                className="btn btn-sm"
                style={{
                  background: activeImageTab === 'RENDER' && renderedImageUrl ? 'var(--ivory-sheet)' : 'transparent',
                  color: activeImageTab === 'RENDER' && renderedImageUrl ? 'var(--ink-on-ivory)' : 'var(--ivory-muted)',
                  border: 'none',
                }}
              >
                Render Forge
              </button>
              <button
                type="button"
                onClick={() => setActiveImageTab('ORIGINAL')}
                className="btn btn-sm"
                style={{
                  background: activeImageTab === 'ORIGINAL' || !renderedImageUrl ? 'var(--ivory-sheet)' : 'transparent',
                  color: activeImageTab === 'ORIGINAL' || !renderedImageUrl ? 'var(--ink-on-ivory)' : 'var(--ivory-muted)',
                  border: 'none',
                }}
              >
                Arte Scryfall
              </button>
            </div>

            {displayImage && (
              <button
                type="button"
                onClick={() => setIsLightboxOpen(true)}
                className="btn btn-secondary btn-sm"
              >
                <Maximize2 size={13} />
                <span>Pantalla completa</span>
              </button>
            )}
          </div>

          {/* Center Artwork Frame */}
          <div style={{ flex: 1, display: 'grid', placeItems: 'center', padding: '8px 0' }}>
            <div
              onClick={() => displayImage && setIsLightboxOpen(true)}
              style={{
                width: 'min(360px, 100%)',
                aspectRatio: '2.5 / 3.5',
                borderRadius: 8,
                background: 'var(--piano-1)',
                border: '1px solid var(--piano-line-strong)',
                overflow: 'hidden',
                boxShadow: '0 28px 70px rgba(0, 0, 0, 0.78)',
                cursor: displayImage ? 'zoom-in' : 'default',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              {displayImage ? (
                <img
                  src={displayImage}
                  alt={card.name}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                <span style={{ color: 'var(--ivory-dim)', fontSize: 13 }}>Sin imagen renderizada</span>
              )}
            </div>
          </div>

          {/* Filmstrip & QC */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              paddingTop: 14,
              borderTop: '1px solid var(--piano-line)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {generations
                .filter((g) => g.imagePath)
                .map((gen, idx) => {
                  const realIndex = generations.findIndex((x) => x.id === gen.id);
                  const isActive = realIndex === selectedGenIndex;
                  return (
                    <div key={gen.id} style={{ position: 'relative' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGenIndex(realIndex);
                          setActiveImageTab('RENDER');
                          if (onSelectGeneration && !gen.isSelected) {
                            onSelectGeneration(card.id, gen.id);
                          }
                        }}
                        style={{
                          width: 44,
                          height: 60,
                          borderRadius: 4,
                          overflow: 'hidden',
                          padding: 0,
                          border: isActive ? '2px solid var(--accent)' : '1px solid var(--piano-line-strong)',
                          cursor: 'pointer',
                          background: 'var(--piano-2)',
                        }}
                        title={`Variante #${idx + 1}`}
                      >
                        <img
                          src={gen.imagePath!}
                          alt={`v${idx + 1}`}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      </button>
                      {onDeleteGeneration && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteRenderGenId(gen.id);
                          }}
                          title="Eliminar esta variante"
                          style={{
                            position: 'absolute',
                            top: -6,
                            right: -6,
                            width: 18,
                            height: 18,
                            borderRadius: '50%',
                            border: 'none',
                            background: 'var(--danger)',
                            color: '#fff',
                            display: 'grid',
                            placeItems: 'center',
                            cursor: 'pointer',
                            padding: 0,
                          }}
                        >
                          <X size={10} />
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {renderedImageUrl && onRejectCard && (
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={qcActionLoading}
                  className="btn btn-secondary btn-sm"
                >
                  <RotateCcw size={13} />
                  <span>Re-render</span>
                </button>
              )}
              {renderedImageUrl && onApproveCard && (
                <button
                  type="button"
                  onClick={handleApprove}
                  disabled={qcActionLoading || card.status === 'APPROVED'}
                  className="btn btn-ivory btn-sm"
                >
                  <Check size={14} />
                  <span>{card.status === 'APPROVED' ? 'Aprobada' : 'Aprobar'}</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right: Marfil Antiguo Editorial Workbench */}
        <section className="inspector-workbench">
          <header
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: 12,
              borderBottom: '1px solid rgba(20, 19, 17, 0.16)',
              paddingBottom: 14,
            }}
          >
            <div>
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 'clamp(26px, 3vw, 34px)',
                  fontWeight: 700,
                  lineHeight: 1.05,
                  color: 'var(--ink-on-ivory)',
                }}
              >
                {card.name}
              </h2>
              <div style={{ fontSize: 12.5, color: 'var(--ink-on-ivory-muted)', marginTop: 4 }}>
                {card.typeLine}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              style={{
                width: 34,
                height: 34,
                borderRadius: 6,
                border: '1px solid rgba(20, 19, 17, 0.22)',
                background: 'transparent',
                color: 'var(--ink-on-ivory)',
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
              }}
              aria-label="Cerrar"
            >
              <X size={16} />
            </button>
          </header>

          {/* Custom Directive */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label style={{ fontSize: 12.5, fontWeight: 600 }}>Indicación personalizada para Gemini</label>
              {onSaveDirective && (
                <button
                  type="button"
                  onClick={handleSaveDirective}
                  disabled={savingDirective}
                  className="btn btn-ivory-outline btn-sm"
                >
                  <Save size={12} />
                  <span>{isSavedDirective ? 'Guardada' : savingDirective ? 'Guardando...' : 'Guardar'}</span>
                </button>
              )}
            </div>
            <textarea
              rows={2}
              value={customDirective}
              onChange={(e) => setCustomDirective(e.target.value)}
              placeholder="Ej. Vestido negro elegante, frascos verdes flotando, expresión confiada..."
              className="textarea-ivory"
              style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
            />
          </div>

          {/* Danbooru Prompt */}
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <label style={{ fontSize: 12.5, fontWeight: 600 }}>Prompt Danbooru</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {editablePrompt && (
                  <button type="button" onClick={handleCopyPrompt} className="btn btn-ivory-outline btn-sm">
                    {copied ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copied ? 'Copiado' : 'Copiar'}</span>
                  </button>
                )}
                {generations.length > 0 && onClearCardPrompts && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePrompt(true)}
                    className="btn btn-ivory-outline btn-sm"
                    style={{ color: 'var(--danger)', borderColor: 'rgba(184, 56, 71, 0.35)' }}
                  >
                    <Trash2 size={12} />
                    <span>Borrar</span>
                  </button>
                )}
                {onSavePrompt && (
                  <button
                    type="button"
                    onClick={handleSavePrompt}
                    disabled={savingPrompt || !editablePrompt.trim()}
                    className="btn btn-piano btn-sm"
                  >
                    <Save size={12} />
                    <span>{isSavedPrompt ? 'Guardado' : savingPrompt ? 'Guardando...' : 'Guardar'}</span>
                  </button>
                )}
              </div>
            </div>
            <textarea
              rows={7}
              value={editablePrompt}
              onChange={(e) => setEditablePrompt(e.target.value)}
              placeholder="Tags Danbooru para renderizar en Forge SD..."
              className="textarea-ivory"
              style={{ fontFamily: 'var(--font-mono)', fontSize: 12, lineHeight: 1.55 }}
            />
          </div>

          {/* Metadata Strip */}
          {activeGen && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
                gap: 10,
                padding: 12,
                borderRadius: 6,
                background: 'rgba(20, 19, 17, 0.06)',
              }}
            >
              <div>
                <small style={{ display: 'block', fontSize: 11, color: 'var(--ink-on-ivory-muted)' }}>
                  Seed Forge
                </small>
                <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                  {activeGen.seed ?? '-1'}
                </strong>
              </div>
              <div>
                <small style={{ display: 'block', fontSize: 11, color: 'var(--ink-on-ivory-muted)' }}>
                  Estado
                </small>
                <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                  {card.status}
                </strong>
              </div>
              <div>
                <small style={{ display: 'block', fontSize: 11, color: 'var(--ink-on-ivory-muted)' }}>
                  Variantes
                </small>
                <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                  {generations.filter((g) => g.imagePath).length}
                </strong>
              </div>
            </div>
          )}

          {/* Footer Primary Actions */}
          <div
            style={{
              marginTop: 'auto',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              paddingTop: 14,
              borderTop: '1px solid rgba(20, 19, 17, 0.14)',
            }}
          >
            <button
              type="button"
              onClick={handleTriggerSingle}
              disabled={generating || renderingSingle}
              className="btn btn-piano"
            >
              <Zap size={14} />
              <span>{generating ? 'Generando...' : 'Regenerar Prompt'}</span>
            </button>
            {onRenderSingleCard && (
              <button
                type="button"
                onClick={handleRenderSingle}
                disabled={renderingSingle || generating || !editablePrompt.trim()}
                className="btn btn-accent"
                style={{ flex: '1 1 180px' }}
              >
                <Sparkles size={14} />
                <span>{renderingSingle ? 'Renderizando...' : 'Guardar y Renderizar'}</span>
              </button>
            )}
          </div>
        </section>
      </div>

      <ConfirmModal
        isOpen={!!confirmDeleteRenderGenId}
        title="Eliminar variante"
        message={`¿Seguro que deseas eliminar este render de "${card.name}"?`}
        confirmLabel="Eliminar render"
        variant="danger"
        onConfirm={async () => {
          if (onDeleteGeneration && confirmDeleteRenderGenId) {
            await onDeleteGeneration(confirmDeleteRenderGenId);
          }
          setConfirmDeleteRenderGenId(null);
        }}
        onCancel={() => setConfirmDeleteRenderGenId(null)}
      />

      <ConfirmModal
        isOpen={confirmDeletePrompt}
        title="Borrar prompt"
        message={`¿Seguro que deseas borrar el prompt de "${card.name}" y devolverla a estado Pendiente?`}
        confirmLabel="Borrar prompt"
        variant="danger"
        onConfirm={async () => {
          if (onClearCardPrompts) {
            await onClearCardPrompts(card.id);
          }
          setConfirmDeletePrompt(false);
        }}
        onCancel={() => setConfirmDeletePrompt(false)}
      />

      <ImageLightboxModal
        isOpen={isLightboxOpen}
        imageUrl={displayImage || null}
        cardName={card.name}
        onClose={() => setIsLightboxOpen(false)}
      />
    </div>
  );
};
