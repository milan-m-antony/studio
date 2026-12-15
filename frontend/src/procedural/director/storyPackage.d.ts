export type StoryShotType =
  | 'hook_cu'
  | 'wide_est'
  | 'ms_two'
  | 'insert'
  | 'reaction_cu'
  | 'aerial'
  | 'pov';

export interface StoryPackageBeat {
  id: string;
  role: string;
  text: string;
  start: number;
  end: number;
  shotType: StoryShotType;
  setPreset: string;
  cast: string[];
  props: string[];
  emphasisWords: string[];
  impact: boolean;
  sfx: string[];
}

export interface StoryPackageDocument {
  title: string;
  durationSec: number;
  facts: Array<{ claim: string; source: string }>;
  analogy: string;
  beats: StoryPackageBeat[];
}

export interface BuiltStoryPackage {
  slug: string;
  story: StoryPackageDocument;
  words: Array<{ word: string; start: number; end: number }>;
  sfx: Array<{ beatId: string; type: string; at: number }>;
  voiceWavBase64: string;
}

export const SHOT_TYPES: StoryShotType[];
export function mapCameraToShotType(camera?: string, index?: number): StoryShotType;
export function buildStoryPackage(
  sceneState?: Record<string, any>,
  options?: { voiceWavBase64?: string }
): BuiltStoryPackage;
export function validateStoryPackage(
  storyJson: Record<string, any>,
  schema?: Record<string, any>
): { valid: boolean; errors: string[] };
export function saveStoryPackage(
  pkg: BuiltStoryPackage,
  options?: { apiBase?: string; fetchFn?: typeof fetch }
): Promise<Record<string, any>>;
