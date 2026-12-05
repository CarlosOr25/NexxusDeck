import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { MoxfieldParserService, ParsedCard } from '../cards/moxfield-parser.service';
import { ScryfallService, ScryfallBulkIdentifier } from '../scryfall/scryfall.service';
import { VlmService, VLM_MODEL_MAP, isGeminiQuotaError } from '../vlm/vlm.service';
import { ForgeService } from '../forge/forge.service';
import { CreateDeckDto } from './dto/create-deck.dto';
import { CardStatus, CardType, DeckStatus, DfcFace, GenerationStatus, Prisma, VlmModel } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { ConfigService } from '@nestjs/config';

// ── Constantes de configuración del servicio ─────────────────────────────────────
/** Delay entre cartas en el loop de Gemini para no saturar la quota */
const VLM_INTER_CARD_DELAY_MS = 2_000;
/** Batch máximo de imágenes por carta en Forge SD (Forge limita a 4 por request) */
const MAX_FORGE_BATCH_SIZE = 4;
/** Prompt negativo por defecto si el forgeConfig no tiene uno definido */
const DEFAULT_NEGATIVE_PROMPT =
  'worst quality, low quality, bad anatomy, text, watermark, signature';


export interface PromptQueueSnapshot {
  running: boolean;
  activeCardId: string | null;
  queuedCardIds: string[];
  processed: number;
  failed: number;
  autoRender: boolean;
  quotaExceeded: {
    model: string;
    message: string;
    remainingCardIds: string[];
  } | null;
}

export interface RenderQueueSnapshot {
  running: boolean;
  activeCardId: string | null;
  queuedCardIds: string[];
  rendered: number;
  failed: number;
  waitingForPrompts: boolean;
}

export interface DeckQueueState {
  promptQueue: PromptQueueSnapshot;
  renderQueue: RenderQueueSnapshot;
}

interface InternalPromptState {
  running: boolean;
  activeCardId: string | null;
  queue: string[];
  processed: number;
  failed: number;
  cancelled: boolean;
  cancelledCardIds: Set<string>;
  autoRender: boolean;
  quotaExceeded: {
    model: string;
    message: string;
    remainingCardIds: string[];
  } | null;
}

interface InternalRenderState {
  running: boolean;
  activeCardId: string | null;
  queue: string[];
  rendered: number;
  failed: number;
  cancelled: boolean;
  cancelledCardIds: Set<string>;
  waitingForPrompts: boolean;
}

@Injectable()
export class DecksService implements OnModuleInit {
  private readonly logger = new Logger(DecksService.name);
  private readonly promptStates = new Map<string, InternalPromptState>();
  private readonly renderStates = new Map<string, InternalRenderState>();
  private forgeLock: Promise<void> = Promise.resolve();

  constructor(
    private readonly prisma: PrismaService,
    private readonly moxfieldParser: MoxfieldParserService,
    private readonly scryfallService: ScryfallService,
    private readonly vlmService: VlmService,
    private readonly forgeService: ForgeService,
    private readonly config: ConfigService,
  ) {}

  private getOrCreatePromptState(deckId: string): InternalPromptState {
    let state = this.promptStates.get(deckId);
    if (!state) {
      state = {
        running: false,
        activeCardId: null,
        queue: [],
        processed: 0,
        failed: 0,
        cancelled: false,
        cancelledCardIds: new Set<string>(),
        autoRender: false,
        quotaExceeded: null,
      };
      this.promptStates.set(deckId, state);
    }
    return state;
  }

  private getOrCreateRenderState(deckId: string): InternalRenderState {
    let state = this.renderStates.get(deckId);
    if (!state) {
      state = {
        running: false,
        activeCardId: null,
        queue: [],
        rendered: 0,
        failed: 0,
        cancelled: false,
        cancelledCardIds: new Set<string>(),
        waitingForPrompts: false,
      };
      this.renderStates.set(deckId, state);
    }
    return state;
  }

  getDeckQueueState(deckId: string): DeckQueueState {
    const p = this.promptStates.get(deckId);
    const r = this.renderStates.get(deckId);
    return {
      promptQueue: {
        running: p?.running ?? false,
        activeCardId: p?.activeCardId ?? null,
        queuedCardIds: p ? [...p.queue] : [],
        processed: p?.processed ?? 0,
        failed: p?.failed ?? 0,
        autoRender: p?.autoRender ?? false,
        quotaExceeded: p?.quotaExceeded ?? null,
      },
      renderQueue: {
        running: r?.running ?? false,
        activeCardId: r?.activeCardId ?? null,
        queuedCardIds: r ? [...r.queue] : [],
        rendered: r?.rendered ?? 0,
        failed: r?.failed ?? 0,
        waitingForPrompts: r?.waitingForPrompts ?? false,
      },
    };
  }

  /**
   * Serializa el acceso a la GPU local de Forge SD para evitar llamadas txt2img simultáneas
   * incluso si el usuario dispara renders en más de un mazo a la vez.
   */
  private async withForgeLock<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const nextLock = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prevLock = this.forgeLock;
    this.forgeLock = prevLock.then(() => nextLock);
    await prevLock;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  /**
   * Sincroniza deck.status en BD según el estado real de ambas colas concurrentes.
   */
  private async syncDeckStatus(deckId: string): Promise<DeckStatus> {
    const p = this.promptStates.get(deckId);
    const r = this.renderStates.get(deckId);

    let nextStatus: DeckStatus;
    if (r?.running) {
      nextStatus = DeckStatus.RENDERING;
    } else if (p?.running) {
      nextStatus = DeckStatus.VLM_PROMPTING;
    } else {
      const [totalCards, pendingCount, unrenderedCount] = await Promise.all([
        this.prisma.card.count({ where: { deckId } }),
        this.prisma.card.count({ where: { deckId, status: CardStatus.PENDING } }),
        this.prisma.card.count({
          where: {
            deckId,
            status: { notIn: [CardStatus.GENERATED, CardStatus.APPROVED] },
          },
        }),
      ]);
      if (totalCards > 0 && unrenderedCount === 0) {
        nextStatus = DeckStatus.READY_FOR_REVIEW;
      } else if (pendingCount === 0) {
        nextStatus = DeckStatus.PARSED;
      } else {
        nextStatus = DeckStatus.PARSED;
      }
    }

    await this.prisma.deck
      .update({
        where: { id: deckId },
        data: { status: nextStatus },
      })
      .catch(() => {});

    return nextStatus;
  }

  /**
   * Resuelve la ruta absoluta del directorio de storage desde la configuración.
   * Centraliza la resolución para evitar código duplicado en múltiples métodos.
   */
  private getStoragePath(): string {
    const rawPath = this.config.get<string>('STORAGE_PATH') ?? './storage';
    return path.isAbsolute(rawPath)
      ? rawPath
      : path.resolve(process.cwd(), '..', rawPath.replace(/^\.[\/\\]/, ''));
  }

  /**
   * Al iniciar el servidor, limpia cualquier carta que quedó atascada en
   * GENERATING (ej. reinicio del servidor mid-render) devolviéndolas a
   * VLM_PROMPTED para que puedan renderizarse de nuevo.
   */
  async onModuleInit() {
    const stuck = await this.prisma.card.updateMany({
      where: { status: CardStatus.GENERATING },
      data: { status: CardStatus.VLM_PROMPTED },
    });
    if (stuck.count > 0) {
      this.logger.warn(
        `Startup cleanup: ${stuck.count} card(s) were stuck in GENERATING — reset to VLM_PROMPTED`,
      );
    }
    const stuckDecks = await this.prisma.deck.updateMany({
      where: { status: { in: [DeckStatus.VLM_PROMPTING, DeckStatus.RENDERING] } },
      data: { status: DeckStatus.PARSED },
    });
    if (stuckDecks.count > 0) {
      this.logger.warn(
        `Startup cleanup: ${stuckDecks.count} deck(s) were stuck in active processing — reset to PARSED`,
      );
    }
  }

