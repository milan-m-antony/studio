/**
 * Automated Storyboard Linter & QA (`validateStoryboard.js`)
 * Runs cleanly before render & .MP4 export to verify and auto-patch:
 *  (a) voiceCues[] duration vs. word count so Kokoro / speech never clips
 *  (b) facial / brow / eye changes every <= 3s so puppets never freeze
 *  (c) flipX enforcement on directional weapons/props (never 180° upside down)
 *  (d) screen-space caption safe-zone bounds (y < 1440 on 1080x1920 Shorts)
 */

import { findNearestKitId, getModelManifestSync } from '../engine/setBuilder.js';

export const NARRATION_WPS = 3.5;

const EYE_CYCLE = ['normal', 'squint', 'happy', 'shock', 'aim'];
const BROW_CYCLE = ['neutral', 'raised', 'furrowed', 'smug', 'laugh'];
const MOUTH_CYCLE = ['flat', 'talk', 'smirk', 'open_o'];

const GREETING_RE = /^\s*(?:hey|hi|hello|welcome|what'?s\s+up|good\s+(?:morning|afternoon|evening)|folks|everyone|guys)\b/i;
const CONTENT_STOPWORDS = new Set([
  'that', 'this', 'with', 'from', 'have', 'they', 'them', 'their', 'there', 'were',
  'when', 'what', 'which', 'will', 'would', 'could', 'should', 'into', 'about', 'only',
  'just', 'like', 'more', 'some', 'very', 'even', 'then', 'than', 'also', 'because',
]);

function extractContentWords(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !CONTENT_STOPWORDS.has(w));
}

function clamp(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}

