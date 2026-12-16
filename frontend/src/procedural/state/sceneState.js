import { VALID_MOODS } from './moods.js';
import { DEFAULT_STYLE_SKILL_ID, getStyleBible } from './styleBibles.js';

export const STORY_TEMPLATES = ['rescue', 'chase', 'standoff', 'discovery'];

export const TEMPLATE_BEATS = {
  rescue: [
    { id: 'Travel', label: 'Travel', time: 0.0, scene: 1 },
    { id: 'Spot', label: 'Spot', time: 3.8, scene: 1 },
    { id: 'Approach', label: 'Approach', time: 5.0, scene: 1 },
    { id: 'Reach', label: 'Reach', time: 6.0, scene: 2 },
    { id: 'Pull Up', label: 'Pull Up', time: 7.8, scene: 2 },
    { id: 'Stand', label: 'Stand', time: 10.2, scene: 2 },
  ],
  chase: [
    { id: 'Sprint', label: 'Sprint', time: 0.0, scene: 1 },
    { id: 'Dash', label: 'Dash', time: 2.8, scene: 1 },
    { id: 'Close In', label: 'Close In', time: 5.2, scene: 1 },
    { id: 'Intercept', label: 'Intercept', time: 6.4, scene: 2 },
    { id: 'Halt', label: 'Halt', time: 8.4, scene: 2 },
    { id: 'Stand Off', label: 'Stand Off', time: 10.2, scene: 2 },
  ],
  standoff: [
    { id: 'Stalk', label: 'Stalk', time: 0.0, scene: 1 },
    { id: 'Lock Eyes', label: 'Lock Eyes', time: 3.4, scene: 1 },
    { id: 'Draw', label: 'Draw', time: 5.2, scene: 1 },
    { id: 'Aim', label: 'Aim', time: 6.4, scene: 2 },
    { id: 'Burst', label: 'Burst', time: 8.2, scene: 2 },
    { id: 'Resolve', label: 'Resolve', time: 10.2, scene: 2 },
  ],
  discovery: [
    { id: 'Roam', label: 'Roam', time: 0.0, scene: 1 },
    { id: 'Sense', label: 'Sense', time: 3.2, scene: 1 },
    { id: 'Uncover', label: 'Uncover', time: 5.2, scene: 1 },
    { id: 'Inspect', label: 'Inspect', time: 6.4, scene: 2 },
    { id: 'Lift Relic', label: 'Lift Relic', time: 8.2, scene: 2 },
    { id: 'Hero Pose', label: 'Hero Pose', time: 10.2, scene: 2 },
  ],
};

export const ACTION_BEATS = TEMPLATE_BEATS.rescue;

export const CORE_ASSET_ID_TO_FLAG = Object.freeze({
  horse: 'hasHorse',
  dog_companion: 'hasDog',
  lantern: 'hasLantern',
  backpack: 'hasBackpack',
  dropped_gear: 'hasDroppedGear',
});

export const FLAG_TO_CORE_ASSET_ID = Object.freeze({
  hasHorse: 'horse',
  hasDog: 'dog_companion',
  hasLantern: 'lantern',
  hasBackpack: 'backpack',
  hasDroppedGear: 'dropped_gear',
});

export const MAX_SCENE_DURATION = 300.0;

export const DEFAULT_LIGHT_SOURCE = Object.freeze({
  enabled: false,
  xPct: 0.72,
  yPct: 0.38,
  color: '#fbbf24',
  radius: 0.42,
  intensity: 0.78,
  flicker: true,
});

export const DEFAULT_EMOTION_STATE = Object.freeze({
  eyebrowTilt: 0,
  headDroop: 0,
  shoulderSlump: 0,
  breathingPace: 1.0,
});

export const DEFAULT_HYBRID_FX = Object.freeze({
  campfire: {
    enabled: false,
    xPct: 0.52,
    yPct: 0.74,
    scale: 1.0,
    intensity: 1.0,
  },
  sunbeams: false,
  mist: false,
  dustMotes: false,
  rainStreaks: false,
});

export const VALID_PAN_TARGETS = ['auto', 'hero', 'opponent', 'center', 'wide_isolation', 'custom'];
export const VALID_PARTICLE_MODES = ['preset', 'none', 'dust', 'rain', 'embers'];
export const STORY_LAYOUTS = ['standard', 'split_lr', 'split_tb', 'incline_climb', 'cutaway_roots', 'interior_comic', 'diorama'];
export const VISUAL_STYLES = [
  'auto',
  'edutainment_cutout',
  'story_pack_25d',
  'a1_bw_white',
  'a1_bw_black',
  'a2_minimal_tech',
  'a2_colorful_story',
  'b5_explainer',
  'b9_whiteboard',
];
export const VISUAL_STYLE_META = Object.freeze({
  auto: { id: 'auto', label: 'Lit 3D + Bean Cutout (Auto)', lightBg: false, accent: '#f5ce4e', ink: '#ffffff', useMetaphorInk: false },
  edutainment_cutout: { id: 'edutainment_cutout', label: 'Lit 3D + Bean Cutout', lightBg: false, accent: '#f5ce4e', ink: '#ffffff', useMetaphorInk: false },
  story_pack_25d: { id: 'story_pack_25d', label: 'Cutout Vector Stage', lightBg: false, accent: '#f5ce4e', ink: '#ffffff', useMetaphorInk: false },
  a1_bw_white: { id: 'a1_bw_white', label: 'A1.1 Classic B&W', lightBg: true, accent: '#ef4444', ink: '#0f172a', useMetaphorInk: true },
  a1_bw_black: { id: 'a1_bw_black', label: 'A1.2 White on Black', lightBg: false, accent: '#f5ce4e', ink: '#ffffff', useMetaphorInk: true },
  a2_minimal_tech: { id: 'a2_minimal_tech', label: 'A2.1 Minimal Tech', lightBg: true, accent: '#06b6d4', ink: '#0f172a', useMetaphorInk: true },
  a2_colorful_story: { id: 'a2_colorful_story', label: 'A2.2 Colorful Story', lightBg: false, accent: '#f5ce4e', ink: '#fde68a', useMetaphorInk: false },
  b5_explainer: { id: 'b5_explainer', label: 'B5 Char Explainer', lightBg: false, accent: '#f5ce4e', ink: '#ffffff', useMetaphorInk: true },
  b9_whiteboard: { id: 'b9_whiteboard', label: 'B9 Whiteboard', lightBg: true, accent: '#ef4444', ink: '#0f172a', useMetaphorInk: true },
});
export const METAPHOR_THEMES = ['auto', 'boulder', 'stairs', 'campfire', 'fishing', 'trees_roots', 'classroom', 'basketball', 'rope_pull', 'underwater_chains', 'tunnel_gold'];
export const METAPHOR_POSES = ['auto', 'push_boulder', 'sit_chair', 'slump_sit', 'laugh_point', 'kneel_plant', 'climb_stair', 'shoot_hoop'];
export const MUSIC_STYLES = ['auto', 'minimal_piano', 'dark_pulse', 'epic_drive', 'lofi_warm', 'cosmic_pad'];

export const DEFAULT_TIMELAPSE_COUNTER = Object.freeze({
  enabled: false,
  prefix: 'Day ',
  startVal: 1,
  endVal: 365,
  unit: '',
});

export const DEFAULT_SCENE_STATE = Object.freeze({
  orientation: '9:16',
  mood: 'forest_calm',
  storyTitle: '',
  storyTemplate: 'rescue',
  hasHorse: false,
  hasDog: false,
  hasLantern: false,
  hasBackpack: false,
  hasDroppedGear: false,
  enabledAssetIds: [],
  skinId: 'default',
  heroColor: '',
  companionColor: '',
  heroScale: 1.0,
  companionScale: 1.0,
  companionPose: 'auto',
  twoFriendsMode: false,
  sceneTheme: 'forest',
  animalEntrance: 'auto',
  heroEntrance: 'auto',
  creatureType: 'auto',
  weaponMode: 'auto',
  cameraShake: 1.0,
  backdropImageUrl: '',
  backdropOpacity: 0.72,
  sceneShots: [],
  speedMultiplier: 1.0,
  cameraZoom: 1.0,
  duration: 45.0,
  fps: 30,
  activeBeat: 'Travel',
  captionEnabled: true,
  captionStyle: 'bold',
  titleOverlayEnabled: false,
  musicEnabled: true,
  captions: [],
  voiceCues: [],
  visualCuts: [],
  ttsText: '',
  ttsVoice: 'auto',
  letterboxEnabled: false,
  letterboxAmount: 0.11,
  breathingIntensity: 0.25,
  lightSource: { ...DEFAULT_LIGHT_SOURCE },
  vignetteStrength: 0.55,
  rimLightEnabled: false,
  rimLightColor: '#fde68a',
  ambientParticleMode: 'preset',
  ambientParticleDensity: 1.0,
  silhouetteMode: false,
  accentColor: '#ef4444',
  emotion: { ...DEFAULT_EMOTION_STATE },
  cinemaKeyframesEnabled: false,
  parallaxDepth: 0.58,
  bloomEnabled: true,
  bloomIntensity: 0.72,
  theatreState: null,
  imageLayers: [],
  hybridFx: {
    ...DEFAULT_HYBRID_FX,
    campfire: { ...DEFAULT_HYBRID_FX.campfire },
  },
  customAssetActions: {},
  storyLayout: 'standard',
  visualStyle: 'edutainment_cutout',
  styleSkillId: DEFAULT_STYLE_SKILL_ID,
  use3DStage: true,
  storyStageCode: '',
  endingQuote: '',
  chiaroscuroMode: false,
  leftLabel: '',
  rightLabel: '',
  metaphorTheme: 'auto',
  musicStyle: 'auto',
  speechBubbles: [],
  timelapseCounter: { ...DEFAULT_TIMELAPSE_COUNTER },
  watermarkText: '',
});

