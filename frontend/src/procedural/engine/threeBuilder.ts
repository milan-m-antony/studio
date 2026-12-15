import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { StudioAsset } from '../assets/assetRegistry.js';
import {
  capture25DModel,
  colorLuminance,
  cssColorToHexInt,
  isSkinToneHex,
  type Captured25DModel,
  type CapturedPrimitive,
} from './capture25d.js';

export interface SampledAssetPalette {
  headColor: number;
  skinColor: number;
  hairColor: number;
  torsoColor: number;
  shirtColor: number;
  pantsColor: number;
  accentColor: number;
  scarfColor: number;
  gogglesColor: number;
  beltColor: number;
  bootColor: number;
  gloveColor: number;
  hasGoggles: boolean;
  hasScarf: boolean;
  hasCape: boolean;
  hasBeltBuckle: boolean;
}

export interface ThreeRigHandles {
  root: THREE.Group;
  bodyRoot: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  leftWing?: THREE.Group;
  rightWing?: THREE.Group;
  fxGroup?: THREE.Group;
  cape?: THREE.Group;
  tail?: THREE.Group;
  extras: THREE.Group[];
  archetype: 'humanoid' | 'volumetric' | 'equipment' | 'layer' | 'custom3d';
  creatureKind?: 'winged' | 'quadruped' | 'floating' | 'biped' | 'prop';
  customOnUpdate?: (t: number, action: string) => void;
  compileError?: string;
  buildMs: number;
  baseHipY: number;
  baseHipX?: number;
}

let cachedToonGradient: THREE.DataTexture | null = null;

export function getTwoStepToonGradient(): THREE.DataTexture {
  if (cachedToonGradient) return cachedToonGradient;
  const data = new Uint8Array([120, 255]);
  const tex = new THREE.DataTexture(data, 2, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedToonGradient = tex;
  return tex;
}

function makeMat(
  color: number,
  roughness = 0.48,
  metalness = 0.08,
  emissive = 0x000000,
  emissiveIntensity = 0
) {
  if (metalness < 0.35 && emissiveIntensity <= 0.01) {
    return new THREE.MeshToonMaterial({
      color,
      gradientMap: getTwoStepToonGradient(),
      emissive,
      emissiveIntensity,
    });
  }
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
}

function colorSaturation(hexInt: number): number {
  const r = (hexInt >> 16) & 0xff;
  const g = (hexInt >> 8) & 0xff;
  const b = hexInt & 0xff;
  return Math.max(r, g, b) - Math.min(r, g, b);
}

function isWarmRedOrange(hexInt: number): boolean {
  const r = (hexInt >> 16) & 0xff;
  const g = (hexInt >> 8) & 0xff;
  const b = hexInt & 0xff;
  return r > 155 && r > g * 1.4 && r > b * 1.6;
}

function isCyanBlue(hexInt: number): boolean {
  const r = (hexInt >> 16) & 0xff;
  const g = (hexInt >> 8) & 0xff;
  const b = hexInt & 0xff;
  return b > 140 && b >= g * 0.85 && b > r * 1.35;
}

function isGoldYellow(hexInt: number): boolean {
  const r = (hexInt >> 16) & 0xff;
  const g = (hexInt >> 8) & 0xff;
  const b = hexInt & 0xff;
  return r > 180 && g > 140 && b < 110;
}

/**
 * Derives an accurate semantic 3D color & accessory blueprint from the 2.5D captured geometry shapes.
 */
export function extractPaletteFrom25DCapture(
  asset: StudioAsset | null,
  captured: Captured25DModel
): SampledAssetPalette {
  const label = `${asset?.name || ''} ${(asset?.tags || []).join(' ')} ${asset?.description || ''}`.toLowerCase();
  const defaults: SampledAssetPalette = {
    headColor: 0xd9a074,
    skinColor: 0xd9a074,
    hairColor: 0x1e293b,
    torsoColor: 0x0f766e,
    shirtColor: 0xf8fafc,
    pantsColor: 0x334155,
    accentColor: 0xef4444,
    scarfColor: 0xdc2626,
    gogglesColor: 0x38bdf8,
    beltColor: 0xf5ce4e,
    bootColor: 0x572b0c,
    gloveColor: 0xd9a074,
    hasGoggles: /\b(goggle|visor|aviator|glasses)\b/.test(label),
    hasScarf: /\b(scarf|bandana|headband)\b/.test(label),
    hasCape: /\b(cape|cloak|knight|paladin)\b/.test(label),
    hasBeltBuckle: false,
  };

  const prims = captured.primitives;
  if (prims.length === 0) return defaults;

  const minY = captured.minY;
  const charH = captured.height;
  const cxMid = captured.centerX;

  const headZone = prims.filter((p) => (p.cy - minY) / charH <= 0.34);
  const torsoZone = prims.filter((p) => {
    const ry = (p.cy - minY) / charH;
    return ry > 0.24 && ry <= 0.68;
  });
  const legZone = prims.filter((p) => (p.cy - minY) / charH > 0.60 && (p.cy - minY) / charH <= 0.90);
  const bootZone = prims.filter((p) => (p.cy - minY) / charH > 0.85);

  const areaOf = (p: CapturedPrimitive) => p.w * p.h;
  const largestColor = (list: CapturedPrimitive[], predicate?: (hex: number, p: CapturedPrimitive) => boolean): number | null => {
    let bestArea = -1;
    let bestHex: number | null = null;
    for (const p of list) {
      const hex = cssColorToHexInt(p.fillColor);
      if (predicate && !predicate(hex, p)) continue;
      const a = areaOf(p);
      if (a > bestArea) {
        bestArea = a;
        bestHex = hex;
      }
    }
    return bestHex;
  };

  // 1. Head Skin vs Hair vs Goggles
  const skinFound =
    largestColor(headZone, (hex, p) => isSkinToneHex(hex) && p.w >= 5 && p.h >= 5) ??
    largestColor(prims, (hex, p) => isSkinToneHex(hex) && p.w >= 5 && p.h >= 5);
  const hairFound = largestColor(headZone, (hex, p) => !isSkinToneHex(hex) && colorLuminance(hex) < 120 && p.w >= 4);
  const goggleFound = largestColor(headZone, (hex) => isCyanBlue(hex));
  const headMainFound = skinFound ?? largestColor(headZone, (hex, p) => p.w >= 8 && p.h >= 8 && colorLuminance(hex) > 40);

  // 2. Scarf / Trailing Ribbon behind head/shoulders or red strip
  const scarfPrim = prims.find((p) => {
    const ry = (p.cy - minY) / charH;
    const hex = cssColorToHexInt(p.fillColor);
    return ry >= 0.18 && ry <= 0.56 && (isWarmRedOrange(hex) || p.minX < cxMid - captured.width * 0.22) && p.w >= 6;
  });

  // 3. Torso Vest / Armor vs Inner Shirt vs Belt Buckle (prefer colored vest/armor over white tee)
  const torsoVest = largestColor(
    torsoZone,
    (hex, p) =>
      p !== scarfPrim &&
      colorLuminance(hex) > 20 &&
      !(colorLuminance(hex) > 205 && colorSaturation(hex) < 40) &&
      !isGoldYellow(hex) &&
      p.h >= 6
  );
  const torsoMain =
    torsoVest ??
    largestColor(torsoZone, (hex, p) => p !== scarfPrim && colorLuminance(hex) > 20 && p.h >= 6);
  const shirtFound = largestColor(
    torsoZone,
    (hex, p) => p !== scarfPrim && colorLuminance(hex) > 200 && colorSaturation(hex) < 40 && p.w >= 4
  );
  const goldBuckle = torsoZone.find((p) => isGoldYellow(cssColorToHexInt(p.fillColor)) && p.w < 14);

  // 4. Pants vs Boots vs Accent
  const pantsMain = largestColor(legZone, (hex) => colorLuminance(hex) > 15);
  const bootMain = largestColor(bootZone, (hex) => colorLuminance(hex) > 12) ?? pantsMain;
  const gloveFound = largestColor(
    torsoZone,
    (hex, p) => p.w <= 16 && p.h <= 16 && (isWarmRedOrange(hex) || isSkinToneHex(hex) || colorLuminance(hex) > 70)
  );
  const vibrantAccent = largestColor(prims, (hex) => colorSaturation(hex) > 65);

  return {
    skinColor: skinFound ?? headMainFound ?? defaults.skinColor,
    headColor: headMainFound ?? defaults.headColor,
    hairColor: hairFound ?? defaults.hairColor,
    torsoColor: torsoMain ?? defaults.torsoColor,
    shirtColor: shirtFound ?? defaults.shirtColor,
    pantsColor: pantsMain ?? defaults.pantsColor,
    accentColor: vibrantAccent ?? defaults.accentColor,
    scarfColor: scarfPrim ? cssColorToHexInt(scarfPrim.fillColor) : defaults.scarfColor,
    gogglesColor: goggleFound ?? defaults.gogglesColor,
    beltColor: goldBuckle ? cssColorToHexInt(goldBuckle.fillColor) : defaults.beltColor,
    bootColor: bootMain ?? defaults.bootColor,
    gloveColor: gloveFound ?? skinFound ?? defaults.gloveColor,
    hasGoggles: Boolean(goggleFound) || defaults.hasGoggles,
    hasScarf: Boolean(scarfPrim) || defaults.hasScarf,
    hasCape: defaults.hasCape || Boolean(scarfPrim && scarfPrim.h > charH * 0.28),
    hasBeltBuckle: Boolean(goldBuckle),
  };
}

/**
 * Converts a captured 2.5D closed polygon primitive into a centered beveled 3D ExtrudeGeometry mesh.
 */
function buildBeveledExtrusionMesh(
  prim: CapturedPrimitive,
  scaleUnit: number,
  depth: number,
  pivotX: number,
  pivotY: number,
  mat: THREE.Material
): THREE.Mesh | null {
  if (prim.points.length < 3) return null;
  const deduped: Array<{ x: number; y: number }> = [];
  for (const pt of prim.points) {
    const lx = (pt.x - pivotX) * scaleUnit;
    const ly = -(pt.y - pivotY) * scaleUnit;
    if (!Number.isFinite(lx) || !Number.isFinite(ly)) continue;
    const prev = deduped[deduped.length - 1];
    if (!prev || Math.hypot(lx - prev.x, ly - prev.y) > 0.003) {
      deduped.push({ x: lx, y: ly });
    }
  }
  if (deduped.length > 2) {
    const first = deduped[0];
    const last = deduped[deduped.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= 0.003) {
      deduped.pop();
    }
  }
  if (deduped.length < 3) return null;

  const shape = new THREE.Shape();
  shape.moveTo(deduped[0].x, deduped[0].y);
  for (let i = 1; i < deduped.length; i++) {
    shape.lineTo(deduped[i].x, deduped[i].y);
  }
  shape.closePath();

  try {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: Math.min(0.055, depth * 0.34),
      bevelSize: Math.min(0.042, depth * 0.24),
      bevelSegments: 4,
      curveSegments: 10,
    });
    geo.translate(0, 0, -depth * 0.5);
    return new THREE.Mesh(geo, mat);
  } catch {
    return null;
  }
}

