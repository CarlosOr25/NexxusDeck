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
   * Dispara la generación de prompts Danbooru para todas las cartas PENDING
   * del mazo. El proceso es secuencial (~2s/carta por rate limit de Gemini).
   * Para un mazo de 130 cartas: ~5-6 minutos.
   */
  @Post(':id/generate-prompts')
  @HttpCode(HttpStatus.OK)
  generatePrompts(@Param('id', ParseUUIDPipe) id: string) {
    return this.decksService.generatePrompts(id);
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