export function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Distributes `totalDuration` across items proportionally to their narration/caption length,
 * with a floor weight so brief beats remain readable and playable.
 */
export function computeNarrationWeightedTimings(items, totalDuration, gapSeconds = 0) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const dur = clampNumber(totalDuration, 4.0, MAX_SCENE_DURATION, 12.0);
  const gap = clampNumber(gapSeconds, 0, 0.25, 0);
  const minSlice = Math.min(1.6, dur / Math.max(1, items.length * 1.4));

  const weights = items.map((item) => {
    const raw =
      typeof item === 'string'
        ? item
        : String(item?.captionText || item?.text || item?.narration || item?.action || '');
    const clean = raw.trim();
    const words = clean ? clean.split(/\s+/).length : 0;
    // Fast Shorts pacing weight (3.5 wps + 0.25s beat margin)
    return Math.max(0.8, words / 3.5 + 0.25);
  });

  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || items.length;
  const rawDurations = weights.map((w) => Math.max(minSlice, (w / totalWeight) * dur));
  const rawSum = rawDurations.reduce((acc, d) => acc + d, 0) || dur;
  const normFactor = dur / rawSum;

  let cursor = 0;
  return items.map((item, idx) => {
    const isLast = idx === items.length - 1;
    const slice = rawDurations[idx] * normFactor;
    const start = Number(cursor.toFixed(2));
    const endRaw = isLast ? dur : Math.max(start + 0.2, cursor + slice - gap);
    const end = Number(Math.min(dur, endRaw).toFixed(2));
    cursor += slice;
    if (typeof item === 'string') {
      return { text: item, start, end };
    }
    return { ...item, start, end };
  });
}

/**
 * Rebalances discrete shot windows using actual measured Edge-TTS buffer durations
 * so every spoken sentence fits cleanly inside its scene window without clipping.
 */
export function rebalanceShotsWithTtsDurations(shots, durationsSec, totalDuration, gapSeconds = 0, maxPostVoiceGapSec = null) {
  if (!Array.isArray(shots) || shots.length === 0) return [];
  const dur = clampNumber(totalDuration, 4.0, MAX_SCENE_DURATION, 12.0);
  const gap = clampNumber(gapSeconds, 0, 0.25, 0);

  const spoken = shots.map((_, idx) => {
    const d = Number(durationsSec?.[idx]);
    return Number.isFinite(d) && d > 0.15 ? d : Math.max(1.2, dur / shots.length);
  });
  const totalSpoken = spoken.reduce((acc, d) => acc + d, 0) || dur;

  let slices;
  let effectiveTotalDur = dur;
  if (totalSpoken <= dur) {
    const extra = dur - totalSpoken;
    const maxExtraPerShot = Number.isFinite(Number(maxPostVoiceGapSec)) && Number(maxPostVoiceGapSec) > 0
      ? Number(maxPostVoiceGapSec)
      : null;
    if (maxExtraPerShot !== null && extra > shots.length * maxExtraPerShot) {
      slices = spoken.map((d) => d + maxExtraPerShot);
      effectiveTotalDur = slices.reduce((acc, d) => acc + d, 0);
    } else {
      const evenExtra = extra / shots.length;
      slices = spoken.map((d) => d + evenExtra * 0.65 + extra * (d / totalSpoken) * 0.35);
    }
  } else {
    // Total spoken slightly exceeds target duration; scale proportionally
    const ratio = dur / totalSpoken;
    slices = spoken.map((d) => Math.max(0.4, d * ratio));
    const sum = slices.reduce((acc, d) => acc + d, 0) || dur;
    slices = slices.map((d) => (d / sum) * dur);
  }

  let cursor = 0;
  return shots.map((shot, idx) => {
    const isLast = idx === shots.length - 1;
    const slice = slices[idx];
    const start = Number(cursor.toFixed(2));
    const endRaw = isLast ? effectiveTotalDur : Math.max(start + 0.25, cursor + slice - gap);
    const end = Number(Math.min(effectiveTotalDur, endRaw).toFixed(2));
    cursor += slice;
    return { ...shot, start, end };
  });
}

export function getBeatsForTemplate(template = 'rescue', duration = 12.0) {
  const list = TEMPLATE_BEATS[template] || TEMPLATE_BEATS.rescue;
  const dur = clampNumber(duration, 4.0, MAX_SCENE_DURATION, 12.0);
  const ratio = dur / 12.0;
  return list.map((b) => ({
    ...b,
    time: Number((b.time * ratio).toFixed(2)),
  }));
}

const VALID_SHOT_CAMERAS = [
  'wide_establishing',
  'wide_isolation',
  'hero_closeup',
  'opponent_closeup',
  'action_tracking',
  'impact_closeup',
  'victory_wide',
  'blueprint_xray',
  'split_compare',
];

export function getDefaultShotsForState(state) {
  const dur = clampNumber(state?.duration, 4.0, MAX_SCENE_DURATION, 12.0);
  const template = state?.storyTemplate || 'rescue';
  const beats = getBeatsForTemplate(template, dur);
  const cameras = [
    'wide_establishing',
    'hero_closeup',
    'opponent_closeup',
    'action_tracking',
    'impact_closeup',
    'victory_wide',
  ];
  return beats.map((b, idx) => ({
    scene: idx + 1,
    start: b.time,
    end: idx + 1 < beats.length ? beats[idx + 1].time : dur,
    camera: cameras[idx % cameras.length],
    action: b.label,
    visualCue: `${b.label} (${cameras[idx % cameras.length].replace(/_/g, ' ')})`,
    captionText: '',
  }));
}

export function getActiveShotAtTime(state, seconds) {
  const dur = clampNumber(state?.duration, 4.0, MAX_SCENE_DURATION, 12.0);
  const shots =
    Array.isArray(state?.sceneShots) && state.sceneShots.length > 0
      ? state.sceneShots
      : getDefaultShotsForState(state);
  const t = clampNumber(seconds, 0, dur, 0);
  let active = shots[0];
  for (const s of shots) {
    if (t >= s.start - 1e-6) active = s;
  }
  return active;
}

