import type { ProceduralSceneState, ScenePatch, StudioAsset } from '../state/sceneState.js';

export interface StructuredEditToolResult {
  tool: 'replace_asset' | 'remove_asset' | 'add_asset' | 'set_duration';
  patch: ScenePatch;
  reply: string;
}

export function resolveStructuredEditIntent(
  promptText: string,
  currentState: Partial<ProceduralSceneState> | null | undefined,
  catalog?: StudioAsset[]
): StructuredEditToolResult | null;
