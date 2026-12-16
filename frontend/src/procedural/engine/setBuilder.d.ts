import type * as THREE from 'three';

export interface ModelManifestEntry {
  id: string;
  file: string;
  tags: string[];
  licence: string;
  source: string;
  footprintM: [number, number];
  heightM: number;
}

export interface SetSpecPlacement {
  kit: string;
  pos: [number, number, number];
  rotY?: number;
  scale?: number;
}

export interface SetSpec {
  ground: string;
  skyPreset: 'day' | 'golden' | 'night';
  fogColor: string;
  structures: SetSpecPlacement[];
  props: SetSpecPlacement[];
}

export function isConfirmedMissingExternalTextureUrl(url: string): boolean;
export function selectTextureRoleForName(matName?: string): 'wood' | 'brick' | 'cobblestone' | null;
export function getResolvedTextureSync(roleKey: string): THREE.Texture | null;
export function registerResolvedTextures(
  resolvedTextures: Record<string, { id?: string; urlPath?: string }>
): Promise<number>;
export function muteToToonPalette(colorLike: THREE.ColorRepresentation, matName?: string): THREE.Color;
export function applyMutedToonMaterials<T extends THREE.Object3D>(rootObj: T): T;
export const PRESET_IDS: string[];
export function getModelsLoadVersion(): number;
export function setSetPresets(presetsObj: Record<string, any>): Record<string, any>;
export function getSetPresetsSync(): Record<string, any>;
export function loadSetPresets(explicitPresets?: Record<string, any> | null): Promise<Record<string, any>>;
export function presetToSceneTheme(presetId: string): string;
export function selectPresetForStory(storyText: string, presetsOverride?: Record<string, any> | null): string;
export function getSetPresetById(presetId: string, propsOverride?: string[] | null): SetSpec;
export function setModelManifest(entries: ModelManifestEntry[]): ModelManifestEntry[];
export function getModelManifestSync(): ModelManifestEntry[];
export function loadModelManifest(explicitEntries?: ModelManifestEntry[] | null): Promise<ModelManifestEntry[]>;
export function extractKitIdsFromSetSpec(setSpec: Partial<SetSpec> | null | undefined): string[];
export function preloadSetModels(
  setSpecsOrIds: SetSpec | Array<SetSpec | string>,
  manifestOverride?: ModelManifestEntry[] | null
): Promise<number>;
export function registerResolvedModelTemplates(
  resolvedItems: Record<string, { id?: string; keyword?: string; urlPath?: string }>
): Promise<number>;
export function findNearestKitId(unknownIdOrQuery: string, manifest?: ModelManifestEntry[]): string | null;
export function cullSightLineObstructions(
  group: THREE.Object3D,
  cameraPos: [number, number, number],
  targetPos?: [number, number, number],
  minDistM?: number
): number;
export function getBiomeSetSpec(themeKey?: string, moodKey?: string): SetSpec;
export function buildSet(
  setSpec: Partial<SetSpec> | null | undefined,
  options?: {
    manifest?: ModelManifestEntry[];
    cameraPos?: [number, number, number];
    targetPos?: [number, number, number];
    minSightDistM?: number;
  }
): {
  group: THREE.Group;
  skyPreset: 'day' | 'golden' | 'night';
  fogColor: string;
  ground: string;
};
