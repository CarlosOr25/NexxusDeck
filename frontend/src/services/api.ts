import { Deck, CreateDeckPayload, DeckQueueState } from '../types';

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

  async importMoxfieldDeck(url: string): Promise<{
    name: string;
    cardCount: number;
    rawDecklist: string;
    commanders: string[];
    tokensCount: number;
  }> {
    const res = await fetch(`${API_BASE}/decks/import-moxfield`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Error al importar desde Moxfield');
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
  async generatePrompts(
    deckId: string,
    cardIds?: string[],
    autoRender = false,
  ): Promise<{
    message: string;
    started?: boolean;
    queuedCount?: number;
    prePromptedQueued?: number;
    autoRender?: boolean;
    processed?: number;
    failed?: number;
    deckStatus?: string;
    quotaExceeded?: boolean;
    currentModel?: string;
    queueState?: DeckQueueState;
  }> {
    const body: Record<string, unknown> = {};
    if (cardIds && cardIds.length > 0) body.cardIds = cardIds;
    if (autoRender) body.autoRender = true;

    const res = await fetch(`${API_BASE}/decks/${deckId}/generate-prompts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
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
    started?: boolean;
    queuedCount?: number;
    rendered: number;
    failed: number;
    queueState?: DeckQueueState;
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

  async cancelDeck(
    deckId: string,
    scope: 'all' | 'prompts' | 'render' = 'all',
  ): Promise<{ message: string; scope?: string; queueState?: DeckQueueState }> {
    const res = await fetch(`${API_BASE}/decks/${deckId}/cancel?scope=${scope}`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Error al cancelar el procesamiento del mazo');
    return res.json();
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

  async updateCardDirective(cardId: string, customDirective: string): Promise<void> {
    const res = await fetch(`${API_BASE}/decks/cards/${cardId}/directive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customDirective }),
    });
    if (!res.ok) throw new Error('Error al guardar la indicación personalizada');
  },

  // ── Update Deck Config ─────────────────────────────────────────────────
  async updateDeckConfig(
    deckId: string,
    data: { forgeConfig?: any; vlmMasterPrompt?: string; vlmModel?: any; name?: string },
  ): Promise<Deck> {
    const res = await fetch(`${API_BASE}/decks/${deckId}/config`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Error al actualizar la configuración del mazo');
    return res.json();
  },

  // ── Deletions & Cleanups ────────────────────────────────────────────────
  async deleteGeneration(generationId: string): Promise<{ message: string; generationId: string; cardId: string }> {
    const res = await fetch(`${API_BASE}/decks/generations/${generationId}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Error al borrar la variante');
    return res.json();
  },

  async clearCardRenders(cardId: string): Promise<{ message: string; cardId: string }> {
    const res = await fetch(`${API_BASE}/decks/cards/${cardId}/renders`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Error al borrar los renders de la carta');
    return res.json();
  },

  async clearDeckRenders(deckId: string, cardIds?: string[]): Promise<{ message: string; clearedCount: number }> {
    const res = await fetch(`${API_BASE}/decks/${deckId}/clear-renders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cardIds && cardIds.length > 0 ? { cardIds } : {}),
    });
    if (!res.ok) throw new Error('Error al borrar los renders del mazo');
    return res.json();
  },

  async clearCardPrompts(cardId: string): Promise<{ message: string; cardId: string }> {
    const res = await fetch(`${API_BASE}/decks/cards/${cardId}/prompts`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Error al borrar el prompt de la carta');
    return res.json();
  },

  async clearDeckPrompts(deckId: string, cardIds?: string[]): Promise<{ message: string; clearedCount: number }> {
    const res = await fetch(`${API_BASE}/decks/${deckId}/clear-prompts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cardIds && cardIds.length > 0 ? { cardIds } : {}),
    });
    if (!res.ok) throw new Error('Error al borrar los prompts del mazo');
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

  // ── Tokens ────────────────────────────────────────────────────────────
  async addTokensToDeck(deckId: string, tokensList: string): Promise<{ message: string; addedCount: number }> {
    const res = await fetch(`${API_BASE}/decks/${deckId}/add-tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tokensList }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Error al añadir tokens al mazo');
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
