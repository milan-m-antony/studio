/**
 * Pure deterministic motion & lighting helpers for Timeline and Forge Custom Assets.
 * All functions depend strictly on timestamp `t` so scrubbing and .MP4 export match frame-for-frame.
 */

export function noise1D(x, seed = 0) {
  const n = Number(x) || 0;
  const i = Math.floor(n);
  const f = n - i;
  const u = f * f * (3 - 2 * f);
  const hash = (k) => {
    const h = Math.sin((k + seed * 31.7) * 127.1 + 311.7) * 43758.5453123;
    return h - Math.floor(h);
  };
  return hash(i) * (1 - u) + hash(i + 1) * u;
}

export function tween(t, start, end, from = 0, to = 1, easing = 'easeInOut') {
  const s = Number(start) || 0;
  const e = Number(end) || 0;
  const span = e - s;
  if (Math.abs(span) < 1e-6) return t >= e ? to : from;
  const raw = Math.max(0, Math.min(1, ((Number(t) || 0) - s) / span));
  let u = raw;
  if (easing === 'easeIn') {
    u = raw * raw * raw;
  } else if (easing === 'easeOut') {
    u = 1 - Math.pow(1 - raw, 3);
  } else if (easing === 'easeInOut') {
    u = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
  } else if (easing === 'backOut') {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    u = 1 + c3 * Math.pow(raw - 1, 3) + c1 * Math.pow(raw - 1, 2);
  }
  return from + (to - from) * u;
}

export function spring(t, opts = {}) {
  const {
    from = 0,
    to = 1,
    stiffness = 180,
    damping = 18,
    mass = 1,
    delay = 0,
  } = opts || {};
  const elapsed = Math.max(0, (Number(t) || 0) - (Number(delay) || 0));
  if (elapsed <= 0) return from;

  const k = Math.max(1, Number(stiffness) || 180);
  const m = Math.max(0.1, Number(mass) || 1);
  const c = Math.max(0.1, Number(damping) || 18);
  const omega = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));

  let progress = 1;
  if (zeta < 1) {
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    const env = Math.exp(-zeta * omega * elapsed);
    progress = 1 - env * (Math.cos(wd * elapsed) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(wd * elapsed));
  } else {
    const env = Math.exp(-omega * elapsed);
    progress = 1 - env * (1 + omega * elapsed);
  }
  return from + (to - from) * progress;
}

export function drawRimLight(
  ctx,
  drawPathFn,
  color = '#fde68a',
  intensity = 0.75,
  offsetX = 1.8,
  offsetY = -0.6
) {
  if (!ctx || typeof drawPathFn !== 'function') return;
  const alpha = Math.max(0, Math.min(1, Number(intensity) || 0.75));
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.strokeStyle = color || '#fde68a';
  ctx.shadowColor = color || '#fde68a';
  ctx.shadowBlur = 7;
  ctx.lineWidth = 1.8;
  ctx.globalAlpha = alpha * 0.82;
  ctx.beginPath();
  drawPathFn(ctx);
  ctx.stroke();
  ctx.restore();
}

/**
 * Computes area-preserving squash & stretch scales from vertical velocity and impact pulse.
 * Returns { scaleX, scaleY } anchored around ground contact.
 */
export function squashStretch(velY = 0, impactPulse = 0, amount = 0.16) {
  const stretch = Math.max(-0.22, Math.min(0.24, (Number(velY) || 0) * amount));
  const squash = Math.max(0, Math.min(0.26, Number(impactPulse) || 0)) * amount * 1.35;
  const scaleY = Math.max(0.76, Math.min(1.28, 1 + stretch - squash));
  const scaleX = 1 / scaleY;
  return { scaleX, scaleY };
}

/**
 * Asymmetric humanoid stride curve: brisk push-off and soft foot plant.
 */
export function walkStrideWave(phase) {
  const p = Number(phase) || 0;
  return Math.sin(p) + 0.16 * Math.sin(p * 2);
}

/**
 * Multi-harmonic cloth/cape/scarf/hair follow-through wave.
 */
export function secondaryTrailWave(t, speed = 4.2, amp = 3.5, lagOffset = 0.7) {
  const time = Number(t) || 0;
  return (
    Math.sin(time * speed - lagOffset) * amp +
    Math.cos(time * (speed * 0.78) - lagOffset * 1.4) * (amp * 0.45)
  );
}

/**
 * Smooth spring-overshoot curve for normalized progress u in [0, 1].
 */
export function springOvershoot(u, strength = 0.14) {
  const x = Math.max(0, Math.min(1, Number(u) || 0));
  if (x <= 0 || x >= 1) return x;
  const decay = Math.exp(-5.5 * x);
  const osc = Math.sin(x * Math.PI * 2.5);
  return Math.min(1.12, 1 - decay * (1 - x) + osc * decay * strength);
}

/**
 * Remotion-style multi-keyframe interpolator with optional clamp & easing.
 */
