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
  }
): Promise<DirectorTurnResult>;

export function proposeStoryWithAI(
  prompt: string,
  currentState: ProceduralSceneState,
  options?: {
    baseUrl?: string;
    model?: string;
    timeoutMs?: number;
    forceLocal?: boolean;
    assetCatalog?: StudioAsset[] | null;
  }
): Promise<StoryProposalResult>;

export function buildScriptWithAI(
  proposal: StoryProposal,
  options?: {
    baseUrl?: string;
    model?: string;
    timeoutMs?: number;
    forceLocal?: boolean;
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
  }
): Promise<EquipmentForgeResult>;
