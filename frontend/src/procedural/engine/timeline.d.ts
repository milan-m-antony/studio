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

export function getStageMetrics(
  orientation: '9:16' | '16:9',
  canvasWidth?: number | null,
  canvasHeight?: number | null
): StageMetrics;

export function preloadHybridSceneAssets(state: ProceduralSceneState): Promise<void>;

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
