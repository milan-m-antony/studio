export function noise1D(x: number, seed?: number): number;

export function tween(
  t: number,
  start: number,
  end: number,
  from?: number,
  to?: number,
  easing?: 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'backOut'
): number;

export function spring(
  t: number,
  opts?: {
    from?: number;
    to?: number;
    stiffness?: number;
    damping?: number;
    mass?: number;
    delay?: number;
  }
): number;

export function drawRimLight(
  ctx: CanvasRenderingContext2D,
  drawPathFn: (ctx: CanvasRenderingContext2D) => void,
  color?: string,
  intensity?: number,
  offsetX?: number,
  offsetY?: number
): void;

export function squashStretch(
  velY?: number,
  impactPulse?: number,
  amount?: number
): { scaleX: number; scaleY: number };

export function walkStrideWave(phase: number): number;

export function secondaryTrailWave(
  t: number,
  speed?: number,
  amp?: number,
  lagOffset?: number
): number;

export function springOvershoot(u: number, strength?: number): number;

export function interpolate(
  input: number,
  inputRange: number[],
  outputRange: number[],
  opts?: {
    extrapolateLeft?: 'clamp' | 'extend';
    extrapolateRight?: 'clamp' | 'extend';
    easing?: (t: number) => number;
  }
): number;

export function stagger(
  index: number,
  t: number,
  stepDelay?: number,
  duration?: number
): number;

export function drawKineticSpeedLines(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  t: number,
  intensity?: number,
  color?: string
): void;

export function easeOutBack(p: number, overshoot?: number): number;
export function anticipationCurve(p: number, windupPct?: number, windupAmp?: number): number;
export function hatSpringOffset(dtSinceTrigger: number, scale?: number): { dy: number; tiltRad: number };
export function expShakeDecay(dtSinceImpact: number, amp?: number, decayRate?: number): number;
export function impactFlashIntensity(dtSinceImpact: number, flashWindowSec?: number): number;
export function findActiveWhisperWord(
  wordTimings: Array<{ word: string; start: number; end: number }> | undefined,
  t: number
): { index: number; word: string; jawOpen: number } | null;
export function isWordSpeakingAtTime(
  wordTimings: Array<{ word: string; start: number; end: number }> | undefined,
  t: number,
  fallbackSpeech?: boolean
): boolean;
export function snapExpo(dtSinceTrigger: number, fiveFrameSec?: number): number;
export function headSnapBounce(dtSinceChange: number, amp?: number): number;
export function whipPanStepAtTime(
  dtSinceCut: number,
  dir?: number,
  scaleW?: number
): { offsetPx: number; speedPxPerFrame: number; blurAlpha: number };
