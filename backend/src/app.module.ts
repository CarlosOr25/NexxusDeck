import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database/database.module';
import { DecksModule } from './modules/decks/decks.module';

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
    // VlmModule,   ← Fase 3
    // ForgeModule, ← Fase 4
    // ExportModule,← Fase 5
  ],
})
export class AppModule {}
