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

@Injectable()
export class ScryfallService {
  private readonly logger = new Logger(ScryfallService.name);
  private readonly baseUrl = 'https://api.scryfall.com';

  constructor(private readonly httpService: HttpService) {}

  /**
   * Busca una carta por nombre exacto en Scryfall.
   * Maneja el rate limit de Scryfall (50-100ms entre requests recomendado).
   */
  async findByName(cardName: string): Promise<ScryfallCard | null> {
    try {
      const response = await firstValueFrom(
        this.httpService.get<ScryfallCard>(`${this.baseUrl}/cards/named`, {
          params: { exact: cardName },
        }),
      );
      return response.data;
    } catch (error: unknown) {
      const err = error as { response?: { status?: number } };
      if (err?.response?.status === 404) {
        // Algunos tokens o cartas especiales no están en Scryfall
        this.logger.warn(`Card not found in Scryfall: "${cardName}"`);
        return null;
      }
      this.logger.error(`Scryfall API error for "${cardName}": ${String(error)}`);
      return null;
    }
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
