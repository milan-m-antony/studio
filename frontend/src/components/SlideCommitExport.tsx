import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronsRight,
  Download,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react';
import type { ProceduralSfxEngine } from '../procedural/engine/sfx.js';
import type { ExportProgress, ExportQaReport } from '../procedural/export/mp4Exporter.js';
import { WarmTooltip } from './WarmTooltip';

export interface CompletedMp4Result {
  url: string;
  filename: string;
  hasAudio: boolean;
  sizeBytes: number;
  width: number;
  height: number;
  orientation?: '9:16' | '16:9';
  qaReport?: ExportQaReport;
}

interface Props {
  isExporting: boolean;
  progress: ExportProgress | null;
  exportedFile: CompletedMp4Result | null;
  disabledReason?: string;
  errorMessage?: string;
  sfxEngine?: ProceduralSfxEngine | null;
  onCommitExport: () => void;
  onExportRenderPackage?: () => Promise<{ ok: boolean; path?: string; error?: string }>;
  onExportOrientation?: (orientation: '9:16' | '16:9') => void;
  onCancelExport: () => void;
  onResetDone: () => void;
}

const KNOB_SIZE = 36;
const TRACK_PAD = 4;
const COMMIT_RATIO = 0.76;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * React Bits Slide Commit control tailored for Studio's MP4 pipeline:
 * 1. Idle: Slide handle right to commit render
 * 2. Exporting: Morphs into live progress pill with spinning ring, % & cancel button
 * 3. Done: Unfurls into completion badge + explicit Download .MP4 action + reset
 */
