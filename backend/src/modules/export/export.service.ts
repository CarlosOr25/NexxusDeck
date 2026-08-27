import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import * as fs from 'fs';
import * as path from 'path';
import archiver from 'archiver';
import { Response } from 'express';

@Injectable()
export class ExportService {
  private readonly logger = new Logger(ExportService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Sanitiza un nombre para que sea seguro en cualquier sistema de archivos (Windows, Linux, macOS).
   */
  private sanitizeFilename(name: string): string {
    return name
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Exporta las cartas del mazo a una carpeta local en /storage/exports/{deck_name}/
   * Nomenclatura solicitada por el usuario: Solo el nombre de la carta (sin prefijo 001 -).
   */
  async exportDeck(deckId: string) {
    const deck = await this.prisma.deck.findUnique({
      where: { id: deckId },
      include: {
        cards: {
          include: {
            generations: {
              where: { isSelected: true },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
          orderBy: { orderIndex: 'asc' },
        },
      },
    });

    if (!deck) {
      throw new NotFoundException(`Deck with id "${deckId}" not found`);
    }

    const safeDeckName = this.sanitizeFilename(deck.name);
    const rootStorage = path.join(process.cwd(), '..', 'storage');
    const exportDir = path.join(rootStorage, 'exports', safeDeckName);

    if (!fs.existsSync(exportDir)) {
      fs.mkdirSync(exportDir, { recursive: true });
    }

    let exportedCount = 0;
    const exportedFiles: { cardName: string; exportedFile: string }[] = [];
    const usedFileNames = new Map<string, number>();

    for (const card of deck.cards) {
      const selectedGen = card.generations?.[0];
      if (!selectedGen || !selectedGen.imagePath) {
        continue; // Carta aún no renderizada
      }

      // Resolver ruta absoluta del archivo de render
      // imagePath es ej. "/storage/renders/{deckId}/{filename}.png"
      const relativePath = selectedGen.imagePath.replace(/^\/storage\//, '');
      const sourcePath = path.join(rootStorage, relativePath);

      if (!fs.existsSync(sourcePath)) {
        this.logger.warn(`Source render file not found: ${sourcePath}`);
        continue;
      }

      // Nombre de exportación limpio: solo el nombre de la carta
      let baseName = card.oracleName || card.name;
      if (card.isDfc && card.dfcFace !== 'NONE') {
        baseName = `${baseName} [${card.dfcFace}]`;
      }
      const safeCardName = this.sanitizeFilename(baseName);

      // Si hay cartas repetidas (ej. 5 Mountain), numerar las siguientes
      const count = (usedFileNames.get(safeCardName) || 0) + 1;
      usedFileNames.set(safeCardName, count);

      const targetFileName = count === 1 ? `${safeCardName}.png` : `${safeCardName} (${count}).png`;
      const targetPath = path.join(exportDir, targetFileName);

      fs.copyFileSync(sourcePath, targetPath);
      exportedCount++;
      exportedFiles.push({ cardName: card.name, exportedFile: targetFileName });
    }

    await this.prisma.deck.update({
      where: { id: deck.id },
      data: { status: 'EXPORTED' },
    });

    this.logger.log(
      `Deck "${deck.name}" exported: ${exportedCount} cards copied to ${exportDir}`,
    );

    return {
      message: `Mazo "${deck.name}" exportado con éxito`,
      exportedCount,
      exportPath: exportDir,
      files: exportedFiles,
    };
  }

  /**
   * Genera y transmite un archivo ZIP con todos los renders seleccionados del mazo.
   */
  async streamDeckZip(deckId: string, res: Response): Promise<void> {
    const deck = await this.prisma.deck.findUnique({
      where: { id: deckId },
      include: {
        cards: {
          include: {
            generations: {
              where: { isSelected: true },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
          orderBy: { orderIndex: 'asc' },
        },
      },
    });

    if (!deck) {
      throw new NotFoundException(`Deck with id "${deckId}" not found`);
    }

    const safeDeckName = this.sanitizeFilename(deck.name);
    const rootStorage = path.join(process.cwd(), '..', 'storage');

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeDeckName}.zip"`,
    );

    const archive = typeof (archiver as any) === 'function'
      ? (archiver as any)('zip', { zlib: { level: 9 } })
      : new (archiver as any).ZipArchive({ zlib: { level: 9 } });

    archive.on('error', (err: any) => {
      this.logger.error(`Error generating ZIP for deck "${deck.name}": ${err.message}`);
      res.status(500).send({ error: 'Error generating ZIP' });
    });

    archive.pipe(res);

    const zipUsedFileNames = new Map<string, number>();

    for (const card of deck.cards) {
      const selectedGen = card.generations?.[0];
      if (!selectedGen || !selectedGen.imagePath) continue;

      const relativePath = selectedGen.imagePath.replace(/^\/storage\//, '');
      const sourcePath = path.join(rootStorage, relativePath);

      if (fs.existsSync(sourcePath)) {
        let baseName = card.oracleName || card.name;
        if (card.isDfc && card.dfcFace !== 'NONE') {
          baseName = `${baseName} [${card.dfcFace}]`;
        }
        const safeCardName = this.sanitizeFilename(baseName);

        const count = (zipUsedFileNames.get(safeCardName) || 0) + 1;
        zipUsedFileNames.set(safeCardName, count);

        const targetFileName = count === 1 ? `${safeCardName}.png` : `${safeCardName} (${count}).png`;
        archive.file(sourcePath, { name: targetFileName });
      }
    }

    await archive.finalize();
  }
}
