/*
  Warnings:

  - You are about to drop the column `creature_types` on the `cards` table. All the data in the column will be lost.
  - You are about to drop the `banned_tags` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `basic_land_palette_rules` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `contradiction_rules` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `mtg_race_rules` table. If the table is not empty, all the data it contains will be lost.

*/
-- AlterTable
ALTER TABLE "cards" DROP COLUMN "creature_types";

-- DropTable
DROP TABLE "banned_tags";

-- DropTable
DROP TABLE "basic_land_palette_rules";

-- DropTable
DROP TABLE "contradiction_rules";

-- DropTable
DROP TABLE "mtg_race_rules";

-- DropEnum
DROP TYPE "BasicLandType";
