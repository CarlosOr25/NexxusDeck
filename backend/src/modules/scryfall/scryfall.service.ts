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
          // Fallback: búsqueda fuzzy — maneja apóstrofes, acentos, variaciones de nombre
          try {
            this.logger.warn(`Exact match failed for "${cleanName}", trying fuzzy search...`);
            const fuzzyResponse = await firstValueFrom(
              this.httpService.get<ScryfallCard>(`${this.baseUrl}/cards/named`, {
                params: { fuzzy: cleanName },
                headers,
              }),
            );
            return fuzzyResponse.data;
          } catch {
            this.logger.warn(`Card not found in Scryfall (exact nor fuzzy): "${cleanName}"`);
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
   * Scryfall acepta hasta 75 nombres por request → se divide en chunks.
   * Devuelve un Map de { nombreNormalizado → ScryfallCard } para lookup O(1).
   *
   * Las cartas no encontradas en bulk se reintentan individualmente con findByName
   * para aprovechar la búsqueda fuzzy.
   */
  async findByNameBulk(cardNames: string[]): Promise<Map<string, ScryfallCard>> {
    const result = new Map<string, ScryfallCard>();
    if (cardNames.length === 0) return result;

    const headers = {
      'User-Agent': 'NexusDeck/1.0 (MTG Proxy Automation Studio; contact@nexusdeck.local)',
      'Accept': 'application/json;q=0.9,*/*;q=0.8',
      'Content-Type': 'application/json',
    };

    // Normaliza el nombre para usar como clave (primera cara si tiene //)
    const normalize = (name: string) => name.split('//')[0].trim().toLowerCase();

    // Deduplica nombres para no enviar el mismo nombre dos veces
    const uniqueNames = [...new Set(cardNames.map(normalize))];
    const nameIndex = new Map<string, string>(); // normalizado → original
    for (const name of cardNames) {
      nameIndex.set(normalize(name), name);
    }

    // Divide en chunks de 75
    const chunks: string[][] = [];
    for (let i = 0; i < uniqueNames.length; i += BULK_CHUNK_SIZE) {
      chunks.push(uniqueNames.slice(i, i + BULK_CHUNK_SIZE));
    }

    const notFound: string[] = [];

    for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
      const chunk = chunks[chunkIdx];
      const identifiers = chunk.map((name) => ({ name }));

      this.logger.log(
        `Scryfall bulk fetch chunk ${chunkIdx + 1}/${chunks.length} — ${chunk.length} cards`,
      );

      try {
        const response = await firstValueFrom(
          this.httpService.post<{
            data: ScryfallCard[];
            not_found: { name: string }[];
          }>(`${this.baseUrl}/cards/collection`, { identifiers }, { headers }),
        );

        // Registrar las cartas encontradas
        for (const card of response.data.data) {
          const key = normalize(card.name);
          result.set(key, card);
        }

        // Registrar las no encontradas para reintento fuzzy
        for (const nf of response.data.not_found) {
          const key = normalize(nf.name);
          notFound.push(key);
          this.logger.warn(`Scryfall bulk: card not found — "${nf.name}", will retry fuzzy`);
        }
      } catch (error: unknown) {
        const err = error as { response?: { status?: number } };
        this.logger.error(
          `Scryfall bulk collection error (chunk ${chunkIdx + 1}): ${String(error)}`,
        );
        // Si falla el chunk entero, marcamos todas sus cartas para reintento individual
        if (err?.response?.status === 429) {
          this.logger.warn('Scryfall rate limit on bulk — waiting 2s before retry...');
          await new Promise((r) => setTimeout(r, 2000));
          chunkIdx--; // retry same chunk
          continue;
        }
        notFound.push(...chunk);
      }

      // Pausa entre chunks para respetar el rate limit (solo si hay más chunks)
      if (chunkIdx < chunks.length - 1) {
        await new Promise((r) => setTimeout(r, 200));
      }
    }

    // Reintento individual con fuzzy para las cartas no encontradas en bulk
    if (notFound.length > 0) {
      this.logger.log(`Retrying ${notFound.length} cards individually with fuzzy search...`);
      for (const normalizedName of notFound) {
        const originalName = nameIndex.get(normalizedName) ?? normalizedName;
        const card = await this.findByName(originalName);
        if (card) {
          result.set(normalizedName, card);
        }
        await new Promise((r) => setTimeout(r, 100));
      }
    }

    this.logger.log(
      `Scryfall bulk complete: ${result.size}/${uniqueNames.length} cards found`,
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
