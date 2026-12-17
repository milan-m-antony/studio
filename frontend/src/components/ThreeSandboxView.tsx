import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import {
  Box,
  Brain,
  Check,
  Code2,
  Copy,
  Download,
  ImagePlus,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  ScanSearch,
  Sparkles,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type { StudioSettings } from '../types';
import { createCustomFolder, getAssetCatalog, getFolderStructure, getRagReferenceAssetIds, type StudioAsset } from '../procedural/assets/assetRegistry.js';
import { loadGlbBlobFromIdb, saveGlbBlobToIdb } from '../procedural/assets/glbIdbStore';
import { getModelManifestSync } from '../procedural/engine/setBuilder.js';
import {
  analyzeUploadedImageForForge,
  callCloudChatJson,
  detectAssetMetadataWithAI,
  prepareUploadedImageForVision,
  surgicalPatchAssetErrorWithAI,
} from '../procedural/director/ollamaDirector.js';

interface Props {
  settings: StudioSettings;
  initialAsset?: StudioAsset | null;
  onBackToStage?: () => void;
  onOpenLibrary?: () => void;
  onSaveToLibrary?: (item: {
    id?: string;
    name: string;
    assetRole: 'equipment' | 'character' | 'background' | 'overlay';
    format?: 'glb' | 'threejs_3d';
    modelUrl?: string;
    thumbnailUrl?: string;
    category: string;
    subCategory: string;
    tags: string[];
    drawCode3D: string;
    glbDataUrl?: string;
    previewDataUrl?: string;
    supportedActions?: string[];
    description: string;
  }) => void;
}

type FinishMode = 'realistic' | 'comic' | 'wood' | 'stone' | 'steel' | 'gold';

interface GlbMaterialEntry {
  key: string;
  name: string;
  color: string;
  roughness: number;
  metalness: number;
  emissive: string;
  emissiveIntensity: number;
  wireframe: boolean;
  mat: THREE.MeshStandardMaterial;
}

function disposeObject3D(obj: THREE.Object3D | null) {
  if (!obj) return;
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      if (!m) continue;
      const sm = m as THREE.MeshStandardMaterial;
      ['map', 'bumpMap', 'roughnessMap', 'metalnessMap', 'normalMap', 'emissiveMap', 'aoMap'].forEach((k) => {
        const tex = (sm as unknown as Record<string, THREE.Texture | undefined>)[k];
        if (tex && typeof tex.dispose === 'function') tex.dispose();
      });
      m.dispose();
    }
  });
}

const DEFAULT_THREE_CODE = `// @actions: Idle, Fire
// Return a THREE.Group grounded at y = 0. Optional: group.userData.update = (t, action) => {}
const group = new THREE.Group();
const wood = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.72, metalness: 0.05 });
const iron = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.32 });
const gold = new THREE.MeshStandardMaterial({ color: 0xf5ce4e, metalness: 0.55, roughness: 0.25 });

const base = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.22, 0.72), wood);
base.position.set(0, 0.24, 0);
group.add(base);

[-0.28, 0.28].forEach((zOff) => {
  const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.34, 0.12), wood);
  cheek.position.set(-0.04, 0.44, zOff);
  group.add(cheek);
});

[-0.4, 0.4].forEach((zSide) => {
  [-0.26, 0.28].forEach((xSide) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.09, 18), wood);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(xSide, 0.18, zSide);
    group.add(wheel);
  });
});

const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.21, 1.42, 22), iron);
barrel.rotation.z = Math.PI / 2 - 0.12;
barrel.position.set(0.12, 0.64, 0);
group.add(barrel);

const ball = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 14), iron);
ball.visible = false;
group.add(ball);

const flash = new THREE.Mesh(
  new THREE.SphereGeometry(0.22, 12, 10),
  new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.9 })
);
flash.visible = false;
group.add(flash);

group.userData.update = (t, action) => {
  if (action === 'Fire') {
    const cycle = (t * 1.1) % 1;
    const recoil = cycle < 0.25 ? Math.sin((cycle / 0.25) * Math.PI) * 0.22 : 0;
    barrel.position.x = 0.12 - recoil;
    ball.visible = true;
    ball.position.set(0.85 + cycle * 2.8, 0.72 + Math.sin(cycle * Math.PI) * 0.28, 0);
    flash.visible = cycle < 0.16;
    flash.position.set(0.86, 0.72, 0);
    flash.scale.setScalar(1 + cycle * 3);
  } else {
    barrel.position.x = 0.12;
    ball.visible = false;
    flash.visible = false;
  }
};

return group;`;

function extractThreeActions(code: string): string[] {
  const found = new Set<string>();
  const headerMatch = code.match(/\/\/\s*@actions:\s*([^\n]+)/i);
  if (headerMatch) {
    headerMatch[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((a) => found.add(a));
  }
  const rx = /action\s*===?\s*['"]([A-Za-z0-9_ -]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(code)) !== null) {
    if (m[1]) found.add(m[1].trim());
  }
  const list = Array.from(found);
  if (list.length === 0) return [];
  if (!list.some((a) => a.toLowerCase() === 'idle')) {
    list.unshift('Idle');
  }
  return list;
}

const texCache = new Map<string, THREE.CanvasTexture>();

function buildProceduralTexture(kind: 'wood' | 'stone' | 'steel' | 'gold' | 'brick'): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (texCache.has(kind)) return texCache.get(kind)!;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  if (kind === 'wood') {
    ctx.fillStyle = '#8b5a2b';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 5) {
      ctx.fillStyle = y % 10 === 0 ? 'rgba(69, 26, 3, 0.28)' : 'rgba(217, 160, 91, 0.18)';
      ctx.fillRect(0, y, 256, 2.5);
    }
  } else if (kind === 'stone') {
    ctx.fillStyle = '#64748b';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 120; i++) {
      const rx = (i * 53) % 240;
      const ry = (i * 97) % 240;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.14)';
      ctx.fillRect(rx, ry, 14, 10);
    }
  } else if (kind === 'steel') {
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.12)';
      ctx.fillRect(0, y, 256, 1.5);
    }
  } else if (kind === 'gold') {
    ctx.fillStyle = '#f5ce4e';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(254,249,195,0.28)' : 'rgba(180,83,9,0.14)';
      ctx.fillRect(0, y, 256, 2);
    }
  } else if (kind === 'brick') {
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4;
    for (let r = 0; r < 8; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * 32);
      ctx.lineTo(256, r * 32);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  texCache.set(kind, tex);
  return tex;
}

function searchReferenceBrain(query: string): { summary: string; matchedNames: string[]; kitHint: string } {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  const manifest = getModelManifestSync() || [];
  const catalog = getAssetCatalog() || [];

  const matchedKits = manifest
    .filter((m) => {
      const cat = (m as { category?: string }).category || '';
      const hay = `${m.id} ${(m.tags || []).join(' ')} ${cat}`.toLowerCase();
      return tokens.some((t) => hay.includes(t));
    })
    .slice(0, 4);

  const matchedLib = catalog
    .filter((a) => {
      const hay = `${a.name} ${a.category} ${(a.tags || []).join(' ')}`.toLowerCase();
      return tokens.some((t) => hay.includes(t));
    })
    .slice(0, 4);

  const matchedNames = [
    ...matchedKits.map((k) => `${k.id} (${(k as { category?: string }).category || '3d'})`),
    ...matchedLib.map((a) => a.name),
  ];
  const kitHint = matchedKits.map((k) => `${k.id} [${(k.tags || []).slice(0, 4).join(',')}]`).join('; ');
  const summary =
    matchedNames.length > 0
      ? `Ref Brain: ${matchedNames.slice(0, 3).join(' · ')}`
      : 'Ref Brain: Procedural multi-part PBR blueprint';
  return { summary, matchedNames, kitHint };
}

async function analyzeImagePaletteAndShape(dataUrl: string): Promise<{ primaryHex: string; secondaryHex: string; accentHex: string; isTall: boolean }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 24;
        c.height = 24;
        const ctx = c.getContext('2d');
        if (!ctx) throw new Error('no ctx');
        ctx.drawImage(img, 0, 0, 24, 24);
        const px = ctx.getImageData(0, 0, 24, 24).data;
        const sampleAt = (gx: number, gy: number) => {
          const i = (gy * 24 + gx) * 4;
          const r = px[i].toString(16).padStart(2, '0');
          const g = px[i + 1].toString(16).padStart(2, '0');
          const b = px[i + 2].toString(16).padStart(2, '0');
          return `0x${r}${g}${b}`;
        };
        resolve({
          primaryHex: sampleAt(12, 12),
          secondaryHex: sampleAt(12, 18),
          accentHex: sampleAt(12, 6),
          isTall: img.height >= img.width * 1.15,
        });
      } catch {
        resolve({ primaryHex: '0x64748b', secondaryHex: '0x334155', accentHex: '0xf5ce4e', isTall: false });
      }
    };
    img.onerror = () => resolve({ primaryHex: '0x64748b', secondaryHex: '0x334155', accentHex: '0xf5ce4e', isTall: false });
    img.src = dataUrl;
  });
}

function autoDetectAssetMeta(prompt: string, code: string) {
  const txt = `${prompt} ${code}`.toLowerCase();
  const isChar = /\b(pirate|captain|character|hero|knight|soldier|robot|dragon|creature|frog|person|man|woman|pet|dog|horse)\b/.test(txt);
  const isBg = /\b(ocean|wave|sea|water|ship|house|building|tavern|saloon|castle|forest|tree|bridge|street|cabin|room|island|terrain|landscape)\b/.test(txt);
  const isFx = /\b(fire|flame|smoke|glow|spark|rain|lightning|aura|beam|explosion)\b/.test(txt);
  const assetRole: 'equipment' | 'character' | 'background' | 'overlay' = isChar
    ? 'character'
    : isBg
    ? 'background'
    : isFx
    ? 'overlay'
    : 'equipment';
  const category = isChar ? 'Characters 3D' : isBg ? 'Environments 3D' : isFx ? 'Effects 3D' : 'Props 3D';
  const tags = Array.from(
    new Set(
      prompt
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3)
        .concat(['3d', 'threejs', 'glb'])
    )
  ).slice(0, 8);
  return { assetRole, category, tags };
}

