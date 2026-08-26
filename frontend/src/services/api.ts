import { Deck, CreateDeckPayload } from '../types';

const API_BASE = '/api/v1';

export const api = {
  // ── Decks ───────────────────────────────────────────────────────────────
  async getDecks(): Promise<Deck[]> {
    const res = await fetch(`${API_BASE}/decks`);
    if (!res.ok) throw new Error('Error al cargar la lista de mazos');
    return res.json();
  },

  async getDeck(id: string): Promise<Deck> {
    const res = await fetch(`${API_BASE}/decks/${id}`);
    if (!res.ok) throw new Error(`Error al cargar el mazo ${id}`);
    return res.json();
  },

  async createDeck(payload: CreateDeckPayload): Promise<Deck> {
    const res = await fetch(`${API_BASE}/decks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Error al crear el mazo');
    }
    return res.json();
  },

  async deleteDeck(id: string): Promise<void> {
    const res = await fetch(`${API_BASE}/decks/${id}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Error al eliminar el mazo');
  },

  // ── VLM Prompting ───────────────────────────────────────────────────────
  async generatePrompts(deckId: string, cardIds?: string[]): Promise<{
    message: string;
    processed: number;
    failed: number;
    deckStatus: string;
  }> {
    const res = await fetch(`${API_BASE}/decks/${deckId}/generate-prompts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cardIds && cardIds.length > 0 ? { cardIds } : {}),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Error al generar prompts Danbooru');
    }
    return res.json();
  },

  // ── Forge SD Rendering ────────────────────────────────────────────────
  async renderCards(deckId: string, cardIds?: string[]): Promise<{
    message: string;
    rendered: number;
    failed: number;
  }> {
    const res = await fetch(`${API_BASE}/decks/${deckId}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cardIds && cardIds.length > 0 ? { cardIds } : {}),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Error al renderizar en Forge SD');
    }
    return res.json();
  },

  // ── Forge Local Health ─────────────────────────────────────────────────
  async checkForgeStatus(): Promise<{ online: boolean; apiEnabled?: boolean; models?: string[]; message?: string }> {
    try {
      const res = await fetch(`${API_BASE}/forge/health`);
      if (res.ok) {
        return res.json();
      }
      return { online: false };
    } catch {
      return { online: false };
    }
  },
};
