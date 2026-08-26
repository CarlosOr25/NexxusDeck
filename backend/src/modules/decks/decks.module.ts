import { Module } from '@nestjs/common';
import { DecksController } from './decks.controller';
import { DecksService } from './decks.service';
import { CardsModule } from '../cards/cards.module';
import { ScryfallModule } from '../scryfall/scryfall.module';
import { VlmModule } from '../vlm/vlm.module';
import { ForgeModule } from '../forge/forge.module';

@Module({
  imports: [CardsModule, ScryfallModule, VlmModule, ForgeModule],
  controllers: [DecksController],
  providers: [DecksService],
  exports: [DecksService],
})
export class DecksModule {}
