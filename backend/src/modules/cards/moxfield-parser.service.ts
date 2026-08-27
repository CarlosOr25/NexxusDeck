import { Injectable, Logger } from '@nestjs/common';

/**
 * Representa una carta parseada desde el texto de Moxfield,
 * antes de enriquecerla con datos de Scryfall.
 */
export interface ParsedCard {
  /** Nombre de la carta (sin set code ni collector number) */
  name: string;
  /** Nombre oracle (sin sufijo [A] / [B]) */
  oracleName: string;
  /** Cantidad en el mazo (la misma carta puede repetirse con el mismo nombre) */
  quantity: number;
  /** true si es DFC detectado por '//' en el nombre */
  isPossiblyDfc: boolean;
  /** true si la línea viene de la sección "Tokens:" */
  isToken: boolean;
  /** Cara A o B si es DFC */
  dfcFace: 'A' | 'B' | 'NONE';
}

@Injectable()
export class MoxfieldParserService {
  private readonly logger = new Logger(MoxfieldParserService.name);

  /**
   * Parsea un texto en formato Moxfield y devuelve una lista plana de cartas.
   *
   * Formato soportado:
   *   "1 Sol Ring"
   *   "1 Sol Ring (CMR) 281"
   *   "1 Huntmaster of the Fells // Ravager of the Fells"
   *   "1 Huntmaster of the Fells // Ravager of the Fells (DKA) 140"
   *
   * Secciones ignoradas: "Commander:", "Companion:", "Sideboard:"
   * Sección Tokens: "Tokens:" → las cartas de esa sección se marcan como token.
   *
   * Edge Case DFC:
   *   Si el nombre contiene "//" se divide en dos filas:
   *   "Huntmaster of the Fells [A]" y "Ravager of the Fells [B]"
   */
  parse(rawDecklist: string): ParsedCard[] {
    const lines = rawDecklist
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const result: ParsedCard[] = [];
    let inTokenSection = false;

    for (const line of lines) {
      // ── Detectar secciones ──────────────────────────────────────────
      const sectionLower = line.toLowerCase();

      // Sección Tokens
      if (sectionLower.startsWith('tokens:') || sectionLower === 'tokens') {
        inTokenSection = true;
        continue;
      }
      // Otras secciones → reiniciar token flag
      if (
        sectionLower.startsWith('commander:') ||
        sectionLower.startsWith('companion:') ||
        sectionLower.startsWith('sideboard:') ||
        sectionLower.startsWith('maybeboard:') ||
        sectionLower.startsWith('deck:') ||
        sectionLower.startsWith('main:')
      ) {
        inTokenSection = false;
        continue;
      }
      // Líneas de sección vacías o comentarios
      if (line.startsWith('//') && !line.match(/^\d+\s+.+\/\/.+/)) continue;

      // ── Parsear línea de carta ──────────────────────────────────────
      // Regex: cantidad + nombre + (opcional) set code + collector number
      // Ej: "1 Sol Ring (CMR) 281"  →  qty=1, fullName="Sol Ring"
      const match = line.match(/^(\d+)\s+(.+?)(?:\s+\([A-Z0-9]+\)\s+\d+.*)?$/);
      if (!match) {
        this.logger.debug(`Skipping unrecognized line: "${line}"`);
        continue;
      }

      const quantity = parseInt(match[1], 10);
      const fullName = match[2].trim();

      // ── Edge Case: DFC (doble cara, contiene " // ") ────────────────
      if (fullName.includes(' // ')) {
        const [faceAName, faceBName] = fullName.split(' // ').map((s) => s.trim());

        for (let i = 0; i < quantity; i++) {
          // Cara A
          result.push({
            name: `${faceAName} [A]`,
            oracleName: faceAName,
            quantity: 1,
            isPossiblyDfc: true,
            isToken: inTokenSection,
            dfcFace: 'A',
          });

          // Cara B
          result.push({
            name: `${faceBName} [B]`,
            oracleName: faceBName,
            quantity: 1,
            isPossiblyDfc: true,
            isToken: inTokenSection,
            dfcFace: 'B',
          });
        }
      } else {
        // ── Carta regular ─────────────────────────────────────────────
        for (let i = 0; i < quantity; i++) {
          result.push({
            name: fullName,
            oracleName: fullName,
            quantity: 1,
            isPossiblyDfc: false,
            isToken: inTokenSection,
            dfcFace: 'NONE',
          });
        }
      }
    }

    this.logger.log(
      `Parsed ${result.length} card entries from decklist (${result.filter((c) => c.isToken).length} tokens, ${result.filter((c) => c.isPossiblyDfc).length} DFC faces)`,
    );

    return result;
  }
}