function buildHeuristicThreeCode(prompt: string, palette?: { primaryHex: string; secondaryHex: string; accentHex: string; isTall: boolean }): string {
  const p = prompt.toLowerCase();
  if (/\b(frog|toad|amphibian)\b/.test(p)) {
    const cMain = palette?.primaryHex || '0x3f7d20';
    const cBelly = palette?.secondaryHex || '0xd9f99d';
    return `// @name: Tree Frog
// @category: Animals
// @subCategory: Amphibians
// @tags: frog, toad, amphibian, 3d, threejs, glb
// @actions: Idle, Hop
const group = new THREE.Group();
const skin = new THREE.MeshStandardMaterial({ color: ${cMain}, roughness: 0.45, metalness: 0.05 });
const bellyMat = new THREE.MeshStandardMaterial({ color: ${cBelly}, roughness: 0.6 });
const eyeGold = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.2, metalness: 0.1 });
const pupilMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.1 });

const bodyGrp = new THREE.Group(); bodyGrp.name = 'body'; bodyGrp.userData.partition = 'body';
const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 16), skin);
torso.scale.set(1.25, 0.78, 0.95); torso.position.set(-0.05, 0.34, 0);
bodyGrp.add(torso);
const belly = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14), bellyMat);
belly.scale.set(1.15, 0.55, 0.85); belly.position.set(-0.02, 0.24, 0);
bodyGrp.add(belly);
group.add(bodyGrp);

const headGrp = new THREE.Group(); headGrp.name = 'head'; headGrp.userData.partition = 'head';
const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 16), skin);
head.scale.set(1.15, 0.72, 1.05); head.position.set(0.38, 0.5, 0);
headGrp.add(head);
[-0.17, 0.17].forEach((ez) => {
  const bulge = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), eyeGold);
  bulge.position.set(0.44, 0.68, ez);
  headGrp.add(bulge);
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), pupilMat);
  pupil.position.set(0.51, 0.69, ez * 1.04);
  headGrp.add(pupil);
});
group.add(headGrp);

const legsGrp = new THREE.Group(); legsGrp.name = 'legs'; legsGrp.userData.partition = 'legs';
[-0.36, 0.36].forEach((lz) => {
  const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.28, 6, 12), skin);
  thigh.rotation.z = 0.65; thigh.position.set(-0.32, 0.24, lz);
  legsGrp.add(thigh);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.18), skin);
  foot.position.set(-0.18, 0.025, lz * 1.08);
  legsGrp.add(foot);
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.26, 6, 10), skin);
  arm.rotation.z = -0.35; arm.position.set(0.28, 0.18, lz * 0.78);
  legsGrp.add(arm);
});
group.add(legsGrp);

group.userData.update = (t, action) => {
  if (action === 'Hop') {
    const hop = Math.abs(Math.sin(t * 4.5));
    group.position.y = hop * 0.45;
    group.rotation.z = Math.cos(t * 4.5) * 0.12;
  } else {
    group.position.y = 0;
    group.rotation.z = 0;
    belly.scale.y = 0.55 + Math.sin(t * 3.2) * 0.06;
  }
};
return group;`;
  }
  if (/\b(barrel|crate|chest|treasure)\b/.test(p)) {
    return `const group = new THREE.Group();
const wood = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.72 });
const band = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.32 });
const gold = new THREE.MeshStandardMaterial({ color: 0xf5ce4e, metalness: 0.6, roughness: 0.25 });
const body = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.38, 1.05, 20), wood);
body.position.y = 0.525;
group.add(body);
[-0.28, 0.28].forEach((dy) => {
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.032, 10, 24), band);
  hoop.rotation.x = Math.PI / 2;
  hoop.position.y = 0.525 + dy;
  group.add(hoop);
});
const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.43, 0.08, 20), gold);
lid.position.y = 1.06;
group.add(lid);
return group;`;
  }
  if (/\b(lantern|lamp|torch)\b/.test(p)) {
    return `const group = new THREE.Group();
const metal = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.35 });
const glow = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.9 });
const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 0.12, 16), metal);
base.position.y = 0.06;
group.add(base);
const core = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.4, 14), glow);
core.position.y = 0.32;
group.add(core);
[-0.17, 0.17].forEach((px) => {
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 8), metal);
  bar.position.set(px, 0.32, 0);
  group.add(bar);
});
const cap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.24, 14), metal);
cap.position.y = 0.62;
group.add(cap);
const ring = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.018, 8, 16), metal);
ring.position.y = 0.78;
group.add(ring);
return group;`;
  }
  if (palette) {
    return `const group = new THREE.Group();
const mainMat = new THREE.MeshStandardMaterial({ color: ${palette.primaryHex}, roughness: 0.52, metalness: 0.15 });
const baseMat = new THREE.MeshStandardMaterial({ color: ${palette.secondaryHex}, roughness: 0.65, metalness: 0.2 });
const trimMat = new THREE.MeshStandardMaterial({ color: ${palette.accentHex}, roughness: 0.35, metalness: 0.35 });
const body = new THREE.Mesh(new THREE.BoxGeometry(${palette.isTall ? '0.68, 1.15, 0.56' : '0.95, 0.72, 0.68'}), mainMat);
body.position.y = ${palette.isTall ? '0.66' : '0.46'};
group.add(body);
const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.14, 18), baseMat);
plinth.position.y = 0.07;
group.add(plinth);
const crown = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 14), trimMat);
crown.position.y = ${palette.isTall ? '1.34' : '0.96'};
group.add(crown);
return group;`;
  }
  return DEFAULT_THREE_CODE;
}

