import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

export interface ForgeHealthResponse {
  online: boolean;
  apiEnabled: boolean;
  message?: string;
  models?: string[];
}

@Injectable()
export class ForgeService {
  private readonly logger = new Logger(ForgeService.name);
  private readonly forgeUrl: string;

  constructor(private readonly config: ConfigService) {
    this.forgeUrl = this.config.get<string>('FORGE_API_URL') ?? 'http://127.0.0.1:7860';
  }

  /**
   * Verifica si Forge está corriendo y si el flag --api está activo.
   */
  async checkHealth(): Promise<ForgeHealthResponse> {
    try {
      // 1. Probar el endpoint de la API SD
      const apiRes = await axios.get(`${this.forgeUrl}/sdapi/v1/sd-models`, {
        timeout: 2500,
      });
      if (apiRes.status === 200) {
        const models = Array.isArray(apiRes.data)
          ? apiRes.data.map((m: { title: string }) => m.title)
          : [];
        return { online: true, apiEnabled: true, models };
      }
    } catch {
      // 2. Si falló /sdapi/v1/sd-models, probar si al menos la UI web de Forge está arriba
      try {
        const webRes = await axios.get(this.forgeUrl, { timeout: 2000 });
        if (webRes.status === 200) {
          return {
            online: true,
            apiEnabled: false,
            message: 'Forge está corriendo pero falta el argumento --api al iniciar.',
          };
        }
      } catch {
        return { online: false, apiEnabled: false, message: `Forge no está corriendo en ${this.forgeUrl}` };
      }
    }
    return { online: false, apiEnabled: false };
  }

  /**
   * Envía una petición txt2img a Forge SD.
   */
  async txt2img(payload: Record<string, unknown>): Promise<{
    images: string[];
    info: string;
    parameters: Record<string, unknown>;
  }> {
    const res = await axios.post(`${this.forgeUrl}/sdapi/v1/txt2img`, payload, {
      timeout: 600000, // 10 minutos máximo por render (permite warmup/compile + batch + detailers)
    });
    return res.data;
  }

  /**
   * Envía una señal de interrupción inmediata a Forge SD para abortar la generación en GPU.
   */
  async interrupt(): Promise<{ success: boolean }> {
    try {
      await axios.post(`${this.forgeUrl}/sdapi/v1/interrupt`, {}, { timeout: 3000 });
      this.logger.log('Señal de interrupción /sdapi/v1/interrupt enviada con éxito a Forge SD');
      return { success: true };
    } catch (err) {
      this.logger.warn(`No se pudo enviar interrupción a Forge: ${String(err)}`);
      return { success: false };
    }
  }

  /**
   * Salta el paso o imagen actual en Forge.
   */
  async skip(): Promise<{ success: boolean }> {
    try {
      await axios.post(`${this.forgeUrl}/sdapi/v1/skip`, {}, { timeout: 3000 });
      return { success: true };
    } catch (err) {
      return { success: false };
    }
  }

  /**
   * Envía una imagen PNG en base64 a Forge SD para extraer todos los metadatos nativos.
   */
  async getPngInfo(image: string): Promise<{
    info: string;
    items?: Record<string, unknown>;
    parameters?: Record<string, unknown>;
  }> {
    const res = await axios.post(
      `${this.forgeUrl}/sdapi/v1/png-info`,
      { image },
      { timeout: 15000 },
    );
    return res.data;
  }
}
