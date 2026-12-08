/**
 * RefineFramePreview — pure visual dot-matrix canvas overlay.
 *
 * Matches the reference HTML spec exactly:
 *  • 76×42 widescreen dot grid with spring-inertia energy model
 *  • Motion field: flow1 + flow2 + ripple, scanwave gaussian, twinkle
 *  • Gold (#F5C542) + indigo/blue RGB via energy curve
 *  • globalCompositeOperation = 'lighter' bloom
 *  • Top shimmer-text crossfade + right-side meta/timer
 *  • Bottom-left progress pill with pulsing dot
 *  • Two drifting ambient radial glows
 *  • 45px grid lines subtle overlay
 *
 * NO chat controls, NO stage pills, NO input boxes inside this component.
 * Those live in ProceduralStage above the viewport.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Square, X } from 'lucide-react';
import { WarmTooltip } from './WarmTooltip';

export type RefineStage =
  | 'idle'
  | 'thinking'
  | 'dot_matrix'
  | 'coarse_blur'
  | 'detail_refine'
  | 'complete';

export const REFINE_STAGE_ORDER: RefineStage[] = [
  'thinking',
  'dot_matrix',
  'coarse_blur',
  'detail_refine',
  'complete',
];

export interface RefineRealtimeState {
  active: boolean;
  stage: RefineStage;
  headline: string;
  subtext: string;
  progressPct?: number;
  canStop?: boolean;
}

interface Props {
  width: number;
  height: number;
  orientation: '9:16' | '16:9';
  isBlankStage: boolean;
  realtime: RefineRealtimeState;
  backdropImageUrl?: string;
  referenceImageUrl?: string;
  /** unused — kept for API compat with ProceduralStage */
  hasOpenAiKey: boolean;
  openAiModel?: 'gpt-image-1' | 'dall-e-3';
  generatingImage: boolean;
  onStopRealtime?: () => void;
  onReplayStages?: () => void;
  onAttachReference?: (dataUrl: string) => void;
  onGenerateImage?: (prompt: string) => void;
  onApplyBackdrop?: (dataUrl: string) => void;
  onCloseOverlay?: () => void;
  overlayMode?: boolean;
}

// ─── Stage config ────────────────────────────────────────────────────────────
const STAGE_META: Record<
  RefineStage,
  { label: string; dotOpacity: number; blurPx: number; mediaOpacity: number; mediaScale: number; baseEnergy: number }
> = {
  idle:          { label: 'Idle',          dotOpacity: 0.82, blurPx: 0,  mediaOpacity: 0.92, mediaScale: 1,     baseEnergy: 0.28 },
  thinking:      { label: 'Thinking',      dotOpacity: 0.90, blurPx: 22, mediaOpacity: 0.10, mediaScale: 1.045, baseEnergy: 0.42 },
  dot_matrix:    { label: 'Synthesizing',  dotOpacity: 1.00, blurPx: 16, mediaOpacity: 0.22, mediaScale: 1.03,  baseEnergy: 0.65 },
  coarse_blur:   { label: 'Coarse Pass',   dotOpacity: 0.55, blurPx: 10, mediaOpacity: 0.68, mediaScale: 1.015, baseEnergy: 0.35 },
  detail_refine: { label: 'Refining',      dotOpacity: 0.18, blurPx: 3,  mediaOpacity: 0.92, mediaScale: 1.004, baseEnergy: 0.12 },
  complete:      { label: 'Refined',       dotOpacity: 0,    blurPx: 0,  mediaOpacity: 1,    mediaScale: 1,     baseEnergy: 0 },
};

const STAGE_LABELS: Record<RefineStage, string> = {
  idle:          'Awaiting scene input...',
  thinking:      'Planning scene motion...',
  dot_matrix:    'Synthesizing keyframes...',
  coarse_blur:   'Interpolating temporal frames...',
  detail_refine: 'Refining lighting & details...',
  complete:      'Render complete.',
};

// ─── Dot-matrix constants ────────────────────────────────────────────────────
const DT_ATTACK = 10.0;
const DT_DECAY  = 3.2;

interface DotCell {
  bx: number; by: number;
  nx: number; ny: number;
  dist: number; phase: number; freq: number;
  energy: number;
}

function motionField(nx: number, ny: number, t: number): number {
  const flow1  = Math.sin(nx * 3.8 + t * 0.85) * Math.cos(ny * 2.9 - t * 0.62);
  const flow2  = Math.sin(nx * 1.9 - ny * 2.3 + t * 1.1) * 0.7;
  const ripple = Math.sin(Math.sqrt((nx - 0.5) ** 2 + (ny - 0.5) ** 2) * 7.0 - t * 1.4) * 0.45;
  return (flow1 + flow2 + ripple + 2.15) / 4.3;
}

