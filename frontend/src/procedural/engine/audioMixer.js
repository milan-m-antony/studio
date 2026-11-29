/**
 * Browser-native royalty-free Procedural Music + Story SFX + Voiceover Audio Mixer.
 * Uses OfflineAudioContext so generated background music and timed chimes mix cleanly
 * with optional Edge-TTS voiceover for both live Stage playback and .MP4 muxing.
 */

const MOOD_CHORDS = {
  forest_calm: [220, 277.18, 329.63, 440], // A major / warm forest pad
  horror: [146.83, 155.56, 207.65, 293.66], // D minor / tritone tension
  fantasy: [261.63, 329.63, 392.0, 493.88], // Cmaj7 mystic shimmer
};

export async function renderMixedSceneAudio({
  duration = 12.0,
  mood = 'forest_calm',
  includeMusic = true,
  includeSfx = true,
  ttsAudioBuffer = null,
}) {
  if (typeof OfflineAudioContext === 'undefined') {
    return ttsAudioBuffer || null;
  }

  const dur = Math.max(4, Math.min(180, Number(duration) || 12));
  const sampleRate = ttsAudioBuffer?.sampleRate || 44100;
  const totalSamples = Math.ceil(dur * sampleRate);
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  // 1. Optional Edge-TTS Narration Track (ducking music slightly when active)
  const hasTts = Boolean(ttsAudioBuffer && typeof ttsAudioBuffer.getChannelData === 'function');
  if (hasTts) {
    const ttsSrc = offline.createBufferSource();
    ttsSrc.buffer = ttsAudioBuffer;
    const ttsGain = offline.createGain();
    ttsGain.gain.value = 0.95;
    ttsSrc.connect(ttsGain).connect(offline.destination);
    ttsSrc.start(0);
  }

  // 2. Royalty-Free Procedural Ambient Music Track
  if (includeMusic) {
    const notes = MOOD_CHORDS[mood] || MOOD_CHORDS.forest_calm;
    const musicGain = offline.createGain();
    musicGain.gain.value = hasTts ? 0.14 : 0.24;
    musicGain.connect(offline.destination);

    // Warm sustaining ambient pad
    notes.slice(0, 3).forEach((freq, idx) => {
      const osc = offline.createOscillator();
      osc.type = mood === 'horror' ? 'sawtooth' : 'sine';
      osc.frequency.value = freq * (idx === 0 ? 0.5 : 1);

      const filter = offline.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = mood === 'horror' ? 420 : 950;

      const padEnv = offline.createGain();
      padEnv.gain.setValueAtTime(0.001, 0);
      padEnv.gain.linearRampToValueAtTime(0.18, Math.min(1.5, dur * 0.2));
      padEnv.gain.setValueAtTime(0.18, Math.max(0.5, dur - 1.5));
      padEnv.gain.linearRampToValueAtTime(0.001, dur);

      osc.connect(filter).connect(padEnv).connect(musicGain);
      osc.start(0);
      osc.stop(dur);
    });

    // Gentle rhythmic arpeggio chimes across the timeline
    const stepSec = mood === 'horror' ? 2.4 : 1.5;
    for (let t = 0.4, step = 0; t < dur - 0.6; t += stepSec, step++) {
      const osc = offline.createOscillator();
      osc.type = mood === 'fantasy' ? 'triangle' : 'sine';
      osc.frequency.value = notes[step % notes.length] * (step % 4 === 3 ? 2 : 1);

      const env = offline.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.11, t + 0.04);
      env.gain.exponentialRampToValueAtTime(0.0001, Math.min(dur, t + 1.1));

      osc.connect(env).connect(musicGain);
      osc.start(t);
      osc.stop(Math.min(dur, t + 1.15));
    }
  }

  // 3. Story Beat Chime Accents
  if (includeSfx) {
    const sfxTimes = [dur * 0.32, dur * 0.52, dur * 0.84];
    sfxTimes.forEach((t, idx) => {
      if (t >= dur - 0.2) return;
      const osc = offline.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 2 ? 660 : 520, t);
      osc.frequency.exponentialRampToValueAtTime(idx === 2 ? 880 : 620, Math.min(dur, t + 0.22));

      const env = offline.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.12, t + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, Math.min(dur, t + 0.38));

      osc.connect(env).connect(offline.destination);
      osc.start(t);
      osc.stop(Math.min(dur, t + 0.4));
    });
  }

  return await offline.startRendering();
}
