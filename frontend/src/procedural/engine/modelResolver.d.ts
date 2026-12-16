import type * as THREE from 'three';

export const COMIC_OUTLINE_HEX: number;
export const DEFAULT_KENNEY_PACKS: string[];
export const DEFAULT_POLYHAVEN_TEXTURES: string[];

export interface ResolvedModelMeta {
  id: string;
  keyword: string;
  file: string;
  urlPath: string;
  svgUrlPath?: string;
  watertight?: boolean;
  source: string;
  license: string;
  author?: string;
  title?: string;
}

export interface StoryboardModelResolution {
  queries: string[];
  textures: string[];
  packs: string[];
  items: Record<string, ResolvedModelMeta>;
  resolvedTextures: Record<string, ResolvedModelMeta>;
  creditsUpdated?: boolean;
  polyPizzaEnabled: boolean;
}

export function normalizeModelQuery(rawQuery: string): string;

export function extractStoryboardModelNeeds(storyboard: Record<string, any>): {
  keywords: string[];
  textures: string[];
  packs: string[];
};

export function prioritizeModelCandidates<T extends Record<string, any>>(candidates: T[]): T[];

export function formatCreditsAttributionLine(meta: {
  title?: string;
  author?: string;
  license?: string;
  sourceUrl?: string;
}): string | null;

export function applyInvertedHullOutline<T extends THREE.Object3D>(
  rootObj: T,
  options?: { color?: number; scale?: number }
): T;

export function normalizeResolvedModel<T extends THREE.Object3D>(
  rootObj: T,
  options?: {
    targetHeightM?: number;
    maxExtentM?: number;
    normalizeScale?: boolean;
    outlineColor?: number;
    outlineScale?: number;
    applyOutline?: boolean;
  }
): T;

export function loadAndNormalizeGlb(
  url: string,
  options?: {
    targetHeightM?: number;
    maxExtentM?: number;
    normalizeScale?: boolean;
    outlineColor?: number;
    outlineScale?: number;
    applyOutline?: boolean;
  }
): Promise<THREE.Object3D | null>;

export function isMechanicalPropKeyword(kw: string): boolean;

export function synthesizeScultaPipeWithAI(
  keyword: string,
  options?: {
    cloudAi?: { provider?: string; apiKey?: string; model?: string };
    imageDataUrl?: string;
  }
): Promise<string | null>;

export function resolveStoryboardModels(
  storyboard: Record<string, any>,
  options?: {
    packs?: string[];
    textures?: string[];
    forceRefresh?: boolean;
    includeSvg?: boolean;
    scultaCodes?: Record<string, string>;
    cloudAi?: { provider?: string; apiKey?: string; model?: string };
  }
): Promise<StoryboardModelResolution>;
