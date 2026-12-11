import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Filter,
  FolderOpen,
  FolderPlus,
  Plus,
  Search,
  Star,
  Wrench,
} from 'lucide-react';
import {
  ASSET_CATEGORIES,
  MAX_ASSETS_PER_FOLDER,
  addAssetToStoryPack,
  createCustomFolder,
  deleteCustomFolder,
  deleteStoryPack,
  getFolderStructure,
  getRagReferenceAssetIds,
  getStoryPacks,
  partitionCategoryIntoSets,
  removeAssetFromStoryPack,
  saveStoryPack,
  toggleRagReferenceAsset,
  type StoryPack,
  type StudioAsset,
} from '../procedural/assets/assetRegistry.js';
import { AssetHoverPreview } from './AssetHoverPreview';
import { CurvedPocketCard, type PocketTone } from './CurvedPocketCard';
import { HoldButton } from './HoldButton';
import { WarmTooltip } from './WarmTooltip';

interface Props {
  catalog: StudioAsset[];
  enabledAssetIds: string[];
  onToggleAsset: (assetId: string) => void;
  onOpenSandboxForAsset: (asset: StudioAsset | null) => void;
  onDeleteCustomAsset: (assetId: string) => void;
  onFoldersChanged?: () => void;
}

const CATEGORY_TONE: Record<string, PocketTone> = {
  Characters: 'sky',
  NPCs: 'pink',
  Animals: 'amber',
  Companions: 'emerald',
  Mounts: 'amber',
  Vehicles: 'sky',
  Weapons: 'pink',
  Tools: 'slate',
  Costumes: 'slate',
  'Packs & Gear': 'emerald',
  Lighting: 'amber',
  Props: 'sky',
  Backgrounds: 'emerald',
  Worlds: 'sky',
  Effects: 'amber',
  Overlays: 'pink',
};

const EXTRA_TONES: PocketTone[] = ['sky', 'amber', 'emerald', 'pink', 'slate'];

