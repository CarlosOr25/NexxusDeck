import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { DecksService } from './decks.service';
import { CreateDeckDto } from './dto/create-deck.dto';
import { GeneratePromptsDto } from './dto/generate-prompts.dto';
import { RenderCardsDto } from './dto/render-cards.dto';

@Controller('decks')
export class DecksController {
  constructor(private readonly decksService: DecksService) {}

  /**
   * POST /api/v1/decks
   * Crea un mazo, parsea la lista Moxfield y enriquece con Scryfall.
   * Puede tardar 10-30s dependiendo del tamaño del mazo (rate limit Scryfall).
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() createDeckDto: CreateDeckDto) {
    return this.decksService.create(createDeckDto);
  }

  /**
   * GET /api/v1/decks
   * Retorna todos los mazos con conteo de cartas.
   */
  @Get()
  findAll() {
    return this.decksService.findAll();
  }

  /**
   * GET /api/v1/decks/:id
   * Retorna un mazo con todas sus cartas ordenadas (orden Proxyshop).
   */
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.decksService.findOne(id);
  }

  /**
   * POST /api/v1/decks/:id/generate-prompts
   * Dispara la generación de prompts Danbooru con Gemini.
   * Acepta un body opcional: { "cardIds": ["uuid1", "uuid2"] }
   * Si no se envían cardIds, procesa todas las pendientes del mazo.
   */
  @Post(':id/generate-prompts')
  @HttpCode(HttpStatus.OK)
  generatePrompts(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto?: GeneratePromptsDto,
  ) {
    return this.decksService.generatePrompts(id, dto?.cardIds);
  }

  /**
   * POST /api/v1/decks/:id/render
   * Envía cartas a la cola de renderizado de Forge SD (txt2img).
   * Acepta body opcional: { "cardIds": ["uuid1", "uuid2"] }
   */
  @Post(':id/render')
  @HttpCode(HttpStatus.OK)
  renderCards(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto?: RenderCardsDto,
  ) {
    return this.decksService.renderCards(id, dto?.cardIds);
  }

  /**
   * POST /api/v1/decks/:id/sync-scryfall
   * Sincroniza y completa las imágenes de Scryfall faltantes en el mazo.
   */
  @Post(':id/sync-scryfall')
  @HttpCode(HttpStatus.OK)
  syncScryfall(@Param('id', ParseUUIDPipe) id: string) {
    return this.decksService.syncScryfall(id);
  }

  /**
   * PATCH /api/v1/decks/:id/config
   * Actualiza la configuración de Forge SD o VLM del mazo.
   */
  @Post(':id/config')
  @HttpCode(HttpStatus.OK)
  updateConfig(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: { forgeConfig?: any; vlmMasterPrompt?: string; vlmModel?: any; name?: string },
  ) {
    return this.decksService.updateConfig(id, dto);
  }

  /**
   * POST /api/v1/decks/:id/cards/:cardId/approve
   * QC: Aprueba la carta generada.
   */
  @Post(':id/cards/:cardId/approve')
  @HttpCode(HttpStatus.OK)
  approveCard(@Param('cardId', ParseUUIDPipe) cardId: string) {
    return this.decksService.approveCard(cardId);
  }

  /**
   * POST /api/v1/decks/:id/cards/:cardId/reject
   * QC: Rechaza la carta y dispara una nueva generación automática con Forge SD.
   */
  @Post(':id/cards/:cardId/reject')
  @HttpCode(HttpStatus.OK)
  rejectCard(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('cardId', ParseUUIDPipe) cardId: string,
  ) {
    return this.decksService.rejectCard(id, cardId);
  }

  /**
   * POST /api/v1/decks/:id/cards/:cardId/select-generation/:generationId
   * QC: Elige cuál de las variantes generadas es la versión activa para exportación.
   */
  @Post(':id/cards/:cardId/select-generation/:generationId')
  @HttpCode(HttpStatus.OK)
  selectGeneration(
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Param('generationId', ParseUUIDPipe) generationId: string,
  ) {
    return this.decksService.selectGeneration(cardId, generationId);
  }

  /**
   * PATCH /api/v1/decks/cards/:cardId/prompt
   * Actualiza el prompt Danbooru de una carta.
   */
  @Post('cards/:cardId/prompt')
  @HttpCode(HttpStatus.OK)
  updateCardPrompt(
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Body() dto: { danbooruPrompt: string },
  ) {
    return this.decksService.updateCardPrompt(cardId, dto.danbooruPrompt);
  }

  /**
   * POST /api/v1/decks/:id/cards/:cardId/cancel
   * Cancela el procesamiento de una carta (VLM prompting o Forge render),
   * devuelviéndola al estado PENDING.
   */
  @Post(':id/cards/:cardId/cancel')
  @HttpCode(HttpStatus.OK)
  cancelCard(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('cardId', ParseUUIDPipe) cardId: string,
  ) {
    return this.decksService.cancelCard(id, cardId);
  }

  /**
   * DELETE /api/v1/decks/:id
   * Elimina un mazo y todas sus cartas y generaciones (cascade).
   */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.decksService.remove(id);
  }
}
