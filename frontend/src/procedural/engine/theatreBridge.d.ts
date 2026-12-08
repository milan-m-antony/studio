import type { ProceduralSceneState } from '../state/sceneState.js';

export interface TheatreEvaluationResult {
  camera: {
    panX: number;
    panY: number;
    zoom: number;
    parallaxDepth: number;
    handheldBreathing: number;
    letterbox: boolean;
  };
  lighting: {
    enabled: boolean;
    xPct: number;
    yPct: number;
    color: string;
    radius: number;
    intensity: number;
    flicker: boolean;
    rimLight: boolean;
    vignette: number;
  };
  emotion: {
    silhouetteMode: boolean;
    accentColor: string;
    eyebrowTilt: number;
    headDroop: number;
    shoulderSlump: number;
    breathingPace: number;
  };
}

export function getTheatreValuesAtTime(
  t: number,
  state: ProceduralSceneState | null | undefined
): TheatreEvaluationResult | null;

export function toggleTheatreStudio(
  visible: boolean,
  initialState?: Record<string, unknown> | null
): Promise<boolean>;

export function exportTheatreState(): Record<string, unknown> | null;
export function importTheatreState(savedState: Record<string, unknown> | null | undefined): void;
