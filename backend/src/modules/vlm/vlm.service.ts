import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import axios from 'axios';

// ── Constantes de configuración VLM ──────────────────────────────────────────
const VLM_GENERATION_TEMPERATURE = 0.85;
const VLM_GENERATION_TOP_P = 0.95;
const VLM_MAX_RETRIES = 3;
const VLM_REQUEST_TIMEOUT_MS = 90_000;
const VLM_RATE_LIMIT_BASE_WAIT_S = 8;  // 8s, 16s por intento
const VLM_TRANSIENT_ERROR_WAIT_MS = 4_000;
const VLM_ART_CROP_DOWNLOAD_TIMEOUT_MS = 15_000;

// URL de la API de OpenRouter
const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

// Mapa de enum VlmModel (Prisma) al string del modelo en OpenRouter
export const VLM_MODEL_MAP: Record<string, string> = {
  GEMINI_4_HYDROGEN:     'google/gemini-4-hydrogen',     // Gemini 4 Hydrogen: rápido, económico y eficiente
  GEMINI_4_NEON:         'google/gemini-4-neon',         // Gemini 4 Neon: equilibrio velocidad/calidad
  GEMINI_4_CARBON:       'google/gemini-4-carbon',       // Gemini 4 Carbon: visión y precisión frontier
  GEMINI_4_ARGON:        'google/gemini-4-argon',        // Gemini 4 Argon: flagship de máximo razonamiento
  GEMINI_3_6_FLASH:      'google/gemini-3.8-flash',      // Gemini 3.8 Flash
  GEMINI_3_5_FLASH_LITE: 'google/gemini-2.5-flash-lite', // Ultra rápido y ultra económico
  GEMINI_3_1_PRO:        'google/gemini-2.5-pro',        // Razonamiento profundo
  // Retrocompatibilidad
  GEMINI_2_0_FLASH:      'google/gemini-3.8-flash',
  GEMINI_1_5_PRO:        'google/gemini-3.8-flash',
  GEMINI_2_0_PRO:        'google/gemini-2.5-pro',
};

export interface DanbooruPromptResult {
  vlmRawOutput: string;
  danbooruPrompt: string;
}

/** Estructura mínima de un error con status HTTP */
interface HttpErrorLike {
  response?: {
    status?: number;
    data?: {
      error?: {
        message?: string;
        code?: string | number;
        status?: string;
      };
    };
  };
  message?: string;
  code?: string;
  isQuotaExceeded?: boolean;
}

export class GeminiQuotaExceededException extends Error {
  public readonly isQuotaExceeded = true;
  public readonly model: string;
  constructor(model: string, message: string) {
    super(message);
    this.name = 'GeminiQuotaExceededException';
    this.model = model;
  }
}

export function isGeminiQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as HttpErrorLike;
  if (e.isQuotaExceeded) return true;
  const status = e.response?.status;
  const message = (e.response?.data?.error?.message || e.message || '').toLowerCase();
  const code = String(e.response?.data?.error?.code ?? '');
  const statusStr = (e.response?.data?.error?.status || '').toLowerCase();

  return (
    status === 429 ||
    status === 402 ||
    code === '429' ||
    code === '402' ||
    statusStr === 'resource_exhausted' ||
    statusStr === 'insufficient_quota' ||
    message.includes('quota') ||
    message.includes('credits') ||
    message.includes('credit limit') ||
    message.includes('resource_exhausted') ||
    message.includes('rate limit') ||
    message.includes('too many requests')
  );
}

@Injectable()
export class VlmService {
  private readonly logger = new Logger(VlmService.name);
  private readonly storagePath: string;