export function ThreeSandboxView({ settings, initialAsset = null, onOpenLibrary, onSaveToLibrary }: Props) {
  const defaultStarred3d = (() => {
    if (initialAsset) return initialAsset;
    const cat = getAssetCatalog() || [];
    const starredIds = new Set(getRagReferenceAssetIds());
    const threeAssets = cat.filter(
      (a) => a.assetDimension === '3d' || a.assetType === 'three3d' || Boolean(a.drawCode3D?.trim()) || Boolean(a.glbDataUrl?.trim())
    );
    return (
      threeAssets.find((a) => starredIds.has(a.id)) ||
      threeAssets[0] ||
      null
    );
  })();
  const seed3d = initialAsset || defaultStarred3d;
  const [assetName, setAssetName] = useState(seed3d?.name || 'Pirate Deck Cannon');
  const [editingId, setEditingId] = useState<string | undefined>(seed3d?.id);
  const [tagsText, setTagsText] = useState(
    seed3d?.tags?.length ? seed3d.tags.join(', ') : 'cannon, pirate, 3d, threejs, glb'
  );
  const [category, setCategory] = useState(seed3d?.category || 'Props');
  const [subCategory, setSubCategory] = useState(seed3d?.subCategory || 'Three.js 3D');
  const [detectingMeta, setDetectingMeta] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [assetDescription, setAssetDescription] = useState(
    seed3d?.description || 'Detailed Three.js 3D asset.'
  );
  const folderStruct = getFolderStructure(getAssetCatalog());
  const subCategories = folderStruct.subCategoriesByCategory[category] || ['Three.js 3D', 'General'];
  const [code, setCode] = useState(seed3d?.drawCode3D || DEFAULT_THREE_CODE);
  const [finishMode, setFinishMode] = useState<FinishMode>('realistic');
  const [comicOutline, setComicOutline] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);
  const [zoomPct, setZoomPct] = useState(100);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [refBrainNote, setRefBrainNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [refImageUrl, setRefImageUrl] = useState<string | null>(null);
  const [refImageName, setRefImageName] = useState('');
  const [uploadedGlbUrl, setUploadedGlbUrl] = useState<string | null>(
    seed3d?.modelUrl || seed3d?.glbDataUrl || null
  );
  const [savedNotice, setSavedNotice] = useState('');
  const [activeAction, setActiveAction] = useState('Idle');
  const [rightTab, setRightTab] = useState<'editor' | 'parts'>('editor');
  const [creatingCat, setCreatingCat] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [creatingSub, setCreatingSub] = useState(false);
  const [newSubInput, setNewSubInput] = useState('');
  const [folderTick, setFolderTick] = useState(0);
  void folderTick;
  const [partitions, setPartitions] = useState<string[]>([]);
  const [hiddenPartitions, setHiddenPartitions] = useState<Record<string, boolean>>({});
  const [hasMeshOnStage, setHasMeshOnStage] = useState(false);
  const [isSavedClean, setIsSavedClean] = useState(false);
  const [glbMaterials, setGlbMaterials] = useState<GlbMaterialEntry[]>([]);
  const [glbClipNames, setGlbClipNames] = useState<string[]>([]);
  const [glbTransform, setGlbTransform] = useState({
    x: 0,
    y: 0,
    z: 0,
    scale: 1,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
  });
  const lastFramedModelKeyRef = useRef<string>('');
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const gltfAnimationsRef = useRef<THREE.AnimationClip[]>([]);
  const activeClipActionRef = useRef<THREE.AnimationAction | null>(null);
  const availableActions = Array.from(new Set([...extractThreeActions(code), ...glbClipNames]));

  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const activeGroupRef = useRef<THREE.Group | null>(null);
  const gridMeshRef = useRef<THREE.Mesh | null>(null);
  const activeActionRef = useRef('Idle');
  const autoRotateRef = useRef(true);
  const idleTimerRef = useRef<number | null>(null);
  const fileImgInputRef = useRef<HTMLInputElement>(null);
  const fileGlbInputRef = useRef<HTMLInputElement>(null);
  const uploadedGlbFileRef = useRef<Blob | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialAsset) {
      setEditingId(initialAsset.id);
      setAssetName(initialAsset.name || 'Custom 3D Prop');
      setPrompt('');
      setAssetDescription(initialAsset.description || '');
      if (initialAsset.tags?.length) setTagsText(initialAsset.tags.join(', '));
      if (initialAsset.category) setCategory(initialAsset.category);
      if (initialAsset.subCategory) setSubCategory(initialAsset.subCategory);
      const glbSrc = initialAsset.modelUrl || initialAsset.glbDataUrl || null;
      if (initialAsset.format === 'glb' || glbSrc) {
        setUploadedGlbUrl(glbSrc);
        setCode(initialAsset.drawCode3D || '');
      } else if (initialAsset.drawCode3D) {
        setCode(initialAsset.drawCode3D);
        setUploadedGlbUrl(null);
      }
    }
  }, [initialAsset]);

  const handleDetectFromCode = async (targetCode = code) => {
    if (!targetCode.trim()) return;
    setDetectingMeta(true);
    try {
      // Fast local header + userData metadata extraction
      const grabTag = (rx: RegExp) => targetCode.match(rx)?.[1]?.trim() || '';
      const hdrName = grabTag(/\/\/\s*@name:\s*([^\n]+)/i);
      const hdrDesc = grabTag(/\/\/\s*@description:\s*([^\n]+)/i);
      const hdrCat = grabTag(/\/\/\s*@category:\s*([^\n]+)/i);
      const hdrSub = grabTag(/\/\/\s*@subCategory:\s*([^\n]+)/i);
      const hdrTags = grabTag(/\/\/\s*@tags:\s*([^\n]+)/i);
      const ud = activeGroupRef.current?.userData || {};
      if (hdrName || ud.name) setAssetName(String(hdrName || ud.name));
      if (hdrDesc || ud.description) setPrompt(String(hdrDesc || ud.description));
      if (hdrCat || ud.category) setCategory(String(hdrCat || ud.category));
      if (hdrSub || ud.subCategory) setSubCategory(String(hdrSub || ud.subCategory));
      if (hdrTags || Array.isArray(ud.tags)) {
        const rawList = hdrTags ? hdrTags.split(',').map((s) => s.trim()) : (ud.tags as string[]);
        if (rawList.length) setTagsText(Array.from(new Set([...rawList, '3d', 'glb'])).join(', '));
      }

      const cloudCfg =
        settings.providers.cloud_ai?.enabled && settings.providers.cloud_ai?.api_key?.trim()
          ? {
              provider: settings.providers.cloud_ai.provider || 'gemini',
              apiKey: settings.providers.cloud_ai.api_key.trim(),
              model: settings.providers.cloud_ai.model,
              baseUrl: settings.providers.cloud_ai.base_url,
            }
          : undefined;
      const aiMeta = await detectAssetMetadataWithAI(targetCode, {
        baseUrl: settings.providers.ollama.base_url || 'http://localhost:11434',
        cloudAi: cloudCfg,
      });
      const fallback = autoDetectAssetMeta(`${assetName} ${prompt}`, targetCode);
      if (!hdrName && aiMeta?.name && !/^@/.test(aiMeta.name)) setAssetName(aiMeta.name);
      if (!hdrDesc && aiMeta?.description) setPrompt(aiMeta.description);
      if (!hdrTags && Array.isArray(aiMeta?.tags) && aiMeta.tags.length > 0) {
        setTagsText(Array.from(new Set([...aiMeta.tags, '3d', 'glb'])).join(', '));
      } else if (!hdrTags && !Array.isArray(ud.tags)) {
        setTagsText(fallback.tags.join(', '));
      }
      if (!hdrCat && aiMeta?.category) setCategory(aiMeta.category);
      if (!hdrSub && aiMeta?.subCategory) setSubCategory(aiMeta.subCategory);
    } finally {
      setDetectingMeta(false);
    }
  };

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (controlsRef.current) controlsRef.current.autoRotate = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    activeActionRef.current = activeAction;
  }, [activeAction]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const w = Math.max(320, container.clientWidth || 640);
    const h = Math.max(320, container.clientHeight || 460);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    rendererRef.current = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d121c);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(42, w / h, 0.05, 80);
    camera.position.set(2.4, 1.9, 2.8);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.1;
    controls.target.set(0, 0.55, 0);
    controls.addEventListener('start', () => {
      controls.autoRotate = false;
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => {
        if (autoRotateRef.current) controls.autoRotate = true;
      }, 6000);
    });
    controlsRef.current = controls;

    // 3-Point Studio Lighting so every mesh face & texture pops brightly
    scene.add(new THREE.AmbientLight(0xffffff, 0.65));
    scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x475569, 1.2));
    const keyLight = new THREE.DirectionalLight(0xfffbeb, 2.1);
    keyLight.position.set(4, 7, 5);
    keyLight.castShadow = true;
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0x93c5fd, 1.05);
    fillLight.position.set(-5, 4, -4);
    scene.add(fillLight);

    const infiniteGridMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uCamPos: { value: new THREE.Vector3() },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        uniform vec3 uCamPos;
        float gridFactor(vec2 coord, float scale) {
          vec2 c = coord / scale;
          vec2 deriv = fwidth(c);
          vec2 grid = abs(fract(c - 0.5) - 0.5) / max(deriv, vec2(0.0001));
          float line = min(grid.x, grid.y);
          return 1.0 - min(line, 1.0);
        }
        void main() {
          float minor = gridFactor(vWorldPos.xz, 0.5);
          float major = gridFactor(vWorldPos.xz, 2.5);
          float axisX = 1.0 - min(abs(vWorldPos.z) / max(fwidth(vWorldPos.z), 0.001), 1.0);
          float axisZ = 1.0 - min(abs(vWorldPos.x) / max(fwidth(vWorldPos.x), 0.001), 1.0);
          float dist = length(vWorldPos.xz - uCamPos.xz);
          float fade = clamp(1.0 - smoothstep(14.0, 75.0, dist), 0.0, 1.0);
          vec3 col = mix(vec3(0.22, 0.29, 0.41), vec3(0.45, 0.55, 0.69), major);
          col = mix(col, vec3(0.85, 0.35, 0.35), axisX * 0.75);
          col = mix(col, vec3(0.35, 0.62, 0.92), axisZ * 0.75);
          float alpha = max(minor * 0.38, max(major * 0.72, max(axisX, axisZ) * 0.8)) * fade;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const gridPlane = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), infiniteGridMat);
    gridPlane.rotation.x = -Math.PI / 2;
    gridPlane.position.y = 0.001;
    gridPlane.visible = showGrid;
    gridMeshRef.current = gridPlane;
    scene.add(gridPlane);

    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.ShadowMaterial({ opacity: 0.35 })
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = -0.001;
    shadowCatcher.receiveShadow = true;
    scene.add(shadowCatcher);

    let rafId = 0;
    const startMs = performance.now();
    let prevMs = startMs;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const nowMs = performance.now();
      const dt = Math.min(0.1, Math.max(0.001, (nowMs - prevMs) / 1000));
      prevMs = nowMs;
      if (mixerRef.current) {
        mixerRef.current.update(dt);
      }
      const grp = activeGroupRef.current;
      if (grp && typeof grp.userData?.update === 'function') {
        try {
          grp.userData.update((nowMs - startMs) / 1000, activeActionRef.current);
        } catch {
          // ignore user animation frame error
        }
      }
      infiniteGridMat.uniforms.uCamPos.value.copy(camera.position);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const nw = Math.max(320, container.clientWidth);
      const nh = Math.max(320, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      if (mixerRef.current) mixerRef.current.stopAllAction();
      if (activeGroupRef.current) disposeObject3D(activeGroupRef.current);
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (mixerRef.current) {
      mixerRef.current.stopAllAction();
      mixerRef.current = null;
      activeClipActionRef.current = null;
    }
    if (activeGroupRef.current) {
      scene.remove(activeGroupRef.current);
      disposeObject3D(activeGroupRef.current);
      activeGroupRef.current = null;
    }

    if (uploadedGlbUrl) {
      let cancelled = false;
      let tempIdbUrl: string | null = null;
      const loader = new GLTFLoader();
      const draco = new DRACOLoader();
      draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
      loader.setDRACOLoader(draco);

      const loadUrl = async () => {
        let resolvedUrl = uploadedGlbUrl;
        if (uploadedGlbUrl.startsWith('idb://')) {
          const blob = await loadGlbBlobFromIdb(uploadedGlbUrl).catch(() => null);
          if (!blob || cancelled) {
            if (!cancelled) setErrorMsg('Saved .GLB not found in browser storage');
            return;
          }
          tempIdbUrl = URL.createObjectURL(blob);
          resolvedUrl = tempIdbUrl;
        }
        if (cancelled) return;
        loader.load(
          resolvedUrl,
          (gltf) => {
          if (cancelled || !sceneRef.current) return;
          const root = gltf?.scene || new THREE.Group();
          const grp = new THREE.Group();
          grp.add(root);

          // Center X/Z and ground at y = 0
          grp.updateMatrixWorld(true);
          const b = new THREE.Box3().setFromObject(grp);
          if (!b.isEmpty()) {
            const ct = new THREE.Vector3();
            const sz = new THREE.Vector3();
            b.getCenter(ct);
            b.getSize(sz);
            const maxDim = Math.max(sz.x, sz.y, sz.z, 0.001);
            if (maxDim > 8 || maxDim < 0.25) {
              const s = 2.0 / maxDim;
              root.scale.multiplyScalar(s);
              grp.updateMatrixWorld(true);
            }
            const b2 = new THREE.Box3().setFromObject(grp);
            const ct2 = new THREE.Vector3();
            b2.getCenter(ct2);
            root.position.x -= ct2.x;
            root.position.z -= ct2.z;
            root.position.y -= b2.min.y;
          }

          // Extract unique materials & mesh parts for live .GLB Inspector + AI Forge
          const matMap = new Map<string, GlbMaterialEntry>();
          const meshNames: string[] = [];
          grp.traverse((ch) => {
            const m = ch as THREE.Mesh;
            if (!m?.isMesh) return;
            m.castShadow = true;
            m.receiveShadow = true;
            const mName = String(m.name || `Mesh_${meshNames.length + 1}`).trim();
            m.name = mName;
            if (!meshNames.includes(mName)) meshNames.push(mName);

            const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
            mats.forEach((rawMat, idx) => {
              const sm = rawMat as THREE.MeshStandardMaterial;
              if (!sm) return;
              const key = sm.uuid;
              if (!matMap.has(key)) {
                matMap.set(key, {
                  key,
                  name: sm.name || `Material_${matMap.size + 1}${idx > 0 ? `_${idx}` : ''}`,
                  color: sm.color ? `#${sm.color.getHexString()}` : '#94a3b8',
                  roughness: typeof sm.roughness === 'number' ? sm.roughness : 0.6,
                  metalness: typeof sm.metalness === 'number' ? sm.metalness : 0.1,
                  emissive: sm.emissive ? `#${sm.emissive.getHexString()}` : '#000000',
                  emissiveIntensity: typeof sm.emissiveIntensity === 'number' ? sm.emissiveIntensity : 0,
                  wireframe: Boolean(sm.wireframe),
                  mat: sm,
                });
              }
            });

            if (comicOutline && m.geometry) {
              m.add(
                new THREE.LineSegments(
                  new THREE.EdgesGeometry(m.geometry, 28),
                  new THREE.LineBasicMaterial({ color: 0x1c1917 })
                )
              );
            }
          });

          // Setup AnimationMixer if GLTF contains animation clips
          const clips = Array.isArray(gltf?.animations) ? gltf.animations : [];
          gltfAnimationsRef.current = clips;
          setGlbClipNames(clips.map((c, idx) => c.name || `Clip_${idx + 1}`));
          if (clips.length > 0) {
            const mixer = new THREE.AnimationMixer(root);
            mixerRef.current = mixer;
            const firstClip = mixer.clipAction(clips[0]);
            firstClip.play();
            activeClipActionRef.current = firstClip;
          }

          setGlbMaterials(Array.from(matMap.values()));
          setPartitions(meshNames);
          setHiddenPartitions({});
          setGlbTransform({ x: 0, y: 0, z: 0, scale: 1, rotX: 0, rotY: 0, rotZ: 0 });
          sceneRef.current.add(grp);
          activeGroupRef.current = grp;
          setHasMeshOnStage(meshNames.length > 0);
          const modelKey = `glb::${uploadedGlbUrl.slice(-40)}::${meshNames.length}`;
          if (lastFramedModelKeyRef.current !== modelKey) {
            lastFramedModelKeyRef.current = modelKey;
            setViewPreset('iso', grp);
          }
          setErrorMsg('');
        },
        undefined,
          () => {
            if (!cancelled) setErrorMsg('Failed to load .GLB model');
          }
        );
      };
      void loadUrl();
      return () => {
        cancelled = true;
        if (tempIdbUrl) URL.revokeObjectURL(tempIdbUrl);
      };
    }
    gltfAnimationsRef.current = [];
    setGlbClipNames([]);
    setGlbMaterials([]);

    if (!code.trim()) {
      setHasMeshOnStage(false);
      setErrorMsg('');
      return;
    }

    try {
      const cleanedCode = code
        .replace(/^\s*import\s+[^;]+;\s*$/gm, '')
        .replace(/^\s*export\s+default\s+/gm, '')
        .trim();
      const declaresRoot = /\b(?:const|let|var)\s+root\b/.test(cleanedCode);
      const fallbackRoot = new THREE.Group();
      const ctxArg = { t: 0, action: activeActionRef.current };
      const built = declaresRoot
        ? new Function('THREE', 'ctx', cleanedCode)(THREE, ctxArg)
        : new Function('THREE', 'root', 'ctx', cleanedCode)(THREE, fallbackRoot, ctxArg);
      const resolved = built instanceof THREE.Object3D ? built : fallbackRoot.children.length > 0 ? fallbackRoot : null;
      const grp = resolved instanceof THREE.Group ? resolved : new THREE.Group();
      if (resolved instanceof THREE.Object3D && !(resolved instanceof THREE.Group)) {
        grp.add(resolved);
      }
      grp.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh?.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const oldMat = mesh.material as THREE.MeshStandardMaterial;
          const baseCol = oldMat?.color ? oldMat.color.clone() : new THREE.Color(0x94a3b8);
          if (finishMode === 'comic') {
            mesh.material = new THREE.MeshToonMaterial({ color: baseCol });
          } else {
            const explicitTexKind =
              finishMode === 'wood' || finishMode === 'stone' || finishMode === 'steel' || finishMode === 'gold'
                ? finishMode
                : (oldMat?.metalness ?? 0) > 0.45
                ? 'steel'
                : (oldMat?.roughness ?? 0.5) > 0.68
                ? 'wood'
                : 'stone';
            const tex = buildProceduralTexture(explicitTexKind);
            mesh.material = new THREE.MeshStandardMaterial({
              color: finishMode === 'realistic' ? baseCol : new THREE.Color(0xffffff).lerp(baseCol, 0.55),
              map: tex,
              bumpMap: tex,
              bumpScale: 0.018,
              roughness: finishMode === 'steel' || finishMode === 'gold' ? 0.28 : oldMat?.roughness ?? 0.55,
              metalness: finishMode === 'steel' ? 0.78 : finishMode === 'gold' ? 0.65 : oldMat?.metalness ?? 0.12,
            });
          }
          if (comicOutline && mesh.geometry) {
            mesh.add(
              new THREE.LineSegments(
                new THREE.EdgesGeometry(mesh.geometry, 28),
                new THREE.LineBasicMaterial({ color: 0x1c1917 })
              )
            );
          }
        }
      });
      if (typeof grp.userData?.update === 'function') {
        try {
          grp.userData.update(0, activeActionRef.current);
        } catch {
          // ignore init action errors
        }
      }
      grp.updateMatrixWorld(true);
      const box = new THREE.Box3();
      grp.traverse((child) => {
        const m = child as THREE.Mesh;
        if (m?.isMesh && m.visible) {
          box.expandByObject(m);
        }
      });
      if (box.isEmpty()) {
        box.setFromObject(grp);
      }
      if (!box.isEmpty()) {
        const center = new THREE.Vector3();
        box.getCenter(center);
        grp.position.x -= center.x;
        grp.position.z -= center.z;
        grp.position.y -= box.min.y;
      }
      scene.add(grp);
      activeGroupRef.current = grp;
      let meshCount = 0;
      grp.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) meshCount += 1;
      });
      setHasMeshOnStage(meshCount > 0);
      const foundParts: string[] = [];
      const collectParts = (parent: THREE.Object3D, depth: number) => {
        parent.children.forEach((ch) => {
          const pName = String(ch.userData?.partition || ch.name || '').trim();
          if (depth === 0 && parent.children.length === 1 && ch instanceof THREE.Group && ch.children.length > 1) {
            collectParts(ch, depth + 1);
            return;
          }
          if (pName && !foundParts.includes(pName)) {
            foundParts.push(pName);
          }
        });
      };
      collectParts(grp, 0);
      setPartitions(foundParts);
      setHiddenPartitions({});
      const modelKey = `${uploadedGlbUrl || ''}::${code.length}`;
      if (lastFramedModelKeyRef.current !== modelKey) {
        lastFramedModelKeyRef.current = modelKey;
        setViewPreset('iso', grp);
      }
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Three.js code error');
    }
  }, [code, finishMode, comicOutline, uploadedGlbUrl]);

  const setViewPreset = (view: 'iso' | 'front' | 'side' | 'top', overrideGrp?: THREE.Group | null) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const targetGrp = overrideGrp || activeGroupRef.current;
    let cx = 0;
    let cy = 0.55;
    let cz = 0;
    let radius = 1.1;
    if (targetGrp) {
      targetGrp.updateMatrixWorld(true);
      const b = new THREE.Box3();
      targetGrp.traverse((ch) => {
        const m = ch as THREE.Mesh;
        if (m?.isMesh && m.visible) b.expandByObject(m);
      });
      if (!b.isEmpty()) {
        const sz = new THREE.Vector3();
        const ct = new THREE.Vector3();
        b.getSize(sz);
        b.getCenter(ct);
        cx = ct.x;
        cy = ct.y;
        cz = ct.z;
        radius = Math.max(sz.length() * 0.5, 0.75);
      }
    }
    const vFov = (cam.fov * Math.PI) / 180;
    const aspect = Math.max(0.5, cam.aspect || 1.5);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const fitV = radius / Math.sin(vFov / 2);
    const fitH = radius / Math.sin(hFov / 2);
    const d = Math.max(fitV, fitH) * 0.82 * (100 / Math.max(40, zoomPct));
    if (view === 'iso') cam.position.set(cx + d * 0.68, cy + d * 0.42, cz + d * 0.74);
    if (view === 'front') cam.position.set(cx, cy + d * 0.1, cz + d * 0.92);
    if (view === 'side') cam.position.set(cx + d * 0.92, cy + d * 0.1, cz);
    if (view === 'top') cam.position.set(cx, cy + d * 0.96, cz + 0.01);
    ctrl.target.set(cx, cy, cz);
    ctrl.update();
  };

  useEffect(() => {
    const grp = activeGroupRef.current;
    if (!grp || !uploadedGlbUrl) return;
    grp.position.set(glbTransform.x, glbTransform.y, glbTransform.z);
    grp.scale.setScalar(Math.max(0.05, glbTransform.scale));
    grp.rotation.set(
      (glbTransform.rotX * Math.PI) / 180,
      (glbTransform.rotY * Math.PI) / 180,
      (glbTransform.rotZ * Math.PI) / 180
    );
  }, [glbTransform, uploadedGlbUrl]);

  useEffect(() => {
    const mixer = mixerRef.current;
    const grp = activeGroupRef.current;
    if (!mixer || !grp || gltfAnimationsRef.current.length === 0) return;
    const clip =
      gltfAnimationsRef.current.find((c) => (c.name || '').toLowerCase() === activeAction.toLowerCase()) ||
      (activeAction === 'Idle' ? gltfAnimationsRef.current[0] : null);
    if (!clip) return;
    if (activeClipActionRef.current) activeClipActionRef.current.fadeOut(0.15);
    const nextAct = mixer.clipAction(clip);
    nextAct.reset().fadeIn(0.15).play();
    activeClipActionRef.current = nextAct;
  }, [activeAction]);

  const snapGlbToFloor = () => {
    const grp = activeGroupRef.current;
    if (!grp) return;
    grp.updateMatrixWorld(true);
    const b = new THREE.Box3();
    grp.traverse((ch) => {
      const m = ch as THREE.Mesh;
      if (m?.isMesh && m.visible) b.expandByObject(m);
    });
    if (!b.isEmpty()) {
      const nextY = glbTransform.y - b.min.y;
      setGlbTransform((prev) => ({ ...prev, y: Number(nextY.toFixed(3)) }));
      setIsSavedClean(false);
    }
  };

  const applyGlbJsonPatch = (patch: Record<string, unknown>) => {
    const grp = activeGroupRef.current;
    if (!grp) return;
    const nextTf = { ...glbTransform };
    if (typeof patch.scale === 'number' && patch.scale > 0.05) {
      nextTf.scale = Number((nextTf.scale * patch.scale).toFixed(3));
    }
    if (Array.isArray(patch.rotationDeg) && patch.rotationDeg.length === 3) {
      nextTf.rotX += Number(patch.rotationDeg[0]) || 0;
      nextTf.rotY += Number(patch.rotationDeg[1]) || 0;
      nextTf.rotZ += Number(patch.rotationDeg[2]) || 0;
    }
    if (Array.isArray(patch.offset) && patch.offset.length === 3) {
      nextTf.x += Number(patch.offset[0]) || 0;
      nextTf.y += Number(patch.offset[1]) || 0;
      nextTf.z += Number(patch.offset[2]) || 0;
    }
    if (Array.isArray(patch.hideMeshes)) {
      const hideSet = new Set(patch.hideMeshes.map((s) => String(s).toLowerCase()));
      setHiddenPartitions((prev) => {
        const next = { ...prev };
        grp.traverse((ch) => {
          const m = ch as THREE.Mesh;
          if (m?.isMesh && Array.from(hideSet).some((h) => m.name.toLowerCase().includes(h))) {
            m.visible = false;
            next[m.name] = true;
          }
        });
        return next;
      });
    }
    if (Array.isArray(patch.showMeshes)) {
      const showSet = new Set(patch.showMeshes.map((s) => String(s).toLowerCase()));
      setHiddenPartitions((prev) => {
        const next = { ...prev };
        grp.traverse((ch) => {
          const m = ch as THREE.Mesh;
          if (m?.isMesh && Array.from(showSet).some((h) => m.name.toLowerCase().includes(h))) {
            m.visible = true;
            next[m.name] = false;
          }
        });
        return next;
      });
    }
    if (Array.isArray(patch.materialPatches)) {
      setGlbMaterials((prev) =>
        prev.map((entry) => {
          const hit = (patch.materialPatches as Array<Record<string, unknown>>).find((mp) => {
            const matchStr = String(mp?.match || '').toLowerCase();
            return !matchStr || entry.name.toLowerCase().includes(matchStr);
          });
          if (!hit) return entry;
          const next = { ...entry };
          if (typeof hit.color === 'string' && /^#?[0-9a-f]{6}$/i.test(hit.color)) {
            const hex = hit.color.startsWith('#') ? hit.color : `#${hit.color}`;
            entry.mat.color.set(hex);
            next.color = hex;
          }
          if (typeof hit.roughness === 'number') {
            entry.mat.roughness = Math.max(0, Math.min(1, hit.roughness));
            next.roughness = entry.mat.roughness;
          }
          if (typeof hit.metalness === 'number') {
            entry.mat.metalness = Math.max(0, Math.min(1, hit.metalness));
            next.metalness = entry.mat.metalness;
          }
          if (typeof hit.emissive === 'string' && /^#?[0-9a-f]{6}$/i.test(hit.emissive)) {
            const ehex = hit.emissive.startsWith('#') ? hit.emissive : `#${hit.emissive}`;
            entry.mat.emissive.set(ehex);
            next.emissive = ehex;
          }
          if (typeof hit.emissiveIntensity === 'number') {
            entry.mat.emissiveIntensity = Math.max(0, Math.min(4, hit.emissiveIntensity));
            next.emissiveIntensity = entry.mat.emissiveIntensity;
          }
          if (typeof hit.wireframe === 'boolean') {
            entry.mat.wireframe = hit.wireframe;
            next.wireframe = hit.wireframe;
          }
          entry.mat.needsUpdate = true;
          return next;
        })
      );
    }
    setGlbTransform(nextTf);
    if (patch.snapToFloor) {
      setTimeout(snapGlbToFloor, 30);
    }
    setIsSavedClean(false);
  };

  const handleAiEditPatch = async () => {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      setErrorMsg('Describe the specific edit (e.g. "change wood texture to dark oak" or "hide crates").');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const cloudCfg =
        settings.providers.cloud_ai?.enabled && settings.providers.cloud_ai?.api_key?.trim()
          ? {
              provider: settings.providers.cloud_ai.provider || 'gemini',
              apiKey: settings.providers.cloud_ai.api_key.trim(),
              model: settings.providers.cloud_ai.model,
              baseUrl: settings.providers.cloud_ai.base_url,
            }
          : null;
      if (!cloudCfg) {
        setErrorMsg('Configure Cloud AI API key in Settings to use AI Edit (Patch).');
        return;
      }

      if (uploadedGlbUrl && activeGroupRef.current) {
        setStatus('Applying surgical AI Edit (JSON patch) to .GLB...');
        const b = new THREE.Box3().setFromObject(activeGroupRef.current);
        const sz = new THREE.Vector3();
        b.getSize(sz);
        const summary = {
          meshNames: partitions,
          materials: glbMaterials.map((m) => ({
            name: m.name,
            color: m.color,
            roughness: m.roughness,
            metalness: m.metalness,
          })),
          boundingBox: sz.toArray().map((n) => Number(n.toFixed(2))),
          animationNames: glbClipNames,
        };
        const sysPrompt =
          'You are a surgical 3D GLB Editor. Modify ONLY what the user asked without touching unrelated parts. Return ONLY strict JSON patch: {"scale"?: number, "rotationDeg"?: [x,y,z], "offset"?: [x,y,z], "snapToFloor"?: boolean, "hideMeshes"?: string[], "showMeshes"?: string[], "materialPatches"?: [{"match": string, "color"?: "#rrggbb", "roughness"?: 0..1, "metalness"?: 0..1, "emissive"?: "#rrggbb", "emissiveIntensity"?: number, "wireframe"?: boolean}]}.';
        const patch = await callCloudChatJson(
          cloudCfg,
          sysPrompt,
          `GLB SUMMARY:\n${JSON.stringify(summary)}\n\nSURGICAL EDIT REQUEST: ${cleanPrompt}`
        );
        if (patch && typeof patch === 'object') {
          applyGlbJsonPatch(patch);
          setStatus('Applied surgical AI Edit to .GLB!');
        } else {
          setErrorMsg('AI Edit returned an invalid JSON patch.');
        }
        return;
      }

      if (!code.trim()) {
        setErrorMsg('No Three.js code or .GLB on stage to edit — click Generate 3D first.');
        return;
      }
      setStatus('Applying surgical AI Edit (preserving existing parts & animations)...');
      const sysPrompt = [
        'You are a surgical Three.js Code Editor.',
        'Preserve all existing geometry, partitions, metadata comments, and animations verbatim — modify or add ONLY what the user requested.',
        'Prefer returning exact search-and-replace patches so large scripts stay intact:',
        '{"patches": [{"find": "exact substring from EXISTING THREE.JS CODE", "replace": "updated/added code"}], "note": "short summary"}',
        'Or if a full rewrite of a block is cleaner, return {"code": "full updated JS body", "note": "short summary"}.',
        'Return ONLY valid JSON.',
      ].join(' ');
      const res = await callCloudChatJson(
        cloudCfg,
        sysPrompt,
        `EXISTING THREE.JS CODE:\n${code}\n\nSURGICAL EDIT REQUEST: ${cleanPrompt}`,
        { timeoutMs: 75000 }
      );
      let nextCode: string | null = null;
      if (res && Array.isArray(res.patches) && res.patches.length > 0) {
        let candidate = code;
        let matched = 0;
        for (const p of res.patches) {
          const findStr = typeof p?.find === 'string' ? p.find : '';
          const repStr = typeof p?.replace === 'string' ? p.replace : '';
          if (findStr && candidate.includes(findStr)) {
            candidate = candidate.replace(findStr, repStr);
            matched += 1;
          }
        }
        if (matched > 0) {
          nextCode = candidate;
        }
      }
      if (!nextCode && res && typeof res.code === 'string' && res.code.trim().length > 20) {
        nextCode = res.code.trim();
      }
      if (!nextCode) {
        // Retry once requesting full updated code if search-and-replace snippets did not match
        const fallbackRes = await callCloudChatJson(
          cloudCfg,
          'You are a surgical Three.js Code Editor. Return ONLY JSON {"code": "complete updated JavaScript code", "note": "summary"} preserving existing parts/animations and applying the user edit.',
          `EXISTING THREE.JS CODE:\n${code}\n\nSURGICAL EDIT REQUEST: ${cleanPrompt}`,
          { timeoutMs: 75000 }
        );
        if (fallbackRes && typeof fallbackRes.code === 'string' && fallbackRes.code.trim().length > 20) {
          nextCode = fallbackRes.code.trim();
        }
      }
      if (nextCode) {
        setCode(nextCode);
        setIsSavedClean(false);
        setStatus(typeof res?.note === 'string' && res.note ? res.note : 'Applied surgical AI Edit!');
      } else {
        setStatus('');
        setErrorMsg('AI Edit did not return valid patched Three.js code. Try rephrasing or check Cloud AI quota.');
      }
    } catch (err) {
      setStatus('');
      setErrorMsg(`AI Edit failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateWithAI = async () => {
    const cleanPrompt = prompt.trim() || assetName.trim();
    if (!cleanPrompt && !refImageUrl) return;
    setBusy(true);
    setErrorMsg('');

    // AI Forge JSON Patch mode when editing an active .GLB model
    if (uploadedGlbUrl && !refImageUrl && activeGroupRef.current) {
      try {
        const cloudCfg =
          settings.providers.cloud_ai?.enabled && settings.providers.cloud_ai?.api_key?.trim()
            ? {
                provider: settings.providers.cloud_ai.provider || 'gemini',
                apiKey: settings.providers.cloud_ai.api_key.trim(),
                model: settings.providers.cloud_ai.model,
                baseUrl: settings.providers.cloud_ai.base_url,
              }
            : null;
        if (!cloudCfg) {
          setErrorMsg('Configure Cloud AI API key in Settings to run AI Forge edits on .GLB models.');
          return;
        }
        setStatus('Sending .GLB mesh/material structure to AI Forge...');
        const b = new THREE.Box3().setFromObject(activeGroupRef.current);
        const sz = new THREE.Vector3();
        b.getSize(sz);
        const summary = {
          meshNames: partitions,
          materials: glbMaterials.map((m) => ({
            name: m.name,
            color: m.color,
            roughness: m.roughness,
            metalness: m.metalness,
          })),
          boundingBox: sz.toArray().map((n) => Number(n.toFixed(2))),
          animationNames: glbClipNames,
        };
        const sysPrompt =
          'You are a 3D GLB Scene Editor. Given the GLB structural summary and user instruction, return ONLY strict JSON patch: {"scale"?: number, "rotationDeg"?: [x,y,z], "offset"?: [x,y,z], "snapToFloor"?: boolean, "hideMeshes"?: string[], "showMeshes"?: string[], "materialPatches"?: [{"match": string, "color"?: "#rrggbb", "roughness"?: 0..1, "metalness"?: 0..1, "emissive"?: "#rrggbb", "emissiveIntensity"?: number, "wireframe"?: boolean}]}.';
        const userMsg = `GLB SUMMARY:\n${JSON.stringify(summary)}\n\nUSER INSTRUCTION: ${cleanPrompt}`;
        const patch = await callCloudChatJson(cloudCfg, sysPrompt, userMsg);
        if (patch && typeof patch === 'object') {
          applyGlbJsonPatch(patch);
          setStatus('Applied AI Forge JSON patch to .GLB model!');
        } else {
          setErrorMsg('AI Forge returned an invalid JSON patch.');
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    setUploadedGlbUrl(null);

    // Step 1: Small Reference Brain lookup across CC0 manifest & Library
    const refMatch = searchReferenceBrain(`${cleanPrompt} ${refImageName}`);
    setRefBrainNote(refMatch.summary);
    setStatus('Searching reference brain & building detailed 3D...');

    try {
      const cloudCfg =
        settings.providers.cloud_ai?.enabled && settings.providers.cloud_ai?.api_key?.trim()
          ? {
              provider: settings.providers.cloud_ai.provider || 'gemini',
              apiKey: settings.providers.cloud_ai.api_key.trim(),
              model: settings.providers.cloud_ai.model,
              baseUrl: settings.providers.cloud_ai.base_url,
            }
          : null;
      if (cloudCfg) {
        const sysPrompt =
          'You are a senior Three.js 3D artist & modeler. Return JSON {"name":"short title","code":"JS body using THREE that builds and returns a detailed multi-part THREE.Group grounded at y=0"}. Build 10-20 sub-parts with realistic proportions, trim rings, handles, LatheGeometry/ExtrudeGeometry/CylinderGeometry/SphereGeometry/BoxGeometry, and rich MeshStandardMaterial({color, roughness, metalness}). If the object naturally performs an action (e.g. cannon firing, lamp glowing, chest opening), add // @actions: Idle, <ActionName> and group.userData.update = (t, action) => { ... }.';
        const userMsg = refImageUrl
          ? `Inspect the attached reference image (${refImageName}) closely. Recreate its exact object silhouette, sub-parts, proportions, and colors in detailed Three.js 3D code. Reference brain hints: ${refMatch.kitHint || 'none'}. Notes: ${cleanPrompt}`
          : `Build a detailed, textured multi-part Three.js 3D model for: "${cleanPrompt}". Reference brain matches: ${refMatch.kitHint || 'none'}. Ground cleanly at y=0, total height ~1.2m.`;
        const res = await callCloudChatJson(cloudCfg, sysPrompt, userMsg, {
          imageDataUrl: refImageUrl || undefined,
        });
        if (res && typeof res.code === 'string' && res.code.trim().length > 20) {
          const nextCode = res.code.trim();
          setCode(nextCode);
          if (typeof res.name === 'string' && res.name.trim()) setAssetName(res.name.trim());
          void handleDetectFromCode(nextCode);
          setStatus(`Generated detailed 3D model via ${cloudCfg.provider}`);
          setBusy(false);
          return;
        }
      }
      const imgPalette = refImageUrl ? await analyzeImagePaletteAndShape(refImageUrl) : undefined;
      const fallbackCode = buildHeuristicThreeCode(cleanPrompt, imgPalette);
      setCode(fallbackCode);
      if (cleanPrompt && assetName === 'Custom 3D Prop') {
        setAssetName(cleanPrompt.slice(0, 32));
      }
      void handleDetectFromCode(fallbackCode);
      setStatus(
        refImageUrl
          ? 'Built 3D model from image colors/aspect (enable Cloud AI key in Settings for full Vision 3D)'
          : 'Built procedural Three.js 3D model (configure Cloud AI key in Settings for custom AI models)'
      );
    } catch (err) {
      const imgPalette = refImageUrl ? await analyzeImagePaletteAndShape(refImageUrl) : undefined;
      setCode(buildHeuristicThreeCode(cleanPrompt, imgPalette));
      setStatus('Fallback 3D built: ' + (err instanceof Error ? err.message : 'offline'));
    } finally {
      setBusy(false);
    }
  };

  const handleAutoFixError = async () => {
    if (!errorMsg || !code.trim()) return;
    setBusy(true);
    try {
      // Deterministic quick-fix for common Three.js paste issues
      let quickCode = code
        .replace(/^\s*import\s+[^;]+;\s*$/gm, '')
        .replace(/^\s*export\s+default\s+/gm, '');
      if (/\broot\.add\b/.test(quickCode) && !/\b(?:const|let|var)\s+root\b/.test(quickCode)) {
        quickCode = `const root = new THREE.Group();\n${quickCode}\nreturn root;`;
      }
      if (quickCode !== code) {
        setCode(quickCode);
        setStatus('Auto-fixed Three.js wrapper/imports');
        return;
      }

      const cloudCfg =
        settings.providers.cloud_ai?.enabled && settings.providers.cloud_ai?.api_key?.trim()
          ? {
              provider: settings.providers.cloud_ai.provider || 'gemini',
              apiKey: settings.providers.cloud_ai.api_key.trim(),
              model: settings.providers.cloud_ai.model,
              baseUrl: settings.providers.cloud_ai.base_url,
            }
          : undefined;
      const patched = await surgicalPatchAssetErrorWithAI(code, errorMsg, {
        baseUrl: settings.providers.ollama.base_url || 'http://localhost:11434',
        cloudAi: cloudCfg,
      });
      if (patched?.code) {
        setCode(patched.code);
        setStatus(patched.note || 'Auto-fixed Three.js code');
      } else {
        setStatus('Auto-Fix could not resolve automatically — check AI settings or syntax.');
      }
    } finally {
      setBusy(false);
    }
  };

  const cloneCleanExportGroup = () => {
    const grp = activeGroupRef.current;
    if (!grp) return null;
    const clone = grp.clone(true);
    const toRemove: THREE.Object3D[] = [];
    clone.traverse((obj) => {
      if ((obj as THREE.LineSegments).isLineSegments || obj.visible === false) {
        toRemove.push(obj);
      }
    });
    toRemove.forEach((o) => o.parent?.remove(o));
    return clone;
  };

  const exportGroupToGlbBlob = (): Promise<Blob> =>
    new Promise((resolve, reject) => {
      const exportGrp = cloneCleanExportGroup();
      if (!exportGrp) {
        reject(new Error('No 3D object on stage'));
        return;
      }
      const exporter = new GLTFExporter();
      exporter.parse(
        exportGrp,
        (result) => {
          const blob =
            result instanceof ArrayBuffer
              ? new Blob([result], { type: 'model/gltf-binary' })
              : new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
          resolve(blob);
        },
        (err) => reject(err),
        {
          binary: true,
          onlyVisible: true,
          animations: gltfAnimationsRef.current,
        } as Record<string, unknown>
      );
    });

  const exportGroupToGlbDataUrl = (binary = true): Promise<string> =>
    new Promise((resolve, reject) => {
      const exportGrp = cloneCleanExportGroup();
      if (!exportGrp) {
        reject(new Error('No 3D object on stage'));
        return;
      }
      const exporter = new GLTFExporter();
      exporter.parse(
        exportGrp,
        (result) => {
          const blob =
            result instanceof ArrayBuffer
              ? new Blob([result], { type: 'model/gltf-binary' })
              : new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(blob);
        },
        (err) => reject(err),
        {
          binary,
          onlyVisible: true,
          animations: gltfAnimationsRef.current,
        } as Record<string, unknown>
      );
    });

  const safeFileSlug = () => (assetName || 'three-asset').toLowerCase().replace(/[^a-z0-9]+/g, '_');

  const handleDownloadGlb = async () => {
    try {
      const dataUrl = await exportGroupToGlbDataUrl(true);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${safeFileSlug()}.glb`;
      a.click();
      setStatus('Downloaded binary .GLB (for 3D viewers & Blender)');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'GLB export failed');
    }
  };

  const handleDownloadGltf = async () => {
    try {
      const dataUrl = await exportGroupToGlbDataUrl(false);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${safeFileSlug()}.gltf`;
      a.click();
      setStatus('Downloaded readable JSON .GLTF');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'GLTF export failed');
    }
  };

  const handleDownloadObj = () => {
    try {
      const exportGrp = cloneCleanExportGroup();
      if (!exportGrp) throw new Error('No 3D object on stage');
      const objText = new OBJExporter().parse(exportGrp);
      const blob = new Blob([objText], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeFileSlug()}.obj`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus('Downloaded .OBJ 3D mesh');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'OBJ export failed');
    }
  };

  const handleDownloadPng = () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const cam = cameraRef.current;
    if (!renderer || !scene || !cam) return;
    renderer.render(scene, cam);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${safeFileSlug()}.png`;
    a.click();
    setStatus('Downloaded .PNG snapshot');
  };

  const handleCopyImage = async () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const cam = cameraRef.current;
    if (!renderer || !scene || !cam) return;
    renderer.render(scene, cam);
    renderer.domElement.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setStatus('Copied 3D PNG snapshot to clipboard!');
      } catch {
        setErrorMsg('Clipboard image copy blocked by browser');
      }
    }, 'image/png');
  };

  const hasValid3DContent = Boolean(uploadedGlbUrl) || (Boolean(code.trim()) && !errorMsg);
  const canSave3D = Boolean(assetName.trim()) && hasValid3DContent;

  const handleSaveAsset = async (asCopy = false) => {
    if (!onSaveToLibrary) return;
    if (!assetName.trim()) {
      setErrorMsg('Enter an Asset Name before saving.');
      return;
    }
    if (!uploadedGlbUrl && !code.trim()) {
      setErrorMsg('Cannot save an empty 3D asset. Generate, write code, or upload a .GLB first.');
      return;
    }
    if (!uploadedGlbUrl && errorMsg) {
      setErrorMsg('Fix the Three.js code error before saving.');
      return;
    }
    if (!activeGroupRef.current) {
      setErrorMsg('No 3D mesh is rendered on stage yet.');
      return;
    }
    setSaving(true);
    try {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const cam = cameraRef.current;
      if (renderer && scene && cam) {
        renderer.render(scene, cam);
      }
      const previewDataUrl = renderer?.domElement?.toDataURL('image/png');
      const pngBlob: Blob | null = renderer
        ? await new Promise((res) => renderer.domElement.toBlob((b) => res(b), 'image/png'))
        : null;

      const hasManualGlbEdits =
        glbTransform.x !== 0 ||
        glbTransform.y !== 0 ||
        glbTransform.z !== 0 ||
        glbTransform.scale !== 1 ||
        glbTransform.rotX !== 0 ||
        glbTransform.rotY !== 0 ||
        glbTransform.rotZ !== 0 ||
        Object.values(hiddenPartitions).some(Boolean);
      const bakedGlbBlob =
        uploadedGlbFileRef.current && !hasManualGlbEdits
          ? uploadedGlbFileRef.current
          : await exportGroupToGlbBlob().catch(() => uploadedGlbFileRef.current || null);
      const glbDataUrl =
        bakedGlbBlob && bakedGlbBlob.size <= 1_400_000
          ? await new Promise<string>((res) => {
              const r = new FileReader();
              r.onload = () => res(String(r.result || ''));
              r.readAsDataURL(bakedGlbBlob);
            })
          : undefined;

      const detected = autoDetectAssetMeta(`${assetName} ${prompt}`, code);
      const parsedTags = tagsText
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      const safeName = (asCopy ? `${assetName.trim() || '3D Asset'} Copy` : assetName.trim()) || 'Custom 3D Asset';
      const slug = safeName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'custom_3d';
      const targetId = !asCopy && editingId ? editingId : `custom_${slug}_${Date.now().toString(36)}`;

      let modelUrl: string | undefined;
      let thumbnailUrl: string | undefined;
      if (bakedGlbBlob || pngBlob) {
        try {
          const fd = new FormData();
          fd.append('asset_id', targetId);
          fd.append(
            'meta_json',
            JSON.stringify({
              id: targetId,
              name: safeName,
              category: category || detected.category,
              subCategory: subCategory || 'Three.js 3D',
              tags: parsedTags.length > 0 ? parsedTags : detected.tags,
              format: uploadedGlbUrl ? 'glb' : 'threejs_3d',
            })
          );
          if (bakedGlbBlob) fd.append('model_glb', bakedGlbBlob, 'model.glb');
          if (pngBlob) fd.append('thumbnail_png', pngBlob, 'thumbnail.png');
          const resp = await fetch('/api/library/assets/save', { method: 'POST', body: fd });
          if (resp.ok) {
            const j = await resp.json();
            if (j?.modelUrl) modelUrl = `${j.modelUrl}?v=${Date.now()}`;
            if (j?.thumbnailUrl) thumbnailUrl = `${j.thumbnailUrl}?v=${Date.now()}`;
          }
        } catch {
          // Backend offline fallback uses IndexedDB / localStorage below
        }
      }

      if (!modelUrl && !glbDataUrl && bakedGlbBlob) {
        modelUrl = await saveGlbBlobToIdb(targetId, bakedGlbBlob).catch(() => undefined);
      }

      onSaveToLibrary({
        id: targetId,
        name: safeName,
        assetRole: detected.assetRole,
        format: uploadedGlbUrl || modelUrl ? 'glb' : 'threejs_3d',
        modelUrl,
        thumbnailUrl,
        category: category || detected.category,
        subCategory: subCategory || 'Three.js 3D',
        tags: parsedTags.length > 0 ? parsedTags : detected.tags,
        drawCode3D: code,
        glbDataUrl,
        previewDataUrl,
        supportedActions: availableActions.length > 0 ? availableActions : ['Idle'],
        description: assetDescription.trim() || prompt.trim() || `Three.js 3D ${detected.assetRole} (${safeName})`,
      });
      setEditingId(targetId);
      setIsSavedClean(true);
      setSavedNotice(`Saved "${safeName}" to Folder Library`);
      setTimeout(() => setSavedNotice(''), 3200);
    } finally {
      setSaving(false);
    }
  };

  const buildThreeCopyPrompt = () => {
    const catalog = getAssetCatalog() || [];
    const savedCannon = catalog.find(
      (a) =>
        (a.drawCode3D || /\bTHREE\./.test(a.drawCode || '')) &&
        /cannon/i.test(`${a.name} ${(a.tags || []).join(' ')}`)
    );
    const starredIds = new Set(getRagReferenceAssetIds());
    const starred3d = catalog.find((a) => starredIds.has(a.id) && a.drawCode3D);
    const refAsset = savedCannon || starred3d;
    const refCode = (refAsset?.drawCode3D || DEFAULT_THREE_CODE).trim().slice(0, 2400);
    const refTitle = refAsset ? `${refAsset.name} (Saved Library Reference)` : 'Pirate Deck Cannon (Default 3D Reference)';

    return [
      `You are a Three.js 3D Asset Builder for Studio's Lit 3D Pipeline.`,
      `Return ONLY pure executable JavaScript (no markdown fences, no imports) in ONE single script that builds and returns a THREE.Group grounded at y = 0.`,
      ``,
      `MANDATORY METADATA & MODULAR PARTITION RULES:`,
      `1. Include these top metadata comments so Studio's "Detect from Code" auto-populates everything:`,
      `   // @name: <Asset Name>`,
      `   // @category: <Props | Vehicles | Environments | Characters | Weapons | Lighting>`,
      `   // @subCategory: <Sub-category>`,
      `   // @tags: <comma, separated, tags>`,
      `   // @description: <1-sentence visual description>`,
      `   // @actions: Idle, ...`,
      `2. Organize the single script into separate builder functions (e.g. buildHull(), buildSails(), buildCannons(), buildLanterns()) returning named THREE.Group partitions with \`.name\` & \`.userData.partition\` set, and attach them to \`root\` so Studio can toggle or export individual parts:`,
      `   function buildBase() { const p = new THREE.Group(); p.name = 'base'; p.userData.partition = 'base'; /* ... */ return p; }`,
      `3. Ground the visible bottom flush at \`y = 0\` (wheels/hull/feet touching y=0, facing +X, readable from ISO, Front, Side, and Top angles).`,
      `4. Use \`THREE.MeshStandardMaterial\` with \`roughness\` and \`metalness\` so Studio's procedural Wood/Stone/Steel/Gold PBR textures & toon outlines apply cleanly.`,
      `5. Add \`root.userData.update = (t, action) => { ... }\` for interactive actions (keep hidden projectiles \`visible = false\` in Idle).`,
      ``,
      `REFERENCE 3D ASSET STYLE (${refTitle}):`,
      `\`\`\`js`,
      refCode,
      `\`\`\``,
      ``,
      `NOW BUILD THIS 3D ASSET: ${prompt.trim() || assetName.trim() || 'Detailed 3D prop'}`,
    ].join('\n');
  };

  const handleNewThreeAsset = () => {
    setEditingId(undefined);
    setAssetName('New 3D Asset');
    setTagsText('3d, threejs, glb');
    setPrompt('');
    setCode('');
    setRefImageUrl(null);
    setRefImageName('');
    uploadedGlbFileRef.current = null;
    setUploadedGlbUrl(null);
    setErrorMsg('');
    setRefBrainNote('');
    setIsSavedClean(false);
    setStatus('Blank 3D workspace ready — paste Three.js code, upload .GLB/photo, or generate with AI.');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-4 h-full min-h-0 max-w-[1440px] w-full mx-auto">
      {/* Left Panel: Live Interactive Three.js 3D Preview (Matches 2D Cutout Sandbox) */}
      <div className="rounded-[24px] border border-zinc-200/80 dark:border-white/15 bg-white/85 dark:bg-[#141722]/85 backdrop-blur-xl p-4 flex flex-col gap-3 min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-[#F5CE4E]" />
            <span className="text-xs font-extrabold text-zinc-900 dark:text-white">
              Three.js 3D Asset Lab & Action Sandbox
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['iso', 'front', 'side', 'top'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setViewPreset(v)}
                className="rounded-full border border-zinc-200 dark:border-white/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
              >
                {v}
              </button>
            ))}

            <select
              value={finishMode}
              onChange={(e) => setFinishMode(e.target.value as FinishMode)}
              aria-label="Material Finish"
              className="rounded-full border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0B0D14] px-2.5 py-0.5 text-[10.5px] font-semibold"
            >
              <option value="realistic">Realistic PBR</option>
              <option value="comic">Toon Comic</option>
              <option value="wood">Wood Grain</option>
              <option value="stone">Stone</option>
              <option value="steel">Brushed Steel</option>
              <option value="gold">Gold</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setShowGrid((v) => {
                  const next = !v;
                  if (gridMeshRef.current) gridMeshRef.current.visible = next;
                  return next;
                });
              }}
              className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${
                showGrid ? 'border-sky-400/50 bg-sky-500/15 text-sky-300' : 'border-zinc-200 dark:border-white/10 text-zinc-500'
              }`}
            >
              {showGrid ? 'Grid On' : 'No Grid'}
            </button>

            <button
              type="button"
              onClick={() => setComicOutline((v) => !v)}
              className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${
                comicOutline ? 'border-[#F5CE4E] bg-[#F5CE4E]/20 text-[#F5CE4E]' : 'border-zinc-200 dark:border-white/10 text-zinc-500'
              }`}
            >
              Outline
            </button>

            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${
                autoRotate ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' : 'border-zinc-200 dark:border-white/10 text-zinc-500'
              }`}
            >
              <RotateCcw className="h-3 w-3" /> Spin
            </button>

            <input
              type="range"
              min={50}
              max={180}
              value={zoomPct}
              onChange={(e) => {
                const next = Number(e.target.value);
                setZoomPct(next);
                if (cameraRef.current) {
                  cameraRef.current.zoom = next / 100;
                  cameraRef.current.updateProjectionMatrix();
                }
              }}
              aria-label="Zoom"
              className="w-16 accent-[#F5CE4E]"
            />
          </div>
        </div>

        <div className="relative flex-1 min-h-[360px] w-full rounded-2xl overflow-hidden border border-white/10 bg-[#0d121c]">
          <div ref={mountRef} className="h-full w-full cursor-pointer active:cursor-grabbing" />
          {!hasMeshOnStage && !uploadedGlbUrl && initialAsset && (
            <div className="pointer-events-none absolute bottom-3 left-3 rounded-full border border-amber-400/40 bg-black/70 px-3 py-1 text-[10.5px] font-semibold text-amber-300 backdrop-blur-md">
              Saved snapshot only — upload .GLB once (with backend running) to persist live 3D mesh
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
            {availableActions.map((act) => (
              <button
                key={act}
                type="button"
                onClick={() => setActiveAction(act)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                  activeAction === act
                    ? 'bg-[#F5CE4E] text-[#0A0B0E]'
                    : 'border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E]'
                }`}
              >
                {act}
              </button>
            ))}
            <span className="text-[10.5px] text-zinc-500 dark:text-zinc-400 ml-1">
              Drag to orbit · Scroll to zoom · Auto-spins after 6s idle
            </span>
          </div>

          <div className="relative group ml-auto shrink-0">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-white/15 px-3 py-1 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E] cursor-default"
            >
              <Download className="h-3.5 w-3.5" /> Download ▾
            </button>
            <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 transition-all duration-150 absolute right-0 bottom-full mb-1.5 w-44 rounded-2xl border border-white/15 bg-[#121622]/95 p-1.5 shadow-2xl backdrop-blur-xl z-30 flex flex-col gap-0.5">
              <button
                type="button"
                onClick={() => void handleDownloadGlb()}
                className="w-full text-left rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 hover:bg-[#F5CE4E] hover:text-[#0A0B0E]"
              >
                .GLB (Binary 3D)
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadGltf()}
                className="w-full text-left rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 hover:bg-[#F5CE4E] hover:text-[#0A0B0E]"
              >
                .GLTF (JSON 3D)
              </button>
              <button
                type="button"
                onClick={() => handleDownloadObj()}
                className="w-full text-left rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 hover:bg-[#F5CE4E] hover:text-[#0A0B0E]"
              >
                .OBJ (3D Mesh)
              </button>
              <button
                type="button"
                onClick={() => handleDownloadPng()}
                className="w-full text-left rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 hover:bg-[#F5CE4E] hover:text-[#0A0B0E]"
              >
                .PNG (Snapshot)
              </button>
              <button
                type="button"
                onClick={() => void handleCopyImage()}
                className="w-full text-left rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500 hover:text-white"
              >
                Copy Image (PNG)
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right Panel: Options, AI Prompt, Metadata & Three.js Code (Matches 2D Cutout Sandbox) */}
      <div className="rounded-[24px] border border-zinc-200/80 dark:border-white/15 bg-white/85 dark:bg-[#141722]/85 backdrop-blur-xl flex flex-col min-h-0 overflow-hidden">
        {/* Top Action Bar matching 2D Cutout Sandbox */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-zinc-200/70 dark:border-white/10">
          <div className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setRightTab('editor')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition-colors ${
                rightTab === 'editor'
                  ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <Code2 className="h-3 w-3" />
              Code &amp; Forge
            </button>
            <button
              type="button"
              onClick={() => setRightTab('parts')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition-colors ${
                rightTab === 'parts'
                  ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <Box className="h-3 w-3" />
              Parts &amp; Rig ({partitions.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleNewThreeAsset}
              className="inline-flex items-center gap-1 rounded-full bg-[#F5CE4E] px-2.5 py-1 text-[10.5px] font-extrabold text-[#0A0B0E] hover:brightness-105"
            >
              <Plus className="h-3 w-3" />
              New Asset
            </button>

            <button
              type="button"
              onClick={() => {
                const promptText = buildThreeCopyPrompt();
                if (navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(promptText);
                }
                setStatus('Copied Three.js 3D AI Prompt (with saved cannon reference) — paste into any AI chat!');
              }}
              className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/15 px-2.5 py-1 text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E]/50 hover:text-[#F5CE4E]"
            >
              <Copy className="h-3 w-3" />
              Copy AI Prompt
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenLibrary) {
                  onOpenLibrary();
                } else {
                  setCode(DEFAULT_THREE_CODE);
                  setAssetName('Pirate Deck Cannon');
                }
              }}
              className="rounded-full border border-zinc-200 dark:border-white/15 px-2.5 py-1 text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E]/50 hover:text-[#F5CE4E]"
            >
              Library Sample
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        {rightTab === 'parts' ? (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-0">
            <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
                  3D Mesh Partitions ({partitions.length})
                </span>
                {partitions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setHiddenPartitions({});
                      activeGroupRef.current?.traverse((ch) => {
                        ch.visible = true;
                      });
                    }}
                    className="text-[10px] font-bold text-[#F5CE4E] hover:underline"
                  >
                    Show All
                  </button>
                )}
              </div>
              {partitions.length === 0 ? (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  No named partitions found on this model. Use separate builder functions with <code className="text-amber-400">group.name</code> / <code className="text-amber-400">userData.partition</code> to toggle parts independently.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {partitions.map((partName) => {
                    const isHidden = Boolean(hiddenPartitions[partName]);
                    return (
                      <button
                        key={partName}
                        type="button"
                        onClick={() => {
                          const nextHidden = !isHidden;
                          setHiddenPartitions((prev) => ({ ...prev, [partName]: nextHidden }));
                          activeGroupRef.current?.traverse((ch) => {
                            const p = String(ch.userData?.partition || ch.name || '').trim();
                            if (p === partName) ch.visible = !nextHidden;
                          });
                          setIsSavedClean(false);
                        }}
                        className={`flex items-center justify-between rounded-xl border px-2.5 py-2 text-[11px] font-bold transition-colors ${
                          !isHidden
                            ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                            : 'border-zinc-200 dark:border-white/10 text-zinc-500 line-through opacity-60'
                        }`}
                      >
                        <span className="truncate">{partName}</span>
                        <span className="text-[9.5px] uppercase">{isHidden ? 'Hidden' : 'Visible'}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Transform & Grounding Controls for .GLB */}
            {uploadedGlbUrl && (
              <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
                    Transform &amp; Grounding
                  </span>
                  <button
                    type="button"
                    onClick={snapGlbToFloor}
                    className="rounded-full border border-[#F5CE4E]/50 bg-[#F5CE4E]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#F5CE4E] hover:bg-[#F5CE4E]/25"
                  >
                    Snap to Floor (Y = 0)
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                  {(
                    [
                      ['scale', 'Scale', 0.1, 4, 0.05],
                      ['rotY', 'Rotate Y°', -180, 180, 5],
                      ['x', 'Offset X', -3, 3, 0.05],
                      ['y', 'Offset Y', -3, 3, 0.05],
                      ['z', 'Offset Z', -3, 3, 0.05],
                      ['rotX', 'Rotate X°', -180, 180, 5],
                    ] as const
                  ).map(([k, lbl, mn, mx, stp]) => (
                    <label key={k} className="space-y-0.5">
                      <div className="flex justify-between text-zinc-400">
                        <span>{lbl}</span>
                        <span className="font-mono text-[#F5CE4E]">{glbTransform[k]}</span>
                      </div>
                      <input
                        type="range"
                        min={mn}
                        max={mx}
                        step={stp}
                        value={glbTransform[k]}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGlbTransform((prev) => ({ ...prev, [k]: v }));
                          setIsSavedClean(false);
                        }}
                        className="w-full accent-[#F5CE4E]"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Material Editor for .GLB */}
            {uploadedGlbUrl && glbMaterials.length > 0 && (
              <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-3 space-y-2.5">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
                  .GLB Material Editor ({glbMaterials.length})
                </span>
                <div className="space-y-2">
                  {glbMaterials.map((entry) => (
                    <div
                      key={entry.key}
                      className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0B0D14] p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[11px] font-bold text-zinc-200">{entry.name}</span>
                        <div className="flex items-center gap-2">
                          <label className="inline-flex items-center gap-1 text-[10px] text-zinc-400 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={entry.wireframe}
                              onChange={(e) => {
                                const wf = e.target.checked;
                                entry.mat.wireframe = wf;
                                entry.mat.needsUpdate = true;
                                setGlbMaterials((prev) =>
                                  prev.map((m) => (m.key === entry.key ? { ...m, wireframe: wf } : m))
                                );
                                setIsSavedClean(false);
                              }}
                            />
                            Wire
                          </label>
                          <input
                            type="color"
                            aria-label={`${entry.name} color`}
                            value={entry.color}
                            onChange={(e) => {
                              const col = e.target.value;
                              entry.mat.color.set(col);
                              entry.mat.needsUpdate = true;
                              setGlbMaterials((prev) =>
                                prev.map((m) => (m.key === entry.key ? { ...m, color: col } : m))
                              );
                              setIsSavedClean(false);
                            }}
                            className="h-5 w-7 rounded border border-white/15 bg-transparent cursor-pointer"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[10px]">
                        <label className="space-y-0.5">
                          <div className="flex justify-between text-zinc-400">
                            <span>Roughness</span>
                            <span>{entry.roughness.toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.02}
                            value={entry.roughness}
                            onChange={(e) => {
                              const r = Number(e.target.value);
                              entry.mat.roughness = r;
                              entry.mat.needsUpdate = true;
                              setGlbMaterials((prev) =>
                                prev.map((m) => (m.key === entry.key ? { ...m, roughness: r } : m))
                              );
                              setIsSavedClean(false);
                            }}
                            className="w-full accent-[#F5CE4E]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <div className="flex justify-between text-zinc-400">
                            <span>Metalness</span>
                            <span>{entry.metalness.toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.02}
                            value={entry.metalness}
                            onChange={(e) => {
                              const mt = Number(e.target.value);
                              entry.mat.metalness = mt;
                              entry.mat.needsUpdate = true;
                              setGlbMaterials((prev) =>
                                prev.map((m) => (m.key === entry.key ? { ...m, metalness: mt } : m))
                              );
                              setIsSavedClean(false);
                            }}
                            className="w-full accent-[#F5CE4E]"
                          />
                        </label>
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="text-zinc-400">Emissive</span>
                        <input
                          type="color"
                          aria-label={`${entry.name} emissive`}
                          value={entry.emissive}
                          onChange={(e) => {
                            const ec = e.target.value;
                            if (entry.mat.emissive) entry.mat.emissive.set(ec);
                            entry.mat.needsUpdate = true;
                            setGlbMaterials((prev) =>
                              prev.map((m) => (m.key === entry.key ? { ...m, emissive: ec } : m))
                            );
                            setIsSavedClean(false);
                          }}
                          className="h-4 w-6 rounded border border-white/15 bg-transparent cursor-pointer"
                        />
                        <input
                          type="range"
                          min={0}
                          max={3}
                          step={0.1}
                          value={entry.emissiveIntensity}
                          onChange={(e) => {
                            const ei = Number(e.target.value);
                            entry.mat.emissiveIntensity = ei;
                            entry.mat.needsUpdate = true;
                            setGlbMaterials((prev) =>
                              prev.map((m) => (m.key === entry.key ? { ...m, emissiveIntensity: ei } : m))
                            );
                            setIsSavedClean(false);
                          }}
                          className="flex-1 accent-[#F5CE4E]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-0">
          {/* Asset Metadata */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">Asset Metadata</span>
              <button
                type="button"
                disabled={detectingMeta || (!code.trim() && !uploadedGlbUrl && !assetName.trim())}
                onClick={() => void handleDetectFromCode(code || `// @name: ${assetName}\n// @tags: ${partitions.join(', ')}`)}
                className="inline-flex items-center gap-1 rounded-full border border-[#F5CE4E]/45 bg-[#F5CE4E]/10 px-2.5 py-0.5 text-[10px] font-bold text-[#F5CE4E] hover:bg-[#F5CE4E]/20 disabled:opacity-45"
              >
                {detectingMeta ? <Loader2 className="h-3 w-3 animate-spin" /> : <ScanSearch className="h-3 w-3" />}
                {detectingMeta ? 'Detecting...' : 'Detect from Code'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={assetName}
                onChange={(e) => setAssetName(e.target.value)}
                placeholder="Asset Name"
                className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#08090F] px-2.5 py-1.5 text-[11px] focus:border-[#F5CE4E] focus:outline-none"
              />
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="tags, comma, separated"
                className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#08090F] px-2.5 py-1.5 text-[11px] focus:border-[#F5CE4E] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div className="flex items-center gap-1">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  aria-label="Asset Category"
                  className="flex-1 min-w-0 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#08090F] px-2 py-1.5 text-[11px]"
                >
                  {Array.from(new Set([category, ...folderStruct.categories])).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setCreatingCat((v) => !v)}
                  title="Add New Category"
                  className="shrink-0 rounded-lg border border-zinc-200 dark:border-white/10 px-2 py-1.5 text-[11px] font-bold hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
                >
                  +
                </button>
              </div>
              <div className="flex items-center gap-1">
                <select
                  value={subCategory}
                  onChange={(e) => setSubCategory(e.target.value)}
                  aria-label="Asset Sub-Category"
                  className="flex-1 min-w-0 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#08090F] px-2 py-1.5 text-[11px]"
                >
                  {Array.from(new Set([subCategory, ...subCategories])).map((sc) => (
                    <option key={sc} value={sc}>{sc}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setCreatingSub((v) => !v)}
                  title="Add New Sub-Category"
                  className="shrink-0 rounded-lg border border-zinc-200 dark:border-white/10 px-2 py-1.5 text-[11px] font-bold hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
                >
                  +
                </button>
              </div>
            </div>
            {creatingCat && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newCatInput}
                  onChange={(e) => setNewCatInput(e.target.value)}
                  placeholder="New Category name..."
                  className="flex-1 rounded-lg border border-[#F5CE4E]/50 bg-white dark:bg-[#08090F] px-2.5 py-1 text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const val = newCatInput.trim();
                    if (!val) return;
                    createCustomFolder(val, 'General');
                    setCategory(val);
                    setSubCategory('General');
                    setNewCatInput('');
                    setCreatingCat(false);
                    setFolderTick((t) => t + 1);
                  }}
                  className="rounded-lg bg-[#F5CE4E] px-2.5 py-1 text-[10.5px] font-bold text-[#0A0B0E]"
                >
                  Add
                </button>
              </div>
            )}
            {creatingSub && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newSubInput}
                  onChange={(e) => setNewSubInput(e.target.value)}
                  placeholder={`New Sub-Category in ${category}...`}
                  className="flex-1 rounded-lg border border-[#F5CE4E]/50 bg-white dark:bg-[#08090F] px-2.5 py-1 text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const val = newSubInput.trim();
                    if (!val) return;
                    createCustomFolder(category, val);
                    setSubCategory(val);
                    setNewSubInput('');
                    setCreatingSub(false);
                    setFolderTick((t) => t + 1);
                  }}
                  className="rounded-lg bg-[#F5CE4E] px-2.5 py-1 text-[10.5px] font-bold text-[#0A0B0E]"
                >
                  Add
                </button>
              </div>
            )}
          </div>

          {/* AI 3D Forge + Photo Reference + .GLB Upload */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-3 space-y-2">
            <label className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
              AI Three.js Forge & Photo-to-3D (Auto-Detects Role)
            </label>
            {refImageUrl && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#F5CE4E]/40 bg-[#F5CE4E]/10 p-1.5 text-[11px]">
                <div className="flex items-center gap-2 min-w-0">
                  <img src={refImageUrl} alt="Reference" className="h-9 w-9 rounded-lg object-cover border border-white/20 shrink-0" />
                  <span className="truncate">{refImageName || 'Reference Image'}</span>
                </div>
                <button type="button" onClick={() => setRefImageUrl(null)} aria-label="Remove reference image" className="p-1">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe any detailed 3D prop, character, or structure..."
              className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#08090F] px-3 py-2 text-xs focus:border-[#F5CE4E] focus:outline-none resize-none"
            />
            <div className="flex items-center gap-2">
              <input
                ref={fileImgInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setRefImageName(f.name);
                  const r = new FileReader();
                  r.onload = async () => {
                    const dataUrl = String(r.result || '');
                    setRefImageUrl(dataUrl);
                    try {
                      setStatus('Analyzing uploaded photo...');
                      const info = await prepareUploadedImageForVision(f, 1024);
                      const cloudCfg =
                        settings.providers.cloud_ai?.enabled && settings.providers.cloud_ai?.api_key?.trim()
                          ? {
                              provider: settings.providers.cloud_ai.provider || 'gemini',
                              apiKey: settings.providers.cloud_ai.api_key.trim(),
                              model: settings.providers.cloud_ai.model,
                              baseUrl: settings.providers.cloud_ai.base_url,
                            }
                          : undefined;
                      const det = await analyzeUploadedImageForForge(info, {
                        userPrompt: prompt.trim(),
                        cloudAi: cloudCfg,
                      });
                      if (det?.subjectName || det?.name) {
                        const subj = det.subjectName || det.name;
                        setAssetName(subj);
                        setPrompt(det.description || `Detailed 3D ${subj} matching the uploaded photo.`);
                        if (det.subjectCategory) setCategory(det.subjectCategory);
                        const autoTags = autoDetectAssetMeta(subj, '').tags;
                        if (autoTags.length) setTagsText(Array.from(new Set([...autoTags, '3d', 'glb'])).join(', '));
                        setStatus(`Detected "${subj}" from photo — click Generate 3D!`);
                      } else {
                        setStatus('Photo attached — click Generate 3D!');
                      }
                    } catch {
                      setStatus('Photo attached — click Generate 3D!');
                    }
                  };
                  r.readAsDataURL(f);
                }}
              />
              <input
                ref={fileGlbInputRef}
                type="file"
                accept=".glb,.gltf,.js"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setAssetName(f.name.replace(/\.(glb|gltf|js)$/i, ''));
                  if (f.name.endsWith('.js')) {
                    uploadedGlbFileRef.current = null;
                    void f.text().then((txt) => {
                      setUploadedGlbUrl(null);
                      setCode(txt);
                    });
                  } else {
                    if (objectUrlRef.current) {
                      URL.revokeObjectURL(objectUrlRef.current);
                    }
                    const objUrl = URL.createObjectURL(f);
                    objectUrlRef.current = objUrl;
                    uploadedGlbFileRef.current = f;
                    const cleanTitle = f.name.replace(/\.(glb|gltf)$/i, '');
                    const glbMeta = autoDetectAssetMeta(cleanTitle, '');
                    setEditingId(undefined);
                    setCategory(glbMeta.category);
                    setSubCategory('Three.js 3D');
                    setTagsText(Array.from(new Set([...glbMeta.tags, '3d', 'glb'])).join(', '));
                    setUploadedGlbUrl(objUrl);
                    setCode(
                      [
                        `// @name: ${cleanTitle}`,
                        `// @category: ${glbMeta.category}`,
                        `// @subCategory: Three.js 3D`,
                        `// @tags: ${cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, ', ')}, 3d, glb`,
                        `// @actions: Idle`,
                        `// Loaded external .GLB mesh (${(f.size / 1024).toFixed(0)} KB).`,
                        `// Edit metadata or use AI Forge to customize.`,
                      ].join('\n')
                    );
                    setStatus(`Loaded "${cleanTitle}" (.GLB, ${(f.size / 1024).toFixed(0)} KB)`);
                    setIsSavedClean(false);
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileImgInputRef.current?.click()}
                title="Upload photo reference for AI Image-to-3D"
                className="rounded-xl border border-zinc-200 dark:border-white/10 p-2 hover:border-[#F5CE4E]"
              >
                <ImagePlus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => fileGlbInputRef.current?.click()}
                title="Upload external .GLB / .GLTF / Three.js .JS file"
                className="rounded-xl border border-zinc-200 dark:border-white/10 p-2 hover:border-[#F5CE4E]"
              >
                <Upload className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerateWithAI()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0A0B0E] dark:bg-[#F5CE4E] px-3 py-2 text-xs font-extrabold text-white dark:text-[#0A0B0E] hover:opacity-90 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Generate 3D
              </button>
              {(uploadedGlbUrl || code.trim()) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleAiEditPatch()}
                  title="Surgical AI Edit: modifies only the requested part, material, or texture without rewriting the whole model"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/15 px-3 py-2 text-xs font-extrabold text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wrench className="h-3.5 w-3.5" />}
                  {busy ? 'Editing...' : 'Edit (Patch)'}
                </button>
              )}
            </div>
            {refBrainNote && (
              <div className="flex items-center gap-1.5 text-[10.5px] text-sky-400">
                <Brain className="h-3 w-3 shrink-0" />
                <span className="truncate">{refBrainNote}</span>
              </div>
            )}
            {errorMsg && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-3 py-2 text-[11px] text-rose-300 flex items-center justify-between gap-2">
                <span className="break-words">{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => void handleAutoFixError()}
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-rose-500 px-2 py-1 text-[10px] font-bold text-white hover:bg-rose-600"
                >
                  <Wrench className="h-3 w-3" /> Auto Fix
                </button>
              </div>
            )}
            {status && <div className="text-[11px] text-emerald-400">{status}</div>}
          </div>

          {/* Three.js Builder Code */}
          <div className="flex flex-col min-h-[200px] space-y-1">
            <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
              <span className="inline-flex items-center gap-1">
                <Code2 className="h-3 w-3 text-[#F5CE4E]" /> Three.js Builder Code
              </span>
              <button type="button" onClick={() => setCode('')} className="hover:text-[#F5CE4E]">
                Clear
              </button>
            </div>
            <textarea
              rows={9}
              value={code}
              onChange={(e) => {
                setUploadedGlbUrl(null);
                setIsSavedClean(false);
                setCode(e.target.value);
              }}
              spellCheck={false}
              className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-950 text-emerald-300 font-mono text-[11px] p-2.5 focus:border-[#F5CE4E] focus:outline-none resize-y"
            />
          </div>

          {savedNotice && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-1.5 text-[11px] text-emerald-300 flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5" /> {savedNotice}
            </div>
          )}
        </div>
        )}

        {/* Sticky Bottom Save Button matching 2D Cutout Sandbox */}
        <div className="p-3.5 border-t border-zinc-200/70 dark:border-white/10 bg-white/60 dark:bg-[#11131A]/90 flex items-center gap-2">
          <button
            type="button"
            disabled={busy || saving || isSavedClean || !canSave3D}
            title={
              !assetName.trim()
                ? 'Enter an Asset Name before saving'
                : !hasValid3DContent
                  ? 'Add valid Three.js code or upload a .GLB model before saving'
                  : undefined
            }
            onClick={() => void handleSaveAsset(false)}
            className={`flex-1 inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-extrabold shadow-sm transition-all ${
              isSavedClean
                ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 cursor-not-allowed'
                : 'bg-[#F5CE4E] text-[#0A0B0E] hover:brightness-105 disabled:opacity-45 disabled:cursor-not-allowed'
            }`}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : isSavedClean ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {saving ? 'Saving 3D Asset...' : isSavedClean ? 'Saved 3D Asset in Folder Library' : 'Save 3D Asset in Folder Library'}
          </button>
          {editingId && (
            <button
              type="button"
              disabled={busy || saving || !canSave3D}
              onClick={() => void handleSaveAsset(true)}
              className="shrink-0 rounded-full border border-zinc-200 dark:border-white/15 px-3.5 py-2.5 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E] disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Save Copy
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
