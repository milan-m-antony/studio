import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { rankCandidatesForRequirement } from '../director/assetSelector.js';
import { applyInvertedHullOutline, loadAndNormalizeGlb, normalizeModelQuery, normalizeResolvedModel } from './modelResolver.js';

let cachedManifest = null;
let manifestLoadPromise = null;
let cachedPresets = null;
let presetsLoadPromise = null;
let modelsLoadVersion = 0;

export function getModelsLoadVersion() {
  return modelsLoadVersion;
}
let sharedToonGradient = null;
const glbTemplateCache = new Map();
const glbLoadPromises = new Map();
const resolvedTextureCache = new Map();

const MISSING_COLORMAP_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

export function isConfirmedMissingExternalTextureUrl(url) {
  const s = String(url || '').trim();
  if (!s || s.startsWith('data:') || s.startsWith('blob:') || s.startsWith('/api/')) return false;
  return /(?:^|[\\/])Textures[\\/]colormap\.png(?:[?#].*)?$/i.test(s);
}

export function createSafeGltfLoader() {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) =>
    isConfirmedMissingExternalTextureUrl(url) ? MISSING_COLORMAP_DATA_URI : url
  );
  return new GLTFLoader(manager);
}

export function selectTextureRoleForName(matName = '') {
  const s = String(matName || '').toLowerCase();
  if (/wood|plank|timber|oak|bark|log|crate|box|barrel|deck|dock|table/.test(s)) return 'wood';
  if (/brick|furnace|oven|chimney|building|wall/.test(s)) return 'brick';
  if (/cobble|stone|rock|bridge|tower|pillar|concrete|road|pavement|courtyard|ground/.test(s)) {
    return 'cobblestone';
  }
  return null;
}

export function getResolvedTextureSync(roleKey) {
  return resolvedTextureCache.get(String(roleKey || '').toLowerCase()) || null;
}

export async function registerResolvedTextures(resolvedTextures) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return 0;
  if (!resolvedTextures || typeof resolvedTextures !== 'object') return 0;
  const loader = new THREE.TextureLoader();
  let loaded = 0;
  await Promise.all(
    Object.entries(resolvedTextures).map(
      ([roleKey, meta]) =>
        new Promise((resolve) => {
          const url = meta?.urlPath;
          if (!url) {
            resolve(null);
            return;
          }
          const cleanRole = String(meta?.id || roleKey || '').toLowerCase();
          if (resolvedTextureCache.has(cleanRole)) {
            loaded += 1;
            resolve(resolvedTextureCache.get(cleanRole));
            return;
          }
          loader.load(
            url,
            (tex) => {
              tex.wrapS = THREE.RepeatWrapping;
              tex.wrapT = THREE.RepeatWrapping;
              tex.repeat.set(2, 2);
              if ('colorSpace' in tex && THREE.SRGBColorSpace) {
                tex.colorSpace = THREE.SRGBColorSpace;
              }
              tex.needsUpdate = true;
              resolvedTextureCache.set(cleanRole, tex);
              resolvedTextureCache.set(String(roleKey || '').toLowerCase(), tex);
              loaded += 1;
              resolve(tex);
            },
            undefined,
            () => resolve(null)
          );
        })
    )
  );
  if (loaded > 0) modelsLoadVersion += 1;
  return loaded;
}

function getTwoStepToonGradient() {
  if (sharedToonGradient) return sharedToonGradient;
  const data = new Uint8Array([118, 118, 118, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 2, 1, THREE.RGBAFormat);
  tex.unpackAlignment = 4;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedToonGradient = tex;
  return tex;
}

const MUTED_PALETTE_BY_NAME = [
  { re: /wood|plank|timber|oak|bark|log|crate|box|barrel/i, hex: 0x7c5338 },
  { re: /stone|rock|brick|cobble|wall|tower|pillar|concrete|bridge/i, hex: 0x78716c },
  { re: /roof|tile|shingle|terracotta/i, hex: 0x8c4a3e },
  { re: /grass|leaf|foliage|tree|bush|hedge|pine/i, hex: 0x4d7c4f },
  { re: /metal|iron|steel|gate|armor|frame/i, hex: 0x52525b },
  { re: /gold|brass|yellow|taxi|sand/i, hex: 0xc29b48 },
  { re: /red|crimson|banner|firetruck|ambulance/i, hex: 0xa64444 },
  { re: /blue|water|police|window|glass/i, hex: 0x4b779e },
  { re: /road|asphalt|pavement|dark/i, hex: 0x3f3f46 },
];

export function muteToToonPalette(colorLike, matName = '') {
  let c = null;
  for (const rule of MUTED_PALETTE_BY_NAME) {
    if (rule.re.test(matName)) {
      c = new THREE.Color(rule.hex);
      break;
    }
  }
  if (!c) {
    c = colorLike instanceof THREE.Color ? colorLike.clone() : new THREE.Color(colorLike || 0x9ca3af);
  }
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(0.62, hsl.s * 0.78), Math.min(0.82, Math.max(0.16, hsl.l)));
  return c;
}

