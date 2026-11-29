import { useMemo, useState } from 'react';
import {
  Check,
  Filter,
  FolderOpen,
  FolderPlus,
  Plus,
  Search,
  Wrench,
} from 'lucide-react';
import {
  ASSET_CATEGORIES,
  createCustomFolder,
  deleteCustomFolder,
  getFolderStructure,
  type StudioAsset,
} from '../procedural/assets/assetRegistry.js';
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
  'Companions & Mounts': 'amber',
  'Weapons & Tools': 'pink',
  'Lighting & Props': 'sky',
  'Packs & Gear': 'emerald',
  Costumes: 'slate',
  'Characters & NPCs': 'sky',
  'Backgrounds & Worlds': 'emerald',
  'Effects & Overlays': 'amber',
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
  const [query, setQuery] = useState('');

  const [folderTick, setFolderTick] = useState(0);
  const [showFolderForm, setShowFolderForm] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newSubCategoryName, setNewSubCategoryName] = useState('');
  const [folderErr, setFolderErr] = useState('');

  const enabledSet = useMemo(() => new Set(enabledAssetIds), [enabledAssetIds]);
  const folderStruct = useMemo(
    () => getFolderStructure(catalog),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalog, folderTick]
  );

  const activeSubCategories = useMemo(() => {
    if (selectedCategory === 'All') return [];
    return folderStruct.subCategoriesByCategory[selectedCategory] || [];
  }, [folderStruct, selectedCategory]);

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

  const filteredAssets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((a) => {
      if (selectedCategory !== 'All' && a.category !== selectedCategory) return false;
      if (selectedSubCategory !== 'All' && (a.subCategory || 'Custom') !== selectedSubCategory) {
        return false;
      }
      if (selectedTag !== 'All' && !(a.tags || []).includes(selectedTag)) return false;
      if (scopeFilter === 'active' && !enabledSet.has(a.id)) return false;
      if (scopeFilter === 'custom' && !a.isCustom) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.subCategory.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        (a.tags || []).some((t) => t.includes(q))
      );
    });
  }, [catalog, selectedCategory, selectedSubCategory, selectedTag, scopeFilter, enabledSet, query]);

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

    return cats
      .map((cat) => {
        const items = filteredAssets.filter((a) => a.category === cat);
        const structSubs = folderStruct.subCategoriesByCategory[cat] || [];
        const subCats = Array.from(new Set([...structSubs, ...items.map((a) => a.subCategory)]));
        const isEmptyCustom = items.length === 0 && !ASSET_CATEGORIES.includes(cat);
        return { category: cat, items, subCats, isEmptyCustom };
      })
      .filter((f) => f.items.length > 0 || (!hasNarrowFilter && !ASSET_CATEGORIES.includes(f.category)));
  }, [
    folderStruct,
    filteredAssets,
    selectedCategory,
    selectedSubCategory,
    selectedTag,
    scopeFilter,
    query,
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
                    category: selectedCategory === 'All' ? 'Weapons & Tools' : selectedCategory,
                    subCategory: selectedSubCategory === 'All' ? 'Custom' : selectedSubCategory,
                    tags: ['custom'],
                    gripType: 'single_hand',
                    anchor: 'primaryGrip',
                    supportedActions: ['Idle', 'Walk', 'Aim', 'Stand'],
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
            {['All', ...folderStruct.categories].map((cat) => {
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
                tone={CATEGORY_TONE[folder.category] || EXTRA_TONES[idx % EXTRA_TONES.length]}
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
                    action: (
                      <div className="flex items-center gap-1">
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
                        {item.isCustom && (
                          <HoldButton
                            compact
                            holdMs={750}
                            label={`Hold to delete ${item.name}`}
                            onConfirm={() => onDeleteCustomAsset(item.id)}
                          />
                        )}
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
                          category: folder.category,
                          subCategory: folder.subCats[0] || 'Custom',
                          tags: [],
                          gripType: 'single_hand',
                          anchor: 'primaryGrip',
                          supportedActions: ['Idle', 'Walk', 'Aim', 'Stand'],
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
                      New Asset in {folder.category}
                    </button>
                    {folder.isEmptyCustom && (
                      <HoldButton
                        compact
                        holdMs={750}
                        label={`Hold to delete empty folder ${folder.category}`}
                        onConfirm={() => {
                          deleteCustomFolder(folder.category);
                          setFolderTick((n) => n + 1);
                          if (selectedCategory === folder.category) setSelectedCategory('All');
                          onFoldersChanged?.();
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
    </div>
  );
}