export function SlideCommitExport({
  isExporting,
  progress,
  exportedFile,
  disabledReason = '',
  errorMessage = '',
  sfxEngine = null,
  onCommitExport,
  onExportRenderPackage,
  onExportOrientation,
  onCancelExport,
  onResetDone,
}: Props) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dragRatio, setDragRatio] = useState(0);
  const [maxTravel, setMaxTravel] = useState(210);
  const [downloadOri, setDownloadOri] = useState<'9:16' | '16:9'>('9:16');
  const [pkgBusy, setPkgBusy] = useState(false);
  const [pkgResult, setPkgResult] = useState<{ ok: boolean; path?: string; error?: string } | null>(null);

  const startXRef = useRef(0);
  const startOffsetRef = useRef(0);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      setMaxTravel(Math.max(80, w - KNOB_SIZE - TRACK_PAD * 2));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isExporting, exportedFile]);

  useEffect(() => {
    if (exportedFile) {
      setDownloadOri(
        exportedFile.orientation || (exportedFile.width >= exportedFile.height ? '16:9' : '9:16')
      );
    } else if (!isExporting) {
      setDragRatio(0);
      setDragging(false);
    }
  }, [isExporting, exportedFile]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabledReason || isExporting || exportedFile) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const el = trackRef.current;
    if (el) {
      const w = el.getBoundingClientRect().width;
      setMaxTravel(Math.max(80, w - KNOB_SIZE - TRACK_PAD * 2));
    }
    setDragging(true);
    startXRef.current = e.clientX;
    startOffsetRef.current = dragRatio * maxTravel;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const delta = e.clientX - startXRef.current;
    const nextPx = Math.max(0, Math.min(maxTravel, startOffsetRef.current + delta));
    const ratio = maxTravel > 0 ? nextPx / maxTravel : 0;
    setDragRatio(ratio);
  };

  const finishDrag = () => {
    if (!dragging) return;
    setDragging(false);
    if (dragRatio >= COMMIT_RATIO) {
      setDragRatio(1);
      sfxEngine?.playWheelToggle(true);
      onCommitExport();
    } else {
      setDragRatio(0);
    }
  };

  // STATE 1: EXPORTING PROGRESSION
  if (isExporting) {
    const pct = Math.max(0, Math.min(100, progress?.pct ?? 0));
    const circumference = 2 * Math.PI * 13;
    const strokeDashoffset = circumference * (1 - pct / 100);

    return (
      <div className="space-y-1.5">
        <motion.div
          layout
          initial={{ opacity: 0.9, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative flex h-11 w-full items-center gap-2.5 overflow-hidden rounded-full border border-[#F5CE4E]/45 bg-[#10131C] p-1 shadow-[0_6px_24px_rgba(245,206,78,0.12)]"
        >
          {/* Live Horizontal Progress Fill */}
          <div
            className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-[#3847ff]/35 via-amber-500/25 to-[#F5CE4E]/35 transition-[width] duration-100"
            style={{ width: `${pct}%` }}
          />

          {/* Spinning WebCodecs Knob */}
          <div className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#191E2D] text-[#F5CE4E] shadow-inner">
            <svg viewBox="0 0 36 36" className="h-9 w-9 -rotate-90">
              <circle
                cx="18"
                cy="18"
                r="13"
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="2.5"
              />
              <circle
                cx="18"
                cy="18"
                r="13"
                fill="none"
                stroke="#F5CE4E"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset] duration-100"
              />
            </svg>
            <Loader2 className="absolute h-3.5 w-3.5 animate-spin text-[#F5CE4E]" />
          </div>

          {/* Progression Status Text */}
          <div className="relative z-10 flex-1 min-w-0 leading-tight">
            <div className="truncate text-[11px] font-bold text-zinc-100">
              {progress?.stage || 'Encoding .MP4...'}
            </div>
            <div className="font-mono text-[9.5px] text-zinc-400">
              {pct}% &bull; Frame {progress?.frame ?? 0}/{progress?.totalFrames ?? 360}
            </div>
          </div>

          {/* Cancel Button */}
          <WarmTooltip content="Cancel MP4 export" side="top">
            <button
              type="button"
              onClick={onCancelExport}
              className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-red-400/35 bg-red-500/15 text-red-300 hover:bg-red-500/30 transition-colors"
              aria-label="Cancel MP4 export"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </WarmTooltip>
        </motion.div>
      </div>
    );
  }

  // STATE 2: COMPLETED DONE PILL + PORTRAIT/LANDSCAPE DOWNLOAD CHOICE
  if (exportedFile) {
    const sizeText = formatBytes(exportedFile.sizeBytes);
    const renderedOri: '9:16' | '16:9' =
      exportedFile.orientation || (exportedFile.width >= exportedFile.height ? '16:9' : '9:16');
    const needsReRender = downloadOri !== renderedOri;

    return (
      <div className="space-y-2">
        {/* Ask Portrait or Landscape for Download */}
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] px-2.5 py-1">
          <span className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400">
            Download As
          </span>
          <div className="inline-flex items-center rounded-full border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0B0D14] p-0.5 text-[10px] font-bold">
            {(['9:16', '16:9'] as const).map((ori) => (
              <button
                key={ori}
                type="button"
                onClick={() => setDownloadOri(ori)}
                className={`rounded-full px-2 py-0.5 transition-colors ${
                  downloadOri === ori
                    ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                {ori === '9:16' ? 'Portrait 9:16' : 'Landscape 16:9'}
              </button>
            ))}
          </div>
        </div>

        <motion.div
          layout
          initial={{ scale: 0.96, opacity: 0.85 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
          className="flex h-11 w-full items-center justify-between gap-2 rounded-full border border-emerald-400/45 bg-emerald-500/12 dark:bg-[#101C18] p-1 shadow-[0_6px_24px_rgba(16,185,129,0.16)]"
        >
          <div className="flex items-center gap-2 min-w-0 pl-0.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm">
              <Check className="h-4 w-4 stroke-[3]" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                MP4 Complete
              </div>
              <div className="truncate font-mono text-[9.5px] text-zinc-600 dark:text-zinc-400">
                {exportedFile.width}&times;{exportedFile.height}
                {sizeText ? ` · ${sizeText}` : ''}
                {exportedFile.hasAudio ? ' · TTS' : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {needsReRender && onExportOrientation ? (
              <WarmTooltip content={`Render & download .MP4 in ${downloadOri}`} side="top">
                <button
                  type="button"
                  onClick={() => onExportOrientation(downloadOri)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] px-3 text-[11px] font-bold text-white dark:text-[#0A0B0E] hover:opacity-90 shadow-sm"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Render {downloadOri}</span>
                </button>
              </WarmTooltip>
            ) : (
              <WarmTooltip content={`Save ${exportedFile.filename} to disk`} side="top">
                <a
                  href={exportedFile.url}
                  download={exportedFile.filename}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] px-3 text-[11px] font-bold text-white dark:text-[#0A0B0E] hover:opacity-90 shadow-sm"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </a>
              </WarmTooltip>
            )}

            <WarmTooltip content="Slide again for a new export" side="top">
              <button
                type="button"
                onClick={onResetDone}
                aria-label="Export again"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-zinc-300/70 dark:border-white/15 bg-white/80 dark:bg-white/5 text-zinc-700 dark:text-zinc-300 hover:border-[#F5CE4E] hover:text-[#F5CE4E] transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </WarmTooltip>
          </div>
        </motion.div>

        {exportedFile.qaReport && (
          <div
            className={`rounded-xl border px-2.5 py-1.5 text-[10px] font-mono ${
              exportedFile.qaReport.passed
                ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-amber-400/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
            }`}
          >
            <div className="font-bold">
              QA {exportedFile.qaReport.passed ? 'OK' : 'Warnings'}
              {exportedFile.qaReport.peakDbfs !== null
                ? ` · Peak ${exportedFile.qaReport.peakDbfs} dBFS · RMS ${exportedFile.qaReport.rmsDbfs} dBFS`
                : ''}
            </div>
            {exportedFile.qaReport.warnings.length > 0 && (
              <div className="mt-0.5 text-[9.5px] leading-snug">
                {exportedFile.qaReport.warnings.join(' | ')}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // STATE 3: IDLE SLIDE-TO-COMMIT TRACK
  const knobOffsetPx = dragRatio * maxTravel;
  const labelOpacity = Math.max(0, 1 - dragRatio * 1.9);
  const trailWidth = knobOffsetPx + KNOB_SIZE + TRACK_PAD;

  return (
    <div className="space-y-1.5">
      {disabledReason && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300/60 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-500/10 p-2 text-[10.5px] text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span>{disabledReason}</span>
        </div>
      )}

      {errorMessage && (
        <div className="rounded-xl border border-red-300 dark:border-red-500/35 bg-red-50 dark:bg-red-500/10 px-2.5 py-1.5 text-[10.5px] font-medium text-red-700 dark:text-red-300">
          {errorMessage}
        </div>
      )}

      <WarmTooltip
        content={
          disabledReason
            ? disabledReason
            : 'Drag the handle all the way right (or press Enter) to encode MP4'
        }
        side="top"
        className="block w-full"
      >
        <div
          ref={trackRef}
          className={`relative flex h-11 w-full select-none items-center overflow-hidden rounded-full border p-1 transition-colors ${
            disabledReason
              ? 'border-zinc-300 dark:border-white/10 bg-zinc-200/70 dark:bg-[#11131A]/70 opacity-60 cursor-not-allowed'
              : 'border-zinc-300/80 dark:border-white/15 bg-[#12151F] shadow-inner'
          }`}
        >
          {/* Animated Commit Glow Fill */}
          <div
            className={`pointer-events-none absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#3847ff]/45 via-amber-500/40 to-[#F5CE4E]/75 ${
              dragging ? 'transition-none' : 'transition-[width] duration-200 ease-out'
            }`}
            style={{ width: dragRatio > 0.02 ? `${trailWidth}px` : '0px' }}
          />

          {/* Track Hint Text */}
          <div
            style={{ opacity: labelOpacity }}
            className="pointer-events-none flex w-full items-center justify-center gap-1.5 pl-8 pr-3 text-xs font-bold tracking-tight text-zinc-200"
          >
            <span>{dragRatio >= COMMIT_RATIO ? 'Release to Export' : 'Slide to export .MP4'}</span>
            <ChevronsRight className="h-3.5 w-3.5 text-[#F5CE4E] animate-pulse" />
          </div>

          {/* Draggable / Keyboard Accessible Handle */}
          <div
            role="slider"
            tabIndex={disabledReason ? -1 : 0}
            aria-label="Slide to export MP4"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(dragRatio * 100)}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onKeyDown={(e) => {
              if (disabledReason) return;
              if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
                e.preventDefault();
                setDragRatio(1);
                sfxEngine?.playWheelToggle(true);
                onCommitExport();
              }
            }}
            style={{
              transform: `translateX(${knobOffsetPx}px)`,
              touchAction: 'none',
            }}
            className={`absolute left-1 z-10 flex h-9 w-9 items-center justify-center rounded-full shadow-md ${
              dragging
                ? 'cursor-grabbing scale-95 bg-[#F5CE4E] text-[#0A0B0E] transition-none'
                : 'cursor-grab bg-[#F5CE4E] text-[#0A0B0E] hover:brightness-105 transition-transform duration-200 ease-out'
            }`}
          >
            <ArrowRight className="h-4 w-4 stroke-[2.5]" />
          </div>
        </div>
      </WarmTooltip>

      {onExportRenderPackage && (
        <div className="space-y-1">
          <button
            type="button"
            disabled={pkgBusy}
            onClick={async () => {
              setPkgBusy(true);
              setPkgResult(null);
              try {
                const res = await onExportRenderPackage();
                setPkgResult(res);
              } finally {
                setPkgBusy(false);
              }
            }}
            className="w-full rounded-xl border border-indigo-400/40 bg-indigo-500/10 hover:bg-indigo-500/20 px-3 py-1.5 text-[11px] font-bold text-indigo-200 transition-colors disabled:opacity-50"
          >
            {pkgBusy ? 'Validating & Saving Package...' : 'Export for Render Engine'}
          </button>
          {pkgResult && !pkgResult.ok && pkgResult.error && (
            <div className="rounded-lg border border-red-400/40 bg-red-500/10 px-2.5 py-1.5 text-[10.5px] text-red-300">
              {pkgResult.error}
            </div>
          )}
          {pkgResult && pkgResult.ok && (
            <div className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-1 text-[10.5px] text-emerald-300">
              Saved render package: {pkgResult.path}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