function buildStrokeTubeGroup(
  prim: CapturedPrimitive,
  scaleUnit: number,
  pivotX: number,
  pivotY: number,
  mat: THREE.Material
): THREE.Group | null {
  if (prim.points.length < 2) return null;
  const g = new THREE.Group();
  const r = Math.max(0.025, Math.min(0.14, (prim.strokeWidth || 3) * scaleUnit * 0.52));
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < prim.points.length - 1; i++) {
    const a = prim.points[i];
    const b = prim.points[i + 1];
    const ax = (a.x - pivotX) * scaleUnit;
    const ay = -(a.y - pivotY) * scaleUnit;
    const bx = (b.x - pivotX) * scaleUnit;
    const by = -(b.y - pivotY) * scaleUnit;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 0.004) continue;

    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r, len, 10), mat);
    cyl.position.set((ax + bx) * 0.5, (ay + by) * 0.5, 0);
    const dir = new THREE.Vector3(bx - ax, by - ay, 0).normalize();
    cyl.quaternion.setFromUnitVectors(up, dir);
    g.add(cyl);

    const joint = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 8), mat);
    joint.position.set(ax, ay, 0);
    g.add(joint);
  }
  const last = prim.points[prim.points.length - 1];
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 8), mat);
  cap.position.set((last.x - pivotX) * scaleUnit, -(last.y - pivotY) * scaleUnit, 0);
  g.add(cap);
  return g.children.length > 0 ? g : null;
}

function createPrimitive3DMesh(
  prim: CapturedPrimitive,
  scaleUnit: number,
  pivotX: number,
  pivotY: number,
  depth: number,
  mat: THREE.Material
): THREE.Object3D | null {
  if (prim.isStroke) {
    return buildStrokeTubeGroup(prim, scaleUnit, pivotX, pivotY, mat);
  }
  if (prim.kind === 'circle' || prim.kind === 'ellipse') {
    const rx = Math.max(0.018, prim.w * 0.5 * scaleUnit);
    const ry = Math.max(0.018, prim.h * 0.5 * scaleUnit);
    const rz = Math.max(0.018, Math.min(Math.max(depth * 0.55, Math.min(rx, ry) * 0.85), 0.38));
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), mat);
    mesh.scale.set(rx, ry, rz);
    mesh.position.set((prim.cx - pivotX) * scaleUnit, -(prim.cy - pivotY) * scaleUnit, 0);
    return mesh;
  }
  return buildBeveledExtrusionMesh(prim, scaleUnit, depth, pivotX, pivotY, mat);
}

function buildEquipmentMeshGroup(
  asset: StudioAsset,
  pal: SampledAssetPalette,
  captured: Captured25DModel
): THREE.Group {
  const g = new THREE.Group();
  const label = `${asset.name || ''} ${(asset.tags || []).join(' ')} ${asset.subCategory || ''}`.toLowerCase();

  // Always sculpt from actual 2.5D captured primitives first so EVERY custom & built-in equipment matches its 2.5D art!
  if (captured.primitives.length > 0) {
    const scaleUnit = Math.min(
      1.45 / Math.max(12, captured.height),
      1.85 / Math.max(12, captured.width)
    );
    const total = Math.max(1, captured.primitives.length);
    const isMetal = /\b(sword|blade|axe|steel|armor|gun|rifle|shotgun|blaster|metal|brass|jetpack|shield|helm|iron|robot)\b/.test(label);
    const isGroundProp =
      asset.anchor === 'groundWorld' ||
      /\b(campfire|chest|door|pillar|ladder|boat|tree|rock|anvil|barrel|crate)\b/.test(label);
    const liftY = isGroundProp ? 0.04 : 0.42;

    captured.primitives.slice(0, 64).forEach((prim, idx) => {
      const col = cssColorToHexInt(prim.fillColor, pal.torsoColor);
      const sat = colorSaturation(col);
      const lum = colorLuminance(col);
      const minorPx = Math.min(prim.w, prim.h);
      const isGlow =
        (sat > 115 && lum > 120 && Math.max(prim.w, prim.h) < captured.height * 0.45) ||
        /\b(flame|fire|glow|rune|crystal|orb|lantern|lamp|torch|blaze)\b/.test(label) && (isGoldYellow(col) || isCyanBlue(col) || isWarmRedOrange(col));

      const depth = Math.max(0.08, Math.min(0.42, minorPx * scaleUnit * 0.72));
      const zOff = ((idx / Math.max(1, total - 1)) - 0.5) * 0.035;
      const mat = makeMat(
        col,
        isGlow ? 0.2 : isMetal ? 0.3 : 0.52,
        isMetal && !isGlow ? 0.6 : 0.12,
        isGlow ? col : 0x000000,
        isGlow ? 0.65 : 0
      );
      const m = createPrimitive3DMesh(prim, scaleUnit, prim.cx, prim.cy, depth, mat);
      if (m) {
        m.position.set(
          (prim.cx - captured.centerX) * scaleUnit,
          (captured.maxY - prim.cy) * scaleUnit + liftY,
          zOff
        );
        g.add(m);
      }
    });
    return g;
  }

  if (/\b(sword|blade|katana|dagger|saber|scimitar)\b/.test(label)) {
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.35, 0.04),
      makeMat(0xe2e8f0, 0.2, 0.85, pal.accentColor, 0.25)
    );
    blade.position.y = 0.78;
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.22, 4),
      makeMat(0xf8fafc, 0.2, 0.9, pal.accentColor, 0.35)
    );
    tip.rotation.y = Math.PI / 4;
    tip.position.y = 1.56;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.12), makeMat(0xf5ce4e, 0.28, 0.78));
    guard.position.y = 0.1;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.34, 10), makeMat(0x451a03, 0.75, 0.1));
    grip.position.y = -0.1;
    g.add(blade, tip, guard, grip);
    return g;
  }

  if (/\b(gun|rifle|shotgun|pistol|blaster|carbine)\b/.test(label)) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.3, 12), makeMat(0x334155, 0.3, 0.85));
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(0.35, 0.18, 0);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.12), makeMat(pal.torsoColor, 0.45, 0.4));
    body.position.set(-0.08, 0.12, 0);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.1), makeMat(0x78350f, 0.65, 0.1));
    stock.position.set(-0.5, 0.05, 0);
    stock.rotation.z = 0.15;
    g.add(barrel, body, stock);
    return g;
  }

  if (/\b(lantern|lamp|torch|crystal|staff|orb)\b/.test(label)) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.45, 10), makeMat(0x78350f, 0.65, 0.15));
    shaft.position.y = 0.55;
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 1),
      makeMat(pal.accentColor, 0.18, 0.15, pal.accentColor, 0.85)
    );
    orb.position.y = 1.38;
    const cage = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 8, 16), makeMat(0xf5ce4e, 0.3, 0.8));
    cage.position.y = 1.38;
    g.add(shaft, orb, cage);
    return g;
  }

  if (/\b(ladder|stairs|step)\b/.test(label)) {
    const railMat = makeMat(0x92400e, 0.7, 0.08);
    const rungMat = makeMat(0x78350f, 0.75, 0.08);
    for (const sx of [-0.28, 0.28]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.9, 0.07), railMat);
      rail.position.set(sx, 0.95, 0);
      g.add(rail);
    }
    for (let i = 0; i < 6; i++) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.05), rungMat);
      rung.position.set(0, 0.25 + i * 0.28, 0);
      g.add(rung);
    }
    return g;
  }

  // Fallback for any custom 2.5D prop: true layered beveled extrusion of captured 2.5D shapes!
  if (captured.primitives.length > 0) {
    const scaleUnit = 1.25 / Math.max(12, captured.height);
    const total = captured.primitives.length;
    captured.primitives.slice(0, 32).forEach((prim, idx) => {
      const col = cssColorToHexInt(prim.fillColor, pal.torsoColor);
      const zOff = ((idx / Math.max(1, total - 1)) - 0.5) * 0.12;
      const depth = 0.24 - Math.abs(zOff) * 0.5;
      const m = buildBeveledExtrusionMesh(
        prim,
        scaleUnit,
        Math.max(0.08, depth),
        captured.centerX,
        captured.maxY,
        makeMat(col, 0.42, 0.22)
      );
      if (m) {
        m.position.z = zOff;
        g.add(m);
      }
    });
    return g;
  }

  const core = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 0.36), makeMat(pal.torsoColor, 0.4, 0.4));
  core.position.y = 0.5;
  g.add(core);
  return g;
}

/**
 * Sculpts ANY captured 2.5D character, dragon, beast, bird, spirit, or mech directly into a volumetric 3D rig,
 * preserving its exact 2.5D shapes & palette while grouping wings, head, tail, and legs for real 3D animation.
 */