export function interpolate(input, inputRange, outputRange, opts = {}) {
  if (!Array.isArray(inputRange) || !Array.isArray(outputRange) || inputRange.length < 2) {
    return outputRange?.[0] ?? 0;
  }
  const x = Number(input) || 0;
  const extLeft = opts?.extrapolateLeft || 'clamp';
  const extRight = opts?.extrapolateRight || 'clamp';
  const n = Math.min(inputRange.length, outputRange.length);

  let idx = 0;
  if (x <= inputRange[0]) {
    if (extLeft === 'clamp') return outputRange[0];
    idx = 0;
  } else if (x >= inputRange[n - 1]) {
    if (extRight === 'clamp') return outputRange[n - 1];
    idx = n - 2;
  } else {
    for (let i = 0; i < n - 1; i++) {
      if (x >= inputRange[i] && x <= inputRange[i + 1]) {
        idx = i;
        break;
      }
    }
  }

  const in0 = inputRange[idx];
  const in1 = inputRange[idx + 1];
  const out0 = outputRange[idx];
  const out1 = outputRange[idx + 1];
  const span = in1 - in0;
  let prog = Math.abs(span) < 1e-6 ? 1 : (x - in0) / span;
  if (typeof opts?.easing === 'function') {
    prog = opts.easing(Math.max(0, Math.min(1, prog)));
  }
  return out0 + (out1 - out0) * prog;
}

/**
 * Remotion-style staggered reveal progress [0..1] for item `index` at time `t`.
 */
export function stagger(index, t, stepDelay = 0.08, duration = 0.32) {
  const start = Math.max(0, Number(index) || 0) * Math.max(0.01, Number(stepDelay) || 0.08);
  const dur = Math.max(0.05, Number(duration) || 0.32);
  const elapsed = (Number(t) || 0) - start;
  if (elapsed <= 0) return 0;
  if (elapsed >= dur) return 1;
  return spring(elapsed / dur * 0.45, { stiffness: 260, damping: 20 });
}

/**
 * Draws anime/Remotion kinetic edge speed lines during sprints, impacts & high-energy combat.
 */
export function drawKineticSpeedLines(ctx, W, H, t, intensity = 0.5, color = '#f5ce4e') {
  const alpha = Math.max(0, Math.min(0.24, Number(intensity) || 0));
  if (!ctx || alpha <= 0.01) return;
  const cx = W * 0.5;
  const cy = H * 0.5;
  const rxInner = W * 0.43;
  const ryInner = H * 0.42;
  const rxOuter = W * 0.68;
  const ryOuter = H * 0.68;
  const count = 14;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + Math.floor(t * 16) * 0.19;
    const x0 = cx + Math.cos(ang) * rxInner;
    const y0 = cy + Math.sin(ang) * ryInner;
    const x1 = cx + Math.cos(ang) * rxOuter;
    const y1 = cy + Math.sin(ang) * ryOuter;
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.55, color || '#f5ce4e');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = grad;
    ctx.globalAlpha = alpha * (0.35 + 0.65 * ((i * 7) % 5) / 4);
    ctx.lineWidth = 1.0 + (i % 2) * 0.8;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Crisp overshoot landing curve ("no robotic motion") for normalized u in [0, 1].
 */