// ─── Component ───────────────────────────────────────────────────────────────
export const RefineFramePreview: React.FC<Props> = ({
  width,
  height,
  orientation,
  isBlankStage,
  realtime,
  backdropImageUrl,
  referenceImageUrl,
  generatingImage,
  onStopRealtime,
  onCloseOverlay,
  overlayMode = false,
}) => {
  const dotCanvasRef  = useRef<HTMLCanvasElement | null>(null);
  const dotsRef       = useRef<DotCell[]>([]);
  const gridMetaRef   = useRef<{ w: number; h: number; spacing: number }>({ w: 0, h: 0, spacing: 9 });
  const rafStartRef   = useRef<number>(0);
  const rafIdRef      = useRef<number>(0);

  const [visibleLabel, setVisibleLabel] = useState('');
  const [labelFading, setLabelFading]   = useState(false);
  const labelTargetRef = useRef('');

  const effectiveStage: RefineStage = realtime.active
    ? realtime.stage
    : (backdropImageUrl ? 'complete' : 'idle');

  const stageCfg      = STAGE_META[effectiveStage] ?? STAGE_META.idle;
  const activeVisualUrl = backdropImageUrl || referenceImageUrl || '';
  const isBusy        = realtime.active || generatingImage;
  const pct           = typeof realtime.progressPct === 'number' ? Math.round(realtime.progressPct) : null;

  const showDotMatrix =
    stageCfg.dotOpacity > 0.01 &&
    effectiveStage !== 'complete';

  // ── Shimmer-text crossfade when stage changes ──
  useEffect(() => {
    const next = STAGE_LABELS[effectiveStage] ?? '';
    if (next === labelTargetRef.current) return;
    setLabelFading(true);
    const t1 = setTimeout(() => {
      labelTargetRef.current = next;
      setVisibleLabel(next);
      setLabelFading(false);
    }, 180);
    return () => clearTimeout(t1);
  }, [effectiveStage]);

  useEffect(() => {
    const lbl = STAGE_LABELS[effectiveStage] ?? '';
    labelTargetRef.current = lbl;
    setVisibleLabel(lbl);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Live elapsed timer ──
  const [elapsedSec, setElapsedSec] = useState(0);
  const timerOriginRef = useRef<number>(Date.now());
  useEffect(() => {
    if (!isBusy) { setElapsedSec(0); timerOriginRef.current = Date.now(); return; }
    timerOriginRef.current = Date.now();
    const iv = setInterval(() => setElapsedSec(Math.floor((Date.now() - timerOriginRef.current) / 1000)), 500);
    return () => clearInterval(iv);
  }, [isBusy]);
  const timerMM = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const timerSS = String(elapsedSec % 60).padStart(2, '0');

  // ── Init uniform square-lattice dot grid (works identically in 16:9 & 9:16) ──
  const initDots = useCallback((W: number, H: number) => {
    const spacing = Math.max(8, Math.min(11, Math.round(Math.max(W, H) / 62)));
    const cols = Math.max(12, Math.floor((W - spacing * 1.4) / spacing) + 1);
    const rows = Math.max(12, Math.floor((H - spacing * 1.4) / spacing) + 1);
    const startX = (W - (cols - 1) * spacing) * 0.5;
    const startY = (H - (rows - 1) * spacing) * 0.5;

    const cells: DotCell[] = [];
    for (let r = 0; r < rows; r++) {
      const by = startY + r * spacing;
      const ny = by / H;
      for (let c = 0; c < cols; c++) {
        const bx = startX + c * spacing;
        const nx = bx / W;
        const dist = Math.hypot(nx - 0.5, ny - 0.5);
        const phase = Math.sin(c * 1.3 + r * 0.9) * Math.PI;
        const freq  = 1.4 + ((c * 0.4 + r * 0.3) % 1.8);
        cells.push({
          bx,
          by,
          nx,
          ny,
          dist,
          phase,
          freq,
          energy: stageCfg.baseEnergy * (0.5 + Math.random() * 0.5),
        });
      }
    }
    dotsRef.current = cells;
    gridMetaRef.current = { w: W, h: H, spacing };
  }, [stageCfg.baseEnergy]);

  // ── Reference dot-matrix RAF loop ──
  useEffect(() => {
    const canvas = dotCanvasRef.current;
    if (!canvas || !showDotMatrix) return;

    const W0 = Math.max(120, Math.round(width));
    const H0 = Math.max(120, Math.round(height));
    initDots(W0, H0);

    rafStartRef.current = performance.now();

    const render = (nowMs: number) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = Math.max(120, Math.round(width));
      const H = Math.max(120, Math.round(height));
      const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
      const targetCW = Math.round(W * dpr);
      const targetCH = Math.round(H * dpr);

      if (canvas.width !== targetCW || canvas.height !== targetCH) {
        canvas.width = targetCW;
        canvas.height = targetCH;
      }
      if (gridMetaRef.current.w !== W || gridMetaRef.current.h !== H) {
        initDots(W, H);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const t  = (nowMs - rafStartRef.current) * 0.001;
      const dt = 1 / 60;
      const dots = dotsRef.current;
      const base = stageCfg.baseEnergy;
      const spacing = gridMetaRef.current.spacing;

      // 1 — Clean dark navy background (no grid lines)
      ctx.fillStyle = '#0b0f17';
      ctx.fillRect(0, 0, W, H);

      // 2 — Two drifting ambient radial glows
      const goldX = W * 0.5 + Math.sin(t * 0.42) * Math.min(230, W * 0.36);
      const goldY = H * 0.45 + Math.cos(t * 0.31) * Math.min(60, H * 0.15);
      const goldG = ctx.createRadialGradient(goldX, goldY, 0, goldX, goldY, Math.min(W, H) * 0.55);
      goldG.addColorStop(0, 'rgba(245,197,66,0.14)');
      goldG.addColorStop(1, 'rgba(245,197,66,0)');
      ctx.fillStyle = goldG;
      ctx.fillRect(0, 0, W, H);

      const blueX = W * 0.5 - Math.cos(t * 0.32) * Math.min(240, W * 0.38);
      const blueY = H * 0.55 - Math.sin(t * 0.27) * Math.min(55, H * 0.14);
      const blueG = ctx.createRadialGradient(blueX, blueY, 0, blueX, blueY, Math.min(W, H) * 0.5);
      blueG.addColorStop(0, 'rgba(80,130,245,0.12)');
      blueG.addColorStop(1, 'rgba(80,130,245,0)');
      ctx.fillStyle = blueG;
      ctx.fillRect(0, 0, W, H);

      // 3 — Scanwave
      const scanX = Math.sin(t * 0.85) * 0.92;

      // 4 — Dots with 'lighter' blend
      ctx.globalCompositeOperation = 'lighter';

      const dotAlphaBase = stageCfg.dotOpacity;
      const goldBias =
        effectiveStage === 'thinking'   ? 0.55 :
        effectiveStage === 'dot_matrix' ? 0.0  : 0.22;

      for (let i = 0; i < dots.length; i++) {
        const d  = dots[i];
        const nx = d.nx;
        const ny = d.ny;

        const vignette = Math.max(0, 1 - d.dist * 1.65);
        const field    = motionField(nx, ny, t) * vignette;
        const scanDelta = scanX - (nx * 2 - 1);
        const scanGauss = Math.exp(-scanDelta * scanDelta * 3.5);
        const scanWave  = scanGauss * 0.6;
        const twinkle   = (Math.sin(d.phase + t * d.freq * 2.2) * 0.5 + 0.5) * 0.18;

        // Target = motion field contribution + base ambient energy floor
        const targetEnergy = Math.min(1, (field * 0.65 + scanWave * 0.5 + twinkle + base) * vignette);

        const lerpRate = targetEnergy > d.energy ? DT_ATTACK : DT_DECAY;
        d.energy = d.energy + (targetEnergy - d.energy) * Math.min(1, lerpRate * dt);
        const e = d.energy;
        if (e < 0.015) continue;

        const jitter = e * 1.2;
        const px = d.bx + Math.sin(t * 2.1 + d.phase) * jitter;
        const py = d.by + Math.cos(t * 1.7 + d.phase * 1.3) * jitter;

        const baseR  = spacing * 0.19;
        const radius = Math.max(0.65, baseR * (0.55 + e * 0.95));

        const rr = Math.round(52  + Math.pow(e, 1.15) * (203 + goldBias * 52));
        const gg = Math.round(70  + Math.pow(e, 1.2)  * (155 - goldBias * 60));
        const bb = Math.round(108 + Math.pow(e, 2.2)  * (110 - goldBias * 95));
        const alpha = Math.min(0.92, (0.16 + e * 0.78) * dotAlphaBase);

        // Gold halo for energetic dots
        if (e > 0.54) {
          const haloA = (e - 0.54) * 0.28;
          ctx.fillStyle = `rgba(245,197,66,${haloA.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, radius * 2.4, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = `rgba(${rr},${gg},${bb},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = 'source-over';
      rafIdRef.current = requestAnimationFrame(render);
    };

    rafIdRef.current = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafIdRef.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, showDotMatrix, effectiveStage, stageCfg.dotOpacity, stageCfg.baseEnergy]);

  // ── Early-exit: nothing to show ──
  const hideCompletely =
    !isBlankStage && !isBusy && !overlayMode && effectiveStage === 'complete';
  if (hideCompletely) return null;

  return (
    <>
      <style>{`
        @keyframes rfShimmer {
          0%   { background-position: 100% 0 }
          100% { background-position: -100% 0 }
        }
        @keyframes rfPulse {
          0%, 100% { opacity: 0.4; transform: scale(0.85); }
          50%       { opacity: 1;   transform: scale(1.15); }
        }
      `}</style>

      <div
        className={`absolute inset-0 z-20 flex flex-col overflow-hidden rounded-[inherit] transition-opacity duration-300 ${
          !isBlankStage && !isBusy && !overlayMode
            ? 'pointer-events-none opacity-0'
            : 'pointer-events-auto'
        }`}
      >
        {/* ── Dark navy base + dot-matrix canvas ── */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
          {/* Blurred media image (backdrop / reference) */}
          {activeVisualUrl && (
            <img
              src={activeVisualUrl}
              alt=""
              style={{
                filter:    stageCfg.blurPx > 0 ? `blur(${stageCfg.blurPx}px)` : 'none',
                opacity:   stageCfg.mediaOpacity,
                transform: `scale(${stageCfg.mediaScale})`,
              }}
              className="h-full w-full object-cover transition-[filter,opacity,transform] duration-500 ease-out"
            />
          )}

          {/* Reference dot-matrix canvas */}
          {showDotMatrix && (
            <canvas
              ref={dotCanvasRef}
              className="absolute inset-0 h-full w-full"
            />
          )}

          {/* Detail refine sweep */}
          {effectiveStage === 'detail_refine' && (
            <div className="absolute inset-0 animate-pulse bg-gradient-to-b from-sky-400/8 via-transparent to-black/30" />
          )}
        </div>

        {/* ── Top status strip (shimmer label + meta + buttons) ── */}
        <div className="relative z-10 flex items-start justify-between gap-2 bg-gradient-to-b from-black/80 via-black/40 to-transparent px-3.5 pt-3 pb-6">
          {/* Left: shimmer crossfade label */}
          <div className="min-w-0 flex-1">
            <span
              className="block text-[12px] font-medium leading-tight tracking-[-0.01em]"
              style={{
                background: 'linear-gradient(90deg,#64748b 0%,#f8fafc 48%,#64748b 100%)',
                backgroundSize: '200% 100%',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                animation: 'rfShimmer 2.8s infinite linear',
                opacity:   labelFading ? 0 : 1,
                transform: labelFading ? 'translateY(-2px)' : 'translateY(0)',
                transition: 'opacity 0.18s cubic-bezier(0.22,1,0.36,1), transform 0.18s cubic-bezier(0.22,1,0.36,1)',
              }}
            >
              {visibleLabel}
            </span>
            {realtime.active && realtime.subtext && (
              <span className="mt-0.5 block truncate text-[11px] text-white/70">
                {realtime.subtext}
              </span>
            )}
          </div>

          {/* Right: meta + action buttons */}
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <span className="font-mono text-[10px] tabular-nums text-zinc-500">
              {orientation} · {timerMM}:{timerSS}
            </span>
            <div className="flex items-center gap-1.5">
              {overlayMode && onCloseOverlay && !isBusy && (
                <WarmTooltip content="Return to live stage" side="left">
                  <button
                    type="button"
                    onClick={onCloseOverlay}
                    aria-label="Close"
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-black/50 text-zinc-300 hover:border-white/40 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </WarmTooltip>
              )}
            </div>
          </div>
        </div>

        {/* ── Bottom-left progress pill ── */}
        {pct !== null && showDotMatrix && (
          <div
            className="pointer-events-none absolute z-10 inline-flex items-center gap-2 font-mono text-[12px] font-semibold tabular-nums"
            style={{
              bottom: 14, left: 14,
              padding: '5px 11px',
              borderRadius: 999,
              background: 'rgba(11,15,23,0.76)',
              backdropFilter: 'blur(8px)',
              border: '1px solid rgba(30,38,56,0.9)',
              color: '#f5c542',
            }}
          >
            <span
              style={{
                display: 'inline-block',
                width: 6, height: 6, borderRadius: '50%',
                background: '#f5c542',
                boxShadow: '0 0 8px rgba(245,197,66,0.85)',
                animation: 'rfPulse 1.2s infinite ease-in-out',
                flexShrink: 0,
              }}
            />
            {pct}%
          </div>
        )}

        {/* ── Stop button (bottom-right, only while busy) ── */}
        {isBusy && (realtime.canStop || onStopRealtime) && (
          <div className="absolute bottom-3 right-3 z-10">
            <WarmTooltip content="Stop generation" side="left">
              <button
                type="button"
                onClick={onStopRealtime}
                aria-label="Stop"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/15 text-white shadow-lg backdrop-blur-md hover:bg-white/25"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            </WarmTooltip>
          </div>
        )}
      </div>
    </>
  );
};