export function applyMutedToonMaterials(rootObj) {
  if (!rootObj || typeof rootObj.traverse !== 'function') return rootObj;
  const grad = getTwoStepToonGradient();
  rootObj.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    const orig = child.material;
    const list = Array.isArray(orig) ? orig : [orig];
    const next = list.map((m) => {
      const matName = String(m?.name || child.name || '');
      const col = muteToToonPalette(m?.color, matName);
      const role = selectTextureRoleForName(matName);
      const roleTex = role ? getResolvedTextureSync(role) : null;
      const preservedMap = m?.map && m.map.image ? m.map : null;
      return new THREE.MeshToonMaterial({
        color: roleTex || preservedMap ? new THREE.Color(0xe2e8f0).lerp(col, 0.35) : col,
        map: preservedMap || roleTex || null,
        gradientMap: grad,
      });
    });
    child.material = Array.isArray(orig) ? next : next[0];
  });
  return rootObj;
}

export function setSetPresets(presetsObj) {
  cachedPresets = presetsObj && typeof presetsObj === 'object' ? presetsObj : {};
  return cachedPresets;
}

export function getSetPresetsSync() {
  return cachedPresets && typeof cachedPresets === 'object' ? cachedPresets : {};
}

export async function loadSetPresets(explicitPresets = null) {
  if (explicitPresets && typeof explicitPresets === 'object') {
    return setSetPresets(explicitPresets);
  }
  if (cachedPresets && Object.keys(cachedPresets).length > 0) return cachedPresets;
  if (typeof fetch !== 'function' || typeof window === 'undefined') {
    return {};
  }
  if (!presetsLoadPromise) {
    presetsLoadPromise = fetch('/models/setPresets.json')
      .then((res) => (res.ok ? res.json() : {}))
      .then((json) => setSetPresets(json))
      .catch(() => setSetPresets({}));
  }
  return presetsLoadPromise;
}

export const PRESET_IDS = [
  'town_day',
  'town_golden',
  'home_interior',
  'office',
  'school_hall',
  'countryside_river_bridge',
  'castle_courtyard',
  'workshop_lab',
  'pirate_ship_deck',
];

const BUILTIN_PRESET_TAGS = {
  town_day: ['town', 'city', 'street', 'suburban', 'commercial', 'day', 'urban', 'road'],
  town_golden: ['town', 'western', 'frontier', 'market', 'golden', 'sunset', 'street'],
  home_interior: ['home', 'house', 'room', 'bedroom', 'living', 'interior', 'indoor'],
  office: ['office', 'work', 'desk', 'corporate', 'meeting', 'courtroom', 'computer'],
  school_hall: ['school', 'classroom', 'hall', 'lecture', 'library', 'study', 'academy'],
  countryside_river_bridge: ['bridge', 'river', 'countryside', 'nature', 'crossing', 'suspension', 'soldier', 'march', 'rural', 'water'],
  castle_courtyard: ['castle', 'medieval', 'fortress', 'courtyard', 'king', 'knight', 'gate', 'tower'],
  workshop_lab: ['workshop', 'lab', 'factory', 'science', 'experiment', 'engineering', 'machine', 'invention'],
  pirate_ship_deck: ['pirate', 'ship', 'navy', 'ocean', 'sea', 'cannon', 'cannonball', 'frigate', 'deck', 'sailor', 'fort', 'coastal', 'barrel'],
};

