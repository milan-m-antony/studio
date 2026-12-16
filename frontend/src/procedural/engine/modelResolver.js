/**
 * Automatic Open-Source 3D `.glb` Model & Texture Resolver (`modelResolver.js`).
 *
 * 1. Zero-Key CC0 Core: checks `assets/models/` first, auto-downloads/unzips official
 *    Kenney.nl CC0 packs (`pirate_kit`, `city_kit`, `castle_kit`), and queries Poly Haven's
 *    open CC0 API for props & `wood`/`brick`/`cobblestone` textures.
 * 2. Optional `POLY_PIZZA_API_KEY` Search: queries `https://api.poly.pizza/v1.1/`
 *    (`x-auth-token` header) via backend, prioritizing CC0 models and writing any CC-BY
 *    attribution to `exports/credits.txt`.
 * 3. Auto-Normalize & Comic Outlines: loads `.glb` via `THREE.GLTFLoader`, normalizes
 *    scale & ground anchor (`y = 0`), enables `castShadow`/`receiveShadow`, and applies
 *    our `#1c1917` Inverted-Hull comic outline so 3D props match Bean-Character puppets.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const API_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE) || '';

export const COMIC_OUTLINE_HEX = 0x1c1917;
export const DEFAULT_KENNEY_PACKS = ['pirate_kit', 'city_kit', 'castle_kit'];
export const DEFAULT_POLYHAVEN_TEXTURES = ['wood', 'brick', 'cobblestone'];

const resolvedGlbCache = new Map();
const resolvedGlbPromises = new Map();

/**
 * Normalizes a raw prop or texture keyword into a clean lowercase slug.
 * @param {string} rawQuery
 * @returns {string}
 */
