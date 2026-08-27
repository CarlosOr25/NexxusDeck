export type DeckStatus =
  | 'DRAFT'
  | 'PARSED'
  | 'VLM_PROMPTING'
  | 'RENDERING'
  | 'READY_FOR_REVIEW'
  | 'EXPORTED';

export type VlmModel =
  | 'GEMINI_3_6_FLASH'
  | 'GEMINI_3_5_FLASH_LITE'
  | 'GEMINI_3_1_PRO'
  | 'GEMINI_1_5_PRO'
  | 'GEMINI_2_0_FLASH';

export type CardType =
  | 'CREATURE'
  | 'BASIC_LAND'
  | 'TOKEN'
  | 'SPELL'
  | 'ARTIFACT'
  | 'ENCHANTMENT'
  | 'PLANESWALKER'
  | 'LAND'
  | 'BATTLE';

export type DfcFace = 'NONE' | 'A' | 'B';

export type CardStatus =
  | 'PENDING'
  | 'VLM_PROMPTED'
  | 'GENERATING'
  | 'GENERATED'
  | 'APPROVED'
  | 'REJECTED';

export type GenerationStatus =
  | 'QUEUED'
  | 'PROCESSING'
  | 'SUCCESS'
  | 'FAILED';

export interface CardGeneration {
  id: string;
  cardId: string;
  vlmRawOutput?: string;
  danbooruPrompt: string;
  negativePrompt: string;
  seed: string | number;
  forgePayload?: Record<string, unknown>;
  forgeMetadata?: Record<string, unknown>;
  imagePath?: string;
  thumbnailPath?: string;
  isSelected: boolean;
  status: GenerationStatus;
  createdAt: string;
}

export interface Card {
  id: string;
  deckId: string;
  name: string;
  oracleName: string;
  typeLine: string;
  cardType: CardType;
  colors: string[];
  isDfc: boolean;
  dfcFace: DfcFace;
  isToken: boolean;
  orderIndex: number;
  scryfallId?: string;
  artCropUrl?: string;
  localArtCropPath?: string;
  status: CardStatus;
  createdAt: string;
  updatedAt: string;
  generations?: CardGeneration[];
  _count?: {
    generations: number;
  };
}

export interface ADetailerTabConfig {
  tabIndex: number;
  model: string;
  prompt?: string;
  negativePrompt?: string;
  confidence?: number;
  denoisingStrength?: number;
}

export interface HiresFixConfig {
  enabled: boolean;
  upscaler: string;
  scale: number;
  steps: number;
  denoisingStrength: number;
}

export interface ForgeConfig {
  steps?: number;
  cfg_scale?: number;
  sampler_name?: string;
  scheduler?: string;
  width?: number;
  height?: number;
  checkpoint?: string;
  clip_skip?: number;
  negative_prompt?: string;
  imagesPerCard?: number;
  hiresFix?: HiresFixConfig;
  adetailerTabs?: ADetailerTabConfig[];
  adetailer_face?: boolean;
  adetailer_face_model?: string;
  adetailer_face_confidence?: number;
  adetailer_face_denoising_strength?: number;
  adetailer_hand?: boolean;
  adetailer_hand_model?: string;
  adetailer_hand_denoising_strength?: number;
}

export interface Deck {
  id: string;
  name: string;
  status: DeckStatus;
  vlmMasterPrompt: string;
  vlmModel: VlmModel;
  rawDecklist: string;
  forgeConfig: ForgeConfig;
  createdAt: string;
  updatedAt: string;
  cards?: Card[];
  _count?: {
    cards: number;
  };
}

export interface CreateDeckPayload {
  name: string;
  vlmMasterPrompt: string;
  vlmModel?: VlmModel;
  rawDecklist: string;
  forgeConfig?: ForgeConfig;
}
