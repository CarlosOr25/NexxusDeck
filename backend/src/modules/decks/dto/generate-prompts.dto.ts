import { IsArray, IsBoolean, IsOptional, IsUUID } from 'class-validator';

export class GeneratePromptsDto {
  /**
   * IDs específicos de las cartas a procesar.
   * Si no se envía o está vacío, procesa todas las cartas en estado PENDING.
   */
  @IsArray()
  @IsOptional()
  @IsUUID('4', { each: true, message: 'Cada cardId debe ser un UUID válido' })
  cardIds?: string[];

  /**
   * Modo Pipeline: si es true, cada carta cuyo prompt termine en Gemini
   * se encola automáticamente en Forge SD para renderizar en paralelo.
   */
  @IsBoolean()
  @IsOptional()
  autoRender?: boolean;
}
