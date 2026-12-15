import storyPackageSchema from './storyPackage.schema.json' with { type: 'json' };
import { selectPresetForStory } from '../engine/setBuilder.js';
import { NARRATION_WPS } from './validateStoryboard.js';

export const SHOT_TYPES = [
  'hook_cu',
  'wide_est',
  'ms_two',
  'insert',
  'reaction_cu',
  'aerial',
  'pov',
];

const BEAT_ROLES = ['hook', 'setting', 'action', 'snap', 'deadpan', 'explanation', 'consequence', 'callback'];

export function mapCameraToShotType(camera, index = 0) {
  const c = String(camera || '').toLowerCase();
  if (index === 0 && /closeup|hero/.test(c)) return 'hook_cu';
  if (c === 'hero_closeup' || c === 'opponent_closeup') return 'reaction_cu';
  if (c === 'impact_closeup' || c === 'blueprint_xray') return 'insert';
  if (c === 'wide_isolation' || c === 'victory_wide' || c === 'wide_establishing') return 'wide_est';
  if (c === 'action_tracking') return 'ms_two';
  if (SHOT_TYPES.includes(c)) return c;
  return index === 0 ? 'hook_cu' : 'wide_est';
}

function slugifyTitle(title) {
  return (
    String(title || 'studio-story')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'studio-story'
  );
}

function encodeSilentWavBase64(durationSec = 1, sampleRate = 24000) {
  const clamped = Math.max(0.1, Math.min(300, Number(durationSec) || 1));
  const numSamples = Math.floor(clamped * sampleRate);
  const dataBytes = numSamples * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  if (typeof btoa === 'function') return btoa(bin);
  return Buffer.from(bytes).toString('base64');
}

function buildWordsFromState(state, durationSec) {
  const existing = Array.isArray(state?.wordTimings) ? state.wordTimings : [];
  if (existing.length > 0) {
    return existing
      .filter((w) => w && typeof w.word === 'string' && w.word.trim())
      .map((w) => ({
        word: String(w.word).trim(),
        start: Number(w.start) || 0,
        end: Math.max(Number(w.start) || 0, Number(w.end) || (Number(w.start) || 0) + 0.2),
      }));
  }

  const cues =
    Array.isArray(state?.voiceCues) && state.voiceCues.length > 0
      ? state.voiceCues
      : Array.isArray(state?.captions) && state.captions.length > 0
      ? state.captions
      : Array.isArray(state?.sceneShots)
      ? state.sceneShots.map((s) => ({ start: s.start, end: s.end, text: s.captionText || s.visualCue || '' }))
      : [];

  const words = [];
  for (const cue of cues) {
    const tokens = String(cue?.text || '').trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const cStart = Math.max(0, Number(cue.start) || 0);
    const cEnd = Math.max(cStart + tokens.length / NARRATION_WPS, Number(cue.end) || cStart + 1.0);
    const step = (cEnd - cStart) / tokens.length;
    tokens.forEach((tok, idx) => {
      words.push({
        word: tok,
        start: Number((cStart + idx * step).toFixed(3)),
        end: Number((cStart + (idx + 1) * step).toFixed(3)),
      });
    });
  }
  if (words.length === 0 && durationSec > 0) {
    words.push({ word: 'Story', start: 0, end: Math.min(0.5, durationSec) });
  }
  return words;
}

