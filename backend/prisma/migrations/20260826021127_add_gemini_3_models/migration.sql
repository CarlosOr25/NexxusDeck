-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "VlmModel" ADD VALUE 'GEMINI_3_6_FLASH';
ALTER TYPE "VlmModel" ADD VALUE 'GEMINI_3_5_FLASH_LITE';
ALTER TYPE "VlmModel" ADD VALUE 'GEMINI_3_1_PRO';
