import type { ProceduralSceneState, ScenePatch, StudioAsset } from '../state/sceneState.js';
import type { ForgeAssetRole } from './fallbackParser.js';

export interface StructuredEditToolResult {
  tool: 'replace_asset' | 'remove_asset' | 'add_asset' | 'set_duration' | 'switch_style' | 'blueprint_cutaway' | 'puppet_expression';
  patch: ScenePatch;
  reply: string;
}

export interface DynamicQuickChip {
  label: string;
  prompt: string;
}

export function resolveStructuredEditIntent(
  promptText: string,
  currentState: Partial<ProceduralSceneState> | null | undefined,
  catalog?: StudioAsset[]
): StructuredEditToolResult | null;

export function buildDynamicEditChips(
  currentState: Partial<ProceduralSceneState> | null | undefined
): DynamicQuickChip[];

export function buildDynamicForgeChips(
  currentState: Partial<ProceduralSceneState> | null | undefined,
  forgeRole?: ForgeAssetRole,
  hasRecentForge?: boolean
): DynamicQuickChip[];
