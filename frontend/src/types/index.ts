export type DeckStatus =
  | 'DRAFT'
  | 'PARSED'
  | 'VLM_PROMPTING'
  | 'RENDERING'
  | 'READY_FOR_REVIEW'
  | 'EXPORTED';

export type VlmModel =
  | 'GEMINI_4_HYDROGEN'
  | 'GEMINI_4_NEON'
  | 'GEMINI_4_CARBON'
  | 'GEMINI_4_ARGON'
  | 'GEMINI_3_6_FLASH'
  | 'GEMINI_3_5_FLASH_LITE'
  | 'GEMINI_3_1_PRO'
  | 'GEMINI_1_5_PRO'
  | 'GEMINI_2_0_FLASH'
  | 'GEMINI_2_0_PRO';

export interface VlmModelOption {
  id: VlmModel;
  label: string;
  shortLabel: string;
  desc: string;
}

export const VLM_MODEL_OPTIONS: VlmModelOption[] = [
  {
    id: 'GEMINI_4_HYDROGEN',
    label: 'Gemini 4 Hydrogen (Recomendado)',
    shortLabel: 'Gemini 4 Hydrogen',
    desc: 'Alta eficiencia, velocidad y bajo costo (OpenRouter)',
  },
  {
    id: 'GEMINI_4_NEON',
    label: 'Gemini 4 Neon (Equilibrio)',
    shortLabel: 'Gemini 4 Neon',
    desc: 'Rápido, gran fidelidad multimodal cerca de Carbon',
  },
  {
    id: 'GEMINI_4_CARBON',
    label: 'Gemini 4 Carbon (Alta precisión)',
    shortLabel: 'Gemini 4 Carbon',
    desc: 'Visión y razonamiento avanzado para prompts complejos',
  },
  {
    id: 'GEMINI_4_ARGON',
    label: 'Gemini 4 Argon (Flagship)',
    shortLabel: 'Gemini 4 Argon',
    desc: 'Máximo nivel de detalle y razonamiento de Google',
  },
  {
    id: 'GEMINI_3_6_FLASH',
    label: 'Gemini 3.8 Flash',
    shortLabel: 'Gemini 3.8 Flash',
    desc: 'Generación anterior rápida de visión',
  },
  {
    id: 'GEMINI_3_5_FLASH_LITE',
    label: 'Gemini 2.5 Flash Lite (Económico)',
    shortLabel: 'Gemini 2.5 Flash Lite',
    desc: 'Mayor cuota disponible y costo mínimo',
  },
  {
    id: 'GEMINI_3_1_PRO',
    label: 'Gemini 2.5 Pro',
    shortLabel: 'Gemini 2.5 Pro',
    desc: 'Modelo Pro de generación anterior',
  },
];

export function formatVlmModelName(model?: string): string {
  if (!model) return 'Gemini 4 Hydrogen';
  const found = VLM_MODEL_OPTIONS.find((m) => m.id === model);
  if (found) return found.shortLabel;
  if (model === 'GEMINI_2_0_FLASH' || model === 'GEMINI_1_5_PRO') return 'Gemini 3.8 Flash';
  if (model === 'GEMINI_2_0_PRO') return 'Gemini 2.5 Pro';
  return model.replace(/_/g, ' ');
}

export interface PromptQueueSnapshot {
  running: boolean;
  activeCardId: string | null;
  queuedCardIds: string[];
  processed: number;
  failed: number;
  autoRender: boolean;
  quotaExceeded: {
    model: string;
    message: string;
    remainingCardIds: string[];
  } | null;
}

export interface RenderQueueSnapshot {
  running: boolean;
  activeCardId: string | null;
  queuedCardIds: string[];
  rendered: number;
  failed: number;
  waitingForPrompts: boolean;
}

export interface DeckQueueState {
  promptQueue: PromptQueueSnapshot;
  renderQueue: RenderQueueSnapshot;
}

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
  isCommander?: boolean;
  orderIndex: number;
  scryfallId?: string;
  artCropUrl?: string;
  localArtCropPath?: string;
  customDirective?: string;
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
  queueState?: DeckQueueState;
  _count?: {
    cards: number;
  };
}

export interface MoxfieldImportPreview {
  name: string;
  cardCount: number;
  rawDecklist: string;
  commanders: string[];
  tokensCount: number;
}

export interface CreateDeckPayload {
  name: string;
  vlmMasterPrompt: string;
  vlmModel?: VlmModel;
  rawDecklist?: string;
  tokensList?: string;
  moxfieldUrl?: string;
  forgeConfig?: ForgeConfig;
}
