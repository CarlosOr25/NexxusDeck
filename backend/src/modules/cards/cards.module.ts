import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { MoxfieldParserService } from './moxfield-parser.service';

@Module({
  imports: [HttpModule],
  providers: [MoxfieldParserService],
  exports: [MoxfieldParserService],
})
export class CardsModule {}
