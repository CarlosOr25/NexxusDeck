import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { CardType } from '@prisma/client';

export interface ScryfallCard {
  id: string;
  name: string;
  type_line: string;
  colors: string[];
  color_identity: string[];
  layout: string;
  set?: string;
  collector_number?: string;
  card_faces?: ScryfallCardFace[];
  image_uris?: ScryfallImageUris;
}

export interface ScryfallCardFace {
  name: string;
  type_line: string;
  colors?: string[];
  image_uris?: ScryfallImageUris;
}

export interface ScryfallImageUris {
  art_crop: string;
  large: string;
  normal: string;
}

export interface ScryfallBulkIdentifier {
  id?: string;
  name?: string;
  set?: string;
  collector_number?: string;
}

// Layouts de Scryfall que representan cartas de doble cara
const DFC_LAYOUTS = new Set([
  'transform',
  'modal_dfc',
  'reversible_card',
  'double_faced_token',
  'art_series',
]);

// Scryfall /cards/collection acepta máximo 75 cartas por request
const BULK_CHUNK_SIZE = 75;

@Injectable()
export class ScryfallService {
  private readonly logger = new Logger(ScryfallService.name);
  private readonly baseUrl = 'https://api.scryfall.com';

  constructor(private readonly httpService: HttpService) {}

