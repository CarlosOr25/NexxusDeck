import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenAI } from '@google/genai';
import * as fs from 'fs';
import * as path from 'path';
import axios from 'axios';

// Mapa de enum VlmModel (Prisma) al string del modelo de Gemini
export const VLM_MODEL_MAP: Record<string, string> = {
  GEMINI_3_6_FLASH:      'gemini-3.6-flash',       // Recomendado: alta velocidad y calidad
  GEMINI_3_5_FLASH_LITE: 'gemini-3.5-flash-lite',  // Ultra rápido
  GEMINI_3_1_PRO:        'gemini-3.1-pro-preview', // Razonamiento profundo
  // Retrocompatibilidad
  GEMINI_2_0_FLASH:      'gemini-3.6-flash',
  GEMINI_1_5_PRO:        'gemini-3.6-flash',
  GEMINI_2_0_PRO:        'gemini-3.1-pro-preview',
};

export interface DanbooruPromptResult {
  vlmRawOutput: string;
  danbooruPrompt: string;
}

@Injectable()
export class VlmService {
  private readonly logger = new Logger(VlmService.name);
  private readonly genAI: GoogleGenAI;
  private readonly storagePath: string;

  constructor(private readonly config: ConfigService) {
    const apiKey = this.config.get<string>('GEMINI_API_KEY');
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
      this.logger.warn('⚠️  GEMINI_API_KEY no configurada. VlmService no funcionará.');
    } else {
      this.logger.log(`✅ GEMINI_API_KEY cargada (${apiKey.substring(0, 8)}...)`);
    }
    this.genAI = new GoogleGenAI({ apiKey: apiKey ?? '' });
    // Resolver siempre como ruta absoluta desde la raíz del proyecto
    const rawPath = this.config.get<string>('STORAGE_PATH') ?? './storage';
    this.storagePath = path.isAbsolute(rawPath)
      ? rawPath
      : path.resolve(process.cwd(), '..', rawPath.replace(/^\.[\\/\\]/, ''));
    this.logger.log(`VlmService: storage path -> ${this.storagePath}`);
  }

  // ────────────────────────────────────────────────────────────────────────────
  //  Crea una sesión de chat con Gemini usando el Prompt Maestro VLM
  //  como System Instructions. Esta sesión mantiene contexto entre cartas.
  // ────────────────────────────────────────────────────────────────────────────
  // ────────────────────────────────────────────────────────────────────────────
  //  Envía una carta al endpoint REST de Gemini (imagen + nombre + tipo)
  //  usando el encabezado oficial X-goog-api-key compatible con claves AQ.
  // ────────────────────────────────────────────────────────────────────────────
  async generateDanbooruPrompt(
    chatContext: { vlmMasterPrompt: string; modelName: string },
    cardName: string,
    typeLine: string,
    localImagePath: string,
  ): Promise<DanbooruPromptResult> {
    const rawKey = this.config.get<string>('GEMINI_API_KEY') ?? process.env.GEMINI_API_KEY ?? '';
    const apiKey = rawKey.replace(/^["']|["']$/g, '').trim();
    this.logger.log(`Calling Gemini with key: "${apiKey.substring(0, 10)}...${apiKey.substring(apiKey.length - 6)}" (length: ${apiKey.length})`);
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
      throw new Error(
        'GEMINI_API_KEY no está configurada en el archivo .env. ' +
        'Obtén una en https://aistudio.google.com/app/apikey',
      );
    }

    const imageBuffer = fs.readFileSync(localImagePath);
    const base64Image = imageBuffer.toString('base64');
    const ext = path.extname(localImagePath).toLowerCase();
    const mimeType = ext === '.png' ? 'image/png' : 'image/jpeg';

    const primaryModel = chatContext.modelName || 'gemini-3.5-flash-lite';
    const fallbackModels = Array.from(
      new Set([primaryModel, 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash']),
    );

    const payload = {
      system_instruction: {
        parts: [{ text: chatContext.vlmMasterPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              inline_data: {
                mime_type: mimeType,
                data: base64Image,
              },
            },
            {
              text: `Carta: "${cardName}"\nTipo: ${typeLine}\n\nGenera el prompt de Danbooru para esta carta.`,
            },
          ],
        },
      ],
    };

    let lastError: Error | null = null;

    for (const model of fallbackModels) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      try {
        const response = await axios.post(endpoint, payload, {
          headers: {
            'Content-Type': 'application/json',
            'X-goog-api-key': apiKey,
          },
          timeout: 25000,
        });

        const rawOutput = response.data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        const danbooruPrompt = this.cleanDanbooruPrompt(rawOutput);

        return { vlmRawOutput: rawOutput, danbooruPrompt };
      } catch (err: any) {
        const status = err.response?.status;
        this.logger.warn(`Model ${model} returned ${status} (${err.response?.data?.error?.message || err.message}) — trying fallback...`);
        lastError = err;
        // Si no es un error de sobrecarga (503/429/404), igual probamos el siguiente
        await new Promise((r) => setTimeout(r, 500));
      }
    }

    throw lastError ?? new Error(`All Gemini models failed for card "${cardName}"`);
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

    // Determinar extensión según la URL
    const ext = url.includes('.png') ? '.png' : '.jpg';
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
      timeout: 15000,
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
