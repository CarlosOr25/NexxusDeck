import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import * as path from 'path';
import { DatabaseModule } from './database/database.module';
import { DecksModule } from './modules/decks/decks.module';
import { ForgeModule } from './modules/forge/forge.module';
import { ExportModule } from './modules/export/export.module';

@Module({
  imports: [
    // ── Config Module (loads .env) ──────────────────────────────────────
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        path.resolve(process.cwd(), '.env'),
        path.resolve(process.cwd(), '..', '.env'),
        path.resolve(__dirname, '../../.env'),
        path.resolve(__dirname, '../../../.env'),
      ],
    }),
    // ── Database Module (PrismaService - global) ────────────────────────
    DatabaseModule,
    // ── Feature Modules ─────────────────────────────────────────────────
    DecksModule,
    ForgeModule,
    ExportModule,
  ],
})
export class AppModule {}
