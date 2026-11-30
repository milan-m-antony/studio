import type { AnchorPointName, GripType, StudioAsset } from '../assets/assetRegistry.js';
import type { MoodId } from '../state/moods.js';
import type {
  ActionBeat,
  ProceduralSceneState,
  StoryTemplateId,
  TimedCaptionCue,
} from '../state/sceneState.js';

export interface DirectorResult {
  action: 'patch' | 'reset' | 'undo' | 'export' | 'noop';
  patch: Partial<ProceduralSceneState> & {
    addAssetIds?: string[];
    removeAssetIds?: string[];
  };
  reply: string;
  source: 'ollama' | 'fallback';
  model?: string;
  fallbackReason?: string;
}

export type SceneThemeId = 'forest' | 'arena' | 'cyber' | 'cosmic';

export interface StoryProposal {
  title: string;
  synopsis: string;
  prompt?: string;
  template: StoryTemplateId;
  mood: MoodId;
  sceneTheme: SceneThemeId;
  fps: 24 | 30 | 60;
  orientation: '9:16' | '16:9';
  duration: number;
  suggestedAssetIds: string[];
  reply: string;
  source: 'ollama' | 'fallback';
}

export interface StoryScriptPlan {
  title: string;
  template: StoryTemplateId;
  mood: MoodId;
  sceneTheme: SceneThemeId;
  fps: 24 | 30 | 60;
  orientation: '9:16' | '16:9';
  duration: number;
  assetIds: string[];
  narrationScript: string;
  captions: TimedCaptionCue[];
  beats: ActionBeat[];
  source: 'ollama' | 'fallback';
}

export type ForgeAssetRole = 'equipment' | 'character' | 'background' | 'overlay';

export interface EquipmentBlueprint {
  name: string;
  assetRole: ForgeAssetRole;
  category: string;
  subCategory: string;
  anchor: AnchorPointName;
  gripType: GripType;
  tags: string[];
  description: string;
  drawCode: string;
  reasoning: string;
  compileError?: string;
  source: 'ollama' | 'fallback';
}

export function parsePromptLocally(
  prompt: string,
  currentState: ProceduralSceneState,
  assetCatalog?: StudioAsset[] | null
): DirectorResult;

export function buildStoryProposalLocally(
  prompt: string,
  currentState: ProceduralSceneState,
  assetCatalog?: StudioAsset[] | null
): StoryProposal;

export function buildScriptFromProposalLocally(proposal: StoryProposal): StoryScriptPlan;

export function pickBestVoiceForStory(input?: {
  mood?: string;
  template?: string;
  title?: string;
  narrationScript?: string;
}): string;

export function buildEquipmentBlueprintLocally(
  prompt: string,
  options?: {
    assetRole?: ForgeAssetRole;
    previousBlueprint?: EquipmentBlueprint | null;
  }
): EquipmentBlueprint;
