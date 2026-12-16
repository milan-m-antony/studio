import type { AnchorPointName, GripType, StudioAsset } from '../assets/assetRegistry.js';
import type { MoodId } from '../state/moods.js';
import type {
  ActionBeat,
  MetaphorThemeId,
  MusicStyleId,
  ProceduralSceneState,
  SceneShot,
  ShotCameraAngle,
  SpeechBubbleCue,
  StoryLayoutId,
  StoryTemplateId,
  TimedCaptionCue,
  TimelapseCounterConfig,
  VisualStyleId,
} from '../state/sceneState.js';

export interface DirectorResult {
  action: 'patch' | 'reset' | 'undo' | 'export' | 'noop';
  patch: Partial<ProceduralSceneState> & {
    addAssetIds?: string[];
    removeAssetIds?: string[];
    sceneShotEdit?: {
      scene?: number;
      camera?: ShotCameraAngle | string;
      action?: string;
      captionText?: string;
    };
  };
  reply: string;
  source: 'ollama' | 'fallback';
  model?: string;
  fallbackReason?: string;
}

export type SceneThemeId = 'forest' | 'arena' | 'cyber' | 'cosmic';

export interface StoryIdeaItem {
  title: string;
  synopsis: string;
  prompt: string;
  sceneTheme: SceneThemeId;
  template: StoryTemplateId;
  fps: 24 | 30 | 60;
  duration: number;
}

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
  model?: string;
  error?: string;
  storyIdeas?: StoryIdeaItem[];
  storyLayout?: StoryLayoutId;
  visualStyle?: VisualStyleId;
  styleSkillId?: string;
  endingQuote?: string;
  autoSettings?: {
    enableVoiceover?: boolean;
    enableMusic?: boolean;
    enableCaptions?: boolean;
    captionStyle?: CaptionStyleId;
    enableTitleOverlay?: boolean;
    enableSpeechBubbles?: boolean;
    enableAiStage?: boolean;
    visualOnly?: boolean;
    autoExportMp4?: boolean;
  };
  chiaroscuroMode?: boolean;
  leftLabel?: string;
  rightLabel?: string;
  metaphorTheme?: MetaphorThemeId;
  musicStyle?: MusicStyleId;
  timelapseCounter?: TimelapseCounterConfig;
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
  neededAssets?: Array<{ name: string; assetRole: ForgeAssetRole; visualPrompt: string }>;
  narrationScript: string;
  captions: TimedCaptionCue[];
  voiceCues?: Array<{ start: number; end: number; text: string; speaker?: string }>;
  scenes: SceneShot[];
  beats: ActionBeat[];
  source: 'ollama' | 'fallback';
  model?: string;
  error?: string;
  storyLayout?: StoryLayoutId;
  visualStyle?: VisualStyleId;
  styleSkillId?: string;
  endingQuote?: string;
  autoSettings?: {
    enableVoiceover?: boolean;
    enableMusic?: boolean;
    enableCaptions?: boolean;
    captionStyle?: CaptionStyleId;
    enableTitleOverlay?: boolean;
    enableSpeechBubbles?: boolean;
    enableAiStage?: boolean;
    visualOnly?: boolean;
    autoExportMp4?: boolean;
  };
  chiaroscuroMode?: boolean;
  leftLabel?: string;
  rightLabel?: string;
  metaphorTheme?: MetaphorThemeId;
  musicStyle?: MusicStyleId;
  speechBubbles?: SpeechBubbleCue[];
  timelapseCounter?: TimelapseCounterConfig;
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
  supportedActions?: string[];
  detectedBlueprint?: Record<string, unknown>;
  compileError?: string;
  source: 'ollama' | 'fallback';
  model?: string;
  error?: string;
}

export function parsePromptLocally(
  prompt: string,
  currentState: ProceduralSceneState,
  assetCatalog?: StudioAsset[] | null
): DirectorResult;

export function isStoryIdeasRequest(prompt: string): boolean;

export function buildStoryIdeasLocally(prompt?: string): StoryIdeaItem[];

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

export function parseRequestedNewActions(promptText: string): string[];
export function injectActionsIntoDrawCode(rawCode: string, requestedActions: string[]): string;

export function buildEquipmentBlueprintLocally(
  prompt: string,
  options?: {
    assetRole?: ForgeAssetRole;
    previousBlueprint?: EquipmentBlueprint | null;
  }
): EquipmentBlueprint;
