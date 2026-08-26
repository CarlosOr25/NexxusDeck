-- CreateEnum
CREATE TYPE "DeckStatus" AS ENUM ('DRAFT', 'PARSED', 'VLM_PROMPTING', 'RENDERING', 'READY_FOR_REVIEW', 'EXPORTED');

-- CreateEnum
CREATE TYPE "VlmModel" AS ENUM ('GEMINI_2_0_FLASH', 'GEMINI_1_5_PRO', 'GEMINI_2_0_PRO');

-- CreateEnum
CREATE TYPE "CardType" AS ENUM ('CREATURE', 'BASIC_LAND', 'TOKEN', 'SPELL', 'ARTIFACT', 'ENCHANTMENT', 'PLANESWALKER', 'LAND', 'BATTLE');

-- CreateEnum
CREATE TYPE "DfcFace" AS ENUM ('NONE', 'A', 'B');

-- CreateEnum
CREATE TYPE "CardStatus" AS ENUM ('PENDING', 'VLM_PROMPTED', 'GENERATING', 'GENERATED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "GenerationStatus" AS ENUM ('QUEUED', 'PROCESSING', 'SUCCESS', 'FAILED');

-- CreateEnum
CREATE TYPE "BasicLandType" AS ENUM ('PLAINS', 'ISLAND', 'SWAMP', 'MOUNTAIN', 'FOREST');

-- CreateTable
CREATE TABLE "decks" (
    "id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "status" "DeckStatus" NOT NULL DEFAULT 'DRAFT',
    "vlm_master_prompt" TEXT NOT NULL,
    "vlm_model" "VlmModel" NOT NULL DEFAULT 'GEMINI_1_5_PRO',
    "raw_decklist" TEXT NOT NULL,
    "forge_config" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "decks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cards" (
    "id" UUID NOT NULL,
    "deck_id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "oracle_name" VARCHAR(255) NOT NULL,
    "type_line" VARCHAR(255) NOT NULL,
    "card_type" "CardType" NOT NULL,
    "colors" TEXT[],
    "creature_types" TEXT[],
    "is_dfc" BOOLEAN NOT NULL DEFAULT false,
    "dfc_face" "DfcFace" NOT NULL DEFAULT 'NONE',
    "is_token" BOOLEAN NOT NULL DEFAULT false,
    "order_index" INTEGER NOT NULL,
    "scryfall_id" VARCHAR(100),
    "art_crop_url" TEXT,
    "local_art_crop_path" TEXT,
    "status" "CardStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "card_generations" (
    "id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "vlm_raw_output" TEXT,
    "danbooru_prompt" TEXT NOT NULL,
    "negative_prompt" TEXT NOT NULL,
    "seed" BIGINT NOT NULL,
    "forge_payload" JSONB NOT NULL,
    "forge_metadata" JSONB,
    "image_path" TEXT,
    "thumbnail_path" TEXT,
    "is_selected" BOOLEAN NOT NULL DEFAULT false,
    "status" "GenerationStatus" NOT NULL DEFAULT 'QUEUED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "card_generations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contradiction_rules" (
    "id" UUID NOT NULL,
    "trigger_tag" VARCHAR(100) NOT NULL,
    "blocked_tags" TEXT[],
    "rule_name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contradiction_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "banned_tags" (
    "id" UUID NOT NULL,
    "tag_name" VARCHAR(100) NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "banned_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mtg_race_rules" (
    "id" UUID NOT NULL,
    "creature_type" VARCHAR(100) NOT NULL,
    "forced_tags" TEXT[],
    "forbidden_tags" TEXT[],
    "priority" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mtg_race_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "basic_land_palette_rules" (
    "id" UUID NOT NULL,
    "land_type" "BasicLandType" NOT NULL,
    "palette_tags" TEXT[],
    "guidelines" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "basic_land_palette_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forge_presets" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "config" JSONB NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "forge_presets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cards_deck_id_idx" ON "cards"("deck_id");

-- CreateIndex
CREATE INDEX "cards_status_idx" ON "cards"("status");

-- CreateIndex
CREATE INDEX "cards_order_index_idx" ON "cards"("order_index");

-- CreateIndex
CREATE INDEX "card_generations_card_id_idx" ON "card_generations"("card_id");

-- CreateIndex
CREATE INDEX "card_generations_status_idx" ON "card_generations"("status");

-- CreateIndex
CREATE UNIQUE INDEX "banned_tags_tag_name_key" ON "banned_tags"("tag_name");

-- CreateIndex
CREATE UNIQUE INDEX "mtg_race_rules_creature_type_key" ON "mtg_race_rules"("creature_type");

-- CreateIndex
CREATE UNIQUE INDEX "basic_land_palette_rules_land_type_key" ON "basic_land_palette_rules"("land_type");

-- AddForeignKey
ALTER TABLE "cards" ADD CONSTRAINT "cards_deck_id_fkey" FOREIGN KEY ("deck_id") REFERENCES "decks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_generations" ADD CONSTRAINT "card_generations_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;
