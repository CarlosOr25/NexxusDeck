import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { DeckStatus } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { ZipArchive } from 'archiver';
import { Response } from 'express';

@Injectable()
export class ExportService {
  private readonly logger = new Logger(ExportService.name);
  private readonly rootStorage: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    // Centralizar la ruta de storage en un solo lugar, igual que en DecksService
    const rawPath = this.config.get<string>('STORAGE_PATH') ?? './storage';
    this.rootStorage = path.isAbsolute(rawPath)
      ? rawPath
      : path.resolve(process.cwd(), '..', rawPath.replace(/^\.[\\/\\]/, ''));
  }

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
   * Determina el nombre de la subcarpeta en inglés según el tipo de carta.
   */
  private getCardTypeFolder(card: {
    isCommander?: boolean | null;
    isToken?: boolean | null;
    cardType: string;
    typeLine: string;
  }): string {
    if (card.isCommander) return 'Commander';
    if (card.isToken || card.cardType === 'TOKEN' || (card.typeLine || '').toLowerCase().includes('token')) {
      return 'Tokens';
    }

    const t = (card.typeLine || '').toLowerCase();
    const ct = card.cardType;

    // Criaturas (incluyendo Artifact Creature o Enchantment Creature)
    if (ct === 'CREATURE' || t.includes('creature')) return 'Creatures';
    if (t.includes('instant')) return 'Instants';
    if (t.includes('sorcery')) return 'Sorceries';
    if (ct === 'PLANESWALKER' || t.includes('planeswalker')) return 'Planeswalkers';
    if (ct === 'ARTIFACT' || t.includes('artifact')) return 'Artifacts';
    if (ct === 'ENCHANTMENT' || t.includes('enchantment')) return 'Enchantments';
    if (ct === 'BATTLE' || t.includes('battle')) return 'Battles';
    if (ct === 'LAND' || ct === 'BASIC_LAND' || t.includes('land')) return 'Lands';

    return 'Spells';
  }

  /**
   * Construye el nombre limpio de exportación para una carta, incluyendo sufijo DFC si aplica.
   * Devuelve `{ folderName, safeCardName }`.
   */
  private buildCardExportName(card: {
    name: string;
    oracleName?: string | null;
    isDfc?: boolean | null;
    dfcFace?: string | null;
    isCommander?: boolean | null;
    isToken?: boolean | null;
    cardType: string;
    typeLine: string;
  }): { folderName: string; safeCardName: string } {
    const folderName = this.getCardTypeFolder(card);
    let baseName = card.oracleName || card.name;
    if (card.isDfc && card.dfcFace && card.dfcFace !== 'NONE') {
      baseName = `${baseName} [${card.dfcFace}]`;
    }
    return { folderName, safeCardName: this.sanitizeFilename(baseName) };
  }

  /**
   * Exporta las cartas del mazo a carpetas locales separadas por tipo de carta en inglés:
   * /storage/exports/{deck_name}/{CardType}/{card_name}.png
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
    const exportBaseDir = path.join(this.rootStorage, 'exports', safeDeckName);

    if (!fs.existsSync(exportBaseDir)) {
      fs.mkdirSync(exportBaseDir, { recursive: true });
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
      const relativePath = selectedGen.imagePath.replace(/^\/storage\//, '');
      const sourcePath = path.join(this.rootStorage, relativePath);

      if (!fs.existsSync(sourcePath)) {
        this.logger.warn(`Source render file not found: ${sourcePath}`);
        continue;
      }

      const { folderName, safeCardName } = this.buildCardExportName(card);
      const targetFolderDir = path.join(exportBaseDir, folderName);
      if (!fs.existsSync(targetFolderDir)) {
        fs.mkdirSync(targetFolderDir, { recursive: true });
      }

      // Si hay cartas repetidas (ej. 5 Mountain), numerar dentro de su carpeta
      const fileKey = `${folderName}/${safeCardName}`;
      const count = (usedFileNames.get(fileKey) || 0) + 1;
      usedFileNames.set(fileKey, count);

      const targetFileName = count === 1 ? `${safeCardName}.png` : `${safeCardName} (${count}).png`;
      const targetPath = path.join(targetFolderDir, targetFileName);

      fs.copyFileSync(sourcePath, targetPath);
      exportedCount++;
      exportedFiles.push({ cardName: card.name, exportedFile: `${folderName}/${targetFileName}` });
    }

    await this.prisma.deck.update({
      where: { id: deck.id },
      data: { status: DeckStatus.EXPORTED },
    });

    this.logger.log(
      `Deck "${deck.name}" exported: ${exportedCount} cards organized into type folders in ${exportBaseDir}`,
    );

    return {
      message: `Mazo "${deck.name}" exportado con éxito y organizado por tipos.`,
      exportedCount,
      exportPath: exportBaseDir,
      files: exportedFiles,
    };
  }

  /**
   * Genera y transmite un archivo ZIP con todos los renders organizados en subcarpetas por tipo.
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

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeDeckName}.zip"`,
    );

    const archive = new ZipArchive({ zlib: { level: 9 } });

    archive.on('error', (err: Error) => {
      this.logger.error(`Error generating ZIP for deck "${deck.name}": ${err.message}`);
      res.status(500).send({ error: 'Error generating ZIP' });
    });

    archive.pipe(res);

    const zipUsedFileNames = new Map<string, number>();

    for (const card of deck.cards) {
      const selectedGen = card.generations?.[0];
      if (!selectedGen || !selectedGen.imagePath) continue;

      const relativePath = selectedGen.imagePath.replace(/^\/storage\//, '');
      const sourcePath = path.join(this.rootStorage, relativePath);

      if (fs.existsSync(sourcePath)) {
        const { folderName, safeCardName } = this.buildCardExportName(card);

        const fileKey = `${folderName}/${safeCardName}`;
        const count = (zipUsedFileNames.get(fileKey) || 0) + 1;
        zipUsedFileNames.set(fileKey, count);

        const targetFileName = count === 1 ? `${safeCardName}.png` : `${safeCardName} (${count}).png`;
        archive.file(sourcePath, { name: `${folderName}/${targetFileName}` });
      }
    }

    await archive.finalize();
  }
}
