import { IsArray, IsOptional, IsUUID } from 'class-validator';

export class GeneratePromptsDto {
  /**
   * IDs específicos de las cartas a procesar.
   * Si no se envía o está vacío, procesa todas las cartas en estado PENDING.
   */
  @IsArray()
  @IsOptional()
  @IsUUID('4', { each: true, message: 'Cada cardId debe ser un UUID válido' })
  cardIds?: string[];
}
