import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { MoxfieldParserService } from '../cards/moxfield-parser.service';
import { ScryfallService } from '../scryfall/scryfall.service';
import { VlmService, VLM_MODEL_MAP } from '../vlm/vlm.service';
import { ForgeService } from '../forge/forge.service';
import { CreateDeckDto } from './dto/create-deck.dto';
import { CardStatus, CardType, DeckStatus, DfcFace, GenerationStatus, Prisma } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class DecksService implements OnModuleInit {
  private readonly logger = new Logger(DecksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly moxfieldParser: MoxfieldParserService,
    private readonly scryfallService: ScryfallService,
    private readonly vlmService: VlmService,
    private readonly forgeService: ForgeService,
  ) {}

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
  }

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

    // Fetch TODOS los nombres de una sola vez con /cards/collection (bulk)
    const oracleNames = orderedParsed.map((c) => c.oracleName);
    const scryfallMap = await this.scryfallService.findByNameBulk(oracleNames);

    const cardCreateData: Prisma.CardCreateManyInput[] = [];
    let orderIndex = 1;

    for (const parsed of orderedParsed) {
      // Lookup O(1) en el mapa bulk
      const normalizedName = parsed.oracleName.split('//')[0].trim().toLowerCase();
      const scryfallData = scryfallMap.get(normalizedName) ?? null;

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
    // Si no, tomamos TODAS las cartas del mazo que no hayan sido generadas aún.
    const cardFilter: Prisma.CardWhereInput = cardIds && cardIds.length > 0
      ? { id: { in: cardIds }, deckId }
      : { deckId, status: { in: [CardStatus.PENDING] } };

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

    // Contexto de Gemini con el Prompt Maestro y modelo del mazo
    const chatContext = {
      vlmMasterPrompt: deck.vlmMasterPrompt,
      modelName: VLM_MODEL_MAP[deck.vlmModel] ?? 'gemini-3.6-flash',
    };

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
          chatContext,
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
  //  Renderizar Cartas en Forge SD (txt2img)
  //  1. Obtiene el prompt Danbooru (o lo genera al vuelo con Gemini si falta)
  //  2. Construye payload de Forge con steps, cfg, sampler y ADetailer
  //  3. Envía a /sdapi/v1/txt2img
  //  4. Guarda el PNG con metadatos incrustados en /storage/renders/{deckId}/
  //  5. Actualiza status a GENERATED
  // ────────────────────────────────────────────────────────────────────────────
  async renderCards(deckId: string, cardIds?: string[]) {
    // Si se enviaron IDs específicos, filtramos exactamente esas cartas.
    // Si no, tomamos las cartas del mazo listas para renderizar (con prompt generado o pendientes).
    const cardFilter: Prisma.CardWhereInput = cardIds && cardIds.length > 0
      ? { id: { in: cardIds }, deckId }
      : { deckId, status: { in: [CardStatus.VLM_PROMPTED, CardStatus.PENDING, CardStatus.REJECTED] } };

    const deck = await this.prisma.deck.findUnique({
      where: { id: deckId },
      include: {
        cards: {
          where: cardFilter,
          include: {
            generations: {
              where: { isSelected: true },
              orderBy: { createdAt: 'desc' },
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
      return { message: 'No target cards found to render', rendered: 0, failed: 0 };
    }

    this.logger.log(
      `Starting Forge SD rendering for deck "${deck.name}" (${targetCards.length} cards)`,
    );

    const forgeConfig = (deck.forgeConfig as Record<string, any>) ?? {};
    const rootStorage = path.join(process.cwd(), '..', 'storage');
    const storageDir = path.join(rootStorage, 'renders', deckId);
    if (!fs.existsSync(storageDir)) {
      fs.mkdirSync(storageDir, { recursive: true });
    }

    let rendered = 0;
    let failed = 0;

    for (const card of targetCards) {
      try {
        let cardGen = card.generations?.[0];

        // Si la carta aún no tiene prompt Danbooru, lo generamos con Gemini primero
        if (!cardGen || !cardGen.danbooruPrompt) {
          this.logger.log(`Card "${card.name}" has no prompt yet, generating with Gemini first...`);
          let localImagePath = card.localArtCropPath;
          if (!localImagePath && card.artCropUrl) {
            localImagePath = await this.vlmService.downloadArtCrop(card.artCropUrl, deckId, card.id);
            await this.prisma.card.update({ where: { id: card.id }, data: { localArtCropPath: localImagePath } });
          }

          if (localImagePath) {
            const chatContext = {
              vlmMasterPrompt: deck.vlmMasterPrompt,
              modelName: VLM_MODEL_MAP[deck.vlmModel] ?? 'gemini-3.6-flash',
            };
            const { vlmRawOutput, danbooruPrompt } = await this.vlmService.generateDanbooruPrompt(
              chatContext,
              card.name,
              card.typeLine,
              localImagePath,
            );

            cardGen = await this.prisma.cardGeneration.create({
              data: {
                cardId: card.id,
                vlmRawOutput,
                danbooruPrompt,
                negativePrompt: (forgeConfig.negative_prompt as string) ?? '',
                seed: BigInt(-1),
                forgePayload: {},
                status: GenerationStatus.QUEUED,
                isSelected: true,
              },
            });

            await this.prisma.card.update({
              where: { id: card.id },
              data: { status: CardStatus.VLM_PROMPTED },
            });
          }
        }

        if (!cardGen || !cardGen.danbooruPrompt) {
          this.logger.warn(`Could not obtain prompt for card "${card.name}", skipping render`);
          failed++;
          continue;
        }

        // Marcar carta como GENERATING
        await this.prisma.card.update({
          where: { id: card.id },
          data: { status: CardStatus.GENERATING },
        });

        const batchSize = Math.max(1, Math.min(4, forgeConfig.imagesPerCard ?? 1));

        // Construir payload Forge SD
        const payload: Record<string, any> = {
          prompt: cardGen.danbooruPrompt,
          negative_prompt: forgeConfig.negative_prompt ?? 'worst quality, low quality, bad anatomy, text, watermark, signature',
          steps: forgeConfig.steps ?? 30,
          cfg_scale: forgeConfig.cfg_scale ?? 6.0,
          sampler_name: forgeConfig.sampler_name ?? 'Euler a',
          scheduler: forgeConfig.scheduler ?? 'Automatic',
          width: forgeConfig.width ?? 896,
          height: forgeConfig.height ?? 1152,
          batch_size: batchSize,
          seed: -1, // Siempre aleatorio en cada carta
        };

        // Hires. fix config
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

        // ADetailer config (Soporte para múltiples pestañas 1st, 2nd, 3rd con prompts propios)
        if (forgeConfig.adetailerTabs && Array.isArray(forgeConfig.adetailerTabs) && forgeConfig.adetailerTabs.length > 0) {
          const adArgs: any[] = [
            true,
            ...forgeConfig.adetailerTabs.map((t: any) => ({
              ad_model: t.model,
              ad_prompt: t.prompt || '',
              ad_negative_prompt: t.negativePrompt || '',
              ad_confidence: t.confidence ?? 0.3,
              ad_denoising_strength: t.denoisingStrength ?? 0.4,
            })),
          ];
          payload.alwayson_scripts = {
            ADetailer: {
              args: adArgs,
            },
          };
        } else if (forgeConfig.adetailer_face || forgeConfig.adetailer_hand) {
          const adArgs: any[] = [true];
          if (forgeConfig.adetailer_face) {
            adArgs.push({
              ad_model: forgeConfig.adetailer_face_model ?? 'face_yolov8n.pt',
              ad_confidence: forgeConfig.adetailer_face_confidence ?? 0.3,
              ad_denoising_strength: forgeConfig.adetailer_face_denoising_strength ?? 0.4,
            });
          }
          if (forgeConfig.adetailer_hand) {
            adArgs.push({
              ad_model: forgeConfig.adetailer_hand_model ?? 'hand_yolov8n.pt',
              ad_denoising_strength: forgeConfig.adetailer_hand_denoising_strength ?? 0.4,
            });
          }
          payload.alwayson_scripts = {
            ADetailer: {
              args: adArgs,
            },
          };
        }

        this.logger.log(`[${rendered + 1}/${targetCards.length}] Sending to Forge SD txt2img (${batchSize} img/carta): "${card.name}"`);
        const forgeRes = await this.forgeService.txt2img(payload);

        if (forgeRes.images && forgeRes.images.length > 0) {
          let parsedInfo: any = {};
          try {
            parsedInfo = typeof forgeRes.info === 'string' ? JSON.parse(forgeRes.info) : forgeRes.info;
          } catch {}
          const baseSeed = Number(parsedInfo.seed ?? -1);

          // Procesar todas las imágenes devueltas (batch)
          for (let imgIdx = 0; imgIdx < forgeRes.images.length; imgIdx++) {
            const base64Img = forgeRes.images[imgIdx];
            const currentSeed = baseSeed === -1 ? -1 : baseSeed + imgIdx;
            const fileName = `${card.id}_${currentSeed}_${imgIdx}.png`;
            const filePath = path.join(storageDir, fileName);
            fs.writeFileSync(filePath, Buffer.from(base64Img, 'base64'));

            const relativeImagePath = `/storage/renders/${deckId}/${fileName}`;

            if (imgIdx === 0) {
              // Actualizar la generación primaria existente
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
              // Crear registros adicionales para las variantes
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
                  isSelected: false,
                },
              });
            }
          }

          await this.prisma.card.update({
            where: { id: card.id },
            data: { status: CardStatus.GENERATED },
          });

          rendered++;
          this.logger.log(`Render saved (${forgeRes.images.length} variants) for "${card.name}"`);
        } else {
          this.logger.error(`No images returned from Forge for "${card.name}"`);
          failed++;
        }
      } catch (err: any) {
        this.logger.error(`Forge render error for "${card.name}": ${err.message}`);
        // Devolver la carta a VLM_PROMPTED para que pueda reintentarse
        await this.prisma.card.update({
          where: { id: card.id },
          data: { status: CardStatus.VLM_PROMPTED },
        }).catch(() => {}); // silenciar error si la carta ya no existe
        failed++;
      }
    }

    return {
      message: 'Renderizado en Forge finalizado',
      rendered,
      failed,
    };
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
    const oracleNames = deck.cards.map((c) => c.oracleName);
    const scryfallMap = await this.scryfallService.findByNameBulk(oracleNames);

    let synced = 0;
    for (const card of deck.cards) {
      const normalizedName = card.oracleName.split('//')[0].trim().toLowerCase();
      const scryfallData = scryfallMap.get(normalizedName);
      if (scryfallData) {
        const artCropUrl = this.scryfallService.getArtCropUrl(
          scryfallData,
          card.dfcFace === 'NONE' ? 'NONE' : card.dfcFace,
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
        generations: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!card) throw new NotFoundException(`Card with id "${cardId}" not found`);

    if (card.generations.length > 0) {
      await this.prisma.cardGeneration.update({
        where: { id: card.generations[0].id },
        data: { danbooruPrompt },
      });
    } else {
      await this.prisma.cardGeneration.create({
        data: {
          cardId: card.id,
          danbooruPrompt,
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

    return { message: 'Prompt actualizado correctamente', cardId, danbooruPrompt };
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
  //  Cancelar procesamiento de una carta
  // ────────────────────────────────────────────────────────────────────────────
  async cancelCard(deckId: string, cardId: string) {
    const card = await this.prisma.card.findUnique({
      where: { id: cardId },
    });
    if (!card || card.deckId !== deckId) {
      throw new NotFoundException(`Card "${cardId}" not found in deck "${deckId}"`);
    }

    // Solo se pueden cancelar cartas que están en un estado transitorio
    const cancellableStatuses: string[] = [
      CardStatus.PENDING,
      CardStatus.VLM_PROMPTED,
      CardStatus.GENERATING,
    ];

    if (!cancellableStatuses.includes(card.status)) {
      return { message: `Card "${card.name}" is not in a cancellable state (${card.status})` };
    }

    // Revertir al estado PENDING para que pueda reprocesarse
    await this.prisma.card.update({
      where: { id: cardId },
      data: { status: CardStatus.PENDING },
    });

    this.logger.log(`Card "${card.name}" (${cardId}) cancelled and reset to PENDING`);
    return { message: `Card "${card.name}" cancelled and reset to PENDING`, cardId };
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Helpers
  // ────────────────────────────────────────────────────────────────────────────
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
