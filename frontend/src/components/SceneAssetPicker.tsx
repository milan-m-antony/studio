import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Backpack,
  Check,
  ChevronRight,
  Compass,
  FolderOpen,
  Lamp,
  Layers,
  PawPrint,
  Shirt,
  Swords,
  Wrench,
  X,
} from 'lucide-react';
import {
  ASSET_CATEGORIES,
  type StudioAsset,
} from '../procedural/assets/assetRegistry.js';
import type { ProceduralSfxEngine } from '../procedural/engine/sfx.js';
import { OptionWheel } from './OptionWheel';
import { WarmTooltip } from './WarmTooltip';

interface Props {
  open: boolean;
  catalog: StudioAsset[];
  enabledIds: string[];
  disabled?: boolean;
  sfxEngine: ProceduralSfxEngine | null;
  onClose: () => void;
  onToggleAsset: (assetId: string) => void;
  onOpenFullLibrary: () => void;
  onOpenSandboxAsset: (asset: StudioAsset | null) => void;
}

const CATEGORY_STYLE: Record<
  string,
  {
    accent: string;
    pillBg: string;
    icon: typeof PawPrint;
  }
> = {
  'Companions & Mounts': {
    accent: 'border-amber-400/35 hover:border-amber-400/75 bg-amber-500/[0.06]',
    pillBg: 'bg-amber-500/15 text-amber-400',
    icon: PawPrint,
  },
  'Weapons & Tools': {
    accent: 'border-pink-400/35 hover:border-pink-400/75 bg-pink-500/[0.06]',
    pillBg: 'bg-pink-500/15 text-pink-400',
    icon: Swords,
  },
  'Lighting & Props': {
    accent: 'border-sky-400/35 hover:border-sky-400/75 bg-sky-500/[0.06]',
    pillBg: 'bg-sky-500/15 text-sky-400',
    icon: Lamp,
  },
  'Packs & Gear': {
    accent: 'border-emerald-400/35 hover:border-emerald-400/75 bg-emerald-500/[0.06]',
    pillBg: 'bg-emerald-500/15 text-emerald-400',
    icon: Backpack,
  },
  Costumes: {
    accent: 'border-indigo-400/35 hover:border-indigo-400/75 bg-indigo-500/[0.06]',
    pillBg: 'bg-indigo-500/15 text-indigo-300',
    icon: Shirt,
  },
};

/**
 * 3-Stage Scene Assets Flow:
 * - Stage 1 (Scene Inspector): Compact clickable Scene Assets card (zero scroll-hover hijack)
 * - Stage 2 (Category Library): Folder cards grouped by category ("All" + built-in/custom categories)
 * - Stage 3 (Scroll Wheel): Curved 3D OptionWheel scoped cleanly to the selected category
 */
