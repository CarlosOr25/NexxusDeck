import { Module } from '@nestjs/common';
import { DecksController } from './decks.controller';
import { DecksService } from './decks.service';
import { CardsModule } from '../cards/cards.module';
import { ScryfallModule } from '../scryfall/scryfall.module';
import { VlmModule } from '../vlm/vlm.module';

@Module({
  imports: [CardsModule, ScryfallModule, VlmModule],
  controllers: [DecksController],
  providers: [DecksService],
  exports: [DecksService],
})
export class DecksModule {}
