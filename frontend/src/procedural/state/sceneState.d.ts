import type { MoodId } from './moods.js';
import type { StyleSkillId } from './styleBibles.js';

export type StoryTemplateId = 'rescue' | 'chase' | 'standoff' | 'discovery';
export type CaptionStyleId = 'bottom' | 'center' | 'bold';
export type StoryLayoutId =
  | 'standard'
  | 'split_lr'
  | 'split_tb'
  | 'incline_climb'
  | 'cutaway_roots'
  | 'interior_comic'
  | 'diorama';

export type VisualStyleId =
  | 'auto'
  | 'edutainment_cutout'
  | 'story_pack_25d'
  | 'a1_bw_white'
  | 'a1_bw_black'
  | 'a2_minimal_tech'
  | 'a2_colorful_story'
  | 'b5_explainer'
  | 'b9_whiteboard';

export const VISUAL_STYLES: VisualStyleId[];
export const VISUAL_STYLE_META: Record<
  VisualStyleId,
  {
    id: VisualStyleId;
    label: string;
    lightBg: boolean;
    accent: string;
    ink: string;
    useMetaphorInk: boolean;
  }
>;
export type MetaphorThemeId =
  | 'auto'
  | 'boulder'
  | 'stairs'
  | 'campfire'
  | 'fishing'
  | 'trees_roots'
  | 'classroom'
  | 'basketball'
  | 'rope_pull'
  | 'underwater_chains'
  | 'tunnel_gold';
export type MetaphorPoseId =
  | 'auto'
  | 'push_boulder'
  | 'sit_chair'
  | 'slump_sit'
  | 'laugh_point'
  | 'kneel_plant'
  | 'climb_stair'
  | 'shoot_hoop';
export type MusicStyleId = 'auto' | 'minimal_piano' | 'dark_pulse' | 'epic_drive' | 'lofi_warm' | 'cosmic_pad';

export interface SpeechBubbleCue {
  start: number;
  end: number;
  text: string;
  speaker?: 'hero' | 'crowd' | 'top' | 'bottom' | 'opponent' | 'companion' | 'narrator';
  xPct?: number;
  yPct?: number;
}

export interface TimelapseCounterConfig {
  enabled: boolean;
  prefix: string;
  startVal: number;
  endVal: number;
  unit?: string;
}

export type ShotCameraAngle =
  | 'wide_establishing'
  | 'wide_isolation'
  | 'hero_closeup'
  | 'opponent_closeup'
  | 'action_tracking'
  | 'impact_closeup'
  | 'victory_wide'
  | 'blueprint_xray'
  | 'split_compare';

export type ShotFocalEntity = 'auto' | 'hero' | 'opponent' | 'companion' | 'prop';
export type ShotPanTarget = 'auto' | 'hero' | 'opponent' | 'center' | 'wide_isolation' | 'custom';
export type AmbientParticleMode = 'preset' | 'none' | 'dust' | 'rain' | 'embers';

export interface SceneLightSource {
  enabled: boolean;
  xPct: number;
  yPct: number;
  color: string;
  radius: number;
  intensity: number;
  flicker: boolean;
}

export interface CharacterEmotionState {
  eyebrowTilt: number;
  headDroop: number;
  shoulderSlump: number;
  breathingPace: number;
}

export type HybridLayerZOrder = 'background' | 'midground' | 'foreground';
export type HybridLayerMotion = 'none' | 'breathe' | 'drift' | 'gallopBounce';

export interface HybridImageLayer {
  id: string;
  name: string;
  imageUrl: string;
  depthMapUrl?: string;
  zOrder: HybridLayerZOrder;
  parallaxDepth: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  opacity: number;
  motion: HybridLayerMotion;
  depthDisplacement?: number;
}

export interface HybridCampfireConfig {
  enabled: boolean;
  xPct: number;
  yPct: number;
  scale: number;
  intensity: number;
}

export interface HybridFxState {
  campfire: HybridCampfireConfig;
  sunbeams: boolean;
  mist: boolean;
  dustMotes: boolean;
  rainStreaks: boolean;
}

export type TransitionType = 'cut' | 'fade' | 'crossfade' | 'wipe' | 'impact' | 'whip';

export interface SceneTransitionConfig {
  type: TransitionType;
  durationSec?: number;
}

export interface SceneEnvironmentState {
  sunVisible?: boolean;
  skyTint?: string;
  ambientBrightness?: number;
  weatherMode?: 'none' | 'rain' | 'snow' | 'dust' | 'embers' | 'storm';
  weatherIntensity?: number;
}

export interface ActorActionStep {
  action: string;
  startPct: number;
  endPct: number;
}

export interface ActorPathWaypoint {
  tPct: number;
  xPct: number;
  yPct: number;
}

