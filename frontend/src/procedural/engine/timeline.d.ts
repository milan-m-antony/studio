import type { StudioAsset } from '../assets/assetRegistry.js';
import type {
  CharacterEmotionState,
  ProceduralSceneState,
  SceneLightSource,
} from '../state/sceneState.js';
import type { ProceduralSfxEngine } from './sfx.js';

export interface StageMetrics {
  width: number;
  height: number;
  isPortrait: boolean;
  scale: number;
  groundY: number;
}

export function computeCameraCreepZoom(
  localShotTime?: number,
  isEmphasis?: boolean,
  emphasisElapsedSec?: number
): number;

export function getStageMetrics(
  orientation: '9:16' | '16:9',
  canvasWidth?: number | null,
  canvasHeight?: number | null
): StageMetrics;

export function preloadHybridSceneAssets(state: ProceduralSceneState): Promise<void>;

export function computeShotCamera(opts: {
  shotObj?: Record<string, unknown> | null;
  prog?: number;
  W?: number;
  H?: number;
  groundY?: number;
  scale?: number;
  zoom?: number;
  helperScreenX?: number;
  focalTargetX?: number;
  heroScaleMul?: number;
  compScale?: number;
  hasDiscreteShots?: boolean;
  activeShot?: Record<string, unknown> | null;
}): { z: number; px: number; py: number };

export function renderAt(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  seconds: number,
  state: ProceduralSceneState,
  allowAudio?: boolean,
  sfxEngine?: ProceduralSfxEngine | null,
  assetCatalog?: StudioAsset[] | null
): void;

export function renderSandboxDummy(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  seconds: number,
  opts?: {
    mood?: string;
    bgMode?: 'studio' | 'checker' | 'mood';
    action?: string;
    recoilPulse?: number;
    skinId?: string;
    showAnchors?: boolean;
    showHorseRig?: boolean;
    hideDummy?: boolean;
    hasHat?: boolean;
    hasScarf?: boolean;
    hasBackpack?: boolean;
    viewAngle?: 'front' | 'three_quarter' | 'side' | 'back';
    outfit?: string;
    hat?: string;
    hair?: string;
    beard?: string;
    previewAsset?: StudioAsset | null;
    emotion?: CharacterEmotionState | null;
    silhouetteMode?: boolean;
    accentColor?: string;
    lightSource?: SceneLightSource | null;
    rimLightEnabled?: boolean;
    rimLightColor?: string;
    yawDeg?: number;
  }
): { runtimeError: string };
