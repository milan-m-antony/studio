/**
 * AssetHoverPreview — floating realtime studio preview shown when hovering over
 * any Library asset row. Uses renderSandboxDummy so every character, animal,
 * weapon, costume, prop, background, or overlay renders zoomed-in and animated.
 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { StudioAsset } from '../procedural/assets/assetRegistry.js';
import { loadAndNormalizeGlb } from '../procedural/engine/modelResolver.js';
import { renderSandboxDummy } from '../procedural/engine/timeline.js';
import { getMoodPreset } from '../procedural/state/moods.js';

interface Props {
  asset: StudioAsset | null;
  anchorRect: DOMRect | null;
  catalogForRender: StudioAsset[];
}

const PREVIEW_W = 360;
const PREVIEW_H = 202;
const CARD_W = 384; // PREVIEW_W + 24px horizontal padding
const CARD_EST_H = 318; // header + canvas + pills + description + actions

const preview3dCache = new Map<string, string>();
let shared3dRenderer: THREE.WebGLRenderer | null = null;

function isThreeAsset(asset: StudioAsset | null): boolean {
  if (!asset) return false;
  return (
    asset.format === 'glb' ||
    asset.assetDimension === '3d' ||
    asset.assetType === 'three3d' ||
    Boolean(asset.modelUrl?.trim()) ||
    Boolean(asset.drawCode3D?.trim()) ||
    Boolean(asset.glbDataUrl?.trim()) ||
    /\bTHREE\./.test(asset.drawCode || '')
  );
}

async function render3dAssetThumbnail(asset: StudioAsset): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const code = (asset.drawCode3D || (/\bTHREE\./.test(asset.drawCode || '') ? asset.drawCode : '') || '').trim();
  const glbSrc = asset.modelUrl || asset.glbDataUrl || '';
  const cacheKey = `${asset.id}:${code.length}:${glbSrc.length}:${glbSrc.slice(-24)}`;
  const cached = preview3dCache.get(cacheKey);
  if (cached) return cached;

  try {
    if (!shared3dRenderer) {
      shared3dRenderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
      });
      shared3dRenderer.setPixelRatio(1);
      shared3dRenderer.setSize(PREVIEW_W * 2, PREVIEW_H * 2, false);
      shared3dRenderer.outputColorSpace = THREE.SRGBColorSpace;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0d121c');
    const camera = new THREE.PerspectiveCamera(40, PREVIEW_W / PREVIEW_H, 0.05, 120);

    const hemi = new THREE.HemisphereLight('#fef9c3', '#1e293b', 1.35);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#fffbeb', 1.9);
    key.position.set(4, 7, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#38bdf8', 0.75);
    rim.position.set(-4, 3, -4);
    scene.add(rim);

    let root: THREE.Object3D | null = null;
    if (asset.format === 'glb' && glbSrc) {
      root = await loadAndNormalizeGlb(glbSrc, { targetHeightM: 1.8, applyOutline: true });
    } else if (code) {
      const cleaned = code.replace(/^\s*import\s+[^;]+;\s*$/gm, '').replace(/^\s*export\s+default\s+/gm, '').trim();
      const declaresRoot = /\b(?:const|let|var)\s+root\b/.test(cleaned);
      const fallbackRoot = new THREE.Group();
      const built = declaresRoot
        ? new Function('THREE', 'ctx', cleaned)(THREE, { t: 0, action: 'Idle' })
        : new Function('THREE', 'root', 'ctx', cleaned)(THREE, fallbackRoot, { t: 0, action: 'Idle' });
      if (built && (built as THREE.Object3D).isObject3D) {
        root = built as THREE.Object3D;
      } else if (fallbackRoot.children.length > 0) {
        root = fallbackRoot;
      }
    } else if (glbSrc) {
      root = await loadAndNormalizeGlb(glbSrc, { targetHeightM: 1.8, applyOutline: true });
    }
    if (!root) return null;

    if (typeof root.userData?.update === 'function') {
      try {
        root.userData.update(0, asset.supportedActions?.[0] || 'Idle');
      } catch {
        // ignore animation hook errors in static thumbnail
      }
    }

    scene.add(root);
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.5);
    const dist = maxDim * 2.15;
    camera.position.set(center.x + dist * 0.72, center.y + dist * 0.45, center.z + dist * 0.78);
    camera.lookAt(center);

    shared3dRenderer.render(scene, camera);
    const dataUrl = shared3dRenderer.domElement.toDataURL('image/png');
    preview3dCache.set(cacheKey, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}

export function AssetHoverPreview({ asset, anchorRect }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);
  const startTsRef = useRef<number | null>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const [visible, setVisible] = useState(false);
  const [generated3dUrl, setGenerated3dUrl] = useState<string | null>(null);
  const is3D = isThreeAsset(asset);

  // Position floating card cleanly beside the hovered row without clipping
  useEffect(() => {
    if (!anchorRect || !asset) {
      setVisible(false);
      return;
    }
    const gap = 12;
    const viewW = window.innerWidth;
    const viewH = window.innerHeight;
    let left = anchorRect.right + gap;
    let top = anchorRect.top + anchorRect.height / 2 - CARD_EST_H / 2;

    if (left + CARD_W + 16 > viewW) {
      left = Math.max(12, anchorRect.left - CARD_W - gap);
    }
    top = Math.max(12, Math.min(top, viewH - CARD_EST_H - 16));
    setPos({ top, left });
    setVisible(true);
  }, [asset, anchorRect]);

  // Generate or read cached 3D snapshot when hovering a 3D asset without saved thumbnail/imageDataUrl
  useEffect(() => {
    let cancelled = false;
    setGenerated3dUrl(null);
    if (!visible || !asset || !is3D || asset.thumbnailUrl || asset.imageDataUrl) return;
    void render3dAssetThumbnail(asset).then((url) => {
      if (!cancelled && url) setGenerated3dUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, asset, is3D]);

  // Run focused studio preview loop via renderSandboxDummy (2D assets only)
  useEffect(() => {
    if (!visible || !asset || is3D) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(PREVIEW_W * dpr);
    canvas.height = Math.round(PREVIEW_H * dpr);

    startTsRef.current = null;
    const kind = asset.builtInKind as string | undefined;
    const isHorse = kind === 'horse';
    const isWeapon =
      kind === 'shotgun' ||
      kind === 'longbow' ||
      asset.gripType === 'two_hand_rifle' ||
      asset.anchor === 'primaryGrip' ||
      asset.anchor === 'supportGrip';
    const mood = (asset.moods?.[0] as string) || 'forest_calm';

    const draw = (ts: number) => {
      if (!startTsRef.current) startTsRef.current = ts;
      const t = (ts - startTsRef.current) / 1000;

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Gentle periodic recoil/draw pulse for weapons
      const cycle = t % 2.2;
      const recoilPulse = isWeapon && cycle > 1.3 && cycle < 1.75 ? Math.sin(((cycle - 1.3) / 0.45) * Math.PI) : 0;

      renderSandboxDummy(ctx, PREVIEW_W, PREVIEW_H, t, {
        mood,
        bgMode: 'studio',
        action: isHorse ? 'trot' : kind === 'dog' ? 'walk' : isWeapon ? 'aim' : 'idle',
        recoilPulse,
        skinId: 'default',
        showAnchors: false,
        showHorseRig: false,
        hideDummy: true,
        hasHat: false,
        hasScarf: false,
        hasBackpack: false,
        previewAsset: asset,
      });

      ctx.restore();
      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafRef.current);
    };
  }, [visible, asset]);

  if (!asset || !visible) return null;

  const mood = (asset.moods?.[0] as string) || 'forest_calm';
  const palette = getMoodPreset(mood);
  const accentColor = palette.lanternGlow || '#f5ce4e';

  return (
    <div
      style={{
        position: 'fixed',
        top: pos.top,
        left: pos.left,
        width: CARD_W,
        zIndex: 9999,
        pointerEvents: 'none',
      }}
      className="rounded-2xl border border-white/15 bg-[#0e121c]/95 p-3 shadow-[0_24px_64px_rgba(0,0,0,0.85)] backdrop-blur-xl"
    >
      {/* Header */}
      <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
        <span className="truncate text-xs font-bold text-zinc-100">
          {asset.name}
        </span>
        <span className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[9.5px] text-zinc-400">
          {asset.category}
        </span>
      </div>

      {/* Studio 16:9 Canvas or Actual 3D Model Snapshot */}
      <div
        style={{
          width: PREVIEW_W,
          height: PREVIEW_H,
          borderRadius: 12,
          overflow: 'hidden',
          border: '1px solid rgba(30,38,56,0.9)',
          background: '#0b0f17',
          position: 'relative',
        }}
      >
        {(is3D && (asset.thumbnailUrl || asset.imageDataUrl || generated3dUrl)) ? (
          <>
            <img
              src={asset.thumbnailUrl || asset.imageDataUrl || generated3dUrl || ''}
              alt={asset.name}
              style={{ display: 'block', width: PREVIEW_W, height: PREVIEW_H, objectFit: 'contain', background: '#0d121c' }}
            />
            <span className="absolute top-2 right-2 rounded-full bg-emerald-500/90 px-2 py-0.5 text-[9px] font-extrabold text-white">
              {asset.format === 'glb' || asset.modelUrl || asset.glbDataUrl ? '3D GLB' : '3D MESH'}
            </span>
          </>
        ) : (
          <canvas
            ref={canvasRef}
            style={{ display: 'block', width: PREVIEW_W, height: PREVIEW_H }}
          />
        )}
      </div>

      {/* Metadata pills */}
      <div className="mt-2 flex flex-wrap items-center gap-1 px-0.5">
        <span
          style={{ color: accentColor, borderColor: `${accentColor}40` }}
          className="rounded-full border bg-black/60 px-2 py-0.5 font-mono text-[9.5px] font-bold"
        >
          {asset.anchor}
        </span>
        <span className="rounded-full border border-white/10 bg-black/60 px-2 py-0.5 font-mono text-[9.5px] text-zinc-300">
          {asset.gripType}
        </span>
        {(asset.tags || []).slice(0, 3).map((t) => (
          <span
            key={t}
            className="rounded-full border border-white/10 bg-black/60 px-1.5 py-0.5 text-[9.5px] text-zinc-400"
          >
            #{t}
          </span>
        ))}
      </div>

      {/* Description */}
      {asset.description && (
        <p className="mt-1.5 px-0.5 text-[10.5px] leading-snug text-zinc-400 line-clamp-2">
          {asset.description}
        </p>
      )}

      {/* Supported Actions */}
      {asset.supportedActions && asset.supportedActions.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1 px-0.5">
          {asset.supportedActions.map((a) => (
            <span
              key={a}
              className="rounded bg-zinc-800/90 px-1.5 py-0.5 text-[9.5px] text-zinc-200"
            >
              {a}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
