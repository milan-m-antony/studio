/**
 * Commercial-Safe Automatic CC0 Foley & Music Resolver (`sfxResolver.js`).
 * Reads `sfxCues[]`, `sceneShots[].sfxEvents`, and `musicMood` from any storyboard,
 * resolves 100% CC0 / Public-Domain sounds via Studio's backend pipeline (`assets/sfx/`
 * bootstrapped from Kenney.nl CC0 packs + strict Wikimedia Commons CC0/PD API + FFmpeg
 * -3 dBFS / 48 kHz WAV normalization), and decodes WAV buffers cleanly for the mixer.
 */

const API_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE) || '';

export const STANDARD_SFX_TAGS = [
  'gunshot',
  'footsteps_dirt',
  'glass_shatter',
  'horse_gallop',
  'whoosh',
  'pop',
  'thunder',
  'fire_roar',
  'crowd_laugh',
  'wood_clatter',
  'impact_hit',
  'bell_ding',
  'explosion',
  'coin_clink',
];

const SFX_TAG_ALIASES = {
  fire: 'fire_roar',
  flame: 'fire_roar',
  campfire: 'fire_roar',
  explosion: 'explosion',
  boom: 'explosion',
  blast: 'explosion',
  gun: 'gunshot',
  revolver: 'gunshot',
  shot: 'gunshot',
  pistol: 'gunshot',
  rifle: 'gunshot',
  footstep: 'footsteps_dirt',
  footsteps: 'footsteps_dirt',
  walk: 'footsteps_dirt',
  run: 'footsteps_dirt',
  glass: 'glass_shatter',
  bottle: 'glass_shatter',
  shatter: 'glass_shatter',
  horse: 'horse_gallop',
  hoofbeats: 'horse_gallop',
  gallop: 'horse_gallop',
  whoosh: 'whoosh',
  viral_whoosh: 'whoosh',
  whip: 'whoosh',
  pop: 'pop',
  viral_pop: 'pop',
  bubble: 'pop',
  thunder: 'thunder',
  storm: 'thunder',
  lightning: 'thunder',
  laugh: 'crowd_laugh',
  crowd: 'crowd_laugh',
  cheer: 'crowd_laugh',
  wood: 'wood_clatter',
  door: 'wood_clatter',
  wagon: 'wood_clatter',
  hit: 'impact_hit',
  punch: 'impact_hit',
  kick: 'impact_hit',
  impact: 'impact_hit',
  viral_bass_drop: 'impact_hit',
  ding: 'bell_ding',
  viral_ding: 'bell_ding',
  bell: 'bell_ding',
  coin_clink: 'coin_clink',
  coin: 'coin_clink',
  gold: 'coin_clink',
  thud: 'impact_hit',
  clang: 'wood_clatter',
  manhole_clang: 'impact_hit',
  truck_rumble: 'thunder',
  car_horn: 'bell_ding',
  elevator_ding: 'bell_ding',
  gavel: 'wood_clatter',
};

/**
 * Normalizes any raw SFX tag or visual action word into one of our canonical CC0 tags.
 * @param {string} rawTag
 * @returns {string}
 */