export function buildStoryPackage(sceneState = {}, options = {}) {
  const title = String(sceneState.storyTitle || sceneState.title || 'Studio Short').trim() || 'Studio Short';
  const durationSec = Math.max(1, Number(sceneState.duration) || 30);
  const words = buildWordsFromState(sceneState, durationSec);

  const rawFacts = Array.isArray(sceneState.facts) && sceneState.facts.length > 0
    ? sceneState.facts
        .filter((f) => f && f.claim)
        .map((f) => ({ claim: String(f.claim).trim(), source: String(f.source || 'Studio research').trim() }))
    : [{ claim: String(sceneState.narrationScript || title).slice(0, 160), source: 'Script summary' }];

  const analogy = String(
    sceneState.analogy || 'Like pressure building behind a closed valve until the weakest seam gives way.'
  ).trim();

  const shots = Array.isArray(sceneState.sceneShots) && sceneState.sceneShots.length > 0
    ? sceneState.sceneShots
    : [{ scene: 1, start: 0, end: durationSec, camera: 'wide_establishing', captionText: title }];

  let wordCursor = 0;
  const beats = shots.map((sh, idx) => {
    const rawText = String(sh.captionText || sh.narration || sh.visualCue || `Beat ${idx + 1}`).trim();
    const beatWordCount = Math.max(1, rawText.split(/\s+/).filter(Boolean).length);
    const slice = words.slice(wordCursor, wordCursor + beatWordCount);
    if (slice.length > 0) {
      wordCursor += slice.length;
    }

    const start = slice.length > 0 ? slice[0].start : Math.max(0, Number(sh.start) || 0);
    const end =
      slice.length > 0
        ? slice[slice.length - 1].end
        : Math.max(start + 0.25, Number(sh.end) || durationSec);

    const role = BEAT_ROLES[Math.min(idx, BEAT_ROLES.length - 1)];
    const setPreset = String(sh.setPreset || selectPresetForStory(`${rawText} ${title}`));
    const cast = Array.isArray(sh.actors)
      ? sh.actors.map((a) => String(a.assetId || a.id || 'actor')).filter(Boolean)
      : [];
    const props = Array.isArray(sh.props) ? sh.props.map(String) : [];
    const emphasisWords = rawText
      .replace(/[^a-zA-Z0-9\s']/g, '')
      .split(/\s+/)
      .filter((w) => w.length >= 6)
      .slice(0, 3);
    const sfx = Array.isArray(sh.sfxEvents)
      ? sh.sfxEvents.map((e) => String(e?.type || e)).filter(Boolean)
      : [];

    return {
      id: `beat_${idx + 1}`,
      role,
      text: rawText,
      start: Number(start.toFixed(3)),
      end: Number(Math.max(start, end).toFixed(3)),
      shotType: mapCameraToShotType(sh.camera, idx),
      setPreset,
      cast,
      props,
      emphasisWords,
      impact: Boolean(sh.camera === 'impact_closeup' || sfx.some((s) => /impact|gunshot|explosion|clang|snap/.test(s))),
      sfx,
    };
  });

  const sfxList = shots.flatMap((sh, idx) =>
    (Array.isArray(sh.sfxEvents) ? sh.sfxEvents : []).map((ev) => ({
      beatId: `beat_${idx + 1}`,
      type: String(ev?.type || ev || 'impact_hit'),
      at: Number(ev?.at ?? sh.start ?? 0),
    }))
  );

  const story = {
    title,
    durationSec,
    facts: rawFacts,
    analogy,
    beats,
  };

  const voiceWavBase64 =
    typeof options.voiceWavBase64 === 'string' && options.voiceWavBase64
      ? options.voiceWavBase64
      : encodeSilentWavBase64(Math.min(durationSec, 12));

  return {
    slug: slugifyTitle(title),
    story,
    words,
    sfx: sfxList,
    voiceWavBase64,
  };
}

export function validateStoryPackage(storyJson, schema = storyPackageSchema) {
  const errors = [];
  if (!storyJson || typeof storyJson !== 'object') {
    return { valid: false, errors: ['story.json must be an object.'] };
  }
  for (const key of schema.required || []) {
    if (storyJson[key] === undefined || storyJson[key] === null) {
      errors.push(`Missing required top-level field "${key}".`);
    }
  }
  if (typeof storyJson.title !== 'string' || !storyJson.title.trim()) {
    errors.push('title must be a non-empty string.');
  }
  if (typeof storyJson.durationSec !== 'number' || !(storyJson.durationSec > 0)) {
    errors.push('durationSec must be a number > 0.');
  }
  if (!Array.isArray(storyJson.facts)) {
    errors.push('facts must be an array.');
  } else {
    storyJson.facts.forEach((f, idx) => {
      if (!f || typeof f.claim !== 'string' || !f.claim.trim() || typeof f.source !== 'string' || !f.source.trim()) {
        errors.push(`facts[${idx}] must have non-empty claim and source strings.`);
      }
    });
  }
  if (typeof storyJson.analogy !== 'string' || !storyJson.analogy.trim()) {
    errors.push('analogy must be a non-empty string.');
  }

  const allowedShots = new Set(schema?.properties?.beats?.items?.properties?.shotType?.enum || SHOT_TYPES);
  const reqBeatFields = schema?.properties?.beats?.items?.required || [];
  if (!Array.isArray(storyJson.beats) || storyJson.beats.length === 0) {
    errors.push('beats must be a non-empty array.');
  } else {
    storyJson.beats.forEach((b, idx) => {
      if (!b || typeof b !== 'object') {
        errors.push(`beats[${idx}] must be an object.`);
        return;
      }
      for (const rk of reqBeatFields) {
        if (b[rk] === undefined || b[rk] === null) {
          errors.push(`beats[${idx}] missing required field "${rk}".`);
        }
      }
      if (typeof b.start !== 'number' || b.start < 0) {
        errors.push(`beats[${idx}].start must be >= 0.`);
      }
      if (typeof b.end !== 'number' || b.end < b.start) {
        errors.push(`beats[${idx}].end must be >= start.`);
      }
      if (!allowedShots.has(b.shotType)) {
        errors.push(`beats[${idx}].shotType "${b.shotType}" must be one of ${Array.from(allowedShots).join(', ')}.`);
      }
      if (!Array.isArray(b.cast) || !Array.isArray(b.props) || !Array.isArray(b.emphasisWords) || !Array.isArray(b.sfx)) {
        errors.push(`beats[${idx}] cast/props/emphasisWords/sfx must be arrays.`);
      }
      if (typeof b.impact !== 'boolean') {
        errors.push(`beats[${idx}].impact must be boolean.`);
      }
    });
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export async function saveStoryPackage(pkg, options = {}) {
  const check = validateStoryPackage(pkg?.story);
  if (!check.valid) {
    throw new Error(`Story package validation failed: ${check.errors.join(' ')}`);
  }
  const fetchImpl = typeof options.fetchFn === 'function' ? options.fetchFn : fetch;
  const apiBase = String(options.apiBase || '').replace(/\/+$/, '');
  const res = await fetchImpl(`${apiBase}/api/package/save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      slug: pkg.slug,
      story: pkg.story,
      words: pkg.words,
      sfx: pkg.sfx,
      voice_wav_base64: pkg.voiceWavBase64,
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Package save failed (${res.status}): ${txt || res.statusText}`);
  }
  return res.json();
}
