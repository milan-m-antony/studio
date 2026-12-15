import type { StudioAsset } from '../assets/assetRegistry.js';

export interface AssetSelectorCandidate {
  asset: StudioAsset;
  semanticScore: number;
  genrePenalty: number;
  score: number;
}

export interface AssetSelectionDecision {
  asset: StudioAsset | null;
  assetId: string | null;
  confidence: number;
  score: number;
  source: 'llm' | 'prefilter' | 'none';
  candidates: AssetSelectorCandidate[];
}

export const SYNONYM_TABLE: Record<string, string[]>;

export function lemmatizeToken(raw: string): string;
export function tokenizeNormalized(text: string): string[];
export function inferStoryGenres(storyBlob: string): Set<string>;
export function inferAssetGenre(asset: Partial<StudioAsset>): string;

export function rankCandidatesForRequirement(
  req: Record<string, any>,
  catalog?: StudioAsset[],
  starredSet?: Set<string>,
  storyGenres?: Set<string>
): AssetSelectorCandidate[];

export function selectAssetsForStory(params: {
  requirements: Array<Record<string, any>>;
  catalog: StudioAsset[];
  starredIds?: string[];
  cloudAi?: Record<string, any> | null;
  llmFn?: ((payload: Record<string, any>) => Promise<any> | any) | null;
  storyContext?: string;
}): Promise<Record<string, AssetSelectionDecision>>;
