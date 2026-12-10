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
  category: string;
  subCategory: string;
  tags: string[];
  gripType: GripType | string;
  anchor: AnchorPointName | string;
  supportedActions: string[];
  moods: MoodId[];
  description: string;
  transform: AssetTransform;
  createdAt?: number;
  isCustom: boolean;
  builtInKind?: string;
  drawCode?: string;
  drawCode3D?: string;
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
export function exportCustomAssetsJson(): string;
export function importCustomAssetsJson(rawText: string): StudioAsset[];
export function getRagReferenceAssetIds(): string[];
export function toggleRagReferenceAsset(assetId: string): string[];