export function easeOutBack(p, overshoot = 1.70158) {
  const x = Math.max(0, Math.min(1, Number(p) || 0));
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const c1 = Number(overshoot) || 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * Two-phase anticipation + easeOutBack snap curve:
 * - [0, windupPct]: pulls back slightly (-windupAmp) to telegraph motion
 * - [windupPct, 1]: accelerates into easeOutBack overshoot landing at 1.0
 */
export function anticipationCurve(p, windupPct = 0.16, windupAmp = 0.12) {
  const x = Math.max(0, Math.min(1, Number(p) || 0));
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const wp = Math.max(0.05, Math.min(0.4, Number(windupPct) || 0.16));
  const wa = Math.max(0, Math.min(0.35, Number(windupAmp) || 0.12));
  if (x < wp) {
    return -wa * Math.sin((x / wp) * Math.PI);
  }
  return easeOutBack((x - wp) / (1 - wp), 1.70158);
}

/**
 * Damped spring pop offset for puppet hats / headgear on surprise, recoil, or impact.
 */
export function hatSpringOffset(dtSinceTrigger, scale = 1.0) {
  const dt = Number(dtSinceTrigger);
  if (!Number.isFinite(dt) || dt < 0 || dt > 1.2) {
    return { dy: 0, tiltRad: 0 };
  }
  const env = Math.exp(-7.5 * dt);
  const dy = Math.abs(Math.sin(dt * 15.0)) * 22 * env * scale;
  const tiltRad = Math.sin(dt * 18.0) * 0.24 * env;
  return { dy, tiltRad };
}

/**
 * Exponential camera-shake decay envelope starting cleanly at impact triggers.
 */
export function expShakeDecay(dtSinceImpact, amp = 1.0, decayRate = 8.2) {
  const dt = Number(dtSinceImpact);
  if (!Number.isFinite(dt) || dt < 0 || dt > 1.8) return 0;
  return Math.max(0, (Number(amp) || 1.0) * Math.exp(-(Number(decayRate) || 8.2) * dt));
}

/**
 * 1-frame white/amber additive flash pulse [0..1] on shots/punches/explosions.
 */
export function impactFlashIntensity(dtSinceImpact, flashWindowSec = 0.045) {
  const dt = Number(dtSinceImpact);
  if (!Number.isFinite(dt) || dt < 0 || dt > flashWindowSec) return 0;
  return Math.max(0, Math.min(1, 1 - dt / Math.max(0.016, flashWindowSec)));
}

/**
 * Finds exact Faster-Whisper spoken word & mouth openness [0..1] at timestamp `t`.
 */
export function findActiveWhisperWord(wordTimings, t) {
  if (!Array.isArray(wordTimings) || wordTimings.length === 0) return null;
  for (let i = 0; i < wordTimings.length; i++) {
    const w = wordTimings[i];
    if (!w) continue;
    const st = Number(w.start || 0);
    const en = Number(w.end || 0);
    if (t >= st && t <= en) {
      const span = Math.max(0.06, en - st);
      const u = (t - st) / span;
      return {
        index: i,
        word: String(w.word || ''),
        jawOpen: Math.sin(Math.min(1, Math.max(0, u)) * Math.PI),
      };
    }
  }
  return null;
}

export function isWordSpeakingAtTime(wordTimings, t, fallbackSpeech = false) {
  if (Array.isArray(wordTimings) && wordTimings.length > 0) {
    return Boolean(findActiveWhisperWord(wordTimings, t));
  }
  return Boolean(fallbackSpeech);
}

/**
 * 5-Frame Snappy Exponential Move + Dead-Still Hold:
 * Completes ~72% of motion inside the first 4-5 frames @ 60fps (`0.0833s`),
 * then settles dead-still at `1.0` by `~0.14s` with zero mushy wobbling.
 */
export function snapExpo(dtSinceTrigger, fiveFrameSec = 5 / 60) {
  const dt = Number(dtSinceTrigger);
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  const f5 = Math.max(0.04, Number(fiveFrameSec) || 5 / 60);
  const settleEnd = f5 * 1.65;
  if (dt >= settleEnd) return 1;
  if (dt <= f5) {
    // At dt = f5, 1 - exp(-1.275) ≈ 0.7206 (~72% in first 5 frames)
    const u = dt / f5;
    return Math.min(1, (1 - Math.exp(-1.275 * u)) / (1 - Math.exp(-1.275)) * 0.72);
  }
  const restU = (dt - f5) / Math.max(0.01, settleEnd - f5);
  return 0.72 + 0.28 * (1 - Math.pow(1 - restU, 3));
}

/**
 * Crisp `easeOutBack` head-bounce impulse for 0-frame facial expression snaps.
 * Returns local vertical head offset in puppet px (settles cleanly to 0 after ~0.16s).
 */
export function headSnapBounce(dtSinceChange, amp = 7.5) {
  const dt = Number(dtSinceChange);
  if (!Number.isFinite(dt) || dt < 0 || dt > 0.24) return 0;
  const dur = 0.16;
  if (dt >= dur) return 0;
  const p = dt / dur;
  // Impulse down/up settling crisp via easeOutBack envelope
  const curve = 1 - easeOutBack(p, 1.9);
  return Number((curve * Number(amp || 7.5)).toFixed(2));
}

/**
 * 5-Frame Decelerating Whip-Pan Velocity/Offset Curve (`49 -> 46 -> 39 -> 32 -> 23 -> 0 px/frame` @ 1080p).
 * Returns pixel offset `px` (signed) plus normalized blur intensity [0..1] for horizontal streaks.
 */
const WHIP_FRAME_VELOCITIES = [49, 46, 39, 32, 23, 0];
export function whipPanStepAtTime(dtSinceCut, dir = 1, scaleW = 1.0) {
  const dt = Number(dtSinceCut);
  if (!Number.isFinite(dt) || dt < 0 || dt >= 6 / 60) {
    return { offsetPx: 0, speedPxPerFrame: 0, blurAlpha: 0 };
  }
  const f = dt * 60;
  const idx = Math.min(4, Math.floor(f));
  const frac = f - idx;
  const v0 = WHIP_FRAME_VELOCITIES[idx];
  const v1 = WHIP_FRAME_VELOCITIES[idx + 1];
  const speed = v0 + (v1 - v0) * frac;
  // Remaining displacement until lock (sum of remaining steps)
  let rem = speed * (1 - frac);
  for (let i = idx + 1; i < WHIP_FRAME_VELOCITIES.length; i++) {
    rem += WHIP_FRAME_VELOCITIES[i];
  }
  const sDir = dir < 0 ? -1 : 1;
  return {
    offsetPx: rem * sDir * (Number(scaleW) || 1),
    speedPxPerFrame: speed,
    blurAlpha: Math.max(0, Math.min(1, speed / 49)),
  };
}
