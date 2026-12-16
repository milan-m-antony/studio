import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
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
import { getAssetCatalog, getFolderStructure, getRagReferenceAssetIds, type StudioAsset } from '../procedural/assets/assetRegistry.js';
import { loadAndNormalizeGlb } from '../procedural/engine/modelResolver.js';
import { getModelManifestSync } from '../procedural/engine/setBuilder.js';
import { callCloudChatJson, detectAssetMetadataWithAI, surgicalPatchAssetErrorWithAI } from '../procedural/director/ollamaDirector.js';

interface Props {
  settings: StudioSettings;
  initialAsset?: StudioAsset | null;
  onBackToStage?: () => void;
  onOpenLibrary?: () => void;
  onSaveToLibrary?: (item: {
    id?: string;
    name: string;
    assetRole: 'equipment' | 'character' | 'background' | 'overlay';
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
  const isBg = /\b(ship|house|building|tavern|saloon|castle|forest|tree|bridge|street|cabin|room|island|terrain)\b/.test(txt);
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
  const [assetName, setAssetName] = useState(initialAsset?.name || 'Pirate Deck Cannon');
  const [tagsText, setTagsText] = useState(
    initialAsset?.tags?.length ? initialAsset.tags.join(', ') : 'cannon, pirate, 3d, threejs, glb'
  );
  const [category, setCategory] = useState(initialAsset?.category || 'Props');
  const [subCategory, setSubCategory] = useState(initialAsset?.subCategory || 'Three.js 3D');
  const [detectingMeta, setDetectingMeta] = useState(false);
  const [prompt, setPrompt] = useState(
    initialAsset?.description || 'Detailed Three.js 3D pirate deck cannon with carriage, wheels, barrel recoil, and firing cannonball.'
  );
  const folderStruct = getFolderStructure(getAssetCatalog());
  const subCategories = folderStruct.subCategoriesByCategory[category] || ['Three.js 3D', 'General'];
  const [code, setCode] = useState(initialAsset?.drawCode3D || DEFAULT_THREE_CODE);
  const [finishMode, setFinishMode] = useState<FinishMode>('realistic');
  const [comicOutline, setComicOutline] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);
  const [zoomPct, setZoomPct] = useState(100);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [refBrainNote, setRefBrainNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [refImageUrl, setRefImageUrl] = useState<string | null>(null);
  const [refImageName, setRefImageName] = useState('');
  const [uploadedGlbUrl, setUploadedGlbUrl] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState('');
  const [activeAction, setActiveAction] = useState('Idle');
  const availableActions = extractThreeActions(code);

  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const activeGroupRef = useRef<THREE.Group | null>(null);
  const activeActionRef = useRef('Idle');
  const autoRotateRef = useRef(true);
  const idleTimerRef = useRef<number | null>(null);
  const fileImgInputRef = useRef<HTMLInputElement>(null);
  const fileGlbInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialAsset) {
      setAssetName(initialAsset.name || 'Custom 3D Prop');
      setPrompt(initialAsset.description || '');
      if (initialAsset.tags?.length) setTagsText(initialAsset.tags.join(', '));
      if (initialAsset.category) setCategory(initialAsset.category);
      if (initialAsset.subCategory) setSubCategory(initialAsset.subCategory);
      if (initialAsset.drawCode3D) {
        setCode(initialAsset.drawCode3D);
        setUploadedGlbUrl(null);
      }
    }
  }, [initialAsset]);

  const handleDetectFromCode = async (targetCode = code) => {
    if (!targetCode.trim()) return;
    setDetectingMeta(true);
    try {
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
      if (aiMeta?.name && !/^@/.test(aiMeta.name)) setAssetName(aiMeta.name);
      if (aiMeta?.description) setPrompt(aiMeta.description);
      if (Array.isArray(aiMeta?.tags) && aiMeta.tags.length > 0) {
        setTagsText(Array.from(new Set([...aiMeta.tags, '3d', 'glb'])).join(', '));
      } else {
        setTagsText(fallback.tags.join(', '));
      }
      if (aiMeta?.category) setCategory(aiMeta.category);
      if (aiMeta?.subCategory) setSubCategory(aiMeta.subCategory);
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

    const grid = new THREE.GridHelper(10, 20, 0x334155, 0x1e293b);
    scene.add(grid);

    let rafId = 0;
    const startMs = performance.now();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const grp = activeGroupRef.current;
      if (grp && typeof grp.userData?.update === 'function') {
        try {
          grp.userData.update((performance.now() - startMs) / 1000, activeActionRef.current);
        } catch {
          // ignore user animation frame error
        }
      }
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
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (activeGroupRef.current) {
      scene.remove(activeGroupRef.current);
      activeGroupRef.current = null;
    }

    if (uploadedGlbUrl) {
      void loadAndNormalizeGlb(uploadedGlbUrl, { normalizeScale: true, applyOutline: false }).then((obj) => {
        if (!obj || !sceneRef.current) return;
        const grp = new THREE.Group();
        grp.add(obj);
        if (comicOutline) {
          grp.traverse((ch) => {
            const m = ch as THREE.Mesh;
            if (m?.isMesh && m.geometry) {
              m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 28), new THREE.LineBasicMaterial({ color: 0x1c1917 })));
            }
          });
        }
        sceneRef.current.add(grp);
        activeGroupRef.current = grp;
        setErrorMsg('');
      });
      return;
    }

    if (!code.trim()) {
      setErrorMsg('');
      return;
    }

    try {
      const factory = new Function('THREE', 'ctx', code);
      const built = factory(THREE, { t: 0, action: activeActionRef.current });
      const grp = built instanceof THREE.Group ? built : new THREE.Group();
      if (built instanceof THREE.Object3D && !(built instanceof THREE.Group)) {
        grp.add(built);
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
      const box = new THREE.Box3().setFromObject(grp);
      if (!box.isEmpty()) {
        const center = new THREE.Vector3();
        box.getCenter(center);
        grp.position.x -= center.x;
        grp.position.z -= center.z;
        grp.position.y -= box.min.y;
      }
      scene.add(grp);
      activeGroupRef.current = grp;
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Three.js code error');
    }
  }, [code, finishMode, comicOutline, uploadedGlbUrl]);

  const setViewPreset = (view: 'iso' | 'front' | 'side' | 'top') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const d = 3.2 * (100 / Math.max(40, zoomPct));
    if (view === 'iso') cam.position.set(d * 0.75, d * 0.6, d * 0.85);
    if (view === 'front') cam.position.set(0, d * 0.35, d);
    if (view === 'side') cam.position.set(d, d * 0.35, 0);
    if (view === 'top') cam.position.set(0, d * 1.15, 0.01);
    ctrl.target.set(0, 0.5, 0);
    ctrl.update();
  };

  const handleGenerateWithAI = async () => {
    const cleanPrompt = prompt.trim() || assetName.trim();
    if (!cleanPrompt && !refImageUrl) return;
    setBusy(true);
    setErrorMsg('');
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
      }
    } finally {
      setBusy(false);
    }
  };

  const exportGroupToGlbDataUrl = (): Promise<string> =>
    new Promise((resolve, reject) => {
      const grp = activeGroupRef.current;
      if (!grp) {
        reject(new Error('No 3D object on stage'));
        return;
      }
      const exporter = new GLTFExporter();
      exporter.parse(
        grp,
        (result) => {
          const blob =
            result instanceof ArrayBuffer
              ? new Blob([result], { type: 'model/gltf-binary' })
              : new Blob([JSON.stringify(result)], { type: 'application/json' });
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(blob);
        },
        (err) => reject(err),
        { binary: true }
      );
    });

  const handleDownloadGlb = async () => {
    try {
      const dataUrl = await exportGroupToGlbDataUrl();
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${(assetName || 'three-asset').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.glb`;
      a.click();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'GLB export failed');
    }
  };

  const handleSaveAsset = async () => {
    if (!onSaveToLibrary) return;
    setBusy(true);
    try {
      const glbDataUrl = await exportGroupToGlbDataUrl().catch(() => undefined);
      const previewDataUrl = rendererRef.current?.domElement?.toDataURL('image/png');
      const detected = autoDetectAssetMeta(`${assetName} ${prompt}`, code);
      const parsedTags = tagsText
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      onSaveToLibrary({
        id: initialAsset?.id,
        name: assetName.trim() || 'Custom 3D Asset',
        assetRole: detected.assetRole,
        category: category || detected.category,
        subCategory: subCategory || 'Three.js 3D',
        tags: parsedTags.length > 0 ? parsedTags : detected.tags,
        drawCode3D: code,
        glbDataUrl,
        previewDataUrl,
        supportedActions: availableActions.length > 0 ? availableActions : ['Idle'],
        description: prompt.trim() || `Three.js 3D ${detected.assetRole} (${assetName})`,
      });
      setSavedNotice(`Saved "${assetName}" as 3D .GLB asset (${detected.assetRole}) in Library`);
      setTimeout(() => setSavedNotice(''), 3200);
    } finally {
      setBusy(false);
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
      `Return ONLY pure JavaScript (no markdown fences, no imports) that builds and returns a THREE.Group grounded at y = 0.`,
      ``,
      `MANDATORY RULES:`,
      `1. Function scope provides \`THREE\`. Create \`const group = new THREE.Group();\` and end with \`return group;\`.`,
      `2. Ground the bottom of the object at \`y = 0\` (facing +X or +Z cleanly, sized ~1.0–2.5 units).`,
      `3. Use \`THREE.MeshStandardMaterial\` with rich colors, \`roughness\`, and \`metalness\` (or multi-part silhouettes: bevels, trims, bolts, wheels, handles, glowing emissives).`,
      `4. Add \`// @actions: Idle, ...\` at the top and optional \`group.userData.update = (t, action) => { ... }\` if the asset has interactive animation (e.g. recoil, spin, fire, flame flicker).`,
      `5. Never use external textures/URLs or \`fetch\`; build 100% procedural Three.js geometry.`,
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
    setAssetName('New 3D Asset');
    setTagsText('3d, threejs, glb');
    setPrompt('');
    setCode('');
    setRefImageUrl(null);
    setRefImageName('');
    setUploadedGlbUrl(null);
    setErrorMsg('');
    setRefBrainNote('');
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

        <div ref={mountRef} className="flex-1 min-h-[360px] w-full rounded-2xl overflow-hidden border border-white/10 bg-[#0d121c] cursor-grab active:cursor-grabbing" />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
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

          <button
            type="button"
            onClick={() => void handleDownloadGlb()}
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-white/15 px-3 py-1 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
          >
            <Download className="h-3.5 w-3.5" /> .GLB
          </button>
        </div>
      </div>

      {/* Right Panel: Options, AI Prompt, Metadata & Three.js Code (Matches 2D Cutout Sandbox) */}
      <div className="rounded-[24px] border border-zinc-200/80 dark:border-white/15 bg-white/85 dark:bg-[#141722]/85 backdrop-blur-xl flex flex-col min-h-0 overflow-hidden">
        {/* Top Action Bar matching 2D Cutout Sandbox */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-zinc-200/70 dark:border-white/10">
          <div className="flex items-center gap-2">
            <Box className="h-4 w-4 text-[#F5CE4E]" />
            <span className="text-xs font-extrabold text-zinc-900 dark:text-white">3D Code & Forge</span>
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
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-0">
          {/* Asset Metadata */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">Asset Metadata</span>
              <button
                type="button"
                disabled={detectingMeta || !code.trim()}
                onClick={() => void handleDetectFromCode(code)}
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
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="Asset Category"
                className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#08090F] px-2 py-1.5 text-[11px]"
              >
                {Array.from(new Set([category, ...folderStruct.categories])).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={subCategory}
                onChange={(e) => setSubCategory(e.target.value)}
                aria-label="Asset Sub-Category"
                className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#08090F] px-2 py-1.5 text-[11px]"
              >
                {Array.from(new Set([subCategory, ...subCategories])).map((sc) => (
                  <option key={sc} value={sc}>{sc}</option>
                ))}
              </select>
            </div>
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
                  r.onload = () => setRefImageUrl(String(r.result || ''));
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
                    void f.text().then((txt) => {
                      setUploadedGlbUrl(null);
                      setCode(txt);
                    });
                  } else {
                    setUploadedGlbUrl(URL.createObjectURL(f));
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
            </div>
            {refBrainNote && (
              <div className="flex items-center gap-1.5 text-[10.5px] text-sky-400">
                <Brain className="h-3 w-3 shrink-0" />
                <span className="truncate">{refBrainNote}</span>
              </div>
            )}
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
                setCode(e.target.value);
              }}
              spellCheck={false}
              className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-950 text-emerald-300 font-mono text-[11px] p-2.5 focus:border-[#F5CE4E] focus:outline-none resize-y"
            />
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-3 py-2 text-[11px] text-rose-300 flex items-center justify-between gap-2">
              <span className="truncate">{errorMsg}</span>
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
          {savedNotice && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-1.5 text-[11px] text-emerald-300 flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5" /> {savedNotice}
            </div>
          )}
        </div>

        {/* Sticky Bottom Save Button matching 2D Cutout Sandbox */}
        <div className="p-3.5 border-t border-zinc-200/70 dark:border-white/10 bg-white/60 dark:bg-[#11131A]/90">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveAsset()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#F5CE4E] px-4 py-2.5 text-xs font-extrabold text-[#0A0B0E] hover:brightness-105 disabled:opacity-50 shadow-sm"
          >
            <Save className="h-4 w-4" />
            Save 3D Asset in Folder Library
          </button>
        </div>
      </div>
    </div>
  );
}