export function presetToSceneTheme(presetId) {
  switch (presetId) {
    case 'town_day': return 'city_street';
    case 'town_golden': return 'western';
    case 'home_interior': return 'workshop';
    case 'office': return 'office_courtroom';
    case 'school_hall': return 'classroom_hall';
    case 'countryside_river_bridge': return 'countryside_river_bridge';
    case 'castle_courtyard': return 'castle';
    case 'workshop_lab': return 'workshop';
    case 'pirate_ship_deck': return 'ocean_ship';
    default: return 'town_day';
  }
}

export function selectPresetForStory(storyText, presetsOverride = null) {
  const presets = presetsOverride && typeof presetsOverride === 'object'
    ? presetsOverride
    : getSetPresetsSync();
  const ids = Object.keys(presets).length > 0 ? Object.keys(presets) : PRESET_IDS;
  const pseudoCatalog = ids.map((id) => ({
    id,
    name: id.replace(/_/g, ' '),
    assetRole: 'background',
    tags: Array.isArray(presets[id]?.tags) ? presets[id].tags : (BUILTIN_PRESET_TAGS[id] || [id]),
    description: `${id.replace(/_/g, ' ')} 3d environment preset`,
  }));
  const ranked = rankCandidatesForRequirement(
    { canonicalKey: 'set_preset', assetRole: 'background', label: String(storyText || ''), promptHint: String(storyText || '') },
    pseudoCatalog
  );
  if (ranked.length > 0 && ranked[0].semanticScore > 0) {
    return ranked[0].asset.id;
  }
  return ids.includes('town_day') ? 'town_day' : ids[0];
}

export function getSetPresetById(presetId, propsOverride = null) {
  const presets = getSetPresetsSync();
  const raw = presets[presetId];
  const base = raw && typeof raw === 'object'
    ? {
        ground: raw.ground || '#64748b',
        skyPreset: raw.skyPreset || 'day',
        fogColor: raw.fogColor || 'horizon',
        structures: Array.isArray(raw.structures) ? raw.structures.map((s) => ({ ...s, pos: [...(s.pos || [0, 0, 0])] })) : [],
        props: Array.isArray(raw.props) ? raw.props.map((p) => ({ ...p, pos: [...(p.pos || [0, 0, 0])] })) : [],
      }
    : getBiomeSetSpec(presetToSceneTheme(presetId), 'day');

  if (Array.isArray(propsOverride) && propsOverride.length > 0) {
    const manifestIds = new Set(getModelManifestSync().map((m) => m.id));
    propsOverride.slice(0, 6).forEach((kitId, idx) => {
      if (typeof kitId !== 'string' || !kitId.trim()) return;
      if (manifestIds.size > 0 && !manifestIds.has(kitId)) return;
      const side = idx % 2 === 0 ? -1 : 1;
      base.props.push({
        kit: kitId,
        pos: [side * (3.0 + (idx % 3) * 1.4), 0, -1.5 - Math.floor(idx / 2) * 1.8],
        rotY: side * 0.3,
        scale: 1.1,
      });
    });
  }
  return base;
}

export function setModelManifest(entries) {
  cachedManifest = Array.isArray(entries) ? entries.filter((e) => e && e.id && e.file) : [];
  return cachedManifest;
}

export function getModelManifestSync() {
  return Array.isArray(cachedManifest) ? cachedManifest : [];
}

export async function loadModelManifest(explicitEntries = null) {
  if (Array.isArray(explicitEntries)) {
    return setModelManifest(explicitEntries);
  }
  if (Array.isArray(cachedManifest)) return cachedManifest;
  if (typeof fetch !== 'function' || typeof window === 'undefined') {
    return [];
  }
  if (!manifestLoadPromise) {
    manifestLoadPromise = fetch('/models/_manifest.json')
      .then((res) => (res.ok ? res.json() : []))
      .then((json) => setModelManifest(json))
      .catch(() => setModelManifest([]));
  }
  return manifestLoadPromise;
}

export function extractKitIdsFromSetSpec(setSpec) {
  if (!setSpec || typeof setSpec !== 'object') return [];
  const ids = new Set();
  for (const arr of [setSpec.structures, setSpec.props]) {
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (item && typeof item.kit === 'string' && item.kit.trim()) {
        ids.add(item.kit.trim());
      }
    }
  }
  return Array.from(ids);
}

