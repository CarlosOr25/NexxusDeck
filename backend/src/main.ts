import * as dotenv from 'dotenv';
import * as path from 'path';
import { static as serveStatic } from 'express';

// Forzar la recarga del archivo .env con override: true para evitar que variables previas en la shell interfieran
dotenv.config({ path: path.resolve(process.cwd(), '.env'), override: true });
dotenv.config({ path: path.resolve(process.cwd(), '..', '.env'), override: true });

import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { AppModule } from './app.module';

// ── BigInt JSON serialization support ─────────────────────────────────────
(BigInt.prototype as any).toJSON = function () {
  return Number(this);
};

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');

  // ── Global Validation Pipe ─────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,           // Strip unknown properties
      forbidNonWhitelisted: true,
      transform: true,           // Auto-transform payloads to DTO instances
    }),
  );

  // ── CORS ───────────────────────────────────────────────────────────────
  app.enableCors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  });

  // ── Serve Storage Files Statically ──────────────────────────────────
  const rawStoragePath = process.env.STORAGE_PATH ?? './storage';
  const storageDir = path.isAbsolute(rawStoragePath)
    ? rawStoragePath
    : path.resolve(process.cwd(), '..', rawStoragePath.replace(/^\.[\/\\]/, ''));
  app.use('/storage', serveStatic(storageDir));

  // ── Global Prefix ──────────────────────────────────────────────────────
  app.setGlobalPrefix('api/v1');

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  logger.log(`🚀 NexusDeck API running on: http://localhost:${port}/api/v1`);
}

bootstrap();
