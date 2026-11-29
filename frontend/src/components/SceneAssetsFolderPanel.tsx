import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ChevronRight, FolderOpen, X } from 'lucide-react';
import {
  getFolderStructure,
  type StudioAsset,
} from '../procedural/assets/assetRegistry.js';
import type { ProceduralSfxEngine } from '../procedural/engine/sfx.js';
import { OptionWheel } from './OptionWheel';
import { WarmTooltip } from './WarmTooltip';

interface Props {
  catalog: StudioAsset[];
  enabledIds: string[];
  disabled?: boolean;
  sfxEngine: ProceduralSfxEngine | null;
  onToggleAsset: (assetId: string) => void;
}

/**
 * Inline Right-Panel 3-Stage Scene Assets Explorer inspired by React Bits Folder:
 * 1. Closed animated Folder with fanned paper pages peeking out (click drops flap open)
 * 2. Pick Category -> Sub-Category pages directly inline (no popup box)
 * 3. Sub-Category clicked -> inline Scroll Wheel (OptionWheel) for toggling assets
 */
export function SceneAssetsFolderPanel({
  catalog,
  enabledIds,
  disabled = false,
  sfxEngine,
  onToggleAsset,
}: Props) {
  const [folderOpen, setFolderOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedSubCategory, setSelectedSubCategory] = useState<string | null>(null);

  const enabledSet = useMemo(() => new Set(enabledIds), [enabledIds]);
  const folderStruct = useMemo(() => getFolderStructure(catalog), [catalog]);

  const categories = useMemo(() => {
    return folderStruct.categories
      .map((cat) => {
        const items = catalog.filter((a) => a.category === cat);
        const subNames = folderStruct.subCategoriesByCategory[cat] || [];
        return {
          name: cat,
          items,
          subNames,
          activeCount: items.filter((a) => enabledSet.has(a.id)).length,
        };
      })
      .filter((c) => c.items.length > 0 || c.subNames.length > 0);
  }, [catalog, folderStruct, enabledSet]);

  const activeCategoryObj = useMemo(
    () => categories.find((c) => c.name === selectedCategory) || null,
    [categories, selectedCategory]
  );

  const subCategories = useMemo(() => {
    if (!activeCategoryObj) return [];
    const names = Array.from(
      new Set([
        ...activeCategoryObj.subNames,
        ...activeCategoryObj.items.map((a) => a.subCategory || 'Custom'),
      ])
    );
    return names.map((sub) => {
      const items = activeCategoryObj.items.filter(
        (a) => (a.subCategory || 'Custom') === sub
      );
      return {
        name: sub,
        items,
        activeCount: items.filter((a) => enabledSet.has(a.id)).length,
      };
    });
  }, [activeCategoryObj, enabledSet]);

  const wheelAssets = useMemo(() => {
    if (!selectedCategory || !selectedSubCategory) return [];
    return catalog.filter(
      (a) =>
        a.category === selectedCategory &&
        (a.subCategory || 'Custom') === selectedSubCategory
    );
  }, [catalog, selectedCategory, selectedSubCategory]);

  const closeFolder = () => {
    sfxEngine?.playWheelTick();
    setFolderOpen(false);
    setSelectedCategory(null);
    setSelectedSubCategory(null);
  };

  // STAGE 1: CLOSED REACT BITS ANIMATED FOLDER
  if (!folderOpen) {
    return (
      <div className="space-y-2">
        <WarmTooltip
          content="Click Folder to drop flap open, pick Category → Sub-Category, then scroll assets"
          side="left"
          className="block w-full"
        >
          <button
            type="button"
            disabled={disabled}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            onClick={() => {
              sfxEngine?.playWheelTick();
              setFolderOpen(true);
            }}
            className="group relative flex w-full flex-col items-center justify-center rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F4F6FA]/70 dark:bg-[#0B0E17]/80 py-4 px-3 transition-colors hover:border-[#3847ff]/60 dark:hover:border-[#F5CE4E]/50 disabled:opacity-50"
          >
            {/* React Bits Folder Geometry */}
            <div
              className="relative w-[132px] h-[88px] select-none"
              style={{ perspective: '650px' }}
            >
              {/* Back Tab */}
              <div className="absolute left-0 top-0 h-[16px] w-[54px] rounded-t-lg bg-[#2A5FFF] shadow-inner flex items-center justify-center">
                <span className="text-[8.5px] font-bold tracking-wide text-white/95 truncate px-1">
                  Assets
                </span>
              </div>

              {/* Back Plate */}
              <div className="absolute inset-x-0 top-[12px] bottom-0 rounded-b-xl rounded-tr-xl bg-[#2756EB] shadow-md" />

              {/* Peeking Interactive Paper Pages */}
              <motion.div
                animate={{
                  y: hovered ? -10 : -3,
                  rotate: hovered ? -7 : -3,
                  x: hovered ? -6 : -2,
                }}
                transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                className="absolute left-2.5 right-6 top-[10px] h-[44px] rounded-md bg-zinc-200 border border-black/10 px-2 py-1 shadow-sm text-left"
              >
                <span className="block text-[7.5px] font-bold text-zinc-700 truncate">
                  {categories[0]?.name || 'Mounts'}
                </span>
              </motion.div>

              <motion.div
                animate={{
                  y: hovered ? -14 : -5,
                  rotate: hovered ? 0 : 0,
                }}
                transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                className="absolute left-4 right-4 top-[8px] h-[46px] rounded-md bg-zinc-100 border border-black/10 px-2 py-1 shadow-sm text-center"
              >
                <span className="block text-[7.5px] font-bold text-zinc-700 truncate">
                  {categories[1]?.name || 'Tools'}
                </span>
              </motion.div>

              <motion.div
                animate={{
                  y: hovered ? -10 : -3,
                  rotate: hovered ? 7 : 3,
                  x: hovered ? 6 : 2,
                }}
                transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                className="absolute left-6 right-2.5 top-[11px] h-[44px] rounded-md bg-white border border-black/10 px-2 py-1 shadow-sm text-right"
              >
                <span className="block text-[7.5px] font-bold text-zinc-800 truncate">
                  {categories[2]?.name || 'Props'}
                </span>
              </motion.div>

              {/* Front Dropping Flap */}
              <motion.div
                animate={{
                  rotateX: hovered ? -26 : 0,
                }}
                transition={{ type: 'spring', stiffness: 340, damping: 24 }}
                style={{ transformOrigin: 'bottom center' }}
                className="absolute inset-x-0 bottom-0 h-[58px] rounded-xl bg-gradient-to-b from-[#457BFF] to-[#2F62F5] shadow-[0_-2px_10px_rgba(0,0,0,0.22)] border-t border-white/25 flex items-center justify-between px-3"
              >
                <div className="flex items-center gap-1.5 text-white">
                  <FolderOpen className="h-3.5 w-3.5 opacity-90" />
                  <span className="text-[10.5px] font-bold">Open Folder</span>
                </div>
                <span className="rounded-full bg-black/25 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                  {enabledIds.length}/{catalog.length}
                </span>
              </motion.div>
            </div>
          </button>
        </WarmTooltip>

        {/* Compact Removable Active Chips */}
        {enabledIds.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {catalog
              .filter((a) => enabledSet.has(a.id))
              .map((a) => (
                <WarmTooltip key={a.id} content={`Remove ${a.name}`} side="top">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      sfxEngine?.playWheelToggle(false);
                      onToggleAsset(a.id);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/12 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-red-500/15 hover:border-red-400/40 hover:text-red-500 transition-colors"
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

  // STAGE 2 / STAGE 3: OPENED FOLDER INLINE IN RIGHT PANEL
  return (
    <motion.div
      initial={{ opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.16 }}
      className="rounded-2xl border border-[#3847ff]/40 dark:border-[#F5CE4E]/35 bg-[#F8FAFC] dark:bg-[#0B0E17] p-2.5 space-y-2 shadow-inner"
    >
      {/* Slim Folder Navigation Bar */}
      <div className="flex items-center justify-between gap-1 border-b border-zinc-200/70 dark:border-white/10 pb-1.5">
        <div className="flex items-center gap-1 min-w-0">
          <WarmTooltip
            content={
              selectedSubCategory
                ? `Back to ${selectedCategory}`
                : selectedCategory
                ? 'Back to Categories'
                : 'Close Folder'
            }
            side="top"
          >
            <button
              type="button"
              onClick={() => {
                sfxEngine?.playWheelTick();
                if (selectedSubCategory) setSelectedSubCategory(null);
                else if (selectedCategory) setSelectedCategory(null);
                else closeFolder();
              }}
              aria-label="Back"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-200/80 dark:bg-white/10 text-zinc-700 dark:text-zinc-200 hover:text-[#F5CE4E]"
            >
              <ArrowLeft className="h-3 w-3" />
            </button>
          </WarmTooltip>

          <span className="truncate text-[11px] font-bold text-zinc-900 dark:text-zinc-100">
            {selectedSubCategory || selectedCategory || 'Select Category'}
          </span>
        </div>

        <WarmTooltip content="Fold shut back to Scene Assets folder" side="left">
          <button
            type="button"
            onClick={closeFolder}
            aria-label="Close folder"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </WarmTooltip>
      </div>

      <AnimatePresence mode="wait">
        {!selectedCategory ? (
          /* OPEN FOLDER PAGES -> CATEGORY LIST */
          <motion.div
            key="inline-categories"
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -6 }}
            transition={{ duration: 0.12 }}
            className="space-y-1 max-h-[190px] overflow-y-auto pr-0.5"
          >
            {categories.map((cat) => (
              <button
                key={cat.name}
                type="button"
                onClick={() => {
                  sfxEngine?.playWheelTick();
                  setSelectedCategory(cat.name);
                  setSelectedSubCategory(null);
                }}
                className="group w-full flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-[#131724] px-2.5 py-1.5 text-left hover:border-[#F5CE4E] transition-colors"
              >
                <span className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 truncate">
                  {cat.name}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${
                      cat.activeCount > 0
                        ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                        : 'bg-zinc-200/80 dark:bg-white/10 text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {cat.activeCount}/{cat.items.length}
                  </span>
                  <ChevronRight className="h-3 w-3 text-zinc-400 group-hover:text-[#F5CE4E]" />
                </div>
              </button>
            ))}
          </motion.div>
        ) : !selectedSubCategory ? (
          /* CATEGORY CLICKED -> SUB-CATEGORY PAGES */
          <motion.div
            key={`inline-subs-${selectedCategory}`}
            initial={{ opacity: 0, x: 6 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 6 }}
            transition={{ duration: 0.12 }}
            className="space-y-1 max-h-[190px] overflow-y-auto pr-0.5"
          >
            {subCategories.length === 0 ? (
              <div className="py-4 text-center text-[10.5px] text-zinc-500">
                No sub-categories yet
              </div>
            ) : (
              subCategories.map((sub) => (
                <button
                  key={sub.name}
                  type="button"
                  onClick={() => {
                    sfxEngine?.playWheelTick();
                    setSelectedSubCategory(sub.name);
                  }}
                  className="group w-full flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-[#131724] px-2.5 py-1.5 text-left hover:border-[#F5CE4E] transition-colors"
                >
                  <span className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 truncate">
                    {sub.name}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${
                        sub.activeCount > 0
                          ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                          : 'bg-zinc-200/80 dark:bg-white/10 text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {sub.activeCount}/{sub.items.length}
                    </span>
                    <ChevronRight className="h-3 w-3 text-zinc-400 group-hover:text-[#F5CE4E]" />
                  </div>
                </button>
              ))
            )}
          </motion.div>
        ) : (
          /* SUB-CATEGORY CLICKED -> INLINE SCROLL WHEEL */
          <motion.div
            key={`inline-wheel-${selectedCategory}-${selectedSubCategory}`}
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.14 }}
          >
            <OptionWheel
              assets={wheelAssets}
              enabledIds={enabledIds}
              disabled={disabled}
              sfxEngine={sfxEngine}
              drumHeightPx={148}
              showActiveChips={false}
              onToggleAsset={onToggleAsset}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
