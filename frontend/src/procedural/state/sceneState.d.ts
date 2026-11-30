import type { MoodId } from './moods.js';

export type StoryTemplateId = 'rescue' | 'chase' | 'standoff' | 'discovery';
export type CaptionStyleId = 'bottom' | 'center' | 'bold';

export interface TimedCaptionCue {
  start: number;
  end: number;
  text: string;
}

export interface ProceduralSceneState {
  orientation: '9:16' | '16:9';
  mood: MoodId;
  storyTitle: string;
  storyTemplate: StoryTemplateId;
  hasHorse: boolean;
  hasDog: boolean;
  hasLantern: boolean;
  hasBackpack: boolean;
  hasDroppedGear: boolean;
  enabledAssetIds: string[];
  skinId: string;
  heroColor?: string;
  companionColor?: string;
  heroScale?: number;
  companionScale?: number;
  companionPose?: 'auto' | 'standing' | 'kneeling' | 'fallen' | 'mounted';
  twoFriendsMode?: boolean;
  sceneTheme?: 'forest' | 'arena' | 'cyber' | 'cosmic';
  speedMultiplier: number;
  cameraZoom: number;
  duration: number;
  fps: 24 | 30 | 60;
  activeBeat: string;
  captionEnabled: boolean;
  captionStyle: CaptionStyleId;
  titleOverlayEnabled: boolean;
  musicEnabled: boolean;
  captions: TimedCaptionCue[];
  ttsText: string;
  ttsVoice: string;
}

export interface ActionBeat {
  id: string;
  label: string;
  time: number;
  scene: 1 | 2;
}

export const STORY_TEMPLATES: StoryTemplateId[];
export const TEMPLATE_BEATS: Record<StoryTemplateId, ActionBeat[]>;
export const ACTION_BEATS: ActionBeat[];
export const DEFAULT_SCENE_STATE: ProceduralSceneState;

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number;
export function getBeatsForTemplate(template?: StoryTemplateId | string, duration?: number): ActionBeat[];
export function getBeatAtTime(
  seconds: number,
  template?: StoryTemplateId | string,
  duration?: number
): ActionBeat;
export function createInitialSceneState(
  overrides?: Partial<ProceduralSceneState> | null
): ProceduralSceneState;
export function resetSceneState(): ProceduralSceneState;
export function applyScenePatch(
  currentState: ProceduralSceneState,
  patch:
    | (Partial<ProceduralSceneState> & {
        addAssetIds?: string[];
        removeAssetIds?: string[];
      })
    | Record<string, unknown>
    | null
    | undefined
): ProceduralSceneState;
export function toggleAssetPatch(
  currentState: ProceduralSceneState,
  assetId: string,
  forceEnabled?: boolean | null
): { addAssetIds?: string[]; removeAssetIds?: string[] };
export function diffSceneState(
  prevState: ProceduralSceneState,
  nextState: ProceduralSceneState
): Partial<ProceduralSceneState>;
export function validateSceneContinuity(state: ProceduralSceneState): string[];
export function serializeSceneJson(state: ProceduralSceneState): string;
export function parseSceneJson(rawText: string): ProceduralSceneState;
