import type { StudioAsset } from '../assets/assetRegistry.js';
import type { ProceduralSceneState } from '../state/sceneState.js';
import type {
  DirectorResult,
  EquipmentBlueprint,
  ForgeAssetRole,
  StoryProposal,
  StoryScriptPlan,
} from './fallbackParser.js';

export interface DirectorThoughtStep {
  title: string;
  detail: string;
  ms: number;
}

export interface DirectorTurnResult extends DirectorResult {
  thoughts: DirectorThoughtStep[];
  thoughtSec: number;
}

export interface StoryProposalResult extends StoryProposal {
  thoughts: DirectorThoughtStep[];
  thoughtSec: number;
}

export interface StoryScriptResult extends StoryScriptPlan {
  thoughts: DirectorThoughtStep[];
  thoughtSec: number;
}

export interface EquipmentForgeResult extends EquipmentBlueprint {
  thoughts: DirectorThoughtStep[];
  thoughtSec: number;
}

import type { ProceduralSceneState, ShotFocalEntity } from '../state/sceneState.js';

export interface SceneAssetBinding {
  scene: number;
  activeAssetIds: string[];
  focalEntity: ShotFocalEntity;
}

export interface StoryAssetSynthesisResult {
  matchedAssetIds: string[];
  sceneAssetBindings?: SceneAssetBinding[];
  generatedBlueprints: EquipmentBlueprint[];
  savedAssets: StudioAsset[];
  adaptedAssets?: StudioAsset[];
}