export interface SceneActorInstance {
  instanceId: string;
  assetId: string;
  role: 'hero' | 'opponent' | 'companion' | 'crowd' | 'prop' | 'machine';
  label?: string;
  action?: string;
  viewAngle?: 'front' | 'three_quarter' | 'side' | 'back';
  puppetConfig?: Record<string, unknown>;
  xPct?: number;
  yPct?: number;
  scale?: number;
  facing?: 'left' | 'right';
  path?: ActorPathWaypoint[];
  actionSequence?: ActorActionStep[];
}

export interface SceneInteractionEvent {
  type: 'strike' | 'beam' | 'pickup' | 'collide' | 'drain' | 'rescue';
  sourceId: string;
  targetId: string;
  startPct: number;
  endPct: number;
  color?: string;
  intensity?: number;
}

export interface SceneFxEvent {
  fxType: 'impact_sparks' | 'explosion_flash' | 'energy_charge' | 'heat_vision' | 'dust_burst' | 'shockwave' | 'sun_return';
  targetId?: string;
  xPct?: number;
  yPct?: number;
  startPct: number;
  endPct: number;
  color?: string;
  intensity?: number;
}

export interface SceneSfxEvent {
  type: string;
  assetId?: string;
  tPct?: number;
  startPct?: number;
  endPct?: number;
  intensity?: number;
  volume?: number;
  variation?: string;
  actorId?: string;
  targetId?: string;
  triggerEvent?: string;
}

export interface SceneCameraPath {
  startXPct?: number;
  startYPct?: number;
  endXPct?: number;
  endYPct?: number;
  shake?: number;
}

export interface SceneShot {
  scene: number;
  start: number;
  end: number;
  camera: ShotCameraAngle;
  action: string;
  bgTheme?:
    | 'forest'
    | 'market'
    | 'workshop'
    | 'arena'
    | 'cyber'
    | 'cosmic'
    | 'mountain'
    | 'western'
    | 'ocean'
    | 'city'
    | 'city_street'
    | 'elevator_lobby'
    | 'airplane_cabin'
    | 'office_courtroom';
  bgAssetId?: string;
  setPreset?: string;
  setSpec?: { ground?: string; skyPreset?: string; fogColor?: string; structures?: any[]; props?: any[] };
  visualCue: string;
  captionText: string;
  activeAssetIds?: string[];
  focalEntity?: ShotFocalEntity;
  zoomStart?: number;
  zoomEnd?: number;
  dof?: number;
  panTarget?: ShotPanTarget;
  panX?: number;
  panY?: number;
  cameraPath?: SceneCameraPath;
  transitionIn?: SceneTransitionConfig;
  environmentState?: SceneEnvironmentState;
  actors?: SceneActorInstance[];
  interactions?: SceneInteractionEvent[];
  fxEvents?: SceneFxEvent[];
  sfxEvents?: SceneSfxEvent[];
  emotion?: Partial<CharacterEmotionState>;
  lightSource?: Partial<SceneLightSource>;
  ambientParticleMode?: AmbientParticleMode;
  heroPose?: MetaphorPoseId;
  oppPose?: MetaphorPoseId;
  speechBubble?: string;
  speaker?: 'hero' | 'opponent' | 'companion' | 'narrator';
  voice?: string;
  leftScore?: number;
  rightScore?: number;
  camTilt?: number;
  holdStill?: boolean;
  tensionHold?: boolean;
  annotations?: Array<Record<string, unknown>>;
  blueprintSpec?: {
    kind?: string;
    loadedCount?: number;
    hammerDrops?: boolean;
    popped?: boolean;
    title?: string;
  };
  puppetConfig?: Record<string, unknown>;
  shotId?: string;
  locked?: boolean;
  configHash?: string;
  facialKeyframes?: Array<{
    tLocal: number;
    eyeStyle?: string;
    browStyle?: string;
    mouthStyle?: string;
    lookX?: number;
    blinkAt?: number;
  }>;
}

