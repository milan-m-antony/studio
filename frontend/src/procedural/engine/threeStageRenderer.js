/**
 * Lit 3D Stage Renderer for Studio ("2D Cartoon in a Lit 3D World").
 * Renders procedural Three.js 3D biome sets (sky HemisphereLight, PCFSoftShadowMap
 * DirectionalLight, THREE.Fog, 3D clouds, buildings, fences, terrain) with a real
 * THREE.PerspectiveCamera driven by computeShotCamera and ground-anchored 2D actor
 * CanvasTexture planes (`alphaTest: 0.4`, `castShadow: true`).
 * Safely no-ops (`false`) in Node.js or environments without WebGL.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { buildSet, cullSightLineObstructions, getBiomeSetSpec, getModelsLoadVersion } from './setBuilder.js';
import { getCachedGlbTemplate, loadAndNormalizeGlb } from './modelResolver.js';
import { getStyleBible } from '../state/styleBibles.js';

const NOINK_LAYER = 1;
const stageCacheBySize = new Map();
let sharedToonGradient = null;

function getStageToonGradient() {
  if (sharedToonGradient) return sharedToonGradient;
  // 2x1 RGBAFormat (8 bytes) satisfies WebGL2 UNPACK_ALIGNMENT=4 cleanly across all drivers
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

function muteAlbedo(hex) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(0.68, hsl.s * 0.78), Math.min(0.84, Math.max(0.14, hsl.l)));
  return c;
}

export function resolveShotDofParams(shotCam = 'wide_establishing', explicitDof = null, distZ = 8, H = 1920) {
  const cam = String(shotCam || 'wide_establishing');
  const isWide =
    cam === 'wide_establishing' ||
    cam === 'wide_isolation' ||
    cam === 'victory_wide' ||
    cam === 'blueprint_xray' ||
    cam === 'split_compare';
  const defaultPx = isWide ? 0 : 13;
  const rawPx = Number.isFinite(Number(explicitDof)) && explicitDof !== null ? Number(explicitDof) : defaultPx;
  const dofPx = Math.max(0, Math.min(24, rawPx));
  const pxScale = Math.max(0.25, (Number(H) || 1920) / 1920);
  const scaledPx = dofPx * pxScale;
  return {
    dofPx,
    focusDist: Math.max(1.2, Number(distZ) || 8),
    maxblur: scaledPx > 0 ? Math.min(0.03, scaledPx / Math.max(64, Number(H) || 1920)) : 0,
    aperture: scaledPx > 0 ? 0.00018 : 0,
  };
}

function canUseWebGL() {
  return typeof document !== 'undefined' && typeof window !== 'undefined';
}

function makeMat(color, roughness = 0.78, metalness = 0.08, emissive = 0x000000, emissiveIntensity = 0) {
  const muted = muteAlbedo(color);
  if (metalness < 0.35 && emissiveIntensity <= 0.01) {
    return new THREE.MeshToonMaterial({
      color: muted,
      gradientMap: getStageToonGradient(),
      emissive,
      emissiveIntensity,
    });
  }
  return new THREE.MeshStandardMaterial({
    color: muted,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
}

function addBoxMesh(group, w, h, d, x, y, z, color, opts = {}) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = makeMat(color, opts.roughness ?? 0.76, opts.metalness ?? 0.06, opts.emissive ?? 0, opts.emissiveIntensity ?? 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts.castShadow !== false;
  mesh.receiveShadow = opts.receiveShadow !== false;
  if (opts.toonEdges !== false) {
    const edges = new THREE.EdgesGeometry(geo, 22);
    const line = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: opts.edgeColor ?? 0x0f172a })
    );
    mesh.add(line);
  }
  group.add(mesh);
  return mesh;
}

function addCylinderMesh(group, rTop, rBot, h, segs, x, y, z, color, opts = {}) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  const mat = makeMat(color, opts.roughness ?? 0.78, opts.metalness ?? 0.06);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts.castShadow !== false;
  mesh.receiveShadow = opts.receiveShadow !== false;
  if (opts.toonEdges !== false) {
    const edges = new THREE.EdgesGeometry(geo, 24);
    const line = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: opts.edgeColor ?? 0x0f172a })
    );
    mesh.add(line);
  }
  group.add(mesh);
  return mesh;
}

function buildWoodFence(group, xStart, xEnd, zPos, posts = 4) {
  const span = xEnd - xStart;
  for (let i = 0; i < posts; i++) {
    const px = xStart + (posts > 1 ? (i / (posts - 1)) * span : 0);
    addBoxMesh(group, 0.16, 1.05, 0.16, px, 0.525, zPos, 0x78350f);
  }
  const midX = (xStart + xEnd) * 0.5;
  addBoxMesh(group, Math.abs(span) + 0.2, 0.1, 0.08, midX, 0.85, zPos, 0x92400e);
  addBoxMesh(group, Math.abs(span) + 0.2, 0.1, 0.08, midX, 0.45, zPos, 0x92400e);
}

function buildSculptedCloud3D(group, x, y, z, scale = 1, tint = 0xfef3c7, isBlocky = false) {
  const cloud = new THREE.Group();
  cloud.position.set(x, y, z);
  const mat = new THREE.MeshLambertMaterial({ color: tint });
  if (isBlocky) {
    [
      [0, 0, 0, 2.8, 0.9, 1.4],
      [-1.1, -0.25, 0.1, 1.4, 0.65, 1.2],
      [1.2, -0.2, -0.1, 1.5, 0.7, 1.2],
    ].forEach(([cx, cy, cz, bw, bh, bd]) => {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(bw * scale, bh * scale, bd * scale), mat);
      blk.position.set(cx * scale, cy * scale, cz * scale);
      cloud.add(blk);
    });
    group.add(cloud);
    return cloud;
  }
  [
    [0, 0, 0, 1.35],
    [-1.15, -0.22, 0.1, 0.95],
    [1.2, -0.18, -0.1, 1.05],
    [0.45, 0.42, 0, 0.85],
  ].forEach(([cx, cy, cz, r]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r * scale, 14, 12), mat);
    puff.position.set(cx * scale, cy * scale, cz * scale);
    puff.scale.y = 0.68;
    cloud.add(puff);
  });
  group.add(cloud);
  return cloud;
}

function buildBiomeEnvironmentGroup(themeKey, moodKey, renderMode = 'toon_ink_3d') {
  const isBlockyWorld = renderMode === 'blocky_3d';
  const isClayWorld = renderMode === 'clay_3d';
  const isCutawayWorld = renderMode === 'cutaway_3d';
  const isPbrWorld = renderMode === 'pbr_3d';
  const isCivilWorld = renderMode === 'civil_3d';
  const envGroup = new THREE.Group();
  const clouds = [];
  const isNight = moodKey === 'horror' || moodKey === 'rainy_streetlamp' || themeKey === 'cosmic';
  const isCastle = /\b(medieval|castle|knight|fortress)\b/.test(themeKey);
  const isWorkshop = themeKey === 'workshop' || themeKey === 'market';
  const isCityStreet = themeKey === 'city_street';
  const isElevatorLobby = themeKey === 'elevator_lobby';
  const isAirplaneCabin = themeKey === 'airplane_cabin';
  const isOfficeCourtroom = themeKey === 'office_courtroom';
  const isOceanShip = themeKey === 'ocean_ship' || /\b(ocean|ship|warship|navy|submarine|sea)\b/.test(themeKey);
  const isMilitaryCamp = themeKey === 'military_camp' || /\b(military|army|soldier|trench|camp)\b/.test(themeKey);
  const isClassroomHall = themeKey === 'classroom_hall' || /\b(classroom|school|exam|chalkboard)\b/.test(themeKey);
  const isFactoryLab = themeKey === 'factory_lab' || /\b(factory|lab|industrial|machine)\b/.test(themeKey);
  const isCity = themeKey === 'city' || themeKey === 'cyber' || themeKey === 'arena';
  const isForest = themeKey === 'forest' || themeKey === 'mountain';

  // Ground plane receiving PCFSoftShadowMap directional shadows
  const groundColor = isBlockyWorld
    ? 0x22c55e
    : isClayWorld
    ? 0xfde68a
    : isNight
    ? 0x1e293b
    : isOceanShip
    ? 0x0369a1
    : isMilitaryCamp
    ? 0x4d7c0f
    : isClassroomHall
    ? 0x92400e
    : isFactoryLab
    ? 0x475569
    : isCastle
    ? 0x78716c
    : isCityStreet
    ? 0x334155
    : isElevatorLobby
    ? 0xe2e8f0
    : isAirplaneCabin
    ? 0x1e293b
    : isOfficeCourtroom
    ? 0x92400e
    : isCity
    ? 0x334155
    : isForest
    ? 0x4d7c0f
    : isWorkshop
    ? 0xd6b374
    : 0xdfc080;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 140),
    makeMat(groundColor, 0.9, 0.04)
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = isOceanShip ? -0.36 : 0;
  ground.receiveShadow = true;
  ground.userData.isGround = true;
  envGroup.add(ground);

  // Perspective ground tracks / cobble stripes / interior floors
  if (isCastle) {
    for (let z = 4; z >= -26; z -= 3.2) {
      addBoxMesh(envGroup, 6.4, 0.02, 0.18, 0, 0.01, z, 0x57534e, { castShadow: false });
    }
  } else if (isCityStreet) {
    // Toon-inked Asphalt Avenue, Raised Concrete Curbs, Yellow Dashed Lane + Manhole Rim
    addBoxMesh(envGroup, 6.6, 0.02, 64, 0, 0.01, -18, 0x1e293b, { castShadow: false, toonEdges: true });
    addBoxMesh(envGroup, 3.2, 0.22, 64, -4.9, 0.11, -18, 0xcbd5e1, { toonEdges: true });
    addBoxMesh(envGroup, 3.2, 0.22, 64, 4.9, 0.11, -18, 0xcbd5e1, { toonEdges: true });
    for (let z = 4; z >= -36; z -= 3.4) {
      addBoxMesh(envGroup, 0.2, 0.03, 1.5, 0, 0.025, z, 0xfacc15, { castShadow: false, toonEdges: true });
    }
    // Cast-iron manhole rim & flush cover on roadway center-foreground
    addCylinderMesh(envGroup, 0.82, 0.85, 0.05, 18, 0.55, 0.025, -1.8, 0x475569, { castShadow: false, toonEdges: true });
    addCylinderMesh(envGroup, 0.66, 0.66, 0.07, 18, 0.55, 0.035, -1.8, 0x64748b, { castShadow: false, toonEdges: true });
  } else if (isElevatorLobby) {
    for (let z = 4; z >= -24; z -= 2.4) {
      addBoxMesh(envGroup, 10, 0.02, 0.08, 0, 0.01, z, 0x94a3b8, { castShadow: false });
    }
    for (let x = -4.8; x <= 4.8; x += 2.4) {
      addBoxMesh(envGroup, 0.08, 0.02, 28, x, 0.01, -10, 0x94a3b8, { castShadow: false });
    }
  } else if (isAirplaneCabin) {
    addBoxMesh(envGroup, 1.5, 0.03, 36, 0, 0.015, -12, 0x1d4ed8, { castShadow: false, toonEdges: true });
    addBoxMesh(envGroup, 0.18, 0.035, 36, -0.72, 0.018, -12, 0xfacc15, { castShadow: false });
    addBoxMesh(envGroup, 0.18, 0.035, 36, 0.72, 0.018, -12, 0xfacc15, { castShadow: false });
  } else if (isOceanShip) {
    // Deep ocean water base surrounding the pirate deck
    addBoxMesh(envGroup, 40, 0.04, 52, 0, -0.34, -18, 0x075985, { castShadow: false, toonEdges: false });
  } else if (isOfficeCourtroom) {
    for (let z = 4; z >= -26; z -= 2.2) {
      addBoxMesh(envGroup, 11, 0.02, 0.08, 0, 0.01, z, 0x78350f, { castShadow: false });
    }
  } else if (isCity) {
    addBoxMesh(envGroup, 6.2, 0.02, 60, 0, 0.01, -18, 0x1e293b, { castShadow: false });
    for (let z = 4; z >= -36; z -= 3.5) {
      addBoxMesh(envGroup, 0.18, 0.03, 1.5, 0, 0.02, z, 0xfacc15, { castShadow: false });
    }
  } else {
    // Dirt road wheel ruts converging into distance
    addBoxMesh(envGroup, 0.24, 0.02, 56, -1.05, 0.01, -18, 0xb48a5a, { castShadow: false });
    addBoxMesh(envGroup, 0.24, 0.02, 56, 1.05, 0.01, -18, 0xb48a5a, { castShadow: false });
  }

  if (isCityStreet) {
    // Toon-inked Everyday Urban Storefronts, Brick/Steel Facades, Awnings & Streetlamps
    [
      { x: -6.8, z: -4.5, w: 4.2, h: 9.2, d: 5.8, wall: 0xb45309, trim: 0x1e293b, awning: 0xdc2626 },
      { x: 6.8, z: -4.5, w: 4.2, h: 10.4, d: 5.8, wall: 0x475569, trim: 0x0f172a, awning: 0x0284c7 },
      { x: -7.0, z: -13.5, w: 4.6, h: 12.2, d: 6.2, wall: 0x64748b, trim: 0x1e293b, awning: 0xea580c },
      { x: 7.0, z: -13.5, w: 4.6, h: 11.4, d: 6.2, wall: 0x9a3412, trim: 0x1c1917, awning: 0x15803d },
    ].forEach(({ x, z, w, h, d, wall, trim, awning }) => {
      addBoxMesh(envGroup, w, h, d, x, h * 0.5, z, wall, { toonEdges: true });
      addBoxMesh(envGroup, w + 0.3, 0.45, d + 0.3, x, h + 0.2, z, trim, { toonEdges: true });
      addBoxMesh(envGroup, 1.4, 0.22, d * 0.85, x + (x < 0 ? w * 0.5 + 0.65 : -w * 0.5 - 0.65), 2.8, z, awning, {
        toonEdges: true,
        rx: x < 0 ? 0 : 0,
      });
      // Sunlit grid windows
      for (let wy = 4.2; wy < h - 1.2; wy += 2.2) {
        addBoxMesh(envGroup, 0.14, 1.25, 1.5, x + (x < 0 ? w * 0.51 : -w * 0.51), wy, z - 1.1, 0xfef08a, {
          emissive: 0xfacc15,
          emissiveIntensity: 0.42,
          toonEdges: true,
        });
        addBoxMesh(envGroup, 0.14, 1.25, 1.5, x + (x < 0 ? w * 0.51 : -w * 0.51), wy, z + 1.2, 0xbae6fd, {
          emissive: 0x38bdf8,
          emissiveIntensity: 0.24,
          toonEdges: true,
        });
      }
    });
    // City streetlamps & traffic signal pole casting directional shadows
    [-3.6, 3.6].forEach((lx) => {
      addCylinderMesh(envGroup, 0.08, 0.11, 5.2, 10, lx, 2.6, -2.8, 0x1e293b, { toonEdges: true });
      addBoxMesh(envGroup, 0.9, 0.14, 0.16, lx + (lx < 0 ? 0.4 : -0.4), 5.1, -2.8, 0x334155, { toonEdges: true });
      addBoxMesh(envGroup, 0.32, 0.22, 0.22, lx + (lx < 0 ? 0.72 : -0.72), 4.95, -2.8, 0xfef08a, {
        emissive: 0xfacc15,
        emissiveIntensity: 0.75,
      });
    });
    // Distant civic bridge / skyline block
    addBoxMesh(envGroup, 9.5, 10.5, 4.2, 0, 5.25, -28, 0x475569, { toonEdges: true });
  } else if (isElevatorLobby) {
    // Toon-inked Corporate / Hotel Elevator Bank + Brass Frame + Floor Indicator + Planters
    addBoxMesh(envGroup, 14, 7.6, 1.4, 0, 3.8, -14, 0xcbd5e1, { toonEdges: true });
    // Center elevator double-doors + brushed brass surround
    addBoxMesh(envGroup, 3.8, 4.6, 0.35, 0, 2.3, -13.2, 0xd97706, { toonEdges: true });
    addBoxMesh(envGroup, 1.55, 4.2, 0.2, -0.82, 2.1, -13.02, 0x94a3b8, { toonEdges: true, metalness: 0.45, roughness: 0.35 });
    addBoxMesh(envGroup, 1.55, 4.2, 0.2, 0.82, 2.1, -13.02, 0x94a3b8, { toonEdges: true, metalness: 0.45, roughness: 0.35 });
    // Illuminated floor indicator display
    addBoxMesh(envGroup, 1.4, 0.55, 0.22, 0, 4.95, -13.0, 0x0f172a, { toonEdges: true });
    addBoxMesh(envGroup, 0.45, 0.28, 0.12, 0, 4.95, -12.88, 0xfacc15, { emissive: 0xf59e0b, emissiveIntensity: 0.85 });
    // Side walls + potted lobby plants
    addBoxMesh(envGroup, 0.8, 7.6, 26, -6.2, 3.8, -4, 0xe2e8f0, { toonEdges: true });
    addBoxMesh(envGroup, 0.8, 7.6, 26, 6.2, 3.8, -4, 0xe2e8f0, { toonEdges: true });
    [-4.2, 4.2].forEach((px) => {
      addCylinderMesh(envGroup, 0.48, 0.36, 1.0, 12, px, 0.5, -11.6, 0x78350f, { toonEdges: true });
      addCylinderMesh(envGroup, 0.1, 0.72, 1.6, 10, px, 1.6, -11.6, 0x15803d, { toonEdges: true });
    });
  } else if (isAirplaneCabin) {
    // Contoured fuselage side bulkheads, glowing oval sky windows, passenger seat rows & overhead bins
    addBoxMesh(envGroup, 0.6, 6.4, 34, -4.4, 3.2, -10, 0xf1f5f9, { toonEdges: true });
    addBoxMesh(envGroup, 0.6, 6.4, 34, 4.4, 3.2, -10, 0xf1f5f9, { toonEdges: true });
    addBoxMesh(envGroup, 9.2, 0.5, 34, 0, 6.4, -10, 0xe2e8f0, { toonEdges: true });
    addBoxMesh(envGroup, 2.2, 1.1, 32, -3.1, 4.9, -10, 0xcbd5e1, { toonEdges: true });
    addBoxMesh(envGroup, 2.2, 1.1, 32, 3.1, 4.9, -10, 0xcbd5e1, { toonEdges: true });
    for (let z = 1; z >= -18; z -= 3.0) {
      // Left & right cabin seats
      [-2.4, 2.4].forEach((sx) => {
        addBoxMesh(envGroup, 2.1, 0.55, 1.1, sx, 0.5, z, 0x1e3a8a, { toonEdges: true });
        addBoxMesh(envGroup, 2.1, 1.55, 0.32, sx, 1.35, z - 0.4, 0x1d4ed8, { toonEdges: true });
      });
      // Oval bright sky cabin windows
      addBoxMesh(envGroup, 0.14, 0.95, 0.72, -4.05, 2.75, z, 0xbae6fd, { emissive: 0x38bdf8, emissiveIntensity: 0.7, toonEdges: true });
      addBoxMesh(envGroup, 0.14, 0.95, 0.72, 4.05, 2.75, z, 0xbae6fd, { emissive: 0x38bdf8, emissiveIntensity: 0.7, toonEdges: true });
    }
    // Cockpit bulkhead door
    addBoxMesh(envGroup, 8.2, 6.0, 0.6, 0, 3.0, -24, 0x94a3b8, { toonEdges: true });
    addBoxMesh(envGroup, 1.9, 4.0, 0.3, 0, 2.0, -23.6, 0x334155, { toonEdges: true });
  } else if (isOceanShip) {
    // Rich 9:16-Framed Ocean Waves + Wooden Pirate Deck (Top flush at y=0.01) + Ghost Vessel
    for (let i = 0; i < 14; i++) {
      const z = 5 - i * 2.4;
      const wave = addBoxMesh(envGroup, 28, 0.24, 0.7, 0, -0.22, z, i % 2 === 0 ? 0x0284c7 : 0x7dd3fc, {
        castShadow: false,
        toonEdges: false,
      });
      wave.userData.isWave = true;
      wave.userData.waveIndex = i;
      wave.userData.isGround = true;
    }

    const shipDeck = new THREE.Group();
    shipDeck.userData.isShipPart = true;
    shipDeck.userData.isGround = true;
    // Main wooden planked deck with top flush at y = 0.01 so characters stand cleanly on planks
    addBoxMesh(shipDeck, 5.4, 0.36, 11.2, 0, -0.17, 0.2, 0x7c4a26, { toonEdges: true });
    for (let pz = -4.6; pz <= 4.6; pz += 0.98) {
      addBoxMesh(shipDeck, 5.2, 0.37, 0.06, 0, -0.165, pz, 0x451a03, { castShadow: false, toonEdges: false });
    }
    // Bulwarks & Rails framed cleanly inside [-2.55, +2.55] so 9:16 camera sees deck railings
    [-2.55, 2.55].forEach((rx) => {
      addBoxMesh(shipDeck, 0.22, 0.88, 11.0, rx, 0.44, 0.2, 0x5c3317, { toonEdges: true });
      addBoxMesh(shipDeck, 0.28, 0.14, 11.2, rx, 0.92, 0.2, 0x926239, { toonEdges: true });
      for (let rz = -4.2; rz <= 4.2; rz += 2.1) {
        addBoxMesh(shipDeck, 0.14, 0.82, 0.14, rx, 0.41, rz, 0x3f230f, { toonEdges: true });
      }
    });
    // Left Port Mast + Yardarm + Billowing Sail + Diagonal Rigging Ropes visible in upper 9:16 sky
    addCylinderMesh(shipDeck, 0.16, 0.22, 7.2, 10, -1.65, 3.6, -3.2, 0x5c3317, { toonEdges: true });
    addCylinderMesh(shipDeck, 0.09, 0.11, 4.1, 8, -0.75, 4.9, -3.1, 0x78350f, { rz: Math.PI / 2, toonEdges: true });
    addBoxMesh(shipDeck, 3.6, 2.25, 0.14, -0.75, 3.65, -2.95, 0xfafaf9, { toonEdges: true });
    addCylinderMesh(shipDeck, 0.035, 0.035, 5.0, 6, -2.05, 2.4, -2.4, 0xd6b374, { rz: -0.22, toonEdges: false });
    addCylinderMesh(shipDeck, 0.035, 0.035, 5.2, 6, 0.75, 2.6, -2.6, 0xd6b374, { rz: 0.44, toonEdges: false });
    // Twin Iron & Wood Deck Cannons clearly visible on left & right deck
    [-1.65, 1.65].forEach((cx) => {
      addCylinderMesh(shipDeck, 0.18, 0.25, 1.35, 10, cx, 0.56, -1.9, 0x1e293b, { rx: Math.PI / 2, toonEdges: true });
      addBoxMesh(shipDeck, 0.54, 0.4, 0.76, cx, 0.22, -1.75, 0x78350f, { toonEdges: true });
    });
    // Wooden rum barrel prop near starboard rail
    addCylinderMesh(shipDeck, 0.34, 0.36, 0.78, 10, 1.85, 0.39, -0.5, 0x854d0e, { toonEdges: true });
    envGroup.add(shipDeck);

    // Mysterious Abandoned Ghost Vessel framed clearly in upper-right distance (x=1.4, z=-11.2)
    const ghostShip = new THREE.Group();
    ghostShip.userData.isGhostShip = true;
    ghostShip.userData.isGround = true;
    ghostShip.position.set(1.4, -0.05, -11.2);
    addBoxMesh(ghostShip, 6.4, 2.1, 2.6, 0, 1.05, 0, 0x0f172a, { toonEdges: true });
    addBoxMesh(ghostShip, 2.6, 1.35, 2.4, -1.6, 2.5, 0, 0x1e293b, { toonEdges: true });
    addCylinderMesh(ghostShip, 0.14, 0.19, 6.2, 10, 0.1, 3.8, 0, 0x334155, { rz: 0.12, toonEdges: true });
    addCylinderMesh(ghostShip, 0.08, 0.1, 4.0, 8, -0.15, 5.0, 0, 0x475569, { rz: Math.PI / 2 + 0.1, toonEdges: true });
    addBoxMesh(ghostShip, 3.4, 2.3, 0.12, -0.1, 3.7, 0.18, 0x94a3b8, { toonEdges: true });
    addBoxMesh(ghostShip, 0.52, 0.68, 0.52, -1.5, 3.45, 0.7, 0x2dd4bf, {
      emissive: 0x14b8a6,
      emissiveIntensity: 0.85,
      castShadow: false,
      toonEdges: true,
    });
    envGroup.add(ghostShip);
  } else if (isMilitaryCamp) {
    // Olive canvas tents, sandbags & briefing chalkboard
    [-5.2, 5.4].forEach((tx, idx) => {
      addCylinderMesh(envGroup, 0.15, 2.4, 3.2, 4, tx, 1.6, -7.5 - idx * 3, 0x3f6212, { ry: Math.PI / 4, toonEdges: true });
    });
    addBoxMesh(envGroup, 4.8, 0.65, 0.8, -2.8, 0.32, -3.5, 0xd6b374, { toonEdges: true });
    addBoxMesh(envGroup, 3.2, 2.2, 0.18, 2.4, 2.1, -6.0, 0x14532d, { toonEdges: true });
    addBoxMesh(envGroup, 3.4, 2.4, 0.12, 2.4, 2.1, -6.1, 0x78350f, { toonEdges: true });
  } else if (isClassroomHall) {
    // Back wall, green chalkboard & rows of wooden desks
    addBoxMesh(envGroup, 16, 8.2, 0.8, 0, 4.1, -14, 0xfef3c7, { toonEdges: true });
    addBoxMesh(envGroup, 7.2, 2.8, 0.16, 0, 3.5, -13.5, 0x14532d, { toonEdges: true });
    [-3.2, 0, 3.2].forEach((dx) => {
      addBoxMesh(envGroup, 1.8, 0.9, 1.2, dx, 0.45, -5.2, 0xb45309, { toonEdges: true });
      addBoxMesh(envGroup, 1.8, 0.9, 1.2, dx, 0.45, -8.4, 0xb45309, { toonEdges: true });
    });
  } else if (isFactoryLab) {
    // Steel trusses, conveyor belt & shipping crates
    addBoxMesh(envGroup, 16, 8.5, 0.8, 0, 4.25, -16, 0x334155, { toonEdges: true });
    addBoxMesh(envGroup, 8.5, 0.95, 1.6, 0, 0.48, -6.5, 0x1e293b, { toonEdges: true });
    [-4.8, 4.8].forEach((cx) => {
      addBoxMesh(envGroup, 1.4, 1.4, 1.4, cx, 0.7, -4.5, 0xb45309, { toonEdges: true });
    });
  } else if (isOfficeCourtroom) {
    // Oak Judge Bench / Executive Desk, Wood-Paneled Walls & Sunlit Tall Windows
    addBoxMesh(envGroup, 14, 7.6, 1.2, 0, 3.8, -16, 0x78350f, { toonEdges: true });
    addBoxMesh(envGroup, 6.8, 2.2, 1.8, 0, 1.1, -11.5, 0x92400e, { toonEdges: true });
    addBoxMesh(envGroup, 7.2, 0.24, 2.0, 0, 2.3, -11.5, 0xb45309, { toonEdges: true });
    // Witness stand & lawyer desks
    addBoxMesh(envGroup, 2.2, 1.1, 1.4, -3.1, 0.55, -5.2, 0x78350f, { toonEdges: true });
    addBoxMesh(envGroup, 2.2, 1.1, 1.4, 3.1, 0.55, -5.2, 0x78350f, { toonEdges: true });
    // Side walls + tall courtroom window shafts
    addBoxMesh(envGroup, 0.6, 7.6, 28, -6.4, 3.8, -6, 0xb45309, { toonEdges: true });
    addBoxMesh(envGroup, 0.6, 7.6, 28, 6.4, 3.8, -6, 0xb45309, { toonEdges: true });
    [-4.5, -10.5].forEach((wz) => {
      addBoxMesh(envGroup, 0.18, 3.8, 2.0, -6.05, 3.6, wz, 0xfef3c7, { emissive: 0xfde68a, emissiveIntensity: 0.62, toonEdges: true });
      addBoxMesh(envGroup, 0.18, 3.8, 2.0, 6.05, 3.6, wz, 0xfef3c7, { emissive: 0xfde68a, emissiveIntensity: 0.62, toonEdges: true });
    });
  } else if (isCastle) {
    // 3D Medieval Castle Courtyard + Battlements + Arched Keep
    [-5.4, 5.4].forEach((xSide) => {
      addBoxMesh(envGroup, 2.2, 5.2, 26, xSide, 2.6, -8, 0x78716c);
      for (let z = 2; z >= -18; z -= 3.0) {
        addBoxMesh(envGroup, 0.9, 1.1, 1.1, xSide + (xSide < 0 ? 0.5 : -0.5), 5.7, z, 0x57534e);
      }
      addBoxMesh(envGroup, 1.1, 0.45, 2.2, xSide < 0 ? -3.4 : 3.4, 0.22, -4, 0x78350f);
    });
    addBoxMesh(envGroup, 12, 6.2, 3, 0, 3.1, -22, 0x57534e);
    addCylinderMesh(envGroup, 1.35, 1.45, 8.2, 12, -4.6, 4.1, -21.5, 0x78716c);
    addCylinderMesh(envGroup, 1.35, 1.45, 8.2, 12, 4.6, 4.1, -21.5, 0x78716c);
    addBoxMesh(envGroup, 2.6, 3.6, 0.5, 0, 1.8, -20.3, 0x292524);
  } else if (isForest) {
    // Forest Clearing Pine Trees + Wooden Cabin + Boulders framed inside 9:16 corridor
    const treeSpots = [
      [-3.1, -3.4, 1.05],
      [3.2, -4.2, 1.15],
      [-3.8, -9.0, 1.3],
      [3.9, -9.8, 1.25],
      [-2.9, -15.0, 1.15],
      [3.1, -16.0, 1.2],
    ];
    treeSpots.forEach(([tx, tz, sc]) => {
      addCylinderMesh(envGroup, 0.24 * sc, 0.32 * sc, 2.1 * sc, 8, tx, 1.05 * sc, tz, 0x78350f);
      addCylinderMesh(envGroup, 0.1, 1.35 * sc, 2.6 * sc, 10, tx, 2.85 * sc, tz, 0x166534);
      addCylinderMesh(envGroup, 0.05, 1.0 * sc, 2.1 * sc, 10, tx, 4.2 * sc, tz, 0x15803d);
    });
    addBoxMesh(envGroup, 4.2, 3.2, 3.6, 0, 1.6, -18.5, 0x78350f);
    addCylinderMesh(envGroup, 0.1, 3.4, 1.7, 4, 0, 4.0, -18.5, 0x451a03, { ry: Math.PI / 4 });
  } else if (isCity) {
    // 3D Urban / Cyber Street Skyscrapers & Streetlamps framed for 9:16 & 16:9
    [
      [-4.9, -4.8, 3.4, 9.5, 5.2, 0x475569],
      [4.9, -4.8, 3.4, 10.5, 5.2, 0x334155],
      [-5.2, -13.0, 3.8, 12.2, 5.6, 0x64748b],
      [5.2, -13.0, 3.8, 11.4, 5.6, 0x475569],
    ].forEach(([bx, bz, bw, bh, bd, col]) => {
      addBoxMesh(envGroup, bw, bh, bd, bx, bh * 0.5, bz, col);
      addBoxMesh(envGroup, bw * 0.65, bh * 0.65, 0.12, bx + (bx < 0 ? bw * 0.51 : -bw * 0.51), bh * 0.55, bz, 0xfef08a, {
        emissive: 0xfacc15,
        emissiveIntensity: 0.42,
      });
    });
    addBoxMesh(envGroup, 4.6, 12.0, 4.2, 0, 6.0, -22, 0x334155);
  } else {
    // Default Western / Workshop / Market 3D Perspective Street Set framed for 9:16 & 16:9
    const leftWall = isWorkshop ? 0xb47844 : 0x8d99ae;
    const rightWall = isWorkshop ? 0x92603a : 0xa47148;
    const leftRoof = isWorkshop ? 0x78350f : 0x5c4033;
    const rightRoof = isWorkshop ? 0x451a03 : 0x7f4f24;

    [
      { x: -5.0, wall: leftWall, roof: leftRoof, porchX: -3.05 },
      { x: 5.0, wall: rightWall, roof: rightRoof, porchX: 3.05 },
    ].forEach(({ x, wall, roof, porchX }) => {
      [-5.0, -13.5].forEach((zPos, bIdx) => {
        addBoxMesh(envGroup, 3.8, 5.0, 6.4, x, 2.5, zPos, wall);
        addBoxMesh(envGroup, 4.4, 0.85, 6.8, x, 5.35, zPos, roof);
        addBoxMesh(envGroup, 1.5, 0.36, 6.8, porchX, 0.18, zPos, 0x9c6b3e);
        addBoxMesh(envGroup, 1.6, 0.18, 6.6, porchX, 3.15, zPos, roof);
        [-2.6, 0, 2.6].forEach((dz) => {
          addBoxMesh(envGroup, 0.15, 2.9, 0.15, porchX + (x < 0 ? 0.62 : -0.62), 1.62, zPos + dz, 0x451a03);
        });
        addBoxMesh(envGroup, 0.12, 1.35, 1.5, x + (x < 0 ? 1.94 : -1.94), 2.3, zPos - (bIdx === 0 ? 1.0 : -1.0), 0xfde047, {
          emissive: 0xf59e0b,
          emissiveIntensity: 0.45,
        });
      });
    });

    buildWoodFence(envGroup, -3.3, -1.9, -1.6, 3);
    buildWoodFence(envGroup, 1.9, 3.3, -1.6, 3);
    addCylinderMesh(envGroup, 0.38, 0.35, 0.98, 12, -2.55, 0.49, -2.9, 0x78350f);
    addCylinderMesh(envGroup, 0.38, 0.35, 0.98, 12, 2.55, 0.49, -3.0, 0x78350f);

    if (isWorkshop) {
      // Distant Stepped Temple / Pottery Kiln Landmark
      addBoxMesh(envGroup, 5.6, 2.2, 3.8, 0, 1.1, -24, 0xd6b374);
      addBoxMesh(envGroup, 3.8, 1.8, 3.0, 0, 3.1, -24, 0xc49e5c);
      addBoxMesh(envGroup, 2.2, 1.5, 2.2, 0, 4.7, -24, 0xb45309);
    } else {
      // 3D White Frontier Church at Street Vanishing Center
      addBoxMesh(envGroup, 3.8, 4.0, 4.6, 0, 2.0, -24, 0xf5f5f4);
      addCylinderMesh(envGroup, 0.05, 2.7, 1.9, 4, 0, 4.9, -24, 0x57534e, { ry: Math.PI / 4 });
      addBoxMesh(envGroup, 1.35, 2.2, 1.35, 0, 5.6, -22.8, 0xe7e5e4);
      addCylinderMesh(envGroup, 0.03, 1.15, 2.1, 4, 0, 7.75, -22.8, 0x57534e, { ry: Math.PI / 4 });
      addBoxMesh(envGroup, 0.14, 0.95, 0.14, 0, 9.1, -22.8, 0x292524);
      addBoxMesh(envGroup, 0.65, 0.14, 0.14, 0, 9.25, -22.8, 0x292524);
      addBoxMesh(envGroup, 1.1, 1.9, 0.12, 0, 0.95, -21.68, 0x78350f);
    }

    // Distant Stepped Canyon Mesas
    addCylinderMesh(envGroup, 4.8, 6.8, 9.5, 7, -14, 4.75, -36, isNight ? 0x334155 : 0xc97a4b);
    addCylinderMesh(envGroup, 5.2, 7.6, 11.2, 7, 15, 5.6, -38, isNight ? 0x1e293b : 0xbc6d41);
  }

  const cloudTint = isBlockyWorld ? 0xffffff : isNight ? 0x64748b : 0xfef3c7;
  clouds.push(buildSculptedCloud3D(envGroup, -8, 11.5, -28, 1.5, cloudTint, isBlockyWorld));
  clouds.push(buildSculptedCloud3D(envGroup, 7.5, 13.0, -32, 1.85, cloudTint, isBlockyWorld));
  clouds.push(buildSculptedCloud3D(envGroup, 0.5, 10.2, -35, 1.3, cloudTint, isBlockyWorld));

  if (isBlockyWorld) {
    // Signature PixelatePast Roblox-style vibrant blocky buildings & square voxel trees
    [
      { x: -3.6, z: -5.2, w: 2.2, h: 4.4, d: 2.2, c: 0xef4444 },
      { x: 3.6, z: -5.6, w: 2.4, h: 5.0, d: 2.4, c: 0x3b82f6 },
      { x: -4.2, z: -12.0, w: 2.8, h: 6.2, d: 2.6, c: 0xfacc15 },
      { x: 4.2, z: -12.5, w: 2.6, h: 5.6, d: 2.6, c: 0x10b981 },
    ].forEach((b) => {
      addBoxMesh(envGroup, b.w, b.h, b.d, b.x, b.h * 0.5, b.z, b.c, { toonEdges: true });
      addBoxMesh(envGroup, b.w + 0.25, 0.35, b.d + 0.25, b.x, b.h + 0.17, b.z, 0xf8fafc, { toonEdges: true });
    });
    [-2.4, 2.5].forEach((tx) => {
      addBoxMesh(envGroup, 0.45, 1.6, 0.45, tx, 0.8, -3.2, 0x78350f, { toonEdges: true });
      addBoxMesh(envGroup, 1.65, 1.45, 1.65, tx, 2.2, -3.2, 0x16a34a, { toonEdges: true });
    });
  }

  // Style-distinct 3D set overlays so EngineeredWithin / Zack D. / Three D Series look unmistakably different
  if (isCutawayWorld) {
    ground.material = new THREE.MeshStandardMaterial({ color: '#090d16', roughness: 0.78, metalness: 0.2 });
    const grid = new THREE.GridHelper(32, 32, '#38bdf8', '#1e293b');
    grid.position.y = 0.015;
    envGroup.add(grid);

    const shellGeo = new THREE.CylinderGeometry(2.2, 2.2, 3.4, 24, 1, true, 0, Math.PI * 1.25);
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.14,
      roughness: 0.2,
      side: THREE.DoubleSide,
    });
    const shell = new THREE.Mesh(shellGeo, shellMat);
    shell.position.set(0, 1.8, -3.4);
    envGroup.add(shell);

    const coreMat = new THREE.MeshStandardMaterial({
      color: '#f97316',
      emissive: '#fb923c',
      emissiveIntensity: 0.65,
      metalness: 0.6,
      roughness: 0.3,
    });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 2.6, 18), coreMat);
    core.position.set(0, 1.65, -3.4);
    core.userData.isCutawayGear = true;
    envGroup.add(core);

    const gearMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', metalness: 0.75, roughness: 0.25 });
    [
      { x: -1.45, y: 2.1, r: 0.75, spd: 1 },
      { x: 1.4, y: 1.35, r: 0.6, spd: -1.3 },
    ].forEach((gSpec) => {
      const gear = new THREE.Mesh(new THREE.TorusGeometry(gSpec.r, 0.12, 10, 18), gearMat);
      gear.position.set(gSpec.x, gSpec.y, -3.2);
      gear.userData.isCutawayGear = true;
      gear.userData.gearSpeed = gSpec.spd;
      envGroup.add(gear);
    });
  } else if (isPbrWorld) {
    ground.material = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.15 });
    const stageRing = new THREE.Mesh(
      new THREE.RingGeometry(2.3, 2.45, 48),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide })
    );
    stageRing.rotation.x = -Math.PI / 2;
    stageRing.position.y = 0.02;
    envGroup.add(stageRing);
  } else if (isCivilWorld) {
    const arrowMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    [-2.4, 2.4].forEach((ax) => {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 10), arrowMat);
      shaft.rotation.z = Math.PI / 2;
      shaft.position.set(ax, 1.4, -2.5);
      envGroup.add(shaft);
    });
  }

  return { envGroup, clouds };
}

function getOrCreateSharedStage(W, H) {
  if (!canUseWebGL()) return null;
  const cacheKey = `${W}x${H}`;
  const existing = stageCacheBySize.get(cacheKey);
  if (existing) {
    return existing;
  }
  if (stageCacheBySize.size >= 3) {
    const oldestKey = stageCacheBySize.keys().next().value;
    const oldest = stageCacheBySize.get(oldestKey);
    try { oldest?.renderer?.dispose?.(); } catch {}
    stageCacheBySize.delete(oldestKey);
  }

  try {
    const glCanvas = document.createElement('canvas');
    glCanvas.width = W;
    glCanvas.height = H;
    const renderer = new THREE.WebGLRenderer({
      canvas: glCanvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, W / H, 0.1, 150);

    // Sky gradient backdrop quad (Layer 0, depthWrite=false, fog=false)
    const skyMat = new THREE.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x3e7fd2) },
        uHorizon: { value: new THREE.Color(0xb8d0ec) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.9999, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        varying vec2 vUv;
        void main() {
          float h = smoothstep(0.28, 0.92, vUv.y);
          gl_FragColor = vec4(mix(uHorizon, uTop, h), 1.0);
        }
      `,
    });
    const skyQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), skyMat);
    skyQuad.frustumCulled = false;
    skyQuad.renderOrder = -100;
    scene.add(skyQuad);

    const hemiLight = new THREE.HemisphereLight(0xb8d0ec, 0x64748b, 0.9);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff7ed, 1.95);
    dirLight.position.set(10, 18, 12);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 55;
    dirLight.shadow.camera.left = -14;
    dirLight.shadow.camera.right = 14;
    dirLight.shadow.camera.top = 14;
    dirLight.shadow.camera.bottom = -14;
    dirLight.shadow.bias = -0.0012;
    scene.add(dirLight);

    // Pre-allocate 8 ground-anchored 2D Cartoon Plane slots on NOINK_LAYER (`alphaTest: 0.4`, `castShadow: true`)
    const actorSlots = Array.from({ length: 8 }, () => {
      const c2d = document.createElement('canvas');
      c2d.width = 512;
      c2d.height = 640;
      const ctx2d = c2d.getContext('2d');
      const texture = new THREE.CanvasTexture(c2d);
      texture.colorSpace = THREE.SRGBColorSpace;
      const geo = new THREE.PlaneGeometry(3.2, 4.0);
      geo.translate(0, 2.0, 0);
      const mat = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
      });
      const depthMat = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: texture,
        alphaTest: 0.4,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.customDepthMaterial = depthMat;
      mesh.layers.set(NOINK_LAYER);
      mesh.visible = false;
      scene.add(mesh);

      const shadowGeo = new THREE.CircleGeometry(0.92, 24);
      shadowGeo.rotateX(-Math.PI / 2);
      const shadowMat = new THREE.MeshBasicMaterial({
        color: 0x090d16,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
      shadowDisc.position.set(0, 0.02, 0);
      shadowDisc.layers.set(NOINK_LAYER);
      shadowDisc.visible = false;
      scene.add(shadowDisc);
      return { c2d, ctx2d, texture, mesh, shadowDisc };
    });

    // Post-processing pipeline: ink (depth+normal) -> NOINK actors -> DOF -> bloom -> NeutralToneMapping -> grade
    let composer = null;
    let bokehPass = null;
    let inkPass = null;
    try {
      const renderTarget = new THREE.WebGLRenderTarget(W, H, {
        type: THREE.HalfFloatType,
      });
      composer = new EffectComposer(renderer, renderTarget);

      const layer0RenderPass = new RenderPass(scene, camera);
      const origLayer0Render = layer0RenderPass.render.bind(layer0RenderPass);
      layer0RenderPass.render = (r, wBuf, rBuf, delta, mask) => {
        camera.layers.set(0);
        origLayer0Render(r, wBuf, rBuf, delta, mask);
        camera.layers.enableAll();
      };
      composer.addPass(layer0RenderPass);

      const depthTex = new THREE.DepthTexture(W, H);
      const depthRT = new THREE.WebGLRenderTarget(W, H, { depthTexture: depthTex });
      const normalRT = new THREE.WebGLRenderTarget(W, H);
      const normalMat = new THREE.MeshNormalMaterial();

      const inkShaderMat = new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          tDepth: { value: depthTex },
          tNormal: { value: normalRT.texture },
          uResolution: { value: new THREE.Vector2(W, H) },
          uNear: { value: camera.near },
          uFar: { value: camera.far },
          uScaleH: { value: H / 1920 },
          uInkColor: { value: new THREE.Color(0x030303) },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          #include <packing>
          uniform sampler2D tDepth;
          uniform sampler2D tNormal;
          uniform vec2 uResolution;
          uniform float uNear;
          uniform float uFar;
          uniform float uScaleH;
          uniform vec3 uInkColor;
          varying vec2 vUv;

          float readLinDepth(vec2 uv) {
            float fragCoordZ = texture2D(tDepth, uv).x;
            float viewZ = perspectiveDepthToViewZ(fragCoordZ, uNear, uFar);
            return -viewZ;
          }

          void main() {
            float dC = readLinDepth(vUv);
            if (dC > uFar * 0.92) discard;
            float nearFactor = clamp(1.0 - (dC - 4.0) / 36.0, 0.0, 1.0);
            float widthPx = mix(3.3, 5.1, nearFactor) * (uResolution.x / 1080.0);
            widthPx = max(1.0, widthPx * (uScaleH > 0.0 ? 1.0 : 1.0));
            vec2 off = vec2(widthPx / uResolution.x, widthPx / uResolution.y);

            vec3 nC = normalize(texture2D(tNormal, vUv).xyz * 2.0 - 1.0);
            float dR = readLinDepth(clamp(vUv + vec2(off.x, 0.0), vec2(0.0), vec2(1.0)));
            float dL = readLinDepth(clamp(vUv - vec2(off.x, 0.0), vec2(0.0), vec2(1.0)));
            float dU = readLinDepth(clamp(vUv + vec2(0.0, off.y), vec2(0.0), vec2(1.0)));
            float dD = readLinDepth(clamp(vUv - vec2(0.0, off.y), vec2(0.0), vec2(1.0)));

            float edge = 0.0;
            // Discontinuity / second-difference depth check prevents false lines across sloped ground & ocean
            float lapX = abs((dR - dC) - (dC - dL)) / max(dC, 0.001);
            float lapY = abs((dU - dC) - (dC - dD)) / max(dC, 0.001);
            if (lapX >= 0.025 || lapY >= 0.025) {
              edge = 1.0;
            }
            if (dR > uFar * 0.92 || dL > uFar * 0.92 || dU > uFar * 0.92 || dD > uFar * 0.92) {
              edge = 1.0;
            }

            vec2 dirs[4];
            dirs[0] = vec2(off.x, 0.0);
            dirs[1] = vec2(-off.x, 0.0);
            dirs[2] = vec2(0.0, off.y);
            dirs[3] = vec2(0.0, -off.y);
            for (int i = 0; i < 4; i++) {
              vec2 sUv = clamp(vUv + dirs[i], vec2(0.0), vec2(1.0));
              vec3 nN = normalize(texture2D(tNormal, sUv).xyz * 2.0 - 1.0);
              if (dot(nC, nN) <= 0.81915) {
                edge = 1.0;
              }
            }
            if (edge < 0.5) discard;
            gl_FragColor = vec4(uInkColor, 0.92);
          }
        `,
      });
      const inkFsQuad = new FullScreenQuad(inkShaderMat);

      class InkOutlinePass extends Pass {
        constructor() {
          super();
          this.needsSwap = false;
        }
        render(r, writeBuffer, readBuffer) {
          const prevTarget = r.getRenderTarget();
          const prevOverride = scene.overrideMaterial;
          const prevClear = r.autoClear;
          camera.layers.set(0);
          skyQuad.visible = false;

          r.setRenderTarget(depthRT);
          r.clear(true, true, false);
          r.render(scene, camera);

          scene.overrideMaterial = normalMat;
          r.setRenderTarget(normalRT);
          r.clear(true, true, false);
          r.render(scene, camera);

          scene.overrideMaterial = prevOverride;
          skyQuad.visible = true;
          camera.layers.enableAll();

          r.autoClear = false;
          r.setRenderTarget(readBuffer);
          inkFsQuad.render(r);
          r.autoClear = prevClear;
          r.setRenderTarget(prevTarget);
        }
      }
      inkPass = new InkOutlinePass();
      composer.addPass(inkPass);

      class NoInkActorsPass extends Pass {
        constructor() {
          super();
          this.needsSwap = false;
        }
        render(r, writeBuffer, readBuffer) {
          const prevTarget = r.getRenderTarget();
          const prevClear = r.autoClear;
          camera.layers.set(NOINK_LAYER);
          r.autoClear = false;
          r.setRenderTarget(readBuffer);
          r.render(scene, camera);
          r.autoClear = prevClear;
          camera.layers.enableAll();
          r.setRenderTarget(prevTarget);
        }
      }
      composer.addPass(new NoInkActorsPass());

      bokehPass = new BokehPass(scene, camera, {
        focus: 8.0,
        aperture: 0.00018,
        maxblur: 0.0,
      });
      const origBokehRender = bokehPass.render.bind(bokehPass);
      bokehPass.render = (r, wBuf, rBuf, delta, mask) => {
        skyQuad.visible = false;
        camera.layers.set(0);
        try {
          origBokehRender(r, wBuf, rBuf, delta, mask);
        } finally {
          skyQuad.visible = true;
          camera.layers.enableAll();
        }
      };
      bokehPass.enabled = false;
      composer.addPass(bokehPass);

      const bloomPass = new UnrealBloomPass(new THREE.Vector2(W, H), 0.5, 0.6, 1.0);
      composer.addPass(bloomPass);

      const outputPass = new OutputPass();
      composer.addPass(outputPass);

      const gradeShader = {
        uniforms: {
          tDiffuse: { value: null },
          uSaturation: { value: 1.08 },
          uLift: { value: 0.015 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform float uSaturation;
          uniform float uLift;
          varying vec2 vUv;
          void main() {
            vec4 c = texture2D(tDiffuse, vUv);
            float luma = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
            vec3 sat = mix(vec3(luma), c.rgb, uSaturation);
            vec3 lifted = sat + vec3(uLift) * (1.0 - sat);
            gl_FragColor = vec4(clamp(lifted, 0.0, 1.0), c.a);
          }
        `,
      };
      composer.addPass(new ShaderPass(gradeShader));
    } catch {
      composer = null;
    }

    const fgPropGroup = new THREE.Group();
    addBoxMesh(fgPropGroup, 0.9, 0.9, 0.9, -2.35, 0.45, 0, 0x92400e, { toonEdges: true });
    addCylinderMesh(fgPropGroup, 0.36, 0.4, 0.95, 10, 2.35, 0.48, 0, 0x78350f, { toonEdges: true });
    fgPropGroup.visible = false;
    scene.add(fgPropGroup);

    const cached = {
      W,
      H,
      glCanvas,
      renderer,
      composer,
      bokehPass,
      bloomPass: composer ? composer.passes.find((p) => p instanceof UnrealBloomPass) || null : null,
      inkPass,
      skyMat,
      fgPropGroup,
      scene,
      camera,
      hemiLight,
      dirLight,
      actorSlots,
      activeEnvKey: '',
      envGroup: null,
      clouds: [],
    };
    stageCacheBySize.set(cacheKey, cached);
    return cached;
  } catch {
    return null;
  }
}

/**
 * Renders the Lit 3D Environment + PerspectiveCamera + 2D CanvasTexture Cartoon Actors,
 * returning the compositable WebGL `<canvas>` (or `null` cleanly if WebGL is unavailable).
 */
