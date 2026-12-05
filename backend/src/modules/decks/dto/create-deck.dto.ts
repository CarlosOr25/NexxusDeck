import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsOptional,
  IsObject,
  MinLength,
} from 'class-validator';
import { VlmModel } from '@prisma/client';

export class CreateDeckDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  /**
   * System Instructions completas para Gemini:
   * temática, reglas de Danbooru, encuadre, razas, etc.
   * El usuario lo escribe manualmente antes de procesar el mazo.
   */
  @IsString()
  @IsNotEmpty()
  @MinLength(10, { message: 'El Prompt Maestro VLM debe tener al menos 10 caracteres' })
  vlmMasterPrompt: string;

  @IsEnum(VlmModel)
  @IsOptional()
  vlmModel?: VlmModel;

  /**
   * Enlace opcional de Moxfield para importar el mazo directamente
   * Ej: "https://www.moxfield.com/decks/vq0f9UUzvUqPX4aOF7wrZw"
   */
  @IsString()
  @IsOptional()
  moxfieldUrl?: string;

  /**
   * Texto pegado directamente desde Moxfield (opcional si se pasa moxfieldUrl).
   * Ej: "1 Sol Ring\n1 Delver of Secrets\n4 Island"
   */
  @IsString()
  @IsOptional()
  rawDecklist?: string;

  /**
   * Lista personalizada de tokens con sus cantidades y nombres exactos.
   * Ej: "1 Ape Villain [TMSC] {10}\n5 Copy [TMSC] {1}"
   */
  @IsString()
  @IsOptional()
  tokensList?: string;

  /**
   * Configuración de Forge SD: steps, cfg_scale, sampler_name,
   * scheduler, width, height, checkpoint, clip_skip, negative_prompt,
   * adetailer_face, adetailer_hand, etc.
   * Si no se envía, se usa el ForgePreset por defecto.
   */
  @IsObject()
  @IsOptional()
  forgeConfig?: Record<string, unknown>;
}
