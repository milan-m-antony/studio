import type { StudioAsset } from '../assets/assetRegistry.js';

export type CreativeMemoryKind = 'visual' | 'audio' | 'story' | 'choreography';

export interface CreativeMemoryEntry {
  id: string;
  kind: CreativeMemoryKind;
  refId: string;
  title: string;
  role: string;
  category: string;
  subCategory: string;
  mood: string;
  tags: string[];
  actions: string[];
  prompt: string;
  summary: string;
  examplePayload: Record<string, unknown> | null;
  embedding: number[] | null;
  qualityRating: number;
  reuseCount: number;
  rejectCount: number;
  starred: boolean;
  updatedAt: number;
}

export interface CreativeMemoryMatch {
  entry: CreativeMemoryEntry;
  score: number;
}

export function upsertCreativeMemoryEntry(
  entryInput: Partial<CreativeMemoryEntry> & { refId: string }
): CreativeMemoryEntry | null;

export function indexCreativeMemoryFromCatalog(
  catalogInput?: StudioAsset[] | null
): { indexedCount: number; totalEntries: number };

export function rebuildCreativeMemoryIndex(
  catalogInput?: StudioAsset[] | null
): { indexedCount: number; totalEntries: number };

export function clearCreativeMemory(onlyKind?: CreativeMemoryKind | null): void;

export function recordCreativeFeedback(input: {
  kind?: CreativeMemoryKind;
  refId: string;
  event?: 'reuse' | 'render_success' | 'reject' | 'render_error' | 'star' | 'unstar';
  note?: string;
  ratingDelta?: number;
}): CreativeMemoryEntry | null;

export function recordStoryMemory(scriptPlan: Record<string, unknown>): CreativeMemoryEntry | null;

export function recordChoreographyMemory(input: {
  id?: string;
  title?: string;
  actions?: string[];
  interactions?: unknown[];
  camera?: string;
  tags?: string[];
}): CreativeMemoryEntry | null;

export function recordAudioMemory(audioMeta: Record<string, unknown> & { id: string }): CreativeMemoryEntry | null;

export function computeLocalOllamaEmbedding(
  text: string,
  baseUrl?: string,
  model?: string
): Promise<number[] | null>;

export function retrieveCreativeMemory(opts?: {
  query?: string;
  kind?: CreativeMemoryKind | null;
  role?: string | null;
  mood?: string | null;
  requiredActions?: string[];
  queryEmbedding?: number[] | null;
  limit?: number;
}): CreativeMemoryMatch[];

export function seedViralChoreographyPatterns(): number;
export function formatChoreographyRagForPrompt(query: string, limit?: number): string;

export function getCreativeMemoryStats(): {
  total: number;
  byKind: Record<string, number>;
  updatedAt: number;
};