function buildVolumetricSculptedRig(
  asset: StudioAsset | null,
  pal: SampledAssetPalette,
  captured: Captured25DModel,
  nameAndTags: string,
  t0: number
): ThreeRigHandles {
  const root = new THREE.Group();
  root.name = asset?.name || 'Studio_3D_Volumetric';
  const bodyRoot = new THREE.Group();
  root.add(bodyRoot);

  const hips = new THREE.Group();
  const torso = new THREE.Group();
  const head = new THREE.Group();
  const leftShoulder = new THREE.Group();
  const leftElbow = new THREE.Group();
  const rightShoulder = new THREE.Group();
  const rightElbow = new THREE.Group();
  const leftHip = new THREE.Group();
  const leftKnee = new THREE.Group();
  const rightHip = new THREE.Group();
  const rightKnee = new THREE.Group();
  const leftWing = new THREE.Group();
  const rightWing = new THREE.Group();
  const tail = new THREE.Group();
  const fxGroup = new THREE.Group();
  const extras: THREE.Group[] = [];

  const isWinged =
    /\b(dragon|wyvern|drake|owl|bird|eagle|hawk|crow|raven|phoenix|bat|angel|fairy|griffin|pegasus|fly|flap|wing)\b/.test(
      nameAndTags
    ) ||
    (asset?.supportedActions || []).some((a) => /\b(fly|flap|hover)\b/i.test(a));
  const isFloating =
    /\b(ghost|spirit|specter|wraith|drone|orb|ufo|hover|float|haunt|wisp)\b/.test(nameAndTags) ||
    asset?.builtInKind === 'ghost';
  const isQuadruped =
    !isFloating &&
    /\b(wolf|dog|horse|pony|deer|stag|lion|tiger|cat|bear|fox|boar|frog|toad|beast|spider)\b/.test(nameAndTags);

  const creatureKind: ThreeRigHandles['creatureKind'] = isWinged
    ? 'winged'
    : isFloating
    ? 'floating'
    : isQuadruped
    ? 'quadruped'
    : 'biped';

  const prims = captured.primitives;
  const charW = Math.max(12, captured.width);
  const charH = Math.max(18, captured.height);
  const capRatio = charW / charH;
  const scaleUnit = Math.min(1.65 / charH, 2.75 / charW);
  const maxDim3D = Math.max(charW, charH) * scaleUnit;
  const isCompositeScene =
    capRatio > 1.25 ||
    /\b(sleigh|carriage|wagon|team|duo|group|ship|boat|vehicle|car|truck|train|rider)\b/.test(nameAndTags);

  // Determine torso centroid in 2D canvas space so `hips` sits at the true center of mass
  const coreCandidates = prims.filter(
    (p) => !p.isStroke && p.w * p.h >= charW * charH * 0.04 && (p.cy - captured.minY) / charH <= 0.78
  );
  const torsoSeed = coreCandidates[0] || prims[0];
  const centerX2D = torsoSeed ? torsoSeed.cx : captured.centerX;
  const centerY2D = torsoSeed ? torsoSeed.cy : captured.minY + charH * 0.45;

  const to3dX = (x2d: number) => (x2d - captured.centerX) * scaleUnit;
  const to3dY = (y2d: number) => (captured.maxY - y2d) * scaleUnit;

  const baseHipX = to3dX(centerX2D);
  const rawHipY = to3dY(centerY2D);
  const baseHipY = Math.max(0.28, Math.min(1.05, Number.isFinite(rawHipY) ? rawHipY : 0.65));

  hips.position.set(baseHipX, baseHipY, 0);
  bodyRoot.add(hips);
  hips.add(torso);

  // Estimate dominant anatomical joint anchors in 3D world space
  const headCenterY2D = captured.minY + charH * 0.25;
  const neckAnchor = {
    x: to3dX(Math.min(captured.maxX - charW * 0.12, centerX2D + charW * 0.16)),
    y: Math.max(baseHipY + 0.08, to3dY(headCenterY2D + charH * 0.08)),
  };
  const wingAnchor = {
    x: to3dX(centerX2D - charW * 0.06),
    y: Math.max(baseHipY + 0.14, to3dY(captured.minY + charH * 0.34)),
  };
  const tailAnchor = {
    x: to3dX(centerX2D - charW * 0.18),
    y: Math.max(0.18, baseHipY - 0.04),
  };
  const legAnchorY = Math.max(0.22, baseHipY * 0.72);

  head.position.set(neckAnchor.x - baseHipX, neckAnchor.y - baseHipY, 0);
  torso.add(head);

  leftWing.position.set(wingAnchor.x - baseHipX, wingAnchor.y - baseHipY, 0.14);
  rightWing.position.set(wingAnchor.x - baseHipX, wingAnchor.y - baseHipY, -0.14);
  torso.add(leftWing, rightWing);

  tail.position.set(tailAnchor.x - baseHipX, tailAnchor.y - baseHipY, 0);
  hips.add(tail);

  leftHip.position.set(0, legAnchorY - baseHipY, 0.1);
  rightHip.position.set(0, legAnchorY - baseHipY, -0.1);
  hips.add(leftHip, rightHip, fxGroup);

  if (prims.length === 0) {
    // Minimal clean creature/spirit fallback only when capture returned empty
    const core = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.26, 0.56, 8, 14),
      makeMat(pal.torsoColor, 0.52, 0.12)
    );
    torso.add(core);
    const buildMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(1));
    return {
      root,
      bodyRoot,
      hips,
      torso,
      head,
      leftShoulder,
      leftElbow,
      rightShoulder,
      rightElbow,
      leftHip,
      leftKnee,
      rightHip,
      rightKnee,
      leftWing,
      rightWing,
      tail,
      fxGroup,
      extras,
      archetype: 'volumetric',
      creatureKind,
      buildMs,
      baseHipY,
      baseHipX,
    };
  }

  let legIdx = 0;
  const total = Math.max(1, prims.length);
  const sliced = prims.slice(0, 64);

  sliced.forEach((p, idx) => {
    const ry = (p.cy - captured.minY) / charH;
    const rx = (p.cx - captured.centerX) / charW;
    const wFrac = p.w / charW;
    const hFrac = p.h / charH;

    const hex = cssColorToHexInt(p.fillColor, pal.torsoColor);
    const sat = colorSaturation(hex);
    const lum = colorLuminance(hex);
    const isSmall = wFrac < 0.2 && hFrac < 0.2;
    const isCoreBody = wFrac >= 0.28 || hFrac >= 0.28;
    const isGlowAccent =
      (sat > 110 && lum > 110 && isSmall) ||
      (/\b(fire|flame|blaze|glow|magic|eye)\b/.test(nameAndTags) && (isGoldYellow(hex) || isCyanBlue(hex)) && isSmall);

    const roughness = isGlowAccent ? 0.22 : p.isStroke ? 0.62 : 0.48;
    const metalness = /\b(clockwork|armor|knight|robot|drone|mech|steel|gold)\b/.test(nameAndTags) ? 0.52 : 0.1;
    const mat = makeMat(
      hex,
      roughness,
      metalness,
      isGlowAccent ? hex : 0x000000,
      isGlowAccent ? 0.65 : 0
    );

    const minorPx = Math.min(p.w, p.h);
    const baseDepth = isCoreBody
      ? Math.max(0.24, Math.min(0.56, minorPx * scaleUnit * 0.85))
      : isSmall
      ? Math.max(0.08, Math.min(0.22, minorPx * scaleUnit * 0.9))
      : Math.max(0.14, Math.min(0.36, minorPx * scaleUnit * 0.68));
    const zBias = ((idx / total) - 0.5) * 0.025;

    const px3d = to3dX(p.cx);
    const py3d = to3dY(p.cy);

    // 1. Wing / Dorsal Fin / Flap Appendage
    const looksLikeWing =
      !isCompositeScene &&
      isWinged &&
      ry <= 0.62 &&
      rx <= 0.12 &&
      hFrac >= 0.14 &&
      wFrac >= 0.1 &&
      !isSmall &&
      p !== torsoSeed;

    if (looksLikeWing) {
      const wingDepth = Math.max(0.045, Math.min(0.09, baseDepth * 0.35));
      for (const side of [1, -1]) {
        const wPivot = side > 0 ? leftWing : rightWing;
        const m = createPrimitive3DMesh(
          p,
          scaleUnit,
          p.cx,
          p.cy,
          wingDepth,
          mat
        );
        if (m) {
          m.position.set(
            px3d - wingAnchor.x,
            py3d - wingAnchor.y,
            side * 0.06 + zBias
          );
          m.rotation.x = side * 0.22;
          m.rotation.y = side * -0.14;
          wPivot.add(m);
        }
      }
      return;
    }

    // 2. Small Head Details (Eyes, Pupils, Horns, Highlights) -> Mirror symmetrically across +-Z head flanks
    const looksLikeSideHeadDetail =
      !isCompositeScene &&
      !isFloating &&
      ry <= 0.48 &&
      wFrac <= 0.16 &&
      hFrac <= 0.16 &&
      !p.isStroke;

    if (looksLikeSideHeadDetail) {
      const flankZ = Math.max(0.11, Math.min(0.21, maxDim3D * 0.11)) + zBias * 0.3;
      for (const side of [1, -1]) {
        const m = createPrimitive3DMesh(p, scaleUnit, p.cx, p.cy, 0.06, mat);
        if (m) {
          m.position.set(px3d - neckAnchor.x, py3d - neckAnchor.y, side * flankZ);
          head.add(m);
        }
      }
      return;
    }

    // 3. Head / Neck / Snout / Horns
    const looksLikeHead = !isCompositeScene && ry <= 0.46 && rx >= -0.04 && !isCoreBody;
    const looksLikeHeadGlobe =
      !isCompositeScene && ry <= 0.44 && rx >= 0.12 && wFrac < 0.42 && hFrac < 0.42;
    if (looksLikeHead || looksLikeHeadGlobe) {
      const m = createPrimitive3DMesh(p, scaleUnit, p.cx, p.cy, baseDepth, mat);
      if (m) {
        m.position.set(px3d - neckAnchor.x, py3d - neckAnchor.y, zBias);
        head.add(m);
      }
      return;
    }

    // 4. Tail / Tail Flame / Rear Cape
    const looksLikeTail = !isCompositeScene && rx <= -0.22 && ry >= 0.32 && hFrac < 0.55;
    if (looksLikeTail) {
      const m = createPrimitive3DMesh(p, scaleUnit, p.cx, p.cy, Math.min(0.24, baseDepth), mat);
      if (m) {
        m.position.set(px3d - tailAnchor.x, py3d - tailAnchor.y, zBias);
        tail.add(m);
      }
      return;
    }

    // 5. Lower Legs / Claws / Feet -> Pair cleanly across Left / Right hips so creature stands solidly in 3D
    const looksLikeLeg = !isCompositeScene && !isFloating && ry >= 0.66 && !isCoreBody;
    if (looksLikeLeg) {
      const useSingleSplit = wFrac < 0.18 && sliced.filter((q) => (q.cy - captured.minY) / charH >= 0.66).length <= 3;
      if (useSingleSplit) {
        for (const side of [1, -1]) {
          const hipGrp = side > 0 ? leftHip : rightHip;
          const m = createPrimitive3DMesh(p, scaleUnit, p.cx, p.cy, Math.max(0.09, baseDepth * 0.75), mat);
          if (m) {
            m.position.set(px3d - baseHipX, py3d - legAnchorY, side * 0.04 + zBias * 0.2);
            hipGrp.add(m);
          }
        }
      } else {
        const hipGrp = legIdx % 2 === 0 ? leftHip : rightHip;
        const zOff = (legIdx % 2 === 0 ? 0.03 : -0.03) + zBias * 0.2;
        legIdx++;
        const m = createPrimitive3DMesh(p, scaleUnit, p.cx, p.cy, Math.max(0.09, baseDepth * 0.75), mat);
        if (m) {
          m.position.set(px3d - baseHipX, py3d - legAnchorY, zOff);
          hipGrp.add(m);
        }
      }
      return;
    }

    // 6. Core Body / Belly / Spine Spikes -> Center torso mass
    const m = createPrimitive3DMesh(p, scaleUnit, p.cx, p.cy, baseDepth, mat);
    if (m) {
      m.position.set(px3d - baseHipX, py3d - baseHipY, zBias);
      torso.add(m);
    }
  });

  const buildMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(1));
  return {
    root,
    bodyRoot,
    hips,
    torso,
    head,
    leftShoulder,
    leftElbow,
    rightShoulder,
    rightElbow,
    leftHip,
    leftKnee,
    rightHip,
    rightKnee,
    leftWing,
    rightWing,
    tail,
    fxGroup,
    extras,
    archetype: 'volumetric',
    creatureKind,
    buildMs,
    baseHipY,
    baseHipX,
  };
}

