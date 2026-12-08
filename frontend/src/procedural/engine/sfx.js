import { getMoodPreset } from '../state/moods.js';

/**
 * Hardened Web Audio API sound effects controller for the procedural Studio.
 */
export class ProceduralSfxEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastStepIndex = -1;
    this.lastFiredShotIdx = -1;
    this.lastBubbleIdx = -1;
    this.lastTickIdx = -1;
    this.alertTriggered = false;
    this.liftTriggered = false;
    this.lastAudioTime = -1;
    this.lastWallStepMs = 0;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  isMuted() {
    return this.muted;
  }

  unlock() {
    if (typeof window === 'undefined') return false;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx.state === 'running';
  }

  resetAtTime(seconds = 0) {
    const t = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    this.lastStepIndex = -1;
    this.lastFiredShotIdx = -1;
    this.lastBubbleIdx = -1;
    this.lastTickIdx = -1;
    this.alertTriggered = t >= 3.8;
    this.liftTriggered = t >= 7.8;
    this.lastAudioTime = t;
  }

  _canEmit(allowAudio) {
    return Boolean(allowAudio && !this.muted && this.ctx && this.ctx.state === 'running');
  }

  playStep(isHorse, mood) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const nowWall = performance.now();
    if (nowWall - this.lastWallStepMs < 95) return;
    this.lastWallStepMs = nowWall;

    const palette = getMoodPreset(mood);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isHorse ? 440 : 280, now);

    if (isHorse) {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(palette.audio.horsePitch, now);
      osc.frequency.exponentialRampToValueAtTime(46, now + 0.075);
      gain.gain.setValueAtTime(0.095, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(palette.audio.footPitch, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.06);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.07);
    }

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  playDiscoveryAlert(mood) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const palette = getMoodPreset(mood);
    const now = this.ctx.currentTime;

    palette.audio.alertNotes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = palette.audio.alertWave;
      const t0 = now + i * 0.09;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0008, t0);
      gain.gain.linearRampToValueAtTime(0.085, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.24);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.26);
    });
  }

  playLiftChime(mood) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const palette = getMoodPreset(mood);
    const now = this.ctx.currentTime;

    palette.audio.chimeChord.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = palette.audio.chimeWave;
      const t0 = now + idx * 0.105;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0008, t0);
      gain.gain.linearRampToValueAtTime(0.08, t0 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.85);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.9);
    });
  }

  playToolShot(mood) {
    if (!this.unlock() || this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = mood === 'fantasy' ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(mood === 'fantasy' ? 540 : 180, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.18);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  /** Tactile mechanical ratchet tick for Option Wheel spinning */
  playWheelTick() {
    if (this.muted) return;
    if (!this.unlock() || !this.ctx || this.ctx.state !== 'running') return;
    const nowWall = performance.now();
    if (nowWall - this.lastWallStepMs < 24) return;
    this.lastWallStepMs = nowWall;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1150, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.022);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.026);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  /** Crisp confirm chime when toggling an Option Wheel item on/off */
  playWheelToggle(enabled) {
    if (this.muted) return;
    if (!this.unlock() || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(enabled ? 640 : 440, now);
    osc.frequency.exponentialRampToValueAtTime(enabled ? 880 : 300, now + 0.075);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  _withUnlockedCtx(cb) {
    if (this.muted || typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'running') {
      cb(this.ctx);
    } else if (this.ctx.state === 'suspended') {
      this.ctx
        .resume()
        .then(() => {
          if (this.ctx && this.ctx.state === 'running' && !this.muted) cb(this.ctx);
        })
        .catch(() => {});
    }
  }

  /** Pleasant rising bell chime when AI generation, Forge, Story, or Sandbox edit finishes */
  playAiComplete(isError = false) {
    this._withUnlockedCtx((audioCtx) => {
      const now = audioCtx.currentTime;
      const notes = isError ? [260, 185] : [587.33, 880];
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = isError ? 'triangle' : 'sine';
        const t0 = now + idx * (isError ? 0.11 : 0.095);
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0008, t0);
        gain.gain.linearRampToValueAtTime(isError ? 0.07 : 0.085, t0 + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0008, t0 + (isError ? 0.18 : 0.34));
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + (isError ? 0.2 : 0.36));
      });
    });
  }

  /** Crisp subtle scan confirmation when Pass 1 Vision detects category, parts & actions */
  playPassDetect() {
    this._withUnlockedCtx((audioCtx) => {
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.09);
      gain.gain.setValueAtTime(0.0008, now);
      gain.gain.linearRampToValueAtTime(0.06, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    });
  }

  /** Harmonic confirmation triad when saving an asset to Library / Stage */
  playSaveChime() {
    this._withUnlockedCtx((audioCtx) => {
      const now = audioCtx.currentTime;
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        const t0 = now + idx * 0.065;
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0008, t0);
        gain.gain.linearRampToValueAtTime(0.065, t0 + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.24);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.26);
      });
    });
  }

  /** Soft tactile click when triggering action preview pills (Idle, Walk, Jump, Chew, etc.) */
  playActionTick() {
    this._withUnlockedCtx((audioCtx) => {
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(860, now);
      osc.frequency.exponentialRampToValueAtTime(510, now + 0.025);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.035);
    });
  }

  /** Subtle pop/shutter chime when attaching an image for Vision analysis */
  playUploadSnap() {
    this._withUnlockedCtx((audioCtx) => {
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(840, now + 0.055);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    });
  }

  playWhoosh() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.28);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.2;
    bp.frequency.setValueAtTime(320, now);
    bp.frequency.exponentialRampToValueAtTime(1600, now + 0.14);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.26);
    src.connect(bp).connect(gain).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.28);
  }

  playImpactBoom() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.28);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  playBubblePop() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.06);
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playTimelapseTick() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.024);
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.036);
  }

  playOwlHoot() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    for (const [offset, dur, f0, f1] of [[0, 0.18, 490, 440], [0.28, 0.36, 470, 390]]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t0 = now + offset;
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      gain.gain.setValueAtTime(0.0008, t0);
      gain.gain.linearRampToValueAtTime(0.045, t0 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }
  }

  syncPlayback(seconds, state, allowAudio) {
    if (!this._canEmit(allowAudio)) {
      this.lastAudioTime = seconds;
      return;
    }
    if (
      this.lastAudioTime < 0 ||
      seconds < this.lastAudioTime - 0.15 ||
      seconds - this.lastAudioTime > 0.55
    ) {
      this.resetAtTime(seconds);
      return;
    }

    // Speech bubble pop cues in metaphor / comic scenes
    const bubbles = Array.isArray(state.speechBubbles) ? state.speechBubbles : [];
    if (bubbles.length > 0) {
      const bIdx = bubbles.findIndex((b) => seconds >= b.start && seconds <= b.end);
      if (bIdx !== -1 && bIdx !== this.lastBubbleIdx) {
        this.lastBubbleIdx = bIdx;
        this.playBubblePop();
      }
    }

    // Time-lapse counter / incline climb ticking cues
    if (state.timelapseCounter?.enabled || state.storyLayout === 'cutaway_roots') {
      const tickIdx = Math.floor(seconds * 1.8);
      if (tickIdx !== this.lastTickIdx) {
        this.lastTickIdx = tickIdx;
        this.playTimelapseTick();
      }
    } else if (state.storyLayout === 'incline_climb') {
      const stepRate = state.metaphorTheme === 'stairs' ? 1.55 : 0.95;
      const stepIdx = Math.floor(seconds * stepRate);
      if (stepIdx !== this.lastStepIndex) {
        this.lastStepIndex = stepIdx;
        this.playStep(false, state.mood);
      }
    }

    const shots = Array.isArray(state.sceneShots) ? state.sceneShots : [];
    if (shots.length >= 2) {
      const idx = shots.findIndex((s) => seconds >= s.start && seconds <= s.end);
      const activeShot = idx !== -1 ? shots[idx] : null;
      if (idx !== -1 && idx !== this.lastFiredShotIdx) {
        this.lastFiredShotIdx = idx;
        if (activeShot.speechBubble) {
          this.playBubblePop();
        }
        const cam = activeShot.camera;
        if (cam === 'action_tracking' || cam === 'opponent_closeup' || activeShot.heroPose === 'shoot_hoop') {
          this.playWhoosh();
        } else if (cam === 'impact_closeup') {
          this.playImpactBoom();
        } else if (cam === 'victory_wide') {
          this.playLiftChime(state.mood);
        } else if ((state.mood === 'horror' || state.mood === 'rainy_streetlamp') && (cam === 'wide_establishing' || cam === 'wide_isolation')) {
          this.playOwlHoot();
        }
      }
      if (activeShot) {
        const sTxt = `${activeShot.action || ''} ${activeShot.visualCue || ''}`.toLowerCase();
        const isRide = Boolean(state.hasHorse) || /\b(ride|riding|gallop|donkey|horse|trot)\b/.test(sTxt);
        const isMove = isRide || activeShot.camera === 'wide_establishing' || activeShot.camera === 'action_tracking' || /\b(walk|run|sprint|chase|march|advance)\b/.test(sTxt);
        if (isMove) {
          const stepRate = isRide ? 5.0 : /\b(run|sprint|chase)\b/.test(sTxt) ? 4.4 : 3.0;
          const stepIndex = Math.floor(seconds * stepRate);
          if (stepIndex !== this.lastStepIndex) {
            this.lastStepIndex = stepIndex;
            this.playStep(isRide, state.mood);
          }
        }
      }
      this.lastAudioTime = seconds;
      return;
    }

    const prevT = this.lastAudioTime;
    const isHorse = Boolean(state.hasHorse);
    const moveEnd = isHorse ? 4.7 : 5.9;

    if (seconds < moveEnd) {
      const stepRate = isHorse ? 5.0 : 3.1;
      const stepIndex = Math.floor(seconds * stepRate);
      if (stepIndex !== this.lastStepIndex) {
        this.lastStepIndex = stepIndex;
        this.playStep(isHorse, state.mood);
      }
    }
    if (prevT < 3.8 && seconds >= 3.8 && !this.alertTriggered) {
      this.alertTriggered = true;
      this.playDiscoveryAlert(state.mood);
    }
    if (prevT < 7.8 && seconds >= 7.8 && !this.liftTriggered) {
      this.liftTriggered = true;
      this.playLiftChime(state.mood);
    }
    this.lastAudioTime = seconds;
  }
}