export interface DecoupledVoiceCue {
  start: number;
  end: number;
  text: string;
  voice?: string;
  speaker?: string;
}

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
  sceneTheme?:
    | 'forest'
    | 'arena'
    | 'cyber'
    | 'cosmic'
    | 'workshop'
    | 'market'
    | 'western'
    | 'ocean'
    | 'city'
    | 'city_street'
    | 'elevator_lobby'
    | 'airplane_cabin'
    | 'office_courtroom';
  animalEntrance?: 'auto' | 'jump_in' | 'ambush_leap' | 'stalk';
  heroEntrance?: 'auto' | 'jump_in' | 'dash' | 'walk';
  creatureType?: 'auto' | 'beast' | 'ghost' | 'horse' | 'dog';
  weaponMode?: 'auto' | 'longbow' | 'shotgun' | 'unarmed';
  cameraShake?: number;
  backdropImageUrl?: string;
  backdropOpacity?: number;
  sceneShots?: SceneShot[];
  speedMultiplier: number;
  cameraZoom: number;
  duration: number;
  fps: 24 | 30 | 60;
  activeBeat: string;
  captionEnabled: boolean;
  captionStyle: CaptionStyleId;
  titleOverlayEnabled: boolean;
  speechBubblesEnabled?: boolean;
  heroVisible?: boolean;
  musicEnabled: boolean;
  captions: TimedCaptionCue[];
  voiceCues?: DecoupledVoiceCue[];
  visualCuts?: Record<string, unknown>[];
  wordTimings?: Array<{ word: string; start: number; end: number }>;
  sfxCues?: Array<{ tag: string; time: number; volume?: number }>;
  captionY?: number;
  ttsText: string;
  ttsVoice: string;
  letterboxEnabled?: boolean;
  letterboxAmount?: number;
  breathingIntensity?: number;
  lightSource?: SceneLightSource;
  vignetteStrength?: number;
  rimLightEnabled?: boolean;
  rimLightColor?: string;
  ambientParticleMode?: AmbientParticleMode;
  ambientParticleDensity?: number;
  silhouetteMode?: boolean;
  accentColor?: string;
  emotion?: CharacterEmotionState;
  cinemaKeyframesEnabled?: boolean;
  parallaxDepth?: number;
  bloomEnabled?: boolean;
  bloomIntensity?: number;
  theatreState?: Record<string, unknown> | null;
  imageLayers?: HybridImageLayer[];
  hybridFx?: HybridFxState;
  customAssetActions?: Record<string, string>;
  storyLayout?: StoryLayoutId;
  visualStyle?: VisualStyleId;
  styleSkillId?: StyleSkillId;
  use3DStage?: boolean;
  storyStageCode?: string;
  endingQuote?: string;
  chiaroscuroMode?: boolean;
  leftLabel?: string;
  rightLabel?: string;
  metaphorTheme?: MetaphorThemeId;
  musicStyle?: MusicStyleId;
  speechBubbles?: SpeechBubbleCue[];
  timelapseCounter?: TimelapseCounterConfig;
  watermarkText?: string;
}

export interface ActionBeat {
  id: string;
  label: string;
  time: number;
  scene: 1 | 2;
}

export const STORY_TEMPLATES: StoryTemplateId[];
export const STORY_LAYOUTS: StoryLayoutId[];
export const METAPHOR_THEMES: MetaphorThemeId[];
export const METAPHOR_POSES: MetaphorPoseId[];
export const MUSIC_STYLES: MusicStyleId[];
export const DEFAULT_TIMELAPSE_COUNTER: TimelapseCounterConfig;
export const TEMPLATE_BEATS: Record<StoryTemplateId, ActionBeat[]>;
export const ACTION_BEATS: ActionBeat[];
export const MAX_SCENE_DURATION: number;
export const DEFAULT_LIGHT_SOURCE: SceneLightSource;
export const DEFAULT_EMOTION_STATE: CharacterEmotionState;
export const DEFAULT_HYBRID_FX: HybridFxState;
export const DEFAULT_SCENE_STATE: ProceduralSceneState;

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number;
export function computeNarrationWeightedTimings<T extends { text?: string; captionText?: string; narration?: string }>(
  items: T[],
  totalDuration: number,
  gapSeconds?: number
): Array<T & { start: number; end: number }>;
export function rebalanceShotsWithTtsDurations(
  shots: SceneShot[],
  durationsSec: number[],
  totalDuration: number,
  gapSeconds?: number,
  maxPostVoiceGapSec?: number | null
): SceneShot[];
export function getDefaultShotsForState(state: ProceduralSceneState): SceneShot[];
export function getActiveShotAtTime(state: ProceduralSceneState, seconds: number): SceneShot;
export function getInterpolatedEmotionAtTime(
  state: ProceduralSceneState,
  seconds: number,
  blendDuration?: number
): CharacterEmotionState;
export function getEffectiveLightSourceAtTime(
  state: ProceduralSceneState,
  seconds: number
): SceneLightSource;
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
export function buildStoryResetPatch(
  newPlanPatch?: Partial<ProceduralSceneState> & Record<string, any>
): Record<string, any>;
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
export function computeShotConfigHash(
  shot: Partial<SceneShot> | null | undefined,
  state?: Partial<ProceduralSceneState> | null
): string;
export function syncShotLocksAndHashes(
  shots: SceneShot[],
  state?: Partial<ProceduralSceneState> | null
): SceneShot[];
