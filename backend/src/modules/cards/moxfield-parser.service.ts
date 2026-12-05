import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  BadGatewayException,
} from '@nestjs/common';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

// Timeout máximo para peticiones a la API de Moxfield
const MOXFIELD_REQUEST_TIMEOUT_MS = 15_000;

/**
 * Representa una carta parseada desde el texto de Moxfield o la API de Moxfield,
 * antes de enriquecerla con datos de Scryfall.
 */
export interface ParsedCard {
  /** Nombre de la carta (sin set code ni collector number) */
  name: string;
  /** Nombre oracle (sin sufijo [A] / [B]) */
  oracleName: string;
  /** Cantidad en el mazo (la misma carta puede repetirse con el mismo nombre) */
  quantity: number;
  /** true si es DFC detectado por '//' en el nombre o layout DFC */
  isPossiblyDfc: boolean;
  /** true si la línea viene de la sección "Tokens:" o tiene set de tokens */
  isToken: boolean;
  /** true si es el comandante del mazo */
  isCommander: boolean;
  /** Cara A o B si es DFC */
  dfcFace: 'A' | 'B' | 'NONE';
  /** ID oficial exacto de Scryfall (si viene de la API de Moxfield) */
  scryfallId?: string;
  /** Código de set opcional (ej: 'tmsc', 'cmr') */
  setCode?: string;
  /** Número de coleccionista opcional (ej: '10', '281') */
  collectorNumber?: string;
}

export interface MoxfieldImportResult {
  name: string;
  cards: ParsedCard[];
  rawDecklist: string;
  cardCount: number;
  commanders: string[];
  tokensCount: number;
}

@Injectable()
export class MoxfieldParserService {
  private readonly logger = new Logger(MoxfieldParserService.name);

  constructor() {}

  /**
   * Extrae el ID público de un enlace de Moxfield o devuelve el ID directo.
   * Ej: "https://www.moxfield.com/decks/z9jv8D9e5kuyb87Z8B1P_g" -> "z9jv8D9e5kuyb87Z8B1P_g"
   */
  extractPublicId(urlOrId: string): string {
    const trimmed = urlOrId.trim();
    const urlMatch = trimmed.match(/moxfield\.com\/decks\/([A-Za-z0-9_-]+)/i);
    if (urlMatch && urlMatch[1]) {
      return urlMatch[1];
    }
    const idMatch = trimmed.match(/^[A-Za-z0-9_-]+$/);
    if (idMatch) {
      return trimmed;
    }
    throw new BadRequestException(`No se pudo extraer el ID del mazo de Moxfield de: "${urlOrId}"`);
  }

  /**
   * Descarga los datos completos de un mazo directamente de la API de Moxfield
   * usando el ID del mazo o la URL.
   * Entrega los scryfall_id exactos de la versión elegida por el usuario en Moxfield.
   *
   * NOTA: Moxfield (api2.moxfield.com) está protegido por Cloudflare y bloquea clientes
   * HTTP basados en Node.js (axios/fetch) por TLS fingerprinting (403 Forbidden).
   * Se utiliza curl con cabeceras de navegador y timeout para consultar con éxito.
   */
  async fetchFromUrl(urlOrId: string): Promise<MoxfieldImportResult> {
    const publicId = this.extractPublicId(urlOrId);
    this.logger.log(`Fetching deck from Moxfield API: publicId="${publicId}"`);

    const apiUrl = `https://api2.moxfield.com/v2/decks/all/${publicId}`;
    let rawData: any;
    try {
      const { stdout } = await execFileAsync(
        'curl',
        [
          '-s',
          apiUrl,
          '-H', 'authority: api2.moxfield.com',
          '-H', 'accept: application/json, text/plain, */*',
          '-H', 'origin: https://www.moxfield.com',
          '-H', 'referer: https://www.moxfield.com/',
          '-H', 'user-agent: Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
        ],
        {
          maxBuffer: 15 * 1024 * 1024,
          timeout: MOXFIELD_REQUEST_TIMEOUT_MS,
        },
      );

      rawData = JSON.parse(stdout);
      if (rawData?.status === 404 || rawData?.title === 'Not Found') {
        throw new NotFoundException(`Mazo de Moxfield con ID "${publicId}" no encontrado (verifica que sea público o que la URL sea correcta).`);
      }
    } catch (err: unknown) {
      if (err instanceof NotFoundException) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`Error al conectar con Moxfield API: ${msg}`);
      throw new BadGatewayException(
        `Error al conectar con Moxfield API. Verifica que la URL sea pública o pega la lista en la pestaña de texto.`,
      );
    }

    const deckName = (rawData.name || 'Moxfield Deck').trim();
    const result: ParsedCard[] = [];
    const rawDecklistLines: string[] = [];
    const commanderNames: string[] = [];

