/**
 * AssetHoverPreview — floating realtime studio preview shown when hovering over
 * any Library asset row. Uses renderSandboxDummy so every character, animal,
 * weapon, costume, prop, background, or overlay renders zoomed-in and animated.
 */
import { useEffect, useRef, useState } from 'react';
import type { StudioAsset } from '../procedural/assets/assetRegistry.js';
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

export function AssetHoverPreview({ asset, anchorRect }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);
  const startTsRef = useRef<number | null>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const [visible, setVisible] = useState(false);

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

  // Run focused studio preview loop via renderSandboxDummy
  useEffect(() => {
    if (!visible || !asset) return;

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

      {/* Studio 16:9 Canvas */}
      <div
        style={{
          width: PREVIEW_W,
          height: PREVIEW_H,
          borderRadius: 12,
          overflow: 'hidden',
          border: '1px solid rgba(30,38,56,0.9)',
          background: '#0b0f17',
        }}
      >
        <canvas
          ref={canvasRef}
          style={{ display: 'block', width: PREVIEW_W, height: PREVIEW_H }}
        />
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
