import type { MoodId } from '../state/moods.js';

export function renderMixedSceneAudio(opts: {
  duration?: number;
  mood?: MoodId | string;
  includeMusic?: boolean;
  includeSfx?: boolean;
  ttsAudioBuffer?: AudioBuffer | null;
}): Promise<AudioBuffer | null>;
