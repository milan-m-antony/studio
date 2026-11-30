import { VALID_MOODS } from './moods.js';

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

export const DEFAULT_SCENE_STATE = Object.freeze({
  orientation: '9:16',
  mood: 'forest_calm',
  storyTitle: 'Forest Rescue',
  storyTemplate: 'rescue',
  hasHorse: true,
  hasDog: false,
  hasLantern: true,
  hasBackpack: true,
  hasDroppedGear: true,
  enabledAssetIds: ['horse', 'lantern', 'backpack', 'dropped_gear'],
  skinId: 'default',
  heroColor: '',
  companionColor: '',
  heroScale: 1.0,
  companionScale: 1.0,
  companionPose: 'auto',
  twoFriendsMode: false,
  sceneTheme: 'forest',
  speedMultiplier: 1.0,
  cameraZoom: 1.0,
  duration: 12.0,
  fps: 30,
  activeBeat: 'Travel',
  captionEnabled: true,
  captionStyle: 'bottom',
  titleOverlayEnabled: false,
  musicEnabled: true,
  captions: [],
  ttsText: '',
  ttsVoice: 'auto',
});

export function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function getBeatsForTemplate(template = 'rescue', duration = 12.0) {
  const list = TEMPLATE_BEATS[template] || TEMPLATE_BEATS.rescue;
  const dur = clampNumber(duration, 4.0, 180.0, 12.0);
  const ratio = dur / 12.0;
  return list.map((b) => ({
    ...b,
    time: Number((b.time * ratio).toFixed(2)),
  }));
}

export function getBeatAtTime(seconds, template = 'rescue', duration = 12.0) {
  const beats = getBeatsForTemplate(template, duration);
  const t = clampNumber(seconds, 0, clampNumber(duration, 4.0, 180.0, 12.0), 0);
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

function syncAssetFlagsAndList(state, patch) {
  const ids = new Set(Array.isArray(state.enabledAssetIds) ? state.enabledAssetIds : []);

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
}

function sanitizeCaptions(rawList) {
  if (!Array.isArray(rawList)) return null;
  const cleaned = [];
  for (const item of rawList.slice(0, 40)) {
    if (!item || typeof item !== 'object') continue;
    const text = String(item.text || '').trim();
    if (!text) continue;
    const start = clampNumber(item.start, 0, 180, 0);
    const end = clampNumber(item.end, start + 0.25, 180, start + 2.5);
    cleaned.push({
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      text: text.slice(0, 140),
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
    patch.sceneTheme === 'arena' ||
    patch.sceneTheme === 'cyber' ||
    patch.sceneTheme === 'cosmic'
  ) {
    next.sceneTheme = patch.sceneTheme;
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
    next.duration = Number(clampNumber(patch.duration, 4.0, 180.0, prev.duration).toFixed(2));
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

  if (typeof patch.ttsText === 'string') {
    next.ttsText = patch.ttsText.slice(0, 600);
  }

  if (typeof patch.ttsVoice === 'string' && patch.ttsVoice.trim()) {
    next.ttsVoice = patch.ttsVoice.trim();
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
  if (state.duration < 6 || state.duration > 180) {
    warnings.push(`Duration ${state.duration}s is outside recommended 6s–180s bounds.`);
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
