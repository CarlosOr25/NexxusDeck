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

  // ── Scryfall Sync ──────────────────────────────────────────────────────
  async syncScryfall(deckId: string): Promise<{ message: string; synced: number }> {
    const res = await fetch(`${API_BASE}/decks/${deckId}/sync-scryfall`, {
      method: 'POST',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Error al sincronizar con Scryfall');
    }
    return res.json();
  },

  // ── Quality Control (QC) ────────────────────────────────────────────────
  async approveCard(deckId: string, cardId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/decks/${deckId}/cards/${cardId}/approve`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Error al aprobar la carta');
  },

  async rejectCard(deckId: string, cardId: string): Promise<void> {
    const res = await fetch(`${API_BASE}/decks/${deckId}/cards/${cardId}/reject`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Error al rechazar la carta');
  },

  async selectGeneration(deckId: string, cardId: string, generationId: string): Promise<void> {
    const res = await fetch(
      `${API_BASE}/decks/${deckId}/cards/${cardId}/select-generation/${generationId}`,
      { method: 'POST' },
    );
    if (!res.ok) throw new Error('Error al seleccionar la variante');
  },

  async cancelCard(deckId: string, cardId: string): Promise<{ message: string; cardId: string }> {
    const res = await fetch(`${API_BASE}/decks/${deckId}/cards/${cardId}/cancel`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Error al cancelar el procesamiento de la carta');
    return res.json();
  },

  async updateCardPrompt(cardId: string, danbooruPrompt: string): Promise<void> {
    const res = await fetch(`${API_BASE}/decks/cards/${cardId}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ danbooruPrompt }),
    });
    if (!res.ok) throw new Error('Error al guardar el prompt de la carta');
  },

  // ── Update Deck Config ─────────────────────────────────────────────────
  async updateDeckConfig(
    deckId: string,
    data: { forgeConfig?: any; vlmMasterPrompt?: string; vlmModel?: any; name?: string },
  ): Promise<Deck> {
    const res = await fetch(`${API_BASE}/decks/${deckId}/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Error al actualizar la configuración del mazo');
    return res.json();
  },

  // ── Export ─────────────────────────────────────────────────────────────
  async exportDeck(deckId: string): Promise<{
    message: string;
    exportedCount: number;
    exportPath: string;
    files: { cardName: string; exportedFile: string }[];
  }> {
    const res = await fetch(`${API_BASE}/decks/${deckId}/export`, {
      method: 'POST',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Error al exportar el mazo');
    }
    return res.json();
  },

  getDownloadZipUrl(deckId: string): string {
    return `${API_BASE}/decks/${deckId}/export/download`;
  },

  // ── Forge Native PNG Info ─────────────────────────────────────────────
  async extractForgePngInfo(base64Image: string): Promise<{
    info?: string;
    parameters?: Record<string, any>;
  }> {
    const res = await fetch(`${API_BASE}/forge/png-info`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: base64Image }),
    });
    if (!res.ok) {
      throw new Error('No se pudo extraer metadatos de Forge SD');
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
