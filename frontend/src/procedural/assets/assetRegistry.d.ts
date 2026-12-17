import type { MoodId } from '../state/moods.js';

export type GripType =
  | 'mount'
  | 'companion'
  | 'single_hand'
  | 'two_hand_rifle'
  | 'back_pack'
  | 'ground_prop'
  | 'headwear'
  | 'outerwear';

export type AnchorPointName =
  | 'primaryGrip'
  | 'supportGrip'
  | 'muzzlePoint'
  | 'saddleWorld'
  | 'bridleWorld'
  | 'handWorld'
  | 'headWorld'
  | 'torsoWorld'
  | 'hipWorld'
  | 'groundWorld';

export interface AssetTransform {
  offsetX: number;
  offsetY: number;
  scale: number;
  rotationDeg: number;
}

export type AssetRole = 'equipment' | 'character' | 'background' | 'overlay';

export interface StudioAsset {
  id: string;
  name: string;
  assetRole?: AssetRole;
  genre?: string;
  category: string;
  subCategory: string;
  tags: string[];
  gripType: GripType | string;
  anchor: AnchorPointName | string;
  secondaryAnchor?: AnchorPointName | string;
  supportedActions: string[];
  moods: MoodId[];
  description: string;
  transform: AssetTransform;
  createdAt?: number;
  isCustom: boolean;
  assetType?: 'code' | 'imageCutout' | 'three3d' | 'glb' | string;
  assetDimension?: '2d' | '3d';
  format?: 'glb' | 'cutout_vector' | 'threejs_3d' | 'image_cutout' | string;
  modelUrl?: string;
  thumbnailUrl?: string;
  imageDataUrl?: string;
  glbDataUrl?: string;
  builtInKind?: string;
  drawCode?: string;
  drawCode3D?: string;
  puppetConfig?: Record<string, unknown>;
  puppetSlot?: Record<string, unknown>;
}

export interface SkinPreset {
  id: string;
  label: string;
  primary: string;
  secondary: string;
}

export interface FolderStructure {
  categories: string[];
  customCategories: string[];
  subCategoriesByCategory: Record<string, string[]>;
}

export interface AssetFolderSet {
  folderName: string;
  baseCategory: string;
  setIndex: number;
  items: StudioAsset[];
}

export const MAX_ASSETS_PER_FOLDER: number;
export const ASSET_CATEGORIES: string[];
export const ASSET_ROLES: AssetRole[];
export const BUILTIN_ASSETS: StudioAsset[];
export const CHARACTER_SKINS: SkinPreset[];

export function getSkinPreset(skinId: string): SkinPreset;
export function sanitizeCustomDrawCode(rawCode: string): {
  code: string;
  sanitized: boolean;
  notes: string[];
};
export function autoFixDrawCodeError(
  rawCode: string,
  errorMessage?: string
): {
  code: string;
  fixed: boolean;
  notes: string[];
  remainingError: string;
};
export function compileCustomDrawCode(rawCode: string): {
  fn: ((ctx: CanvasRenderingContext2D, env: Record<string, unknown>) => unknown) | null;
  error: string;
  line?: number | null;
};
export function extractActionsFromDrawCode(rawCode: string): string[];
export interface AssetCapabilityProfile {
  id: string;
  name: string;
  identity: string;
  category: string;
  subCategory: string;
  role: string;
  gripType: string;
  anchor: string;
  style: string;
  techniques: string[];
  declaredActions: string[];
  codeExtractedActions: string[];
  supportedActions: string[];
  availableInteractions: string[];
  drawCodeLength: number;
  runtimeCompatible: boolean;
  compileError: string;
  starred: boolean;
  validationStatus: 'VALIDATED' | 'BUILTIN' | 'INCOMPATIBLE';
}
export function inspectAssetCapabilities(
  asset: Partial<StudioAsset> | null | undefined,
  starredSet?: Set<string> | null
): AssetCapabilityProfile | null;
export const PUPPET_OUTFITS: string[];
export const PUPPET_HATS: string[];
export const PUPPET_HAIR_STYLES: string[];
export const PUPPET_EYE_PRESETS: string[];
export const PUPPET_BROW_PRESETS: string[];
export const PUPPET_BEARD_PRESETS: string[];
export const PUPPET_VIEW_ANGLES: string[];
export const PUPPET_ACTION_GROUPS: {
  locomotion: string[];
  postures: string[];
  gestures: string[];
  props: string[];
};
export const PUPPET_ACTION_LIBRARY: string[];
export function resolveEquipmentPuppetSlot(
  asset: Partial<StudioAsset> | null | undefined,
  basePuppet?: Record<string, unknown>
): Record<string, unknown>;
export function getFolderStructure(catalog?: StudioAsset[] | null): FolderStructure;
export function parseBaseCategoryName(folderName: string): string;
export function partitionCategoryIntoSets(
  category: string,
  items: StudioAsset[],
  maxPerFolder?: number
): AssetFolderSet[];
export function createCustomFolder(categoryName: string, subCategoryName?: string): FolderStructure;
export function deleteCustomFolder(categoryName: string, subCategoryName?: string): FolderStructure;
export function getAssetCatalog(): StudioAsset[];
export function saveCustomAsset(assetInput: Partial<StudioAsset> & { name: string; drawCode: string }): StudioAsset;
export function deleteCustomAsset(assetId: string): StudioAsset[];
export function clearCustomAssets(): StudioAsset[];
export function pruneUnstarredAssets(options?: { removeAllIfNoneStarred?: boolean }): StudioAsset[];
export function upgradeStarredAssetsToCutoutStyle(options?: {
  catalog?: StudioAsset[] | null;
  assetIds?: string[] | null;
  forceAllCustom?: boolean;
}): { upgradedCount: number; skippedCount: number; catalog: StudioAsset[] };
export function exportCustomAssetsJson(): string;
export function importCustomAssetsJson(rawText: string): StudioAsset[];
export function getRagReferenceAssetIds(catalogOrIds?: Array<StudioAsset | string> | null): string[];
export function toggleRagReferenceAsset(assetId: string): string[];

export interface StoryPack {
  id: string;
  name: string;
  theme: string;
  assetIds: string[];
  strictMode: boolean;
  autoGenerated?: boolean;
  createdAt: number;
}

export function getStoryPacks(): StoryPack[];
export function saveStoryPack(packInput: Partial<StoryPack> & { name: string }): StoryPack;
export function deleteStoryPack(packId: string): StoryPack[];
export function addAssetToStoryPack(packId: string, assetId: string): StoryPack[];
export function removeAssetFromStoryPack(packId: string, assetId: string): StoryPack[];
export function getCatalogForPack(packId: string, fullCatalog?: StudioAsset[] | null): StudioAsset[];
export function autoCreateOrUpdateStoryPack(params: {
  title: string;
  theme?: string;
  assetIds?: string[];
}): StoryPack | null;