export function compileCustom3DCode(rawCode: string): {
  fn: ((ctx3d: Record<string, unknown>) => unknown) | null;
  error: string;
} {
  let code = String(rawCode || '').trim();
  if (!code) return { fn: null, error: '' };
  code = code
    .replace(/^```(?:js|javascript|ts|typescript)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .replace(/^\s*import\s+[^;]+;?\s*$/gm, '')
    .trim();
  if (!code) return { fn: null, error: '' };
  try {
    const fn = new Function(
      'env',
      `const { THREE, root, action, t, scale, state, helpers, makeMat, addBox, addSphere, addCylinder, addCone, addTorus, addCapsule, addPoly } = env;\n${code}`
    ) as (ctx3d: Record<string, unknown>) => unknown;
    return { fn, error: '' };
  } catch (err) {
    return { fn: null, error: err instanceof Error ? err.message : 'Syntax error in 3D script.' };
  }
}

export function generateEditable3DCode(asset: StudioAsset | null, action = 'idle'): string {
  const captured = capture25DModel(asset, action, 0.25);
  const acts = asset?.supportedActions?.length
    ? asset.supportedActions.join(', ')
    : 'Idle, Walk, Jump, Run, Fly, Attack';
  const title = sanitizeAsciiLabel(asset?.name, 'Custom 3D Model');
  const charW = Math.max(12, captured.width);
  const charH = Math.max(18, captured.height);
  const scaleUnit = Math.min(1.65 / charH, 2.75 / charW);
  const role = asset?.assetRole || 'character';
  const liftY = role === 'equipment' ? 0.32 : 0.02;

  const lines: string[] = [
    `// Three.js 3D Model Script: ${title}`,
    `// @format: threejs_3d`,
    `// @actions: ${acts}`,
    `// Vars in scope: THREE, root, action, t, scale, makeMat, addBox, addSphere, addCylinder, addCone, addTorus, addPoly`,
    ``,
    `const model = new THREE.Group();`,
    `root.add(model);`,
    ``,
  ];

  const prims = captured.primitives.slice(0, 40);
  if (prims.length === 0) {
    lines.push(
      `model.add(addSphere(0, 0.75, 0, 0.35, 0x38bdf8));`,
      `model.add(addBox(0, 0.3, 0, 0.45, 0.55, 0.28, 0xf5ce4e));`
    );
  } else {
    prims.forEach((p, idx) => {
      const hex = cssColorToHexInt(p.fillColor, 0x94a3b8);
      const hexStr = `0x${hex.toString(16).padStart(6, '0')}`;
      const cx = ((p.cx - captured.centerX) * scaleUnit).toFixed(3);
      const cy = ((captured.maxY - p.cy) * scaleUnit + liftY).toFixed(3);
      const z = (((idx / Math.max(1, prims.length - 1)) - 0.5) * 0.05).toFixed(3);
      const w = Math.max(0.04, p.w * scaleUnit);
      const h = Math.max(0.04, p.h * scaleUnit);
      const d = Math.max(0.06, Math.min(0.42, Math.min(w, h) * 0.78));
      const sat = colorSaturation(hex);
      const lum = colorLuminance(hex);
      const glow = sat > 120 && lum > 125 && w < 0.35;

      if (p.kind === 'circle' || p.kind === 'ellipse') {
        const r = ((w + h) * 0.25).toFixed(3);
        const sx = (w / Math.max(0.04, (w + h) * 0.5)).toFixed(2);
        const sy = (h / Math.max(0.04, (w + h) * 0.5)).toFixed(2);
        const sz = (d / Math.max(0.04, (w + h) * 0.5)).toFixed(2);
        lines.push(
          `{ const m = addSphere(${cx}, ${cy}, ${z}, ${r}, ${hexStr}${glow ? ', 0.6' : ''}); m.scale.set(${sx}, ${sy}, ${sz}); model.add(m); }`
        );
      } else if (p.kind === 'polygon' && p.points.length >= 3 && p.points.length <= 16) {
        const ptsArg = p.points
          .map((pt) => `[${((pt.x - captured.centerX) * scaleUnit).toFixed(3)}, ${((captured.maxY - pt.y) * scaleUnit + liftY).toFixed(3)}]`)
          .join(', ');
        lines.push(
          `model.add(addPoly([${ptsArg}], ${d.toFixed(3)}, ${z}, ${hexStr}${glow ? ', 0.6' : ''}));`
        );
      } else {
        lines.push(
          `model.add(addBox(${cx}, ${cy}, ${z}, ${w.toFixed(3)}, ${h.toFixed(3)}, ${d.toFixed(3)}, ${hexStr}${glow ? ', 0.6' : ''}));`
        );
      }
    });
  }

  lines.push(
    ``,
    `// Return a 60 FPS animation loop (edit or let another AI upgrade this!)`,
    `return (time, act) => {`,
    `  const a = String(act || 'idle').toLowerCase();`,
    `  if (/fly|flap|hover|float/.test(a)) {`,
    `    model.position.y = 0.45 + Math.sin(time * 3.8) * 0.16;`,
    `    model.rotation.z = Math.sin(time * 3.8) * 0.08;`,
    `  } else if (/run|dash|sprint|gallop/.test(a)) {`,
    `    model.position.y = Math.abs(Math.sin(time * 11)) * 0.12;`,
    `    model.rotation.z = -0.14 + Math.cos(time * 11) * 0.06;`,
    `  } else if (/walk|trot|travel/.test(a)) {`,
    `    model.position.y = Math.abs(Math.sin(time * 6.5)) * 0.06;`,
    `    model.rotation.y = Math.sin(time * 3.2) * 0.08;`,
    `  } else if (/jump|hop|leap/.test(a)) {`,
    `    model.position.y = Math.abs(Math.sin(time * 4.8)) * 0.55;`,
    `    model.rotation.z = Math.sin(time * 4.8) * 0.18;`,
    `  } else if (/attack|roar|roar|slash|jab|strike|celebrate/.test(a)) {`,
    `    const p = Math.max(0, Math.sin(time * 5.2));`,
    `    model.position.set(p * 0.22, p * 0.14, 0);`,
    `    model.rotation.z = -p * 0.18;`,
    `  } else {`,
    `    model.position.set(0, Math.sin(time * 2.5) * 0.03, 0);`,
    `    model.rotation.set(0, Math.sin(time * 1.1) * 0.06, 0);`,
    `  }`,
    `};`
  );
  return lines.join('\n');
}