export function normalizeSfxTag(rawTag) {
  const cleaned = String(rawTag || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return 'whoosh';
  if (STANDARD_SFX_TAGS.includes(cleaned)) return cleaned;
  if (SFX_TAG_ALIASES[cleaned]) return SFX_TAG_ALIASES[cleaned];
  for (const [k, target] of Object.entries(SFX_TAG_ALIASES)) {
    if (cleaned.includes(k)) return target;
  }
  return cleaned;
}

/**
 * Extracts flat timestamped CC0 SFX cues from top-level `sfxCues[]` + `sceneShots[]`.
 * @param {Record<string, any>} storyboard
 * @returns {Array<{ tag: string, time: number, volume: number, sourceText?: string }>}
 */
export function extractStoryboardSfxCues(storyboard) {
  const cues = [];
  if (Array.isArray(storyboard?.sfxCues)) {
    for (const c of storyboard.sfxCues) {
      if (!c) continue;
      const tag = normalizeSfxTag(c.tag || c.type || c.id || '');
      const time = Math.max(0, Number(c.time ?? c.start ?? 0) || 0);
      const volume = Math.max(0.08, Math.min(1.0, Number(c.volume ?? c.intensity ?? 0.8) || 0.8));
      cues.push({ tag, time, volume });
    }
  }

  const shots = Array.isArray(storyboard?.sceneShots) ? storyboard.sceneShots : [];
  for (let i = 0; i < shots.length; i++) {
    const sh = shots[i];
    if (!sh) continue;
    const st = Math.max(0, Number(sh.start || 0));
    const span = Math.max(0.4, Number(sh.end || st + 3) - st);
    const txt = `${sh.action || ''} ${sh.visualCue || ''} ${sh.camera || ''}`.toLowerCase();

    if (Array.isArray(sh.sfxEvents) && sh.sfxEvents.length > 0) {
      for (const ev of sh.sfxEvents) {
        const p0 = Number.isFinite(Number(ev?.tPct))
          ? Number(ev.tPct)
          : Number.isFinite(Number(ev?.startPct))
          ? Number(ev.startPct)
          : 0.12;
        cues.push({
          tag: normalizeSfxTag(ev?.type || ev?.assetId || 'whoosh'),
          time: Number((st + Math.max(0, Math.min(1, p0)) * span).toFixed(3)),
          volume: Math.max(0.1, Math.min(1.0, Number(ev?.volume ?? ev?.intensity ?? 0.82) || 0.82)),
        });
      }
      continue;
    }

    // Derive deterministic Foley automatically from shot visual cues when explicit events weren't written
    if (sh.transitionIn?.type === 'whip' || i > 0) {
      cues.push({ tag: 'whoosh', time: Number(st.toFixed(3)), volume: 0.48 });
    }
    if (/\b(shoot|gun|revolver|shot|firearm|holster|bang|muzzle)\b/.test(txt)) {
      cues.push({ tag: 'gunshot', time: Number((st + span * 0.32).toFixed(3)), volume: 0.92 });
    }
    if (/\b(bottles?|glass|shatter|smash)\b/.test(txt)) {
      cues.push({ tag: 'glass_shatter', time: Number((st + span * 0.45).toFixed(3)), volume: 0.84 });
    }
    if (/\b(gallop|horse|hoof|mustang)\b/.test(txt)) {
      cues.push({ tag: 'horse_gallop', time: Number((st + 0.1).toFixed(3)), volume: 0.72 });
    }
    if (/\b(laugh|chuckle|mock|barber|crowd)\b/.test(txt)) {
      cues.push({ tag: 'crowd_laugh', time: Number((st + span * 0.28).toFixed(3)), volume: 0.65 });
    }
    if (/\b(thunder|storm|lightning)\b/.test(txt)) {
      cues.push({ tag: 'thunder', time: Number((st + 0.15).toFixed(3)), volume: 0.76 });
    }
    if (/\b(fire|flame|campfire|burn|blast)\b/.test(txt)) {
      cues.push({ tag: 'fire_roar', time: Number((st + 0.2).toFixed(3)), volume: 0.7 });
    }
    if (/\b(boardwalk|wood|wagon|fence|crate|knock|drop)\b/.test(txt)) {
      cues.push({ tag: 'wood_clatter', time: Number((st + span * 0.42).toFixed(3)), volume: 0.74 });
    }
    if (/\b(walk|footstep|step|march|boot)\b/.test(txt)) {
      cues.push({ tag: 'footsteps_dirt', time: Number((st + 0.15).toFixed(3)), volume: 0.56 });
    }
    if (sh.camera === 'blueprint_xray' || sh.speechBubble) {
      cues.push({ tag: 'pop', time: Number((st + 0.08).toFixed(3)), volume: 0.62 });
    }
    if (sh.camera === 'blueprint_xray' || /\b(reveal|twist|reason|aha|genius|trick)\b/.test(txt)) {
      cues.push({ tag: 'viral_ding', time: Number((st + 0.14).toFixed(3)), volume: 0.58 });
    }
    if (Array.isArray(sh.inWorldAnnotations) && sh.inWorldAnnotations.length > 0) {
      sh.inWorldAnnotations.slice(0, 3).forEach((_, annIdx) => {
        cues.push({
          tag: 'pop',
          time: Number((st + span * Math.min(0.85, 0.14 + annIdx * 0.28)).toFixed(3)),
          volume: 0.52,
        });
      });
    }
    if (sh.camera === 'impact_closeup' || /\b(punch|kick|strike|hit|crash|explode)\b/.test(txt)) {
      cues.push({ tag: 'impact_hit', time: Number((st + span * 0.25).toFixed(3)), volume: 0.88 });
    }
  }

  // Deduplicate identical tag+time pairs within 0.08s
  const deduped = [];
  for (const cue of cues.sort((a, b) => a.time - b.time)) {
    const dup = deduped.find((d) => d.tag === cue.tag && Math.abs(d.time - cue.time) < 0.08);
    if (!dup) deduped.push(cue);
  }
  return deduped;
}

/**
 * Resolves commercial-safe CC0 SFX WAV buffers from backend assets/sfx/ + optional YouTube Audio Library music.
 * Safe in Node tests (returns `{ cues, resolvedBuffers: {}, musicTrackBuffer: null, musicMood }`).
 * @param {Record<string, any>} storyboard
 * @param {{ audioContext?: BaseAudioContext | null, musicMood?: string }} [options]
 */
export async function resolveStoryboardSfx(storyboard, options = {}) {
  const cues = extractStoryboardSfxCues(storyboard);
  const musicMood = String(options?.musicMood || storyboard?.musicStyle || storyboard?.mood || 'auto');
  const resolvedBuffers = new Map();
  const manifestItems = {};
  let musicTrackBuffer = null;

  if (typeof fetch !== 'function' || typeof window === 'undefined') {
    return { cues, resolvedBuffers, manifestItems, musicTrackBuffer, musicMood };
  }

  const audioCtx =
    options?.audioContext ||
    (typeof OfflineAudioContext !== 'undefined' ? new OfflineAudioContext(1, 1, 48000) : null);

  const uniqueTags = Array.from(new Set(cues.map((c) => c.tag)));
  if (uniqueTags.length > 0 && audioCtx) {
    try {
      const resp = await fetch(`${API_BASE}/api/sfx/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tags: uniqueTags }),
      });
      if (resp.ok) {
        const data = await resp.json();
        const items = data?.items || {};
        Object.assign(manifestItems, items);
        await Promise.all(
          Object.entries(items).map(async ([tag, meta]) => {
            if (!meta?.urlPath) return;
            try {
              const wavRes = await fetch(`${API_BASE}${meta.urlPath}`);
              if (!wavRes.ok) return;
              const arrBuf = await wavRes.arrayBuffer();
              const decoded = await audioCtx.decodeAudioData(arrBuf.slice(0));
              resolvedBuffers.set(tag, decoded);
            } catch {
              // Individual decode failure falls back cleanly in audioMixer
            }
          })
        );
      }
    } catch {
      // Backend offline fallback uses built-in procedural SFX in audioMixer
    }
  }

  // Check local official YouTube Audio Library tracks in assets/music/
  if (audioCtx) {
    try {
      const mListRes = await fetch(`${API_BASE}/api/music/list`);
      if (mListRes.ok) {
        const mData = await mListRes.json();
        const tracks = Array.isArray(mData?.tracks) ? mData.tracks : [];
        if (tracks.length > 0) {
          const moodLower = musicMood.toLowerCase();
          const chosen =
            tracks.find((tr) => String(tr.title || '').toLowerCase().includes(moodLower)) || tracks[0];
          if (chosen?.urlPath) {
            const trRes = await fetch(`${API_BASE}${chosen.urlPath}`);
            if (trRes.ok) {
              const arr = await trRes.arrayBuffer();
              musicTrackBuffer = await audioCtx.decodeAudioData(arr.slice(0));
            }
          }
        }
      }
    } catch {
      // Procedural built-in music generator handles music cleanly
    }
  }

  return {
    cues,
    resolvedBuffers,
    manifestItems,
    musicTrackBuffer,
    musicMood,
  };
}
