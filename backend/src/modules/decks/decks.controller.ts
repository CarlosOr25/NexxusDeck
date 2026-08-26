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
   * DELETE /api/v1/decks/:id
   * Elimina un mazo y todas sus cartas y generaciones (cascade).
   */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.decksService.remove(id);
  }
}