export function buildCustom3DAssetFromCode(
  asset: StudioAsset | null,
  rawCode3D: string,
  action = 'idle'
): ThreeRigHandles {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const root = new THREE.Group();
  root.name = sanitizeAsciiLabel(asset?.name, 'Custom3DAsset');
  const bodyRoot = new THREE.Group();
  root.add(bodyRoot);

  const hips = new THREE.Group();
  const torso = new THREE.Group();
  const head = new THREE.Group();
  const leftShoulder = new THREE.Group();
  const leftElbow = new THREE.Group();
  const rightShoulder = new THREE.Group();
  const rightElbow = new THREE.Group();
  const leftHip = new THREE.Group();
  const leftKnee = new THREE.Group();
  const rightHip = new THREE.Group();
  const rightKnee = new THREE.Group();
  bodyRoot.add(hips);
  hips.add(torso);

  const helpers = {
    makeMat: (col: number, glow = 0, roughness = 0.45, metalness = 0.12) =>
      makeMat(col, roughness, metalness, glow > 0 ? col : 0x000000, glow),
    addBox: (x: number, y: number, z: number, w: number, h: number, d: number, col: number, glow = 0) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        makeMat(col, 0.45, 0.12, glow > 0 ? col : 0x000000, glow)
      );
      m.position.set(x, y, z);
      return m;
    },
    addSphere: (x: number, y: number, z: number, r: number, col: number, glow = 0) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(r, 18, 14),
        makeMat(col, 0.42, 0.12, glow > 0 ? col : 0x000000, glow)
      );
      m.position.set(x, y, z);
      return m;
    },
    addCylinder: (x: number, y: number, z: number, rt: number, rb: number, h: number, col: number, glow = 0) => {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(rt, rb, h, 14),
        makeMat(col, 0.45, 0.14, glow > 0 ? col : 0x000000, glow)
      );
      m.position.set(x, y, z);
      return m;
    },
    addCone: (x: number, y: number, z: number, r: number, h: number, col: number, glow = 0) => {
      const m = new THREE.Mesh(
        new THREE.ConeGeometry(r, h, 12),
        makeMat(col, 0.45, 0.14, glow > 0 ? col : 0x000000, glow)
      );
      m.position.set(x, y, z);
      return m;
    },
    addTorus: (x: number, y: number, z: number, r: number, tube: number, col: number, glow = 0) => {
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(r, tube, 10, 22),
        makeMat(col, 0.4, 0.2, glow > 0 ? col : 0x000000, glow)
      );
      m.position.set(x, y, z);
      return m;
    },
    addCapsule: (x: number, y: number, z: number, r: number, len: number, col: number, glow = 0) => {
      const m = new THREE.Mesh(
        new THREE.CapsuleGeometry(r, len, 6, 12),
        makeMat(col, 0.45, 0.12, glow > 0 ? col : 0x000000, glow)
      );
      m.position.set(x, y, z);
      return m;
    },
    addPoly: (pts: Array<[number, number]>, depth: number, z: number, col: number, glow = 0) => {
      const cleaned: Array<[number, number]> = [];
      for (const [px, py] of pts || []) {
        const prev = cleaned[cleaned.length - 1];
        if (!prev || Math.hypot(px - prev[0], py - prev[1]) > 0.003) cleaned.push([px, py]);
      }
      if (cleaned.length < 3) {
        return new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 0.12, depth),
          makeMat(col, 0.45, 0.12, glow > 0 ? col : 0x000000, glow)
        );
      }
      const sh = new THREE.Shape();
      sh.moveTo(cleaned[0][0], cleaned[0][1]);
      for (let i = 1; i < cleaned.length; i++) sh.lineTo(cleaned[i][0], cleaned[i][1]);
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, {
        depth,
        bevelEnabled: true,
        bevelThickness: Math.min(0.04, depth * 0.25),
        bevelSize: Math.min(0.03, depth * 0.2),
        bevelSegments: 3,
      });
      geo.translate(0, 0, -depth * 0.5);
      const m = new THREE.Mesh(geo, makeMat(col, 0.45, 0.12, glow > 0 ? col : 0x000000, glow));
      m.position.z = z;
      return m;
    },
  };

  let compileError = '';
  let customOnUpdate: ((t: number, act: string) => void) | undefined;
  const compiled = compileCustom3DCode(rawCode3D);
  if (compiled.error || !compiled.fn) {
    compileError = compiled.error || 'Could not compile 3D code.';
  } else {
    try {
      const res = compiled.fn({
        THREE,
        root: torso,
        hips,
        torso,
        head,
        action: String(action || 'idle').toLowerCase(),
        t: 0,
        scale: 1,
        state: { action: String(action || 'idle').toLowerCase() },
        helpers,
        ...helpers,
      });
      if (typeof res === 'function') {
        customOnUpdate = res as (t: number, act: string) => void;
      } else if (typeof torso.userData?.onUpdate === 'function') {
        customOnUpdate = torso.userData.onUpdate as (t: number, act: string) => void;
      }
    } catch (err) {
      compileError = err instanceof Error ? err.message : 'Runtime error in 3D code.';
    }
  }

  const buildMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(1));
  return {
    root,
    bodyRoot,
    hips,
    torso,
    head,
    leftShoulder,
    leftElbow,
    rightShoulder,
    rightElbow,
    leftHip,
    leftKnee,
    rightHip,
    rightKnee,
    extras: [],
    archetype: 'custom3d',
    customOnUpdate,
    compileError,
    buildMs,
    baseHipY: 0,
    baseHipX: 0,
  };
}

/**
 * Converts a 2.5D Studio asset into a faithful articulated 3D Three.js character/creature/equipment rig
 * by executing the asset's actual 2.5D draw calls (`capture25DModel`), extracting exact part colors & silhouettes,
 * and binding sculpted 3D meshes & limbs to an animated 3D skeleton (or executing custom `drawCode3D`).
 */
