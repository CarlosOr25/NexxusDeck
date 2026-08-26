import React, { useState } from 'react';
import {
  Sparkles,
  Zap,
  CheckSquare,
  Square,
  Search,
  Filter,
  Layers,
  CheckCircle2,
  Clock,
  ExternalLink,
  ChevronRight,
  Eye,
  SlidersHorizontal,
  Package,
  Play,
  RotateCcw,
} from 'lucide-react';
import { Deck, Card, CardStatus, CardType } from '../types';

interface DeckDetailViewProps {
  deck: Deck;
  onBack: () => void;
  onRefreshDeck: () => Promise<void>;
  onGeneratePrompts: (cardIds?: string[]) => Promise<void>;
  onRenderCards: (cardIds?: string[]) => Promise<void>;
  onOpenCardDetail: (card: Card) => void;
}

export const DeckDetailView: React.FC<DeckDetailViewProps> = ({
  deck,
  onBack,
  onRefreshDeck,
  onGeneratePrompts,
  onRenderCards,
  onOpenCardDetail,
}) => {
  const [selectedCardIds, setSelectedCardIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'CREATURE' | 'BASIC_LAND' | 'SPELL' | 'DFC_TOKEN' | 'PENDING' | 'PROMPTED' | 'GENERATED'>('ALL');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);

  const cards = deck.cards ?? [];

  // Filtered Cards
  const filteredCards = cards.filter((card) => {
    // Search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = card.name.toLowerCase().includes(q);
      const matchType = card.typeLine.toLowerCase().includes(q);
      if (!matchName && !matchType) return false;
    }

    // Filter Chips
    if (activeFilter === 'CREATURE') return card.cardType === 'CREATURE';
    if (activeFilter === 'BASIC_LAND') return card.cardType === 'BASIC_LAND';
    if (activeFilter === 'SPELL') return card.cardType === 'SPELL' || card.cardType === 'ARTIFACT' || card.cardType === 'ENCHANTMENT';
    if (activeFilter === 'DFC_TOKEN') return card.isDfc || card.isToken;
    if (activeFilter === 'PENDING') return card.status === 'PENDING';
    if (activeFilter === 'PROMPTED') return card.status === 'VLM_PROMPTED';
    if (activeFilter === 'GENERATED') return card.status === 'GENERATED' || card.status === 'APPROVED';

    return true;
  });

  // Selection handlers
  const toggleSelectCard = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(selectedCardIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedCardIds(next);
  };

  const handleSelectAll = () => {
    if (selectedCardIds.size === filteredCards.length) {
      setSelectedCardIds(new Set());
    } else {
      setSelectedCardIds(new Set(filteredCards.map((c) => c.id)));
    }
  };

  const handleClearSelection = () => {
    setSelectedCardIds(new Set());
  };

  // Trigger prompt generation for all or selected
  const handleTriggerPrompts = async (specificIds?: string[]) => {
    setIsProcessing(true);
    try {
      await onGeneratePrompts(specificIds);
      await onRefreshDeck();
      setSelectedCardIds(new Set());
    } catch (err: unknown) {
      alert((err as Error).message || 'Error durante la generación de prompts');
    } finally {
      setIsProcessing(false);
    }
  };

  // Trigger Forge SD Render for all or selected
  const handleTriggerRender = async (specificIds?: string[]) => {
    setIsRendering(true);
    try {
      await onRenderCards(specificIds);
      await onRefreshDeck();
      setSelectedCardIds(new Set());
    } catch (err: unknown) {
      alert((err as Error).message || 'Error durante el renderizado en Forge');
    } finally {
      setIsRendering(false);
    }
  };

  // Stats
  const totalCount = cards.length;
  const pendingCount = cards.filter((c) => c.status === 'PENDING').length;
  const promptedCount = cards.filter((c) => c.status === 'VLM_PROMPTED').length;
  const generatedCount = cards.filter((c) => c.status === 'GENERATED' || c.status === 'APPROVED').length;

  return (
    <div style={{ maxWidth: 1440, margin: '0 auto', padding: '24px' }}>
      {/* Top Banner / Hero */}
      <div className="glass-panel" style={{ padding: 24, marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <span className={`status-pill status-${deck.status}`}>
                {deck.status.replace('_', ' ')}
              </span>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>
                {deck.vlmModel.replace('_', ' ')}
              </span>
            </div>
            <h1 style={{ fontSize: '1.85rem', fontWeight: 800, letterSpacing: '-0.02em', marginBottom: 8 }}>
              {deck.name}
            </h1>
            <div style={{ maxWidth: 850 }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--accent-primary)', letterSpacing: '0.05em' }}>
                Prompt Maestro (System Instructions):
              </span>
              <p style={{
                fontSize: '0.84rem',
                color: 'var(--text-muted)',
                lineHeight: 1.5,
                background: 'rgba(0,0,0,0.25)',
                padding: '8px 12px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-subtle)',
                marginTop: 4,
                fontFamily: 'var(--font-mono)',
              }}>
                {deck.vlmMasterPrompt}
              </p>
            </div>
          </div>

          {/* Master Actions */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-end' }}>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => handleTriggerPrompts()}
                disabled={isProcessing || isRendering || pendingCount === 0}
                className="btn btn-primary"
                style={{ padding: '12px 20px' }}
              >
                <Zap size={18} />
                <span>{isProcessing ? 'Procesando Gemini...' : `1. Generar Prompts (${pendingCount})`}</span>
              </button>

              <button
                onClick={() => handleTriggerRender()}
                disabled={isRendering || isProcessing}
                className="btn btn-cyan"
                style={{ padding: '12px 20px' }}
              >
                <Sparkles size={18} />
                <span>{isRendering ? 'Renderizando en GPU Forge...' : `2. Renderizar Mazo en Forge`}</span>
              </button>
            </div>

            {/* Quick Stats Chips */}
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <span style={{ fontSize: '0.76rem', padding: '3px 8px', background: 'rgba(255,255,255,0.06)', borderRadius: 4 }}>
                Total: <b>{totalCount}</b>
              </span>
              <span style={{ fontSize: '0.76rem', padding: '3px 8px', background: 'rgba(245,158,11,0.12)', color: '#fcd34d', borderRadius: 4 }}>
                Pendientes: <b>{pendingCount}</b>
              </span>
              <span style={{ fontSize: '0.76rem', padding: '3px 8px', background: 'rgba(139,92,246,0.15)', color: '#c4b5fd', borderRadius: 4 }}>
                Con Prompt: <b>{promptedCount}</b>
              </span>
              <span style={{ fontSize: '0.76rem', padding: '3px 8px', background: 'rgba(16,185,129,0.12)', color: '#6ee7b7', borderRadius: 4 }}>
                Renderizadas: <b>{generatedCount}</b>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Filter & Toolbar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        marginBottom: 20,
      }}>
        {/* Search & Select All */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 320 }}>
          <button
            onClick={handleSelectAll}
            className="btn btn-secondary btn-sm"
            style={{ padding: '8px 12px' }}
          >
            {selectedCardIds.size === filteredCards.length && filteredCards.length > 0 ? (
              <CheckSquare size={16} color="var(--accent-cyan)" />
            ) : (
              <Square size={16} />
            )}
            <span>Seleccionar Todo ({filteredCards.length})</span>
          </button>

          {/* Search box */}
          <div style={{
            position: 'relative',
            flex: 1,
            maxWidth: 360,
          }}>
            <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-dim)' }} />
            <input
              type="text"
              placeholder="Buscar carta por nombre o tipo..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px 8px 36px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.86rem',
                outline: 'none',
              }}
            />
          </div>
        </div>

        {/* Filter Chips */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {[
            { key: 'ALL', label: 'Todas' },
            { key: 'CREATURE', label: 'Criaturas' },
            { key: 'BASIC_LAND', label: 'Tierras' },
            { key: 'SPELL', label: 'Hechizos/Artefactos' },
            { key: 'DFC_TOKEN', label: 'DFC & Tokens' },
            { key: 'PENDING', label: 'Solo Pendientes' },
            { key: 'PROMPTED', label: 'Con Prompt Danbooru' },
            { key: 'GENERATED', label: 'Renderizadas en Forge' },
          ].map((f) => (
            <button
              key={f.key}
              onClick={() => setActiveFilter(f.key as any)}
              style={{
                padding: '6px 12px',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
                border: '1px solid',
                background: activeFilter === f.key ? 'var(--accent-primary)' : 'var(--bg-surface)',
                borderColor: activeFilter === f.key ? 'var(--accent-primary)' : 'var(--border-subtle)',
                color: activeFilter === f.key ? '#fff' : 'var(--text-muted)',
                transition: 'all 0.15s ease',
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Card Grid View */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
        gap: 18,
      }}>
        {filteredCards.map((card) => {
          const isSelected = selectedCardIds.has(card.id);
          const latestGen = card.generations && card.generations.length > 0
            ? card.generations[card.generations.length - 1]
            : null;

          const hasRenderedImage = latestGen?.imagePath;
          const displayImageUrl = hasRenderedImage
            ? latestGen.imagePath
            : card.artCropUrl;

          return (
            <div
              key={card.id}
              onClick={() => onOpenCardDetail(card)}
              className={`card-tile ${isSelected ? 'is-selected' : ''}`}
              style={{ cursor: 'pointer' }}
            >
              {/* Image Container */}
              <div style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '16/11',
                background: '#0a0e17',
                overflow: 'hidden',
              }}>
                {displayImageUrl ? (
                  <img
                    src={displayImageUrl}
                    alt={card.name}
                    loading="lazy"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      transition: 'transform 0.3s ease',
                    }}
                  />
                ) : (
                  <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-dim)', fontSize: '0.8rem' }}>
                    Sin imagen
                  </div>
                )}

                {/* Rendered Badge if image exists */}
                {hasRenderedImage && (
                  <div style={{
                    position: 'absolute',
                    bottom: 6,
                    right: 8,
                    background: 'rgba(16, 185, 129, 0.85)',
                    backdropFilter: 'blur(4px)',
                    color: '#fff',
                    padding: '2px 6px',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                  }}>
                    🎨 Forge Render
                  </div>
                )}

                {/* Checkbox Overlay */}
                <div
                  onClick={(e) => toggleSelectCard(card.id, e)}
                  style={{
                    position: 'absolute',
                    top: 8,
                    left: 8,
                    width: 28,
                    height: 28,
                    borderRadius: 'var(--radius-sm)',
                    background: isSelected ? 'var(--accent-cyan)' : 'rgba(0,0,0,0.65)',
                    backdropFilter: 'blur(4px)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: `1px solid ${isSelected ? 'var(--accent-cyan)' : 'rgba(255,255,255,0.3)'}`,
                    cursor: 'pointer',
                    zIndex: 2,
                  }}
                >
                  {isSelected && <CheckSquare size={16} color="#042f2e" />}
                </div>

                {/* Order Index Pill */}
                <div style={{
                  position: 'absolute',
                  top: 8,
                  right: 8,
                  padding: '2px 6px',
                  background: 'rgba(0,0,0,0.75)',
                  backdropFilter: 'blur(4px)',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  fontFamily: 'var(--font-mono)',
                  color: '#67e8f9',
                }}>
                  #{String(card.orderIndex).padStart(3, '0')}
                </div>

                {/* DFC / Token tags */}
                <div style={{ position: 'absolute', bottom: 6, left: 8, display: 'flex', gap: 4 }}>
                  {card.isDfc && (
                    <span style={{ fontSize: '0.66rem', fontWeight: 700, background: '#2563eb', color: '#fff', padding: '1px 5px', borderRadius: 3 }}>
                      DFC {card.dfcFace}
                    </span>
                  )}
                  {card.isToken && (
                    <span style={{ fontSize: '0.66rem', fontWeight: 700, background: '#9333ea', color: '#fff', padding: '1px 5px', borderRadius: 3 }}>
                      TOKEN
                    </span>
                  )}
                </div>
              </div>

              {/* Card Meta & Prompt Section */}
              <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8, flex: 1, justifyContent: 'space-between' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                    <h4 style={{
                      fontSize: '0.94rem',
                      fontWeight: 700,
                      color: 'var(--text-main)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}>
                      {card.name}
                    </h4>
                  </div>
                  <p style={{ fontSize: '0.74rem', color: 'var(--text-dim)', marginBottom: 8, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {card.typeLine}
                  </p>

                  {/* Danbooru Prompt snippet */}
                  <div style={{
                    fontSize: '0.74rem',
                    color: latestGen ? '#c4b5fd' : 'var(--text-dim)',
                    background: 'rgba(0,0,0,0.2)',
                    padding: '6px 8px',
                    borderRadius: 'var(--radius-sm)',
                    fontFamily: 'var(--font-mono)',
                    lineHeight: 1.3,
                    maxHeight: 52,
                    overflow: 'hidden',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                  }}>
                    {latestGen ? latestGen.danbooruPrompt : 'Sin prompt Danbooru'}
                  </div>
                </div>

                {/* Footer status & single card actions */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingTop: 8,
                  borderTop: '1px solid var(--border-subtle)',
                }}>
                  <span className={`status-pill status-${card.status}`} style={{ fontSize: '0.68rem', padding: '2px 8px' }}>
                    {card.status.replace('_', ' ')}
                  </span>

                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTriggerPrompts([card.id]);
                      }}
                      title="Generar prompt con Gemini"
                      className="btn btn-secondary btn-sm"
                      style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                    >
                      <Zap size={12} color="var(--accent-primary)" />
                      <span>Gemini</span>
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTriggerRender([card.id]);
                      }}
                      title="Renderizar arte en Forge SD"
                      className="btn btn-cyan btn-sm"
                      style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                    >
                      <Sparkles size={12} />
                      <span>Forge</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Floating Batch Action Bar (When 1+ cards selected) */}
      {selectedCardIds.size > 0 && (
        <div className="batch-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{
              width: 24,
              height: 24,
              borderRadius: '50%',
              background: 'var(--accent-cyan)',
              color: '#042f2e',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '0.76rem',
              fontWeight: 800,
            }}>
              {selectedCardIds.size}
            </span>
            <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-main)' }}>
              cartas seleccionadas
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {/* Generate Prompts for Selection */}
            <button
              onClick={() => handleTriggerPrompts(Array.from(selectedCardIds))}
              disabled={isProcessing || isRendering}
              className="btn btn-primary btn-sm"
              style={{ padding: '8px 16px' }}
            >
              <Zap size={15} />
              <span>{isProcessing ? 'Gemini...' : `1. Generar Prompts (${selectedCardIds.size})`}</span>
            </button>

            {/* Render in Forge for Selection */}
            <button
              onClick={() => handleTriggerRender(Array.from(selectedCardIds))}
              disabled={isRendering || isProcessing}
              className="btn btn-cyan btn-sm"
              style={{ padding: '8px 16px' }}
            >
              <Sparkles size={15} />
              <span>{isRendering ? 'Renderizando...' : `2. Renderizar en Forge (${selectedCardIds.size})`}</span>
            </button>

            {/* Clear Selection */}
            <button
              onClick={handleClearSelection}
              className="btn btn-secondary btn-sm"
              style={{ padding: '8px 12px' }}
            >
              Deseleccionar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