  constructor(private readonly config: ConfigService) {
    const rawKey =
      this.config.get<string>('OPENROUTER_API_KEY') ??
      process.env.OPENROUTER_API_KEY ??
      this.config.get<string>('GEMINI_API_KEY') ??
      process.env.GEMINI_API_KEY;

    if (!rawKey || rawKey === 'your_openrouter_api_key_here') {
      this.logger.warn('⚠️  OPENROUTER_API_KEY no configurada. VlmService no funcionará.');
    } else {
      this.logger.log(`✅ API Key para VLM cargada (${rawKey.substring(0, 10)}...)`);
    }

    // Resolver siempre como ruta absoluta desde la raíz del proyecto
    const rawPath = this.config.get<string>('STORAGE_PATH') ?? './storage';
    this.storagePath = path.isAbsolute(rawPath)
      ? rawPath
      : path.resolve(process.cwd(), '..', rawPath.replace(/^\.[\\/\\]/, ''));
    this.logger.log(`VlmService: storage path -> ${this.storagePath}`);
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Envía una carta al endpoint VLM (imagen + nombre + tipo)
  //  Soporta OpenRouter (con modelos Gemini) y fallback a Google AI Studio.
  // ────────────────────────────────────────────────────────────────────────────
  async generateDanbooruPrompt(
    chatContext: { vlmMasterPrompt: string; modelName: string },
    cardName: string,
    typeLine: string,
    localImagePath: string,
    variationDirective?: string,
  ): Promise<DanbooruPromptResult> {
    const rawKey =
      this.config.get<string>('OPENROUTER_API_KEY') ??
      process.env.OPENROUTER_API_KEY ??
      this.config.get<string>('GEMINI_API_KEY') ??
      process.env.GEMINI_API_KEY ??
      '';
    const apiKey = rawKey.replace(/^["']|["']$/g, '').trim();
    if (!apiKey || apiKey === 'your_openrouter_api_key_here') {
      throw new Error(
        'OPENROUTER_API_KEY no está configurada en el archivo .env. ' +
        'Configura tu clave en el archivo .env.',
      );
    }

    const imageBuffer = fs.readFileSync(localImagePath);
    const base64Image = imageBuffer.toString('base64');
    const ext = path.extname(localImagePath).toLowerCase();
    const mimeType = ext === '.png' ? 'image/png' : 'image/jpeg';

    const primaryModel = chatContext.modelName || 'google/gemini-4-hydrogen';
    const isOpenRouter = apiKey.startsWith('sk-or-') || !apiKey.startsWith('AQ.');

    const userPromptText = variationDirective
      ? `Carta: "${cardName}"\nTipo: ${typeLine}\nVARIACIÓN REQUERIDA: ${variationDirective}\n\nGenera el prompt de Danbooru para esta carta.`
      : `Carta: "${cardName}"\nTipo: ${typeLine}\n\nGenera el prompt de Danbooru para esta carta.`;

    this.logger.log(`Enviando a VLM (${primaryModel}) vía ${isOpenRouter ? 'OpenRouter' : 'Google AI Studio'} para "${cardName}":\n${userPromptText.substring(0, 300)}...`);

    let lastError: unknown = null;

    for (let attempt = 1; attempt <= VLM_MAX_RETRIES; attempt++) {
      try {
        let rawOutput = '';

        if (isOpenRouter) {
          const modelId = primaryModel.startsWith('google/') ? primaryModel : `google/${primaryModel}`;
          const payload = {
            model: modelId,
            messages: [
              {
                role: 'system',
                content: chatContext.vlmMasterPrompt,
              },
              {
                role: 'user',
                content: [
                  {
                    type: 'text',
                    text: userPromptText,
                  },
                  {
                    type: 'image_url',
                    image_url: {
                      url: `data:${mimeType};base64,${base64Image}`,
                    },
                  },
                ],
              },
            ],
            temperature: VLM_GENERATION_TEMPERATURE,
            top_p: VLM_GENERATION_TOP_P,
          };

          const response = await axios.post(OPENROUTER_API_URL, payload, {
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${apiKey}`,
              'HTTP-Referer': 'https://nexusdeck.local',
              'X-Title': 'NexusDeck',
            },
            timeout: VLM_REQUEST_TIMEOUT_MS,
          });

          rawOutput = response.data?.choices?.[0]?.message?.content || '';
        } else {
          // Fallback legacy para claves directas de Google AI Studio
          const googleModelId = primaryModel.replace(/^google\//, '');
          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${googleModelId}:generateContent`;
          const payload = {
            system_instruction: { parts: [{ text: chatContext.vlmMasterPrompt }] },
            contents: [
              {
                role: 'user',
                parts: [
                  { inline_data: { mime_type: mimeType, data: base64Image } },
                  { text: userPromptText },
                ],
              },
            ],
            generationConfig: {
              temperature: VLM_GENERATION_TEMPERATURE,
              topP: VLM_GENERATION_TOP_P,
            },
          };
          const response = await axios.post(endpoint, payload, {
            headers: {
              'Content-Type': 'application/json',
              'X-goog-api-key': apiKey,
            },
            timeout: VLM_REQUEST_TIMEOUT_MS,
          });
          const candidate = response.data?.candidates?.[0];
          const parts = candidate?.content?.parts ?? [];
          rawOutput = parts
            .map((p: { text?: string }) => p.text || '')
            .filter((t: string) => t.trim().length > 0)
            .join('\n');
        }

        const danbooruPrompt = this.cleanDanbooruPrompt(rawOutput);

        if (!danbooruPrompt || danbooruPrompt.trim().length < 8) {
          throw new Error(
            `El modelo retornó un prompt vacío o bloqueado para "${cardName}"`,
          );
        }

        return { vlmRawOutput: rawOutput, danbooruPrompt };
      } catch (err: unknown) {
        lastError = err;
        const e = err as HttpErrorLike;
        const status = e.response?.status;
        const errMsg = e.response?.data?.error?.message || e.message;

        if (status === 402) {
          this.logger.error(`Saldo insuficiente en OpenRouter: ${errMsg}`);
          throw new GeminiQuotaExceededException(
            primaryModel,
            `Saldo insuficiente en tu cuenta de OpenRouter. Recarga saldo en https://openrouter.ai/credits (${errMsg})`,
          );
        }

        if (isGeminiQuotaError(err)) {
          if (attempt < VLM_MAX_RETRIES) {
            const waitSeconds = attempt * VLM_RATE_LIMIT_BASE_WAIT_S;
            this.logger.warn(
              `Rate limit temporal (429) en VLM para "${cardName}". Reintentando en ${waitSeconds}s (intento ${attempt}/${VLM_MAX_RETRIES})...`,
            );
            await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
            continue;
          }

          this.logger.error(`Cuota/Rate-limit definitivamente agotado para "${primaryModel}" tras ${VLM_MAX_RETRIES} intentos.`);
          throw new GeminiQuotaExceededException(
            primaryModel,
            `Se agotó la cuota/límite de velocidad para el modelo "${primaryModel}" (${errMsg})`,
          );
        }

        // Otros errores transitorios (503 / 500 / timeout)
        if (attempt < VLM_MAX_RETRIES && (status === 503 || status === 500 || status === 524 || (e as any).code === 'ECONNABORTED')) {
          this.logger.warn(`Error transitorio ${status || (e as any).code} en VLM para "${cardName}". Reintentando en ${VLM_TRANSIENT_ERROR_WAIT_MS}ms...`);
          await new Promise((resolve) => setTimeout(resolve, VLM_TRANSIENT_ERROR_WAIT_MS));
          continue;
        }

        this.logger.warn(`VLM Model ${primaryModel} returned status ${status}: ${errMsg}`);
        throw err;
      }
    }

    throw lastError;
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Descarga el art_crop de Scryfall a disco local
  //  para enviarlo al VLM como imagen inline.
  // ────────────────────────────────────────────────────────────────────────────
  async downloadArtCrop(
    url: string,
    deckId: string,
    cardId: string,
  ): Promise<string> {
    const dir = path.join(this.storagePath, 'art_crops', deckId);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    // Determinar extensión desde el pathname de la URL (robusto con query params)
    let ext = '.jpg';
    try {
      const urlPathname = new URL(url).pathname;
      const urlExt = path.extname(urlPathname).toLowerCase();
      if (urlExt === '.png' || urlExt === '.jpg' || urlExt === '.jpeg' || urlExt === '.webp') {
        ext = urlExt === '.jpeg' ? '.jpg' : urlExt;
      }
    } catch {
      ext = url.includes('.png') ? '.png' : '.jpg';
    }

    const destPath = path.join(dir, `${cardId}${ext}`);

    // Si ya está descargada, no la volvemos a bajar
    if (fs.existsSync(destPath)) {
      this.logger.debug(`Art crop already downloaded: ${destPath}`);
      return destPath;
    }

    this.logger.debug(`Downloading art crop: ${url}`);
    const response = await axios.get<ArrayBuffer>(url, {
      responseType: 'arraybuffer',
      headers: {
        'User-Agent': 'NexusDeck/1.0 (MTG Proxy Art Automation)',
      },
      timeout: VLM_ART_CROP_DOWNLOAD_TIMEOUT_MS,
    });

    fs.writeFileSync(destPath, Buffer.from(response.data));
    return destPath;
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Limpia la respuesta del VLM para extraer solo el prompt de Danbooru.
  //  Elimina bloques markdown, texto introductorio y texto explicativo.
  // ────────────────────────────────────────────────────────────────────────────
  private cleanDanbooruPrompt(raw: string): string {
    // Eliminar bloques de código markdown (```...```)
    let cleaned = raw.replace(/```[\w]*\n?([\s\S]*?)```/g, '$1');

    // Si hay varias líneas, tomar la que parezca contener tags Danbooru
    // (líneas con comas y tags en formato danbooru)
    const lines = cleaned
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    // Buscar la línea más larga con comas (probable lista de tags)
    const tagLine = lines.sort((a, b) => b.length - a.length)[0] ?? cleaned;

    // Limpiar asteriscos, negritas de markdown y espacios extra
    cleaned = tagLine
      .replace(/\*\*/g, '')
      .replace(/\*/g, '')
      .replace(/#+\s/g, '')
      .trim();

    return cleaned;
  }
}