export function buildThreeAssetFrom2D(
  asset: StudioAsset | null,
  action = 'idle',
  custom3DCodeOverride?: string
): ThreeRigHandles {
  if (typeof custom3DCodeOverride === 'string') {
    if (!custom3DCodeOverride.trim()) {
      return buildCustom3DAssetFromCode(asset, '// empty custom 3D scene\n', action);
    }
    return buildCustom3DAssetFromCode(asset, custom3DCodeOverride, action);
  }
  if (asset?.drawCode3D && asset.drawCode3D.trim()) {
    return buildCustom3DAssetFromCode(asset, asset.drawCode3D, action);
  }

  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const captured = capture25DModel(asset, action, 0.25);
  const pal = extractPaletteFrom25DCapture(asset, captured);
  const nameAndTags = `${asset?.name || ''} ${(asset?.tags || []).join(' ')} ${asset?.subCategory || ''} ${asset?.supportedActions?.join(' ') || ''}`.toLowerCase();

  const root = new THREE.Group();
  root.name = asset?.name || 'Studio_3D_Asset';
  const bodyRoot = new THREE.Group();
  root.add(bodyRoot);

  const hips = new THREE.Group();
  const torso = new THREE.Group();
  const head = new THREE.Group();
  const leftShoulder = new THREE.Group();
  const leftElbow = new THREE.Group();
  const rightShoulder = new THREE.Group();
  const rightElbow = new THREE.Group();
  const leftHip = new THREE.Group();
  const leftKnee = new THREE.Group();
  const rightHip = new THREE.Group();
  const rightKnee = new THREE.Group();
  const extras: THREE.Group[] = [];

  const role = asset?.assetRole || 'character';
  const capRatio = captured.width / Math.max(12, captured.height);
  const isNonHumanoidCreature =
    role === 'character' &&
    (capRatio > 1.15 ||
      /\b(santa|sleigh|reindeer|carriage|cart|wagon|mount|rider|car|truck|bike|motorcycle|ship|boat|train|plane|rocket|dragon|wyvern|drake|wolf|dog|horse|pony|deer|stag|panda|bear|frog|toad|lion|tiger|cat|owl|bird|eagle|hawk|crow|raven|phoenix|bat|spider|crab|snake|fish|shark|whale|ghost|spirit|specter|wraith|slime|blob|golem|drone|robot|mech|turret|vehicle|monster|beast|demon|creature|animal|insect|dino|dinosaur|serpent|unicorn|griffin|pegasus|kraken|hydra|quadruped|snowman|tree)\b/.test(
        nameAndTags
      ) ||
      /\b(animals|creatures|monsters|holiday|vehicles|nature|props)\b/.test(nameAndTags) ||
      asset?.builtInKind === 'beast' ||
      asset?.builtInKind === 'ghost' ||
      asset?.builtInKind === 'dog' ||
      asset?.builtInKind === 'horse');

  if (role === 'equipment') {
    const eq = buildEquipmentMeshGroup(asset!, pal, captured);
    bodyRoot.add(eq);
    extras.push(eq);
    const buildMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(1));
    return {
      root,
      bodyRoot,
      hips,
      torso,
      head,
      leftShoulder,
      leftElbow,
      rightShoulder,
      rightElbow,
      leftHip,
      leftKnee,
      rightHip,
      rightKnee,
      extras,
      archetype: 'equipment',
      buildMs,
      baseHipY: 0,
    };
  }

  if (isNonHumanoidCreature) {
    return buildVolumetricSculptedRig(asset, pal, captured, nameAndTags, t0);
  }

  // Accurate Humanoid 2.5D -> 3D Compiler
  const isBoxer =
    /\b(boxer|boxing|jab|uppercut|heavyweight|sparring)\b/.test(nameAndTags) &&
    !/\b(goggle|vest|scarf|knight|sword|adventurer|explorer)\b/.test(nameAndTags);
  const isKnight = /\b(knight|armor|paladin|helm|plate|shield)\b/.test(nameAndTags);

  const skinMat = makeMat(isKnight ? 0x94a3b8 : pal.skinColor, isKnight ? 0.3 : 0.58, isKnight ? 0.65 : 0.04);
  const hairMat = makeMat(isKnight ? 0x64748b : pal.hairColor, isKnight ? 0.3 : 0.72, isKnight ? 0.72 : 0.06);
  const torsoMat = makeMat(pal.torsoColor, isKnight ? 0.3 : 0.52, isKnight ? 0.72 : 0.08);
  const shirtMat = makeMat(pal.shirtColor, 0.52, 0.05);
  const pantsMat = makeMat(pal.pantsColor, 0.56, isKnight ? 0.45 : 0.06);
  const scarfMat = makeMat(pal.scarfColor, 0.48, 0.06);
  const goldMat = makeMat(pal.beltColor, 0.25, 0.82);
  const bootMat = makeMat(pal.bootColor, 0.52, 0.12);
  const gloveMat = makeMat(isBoxer ? pal.gloveColor : skinMat.color.getHex(), 0.38, 0.08);

  const baseHipY = 0.94;
  bodyRoot.add(hips);
  hips.position.set(0, baseHipY, 0);

  // Pelvis + Skirt/Shorts Waist
  const pelvis = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.22, 0.29),
    isBoxer ? torsoMat : pantsMat
  );
  pelvis.position.y = 0.02;
  hips.add(pelvis);

  // Torso Pivot + Undershirt/Chest + Open Vest / Jacket Panels
  torso.position.set(0, 0.1, 0);
  hips.add(torso);
  const innerChest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.21, 0.58, 12),
    isBoxer ? skinMat : shirtMat
  );
  innerChest.scale.set(1.0, 1.0, 0.64);
  innerChest.position.y = 0.29;
  torso.add(innerChest);

  if (isBoxer) {
    const singlet = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.22, 0.46, 12), torsoMat);
    singlet.scale.set(1.02, 1.0, 0.68);
    singlet.position.y = 0.24;
    torso.add(singlet);
  } else {
    // Open front vest / jacket panels in exact captured torsoColor so inner white tee peeks cleanly in front (+Z)
    for (const sx of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.56, 0.31), torsoMat);
      panel.position.set(sx * 0.16, 0.28, -0.01);
      torso.add(panel);
    }
    const backVest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.56, 0.16), torsoMat);
    backVest.position.set(0, 0.28, -0.1);
    torso.add(backVest);

    // Belt + Belt Buckle on front (+Z)
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.09, 0.34), makeMat(0x572b0c, 0.62, 0.18));
    belt.position.y = 0.05;
    torso.add(belt);
    if (pal.hasBeltBuckle || isGoldYellow(pal.beltColor)) {
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.36), goldMat);
      buckle.position.y = 0.05;
      torso.add(buckle);
    }
  }

  // Flowing Scarf / Cape extracted from 2.5D neck/shoulder geometry
  if (pal.hasScarf) {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.068, 8, 18), scarfMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.56, 0);
    const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.48, 0.06), scarfMat);
    scarfTail.position.set(-0.04, 0.38, -0.26);
    scarfTail.rotation.x = -0.34;
    torso.add(collar, scarfTail);
  }

  if (pal.hasCape) {
    const cape = new THREE.Group();
    cape.position.set(0, 0.56, -0.18);
    const capeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.88, 0.04), scarfMat);
    capeMesh.position.set(0, -0.44, -0.05);
    capeMesh.rotation.x = -0.1;
    cape.add(capeMesh);
    torso.add(cape);
  }

  // Head + Accurate Skin + Spiky Hair + Forehead Goggles (front +Z)
  head.position.set(0, 0.62, 0);
  torso.add(head);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.12, 10), skinMat);
  neck.position.y = 0.04;
  const cranium = new THREE.Mesh(
    isKnight ? new THREE.CylinderGeometry(0.21, 0.21, 0.34, 14) : new THREE.SphereGeometry(0.225, 20, 16),
    isKnight ? hairMat : skinMat
  );
  cranium.position.y = 0.23;
  head.add(neck, cranium);

  if (!isKnight) {
    // Full Back/Top Hair Cap + Sculpted Spiky Tufts matching 2.5D top hair
    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hairMat
    );
    hairBack.position.set(0, 0.25, -0.025);
    hairBack.rotation.x = -0.35;
    head.add(hairBack);

    for (const [sx, sy, sz, rz] of [
      [0, 0.46, 0.02, 0],
      [-0.1, 0.43, -0.02, 0.42],
      [0.1, 0.43, -0.02, -0.42],
      [-0.06, 0.41, -0.12, 0.28],
      [0.06, 0.41, -0.12, -0.28],
    ]) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.19, 6), hairMat);
      spike.position.set(sx, sy, sz);
      spike.rotation.z = rz;
      spike.rotation.x = -0.18;
      head.add(spike);
    }

    // Expressive eyes on +Z front face
    for (const ex of [-0.075, 0.075]) {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), makeMat(0xffffff, 0.2, 0.05));
      sclera.position.set(ex, 0.22, 0.2);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), makeMat(0x0f172a, 0.15, 0.1));
      pupil.position.set(ex, 0.22, 0.225);
      head.add(sclera, pupil);
    }

    // Aviator Goggles on forehead when captured
    if (pal.hasGoggles) {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.028, 8, 24), makeMat(0x451a03, 0.6, 0.15));
      strap.rotation.x = Math.PI / 2;
      strap.position.set(0, 0.34, 0);
      head.add(strap);
      for (const gx of [-0.085, 0.085]) {
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.06, 16), goldMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(gx, 0.35, 0.2);
        const lens = new THREE.Mesh(
          new THREE.CylinderGeometry(0.056, 0.056, 0.068, 16),
          makeMat(pal.gogglesColor, 0.15, 0.2, pal.gogglesColor, 0.48)
        );
        lens.rotation.x = Math.PI / 2;
        lens.position.set(gx, 0.35, 0.205);
        head.add(rim, lens);
      }
    }
  } else {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.24), makeMat(0x0f172a, 0.2, 0.9));
    visor.position.set(0, 0.24, 0.11);
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 10), scarfMat);
    plume.rotation.x = -0.5;
    plume.position.set(0, 0.45, -0.05);
    head.add(visor, plume);
  }

  // Arms (Shoulder -> Sleeve UpperArm -> Elbow -> Forearm -> Glove / Hand)
  const sleeveMat = isBoxer ? skinMat : shirtMat;
  const buildArm = (shoulderPivot: THREE.Group, elbowPivot: THREE.Group, side: number) => {
    shoulderPivot.position.set(side * 0.31, 0.5, 0);
    torso.add(shoulderPivot);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.22, 6, 10), sleeveMat);
    upperArm.position.y = -0.14;
    shoulderPivot.add(upperArm);

    elbowPivot.position.set(0, -0.28, 0);
    shoulderPivot.add(elbowPivot);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.2, 6, 10), skinMat);
    forearm.position.y = -0.12;
    elbowPivot.add(forearm);

    const handMesh = isBoxer
      ? new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), gloveMat)
      : new THREE.Mesh(new THREE.SphereGeometry(0.076, 10, 10), makeMat(pal.gloveColor, 0.52, 0.08));
    handMesh.scale.set(1.0, 1.0, isBoxer ? 1.25 : 1.0);
    handMesh.position.y = -0.27;
    elbowPivot.add(handMesh);

    if (isBoxer) {
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.08, 12), goldMat);
      cuff.position.y = -0.18;
      elbowPivot.add(cuff);
    }
  };
  buildArm(leftShoulder, leftElbow, -1);
  buildArm(rightShoulder, rightElbow, 1);

  if (isKnight) {
    const knightSword = buildEquipmentMeshGroup(
      { ...asset!, name: 'Knight Sword', tags: ['sword'], assetRole: 'equipment' },
      pal,
      captured
    );
    knightSword.scale.setScalar(0.7);
    knightSword.rotation.x = Math.PI / 2;
    knightSword.position.set(0, -0.28, 0.12);
    rightElbow.add(knightSword);
  }

  // Legs + Trousers + Boots
  const buildLeg = (hipPivot: THREE.Group, kneePivot: THREE.Group, side: number) => {
    hipPivot.position.set(side * 0.14, 0, 0);
    hips.add(hipPivot);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.28, 6, 12), pantsMat);
    thigh.position.y = -0.21;
    hipPivot.add(thigh);

    kneePivot.position.set(0, -0.44, 0);
    hipPivot.add(kneePivot);

    const shin = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.084, 0.28, 6, 12),
      isBoxer ? skinMat : pantsMat
    );
    shin.position.y = -0.2;
    kneePivot.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.15, 0.29), bootMat);
    boot.position.set(0, -0.41, 0.05);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.045, 0.31), makeMat(0x0f172a, 0.85, 0.05));
    sole.position.set(0, -0.48, 0.05);
    kneePivot.add(boot, sole);
  };
  buildLeg(leftHip, leftKnee, -1);
  buildLeg(rightHip, rightKnee, 1);

  const buildMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(1));
  return {
    root,
    bodyRoot,
    hips,
    torso,
    head,
    leftShoulder,
    leftElbow,
    rightShoulder,
    rightElbow,
    leftHip,
    leftKnee,
    rightHip,
    rightKnee,
    extras,
    archetype: 'humanoid',
    buildMs,
    baseHipY,
  };
}

/**
 * Animates the real 3D skeletal hierarchy smoothly across ALL character, combat & locomotion actions.
 */
