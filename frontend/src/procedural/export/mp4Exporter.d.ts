import type { StudioAsset } from '../assets/assetRegistry.js';
import type { ProceduralSceneState } from '../state/sceneState.js';

export interface ExportProgress {
  frame: number;
  totalFrames: number;
  pct: number;
  width: number;
  height: number;
  stage: string;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  width: number;
  height: number;
  totalFrames: number;
  fps: number;
  hasAudio: boolean;
  reusedLockedShots?: number;
  renderedShots?: number;
}

export function clearLockedShotExportCache(): void;
export function getLockedShotCacheSize(): number;

export function checkWebCodecsSupport(
  width: number,
  height: number,
  fps?: number
): Promise<{ supported: boolean; codec: string | null; reason: string }>;

export interface TtsAudioSegment {
  buffer: AudioBuffer;
  start: number;
  end: number;
  trimStart?: number;
  trimDur?: number;
}

export function exportProceduralMp4(opts: {
  state: ProceduralSceneState;
  ttsAudioBuffer?: AudioBuffer | null;
  ttsSegments?: TtsAudioSegment[] | null;
  preMixedAudioBuffer?: AudioBuffer | null;
  assetCatalog?: StudioAsset[] | null;
  onProgress?: ((p: ExportProgress) => void) | null;
  signal?: AbortSignal | null;
}): Promise<ExportResult>;
