import { IsArray, IsOptional, IsUUID } from 'class-validator';

export class RenderCardsDto {
  /**
   * IDs específicos de las cartas a renderizar en Forge.
   * Si no se envía o está vacío, renderiza todas las cartas con prompt Danbooru.
   */
  @IsArray()
  @IsOptional()
  @IsUUID('4', { each: true, message: 'Cada cardId debe ser un UUID válido' })
  cardIds?: string[];
}
