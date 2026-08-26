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

  // ── Forge Local Health ─────────────────────────────────────────────────
  async checkForgeStatus(): Promise<{ online: boolean; models?: string[] }> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const res = await fetch('http://127.0.0.1:7860/sdapi/v1/sd-models', {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        return { online: true, models: data.map((m: { title: string }) => m.title) };
      }
      return { online: false };
    } catch {
      return { online: false };
    }
  },
};