    // Helper para procesar entradas de cartas
    const processEntry = (
      name: string,
      item: any,
      isCommander: boolean,
      isToken: boolean,
    ) => {
      const card = item.card;
      if (!card) return;

      const qty = item.quantity || 1;
      const cardFullName = card.name || name;
      const setCode = card.set ? String(card.set).toLowerCase() : undefined;
      const collectorNumber = card.cn ? String(card.cn) : undefined;
      const scryfallId = card.scryfall_id || undefined;
      const isDfc =
        card.layout === 'transform' ||
        card.layout === 'modal_dfc' ||
        (card.card_faces && card.card_faces.length > 1) ||
        cardFullName.includes(' // ');

      // Línea para rawDecklist
      const setInfo = setCode ? ` (${setCode.toUpperCase()}) ${collectorNumber || ''}` : '';
      rawDecklistLines.push(`${qty} ${cardFullName}${setInfo}`);

      if (isCommander) {
        commanderNames.push(cardFullName);
      }

      if (isDfc && cardFullName.includes(' // ')) {
        const [faceAName, faceBName] = cardFullName.split(' // ').map((s: string) => s.trim());
        for (let i = 0; i < qty; i++) {
          result.push({
            name: `${faceAName} [A]`,
            oracleName: faceAName,
            quantity: 1,
            isPossiblyDfc: true,
            isToken,
            isCommander,
            dfcFace: 'A',
            scryfallId,
            setCode,
            collectorNumber,
          });
          result.push({
            name: `${faceBName} [B]`,
            oracleName: faceBName,
            quantity: 1,
            isPossiblyDfc: true,
            isToken,
            isCommander,
            dfcFace: 'B',
            scryfallId,
            setCode,
            collectorNumber,
          });
        }
      } else {
        for (let i = 0; i < qty; i++) {
          result.push({
            name: cardFullName,
            oracleName: cardFullName.split(' // ')[0].trim(),
            quantity: 1,
            isPossiblyDfc: isDfc,
            isToken,
            isCommander,
            dfcFace: 'NONE',
            scryfallId,
            setCode,
            collectorNumber,
          });
        }
      }
    };

    // 1. Procesar Comandantes
    if (rawData.commanders) {
      for (const [name, item] of Object.entries(rawData.commanders)) {
        processEntry(name, item, true, false);
      }
    }

    // 2. Procesar Mainboard
    if (rawData.mainboard) {
      for (const [name, item] of Object.entries(rawData.mainboard)) {
        processEntry(name, item, false, false);
      }
    }

    // 3. Procesar Companions
    if (rawData.companions) {
      for (const [name, item] of Object.entries(rawData.companions)) {
        processEntry(name, item, false, false);
      }
    }

    // 4. Procesar Tokens
    let tokensCount = 0;
    if (rawData.tokens) {
      rawDecklistLines.push('\nTokens:');
      for (const [name, item] of Object.entries(rawData.tokens)) {
        tokensCount += (item as any).quantity || 1;
        processEntry(name, item, false, true);
      }
    }

    this.logger.log(
      `Moxfield import for "${deckName}": ${result.length} cards extracted (${commanderNames.length} commanders, ${tokensCount} tokens)`,
    );

