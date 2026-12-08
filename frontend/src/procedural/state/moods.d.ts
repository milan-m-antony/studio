export type MoodId =
  | 'forest_calm'
  | 'horror'
  | 'fantasy'
  | 'candlelit_room'
  | 'rainy_streetlamp'
  | 'sunset_isolation';

export interface MoodAudioPreset {
  horsePitch: number;
  footPitch: number;
  alertNotes: number[];
  alertWave: OscillatorType;
  chimeChord: number[];
  chimeWave: OscillatorType;
}

export interface MoodPreset {
  id: MoodId;
  label: string;
  skyTop: string;
  skyMid: string;
  skyBot: string;
  moonColor: string;
  moonGlow: string;
  mountainFar: string;
  mountainNear: string;
  treeFar: string;
  treeMid: string;
  treeTrunk: string;
  groundTop: string;
  groundBot: string;
  pathColor: string;
  fogColor: string;
  particleColor: string;
  particleMode: string;
  charPrimary: string;
  charSecondary: string;
  charGlow: string;
  horseColor: string;
  horseDark: string;
  dogColor: string;
  lanternGlow: string;
  vignetteColor: string;
  audio: MoodAudioPreset;
}

export const VALID_MOODS: MoodId[];
export const MOOD_PRESETS: Record<MoodId, MoodPreset>;
export function getMoodPreset(mood: string): MoodPreset;
