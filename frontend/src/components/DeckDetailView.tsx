import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Sparkles,
  Zap,
  CheckSquare,
  Square,
  Search,
  Layers,
  Check,
  RefreshCw,
  FileImage,
  Download,
  Settings2,
  ChevronLeft,
  Maximize2,
  X,
  LayoutGrid,
  ListTree,
  AlertTriangle,
  Trash2,
  RotateCcw,
  Save,
  Clock,
  Play,
} from 'lucide-react';
import {
  Deck,
  Card,
  CardType,
  VlmModel,
  VLM_MODEL_OPTIONS,
  formatVlmModelName,
} from '../types';
import { PngMetadataModal } from './PngMetadataModal';
import { ImageLightboxModal } from './ImageLightboxModal';
import { ConfirmModal } from './ConfirmModal';
import { ParsedSDMetadata } from '../utils/pngMetadata';
import { api } from '../services/api';

interface DeckDetailViewProps {
  deck: Deck;
  onBack: () => void;
  onRefreshDeck: () => Promise<void>;
  onGeneratePrompts: (cardIds?: string[], autoRender?: boolean) => Promise<any>;
  onRenderCards: (cardIds?: string[]) => Promise<void>;
  onOpenCardDetail: (card: Card) => void;
  onSyncScryfall?: () => Promise<void>;
  onApproveCard?: (cardId: string) => Promise<void>;
  onRejectCard?: (cardId: string) => Promise<void>;
  onCancelCard?: (cardId: string) => Promise<void>;
  onCancelDeck?: (scope?: 'all' | 'prompts' | 'render') => Promise<void>;
  onClearCardRenders?: (cardId: string) => Promise<void>;
  onClearDeckRenders?: (cardIds?: string[]) => Promise<void>;
  onClearCardPrompts?: (cardId: string) => Promise<void>;
  onClearDeckPrompts?: (cardIds?: string[]) => Promise<void>;
  onExportDeck?: () => Promise<void>;
  onUpdateConfig?: (data: any) => Promise<void>;
}

type FilterKey =
  | 'ALL'
  | CardType
  | 'COMMANDER'
  | 'INSTANT'
  | 'SORCERY'
  | 'DFC'
  | 'PENDING'
  | 'PROMPTED'
  | 'GENERATED'
  | 'APPROVED'
  | 'QUEUE_RENDER'
  | 'QUEUE_PROMPT';

const isTokenCard = (c: Card) =>
  !!c.isToken || c.cardType === 'TOKEN' || (c.typeLine || '').toLowerCase().includes('token');

const matchesFilter = (card: Card, filter: FilterKey): boolean => {
  const t = (card.typeLine || '').toLowerCase();
  const isToken = isTokenCard(card);

  if (filter === 'COMMANDER') return !!card.isCommander;
  if (filter === 'TOKEN') return isToken;
  if (filter === 'CREATURE') return !card.isCommander && !isToken && (card.cardType === 'CREATURE' || t.includes('creature'));
  if (filter === 'INSTANT') return !isToken && t.includes('instant');
  if (filter === 'SORCERY') return !isToken && t.includes('sorcery');
  if (filter === 'ARTIFACT') return !isToken && (card.cardType === 'ARTIFACT' || t.includes('artifact')) && !t.includes('creature');
  if (filter === 'ENCHANTMENT') return !isToken && (card.cardType === 'ENCHANTMENT' || t.includes('enchantment')) && !t.includes('creature');
  if (filter === 'LAND') return !isToken && (card.cardType === 'LAND' || card.cardType === 'BASIC_LAND' || t.includes('land'));
  if (filter === 'DFC') return !!card.isDfc;
  if (filter === 'PENDING') return card.status === 'PENDING';
  if (filter === 'PROMPTED') return card.status === 'VLM_PROMPTED';
  if (filter === 'GENERATED') return card.status === 'GENERATED';
  if (filter === 'APPROVED') return card.status === 'APPROVED';
  return true;
};

