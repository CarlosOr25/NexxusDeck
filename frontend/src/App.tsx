import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { DeckListView } from './components/DeckListView';
import { DeckDetailView } from './components/DeckDetailView';
import { DeckCreatorModal } from './components/DeckCreatorModal';
import { CardDetailModal } from './components/CardDetailModal';
import { api } from './services/api';
import { Deck, Card, CreateDeckPayload } from './types';

export const App: React.FC = () => {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [loadingDecks, setLoadingDecks] = useState(true);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [activeDeck, setActiveDeck] = useState<Deck | null>(null);
  const [isCreatorOpen, setIsCreatorOpen] = useState(false);
  const [selectedCardForModal, setSelectedCardForModal] = useState<Card | null>(null);

  // Load all decks
  const loadDecks = async () => {
    setLoadingDecks(true);
    try {
      const data = await api.getDecks();
      setDecks(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingDecks(false);
    }
  };

  // Load active deck details
  const loadActiveDeck = async (id: string) => {
    try {
      const data = await api.getDeck(id);
      setActiveDeck(data);
      // Also update in card modal if open
      if (selectedCardForModal) {
        const updatedCard = data.cards?.find((c) => c.id === selectedCardForModal.id);
        if (updatedCard) setSelectedCardForModal(updatedCard);
      }
    } catch (err) {
      console.error(err);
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

  // Actions
  const handleCreateDeck = async (payload: CreateDeckPayload) => {
    const created = await api.createDeck(payload);
    await loadDecks();
    setActiveDeckId(created.id);
  };

  const handleDeleteDeck = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm('¿Estás seguro de que deseas eliminar este mazo y todas sus cartas?')) return;
    try {
      await api.deleteDeck(id);
      if (activeDeckId === id) setActiveDeckId(null);
      await loadDecks();
    } catch (err) {
      alert('Error al eliminar el mazo');
    }
  };

  const handleGeneratePrompts = async (cardIds?: string[]) => {
    if (!activeDeckId) return;
    await api.generatePrompts(activeDeckId, cardIds);
    await loadActiveDeck(activeDeckId);
  };

  const handleGenerateSinglePrompt = async (cardId: string) => {
    if (!activeDeckId) return;
    await api.generatePrompts(activeDeckId, [cardId]);
    await loadActiveDeck(activeDeckId);
  };

  const handleRenderCards = async (cardIds?: string[]) => {
    if (!activeDeckId) return;
    await api.renderCards(activeDeckId, cardIds);
    await loadActiveDeck(activeDeckId);
  };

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
            onOpenCardDetail={(card) => setSelectedCardForModal(card)}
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

      {/* Modals */}
      <DeckCreatorModal
        isOpen={isCreatorOpen}
        onClose={() => setIsCreatorOpen(false)}
        onSubmit={handleCreateDeck}
      />

      <CardDetailModal
        card={selectedCardForModal}
        onClose={() => setSelectedCardForModal(null)}
        onGenerateSinglePrompt={handleGenerateSinglePrompt}
      />
    </div>
  );
};

export default App;