export function normalizeModelQuery(rawQuery) {
  return String(rawQuery || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_ ]+/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Extracts needed 3D prop keywords, Kenney packs, and Poly Haven texture keys from a storyboard.
 * @param {Record<string, any>} storyboard
 * @returns {{ keywords: string[], textures: string[], packs: string[] }}
 */
export function extractStoryboardModelNeeds(storyboard) {
  const keywords = new Set();
  const textures = new Set();
  const packs = new Set();

  const textBlob = [
    storyboard?.title || '',
    storyboard?.sceneTheme || '',
    storyboard?.narrationScript || '',
    ...(Array.isArray(storyboard?.sceneShots)
      ? storyboard.sceneShots.map((s) => `${s?.visualCue || ''} ${s?.setPreset || ''} ${s?.action || ''}`)
      : []),
  ]
    .join(' ')
    .toLowerCase();

  if (/\b(pirate|ship|cannon|frigate|navy|ocean|sea|barrel|treasure)\b/.test(textBlob)) {
    packs.add('pirate_kit');
  }
  if (/\b(city|street|town|saloon|market|shop|building|road)\b/.test(textBlob)) {
    packs.add('city_kit');
  }
  if (/\b(castle|fort|knight|medieval|bridge|tower|stone)\b/.test(textBlob)) {
    packs.add('castle_kit');
  }

  if (/\b(wood|plank|deck|barrel|crate|saloon|ship|table)\b/.test(textBlob)) {
    textures.add('wood');
  }
  if (/\b(brick|wall|chimney|furnace|oven|fort)\b/.test(textBlob)) {
    textures.add('brick');
  }
  if (/\b(cobble|cobblestone|street|alley|castle|courtyard|plaza)\b/.test(textBlob)) {
    textures.add('cobblestone');
  }

  if (Array.isArray(storyboard?.neededAssets)) {
    for (const item of storyboard.neededAssets) {
      const role = String(item?.assetRole || '').toLowerCase();
      if (role === 'equipment' || role === 'prop' || role === 'background') {
        const name = String(item?.name || item?.query || '').trim();
        if (name) keywords.add(name);
      }
    }
  }

  if (Array.isArray(storyboard?.sceneShots)) {
    for (const sh of storyboard.sceneShots) {
      const props = Array.isArray(sh?.setSpec?.props) ? sh.setSpec.props : Array.isArray(sh?.props) ? sh.props : [];
      for (const p of props) {
        const kit = typeof p === 'string' ? p : p?.kit;
        if (kit && typeof kit === 'string') keywords.add(kit.replace(/_/g, ' '));
      }
    }
  }

  // Auto-detect hard-surface mechanical props for on-demand Sculta-3D synthesis
  const MECHANICAL_PROP_PATTERNS = [
    [/\b(cannon|cannonball|rodman gun|artillery)\b/, 'cannon'],
    [/\b(bent rifle|rifle barrel|bent barrel|musket)\b/, 'bent rifle barrel'],
    [/\b(manhole|manhole cover|sewer lid)\b/, 'manhole cover'],
    [/\b(beer mug|foaming mug|tankard|mug)\b/, 'mug'],
    [/\b(airplane window|window frame|porthole)\b/, 'airplane window frame'],
    [/\b(hot shot furnace|furnace|oven|kiln)\b/, 'furnace'],
  ];
  for (const [rx, label] of MECHANICAL_PROP_PATTERNS) {
    if (rx.test(textBlob)) keywords.add(label);
  }

  return {
    keywords: Array.from(keywords),
    textures: Array.from(textures),
    packs: Array.from(packs),
  };
}

/**
 * Prioritizes Poly Pizza (or generic) 3D model candidates so CC0 / Public Domain comes first,
 * followed by lowest triangle count, and returns a clean sorted list.
 * @param {Array<Record<string, any>>} candidates
 */
export function prioritizeModelCandidates(candidates) {
  if (!Array.isArray(candidates)) return [];
  const isCc0 = (c) => {
    const lic = String(c?.Licence || c?.license || '').toLowerCase();
    return lic.includes('cc0') || lic.includes('public domain');
  };
  return [...candidates]
    .filter((c) => c && typeof c === 'object')
    .sort((a, b) => {
      const aCc0 = isCc0(a) ? 0 : 1;
      const bCc0 = isCc0(b) ? 0 : 1;
      if (aCc0 !== bCc0) return aCc0 - bCc0;
      return (Number(a?.['Tri Count'] ?? a?.triCount) || 999999) - (Number(b?.['Tri Count'] ?? b?.triCount) || 999999);
    });
}

/**
 * Formats an attribution line for `exports/credits.txt` when a CC-BY model is used.
 * Returns `null` for CC0 / Public Domain models.
 * @param {{ title?: string, author?: string, license?: string, sourceUrl?: string }} meta
 * @returns {string | null}
 */
export function formatCreditsAttributionLine(meta) {
  const license = String(meta?.license || '').trim();
  if (!license || /cc0|public\s*domain/i.test(license)) return null;
  const title = String(meta?.title || 'Untitled Model').trim();
  const author = String(meta?.author || 'Unknown').trim();
  const url = String(meta?.sourceUrl || '').trim();
  return `"${title}" by ${author} (${license})${url ? ` - ${url}` : ''}`;
}

/**
 * Applies a `#1c1917` Inverted-Hull comic outline (`THREE.BackSide`) to all non-outline meshes.
 * Safe to call repeatedly (idempotent via `userData.isOutline`).
 * @param {THREE.Object3D} rootObj
 * @param {{ color?: number, scale?: number }} [options]
 */
export function applyInvertedHullOutline(rootObj, options = {}) {
  if (!rootObj || typeof rootObj.traverse !== 'function') return rootObj;
  const outlineColor = Number.isFinite(options.color) ? options.color : COMIC_OUTLINE_HEX;
  const outlineScale = Number.isFinite(options.scale) && options.scale > 1.0 ? options.scale : 1.038;

  const outlineMat = new THREE.MeshBasicMaterial({
    color: outlineColor,
    side: THREE.BackSide,
  });

  const targetMeshes = [];
  rootObj.traverse((child) => {
    if (!child?.isMesh || child.userData?.isOutline) return;
    const alreadyHasOutline =
      Array.isArray(child.children) && child.children.some((c) => c?.userData?.isOutline);
    if (!alreadyHasOutline) {
      targetMeshes.push(child);
    }
  });

  for (const mesh of targetMeshes) {
    if (!mesh.geometry) continue;
    const hull = new THREE.Mesh(mesh.geometry, outlineMat);
    hull.name = `${mesh.name || 'mesh'}_ink_hull`;
    hull.userData.isOutline = true;
    hull.castShadow = false;
    hull.receiveShadow = false;
    hull.scale.setScalar(outlineScale);
    mesh.add(hull);
  }
  return rootObj;
}

/**
 * Normalizes a loaded Three.js `.glb` root:
 * 1. Uniformly scales to fit `targetHeightM` / `maxExtentM` (if `normalizeScale !== false`).
 * 2. Anchors the bounding box bottom cleanly at `y = 0` (groundWorld).
 * 3. Enables `castShadow` and `receiveShadow` on all source meshes.
 * 4. Applies `#1c1917` Inverted-Hull comic outline.
 * @param {THREE.Object3D} rootObj
 * @param {{ targetHeightM?: number, maxExtentM?: number, normalizeScale?: boolean, outlineColor?: number, outlineScale?: number, applyOutline?: boolean }} [options]
 */
export function normalizeResolvedModel(rootObj, options = {}) {
  if (!rootObj || typeof rootObj.traverse !== 'function') return rootObj;

  rootObj.traverse((child) => {
    if (!child?.isMesh || child.userData?.isOutline) return;
    child.castShadow = true;
    child.receiveShadow = true;
  });

  rootObj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rootObj);
  if (!box.isEmpty()) {
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    if (options.normalizeScale !== false) {
      const targetMax = Number(options.maxExtentM) > 0 ? Number(options.maxExtentM) : 1.8;
      const targetH = Number(options.targetHeightM) > 0 ? Number(options.targetHeightM) : null;
      const curMax = Math.max(size.x, size.y, size.z, 0.001);
      const scaleFactor = targetH ? targetH / Math.max(size.y, 0.001) : targetMax / curMax;
      if (Number.isFinite(scaleFactor) && scaleFactor > 0) {
        rootObj.scale.multiplyScalar(scaleFactor);
      }
      rootObj.updateMatrixWorld(true);
      box.setFromObject(rootObj);
      box.getCenter(center);
    }

    // Center X/Z around local origin and ground anchor bottom at y = 0
    rootObj.position.x -= center.x;
    rootObj.position.z -= center.z;
    rootObj.position.y -= box.min.y;
    rootObj.updateMatrixWorld(true);
  }

  if (options.applyOutline !== false) {
    applyInvertedHullOutline(rootObj, {
      color: options.outlineColor ?? COMIC_OUTLINE_HEX,
      scale: options.outlineScale ?? 1.038,
    });
  }

  return rootObj;
}