function countWords(text) {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * Estimates minimum unclipped speaking duration at fast Shorts narrator pace (NARRATION_WPS = 3.5 wps).
 * @param {string} text
 * @returns {number}
 */
export function estimateMinVoiceDurationSec(text) {
  const words = countWords(text);
  if (words <= 0) return 0.6;
  return Number(Math.max(0.8, words / NARRATION_WPS + 0.25).toFixed(3));
}

/**
 * Normalizes a directional prop or actor transform so facing changes mirror cleanly via flipX
 * instead of rotating 180 degrees upside down.
 * @param {Record<string, any>} obj
 * @returns {{ changed: boolean, value: Record<string, any> }}
 */
export function enforceFlipXOnTransform(obj) {
  if (!obj || typeof obj !== 'object') {
    return { changed: false, value: obj };
  }
  const next = { ...obj };
  let changed = false;

  const rot = Number(next.rotationDeg);
  if (Number.isFinite(rot) && Math.abs(rot) > 85) {
    // Convert inverted +/-180 rotation into flipX mirroring & safe level pitch
    const wrapped = ((rot % 360) + 360) % 360;
    if (wrapped > 90 && wrapped < 270) {
      next.flipX = true;
      next.facing = 'left';
      next.rotationDeg = 0;
    } else {
      next.rotationDeg = clamp(rot > 180 ? rot - 360 : rot, -45, 45);
    }
    changed = true;
  }

  if (next.facing === 'left' && next.flipX !== true) {
    next.flipX = true;
    changed = true;
  }
  return { changed, value: next };
}

/**
 * Enforces YouTube Shorts caption & dialogue bubble safe-zone bounds (`y < 1440` on 1080x1920).
 * @param {Record<string, any>} state
 * @returns {{ changed: boolean, captionSafeY: number, fixes: string[] }}
 */
export function enforceCaptionSafeZone(state) {
  const fixes = [];
  let changed = false;
  const W = state?.orientation === '16:9' ? 1920 : 1080;
  const H = state?.orientation === '16:9' ? 1080 : 1920;
  // Strictly above bottom 380px (y <= 1540) and <= 1440 caption baseline on 1080x1920
  const maxSafeY = state?.orientation === '16:9' ? 980 : 1420;
  const maxRightPct = state?.orientation === '16:9' ? 0.94 : Number(((W - 180) / W).toFixed(3));
  const requestedY = Number(state?.captionY);
  const defaultSafeY = state?.orientation === '16:9' ? 920 : 1320;
  const captionSafeY = Number.isFinite(requestedY)
    ? Math.min(maxSafeY, Math.max(240, requestedY))
    : defaultSafeY;

  if (Number.isFinite(requestedY) && requestedY >= 1440 && state?.orientation !== '16:9') {
    state.captionY = captionSafeY;
    changed = true;
    fixes.push(`Clamped captionY from ${requestedY} into Shorts safe zone (${captionSafeY} < 1440, above bottom 380px).`);
  } else if (!Number.isFinite(requestedY) && state?.orientation !== '16:9') {
    state.captionY = captionSafeY;
  }

  if (Array.isArray(state?.speechBubbles)) {
    state.speechBubbles = state.speechBubbles.map((b, i) => {
      if (!b || typeof b !== 'object') return b;
      const yp = Number(b.yPct);
      const xp = Number(b.xPct);
      let nextB = b;
      if (Number.isFinite(yp) && yp * H >= Math.min(1440, H - 380)) {
        changed = true;
        fixes.push(`Clamped speechBubble[${i}].yPct from ${yp.toFixed(2)} above bottom 380px safe zone.`);
        nextB = { ...nextB, yPct: Number((1340 / H).toFixed(3)) };
      }
      if (Number.isFinite(xp) && xp > maxRightPct) {
        changed = true;
        fixes.push(`Clamped speechBubble[${i}].xPct left of right 180px margin.`);
        nextB = { ...nextB, xPct: maxRightPct };
      }
      return nextB;
    });
  }

  if (Array.isArray(state?.sceneShots)) {
    state.sceneShots = state.sceneShots.map((sh, sIdx) => {
      if (!sh || !Array.isArray(sh.annotations)) return sh;
      const nextAnns = sh.annotations.map((ann) => {
        if (!ann || typeof ann !== 'object') return ann;
        const clamped = { ...ann };
        if (Number.isFinite(Number(clamped.yPct)) && Number(clamped.yPct) * H >= H - 380) {
          clamped.yPct = Number(((H - 420) / H).toFixed(3));
          changed = true;
          fixes.push(`Clamped Scene ${sh.scene || sIdx + 1} annotation yPct above bottom 380px.`);
        }
        if (Number.isFinite(Number(clamped.xPct)) && Number(clamped.xPct) > maxRightPct) {
          clamped.xPct = maxRightPct;
          changed = true;
          fixes.push(`Clamped Scene ${sh.scene || sIdx + 1} annotation xPct left of right 180px.`);
        }
        return clamped;
      });
      return { ...sh, annotations: nextAnns };
    });
  }

  return { changed, captionSafeY, fixes };
}

/**
 * Generates facial keyframes spaced at most 3.0s apart across a scene duration
 * so Bean Puppets never sit with a static face for > 3 seconds.
 * @param {Record<string, any>} shot
 * @returns {{ changed: boolean, shot: Record<string, any> }}
 */
export function ensureExpressiveFacialCadence(shot) {
  const st = Number(shot?.start || 0);
  const en = Math.max(st + 0.5, Number(shot?.end || st + 3));
  const dur = en - st;
  const existing = Array.isArray(shot?.facialKeyframes) ? shot.facialKeyframes : [];

  if (existing.length > 0) {
    let maxGap = 0;
    let prev = 0;
    for (const kf of existing) {
      const kt = clamp(kf?.tLocal, 0, dur);
      maxGap = Math.max(maxGap, kt - prev);
      prev = kt;
    }
    maxGap = Math.max(maxGap, dur - prev);
    if (maxGap <= 3.05) {
      return { changed: false, shot };
    }
  }

  const basePuppet = (shot?.puppetConfig && typeof shot.puppetConfig === 'object') ? shot.puppetConfig : {};
  const stepSec = Math.min(2.6, Math.max(1.4, dur / Math.max(1, Math.ceil(dur / 2.6))));
  const sceneIdx = Math.max(0, Number(shot?.scene || 1) - 1);
  const keyframes = [];
  for (let lt = 0, stepIdx = 0; lt < dur - 0.15; lt += stepSec, stepIdx++) {
    keyframes.push({
      tLocal: Number(lt.toFixed(2)),
      eyeStyle:
        stepIdx === 0 && basePuppet.eyeStyle
          ? basePuppet.eyeStyle
          : EYE_CYCLE[(sceneIdx + stepIdx) % EYE_CYCLE.length],
      browStyle:
        stepIdx === 0 && basePuppet.browStyle
          ? basePuppet.browStyle
          : BROW_CYCLE[(sceneIdx + stepIdx) % BROW_CYCLE.length],
      mouthStyle:
        stepIdx === 0 && basePuppet.mouthStyle
          ? basePuppet.mouthStyle
          : MOUTH_CYCLE[(sceneIdx + stepIdx) % MOUTH_CYCLE.length],
      lookX: Number((Math.sin((sceneIdx + stepIdx) * 1.7) * 2.5).toFixed(2)),
      blinkAt: Number((lt + Math.min(1.6, stepSec * 0.65)).toFixed(2)),
    });
  }

  return {
    changed: dur > 3.0 || existing.length === 0,
    shot: {
      ...shot,
      facialKeyframes: keyframes,
    },
  };
}

/**
 * Validates and auto-patches a full SceneState or Storyboard before rendering or .MP4 export.
 * @param {Record<string, any>} rawState
 * @param {{ strictWordPacing?: boolean }} [options]
 * @returns {{ state: Record<string, any>, report: { valid: boolean, patchedCount: number, warnings: string[], fixes: string[] } }}
 */
export function validateAndPatchStoryboard(rawState, options = {}) {
  const warnings = [];
  const fixes = [];
  const strictWordPacing = options?.strictWordPacing !== false;
  const state = {
    ...(rawState || {}),
    sceneShots: Array.isArray(rawState?.sceneShots)
      ? rawState.sceneShots.map((s) => (s ? { ...s } : s))
      : [],
    voiceCues: Array.isArray(rawState?.voiceCues)
      ? rawState.voiceCues.map((v) => (v ? { ...v } : v))
      : [],
  };

  // (a) voiceCues[] duration vs word count so Kokoro narration never clips mid-sentence
  if (strictWordPacing && state.voiceCues.length > 0) {
    let cursor = 0;
    for (let i = 0; i < state.voiceCues.length; i++) {
      const cue = state.voiceCues[i];
      if (!cue || !cue.text) continue;
      const origStart = Math.max(0, Number(cue.start) || 0);
      const start = Math.max(cursor, origStart);
      const origDur = Math.max(0.2, (Number(cue.end) || start + 1) - origStart);
      const wordWords = Array.isArray(cue.words) && cue.words.length > 0 ? cue.words : null;
      const measuredEnd = wordWords
        ? Number(wordWords[wordWords.length - 1]?.end || start + origDur)
        : 0;
      const minNeed = wordWords
        ? Math.max(0.45, measuredEnd - origStart + 0.25)
        : estimateMinVoiceDurationSec(cue.text);
      const targetDur = Math.max(origDur, minNeed);
      const nextEnd = Number((start + targetDur).toFixed(3));
      if (Math.abs(start - origStart) > 0.02 || nextEnd > Number(cue.end || 0) + 0.02) {
        fixes.push(
          `Adjusted voiceCue[${i}] ("${String(cue.text).slice(0, 28)}...") to ${start.toFixed(2)}s-${nextEnd.toFixed(2)}s (min ${minNeed.toFixed(2)}s for ${countWords(cue.text)} words).`
        );
      }
      state.voiceCues[i] = { ...cue, start: Number(start.toFixed(3)), end: nextEnd };
      cursor = Number((nextEnd + 0.12).toFixed(3));
    }
    const lastCueEnd = state.voiceCues[state.voiceCues.length - 1]?.end || 0;
    if (lastCueEnd > Number(state.duration || 0)) {
      const padded = Number(Math.ceil(lastCueEnd * 2) / 2);
      fixes.push(`Extended timeline duration from ${state.duration || 0}s to ${padded}s so final voice cue does not clip.`);
      state.duration = padded;
    }
  }

  // (b) & (c) Per-shot facial expression cadence <= 3s + flipX enforcement on directional weapons/props
  if (state.sceneShots.length > 0) {
    let prevEnd = 0;
    state.sceneShots = state.sceneShots.map((shot, idx) => {
      if (!shot) return shot;
      let nextShot = { ...shot };
      const st = Math.max(prevEnd, Number(nextShot.start ?? prevEnd));
      let en = Math.max(st + 0.6, Number(nextShot.end ?? st + 3));
      if (idx === state.sceneShots.length - 1 && Number(state.duration || 0) > en) {
        en = Number(state.duration);
      }
      nextShot.start = Number(st.toFixed(3));
      nextShot.end = Number(en.toFixed(3));
      prevEnd = nextShot.end;

      // Check directional props/actors for 180-deg flip bugs
      if (Array.isArray(nextShot.actors)) {
        nextShot.actors = nextShot.actors.map((actor) => {
          const { changed, value } = enforceFlipXOnTransform(actor);
          if (changed) {
            fixes.push(`Enforced flipX mirroring on Scene ${nextShot.scene || idx + 1} actor "${actor.id || actor.assetId}".`);
          }
          return value;
        });
      }
      if (nextShot.puppetConfig && typeof nextShot.puppetConfig === 'object') {
        const { changed, value } = enforceFlipXOnTransform(nextShot.puppetConfig);
        if (changed) {
          nextShot.puppetConfig = value;
          fixes.push(`Enforced flipX orientation on Scene ${nextShot.scene || idx + 1} puppetConfig.`);
        }
      }

      // Check <= 3.0s facial cadence
      const facialCheck = ensureExpressiveFacialCadence(nextShot);
      if (facialCheck.changed) {
        nextShot = facialCheck.shot;
        fixes.push(`Injected <=3s facial acting keyframes for Scene ${nextShot.scene || idx + 1} (${(nextShot.end - nextShot.start).toFixed(1)}s).`);
      }
      return nextShot;
    });
  }

  // (d) Screen-space caption safe zone (y < 1440 on 1080x1920)
  const safeZone = enforceCaptionSafeZone(state);
  if (safeZone.fixes.length > 0) {
    fixes.push(...safeZone.fixes);
  }

  // (e) Non-blocking pacing & structure warnings[]
  const spokenLines = (state.voiceCues.length > 0 ? state.voiceCues : state.sceneShots)
    .map((item) => String(item?.text || item?.captionText || '').trim())
    .filter(Boolean);
  if (spokenLines.length > 0) {
    const hookLine = spokenLines[0];
    const lastLine = spokenLines[spokenLines.length - 1];
    const hookWords = countWords(hookLine);
    if (hookWords > 14 || GREETING_RE.test(hookLine)) {
      warnings.push(
        hookWords > 14
          ? `Hook is ${hookWords} words (> 14 words limit).`
          : 'Hook starts with a greeting instead of an immediate absurd true fact.'
      );
    }
    const fullSpoken = spokenLines.join(' ');
    if (!(/\bluckily\b/i.test(fullSpoken) && /\bunluckily\b/i.test(fullSpoken))) {
      warnings.push('Script is missing a "Luckily ... Unluckily ..." deadpan pair.');
    }
    if (spokenLines.length > 1) {
      const hookContent = new Set(extractContentWords(hookLine));
      const lastContent = extractContentWords(lastLine);
      if (hookContent.size > 0 && !lastContent.some((w) => hookContent.has(w))) {
        warnings.push('Callback twist (last line) shares no content word with the opening hook.');
      }
    }
    const totalWords = countWords(fullSpoken);
    const totalDur = Number(state.duration || 0);
    if (totalDur > 0 && totalWords > 0) {
      const measuredWps = totalWords / totalDur;
      if (measuredWps < 3.0 || measuredWps > 4.0) {
        warnings.push(`Measured narration pace is ${measuredWps.toFixed(2)} wps (target 3.0–4.0 wps).`);
      }
    }
  }

  // 5. Data-driven 3D setSpec validation against _manifest.json (unknown kit id -> nearest by tag + warning)
  const manifest = Array.isArray(options?.modelManifest)
    ? options.modelManifest
    : getModelManifestSync();
  if (Array.isArray(manifest) && manifest.length > 0) {
    const manifestIds = new Set(manifest.map((m) => m.id));
    const validateOneSetSpec = (spec, label) => {
      if (!spec || typeof spec !== 'object') return;
      for (const bucket of ['structures', 'props']) {
        if (!Array.isArray(spec[bucket])) continue;
        for (let idx = 0; idx < spec[bucket].length; idx += 1) {
          const item = spec[bucket][idx];
          if (!item || typeof item !== 'object' || !item.kit) continue;
          if (!manifestIds.has(item.kit)) {
            const nearest = findNearestKitId(item.kit, manifest);
            if (nearest) {
              warnings.push(`Unknown setSpec kit "${item.kit}" in ${label}; repaired to nearest "${nearest}".`);
              fixes.push(`${label}.setSpec.${bucket}[${idx}].kit: ${item.kit} -> ${nearest}`);
              item.kit = nearest;
            } else {
              warnings.push(`Unknown setSpec kit "${item.kit}" in ${label} with no manifest match.`);
            }
          }
        }
      }
    };
    if (state.setSpec) validateOneSetSpec(state.setSpec, 'state');
    if (Array.isArray(state.sceneShots)) {
      state.sceneShots.forEach((sh, i) => {
        if (sh && sh.setSpec) validateOneSetSpec(sh.setSpec, `scene ${sh.scene ?? i + 1}`);
      });
    }
  }

  return {
    state,
    report: {
      valid: warnings.length === 0,
      patchedCount: fixes.length,
      warnings,
      fixes,
    },
  };
}

/**
 * Requirement 2: Strict Script Quality Gate.
 * Checks narration >= 6 words, setPreset, cast[], role, non-placeholder scene titles,
 * and content-word overlap (>=70% of scenes + title) with the user's pitch.
 */
export function validateScriptQualityGate(scriptObj, pitchText = '') {
  const errors = [];
  const scenes = Array.isArray(scriptObj?.scenes) ? scriptObj.scenes : [];
  if (scenes.length === 0) {
    return { passed: false, errors: ['Script contains zero scenes.'] };
  }

  const pitchWords = new Set(extractContentWords(pitchText));
  const titleWords = extractContentWords(scriptObj?.title || '');
  if (pitchWords.size > 0 && !titleWords.some((w) => pitchWords.has(w))) {
    errors.push(`Title "${scriptObj?.title || ''}" shares no content words with the pitch.`);
  }

  let pitchOverlapCount = 0;
  scenes.forEach((sc, idx) => {
    const label = `Scene ${idx + 1}`;
    const nar = String(sc?.narration || sc?.captionText || '').trim();
    if (countWords(nar) < 6) {
      errors.push(`${label} narration has fewer than 6 words.`);
    }
    if (!sc?.setPreset || typeof sc.setPreset !== 'string') {
      errors.push(`${label} is missing required setPreset.`);
    }
    if (!Array.isArray(sc?.cast) || sc.cast.length === 0) {
      errors.push(`${label} is missing non-empty cast[].`);
    }
    if (!sc?.role || typeof sc.role !== 'string') {
      errors.push(`${label} is missing beat role.`);
    }
    const scTitle = String(sc?.title || sc?.action || '').trim();
    if (/^scene\s+\d+$/i.test(scTitle) || /^idle$/i.test(scTitle)) {
      errors.push(`${label} has placeholder title "${scTitle}".`);
    }
    if (pitchWords.size > 0) {
      const scWords = extractContentWords(`${scTitle} ${nar} ${sc?.visualCue || ''}`);
      if (scWords.some((w) => pitchWords.has(w))) {
        pitchOverlapCount += 1;
      }
    } else {
      pitchOverlapCount += 1;
    }
  });

  if (pitchWords.size > 0 && pitchOverlapCount / scenes.length < 0.7) {
    errors.push(`Only ${pitchOverlapCount}/${scenes.length} scenes share content words with the pitch (need >= 70%).`);
  }

  return {
    passed: errors.length === 0,
    errors,
  };
}
