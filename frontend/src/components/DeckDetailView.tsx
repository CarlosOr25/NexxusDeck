import React, { useState, useEffect, useRef } from 'react';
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
  RefreshCw,
  FileImage,
  Download,
  Settings2,
  ChevronLeft,
  Maximize2,
  X,
} from 'lucide-react';
import { Deck, Card, CardStatus, CardType } from '../types';
import { PngMetadataModal } from './PngMetadataModal';
import { ImageLightboxModal } from './ImageLightboxModal';
import { ParsedSDMetadata } from '../utils/pngMetadata';

interface DeckDetailViewProps {
  deck: Deck;
  onBack: () => void;
  onRefreshDeck: () => Promise<void>;
  onGeneratePrompts: (cardIds?: string[]) => Promise<void>;
  onRenderCards: (cardIds?: string[]) => Promise<void>;
  onOpenCardDetail: (card: Card) => void;
  onSyncScryfall?: () => Promise<void>;
  onApproveCard?: (cardId: string) => Promise<void>;
  onRejectCard?: (cardId: string) => Promise<void>;
  onCancelCard?: (cardId: string) => Promise<void>;
  onExportDeck?: () => Promise<void>;
  onUpdateConfig?: (data: any) => Promise<void>;
}

export const DeckDetailView: React.FC<DeckDetailViewProps> = ({
  deck,
  onBack,
  onRefreshDeck,
  onGeneratePrompts,
  onRenderCards,
  onOpenCardDetail,
  onSyncScryfall,
  onApproveCard,
  onRejectCard,
  onCancelCard,
  onExportDeck,
  onUpdateConfig,
}) => {
  const [selectedCardIds, setSelectedCardIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<
    'ALL' | 'CREATURE' | 'BASIC_LAND' | 'SPELL' | 'DFC_TOKEN' | 'PENDING' | 'PROMPTED' | 'GENERATED' | 'APPROVED'
  >('ALL');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [processingCardIds, setProcessingCardIds] = useState<Set<string>>(new Set());
  const [renderingCardIds, setRenderingCardIds] = useState<Set<string>>(new Set());
  const [isSyncing, setIsSyncing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isPngModalOpen, setIsPngModalOpen] = useState(false);
  const [showConfigDrawer, setShowConfigDrawer] = useState(false);

  // Deck Config State
  const forgeConfig = deck.forgeConfig ?? {};
  const [imagesPerCard, setImagesPerCard] = useState(forgeConfig.imagesPerCard ?? 1);
  const [steps, setSteps] = useState(forgeConfig.steps ?? 28);
  const [cfgScale, setCfgScale] = useState(forgeConfig.cfg_scale ?? 6.0);
  const [samplerName, setSamplerName] = useState(forgeConfig.sampler_name ?? 'Euler a');
  const [negativePrompt, setNegativePrompt] = useState(forgeConfig.negative_prompt ?? 'worst quality, low quality, bad anatomy, text, watermark, signature');
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);

  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Auto-polling: mientras haya procesamiento activo, refresca el mazo cada 3s
  useEffect(() => {
    const isBusy = isProcessing || isRendering;
    if (isBusy) {
      pollIntervalRef.current = setInterval(() => {
        onRefreshDeck();
      }, 3000);
    } else {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    }
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    };
  }, [isProcessing, isRendering]);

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
    if (activeFilter === 'GENERATED') return card.status === 'GENERATED';
    if (activeFilter === 'APPROVED') return card.status === 'APPROVED';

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
    const targetIds =
      specificIds && specificIds.length > 0
        ? specificIds
        : selectedCardIds.size > 0
          ? Array.from(selectedCardIds)
          : undefined;

    const activeTargets = targetIds
      ? targetIds
      : cards.filter((c) => c.status === 'PENDING').map((c) => c.id);

    setProcessingCardIds(new Set(activeTargets));
    setIsProcessing(true);
    try {
      await onGeneratePrompts(targetIds);
      await onRefreshDeck();
      setSelectedCardIds(new Set());
    } finally {
      setIsProcessing(false);
      setProcessingCardIds(new Set());
    }
  };

  // Trigger Forge SD Render for all or selected
  const handleTriggerRender = async (specificIds?: string[]) => {
    const targetIds =
      specificIds && specificIds.length > 0
        ? specificIds
        : selectedCardIds.size > 0
          ? Array.from(selectedCardIds)
          : undefined;

    const activeTargets = targetIds
      ? targetIds
      : cards
          .filter((c) => c.status === 'VLM_PROMPTED' || c.status === 'PENDING' || c.status === 'REJECTED')
          .map((c) => c.id);

    setRenderingCardIds(new Set(activeTargets));
    setIsRendering(true);
    try {
      await onRenderCards(targetIds);
      await onRefreshDeck();
      setSelectedCardIds(new Set());
    } finally {
      setIsRendering(false);
      setRenderingCardIds(new Set());
    }
  };

  // Cancel processing for a single card
  const handleCancelSingle = async (cardId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setProcessingCardIds((prev) => {
      const next = new Set(prev);
      next.delete(cardId);
      return next;
    });
    setRenderingCardIds((prev) => {
      const next = new Set(prev);
      next.delete(cardId);
      return next;
    });
    if (onCancelCard) await onCancelCard(cardId);
  };

  // Sync Scryfall missing art
  const handleSyncScryfall = async () => {
    if (!onSyncScryfall) return;
    setIsSyncing(true);
    try {
      await onSyncScryfall();
      await onRefreshDeck();
    } finally {
      setIsSyncing(false);
    }
  };

  // Export Deck
  const handleExport = async () => {
    if (!onExportDeck) return;
    setIsExporting(true);
    try {
      await onExportDeck();
      await onRefreshDeck();
    } finally {
      setIsExporting(false);
    }
  };

  // Apply PNG metadata
  const handleApplyPngMetadata = async (data: ParsedSDMetadata) => {
    if (data.steps) setSteps(data.steps);
    if (data.cfgScale) setCfgScale(data.cfgScale);
    if (data.sampler) setSamplerName(data.sampler);
    if (data.negativePrompt) setNegativePrompt(data.negativePrompt);

    if (onUpdateConfig) {
      const updatedForgeConfig = {
        ...forgeConfig,
        steps: data.steps ?? steps,
        cfg_scale: data.cfgScale ?? cfgScale,
        sampler_name: data.sampler ?? samplerName,
        scheduler: data.scheduler ?? forgeConfig.scheduler ?? 'Automatic',
        width: data.width ?? forgeConfig.width ?? 896,
        height: data.height ?? forgeConfig.height ?? 1152,
        negative_prompt: data.negativePrompt || negativePrompt,
        checkpoint: data.model || forgeConfig.checkpoint,
        imagesPerCard,
        hiresFix: data.hiresFix ?? forgeConfig.hiresFix,
        adetailerTabs: data.adetailerTabs && data.adetailerTabs.length > 0 ? data.adetailerTabs : forgeConfig.adetailerTabs,
        adetailer_face: data.adetailerFace ?? forgeConfig.adetailer_face,
        adetailer_hand: data.adetailerHand ?? forgeConfig.adetailer_hand,
      };
      await onUpdateConfig({
        forgeConfig: updatedForgeConfig,
      });
      await onRefreshDeck();
    }
  };

  // Save Config
  const handleSaveConfig = async () => {
    if (onUpdateConfig) {
      await onUpdateConfig({
        forgeConfig: {
          ...forgeConfig,
          steps,
          cfg_scale: cfgScale,
          sampler_name: samplerName,
          negative_prompt: negativePrompt,
          imagesPerCard,
        },
      });
      setShowConfigDrawer(false);
      await onRefreshDeck();
    }
  };

  // Stats
  const totalCount = cards.length;
  const pendingCount = cards.filter((c) => c.status === 'PENDING').length;
  const promptedCount = cards.filter((c) => c.status === 'VLM_PROMPTED').length;
  const generatedCount = cards.filter((c) => c.status === 'GENERATED').length;
  const approvedCount = cards.filter((c) => c.status === 'APPROVED').length;
  const missingArtCount = cards.filter((c) => !c.artCropUrl).length;

  return (
    <div style={{ maxWidth: 1440, margin: '0 auto', padding: '24px' }}>
      {/* Top Navigation & Actions */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <button
          onClick={onBack}
          className="btn btn-secondary btn-sm"
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <ChevronLeft size={16} />
          <span>Volver a Mis Mazos</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* Sync Scryfall button if any missing */}
          {missingArtCount > 0 && (
            <button
              onClick={handleSyncScryfall}
              disabled={isSyncing}
              className="btn btn-sm"
              style={{
                background: 'rgba(245, 158, 11, 0.15)',
                border: '1px solid rgba(245, 158, 11, 0.4)',
                color: '#fcd34d',
              }}
              title="Buscar arte faltante en Scryfall"
            >
              <RefreshCw size={14} className={isSyncing ? 'spin' : ''} />
              <span>{isSyncing ? 'Sincronizando...' : `Completar Scryfall (${missingArtCount})`}</span>
            </button>
          )}

          {/* Import PNG Info button */}
          <button
            onClick={() => setIsPngModalOpen(true)}
            className="btn btn-secondary btn-sm"
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <FileImage size={14} color="var(--accent-cyan)" />
            <span>Cargar Preset PNG</span>
          </button>

          {/* Settings Drawer Button */}
          <button
            onClick={() => setShowConfigDrawer(!showConfigDrawer)}
            className="btn btn-secondary btn-sm"
            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <Settings2 size={14} />
            <span>Ajustes ({imagesPerCard} img/carta)</span>
          </button>

          {/* Export button */}
          <button
            onClick={handleExport}
            disabled={isExporting || (generatedCount === 0 && approvedCount === 0)}
            className="btn btn-primary btn-sm"
            style={{
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
              border: 'none',
              fontWeight: 700,
              padding: '8px 16px',
            }}
          >
            <Download size={14} />
            <span>{isExporting ? 'Exportando...' : '3. Exportar para Proxyshop'}</span>
          </button>
        </div>
      </div>

      {/* Settings Panel (Collapsible) */}
      {showConfigDrawer && (
        <div className="glass-panel" style={{ padding: 20, marginBottom: 24, border: '1px solid var(--accent-cyan)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Settings2 size={18} color="var(--accent-cyan)" />
              <span>Configuración de Forge SD para este Mazo</span>
            </h3>
            <button onClick={() => setShowConfigDrawer(false)} style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer' }}>
              <X size={18} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                Variantes por Carta
              </label>
              <select
                value={imagesPerCard}
                onChange={(e) => setImagesPerCard(parseInt(e.target.value, 10))}
                style={{ width: '100%', padding: '8px 10px', background: 'var(--bg-app)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)', color: '#fff' }}
              >
                <option value={1}>1 imagen (Rápido)</option>
                <option value={2}>2 variantes / carta</option>
                <option value={3}>3 variantes / carta</option>
                <option value={4}>4 variantes / carta</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                Steps ({steps})
              </label>
              <input
                type="number"
                min={15}
                max={60}
                value={steps}
                onChange={(e) => setSteps(parseInt(e.target.value, 10))}
                style={{ width: '100%', padding: '8px 10px', background: 'var(--bg-app)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                CFG Scale ({cfgScale})
              </label>
              <input
                type="number"
                step="0.5"
                min={1}
                max={15}
                value={cfgScale}
                onChange={(e) => setCfgScale(parseFloat(e.target.value))}
                style={{ width: '100%', padding: '8px 10px', background: 'var(--bg-app)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                Sampler
              </label>
              <input
                type="text"
                value={samplerName}
                onChange={(e) => setSamplerName(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', background: 'var(--bg-app)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
              />
            </div>
            <div style={{ gridColumn: 'span 4' }}>
              <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                Negative Prompt
              </label>
              <input
                type="text"
                value={negativePrompt}
                onChange={(e) => setNegativePrompt(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', background: 'var(--bg-app)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
            <button onClick={handleSaveConfig} className="btn btn-primary btn-sm">
              Guardar Cambios
            </button>
          </div>
        </div>
      )}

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
                onClick={() => handleTriggerPrompts(selectedCardIds.size > 0 ? Array.from(selectedCardIds) : undefined)}
                disabled={isProcessing || isRendering || (selectedCardIds.size === 0 && pendingCount === 0)}
                className="btn btn-primary"
                style={{ padding: '12px 20px' }}
              >
                <Zap size={18} />
                <span>
                  {isProcessing
                    ? 'Procesando Gemini...'
                    : selectedCardIds.size > 0
                      ? `1. Generar Prompts (${selectedCardIds.size} seleccionadas)`
                      : `1. Generar Prompts (${pendingCount} pendientes)`}
                </span>
              </button>

              <button
                onClick={() => handleTriggerRender(selectedCardIds.size > 0 ? Array.from(selectedCardIds) : undefined)}
                disabled={isRendering || isProcessing}
                className="btn btn-cyan"
                style={{ padding: '12px 20px' }}
              >
                <Sparkles size={18} />
                <span>
                  {isRendering
                    ? 'Renderizando en GPU Forge...'
                    : selectedCardIds.size > 0
                      ? `2. Renderizar (${selectedCardIds.size} seleccionadas)`
                      : `2. Renderizar Mazo en Forge`}
                </span>
              </button>
            </div>

            {/* Quick Stats Chips */}
            <div style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.76rem', padding: '3px 8px', background: 'rgba(255,255,255,0.06)', borderRadius: 4 }}>
                Total: <b>{totalCount}</b>
              </span>
              <span style={{ fontSize: '0.76rem', padding: '3px 8px', background: 'rgba(245,158,11,0.12)', color: '#fcd34d', borderRadius: 4 }}>
                Pendientes: <b>{pendingCount}</b>
              </span>
              <span style={{ fontSize: '0.76rem', padding: '3px 8px', background: 'rgba(139,92,246,0.15)', color: '#c4b5fd', borderRadius: 4 }}>
                Con Prompt: <b>{promptedCount}</b>
              </span>
              <span style={{ fontSize: '0.76rem', padding: '3px 8px', background: 'rgba(6,182,212,0.12)', color: '#67e8f9', borderRadius: 4 }}>
                Renderizadas: <b>{generatedCount}</b>
              </span>
              <span style={{ fontSize: '0.76rem', padding: '3px 8px', background: 'rgba(16,185,129,0.15)', color: '#6ee7b7', borderRadius: 4 }}>
                Aprobadas: <b>{approvedCount}</b>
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
              placeholder="Buscar por carta o tipo..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px 8px 36px',
                background: 'var(--bg-app)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.84rem',
                color: 'var(--text-main)',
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
            { key: 'PROMPTED', label: 'Con Prompt' },
            { key: 'GENERATED', label: 'Renderizadas' },
            { key: 'APPROVED', label: 'Aprobadas' },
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
          const generations = card.generations ?? [];
          const selectedGen = generations.find((g) => g.isSelected) ?? (generations.length > 0 ? generations[generations.length - 1] : null);

          const hasRenderedImage = selectedGen?.imagePath;
          const displayImageUrl = hasRenderedImage
            ? selectedGen.imagePath
            : card.artCropUrl;

          const isCardPrompting = isProcessing && processingCardIds.has(card.id) && card.status === 'PENDING';
          const isCardRendering = card.status === 'GENERATING' || (isRendering && renderingCardIds.has(card.id) && card.status !== 'GENERATED' && card.status !== 'APPROVED');

          const processingClass =
            isCardPrompting ? 'is-vlm-processing' :
            isCardRendering ? 'is-forge-processing' : '';

          return (
            <div
              key={card.id}
              onClick={() => onOpenCardDetail(card)}
              className={`card-tile ${isSelected ? 'is-selected' : ''} ${processingClass}`}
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
                      filter: isCardRendering || isCardPrompting
                        ? 'brightness(0.4) blur(1px)'
                        : 'none',
                    }}
                  />
                ) : (
                  <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-dim)', fontSize: '0.8rem' }}>
                    Sin imagen
                  </div>
                )}

                {/* Overlay: Generando Prompt */}
                {isCardPrompting && (
                  <div className="processing-overlay" style={{ color: '#fcd34d', background: 'rgba(0,0,0,0.55)' }}>
                    <div className="processing-spinner" style={{ color: '#fcd34d' }} />
                    <span className="processing-label" style={{ background: 'rgba(245, 158, 11, 0.2)', border: '1px solid rgba(245, 158, 11, 0.5)', color: '#fcd34d' }}>
                      ✨ Gemini AI
                    </span>
                    {onCancelCard && (
                      <button
                        type="button"
                        onClick={(e) => handleCancelSingle(card.id, e)}
                        title="Cancelar procesamiento"
                        style={{
                          position: 'absolute',
                          top: 6,
                          right: 6,
                          background: 'rgba(239,68,68,0.85)',
                          border: 'none',
                          borderRadius: 'var(--radius-sm)',
                          color: '#fff',
                          cursor: 'pointer',
                          padding: '3px 6px',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 3,
                          zIndex: 10,
                        }}
                      >
                        <X size={12} /> Cancelar
                      </button>
                    )}
                    <div className="processing-shimmer-bar" style={{ color: '#f59e0b' }} />
                  </div>
                )}

                {/* Overlay: Renderizando en Forge */}
                {isCardRendering && (
                  <div className="processing-overlay" style={{ color: '#f472b6', background: 'rgba(0,0,0,0.55)' }}>
                    <div className="processing-spinner" style={{ color: '#f472b6' }} />
                    <span className="processing-label" style={{ background: 'rgba(236, 72, 153, 0.2)', border: '1px solid rgba(236, 72, 153, 0.5)', color: '#f472b6' }}>
                      🎨 Forge SD
                    </span>
                    {onCancelCard && (
                      <button
                        type="button"
                        onClick={(e) => handleCancelSingle(card.id, e)}
                        title="Cancelar renderizado"
                        style={{
                          position: 'absolute',
                          top: 6,
                          right: 6,
                          background: 'rgba(239,68,68,0.85)',
                          border: 'none',
                          borderRadius: 'var(--radius-sm)',
                          color: '#fff',
                          cursor: 'pointer',
                          padding: '3px 6px',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 3,
                          zIndex: 10,
                        }}
                      >
                        <X size={12} /> Cancelar
                      </button>
                    )}
                    <div className="processing-shimmer-bar" style={{ color: '#ec4899' }} />
                  </div>
                )}


                {/* Variants Badge */}
                {generations.length > 1 && (
                  <div style={{
                    position: 'absolute',
                    bottom: 6,
                    right: 8,
                    background: 'rgba(6, 182, 212, 0.85)',
                    backdropFilter: 'blur(4px)',
                    color: '#fff',
                    padding: '2px 6px',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                  }}>
                    {generations.length} Variantes
                  </div>
                )}

                {/* Approved Badge */}
                {card.status === 'APPROVED' && (
                  <div style={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    background: 'rgba(16, 185, 129, 0.9)',
                    backdropFilter: 'blur(4px)',
                    color: '#fff',
                    padding: '2px 8px',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}>
                    <CheckCircle2 size={12} />
                    <span>Aprobada</span>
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

                {/* Quick Zoom Button */}
                {displayImageUrl && (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      setLightboxImage({
                        url: displayImageUrl,
                        name: card.name,
                      });
                    }}
                    title="Ver en pantalla completa con zoom"
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: card.status === 'APPROVED' ? 84 : 38,
                      width: 26,
                      height: 26,
                      borderRadius: 'var(--radius-sm)',
                      background: 'rgba(0,0,0,0.7)',
                      backdropFilter: 'blur(4px)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#67e8f9',
                      border: '1px solid rgba(255,255,255,0.2)',
                      cursor: 'pointer',
                      zIndex: 2,
                    }}
                  >
                    <Maximize2 size={13} />
                  </div>
                )}

                {/* Order Index Pill (if not approved badge occupying top right) */}
                {card.status !== 'APPROVED' && (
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
                )}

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
                  <h4 style={{
                    fontSize: '0.94rem',
                    fontWeight: 700,
                    color: 'var(--text-main)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    margin: 0,
                  }}>
                    {card.name}
                  </h4>
                  <p style={{ fontSize: '0.74rem', color: 'var(--text-dim)', margin: '2px 0 6px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {card.typeLine}
                  </p>

                  {/* Danbooru Prompt snippet */}
                  <div style={{
                    fontSize: '0.74rem',
                    color: selectedGen ? '#c4b5fd' : 'var(--text-dim)',
                    background: 'rgba(0,0,0,0.2)',
                    padding: '6px 8px',
                    borderRadius: 'var(--radius-sm)',
                    fontFamily: 'var(--font-mono)',
                    lineHeight: 1.3,
                    maxHeight: 48,
                    overflow: 'hidden',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                  }}>
                    {selectedGen ? selectedGen.danbooruPrompt : 'Sin prompt Danbooru'}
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

                  <div style={{ display: 'flex', gap: 4 }}>
                    {/* QC Quick Actions if generated */}
                    {(card.status === 'GENERATED' || card.status === 'APPROVED') && (
                      <>
                        {onApproveCard && card.status !== 'APPROVED' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onApproveCard(card.id);
                            }}
                            title="Aprobar imagen"
                            className="btn btn-sm"
                            style={{ padding: '4px 6px', background: 'rgba(16, 185, 129, 0.15)', color: '#6ee7b7', border: '1px solid rgba(16, 185, 129, 0.3)' }}
                          >
                            <CheckCircle2 size={12} />
                          </button>
                        )}
                        {onRejectCard && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRejectCard(card.id);
                            }}
                            title="Rechazar y re-renderizar"
                            className="btn btn-danger btn-sm"
                            style={{ padding: '4px 6px' }}
                          >
                            <RotateCcw size={12} />
                          </button>
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTriggerPrompts([card.id]);
                      }}
                      title="Generar prompt con Gemini"
                      className="btn btn-secondary btn-sm"
                      style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                    >
                      <Zap size={12} color="var(--accent-primary)" />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTriggerRender([card.id]);
                      }}
                      title="Renderizar arte en Forge SD"
                      className="btn btn-cyan btn-sm"
                      style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                    >
                      <Sparkles size={12} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Floating Batch Action Bar */}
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
            <button
              onClick={() => handleTriggerPrompts(Array.from(selectedCardIds))}
              disabled={isProcessing || isRendering}
              className="btn btn-primary btn-sm"
              style={{ padding: '8px 16px' }}
            >
              <Zap size={15} />
              <span>{isProcessing ? 'Gemini...' : `Generar Prompts (${selectedCardIds.size})`}</span>
            </button>

            <button
              onClick={() => handleTriggerRender(Array.from(selectedCardIds))}
              disabled={isRendering || isProcessing}
              className="btn btn-cyan btn-sm"
              style={{ padding: '8px 16px' }}
            >
              <Sparkles size={15} />
              <span>{isRendering ? 'Renderizando...' : `Renderizar en Forge (${selectedCardIds.size})`}</span>
            </button>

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

      {/* PNG Metadata Extractor Modal */}
      <PngMetadataModal
        isOpen={isPngModalOpen}
        onClose={() => setIsPngModalOpen(false)}
        onApplyConfig={handleApplyPngMetadata}
      />

      {/* Fullscreen Zoom Lightbox Modal */}
      <ImageLightboxModal
        isOpen={!!lightboxImage}
        imageUrl={lightboxImage?.url || null}
        cardName={lightboxImage?.name || ''}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
};