    return {
      name: deckName,
      cards: result,
      rawDecklist: rawDecklistLines.join('\n'),
      cardCount: result.length,
      commanders: commanderNames,
      tokensCount,
    };
  }

  /**
   * Parsea un texto en formato Moxfield y devuelve una lista plana de cartas.
   *
   * Formatos soportados:
   *   "1 Sol Ring"
   *   "1 Sol Ring (CMR) 281"
   *   "1 Ape Villain [TMSC] {10}"
   *   "1 Delver of Secrets // Insectile Aberration [MID] {56}"
   *   "1 Loki, the Deceiver" (separado al final por salto de línea como Comandante)
   */
  parse(rawDecklist: string): ParsedCard[] {
    const rawBlocks = rawDecklist.split(/\n\s*\n/).map((b) => b.trim()).filter((b) => b.length > 0);
    const result: ParsedCard[] = [];

    // Si hay múltiples bloques y no hay encabezados explícitos:
    // Si el último bloque tiene 1 o 2 cartas y el bloque previo tiene muchas, el último es el Comandante
    // (A MENOS que el último bloque sea de Tokens).
    let lastBlockIsCommander = false;
    let firstBlockIsCommander = false;

    if (rawBlocks.length >= 2) {
      const lastBlockText = rawBlocks[rawBlocks.length - 1].toLowerCase();
      const firstBlockText = rawBlocks[0].toLowerCase();
      const lastBlockIsTokenBlock =
        lastBlockText.includes('token') ||
        lastBlockText.includes('[t') ||
        lastBlockText.includes('(t');

      const lastBlockLines = rawBlocks[rawBlocks.length - 1]
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0 && !l.startsWith('//'));
      const firstBlockLines = rawBlocks[0]
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0 && !l.startsWith('//'));

      if (!lastBlockIsTokenBlock && lastBlockLines.length <= 2 && lastBlockLines.length > 0 && rawDecklist.length > 200) {
        lastBlockIsCommander = true;
      } else if (firstBlockLines.length <= 2 && firstBlockLines.length > 0 && rawDecklist.length > 200) {
        firstBlockIsCommander = true;
      }
    }

    let currentSection: 'MAIN' | 'COMMANDER' | 'TOKENS' = 'MAIN';

    for (let blockIdx = 0; blockIdx < rawBlocks.length; blockIdx++) {
      const block = rawBlocks[blockIdx];
      const isCommanderBlock =
        (lastBlockIsCommander && blockIdx === rawBlocks.length - 1) ||
        (firstBlockIsCommander && blockIdx === 0);

      const lines = block.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);

      for (const line of lines) {
        const sectionLower = line.toLowerCase();

        // ── Detectar encabezados de secciones ────────────────────────
        if (
          sectionLower.startsWith('tokens:') ||
          sectionLower === 'tokens' ||
          sectionLower.startsWith('token (') ||
          sectionLower.startsWith('tokens (')
        ) {
          currentSection = 'TOKENS';
          continue;
        }
        if (
          sectionLower.startsWith('commander:') ||
          sectionLower === 'commander' ||
          sectionLower.startsWith('commander (') ||
          sectionLower.startsWith('comandante')
        ) {
          currentSection = 'COMMANDER';
          continue;
        }
        if (
          sectionLower.startsWith('companion:') ||
          sectionLower.startsWith('sideboard:') ||
          sectionLower.startsWith('maybeboard:') ||
          sectionLower.startsWith('deck:') ||
          sectionLower.startsWith('main:') ||
          sectionLower.startsWith('creature') ||
          sectionLower.startsWith('instant') ||
          sectionLower.startsWith('sorcery') ||
          sectionLower.startsWith('artifact') ||
          sectionLower.startsWith('enchantment') ||
          sectionLower.startsWith('land')
        ) {
          currentSection = 'MAIN';
          continue;
        }

        // Líneas vacías o comentarios puros
        if (line.startsWith('//') && !line.match(/^\d+\s+.+\/\/.+/)) continue;

        // ── Parsear línea de carta ───────────────────────────────────
        // Soporta [SET] {NUM}, (SET) NUM, [SET], (SET), o solo nombre
        const match = line.match(
          /^(\d+)\s+(.+?)(?:\s+(?:\[([A-Za-z0-9_-]+)\]|\(([A-Za-z0-9_-]+)\))(?:\s*(?:\{([A-Za-z0-9_-]+)\}|([A-Za-z0-9_-]+)))?.*)?$/,
        );

        if (!match) {
          this.logger.debug(`Skipping unrecognized line: "${line}"`);
          continue;
        }

        const quantity = parseInt(match[1], 10) || 1;
        const fullName = match[2].trim();
        const setCode = (match[3] || match[4] || '').toLowerCase() || undefined;
        const collectorNumber = match[5] || match[6] || undefined;

        // Token detection: es token si está en sección Tokens, si el set empieza con "t" (ej. tmsc, tmsh, tspm), o si el nombre lo indica
        const isToken =
          currentSection === 'TOKENS' ||
          (!!setCode && setCode.startsWith('t')) ||
          fullName.toLowerCase().includes('token');

        // Un token NUNCA es comandante
        const isCommander = !isToken && (isCommanderBlock || currentSection === 'COMMANDER');

        // ── Edge Case: DFC (doble cara, contiene " // ") ────────────
        if (fullName.includes(' // ')) {
          const [faceAName, faceBName] = fullName.split(' // ').map((s) => s.trim());

          for (let i = 0; i < quantity; i++) {
            // Cara A
            result.push({
              name: `${faceAName} [A]`,
              oracleName: faceAName,
              quantity: 1,
              isPossiblyDfc: true,
              isToken,
              isCommander,
              dfcFace: 'A',
              setCode,
              collectorNumber,
            });

            // Cara B
            result.push({
              name: `${faceBName} [B]`,
              oracleName: faceBName,
              quantity: 1,
              isPossiblyDfc: true,
              isToken,
              isCommander,
              dfcFace: 'B',
              setCode,
              collectorNumber,
            });
          }
        } else {
          // ── Carta regular / Token ──────────────────────────────────
          for (let i = 0; i < quantity; i++) {
            result.push({
              name: fullName,
              oracleName: fullName,
              quantity: 1,
              isPossiblyDfc: false,
              isToken,
              isCommander,
              dfcFace: 'NONE',
              setCode,
              collectorNumber,
            });
          }
        }
      }
    }

    this.logger.log(
      `Parsed ${result.length} card entries from decklist (${result.filter((c) => c.isCommander).length} commander, ${result.filter((c) => c.isToken).length} tokens, ${result.filter((c) => c.isPossiblyDfc).length} DFC faces)`,
    );

    return result;
  }
}

