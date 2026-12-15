import type { MoodId } from '../state/moods.js';
import type {
  MetaphorThemeId,
  MusicStyleId,
  SceneShot,
  SpeechBubbleCue,
  StoryLayoutId,
  TimelapseCounterConfig,
} from '../state/sceneState.js';

export interface TtsAudioSegment {
  buffer: AudioBuffer;
  start: number;
  end?: number;
  trimStart?: number;
  trimDur?: number;
}

export interface OpenCc0AudioProfile {
  id: Exclude<MusicStyleId, 'auto'>;
  label: string;
  license: string;
  tempoSec: number;
  chords: number[][];
}

export const OPEN_CC0_AUDIO_PROFILES: Record<Exclude<MusicStyleId, 'auto'>, OpenCc0AudioProfile>;

export type ZzfxViralPresetId =
  | 'viral_pop'
  | 'viral_ding'
  | 'viral_whoosh'
  | 'viral_bass_drop'
  | 'viral_riser'
  | 'chain_snap'
  | 'water_splash'
  | 'pickaxe_hit'
  | 'car_screech'
  | 'door_slam'
  | 'bell_ding';

export const ZZFX_VIRAL_PRESETS: Readonly<Record<ZzfxViralPresetId, readonly number[]>>;

export function synthesizeZzfxSamples(
  presetOrParams: ZzfxViralPresetId | readonly number[] | string,
  sampleRate?: number,
  pitchMul?: number
): Float32Array;

export interface CustomCc0AudioTrack {
  id: string;
  name: string;
  kind: 'music' | 'sfx';
  tags: string[];
  dataUrl: string;
  createdAt: number;
}

export function getCustomAudioBank(): CustomCc0AudioTrack[];
export function saveCustomAudioTrack(input: {
  name: string;
  kind?: 'music' | 'sfx';
  tags?: string[];
  dataUrl: string;
}): CustomCc0AudioTrack;
export function deleteCustomAudioTrack(trackId: string): CustomCc0AudioTrack[];
export function selectBestCustomAudioTrack(
  kind: 'music' | 'sfx',
  contextText?: string
): CustomCc0AudioTrack | null;

export function resolveMusicStyleForAnimation(opts?: {
  musicStyle?: MusicStyleId | string;
  mood?: MoodId | string;
  sceneTheme?: string;
  storyLayout?: StoryLayoutId | string;
  metaphorTheme?: MetaphorThemeId | string;
  sceneShots?: SceneShot[];
}): Exclude<MusicStyleId, 'auto'>;

export function scheduleConfiguredSfx(
  offline: BaseAudioContext,
  dest: AudioNode,
  noiseBuf: AudioBuffer,
  opts: {
    type?: string;
    startSec?: number;
    durationSec?: number;
    intensity?: number;
    variation?: 'light' | 'medium' | 'heavy' | string;
    seed?: number;
  },
  totalDur: number
): void;

export function renderMixedSceneAudio(opts: {
  duration?: number;
  mood?: MoodId | string;
  sceneTheme?: string;
  storyLayout?: StoryLayoutId | string;
  metaphorTheme?: MetaphorThemeId | string;
  musicStyle?: MusicStyleId | string;
  includeMusic?: boolean;
  includeSfx?: boolean;
  ttsAudioBuffer?: AudioBuffer | null;
  ttsSegments?: TtsAudioSegment[] | null;
  voiceCues?: Array<{ start?: number; end?: number; text?: string }>;
  sfxCues?: Array<{ tag: string; time: number; volume?: number }>;
  resolvedSfxBuffers?: Map<string, AudioBuffer> | null;
  musicTrackBuffer?: AudioBuffer | null;
  sceneShots?: SceneShot[];
  speechBubbles?: SpeechBubbleCue[];
  timelapseCounter?: TimelapseCounterConfig | null;
  enabledAssetIds?: string[];
}): Promise<AudioBuffer | null>;
