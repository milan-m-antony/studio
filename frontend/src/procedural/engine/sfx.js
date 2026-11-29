import { getMoodPreset } from '../state/moods.js';

/**
 * Hardened Web Audio API sound effects controller for the procedural Studio.
 */
export class ProceduralSfxEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastStepIndex = -1;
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

  syncPlayback(seconds, state, allowAudio) {
    if (!this._canEmit(allowAudio)) {
      this.lastAudioTime = seconds;
      return;
    }
    if (this.lastAudioTime < 0 || seconds < this.lastAudioTime - 0.15) {
      this.resetAtTime(seconds);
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