  /**
   * Consulta los datos completos de un mazo directamente desde la API de Moxfield.
   */
  async importMoxfield(url: string) {
    return this.moxfieldParser.fetchFromUrl(url);
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Creación de Mazo
  //  1. Parsea rawDecklist o importa desde Moxfield URL
  //  2. Enriquece con Scryfall (nombre, tipo, colores, artCropUrl, DFC)
  //  3. Persiste Deck + Cards en una transacción
  // ────────────────────────────────────────────────────────────────────────────
  async create(dto: CreateDeckDto) {
    // Cargar el ForgePreset por defecto si no se envía forgeConfig
    let forgeConfig = dto.forgeConfig as Prisma.InputJsonValue | undefined;
    if (!forgeConfig) {
      const defaultPreset = await this.prisma.forgePreset.findFirst({
        where: { isDefault: true },
      });
      forgeConfig = (defaultPreset?.config as Prisma.InputJsonValue) ?? {};
    }

    let deckName = dto.name;
    let rawDecklist = dto.rawDecklist || '';
    let parsedCards: ParsedCard[] = [];

    // Si viene moxfieldUrl, obtener directamente desde la API de Moxfield con sus scryfall_ids
    if (dto.moxfieldUrl) {
      const moxfieldData = await this.moxfieldParser.fetchFromUrl(dto.moxfieldUrl);
      parsedCards = moxfieldData.cards;
      if (!deckName || deckName.trim() === '') {
        deckName = moxfieldData.name;
      }
      if (!rawDecklist || rawDecklist.trim() === '') {
        rawDecklist = moxfieldData.rawDecklist;
      }

      // Si el usuario proporcionó una lista de tokens personalizada, reemplazar/añadir tokens explícitos
      if (dto.tokensList && dto.tokensList.trim().length > 0) {
        // Remover tokens previos del enlace si el usuario especificó su propia lista exacta de tokens
        const nonTokens = parsedCards.filter((c) => !c.isToken);
        const customTokens = this.moxfieldParser.parse("Tokens:\n" + dto.tokensList.trim());
        customTokens.forEach((c) => { c.isToken = true; c.isCommander = false; });
        parsedCards = [...nonTokens, ...customTokens];
        rawDecklist += `\n\nTokens:\n${dto.tokensList.trim()}`;
      }
    } else {
      let fullText = rawDecklist;
      if (dto.tokensList && dto.tokensList.trim().length > 0) {
        fullText += `\n\nTokens:\n${dto.tokensList.trim()}`;
      }
      parsedCards = this.moxfieldParser.parse(fullText);
    }

    // 1. Crear el Deck en estado DRAFT primero (para tener el ID)
    const deck = await this.prisma.deck.create({
      data: {
        name: deckName,
        vlmMasterPrompt: dto.vlmMasterPrompt,
        vlmModel: dto.vlmModel,
        rawDecklist,
        forgeConfig,
        status: DeckStatus.DRAFT,
      },
    });

    this.logger.log(`Deck created: "${deck.name}" (${deck.id}). Enriching ${parsedCards.length} cards with Scryfall...`);

    // 3. Enriquecer con Scryfall + calcular order_index
    //    Orden Proxyshop:
    //    - Comandante(s): 1..C
    //    - Cartas regulares (no DFC, no Token, no Comandante): C+1..N
    //    - DFC Cara B y Tokens: al final (N+1..)
    const commanderCards = parsedCards.filter((c) => c.isCommander);
    const regularCards = parsedCards.filter((c) => !c.isCommander && !c.isToken && c.dfcFace !== 'B');
    const specialCards = parsedCards.filter((c) => !c.isCommander && (c.isToken || c.dfcFace === 'B'));
    const orderedParsed = [...commanderCards, ...regularCards, ...specialCards];

    // Fetch con identificadores enriquecidos (id exacto de Scryfall, nombre, set, collector_number).
    // Para DFC, Cara A y Cara B comparten el mismo scryfallId. Deduplicamos usando ese ID o
    // set:collector_number para no enviar el mismo identificador dos veces a Scryfall.
    const seenIdentifierKeys = new Set<string>();
    const identifiers = orderedParsed
      .map((c) => {
        const dedupeKey =
          c.scryfallId
            ? c.scryfallId.toLowerCase()
            : c.setCode && c.collectorNumber
              ? `${c.setCode.toLowerCase()}:${c.collectorNumber.toLowerCase()}`
              : c.oracleName.split('//')[0].trim().toLowerCase();
        if (seenIdentifierKeys.has(dedupeKey)) return null; // DFC Cara B ya fue enviada con Cara A
        seenIdentifierKeys.add(dedupeKey);
        return { id: c.scryfallId, name: c.oracleName, set: c.setCode, collector_number: c.collectorNumber };
      })
      .filter(Boolean) as { id?: string; name: string; set?: string; collector_number?: string }[];

    const scryfallMap = await this.scryfallService.findByNameBulk(identifiers);

    const cardCreateData: Prisma.CardCreateManyInput[] = [];
    let orderIndex = 1;

    for (const parsed of orderedParsed) {
      // Lookup O(1) en el mapa bulk.
      // Para DFC Cara B: su scryfallId o set:num coincide con Cara A — el registro ya existe en el mapa.
      const setKey =
        parsed.setCode && parsed.collectorNumber
          ? `${parsed.setCode.toLowerCase()}:${parsed.collectorNumber.toLowerCase()}`
          : null;
      const normalizedName = parsed.oracleName.split('//')[0].trim().toLowerCase();
      const scryfallData =
        (parsed.scryfallId ? scryfallMap.get(parsed.scryfallId.toLowerCase()) : null) ??
        (setKey ? scryfallMap.get(setKey) : null) ??
        scryfallMap.get(normalizedName) ??
        null;

      // Determinar tipo de carta
      let cardType: CardType = CardType.SPELL;
      let colors: string[] = [];
      let typeLine = '';
      let scryfallId: string | undefined;
      let artCropUrl: string | undefined;
      let isToken = parsed.isToken;
      let isDfc = parsed.isPossiblyDfc;

      if (scryfallData) {
        cardType = this.scryfallService.mapCardType(scryfallData.type_line);
        colors = this.scryfallService.getColors(scryfallData);
        typeLine = scryfallData.type_line;
        scryfallId = scryfallData.id;
        if (scryfallData.layout === 'token' || typeLine.toLowerCase().includes('token')) {
          cardType = CardType.TOKEN;
          isToken = true;
        }
        const scryfallIsDfc = this.scryfallService.isDfc(scryfallData.layout) || !!(scryfallData.card_faces && scryfallData.card_faces.length > 1);
        if (scryfallIsDfc) {
          isDfc = true;
        }

        // Para DFC cuya cara fue parseada como NONE (importación por texto sin "//"),
        // Scryfall no tiene image_uris en la raíz — solo en card_faces[].
        // En ese caso forzamos la cara A (index 0) para obtener el art_crop.
        const effectiveFace = (scryfallIsDfc && parsed.dfcFace === 'NONE') ? 'A' : parsed.dfcFace;
        artCropUrl =
          this.scryfallService.getArtCropUrl(
            scryfallData,
            effectiveFace === 'NONE' ? 'NONE' : effectiveFace,
          ) ?? undefined;

        // Logging DFC enrichment (debug level para no contaminar logs de producción)
        if (scryfallIsDfc || parsed.isPossiblyDfc) {
          this.logger.debug(
            `[DFC] "${parsed.name}" parsedFace=${parsed.dfcFace} effectiveFace=${effectiveFace} layout=${scryfallData.layout} artCrop=${artCropUrl ? 'OK' : 'NULL'}`,
          );
        }
      } else {
        // Fallback si Scryfall no la encuentra (tokens especiales, etc.)
        typeLine = parsed.isToken ? 'Token' : 'Unknown';
        if (parsed.isToken) cardType = CardType.TOKEN;
        if (parsed.isPossiblyDfc) {
          this.logger.debug(
            `[DFC] "${parsed.name}" NOT FOUND in Scryfall. oracleName="${parsed.oracleName}" scryfallId=${parsed.scryfallId}`,
          );
        }
      }

      // Override: tokens siempre son TOKEN
      if (parsed.isToken) cardType = CardType.TOKEN;

      cardCreateData.push({
        deckId: deck.id,
        name: parsed.name,
        oracleName: parsed.oracleName,
        typeLine,
        cardType,
        colors,
        isDfc,
        dfcFace: parsed.dfcFace as DfcFace,
        isToken,
        isCommander: parsed.isCommander,
        orderIndex: orderIndex++,
        scryfallId,
        artCropUrl,
        status: CardStatus.PENDING,
      });
    }

    // 4. Insertar todas las cartas + actualizar estado del deck en transacción
    await this.prisma.$transaction([
      this.prisma.card.createMany({ data: cardCreateData }),
      this.prisma.deck.update({
        where: { id: deck.id },
        data: { status: DeckStatus.PARSED },
      }),
    ]);

    this.logger.log(
      `Deck "${deck.name}" parsed: ${cardCreateData.length} cards created.`,
    );

    return this.findOne(deck.id);
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Listar todos los mazos (sin cartas para mantener la respuesta ligera)
  // ────────────────────────────────────────────────────────────────────────────
  async findAll() {
    return this.prisma.deck.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { cards: true } },
      },
    });
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Obtener un mazo con sus cartas ordenadas
  // ────────────────────────────────────────────────────────────────────────────
  async findOne(id: string) {
    const deck = await this.prisma.deck.findUnique({
      where: { id },
      include: {
        cards: {
          orderBy: { orderIndex: 'asc' },
          include: {
            generations: {
              orderBy: { createdAt: 'asc' },
            },
            _count: { select: { generations: true } },
          },
        },
        _count: { select: { cards: true } },
      },
    });

    if (!deck) throw new NotFoundException(`Deck with id "${id}" not found`);
    return {
      ...deck,
      queueState: this.getDeckQueueState(id),
    };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Eliminar un mazo (cascade elimina cartas y generaciones)
  // ────────────────────────────────────────────────────────────────────────────
  async remove(id: string) {
    await this.findOne(id); // throws 404 if not found
    await this.cancelDeck(id, 'all').catch(() => {});
    this.promptStates.delete(id);
    this.renderStates.delete(id);
    await this.prisma.deck.delete({ where: { id } });
    return { message: `Deck "${id}" deleted successfully` };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Generar Prompts Danbooru con Gemini VLM (Cola Concurrente + Modo Pipeline)
  //  Encola las cartas en segundo plano y responde inmediatamente para poder
  //  ejecutar Prompts y Renderizado en Forge SD al mismo tiempo.
  // ────────────────────────────────────────────────────────────────────────────
  async generatePrompts(deckId: string, cardIds?: string[], autoRender = false) {
    const cardFilter: Prisma.CardWhereInput =
      cardIds && cardIds.length > 0
        ? { id: { in: cardIds }, deckId }
        : { deckId, status: { in: [CardStatus.PENDING] } };

    const deck = await this.prisma.deck.findUnique({
      where: { id: deckId },
      include: {
        cards: {
          where: cardFilter,
          orderBy: { orderIndex: 'asc' },
          select: { id: true, name: true },
        },
      },
    });

    if (!deck) throw new NotFoundException(`Deck with id "${deckId}" not found`);

    // En modo Pipeline sin cardIds explícitos, también encolamos de inmediato las cartas
    // que ya tenían prompt listo (VLM_PROMPTED / REJECTED) para que Forge arranque sin esperar.
    let prePromptedQueued = 0;
    if (autoRender && (!cardIds || cardIds.length === 0)) {
      const readyToRender = await this.prisma.card.findMany({
        where: {
          deckId,
          status: { in: [CardStatus.VLM_PROMPTED, CardStatus.REJECTED] },
          generations: { some: { danbooruPrompt: { not: '' } } },
        },
        orderBy: { orderIndex: 'asc' },
        select: { id: true },
      });
      if (readyToRender.length > 0) {
        prePromptedQueued = this.enqueueCardsForRender(
          deckId,
          readyToRender.map((c) => c.id),
        );
      }
    }

    const pState = this.getOrCreatePromptState(deckId);
    const rState = this.renderStates.get(deckId);

    // Evitar encolar duplicados o cartas que están renderizándose en este instante
    const existingPromptIds = new Set<string>([
      ...pState.queue,
      ...(pState.activeCardId ? [pState.activeCardId] : []),
    ]);

    const newIds: string[] = [];
    for (const c of deck.cards) {
      if (existingPromptIds.has(c.id)) continue;
      if (rState?.activeCardId === c.id) {
        this.logger.warn(`Skipping "${c.name}" from prompt queue because it is currently rendering in Forge`);
        continue;
      }
      newIds.push(c.id);
    }

    if (!pState.running) {
      pState.processed = 0;
      pState.failed = 0;
      pState.cancelled = false;
      pState.cancelledCardIds.clear();
      pState.quotaExceeded = null;
      pState.autoRender = !!autoRender;
    } else {
      if (autoRender) pState.autoRender = true;
      pState.quotaExceeded = null;
    }

    pState.queue.push(...newIds);

    if (pState.queue.length === 0 && !pState.running) {
      return {
        message:
          prePromptedQueued > 0
            ? `No hay cartas pendientes de prompt; se encolaron ${prePromptedQueued} carta(s) listas en Forge SD.`
            : 'No target cards found to process',
        started: prePromptedQueued > 0,
        queuedCount: 0,
        prePromptedQueued,
        autoRender: !!autoRender,
        processed: 0,
        failed: 0,
        queueState: this.getDeckQueueState(deckId),
      };
    }

    if (!pState.running) {
      pState.running = true;
      await this.syncDeckStatus(deckId);
      void this.runPromptWorker(deckId).catch((err) => {
        this.logger.error(`Unhandled error in prompt worker for deck "${deckId}": ${String(err)}`);
      });
    }

    this.logger.log(
      `Prompt queue updated for deck "${deck.name}": +${newIds.length} card(s) (total queued: ${pState.queue.length}, autoRender: ${pState.autoRender})`,
    );

    return {
      message: pState.autoRender
        ? `Pipeline iniciado: ${newIds.length} carta(s) en cola de prompts con auto-render en Forge.`
        : `Cola de prompts iniciada: ${newIds.length} carta(s) en proceso.`,
      started: true,
      queuedCount: newIds.length,
      prePromptedQueued,
      autoRender: pState.autoRender,
      queueState: this.getDeckQueueState(deckId),
    };
  }

  /**
   * Worker asíncrono de la cola de prompts (Gemini VLM).
   * Corre de forma completamente independiente de la cola de Forge SD.
   */
  private async runPromptWorker(deckId: string): Promise<void> {
    const pState = this.getOrCreatePromptState(deckId);

    try {
      // Pre-calcular conteo de copias y semillas Fisher-Yates para todo el mazo
      const allDeckCards = await this.prisma.card.findMany({
        where: { deckId },
        orderBy: { orderIndex: 'asc' },
        select: { id: true, name: true },
      });

      const cardTotalMap: Record<string, number> = {};
      const cardOccurrenceMap: Record<string, number> = {};
      allDeckCards.forEach((c) => {
        cardTotalMap[c.name] = (cardTotalMap[c.name] || 0) + 1;
      });

      const cardCopyIndexMap: Record<string, number> = {};
      allDeckCards.forEach((c) => {
        const occ = (cardOccurrenceMap[c.name] || 0) + 1;
        cardOccurrenceMap[c.name] = occ;
        cardCopyIndexMap[c.id] = occ;
      });

      const shuffledSeedIndicesA = this.buildShuffledSeedIndices(allDeckCards.length);
      const shuffledSeedIndicesB = this.buildShuffledSeedIndices(allDeckCards.length);
      const cardSeedMap: Record<string, [number, number]> = {};
      allDeckCards.forEach((c, idx) => {
        const seedA = shuffledSeedIndicesA[idx];
        let seedB = shuffledSeedIndicesB[idx];
        if (seedB === seedA) {
          seedB = (seedA % 999) + 1;
        }
        cardSeedMap[c.id] = [seedA, seedB];
      });

      while (pState.queue.length > 0) {
        if (pState.cancelled) {
          pState.queue = [];
          this.logger.log(`VLM prompt worker cancelled for deck "${deckId}" by user`);
          break;
        }

        const cardId = pState.queue.shift()!;
        if (pState.cancelledCardIds.has(cardId)) {
          pState.cancelledCardIds.delete(cardId);
          this.logger.log(`Skipping cancelled card "${cardId}" in VLM prompting`);
          continue;
        }

        pState.activeCardId = cardId;

        // Leer configuración fresca del mazo (permite cambiar de modelo en vivo)
        const deck = await this.prisma.deck.findUnique({
          where: { id: deckId },
          select: { name: true, vlmMasterPrompt: true, vlmModel: true, forgeConfig: true },
        });
        if (!deck) break;

        const card = await this.prisma.card.findUnique({ where: { id: cardId } });
        if (!card) {
          pState.activeCardId = null;
          continue;
        }

        const forgeConfig = (deck.forgeConfig as Record<string, unknown>) ?? {};
        const negativePrompt = (forgeConfig?.negative_prompt as string) ?? '';
        const chatContext = {
          vlmMasterPrompt: deck.vlmMasterPrompt,
          modelName: VLM_MODEL_MAP[deck.vlmModel] ?? 'google/gemini-4-hydrogen',
        };

        try {
          // 1. Descargar art_crop a disco si tiene URL
          let localImagePath: string | null = card.localArtCropPath;
          if (!localImagePath && card.artCropUrl) {
            localImagePath = await this.vlmService.downloadArtCrop(
              card.artCropUrl,
              deckId,
              card.id,
            );
            await this.prisma.card.update({
              where: { id: card.id },
              data: { localArtCropPath: localImagePath },
            });
          }

          if (!localImagePath) {
            this.logger.warn(`Card "${card.name}" has no art crop URL — skipping VLM`);
            pState.activeCardId = null;
            continue;
          }

          const totalCopies = cardTotalMap[card.name] || 1;
          const copyIndex = cardCopyIndexMap[card.id] || 1;
          const [seedIndex1, seedIndex2] = cardSeedMap[card.id] ?? [1, 2];

          const isBasicLand =
            card.cardType === CardType.BASIC_LAND ||
            ['island', 'mountain', 'swamp', 'plains', 'forest'].includes(card.name.trim().toLowerCase());
          const isToken = card.cardType === CardType.TOKEN;

          let variationDirective = `Seed Index 1: ${seedIndex1}. Seed Index 2: ${seedIndex2}.`;

          if (isToken) {
            const creatureType = card.typeLine ? card.typeLine : 'Token';
            variationDirective += ` CONTEXTO: Esta carta es un TOKEN de criatura (${creatureType}) del mazo "${deck.name}".`;
            variationDirective += ` REGLA DE FONDO: El fondo debe reflejar el hábitat y ambiente natural de esta criatura (${card.name}), extraído de la ilustración de origen. NUNCA uses fondos genéricos, blancos, o de tierra básica. El fondo debe ser temáticamente coherente con el tipo de criatura: su mundo, su hábitat, su ambiente.`;
            if (totalCopies > 1) {
              variationDirective += `\n\n${this.getCopyVariationProfile(copyIndex, totalCopies, card.name)}`;
            }
          } else if (isBasicLand) {
            if (totalCopies > 1) {
              variationDirective += ` Esta es la copia / variante #${copyIndex} de un total de ${totalCopies} de "${card.name}": genera un diseño de waifu/personaje completamente ÚNICO y DIFERENTE (color de cabello, peinado, atuendo) manteniendo estrictamente el fondo temático correspondiente para la tierra básica ${card.name}.`;
            }
          } else {
            variationDirective += ` REGLA DE FONDO: Esta carta NO es una tierra básica (incluso si contiene palabras como Island o Mountain en su nombre o tipo). Debes extraer el fondo 100% de la ilustración de origen y NUNCA forzar fondos de playa tropical o tierras básicas.`;
            if (totalCopies > 1) {
              variationDirective += `\n\n${this.getCopyVariationProfile(copyIndex, totalCopies, card.name)}`;
            }
          }

          if (card.customDirective && card.customDirective.trim().length > 0) {
            this.logger.log(`📌 Indicación personalizada detectada para "${card.name}": "${card.customDirective.trim()}"`);
            variationDirective += `\n\n🚨 INDICACIÓN PERSONALIZADA DEL USUARIO PARA ESTA CARTA (MÁXIMA PRIORIDAD ABSOLUTA - SOBRESCRIBE CUALQUIER REGLA GLOBAL O DE LA IMAGEN):
"${card.customDirective.trim()}"
DEBES incorporar obligatoriamente en el prompt de Danbooru todos los elementos, personajes, vestimenta, colores, poses o detalles pedidos en esta indicación personalizada del usuario.`;
          }

          // 2. Enviar al VLM y obtener el prompt Danbooru
          this.logger.log(
            `[Prompts ${pState.processed + 1} | restan ${pState.queue.length}] "${card.name}" (${chatContext.modelName}) ${totalCopies > 1 ? `(Copia #${copyIndex}/${totalCopies})` : ''} -> Seeds: ${seedIndex1}, ${seedIndex2}`,
          );
          const { vlmRawOutput, danbooruPrompt } = await this.vlmService.generateDanbooruPrompt(
            chatContext,
            card.name,
            card.typeLine,
            localImagePath,
            variationDirective,
          );

          // Si el usuario canceló esta carta mientras esperaba la respuesta del VLM, no sobrescribir
          if (pState.cancelledCardIds.has(card.id)) {
            pState.cancelledCardIds.delete(card.id);
            pState.activeCardId = null;
            continue;
          }

          this.logger.log(`✅ Prompt generado para "${card.name}": ${danbooruPrompt.substring(0, 120)}...`);

          // 3. Guardar la generación en la base de datos
          await this.prisma.$transaction([
            this.prisma.cardGeneration.create({
              data: {
                cardId: card.id,
                vlmRawOutput,
                danbooruPrompt,
                negativePrompt,
                seed: BigInt(-1),
                forgePayload: {},
                status: GenerationStatus.QUEUED,
                isSelected: true,
              },
            }),
            this.prisma.card.update({
              where: { id: card.id },
              data: { status: CardStatus.VLM_PROMPTED },
            }),
          ]);

          pState.processed++;

          // 4. Handoff de Pipeline: si autoRender está activo, encolar inmediatamente en Forge SD
          if (pState.autoRender && !pState.cancelled) {
            this.enqueueCardsForRender(deckId, [card.id]);
          }
        } catch (error: unknown) {
          if (isGeminiQuotaError(error)) {
            const remainingCardIds = [cardId, ...pState.queue];
            this.logger.warn(
              `Gemini quota/rate limit exhausted for deck "${deck.name}" (${deck.vlmModel}). Remaining: ${remainingCardIds.length} card(s).`,
            );
            pState.quotaExceeded = {
              model: deck.vlmModel,
              message: `Límite de cuota o tokens de Gemini alcanzado para el modelo ${deck.vlmModel}.`,
              remainingCardIds,
            };
            pState.queue = [];
            break;
          }

          this.logger.error(`Error processing card "${card.name}": ${String(error)}`);
          pState.failed++;
        } finally {
          pState.activeCardId = null;
        }

        if (pState.queue.length > 0 && !pState.cancelled) {
          await this.delay(VLM_INTER_CARD_DELAY_MS);
        }
      }
    } finally {
      pState.running = false;
      pState.activeCardId = null;
      pState.cancelled = false;
      pState.autoRender = false;
      await this.syncDeckStatus(deckId);
      this.logger.log(
        `VLM prompt worker finished for deck "${deckId}": ${pState.processed} processed, ${pState.failed} failed.`,
      );
    }
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Renderizar Cartas en Forge SD (Cola Concurrente + Pipeline)
  //  Encola cartas con prompt Danbooru para renderizado secuencial en GPU local
  //  sin bloquear la cola de Prompts ni la petición HTTP.
  // ────────────────────────────────────────────────────────────────────────────
  async renderCards(deckId: string, cardIds?: string[]) {
    const cardFilter: Prisma.CardWhereInput =
      cardIds && cardIds.length > 0
        ? { id: { in: cardIds }, deckId }
        : { deckId, status: { in: [CardStatus.VLM_PROMPTED, CardStatus.REJECTED] } };

    const deck = await this.prisma.deck.findUnique({
      where: { id: deckId },
      include: {
        cards: {
          where: cardFilter,
          include: {
            generations: {
              orderBy: [
                { isSelected: 'desc' },
                { createdAt: 'desc' },
              ],
              take: 1,
            },
          },
          orderBy: { orderIndex: 'asc' },
        },
      },
    });

    if (!deck) throw new NotFoundException(`Deck with id "${deckId}" not found`);

    const targetCards = deck.cards;
    if (targetCards.length === 0) {
      throw new BadRequestException(
        'No se puede renderizar en Forge: no hay cartas con prompt generado con Gemini en este mazo. Debes ejecutar primero el Paso 1 (Generar Prompts).',
      );
    }

    const cardsWithoutPrompt = targetCards.filter(
      (c) => !c.generations || c.generations.length === 0 || !c.generations[0].danbooruPrompt,
    );
    if (cardsWithoutPrompt.length > 0) {
      const names = cardsWithoutPrompt.slice(0, 3).map((c) => `"${c.name}"`).join(', ');
      const more = cardsWithoutPrompt.length > 3 ? ` y ${cardsWithoutPrompt.length - 3} cartas más` : '';
      throw new BadRequestException(
        `No se puede renderizar en Forge: ${names}${more} no tienen un prompt generado con Gemini. Primero debes generar los prompts (Paso 1).`,
      );
    }

    const queuedCount = this.enqueueCardsForRender(
      deckId,
      targetCards.map((c) => c.id),
    );

    this.logger.log(
      `Forge render queue updated for deck "${deck.name}": +${queuedCount} card(s)`,
    );

    return {
      message: `Cola de renderizado en Forge iniciada (${queuedCount} carta(s) añadidas)`,
      started: true,
      queuedCount,
      rendered: 0,
      failed: 0,
      queueState: this.getDeckQueueState(deckId),
    };
  }

  /**
   * Añade cartas a la cola de renderizado de un mazo y arranca el worker si no estaba corriendo.
   */
  private enqueueCardsForRender(deckId: string, cardIds: string[]): number {
    const rState = this.getOrCreateRenderState(deckId);
    const existing = new Set<string>([
      ...rState.queue,
      ...(rState.activeCardId ? [rState.activeCardId] : []),
    ]);

    const newIds = cardIds.filter((id) => !existing.has(id));

    if (!rState.running) {
      rState.rendered = 0;
      rState.failed = 0;
      rState.cancelled = false;
      rState.cancelledCardIds.clear();
      rState.waitingForPrompts = false;
    }

    rState.queue.push(...newIds);

    if (!rState.running && rState.queue.length > 0) {
      rState.running = true;
      void this.syncDeckStatus(deckId);
      void this.runRenderWorker(deckId).catch((err) => {
        this.logger.error(`Unhandled error in render worker for deck "${deckId}": ${String(err)}`);
      });
    }

    return newIds.length;
  }

  /**
   * Worker asíncrono de la cola de renderizado (Forge SD local).
   * Si el modo pipeline (autoRender) está activo en la cola de prompts, espera
   * automáticamente a las cartas nuevas conforme Gemini va terminando sus prompts.
   */
  private async runRenderWorker(deckId: string): Promise<void> {
    const rState = this.getOrCreateRenderState(deckId);

    const storageDir = path.join(this.getStoragePath(), 'renders', deckId);
    if (!fs.existsSync(storageDir)) {
      fs.mkdirSync(storageDir, { recursive: true });
    }

    try {
      while (true) {
        if (rState.cancelled) {
          rState.queue = [];
          this.logger.log(`Forge render worker cancelled for deck "${deckId}" by user`);
          break;
        }

        if (rState.queue.length === 0) {
          const pState = this.promptStates.get(deckId);
          if (pState?.running && pState.autoRender && !pState.cancelled) {
            rState.waitingForPrompts = true;
            await this.delay(800);
            continue;
          }
          break;
        }

        rState.waitingForPrompts = false;
        const cardId = rState.queue.shift()!;

        if (rState.cancelledCardIds.has(cardId)) {
          rState.cancelledCardIds.delete(cardId);
          this.logger.log(`Skipping cancelled card "${cardId}" in Forge rendering`);
          continue;
        }

        const [deck, card] = await Promise.all([
          this.prisma.deck.findUnique({
            where: { id: deckId },
            select: { name: true, forgeConfig: true },
          }),
          this.prisma.card.findUnique({
            where: { id: cardId },
            include: {
              generations: {
                orderBy: [
                  { isSelected: 'desc' },
                  { createdAt: 'desc' },
                ],
                take: 1,
              },
            },
          }),
        ]);

        if (!deck) break;
        if (!card) continue;

        const cardGen = card.generations?.[0];
        if (!cardGen || !cardGen.danbooruPrompt) {
          this.logger.warn(`Could not obtain prompt for card "${card.name}", skipping render`);
          rState.failed++;
          continue;
        }

        rState.activeCardId = card.id;
        const forgeConfig = (deck.forgeConfig as Record<string, any>) ?? {};

        try {
          await this.prisma.card.update({
            where: { id: card.id },
            data: { status: CardStatus.GENERATING },
          });

          const batchSize = Math.max(1, Math.min(MAX_FORGE_BATCH_SIZE, forgeConfig.imagesPerCard ?? 1));

          const payload: Record<string, any> = {
            prompt: cardGen.danbooruPrompt,
            negative_prompt: forgeConfig.negative_prompt ?? DEFAULT_NEGATIVE_PROMPT,
            steps: forgeConfig.steps ?? 30,
            cfg_scale: forgeConfig.cfg_scale ?? 6.0,
            sampler_name: forgeConfig.sampler_name ?? 'Euler a',
            scheduler: forgeConfig.scheduler ?? 'Automatic',
            width: forgeConfig.width ?? 896,
            height: forgeConfig.height ?? 1152,
            batch_size: batchSize,
            seed: -1,
          };

          if (forgeConfig.hiresFix?.enabled) {
            payload.enable_hr = true;
            payload.hr_upscaler = forgeConfig.hiresFix.upscaler || 'R-ESRGAN 4x+ Anime6B';
            payload.hr_scale = forgeConfig.hiresFix.scale || 1.5;
            payload.hr_second_pass_steps = forgeConfig.hiresFix.steps || 15;
            payload.denoising_strength = forgeConfig.hiresFix.denoisingStrength || 0.35;
            payload.hr_additional_modules = ['Use same choices'];
            payload.hr_sampler_name = forgeConfig.sampler_name || 'Euler a';
            payload.hr_scheduler = forgeConfig.scheduler || 'Automatic';
            payload.hr_prompt = '';
            payload.hr_negative_prompt = '';
          }

          const buildAdTabArg = (tab: {
            model: string;
            prompt?: string;
            negativePrompt?: string;
            confidence?: number;
            denoisingStrength?: number;
            steps?: number;
            inpaintWidth?: number;
            inpaintHeight?: number;
            maskMinRatio?: number;
            maskK?: number;
          }) => {
            const modelName = String(tab.model || '');
            const isEyeModel = /eye/i.test(modelName);
            const isHandModel = /hand/i.test(modelName);
            return {
              ad_model: tab.model,
              ...(tab.prompt !== undefined ? { ad_prompt: tab.prompt || '' } : {}),
              ...(tab.negativePrompt !== undefined ? { ad_negative_prompt: tab.negativePrompt || '' } : {}),
              ad_confidence: tab.confidence ?? 0.3,
              ad_denoising_strength: tab.denoisingStrength ?? 0.4,
              ad_use_steps: true,
              ad_steps: tab.steps ?? 20,
              ad_use_inpaint_width_height: true,
              ad_inpaint_width: tab.inpaintWidth ?? (isEyeModel ? 640 : 576),
              ad_inpaint_height: tab.inpaintHeight ?? (isEyeModel ? 320 : 576),
              ad_mask_min_ratio: tab.maskMinRatio ?? 0.002,
              ad_mask_k: tab.maskK ?? (isHandModel ? 4 : 3),
            };
          };

          if (forgeConfig.adetailerTabs && Array.isArray(forgeConfig.adetailerTabs) && forgeConfig.adetailerTabs.length > 0) {
            const adArgs: any[] = [true, ...forgeConfig.adetailerTabs.map((t: any) => buildAdTabArg(t))];
            payload.alwayson_scripts = { ADetailer: { args: adArgs } };
          } else if (forgeConfig.adetailer_face || forgeConfig.adetailer_hand) {
            const adArgs: any[] = [true];
            if (forgeConfig.adetailer_face) {
              adArgs.push(
                buildAdTabArg({
                  model: forgeConfig.adetailer_face_model ?? 'face_yolov8n.pt',
                  confidence: forgeConfig.adetailer_face_confidence ?? 0.3,
                  denoisingStrength: forgeConfig.adetailer_face_denoising_strength ?? 0.4,
                }),
              );
            }
            if (forgeConfig.adetailer_hand) {
              adArgs.push(
                buildAdTabArg({
                  model: forgeConfig.adetailer_hand_model ?? 'hand_yolov8n.pt',
                  denoisingStrength: forgeConfig.adetailer_hand_denoising_strength ?? 0.4,
                }),
              );
            }
            payload.alwayson_scripts = { ADetailer: { args: adArgs } };
          }

          this.logger.log(
            `[Render ${rState.rendered + 1} | restan ${rState.queue.length}] Sending to Forge SD txt2img (${batchSize} img/carta): "${card.name}"`,
          );
          const forgeRes = await this.withForgeLock(() => this.forgeService.txt2img(payload));

          // Si se canceló la cola o esta carta mientras Forge estaba generando, descartar y revertir estado
          if (rState.cancelled || rState.cancelledCardIds.has(card.id)) {
            rState.cancelledCardIds.delete(card.id);
            await this.prisma.card
              .update({ where: { id: card.id }, data: { status: CardStatus.VLM_PROMPTED } })
              .catch(() => {});
            continue;
          }

          if (forgeRes.images && forgeRes.images.length > 0) {
            let parsedInfo: any = {};
            try {
              parsedInfo = typeof forgeRes.info === 'string' ? JSON.parse(forgeRes.info) : forgeRes.info;
            } catch {}
            const baseSeed = Number(parsedInfo.seed ?? -1);

            for (let imgIdx = 0; imgIdx < forgeRes.images.length; imgIdx++) {
              const base64Img = forgeRes.images[imgIdx];
              const currentSeed = baseSeed === -1 ? -1 : baseSeed + imgIdx;
              const fileName = `${card.id}_${currentSeed}_${imgIdx}.png`;
              const filePath = path.join(storageDir, fileName);
              fs.writeFileSync(filePath, Buffer.from(base64Img, 'base64'));

              const relativeImagePath = `/storage/renders/${deckId}/${fileName}`;

              if (imgIdx === 0 && !cardGen.imagePath) {
                await this.prisma.cardGeneration.update({
                  where: { id: cardGen.id },
                  data: {
                    seed: BigInt(currentSeed),
                    imagePath: relativeImagePath,
                    forgePayload: payload,
                    forgeMetadata: parsedInfo,
                    status: GenerationStatus.SUCCESS,
                    isSelected: true,
                  },
                });
              } else {
                if (imgIdx === 0) {
                  await this.prisma.cardGeneration.updateMany({
                    where: { cardId: card.id },
                    data: { isSelected: false },
                  });
                }
                await this.prisma.cardGeneration.create({
                  data: {
                    cardId: card.id,
                    danbooruPrompt: cardGen.danbooruPrompt,
                    negativePrompt: cardGen.negativePrompt,
                    seed: BigInt(currentSeed),
                    imagePath: relativeImagePath,
                    forgePayload: payload,
                    forgeMetadata: parsedInfo,
                    status: GenerationStatus.SUCCESS,
                    isSelected: imgIdx === 0,
                  },
                });
              }
            }

            await this.prisma.card.update({
              where: { id: card.id },
              data: { status: CardStatus.GENERATED },
            });

            rState.rendered++;
            this.logger.log(`Render saved (${forgeRes.images.length} variants) for "${card.name}"`);
          } else {
            this.logger.error(`No images returned from Forge for "${card.name}"`);
            await this.prisma.card
              .update({ where: { id: card.id }, data: { status: CardStatus.VLM_PROMPTED } })
              .catch(() => {});
            rState.failed++;
          }
        } catch (err: any) {
          this.logger.error(`Forge render error for "${card.name}": ${err.message}`);
          if (err?.code === 'ECONNABORTED' || /timeout/i.test(String(err?.message ?? ''))) {
            this.logger.warn(`Timeout detected rendering "${card.name}"; sending interrupt to Forge SD to avoid orphaned queue buildup`);
            await this.forgeService.interrupt();
          }
          await this.prisma.card
            .update({ where: { id: card.id }, data: { status: CardStatus.VLM_PROMPTED } })
            .catch(() => {});
          rState.failed++;
        } finally {
          rState.activeCardId = null;
        }
      }
    } finally {
      rState.running = false;
      rState.activeCardId = null;
      rState.waitingForPrompts = false;
      rState.cancelled = false;
      await this.syncDeckStatus(deckId);
      this.logger.log(
        `Forge render worker finished for deck "${deckId}": ${rState.rendered} rendered, ${rState.failed} failed.`,
      );
    }
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Sincronizar / Completar imágenes faltantes de Scryfall
  // ────────────────────────────────────────────────────────────────────────────
  async syncScryfall(deckId: string) {
    const deck = await this.prisma.deck.findUnique({
      where: { id: deckId },
      include: {
        cards: {
          where: { artCropUrl: null },
        },
      },
    });

    if (!deck) throw new NotFoundException(`Deck with id "${deckId}" not found`);

    // Fetch todas las cartas faltantes en bulk con /cards/collection
    const identifiers: ScryfallBulkIdentifier[] = deck.cards.map((c) => ({
      id: c.scryfallId ?? undefined,
      name: c.oracleName,
    }));
    const scryfallMap = await this.scryfallService.findByNameBulk(identifiers);

    let synced = 0;
    for (const card of deck.cards) {
      const scryfallData =
        (card.scryfallId ? scryfallMap.get(card.scryfallId.toLowerCase()) : null) ??
        scryfallMap.get(card.oracleName.split('//')[0].trim().toLowerCase());

      if (scryfallData) {
        const scryfallIsDfc = this.scryfallService.isDfc(scryfallData.layout) || ((scryfallData.card_faces?.length ?? 0) > 1);
        const effectiveFace = (scryfallIsDfc && card.dfcFace === 'NONE') ? 'A' : card.dfcFace;
        const artCropUrl = this.scryfallService.getArtCropUrl(
          scryfallData,
          effectiveFace === 'NONE' ? 'NONE' : effectiveFace,
        );
        if (artCropUrl) {
          await this.prisma.card.update({
            where: { id: card.id },
            data: {
              artCropUrl,
              scryfallId: scryfallData.id,
              typeLine: scryfallData.type_line || card.typeLine,
              colors: this.scryfallService.getColors(scryfallData),
            },
          });
          synced++;
        }
      }
    }

    return {
      message: `Sincronización completada. ${synced} cartas actualizadas con Scryfall.`,
      synced,
    };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Control de Calidad: Aprobar Carta
  // ────────────────────────────────────────────────────────────────────────────
  async approveCard(cardId: string) {
    const card = await this.prisma.card.update({
      where: { id: cardId },
      data: { status: CardStatus.APPROVED },
      include: {
        generations: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    return card;
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Control de Calidad: Rechazar Carta y Disparar Re-generación
  // ────────────────────────────────────────────────────────────────────────────
  async rejectCard(deckId: string, cardId: string) {
    await this.prisma.card.update({
      where: { id: cardId },
      data: { status: CardStatus.REJECTED },
    });

    // Deseleccionar generaciones previas
    await this.prisma.cardGeneration.updateMany({
      where: { cardId },
      data: { isSelected: false },
    });

    // Disparar nuevo render para esta carta con nueva semilla
    return this.renderCards(deckId, [cardId]);
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Control de Calidad: Seleccionar una variante de imagen específica
  // ────────────────────────────────────────────────────────────────────────────
  async selectGeneration(cardId: string, generationId: string) {
    await this.prisma.$transaction([
      this.prisma.cardGeneration.updateMany({
        where: { cardId },
        data: { isSelected: false },
      }),
      this.prisma.cardGeneration.update({
        where: { id: generationId },
        data: { isSelected: true },
      }),
      this.prisma.card.update({
        where: { id: cardId },
        data: { status: CardStatus.APPROVED },
      }),
    ]);

    return { message: 'Variante seleccionada como activa', generationId };
  }

  /**
   * Actualiza el prompt Danbooru de una carta específica.
   */
  async updateCardPrompt(cardId: string, danbooruPrompt: string) {
    const card = await this.prisma.card.findUnique({
      where: { id: cardId },
      include: {
        generations: true,
      },
    });
    if (!card) throw new NotFoundException(`Card with id "${cardId}" not found`);

    const cleanedPrompt = danbooruPrompt.trim();

    if (card.generations.length > 0) {
      // Actualizar TODAS las generaciones de la carta para que todas tengan el nuevo prompt
      await this.prisma.cardGeneration.updateMany({
        where: { cardId: card.id },
        data: { danbooruPrompt: cleanedPrompt },
      });
    } else {
      await this.prisma.cardGeneration.create({
        data: {
          cardId: card.id,
          danbooruPrompt: cleanedPrompt,
          negativePrompt: '',
          seed: BigInt(-1),
          forgePayload: {},
          status: GenerationStatus.QUEUED,
          isSelected: true,
        },
      });
    }

    if (card.status === CardStatus.PENDING) {
      await this.prisma.card.update({
        where: { id: card.id },
        data: { status: CardStatus.VLM_PROMPTED },
      });
    }

    this.logger.log(`Prompt updated for card "${card.name}" (${card.generations.length} generation records updated)`);
    return { message: 'Prompt actualizado correctamente', cardId, danbooruPrompt: cleanedPrompt };
  }

  /**
   * Actualiza la indicación personalizada del usuario para el VLM en una carta.
   */
  async updateCardDirective(cardId: string, customDirective: string) {
    const card = await this.prisma.card.findUnique({
      where: { id: cardId },
    });

    if (!card) {
      throw new NotFoundException(`Card with id "${cardId}" not found`);
    }

    const updated = await this.prisma.card.update({
      where: { id: cardId },
      data: { customDirective: customDirective ? customDirective.trim() : null },
    });

    this.logger.log(`Custom directive updated for card "${card.name}" (${cardId})`);
    return {
      message: `Indicación de la carta "${card.name}" guardada con éxito`,
      card: updated,
    };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Actualizar Configuración del Mazo / Preset
  // ────────────────────────────────────────────────────────────────────────────
  async updateConfig(
    deckId: string,
    dto: {
      name?: string;
      vlmMasterPrompt?: string;
      vlmModel?: any;
      forgeConfig?: any;
    },
  ) {
    const deck = await this.prisma.deck.update({
      where: { id: deckId },
      data: {
        ...(dto.name ? { name: dto.name } : {}),
        ...(dto.vlmMasterPrompt ? { vlmMasterPrompt: dto.vlmMasterPrompt } : {}),
        ...(dto.vlmModel ? { vlmModel: dto.vlmModel } : {}),
        ...(dto.forgeConfig ? { forgeConfig: dto.forgeConfig } : {}),
      },
    });
    return deck;
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Borrar una variante o render individual
  // ────────────────────────────────────────────────────────────────────────────
  async deleteGeneration(generationId: string) {
    const gen = await this.prisma.cardGeneration.findUnique({
      where: { id: generationId },
      include: { card: true },
    });
    if (!gen) throw new NotFoundException(`Generación "${generationId}" no encontrada`);

    // Borrar imagen física de disco si existe
    if (gen.imagePath) {
      this.deleteFileFromDisk(gen.imagePath);
    }

    const cardId = gen.cardId;
    await this.prisma.cardGeneration.delete({
      where: { id: generationId },
    });

    // Consultar generaciones restantes de la carta
    const remainingGens = await this.prisma.cardGeneration.findMany({
      where: { cardId },
      orderBy: { createdAt: 'desc' },
    });

    if (remainingGens.length === 0) {
      // Si no quedan generaciones, la carta vuelve a PENDING
      await this.prisma.card.update({
        where: { id: cardId },
        data: { status: CardStatus.PENDING },
      });
    } else {
      // Si la eliminada era la seleccionada, marcamos la más reciente como seleccionada
      if (gen.isSelected) {
        await this.prisma.cardGeneration.update({
          where: { id: remainingGens[0].id },
          data: { isSelected: true },
        });
      }

      // Si ninguna de las restantes tiene imagen generada, volvemos a VLM_PROMPTED
      const hasAnyRender = remainingGens.some((g) => !!g.imagePath);
      if (!hasAnyRender) {
        await this.prisma.card.update({
          where: { id: cardId },
          data: { status: CardStatus.VLM_PROMPTED },
        });
      }
    }

    return { message: 'Variante / Render eliminado con éxito', generationId, cardId };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Borrar todos los renders de una carta (conservando el prompt)
  // ────────────────────────────────────────────────────────────────────────────
  async clearCardRenders(cardId: string) {
    const card = await this.prisma.card.findUnique({
      where: { id: cardId },
      include: { generations: true },
    });
    if (!card) throw new NotFoundException(`Carta "${cardId}" no encontrada`);

    for (const gen of card.generations) {
      if (gen.imagePath) {
        this.deleteFileFromDisk(gen.imagePath);
      }
    }

    if (card.generations.length > 0) {
      const primary = card.generations[0];
      // Dejar 1 registro con el prompt limpio de imagen
      await this.prisma.cardGeneration.update({
        where: { id: primary.id },
        data: {
          imagePath: null,
          thumbnailPath: null,
          forgeMetadata: Prisma.DbNull,
          status: GenerationStatus.QUEUED,
          isSelected: true,
        },
      });

      // Borrar variantes secundarias
      if (card.generations.length > 1) {
        const extraIds = card.generations.slice(1).map((g) => g.id);
        await this.prisma.cardGeneration.deleteMany({
          where: { id: { in: extraIds } },
        });
      }

      await this.prisma.card.update({
        where: { id: cardId },
        data: { status: CardStatus.VLM_PROMPTED },
      });
    } else {
      await this.prisma.card.update({
        where: { id: cardId },
        data: { status: CardStatus.PENDING },
      });
    }

    return { message: `Renders eliminados para "${card.name}"`, cardId };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Borrar renders de varias cartas o de todo el mazo
  // ────────────────────────────────────────────────────────────────────────────
  async clearDeckRenders(deckId: string, cardIds?: string[]) {
    const cardFilter: Prisma.CardWhereInput = cardIds && cardIds.length > 0
      ? { id: { in: cardIds }, deckId }
      : { deckId };

    const cards = await this.prisma.card.findMany({
      where: cardFilter,
      include: { generations: true },
    });

    let cleared = 0;
    const primaryGenIds: string[] = [];
    const extraGenIds: string[] = [];
    const cardIdsWithGens: string[] = [];

    for (const card of cards) {
      for (const gen of card.generations) {
        if (gen.imagePath) {
          this.deleteFileFromDisk(gen.imagePath);
        }
      }

      if (card.generations.length > 0) {
        cardIdsWithGens.push(card.id);
        primaryGenIds.push(card.generations[0].id);
        if (card.generations.length > 1) {
          for (let i = 1; i < card.generations.length; i++) {
            extraGenIds.push(card.generations[i].id);
          }
        }
        cleared++;
      }
    }

    if (cardIdsWithGens.length > 0) {
      await this.prisma.$transaction([
        this.prisma.cardGeneration.updateMany({
          where: { id: { in: primaryGenIds } },
          data: {
            imagePath: null,
            thumbnailPath: null,
            forgeMetadata: Prisma.DbNull,
            status: GenerationStatus.QUEUED,
            isSelected: true,
          },
        }),
        ...(extraGenIds.length > 0
          ? [this.prisma.cardGeneration.deleteMany({ where: { id: { in: extraGenIds } } })]
          : []),
        this.prisma.card.updateMany({
          where: { id: { in: cardIdsWithGens } },
          data: { status: CardStatus.VLM_PROMPTED },
        }),
      ]);
    }

    return { message: `${cleared} cartas limpiadas de renders`, clearedCount: cleared };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Borrar prompts y generaciones de una carta (volver a PENDING)
  // ────────────────────────────────────────────────────────────────────────────
  async clearCardPrompts(cardId: string) {
    const card = await this.prisma.card.findUnique({
      where: { id: cardId },
      include: { generations: true },
    });
    if (!card) throw new NotFoundException(`Carta "${cardId}" no encontrada`);

    for (const gen of card.generations) {
      if (gen.imagePath) {
        this.deleteFileFromDisk(gen.imagePath);
      }
    }

    await this.prisma.cardGeneration.deleteMany({
      where: { cardId },
    });

    await this.prisma.card.update({
      where: { id: cardId },
      data: { status: CardStatus.PENDING },
    });

    return { message: `Prompt y generaciones borrados para "${card.name}"`, cardId };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Borrar prompts y generaciones de varias cartas o de todo el mazo
  // ────────────────────────────────────────────────────────────────────────────
  async clearDeckPrompts(deckId: string, cardIds?: string[]) {
    const cardFilter: Prisma.CardWhereInput = cardIds && cardIds.length > 0
      ? { id: { in: cardIds }, deckId }
      : { deckId };

    const cards = await this.prisma.card.findMany({
      where: cardFilter,
      include: { generations: true },
    });

    for (const card of cards) {
      for (const gen of card.generations) {
        if (gen.imagePath) {
          this.deleteFileFromDisk(gen.imagePath);
        }
      }
    }

    const cardIdList = cards.map((c) => c.id);
    await this.prisma.cardGeneration.deleteMany({
      where: { cardId: { in: cardIdList } },
    });

    await this.prisma.card.updateMany({
      where: { id: { in: cardIdList } },
      data: { status: CardStatus.PENDING },
    });

    return { message: `${cards.length} cartas restablecidas a PENDING`, clearedCount: cards.length };
  }

  private deleteFileFromDisk(relativeImagePath: string) {
    try {
      const fullPath = path.join(this.getStoragePath(), relativeImagePath.replace(/^\/storage\//, ''));
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
        this.logger.log(`Deleted file from disk: ${fullPath}`);
      }
    } catch (e) {
      this.logger.warn(`Could not delete file ${relativeImagePath}: ${String(e)}`);
    }
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Cancelar operaciones activas de un mazo (prompts, render, o ambos)
  // ────────────────────────────────────────────────────────────────────────────
  async cancelDeck(deckId: string, scope: 'all' | 'prompts' | 'render' = 'all') {
    const deck = await this.prisma.deck.findUnique({
      where: { id: deckId },
    });
    if (!deck) {
      throw new NotFoundException(`Deck "${deckId}" not found`);
    }

    if (scope === 'prompts' || scope === 'all') {
      const pState = this.promptStates.get(deckId);
      if (pState) {
        pState.cancelled = true;
        pState.autoRender = false;
        pState.queue = [];
        pState.quotaExceeded = null;
      }
    }

    if (scope === 'render' || scope === 'all') {
      const rState = this.renderStates.get(deckId);
      if (rState) {
        rState.cancelled = true;
        rState.queue = [];
        rState.waitingForPrompts = false;
      }

      // Enviar señal de interrupción inmediata a Forge SD solo si se cancela el render
      await this.forgeService.interrupt();

      // Revertir cartas en estado transitorio GENERATING
      await this.prisma.card.updateMany({
        where: {
          deckId,
          status: CardStatus.GENERATING,
        },
        data: {
          status: CardStatus.VLM_PROMPTED,
        },
      });
    }

    await this.syncDeckStatus(deckId);

    const scopeMsg =
      scope === 'prompts'
        ? 'Cola de prompts detenida'
        : scope === 'render'
          ? 'Cola de renderizado en Forge detenida'
          : 'Ambas colas detenidas';

    this.logger.log(`Deck "${deck.name}" cancelled (scope=${scope})`);
    return {
      message: `${scopeMsg} para "${deck.name}".`,
      scope,
      queueState: this.getDeckQueueState(deckId),
    };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Cancelar procesamiento de una carta individual
  // ────────────────────────────────────────────────────────────────────────────
  async cancelCard(deckId: string, cardId: string) {
    const card = await this.prisma.card.findUnique({
      where: { id: cardId },
    });
    if (!card || card.deckId !== deckId) {
      throw new NotFoundException(`Card "${cardId}" not found in deck "${deckId}"`);
    }

    const pState = this.promptStates.get(deckId);
    if (pState) {
      pState.queue = pState.queue.filter((id) => id !== cardId);
      if (pState.activeCardId === cardId) {
        pState.cancelledCardIds.add(cardId);
      }
    }

    const rState = this.renderStates.get(deckId);
    let wasActiveRender = false;
    if (rState) {
      rState.queue = rState.queue.filter((id) => id !== cardId);
      if (rState.activeCardId === cardId) {
        rState.cancelledCardIds.add(cardId);
        wasActiveRender = true;
      }
    }

    // Si la carta estaba en plena generación en GPU, abortar en Forge
    if (wasActiveRender || card.status === CardStatus.GENERATING) {
      await this.forgeService.interrupt();
    }

    const resetStatus =
      card.status === CardStatus.GENERATING ? CardStatus.VLM_PROMPTED : card.status;

    await this.prisma.card.update({
      where: { id: cardId },
      data: { status: resetStatus },
    });

    this.logger.log(`Card "${card.name}" (${cardId}) cancelled and removed from queues`);
    return {
      message: `Carta "${card.name}" cancelada con éxito`,
      cardId,
      queueState: this.getDeckQueueState(deckId),
    };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Añadir lista de tokens a un mazo existente
  // ────────────────────────────────────────────────────────────────────────────
  async addTokensToDeck(deckId: string, tokensList: string) {
    const deck = await this.prisma.deck.findUnique({
      where: { id: deckId },
      include: { cards: true },
    });
    if (!deck) throw new NotFoundException(`Deck "${deckId}" not found`);

    const parsedTokens = this.moxfieldParser.parse('Tokens:\n' + tokensList.trim());
    if (parsedTokens.length === 0) {
      throw new BadRequestException('No se pudieron parsear cartas de la lista de tokens proporcionada.');
    }

    parsedTokens.forEach((c) => {
      c.isToken = true;
      c.isCommander = false;
    });

    const maxOrderIndex = deck.cards.reduce((max, c) => Math.max(max, c.orderIndex), 0);

    const identifiers = parsedTokens.map((c) => ({
      id: c.scryfallId,
      name: c.oracleName,
      set: c.setCode,
      collector_number: c.collectorNumber,
    }));
    const scryfallMap = await this.scryfallService.findByNameBulk(identifiers);

    const cardCreateData: Prisma.CardCreateManyInput[] = [];
    let nextIndex = maxOrderIndex + 1;

    for (const parsed of parsedTokens) {
      const setKey =
        parsed.setCode && parsed.collectorNumber
          ? `${parsed.setCode.toLowerCase()}:${parsed.collectorNumber.toLowerCase()}`
          : null;
      const normalizedName = parsed.oracleName.split('//')[0].trim().toLowerCase();
      const scryfallData =
        (parsed.scryfallId ? scryfallMap.get(parsed.scryfallId.toLowerCase()) : null) ??
        (setKey ? scryfallMap.get(setKey) : null) ??
        scryfallMap.get(normalizedName) ??
        null;

      let cardType = CardType.TOKEN;
      let colors: string[] = [];
      let typeLine = 'Token';
      let scryfallId: string | undefined;
      let artCropUrl: string | undefined;

      if (scryfallData) {
        cardType = CardType.TOKEN;
        colors = this.scryfallService.getColors(scryfallData);
        typeLine = scryfallData.type_line || 'Token';
        scryfallId = scryfallData.id;
        artCropUrl = this.scryfallService.getArtCropUrl(scryfallData, 'NONE') ?? undefined;
      }

      cardCreateData.push({
        deckId: deck.id,
        name: parsed.name,
        oracleName: parsed.oracleName,
        typeLine,
        cardType,
        colors,
        isDfc: false,
        dfcFace: DfcFace.NONE,
        isToken: true,
        isCommander: false,
        orderIndex: nextIndex++,
        scryfallId,
        artCropUrl,
        status: CardStatus.PENDING,
      });
    }

    await this.prisma.card.createMany({ data: cardCreateData });

    // Actualizar rawDecklist
    const updatedRawDecklist = `${deck.rawDecklist}\n\nTokens:\n${tokensList.trim()}`;
    await this.prisma.deck.update({
      where: { id: deckId },
      data: { rawDecklist: updatedRawDecklist },
    });

    this.logger.log(`Added ${cardCreateData.length} tokens to deck "${deck.name}"`);
    return {
      message: `Se añadieron ${cardCreateData.length} tokens con éxito al mazo.`,
      addedCount: cardCreateData.length,
    };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Helpers
  // ────────────────────────────────────────────────────────────────────────────
  /**
   * Genera perfiles de variación estética, temática, de atuendo, peinado y dinamismo
   * para cartas repetidas (tokens, tierras o cartas con múltiples copias).
   */
  private getCopyVariationProfile(copyIndex: number, totalCopies: number, cardName: string): string {
    const variantThemes = [
      {
        name: 'Variante 1: Asalto Táctico & Combate Dinámico',
        outfit: 'tight form-fitting combat bodysuit, tactical chest harness, leather utility belts, light armored pauldrons, combat high-heel boots',
        outfitColors: 'navy blue, gunmetal, matte black, glowing cyan accents',
        hairstyle: 'high ponytail with dynamic motion blur or twin combat braids',
        hairColor: 'silver hair or jet black hair',
        background: 'futuristic military control center, holographic tactical displays, high-tech monitors, metallic blast doors, glowing neon screens',
        attitude: 'aggressive battle stance, weapon ready, intense focused glare',
      },
      {
        name: 'Variante 2: Dominación Imperial & Gala Opulenta',
        outfit: 'revealing dark velvet corset with ornate gold filigree, high-slit ballroom skirt, long silk lace gloves, gold choker, thigh-high velvet boots',
        outfitColors: 'crimson red, deep burgundy, dark wine, polished gold filigree',
        hairstyle: 'voluminous long wavy hair flowing over shoulders',
        hairColor: 'platinum blonde hair or golden blonde',
        background: 'opulent imperial throne room, obsidian marble pillars, gothic dark chandeliers with blue flames, ornate velvet drapery, luxurious palace interior',
        attitude: 'seductive smirk, commanding presence, looking down at viewer, supreme arrogance',
      },
      {
        name: 'Variante 3: Infiltración Nocturna & Sigilo Cyberpunk',
        outfit: 'sleek latex stealth suit, short hooded cape draped over shoulders, tactical straps, thigh holsters, armored fingerless gloves',
        outfitColors: 'midnight obsidian, deep purple, matte charcoal, ultraviolet accents',
        hairstyle: 'asymmetrical bob cut or stylish short hair with messy bangs',
        hairColor: 'dark violet hair, midnight blue, or neon magenta highlights',
        background: 'rainy cyberpunk rooftop at night, glowing neon billboards, wet reflections, dark alley skyline, futuristic city fog',
        attitude: 'stalking crouching posture, cold calculating eyes, shadowy atmosphere',
      },
      {
        name: 'Variante 4: Poder Supremo & Energía Desatada',
        outfit: 'ornate priestess velvet bodysuit, open cleavage, floating ceremonial sashes, glowing runic armor plates, gilded bracers',
        outfitColors: 'pure white, champagne gold, radiant cyan energy glow',
        hairstyle: 'long twin tails or massive floating hair caught in energy wind',
        hairColor: 'snow white hair or soft pastel lavender hair',
        background: 'secret alien reactor chamber, swirling plasma energy vortex, floating debris, glowing particle effects, luminescent runes',
        attitude: 'summoning energy, arms raised, wild eyes, battle ecstasy, pure mystical power',
      },
      {
        name: 'Variante 5: Rebelde Victoriosa & Casual Desafiante',
        outfit: 'unzipped leather biker jacket over revealing lace crop top, micro shorts with studded belt, layered necklaces, fingerless leather gloves, platform boots',
        outfitColors: 'emerald green, distressed black leather, brass buckles, dark teal',
        hairstyle: 'medium messy layered hair with side-swept bangs',
        hairColor: 'dark brown hair with crimson streaks or dual-tone hair',
        background: 'outdoor skyscraper helipad balcony at dramatic sunset, skyline of futuristic metropolis, dramatic orange clouds, wind blown',
        attitude: 'confident resting pose, playful wink or teasing tongue-out smirk, victory celebration',
      },
      {
        name: 'Variante 6: Asesina de Sombras & Élite Oscura',
        outfit: 'intricate gothic lace catsuit with sheer cutouts, spiked silver pauldrons, ornate leather corset, spiked heels',
        outfitColors: 'deep midnight black, blood red accents, polished chrome silver',
        hairstyle: 'slicked back straight long hair with sharp hairpins',
        hairColor: 'raven black hair with blood red tips',
        background: 'gothic cathedral interior, stained glass windows casting crimson light, stone arches, dark mist, candles',
        attitude: 'dominating pose, cruel sadistic smile, glowing sharp gaze',
      },
    ];

    const v = variantThemes[(copyIndex - 1) % variantThemes.length];

    return `⚡ DIRECTIVA DE VARIANTE OBLIGATORIA (SOBRESCRIBE EXTRACCIÓN DE COLORES Y FONDO):
Esta es la COPIA #${copyIndex} de un total de ${totalCopies} de "${cardName}".
DEBES aplicar estrictamente estos parámetros visuales únicos para diferenciarla por completo de las otras copias:

- TEMA DE VARIANTE: ${v.name}
- ATUENDO OBLIGATORIO: ${v.outfit}
- PALETA DE COLORES DE LA ROPA: ${v.outfitColors}
- PEINADO Y COLOR DE CABELLO: ${v.hairstyle}, ${v.hairColor}
- FONDO Y ESCENARIO: ${v.background}
- ACTITUD Y ENERGÍA: ${v.attitude}

⚠️ REGLA DE NO-REPETICIÓN: Está ESTRICTAMENTE PROHIBIDO repetir el mismo fondo, colores de ropa, peinado o atuendo de las otras copias o de la ilustración base. DEBES usar obligatoriamente los tags de atuendo (${v.outfit}), colores (${v.outfitColors}), peinado (${v.hairstyle}, ${v.hairColor}) y fondo (${v.background}) descritos arriba para que cada copia sea una obra de arte visualmente única.`;
  }

  /**
   * Baraja un array in-place usando el algoritmo Fisher-Yates.
   * Garantiza distribución uniforme y aleatoriedad criptográficamente aceptable.
   */
  private shuffleArray<T>(array: T[]): T[] {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /**
   * Arquitectura híbrida de Inyección de Semilla:
   * Genera un array de índices numéricos (1-based) barajados con Fisher-Yates
   * para cubrir el total de cartas del mazo.
   *
   * El backend solo baraja números — el VLM lee el Seed Index y ejecuta
   * la pose/expresión/accesorio correspondiente de su lista interna.
   * Esto desacopla completamente la lógica de distribución del contenido temático:
   * cambiar las poses solo requiere editar el Prompt Maestro, no el código.
   *
   * Pool por defecto: 999 índices (1-999). Si el Prompt Maestro usa
   * un pool distinto, simplemente ajusta poolSize sin tocar más nada.
   */
  private buildShuffledSeedIndices(totalCards: number, poolSize = 999): number[] {
    // Crear el pool de índices 1-based [1, 2, 3, ..., poolSize]
    const pool = Array.from({ length: poolSize }, (_, i) => i + 1);

    // Expandir el pool hasta cubrir todas las cartas y barajar
    const repeats = Math.ceil(totalCards / poolSize);
    const expanded = Array.from({ length: repeats }, () => [...pool]).flat();
    return this.shuffleArray(expanded).slice(0, totalCards);
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
