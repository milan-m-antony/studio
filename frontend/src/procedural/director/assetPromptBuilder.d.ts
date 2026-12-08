import type { AnchorPointName, AssetRole, GripType, StudioAsset } from '../assets/assetRegistry.js';

export interface AssetCodeAnalysis {
  id: string;
  name: string;
  role: AssetRole | string;
  anchor: AnchorPointName | string;
  gripType: GripType | string;
  category: string;
  subCategory: string;
  format: 'module_export' | 'layered_25d_body';
  actions: string[];
  lineCount: number;
  techniques: string[];
}

export interface StarredReferenceSummary {
  usedStarred: boolean;
  starredCount: number;
  sameRoleStarredCount: number;
  references: Array<AssetCodeAnalysis & { isStarred: boolean; codeSnippet: string }>;
}

export function analyzeAssetCodeFeatures(asset: Partial<StudioAsset>): AssetCodeAnalysis;

export function selectAndAnalyzeStarredReferences(
  role?: AssetRole,
  options?: {
    catalog?: StudioAsset[];
    starredIds?: string[];
    maxExamples?: number;
  }
): StarredReferenceSummary;

export function buildAssetChatPrompt(options?: {
  role?: AssetRole;
  assetName?: string;
  description?: string;
  anchor?: AnchorPointName | string;
  gripType?: GripType | string;
  category?: string;
  subCategory?: string;
  catalog?: StudioAsset[] | null;
  starredIds?: string[] | null;
  is3D?: boolean;
}): string;
