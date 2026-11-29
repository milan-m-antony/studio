// Zero-dependency Web Audio API notification chimes for render stages & completion.

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  gainPeak = 0.09,
  type: OscillatorType = 'sine'
) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t0 = ctx.currentTime + startOffsetSec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + durationSec + 0.02);
  } catch {
    // Ignore autoplay restrictions before first user gesture
  }
}

/** Subtle crisp chime when a pipeline stage finishes or script generation completes. */
export function playStageDoneSound() {
  playTone(659.25, 0, 0.14, 0.06, 'sine'); // E5
  playTone(880.0, 0.07, 0.18, 0.05, 'triangle'); // A5
}

/** Warm ascending triad chime when full MP4 render completes. */
export function playRenderCompleteSound() {
  playTone(523.25, 0, 0.18, 0.08, 'sine'); // C5
  playTone(659.25, 0.1, 0.2, 0.08, 'sine'); // E5
  playTone(783.99, 0.2, 0.28, 0.09, 'triangle'); // G5
  playTone(1046.5, 0.3, 0.42, 0.08, 'sine'); // C6
}

/** Gentle low double-tone if a render fails. */
export function playRenderErrorSound() {
  playTone(261.63, 0, 0.2, 0.08, 'triangle'); // C4
  playTone(196.0, 0.16, 0.32, 0.08, 'triangle'); // G3
}
