import {
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { MoxfieldParserService } from '../cards/moxfield-parser.service';
import { ScryfallService } from '../scryfall/scryfall.service';
import { CreateDeckDto } from './dto/create-deck.dto';
import { CardStatus, CardType, DeckStatus, DfcFace, Prisma } from '@prisma/client';

@Injectable()
export class DecksService {
  private readonly logger = new Logger(DecksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly moxfieldParser: MoxfieldParserService,
    private readonly scryfallService: ScryfallService,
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
  //  Helpers
  // ────────────────────────────────────────────────────────────────────────────
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