export function renderThreeStageFrame({
  width,
  height,
  t = 0,
  sceneTheme = 'western',
  mood = 'sunset_isolation',
  styleSkillId = 'video-rick-clips-3d-stickman',
  cameraParams = null,
  actors = [],
  glbProps = [],
} = {}) {
  if (!canUseWebGL()) return null;
  const W = Math.max(16, Number(width) || 1080);
  const H = Math.max(16, Number(height) || 1920);
  const st = getOrCreateSharedStage(W, H);
  if (!st) return null;

  const styleBible = getStyleBible(styleSkillId);
  const effT =
    styleBible.posterizeFps > 0
      ? Math.floor(t * styleBible.posterizeFps) / styleBible.posterizeFps
      : t;
  const isNoirMode = styleBible.renderMode === 'noir_3d';
  const isBlockyWorld = styleBible.renderMode === 'blocky_3d';
  const isClayWorld = styleBible.renderMode === 'clay_3d';
  const isNight = isNoirMode || mood === 'horror' || mood === 'rainy_streetlamp' || sceneTheme === 'cosmic';
  const isCityStreet = sceneTheme === 'city_street';
  const isElevatorLobby = sceneTheme === 'elevator_lobby';
  const isAirplaneCabin = sceneTheme === 'airplane_cabin';
  const isOfficeCourtroom = sceneTheme === 'office_courtroom';
  const isOceanShip = sceneTheme === 'ocean_ship' || /\b(ocean|ship|warship|navy|submarine|sea|pirate)\b/.test(String(sceneTheme || ''));
  const isMilitaryCamp = sceneTheme === 'military_camp' || /\b(military|army|soldier|trench|camp)\b/.test(String(sceneTheme || ''));
  const isClassroomHall = sceneTheme === 'classroom_hall' || /\b(classroom|school|exam|chalkboard)\b/.test(String(sceneTheme || ''));
  const isFactoryLab = sceneTheme === 'factory_lab' || /\b(factory|lab|industrial|machine)\b/.test(String(sceneTheme || ''));
  const isGolden = !isNoirMode && !isBlockyWorld && !isClayWorld && (mood === 'sunset_isolation' || mood === 'golden');
  const skyTopHex = isNoirMode || isBlockyWorld || isClayWorld
    ? styleBible.skyTopHex
    : isNight
    ? 0x0f172a
    : isGolden
    ? 0x3b4d7a
    : styleBible.skyTopHex || 0x3e7fd2;
  const horizonHex = isNoirMode || isBlockyWorld || isClayWorld
    ? styleBible.skyHorizonHex
    : isNight
    ? 0x1e293b
    : isGolden
    ? 0xfdba74
    : isElevatorLobby
    ? 0xe2e8f0
    : isAirplaneCabin
    ? 0xdbeafe
    : isOfficeCourtroom
    ? 0xfde68a
    : styleBible.skyHorizonHex || 0xb8d0ec;

  st.scene.background = new THREE.Color(horizonHex);
  st.scene.fog = new THREE.Fog(horizonHex, isElevatorLobby || isAirplaneCabin ? 18 : 26, 98);
  if (st.skyMat) {
    st.skyMat.uniforms.uTop.value.setHex(skyTopHex);
    st.skyMat.uniforms.uHorizon.value.setHex(horizonHex);
  }
  if (st.bloomPass) {
    st.bloomPass.strength = Number.isFinite(styleBible.bloomStrength) ? styleBible.bloomStrength : 0.45;
  }
  st.hemiLight.color.setHex(isNight ? 0x94a3b8 : isGolden ? 0xfed7aa : 0xb8d0ec);
  st.hemiLight.groundColor.setHex(isNight ? 0x1e293b : isGolden ? 0x3b4371 : 0x64748b);
  st.hemiLight.intensity = isNoirMode ? 0.45 : isNight ? 0.92 : isGolden ? 0.72 : 0.72;
  st.dirLight.color.setHex(isNight ? 0xe0f2fe : isGolden ? 0xffe4b5 : 0xfff7ed);
  st.dirLight.intensity = isNoirMode ? 1.6 : isNight ? 1.55 : 1.38;
  const cp = cameraParams || {};
  if (Array.isArray(cp.lightDir) && cp.lightDir.length >= 3) {
    st.dirLight.position.set(
      Number(cp.lightDir[0]) || 10,
      Number(cp.lightDir[1]) || 18,
      Number(cp.lightDir[2]) || 12
    );
  }

  const explicitSetSpec = cp.setSpec && typeof cp.setSpec === 'object' ? cp.setSpec : null;
  const setSpecSig = explicitSetSpec ? JSON.stringify(explicitSetSpec) : '';
  const envKey = `${sceneTheme}|${mood}|${styleBible.id}|${setSpecSig}|v${getModelsLoadVersion()}`;
  if (st.activeEnvKey !== envKey) {
    if (st.envGroup) {
      st.scene.remove(st.envGroup);
    }
    const builtBiome = buildBiomeEnvironmentGroup(sceneTheme, mood, styleBible.renderMode);
    st.envGroup = builtBiome.envGroup;
    st.clouds = builtBiome.clouds;

    const hasExplicitProps =
      explicitSetSpec &&
      ((Array.isArray(explicitSetSpec.structures) && explicitSetSpec.structures.length > 0) ||
        (Array.isArray(explicitSetSpec.props) && explicitSetSpec.props.length > 0));
    if (hasExplicitProps) {
      const builtSet = buildSet(explicitSetSpec);
      builtSet.group.traverse((child) => {
        if (child?.userData?.isGround) child.visible = false;
      });
      st.envGroup.add(builtSet.group);
    }
    st.scene.add(st.envGroup);
    st.activeEnvKey = envKey;
  }

  // Continuous 3D animation (clouds + ocean wave swell + pirate/ghost ship bobbing) to prevent frozen frames
  st.clouds.forEach((cloud, idx) => {
    const base = idx === 0 ? -8 : idx === 1 ? 7.5 : 0.5;
    cloud.position.x = ((base + effT * (0.34 + idx * 0.1) + 22) % 44) - 22;
  });
  if (st.envGroup) {
    st.envGroup.traverse((obj) => {
      if (obj?.userData?.isCutawayGear) {
        obj.rotation.z = effT * (Number(obj.userData.gearSpeed) || 0.85);
      } else if (isOceanShip && obj?.userData?.isWave) {
        const wi = Number(obj.userData.waveIndex || 0);
        obj.position.y = -0.22 + Math.sin(effT * 2.4 + wi * 0.7) * 0.08;
      } else if (isOceanShip && obj?.userData?.isShipPart) {
        obj.rotation.z = Math.sin(effT * 1.15) * 0.022;
        obj.position.y = Math.sin(effT * 1.7) * 0.035;
      } else if (isOceanShip && obj?.userData?.isGhostShip) {
        obj.rotation.z = Math.sin(effT * 0.85 + 1.2) * 0.032;
        obj.position.y = -0.05 + Math.sin(effT * 1.25 + 0.8) * 0.1;
      }
    });
  }

  // Drive THREE.PerspectiveCamera cleanly from computeShotCamera values ("Camera Never Rests")
  const zoom = Math.max(0.6, Math.min(2.4, Number(cp.shotZoom) || 1.0));
  const pivotXNorm = ((Number(cp.pivotX) || W * 0.5) - W * 0.5) / W;
  const shakeXWorld = ((Number(cp.shakeX) || 0) / W) * 6;
  const shakeYWorld = ((Number(cp.shakeY) || 0) / H) * 6;
  const camType = String(cp.shotCam || 'wide_establishing');
  const isCloseup = camType === 'hero_closeup' || camType === 'opponent_closeup' || camType === 'impact_closeup';
  const whipOffset = Number(cp.whipPanOffset || 0) * 3.8;
  const orbitDriftX = Number(cp.orbitDriftX || 0);
  const orbitDriftY = Number(cp.orbitDriftY || 0);

  const rawTargetX = pivotXNorm * 5.2 + shakeXWorld + whipOffset;
  const activeActorCount = actors.filter((a) => a && typeof a.drawIntoCanvas === 'function').length;
  const targetX = activeActorCount <= 1 ? Math.max(-0.85, Math.min(0.85, rawTargetX)) : rawTargetX;
  const isTwoShot = camType === 'two_shot' || camType === 'ms_two';
  const isAerial = camType === 'aerial';
  const isVictory = camType === 'victory_wide';
  const targetY = (isCloseup ? 1.52 : isAerial ? 1.0 : 1.35) + orbitDriftY * 0.4;
  const distZ = (
    camType === 'impact_closeup'
      ? 6.4
      : isCloseup
      ? 7.2
      : camType === 'action_tracking'
      ? 8.6
      : isTwoShot
      ? 9.6
      : isVictory
      ? 12.2
      : 11.2
  ) / zoom;
  // Distinct 3D camera angles per shotCam so every cut shifts azimuth, elevation & perspective
  const angleOffset =
    camType === 'opponent_closeup'
      ? -1.65
      : camType === 'hero_closeup'
      ? 1.35
      : camType === 'impact_closeup'
      ? -1.05
      : isTwoShot
      ? -2.15
      : camType === 'action_tracking'
      ? Math.sin(effT * 0.9) * 1.9
      : isVictory
      ? 2.1
      : isAerial
      ? 0.65
      : Number(cp.shotIndex || 0) % 2 === 0
      ? 1.25
      : -1.25;
  const camY = (isAerial ? 5.8 : isVictory ? 3.25 : camType === 'hero_closeup' ? 1.38 : isCloseup ? 1.65 : 2.55) + shakeYWorld + orbitDriftY;

  const targetFov = W < H ? 54 : 44;
  const targetAspect = W / Math.max(1, H);
  if (st.camera.fov !== targetFov || Math.abs(st.camera.aspect - targetAspect) > 0.001) {
    st.camera.fov = targetFov;
    st.camera.aspect = targetAspect;
    st.camera.updateProjectionMatrix();
  }
  st.camera.position.set(targetX + angleOffset + orbitDriftX, camY, distZ);
  st.camera.lookAt(targetX, targetY, 0);
  if (Number.isFinite(Number(cp.camTiltRad)) && Math.abs(cp.camTiltRad) > 0.0005) {
    st.camera.rotateZ(Number(cp.camTiltRad));
  }
  if (st.envGroup) {
    cullSightLineObstructions(
      st.envGroup,
      [st.camera.position.x, st.camera.position.y, st.camera.position.z],
      [targetX, targetY, 0],
      2.0
    );
  }
  if (st.fgPropGroup) {
    const showFgProp = Number(cp.shotIndex || 0) % 3 === 1 && camType !== 'blueprint_xray';
    st.fgPropGroup.visible = showFgProp;
    if (showFgProp) {
      // Recognisable foreground prop placed at least 2.0m in front of camera lens
      st.fgPropGroup.position.set(targetX, 0, Math.min(3.5, distZ - 2.3));
    }
  }

  // Mount any saved .GLB assets placed on Stage alongside 2D Cutout actors
  if (!st.glbGroup) {
    st.glbGroup = new THREE.Group();
    st.scene.add(st.glbGroup);
  }
  while (st.glbGroup.children.length > 0) {
    st.glbGroup.remove(st.glbGroup.children[0]);
  }
  if (Array.isArray(glbProps) && glbProps.length > 0) {
    for (const gp of glbProps) {
      const srcUrl = gp?.modelUrl || gp?.glbDataUrl;
      if (!srcUrl) continue;
      const cached = getCachedGlbTemplate(srcUrl);
      if (cached) {
        const inst = cached.clone(true);
        const sc = Math.max(0.25, Math.min(4.0, Number(gp.scaleMul) || 1.0));
        inst.scale.multiplyScalar(sc);
        inst.position.set(Number(gp.x3d) || 0, Number(gp.y3d) || 0, Number(gp.z3d) || -0.8);
        if (Number.isFinite(Number(gp.rotY))) inst.rotation.y = Number(gp.rotY);
        st.glbGroup.add(inst);
      } else {
        void loadAndNormalizeGlb(srcUrl, { targetHeightM: 1.8, applyOutline: true });
      }
    }
  }

  // Render each 2D cartoon actor into its offscreen 512x640 transparent canvas & mount on 3D PlaneGeometry
  for (let i = 0; i < st.actorSlots.length; i++) {
    const slot = st.actorSlots[i];
    const actor = actors[i];
    if (!actor || typeof actor.drawIntoCanvas !== 'function') {
      slot.mesh.visible = false;
      if (slot.shadowDisc) slot.shadowDisc.visible = false;
      continue;
    }
    slot.ctx2d.clearRect(0, 0, slot.c2d.width, slot.c2d.height);
    slot.ctx2d.save();
    try {
      actor.drawIntoCanvas(slot.ctx2d, slot.c2d.width, slot.c2d.height);
    } finally {
      slot.ctx2d.restore();
    }
    slot.texture.needsUpdate = true;
    const rawX3d = ((Number(actor.screenX) || W * 0.5) - W * 0.5) / W * 5.4;
    const x3d = W < H ? Math.max(-2.1, Math.min(2.1, rawX3d)) : rawX3d;
    const y3d = Math.max(0, Number(actor.elevPx || 0) / H) * 8.0;
    const z3d = Number.isFinite(Number(actor.z3d)) ? Number(actor.z3d) : (i % 2 === 0 ? 0.15 : -0.35);
    const aScale = Math.max(0.35, Math.min(2.2, Number(actor.scaleMul) || 1.0));
    slot.mesh.position.set(x3d, y3d, z3d);
    slot.mesh.scale.set(aScale, aScale, aScale);
    slot.mesh.visible = true;
    if (slot.shadowDisc) {
      const airShrink = Math.max(0.45, 1 / (1 + y3d * 0.25));
      slot.shadowDisc.position.set(x3d, 0.02, z3d);
      slot.shadowDisc.scale.set(aScale * airShrink, 1, aScale * 0.55 * airShrink);
      slot.shadowDisc.visible = true;
    }
  }

  if (st.bokehPass) {
    const dofCfg = resolveShotDofParams(camType, cp.dof, distZ, H);
    st.bokehPass.enabled = dofCfg.dofPx > 0;
    if (st.bokehPass.uniforms) {
      st.bokehPass.uniforms.focus.value = dofCfg.focusDist;
      st.bokehPass.uniforms.aperture.value = dofCfg.aperture;
      st.bokehPass.uniforms.maxblur.value = dofCfg.maxblur;
    }
  }

  let composerErr = '';
  if (st.composer) {
    try {
      st.composer.render();
    } catch (err) {
      composerErr = err instanceof Error ? err.message : String(err || 'composer error');
      st.renderer.render(st.scene, st.camera);
    }
  } else {
    st.renderer.render(st.scene, st.camera);
  }
  const gl = st.renderer.getContext();
  let sampleBot = '';
  try {
    const px = new Uint8Array(4);
    gl.readPixels(Math.floor(W * 0.5), Math.floor(H * 0.16), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    sampleBot = `${px[0]},${px[1]},${px[2]}`;
  } catch {
    sampleBot = 'err';
  }
  // Automatic safety net: if composer ever produces near-uniform sky pixels instead of lit 3D geometry, re-render directly
  let directSample = '';
  if (st.composer && !composerErr) {
    try {
      const pxTop = new Uint8Array(4);
      gl.readPixels(Math.floor(W * 0.5), Math.floor(H * 0.88), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pxTop);
      const botParts = sampleBot.split(',').map(Number);
      const sameTone =
        botParts.length === 3 &&
        Math.abs(botParts[0] - pxTop[0]) < 24 &&
        Math.abs(botParts[1] - pxTop[1]) < 24 &&
        Math.abs(botParts[2] - pxTop[2]) < 24;
      if (sameTone && st.envGroup && st.envGroup.children.length > 0) {
        st.renderer.render(st.scene, st.camera);
        const px2 = new Uint8Array(4);
        gl.readPixels(Math.floor(W * 0.5), Math.floor(H * 0.16), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px2);
        directSample = `${px2[0]},${px2[1]},${px2[2]}`;
      }
    } catch {
      // ignore direct fallback test error
    }
  }
  const modelCount = st.envGroup
    ? st.envGroup.children.filter((c) => c && c.visible !== false && !c.userData?.isGround).length
    : 0;
  try {
    st.glCanvas.__modelCount = modelCount;
    const diagObj = {
      useComposer: Boolean(st.composer),
      composerErr,
      sceneTheme,
      mood,
      styleSkillId: styleBible.id,
      envTotal: st.envGroup ? st.envGroup.children.length : 0,
      envVisible: st.envGroup ? st.envGroup.children.filter((c) => c && c.visible !== false).length : 0,
      modelCount,
      actors: actors.filter((a) => a && typeof a.drawIntoCanvas === 'function').length,
      camPos: st.camera.position.toArray().map((n) => Number(n.toFixed(2))),
      glError: gl?.getError?.() ?? 0,
      sampleBot,
      ...(directSample ? { directSample } : {}),
    };
    st.glCanvas.__threeDiag = diagObj;
    if (typeof window !== 'undefined') {
      window.__threeStageDiag = diagObj;
    }
  } catch {
    // ignore read-only property
  }
  return st.glCanvas;
}