  /**
   * Busca una carta por nombre exacto (o fuzzy) en Scryfall.
   * Respeta los términos de la API de Scryfall (User-Agent header, backoff exponencial).
   */
  async findByName(cardName: string, retries = 4): Promise<ScryfallCard | null> {
    // Si viene con // (ej. "Delver of Secrets // Insectile Aberration"), tomar primera cara
    const cleanName = cardName.split('//')[0].trim();

    const headers = {
      'User-Agent': 'NexusDeck/1.0 (MTG Proxy Automation Studio; contact@nexusdeck.local)',
      'Accept': 'application/json;q=0.9,*/*;q=0.8',
    };

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const response = await firstValueFrom(
          this.httpService.get<ScryfallCard>(`${this.baseUrl}/cards/named`, {
            params: { exact: cleanName },
            headers,
          }),
        );
        return response.data;
      } catch (error: unknown) {
        const err = error as { response?: { status?: number } };
        if (err?.response?.status === 404) {
          // Fallback 1: búsqueda fuzzy — maneja apóstrofes, acentos, variaciones de nombre
          try {
            this.logger.debug(`Exact match failed for "${cleanName}", trying fuzzy search...`);
            const fuzzyResponse = await firstValueFrom(
              this.httpService.get<ScryfallCard>(`${this.baseUrl}/cards/named`, {
                params: { fuzzy: cleanName },
                headers,
              }),
            );
            return fuzzyResponse.data;
          } catch {
            // Fallback 2: búsqueda específica de Tokens en Scryfall (/cards/search?q=t:token+name:"...")
            try {
              this.logger.debug(`Fuzzy failed for "${cleanName}", searching in token database...`);
              const tokenSearchResponse = await firstValueFrom(
                this.httpService.get<{ data: ScryfallCard[] }>(`${this.baseUrl}/cards/search`, {
                  params: { q: `t:token "${cleanName}"` },
                  headers,
                }),
              );
              if (tokenSearchResponse.data?.data && tokenSearchResponse.data.data.length > 0) {
                return tokenSearchResponse.data.data[0];
              }
            } catch {
              this.logger.warn(`Card/Token not found in Scryfall: "${cleanName}"`);
              return null;
            }
            return null;
          }
        }
        if (err?.response?.status === 429 && attempt < retries) {
          const waitTime = attempt * 800; // 800ms, 1600ms, 2400ms
          this.logger.warn(`Scryfall rate limit 429 for "${cleanName}" — retrying in ${waitTime}ms (attempt ${attempt}/${retries})...`);
          await new Promise((r) => setTimeout(r, waitTime));
          continue;
        }
        this.logger.error(`Scryfall API error for "${cleanName}": ${String(error)}`);
        return null;
      }
    }
    return null;
  }

  /**
   * Busca múltiples cartas en una sola petición usando /cards/collection.
   * Scryfall acepta hasta 75 identificadores por request → se divide en chunks.
   * Devuelve un Map indexado por id, nombreNormalizado y set:numero para lookup O(1).
   */
  async findByNameBulk(
    items: (string | ScryfallBulkIdentifier)[],
  ): Promise<Map<string, ScryfallCard>> {
    const result = new Map<string, ScryfallCard>();
    if (items.length === 0) return result;

    const headers = {
      'User-Agent': 'NexusDeck/1.0 (MTG Proxy Automation Studio; contact@nexusdeck.local)',
      'Accept': 'application/json;q=0.9,*/*;q=0.8',
      'Content-Type': 'application/json',
    };

    // Normaliza el nombre para usar como clave
    const normalize = (name: string) => name.split('//')[0].trim().toLowerCase();

    // Construir lista deduplicada de identificadores de Scryfall
    const seenKeys = new Set<string>();
    const identifiers: Record<string, string>[] = [];
    const nameFallbackMap = new Map<string, string>(); // clave -> nombre para fuzzy

    for (const item of items) {
      if (typeof item === 'string') {
        const key = normalize(item);
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          identifiers.push({ name: item.split('//')[0].trim() });
          nameFallbackMap.set(key, item);
        }
      } else if (item.id) {
        const key = item.id.toLowerCase();
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          identifiers.push({ id: item.id });
          if (item.name) nameFallbackMap.set(key, item.name);
        }
      } else {
        const key = item.set && item.collector_number
          ? `${item.set.toLowerCase()}:${item.collector_number.toLowerCase()}`
          : item.name ? normalize(item.name) : '';

        if (key && !seenKeys.has(key)) {
          seenKeys.add(key);
          if (item.set && item.collector_number) {
            identifiers.push({
              set: item.set.toLowerCase(),
              collector_number: item.collector_number.toLowerCase(),
            });
          } else if (item.name) {
            identifiers.push({ name: item.name.split('//')[0].trim() });
          }
          if (item.name) nameFallbackMap.set(key, item.name);
        }
      }
    }

    // Divide en chunks de 75
    const chunks: Record<string, string>[][] = [];
    for (let i = 0; i < identifiers.length; i += BULK_CHUNK_SIZE) {
      chunks.push(identifiers.slice(i, i + BULK_CHUNK_SIZE));
    }

    const notFoundKeys: string[] = [];

    for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
      const chunk = chunks[chunkIdx];

      this.logger.log(
        `Scryfall bulk fetch chunk ${chunkIdx + 1}/${chunks.length} — ${chunk.length} items`,
      );

      try {
        const response = await firstValueFrom(
          this.httpService.post<{
            data: ScryfallCard[];
            not_found: Record<string, string>[];
          }>(`${this.baseUrl}/cards/collection`, { identifiers: chunk }, { headers }),
        );

        // Registrar las cartas encontradas
        for (const card of response.data.data) {
          // Indexar por ID directo
          if (card.id) {
            result.set(card.id.toLowerCase(), card);
          }

          // Indexar por nombre normalizado
          const normName = normalize(card.name);
          result.set(normName, card);

          // También indexar por set:collector_number si está disponible
          if (card.set && card.collector_number) {
            const setKey = `${card.set.toLowerCase()}:${card.collector_number.toLowerCase()}`;
            result.set(setKey, card);
          }
        }

        // Registrar no encontradas para reintento fuzzy
        for (const nf of response.data.not_found) {
          const nfKey = nf.id ? nf.id.toLowerCase() : nf.name ? normalize(nf.name) : `${nf.set}:${nf.collector_number}`;
          notFoundKeys.push(nfKey);
          this.logger.warn(`Scryfall bulk: item not found — ${JSON.stringify(nf)}, will retry fuzzy`);
        }
      } catch (error: unknown) {
        const err = error as { response?: { status?: number } };
        this.logger.error(
          `Scryfall bulk collection error (chunk ${chunkIdx + 1}): ${String(error)}`,
        );
        if (err?.response?.status === 429) {
          this.logger.warn('Scryfall rate limit on bulk — waiting 2s before retry...');
          await new Promise((r) => setTimeout(r, 2000));
          chunkIdx--; // retry same chunk
          continue;
        }
        for (const it of chunk) {
          const fallbackKey = it.id
            ? it.id.toLowerCase()
            : it.name
              ? normalize(it.name)
              : (it.set && it.collector_number)
                ? `${it.set}:${it.collector_number}`
                : null;
          if (fallbackKey) notFoundKeys.push(fallbackKey);
        }
      }

      if (chunkIdx < chunks.length - 1) {
        await new Promise((r) => setTimeout(r, 200));
      }
    }

    // Reintento individual con fuzzy para las no encontradas en bulk
    if (notFoundKeys.length > 0) {
      this.logger.log(`Retrying ${notFoundKeys.length} items individually with fuzzy search...`);
      for (const key of notFoundKeys) {
        const originalName = nameFallbackMap.get(key) || key;
        const card = await this.findByName(originalName);
        if (card) {
          result.set(key, card);
          result.set(normalize(card.name), card);
          if (card.id) result.set(card.id.toLowerCase(), card);
        }
        await new Promise((r) => setTimeout(r, 100));
      }
    }

    this.logger.log(
      `Scryfall bulk complete: ${result.size} indexed keys (${identifiers.length} requested)`,
    );

    return result;
  }

  /**
   * Devuelve si un layout de Scryfall es de doble cara (DFC).
   */
  isDfc(layout: string): boolean {
    return DFC_LAYOUTS.has(layout);
  }

  /**
   * Obtiene el URL del art_crop para una carta o una cara específica de DFC.
   */
  getArtCropUrl(card: ScryfallCard, face: 'A' | 'B' | 'NONE' = 'NONE'): string | null {
    if (card.card_faces && (face === 'A' || face === 'B')) {
      const idx = face === 'A' ? 0 : 1;
      return card.card_faces[idx]?.image_uris?.art_crop ?? null;
    }
    return card.image_uris?.art_crop ?? null;
  }

  /**
   * Mapea el type_line de Scryfall a nuestro enum CardType.
   */
  mapCardType(typeLine: string): CardType {
    const t = typeLine.toLowerCase();
    if (t.includes('token')) return CardType.TOKEN;
    if (t.includes('basic') && t.includes('land')) return CardType.BASIC_LAND;
    if (t.includes('planeswalker')) return CardType.PLANESWALKER;
    if (t.includes('creature')) return CardType.CREATURE;
    if (t.includes('artifact')) return CardType.ARTIFACT;
    if (t.includes('enchantment')) return CardType.ENCHANTMENT;
    if (t.includes('battle')) return CardType.BATTLE;
    if (t.includes('land')) return CardType.LAND;
    // Instants & Sorceries
    return CardType.SPELL;
  }

  /**
   * Extrae los colores de la carta, considerando DFC.
   */
  getColors(card: ScryfallCard): string[] {
    if (card.colors && card.colors.length > 0) return card.colors;
    return card.color_identity ?? [];
  }
}
