import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database/database.module';
import { DecksModule } from './modules/decks/decks.module';
import { ForgeModule } from './modules/forge/forge.module';

@Module({
  imports: [
    // ── Config Module (loads .env) ──────────────────────────────────────
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '../.env',
    }),
    // ── Database Module (PrismaService - global) ────────────────────────
    DatabaseModule,
    // ── Feature Modules ─────────────────────────────────────────────────
    DecksModule,
    ForgeModule,
    // ExportModule,← Fase 5
  ],
})
export class AppModule {}
