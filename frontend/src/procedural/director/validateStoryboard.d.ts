import type { ProceduralSceneState, SceneShot } from '../state/sceneState.js';

export interface StoryboardLintReport {
  valid: boolean;
  patchedCount: number;
  warnings: string[];
  fixes: string[];
}

export const NARRATION_WPS: number;

export function estimateMinVoiceDurationSec(text: string): number;
export function enforceFlipXOnTransform<T extends Record<string, unknown>>(obj: T): {
  changed: boolean;
  value: T;
};
export function enforceCaptionSafeZone(state: Partial<ProceduralSceneState> & Record<string, unknown>): {
  changed: boolean;
  captionSafeY: number;
  fixes: string[];
};
export function ensureExpressiveFacialCadence(shot: SceneShot & Record<string, unknown>): {
  changed: boolean;
  shot: SceneShot & Record<string, unknown>;
};
export function validateAndPatchStoryboard(
  rawState: Partial<ProceduralSceneState> | Record<string, unknown>,
  options?: { strictWordPacing?: boolean; modelManifest?: Array<Record<string, unknown>> }
): {
  state: ProceduralSceneState;
  report: StoryboardLintReport;
};

export function validateScriptQualityGate(
  scriptObj: Record<string, any>,
  pitchText?: string
): {
  passed: boolean;
  errors: string[];
};
