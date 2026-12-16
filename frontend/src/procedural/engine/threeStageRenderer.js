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

const NOINK_LAYER = 1;
const stageCacheBySize = new Map();
let sharedToonGradient = null;

function getStageToonGradient() {
  if (sharedToonGradient) return sharedToonGradient;
  const data = new Uint8Array([118, 255]);
  const tex = new THREE.DataTexture(data, 2, 1, THREE.RedFormat);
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

function buildSculptedCloud3D(group, x, y, z, scale = 1, tint = 0xfef3c7) {
  const cloud = new THREE.Group();
  cloud.position.set(x, y, z);
  const mat = new THREE.MeshLambertMaterial({ color: tint });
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

function buildBiomeEnvironmentGroup(themeKey, moodKey) {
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
  const groundColor = isNight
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
  ground.receiveShadow = true;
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
    // Sunlit ocean wave ridges + wooden ship deck foreground
    for (let z = 3; z >= -26; z -= 3.8) {
      addBoxMesh(envGroup, 18, 0.08, 0.45, 0, 0.04, z, 0x38bdf8, { castShadow: false, toonEdges: false });
    }
    addBoxMesh(envGroup, 7.6, 0.25, 11, 0, 0.12, 0.5, 0x926239, { toonEdges: true });
    // Toon-inked warship in mid-distance with dazzle stripes, bridge & smokestack
    addBoxMesh(envGroup, 12.5, 2.4, 3.4, 0, 1.2, -13.5, 0x475569, { toonEdges: true });
    addBoxMesh(envGroup, 2.2, 2.42, 3.45, -2.5, 1.21, -13.5, 0xf8fafc, { toonEdges: true });
    addBoxMesh(envGroup, 1.8, 2.42, 3.45, 1.8, 1.21, -13.5, 0x0f172a, { toonEdges: true });
    addBoxMesh(envGroup, 4.2, 3.2, 2.4, -0.8, 3.8, -13.5, 0x64748b, { toonEdges: true });
    addCylinderMesh(envGroup, 0.55, 0.65, 3.0, 12, 2.4, 3.6, -13.5, 0x1e293b, { toonEdges: true });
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
    // Sunlit ocean wave ridges + wooden ship deck foreground
    for (let z = 3; z >= -26; z -= 3.8) {
      addBoxMesh(envGroup, 18, 0.08, 0.45, 0, 0.04, z, 0x38bdf8, { castShadow: false, toonEdges: false });
    }
    addBoxMesh(envGroup, 7.6, 0.25, 11, 0, 0.12, 0.5, 0x926239, { toonEdges: true });
    // Toon-inked warship in mid-distance with dazzle stripes, bridge & smokestack
    addBoxMesh(envGroup, 12.5, 2.4, 3.4, 0, 1.2, -13.5, 0x475569, { toonEdges: true });
    addBoxMesh(envGroup, 2.2, 2.42, 3.45, -2.5, 1.21, -13.5, 0xf8fafc, { toonEdges: true });
    addBoxMesh(envGroup, 1.8, 2.42, 3.45, 1.8, 1.21, -13.5, 0x0f172a, { toonEdges: true });
    addBoxMesh(envGroup, 4.2, 3.2, 2.4, -0.8, 3.8, -13.5, 0x64748b, { toonEdges: true });
    addCylinderMesh(envGroup, 0.55, 0.65, 3.0, 12, 2.4, 3.6, -13.5, 0x1e293b, { toonEdges: true });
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
    // Forest Clearing Pine Trees + Wooden Cabin + Boulders
    const treeSpots = [
      [-5.2, -3.5, 1.15],
      [5.4, -4.5, 1.25],
      [-6.2, -11, 1.4],
      [6.0, -12, 1.35],
      [-3.8, -19, 1.2],
      [4.2, -20, 1.3],
    ];
    treeSpots.forEach(([tx, tz, sc]) => {
      addCylinderMesh(envGroup, 0.26 * sc, 0.34 * sc, 2.2 * sc, 8, tx, 1.1 * sc, tz, 0x78350f);
      addCylinderMesh(envGroup, 0.1, 1.45 * sc, 2.8 * sc, 10, tx, 3.0 * sc, tz, 0x166534);
      addCylinderMesh(envGroup, 0.05, 1.1 * sc, 2.3 * sc, 10, tx, 4.4 * sc, tz, 0x15803d);
    });
    addBoxMesh(envGroup, 4.4, 3.4, 4.0, 0, 1.7, -23, 0x78350f);
    addCylinderMesh(envGroup, 0.1, 3.6, 1.8, 4, 0, 4.2, -23, 0x451a03, { ry: Math.PI / 4 });
  } else if (isCity) {
    // 3D Urban / Cyber Street Skyscrapers & Streetlamps
    [
      [-6.5, -5, 4.2, 10, 5.5, 0x475569],
      [6.5, -5, 4.2, 11, 5.5, 0x334155],
      [-6.8, -14, 4.5, 13, 6.0, 0x64748b],
      [6.8, -14, 4.5, 12, 6.0, 0x475569],
    ].forEach(([bx, bz, bw, bh, bd, col]) => {
      addBoxMesh(envGroup, bw, bh, bd, bx, bh * 0.5, bz, col);
      addBoxMesh(envGroup, bw * 0.65, bh * 0.65, 0.12, bx + (bx < 0 ? bw * 0.51 : -bw * 0.51), bh * 0.55, bz, 0xfef08a, {
        emissive: 0xfacc15,
        emissiveIntensity: 0.42,
      });
    });
    addBoxMesh(envGroup, 4.6, 12.5, 4.6, 0, 6.25, -26, 0x334155);
  } else {
    // Default Western / Workshop / Market 3D Perspective Street Set
    const leftWall = isWorkshop ? 0xb47844 : 0x8d99ae;
    const rightWall = isWorkshop ? 0x92603a : 0xa47148;
    const leftRoof = isWorkshop ? 0x78350f : 0x5c4033;
    const rightRoof = isWorkshop ? 0x451a03 : 0x7f4f24;

    // Saloon / Craft Buildings + Raised Timber Boardwalks + Porch Pillars
    [
      { x: -6.4, wall: leftWall, roof: leftRoof, porchX: -4.1 },
      { x: 6.4, wall: rightWall, roof: rightRoof, porchX: 4.1 },
    ].forEach(({ x, wall, roof, porchX }) => {
      [-5.5, -14.5].forEach((zPos, bIdx) => {
        addBoxMesh(envGroup, 4.6, 5.2, 6.8, x, 2.6, zPos, wall);
        addBoxMesh(envGroup, 5.4, 0.85, 7.2, x, 5.55, zPos, roof);
        // Raised boardwalk
        addBoxMesh(envGroup, 1.8, 0.36, 7.4, porchX, 0.18, zPos, 0x9c6b3e);
        // Porch awning + posts
        addBoxMesh(envGroup, 1.9, 0.18, 7.0, porchX, 3.25, zPos, roof);
        [-2.8, 0, 2.8].forEach((dz) => {
          addBoxMesh(envGroup, 0.16, 3.0, 0.16, porchX + (x < 0 ? 0.72 : -0.72), 1.68, zPos + dz, 0x451a03);
        });
        // Warm glowing windows
        addBoxMesh(envGroup, 0.12, 1.35, 1.6, x + (x < 0 ? 2.34 : -2.34), 2.3, zPos - (bIdx === 0 ? 1.1 : -1.0), 0xfde047, {
          emissive: 0xf59e0b,
          emissiveIntensity: 0.45,
        });
      });
    });

    // Foreground & Midground Wooden Hitching Fences + Barrels
    buildWoodFence(envGroup, -4.4, -2.5, -1.6, 3);
    buildWoodFence(envGroup, 2.5, 4.4, -1.6, 3);
    addCylinderMesh(envGroup, 0.42, 0.38, 1.05, 12, -3.5, 0.525, -3.1, 0x78350f);
    addCylinderMesh(envGroup, 0.42, 0.38, 1.05, 12, 3.55, 0.525, -3.2, 0x78350f);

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

  const cloudTint = isNight ? 0x64748b : 0xfef3c7;
  clouds.push(buildSculptedCloud3D(envGroup, -8, 11.5, -28, 1.5, cloudTint));
  clouds.push(buildSculptedCloud3D(envGroup, 7.5, 13.0, -32, 1.85, cloudTint));
  clouds.push(buildSculptedCloud3D(envGroup, 0.5, 10.2, -35, 1.3, cloudTint));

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
        depthTexture: new THREE.DepthTexture(W, H),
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
            float edge = 0.0;
            vec2 dirs[4];
            dirs[0] = vec2(off.x, 0.0);
            dirs[1] = vec2(-off.x, 0.0);
            dirs[2] = vec2(0.0, off.y);
            dirs[3] = vec2(0.0, -off.y);
            for (int i = 0; i < 4; i++) {
              vec2 sUv = clamp(vUv + dirs[i], vec2(0.0), vec2(1.0));
              float dN = readLinDepth(sUv);
              if (abs(dN - dC) / max(dC, 0.001) >= 0.01) {
                edge = 1.0;
              }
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
  cameraParams = null,
  actors = [],
} = {}) {
  if (!canUseWebGL()) return null;
  const W = Math.max(16, Number(width) || 1080);
  const H = Math.max(16, Number(height) || 1920);
  const st = getOrCreateSharedStage(W, H);
  if (!st) return null;

  const isNight = mood === 'horror' || mood === 'rainy_streetlamp' || sceneTheme === 'cosmic';
  const isCityStreet = sceneTheme === 'city_street';
  const isElevatorLobby = sceneTheme === 'elevator_lobby';
  const isAirplaneCabin = sceneTheme === 'airplane_cabin';
  const isOfficeCourtroom = sceneTheme === 'office_courtroom';
  const isOceanShip = sceneTheme === 'ocean_ship' || /\b(ocean|ship|warship|navy|submarine|sea)\b/.test(String(sceneTheme || ''));
  const isMilitaryCamp = sceneTheme === 'military_camp' || /\b(military|army|soldier|trench|camp)\b/.test(String(sceneTheme || ''));
  const isClassroomHall = sceneTheme === 'classroom_hall' || /\b(classroom|school|exam|chalkboard)\b/.test(String(sceneTheme || ''));
  const isFactoryLab = sceneTheme === 'factory_lab' || /\b(factory|lab|industrial|machine)\b/.test(String(sceneTheme || ''));
  const isGolden = mood === 'sunset_isolation' || mood === 'golden';
  const skyTopHex = isNight ? 0x0f172a : isGolden ? 0x4b5d94 : 0x3e7fd2;
  const horizonHex = isNight
    ? 0x1e293b
    : isGolden
    ? 0xfdba74
    : isElevatorLobby
    ? 0xe2e8f0
    : isAirplaneCabin
    ? 0xdbeafe
    : isOfficeCourtroom
    ? 0xfde68a
    : 0xb8d0ec;

  st.scene.background = new THREE.Color(horizonHex);
  st.scene.fog = new THREE.Fog(horizonHex, isElevatorLobby || isAirplaneCabin ? 14 : 18, 68);
  if (st.skyMat) {
    st.skyMat.uniforms.uTop.value.setHex(skyTopHex);
    st.skyMat.uniforms.uHorizon.value.setHex(horizonHex);
  }
  st.hemiLight.color.setHex(isNight ? 0x64748b : isGolden ? 0xfed7aa : 0xb8d0ec);
  st.hemiLight.groundColor.setHex(isNight ? 0x0f172a : isGolden ? 0x3b4371 : 0x64748b);
  st.hemiLight.intensity = isNight ? 0.48 : isGolden ? 0.62 : 0.65;
  st.dirLight.color.setHex(isNight ? 0xcbd5e1 : isGolden ? 0xffe4b5 : 0xfff7ed);
  st.dirLight.intensity = isNight ? 0.85 : 1.28;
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
  const envKey = `${sceneTheme}|${mood}|${setSpecSig}|v${getModelsLoadVersion()}`;
  if (st.activeEnvKey !== envKey) {
    if (st.envGroup) {
      st.scene.remove(st.envGroup);
    }
    const hasExplicitStructures =
      explicitSetSpec && Array.isArray(explicitSetSpec.structures) && explicitSetSpec.structures.length > 0;
    const useDataDrivenSet =
      hasExplicitStructures ||
      sceneTheme === 'western' ||
      sceneTheme === 'city' ||
      sceneTheme === 'city_street' ||
      sceneTheme === 'castle' ||
      sceneTheme === 'forest';
    if (useDataDrivenSet) {
      const baseSpec = getBiomeSetSpec(sceneTheme === 'city_street' ? 'city' : sceneTheme, mood);
      const resolvedSpec = hasExplicitStructures
        ? explicitSetSpec
        : explicitSetSpec
        ? { ...baseSpec, props: [...(baseSpec.props || []), ...(explicitSetSpec.props || [])] }
        : baseSpec;
      const builtSet = buildSet(resolvedSpec);
      st.envGroup = builtSet.group;
      st.clouds = [];
    } else {
      const built = buildBiomeEnvironmentGroup(sceneTheme, mood);
      st.envGroup = built.envGroup;
      st.clouds = built.clouds;
    }
    st.scene.add(st.envGroup);
    st.activeEnvKey = envKey;
  }

  // Slow 3D cloud parallax drift
  st.clouds.forEach((cloud, idx) => {
    const base = idx === 0 ? -8 : idx === 1 ? 7.5 : 0.5;
    cloud.position.x = ((base + t * (0.28 + idx * 0.08) + 22) % 44) - 22;
  });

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
  const targetY = (isCloseup ? 1.65 : 1.55) + orbitDriftY * 0.4;
  const distZ = (isCloseup ? 8.4 : 11.4) / zoom;
  // Low-angle / over-the-shoulder perspective framing for dramatic closeups
  const shoulderShift = camType === 'opponent_closeup' ? -0.3 : camType === 'hero_closeup' ? 0.25 : 0;
  const camY = (isCloseup ? 1.55 : 2.35) + shakeYWorld + orbitDriftY;

  const targetFov = W < H ? 54 : 44;
  const targetAspect = W / Math.max(1, H);
  if (st.camera.fov !== targetFov || Math.abs(st.camera.aspect - targetAspect) > 0.001) {
    st.camera.fov = targetFov;
    st.camera.aspect = targetAspect;
    st.camera.updateProjectionMatrix();
  }
  st.camera.position.set(targetX + shoulderShift + orbitDriftX, camY, distZ);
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

  if (st.composer) {
    st.composer.render();
  } else {
    st.renderer.render(st.scene, st.camera);
  }
  const modelCount = st.envGroup
    ? st.envGroup.children.filter((c) => c && c.visible !== false && !c.userData?.isGround).length
    : 0;
  try {
    st.glCanvas.__modelCount = modelCount;
  } catch {
    // ignore read-only canvas property
  }
  return st.glCanvas;
}
