import type { ProceduralSceneState } from '../state/sceneState.js';

export class ProceduralSfxEngine {
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  unlock(): boolean;
  resetAtTime(seconds?: number): void;
  playStep(isHorse: boolean, mood: string): void;
  playDiscoveryAlert(mood: string): void;
  playLiftChime(mood: string): void;
  playToolShot(mood: string): void;
  playWheelTick(): void;
  playWheelToggle(enabled: boolean): void;
  playAiComplete(isError?: boolean): void;
  playPassDetect(): void;
  playSaveChime(): void;
  playActionTick(): void;
  playUploadSnap(): void;
  playBubblePop(): void;
  playTimelapseTick(): void;
  syncPlayback(seconds: number, state: ProceduralSceneState, allowAudio: boolean): void;
}