export function updateThreeAssetPose(
  rig: ThreeRigHandles,
  actionRaw: string,
  t: number,
  recoilPulse = 0
): void {
  const act = String(actionRaw || 'idle').toLowerCase();

  rig.bodyRoot.rotation.set(0, 0, 0);
  rig.bodyRoot.position.set(0, 0, 0);
  rig.hips.position.set(rig.baseHipX || 0, rig.baseHipY, 0);
  rig.hips.rotation.set(0, 0, 0);
  rig.torso.rotation.set(0, 0, 0);
  rig.head.rotation.set(0, 0, 0);
  rig.leftShoulder.rotation.set(0, 0, 0);
  rig.leftElbow.rotation.set(0, 0, 0);
  rig.rightShoulder.rotation.set(0, 0, 0);
  rig.rightElbow.rotation.set(0, 0, 0);
  rig.leftHip.rotation.set(0, 0, 0);
  rig.leftKnee.rotation.set(0, 0, 0);
  rig.rightHip.rotation.set(0, 0, 0);
  rig.rightKnee.rotation.set(0, 0, 0);
  if (rig.leftWing) rig.leftWing.rotation.set(0, 0, 0);
  if (rig.rightWing) rig.rightWing.rotation.set(0, 0, 0);
  if (rig.tail) rig.tail.rotation.set(0, 0, 0);

  if (rig.archetype === 'custom3d') {
    if (rig.customOnUpdate) {
      try {
        rig.customOnUpdate(t, act);
      } catch {
        // ignore transient frame error in pasted code
      }
    } else if (/fly|flap|hover|float/.test(act)) {
      rig.bodyRoot.position.y = 0.42 + Math.sin(t * 3.8) * 0.15;
      rig.bodyRoot.rotation.z = Math.sin(t * 3.8) * 0.08;
    } else if (/run|dash|sprint|gallop/.test(act)) {
      rig.bodyRoot.position.y = Math.abs(Math.sin(t * 11)) * 0.12;
      rig.bodyRoot.rotation.z = -0.14 + Math.cos(t * 11) * 0.06;
    } else if (/walk|trot|travel/.test(act)) {
      rig.bodyRoot.position.y = Math.abs(Math.sin(t * 6.5)) * 0.06;
      rig.bodyRoot.rotation.y = Math.sin(t * 3.2) * 0.08;
    } else if (/jump|hop|leap/.test(act)) {
      rig.bodyRoot.position.y = Math.abs(Math.sin(t * 4.8)) * 0.52;
      rig.bodyRoot.rotation.z = Math.sin(t * 4.8) * 0.16;
    } else if (/attack|roar|slash|jab|strike|celebrate/.test(act)) {
      const p = Math.max(0, Math.sin(t * 5.2));
      rig.bodyRoot.position.set(p * 0.2, p * 0.14, 0);
      rig.bodyRoot.rotation.z = -p * 0.18;
    } else {
      rig.bodyRoot.position.y = Math.sin(t * 2.4) * 0.03;
    }
    return;
  }

  if (rig.archetype === 'equipment') {
    if (/slash|swing|attack|cast/.test(act) || recoilPulse > 0.05) {
      rig.bodyRoot.rotation.z = Math.sin(t * 8.5) * 0.65;
      rig.bodyRoot.rotation.x = Math.cos(t * 8.5) * 0.25;
      rig.bodyRoot.position.y = Math.abs(Math.sin(t * 8.5)) * 0.14;
    } else if (/blaze|glow|open|thrust/.test(act)) {
      rig.bodyRoot.position.y = Math.abs(Math.sin(t * 4.5)) * 0.1;
      rig.bodyRoot.scale.setScalar(1 + Math.sin(t * 6.5) * 0.06);
    } else if (/row|travel|walk|trot/.test(act)) {
      rig.bodyRoot.rotation.z = Math.sin(t * 4.2) * 0.14;
      rig.bodyRoot.rotation.x = Math.cos(t * 2.8) * 0.08;
      rig.bodyRoot.position.y = Math.abs(Math.sin(t * 4.2)) * 0.08;
    } else if (/spin|pan|draw|fire|aim/.test(act)) {
      rig.bodyRoot.rotation.y = Math.sin(t * 2.8) * 0.42;
      rig.bodyRoot.position.z = -recoilPulse * 0.18;
    } else {
      rig.bodyRoot.position.y = Math.sin(t * 2.4) * 0.045;
      rig.bodyRoot.rotation.y = Math.sin(t * 1.1) * 0.06;
    }
    return;
  }

  if (rig.archetype === 'volumetric') {
    const hx = rig.baseHipX || 0;
    const hy = rig.baseHipY;
    const isFloatCreature = rig.creatureKind === 'floating';

    if (/fly|flap|hover|float|haunt|boost|drift/.test(act)) {
      const hoverY = 0.58 + Math.sin(t * 3.8) * 0.18;
      const flap = Math.sin(t * 9.5) * 0.52;
      rig.hips.position.set(hx + Math.cos(t * 1.9) * 0.08, hy + hoverY, 0);
      rig.hips.rotation.z = -0.14 + Math.sin(t * 3.8) * 0.09;
      rig.torso.rotation.x = Math.sin(t * 1.9) * 0.06;
      rig.head.rotation.z = 0.12 + Math.cos(t * 3.8) * 0.08;
      if (rig.leftWing) {
        rig.leftWing.rotation.x = flap;
        rig.leftWing.rotation.y = -0.15 + Math.cos(t * 9.5) * 0.18;
      }
      if (rig.rightWing) {
        rig.rightWing.rotation.x = -flap;
        rig.rightWing.rotation.y = 0.15 - Math.cos(t * 9.5) * 0.18;
      }
      if (rig.tail) {
        rig.tail.rotation.z = Math.sin(t * 5.5) * 0.22;
        rig.tail.rotation.y = Math.cos(t * 4.2) * 0.28;
      }
      rig.leftHip.rotation.z = -0.35 + Math.sin(t * 3.8) * 0.12;
      rig.rightHip.rotation.z = -0.25 - Math.sin(t * 3.8) * 0.12;
    } else if (/roar|howl|spot|celebrate|cheer|victory/.test(act)) {
      const roarPulse = Math.max(0, Math.sin(t * 5.2));
      rig.hips.position.set(hx, hy + roarPulse * 0.16, 0);
      rig.hips.rotation.z = 0.18 + roarPulse * 0.16;
      rig.head.rotation.z = 0.24 + roarPulse * 0.28;
      rig.head.rotation.y = Math.sin(t * 18) * 0.09 * roarPulse;
      if (rig.leftWing) rig.leftWing.rotation.x = 0.35 + roarPulse * 0.45;
      if (rig.rightWing) rig.rightWing.rotation.x = -(0.35 + roarPulse * 0.45);
      if (rig.tail) {
        rig.tail.rotation.y = Math.sin(t * 9) * 0.38;
        rig.tail.rotation.z = -0.18;
      }
    } else if (/attack|strike|bite|slam|slash|swing|fire|blaze|cast|jab|cross|uppercut|combo/.test(act)) {
      const cycle = (t * 2.4) % 1;
      const strike = cycle < 0.35 ? -(cycle / 0.35) * 0.45 : Math.sin(((cycle - 0.35) / 0.65) * Math.PI);
      const fwd = Math.max(0, strike);
      rig.hips.position.set(hx + fwd * 0.34, hy + fwd * 0.12, 0);
      rig.hips.rotation.z = -strike * 0.28;
      rig.head.rotation.z = -strike * 0.24;
      if (rig.leftWing) rig.leftWing.rotation.x = 0.2 + fwd * 0.42;
      if (rig.rightWing) rig.rightWing.rotation.x = -(0.2 + fwd * 0.42);
      if (rig.tail) rig.tail.rotation.y = Math.sin(t * 12) * 0.42;
      rig.leftHip.rotation.z = strike * 0.32;
      rig.rightHip.rotation.z = -strike * 0.32;
    } else if (/jump|hop|leap|rear/.test(act)) {
      const arc = Math.abs(Math.sin(t * 4.8));
      rig.hips.position.set(hx, hy + arc * 0.65 - (arc < 0.12 ? 0.1 : 0), 0);
      rig.hips.rotation.z = Math.sin(t * 4.8) * 0.22;
      rig.leftHip.rotation.z = -arc * 0.45;
      rig.rightHip.rotation.z = arc * 0.35;
      if (rig.leftWing) rig.leftWing.rotation.x = arc * 0.55;
      if (rig.rightWing) rig.rightWing.rotation.x = -arc * 0.55;
      if (rig.tail) rig.tail.rotation.z = -arc * 0.28;
    } else if (/run|sprint|dash|gallop/.test(act)) {
      const spd = 11.5;
      const sw = Math.sin(t * spd);
      rig.hips.position.set(hx, hy + Math.abs(sw) * 0.11, 0);
      rig.hips.rotation.z = -0.18 + Math.cos(t * spd) * 0.06;
      rig.head.rotation.z = 0.16;
      rig.leftHip.rotation.z = sw * 0.68;
      rig.rightHip.rotation.z = -sw * 0.68;
      if (rig.leftWing) rig.leftWing.rotation.x = 0.15 + Math.sin(t * spd) * 0.22;
      if (rig.rightWing) rig.rightWing.rotation.x = -(0.15 + Math.sin(t * spd) * 0.22);
      if (rig.tail) rig.tail.rotation.y = Math.sin(t * spd) * 0.45;
    } else if (/walk|trot|travel/.test(act)) {
      const spd = 6.8;
      const sw = Math.sin(t * spd);
      rig.hips.position.set(hx, hy + Math.abs(sw) * 0.055, 0);
      rig.hips.rotation.z = -0.06;
      rig.head.rotation.z = Math.sin(t * spd * 0.5) * 0.08;
      rig.leftHip.rotation.z = sw * 0.48;
      rig.rightHip.rotation.z = -sw * 0.48;
      if (rig.leftWing) rig.leftWing.rotation.x = 0.08 + Math.sin(t * spd) * 0.12;
      if (rig.rightWing) rig.rightWing.rotation.x = -(0.08 + Math.sin(t * spd) * 0.12);
      if (rig.tail) rig.tail.rotation.y = Math.sin(t * spd) * 0.32;
    } else if (/crouch|sit|rest|guard|block/.test(act)) {
      rig.hips.position.set(hx, Math.max(0.22, hy - 0.18) + Math.sin(t * 2.5) * 0.02, 0);
      rig.hips.rotation.z = -0.12;
      rig.head.rotation.z = 0.14;
      rig.leftHip.rotation.z = 0.42;
      rig.rightHip.rotation.z = 0.42;
    } else if (/idle|stand|static/.test(act)) {
      const br = Math.sin(t * 2.6);
      rig.hips.position.set(hx, hy + (isFloatCreature ? 0.24 + br * 0.12 : br * 0.03), 0);
      rig.head.rotation.z = br * 0.05;
      rig.head.rotation.y = Math.sin(t * 1.1) * 0.08;
      if (rig.leftWing) rig.leftWing.rotation.x = 0.08 + br * 0.08;
      if (rig.rightWing) rig.rightWing.rotation.x = -(0.08 + br * 0.08);
      if (rig.tail) rig.tail.rotation.y = Math.sin(t * 3.2) * 0.22;
    } else {
      // Universal kinetic motion for any custom action name (Scan, Hunt, Slam, etc.)
      const wave = Math.sin(t * 5.0);
      rig.hips.position.set(hx, hy + Math.abs(wave) * 0.14, 0);
      rig.hips.rotation.z = wave * 0.14;
      rig.head.rotation.y = Math.cos(t * 3.5) * 0.22;
      if (rig.leftWing) rig.leftWing.rotation.x = 0.2 + wave * 0.28;
      if (rig.rightWing) rig.rightWing.rotation.x = -(0.2 + wave * 0.28);
      if (rig.tail) rig.tail.rotation.y = Math.sin(t * 6.0) * 0.35;
    }
    return;
  }

  if (/walk|trot/.test(act)) {
    const sw = Math.sin(t * 6.5);
    rig.hips.position.y = rig.baseHipY + Math.abs(sw) * 0.04;
    rig.hips.rotation.y = sw * 0.08;
    rig.torso.rotation.x = 0.06;
    rig.leftHip.rotation.x = sw * 0.55;
    rig.leftKnee.rotation.x = Math.max(0, -sw * 0.65);
    rig.rightHip.rotation.x = -sw * 0.55;
    rig.rightKnee.rotation.x = Math.max(0, sw * 0.65);
    rig.leftShoulder.rotation.x = -sw * 0.45;
    rig.leftElbow.rotation.x = -0.35;
    rig.rightShoulder.rotation.x = sw * 0.45;
    rig.rightElbow.rotation.x = -0.35;
  } else if (/run|sprint|dash/.test(act)) {
    const sw = Math.sin(t * 11.5);
    rig.hips.position.y = rig.baseHipY + Math.abs(sw) * 0.09;
    rig.torso.rotation.x = 0.24;
    rig.head.rotation.x = -0.18;
    rig.leftHip.rotation.x = sw * 0.85;
    rig.leftKnee.rotation.x = Math.max(0.15, -sw * 1.15);
    rig.rightHip.rotation.x = -sw * 0.85;
    rig.rightKnee.rotation.x = Math.max(0.15, sw * 1.15);
    rig.leftShoulder.rotation.x = -sw * 0.78;
    rig.leftElbow.rotation.x = -1.2;
    rig.rightShoulder.rotation.x = sw * 0.78;
    rig.rightElbow.rotation.x = -1.2;
  } else if (/jump|hop|leap|fly|float|hover/.test(act)) {
    const arc = Math.abs(Math.sin(t * 4.8));
    rig.hips.position.y = rig.baseHipY + arc * 0.68 - (arc < 0.15 ? 0.14 : 0);
    rig.torso.rotation.x = -0.08 + (1 - arc) * 0.14;
    rig.leftHip.rotation.x = -arc * 0.65;
    rig.leftKnee.rotation.x = arc * 0.95;
    rig.rightHip.rotation.x = -arc * 0.52;
    rig.rightKnee.rotation.x = arc * 0.85;
    rig.leftShoulder.rotation.z = -0.35 - arc * 0.85;
    rig.rightShoulder.rotation.z = 0.35 + arc * 0.85;
  } else if (/crouch/.test(act)) {
    const breath = Math.sin(t * 2.5) * 0.02;
    rig.hips.position.y = rig.baseHipY - 0.34 + breath;
    rig.torso.rotation.x = 0.36;
    rig.head.rotation.x = -0.25;
    rig.leftHip.rotation.x = -0.95;
    rig.leftKnee.rotation.x = 1.65;
    rig.rightHip.rotation.x = -0.85;
    rig.rightKnee.rotation.x = 1.5;
    rig.leftShoulder.rotation.x = -0.6;
    rig.leftElbow.rotation.x = -0.9;
    rig.rightShoulder.rotation.x = -0.6;
    rig.rightElbow.rotation.x = -0.9;
  } else if (/sit/.test(act)) {
    rig.hips.position.y = rig.baseHipY - 0.44;
    rig.torso.rotation.x = -0.06 + Math.sin(t * 2) * 0.03;
    rig.leftHip.rotation.x = -1.48;
    rig.leftKnee.rotation.x = 1.48;
    rig.rightHip.rotation.x = -1.48;
    rig.rightKnee.rotation.x = 1.48;
    rig.leftShoulder.rotation.x = -0.35;
    rig.leftElbow.rotation.x = -0.5;
    rig.rightShoulder.rotation.x = -0.35;
    rig.rightElbow.rotation.x = -0.5;
  } else if (/guard|block|defend/.test(act)) {
    const bob = Math.sin(t * 3.8) * 0.03;
    rig.hips.position.y = rig.baseHipY - 0.08 + bob;
    rig.hips.rotation.y = 0.35;
    rig.torso.rotation.x = 0.14;
    rig.leftHip.rotation.x = -0.28;
    rig.leftKnee.rotation.x = 0.35;
    rig.rightHip.rotation.x = 0.22;
    rig.rightKnee.rotation.x = 0.28;
    rig.leftShoulder.rotation.set(-1.35, 0.22, -0.15);
    rig.leftElbow.rotation.set(-1.35, 0, -0.35);
    rig.rightShoulder.rotation.set(-1.35, -0.22, 0.15);
    rig.rightElbow.rotation.set(-1.35, 0, 0.35);
  } else if (/jab|cross|uppercut|combo|attack|punch|strike|slash|slam|cast|fire/.test(act)) {
    const cycle = (t * 2.2) % 1;
    const isCross = /cross/.test(act);
    const isUpper = /uppercut/.test(act);
    const isCombo = /combo/.test(act);
    const punchCurve = Math.max(0, Math.sin(cycle * Math.PI * (isCombo ? 2 : 1)));
    const rightActive = isCross || isUpper || (isCombo && cycle >= 0.5);
    const leftActive = !isCross && (!isCombo || cycle < 0.5);

    rig.hips.position.y = rig.baseHipY - 0.06;
    rig.hips.rotation.y = rightActive ? -punchCurve * 0.45 : punchCurve * 0.35;
    rig.torso.rotation.y = rig.hips.rotation.y * 0.65;
    rig.torso.rotation.x = isUpper ? -punchCurve * 0.18 + 0.1 : 0.14;
    rig.leftHip.rotation.x = -0.25;
    rig.leftKnee.rotation.x = 0.32;
    rig.rightHip.rotation.x = 0.22;
    rig.rightKnee.rotation.x = 0.26;

    rig.leftShoulder.rotation.set(-1.05 - (leftActive ? punchCurve * (isUpper ? 0.85 : 0.45) : 0), 0.12, -0.1);
    rig.leftElbow.rotation.set(leftActive ? -1.45 + punchCurve * 1.25 : -1.5, 0, 0);
    rig.rightShoulder.rotation.set(-1.05 - (rightActive ? punchCurve * (isUpper ? 0.95 : 0.48) : 0), -0.12, 0.1);
    rig.rightElbow.rotation.set(rightActive ? -1.45 + punchCurve * 1.3 : -1.5, 0, 0);
  } else if (/celebrate|wave|cheer|victory|roar|howl/.test(act)) {
    const bounce = Math.abs(Math.sin(t * 5.2)) * 0.12;
    rig.hips.position.y = rig.baseHipY + bounce;
    rig.head.rotation.x = -0.25;
    rig.leftShoulder.rotation.set(-2.6, 0, -0.25 - Math.sin(t * 6) * 0.18);
    rig.rightShoulder.rotation.set(-2.6, 0, 0.25 + Math.sin(t * 6) * 0.18);
  } else {
    const br = Math.sin(t * 2.5);
    rig.hips.position.y = rig.baseHipY + br * 0.02;
    rig.torso.rotation.x = br * 0.03;
    rig.head.rotation.y = Math.sin(t * 1.1) * 0.08;
    rig.leftShoulder.rotation.set(-0.25 + br * 0.04, 0.08, -0.1);
    rig.leftElbow.rotation.x = -0.35;
    rig.rightShoulder.rotation.set(-0.25 - br * 0.04, -0.08, 0.1);
    rig.rightElbow.rotation.x = -0.35;
  }
}