export async function preloadSetModels(setSpecsOrIds = [], manifestOverride = null) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return 0;
  const manifest = Array.isArray(manifestOverride)
    ? manifestOverride
    : await loadModelManifest();
  const byId = new Map(manifest.map((m) => [m.id, m]));

  const neededIds = new Set();
  const list = Array.isArray(setSpecsOrIds) ? setSpecsOrIds : [setSpecsOrIds];
  for (const item of list) {
    if (typeof item === 'string') neededIds.add(item);
    else if (item && typeof item === 'object') {
      for (const k of extractKitIdsFromSetSpec(item)) neededIds.add(k);
    }
  }

  const loader = createSafeGltfLoader();
  let loaded = 0;
  await Promise.all(
    Array.from(neededIds).map(async (id) => {
      if (glbTemplateCache.has(id)) {
        loaded += 1;
        return;
      }
      const entry = byId.get(id);
      if (!entry || !entry.file) return;
      if (!glbLoadPromises.has(id)) {
        const p = new Promise((resolve) => {
          loader.load(
            entry.file,
            (gltf) => {
              const sceneRoot = gltf?.scene || new THREE.Group();
              applyMutedToonMaterials(sceneRoot);
              normalizeResolvedModel(sceneRoot, { normalizeScale: false, applyOutline: true });
              glbTemplateCache.set(id, sceneRoot);
              modelsLoadVersion += 1;
              resolve(sceneRoot);
            },
            undefined,
            () => resolve(null)
          );
        });
        glbLoadPromises.set(id, p);
      }
      const res = await glbLoadPromises.get(id);
      if (res) loaded += 1;
    })
  );
  return loaded;
}

/**
 * Loads & registers dynamically resolved CC0 / Poly-Pizza `.glb` models into `glbTemplateCache`
 * with `#1c1917` Inverted-Hull comic outlines and `y = 0` ground anchoring.
 * @param {Record<string, { id?: string, keyword?: string, urlPath?: string }>} resolvedItems
 * @returns {Promise<number>}
 */
export async function registerResolvedModelTemplates(resolvedItems) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return 0;
  if (!resolvedItems || typeof resolvedItems !== 'object') return 0;
  let loadedCount = 0;
  await Promise.all(
    Object.entries(resolvedItems).map(async ([kw, meta]) => {
      if (!meta?.urlPath) return;
      const tpl = await loadAndNormalizeGlb(meta.urlPath, { normalizeScale: true, applyOutline: true });
      if (!tpl) return;
      const idKey = String(meta.id || '').trim();
      const kwKey = normalizeModelQuery(meta.keyword || kw);
      if (idKey) glbTemplateCache.set(idKey, tpl);
      if (kwKey) glbTemplateCache.set(kwKey, tpl);
      if (kw) glbTemplateCache.set(String(kw).trim(), tpl);
      loadedCount += 1;
    })
  );
  if (loadedCount > 0) modelsLoadVersion += 1;
  return loadedCount;
}

