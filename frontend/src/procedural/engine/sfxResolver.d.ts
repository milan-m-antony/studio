export const STANDARD_SFX_TAGS: string[];

export interface SfxCueItem {
  tag: string;
  time: number;
  volume: number;
  sourceText?: string;
}

export interface ResolvedSfxBundle {
  cues: SfxCueItem[];
  resolvedBuffers: Map<string, AudioBuffer>;
  manifestItems: Record<string, { filename: string; license: string; source: string; peakDb?: number; sampleRate?: number; urlPath: string }>;
  musicTrackBuffer: AudioBuffer | null;
  musicMood: string;
}

export function normalizeSfxTag(rawTag: string): string;
export function extractStoryboardSfxCues(storyboard: Record<string, unknown>): SfxCueItem[];
export function resolveStoryboardSfx(
  storyboard: Record<string, unknown>,
  options?: { audioContext?: BaseAudioContext | null; musicMood?: string }
): Promise<ResolvedSfxBundle>;
