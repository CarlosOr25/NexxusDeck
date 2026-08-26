import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ScryfallService } from './scryfall.service';

@Module({
  imports: [
    HttpModule.register({
      // Rate limit de Scryfall: 10 req/s máximo. 
      // Usamos timeout conservador + encabezado de User-Agent requerido.
      timeout: 10000,
      headers: {
        'User-Agent': 'NexusDeck/1.0 (MTG Proxy Art Automation)',
        Accept: 'application/json',
      },
    }),
  ],
  providers: [ScryfallService],
  exports: [ScryfallService],
})
export class ScryfallModule {}
