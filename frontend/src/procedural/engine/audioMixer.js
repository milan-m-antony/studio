/**
 * 100% Copyright-Free (CC0) Procedural Cinema Music + Animation-Matched Foley SFX + Edge-TTS Mixer.
 * Automatically picks instrumentation & foley sound effects from the active animation poses,
 * spatial metaphor layout (`split_lr`, `split_tb`, `incline_climb`, `cutaway_roots`, `interior_comic`),
 * speech bubbles, and mood, then renders deterministically via OfflineAudioContext for Stage & .MP4 export.
 */

import { validateAudioLicence } from './audioLibrary.js';

const CUSTOM_AUDIO_BANK_KEY = 'studio_cc0_audio_bank_v1';

export function getCustomAudioBank() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_AUDIO_BANK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomAudioTrack({ name, kind = 'music', tags = [], dataUrl }) {
  const cleanName = String(name || '').trim();
  if (!cleanName || !String(dataUrl || '').startsWith('data:audio/')) {
    throw new Error('Valid audio name and dataUrl required.');
  }
  const autoTags = cleanName
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  const mergedTags = Array.from(
    new Set([
      ...(Array.isArray(tags) ? tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean) : []),
      ...autoTags,
    ])
  );
  const track = {
    id: `cc0_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    kind: kind === 'sfx' ? 'sfx' : 'music',
    tags: mergedTags,
    dataUrl: String(dataUrl),
    createdAt: Date.now(),
  };
  const next = [track, ...getCustomAudioBank()].slice(0, 24);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(CUSTOM_AUDIO_BANK_KEY, JSON.stringify(next));
  }
  return track;
}

export function deleteCustomAudioTrack(trackId) {
  const next = getCustomAudioBank().filter((t) => t.id !== trackId);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(CUSTOM_AUDIO_BANK_KEY, JSON.stringify(next));
  }
  return next;
}

export function selectBestCustomAudioTrack(kind, contextText = '') {
  const bank = getCustomAudioBank().filter((t) => {
    if (!t || t.kind !== kind || !t.dataUrl) return false;
    // Strict licence policy: reject BLOCKED or REVIEW_REQUIRED unless explicitly verified CC0 / ORIGINAL_PROCEDURAL
    if (t.license) {
      const check = validateAudioLicence(t);
      return check.allowedAutoUse;
    }
    // Uploaded via the CC0 Audio Library slot
    return true;
  });
  if (bank.length === 0) return null;
  const ctxLower = String(contextText || '').toLowerCase();
  let best = null;
  let bestScore = 0;
  for (const track of bank) {
    let score = 0;
    for (const tag of track.tags || []) {
      if (tag && ctxLower.includes(tag)) score += 4;
    }
    if (score > bestScore) {
      bestScore = score;
      best = track;
    }
  }
  return bestScore > 0 ? best : kind === 'music' ? bank[0] : null;
}

async function decodeDataUrlAudio(offline, dataUrl) {
  if (!dataUrl || typeof atob === 'undefined') return null;
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) return null;
    const b64 = dataUrl.slice(commaIdx + 1);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return await offline.decodeAudioData(bytes.buffer.slice(0));
  } catch {
    return null;
  }
}

export const OPEN_CC0_AUDIO_PROFILES = Object.freeze({
  minimal_piano: {
    id: 'minimal_piano',
    label: 'Minimalist Felt Piano (CC0)',
    license: 'CC0 / Procedural Original',
    tempoSec: 2.4,
    chords: [
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 349.23], // Fmaj7
      [196.0, 246.94, 293.66, 392.0], // G6
      [164.81, 196.0, 246.94, 329.63], // Em7
    ],
  },
  dark_pulse: {
    id: 'dark_pulse',
    label: 'Dark Discipline Pulse (CC0)',
    license: 'CC0 / Procedural Original',
    tempoSec: 2.0,
    chords: [
      [146.83, 174.61, 220.0, 293.66], // Dm
      [116.54, 146.83, 174.61, 233.08], // Bb
      [130.81, 164.81, 196.0, 261.63], // C
      [110.0, 146.83, 164.81, 220.0], // Asus4
    ],
  },
  epic_drive: {
    id: 'epic_drive',
    label: 'Cinematic Rise Drive (CC0)',
    license: 'CC0 / Procedural Original',
    tempoSec: 1.8,
    chords: [
      [196.0, 246.94, 293.66, 392.0], // G
      [146.83, 185.0, 220.0, 293.66], // D
      [164.81, 196.0, 246.94, 329.63], // Em
      [130.81, 164.81, 196.0, 261.63], // C
    ],
  },
  lofi_warm: {
    id: 'lofi_warm',
    label: 'Warm Focus Rhodes (CC0)',
    license: 'CC0 / Procedural Original',
    tempoSec: 2.6,
    chords: [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 349.23], // G7
    ],
  },
  cosmic_pad: {
    id: 'cosmic_pad',
    label: 'Ethereal Ambient Swell (CC0)',
    license: 'CC0 / Procedural Original',
    tempoSec: 3.0,
    chords: [
      [220.0, 329.63, 440.0, 659.25], // A5
      [196.0, 293.66, 392.0, 587.33], // G5
      [174.61, 261.63, 349.23, 523.25], // F5
      [164.81, 246.94, 329.63, 493.88], // Em
    ],
  },
});

/**
 * Automatically selects the best copyright-free music profile based on animations, poses & layout.
 */
export function resolveMusicStyleForAnimation({
  musicStyle = 'auto',
  mood = 'forest_calm',
  sceneTheme = 'forest',
  template = 'discovery',
  storyLayout = 'standard',
  metaphorTheme = 'auto',
  sceneShots = [],
} = {}) {
  if (musicStyle && musicStyle !== 'auto' && OPEN_CC0_AUDIO_PROFILES[musicStyle]) {
    return musicStyle;
  }
  const shotBlob = Array.isArray(sceneShots)
    ? sceneShots.map((s) => `${s?.action || ''} ${s?.visualCue || ''} ${s?.heroPose || ''} ${s?.camera || ''}`).join(' ').toLowerCase()
    : '';
  const combined = `${sceneTheme} ${template} ${mood} ${metaphorTheme} ${shotBlob}`.toLowerCase();
  if (metaphorTheme === 'basketball' || /\b(shoot_hoop|arena|clash|chase|sprint|rope_pull|leap\s+strike|gunfire|charge|battle|quickdraw)\b/.test(combined)) {
    return 'epic_drive';
  }
  if (sceneTheme === 'workshop' || sceneTheme === 'market' || storyLayout === 'interior_comic' || metaphorTheme === 'classroom' || metaphorTheme === 'fishing' || mood === 'candlelit_room' || mood === 'sunset_isolation') {
    return 'lofi_warm';
  }
  if (sceneTheme === 'western' || sceneTheme === 'cyber' || storyLayout === 'incline_climb' || storyLayout === 'split_tb' || /\b(push_boulder|climb_stair|horror|rainy_streetlamp|standoff|western|outlaw|cowboy)\b/.test(combined)) {
    return 'dark_pulse';
  }
  if (sceneTheme === 'cosmic' || mood === 'fantasy' || /\b(cosmic|relic|magic)\b/.test(combined)) {
    return 'cosmic_pad';
  }
  return 'minimal_piano';
}

function createSeededNoiseBuffer(offline, lengthSamples) {
  const buf = offline.createBuffer(1, Math.max(1, lengthSamples), offline.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 1337;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647;
    data[i] = ((seed - 1) / 2147483646) * 2 - 1;
  }
  return buf;
}

function scheduleWhoosh(offline, dest, noiseBuf, t, dur) {
  if (t >= dur - 0.15) return;
  const src = offline.createBufferSource();
  src.buffer = noiseBuf;
  const filter = offline.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 2.4;
  filter.frequency.setValueAtTime(280, t);
  filter.frequency.exponentialRampToValueAtTime(1950, Math.min(dur, t + 0.14));
  filter.frequency.exponentialRampToValueAtTime(420, Math.min(dur, t + 0.36));

  const env = offline.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(0.18, t + 0.08);
  env.gain.exponentialRampToValueAtTime(0.0001, Math.min(dur, t + 0.38));

  src.connect(filter).connect(env).connect(dest);
  src.start(t);
  src.stop(Math.min(dur, t + 0.4));
}

function scheduleImpactBoom(offline, dest, noiseBuf, t, dur) {
  if (t >= dur - 0.15) return;
  const sub = offline.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(115, t);
  sub.frequency.exponentialRampToValueAtTime(34, Math.min(dur, t + 0.36));

  const subEnv = offline.createGain();
  subEnv.gain.setValueAtTime(0.0001, t);
  subEnv.gain.linearRampToValueAtTime(0.32, t + 0.012);
  subEnv.gain.exponentialRampToValueAtTime(0.0001, Math.min(dur, t + 0.48));
  sub.connect(subEnv).connect(dest);
  sub.start(t);
  sub.stop(Math.min(dur, t + 0.5));

  const src = offline.createBufferSource();
  src.buffer = noiseBuf;
  const hp = offline.createBiquadFilter();
  hp.type = 'lowpass';
  hp.frequency.setValueAtTime(2400, t);
  hp.frequency.exponentialRampToValueAtTime(280, Math.min(dur, t + 0.24));

  const nEnv = offline.createGain();
  nEnv.gain.setValueAtTime(0.0001, t);
  nEnv.gain.linearRampToValueAtTime(0.2, t + 0.008);
  nEnv.gain.exponentialRampToValueAtTime(0.0001, Math.min(dur, t + 0.28));
  src.connect(hp).connect(nEnv).connect(dest);
  src.start(t);
  src.stop(Math.min(dur, t + 0.3));
}

function scheduleSoftFootstep(offline, dest, t, dur, pitchStart = 92) {
  if (t >= dur - 0.1) return;
  const osc = offline.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(pitchStart, t);
  osc.frequency.exponentialRampToValueAtTime(38, Math.min(dur, t + 0.07));
  const env = offline.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(0.065, t + 0.01);
  env.gain.exponentialRampToValueAtTime(0.0001, Math.min(dur, t + 0.085));
  osc.connect(env).connect(dest);
  osc.start(t);
  osc.stop(Math.min(dur, t + 0.095));
}

function scheduleBubblePop(offline, dest, t, dur) {
  if (t >= dur - 0.1) return;
  const osc = offline.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(480, t);
  osc.frequency.exponentialRampToValueAtTime(920, Math.min(dur, t + 0.06));
  const env = offline.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(0.11, t + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, Math.min(dur, t + 0.09));
  osc.connect(env).connect(dest);
  osc.start(t);
  osc.stop(Math.min(dur, t + 0.1));
}

function scheduleStoneGrind(offline, dest, noiseBuf, t, dur) {
  if (t >= dur - 0.25) return;
  const src = offline.createBufferSource();
  src.buffer = noiseBuf;
  const lp = offline.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(220, t);
  const env = offline.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(0.09, t + 0.08);
  env.gain.exponentialRampToValueAtTime(0.0001, Math.min(dur, t + 0.42));
  src.connect(lp).connect(env).connect(dest);
  src.start(t);
  src.stop(Math.min(dur, t + 0.45));
}

function scheduleClockTick(offline, dest, t, dur) {
  if (t >= dur - 0.08) return;
  const osc = offline.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1400, t);
  osc.frequency.exponentialRampToValueAtTime(420, Math.min(dur, t + 0.025));
  const env = offline.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(0.05, t + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, Math.min(dur, t + 0.032));
  osc.connect(env).connect(dest);
  osc.start(t);
  osc.stop(Math.min(dur, t + 0.038));
}

function scheduleMetallicClash(offline, dest, noiseBuf, t, dur) {
  if (t >= dur - 0.15) return;
  [1240, 1870, 2690].forEach((freq, idx) => {
    const osc = offline.createOscillator();
    osc.type = idx === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.88, Math.min(dur, t + 0.34));
    const env = offline.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.08 / (idx + 1), t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, Math.min(dur, t + 0.36));
    osc.connect(env).connect(dest);
    osc.start(t);
    osc.stop(Math.min(dur, t + 0.38));
  });
  const src = offline.createBufferSource();
  src.buffer = noiseBuf;
  const bp = offline.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 3200;
  bp.Q.value = 1.8;
  const nEnv = offline.createGain();
  nEnv.gain.setValueAtTime(0.0001, t);
  nEnv.gain.linearRampToValueAtTime(0.11, t + 0.004);
  nEnv.gain.exponentialRampToValueAtTime(0.0001, Math.min(dur, t + 0.14));
  src.connect(bp).connect(nEnv).connect(dest);
  src.start(t);
  src.stop(Math.min(dur, t + 0.16));
}

function scheduleRainBed(offline, dest, dur) {
  const rainBuf = createSeededNoiseBuffer(offline, Math.ceil(offline.sampleRate * Math.min(dur, 4)));
  const src = offline.createBufferSource();
  src.buffer = rainBuf;
  src.loop = true;
  const bp = offline.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1850;
  bp.Q.value = 0.7;
  const env = offline.createGain();
  env.gain.setValueAtTime(0.0001, 0);
  env.gain.linearRampToValueAtTime(0.065, Math.min(dur, 0.8));
  env.gain.setValueAtTime(0.065, Math.max(0.8, dur - 0.8));
  env.gain.exponentialRampToValueAtTime(0.0001, dur);
  src.connect(bp).connect(env).connect(dest);
  src.start(0);
  src.stop(dur);
}

/**
 * Deterministic configurable procedural Web Audio SFX generator for production events.
 */
// MIT-licensed ZzFX (KilledByAPixel/ZzFX) procedural sample synthesis presets
export const ZZFX_VIRAL_PRESETS = Object.freeze({
  viral_pop: [0.55, 0.04, 540, 0.004, 0.018, 0.075, 0, 1.4, 9.2, 0, 0, 0, 0, 0, 0, 0, 0, 0.65, 0.02, 0],
  viral_ding: [0.5, 0.02, 1180, 0.005, 0.06, 0.34, 0, 1.0, 0, 0, 340, 0.04, 0, 0, 0, 0, 0, 0.55, 0.05, 0],
  viral_whoosh: [0.52, 0.04, 195, 0.02, 0.08, 0.22, 4, 1.5, 5.2, 0, 0, 0, 0, 1.15, 0, 0, 0, 0.45, 0.04, 0],
  viral_bass_drop: [0.74, 0.02, 145, 0.004, 0.05, 0.32, 0, 1.8, -6.4, -0.4, 0, 0, 0, 0.08, 0, 0, 0, 0.7, 0.04, 0],
  viral_riser: [0.46, 0.02, 180, 0.08, 0.36, 0.24, 2, 1.2, 13.5, 0.32, 0, 0, 0, 0.32, 0, 0, 0, 0.55, 0.06, 0],
  chain_snap: [0.68, 0.05, 880, 0.002, 0.02, 0.14, 2, 2.2, -24, 0, 420, 0.015, 0, 1.1, 0, 0.12, 0, 0.65, 0.02, 0],
  water_splash: [0.62, 0.08, 165, 0.01, 0.12, 0.36, 4, 1.4, 2.8, -0.1, 0, 0, 0, 1.6, 0, 0, 0, 0.42, 0.06, 0],
  pickaxe_hit: [0.66, 0.04, 960, 0.002, 0.015, 0.12, 3, 1.8, -14, 0, 260, 0.01, 0, 0.45, 0, 0.05, 0, 0.6, 0.02, 0],
  car_screech: [0.48, 0.02, 740, 0.04, 0.26, 0.18, 1, 1.2, -4.5, -0.2, 0, 0, 0, 0.4, 0, 0, 0, 0.6, 0.05, 0.12],
  door_slam: [0.76, 0.03, 118, 0.003, 0.04, 0.22, 0, 2.1, -9.5, 0, 0, 0, 0, 0.35, 0, 0.04, 0, 0.72, 0.03, 0],
  bell_ding: [0.56, 0.01, 1520, 0.004, 0.08, 0.48, 0, 0.9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.62, 0.08, 0],
});

/**
 * Generates deterministic copyright-free mono PCM samples using the MIT ZzFX synth math.
 * Exported so Node tests and browser WebAudio paths can verify synthesis deterministically.
 */
export function synthesizeZzfxSamples(presetOrParams, sampleRate = 44100, pitchMul = 1.0) {
  const raw =
    typeof presetOrParams === 'string'
      ? ZZFX_VIRAL_PRESETS[presetOrParams] || ZZFX_VIRAL_PRESETS.viral_pop
      : Array.isArray(presetOrParams)
      ? presetOrParams
      : ZZFX_VIRAL_PRESETS.viral_pop;
  const [
    volume = 0.55,
    ,
    frequency = 220,
    attack = 0.01,
    sustain = 0,
    release = 0.1,
    shape = 0,
    shapeCurve = 1,
    slide = 0,
    deltaSlide = 0,
    pitchJump = 0,
    pitchJumpTime = 0,
    repeatTime = 0,
    noise = 0,
    modulation = 0,
    bitCrush = 0,
    delay = 0,
    sustainVolume = 1,
    decay = 0,
  ] = raw;

  const PI2 = Math.PI * 2;
  const atk = Math.max(1, (attack * sampleRate) | 0);
  const dec = Math.max(0, (decay * sampleRate) | 0);
  const sus = Math.max(0, (sustain * sampleRate) | 0);
  const rel = Math.max(1, (release * sampleRate) | 0);
  const dly = Math.max(0, (delay * sampleRate) | 0);
  const len = atk + dec + sus + rel + dly;
  const b = new Float32Array(Math.min(len, sampleRate * 3));

  let startSlide = (slide * 500 * PI2) / (sampleRate * sampleRate);
  const dSlide = (deltaSlide * 500 * PI2) / (sampleRate * sampleRate * sampleRate);
  let freq = (frequency * pitchMul * PI2) / sampleRate;
  const jumpFreq = (pitchJump * pitchMul * PI2) / sampleRate;
  const jumpSamples = (pitchJumpTime * sampleRate) | 0;
  const repSamples = (repeatTime * sampleRate) | 0;

  let t = 0;
  let tm = 0;
  let j = 1;
  let r = 0;
  let c = 0;
  let s = 0;
  let seed = 4242;

  for (let i = 0; i < b.length; i++) {
    if (++c >= ((bitCrush * 100) | 0)) {
      c = 0;
      s =
        t * freq * Math.cos((modulation * PI2 * tm) / sampleRate || 0);
      if (shape === 0) s = Math.sin(s);
      else if (shape === 1) s = (s % PI2) / PI2;
      else if (shape === 2) s = s > 0 ? 1 : -1;
      else if (shape === 3) s = 1 - Math.abs(((s / PI2) % 1) * 2 - 1) * 2;
      else {
        seed = (seed * 16807) % 2147483647;
        s = ((seed - 1) / 2147483646) * 2 - 1;
      }
      if (noise > 0) {
        seed = (seed * 16807) % 2147483647;
        const nVal = ((seed - 1) / 2147483646) * 2 - 1;
        s += nVal * noise * Math.sin((t * PI2) / sampleRate);
      }
      s =
        (s < 0 ? -1 : 1) *
        Math.pow(Math.min(1.5, Math.abs(s)), shapeCurve) *
        volume *
        0.55;
      let env = 1;
      if (i < atk) env = i / atk;
      else if (i < atk + dec) env = 1 - ((i - atk) / dec) * (1 - sustainVolume);
      else if (i < atk + dec + sus) env = sustainVolume;
      else if (i < b.length - dly) env = sustainVolume * (1 - (i - atk - dec - sus) / rel);
      else env = 0;
      s *= Math.max(0, env);
      s += dly && i >= dly ? b[i - dly] * 0.3 : 0;
    }
    b[i] = Math.max(-0.98, Math.min(0.98, s));
    t += 1;
    tm += 1;
    freq += startSlide += dSlide;
    if (jumpSamples && ++j > jumpSamples) {
      freq += jumpFreq;
      j = 0;
    }
    if (repSamples && !(++r % repSamples)) {
      t = 0;
      j = 1;
    }
  }
  return b;
}

function scheduleZzfxSound(offline, dest, presetOrParams, startSec, totalDur, amp = 0.65, pitchMul = 1.0) {
  const t = Math.max(0.01, Number(startSec) || 0);
  if (t >= totalDur - 0.08) return;
  const samples = synthesizeZzfxSamples(presetOrParams, offline.sampleRate, pitchMul);
  if (!samples || samples.length === 0) return;
  const buf = offline.createBuffer(1, samples.length, offline.sampleRate);
  buf.getChannelData(0).set(samples);
  const src = offline.createBufferSource();
  src.buffer = buf;
  const env = offline.createGain();
  env.gain.setValueAtTime(Math.max(0.05, Math.min(1.1, Number(amp) || 0.65)), t);
  src.connect(env).connect(dest);
  const playDur = Math.min(buf.duration, Math.max(0.05, totalDur - t));
  src.start(t, 0, playDur);
}

export function scheduleConfiguredSfx(
  offline,
  dest,
  noiseBuf,
  { type = 'whoosh', startSec = 0, durationSec = 0.6, intensity = 0.85, variation = 'medium', seed = 1 },
  totalDur
) {
  const t = Math.max(0.01, Number(startSec) || 0);
  if (t >= totalDur - 0.05) return;
  const span = Math.max(0.12, Math.min(totalDur - t, Number(durationSec) || 0.6));
  const amp = Math.max(0.05, Math.min(1.4, Number(intensity) || 0.85));
  const varPitch =
    variation === 'heavy' ? 0.82 : variation === 'light' ? 1.24 : 0.94 + ((Number(seed) || 1) % 7) * 0.03;
  const kind = String(type || 'whoosh').toLowerCase();

  if (ZZFX_VIRAL_PRESETS[kind]) {
    scheduleZzfxSound(offline, dest, kind, t, totalDur, 0.55 * amp, varPitch);
    return;
  }

  if (kind === 'punch_impact' || kind === 'kick_impact' || kind === 'strike') {
    const startHz = (kind === 'kick_impact' ? 155 : 195) * varPitch;
    const osc = offline.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(36, Math.min(totalDur, t + Math.min(0.24, span)));
    const env = offline.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.3 * amp, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, Math.min(totalDur, t + Math.min(0.32, span)));
    osc.connect(env).connect(dest);
    osc.start(t);
    osc.stop(Math.min(totalDur, t + 0.34));

    const nSrc = offline.createBufferSource();
    nSrc.buffer = noiseBuf;
    const bp = offline.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = kind === 'kick_impact' ? 680 * varPitch : 1120 * varPitch;
    const nEnv = offline.createGain();
    nEnv.gain.setValueAtTime(0.0001, t);
    nEnv.gain.linearRampToValueAtTime(0.18 * amp, t + 0.005);
    nEnv.gain.exponentialRampToValueAtTime(0.0001, Math.min(totalDur, t + 0.16));
    nSrc.connect(bp).connect(nEnv).connect(dest);
    nSrc.start(t);
    nSrc.stop(Math.min(totalDur, t + 0.18));
    return;
  }

  if (kind === 'heat_vision' || kind === 'laser' || kind === 'laser_beam') {
    const endT = Math.min(totalDur, t + Math.max(0.45, span));
    [220 * varPitch, 440 * varPitch, 1320 * varPitch].forEach((freq, i) => {
      const osc = offline.createOscillator();
      osc.type = i === 1 ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(freq * 1.15, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.92, endT);
      const lp = offline.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      const env = offline.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime((0.09 * amp) / (i + 1), t + 0.06);
      env.gain.setValueAtTime((0.08 * amp) / (i + 1), Math.max(t + 0.06, endT - 0.08));
      env.gain.exponentialRampToValueAtTime(0.0001, endT);
      osc.connect(lp).connect(env).connect(dest);
      osc.start(t);
      osc.stop(endT + 0.02);
    });
    return;
  }

  if (kind === 'machine_hum' || kind === 'drain') {
    const endT = Math.min(totalDur, t + Math.max(0.8, span));
    [58 * varPitch, 87 * varPitch].forEach((freq, idx) => {
      const osc = offline.createOscillator();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const lp = offline.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 210;
      const env = offline.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.1 * amp, Math.min(endT, t + 0.25));
      env.gain.setValueAtTime(0.09 * amp, Math.max(t + 0.25, endT - 0.25));
      env.gain.exponentialRampToValueAtTime(0.0001, endT);
      osc.connect(lp).connect(env).connect(dest);
      osc.start(t);
      osc.stop(endT + 0.02);
    });
    return;
  }

  if (kind === 'energy_charge' || kind === 'charge') {
    const endT = Math.min(totalDur, t + Math.max(0.6, span));
    const osc = offline.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160 * varPitch, t);
    osc.frequency.exponentialRampToValueAtTime(980 * varPitch, endT);
    const env = offline.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.16 * amp, Math.max(t + 0.1, endT - 0.05));
    env.gain.exponentialRampToValueAtTime(0.0001, endT + 0.04);
    osc.connect(env).connect(dest);
    osc.start(t);
    osc.stop(Math.min(totalDur, endT + 0.06));
    return;
  }

  if (kind === 'explosion' || kind === 'energy_blast' || kind === 'opening_impact') {
    scheduleImpactBoom(offline, dest, noiseBuf, t, totalDur);
    if (kind === 'explosion' || kind === 'energy_blast') {
      const endT = Math.min(totalDur, t + Math.max(0.7, span));
      const nSrc = offline.createBufferSource();
      nSrc.buffer = noiseBuf;
      const lp = offline.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, t);
      lp.frequency.exponentialRampToValueAtTime(140, endT);
      const env = offline.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.28 * amp, t + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0001, endT);
      nSrc.connect(lp).connect(env).connect(dest);
      nSrc.start(t);
      nSrc.stop(endT + 0.02);
    }
    return;
  }

  if (kind === 'car_crash' || kind === 'building_collapse' || kind === 'electrical_discharge' || kind === 'mechanical_move') {
    scheduleMetallicClash(offline, dest, noiseBuf, t, totalDur);
    if (kind === 'car_crash' || kind === 'building_collapse') scheduleImpactBoom(offline, dest, noiseBuf, t + 0.03, totalDur);
    return;
  }

  if (kind === 'earthquake_rumble') {
    scheduleImpactBoom(offline, dest, noiseBuf, t, totalDur);
    scheduleImpactBoom(offline, dest, noiseBuf, t + 0.42, totalDur);
    return;
  }

  if (kind === 'rescue_chime') {
    const osc = offline.createOscillator();
    const g = offline.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(523.25, t);
    osc.frequency.exponentialRampToValueAtTime(783.99, Math.min(totalDur, t + 0.28));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, Math.min(totalDur, t + 0.45));
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(Math.min(totalDur, t + 0.46));
    return;
  }

  if (kind === 'gunfire' || kind === 'weapon_drop') {
    scheduleImpactBoom(offline, dest, noiseBuf, t, totalDur);
    if (kind === 'weapon_drop') scheduleMetallicClash(offline, dest, noiseBuf, t + 0.08, totalDur);
    return;
  }

  if (kind === 'glass_shatter' || kind === 'glass') {
    [2400, 3600, 5100].forEach((f, idx) => {
      const start = t + idx * 0.02;
      if (start >= totalDur - 0.05) return;
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime((f + (idx * 173) % 400) * varPitch, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.14 * amp, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, Math.min(totalDur, start + 0.2));
      osc.connect(g).connect(dest);
      osc.start(start);
      osc.stop(Math.min(totalDur, start + 0.22));
    });
    return;
  }

  if (kind === 'fly_buzz') {
    const endT = Math.min(totalDur, t + Math.max(0.45, Math.min(1.0, span)));
    const osc = offline.createOscillator();
    const g = offline.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195 * varPitch, t);
    osc.frequency.linearRampToValueAtTime(220 * varPitch, t + 0.35);
    osc.frequency.linearRampToValueAtTime(185 * varPitch, endT);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.07 * amp, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, endT);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(endT + 0.02);
    return;
  }

  if (kind === 'balloon_pop') {
    const osc = offline.createOscillator();
    const g = offline.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(600, t);
    osc.frequency.exponentialRampToValueAtTime(42, Math.min(totalDur, t + 0.1));
    g.gain.setValueAtTime(0.55 * amp, t);
    g.gain.exponentialRampToValueAtTime(0.0001, Math.min(totalDur, t + 0.12));
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(Math.min(totalDur, t + 0.14));
    return;
  }

  if (kind === 'clatter') {
    scheduleMetallicClash(offline, dest, noiseBuf, t, totalDur);
    scheduleMetallicClash(offline, dest, noiseBuf, t + 0.09, totalDur);
    return;
  }

  if (kind === 'hoofbeats') {
    for (let h = 0; h < 6; h++) {
      scheduleImpactBoom(offline, dest, noiseBuf, t + h * 0.13, totalDur);
    }
    return;
  }

  if (kind === 'flight' || kind === 'flight_whoosh' || kind === 'wind' || kind === 'western_wind' || kind === 'flight_wind' || kind === 'crowd_panic' || kind === 'cinematic_transition' || kind === 'transition_sweep') {
    scheduleWhoosh(offline, dest, noiseBuf, t, totalDur);
    return;
  }

  scheduleWhoosh(offline, dest, noiseBuf, t, totalDur);
}

export async function renderMixedSceneAudio({
  duration = 12.0,
  mood = 'forest_calm',
  sceneTheme = 'forest',
  storyLayout = 'standard',
  metaphorTheme = 'auto',
  musicStyle = 'auto',
  includeMusic = true,
  includeSfx = true,
  ttsAudioBuffer = null,
  ttsSegments = null,
  voiceCues = [],
  sfxCues = [],
  resolvedSfxBuffers = null,
  musicTrackBuffer = null,
  sceneShots = [],
  speechBubbles = [],
  timelapseCounter = null,
  enabledAssetIds = [],
}) {
  if (typeof OfflineAudioContext === 'undefined') {
    return ttsAudioBuffer || null;
  }

  const dur = Math.max(4, Math.min(300, Number(duration) || 12));
  const validSegments = Array.isArray(ttsSegments)
    ? ttsSegments.filter((seg) => seg && seg.buffer && typeof seg.buffer.getChannelData === 'function')
    : [];
  const sampleRate = validSegments[0]?.buffer?.sampleRate || ttsAudioBuffer?.sampleRate || 44100;
  const totalSamples = Math.ceil(dur * sampleRate);
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  const chosenStyleId = resolveMusicStyleForAnimation({
    musicStyle,
    mood,
    sceneTheme,
    storyLayout,
    metaphorTheme,
    sceneShots,
  });
  const profile = OPEN_CC0_AUDIO_PROFILES[chosenStyleId] || OPEN_CC0_AUDIO_PROFILES.minimal_piano;
  const contextBlob = [
    mood,
    sceneTheme,
    storyLayout,
    metaphorTheme,
    ...(Array.isArray(enabledAssetIds) ? enabledAssetIds : []),
    ...(Array.isArray(sceneShots) ? sceneShots.map((s) => `${s?.action || ''} ${s?.visualCue || ''} ${s?.camera || ''}`) : []),
  ]
    .join(' ')
    .toLowerCase();

  // 1. Kokoro-82M Narration Track at 0 dB (gain = 1.0)
  const hasSingleTts = Boolean(ttsAudioBuffer && typeof ttsAudioBuffer.getChannelData === 'function');
  const hasTts = validSegments.length > 0 || hasSingleTts;
  const speechWindows = [];
  if (validSegments.length > 0) {
    for (let i = 0; i < validSegments.length; i++) {
      const seg = validSegments[i];
      const startSec = Math.max(0, Math.min(dur - 0.1, Number(seg.start) || 0));
      const nextStart = i + 1 < validSegments.length ? Number(validSegments[i + 1].start) || dur : dur;
      const offsetSec = Math.max(0, Math.min(seg.buffer.duration - 0.1, Number(seg.trimStart) || 0));
      const activeDur =
        Number.isFinite(Number(seg.trimDur)) && Number(seg.trimDur) > 0.15
          ? Math.min(seg.buffer.duration - offsetSec, Number(seg.trimDur))
          : Math.max(0.15, seg.buffer.duration - offsetSec);
      const maxPlayDur = Math.max(0.15, Math.min(activeDur, nextStart - startSec - 0.02));
      speechWindows.push({ start: startSec, end: Math.min(dur, startSec + maxPlayDur) });
      const ttsSrc = offline.createBufferSource();
      ttsSrc.buffer = seg.buffer;
      const ttsGain = offline.createGain();
      ttsGain.gain.setValueAtTime(1.0, startSec);
      if (activeDur > maxPlayDur && startSec + maxPlayDur < dur) {
        ttsGain.gain.setValueAtTime(1.0, Math.max(startSec, startSec + maxPlayDur - 0.05));
        ttsGain.gain.linearRampToValueAtTime(0.001, startSec + maxPlayDur);
      }
      ttsSrc.connect(ttsGain).connect(offline.destination);
      ttsSrc.start(startSec, offsetSec, maxPlayDur);
    }
  } else if (hasSingleTts) {
    if (Array.isArray(voiceCues) && voiceCues.length > 0) {
      for (const vc of voiceCues) {
        if (!vc) continue;
        speechWindows.push({
          start: Math.max(0, Number(vc.start || 0)),
          end: Math.min(dur, Number(vc.end || dur)),
        });
      }
    } else {
      speechWindows.push({ start: 0, end: Math.min(dur, ttsAudioBuffer.duration || dur) });
    }
    const ttsSrc = offline.createBufferSource();
    ttsSrc.buffer = ttsAudioBuffer;
    const ttsGain = offline.createGain();
    ttsGain.gain.value = 1.0;
    ttsSrc.connect(ttsGain).connect(offline.destination);
    ttsSrc.start(0);
  }

  // Schedule automatic -18 dB ducking curve (gain = 0.1259 under speech, 0.28 in gaps)
  const applyMusicDuckingEnvelope = (gainNode) => {
    const DUCK_GAIN = 0.1259; // -18 dB under speech
    const OPEN_GAIN = hasTts ? 0.22 : 0.28;
    gainNode.gain.setValueAtTime(hasTts ? DUCK_GAIN : OPEN_GAIN, 0);
    if (!hasTts || speechWindows.length === 0) return;
    gainNode.gain.setValueAtTime(OPEN_GAIN, 0);
    for (const w of speechWindows) {
      const s = Math.max(0.02, w.start - 0.06);
      const e = Math.min(dur - 0.05, w.end + 0.08);
      gainNode.gain.linearRampToValueAtTime(DUCK_GAIN, s);
      gainNode.gain.setValueAtTime(DUCK_GAIN, Math.max(s, e - 0.04));
      gainNode.gain.linearRampToValueAtTime(OPEN_GAIN, Math.min(dur, e + 0.18));
    }
  };

  // 2. YouTube Audio Library Local Track OR Built-in Procedural CC0 Music (-18 dB ducked under speech)
  if (includeMusic) {
    const customMusicTrack =
      !musicTrackBuffer && (!musicStyle || musicStyle === 'auto') ? selectBestCustomAudioTrack('music', contextBlob) : null;
    const customMusicBuf =
      musicTrackBuffer || (customMusicTrack ? await decodeDataUrlAudio(offline, customMusicTrack.dataUrl) : null);
    if (customMusicBuf) {
      const mSrc = offline.createBufferSource();
      mSrc.buffer = customMusicBuf;
      mSrc.loop = customMusicBuf.duration < dur;
      const mGain = offline.createGain();
      applyMusicDuckingEnvelope(mGain);
      mGain.gain.setValueAtTime(hasTts ? 0.1259 : 0.26, Math.max(0.5, dur - 0.45));
      mGain.gain.exponentialRampToValueAtTime(0.0001, dur);
      mSrc.connect(mGain).connect(offline.destination);
      mSrc.start(0);
      mSrc.stop(dur);
    } else {
      const prog = profile.chords;
    const barDur = profile.tempoSec;
    const musicGain = offline.createGain();
    applyMusicDuckingEnvelope(musicGain);
    musicGain.connect(offline.destination);

    for (let barStart = 0, barIdx = 0; barStart < dur - 0.25; barStart += barDur, barIdx++) {
      const chord = prog[barIdx % prog.length];
      const barEnd = Math.min(dur, barStart + barDur + 0.15);

      chord.slice(0, 3).forEach((freq, vIdx) => {
        const osc = offline.createOscillator();
        osc.type =
          chosenStyleId === 'dark_pulse' && vIdx === 0
            ? 'triangle'
            : chosenStyleId === 'epic_drive' && vIdx === 0
            ? 'sawtooth'
            : 'sine';
        osc.frequency.setValueAtTime(vIdx === 0 ? freq * 0.5 : freq, barStart);

        const lp = offline.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value =
          chosenStyleId === 'dark_pulse' ? 480 : chosenStyleId === 'lofi_warm' ? 760 : 1250;

        const padEnv = offline.createGain();
        padEnv.gain.setValueAtTime(0.0001, barStart);
        padEnv.gain.linearRampToValueAtTime(0.14, Math.min(barEnd, barStart + 0.35));
        padEnv.gain.setValueAtTime(0.11, Math.max(barStart + 0.35, barEnd - 0.35));
        padEnv.gain.exponentialRampToValueAtTime(0.0001, barEnd);

        osc.connect(lp).connect(padEnv).connect(musicGain);
        osc.start(barStart);
        osc.stop(barEnd);
      });

      const stepDur = barDur / 4;
      for (let n = 0; n < 4; n++) {
        const nt = barStart + n * stepDur;
        if (nt >= dur - 0.2) break;
        const pluck = offline.createOscillator();
        pluck.type =
          chosenStyleId === 'epic_drive'
            ? 'triangle'
            : chosenStyleId === 'cosmic_pad'
            ? 'sine'
            : 'triangle';
        const noteFreq = chord[(n + barIdx) % chord.length] * (n === 3 ? 2 : 1);
        pluck.frequency.setValueAtTime(noteFreq, nt);

        const pEnv = offline.createGain();
        pEnv.gain.setValueAtTime(0.0001, nt);
        pEnv.gain.linearRampToValueAtTime(chosenStyleId === 'minimal_piano' ? 0.11 : 0.08, nt + 0.015);
        pEnv.gain.exponentialRampToValueAtTime(0.0001, Math.min(dur, nt + (chosenStyleId === 'minimal_piano' ? 0.95 : 0.65)));

        pluck.connect(pEnv).connect(musicGain);
        pluck.start(nt);
        pluck.stop(Math.min(dur, nt + 1.0));

        // Add subtle percussive kick on beat 0/2 for epic_drive & dark_pulse
        if ((chosenStyleId === 'epic_drive' || chosenStyleId === 'dark_pulse') && (n === 0 || n === 2)) {
          scheduleSoftFootstep(offline, musicGain, nt, dur, chosenStyleId === 'epic_drive' ? 118 : 82);
        }
      }
    }
    }
  }

  // 3. Layered Animation-Matched Foley & Sound Effects
  if (includeSfx) {
    const noiseBuf = createSeededNoiseBuffer(offline, Math.ceil(sampleRate * 0.6));
    const sfxMaster = offline.createGain();
    sfxMaster.gain.value = hasTts ? 0.52 : 0.78;
    sfxMaster.connect(offline.destination);

    // Speech bubble pop cues
    if (Array.isArray(speechBubbles)) {
      for (const b of speechBubbles) {
        scheduleBubblePop(offline, sfxMaster, Math.max(0.04, Number(b.start || 0)), dur);
      }
    }

    // Metaphor-specific ambient foley patterns
    if (storyLayout === 'incline_climb') {
      if (metaphorTheme === 'stairs') {
        for (let st = 0.25; st < dur - 0.2; st += 0.65) {
          scheduleSoftFootstep(offline, sfxMaster, st, dur, 118);
        }
      } else {
        for (let st = 0.2; st < dur * 0.85; st += 1.1) {
          scheduleStoneGrind(offline, sfxMaster, noiseBuf, st, dur);
        }
      }
    } else if (storyLayout === 'cutaway_roots' || timelapseCounter?.enabled) {
      for (let ct = 0.5; ct < dur * 0.82; ct += 0.55) {
        scheduleClockTick(offline, sfxMaster, ct, dur);
      }
    } else if (storyLayout === 'standard') {
      for (let st = 0.35; st < Math.min(dur * 0.25, 3.6); st += 0.48) {
        scheduleSoftFootstep(offline, sfxMaster, st, dur);
      }
    }

    const shots = Array.isArray(sceneShots) && sceneShots.length > 0 ? sceneShots : [];
    const sfxBufMap = resolvedSfxBuffers instanceof Map ? resolvedSfxBuffers : null;

    // 3a. Commercial-Safe Cached CC0 WAV Foley Cues (-3 dBFS WAV assets/sfx/*.wav)
    if (Array.isArray(sfxCues) && sfxCues.length > 0) {
      for (const cue of sfxCues) {
        if (!cue || !cue.tag) continue;
        const cueT = Math.max(0, Math.min(dur - 0.08, Number(cue.time) || 0));
        const wavBuf = sfxBufMap ? sfxBufMap.get(cue.tag) : null;
        if (wavBuf && typeof wavBuf.getChannelData === 'function') {
          const src = offline.createBufferSource();
          src.buffer = wavBuf;
          const cg = offline.createGain();
          cg.gain.value = Math.max(0.08, Math.min(0.95, Number(cue.volume ?? 0.75)));
          src.connect(cg).connect(sfxMaster);
          src.start(cueT, 0, Math.min(wavBuf.duration, Math.max(0.08, dur - cueT)));
        } else {
          scheduleZzfxSound(
            offline,
            sfxMaster,
            cue.tag === 'pop' ? 'viral_pop' : cue.tag === 'gunshot' || cue.tag === 'explosion' ? 'explosion' : 'viral_whoosh',
            cueT,
            dur,
            cue.volume ?? 0.6,
            1.0
          );
        }
      }
    }

    // Auto-select environmental ambient foley from active scene assets & mood
    if (/\b(fx_rain|rain|storm|downpour)\b/.test(contextBlob)) {
      scheduleRainBed(offline, sfxMaster, dur);
    }
    if (/\b(horse|trot|gallop|ride|steed)\b/.test(contextBlob)) {
      for (let ht = 0.3; ht < dur - 0.4; ht += 0.42) {
        scheduleSoftFootstep(offline, sfxMaster, ht, dur, 138);
      }
    }
    const customSfxTrack = selectBestCustomAudioTrack('sfx', contextBlob);
    const customSfxBuf = customSfxTrack ? await decodeDataUrlAudio(offline, customSfxTrack.dataUrl) : null;

    if (shots.length > 0) {
      // Viral 0s hook bass-drop punch so Shorts grab attention on frame 1
      scheduleZzfxSound(offline, sfxMaster, 'viral_bass_drop', 0.04, dur, hasTts ? 0.36 : 0.55, 1.0);
      for (let shotIdx = 0; shotIdx < shots.length; shotIdx++) {
        const shot = shots[shotIdx];
        const st = Math.max(0.05, Number(shot.start || 0));
        const span = Math.max(0.5, Number(shot.end || st + 3) - st);
        const shotText = `${shot.action || ''} ${shot.visualCue || ''} ${shot.camera || ''}`.toLowerCase();
        if (shot.speechBubble) {
          scheduleZzfxSound(offline, sfxMaster, 'viral_pop', st + 0.08, dur, 0.42, 1.04 + (shotIdx % 3) * 0.05);
        }
        if (shot.transitionIn?.type && shot.transitionIn.type !== 'cut') {
          scheduleConfiguredSfx(
            offline,
            sfxMaster,
            noiseBuf,
            { type: shot.transitionIn.type === 'impact' ? 'explosion' : 'viral_whoosh', startSec: st, durationSec: 0.35, intensity: 0.6 },
            dur
          );
        } else if (shotIdx > 0 && (!Array.isArray(shot.sfxEvents) || shot.sfxEvents.length === 0)) {
          scheduleZzfxSound(offline, sfxMaster, 'viral_whoosh', st, dur, 0.28, 0.96 + (shotIdx % 3) * 0.06);
        }
        if (shotIdx === shots.length - 1 && span >= 1.2) {
          scheduleZzfxSound(offline, sfxMaster, 'viral_riser', Math.max(0.1, st - 0.38), dur, 0.3, 1.0);
          scheduleZzfxSound(offline, sfxMaster, 'viral_ding', st + 0.14, dur, 0.42, 1.0);
        }
        // Structured event-triggered SFX synchronized to exact percentages inside this scene
        if (Array.isArray(shot.sfxEvents) && shot.sfxEvents.length > 0) {
          shot.sfxEvents.forEach((ev, evIdx) => {
            const p0 = Number.isFinite(Number(ev.tPct))
              ? Number(ev.tPct)
              : Number.isFinite(Number(ev.startPct))
              ? Number(ev.startPct)
              : 0.1;
            const p1 = Number.isFinite(Number(ev.endPct)) ? Number(ev.endPct) : Math.min(1, p0 + 0.25);
            const evStart = st + Math.max(0, Math.min(1, p0)) * span;
            const evDur = Math.max(0.25, (p1 - p0) * span);
            scheduleConfiguredSfx(
              offline,
              sfxMaster,
              noiseBuf,
              {
                type: ev.type,
                startSec: evStart,
                durationSec: evDur,
                intensity: ev.intensity ?? 0.85,
                variation: ev.variation || (evIdx % 2 === 0 ? 'medium' : 'heavy'),
                seed: Number(shot.scene || 1) * 17 + evIdx,
              },
              dur
            );
          });
        }
        if (/\b(sword|blade|clash|slash|strike|axe|weapon)\b/.test(shotText)) {
          scheduleMetallicClash(offline, sfxMaster, noiseBuf, st + Math.min(0.28, span * 0.2), dur);
        } else if (shot.camera === 'action_tracking' || shot.heroPose === 'shoot_hoop') {
          scheduleWhoosh(offline, sfxMaster, noiseBuf, st + span * 0.5, dur);
        } else if (shot.camera === 'impact_closeup') {
          scheduleImpactBoom(offline, sfxMaster, noiseBuf, st + Math.min(0.25, span * 0.14), dur);
          if (customSfxBuf && st + 0.2 < dur) {
            const sSrc = offline.createBufferSource();
            sSrc.buffer = customSfxBuf;
            sSrc.connect(sfxMaster);
            sSrc.start(st + 0.12, 0, Math.min(customSfxBuf.duration, Math.max(0.2, dur - st - 0.12)));
          }
        } else if (shot.camera === 'victory_wide') {
          const chord = profile.chords[0];
          chord.slice(0, 3).forEach((f, idx) => {
            const ct = st + idx * 0.12;
            if (ct >= dur - 0.15) return;
            const osc = offline.createOscillator();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(f * 2, ct);
            const env = offline.createGain();
            env.gain.setValueAtTime(0.0001, ct);
            env.gain.linearRampToValueAtTime(0.09, ct + 0.03);
            env.gain.exponentialRampToValueAtTime(0.0001, Math.min(dur, ct + 0.95));
            osc.connect(env).connect(sfxMaster);
            osc.start(ct);
            osc.stop(Math.min(dur, ct + 1.0));
          });
        } else if (shot.camera === 'opponent_closeup') {
          scheduleWhoosh(offline, sfxMaster, noiseBuf, st + 0.15, dur);
        }
      }
    } else {
      scheduleWhoosh(offline, sfxMaster, noiseBuf, dur * 0.5, dur);
      scheduleImpactBoom(offline, sfxMaster, noiseBuf, dur * 0.68, dur);
    }
  }

  return await offline.startRendering();
}
