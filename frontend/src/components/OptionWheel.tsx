import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Volume2, Wrench } from 'lucide-react';
import type { StudioAsset } from '../procedural/assets/assetRegistry.js';
import type { ProceduralSfxEngine } from '../procedural/engine/sfx.js';
import { WarmTooltip } from './WarmTooltip';

interface Props {
  assets: StudioAsset[];
  enabledIds: string[];
  disabled?: boolean;
  sfxEngine: ProceduralSfxEngine | null;
  onToggleAsset: (assetId: string) => void;
  onOpenSandboxAsset?: (asset: StudioAsset) => void;
  drumHeightPx?: number;
  showActiveChips?: boolean;
}

const ITEM_HEIGHT = 34;

export function OptionWheel({
  assets,
  enabledIds,
  disabled = false,
  sfxEngine,
  onToggleAsset,
  onOpenSandboxAsset,
  drumHeightPx = 212,
  showActiveChips = true,
}: Props) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStartYRef = useRef<number | null>(null);
  const dragAccumRef = useRef(0);
  const wheelAccumRef = useRef(0);

  const enabledSet = new Set(enabledIds);

  // Reset to first item if category changes and index overflows
  useEffect(() => {
    if (assets.length === 0) {
      setSelectedIndex(0);
      return;
    }
    if (selectedIndex >= assets.length) {
      setSelectedIndex(0);
    }
  }, [assets, selectedIndex]);

  const stepIndex = (delta: number) => {
    if (assets.length <= 1 || disabled) return;
    setSelectedIndex((prev) => {
      const next = (prev + delta + assets.length) % assets.length;
      if (next !== prev) {
        sfxEngine?.playWheelTick();
      }
      return next;
    });
  };

  const selectSpecificIndex = (idx: number) => {
    if (disabled || idx < 0 || idx >= assets.length) return;
    if (idx === selectedIndex) {
      const asset = assets[idx];
      const nextEnabled = !enabledSet.has(asset.id);
      sfxEngine?.playWheelToggle(nextEnabled);
      onToggleAsset(asset.id);
      return;
    }
    sfxEngine?.playWheelTick();
    setSelectedIndex(idx);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (assets.length <= 1) return;
    wheelAccumRef.current += e.deltaY;
    if (Math.abs(wheelAccumRef.current) >= 22) {
      const dir = wheelAccumRef.current > 0 ? 1 : -1;
      wheelAccumRef.current = 0;
      stepIndex(dir);
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (disabled || assets.length <= 1) return;
    dragStartYRef.current = e.clientY;
    dragAccumRef.current = 0;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (dragStartYRef.current === null) return;
    const dy = dragStartYRef.current - e.clientY;
    dragAccumRef.current += dy;
    dragStartYRef.current = e.clientY;
    if (Math.abs(dragAccumRef.current) >= 22) {
      const dir = dragAccumRef.current > 0 ? 1 : -1;
      dragAccumRef.current = 0;
      stepIndex(dir);
    }
  };

  const handlePointerUp = () => {
    dragStartYRef.current = null;
    dragAccumRef.current = 0;
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      stepIndex(-1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      stepIndex(1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const current = assets[selectedIndex];
      if (current) {
        sfxEngine?.playWheelToggle(!enabledSet.has(current.id));
        onToggleAsset(current.id);
      }
    }
  };

  const focusedAsset = assets[selectedIndex] || null;
  const focusedEnabled = focusedAsset ? enabledSet.has(focusedAsset.id) : false;

  // Render distinct non-repeating curved slots around selectedIndex ([-3..+3])
  const visibleSlots = assets
    .map((asset, idx) => ({ offset: idx - selectedIndex, idx, asset }))
    .filter((slot) => Math.abs(slot.offset) <= 3);

  return (
    <div className="space-y-2.5">
      {/* Curved 3D Drum Picker */}
      <div
        ref={containerRef}
        tabIndex={0}
        role="listbox"
        aria-label="Scene Assets Option Wheel"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onKeyDown={handleKeyDown}
        style={{ perspective: '760px', height: `${drumHeightPx}px` }}
        className={`relative overflow-hidden rounded-[22px] border border-zinc-200/80 dark:border-white/10 bg-[#090B11] select-none outline-none focus:border-[#F5CE4E] ${
          assets.length > 1 ? 'cursor-ns-resize' : 'cursor-pointer'
        }`}
      >
        {/* Top & Bottom Fade Masks */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-10 bg-gradient-to-b from-[#090B11] to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-10 bg-gradient-to-t from-[#090B11] to-transparent" />

        {/* Center Selection Reticle */}
        <div className="pointer-events-none absolute inset-x-3 top-1/2 -translate-y-1/2 z-10 h-[38px] rounded-xl border border-[#F5CE4E]/50 bg-[#F5CE4E]/10 shadow-[0_0_24px_rgba(245,206,78,0.14)]" />

        {/* Discrete Index & Sound Cue Indicator */}
        <div className="pointer-events-none absolute left-3 top-2.5 z-30 flex items-center gap-1.5 rounded-full bg-white/5 px-2 py-0.5 text-[9.5px] font-mono text-zinc-400">
          <Volume2 className="h-2.5 w-2.5 text-[#F5CE4E]" />
          <span>
            {assets.length > 0 ? `${selectedIndex + 1}/${assets.length}` : '0/0'}
          </span>
        </div>

        {/* Up/Down Nudge Buttons */}
        {assets.length > 1 && (
          <div className="absolute right-2.5 top-2.5 z-30 flex flex-col gap-1">
            <WarmTooltip content="Previous item" side="left">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  stepIndex(-1);
                }}
                aria-label="Previous item"
                className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-zinc-200 hover:bg-white/20"
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
            </WarmTooltip>
            <WarmTooltip content="Next item" side="left">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  stepIndex(1);
                }}
                aria-label="Next item"
                className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-zinc-200 hover:bg-white/20"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </WarmTooltip>
          </div>
        )}

        {/* Wheel Rows */}
        <div className="relative h-full w-full flex items-center justify-center">
          {assets.length === 0 ? (
            <div className="text-xs text-zinc-500">No assets in this category</div>
          ) : (
            visibleSlots.map(({ offset, idx, asset }) => {
              const absOff = Math.abs(offset);
              const isCenter = offset === 0;
              const isActive = enabledSet.has(asset.id);
              const translateY = offset * ITEM_HEIGHT;
              const rotateX = offset * -21;
              const scale = 1 - absOff * 0.1;
              const opacity = Math.max(0.18, 1 - absOff * 0.25);
              const blurPx = absOff === 0 ? 0 : absOff * 0.65;

              return (
                <button
                  key={asset.id}
                  type="button"
                  role="option"
                  aria-selected={isCenter}
                  onClick={(e) => {
                    e.stopPropagation();
                    selectSpecificIndex(idx);
                  }}
                  style={{
                    transform: `translateY(${translateY}px) rotateX(${rotateX}deg) scale(${scale})`,
                    opacity,
                    filter: blurPx > 0 ? `blur(${blurPx}px)` : undefined,
                    transformOrigin: 'center center',
                  }}
                  className={`absolute inset-x-4 flex h-[34px] items-center justify-between gap-2 px-3 rounded-xl transition-all duration-150 ${
                    isCenter
                      ? 'z-20 text-white font-bold'
                      : 'z-10 text-zinc-400 font-medium hover:text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        isActive ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-zinc-600'
                      }`}
                    />
                    <span className={`truncate ${isCenter ? 'text-[14px]' : 'text-[12.5px]'}`}>
                      {asset.name}
                    </span>
                    <span className="hidden sm:inline font-mono text-[9.5px] text-zinc-500 truncate">
                      {asset.subCategory}
                    </span>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9.5px] font-bold shrink-0 ${
                      isActive
                        ? 'bg-emerald-500 text-white'
                        : isCenter
                        ? 'bg-white/15 text-zinc-200'
                        : 'bg-white/5 text-zinc-500'
                    }`}
                  >
                    {isActive && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                    {isActive ? 'ON' : 'OFF'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Focused Asset Inspector Bar */}
      {focusedAsset && (
        <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                {focusedAsset.name}
              </span>
              <span className="rounded-full bg-zinc-200/80 dark:bg-white/10 px-2 py-0.5 font-mono text-[9.5px] text-zinc-600 dark:text-zinc-300">
                {focusedAsset.anchor}
              </span>
            </div>
            {focusedAsset.description && (
              <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400 line-clamp-2">
                {focusedAsset.description}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenSandboxAsset && (
              <WarmTooltip content={`Customize ${focusedAsset.name} in Sandbox`} side="top">
                <button
                  type="button"
                  onClick={() => onOpenSandboxAsset(focusedAsset)}
                  aria-label="Edit in Sandbox"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
                >
                  <Wrench className="h-3.5 w-3.5" />
                </button>
              </WarmTooltip>
            )}

            <WarmTooltip
              content={
                focusedEnabled
                  ? `Remove ${focusedAsset.name} from active scene`
                  : `Add ${focusedAsset.name} to active scene`
              }
              side="left"
            >
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  sfxEngine?.playWheelToggle(!focusedEnabled);
                  onToggleAsset(focusedAsset.id);
                }}
                className={`rounded-full px-3 py-1 text-[10.5px] font-bold transition-colors shrink-0 ${
                  focusedEnabled
                    ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                    : 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                }`}
              >
                {focusedEnabled ? 'Active ✓' : '+ Add'}
              </button>
            </WarmTooltip>
          </div>
        </div>
      )}

      {/* Optional Active Asset Chips */}
      {showActiveChips && enabledIds.length > 0 && (
        <div className="flex flex-wrap gap-1 max-h-[54px] overflow-y-auto pr-0.5">
          {assets
            .filter((a) => enabledSet.has(a.id))
            .map((a) => (
              <WarmTooltip key={a.id} content={`Remove ${a.name} from scene`} side="top">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    sfxEngine?.playWheelToggle(false);
                    onToggleAsset(a.id);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-red-500/15 hover:border-red-400/40 hover:text-red-500 transition-colors"
                >
                  <span>{a.name}</span>
                  <span>&times;</span>
                </button>
              </WarmTooltip>
            ))}
        </div>
      )}
    </div>
  );
}