export function SceneAssetPicker({
  open,
  catalog,
  enabledIds,
  disabled = false,
  sfxEngine,
  onClose,
  onToggleAsset,
  onOpenFullLibrary,
  onOpenSandboxAsset,
}: Props) {
  // null = Stage 2 (Category Library); string = Stage 3 (Wheel for that Category or '__all__')
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const enabledSet = useMemo(() => new Set(enabledIds), [enabledIds]);

  // Reset to Stage 2 each time picker opens
  useEffect(() => {
    if (open) {
      setSelectedCategory(null);
    }
  }, [open]);

  // Close cleanly on Escape key (or step back Stage 3 -> Stage 2)
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (selectedCategory !== null) {
          setSelectedCategory(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, selectedCategory, onClose]);

  const categoriesWithItems = useMemo(() => {
    const ordered = Array.from(
      new Set([...ASSET_CATEGORIES, ...catalog.map((a) => a.category)])
    );
    return ordered
      .map((cat) => {
        const items = catalog.filter((a) => a.category === cat);
        const activeCount = items.filter((a) => enabledSet.has(a.id)).length;
        const subCats = Array.from(new Set(items.map((a) => a.subCategory)));
        return { category: cat, items, activeCount, subCats };
      })
      .filter((entry) => entry.items.length > 0);
  }, [catalog, enabledSet]);

  const activeWheelAssets = useMemo(() => {
    if (!selectedCategory) return [];
    if (selectedCategory === '__all__') return catalog;
    return catalog.filter((a) => a.category === selectedCategory);
  }, [catalog, selectedCategory]);

  if (!open || typeof document === 'undefined') return null;

  const isStage3 = selectedCategory !== null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[560px] overflow-hidden rounded-[28px] border border-zinc-200/80 dark:border-white/15 bg-white dark:bg-[#11141F] text-zinc-900 dark:text-zinc-100 shadow-[0_32px_90px_rgba(0,0,0,0.65)]"
      >
        {/* Top Modal Header + 3-Stage Indicator */}
        <div className="border-b border-zinc-200/70 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0B0D14] px-5 py-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isStage3 ? (
                <WarmTooltip content="Back to Stage 2: Category Library" side="bottom">
                  <button
                    type="button"
                    onClick={() => {
                      sfxEngine?.playWheelTick();
                      setSelectedCategory(null);
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#171B28] text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
                    aria-label="Back to categories"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                </WarmTooltip>
              ) : (
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-[#F5CE4E]">
                  <Layers className="h-3.5 w-3.5" />
                </div>
              )}
              <div>
                <h2 className="text-sm font-bold leading-tight">
                  {isStage3
                    ? selectedCategory === '__all__'
                      ? 'All Scene Assets Wheel'
                      : selectedCategory
                    : 'Scene Assets Library'}
                </h2>
                <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                  {isStage3
                    ? 'Scroll, drag, or click center row to toggle in scene'
                    : 'Select a category folder to launch its scroll selector wheel'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <WarmTooltip content="Open full Folder-Card Asset Library workspace" side="bottom">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullLibrary();
                  }}
                  className="hidden sm:inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/15 px-2.5 py-1 text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
                >
                  <FolderOpen className="h-3 w-3" />
                  Full Library
                </button>
              </WarmTooltip>
              <WarmTooltip content="Close Scene Assets Picker" shortcut="Esc" side="bottom">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Scene Assets Picker"
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#171B28] text-zinc-600 dark:text-zinc-300 hover:border-red-400 hover:text-red-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </WarmTooltip>
            </div>
          </div>

          {/* Interactive 3-Stage Stepper Breadcrumb */}
          <div className="flex items-center gap-1.5 text-[10px] font-mono">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-zinc-200/80 dark:bg-white/10 px-2.5 py-0.5 font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-white/15"
            >
              1. Inspector
            </button>
            <ChevronRight className="h-3 w-3 text-zinc-500 shrink-0" />
            <button
              type="button"
              onClick={() => {
                if (isStage3) {
                  sfxEngine?.playWheelTick();
                  setSelectedCategory(null);
                }
              }}
              className={`rounded-full px-2.5 py-0.5 font-bold transition-colors ${
                !isStage3
                  ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                  : 'bg-zinc-200/80 dark:bg-white/10 text-zinc-700 dark:text-zinc-300 hover:text-[#F5CE4E]'
              }`}
            >
              2. Category Library
            </button>
            <ChevronRight className="h-3 w-3 text-zinc-500 shrink-0" />
            <span
              className={`rounded-full px-2.5 py-0.5 font-bold transition-colors ${
                isStage3
                  ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                  : 'bg-zinc-100 dark:bg-white/5 text-zinc-400'
              }`}
            >
              3. Scroll Wheel
            </span>
          </div>
        </div>

        {/* Stage Content Body */}
        <div className="p-5 max-h-[68vh] overflow-y-auto">
          <AnimatePresence mode="wait">
            {!isStage3 ? (
              /* STAGE 2: LIBRARY CATEGORY FOLDER GRID */
              <motion.div
                key="stage-2-categories"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.16 }}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {categoriesWithItems.map((cat) => {
                    const style = CATEGORY_STYLE[cat.category] || {
                      accent: 'border-zinc-400/35 hover:border-[#F5CE4E]/75 bg-white/5',
                      pillBg: 'bg-white/10 text-zinc-300',
                      icon: Compass,
                    };
                    const CatIcon = style.icon;
                    return (
                      <WarmTooltip
                        key={cat.category}
                        content={`Open wheel selector for ${cat.category} (${cat.items.length} asset${cat.items.length === 1 ? '' : 's'})`}
                        side="top"
                        className="flex"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            sfxEngine?.playWheelTick();
                            setSelectedCategory(cat.category);
                          }}
                          className={`group w-full flex flex-col justify-between gap-2.5 rounded-2xl border p-3.5 text-left transition-all hover:scale-[1.01] ${style.accent}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${style.pillBg}`}>
                                <CatIcon className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                  {cat.category}
                                </div>
                                <div className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                                  {cat.subCats.join(' · ')}
                                </div>
                              </div>
                            </div>
                            <ChevronRight className="h-4 w-4 text-zinc-400 group-hover:text-[#F5CE4E] group-hover:translate-x-0.5 transition-all shrink-0" />
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-200/50 dark:border-white/10">
                            <span className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                              {cat.items.map((i) => i.name).join(', ')}
                            </span>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[9.5px] font-bold ${
                                cat.activeCount > 0
                                  ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                                  : 'bg-zinc-200/70 dark:bg-white/10 text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              {cat.activeCount}/{cat.items.length} active
                            </span>
                          </div>
                        </button>
                      </WarmTooltip>
                    );
                  })}

                  {/* Browse All Assets Option */}
                  <WarmTooltip content="Spin all scene assets across every category in one wheel" side="top" className="flex">
                    <button
                      type="button"
                      onClick={() => {
                        sfxEngine?.playWheelTick();
                        setSelectedCategory('__all__');
                      }}
                      className="group w-full flex flex-col justify-between gap-2.5 rounded-2xl border border-dashed border-zinc-300 dark:border-white/20 bg-[#F8FAFC] dark:bg-white/[0.03] p-3.5 text-left transition-all hover:border-[#F5CE4E]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F5CE4E]/15 text-[#F5CE4E]">
                            <Layers className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                              All Assets Wheel
                            </div>
                            <div className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                              Combined catalog scroll
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 text-zinc-400 group-hover:text-[#F5CE4E] group-hover:translate-x-0.5 transition-all shrink-0" />
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-zinc-200/50 dark:border-white/10">
                        <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                          Every built-in &amp; saved asset
                        </span>
                        <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[9.5px] font-bold text-emerald-600 dark:text-emerald-300">
                          {enabledIds.length}/{catalog.length} active
                        </span>
                      </div>
                    </button>
                  </WarmTooltip>
                </div>
              </motion.div>
            ) : (
              /* STAGE 3: SCOPED 3D SCROLL WHEEL FOR CHOSEN CATEGORY */
              <motion.div
                key={`stage-3-wheel-${selectedCategory}`}
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 14 }}
                transition={{ duration: 0.16 }}
                className="space-y-3"
              >
                {/* Category Filter Tabs Bar inside Stage 3 */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {categoriesWithItems.map((c) => {
                    const active = selectedCategory === c.category;
                    return (
                      <button
                        key={c.category}
                        type="button"
                        onClick={() => {
                          sfxEngine?.playWheelTick();
                          setSelectedCategory(c.category);
                        }}
                        className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                            : 'border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#171B28] text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E]/50'
                        }`}
                      >
                        {c.category} ({c.activeCount}/{c.items.length})
                      </button>
                    );
                  })}
                </div>

                <OptionWheel
                  assets={activeWheelAssets}
                  enabledIds={enabledIds}
                  disabled={disabled}
                  sfxEngine={sfxEngine}
                  drumHeightPx={216}
                  showActiveChips={false}
                  onToggleAsset={onToggleAsset}
                  onOpenSandboxAsset={(asset) => {
                    onClose();
                    onOpenSandboxAsset(asset);
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Picker Modal Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-zinc-200/70 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0B0D14] px-5 py-3">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-300">
            <span className="inline-flex h-5 items-center rounded-full bg-emerald-500/20 px-2 font-mono text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
              {enabledIds.length} active
            </span>
            <WarmTooltip content="Create a new custom asset in Sandbox" side="top">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSandboxAsset(null);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                <Wrench className="h-3 w-3" />
                Create in Sandbox
              </button>
            </WarmTooltip>
          </div>

          <div className="flex items-center gap-2">
            {isStage3 && (
              <WarmTooltip content="Return to Category Library" side="top">
                <button
                  type="button"
                  onClick={() => {
                    sfxEngine?.playWheelTick();
                    setSelectedCategory(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/15 px-3 py-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Categories
                </button>
              </WarmTooltip>
            )}
            <WarmTooltip content="Confirm selection and return to Scene Inspector" side="top">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] px-4 py-1.5 text-xs font-bold text-white dark:text-[#0A0B0E] hover:opacity-90 shadow-sm"
              >
                <Check className="h-3.5 w-3.5" />
                Done
              </button>
            </WarmTooltip>
          </div>
        </div>
      </motion.div>
    </div>,
    document.body
  );
}