export interface CloudAiConfig {
  provider: 'gemini' | 'groq' | 'openrouter' | 'openai_compat';
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

export function discoverOllamaModels(
  baseUrl?: string,
  timeoutMs?: number
): Promise<{ online: boolean; models: string[]; error: string }>;

export function directSceneWithAI(
  prompt: string,
  currentState: ProceduralSceneState,
  options?: {
    baseUrl?: string;
    model?: string;
    timeoutMs?: number;
    forceLocal?: boolean;
    history?: Array<{ role: string; text: string }>;
    assetCatalog?: StudioAsset[] | null;
    cloudAi?: CloudAiConfig;
  }
): Promise<DirectorTurnResult>;

export function parseDirectStoryJsonPrompt(
  promptText: string,
  currentState?: ProceduralSceneState | null
): StoryScriptResult | null;

export function proposeStoryWithAI(
  prompt: string,
  currentState: ProceduralSceneState,
  options?: {
    baseUrl?: string;
    model?: string;
    timeoutMs?: number;
    forceLocal?: boolean;
    assetCatalog?: StudioAsset[] | null;
    cloudAi?: CloudAiConfig;
    styleSkillId?: string;
  }
): Promise<StoryProposalResult>;

export function buildScriptWithAI(
  proposal: StoryProposal,
  options?: {
    baseUrl?: string;
    model?: string;
    timeoutMs?: number;
    forceLocal?: boolean;
    cloudAi?: CloudAiConfig;
    styleSkillId?: string;
  }
): Promise<StoryScriptResult>;

export function forgeEquipmentWithAI(
  prompt: string,
  options?: {
    baseUrl?: string;
    model?: string;
    timeoutMs?: number;
    forceLocal?: boolean;
    assetRole?: ForgeAssetRole;
    previousBlueprint?: EquipmentBlueprint | null;
    cloudAi?: CloudAiConfig;
    packAssetIds?: string[];
  }
): Promise<EquipmentForgeResult>;

export interface UploadedImageInfo {
  dataUrl: string;
  name: string;
  mimeType?: string;
  width?: number;
  height?: number;
}

export type SubjectCategory =
  | 'human'
  | 'animal'
  | 'environment'
  | 'weather_fx'
  | 'prop'
  | 'fantasy_scifi';

export interface DetectedPartSpec {
  id: string;
  parentId?: string | null;
  anchor: [number, number];
  pivot?: [number, number];
  depthSide?: 'far' | 'mid' | 'near';
  shape: string;
  emissive?: boolean;
}

export interface UploadedImageDetection {
  subjectCategory: SubjectCategory;
  subjectName: string;
  name: string;
  assetRole: ForgeAssetRole;
  palette: {
    base: string;
    shadow: string;
    highlight: string;
    outline: string;
    emissiveGlow: string;
  };
  parts: DetectedPartSpec[];
  tailoredActions: string[];
  motion: 'none' | 'breathe' | 'drift' | 'gallopBounce';
  fx: {
    campfire: boolean;
    sunbeams: boolean;
    mist: boolean;
    dustMotes: boolean;
    rainStreaks: boolean;
  };
  description: string;
  source: string;
}

export function prepareUploadedImageForVision(
  file: File,
  maxDimension?: number
): Promise<UploadedImageInfo>;

export function appendDatasetRecord(record: Record<string, unknown>): Promise<boolean>;

export interface CategorizedReferenceEntry {
  asset: StudioAsset;
  isStarred: boolean;
  isSeed: boolean;
  verifiedActions: string[];
  codeActions: string[];
}

export function autoDressPuppetForSceneText(
  sceneText: string,
  catalog?: StudioAsset[] | null
): Record<string, unknown>;

export function retrieveCategorizedReferences(
  subjectCategory: SubjectCategory | string,
  roleHint: ForgeAssetRole | string,
  subjectQuery?: string,
  maxExamples?: number,
  packAssetIds?: string[] | null
): {
  productionAssets: CategorizedReferenceEntry[];
  styleReferences: CategorizedReferenceEntry[];
  animationReferences: CategorizedReferenceEntry[];
  fallbackAssets: CategorizedReferenceEntry[];
};

export function selectLibraryReferenceExamples(
  subjectCategory: SubjectCategory | string,
  roleHint: ForgeAssetRole | string,
  subjectQuery?: string,
  maxExamples?: number,
  packAssetIds?: string[] | null
): string;

export function analyzeUploadedImageForForge(
  imageInfo: UploadedImageInfo,
  options?: {
    userPrompt?: string;
    baseUrl?: string;
    model?: string;
    cloudAi?: CloudAiConfig;
  }
): Promise<UploadedImageDetection>;

export function forgeImageToVectorCodeWithAI(
  imageInfo: UploadedImageInfo,
  detection: UploadedImageDetection | null | undefined,
  userPrompt?: string,
  options?: {
    baseUrl?: string;
    model?: string;
    timeoutMs?: number;
    forceLocal?: boolean;
    assetRole?: ForgeAssetRole;
    previousBlueprint?: EquipmentBlueprint | null;
    cloudAi?: CloudAiConfig;
  }
): Promise<EquipmentForgeResult & { detectedBlueprint?: UploadedImageDetection; supportedActions?: string[] }>;

export function surgicalPatchAssetErrorWithAI(
  drawCode: string,
  errorMessage: string,
  options?: {
    baseUrl?: string;
    model?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
    cloudAi?: CloudAiConfig;
  }
): Promise<{ code: string; fixed: boolean; note: string }>;

export function buildImageHybridBlueprint(
  imageInfo: UploadedImageInfo,
  detection: UploadedImageDetection,
  userPrompt?: string,
  roleOverride?: ForgeAssetRole
): EquipmentBlueprint & {
  detectedFx?: UploadedImageDetection['fx'];
  detectedMotion?: UploadedImageDetection['motion'];
  imageUrl?: string;
};

export interface AiProviderRuntimeSlot {
  activeCount: number;
  provider: string;
  providerLabel: string;
  model: string;
  taskLabel: string;
  startedAt: number;
  lastDurationMs: number;
  totalDurationMs: number;
  requestCount: number;
  lastError: string;
  lastRunAt: number;
}

export interface AiRuntimeHistoryItem {
  id: string;
  bucket: 'cloud' | 'ollama';
  provider: string;
  providerLabel: string;
  model: string;
  taskLabel: string;
  durationMs: number;
  ok: boolean;
  error: string;
  finishedAt: number;
}

export interface AiRuntimeStatus {
  activeCount: number;
  provider: string;
  providerLabel: string;
  model: string;
  taskLabel: string;
  startedAt: number;
  lastDurationMs: number;
  totalDurationMs: number;
  requestCount: number;
  lastError: string;
  byProvider: {
    cloud: AiProviderRuntimeSlot;
    ollama: AiProviderRuntimeSlot;
  };
  history: AiRuntimeHistoryItem[];
}

export function getAiRuntimeStatus(): AiRuntimeStatus;
export function clearAiRuntimeHistory(): void;
export function subscribeAiRuntimeStatus(listener: (status: AiRuntimeStatus) => void): () => void;

export function detectAssetMetadataWithAI(
  drawCode: string,
  options?: {
    baseUrl?: string;
    model?: string;
    timeoutMs?: number;
    cloudAi?: CloudAiConfig;
  }
): Promise<{
  name: string;
  assetRole: ForgeAssetRole;
  category: string;
  subCategory: string;
  anchor: string;
  gripType: string;
  tags: string[];
  description: string;
} | null>;

export function synthesizeStoryAssets(
  scriptPlan: Pick<
    StoryScriptPlan,
    'title' | 'narrationScript' | 'scenes' | 'assetIds' | 'neededAssets' | 'mood' | 'sceneTheme'
  >,
  options?: {
    assetCatalog?: StudioAsset[] | null;
    persistToLibrary?: boolean;
    packAssetIds?: string[];
    baseUrl?: string;
    model?: string;
    cloudAi?: CloudAiConfig;
  }
): Promise<StoryAssetSynthesisResult>;

export function buildExternalStoryScriptPrompt(options?: {
  assetCatalog?: StudioAsset[] | null;
  activePackName?: string;
  visualStyle?: string;
  styleSkillId?: string;
  duration?: number;
  orientation?: '9:16' | '16:9';
}): string;

export function generateStoryStageCodeWithAI(
  scriptPlan: Partial<StoryScriptPlan>,
  options?: {
    assetCatalog?: StudioAsset[] | null;
    baseUrl?: string;
    model?: string;
    cloudAi?: CloudAiConfig;
    timeoutMs?: number;
  }
): Promise<{
  storyStageCode: string;
  endingQuote: string;
  sfxEvents: Array<{ tPct: number; type: string; intensity: number }>;
  model: string;
  source: string;
} | null>;

export function callCloudChatJson(
  cloudAi: CloudAiConfig,
  systemPrompt: string,
  userPrompt: string,
  opts?: { imageDataUrl?: string; timeoutMs?: number; temperature?: number }
): Promise<Record<string, unknown> | null>;