/**
 * Loads a cached `.glb` URL via `THREE.GLTFLoader`, normalizes it (`y = 0`, shadows, `#1c1917` outline),
 * and caches the template for synchronous cloning.
 * @param {string} url
 * @param {Record<string, any>} [options]
 * @returns {Promise<THREE.Object3D | null>}
 */
export async function loadAndNormalizeGlb(url, options = {}) {
  if (!url || typeof window === 'undefined' || typeof document === 'undefined') return null;
  const fullUrl = url.startsWith('http') || url.startsWith('/') ? `${url.startsWith('/') ? API_BASE : ''}${url}` : url;
  if (resolvedGlbCache.has(fullUrl)) {
    return resolvedGlbCache.get(fullUrl).clone(true);
  }
  if (!resolvedGlbPromises.has(fullUrl)) {
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((u) => {
      const s = String(u || '').trim();
      if (!s || s.startsWith('data:') || s.startsWith('blob:') || s.startsWith('/api/')) return u;
      return /(?:^|[\\/])Textures[\\/]colormap\.png(?:[?#].*)?$/i.test(s)
        ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII='
        : u;
    });
    const loader = new GLTFLoader(manager);
    const p = new Promise((resolve) => {
      loader.load(
        fullUrl,
        (gltf) => {
          const root = gltf?.scene || new THREE.Group();
          normalizeResolvedModel(root, options);
          resolvedGlbCache.set(fullUrl, root);
          resolve(root);
        },
        undefined,
        () => resolve(null)
      );
    });
    resolvedGlbPromises.set(fullUrl, p);
  }
  const tpl = await resolvedGlbPromises.get(fullUrl);
  return tpl ? tpl.clone(true) : null;
}

/**
 * Returns true if the keyword describes a custom hard-surface mechanical prop suitable for Sculta-3D.
 * @param {string} kw
 */
export function isMechanicalPropKeyword(kw) {
  return /\b(cannon|rifle|barrel|manhole|mug|window|porthole|furnace|oven|gear|valve|piston|boiler|crane|pulley|anchor)\b/i.test(
    String(kw || '')
  );
}

/**
 * Optionally asks Gemini API (or local Ollama) to generate concise Sculta-Pipe code for a custom mechanical prop.
 * Returns null if offline or if no custom code is needed (backend falls back to deterministic Sculta recipes).
 * @param {string} keyword
 * @param {{ cloudAi?: { provider?: string, apiKey?: string, model?: string }, baseUrl?: string, model?: string }} [options]
 * @returns {Promise<string | null>}
 */
export async function synthesizeScultaPipeWithAI(keyword, options = {}) {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
  const apiKey = options?.cloudAi?.apiKey?.trim();
  const hasImg = Boolean(options?.imageDataUrl && typeof options.imageDataUrl === 'string' && options.imageDataUrl.includes(','));
  const prompt = [
    hasImg
      ? `Study the attached reference image carefully and build a detailed, recognizable watertight 3D model matching its exact silhouette, proportions, limbs/parts, and colors in Sculta-Pipe (Z-up, meters).${keyword && keyword !== 'custom_image_model' ? ` Subject hint: "${keyword}".` : ''}`
      : `Write detailed Sculta-Pipe (Z-up, meters) code for a watertight 3D prop: "${keyword}".`,
    'Build multiple distinct parts (e.g. body, head, eyes, legs/arms, wheels, or handles) and combine them with | add(...) and | mirror("x").',
    'Valid primitives: box(sx,sy,sz), cyl(r,h,segs=24), cone(r0,r1,h,segs=24), sphere(r,segs=20), icosphere(r,subdiv=2), torus(R,r), pipe(ro,ri,h), arc_tube(center=(x,y,z),rx=,rz=,start=,end=,r=).',
    'Valid ops: | add(b, at=(x,y,z)), | cut(b, at=(x,y,z)), | mirror("x"), | move(x,y,z), | rot(rx,ry,rz), | scale(sx,sy,sz), | bevel("all", 0.02), | mat("name", color=(r,g,b), roughness=0.5), | align_z0(0).',
    'End with one final variable assignment (e.g. `model = ... | align_z0(0)`) with NO surrounding parentheses and NO markdown fences.',
  ].join('\n');

  try {
    if (apiKey) {
      const modelId = options.cloudAi?.model || 'gemini-2.5-flash';
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelId
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const parts = [{ text: prompt }];
      if (hasImg) {
        const [hdr, b64] = options.imageDataUrl.split(',', 2);
        const mimeMatch = hdr.match(/data:([^;]+);base64/i);
        if (b64) {
          parts.unshift({
            inline_data: {
              mime_type: mimeMatch ? mimeMatch[1] : 'image/png',
              data: b64,
            },
          });
        }
      }
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.25, maxOutputTokens: 900 },
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const cleaned = raw.replace(/```[a-z]*\n?/gi, '').replace(/```/g, '').trim();
        if (cleaned && /\b(box|cyl|cone|sphere|pipe|arc_tube)\b/.test(cleaned)) return cleaned;
      }
    }
  } catch {
    // Fall back cleanly to local Sculta recipes
  }
  return null;
}