function sanitizeAsciiLabel(raw: string | undefined, fallback: string): string {
  const cleaned = String(raw || '')
    .replace(/[^\x20-\x7E]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function prepareObjectForGltfExport(object3d: THREE.Object3D): void {
  object3d.updateMatrixWorld(true);
  let meshIdx = 0;
  object3d.traverse((node) => {
    node.name = sanitizeAsciiLabel(node.name, node === object3d ? 'StudioAsset' : `Part_${meshIdx++}`);
    const mesh = node as THREE.Mesh;
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((mat, i) => {
        if (mat) {
          mat.name = sanitizeAsciiLabel(mat.name, `StudioMat_${i}`);
        }
      });
    }
  });
}

export function exportThreeObjectToGlb(object3d: THREE.Object3D): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    prepareObjectForGltfExport(object3d);
    const exporter = new GLTFExporter();
    exporter.parse(
      object3d,
      (res) => {
        if (!(res instanceof ArrayBuffer) || res.byteLength < 20) {
          reject(new Error('GLB exporter did not produce a valid binary glTF buffer.'));
          return;
        }
        const view = new DataView(res);
        const magic = view.getUint32(0, true);
        const version = view.getUint32(4, true);
        // Binary glTF 2.0 magic is ASCII "glTF" (little-endian 0x46546C67)
        if (magic !== 0x46546c67 || version !== 2) {
          reject(new Error('Invalid glTF 2.0 binary header produced during export.'));
          return;
        }
        resolve(res);
      },
      (err) => {
        reject(err instanceof Error ? err : new Error(String(err || 'GLB export failed')));
      },
      { binary: true, onlyVisible: true }
    );
  });
}

export function exportThreeObjectToGltfJson(object3d: THREE.Object3D): Promise<string> {
  return new Promise((resolve, reject) => {
    prepareObjectForGltfExport(object3d);
    const exporter = new GLTFExporter();
    exporter.parse(
      object3d,
      (res) => {
        if (res instanceof ArrayBuffer) {
          reject(new Error('Expected text glTF JSON but received binary buffer.'));
          return;
        }
        resolve(JSON.stringify(res, null, 2));
      },
      (err) => {
        reject(err instanceof Error ? err : new Error(String(err || 'GLTF JSON export failed')));
      },
      { binary: false, onlyVisible: true }
    );
  });
}
