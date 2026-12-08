import * as theatreCore from '@theatre/core';

const { getProject, types } = theatreCore;

let cachedProject = null;
let cachedSheet = null;
let cameraObj = null;
let lightingObj = null;
let emotionObj = null;
let lastImportedStateSig = '';
let studioInstance = null;
let studioInitialized = false;

function rgbaToCss(val, fallback) {
  if (!val || typeof val !== 'object') return fallback;
  const r = Math.round(Math.max(0, Math.min(1, Number(val.r) || 0)) * 255);
  const g = Math.round(Math.max(0, Math.min(1, Number(val.g) || 0)) * 255);
  const b = Math.round(Math.max(0, Math.min(1, Number(val.b) || 0)) * 255);
  const a = Math.max(0, Math.min(1, val.a !== undefined ? Number(val.a) : 1));
  if (a >= 0.995) {
    return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  }
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

function ensureTheatreObjects(initialState = null) {
  const sig = initialState ? JSON.stringify(initialState) : '';
  if (!cachedProject || (sig && sig !== lastImportedStateSig)) {
    lastImportedStateSig = sig;
    cachedProject = getProject('StudioCinemaProject', initialState ? { state: initialState } : undefined);
    cachedSheet = cachedProject.sheet('MainScene');

    cameraObj = cachedSheet.object('Cinema Camera', {
      panX: types.number(0, { range: [-0.5, 0.5] }),
      panY: types.number(0, { range: [-0.5, 0.5] }),
      zoom: types.number(1.0, { range: [0.6, 2.2] }),
      parallaxDepth: types.number(0.35, { range: [0, 1.5] }),
      handheldBreathing: types.number(0.25, { range: [0, 1.0] }),
      letterbox: types.boolean(false),
    });

    lightingObj = cachedSheet.object('Motivated Lighting', {
      lightEnabled: types.boolean(false),
      lightX: types.number(0.72, { range: [0, 1] }),
      lightY: types.number(0.38, { range: [0, 1] }),
      lightColor: types.rgba({ r: 251 / 255, g: 191 / 255, b: 36 / 255, a: 1 }),
      lightRadius: types.number(0.52, { range: [0.1, 1.2] }),
      lightIntensity: types.number(0.65, { range: [0, 1.5] }),
      flicker: types.boolean(true),
      rimLight: types.boolean(false),
      vignette: types.number(0.55, { range: [0, 1] }),
    });

    emotionObj = cachedSheet.object('Hero Emotion & Silhouette', {
      silhouetteMode: types.boolean(false),
      accentColor: types.rgba({ r: 239 / 255, g: 68 / 255, b: 68 / 255, a: 1 }),
      eyebrowTilt: types.number(0, { range: [-1, 1] }),
      headDroop: types.number(0, { range: [0, 1] }),
      shoulderSlump: types.number(0, { range: [0, 1] }),
      breathingPace: types.number(1.0, { range: [0.3, 2.5] }),
    });
  }
  return { project: cachedProject, sheet: cachedSheet };
}

/**
 * Synchronously evaluates Theatre.js keyframes at timestamp `t` (seconds).
 * Returns null if `state.cinemaKeyframesEnabled` is false.
 */
export function getTheatreValuesAtTime(t, state) {
  if (!state || !state.cinemaKeyframesEnabled) return null;
  try {
    const { sheet } = ensureTheatreObjects(state.theatreState || null);
    if (!sheet) return null;
    sheet.sequence.position = Math.max(0, Number(t) || 0);

    const cam = cameraObj?.value || {};
    const lit = lightingObj?.value || {};
    const emo = emotionObj?.value || {};

    return {
      camera: {
        panX: Number(cam.panX) || 0,
        panY: Number(cam.panY) || 0,
        zoom: Number.isFinite(Number(cam.zoom)) ? Number(cam.zoom) : 1.0,
        parallaxDepth: Number.isFinite(Number(cam.parallaxDepth)) ? Number(cam.parallaxDepth) : 0.35,
        handheldBreathing: Number.isFinite(Number(cam.handheldBreathing)) ? Number(cam.handheldBreathing) : 0.25,
        letterbox: Boolean(cam.letterbox),
      },
      lighting: {
        enabled: Boolean(lit.lightEnabled),
        xPct: Number.isFinite(Number(lit.lightX)) ? Number(lit.lightX) : 0.72,
        yPct: Number.isFinite(Number(lit.lightY)) ? Number(lit.lightY) : 0.38,
        color: rgbaToCss(lit.lightColor, '#fbbf24'),
        radius: Number.isFinite(Number(lit.lightRadius)) ? Number(lit.lightRadius) : 0.52,
        intensity: Number.isFinite(Number(lit.lightIntensity)) ? Number(lit.lightIntensity) : 0.65,
        flicker: Boolean(lit.flicker),
        rimLight: Boolean(lit.rimLight),
        vignette: Number.isFinite(Number(lit.vignette)) ? Number(lit.vignette) : 0.55,
      },
      emotion: {
        silhouetteMode: Boolean(emo.silhouetteMode),
        accentColor: rgbaToCss(emo.accentColor, '#ef4444'),
        eyebrowTilt: Number(emo.eyebrowTilt) || 0,
        headDroop: Number(emo.headDroop) || 0,
        shoulderSlump: Number(emo.shoulderSlump) || 0,
        breathingPace: Number.isFinite(Number(emo.breathingPace)) ? Number(emo.breathingPace) : 1.0,
      },
    };
  } catch {
    return null;
  }
}

export async function toggleTheatreStudio(visible, initialState = null) {
  if (typeof window === 'undefined') return false;
  ensureTheatreObjects(initialState);
  if (!studioInstance) {
    const mod = await import('@theatre/studio');
    studioInstance = mod.default || mod;
  }
  if (!studioInitialized) {
    studioInstance.initialize();
    studioInitialized = true;
  }
  if (visible) {
    studioInstance.ui.restore();
  } else {
    studioInstance.ui.hide();
  }
  return visible;
}

export function exportTheatreState() {
  if (!studioInstance || !cachedProject) return null;
  try {
    return studioInstance.createContentOfSaveFile('StudioCinemaProject');
  } catch {
    return null;
  }
}

export function importTheatreState(savedState) {
  if (!savedState || typeof savedState !== 'object') return;
  lastImportedStateSig = '';
  ensureTheatreObjects(savedState);
}