/**
 * Resolves story 3D `.glb` models & CC0 textures via Studio's backend (`assets/models/`),
 * including on-demand Sculta-3D watertight `.glb` + `.svg` blueprint generation.
 * Node-safe: returns empty maps when `fetch` / `window` is unavailable.
 * @param {Record<string, any>} storyboard
 * @param {{ packs?: string[], textures?: string[], forceRefresh?: boolean, includeSvg?: boolean, scultaCodes?: Record<string, string>, cloudAi?: any }} [options]
 */
export async function resolveStoryboardModels(storyboard, options = {}) {
  const needs = extractStoryboardModelNeeds(storyboard);
  const packs = Array.isArray(options.packs) ? options.packs : needs.packs;
  const textures = Array.isArray(options.textures)
    ? options.textures
    : needs.textures.length > 0
    ? needs.textures
    : DEFAULT_POLYHAVEN_TEXTURES;

  if (typeof fetch !== 'function' || typeof window === 'undefined') {
    return {
      queries: needs.keywords,
      textures,
      packs,
      items: {},
      resolvedTextures: {},
      polyPizzaEnabled: false,
    };
  }

  const scultaCodes = { ...(options.scultaCodes || {}) };
  if (options.cloudAi?.apiKey) {
    const customMech = needs.keywords.filter(
      (kw) => isMechanicalPropKeyword(kw) && !scultaCodes[kw] && !/\b(cannon|rifle|manhole|mug|window|furnace)\b/i.test(kw)
    );
    await Promise.all(
      customMech.slice(0, 2).map(async (kw) => {
        const code = await synthesizeScultaPipeWithAI(kw, { cloudAi: options.cloudAi });
        if (code) scultaCodes[kw] = code;
      })
    );
  }

  try {
    const resp = await fetch(`${API_BASE}/api/models/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        keywords: needs.keywords,
        textures,
        packs,
        force_refresh: Boolean(options.forceRefresh),
        sculta_codes: scultaCodes,
        include_svg: options.includeSvg !== false,
      }),
    });
    if (!resp.ok) {
      return {
        queries: needs.keywords,
        textures,
        packs,
        items: {},
        resolvedTextures: {},
        polyPizzaEnabled: false,
      };
    }
    const data = await resp.json();
    return {
      queries: needs.keywords,
      textures,
      packs: Array.isArray(data?.packs) ? data.packs : packs,
      items: data?.items || {},
      resolvedTextures: data?.textures || {},
      creditsUpdated: Boolean(data?.creditsUpdated),
      polyPizzaEnabled: Boolean(data?.polyPizzaEnabled),
    };
  } catch {
    return {
      queries: needs.keywords,
      textures,
      packs,
      items: {},
      resolvedTextures: {},
      polyPizzaEnabled: false,
    };
  }
}