const statusLabelMap: Record<string, string> = {
  PENDING: 'Pendiente',
  VLM_PROMPTED: 'Solo prompt',
  GENERATING: 'Renderizando',
  GENERATED: 'Generada',
  APPROVED: 'Aprobada',
  REJECTED: 'Rechazada',
};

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
  onCancelDeck,
  onClearDeckRenders,
  onClearDeckPrompts,
  onExportDeck,
  onUpdateConfig,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCardIds, setSelectedCardIds] = useState<Set<string>>(new Set());
  const [activeFilter, setActiveFilter] = useState<FilterKey>('ALL');
  const [viewMode, setViewMode] = useState<'CATEGORIES' | 'GRID'>('GRID');
  const [isStartingPrompts, setIsStartingPrompts] = useState(false);
  const [isStartingRender, setIsStartingRender] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isPngModalOpen, setIsPngModalOpen] = useState(false);
  const [showSpecSheet, setShowSpecSheet] = useState(true);
  const [showAddTokensModal, setShowAddTokensModal] = useState(false);
  const [newTokensInput, setNewTokensInput] = useState('');
  const [isAddingTokens, setIsAddingTokens] = useState(false);
  const [addTokensError, setAddTokensError] = useState<string | null>(null);
  const [quotaModalData, setQuotaModalData] = useState<{
    currentModel: string;
    message: string;
    targetCardIds?: string[];
  } | null>(null);
  const lastQuotaAlertRef = useRef<string | null>(null);
  const [selectedSwitchModel, setSelectedSwitchModel] = useState<VlmModel>('GEMINI_4_HYDROGEN');
  const [isSwitchingModel, setIsSwitchingModel] = useState(false);
  const [masterPromptInput, setMasterPromptInput] = useState(deck.vlmMasterPrompt);
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  // Confirm modal state (replaces window.confirm for safe, clear deletions)
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    setMasterPromptInput(deck.vlmMasterPrompt);
  }, [deck.vlmMasterPrompt]);

  // Forge Config State
  const forgeConfig = deck.forgeConfig ?? {};
  const [imagesPerCard, setImagesPerCard] = useState(forgeConfig.imagesPerCard ?? 1);
  const [steps, setSteps] = useState(forgeConfig.steps ?? 28);
  const [cfgScale, setCfgScale] = useState(forgeConfig.cfg_scale ?? 6.0);
  const [samplerName, setSamplerName] = useState(forgeConfig.sampler_name ?? 'Euler a');
  const [negativePrompt, setNegativePrompt] = useState(
    forgeConfig.negative_prompt ?? 'worst quality, low quality, bad anatomy, text, watermark, signature',
  );
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);

  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const serverPromptQueue = deck.queueState?.promptQueue;
  const serverRenderQueue = deck.queueState?.renderQueue;
  const isPromptRunning = isStartingPrompts || !!serverPromptQueue?.running;
  const isRenderRunning = isStartingRender || !!serverRenderQueue?.running;

  useEffect(() => {
    const isBusy =
      isPromptRunning ||
      isRenderRunning ||
      deck.status === 'VLM_PROMPTING' ||
      deck.status === 'RENDERING';

    if (isBusy) {
      pollIntervalRef.current = setInterval(() => {
        onRefreshDeck();
      }, 2500);
    } else if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    };
  }, [isPromptRunning, isRenderRunning, deck.status]);

  // Mostrar modal de cuota automáticamente si el worker en segundo plano reporta quotaExceeded
  useEffect(() => {
    const qe = serverPromptQueue?.quotaExceeded;
    if (!qe) {
      lastQuotaAlertRef.current = null;
      return;
    }
    const key = `${deck.id}:${qe.model}:${qe.remainingCardIds.length}:${qe.message}`;
    if (lastQuotaAlertRef.current === key) return;
    lastQuotaAlertRef.current = key;

    if (qe.remainingCardIds.length > 0) {
      setSelectedCardIds(new Set(qe.remainingCardIds));
    }

    setQuotaModalData({
      currentModel: qe.model || deck.vlmModel || 'GEMINI_4_HYDROGEN',
      message:
        qe.message ||
        'Se ha alcanzado el límite de tokens o cuota por minuto de la API de Gemini para este modelo.',
      targetCardIds: qe.remainingCardIds.length > 0 ? qe.remainingCardIds : undefined,
    });

    const fallbackModel =
      VLM_MODEL_OPTIONS.find((m) => m.id !== qe.model)?.id ?? 'GEMINI_4_HYDROGEN';
    setSelectedSwitchModel(fallbackModel);
  }, [deck.id, deck.vlmModel, serverPromptQueue?.quotaExceeded]);

  const cards = deck.cards ?? [];

  // Live Queue State: reads exact independent state of BOTH queues from backend
  const queueState = useMemo(() => {
    const cardById = new Map<string, Card>(cards.map((c) => [c.id, c]));
    const ordered = [...cards].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

    // Render Queue (Forge SD)
    const isRenderJobActive =
      isRenderRunning ||
      !!serverRenderQueue?.running ||
      ordered.some((c) => c.status === 'GENERATING');

    const serverActiveRender = serverRenderQueue?.activeCardId
      ? cardById.get(serverRenderQueue.activeCardId)
      : undefined;
    const activeRenderCard =
      serverActiveRender ?? ordered.find((c) => c.status === 'GENERATING') ?? null;

    const renderQueueCards: Card[] = [];
    if (serverRenderQueue && serverRenderQueue.queuedCardIds.length > 0) {
      for (const id of serverRenderQueue.queuedCardIds) {
        if (id === activeRenderCard?.id) continue;
        const card = cardById.get(id);
        if (card) renderQueueCards.push(card);
      }
    }
    const renderQueuePosMap = new Map<string, number>();
    renderQueueCards.forEach((c, i) => renderQueuePosMap.set(c.id, i + 1));

    // Prompt Queue (Gemini VLM)
    const isPromptJobActive =
      isPromptRunning || !!serverPromptQueue?.running;

    const activePromptCard = serverPromptQueue?.activeCardId
      ? cardById.get(serverPromptQueue.activeCardId) ?? null
      : null;

    const promptQueueCards: Card[] = [];
    if (serverPromptQueue && serverPromptQueue.queuedCardIds.length > 0) {
      for (const id of serverPromptQueue.queuedCardIds) {
        if (id === activePromptCard?.id) continue;
        const card = cardById.get(id);
        if (card) promptQueueCards.push(card);
      }
    }
    const promptQueuePosMap = new Map<string, number>();
    promptQueueCards.forEach((c, i) => promptQueuePosMap.set(c.id, i + 1));

    return {
      isRenderJobActive,
      activeRenderCard,
      renderQueueCards,
      renderQueuePosMap,
      waitingForPrompts: !!serverRenderQueue?.waitingForPrompts,
      isPromptJobActive,
      activePromptCard,
      promptQueueCards,
      promptQueuePosMap,
      autoRender: !!serverPromptQueue?.autoRender,
    };
  }, [cards, isRenderRunning, isPromptRunning, serverRenderQueue, serverPromptQueue]);

  const filteredCards = useMemo(() => {
    return cards.filter((card) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (!card.name.toLowerCase().includes(q) && !card.typeLine.toLowerCase().includes(q)) {
          return false;
        }
      }
      if (activeFilter === 'QUEUE_RENDER') {
        return (
          queueState.activeRenderCard?.id === card.id ||
          queueState.renderQueuePosMap.has(card.id)
        );
      }
      if (activeFilter === 'QUEUE_PROMPT') {
        return (
          queueState.activePromptCard?.id === card.id ||
          queueState.promptQueuePosMap.has(card.id)
        );
      }
      return matchesFilter(card, activeFilter);
    });
  }, [cards, searchQuery, activeFilter, queueState]);

  // Stats
  const totalCount = cards.length;
  const pendingCount = cards.filter((c) => c.status === 'PENDING').length;
  const promptedCount = cards.filter((c) => c.status === 'VLM_PROMPTED').length;
  const generatedCount = cards.filter((c) => c.status === 'GENERATED').length;
  const approvedCount = cards.filter((c) => c.status === 'APPROVED').length;
  const renderedTotal = generatedCount + approvedCount;
  const renderPct = totalCount > 0 ? Math.round((renderedTotal / totalCount) * 100) : 0;
  const missingArtCount = cards.filter((c) => !c.artCropUrl).length;

  const sectionItems: { key: FilterKey; label: string; count: number }[] = (
    [
      { key: 'ALL', label: 'Todas las cartas', count: totalCount },
      { key: 'COMMANDER', label: 'Comandante', count: cards.filter((c) => matchesFilter(c, 'COMMANDER')).length },
      { key: 'CREATURE', label: 'Criaturas', count: cards.filter((c) => matchesFilter(c, 'CREATURE')).length },
      { key: 'INSTANT', label: 'Instantáneos', count: cards.filter((c) => matchesFilter(c, 'INSTANT')).length },
      { key: 'SORCERY', label: 'Conjuros', count: cards.filter((c) => matchesFilter(c, 'SORCERY')).length },
      { key: 'ARTIFACT', label: 'Artefactos', count: cards.filter((c) => matchesFilter(c, 'ARTIFACT')).length },
      { key: 'ENCHANTMENT', label: 'Encantamientos', count: cards.filter((c) => matchesFilter(c, 'ENCHANTMENT')).length },
      { key: 'LAND', label: 'Tierras', count: cards.filter((c) => matchesFilter(c, 'LAND')).length },
      { key: 'TOKEN', label: 'Tokens', count: cards.filter((c) => matchesFilter(c, 'TOKEN')).length },
      { key: 'DFC', label: 'Doble cara (DFC)', count: cards.filter((c) => matchesFilter(c, 'DFC')).length },
    ] as { key: FilterKey; label: string; count: number }[]
  ).filter((item) => item.key === 'ALL' || item.count > 0);

  const renderQueueTotal =
    (queueState.activeRenderCard ? 1 : 0) + queueState.renderQueueCards.length;
  const promptQueueTotal =
    (queueState.activePromptCard ? 1 : 0) + queueState.promptQueueCards.length;

  const statusItems: { key: FilterKey; label: string; count: number }[] = [
    ...(renderQueueTotal > 0
      ? [{ key: 'QUEUE_RENDER' as FilterKey, label: 'Cola de renderizado', count: renderQueueTotal }]
      : []),
    ...(promptQueueTotal > 0
      ? [{ key: 'QUEUE_PROMPT' as FilterKey, label: 'Cola de prompts', count: promptQueueTotal }]
      : []),
    { key: 'PENDING', label: 'Pendientes', count: pendingCount },
    { key: 'PROMPTED', label: 'Con prompt', count: promptedCount },
    { key: 'GENERATED', label: 'Renderizadas', count: generatedCount },
    { key: 'APPROVED', label: 'Aprobadas', count: approvedCount },
  ];

  // Selection handlers
  const toggleSelectCard = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(selectedCardIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedCardIds(next);
  };

  const handleSelectAll = () => {
    if (selectedCardIds.size === filteredCards.length && filteredCards.length > 0) {
      setSelectedCardIds(new Set());
    } else {
      setSelectedCardIds(new Set(filteredCards.map((c) => c.id)));
    }
  };

  // Trigger prompt generation (independent or Pipeline auto-render)
  const handleTriggerPrompts = async (specificIds?: string[], autoRender = false) => {
    const targetIds =
      specificIds && specificIds.length > 0
        ? specificIds
        : selectedCardIds.size > 0
          ? Array.from(selectedCardIds)
          : undefined;

    setIsStartingPrompts(true);
    try {
      await onGeneratePrompts(targetIds, autoRender);
      await onRefreshDeck();
      if (targetIds && targetIds.length > 0) {
        setSelectedCardIds(new Set());
      }
    } finally {
      setIsStartingPrompts(false);
    }
  };

  const handleSwitchModelAndResume = async () => {
    if (!onUpdateConfig) return;
    const targetIdsToResume = quotaModalData?.targetCardIds;
    const wasAutoRender = queueState.autoRender;
    setIsSwitchingModel(true);
    try {
      await onUpdateConfig({ vlmModel: selectedSwitchModel });
      await onRefreshDeck();
      setQuotaModalData(null);
      setTimeout(() => {
        handleTriggerPrompts(targetIdsToResume, wasAutoRender);
      }, 300);
    } finally {
      setIsSwitchingModel(false);
    }
  };

  const handleCancelScope = async (scope: 'all' | 'prompts' | 'render' = 'all') => {
    if (onCancelDeck) await onCancelDeck(scope);
    await onRefreshDeck();
  };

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
          .filter(
            (c) =>
              c.status === 'VLM_PROMPTED' ||
              c.status === 'REJECTED' ||
              (c.generations && c.generations.some((g) => g.danbooruPrompt)),
          )
          .map((c) => c.id);

    const targetCardsList = cards.filter((c) => activeTargets.includes(c.id));
    const unpromptedCards = targetCardsList.filter(
      (c) => !c.generations || c.generations.length === 0 || !c.generations[0].danbooruPrompt,
    );

    if (targetCardsList.length === 0 || unpromptedCards.length === targetCardsList.length) {
      return;
    }

    setIsStartingRender(true);
    try {
      await onRenderCards(targetIds);
      await onRefreshDeck();
      if (targetIds && targetIds.length > 0) {
        setSelectedCardIds(new Set());
      }
    } finally {
      setIsStartingRender(false);
    }
  };

  const handleCancelSingle = async (cardId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (onCancelCard) {
      await onCancelCard(cardId);
      await onRefreshDeck();
    }
  };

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

  const handleApplyPngMetadata = async (data: ParsedSDMetadata) => {
    if (data.steps) setSteps(data.steps);
    if (data.cfgScale) setCfgScale(data.cfgScale);
    if (data.sampler) setSamplerName(data.sampler);
    if (data.negativePrompt) setNegativePrompt(data.negativePrompt);

    if (onUpdateConfig) {
      await onUpdateConfig({
        forgeConfig: {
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
          adetailerTabs:
            data.adetailerTabs && data.adetailerTabs.length > 0
              ? data.adetailerTabs
              : forgeConfig.adetailerTabs,
          adetailer_face: data.adetailerFace ?? forgeConfig.adetailer_face,
          adetailer_hand: data.adetailerHand ?? forgeConfig.adetailer_hand,
        },
      });
      await onRefreshDeck();
    }
  };

  const handleSaveAllConfig = async () => {
    if (!onUpdateConfig) return;
    setIsSavingConfig(true);
    try {
      await onUpdateConfig({
        vlmMasterPrompt: masterPromptInput,
        forgeConfig: {
          ...forgeConfig,
          imagesPerCard,
          steps,
          cfg_scale: cfgScale,
          sampler_name: samplerName,
          negative_prompt: negativePrompt,
        },
      });
      await onRefreshDeck();
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleAddTokensSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTokensInput.trim()) return;
    setIsAddingTokens(true);
    setAddTokensError(null);
    try {
      await api.addTokensToDeck(deck.id, newTokensInput.trim());
      setNewTokensInput('');
      setShowAddTokensModal(false);
      await onRefreshDeck();
    } catch (err: any) {
      setAddTokensError(err.message || 'Error al añadir tokens al mazo');
    } finally {
      setIsAddingTokens(false);
    }
  };

  // Safe render cleanup: targets ONLY selected cards, or ONLY current filtered section!
  const requestClearRenders = () => {
    if (!onClearDeckRenders) return;
    const isSelection = selectedCardIds.size > 0;
    const targetIds = isSelection
      ? Array.from(selectedCardIds)
      : filteredCards.filter((c) => c.status === 'GENERATED' || c.status === 'APPROVED').map((c) => c.id);

    if (targetIds.length === 0) return;

    const scopeDesc = isSelection
      ? `${targetIds.length} carta(s) seleccionada(s)`
      : activeFilter === 'ALL'
        ? `TODAS las ${targetIds.length} cartas renderizadas del mazo`
        : `las ${targetIds.length} cartas renderizadas de la sección actual`;

    setConfirmAction({
      title: 'Limpiar renders',
      message: `Se eliminarán las imágenes renderizadas de ${scopeDesc}. Tus prompts Danbooru permanecerán intactos.`,
      confirmLabel: `Limpiar ${targetIds.length} render(s)`,
      onConfirm: async () => {
        await onClearDeckRenders(targetIds);
        setSelectedCardIds(new Set());
        await onRefreshDeck();
      },
    });
  };

  const requestClearPrompts = () => {
    if (!onClearDeckPrompts) return;
    const isSelection = selectedCardIds.size > 0;
    const targetIds = isSelection
      ? Array.from(selectedCardIds)
      : filteredCards.filter((c) => c.status !== 'PENDING').map((c) => c.id);

    if (targetIds.length === 0) return;

    const scopeDesc = isSelection
      ? `${targetIds.length} carta(s) seleccionada(s)`
      : activeFilter === 'ALL'
        ? `TODAS las ${targetIds.length} cartas del mazo`
        : `las ${targetIds.length} cartas de la sección actual`;

    setConfirmAction({
      title: 'Reiniciar prompts',
      message: `Se borrarán los prompts y renders de ${scopeDesc} y volverán a estado Pendiente.`,
      confirmLabel: `Reiniciar ${targetIds.length} carta(s)`,
      onConfirm: async () => {
        await onClearDeckPrompts(targetIds);
        setSelectedCardIds(new Set());
        await onRefreshDeck();
      },
    });
  };

  const renderCardTile = (card: Card) => {
    const isSelected = selectedCardIds.has(card.id);
    const generations = card.generations ?? [];
    const selectedGen =
      generations.find((g) => g.isSelected) ??
      (generations.length > 0 ? generations[generations.length - 1] : null);
    const hasRenderedImage = !!selectedGen?.imagePath;
    const displayImageUrl = hasRenderedImage ? selectedGen!.imagePath : card.artCropUrl;

    const isActiveRender = queueState.activeRenderCard?.id === card.id;
    const renderQueuePos = queueState.renderQueuePosMap.get(card.id) ?? null;
    const isActivePrompt = queueState.activePromptCard?.id === card.id;
    const promptQueuePos = queueState.promptQueuePosMap.get(card.id) ?? null;

    const isActivelyRunning = isActiveRender || isActivePrompt;
    const isQueued = !isActivelyRunning && (renderQueuePos !== null || promptQueuePos !== null);

    const processingClass = isActivePrompt
      ? 'is-vlm-processing'
      : isActiveRender
        ? 'is-forge-processing'
        : '';

    return (
      <article
        key={card.id}
        onClick={() => onOpenCardDetail(card)}
        className={`card-tile ${isSelected ? 'is-selected' : ''} ${processingClass}`}
        style={{
          cursor: 'pointer',
          borderStyle: isQueued ? 'dashed' : 'solid',
          borderColor: isQueued
            ? renderQueuePos !== null
              ? 'var(--accent-border)'
              : 'rgba(196, 147, 63, 0.45)'
            : undefined,
        }}
      >
        <div
          style={{
            position: 'relative',
            width: '100%',
            aspectRatio: '2.5 / 3.5',
            background: 'var(--piano-0)',
            overflow: 'hidden',
          }}
        >
          {displayImageUrl ? (
            <img
              src={displayImageUrl}
              alt={card.name}
              loading="lazy"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: 'block',
                filter: isActivelyRunning
                  ? 'brightness(0.32)'
                  : isQueued
                    ? 'brightness(0.58) saturate(0.75)'
                    : 'none',
              }}
            />
          ) : (
            <div
              style={{
                width: '100%',
                height: '100%',
                display: 'grid',
                placeItems: 'center',
                color: 'var(--ivory-dim)',
                fontSize: 12,
              }}
            >
              Sin imagen
            </div>
          )}

          {/* Active Processing Overlay (Currently running right now!) */}
          {isActivelyRunning && (
            <div
              className="processing-overlay"
              style={{
                color: isActivePrompt ? 'var(--warn)' : 'var(--ivory-sheet)',
                background: isActivePrompt ? 'rgba(9, 9, 11, 0.68)' : 'rgba(26, 14, 30, 0.72)',
              }}
            >
              <div className="processing-spinner" />
              <span
                className="processing-label"
                style={{
                  background: isActivePrompt ? 'var(--warn)' : 'var(--accent)',
                  color: isActivePrompt ? 'var(--ink-on-ivory)' : 'var(--accent-ink)',
                }}
              >
                {isActivePrompt ? 'Generando ahora' : 'Renderizando ahora'}
              </span>
              {onCancelCard && (
                <button
                  type="button"
                  onClick={(e) => handleCancelSingle(card.id, e)}
                  className="btn btn-danger btn-sm"
                  style={{ pointerEvents: 'auto', marginTop: 4 }}
                >
                  Cancelar
                </button>
              )}
              <div className="processing-shimmer-bar" />
            </div>
          )}

          {/* Queued Overlay (Waiting its turn — visually distinct from active) */}
          {isQueued && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                pointerEvents: 'none',
                background: 'rgba(9, 9, 11, 0.35)',
              }}
            >
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '5px 10px',
                  borderRadius: 5,
                  background: 'rgba(9, 9, 11, 0.86)',
                  border: `1px solid ${renderQueuePos !== null ? 'var(--accent-border)' : 'rgba(196, 147, 63, 0.45)'}`,
                  color: 'var(--ivory-ink)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  fontWeight: 600,
                }}
              >
                <Clock size={12} color={renderQueuePos !== null ? 'var(--accent-hover)' : 'var(--warn)'} />
                <span>
                  {renderQueuePos !== null
                    ? `Cola render · #${renderQueuePos}`
                    : `Cola prompt · #${promptQueuePos}`}
                </span>
              </div>
            </div>
          )}

          {/* Checkbox top-left */}
          <button
            type="button"
            onClick={(e) => toggleSelectCard(card.id, e)}
            aria-label={`Seleccionar ${card.name}`}
            style={{
              position: 'absolute',
              top: 9,
              left: 9,
              width: 22,
              height: 22,
              borderRadius: 4,
              border: isSelected ? '1px solid var(--accent)' : '1px solid rgba(234, 224, 200, 0.45)',
              background: isSelected ? 'var(--accent)' : 'rgba(9, 9, 11, 0.72)',
              color: 'var(--accent-ink)',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              padding: 0,
            }}
          >
            {isSelected && <Check size={13} strokeWidth={2.8} />}
          </button>

          {/* Status badge top-right */}
          <span
            style={{
              position: 'absolute',
              top: 9,
              right: 9,
              padding: '3px 7px',
              borderRadius: 4,
              fontSize: 10.5,
              fontWeight: 600,
              background:
                card.status === 'APPROVED' ? 'var(--ivory-sheet)' : 'rgba(9, 9, 11, 0.8)',
              color: card.status === 'APPROVED' ? 'var(--ink-on-ivory)' : 'var(--ivory-ink)',
              border:
                card.status === 'APPROVED' ? 'none' : '1px solid var(--piano-line-strong)',
              whiteSpace: 'nowrap',
            }}
          >
            {statusLabelMap[card.status] ?? card.status}
          </span>

          {/* Bottom quick hover buttons */}
          {hasRenderedImage && (
            <div
              style={{
                position: 'absolute',
                bottom: 8,
                right: 8,
                display: 'flex',
                gap: 6,
              }}
            >
              <button
                type="button"
                title="Ver pantalla completa"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxImage({ url: selectedGen!.imagePath!, name: card.name });
                }}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 5,
                  border: '1px solid var(--piano-line-strong)',
                  background: 'rgba(9, 9, 11, 0.82)',
                  color: 'var(--ivory-ink)',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                <Maximize2 size={13} />
              </button>
              {card.status !== 'APPROVED' && onApproveCard && (
                <button
                  type="button"
                  title="Aprobar carta"
                  onClick={(e) => {
                    e.stopPropagation();
                    onApproveCard(card.id);
                  }}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 5,
                    border: 'none',
                    background: 'var(--ivory-sheet)',
                    color: 'var(--ink-on-ivory)',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  <Check size={14} strokeWidth={2.5} />
                </button>
              )}
              {onRejectCard && (
                <button
                  type="button"
                  title="Re-renderizar con nueva semilla"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRejectCard(card.id);
                  }}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 5,
                    border: '1px solid var(--piano-line-strong)',
                    background: 'rgba(9, 9, 11, 0.82)',
                    color: 'var(--ivory-ink)',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  <RotateCcw size={13} />
                </button>
              )}
            </div>
          )}
        </div>

        <div
          style={{
            padding: '10px 11px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: 6,
            borderTop: '1px solid var(--piano-line)',
          }}
        >
          <span
            title={card.name}
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 17,
              fontWeight: 600,
              color: 'var(--ivory-ink)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {card.name}
          </span>
          {generations.length > 1 && (
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 10.5,
                color: 'var(--ivory-muted)',
                flexShrink: 0,
              }}
            >
              {generations.length}v
            </span>
          )}
        </div>
      </article>
    );
  };

  const categoryBuckets = [
    { id: 'commander', title: 'Comandante', match: (c: Card) => !!c.isCommander },
    { id: 'tokens', title: 'Tokens', match: (c: Card) => isTokenCard(c) },
    { id: 'creatures', title: 'Criaturas', match: (c: Card) => !c.isCommander && !isTokenCard(c) && (c.cardType === 'CREATURE' || (c.typeLine || '').toLowerCase().includes('creature')) },
    { id: 'instants', title: 'Instantáneos', match: (c: Card) => !c.isCommander && !isTokenCard(c) && (c.typeLine || '').toLowerCase().includes('instant') },
    { id: 'sorceries', title: 'Conjuros', match: (c: Card) => !c.isCommander && !isTokenCard(c) && (c.typeLine || '').toLowerCase().includes('sorcery') },
    { id: 'artifacts', title: 'Artefactos', match: (c: Card) => !c.isCommander && !isTokenCard(c) && (c.cardType === 'ARTIFACT' || (c.typeLine || '').toLowerCase().includes('artifact')) && !(c.typeLine || '').toLowerCase().includes('creature') },
    { id: 'enchantments', title: 'Encantamientos', match: (c: Card) => !c.isCommander && !isTokenCard(c) && (c.cardType === 'ENCHANTMENT' || (c.typeLine || '').toLowerCase().includes('enchantment')) && !(c.typeLine || '').toLowerCase().includes('creature') },
    { id: 'planeswalkers', title: 'Planeswalkers', match: (c: Card) => !c.isCommander && !isTokenCard(c) && (c.cardType === 'PLANESWALKER' || (c.typeLine || '').toLowerCase().includes('planeswalker')) },
    { id: 'lands', title: 'Tierras', match: (c: Card) => !c.isCommander && !isTokenCard(c) && (c.cardType === 'LAND' || c.cardType === 'BASIC_LAND' || (c.typeLine || '').toLowerCase().includes('land')) },
  ];

  const isBusy = isPromptRunning || isRenderRunning;
  const bothQueuesActive = queueState.isPromptJobActive && queueState.isRenderJobActive;

  return (
    <div className={`studio-shell ${showSpecSheet ? 'has-spec' : ''}`}>
      {/* Left Category & Status Spine */}
      <aside className="studio-spine">
        <button
          type="button"
          onClick={onBack}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            background: 'none',
            border: 'none',
            color: 'var(--ivory-muted)',
            fontSize: 12.5,
            cursor: 'pointer',
            padding: 0,
            alignSelf: 'flex-start',
          }}
        >
          <ChevronLeft size={15} />
          <span>Volver a Bóveda</span>
        </button>

        <div>
          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 28,
              fontWeight: 700,
              lineHeight: 1.06,
              color: 'var(--ivory-ink)',
            }}
          >
            {deck.name}
          </h1>
          <div style={{ color: 'var(--ivory-muted)', fontSize: 12.5, marginTop: 4 }}>
            {totalCount} cartas · {renderPct}% renderizado
          </div>
        </div>

        {/* Progress Widget */}
        <div
          style={{
            padding: 13,
            borderRadius: 6,
            background: 'var(--piano-0)',
            border: '1px solid var(--piano-line)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 12,
              color: 'var(--ivory-muted)',
              marginBottom: 8,
            }}
          >
            <span>Ilustraciones</span>
            <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--ivory-ink)', fontWeight: 500 }}>
              {renderedTotal} / {totalCount}
            </strong>
          </div>
          <div style={{ height: 5, background: 'var(--piano-2)', borderRadius: 3, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${renderPct}%`, background: 'var(--accent)' }} />
          </div>
        </div>

        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ivory-muted)', marginBottom: 8, padding: '0 8px' }}>
            Secciones del mazo
          </div>
          <ul className="cat-list">
            {sectionItems.map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => setActiveFilter(item.key)}
                  className={`cat-item ${activeFilter === item.key ? 'active' : ''}`}
                >
                  <span>{item.label}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, opacity: 0.78 }}>
                    {item.count}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ivory-muted)', marginBottom: 8, padding: '0 8px' }}>
            Estado de producción
          </div>
          <ul className="cat-list">
            {statusItems.map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => setActiveFilter(item.key)}
                  className={`cat-item ${activeFilter === item.key ? 'active' : ''}`}
                >
                  <span>{item.label}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, opacity: 0.78 }}>
                    {item.count}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      {/* Center Contact Sheet Studio */}
      <section className="studio-center">
        {/* Command Bar */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            paddingBottom: 18,
            borderBottom: '1px solid var(--piano-line)',
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, flex: '1 1 240px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                background: 'var(--piano-1)',
                border: '1px solid var(--piano-line)',
                borderRadius: 6,
                padding: '0 12px',
                height: 38,
                flex: '1 1 180px',
                maxWidth: 260,
              }}
            >
              <Search size={14} color="var(--ivory-muted)" />
              <input
                type="text"
                placeholder="Filtrar cartas..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: 'var(--ivory-ink)',
                  fontSize: 13,
                  width: '100%',
                }}
              />
            </div>

            <button type="button" onClick={handleSelectAll} className="btn btn-secondary">
              {selectedCardIds.size === filteredCards.length && filteredCards.length > 0 ? (
                <CheckSquare size={15} />
              ) : (
                <Square size={15} />
              )}
              <span>Todo ({filteredCards.length})</span>
            </button>

            <div
              style={{
                display: 'inline-flex',
                background: 'var(--piano-1)',
                border: '1px solid var(--piano-line)',
                borderRadius: 6,
                padding: 2,
                height: 38,
              }}
            >
              <button
                type="button"
                onClick={() => setViewMode('GRID')}
                className="btn btn-sm"
                style={{
                  height: 32,
                  background: viewMode === 'GRID' ? 'var(--ivory-sheet)' : 'transparent',
                  color: viewMode === 'GRID' ? 'var(--ink-on-ivory)' : 'var(--ivory-muted)',
                  border: 'none',
                }}
                title="Cuadrícula"
              >
                <LayoutGrid size={14} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('CATEGORIES')}
                className="btn btn-sm"
                style={{
                  height: 32,
                  background: viewMode === 'CATEGORIES' ? 'var(--ivory-sheet)' : 'transparent',
                  color: viewMode === 'CATEGORIES' ? 'var(--ink-on-ivory)' : 'var(--ivory-muted)',
                  border: 'none',
                }}
                title="Por categorías"
              >
                <ListTree size={14} />
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {isBusy && (
              <button type="button" onClick={() => handleCancelScope('all')} className="btn btn-danger">
                <Square size={13} fill="currentColor" />
                <span>{bothQueuesActive ? 'Detener todo' : 'Detener'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleTriggerPrompts(selectedCardIds.size > 0 ? Array.from(selectedCardIds) : undefined, true)}
              disabled={
                isStartingPrompts ||
                (selectedCardIds.size === 0 && pendingCount === 0 && promptedCount === 0)
              }
              className="btn btn-ivory"
              title="Ejecuta Gemini (prompts) y Forge SD (render) en paralelo automático: cada prompt listo entra directo a Forge"
            >
              <Play size={13} fill="currentColor" />
              <span>
                {queueState.autoRender
                  ? 'Pipeline activo'
                  : selectedCardIds.size > 0
                    ? `Pipeline (${selectedCardIds.size})`
                    : `Pipeline (${pendingCount + promptedCount})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleTriggerPrompts(selectedCardIds.size > 0 ? Array.from(selectedCardIds) : undefined, false)}
              disabled={isStartingPrompts || (selectedCardIds.size === 0 && pendingCount === 0)}
              className="btn btn-secondary"
              title="Genera prompts con Gemini (puede correr mientras Forge renderiza)"
            >
              <Zap size={14} />
              <span>
                {isStartingPrompts
                  ? 'Encolando...'
                  : selectedCardIds.size > 0
                    ? isPromptRunning
                      ? `+ Prompts (${selectedCardIds.size})`
                      : `Prompts (${selectedCardIds.size})`
                    : isPromptRunning
                      ? `Prompts (${promptQueueTotal})`
                      : `Prompts (${pendingCount})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleTriggerRender(selectedCardIds.size > 0 ? Array.from(selectedCardIds) : undefined)}
              disabled={
                isStartingRender ||
                (selectedCardIds.size > 0
                  ? Array.from(selectedCardIds).every((id) => {
                      const c = cards.find((card) => card.id === id);
                      return !c?.generations?.some((g) => g.danbooruPrompt);
                    })
                  : promptedCount === 0)
              }
              className="btn btn-accent"
              title="Renderiza en Forge SD (puede correr mientras Gemini genera prompts)"
            >
              <Sparkles size={14} />
              <span>
                {isStartingRender
                  ? 'Encolando...'
                  : selectedCardIds.size > 0
                    ? isRenderRunning
                      ? `+ Render (${selectedCardIds.size})`
                      : `Renderizar (${selectedCardIds.size})`
                    : isRenderRunning
                      ? `Render (${renderQueueTotal})`
                      : `Renderizar (${promptedCount})`}
              </span>
            </button>

            <button
              type="button"
              onClick={handleExport}
              disabled={isExporting || renderedTotal === 0}
              className="btn btn-ivory"
            >
              <Download size={14} />
              <span>{isExporting ? 'Exportando...' : 'Exportar'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSpecSheet((v) => !v)}
              className={`btn ${showSpecSheet ? 'btn-ivory' : 'btn-secondary'}`}
              title="Mostrar/ocultar parámetros Forge SD y Prompt Maestro"
            >
              <Settings2 size={14} />
              <span>Ajustes</span>
            </button>
          </div>
        </div>

        {/* Secondary Utility Strip */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 14px',
            borderRadius: 6,
            background: 'var(--piano-1)',
            border: '1px solid var(--piano-line)',
            marginBottom: 20,
            fontSize: 12.5,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <button type="button" onClick={() => setShowAddTokensModal(true)} className="btn btn-secondary btn-sm">
              <Layers size={13} />
              <span>Añadir Tokens</span>
            </button>
            <button type="button" onClick={() => setIsPngModalOpen(true)} className="btn btn-secondary btn-sm">
              <FileImage size={13} />
              <span>Preset PNG</span>
            </button>
            {missingArtCount > 0 && (
              <button
                type="button"
                onClick={handleSyncScryfall}
                disabled={isSyncing}
                className="btn btn-secondary btn-sm"
                style={{ borderColor: 'var(--warn)', color: '#E7C682' }}
              >
                <RefreshCw size={13} className={isSyncing ? 'spin' : ''} />
                <span>{isSyncing ? 'Sincronizando...' : `Scryfall (${missingArtCount})`}</span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {selectedCardIds.size > 0 && (
              <span style={{ color: 'var(--ivory-ink)', fontWeight: 600 }}>
                {selectedCardIds.size} seleccionada(s)
              </span>
            )}
            {onClearDeckRenders && renderedTotal > 0 && (
              <button type="button" onClick={requestClearRenders} className="btn btn-danger-ghost btn-sm">
                <Trash2 size={13} />
                <span>
                  {selectedCardIds.size > 0
                    ? `Limpiar renders (${selectedCardIds.size})`
                    : activeFilter === 'ALL'
                      ? 'Limpiar todos los renders'
                      : 'Limpiar renders de sección'}
                </span>
              </button>
            )}
            {onClearDeckPrompts && (promptedCount > 0 || renderedTotal > 0) && (
              <button type="button" onClick={requestClearPrompts} className="btn btn-danger-ghost btn-sm">
                <RotateCcw size={13} />
                <span>
                  {selectedCardIds.size > 0 ? `Reiniciar prompts (${selectedCardIds.size})` : 'Reiniciar prompts'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Live Dual-Queue Status Banners (Prompt Queue + Render Queue simultaneously) */}
        {(queueState.isPromptJobActive || queueState.isRenderJobActive) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
            {/* Prompt Queue Banner (Gemini VLM) */}
            {queueState.isPromptJobActive && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '11px 16px',
                  borderRadius: 8,
                  background: 'var(--piano-1)',
                  border: '1px solid rgba(196, 147, 63, 0.48)',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '4px 10px',
                      borderRadius: 4,
                      background: 'var(--warn)',
                      color: 'var(--ink-on-ivory)',
                      fontSize: 11.5,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <RefreshCw size={12} className="spin" />
                    Prompts · {formatVlmModelName(deck.vlmModel)}
                  </span>

                  {queueState.autoRender && (
                    <span
                      style={{
                        padding: '3px 8px',
                        borderRadius: 4,
                        background: 'var(--accent-soft)',
                        border: '1px solid var(--accent-border)',
                        color: 'var(--ivory-ink)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: 10.5,
                        fontWeight: 600,
                      }}
                    >
                      Auto → Forge
                    </span>
                  )}

                  {queueState.activePromptCard && (
                    <button
                      type="button"
                      onClick={() => onOpenCardDetail(queueState.activePromptCard!)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--ivory-ink)',
                        fontFamily: 'var(--font-display)',
                        fontSize: 19,
                        fontWeight: 700,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      {queueState.activePromptCard.name}
                    </button>
                  )}

                  <span style={{ color: 'var(--ivory-muted)', fontSize: 12.5 }}>
                    <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--ivory-ink)' }}>
                      {queueState.promptQueueCards.length}
                    </strong>{' '}
                    en espera
                    {queueState.promptQueueCards[0]
                      ? ` · Siguiente: ${queueState.promptQueueCards[0].name}`
                      : ''}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {promptQueueTotal > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveFilter(activeFilter === 'QUEUE_PROMPT' ? 'ALL' : 'QUEUE_PROMPT')
                      }
                      className="btn btn-secondary btn-sm"
                    >
                      <Clock size={13} />
                      <span>
                        {activeFilter === 'QUEUE_PROMPT'
                          ? 'Ver todo'
                          : `Ver cola (${promptQueueTotal})`}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCancelScope('prompts')}
                    className="btn btn-danger-ghost btn-sm"
                    title="Detener solo la cola de prompts (Forge seguirá renderizando)"
                  >
                    <Square size={11} fill="currentColor" />
                    <span>Detener prompts</span>
                  </button>
                </div>
              </div>
            )}

            {/* Render Queue Banner (Forge SD) */}
            {queueState.isRenderJobActive && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '11px 16px',
                  borderRadius: 8,
                  background: 'var(--piano-1)',
                  border: '1px solid var(--accent-border)',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '4px 10px',
                      borderRadius: 4,
                      background: 'var(--accent)',
                      color: 'var(--accent-ink)',
                      fontSize: 11.5,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <RefreshCw size={12} className="spin" />
                    {queueState.waitingForPrompts ? 'Esperando prompt...' : 'Renderizando en Forge'}
                  </span>

                  {queueState.activeRenderCard && (
                    <button
                      type="button"
                      onClick={() => onOpenCardDetail(queueState.activeRenderCard!)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--ivory-ink)',
                        fontFamily: 'var(--font-display)',
                        fontSize: 19,
                        fontWeight: 700,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      {queueState.activeRenderCard.name}
                    </button>
                  )}

                  <span style={{ color: 'var(--ivory-muted)', fontSize: 12.5 }}>
                    {queueState.waitingForPrompts && !queueState.activeRenderCard ? (
                      'Esperando siguiente carta de Gemini...'
                    ) : (
                      <>
                        <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--ivory-ink)' }}>
                          {queueState.renderQueueCards.length}
                        </strong>{' '}
                        en cola de renderizado
                        {queueState.renderQueueCards[0]
                          ? ` · Siguiente: ${queueState.renderQueueCards[0].name}`
                          : ''}
                      </>
                    )}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {renderQueueTotal > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveFilter(activeFilter === 'QUEUE_RENDER' ? 'ALL' : 'QUEUE_RENDER')
                      }
                      className="btn btn-ivory btn-sm"
                    >
                      <Clock size={13} />
                      <span>
                        {activeFilter === 'QUEUE_RENDER'
                          ? 'Ver todo'
                          : `Ver cola (${renderQueueTotal})`}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCancelScope('render')}
                    className="btn btn-danger-ghost btn-sm"
                    title="Detener solo Forge SD (Gemini seguirá generando prompts)"
                  >
                    <Square size={11} fill="currentColor" />
                    <span>Detener render</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Gallery */}
        {viewMode === 'CATEGORIES' && activeFilter !== 'QUEUE_RENDER' && activeFilter !== 'QUEUE_PROMPT' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            {categoryBuckets.map((cat) => {
              const catCards = filteredCards
                .filter(cat.match)
                .sort((a, b) => a.name.localeCompare(b.name));
              if (catCards.length === 0) return null;
              return (
                <div key={cat.id}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 10,
                      paddingBottom: 10,
                      marginBottom: 14,
                      borderBottom: '1px solid var(--piano-line)',
                    }}
                  >
                    <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 600 }}>
                      {cat.title}
                    </h2>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ivory-muted)' }}>
                      {catCards.length}
                    </span>
                  </div>
                  <div className="card-gallery-grid">{catCards.map(renderCardTile)}</div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="card-gallery-grid">
            {[...filteredCards]
              .sort((a, b) => {
                if (activeFilter === 'QUEUE_RENDER') {
                  const pa = queueState.activeRenderCard?.id === a.id ? 0 : (queueState.renderQueuePosMap.get(a.id) ?? 9999);
                  const pb = queueState.activeRenderCard?.id === b.id ? 0 : (queueState.renderQueuePosMap.get(b.id) ?? 9999);
                  return pa - pb;
                }
                if (activeFilter === 'QUEUE_PROMPT') {
                  const pa = queueState.activePromptCard?.id === a.id ? 0 : (queueState.promptQueuePosMap.get(a.id) ?? 9999);
                  const pb = queueState.activePromptCard?.id === b.id ? 0 : (queueState.promptQueuePosMap.get(b.id) ?? 9999);
                  return pa - pb;
                }
                return a.name.localeCompare(b.name);
              })
              .map(renderCardTile)}
          </div>
        )}
      </section>

      {/* Right Spec Sheet (30% Marfil Antiguo) */}
      {showSpecSheet && (
        <aside className="studio-spec">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '1px solid rgba(20, 19, 17, 0.16)',
              paddingBottom: 10,
            }}
          >
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700 }}>
              Parámetros y Motor
            </h2>
            <button
              type="button"
              onClick={() => setShowSpecSheet(false)}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--ink-on-ivory-muted)',
                cursor: 'pointer',
              }}
              aria-label="Cerrar panel de ajustes"
            >
              <X size={18} />
            </button>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: 'var(--ink-on-ivory-muted)', marginBottom: 5 }}>
              Modelo Gemini (VLM)
            </label>
            <select
              value={deck.vlmModel}
              onChange={async (e) => {
                if (onUpdateConfig) {
                  await onUpdateConfig({ vlmModel: e.target.value as VlmModel });
                  await onRefreshDeck();
                }
              }}
              className="select-ivory"
            >
              {VLM_MODEL_OPTIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: 'var(--ink-on-ivory-muted)', marginBottom: 5 }}>
                Steps
              </label>
              <input
                type="number"
                min={10}
                max={60}
                value={steps}
                onChange={(e) => setSteps(parseInt(e.target.value, 10) || 28)}
                className="input-ivory"
                style={{ fontFamily: 'var(--font-mono)' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: 'var(--ink-on-ivory-muted)', marginBottom: 5 }}>
                CFG Scale
              </label>
              <input
                type="number"
                step="0.5"
                min={1}
                max={15}
                value={cfgScale}
                onChange={(e) => setCfgScale(parseFloat(e.target.value) || 6.0)}
                className="input-ivory"
                style={{ fontFamily: 'var(--font-mono)' }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: 'var(--ink-on-ivory-muted)', marginBottom: 5 }}>
                Sampler
              </label>
              <input
                type="text"
                value={samplerName}
                onChange={(e) => setSamplerName(e.target.value)}
                className="input-ivory"
                style={{ fontFamily: 'var(--font-mono)' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: 'var(--ink-on-ivory-muted)', marginBottom: 5 }}>
                Variantes / carta
              </label>
              <select
                value={imagesPerCard}
                onChange={(e) => setImagesPerCard(parseInt(e.target.value, 10))}
                className="select-ivory"
              >
                <option value={1}>1 imagen</option>
                <option value={2}>2 variantes</option>
                <option value={3}>3 variantes</option>
                <option value={4}>4 variantes</option>
              </select>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: 'var(--ink-on-ivory-muted)', marginBottom: 5 }}>
              Negative Prompt
            </label>
            <textarea
              rows={2}
              value={negativePrompt}
              onChange={(e) => setNegativePrompt(e.target.value)}
              className="textarea-ivory"
              style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: 'var(--ink-on-ivory-muted)', marginBottom: 5 }}>
              Prompt Maestro (System Directive)
            </label>
            <textarea
              rows={6}
              value={masterPromptInput}
              onChange={(e) => setMasterPromptInput(e.target.value)}
              className="textarea-ivory"
              style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}
            />
          </div>

          <button
            type="button"
            onClick={handleSaveAllConfig}
            disabled={isSavingConfig}
            className="btn btn-piano"
            style={{ width: '100%', marginTop: 'auto' }}
          >
            <Save size={14} />
            <span>{isSavingConfig ? 'Guardando...' : 'Guardar Configuración'}</span>
          </button>
        </aside>
      )}

      {/* Floating Batch Bar */}
      {selectedCardIds.size > 0 && (
        <div className="batch-bar">
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, fontWeight: 600 }}>
            {selectedCardIds.size} seleccionada(s)
          </span>
          <button
            type="button"
            onClick={() => handleTriggerPrompts(Array.from(selectedCardIds), true)}
            disabled={isStartingPrompts}
            className="btn btn-ivory btn-sm"
          >
            <Play size={12} fill="currentColor" />
            <span>Pipeline</span>
          </button>
          <button
            type="button"
            onClick={() => handleTriggerPrompts(Array.from(selectedCardIds), false)}
            disabled={isStartingPrompts}
            className="btn btn-secondary btn-sm"
          >
            <Zap size={13} />
            <span>Prompts</span>
          </button>
          <button
            type="button"
            onClick={() => handleTriggerRender(Array.from(selectedCardIds))}
            disabled={isStartingRender}
            className="btn btn-accent btn-sm"
          >
            <Sparkles size={13} />
            <span>Renderizar</span>
          </button>
          {onClearDeckRenders && (
            <button type="button" onClick={requestClearRenders} className="btn btn-danger-ghost btn-sm">
              <Trash2 size={13} />
              <span>Limpiar Renders</span>
            </button>
          )}
          <button type="button" onClick={() => setSelectedCardIds(new Set())} className="btn btn-secondary btn-sm">
            Limpiar selección
          </button>
        </div>
      )}

      {/* Modals */}
      <PngMetadataModal
        isOpen={isPngModalOpen}
        onClose={() => setIsPngModalOpen(false)}
        onApplyConfig={handleApplyPngMetadata}
      />

      <ImageLightboxModal
        isOpen={!!lightboxImage}
        imageUrl={lightboxImage?.url || null}
        cardName={lightboxImage?.name || ''}
        onClose={() => setLightboxImage(null)}
      />

      <ConfirmModal
        isOpen={!!confirmAction}
        title={confirmAction?.title ?? ''}
        message={confirmAction?.message ?? ''}
        confirmLabel={confirmAction?.confirmLabel ?? 'Confirmar'}
        variant="danger"
        onConfirm={async () => {
          if (confirmAction) await confirmAction.onConfirm();
          setConfirmAction(null);
        }}
        onCancel={() => setConfirmAction(null)}
      />

      {/* Gemini Quota Exceeded Modal */}
      {quotaModalData && (
        <div className="modal-backdrop" onClick={() => setQuotaModalData(null)}>
          <div
            className="piano-panel"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 520, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <AlertTriangle size={22} color="var(--warn)" />
                <div>
                  <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 25, fontWeight: 700, lineHeight: 1.1 }}>
                    Límite de Cuota Alcanzado
                  </h3>
                  <p style={{ fontSize: 12.5, color: 'var(--ivory-muted)', marginTop: 3 }}>
                    Modelo actual: <strong>{formatVlmModelName(quotaModalData.currentModel)}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuotaModalData(null)}
                className="btn btn-secondary btn-sm"
                style={{ width: 32, padding: 0 }}
              >
                <X size={15} />
              </button>
            </div>

            <p style={{ fontSize: 13.5, color: 'var(--ivory-ink)', lineHeight: 1.5 }}>
              {quotaModalData.message} Selecciona otro modelo para continuar inmediatamente:
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 320, overflowY: 'auto' }}>
              {VLM_MODEL_OPTIONS.map((m) => {
                const selected = selectedSwitchModel === m.id;
                return (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => setSelectedSwitchModel(m.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      textAlign: 'left',
                      padding: '11px 13px',
                      borderRadius: 6,
                      border: `1px solid ${selected ? 'var(--accent)' : 'var(--piano-line)'}`,
                      background: selected ? 'var(--accent-soft)' : 'var(--piano-0)',
                      cursor: 'pointer',
                    }}
                  >
                    <div>
                      <strong style={{ display: 'block', fontSize: 13, color: 'var(--ivory-ink)' }}>{m.shortLabel}</strong>
                      <span style={{ fontSize: 11.5, color: 'var(--ivory-muted)' }}>{m.desc}</span>
                    </div>
                    {selected && (
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ivory-ink)' }}>
                        Activo
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" onClick={() => setQuotaModalData(null)} className="btn btn-secondary">
                Detener
              </button>
              <button
                type="button"
                onClick={handleSwitchModelAndResume}
                disabled={isSwitchingModel}
                className="btn btn-accent"
              >
                <Zap size={14} />
                <span>{isSwitchingModel ? 'Cambiando...' : 'Cambiar y Continuar'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Tokens Modal */}
      {showAddTokensModal && (
        <div className="modal-backdrop" onClick={() => setShowAddTokensModal(false)}>
          <div
            className="piano-panel"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 520, padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 700, lineHeight: 1.1 }}>
                  Añadir Tokens al Mazo
                </h3>
                <p style={{ fontSize: 12.5, color: 'var(--ivory-muted)', marginTop: 4 }}>
                  Pega tu lista de tokens para importarlos con arte oficial de Scryfall.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddTokensModal(false)}
                className="btn btn-secondary btn-sm"
                style={{ width: 32, padding: 0 }}
              >
                <X size={15} />
              </button>
            </div>

            {addTokensError && (
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: 5,
                  background: 'var(--danger-soft)',
                  border: '1px solid var(--danger)',
                  color: '#F2A3AC',
                  fontSize: 12.5,
                }}
              >
                {addTokensError}
              </div>
            )}

            <form onSubmit={handleAddTokensSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <textarea
                rows={6}
                required
                value={newTokensInput}
                onChange={(e) => setNewTokensInput(e.target.value)}
                placeholder={'1 Phyrexian Mite\n1 Treasure'}
                className="textarea-dark"
                style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" onClick={() => setShowAddTokensModal(false)} className="btn btn-secondary">
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isAddingTokens || !newTokensInput.trim()}
                  className="btn btn-accent"
                >
                  <Layers size={14} />
                  <span>{isAddingTokens ? 'Añadiendo...' : 'Añadir e Importar Arte'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