function sanitizeEmotionPartial(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const out = {};
  if (raw.eyebrowTilt !== undefined) {
    out.eyebrowTilt = Number(clampNumber(raw.eyebrowTilt, -1, 1, 0).toFixed(2));
  }
  if (raw.headDroop !== undefined) {
    out.headDroop = Number(clampNumber(raw.headDroop, 0, 1, 0).toFixed(2));
  }
  if (raw.shoulderSlump !== undefined) {
    out.shoulderSlump = Number(clampNumber(raw.shoulderSlump, 0, 1, 0).toFixed(2));
  }
  if (raw.breathingPace !== undefined) {
    out.breathingPace = Number(clampNumber(raw.breathingPace, 0.3, 2.5, 1.0).toFixed(2));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeLightSourcePartial(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const out = {};
  if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled;
  if (raw.xPct !== undefined) out.xPct = Number(clampNumber(raw.xPct, 0, 1, 0.72).toFixed(3));
  if (raw.yPct !== undefined) out.yPct = Number(clampNumber(raw.yPct, 0, 1, 0.38).toFixed(3));
  if (typeof raw.color === 'string' && raw.color.trim()) out.color = raw.color.trim().slice(0, 32);
  if (raw.radius !== undefined) out.radius = Number(clampNumber(raw.radius, 0.1, 1.2, 0.42).toFixed(2));
  if (raw.intensity !== undefined) out.intensity = Number(clampNumber(raw.intensity, 0, 1.5, 0.78).toFixed(2));
  if (typeof raw.flicker === 'boolean') out.flicker = raw.flicker;
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Automatically infers expressive posture/eyebrow emotion from a beat's action,
 * visualCue, captionText, and camera when no manual emotion override is set.
 */
function inferShotEmotion(shot, state) {
  const txt = `${shot?.action || ''} ${shot?.visualCue || ''} ${shot?.captionText || ''}`.toLowerCase();
  const cam = shot?.camera || '';
  if (/\b(grief|sad|lonely|alone|cry|weep|lost|pause|silent|broken|sorrow|despair|sit|kneel|fallen|tired|cold)\b/.test(txt) || cam === 'wide_isolation') {
    return { eyebrowTilt: -0.65, headDroop: 0.55, shoulderSlump: 0.5, breathingPace: 0.72 };
  }
  if (/\b(fear|horror|shock|ambush|monster|ghost|shadow|danger|panic|tremble|scare)\b/.test(txt)) {
    return { eyebrowTilt: -0.5, headDroop: 0.16, shoulderSlump: 0.25, breathingPace: 1.45 };
  }
  if (/\b(attack|clash|fight|strike|aim|draw|sprint|run|charge|stand|resolve|determined|hero|defeat|win)\b/.test(txt) || cam === 'impact_closeup') {
    return { eyebrowTilt: 0.75, headDroop: 0.05, shoulderSlump: 0.0, breathingPace: 1.3 };
  }
  if (/\b(relief|rescue|warm|hope|smile|comfort|safe|victory|lift|hug)\b/.test(txt) || cam === 'victory_wide') {
    return { eyebrowTilt: 0.2, headDroop: 0.0, shoulderSlump: 0.0, breathingPace: 0.95 };
  }
  if (state?.mood === 'candlelit_room' || state?.mood === 'rainy_streetlamp' || state?.mood === 'sunset_isolation') {
    return { eyebrowTilt: -0.25, headDroop: 0.22, shoulderSlump: 0.2, breathingPace: 0.85 };
  }
  return { ...DEFAULT_EMOTION_STATE };
}

/**
 * Resolves the character emotion at timestamp `seconds`, smoothly interpolating
 * across ~0.4s at beat transitions so poses blend naturally instead of snapping.
 */
export function getInterpolatedEmotionAtTime(state, seconds, blendDuration = 0.4) {
  const hasManualGlobal =
    state?.emotion &&
    (state.emotion.eyebrowTilt !== 0 ||
      state.emotion.headDroop !== 0 ||
      state.emotion.shoulderSlump !== 0 ||
      state.emotion.breathingPace !== 1.0);
  const base = {
    ...DEFAULT_EMOTION_STATE,
    ...(state?.emotion && typeof state.emotion === 'object' ? state.emotion : {}),
  };
  const dur = clampNumber(state?.duration, 4.0, MAX_SCENE_DURATION, 12.0);
  const shots =
    Array.isArray(state?.sceneShots) && state.sceneShots.length > 0
      ? state.sceneShots
      : getDefaultShotsForState(state);
  const t = clampNumber(seconds, 0, dur, 0);

  let activeIdx = 0;
  for (let i = 0; i < shots.length; i++) {
    if (t >= shots[i].start - 1e-6) activeIdx = i;
  }
  const activeShot = shots[activeIdx];
  const prevShot = activeIdx > 0 ? shots[activeIdx - 1] : null;
  const resolveShotEmotion = (shot) => ({
    ...(hasManualGlobal ? base : inferShotEmotion(shot, state)),
    ...(shot?.emotion || {}),
  });
  const targetEmotion = resolveShotEmotion(activeShot);
  if (!prevShot) return targetEmotion;

  const prevEmotion = resolveShotEmotion(prevShot);
  const elapsedInShot = Math.max(0, t - Number(activeShot?.start || 0));
  const rawU = blendDuration > 0 ? Math.min(1, elapsedInShot / blendDuration) : 1;
  const u = rawU * rawU * (3 - 2 * rawU);
  const mix = (a, b) => Number((a + (b - a) * u).toFixed(4));
  return {
    eyebrowTilt: mix(prevEmotion.eyebrowTilt, targetEmotion.eyebrowTilt),
    headDroop: mix(prevEmotion.headDroop, targetEmotion.headDroop),
    shoulderSlump: mix(prevEmotion.shoulderSlump, targetEmotion.shoulderSlump),
    breathingPace: mix(prevEmotion.breathingPace, targetEmotion.breathingPace),
  };
}

export function getEffectiveLightSourceAtTime(state, seconds) {
  const mood = state?.mood || 'forest_calm';
  const moodAutoLight =
    mood === 'candlelit_room'
      ? { enabled: true, xPct: 0.72, yPct: 0.44, color: '#fbbf24', radius: 0.48, intensity: 0.85, flicker: true }
      : mood === 'rainy_streetlamp'
      ? { enabled: true, xPct: 0.76, yPct: 0.24, color: '#fde047', radius: 0.52, intensity: 0.72, flicker: false }
      : mood === 'sunset_isolation'
      ? { enabled: true, xPct: 0.76, yPct: 0.32, color: '#fb923c', radius: 0.62, intensity: 0.78, flicker: false }
      : mood === 'horror'
      ? { enabled: true, xPct: 0.76, yPct: 0.22, color: '#fda4af', radius: 0.44, intensity: 0.52, flicker: true }
      : null;

  const base = state?.lightSource?.enabled
    ? { ...DEFAULT_LIGHT_SOURCE, ...state.lightSource }
    : moodAutoLight
    ? { ...DEFAULT_LIGHT_SOURCE, ...moodAutoLight }
    : { ...DEFAULT_LIGHT_SOURCE };

  const activeShot = getActiveShotAtTime(state, seconds);
  if (activeShot?.lightSource && typeof activeShot.lightSource === 'object') {
    return { ...base, ...activeShot.lightSource };
  }
  return base;
}

export function getBeatAtTime(seconds, template = 'rescue', duration = 12.0) {
  const beats = getBeatsForTemplate(template, duration);
  const t = clampNumber(seconds, 0, clampNumber(duration, 4.0, MAX_SCENE_DURATION, 12.0), 0);
  let active = beats[0];
  for (const beat of beats) {
    if (t >= beat.time - 1e-6) {
      active = beat;
    }
  }
  return active;
}

export function createInitialSceneState(overrides = null) {
  const base = {
    ...DEFAULT_SCENE_STATE,
    enabledAssetIds: [...DEFAULT_SCENE_STATE.enabledAssetIds],
    captions: [],
  };
  return overrides ? applyScenePatch(base, overrides) : base;
}

export function resetSceneState() {
  return createInitialSceneState();
}

/**
 * Requirement 3: Per-story reset patch.
 * Clears every carried-over character/prop/backdrop/bg-layer flag from any previous story
 * so the new story derives all of them strictly from the new production plan.
 */
export function buildStoryResetPatch(newPlanPatch = {}) {
  return {
    hasLantern: false,
    hasHorse: false,
    hasDog: false,
    hasBackpack: false,
    hasDroppedGear: false,
    heroOverrideAssetId: '',
    opponentOverrideAssetId: '',
    backdropImageUrl: '',
    imageLayers: [],
    enabledAssetIds: [],
    sceneAssetBindings: {},
    customAssetActions: {},
    ...(newPlanPatch && typeof newPlanPatch === 'object' ? newPlanPatch : {}),
  };
}

function syncAssetFlagsAndList(state, patch) {
  const prevEnabled = Array.isArray(state.enabledAssetIds) ? [...state.enabledAssetIds] : [];
  const prevIds = new Set(prevEnabled);
  const ids = new Set(prevEnabled);

  if (Array.isArray(patch?.enabledAssetIds)) {
    ids.clear();
    for (const id of patch.enabledAssetIds) {
      if (typeof id === 'string' && id.trim()) ids.add(id.trim());
    }
    for (const [assetId, flagKey] of Object.entries(CORE_ASSET_ID_TO_FLAG)) {
      state[flagKey] = ids.has(assetId);
    }
  }

  const legacyMap = {
    horse: 'hasHorse',
    dog: 'hasDog',
    lantern: 'hasLantern',
    backpack: 'hasBackpack',
    droppedGear: 'hasDroppedGear',
  };
  const nestedAssets = patch?.assets && typeof patch.assets === 'object' ? patch.assets : null;

  for (const [shortKey, flagKey] of Object.entries(legacyMap)) {
    const assetId = FLAG_TO_CORE_ASSET_ID[flagKey];
    let boolVal;
    if (typeof patch?.[flagKey] === 'boolean') {
      boolVal = patch[flagKey];
    } else if (nestedAssets && typeof nestedAssets[shortKey] === 'boolean') {
      boolVal = nestedAssets[shortKey];
    }
    if (typeof boolVal === 'boolean') {
      state[flagKey] = boolVal;
      if (boolVal) ids.add(assetId);
      else ids.delete(assetId);
    }
  }

  if (Array.isArray(patch?.addAssetIds)) {
    for (const id of patch.addAssetIds) {
      if (typeof id !== 'string' || !id.trim()) continue;
      ids.add(id.trim());
      if (CORE_ASSET_ID_TO_FLAG[id.trim()]) {
        state[CORE_ASSET_ID_TO_FLAG[id.trim()]] = true;
      }
    }
  }
  if (Array.isArray(patch?.removeAssetIds)) {
    for (const id of patch.removeAssetIds) {
      if (typeof id !== 'string' || !id.trim()) continue;
      ids.delete(id.trim());
      if (CORE_ASSET_ID_TO_FLAG[id.trim()]) {
        state[CORE_ASSET_ID_TO_FLAG[id.trim()]] = false;
      }
    }
  }

  for (const [assetId, flagKey] of Object.entries(CORE_ASSET_ID_TO_FLAG)) {
    state[flagKey] = ids.has(assetId);
  }
  state.enabledAssetIds = Array.from(ids);

  // Propagate Edit-mode / Inspector asset additions & removals to per-scene bindings so live Stage updates immediately
  const addedIds = state.enabledAssetIds.filter((id) => !prevIds.has(id));
  const removedIds = prevEnabled.filter((id) => !ids.has(id));
  const explicitRemoved = Array.isArray(patch?.removeAssetIds)
    ? patch.removeAssetIds.map((id) => String(id || '').trim()).filter(Boolean)
    : [];
  const removedSet = new Set([...removedIds, ...explicitRemoved]);
  if (
    (addedIds.length > 0 || removedSet.size > 0) &&
    Array.isArray(state.sceneShots) &&
    state.sceneShots.length > 0 &&
    !Array.isArray(patch?.sceneShots)
  ) {
    state.sceneShots = state.sceneShots.map((shot) => {
      if (!shot || typeof shot !== 'object') return shot;
      const nextShot = { ...shot };
      if (Array.isArray(shot.activeAssetIds)) {
        const shotIds = new Set(shot.activeAssetIds.filter((id) => !removedSet.has(id)));
        for (const aId of addedIds) shotIds.add(aId);
        nextShot.activeAssetIds = Array.from(shotIds);
      }
      if (Array.isArray(shot.actors) && removedSet.size > 0) {
        nextShot.actors = shot.actors.filter((act) => !act || !removedSet.has(act.assetId));
      }
      return nextShot;
    });
  }
}

function sanitizeCaptions(rawList) {
  if (!Array.isArray(rawList)) return null;
  const cleaned = [];
  for (const item of rawList.slice(0, 40)) {
    if (!item || typeof item !== 'object') continue;
    const text = String(item.text || '').trim();
    if (!text) continue;
    const start = clampNumber(item.start, 0, MAX_SCENE_DURATION, 0);
    const end = clampNumber(item.end, start + 0.25, MAX_SCENE_DURATION, start + 2.5);
    cleaned.push({
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      text: text.slice(0, 240),
    });
  }
  return cleaned;
}

function sanitizeSpeechBubbles(rawList) {
  if (!Array.isArray(rawList)) return null;
  const cleaned = [];
  for (const item of rawList.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue;
    const text = String(item.text || '').trim();
    if (!text) continue;
    const start = clampNumber(item.start, 0, MAX_SCENE_DURATION, 0);
    const end = clampNumber(item.end, start + 0.4, MAX_SCENE_DURATION, start + 3.2);
    const speaker =
      item.speaker === 'hero' || item.speaker === 'crowd' || item.speaker === 'top' || item.speaker === 'bottom'
        ? item.speaker
        : 'crowd';
    cleaned.push({
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      text: text.slice(0, 120),
      speaker,
      ...(item.xPct !== undefined ? { xPct: Number(clampNumber(item.xPct, 0.1, 0.9, 0.5).toFixed(3)) } : {}),
      ...(item.yPct !== undefined ? { yPct: Number(clampNumber(item.yPct, 0.12, 0.78, 0.34).toFixed(3)) } : {}),
    });
  }
  return cleaned;
}

export function applyScenePatch(currentState, patch) {
  const prev = currentState
    ? {
        ...DEFAULT_SCENE_STATE,
        ...currentState,
        enabledAssetIds: Array.isArray(currentState.enabledAssetIds)
          ? [...currentState.enabledAssetIds]
          : [...DEFAULT_SCENE_STATE.enabledAssetIds],
        captions: Array.isArray(currentState.captions)
          ? currentState.captions.map((c) => ({ ...c }))
          : [],
        sceneShots: Array.isArray(currentState.sceneShots)
          ? currentState.sceneShots.map((s) => ({ ...s }))
          : [],
        lightSource: {
          ...DEFAULT_LIGHT_SOURCE,
          ...(currentState.lightSource && typeof currentState.lightSource === 'object'
            ? currentState.lightSource
            : {}),
        },
        emotion: {
          ...DEFAULT_EMOTION_STATE,
          ...(currentState.emotion && typeof currentState.emotion === 'object'
            ? currentState.emotion
            : {}),
        },
        imageLayers: Array.isArray(currentState.imageLayers)
          ? currentState.imageLayers.map((l) => ({ ...l }))
          : [],
        speechBubbles: Array.isArray(currentState.speechBubbles)
          ? currentState.speechBubbles.map((b) => ({ ...b }))
          : [],
        timelapseCounter: {
          ...DEFAULT_TIMELAPSE_COUNTER,
          ...(currentState.timelapseCounter && typeof currentState.timelapseCounter === 'object'
            ? currentState.timelapseCounter
            : {}),
        },
        hybridFx: {
          ...DEFAULT_HYBRID_FX,
          ...(currentState.hybridFx && typeof currentState.hybridFx === 'object'
            ? currentState.hybridFx
            : {}),
          campfire: {
            ...DEFAULT_HYBRID_FX.campfire,
            ...(currentState.hybridFx?.campfire && typeof currentState.hybridFx.campfire === 'object'
              ? currentState.hybridFx.campfire
              : {}),
          },
        },
      }
    : createInitialSceneState();

  if (!patch || typeof patch !== 'object') {
    return prev;
  }

  const next = { ...prev };

  if (patch.orientation === '9:16' || patch.orientation === '16:9') {
    next.orientation = patch.orientation;
  }

  if (typeof patch.mood === 'string' && VALID_MOODS.includes(patch.mood)) {
    next.mood = patch.mood;
  }

  if (typeof patch.storyTemplate === 'string' && STORY_TEMPLATES.includes(patch.storyTemplate)) {
    next.storyTemplate = patch.storyTemplate;
  }

  if (typeof patch.storyTitle === 'string' && patch.storyTitle.trim()) {
    next.storyTitle = patch.storyTitle.trim().slice(0, 64);
  }

  if (typeof patch.skinId === 'string' && patch.skinId.trim()) {
    next.skinId = patch.skinId.trim();
  }

  if (typeof patch.heroColor === 'string') {
    next.heroColor = patch.heroColor.trim().slice(0, 32);
  }
  if (typeof patch.companionColor === 'string') {
    next.companionColor = patch.companionColor.trim().slice(0, 32);
  }
  if (patch.heroScale !== undefined) {
    next.heroScale = Number(clampNumber(patch.heroScale, 0.75, 1.45, prev.heroScale ?? 1.0).toFixed(2));
  }
  if (patch.companionScale !== undefined) {
    next.companionScale = Number(clampNumber(patch.companionScale, 0.75, 1.45, prev.companionScale ?? 1.0).toFixed(2));
  }
  if (
    patch.companionPose === 'auto' ||
    patch.companionPose === 'standing' ||
    patch.companionPose === 'kneeling' ||
    patch.companionPose === 'fallen' ||
    patch.companionPose === 'mounted'
  ) {
    next.companionPose = patch.companionPose;
  }
  if (typeof patch.twoFriendsMode === 'boolean') {
    next.twoFriendsMode = patch.twoFriendsMode;
  }
  if (
    patch.sceneTheme === 'forest' ||
    patch.sceneTheme === 'western' ||
    patch.sceneTheme === 'city' ||
    patch.sceneTheme === 'city_street' ||
    patch.sceneTheme === 'elevator_lobby' ||
    patch.sceneTheme === 'airplane_cabin' ||
    patch.sceneTheme === 'office_courtroom' ||
    patch.sceneTheme === 'mountain' ||
    patch.sceneTheme === 'ocean' ||
    patch.sceneTheme === 'arena' ||
    patch.sceneTheme === 'cyber' ||
    patch.sceneTheme === 'cosmic' ||
    patch.sceneTheme === 'workshop' ||
    patch.sceneTheme === 'market'
  ) {
    next.sceneTheme = patch.sceneTheme;
  }
  if (
    patch.animalEntrance === 'auto' ||
    patch.animalEntrance === 'jump_in' ||
    patch.animalEntrance === 'ambush_leap' ||
    patch.animalEntrance === 'stalk'
  ) {
    next.animalEntrance = patch.animalEntrance;
  }
  if (
    patch.heroEntrance === 'auto' ||
    patch.heroEntrance === 'jump_in' ||
    patch.heroEntrance === 'dash' ||
    patch.heroEntrance === 'walk'
  ) {
    next.heroEntrance = patch.heroEntrance;
  }
  if (
    patch.creatureType === 'auto' ||
    patch.creatureType === 'beast' ||
    patch.creatureType === 'ghost' ||
    patch.creatureType === 'horse' ||
    patch.creatureType === 'dog'
  ) {
    next.creatureType = patch.creatureType;
  }
  if (
    patch.weaponMode === 'auto' ||
    patch.weaponMode === 'longbow' ||
    patch.weaponMode === 'shotgun' ||
    patch.weaponMode === 'unarmed'
  ) {
    next.weaponMode = patch.weaponMode;
  }
  if (patch.cameraShake !== undefined) {
    next.cameraShake = Number(clampNumber(patch.cameraShake, 0, 2.0, prev.cameraShake ?? 1.0).toFixed(2));
  }

  const speedCandidate =
    patch.speedMultiplier !== undefined ? patch.speedMultiplier : patch.speed;
  if (speedCandidate !== undefined) {
    next.speedMultiplier = Number(
      clampNumber(speedCandidate, 0.7, 1.4, prev.speedMultiplier).toFixed(2)
    );
  }

  if (patch.cameraZoom !== undefined) {
    next.cameraZoom = Number(clampNumber(patch.cameraZoom, 0.85, 1.35, prev.cameraZoom).toFixed(2));
  }

  if (patch.duration !== undefined) {
    next.duration = Number(clampNumber(patch.duration, 4.0, MAX_SCENE_DURATION, prev.duration).toFixed(2));
    if (next.duration !== prev.duration && prev.duration > 0) {
      const durRatio = next.duration / prev.duration;
      if (!Array.isArray(patch.sceneShots) && Array.isArray(prev.sceneShots) && prev.sceneShots.length > 0) {
        next.sceneShots = prev.sceneShots.map((s) => ({
          ...s,
          start: Number((s.start * durRatio).toFixed(2)),
          end: Number((s.end * durRatio).toFixed(2)),
        }));
      }
      if (!Array.isArray(patch.captions) && Array.isArray(prev.captions) && prev.captions.length > 0) {
        next.captions = prev.captions.map((c) => ({
          ...c,
          start: Number((c.start * durRatio).toFixed(2)),
          end: Number((c.end * durRatio).toFixed(2)),
        }));
      }
    }
  }

  if (patch.fps === 24 || patch.fps === 30 || patch.fps === 60) {
    next.fps = patch.fps;
  }

  if (typeof patch.activeBeat === 'string' && patch.activeBeat.trim()) {
    next.activeBeat = patch.activeBeat.trim();
  }

  syncAssetFlagsAndList(next, patch);

  if (typeof patch.captionEnabled === 'boolean') {
    next.captionEnabled = patch.captionEnabled;
  }
  if (typeof patch.titleOverlayEnabled === 'boolean') {
    next.titleOverlayEnabled = patch.titleOverlayEnabled;
  }
  if (typeof patch.musicEnabled === 'boolean') {
    next.musicEnabled = patch.musicEnabled;
  }
  if (
    patch.captionStyle === 'bottom' ||
    patch.captionStyle === 'center' ||
    patch.captionStyle === 'bold'
  ) {
    next.captionStyle = patch.captionStyle;
  }
  const cleanCaptions = sanitizeCaptions(patch.captions);
  if (cleanCaptions !== null) {
    next.captions = cleanCaptions;
  }

const VALID_BG_THEMES = [
  'forest',
  'western',
  'city',
  'city_street',
  'elevator_lobby',
  'airplane_cabin',
  'office_courtroom',
  'ocean',
  'market',
  'workshop',
  'arena',
  'cyber',
  'cosmic',
  'mountain',
];
const VALID_TRANSITION_TYPES = ['cut', 'fade', 'crossfade', 'wipe', 'impact', 'whip'];

function sanitizeShotEnvironmentState(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const out = {};
  if (typeof raw.sunVisible === 'boolean') out.sunVisible = raw.sunVisible;
  if (typeof raw.skyTint === 'string' && raw.skyTint.trim()) out.skyTint = raw.skyTint.trim().slice(0, 32);
  if (raw.ambientBrightness !== undefined) {
    out.ambientBrightness = Number(clampNumber(raw.ambientBrightness, 0.05, 1.5, 1.0).toFixed(2));
  }
  if (typeof raw.weatherMode === 'string' && ['none', 'rain', 'snow', 'dust', 'embers', 'storm'].includes(raw.weatherMode)) {
    out.weatherMode = raw.weatherMode;
  }
  if (raw.weatherIntensity !== undefined) {
    out.weatherIntensity = Number(clampNumber(raw.weatherIntensity, 0, 1.5, 0.5).toFixed(2));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeShotActors(rawList) {
  if (!Array.isArray(rawList)) return undefined;
  const validRoles = ['hero', 'opponent', 'companion', 'crowd', 'prop', 'machine'];
  const list = rawList
    .slice(0, 24)
    .map((a, i) => {
      if (!a || !a.assetId) return null;
      const out = {
        instanceId: String(a.instanceId || `${a.assetId}_${i + 1}`).slice(0, 64),
        assetId: String(a.assetId).trim(),
        role: validRoles.includes(a.role) ? a.role : 'companion',
      };
      if (typeof a.label === 'string' && a.label.trim()) out.label = a.label.trim().slice(0, 48);
      if (typeof a.action === 'string' && a.action.trim()) out.action = a.action.trim().slice(0, 40);
      if (a.xPct !== undefined) out.xPct = Number(clampNumber(a.xPct, -0.2, 1.2, 0.5).toFixed(3));
      if (a.yPct !== undefined) out.yPct = Number(clampNumber(a.yPct, -0.2, 1.2, 0.78).toFixed(3));
      if (a.scale !== undefined) out.scale = Number(clampNumber(a.scale, 0.25, 4.0, 1.0).toFixed(2));
      if (a.facing === 'left' || a.facing === 'right') out.facing = a.facing;
      if (a.puppetConfig && typeof a.puppetConfig === 'object') {
        out.puppetConfig = { ...a.puppetConfig };
      }
      if (Array.isArray(a.path) && a.path.length > 0) {
        out.path = a.path.slice(0, 12).map((pt) => ({
          tPct: Number(clampNumber(pt?.tPct, 0, 1, 0).toFixed(3)),
          xPct: Number(clampNumber(pt?.xPct, -0.2, 1.2, 0.5).toFixed(3)),
          yPct: Number(clampNumber(pt?.yPct, -0.2, 1.2, 0.78).toFixed(3)),
        }));
      }
      if (Array.isArray(a.actionSequence) && a.actionSequence.length > 0) {
        out.actionSequence = a.actionSequence
          .slice(0, 12)
          .filter((st) => st && st.action)
          .map((st) => ({
            action: String(st.action).trim().slice(0, 32),
            startPct: Number(clampNumber(st.startPct, 0, 1, 0).toFixed(3)),
            endPct: Number(clampNumber(st.endPct, 0, 1, 1).toFixed(3)),
          }));
      }
      return out;
    })
    .filter(Boolean);
  return list.length > 0 ? list : undefined;
}

function sanitizeShotEventsArray(rawList, kind) {
  if (!Array.isArray(rawList) || rawList.length === 0) return undefined;
  if (kind === 'interactions') {
    const out = rawList
      .slice(0, 16)
      .filter((ev) => ev && ev.sourceId && ev.targetId)
      .map((ev) => ({
        type: String(ev.type || 'strike').slice(0, 24),
        sourceId: String(ev.sourceId).trim(),
        targetId: String(ev.targetId).trim(),
        startPct: Number(clampNumber(ev.startPct, 0, 1, 0).toFixed(3)),
        endPct: Number(clampNumber(ev.endPct, 0, 1, 1).toFixed(3)),
        ...(typeof ev.color === 'string' && ev.color.trim() ? { color: ev.color.trim().slice(0, 24) } : {}),
        ...(ev.intensity !== undefined ? { intensity: Number(clampNumber(ev.intensity, 0, 2, 1).toFixed(2)) } : {}),
      }));
    return out.length > 0 ? out : undefined;
  }
  if (kind === 'fx') {
    const out = rawList
      .slice(0, 16)
      .filter((ev) => ev && ev.fxType)
      .map((ev) => ({
        fxType: String(ev.fxType).trim().slice(0, 32),
        ...(ev.targetId ? { targetId: String(ev.targetId).trim() } : {}),
        ...(ev.xPct !== undefined ? { xPct: Number(clampNumber(ev.xPct, 0, 1, 0.5).toFixed(3)) } : {}),
        ...(ev.yPct !== undefined ? { yPct: Number(clampNumber(ev.yPct, 0, 1, 0.5).toFixed(3)) } : {}),
        startPct: Number(clampNumber(ev.startPct, 0, 1, 0).toFixed(3)),
        endPct: Number(clampNumber(ev.endPct, 0, 1, 1).toFixed(3)),
        ...(typeof ev.color === 'string' && ev.color.trim() ? { color: ev.color.trim().slice(0, 24) } : {}),
        ...(ev.intensity !== undefined ? { intensity: Number(clampNumber(ev.intensity, 0, 2, 1).toFixed(2)) } : {}),
      }));
    return out.length > 0 ? out : undefined;
  }
  const out = rawList
    .slice(0, 24)
    .filter((ev) => ev && ev.type)
    .map((ev) => ({
      type: String(ev.type).trim().slice(0, 40),
      ...(ev.assetId ? { assetId: String(ev.assetId).trim() } : {}),
      ...(ev.tPct !== undefined ? { tPct: Number(clampNumber(ev.tPct, 0, 1, 0).toFixed(3)) } : {}),
      ...(ev.startPct !== undefined ? { startPct: Number(clampNumber(ev.startPct, 0, 1, 0).toFixed(3)) } : {}),
      ...(ev.endPct !== undefined ? { endPct: Number(clampNumber(ev.endPct, 0, 1, 1).toFixed(3)) } : {}),
      ...(ev.intensity !== undefined ? { intensity: Number(clampNumber(ev.intensity, 0, 1.5, 0.8).toFixed(2)) } : {}),
      ...(ev.volume !== undefined ? { volume: Number(clampNumber(ev.volume, 0, 1.5, 0.7).toFixed(2)) } : {}),
      ...(ev.variation ? { variation: String(ev.variation).slice(0, 24) } : {}),
      ...(ev.actorId ? { actorId: String(ev.actorId).trim() } : {}),
      ...(ev.targetId ? { targetId: String(ev.targetId).trim() } : {}),
      ...(ev.triggerEvent ? { triggerEvent: String(ev.triggerEvent).slice(0, 40) } : {}),
    }));
  return out.length > 0 ? out : undefined;
}

const VALID_FOCAL_ENTITIES = ['auto', 'hero', 'opponent', 'companion', 'prop'];

  if (Array.isArray(patch.sceneShots)) {
    next.sceneShots = patch.sceneShots.slice(0, 48).map((s, idx) => {
      const shotObj = {
        scene: Number(s?.scene || idx + 1),
        shotId:
          typeof s?.shotId === 'string' && s.shotId.trim()
            ? s.shotId.trim().slice(0, 64)
            : `shot_${Number(s?.scene || idx + 1)}_${idx}`,
        locked: Boolean(s?.locked),
        start: Number(clampNumber(s?.start, 0, MAX_SCENE_DURATION, idx * 2).toFixed(2)),
        end: Number(clampNumber(s?.end, 0.2, MAX_SCENE_DURATION, idx * 2 + 2).toFixed(2)),
        camera: VALID_SHOT_CAMERAS.includes(s?.camera) ? s.camera : 'wide_establishing',
        action: String(s?.action || `Scene ${idx + 1}`).slice(0, 48),
        visualCue: String(s?.visualCue || '').slice(0, 160),
        captionText: String(s?.captionText || '').slice(0, 240),
      };
      if (Array.isArray(s?.activeAssetIds)) {
        shotObj.activeAssetIds = s.activeAssetIds
          .map((id) => String(id || '').trim())
          .filter(Boolean);
      }
      if (VALID_FOCAL_ENTITIES.includes(s?.focalEntity)) {
        shotObj.focalEntity = s.focalEntity;
      }
      if (s?.zoomStart !== undefined) {
        shotObj.zoomStart = Number(clampNumber(s.zoomStart, 0.55, 2.2, 1.0).toFixed(2));
      }
      if (s?.zoomEnd !== undefined) {
        shotObj.zoomEnd = Number(clampNumber(s.zoomEnd, 0.55, 2.2, 1.0).toFixed(2));
      }
      if (VALID_PAN_TARGETS.includes(s?.panTarget)) {
        shotObj.panTarget = s.panTarget;
      }
      if (s?.panX !== undefined) {
        shotObj.panX = Number(clampNumber(s.panX, -0.5, 0.5, 0).toFixed(3));
      }
      if (s?.panY !== undefined) {
        shotObj.panY = Number(clampNumber(s.panY, -0.5, 0.5, 0).toFixed(3));
      }
      const cleanShotEmotion = sanitizeEmotionPartial(s?.emotion);
      if (cleanShotEmotion) {
        shotObj.emotion = cleanShotEmotion;
      }
      const cleanShotLight = sanitizeLightSourcePartial(s?.lightSource);
      if (cleanShotLight) {
        shotObj.lightSource = cleanShotLight;
      }
      if (VALID_PARTICLE_MODES.includes(s?.ambientParticleMode)) {
        shotObj.ambientParticleMode = s.ambientParticleMode;
      }
      if (METAPHOR_POSES.includes(s?.heroPose)) {
        shotObj.heroPose = s.heroPose;
      }
      if (METAPHOR_POSES.includes(s?.oppPose)) {
        shotObj.oppPose = s.oppPose;
      }
      if (typeof s?.speechBubble === 'string' && s.speechBubble.trim()) {
        shotObj.speechBubble = s.speechBubble.trim().slice(0, 120);
      }
      if (typeof s?.speaker === 'string' && ['hero', 'opponent', 'companion', 'narrator'].includes(s.speaker)) {
        shotObj.speaker = s.speaker;
      }
      if (typeof s?.voice === 'string' && s.voice.trim()) {
        shotObj.voice = s.voice.trim().slice(0, 64);
      }
      if (VALID_BG_THEMES.includes(s?.bgTheme)) {
        shotObj.bgTheme = s.bgTheme;
      }
      if (typeof s?.bgAssetId === 'string' && s.bgAssetId.trim()) {
        shotObj.bgAssetId = s.bgAssetId.trim().slice(0, 96);
      }
      if (s?.cameraPath && typeof s.cameraPath === 'object') {
        shotObj.cameraPath = {
          ...(s.cameraPath.startXPct !== undefined ? { startXPct: Number(clampNumber(s.cameraPath.startXPct, 0, 1, 0.5).toFixed(3)) } : {}),
          ...(s.cameraPath.startYPct !== undefined ? { startYPct: Number(clampNumber(s.cameraPath.startYPct, 0, 1, 0.5).toFixed(3)) } : {}),
          ...(s.cameraPath.endXPct !== undefined ? { endXPct: Number(clampNumber(s.cameraPath.endXPct, 0, 1, 0.5).toFixed(3)) } : {}),
          ...(s.cameraPath.endYPct !== undefined ? { endYPct: Number(clampNumber(s.cameraPath.endYPct, 0, 1, 0.5).toFixed(3)) } : {}),
          ...(s.cameraPath.shake !== undefined ? { shake: Number(clampNumber(s.cameraPath.shake, 0, 2, 0).toFixed(2)) } : {}),
        };
      }
      if (s?.transitionIn && typeof s.transitionIn === 'object' && VALID_TRANSITION_TYPES.includes(s.transitionIn.type)) {
        shotObj.transitionIn = {
          type: s.transitionIn.type,
          ...(s.transitionIn.durationSec !== undefined
            ? { durationSec: Number(clampNumber(s.transitionIn.durationSec, 0.05, 1.5, 0.25).toFixed(2)) }
            : {}),
        };
      }
      const cleanEnv = sanitizeShotEnvironmentState(s?.environmentState);
      if (cleanEnv) shotObj.environmentState = cleanEnv;
      const cleanActors = sanitizeShotActors(s?.actors);
      if (cleanActors) shotObj.actors = cleanActors;
      const cleanInteractions = sanitizeShotEventsArray(s?.interactions, 'interactions');
      if (cleanInteractions) shotObj.interactions = cleanInteractions;
      const cleanFx = sanitizeShotEventsArray(s?.fxEvents, 'fx');
      if (cleanFx) shotObj.fxEvents = cleanFx;
      const cleanSfx = sanitizeShotEventsArray(s?.sfxEvents, 'sfx');
      if (cleanSfx) shotObj.sfxEvents = cleanSfx;
      if (s?.leftScore !== undefined) {
        shotObj.leftScore = Number(clampNumber(s.leftScore, 0, 9999, 0));
      }
      if (s?.rightScore !== undefined) {
        shotObj.rightScore = Number(clampNumber(s.rightScore, 0, 9999, 0));
      }
      if (s?.camTilt !== undefined) {
        shotObj.camTilt = Number(clampNumber(s.camTilt, -0.35, 0.35, 0).toFixed(3));
      }
      if (s?.blueprintSpec && typeof s.blueprintSpec === 'object') {
        shotObj.blueprintSpec = {
          kind: String(s.blueprintSpec.kind || 'generic').slice(0, 36),
          ...(s.blueprintSpec.loadedCount !== undefined ? { loadedCount: clampNumber(s.blueprintSpec.loadedCount, 0, 12, 5) } : {}),
          ...(typeof s.blueprintSpec.hammerDrops === 'boolean' ? { hammerDrops: s.blueprintSpec.hammerDrops } : {}),
          ...(typeof s.blueprintSpec.popped === 'boolean' ? { popped: s.blueprintSpec.popped } : {}),
          ...(typeof s.blueprintSpec.title === 'string' ? { title: s.blueprintSpec.title.slice(0, 80) } : {}),
        };
      }
      if (s?.puppetConfig && typeof s.puppetConfig === 'object') {
        shotObj.puppetConfig = { ...s.puppetConfig };
      }
      if (Array.isArray(s?.annotations) && s.annotations.length > 0) {
        shotObj.annotations = s.annotations.slice(0, 12).map((ann) => ({ ...ann }));
      }
      if (Array.isArray(s?.facialKeyframes) && s.facialKeyframes.length > 0) {
        shotObj.facialKeyframes = s.facialKeyframes.slice(0, 12).map((kf) => ({ ...kf }));
      }
      if (typeof s?.holdStill === 'boolean') {
        shotObj.holdStill = s.holdStill;
      }
      if (typeof s?.tensionHold === 'boolean') {
        shotObj.tensionHold = s.tensionHold;
      }
      shotObj.configHash = computeShotConfigHash(shotObj, next);
      return shotObj;
    });
  } else if (patch.sceneShotEdit && typeof patch.sceneShotEdit === 'object') {
    const baseShots =
      Array.isArray(prev.sceneShots) && prev.sceneShots.length > 0
        ? prev.sceneShots.map((s) => ({ ...s }))
        : getDefaultShotsForState(prev);
    const targetNum = Number(patch.sceneShotEdit.scene || 1);
    const targetIdx = Math.max(
      0,
      Math.min(
        baseShots.length - 1,
        baseShots.findIndex((s) => Number(s.scene) === targetNum) >= 0
          ? baseShots.findIndex((s) => Number(s.scene) === targetNum)
          : targetNum - 1
      )
    );
    const edited = { ...baseShots[targetIdx] };
    if (VALID_SHOT_CAMERAS.includes(patch.sceneShotEdit.camera)) {
      edited.camera = patch.sceneShotEdit.camera;
    }
    if (typeof patch.sceneShotEdit.action === 'string' && patch.sceneShotEdit.action.trim()) {
      edited.action = patch.sceneShotEdit.action.trim().slice(0, 48);
    }
    if (typeof patch.sceneShotEdit.captionText === 'string' && patch.sceneShotEdit.captionText.trim()) {
      edited.captionText = patch.sceneShotEdit.captionText.trim().slice(0, 240);
    }
    baseShots[targetIdx] = edited;
    next.sceneShots = baseShots;
  }

  if (typeof patch.ttsText === 'string') {
    next.ttsText = patch.ttsText.slice(0, 4000);
  }

  if (typeof patch.ttsVoice === 'string' && patch.ttsVoice.trim()) {
    next.ttsVoice = patch.ttsVoice.trim();
  }

  if (typeof patch.backdropImageUrl === 'string') {
    next.backdropImageUrl = patch.backdropImageUrl;
  }

  if (patch.backdropOpacity !== undefined) {
    next.backdropOpacity = clampNumber(patch.backdropOpacity, 0, 1, 0.72);
  }

  if (typeof patch.letterboxEnabled === 'boolean') {
    next.letterboxEnabled = patch.letterboxEnabled;
  }
  if (patch.letterboxAmount !== undefined) {
    next.letterboxAmount = Number(clampNumber(patch.letterboxAmount, 0.04, 0.18, prev.letterboxAmount ?? 0.11).toFixed(3));
  }
  if (patch.breathingIntensity !== undefined) {
    next.breathingIntensity = Number(clampNumber(patch.breathingIntensity, 0, 1.0, prev.breathingIntensity ?? 0.25).toFixed(2));
  }
  if (patch.lightSource && typeof patch.lightSource === 'object') {
    const cleanLight = sanitizeLightSourcePartial(patch.lightSource);
    if (cleanLight) {
      next.lightSource = { ...prev.lightSource, ...cleanLight };
    }
  }
  if (patch.vignetteStrength !== undefined) {
    next.vignetteStrength = Number(clampNumber(patch.vignetteStrength, 0, 1.0, prev.vignetteStrength ?? 0.55).toFixed(2));
  }
  if (typeof patch.rimLightEnabled === 'boolean') {
    next.rimLightEnabled = patch.rimLightEnabled;
  }
  if (typeof patch.rimLightColor === 'string' && patch.rimLightColor.trim()) {
    next.rimLightColor = patch.rimLightColor.trim().slice(0, 32);
  }
  if (VALID_PARTICLE_MODES.includes(patch.ambientParticleMode)) {
    next.ambientParticleMode = patch.ambientParticleMode;
  }
  if (patch.ambientParticleDensity !== undefined) {
    next.ambientParticleDensity = Number(clampNumber(patch.ambientParticleDensity, 0.2, 2.5, prev.ambientParticleDensity ?? 1.0).toFixed(2));
  }
  if (typeof patch.silhouetteMode === 'boolean') {
    next.silhouetteMode = patch.silhouetteMode;
  }
  if (typeof patch.accentColor === 'string' && patch.accentColor.trim()) {
    next.accentColor = patch.accentColor.trim().slice(0, 32);
  }
  if (patch.emotion && typeof patch.emotion === 'object') {
    const cleanEmotion = sanitizeEmotionPartial(patch.emotion);
    if (cleanEmotion) {
      next.emotion = { ...prev.emotion, ...cleanEmotion };
    }
  }
  if (typeof patch.cinemaKeyframesEnabled === 'boolean') {
    next.cinemaKeyframesEnabled = patch.cinemaKeyframesEnabled;
  }
  if (patch.parallaxDepth !== undefined) {
    next.parallaxDepth = Number(clampNumber(patch.parallaxDepth, 0, 1.5, prev.parallaxDepth ?? 0.35).toFixed(2));
  }
  if (typeof patch.bloomEnabled === 'boolean') {
    next.bloomEnabled = patch.bloomEnabled;
  }
  if (patch.bloomIntensity !== undefined) {
    next.bloomIntensity = Number(clampNumber(patch.bloomIntensity, 0, 1.5, prev.bloomIntensity ?? 0.65).toFixed(2));
  }
  if (patch.theatreState !== undefined) {
    next.theatreState =
      patch.theatreState && typeof patch.theatreState === 'object' ? patch.theatreState : null;
  }
  if (Array.isArray(patch.imageLayers)) {
    next.imageLayers = patch.imageLayers
      .slice(0, 12)
      .filter((item) => item && typeof item.imageUrl === 'string' && item.imageUrl.trim())
      .map((item, idx) => ({
        id: String(item.id || `layer_${idx + 1}`).slice(0, 48),
        name: String(item.name || `Image Layer ${idx + 1}`).slice(0, 64),
        imageUrl: String(item.imageUrl),
        ...(typeof item.depthMapUrl === 'string' && item.depthMapUrl.trim()
          ? { depthMapUrl: String(item.depthMapUrl) }
          : {}),
        zOrder:
          item.zOrder === 'background' || item.zOrder === 'foreground' || item.zOrder === 'midground'
            ? item.zOrder
            : 'background',
        parallaxDepth: Number(clampNumber(item.parallaxDepth, 0.2, 1.5, 0.4).toFixed(2)),
        scale: Number(clampNumber(item.scale, 0.2, 3.0, 1.0).toFixed(2)),
        offsetX: Number(clampNumber(item.offsetX, -0.8, 0.8, 0).toFixed(3)),
        offsetY: Number(clampNumber(item.offsetY, -0.8, 0.8, 0).toFixed(3)),
        opacity: Number(clampNumber(item.opacity, 0.05, 1.0, 1.0).toFixed(2)),
        motion:
          item.motion === 'breathe' || item.motion === 'drift' || item.motion === 'gallopBounce'
            ? item.motion
            : 'none',
        depthDisplacement: Number(clampNumber(item.depthDisplacement, 0, 40, 18).toFixed(1)),
      }));
  }
  if (patch.hybridFx && typeof patch.hybridFx === 'object') {
    const prevFx = prev.hybridFx || DEFAULT_HYBRID_FX;
    const rawCamp = patch.hybridFx.campfire;
    const prevCamp = prevFx.campfire || DEFAULT_HYBRID_FX.campfire;
    next.hybridFx = {
      sunbeams:
        typeof patch.hybridFx.sunbeams === 'boolean' ? patch.hybridFx.sunbeams : Boolean(prevFx.sunbeams),
      mist: typeof patch.hybridFx.mist === 'boolean' ? patch.hybridFx.mist : Boolean(prevFx.mist),
      dustMotes:
        typeof patch.hybridFx.dustMotes === 'boolean' ? patch.hybridFx.dustMotes : Boolean(prevFx.dustMotes),
      rainStreaks:
        typeof patch.hybridFx.rainStreaks === 'boolean'
          ? patch.hybridFx.rainStreaks
          : Boolean(prevFx.rainStreaks),
      campfire: {
        enabled:
          typeof rawCamp?.enabled === 'boolean' ? rawCamp.enabled : Boolean(prevCamp.enabled),
        xPct: Number(clampNumber(rawCamp?.xPct, 0.05, 0.95, prevCamp.xPct).toFixed(3)),
        yPct: Number(clampNumber(rawCamp?.yPct, 0.15, 0.95, prevCamp.yPct).toFixed(3)),
        scale: Number(clampNumber(rawCamp?.scale, 0.4, 2.5, prevCamp.scale).toFixed(2)),
        intensity: Number(clampNumber(rawCamp?.intensity, 0.2, 2.0, prevCamp.intensity).toFixed(2)),
      },
    };
  }

  if (patch.customAssetActions && typeof patch.customAssetActions === 'object') {
    const cleanedActions = { ...(prev.customAssetActions || {}) };
    for (const [k, v] of Object.entries(patch.customAssetActions)) {
      const id = String(k || '').trim().slice(0, 64);
      if (!id) continue;
      if (v === null || v === undefined || String(v).trim() === '') {
        delete cleanedActions[id];
      } else {
        cleanedActions[id] = String(v).trim().slice(0, 48);
      }
    }
    next.customAssetActions = cleanedActions;
  }

  if (Array.isArray(patch.voiceCues)) {
    next.voiceCues = patch.voiceCues
      .filter((vc) => vc && typeof vc.text === 'string' && vc.text.trim())
      .slice(0, 48)
      .map((vc) => ({
        start: Number(clampNumber(vc.start, 0, MAX_SCENE_DURATION, 0).toFixed(2)),
        end: Number(clampNumber(vc.end, 0.2, MAX_SCENE_DURATION, 2).toFixed(2)),
        text: vc.text.trim().slice(0, 280),
        ...(typeof vc.voice === 'string' && vc.voice.trim() ? { voice: vc.voice.trim().slice(0, 64) } : {}),
        ...(typeof vc.speaker === 'string' ? { speaker: String(vc.speaker).slice(0, 24) } : {}),
      }));
  }
  if (Array.isArray(patch.visualCuts)) {
    next.visualCuts = patch.visualCuts.slice(0, 64);
  }

  if (typeof patch.storyLayout === 'string' && STORY_LAYOUTS.includes(patch.storyLayout)) {
    next.storyLayout = patch.storyLayout;
  }
  if (typeof patch.storyStageCode === 'string') {
    next.storyStageCode = patch.storyStageCode.slice(0, 60000);
  }
  if (typeof patch.endingQuote === 'string') {
    next.endingQuote = patch.endingQuote.trim().slice(0, 220);
  }
  if (typeof patch.visualStyle === 'string' && VISUAL_STYLES.includes(patch.visualStyle)) {
    next.visualStyle = patch.visualStyle;
  }
  if (typeof patch.styleSkillId === 'string' && patch.styleSkillId.trim()) {
    const bible = getStyleBible(patch.styleSkillId);
    next.styleSkillId = bible.id;
    next.use3DStage = bible.use3D;
    if (patch.visualStyle === undefined) {
      next.visualStyle = 'edutainment_cutout';
    }
  }
  if (typeof patch.chiaroscuroMode === 'boolean') {
    next.chiaroscuroMode = patch.chiaroscuroMode;
  }
  if (typeof patch.leftLabel === 'string') {
    next.leftLabel = patch.leftLabel.trim().slice(0, 48);
  }
  if (typeof patch.rightLabel === 'string') {
    next.rightLabel = patch.rightLabel.trim().slice(0, 48);
  }
  if (typeof patch.metaphorTheme === 'string' && METAPHOR_THEMES.includes(patch.metaphorTheme)) {
    next.metaphorTheme = patch.metaphorTheme;
  }
  if (typeof patch.musicStyle === 'string' && MUSIC_STYLES.includes(patch.musicStyle)) {
    next.musicStyle = patch.musicStyle;
  }
  const cleanBubbles = sanitizeSpeechBubbles(patch.speechBubbles);
  if (cleanBubbles !== null) {
    next.speechBubbles = cleanBubbles;
  }
  if (patch.timelapseCounter && typeof patch.timelapseCounter === 'object') {
    const prevTc = prev.timelapseCounter || DEFAULT_TIMELAPSE_COUNTER;
    next.timelapseCounter = {
      enabled:
        typeof patch.timelapseCounter.enabled === 'boolean'
          ? patch.timelapseCounter.enabled
          : Boolean(prevTc.enabled),
      prefix:
        typeof patch.timelapseCounter.prefix === 'string'
          ? patch.timelapseCounter.prefix.slice(0, 20)
          : prevTc.prefix,
      startVal:
        patch.timelapseCounter.startVal !== undefined
          ? Number(clampNumber(patch.timelapseCounter.startVal, 0, 10000, prevTc.startVal))
          : prevTc.startVal,
      endVal:
        patch.timelapseCounter.endVal !== undefined
          ? Number(clampNumber(patch.timelapseCounter.endVal, 0, 100000, prevTc.endVal))
          : prevTc.endVal,
      unit:
        typeof patch.timelapseCounter.unit === 'string'
          ? patch.timelapseCounter.unit.slice(0, 16)
          : prevTc.unit || '',
    };
  }
  if (typeof patch.watermarkText === 'string') {
    next.watermarkText = patch.watermarkText.trim().slice(0, 48);
  }

  return next;
}

export function toggleAssetPatch(currentState, assetId, forceEnabled = null) {
  const active = Array.isArray(currentState.enabledAssetIds)
    ? currentState.enabledAssetIds.includes(assetId)
    : false;
  const shouldEnable = typeof forceEnabled === 'boolean' ? forceEnabled : !active;
  return shouldEnable
    ? { addAssetIds: [assetId] }
    : { removeAssetIds: [assetId] };
}

export function diffSceneState(prevState, nextState) {
  const diff = {};
  const scalarKeys = [
    'orientation',
    'mood',
    'storyTemplate',
    'storyTitle',
    'skinId',
    'heroColor',
    'companionColor',
    'heroScale',
    'companionScale',
    'companionPose',
    'twoFriendsMode',
    'sceneTheme',
    'animalEntrance',
    'heroEntrance',
    'creatureType',
    'weaponMode',
    'cameraShake',
    'duration',
    'hasHorse',
    'hasDog',
    'hasLantern',
    'hasBackpack',
    'hasDroppedGear',
    'speedMultiplier',
    'cameraZoom',
    'captionEnabled',
    'captionStyle',
    'visualStyle',
  ];
  for (const key of scalarKeys) {
    if (prevState[key] !== nextState[key]) {
      diff[key] = nextState[key];
    }
  }
  const prevIds = (prevState.enabledAssetIds || []).join(',');
  const nextIds = (nextState.enabledAssetIds || []).join(',');
  if (prevIds !== nextIds) {
    diff.enabledAssetIds = nextState.enabledAssetIds;
  }
  const prevCapLen = Array.isArray(prevState.captions) ? prevState.captions.length : 0;
  const nextCapLen = Array.isArray(nextState.captions) ? nextState.captions.length : 0;
  if (prevCapLen !== nextCapLen || JSON.stringify(prevState.captions) !== JSON.stringify(nextState.captions)) {
    diff.captions = nextState.captions;
  }
  if (JSON.stringify(prevState.sceneShots || []) !== JSON.stringify(nextState.sceneShots || [])) {
    diff.sceneShots = nextState.sceneShots;
  }
  if (JSON.stringify(prevState.voiceCues || []) !== JSON.stringify(nextState.voiceCues || [])) {
    diff.voiceCues = nextState.voiceCues;
  }
  return diff;
}

export function serializeSceneJson(state) {
  const clean = applyScenePatch(DEFAULT_SCENE_STATE, state);
  return JSON.stringify(clean, null, 2);
}

export function validateSceneContinuity(state) {
  const warnings = [];
  if (!state || typeof state !== 'object') return warnings;
  if (state.companionPose === 'mounted' && !state.hasHorse && !(state.enabledAssetIds || []).includes('horse')) {
    warnings.push('Mounted horseback pose requires Horse to be enabled in Scene Assets.');
  }
  if (state.captionEnabled && state.ttsText && state.ttsText.trim() && (!state.captions || state.captions.length === 0)) {
    warnings.push('Voiceover script has no timed caption cues yet.');
  }
  if (state.duration < 6 || state.duration > MAX_SCENE_DURATION) {
    warnings.push(`Duration ${state.duration}s is outside recommended 6s–${MAX_SCENE_DURATION}s bounds.`);
  }
  return warnings;
}

export function parseSceneJson(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Paste a valid JSON scene configuration first.');
  }
  const parsed = JSON.parse(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Scene JSON must be a JSON object.');
  }
  const candidate =
    parsed.sceneState && typeof parsed.sceneState === 'object' ? parsed.sceneState : parsed;
  return applyScenePatch(DEFAULT_SCENE_STATE, candidate);
}

export function computeShotConfigHash(shot, state = null) {
  const s = shot || {};
  const sigObj = {
    scene: Number(s.scene || 1),
    start: Number(s.start || 0),
    end: Number(s.end || 0),
    camera: s.camera || '',
    action: s.action || '',
    bgTheme: s.bgTheme || state?.sceneTheme || '',
    bgAssetId: s.bgAssetId || '',
    visualCue: s.visualCue || '',
    captionText: s.captionText || '',
    activeAssetIds: Array.isArray(s.activeAssetIds) ? [...s.activeAssetIds].sort() : [],
    actors: Array.isArray(s.actors) ? s.actors : [],
    blueprintSpec: s.blueprintSpec || null,
    puppetConfig: s.puppetConfig || null,
    environmentState: s.environmentState || null,
    zoomStart: s.zoomStart ?? null,
    zoomEnd: s.zoomEnd ?? null,
    dof: s.dof ?? null,
    holdStill: Boolean(s.holdStill || s.tensionHold),
    emphasisAt: s.emphasisAt ?? null,
    cameraCreepRate: 0.06,
    cameraCreepCap: 0.2,
    panTarget: s.panTarget || '',
    panX: s.panX ?? null,
    panY: s.panY ?? null,
    camTilt: s.camTilt ?? null,
    visualStyle: state?.visualStyle || 'edutainment_cutout',
    styleSkillId: state?.styleSkillId || DEFAULT_STYLE_SKILL_ID,
    mood: state?.mood || '',
    orientation: state?.orientation || '9:16',
    captionStyle: state?.captionStyle || 'bold',
    use3DStage: state?.use3DStage !== false,
  };
  const str = JSON.stringify(sigObj);
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function syncShotLocksAndHashes(shots, state = null) {
  if (!Array.isArray(shots)) return [];
  return shots.map((s, idx) => {
    const shotId =
      typeof s?.shotId === 'string' && s.shotId.trim()
        ? s.shotId.trim()
        : `shot_${Number(s?.scene || idx + 1)}_${idx}`;
    const nextHash = computeShotConfigHash(s, state);
    return {
      ...s,
      shotId,
      locked: Boolean(s?.locked && (!s?.configHash || s.configHash === nextHash)),
      configHash: nextHash,
    };
  });
}
