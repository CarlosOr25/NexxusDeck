import {
  Controller,
  Post,
  Get,
  Param,
  ParseUUIDPipe,
  Res,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ExportService } from './export.service';
import type { Response } from 'express';

@Controller('decks')
export class ExportController {
  constructor(private readonly exportService: ExportService) {}

  /**
   * POST /api/v1/decks/:id/export
   * Exporta las imágenes a la carpeta /storage/exports/{deck_name}/
   */
  @Post(':id/export')
  @HttpCode(HttpStatus.OK)
  async exportDeck(@Param('id', ParseUUIDPipe) id: string) {
    return this.exportService.exportDeck(id);
  }

  /**
   * GET /api/v1/decks/:id/export/download
   * Descarga un archivo .zip con todas las cartas aprobadas
   */
  @Get(':id/export/download')
  async downloadZip(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    return this.exportService.streamDeckZip(id, res);
  }
}
