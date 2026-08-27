import React, { useState, useEffect, useRef } from 'react';
import { Navbar } from './components/Navbar';
import { DeckListView } from './components/DeckListView';
import { DeckDetailView } from './components/DeckDetailView';
import { DeckCreatorModal } from './components/DeckCreatorModal';
import { CardDetailModal } from './components/CardDetailModal';
import { ConfirmModal } from './components/ConfirmModal';
import { useToast } from './components/Toast';
import { api } from './services/api';
import { Deck, Card, CreateDeckPayload } from './types';

// ── Helper: extrae el mensaje de error más descriptivo posible ────────────────
function extractErrorMessage(err: unknown): string {
  if (!err) return 'Error desconocido';
  const e = err as Record<string, unknown>;
  const responseData = e?.response as Record<string, unknown> | undefined;
  if (responseData?.data) {
    const data = responseData.data as Record<string, unknown>;
    if (typeof data.message === 'string') return data.message;
    if (Array.isArray(data.message)) return (data.message as string[]).join(', ');
    if (typeof data.error === 'string') return data.error;
  }
  if (e?.message && typeof e.message === 'string') return e.message;
  return String(err);
}

export const App: React.FC = () => {
  const toast = useToast();

  const [decks, setDecks] = useState<Deck[]>([]);
  const [loadingDecks, setLoadingDecks] = useState(true);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [activeDeck, setActiveDeck] = useState<Deck | null>(null);
  const [isCreatorOpen, setIsCreatorOpen] = useState(false);
  const [selectedCardForModal, setSelectedCardForModal] = useState<Card | null>(null);
  const selectedCardIdRef = useRef<string | null>(null);

  // Estado del modal de confirmación de borrado
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string } | null>(null);

  // ── Load all decks ────────────────────────────────────────────────────────
  const loadDecks = async () => {
    setLoadingDecks(true);
    try {
      const data = await api.getDecks();
      setDecks(data);
    } catch (err) {
      toast.showError('Error al cargar los mazos', extractErrorMessage(err));
    } finally {
      setLoadingDecks(false);
    }
  };

  // ── Load active deck details ──────────────────────────────────────────────
  const loadActiveDeck = async (id: string) => {
    try {
      const data = await api.getDeck(id);
      setActiveDeck(data);
      if (selectedCardIdRef.current) {
        const updatedCard = data.cards?.find((c) => c.id === selectedCardIdRef.current);
        if (updatedCard) {
          setSelectedCardForModal(updatedCard);
        } else {
          setSelectedCardForModal(null);
          selectedCardIdRef.current = null;
        }
      }
    } catch (err) {
      toast.showError('Error al cargar el mazo', extractErrorMessage(err));
    }
  };

  useEffect(() => {
    loadDecks();
  }, []);

  useEffect(() => {
    if (activeDeckId) {
      loadActiveDeck(activeDeckId);
    } else {
      setActiveDeck(null);
    }
  }, [activeDeckId]);

  // ── Actions ───────────────────────────────────────────────────────────────
  const handleCreateDeck = async (payload: CreateDeckPayload) => {
    try {
      const created = await api.createDeck(payload);
      await loadDecks();
      setActiveDeckId(created.id);
      toast.showSuccess('Mazo importado', `"${created.name}" fue creado con éxito.`);
    } catch (err) {
      toast.showError('Error al crear el mazo', extractErrorMessage(err));
      throw err;
    }
  };

  const handleDeleteDeck = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteConfirm({ id });
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    const { id } = deleteConfirm;
    setDeleteConfirm(null);
    try {
      await api.deleteDeck(id);
      if (activeDeckId === id) setActiveDeckId(null);
      await loadDecks();
      toast.showSuccess('Mazo eliminado', 'El mazo y todas sus cartas fueron borrados.');
    } catch (err) {
      toast.showError('Error al eliminar el mazo', extractErrorMessage(err));
    }
  };

  const handleGeneratePrompts = async (cardIds?: string[]) => {
    if (!activeDeckId) return;
    try {
      const result = await api.generatePrompts(activeDeckId, cardIds);
      await loadActiveDeck(activeDeckId);
      const r = result as { processed?: number; failed?: number };
      if (r?.failed && r.failed > 0) {
        toast.showWarning(
          'Prompts generados con avisos',
          `${r.processed ?? 0} exitosas, ${r.failed} fallidas. Revisa la consola o Gemini API.`,
        );
      } else {
        toast.showSuccess('Prompts generados', `${r.processed ?? 0} carta(s) procesadas con Gemini.`);
      }
    } catch (err) {
      toast.showError('Error al generar prompts', extractErrorMessage(err));
      throw err;
    }
  };

  const handleGenerateSinglePrompt = async (cardId: string) => {
    if (!activeDeckId) return;
    try {
      await api.generatePrompts(activeDeckId, [cardId]);
      await loadActiveDeck(activeDeckId);
      toast.showSuccess('Prompt generado', 'El prompt Danbooru fue generado con Gemini.');
    } catch (err) {
      toast.showError('Error al generar el prompt', extractErrorMessage(err));
      throw err;
    }
  };

  const handleRenderCards = async (cardIds?: string[]) => {
    if (!activeDeckId) return;
    try {
      const res = await api.renderCards(activeDeckId, cardIds);
      await loadActiveDeck(activeDeckId);
      toast.showSuccess('Renderizado completado', `${res.rendered} carta(s) renderizadas en Forge SD.`);
    } catch (err) {
      const msg = extractErrorMessage(err);
      const isForgeDown =
        msg.toLowerCase().includes('econnrefused') || msg.toLowerCase().includes('127.0.0.1:7860');
      toast.showError(
        'Error de Forge SD',
        isForgeDown
          ? 'No se pudo conectar a Forge SD en http://127.0.0.1:7860. Asegúrate de que Forge esté corriendo con el flag --api.'
          : msg,
      );
      throw err;
    }
  };

  const handleSyncScryfall = async () => {
    if (!activeDeckId) return;
    try {
      const res = await api.syncScryfall(activeDeckId);
      await loadActiveDeck(activeDeckId);
      toast.showSuccess('Scryfall sincronizado', `${res.synced} cartas actualizadas con sus imágenes oficiales.`);
    } catch (err) {
      toast.showError('Error al sincronizar Scryfall', extractErrorMessage(err));
    }
  };

  const handleApproveCard = async (cardId: string) => {
    if (!activeDeckId) return;
    try {
      await api.approveCard(activeDeckId, cardId);
      await loadActiveDeck(activeDeckId);
      toast.showSuccess('Carta aprobada', 'La carta fue marcada como lista para exportar.');
    } catch (err) {
      toast.showError('Error al aprobar', extractErrorMessage(err));
    }
  };

  const handleRejectCard = async (cardId: string) => {
    if (!activeDeckId) return;
    try {
      toast.showInfo('Re-renderizando carta...', 'Enviando petición a Forge SD con nueva semilla.');
      await api.rejectCard(activeDeckId, cardId);
      await loadActiveDeck(activeDeckId);
      toast.showSuccess('Carta regenerada', 'Se generó una nueva imagen en Forge.');
    } catch (err) {
      toast.showError('Error al rechazar y regenerar', extractErrorMessage(err));
    }
  };

  const handleCancelCard = async (cardId: string) => {
    if (!activeDeckId) return;
    try {
      await api.cancelCard(activeDeckId, cardId);
      await loadActiveDeck(activeDeckId);
      toast.showSuccess('Procesamiento cancelado', 'La carta fue devuelta al estado pendiente.');
    } catch (err) {
      toast.showError('Error al cancelar', extractErrorMessage(err));
    }
  };

  const handleSelectGeneration = async (cardId: string, generationId: string) => {
    if (!activeDeckId) return;
    try {
      await api.selectGeneration(activeDeckId, cardId, generationId);
      await loadActiveDeck(activeDeckId);
      toast.showSuccess('Variante seleccionada', 'Esta imagen se usará al exportar el mazo.');
    } catch (err) {
      toast.showError('Error al seleccionar variante', extractErrorMessage(err));
    }
  };

  const handleUpdateConfig = async (data: any) => {
    if (!activeDeckId) return;
    try {
      await api.updateDeckConfig(activeDeckId, data);
      await loadActiveDeck(activeDeckId);
      toast.showSuccess('Configuración guardada', 'Los ajustes de Forge SD fueron actualizados.');
    } catch (err) {
      toast.showError('Error al actualizar configuración', extractErrorMessage(err));
    }
  };

  const handleSavePrompt = async (cardId: string, prompt: string) => {
    try {
      await api.updateCardPrompt(cardId, prompt);
      if (activeDeckId) await loadActiveDeck(activeDeckId);
      toast.showSuccess('Prompt guardado', 'Los cambios en el prompt Danbooru fueron actualizados correctamente.');
    } catch (err) {
      toast.showError('Error al guardar el prompt', extractErrorMessage(err));
      throw err;
    }
  };

  const handleRenderSingleCard = async (cardId: string) => {
    await handleRenderCards([cardId]);
  };

  const handleExportDeck = async () => {
    if (!activeDeckId) return;
    try {
      const res = await api.exportDeck(activeDeckId);
      toast.showSuccess(
        'Mazo exportado para Proxyshop',
        `${res.exportedCount} imágenes guardadas en: ${res.exportPath}`,
      );
      // Abrir descarga directa del ZIP
      window.location.href = api.getDownloadZipUrl(activeDeckId);
    } catch (err) {
      toast.showError('Error al exportar', extractErrorMessage(err));
    }
  };

  const deckToDelete = deleteConfirm ? decks.find((d) => d.id === deleteConfirm.id) : null;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Top Navigation */}
      <Navbar
        currentView={activeDeckId ? 'detail' : 'decks'}
        activeDeckName={activeDeck?.name}
        onNavigateHome={() => setActiveDeckId(null)}
        onOpenNewDeckModal={() => setIsCreatorOpen(true)}
      />

      {/* Main Content */}
      <main style={{ flex: 1 }}>
        {activeDeckId && activeDeck ? (
          <DeckDetailView
            deck={activeDeck}
            onBack={() => setActiveDeckId(null)}
            onRefreshDeck={() => loadActiveDeck(activeDeckId)}
            onGeneratePrompts={handleGeneratePrompts}
            onRenderCards={handleRenderCards}
            onOpenCardDetail={(card) => {
              selectedCardIdRef.current = card.id;
              setSelectedCardForModal(card);
            }}
            onSyncScryfall={handleSyncScryfall}
            onApproveCard={handleApproveCard}
            onRejectCard={handleRejectCard}
            onCancelCard={handleCancelCard}
            onExportDeck={handleExportDeck}
            onUpdateConfig={handleUpdateConfig}
          />
        ) : (
          <DeckListView
            decks={decks}
            loading={loadingDecks}
            onSelectDeck={(id) => setActiveDeckId(id)}
            onDeleteDeck={handleDeleteDeck}
            onOpenNewDeckModal={() => setIsCreatorOpen(true)}
          />
        )}
      </main>

      {/* ── Modals ── */}
      <DeckCreatorModal
        isOpen={isCreatorOpen}
        onClose={() => setIsCreatorOpen(false)}
        onSubmit={handleCreateDeck}
      />

      <CardDetailModal
        card={selectedCardForModal}
        onClose={() => {
          selectedCardIdRef.current = null;
          setSelectedCardForModal(null);
        }}
        onGenerateSinglePrompt={handleGenerateSinglePrompt}
        onApproveCard={handleApproveCard}
        onRejectCard={handleRejectCard}
        onSelectGeneration={handleSelectGeneration}
        onSavePrompt={handleSavePrompt}
        onRenderSingleCard={handleRenderSingleCard}
      />

      {/* Modal de confirmación de borrado */}
      <ConfirmModal
        isOpen={!!deleteConfirm}
        variant="danger"
        title="Eliminar mazo"
        message={
          deckToDelete
            ? `¿Estás seguro de que deseas eliminar el mazo "${deckToDelete.name}" y todas sus ${deckToDelete._count?.cards ?? 'N'} cartas? Esta acción no se puede deshacer.`
            : '¿Estás seguro de que deseas eliminar este mazo y todas sus cartas? Esta acción no se puede deshacer.'
        }
        confirmLabel="Sí, eliminar"
        cancelLabel="Cancelar"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteConfirm(null)}
      />
    </div>
  );
};

export default App;
