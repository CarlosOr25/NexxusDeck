import { IsString, IsEnum, IsOptional, IsObject } from 'class-validator';
import { VlmModel } from '@prisma/client';

export class UpdateDeckConfigDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  vlmMasterPrompt?: string;

  @IsEnum(VlmModel)
  @IsOptional()
  vlmModel?: VlmModel;

  @IsObject()
  @IsOptional()
  forgeConfig?: Record<string, unknown>;
}
