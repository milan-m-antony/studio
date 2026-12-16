import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Box,
  Check,
  Code2,
  Copy,
  Download,
  FileCode2,
  ImagePlus,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { StudioSettings } from '../types';
import {
  applyInvertedHullOutline,
  loadAndNormalizeGlb,
  synthesizeScultaPipeWithAI,
} from '../procedural/engine/modelResolver.js';
import { registerResolvedModelTemplates } from '../procedural/engine/setBuilder.js';

interface Props {
  settings: StudioSettings;
  onBackToStage?: () => void;
  onSaveToLibrary?: (item: {
    id: string;
    keyword: string;
    urlPath: string;
    svgUrlPath?: string;
    code?: string;
  }) => void;
}

interface ScultaItem {
  id: string;
  keyword: string;
  file: string;
  urlPath: string;
  svgUrlPath?: string;
  watertight?: boolean;
  code?: string;
}

const PRESET_PROPS = [
  'cannon',
  'bent rifle barrel',
  'manhole cover',
  'mug',
  'airplane window frame',
  'furnace',
];

type FinishMode = 'comic' | 'realistic' | 'wood' | 'brick' | 'cobblestone' | 'steel';

function buildProceduralPbrTexture(kind: FinishMode): THREE.CanvasTexture | null {
  if (typeof document === 'undefined' || kind === 'comic' || kind === 'realistic') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  if (kind === 'wood') {
    ctx.fillStyle = '#7c5338';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgba(41, 24, 13, 0.28)' : 'rgba(180, 130, 82, 0.16)';
      ctx.fillRect(0, y, 256, 3);
    }
  } else if (kind === 'brick') {
    ctx.fillStyle = '#7f2d24';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4;
    for (let row = 0; row < 8; row++) {
      const y = row * 32;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      const offset = (row % 2) * 32;
      for (let x = offset; x < 256; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 32);
        ctx.stroke();
      }
    }
  } else if (kind === 'cobblestone') {
    ctx.fillStyle = '#57534e';
    ctx.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 8; r++) {
      for (let col = 0; col < 8; col++) {
        ctx.fillStyle = (r + col) % 2 === 0 ? '#78716c' : '#68635e';
        ctx.beginPath();
        ctx.roundRect(col * 32 + 3, r * 32 + 3, 26, 26, 7);
        ctx.fill();
      }
    }
  } else if (kind === 'steel') {
    ctx.fillStyle = '#64748b';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';
      ctx.fillRect(0, y, 256, 1);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

export function ScultaStudioView({ settings, onBackToStage, onSaveToLibrary }: Props) {
  const [prompt, setPrompt] = useState('cannon');
  const [scultaCode, setScultaCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [activeItem, setActiveItem] = useState<ScultaItem | null>(null);
  const [savedToLib, setSavedToLib] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedSvg, setCopiedSvg] = useState(false);
  const [viewMode, setViewMode] = useState<'3d' | 'svg'>('3d');
  const [showOutline, setShowOutline] = useState(true);
  const [finishMode, setFinishMode] = useState<FinishMode>('comic');
  const [refImageDataUrl, setRefImageDataUrl] = useState<string>('');
  const [refImageName, setRefImageName] = useState<string>('');
  const [autoSpin, setAutoSpin] = useState(true);
  const [camAngle, setCamAngle] = useState<'iso' | 'front' | 'side' | 'top' | 'bottom'>('iso');
  const [showGrid, setShowGrid] = useState(true);
  const [zoomPct, setZoomPct] = useState(100);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const spinRef = useRef(autoSpin);
  spinRef.current = autoSpin;
  const resumeSpinAtRef = useRef<number>(0);
  const isUserInteractingRef = useRef<boolean>(false);
  const lastCompiledCodeRef = useRef<string>('');

  // Initialize interactive Three.js 3D Preview Stage
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(320, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f1219);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(2.8, 2.1, 3.2);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.65, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 0.45;
    controls.minDistance = 1.4;
    controls.maxDistance = 11.0;
    controls.minPolarAngle = 0.02;
    controls.maxPolarAngle = Math.PI - 0.02;
    controls.autoRotateSpeed = 0.55;
    controls.update();
    controlsRef.current = controls;

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfff7ed, 1.35);
    dir.position.set(4, 7, 5);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    scene.add(dir);

    const grid = new THREE.GridHelper(10, 20, 0x475569, 0x1e293b);
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.28;
      m.depthWrite = false;
    });
    scene.add(grid);
    gridRef.current = grid;

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.ShadowMaterial({ opacity: 0.25, side: THREE.FrontSide })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const holder = new THREE.Group();
    scene.add(holder);
    modelGroupRef.current = holder;

    const onControlsChange = () => {
      const dist = camera.position.distanceTo(controls.target);
      const pct = Math.round((4.5 / Math.max(0.8, dist)) * 100);
      setZoomPct(pct);
    };
    const onControlsStart = () => {
      isUserInteractingRef.current = true;
      controls.autoRotate = false;
      resumeSpinAtRef.current = Date.now() + 6000;
    };
    const onControlsEnd = () => {
      isUserInteractingRef.current = false;
      resumeSpinAtRef.current = Date.now() + 6000;
    };
    controls.addEventListener('change', onControlsChange);
    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('end', onControlsEnd);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(320, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let raf = 0;
    const tick = () => {
      controls.autoRotate =
        spinRef.current &&
        !isUserInteractingRef.current &&
        Date.now() >= resumeSpinAtRef.current;
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.removeEventListener('change', onControlsChange);
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('end', onControlsEnd);
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  // Update camera preset while keeping 360 OrbitControls active
  useEffect(() => {
    const cam = cameraRef.current;
    const controls = controlsRef.current;
    if (!cam || !controls) return;
    const dist = Math.max(1.8, cam.position.distanceTo(controls.target) || 4.2);
    controls.target.set(0, 0.65, 0);
    if (camAngle === 'front') cam.position.set(0, 0.9, dist);
    else if (camAngle === 'side') cam.position.set(dist, 0.9, 0);
    else if (camAngle === 'top') cam.position.set(0, dist + 0.65, 0.08);
    else if (camAngle === 'bottom') cam.position.set(0, -dist + 0.65, 0.08);
    else cam.position.set(dist * 0.62, dist * 0.45 + 0.65, dist * 0.68);
    controls.update();
  }, [camAngle]);

  useEffect(() => {
    if (gridRef.current) gridRef.current.visible = showGrid;
  }, [showGrid]);

  // Load selected .glb into Three.js preview + apply Finish / Texture mode
  useEffect(() => {
    const holder = modelGroupRef.current;
    if (!holder || !activeItem?.urlPath) return;
    let cancelled = false;
    (async () => {
      const cacheBustUrl = `${activeItem.urlPath}?t=${Date.now()}`;
      const useOutline = showOutline && finishMode === 'comic';
      const loaded = await loadAndNormalizeGlb(cacheBustUrl, {
        targetHeightM: 1.5,
        applyOutline: useOutline,
      });
      if (cancelled || !loaded) return;
      const pbrTex = buildProceduralPbrTexture(finishMode);
      loaded.traverse((child: any) => {
        if (!child?.isMesh || child.userData?.isOutline) return;
        const origColor = child.material?.color ? child.material.color.clone() : new THREE.Color(0x94a3b8);
        if (finishMode !== 'comic') {
          child.material = new THREE.MeshStandardMaterial({
            color: pbrTex ? 0xffffff : origColor,
            map: pbrTex || null,
            roughness: finishMode === 'steel' ? 0.28 : 0.62,
            metalness: finishMode === 'steel' ? 0.85 : 0.12,
          });
        }
      });
      holder.clear();
      if (useOutline) applyInvertedHullOutline(loaded);
      holder.add(loaded);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeItem?.urlPath, showOutline, finishMode]);

  const runGenerate = async (overrideCode?: string, overrideKeyword?: string) => {
    const rawKw = (overrideKeyword ?? prompt).trim();
    const baseImgName = refImageName ? refImageName.replace(/\.[^.]+$/, '') : 'custom_image_model';
    const kw = rawKw || (refImageDataUrl ? baseImgName : 'cannon');
    setBusy(true);
    setError('');
    try {
      let codeToRun = (overrideCode !== undefined ? overrideCode : scultaCode).trim();
      if (!codeToRun) {
        const cloudCfg =
          settings.providers.cloud_ai?.enabled && settings.providers.cloud_ai?.api_key?.trim()
            ? {
                provider: settings.providers.cloud_ai.provider || 'gemini',
                apiKey: settings.providers.cloud_ai.api_key.trim(),
                model: settings.providers.cloud_ai.model,
              }
            : undefined;
        if (cloudCfg && (refImageDataUrl || !PRESET_PROPS.includes(kw.toLowerCase()))) {
          const aiCode = await synthesizeScultaPipeWithAI(kw, {
            cloudAi: cloudCfg,
            imageDataUrl: refImageDataUrl || undefined,
          });
          if (aiCode) codeToRun = aiCode;
        }
      }

      const resp = await fetch('/api/models/sculta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyword: kw,
          sculta_code: codeToRun || undefined,
          include_svg: true,
          force_refresh: true,
        }),
      });
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({ detail: resp.statusText }));
        setError(String(errData?.detail || 'Sculta generation failed'));
        return;
      }
      const meta = (await resp.json()) as ScultaItem;
      const finalCode = meta.code || codeToRun;
      lastCompiledCodeRef.current = finalCode.trim();
      if (finalCode) setScultaCode(finalCode);
      setActiveItem(meta);
      setSavedToLib(false);
      await registerResolvedModelTemplates({ [kw]: meta });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach Sculta endpoint');
    } finally {
      setBusy(false);
    }
  };

  // Sandbox-like live code evaluation: clear preview when code is emptied, debounce re-compile on edits
  useEffect(() => {
    const trimmed = scultaCode.trim();
    if (!trimmed) {
      lastCompiledCodeRef.current = '';
      setActiveItem(null);
      modelGroupRef.current?.clear();
      return;
    }
    if (trimmed === lastCompiledCodeRef.current) return;
    const timer = window.setTimeout(() => {
      void runGenerate(trimmed);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [scultaCode]);

  return (
    <div className="min-h-0 flex-1 w-full flex flex-col lg:flex-row gap-3 p-3 pb-12 overflow-y-auto">
      {/* Left Controls & Sculta-Pipe Code */}
      <div className="w-full lg:w-[360px] shrink-0 rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-[#11131A] p-4 flex flex-col gap-3 overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F5CE4E]/20 text-[#F5CE4E]">
              <Box className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-white">Sculta 3D Studio</h2>
              <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                Watertight .GLB + .SVG Blueprints
              </p>
            </div>
          </div>
          {onBackToStage && (
            <button
              type="button"
              onClick={onBackToStage}
              className="rounded-lg border border-zinc-200 dark:border-white/10 px-2.5 py-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E]"
            >
              Stage
            </button>
          )}
        </div>

        {/* Presets */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Mechanical Presets
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRESET_PROPS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setPrompt(p);
                  setScultaCode('');
                  void runGenerate('', p);
                }}
                className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                  prompt === p
                    ? 'border-[#F5CE4E] bg-[#F5CE4E]/20 text-amber-700 dark:text-[#F5CE4E]'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Prompt Input + Image Reference Upload */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
            Prop Name / Image Reference
          </div>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  setRefImageDataUrl(reader.result);
                  setRefImageName(f.name);
                  setScultaCode('');
                  if (!prompt.trim() || PRESET_PROPS.includes(prompt.trim().toLowerCase())) {
                    setPrompt(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
                  }
                }
              };
              reader.readAsDataURL(f);
            }}
          />
          {refImageDataUrl && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#F5CE4E]/40 bg-[#F5CE4E]/10 px-2.5 py-1.5 text-[10.5px]">
              <div className="flex items-center gap-2 min-w-0">
                <img src={refImageDataUrl} alt="Ref" className="h-7 w-7 rounded object-cover" />
                <span className="truncate font-semibold text-zinc-800 dark:text-zinc-100">{refImageName}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRefImageDataUrl('');
                  setRefImageName('');
                }}
                className="text-zinc-500 hover:text-red-500"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <div className="flex gap-1.5">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. cannon, manhole cover, furnace..."
              className="flex-1 rounded-xl border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#181B24] px-3 py-2 text-xs text-zinc-900 dark:text-white outline-none focus:border-[#F5CE4E]"
            />
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              title="Generate 3D GLB from Reference Image (Gemini Vision)"
              className="rounded-xl border border-zinc-200 dark:border-white/15 px-2.5 py-2 text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
            >
              <ImagePlus className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runGenerate('')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5CE4E] px-3.5 py-2 text-xs font-bold text-[#0A0B0E] hover:brightness-105 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              <span>{busy ? 'Building' : 'Build'}</span>
            </button>
          </div>
        </div>

        {/* Sculta-Pipe Code (Sandbox-style live auto-run; clearing code clears preview) */}
        <div className="flex-1 flex flex-col gap-1.5 min-h-[160px]">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              <Code2 className="h-3 w-3" /> Sculta-Pipe Code
            </span>
            {scultaCode.trim() && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(scultaCode);
                    setCopiedCode(true);
                    window.setTimeout(() => setCopiedCode(false), 1600);
                  } catch {
                    // ignore
                  }
                }}
                className="inline-flex items-center gap-1 text-[10.5px] font-bold text-zinc-500 hover:text-[#F5CE4E]"
              >
                {copiedCode ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
              </button>
            )}
          </div>
          <textarea
            value={scultaCode}
            onChange={(e) => setScultaCode(e.target.value)}
            placeholder="Click Build or select a preset to inspect/edit Sculta-Pipe geometry code..."
            className="flex-1 w-full rounded-xl border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#0B0D13] p-2.5 font-mono text-[11px] text-zinc-800 dark:text-zinc-200 outline-none focus:border-[#F5CE4E] resize-none"
          />
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-[11px] text-red-500">
            {error}
          </div>
        )}
      </div>

      {/* Center Interactive 3D & Blueprint Preview */}
      <div className="flex-1 min-h-[420px] rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#0F1219] flex flex-col overflow-hidden">
        {/* Top Preview Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 bg-[#11131A]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                viewMode === '3d' ? 'bg-[#F5CE4E] text-[#0A0B0E]' : 'text-zinc-400 hover:text-white'
              }`}
            >
              3D Stage Preview
            </button>
            <button
              type="button"
              disabled={!activeItem?.svgUrlPath}
              onClick={() => setViewMode('svg')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-bold transition-colors disabled:opacity-40 ${
                viewMode === 'svg' ? 'bg-[#1d4ed8] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5" /> Blueprint .SVG
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {(['iso', 'front', 'side', 'top', 'bottom'] as const).map((ang) => (
              <button
                key={ang}
                type="button"
                onClick={() => setCamAngle(ang)}
                className={`rounded-lg px-2 py-1 text-[10.5px] font-bold uppercase ${
                  camAngle === ang ? 'bg-white/15 text-[#F5CE4E]' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {ang}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              className={`rounded-lg border px-2 py-1 text-[10.5px] font-bold ${
                showGrid ? 'border-white/20 text-zinc-200' : 'border-white/10 text-zinc-500'
              }`}
            >
              Grid
            </button>
            <select
              aria-label="Material and Texture Finish"
              value={finishMode}
              onChange={(e) => setFinishMode(e.target.value as FinishMode)}
              className="rounded-lg border border-white/15 bg-[#181B24] px-2 py-1 text-[10.5px] font-bold text-zinc-200 outline-none focus:border-[#F5CE4E]"
            >
              <option value="comic">Comic (#1c1917)</option>
              <option value="realistic">Realistic PBR</option>
              <option value="wood">Texture: Wood</option>
              <option value="brick">Texture: Brick</option>
              <option value="cobblestone">Texture: Cobblestone</option>
              <option value="steel">Texture: Brushed Steel</option>
            </select>
            <button
              type="button"
              onClick={() => setShowOutline((v) => !v)}
              className={`rounded-lg border px-2 py-1 text-[10.5px] font-bold ${
                showOutline && finishMode === 'comic'
                  ? 'border-[#F5CE4E]/50 bg-[#F5CE4E]/15 text-[#F5CE4E]'
                  : 'border-white/10 text-zinc-400'
              }`}
            >
              Outline
            </button>
            <span className="rounded-lg bg-white/5 px-2 py-1 font-mono text-[10px] text-zinc-300">
              {zoomPct}%
            </span>
            <button
              type="button"
              onClick={() => setAutoSpin((v) => !v)}
              className={`rounded-lg border px-2 py-1 text-[10.5px] font-bold ${
                autoSpin ? 'border-emerald-400/50 text-emerald-300' : 'border-white/10 text-zinc-400'
              }`}
            >
              <RotateCcw className="h-3 w-3 inline mr-1" />
              Spin
            </button>
          </div>
        </div>

        {/* Preview Canvas / Blueprint */}
        <div className="relative flex-1 min-h-0">
          <div
            ref={mountRef}
            className={`absolute inset-0 cursor-grab active:cursor-grabbing ${viewMode === '3d' ? 'block' : 'hidden'}`}
          />
          {viewMode === 'svg' && activeItem?.svgUrlPath && (
            <div className="absolute inset-0 bg-white flex items-center justify-center p-1">
              <img
                src={`${activeItem.svgUrlPath}?t=${Date.now()}`}
                alt="Sculta Blueprint"
                className="h-full w-full object-contain"
              />
            </div>
          )}
          {!activeItem && viewMode === '3d' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="rounded-2xl border border-white/10 bg-black/55 px-4 py-2.5 text-xs text-zinc-300 backdrop-blur-sm">
                Pick a preset or click <strong>Build</strong> to preview a watertight 3D prop
              </div>
            </div>
          )}
        </div>

        {/* Bottom Status & Export */}
        {activeItem && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#11131A] px-4 py-2 text-xs">
            <div className="flex items-center gap-2 text-emerald-300 font-mono text-[11px]">
              <span>{activeItem.file}</span>
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold">
                {activeItem.watertight ? 'WT=ok' : 'GLB'}
              </span>
              <span className="text-zinc-400">y=0 Grounded • Drag to orbit</span>
            </div>
            <div className="flex items-center gap-2">
              {onSaveToLibrary && (
                <button
                  type="button"
                  disabled={savedToLib}
                  onClick={() => {
                    onSaveToLibrary({
                      id: activeItem.id,
                      keyword: activeItem.keyword || prompt,
                      urlPath: activeItem.urlPath,
                      svgUrlPath: activeItem.svgUrlPath,
                      code: scultaCode || activeItem.code,
                    });
                    setSavedToLib(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-600 disabled:opacity-60"
                >
                  <Check className="h-3 w-3" />
                  {savedToLib ? 'Saved to Library ✓' : 'Save to Library'}
                </button>
              )}
              <a
                href={activeItem.urlPath}
                download
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-bold text-white hover:border-[#F5CE4E]"
              >
                <Download className="h-3 w-3" /> .GLB
              </a>
              {viewMode === 'svg' && activeItem.svgUrlPath && (
                <>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const r = await fetch(activeItem.svgUrlPath!);
                        if (!r.ok) return;
                        const svgTxt = await r.text();
                        const svgBlob = new Blob([svgTxt], { type: 'image/svg+xml;charset=utf-8' });
                        const url = URL.createObjectURL(svgBlob);
                        const img = new Image();
                        await new Promise<void>((resolve, reject) => {
                          img.onload = () => resolve();
                          img.onerror = () => reject(new Error('SVG load failed'));
                          img.src = url;
                        });
                        const w = Math.max(1200, img.naturalWidth || 1600);
                        const h = Math.max(900, img.naturalHeight || 1200);
                        const c = document.createElement('canvas');
                        c.width = w;
                        c.height = h;
                        const ctx = c.getContext('2d');
                        if (ctx) {
                          ctx.fillStyle = '#ffffff';
                          ctx.fillRect(0, 0, w, h);
                          ctx.drawImage(img, 0, 0, w, h);
                          const pngBlob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
                          if (pngBlob && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
                            await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
                            setCopiedSvg(true);
                            window.setTimeout(() => setCopiedSvg(false), 1800);
                          }
                        }
                        URL.revokeObjectURL(url);
                      } catch {
                        // ignore
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-bold text-white hover:border-[#F5CE4E]"
                  >
                    {copiedSvg ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedSvg ? 'Copied Image ✓' : 'Copy Blueprint'}</span>
                  </button>
                  <a
                    href={activeItem.svgUrlPath}
                    download
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-bold text-white hover:border-[#F5CE4E]"
                  >
                    <Download className="h-3 w-3" /> Blueprint .SVG
                  </a>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
