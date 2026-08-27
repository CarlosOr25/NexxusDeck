import { Controller, Get, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { ForgeService } from './forge.service';

@Controller('forge')
export class ForgeController {
  constructor(private readonly forgeService: ForgeService) {}

  /**
   * GET /api/v1/forge/health
   * Verifica la salud y conexión de Forge SD.
   */
  @Get('health')
  checkHealth() {
    return this.forgeService.checkHealth();
  }

  /**
   * POST /api/v1/forge/txt2img
   * Renderiza una imagen directamente en Forge.
   */
  /**
   * POST /api/v1/forge/txt2img
   * Renderiza una imagen directamente en Forge.
   */
  @Post('txt2img')
  @HttpCode(HttpStatus.OK)
  txt2img(@Body() payload: Record<string, unknown>) {
    return this.forgeService.txt2img(payload);
  }

  /**
   * POST /api/v1/forge/png-info
   * Extrae los metadatos oficiales de una imagen PNG consultando el motor nativo de Forge SD.
   */
  @Post('png-info')
  @HttpCode(HttpStatus.OK)
  getPngInfo(@Body() body: { image: string }) {
    return this.forgeService.getPngInfo(body.image);
  }
}