export function findNearestKitId(unknownIdOrQuery, manifest = getModelManifestSync()) {
  if (!Array.isArray(manifest) || manifest.length === 0) return null;
  const query = String(unknownIdOrQuery || '').toLowerCase();
  const exact = manifest.find((m) => m.id === query);
  if (exact) return exact.id;

  const qTokens = new Set(query.split(/[^a-z0-9]+/).filter((w) => w.length >= 2));
  let best = null;
  let bestScore = 0;
  for (const entry of manifest) {
    const entryTokens = new Set([
      ...String(entry.id || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2),
      ...(Array.isArray(entry.tags) ? entry.tags.map((t) => String(t).toLowerCase()).filter((w) => w.length >= 2) : []),
    ]);
    let score = 0;
    for (const tok of qTokens) {
      if (entryTokens.has(tok)) score += 3;
      else {
        for (const et of entryTokens) {
          if (et.includes(tok) || tok.includes(et)) {
            score += 1;
            break;
          }
        }
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }
  return best ? best.id : null;
}

/**
 * Sight-line culler: removes/hides any prop or structure within `minDistM` (default 2m)
 * of any camera-to-target ray so lens foregrounds never block the subject.
 */
export function cullSightLineObstructions(group, cameraPos, targetPos = [0, 1.4, 0], minDistM = 2.0) {
  if (!group || !Array.isArray(cameraPos)) return 0;
  const camV = new THREE.Vector3(Number(cameraPos[0]) || 0, Number(cameraPos[1]) || 2, Number(cameraPos[2]) || 8);
  const tgtV = new THREE.Vector3(Number(targetPos[0]) || 0, Number(targetPos[1]) || 1.4, Number(targetPos[2]) || 0);
  const seg = tgtV.clone().sub(camV);
  const segLenSq = seg.lengthSq();
  if (segLenSq < 1e-5) return 0;

  let culled = 0;
  for (const child of [...(group.children || [])]) {
    if (child?.userData?.isGround) continue;
    child.visible = true;
    const p = child.position;
    if (!p) continue;
    const toObj = p.clone().sub(camV);
    const t = Math.max(0, Math.min(1, toObj.dot(seg) / segLenSq));
    // Only cull objects strictly between the camera and the target (not behind target)
    if (t <= 0.02 || t >= 0.92) continue;
    const closest = camV.clone().addScaledVector(seg, t);
    const dist = p.distanceTo(closest);
    if (dist < minDistM) {
      child.visible = false;
      culled += 1;
    }
  }
  return culled;
}

const BIOME_SET_PRESETS = {
  western: {
    ground: '#c8a26d',
    skyPreset: 'day',
    fogColor: 'horizon',
    structures: [
      { kit: 'city_building_small_a', pos: [-6.5, 0, -4.0], rotY: 0.2, scale: 1.5 },
      { kit: 'city_building_small_b', pos: [6.5, 0, -4.5], rotY: -0.22, scale: 1.5 },
      { kit: 'city_road_straight', pos: [0, 0, 0], rotY: 0, scale: 2.2 },
    ],
    props: [
      { kit: 'car_box', pos: [-3.4, 0, 1.2], rotY: 0.3, scale: 0.9 },
      { kit: 'castle_rocks_small', pos: [4.2, 0, 1.5], rotY: -0.4, scale: 1.2 },
    ],
  },
  city: {
    ground: '#64748b',
    skyPreset: 'day',
    fogColor: 'horizon',
    structures: [
      { kit: 'city_building_small_c', pos: [-7.0, 0, -5.0], rotY: 0.12, scale: 1.8 },
      { kit: 'city_building_small_d', pos: [7.0, 0, -5.0], rotY: -0.12, scale: 1.8 },
      { kit: 'city_road_straight_lightposts', pos: [0, 0, 0], rotY: 0, scale: 2.2 },
    ],
    props: [
      { kit: 'car_taxi', pos: [-3.5, 0, -1.8], rotY: 1.57, scale: 1.0 },
      { kit: 'city_pavement_fountain', pos: [4.2, 0, -2.5], rotY: 0, scale: 1.1 },
    ],
  },
  castle: {
    ground: '#78716c',
    skyPreset: 'golden',
    fogColor: 'horizon',
    structures: [
      { kit: 'castle_gate', pos: [0, 0, -7.5], rotY: 0, scale: 1.8 },
      { kit: 'castle_tower_square_base', pos: [-6.5, 0, -6.5], rotY: 0, scale: 1.6 },
      { kit: 'castle_tower_square_base', pos: [6.5, 0, -6.5], rotY: 0, scale: 1.6 },
    ],
    props: [
      { kit: 'castle_flag_banner_long', pos: [-3.0, 0, -5.0], rotY: 0, scale: 1.2 },
      { kit: 'castle_rocks_large', pos: [5.5, 0, 1.0], rotY: 0.4, scale: 1.2 },
    ],
  },
  forest: {
    ground: '#4d7c4f',
    skyPreset: 'day',
    fogColor: 'horizon',
    structures: [
      { kit: 'city_grass_trees_tall', pos: [-6.0, 0, -5.5], rotY: 0.3, scale: 1.8 },
      { kit: 'city_grass_trees', pos: [6.2, 0, -5.0], rotY: -0.3, scale: 1.7 },
    ],
    props: [
      { kit: 'castle_rocks_large', pos: [-3.5, 0, -2.0], rotY: 0.5, scale: 1.3 },
      { kit: 'castle_bridge_straight', pos: [0, 0, -4.5], rotY: 0, scale: 1.4 },
    ],
  },
  ocean_ship: {
    ground: '#0369a1',
    skyPreset: 'golden',
    fogColor: 'horizon',
    structures: [],
    props: [],
  },
};

export function getBiomeSetSpec(themeKey = 'western', moodKey = 'day') {
  const base = BIOME_SET_PRESETS[themeKey] || BIOME_SET_PRESETS.western;
  const mood = String(moodKey || '').toLowerCase();
  const skyPreset = /night|midnight|dark|moon/.test(mood)
    ? 'night'
    : /gold|sunset|dawn|warm|fire/.test(mood)
    ? 'golden'
    : base.skyPreset || 'day';
  return {
    ground: base.ground,
    skyPreset,
    fogColor: base.fogColor || 'horizon',
    structures: base.structures.map((s) => ({ ...s, pos: [...s.pos] })),
    props: base.props.map((p) => ({ ...p, pos: [...p.pos] })),
  };
}

function instantiateKitObject(item, manifestById) {
  const kitId = String(item?.kit || '').trim();
  const tpl = glbTemplateCache.get(kitId);
  let obj;
  if (tpl) {
    obj = tpl.clone(true);
  } else {
    const entry = manifestById.get(kitId);
    const w = Array.isArray(entry?.footprintM) ? Number(entry.footprintM[0]) || 1.4 : 1.4;
    const h = Number(entry?.heightM) || 1.6;
    const d = Array.isArray(entry?.footprintM) ? Number(entry.footprintM[1]) || 1.4 : 1.4;
    obj = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshToonMaterial({
        color: muteToToonPalette(0x9ca3af, kitId),
        gradientMap: getTwoStepToonGradient(),
      })
    );
    obj.castShadow = true;
    obj.receiveShadow = true;
    applyInvertedHullOutline(obj);
    obj.position.y = h * 0.5;
  }
  const pos = Array.isArray(item?.pos) ? item.pos : [0, 0, 0];
  const sc = Number(item?.scale) > 0 ? Number(item.scale) : 1.0;
  obj.position.set(Number(pos[0]) || 0, Number(pos[1]) || obj.position.y || 0, Number(pos[2]) || 0);
  obj.rotation.y = Number(item?.rotY) || 0;
  obj.scale.setScalar(sc);
  obj.userData.kitId = kitId;
  return obj;
}

export function buildSet(setSpec, options = {}) {
  const spec = setSpec && typeof setSpec === 'object' ? setSpec : getBiomeSetSpec('western', 'day');
  const manifest = Array.isArray(options.manifest) ? options.manifest : getModelManifestSync();
  const manifestById = new Map(manifest.map((m) => [m.id, m]));

  const group = new THREE.Group();
  const groundTex = getResolvedTextureSync('cobblestone') || getResolvedTextureSync('wood');
  let groundMap = null;
  if (groundTex && typeof groundTex.clone === 'function') {
    groundMap = groundTex.clone();
    groundMap.wrapS = THREE.RepeatWrapping;
    groundMap.wrapT = THREE.RepeatWrapping;
    groundMap.repeat.set(14, 14);
    groundMap.needsUpdate = true;
  }
  const groundMat = new THREE.MeshToonMaterial({
    color: groundMap
      ? new THREE.Color(0xffffff).lerp(muteToToonPalette(spec.ground || '#64748b', 'ground'), 0.45)
      : muteToToonPalette(spec.ground || '#64748b', 'ground'),
    map: groundMap,
    gradientMap: getTwoStepToonGradient(),
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.userData.isGround = true;
  group.add(ground);

  const horizonPath = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 60),
    new THREE.MeshToonMaterial({
      color: new THREE.Color(spec.ground || '#64748b').multiplyScalar(0.68),
      gradientMap: getTwoStepToonGradient(),
    })
  );
  horizonPath.rotation.x = -Math.PI / 2;
  horizonPath.position.y = 0.008;
  horizonPath.receiveShadow = true;
  horizonPath.userData.isGround = true;
  group.add(horizonPath);

  for (const item of Array.isArray(spec.structures) ? spec.structures : []) {
    group.add(instantiateKitObject(item, manifestById));
  }
  for (const item of Array.isArray(spec.props) ? spec.props : []) {
    group.add(instantiateKitObject(item, manifestById));
  }

  if (Array.isArray(options.cameraPos)) {
    cullSightLineObstructions(group, options.cameraPos, options.targetPos || [0, 1.4, 0], options.minSightDistM ?? 2.0);
  }

  return {
    group,
    skyPreset: spec.skyPreset || 'day',
    fogColor: spec.fogColor || 'horizon',
    ground: spec.ground || '#9ca3af',
  };
}