export function AssetLibraryView({
  catalog,
  enabledAssetIds,
  onToggleAsset,
  onOpenSandboxForAsset,
  onDeleteCustomAsset,
  onFoldersChanged,
}: Props) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('All');
  const [selectedTag, setSelectedTag] = useState<string>('All');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'active' | 'custom'>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'custom_first' | 'name_asc'>('newest');
  const [query, setQuery] = useState('');

  const [folderTick, setFolderTick] = useState(0);
  const [storyPacks, setStoryPacks] = useState<StoryPack[]>(() => getStoryPacks());
  const [selectedPackId, setSelectedPackId] = useState<string>('');
  const [showPacksView, setShowPacksView] = useState<boolean>(false);
  const [packPickMode, setPackPickMode] = useState<boolean>(false);
  const [openPackMenuAssetId, setOpenPackMenuAssetId] = useState<string | null>(null);
  const [packMenuAnchor, setPackMenuAnchor] = useState<{ top: number; left: number } | null>(null);
  const [inlinePackName, setInlinePackName] = useState<string>('');
  const [showFolderForm, setShowFolderForm] = useState(false);
  const [starredIds, setStarredIds] = useState<Set<string>>(() => new Set(getRagReferenceAssetIds()));
  const [starredOnly, setStarredOnly] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newSubCategoryName, setNewSubCategoryName] = useState('');
  const [folderErr, setFolderErr] = useState('');

  // Hover preview state
  const [hoveredAsset, setHoveredAsset] = useState<StudioAsset | null>(null);
  const [hoverRect, setHoverRect] = useState<DOMRect | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const enabledSet = useMemo(() => new Set(enabledAssetIds), [enabledAssetIds]);
  const folderStruct = useMemo(
    () => getFolderStructure(catalog),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalog, folderTick]
  );

  const activeSubCategories = useMemo(() => {
    if (selectedCategory === 'All') return [];
    const presentSubs = new Set(
      catalog.filter((a) => a.category === selectedCategory).map((a) => a.subCategory).filter(Boolean)
    );
    const structSubs = folderStruct.subCategoriesByCategory[selectedCategory] || [];
    return structSubs.filter((s) => presentSubs.has(s) || !ASSET_CATEGORIES.includes(selectedCategory));
  }, [catalog, folderStruct, selectedCategory]);

  const visibleCategories = useMemo(() => {
    const populated = new Set(catalog.map((a) => a.category));
    return folderStruct.categories.filter((cat) => populated.has(cat) || !ASSET_CATEGORIES.includes(cat));
  }, [catalog, folderStruct.categories]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of catalog) {
      for (const t of a.tags || []) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([tag]) => tag);
  }, [catalog]);

  const selectedPack = useMemo(
    () => storyPacks.find((p) => p.id === selectedPackId) || null,
    [storyPacks, selectedPackId]
  );

  const filteredAssets = useMemo(() => {
    const q = query.trim().toLowerCase();
    const packSet = selectedPack && !packPickMode ? new Set(selectedPack.assetIds) : null;
    return catalog.filter((a) => {
      if (packSet && !packSet.has(a.id)) return false;
      if (selectedCategory !== 'All' && a.category !== selectedCategory) return false;
      if (selectedSubCategory !== 'All' && (a.subCategory || 'Custom') !== selectedSubCategory) {
        return false;
      }
      if (selectedTag !== 'All' && !(a.tags || []).includes(selectedTag)) return false;
      if (scopeFilter === 'active' && !enabledSet.has(a.id)) return false;
      if (scopeFilter === 'custom' && !a.isCustom) return false;
      if (starredOnly && !starredIds.has(a.id)) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.subCategory.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        (a.tags || []).some((t) => t.includes(q))
      );
    });
  }, [catalog, selectedCategory, selectedSubCategory, selectedTag, scopeFilter, enabledSet, query, starredOnly, starredIds, selectedPack]);

  const groupedFolders = useMemo(() => {
    const cats =
      selectedCategory === 'All'
        ? folderStruct.categories
        : folderStruct.categories.includes(selectedCategory)
        ? [selectedCategory]
        : [];

    const hasNarrowFilter = Boolean(
      query.trim() || selectedTag !== 'All' || scopeFilter !== 'all' || selectedSubCategory !== 'All'
    );

    if (showPacksView && !selectedPack && !packPickMode) {
      const byId = new Map(catalog.map((a) => [a.id, a]));
      return storyPacks.map((pack) => {
        const packItems = pack.assetIds
          .map((id) => byId.get(id))
          .filter((a): a is StudioAsset => Boolean(a));
        return {
          category: `Pack: ${pack.name}`,
          baseCategory: pack.name,
          packId: pack.id,
          items: packItems,
          subCats: Array.from(new Set(packItems.map((a) => a.category).filter(Boolean))),
          isEmptyCustom: false,
        };
      });
    }

    if (selectedPack && !packPickMode) {
      const sortedPackItems = filteredAssets.slice().sort((a, b) => {
        const ta = a.createdAt ?? 0;
        const tb = b.createdAt ?? 0;
        if (sortOrder === 'newest') return tb - ta || a.name.localeCompare(b.name);
        if (sortOrder === 'oldest') return ta - tb || a.name.localeCompare(b.name);
        if (sortOrder === 'custom_first') {
          if (a.isCustom !== b.isCustom) return a.isCustom ? -1 : 1;
          return tb - ta || a.name.localeCompare(b.name);
        }
        return a.name.localeCompare(b.name);
      });
      return [
        {
          category: `Pack: ${selectedPack.name}`,
          baseCategory: selectedPack.name,
          packId: selectedPack.id,
          items: sortedPackItems,
          subCats: Array.from(new Set(sortedPackItems.map((a) => a.category).filter(Boolean))),
          isEmptyCustom: false,
        },
      ];
    }

    return cats
      .flatMap((cat) => {
        const items = filteredAssets
          .filter((a) => a.category === cat)
          .slice()
          .sort((a, b) => {
            const ta = a.createdAt ?? 0;
            const tb = b.createdAt ?? 0;
            if (sortOrder === 'newest') return tb - ta || a.name.localeCompare(b.name);
            if (sortOrder === 'oldest') return ta - tb || a.name.localeCompare(b.name);
            if (sortOrder === 'custom_first') {
              if (a.isCustom !== b.isCustom) return a.isCustom ? -1 : 1;
              return tb - ta || a.name.localeCompare(b.name);
            }
            return a.name.localeCompare(b.name);
          });
        if (items.length === 0) {
          const isEmptyCustom = !ASSET_CATEGORIES.includes(cat);
          const structSubs = folderStruct.subCategoriesByCategory[cat] || [];
          return [{ category: cat, baseCategory: cat, items: [], subCats: structSubs, isEmptyCustom }];
        }
        return partitionCategoryIntoSets(cat, items, MAX_ASSETS_PER_FOLDER).map((set) => ({
          category: set.folderName,
          baseCategory: set.baseCategory,
          items: set.items,
          subCats: Array.from(new Set(set.items.map((a) => a.subCategory).filter(Boolean))),
          isEmptyCustom: false,
        }));
      })
      .filter((f) => f.items.length > 0 || (!hasNarrowFilter && !ASSET_CATEGORIES.includes(f.baseCategory)));
  }, [
    folderStruct,
    filteredAssets,
    selectedCategory,
    selectedSubCategory,
    selectedTag,
    scopeFilter,
    sortOrder,
    query,
    selectedPack,
    packPickMode,
    showPacksView,
    storyPacks,
    catalog,
  ]);

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    setFolderErr('');
    const cat = newCategoryName.trim();
    const sub = newSubCategoryName.trim();
    if (!cat) {
      setFolderErr('Enter a Category Folder name.');
      return;
    }
    createCustomFolder(cat, sub);
    setFolderTick((n) => n + 1);
    setSelectedCategory(cat);
    setSelectedSubCategory('All');
    setNewCategoryName('');
    setNewSubCategoryName('');
    setShowFolderForm(false);
    onFoldersChanged?.();
  };

  const handleAssetHoverEnter = (item: StudioAsset, e: React.MouseEvent<HTMLElement>) => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    hoverTimerRef.current = setTimeout(() => {
      setHoveredAsset(item);
      setHoverRect(rect);
    }, 180);
  };

  const handleAssetHoverLeave = () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setHoveredAsset(null);
    setHoverRect(null);
  };

  return (
    <div className="flex flex-col gap-3.5 h-full min-h-0 max-w-[1440px] w-full mx-auto">
      {/* Header & Unified Filter Bar + Folder Creator */}
      <div className="rounded-[26px] border border-zinc-200/80 dark:border-white/15 bg-white/80 dark:bg-[#141722]/75 backdrop-blur-xl px-5 py-3.5 shadow-sm space-y-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 text-sm font-bold text-zinc-950 dark:text-white">
              <FolderOpen className="h-4 w-4 text-amber-500 dark:text-[#F5CE4E]" />
              Folder-Card Asset Library
            </div>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {filteredAssets.length} of {catalog.length} assets across {folderStruct.categories.length} folders &bull; {enabledAssetIds.length} active in scene
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, sub-category, tag..."
                className="w-48 rounded-full border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0D0F17] pl-8 pr-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-[#F5CE4E] focus:outline-none"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0D0F17] px-3 py-1">
              <Filter className="h-3 w-3 text-zinc-400" />
              <select
                value={selectedTag}
                onChange={(e) => setSelectedTag(e.target.value)}
                aria-label="Filter by tag"
                className="bg-transparent text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none"
              >
                <option value="All" className="bg-[#0D0F17]">All Tags</option>
                {allTags.map((t) => (
                  <option key={t} value={t} className="bg-[#0D0F17]">
                    #{t}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value as 'all' | 'active' | 'custom')}
              aria-label="Filter by status"
              className="rounded-full border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0D0F17] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none"
            >
              <option value="all">All Assets</option>
              <option value="active">In Scene Only</option>
              <option value="custom">Custom Saved Only</option>
            </select>

            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest' | 'custom_first' | 'name_asc')}
              aria-label="Sort assets"
              className="rounded-full border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0D0F17] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none"
            >
              <option value="newest">Sort: Newest First</option>
              <option value="oldest">Sort: Oldest First</option>
              <option value="custom_first">Sort: Custom First</option>
              <option value="name_asc">Sort: Name A–Z</option>
            </select>

            <button
              type="button"
              onClick={() => setStarredOnly((v) => !v)}
              title="Show only Starred RAG Reference assets used to guide new AI asset generation"
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                starredOnly
                  ? 'border-[#F5CE4E] bg-[#F5CE4E]/20 text-amber-700 dark:text-[#F5CE4E]'
                  : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0D0F17] text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E]'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${starredOnly || starredIds.size > 0 ? 'fill-[#F5CE4E] text-[#F5CE4E]' : ''}`} />
              Refs ({starredIds.size})
            </button>

            <button
              type="button"
              onClick={() => {
                setShowPacksView((v) => {
                  const next = !v;
                  if (next) {
                    setSelectedPackId('');
                    setPackPickMode(false);
                    setSelectedCategory('All');
                    setSelectedSubCategory('All');
                    setSelectedTag('All');
                    setScopeFilter('all');
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                showPacksView
                  ? 'border-[#0A0B0E] bg-[#0A0B0E] text-white dark:border-[#F5CE4E] dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                  : 'border-zinc-200 dark:border-white/15 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-800 dark:text-zinc-200 hover:border-[#F5CE4E]'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5 text-amber-500 dark:text-[#F5CE4E]" />
              Packs ({storyPacks.length})
            </button>

            <WarmTooltip content="Create a new Category Folder or Sub-Category" side="bottom">
              <button
                type="button"
                onClick={() => {
                  setShowFolderForm((v) => !v);
                  if (!newCategoryName && selectedCategory !== 'All') {
                    setNewCategoryName(selectedCategory);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-white/15 bg-[#F4F6FA] dark:bg-[#11131A] px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[#F5CE4E]"
              >
                <FolderPlus className="h-3.5 w-3.5 text-[#F5CE4E]" />
                New Folder
              </button>
            </WarmTooltip>

            <WarmTooltip content="Open Asset Lab to build & save a brand-new canvas asset" side="bottom">
              <button
                type="button"
                onClick={() =>
                  onOpenSandboxForAsset({
                    id: '',
                    name: '',
                    category: selectedCategory === 'All' ? 'Weapons' : selectedCategory,
                    subCategory: selectedSubCategory === 'All' ? 'General' : selectedSubCategory,
                    tags: [],
                    gripType: 'single_hand',
                    anchor: 'primaryGrip',
                    supportedActions: [],
                    moods: ['forest_calm', 'horror', 'fantasy'],
                    description: '',
                    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
                    isCustom: true,
                    drawCode: '',
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] px-3.5 py-1.5 text-xs font-semibold text-white dark:text-[#0A0B0E] hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                New Asset
              </button>
            </WarmTooltip>
          </div>
        </div>

        {/* Story Packs Strip */}
        {storyPacks.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mr-1">
              Story Packs:
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedPackId('');
                setShowPacksView(false);
                setPackPickMode(false);
              }}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border transition-colors ${
                !selectedPackId && !showPacksView
                  ? 'border-[#0A0B0E] bg-[#0A0B0E] text-white dark:border-[#F5CE4E] dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                  : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300'
              }`}
            >
              All ({catalog.length})
            </button>
            {storyPacks.map((pack) => {
              const active = selectedPackId === pack.id;
              return (
                <div key={pack.id} className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] pl-2.5 pr-1.5 py-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (active) {
                        setSelectedPackId('');
                        setPackPickMode(false);
                      } else {
                        setSelectedPackId(pack.id);
                        setShowPacksView(true);
                        setPackPickMode(pack.assetIds.length === 0);
                        setSelectedCategory('All');
                        setSelectedSubCategory('All');
                        setSelectedTag('All');
                        setScopeFilter('all');
                      }
                    }}
                    className={`text-[11px] font-semibold ${active ? 'text-amber-600 dark:text-[#F5CE4E]' : 'text-zinc-700 dark:text-zinc-200'}`}
                  >
                    {pack.name} ({pack.assetIds.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = deleteStoryPack(pack.id);
                      setStoryPacks(next);
                      if (selectedPackId === pack.id) setSelectedPackId('');
                    }}
                    aria-label={`Delete pack ${pack.name}`}
                    className="text-[10px] text-zinc-400 hover:text-red-400 px-1"
                  >
                    ×
                  </button>
                </div>
              );
            })}
            {selectedPack && (
              <button
                type="button"
                onClick={() => setPackPickMode((v) => !v)}
                className={`ml-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border transition-colors ${
                  packPickMode
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                    : 'border-amber-400/50 bg-amber-500/10 text-amber-500 dark:text-[#F5CE4E]'
                }`}
              >
                {packPickMode ? `Done Picking (${selectedPack.assetIds.length} in Pack)` : `+ Add Assets to ${selectedPack.name}`}
              </button>
            )}
          </div>
        )}

        {/* Collapsible New Category / Sub-Category Drawer */}
        {showFolderForm && (
          <form
            onSubmit={handleCreateFolder}
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#F5CE4E]/35 bg-[#F8FAFC] dark:bg-[#0D1018] p-2.5"
          >
            <input
              type="text"
              list="studio-existing-categories"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="Category Folder (new or existing)..."
              className="flex-1 min-w-[180px] rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#11131A] px-3 py-1.5 text-xs focus:border-[#F5CE4E] focus:outline-none"
            />
            <datalist id="studio-existing-categories">
              {folderStruct.categories.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
            <input
              type="text"
              value={newSubCategoryName}
              onChange={(e) => setNewSubCategoryName(e.target.value)}
              placeholder="Sub-Category (optional, e.g. Drones)"
              className="flex-1 min-w-[180px] rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#11131A] px-3 py-1.5 text-xs focus:border-[#F5CE4E] focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] px-3.5 py-1.5 text-xs font-bold text-white dark:text-[#0A0B0E]"
            >
              <Check className="h-3.5 w-3.5" />
              Save Folder
            </button>
            {folderErr && <span className="text-xs text-red-400">{folderErr}</span>}
          </form>
        )}

        {/* Category Pills + Optional Sub-Category Strip */}
        <div className="space-y-1.5 pt-2 border-t border-zinc-200/70 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-1.5">
            {['All', ...visibleCategories].map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat);
                    setSelectedSubCategory('All');
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                    active
                      ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E] shadow-sm'
                      : 'border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-600 dark:text-zinc-300 hover:border-zinc-400'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {selectedCategory !== 'All' && activeSubCategories.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-mono uppercase text-zinc-400 pr-1">Sub-Categories:</span>
              {['All', ...activeSubCategories].map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setSelectedSubCategory(sub)}
                  className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold transition-colors ${
                    selectedSubCategory === sub
                      ? 'bg-emerald-500 text-white'
                      : 'border border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-300 hover:border-emerald-400'
                  }`}
                >
                  {sub === 'All' ? 'All Sub-Categories' : sub}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Folder-Card Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-4">
        {groupedFolders.length === 0 ? (
          <div className="rounded-[26px] border border-zinc-200/80 dark:border-white/15 bg-white/75 dark:bg-[#141722]/70 p-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
            No assets matched your filter. Try resetting filters or create a new asset in Asset Lab.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {groupedFolders.map((folder, idx) => (
              <CurvedPocketCard
                key={folder.category}
                tone={CATEGORY_TONE[folder.baseCategory] || EXTRA_TONES[idx % EXTRA_TONES.length]}
                delay={idx * 0.04}
                title={folder.category}
                subtitle={`Sub-categories: ${folder.subCats.join(' · ') || 'Custom'}`}

                slices={folder.items.map((item) => {
                  const isEnabled = enabledSet.has(item.id);
                  return {
                    id: item.id,
                    badgeText: item.isCustom ? 'JS' : item.subCategory.slice(0, 2).toUpperCase(),
                    badgeBg: isEnabled ? 'bg-emerald-500' : 'bg-zinc-700',
                    label: item.name,
                    meta: `${item.subCategory} · ${item.anchor}`,
                    onClick: () => onToggleAsset(item.id),
                    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => handleAssetHoverEnter(item, e),
                    onMouseLeave: handleAssetHoverLeave,
                    action: (
                      <div className="flex items-center gap-1">
                        <WarmTooltip
                          content={
                            starredIds.has(item.id)
                              ? 'Unstar RAG reference'
                              : `Star ${item.name} as RAG reference for new AI asset generation`
                          }
                          side="top"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setStarredIds(new Set(toggleRagReferenceAsset(item.id)));
                            }}
                            aria-label="Toggle RAG Reference Star"
                            className={`flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
                              starredIds.has(item.id)
                                ? 'border-[#F5CE4E] bg-[#F5CE4E]/20 text-[#F5CE4E]'
                                : 'border-zinc-200 dark:border-white/15 bg-zinc-100 dark:bg-[#11131A] text-zinc-500 dark:text-zinc-400 hover:border-[#F5CE4E]'
                            }`}
                          >
                            <Star className={`h-3 w-3 ${starredIds.has(item.id) ? 'fill-[#F5CE4E]' : ''}`} />
                          </button>
                        </WarmTooltip>
                        <WarmTooltip content={`Inspect & tune ${item.name} in Asset Lab`} side="top">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenSandboxForAsset(item);
                            }}
                            aria-label="Inspect / Edit in Asset Lab"
                            className="flex h-6 w-6 items-center justify-center rounded-full border border-zinc-200 dark:border-white/15 bg-zinc-100 dark:bg-[#11131A] text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E]"
                          >
                            <Wrench className="h-3 w-3" />
                          </button>
                        </WarmTooltip>
                        <HoldButton
                          compact
                          holdMs={750}
                          label={`Hold to delete ${item.name}`}
                          onConfirm={() => onDeleteCustomAsset(item.id)}
                        />
                        <div className="relative" onClick={(e) => e.stopPropagation()}>
                          <WarmTooltip content={`Add or remove ${item.name} from a Story Pack`} side="top">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInlinePackName('');
                                if (openPackMenuAssetId === item.id) {
                                  setOpenPackMenuAssetId(null);
                                  setPackMenuAnchor(null);
                                } else {
                                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                                  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
                                  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
                                  const left = Math.max(12, Math.min(vw - 240, rect.right - 224));
                                  const top = rect.bottom + 220 > vh ? Math.max(12, rect.top - 220) : rect.bottom + 6;
                                  setPackMenuAnchor({ top, left });
                                  setOpenPackMenuAssetId(item.id);
                                }
                              }}
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border transition-colors ${
                                storyPacks.some((p) => p.assetIds.includes(item.id))
                                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-500 dark:text-[#F5CE4E]'
                                  : 'border-zinc-200 dark:border-white/15 bg-zinc-100 dark:bg-[#11131A] text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E]'
                              }`}
                            >
                              {(() => {
                                const cnt = storyPacks.filter((p) => p.assetIds.includes(item.id)).length;
                                return cnt > 0 ? `Pack (${cnt})` : '+ Pack';
                              })()}
                            </button>
                          </WarmTooltip>
                        </div>
                        <WarmTooltip content={isEnabled ? `Remove ${item.name}` : `Add ${item.name} to scene`} side="top">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleAsset(item.id);
                            }}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                              isEnabled
                                ? 'bg-emerald-500 text-white'
                                : 'bg-zinc-200 dark:bg-white/10 text-zinc-700 dark:text-zinc-200'
                            }`}
                          >
                            {isEnabled && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                            {isEnabled ? 'In Scene' : 'Add'}
                          </button>
                        </WarmTooltip>
                      </div>
                    ),
                  };
                })}
                footerLeft={`${folder.items.length} item${folder.items.length === 1 ? '' : 's'}`}
                footerRight={`${folder.items.filter((i) => enabledSet.has(i.id)).length}/${folder.items.length} active`}
                actions={
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSandboxForAsset({
                          id: '',
                          name: '',
                          category: folder.baseCategory,
                          subCategory: folder.subCats[0] || 'General',
                          tags: [],
                          gripType: 'single_hand',
                          anchor: 'primaryGrip',
                          supportedActions: [],
                          moods: ['forest_calm', 'horror', 'fantasy'],
                          description: '',
                          transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
                          isCustom: true,
                          drawCode: '',
                        })
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#1A1D27] px-3 py-1.5 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[#F5CE4E]"
                    >
                      <Plus className="h-3.5 w-3.5 text-[#F5CE4E]" />
                      New Asset in {folder.baseCategory}
                    </button>
                    {(folder.isEmptyCustom || Boolean((folder as { packId?: string }).packId)) && (
                      <HoldButton
                        compact
                        holdMs={750}
                        label={
                          (folder as { packId?: string }).packId
                            ? `Hold to delete pack ${folder.baseCategory}`
                            : `Hold to delete empty folder ${folder.category}`
                        }
                        onConfirm={() => {
                          const pId = (folder as { packId?: string }).packId;
                          if (pId) {
                            const next = deleteStoryPack(pId);
                            setStoryPacks(next);
                            if (selectedPackId === pId) setSelectedPackId('');
                            setPackPickMode(false);
                          } else {
                            deleteCustomFolder(folder.category);
                            setFolderTick((n) => n + 1);
                            if (selectedCategory === folder.category) setSelectedCategory('All');
                            onFoldersChanged?.();
                          }
                        }}
                      />
                    )}
                  </div>
                }
              />
            ))}
          </div>
        )}
      </div>

      {/* Floating Hover Preview — fixed overlay, portal-free */}
      <AssetHoverPreview
        asset={hoveredAsset}
        anchorRect={hoverRect}
        catalogForRender={catalog}
      />

      {/* Portaled Assign-to-Story-Pack Popover (never clipped by folder pockets) */}
      {openPackMenuAssetId && packMenuAnchor && typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120]"
            onClick={() => {
              setOpenPackMenuAssetId(null);
              setPackMenuAnchor(null);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ top: packMenuAnchor.top, left: packMenuAnchor.left }}
              className="fixed w-56 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#121520] p-2.5 shadow-2xl space-y-1.5"
            >
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 px-1">
                <span>Assign to Story Pack</span>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPackMenuAssetId(null);
                    setPackMenuAnchor(null);
                  }}
                  className="text-zinc-400 hover:text-zinc-200 px-1"
                >
                  ×
                </button>
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1">
                {storyPacks.length === 0 ? (
                  <div className="px-1.5 py-1 text-[10.5px] text-zinc-400">
                    No packs yet — create one below.
                  </div>
                ) : (
                  storyPacks.map((pack) => {
                    const inPack = pack.assetIds.includes(openPackMenuAssetId);
                    return (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() => {
                          const updated = inPack
                            ? removeAssetFromStoryPack(pack.id, openPackMenuAssetId)
                            : addAssetToStoryPack(pack.id, openPackMenuAssetId);
                          setStoryPacks(updated);
                          setOpenPackMenuAssetId(null);
                          setPackMenuAnchor(null);
                        }}
                        className={`w-full flex items-center justify-between rounded-lg px-2 py-1 text-left text-[11px] font-semibold transition-colors ${
                          inPack
                            ? 'bg-amber-500/15 text-amber-500 dark:text-[#F5CE4E]'
                            : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5'
                        }`}
                      >
                        <span className="truncate">{pack.name} ({pack.assetIds.length})</span>
                        <span className="ml-1 shrink-0">{inPack ? '✓' : '+'}</span>
                      </button>
                    );
                  })
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const nm = inlinePackName.trim();
                  if (!nm || !openPackMenuAssetId) return;
                  saveStoryPack({ name: nm, strictMode: true, assetIds: [openPackMenuAssetId] });
                  setStoryPacks(getStoryPacks());
                  setInlinePackName('');
                  setOpenPackMenuAssetId(null);
                  setPackMenuAnchor(null);
                }}
                className="flex items-center gap-1 pt-1 border-t border-zinc-200/70 dark:border-white/10"
              >
                <input
                  type="text"
                  value={inlinePackName}
                  onChange={(e) => setInlinePackName(e.target.value)}
                  placeholder="New pack name..."
                  className="flex-1 min-w-0 rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-[#08090F] px-2 py-1 text-[10.5px] text-zinc-800 dark:text-zinc-100 focus:outline-none focus:border-[#F5CE4E]"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#0A0B0E] dark:bg-[#F5CE4E] px-2 py-1 text-[10px] font-bold text-white dark:text-[#0A0B0E]"
                >
                  Create
                </button>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
