import { Module } from '@nestjs/common';
import { MoxfieldParserService } from './moxfield-parser.service';

@Module({
  providers: [MoxfieldParserService],
  exports: [MoxfieldParserService],
})
export class CardsModule {}
