import {
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { MoxfieldParserService } from '../cards/moxfield-parser.service';
import { ScryfallService } from '../scryfall/scryfall.service';
import { VlmService } from '../vlm/vlm.service';
import { CreateDeckDto } from './dto/create-deck.dto';
import { CardStatus, CardType, DeckStatus, DfcFace, GenerationStatus, Prisma } from '@prisma/client';

@Injectable()
export class DecksService {
  private readonly logger = new Logger(DecksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly moxfieldParser: MoxfieldParserService,
    private readonly scryfallService: ScryfallService,
    private readonly vlmService: VlmService,
  ) {}

  // ────────────────────────────────────────────────────────────────────────────
  //  Crear Mazo
  //  1. Parsea la lista Moxfield
  //  2. Para cada carta llama a Scryfall (con delay para respetar rate limit)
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

    // 1. Crear el Deck en estado DRAFT primero (para tener el ID)
    const deck = await this.prisma.deck.create({
      data: {
        name: dto.name,
        vlmMasterPrompt: dto.vlmMasterPrompt,
        vlmModel: dto.vlmModel,
        rawDecklist: dto.rawDecklist,
        forgeConfig,
        status: DeckStatus.DRAFT,
      },
    });

    this.logger.log(`Deck created: "${deck.name}" (${deck.id}). Parsing decklist...`);

    // 2. Parsear la lista Moxfield
    const parsedCards = this.moxfieldParser.parse(dto.rawDecklist);

    // 3. Enriquecer con Scryfall + calcular order_index
    //    Orden Proxyshop:
    //    - Cartas regulares (no DFC, no Token): 1..N
    //    - DFC A/B y Tokens: al final (N+1..)
    const regularCards = parsedCards.filter((c) => !c.isToken && c.dfcFace !== 'B');
    const specialCards = parsedCards.filter((c) => c.isToken || c.dfcFace === 'B');
    const orderedParsed = [...regularCards, ...specialCards];

    const cardCreateData: Prisma.CardCreateManyInput[] = [];
    let orderIndex = 1;

    for (const parsed of orderedParsed) {
      // Scryfall usa el nombre oracle (sin [A]/[B])
      const scryfallData = await this.scryfallService.findByName(parsed.oracleName);

      // Determinar tipo de carta
      let cardType: CardType = CardType.SPELL;
      let colors: string[] = [];
      let typeLine = '';
      let scryfallId: string | undefined;
      let artCropUrl: string | undefined;

      if (scryfallData) {
        cardType = this.scryfallService.mapCardType(scryfallData.type_line);
        colors = this.scryfallService.getColors(scryfallData);
        typeLine = scryfallData.type_line;
        scryfallId = scryfallData.id;
        artCropUrl =
          this.scryfallService.getArtCropUrl(
            scryfallData,
            parsed.dfcFace === 'NONE' ? 'NONE' : parsed.dfcFace,
          ) ?? undefined;
      } else {
        // Fallback si Scryfall no la encuentra (tokens especiales, etc.)
        typeLine = parsed.isToken ? 'Token' : 'Unknown';
        if (parsed.isToken) cardType = CardType.TOKEN;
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
        isDfc: parsed.isPossiblyDfc,
        dfcFace: parsed.dfcFace as DfcFace,
        isToken: parsed.isToken,
        orderIndex: orderIndex++,
        scryfallId,
        artCropUrl,
        status: CardStatus.PENDING,
      });

      // Rate limit de Scryfall: 100ms entre requests (~10 req/s)
      await this.delay(100);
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
            _count: { select: { generations: true } },
          },
        },
        _count: { select: { cards: true } },
      },
    });

    if (!deck) throw new NotFoundException(`Deck with id "${id}" not found`);
    return deck;
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Eliminar un mazo (cascade elimina cartas y generaciones)
  // ────────────────────────────────────────────────────────────────────────────
  async remove(id: string) {
    await this.findOne(id); // throws 404 if not found
    await this.prisma.deck.delete({ where: { id } });
    return { message: `Deck "${id}" deleted successfully` };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Generar Prompts Danbooru con Gemini VLM
  //  Orquesta el proceso carta por carta:
  //  1. Descarga art_crop de Scryfall a disco
  //  2. Envía imagen + nombre al chat de Gemini
  //  3. Guarda el prompt Danbooru en card_generations
  //  4. Actualiza status de la carta
  // ────────────────────────────────────────────────────────────────────────────
  async generatePrompts(deckId: string, cardIds?: string[]) {
    // Si se enviaron IDs específicos, filtramos exactamente esas cartas.
    // Si no, tomamos todas las que estén en estado PENDING.
    const cardFilter: Prisma.CardWhereInput = cardIds && cardIds.length > 0
      ? { id: { in: cardIds }, deckId }
      : { status: CardStatus.PENDING };

    const deck = await this.prisma.deck.findUnique({
      where: { id: deckId },
      include: {
        cards: {
          where: cardFilter,
          orderBy: { orderIndex: 'asc' },
        },
      },
    });

    if (!deck) throw new NotFoundException(`Deck with id "${deckId}" not found`);

    const targetCards = deck.cards;
    if (targetCards.length === 0) {
      return { message: 'No target cards found to process', processed: 0, failed: 0 };
    }

    this.logger.log(
      `Starting VLM prompting for deck "${deck.name}" — processing ${targetCards.length} selected cards`,
    );

    // Obtener el negative_prompt del forgeConfig
    const forgeConfig = deck.forgeConfig as Record<string, unknown>;
    const negativePrompt = (forgeConfig?.negative_prompt as string) ?? '';

    // Actualizar estado del mazo a VLM_PROMPTING
    await this.prisma.deck.update({
      where: { id: deckId },
      data: { status: DeckStatus.VLM_PROMPTING },
    });

    // Crear sesión de chat con el Prompt Maestro del usuario
    const chat = this.vlmService.createChat(deck.vlmMasterPrompt, deck.vlmModel);

    let processed = 0;
    let failed = 0;

    for (const card of targetCards) {
      try {
        // 1. Descargar art_crop a disco si tiene URL
        let localImagePath: string | null = card.localArtCropPath;

        if (!localImagePath && card.artCropUrl) {
          localImagePath = await this.vlmService.downloadArtCrop(
            card.artCropUrl,
            deckId,
            card.id,
          );
          // Guardar la ruta local en la carta
          await this.prisma.card.update({
            where: { id: card.id },
            data: { localArtCropPath: localImagePath },
          });
        }

        if (!localImagePath) {
          this.logger.warn(`Card "${card.name}" has no art crop URL — skipping VLM`);
          continue;
        }

        // 2. Enviar al VLM y obtener el prompt Danbooru
        this.logger.log(`[${processed + 1}/${targetCards.length}] Processing: "${card.name}"`);
        const { vlmRawOutput, danbooruPrompt } = await this.vlmService.generateDanbooruPrompt(
          chat,
          card.name,
          card.typeLine,
          localImagePath,
        );

        // 3. Guardar la generación en la base de datos
        await this.prisma.$transaction([
          this.prisma.cardGeneration.create({
            data: {
              cardId: card.id,
              vlmRawOutput,
              danbooruPrompt,
              negativePrompt,
              seed: BigInt(-1), // -1 = seed aleatoria en Forge SD
              forgePayload: {},  // Se completará en la Fase 4 (ForgeService)
              status: GenerationStatus.QUEUED,
              isSelected: true,
            },
          }),
          this.prisma.card.update({
            where: { id: card.id },
            data: { status: CardStatus.VLM_PROMPTED },
          }),
        ]);

        processed++;

        // Delay entre cartas: ~2s para no saturar la API de Gemini
        await this.delay(2000);

      } catch (error: unknown) {
        this.logger.error(
          `Error processing card "${card.name}": ${String(error)}`,
        );
        failed++;
        // No interrumpimos el proceso por una carta que falla
        await this.delay(2000);
      }
    }

    // Actualizar estado del mazo
    const allDone = await this.prisma.card.count({
      where: { deckId, status: CardStatus.PENDING },
    });
    if (allDone === 0) {
      await this.prisma.deck.update({
        where: { id: deckId },
        data: { status: DeckStatus.RENDERING },
      });
    }

    this.logger.log(
      `VLM prompting complete for "${deck.name}": ${processed} processed, ${failed} failed`,
    );

    return {
      message: `VLM prompting complete`,
      processed,
      failed,
      deckStatus: allDone === 0 ? DeckStatus.RENDERING : DeckStatus.VLM_PROMPTING,
    };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Helpers
  // ────────────────────────────────────────────────────────────────────────────
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
