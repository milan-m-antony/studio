/**
 * Structured Asset Metadata & Persistent Folder-Card Asset Registry.
 * Built-in procedural assets, custom-created folders/sub-categories, and user-created
 * Sandbox assets share one unified schema across Stage, Folder Library, Sandbox & AI Director.
 */

const STORAGE_KEY = 'studio_asset_library_v1';
const FOLDERS_STORAGE_KEY = 'studio_custom_folders_v1';

export const ASSET_CATEGORIES = [
  'Companions & Mounts',
  'Weapons & Tools',
  'Lighting & Props',
  'Packs & Gear',
  'Costumes',
  'Characters & NPCs',
  'Backgrounds & Worlds',
  'Effects & Overlays',
];

export const ASSET_ROLES = ['equipment', 'character', 'background', 'overlay'];

export const BUILTIN_ASSETS = [
  {
    id: 'horse',
    name: 'Horse',
    category: 'Companions & Mounts',
    subCategory: 'Mounts',
    tags: ['horse', 'ride', 'riding', 'steed', 'mount', 'travel'],
    gripType: 'mount',
    anchor: 'saddleWorld',
    supportedActions: ['Travel', 'Trot', 'Approach', 'Stand'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Articulated mount with reins and dismount beat in Scene 1.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'horse',
  },
  {
    id: 'dog_companion',
    name: 'Dog Companion',
    category: 'Companions & Mounts',
    subCategory: 'Companions',
    tags: ['dog', 'puppy', 'hound', 'companion', 'pet', 'bark'],
    gripType: 'companion',
    anchor: 'groundWorld',
    supportedActions: ['Walk', 'Trot', 'Spot', 'Stand'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Bounds ahead on the trail, alerts at 3.8s, and celebrates rescue.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'dog',
  },
  {
    id: 'lantern',
    name: 'Lantern',
    category: 'Lighting & Props',
    subCategory: 'Hand Lamps',
    tags: ['lantern', 'lamp', 'light', 'glow', 'flame', 'torch'],
    gripType: 'single_hand',
    anchor: 'handWorld',
    supportedActions: ['Travel', 'Walk', 'Trot', 'Reach', 'Stand'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Swinging brass lantern casting dynamic radial illumination.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'lantern',
  },
  {
    id: 'backpack',
    name: 'Backpack',
    category: 'Packs & Gear',
    subCategory: 'Backpacks',
    tags: ['backpack', 'pack', 'rucksack', 'bag', 'travel'],
    gripType: 'back_pack',
    anchor: 'torsoWorld',
    supportedActions: ['Travel', 'Walk', 'Trot', 'Pull Up', 'Stand'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Field traveler backpack mounted on the helper spine rig.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'backpack',
  },
  {
    id: 'dropped_gear',
    name: 'Dropped Gear',
    category: 'Packs & Gear',
    subCategory: 'Ground Props',
    tags: ['dropped gear', 'gear', 'satchel', 'staff', 'stick'],
    gripType: 'ground_prop',
    anchor: 'groundWorld',
    supportedActions: ['Spot', 'Reach', 'Pull Up'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Walking staff and satchel resting beside the fallen figure.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'dropped_gear',
  },
  {
    id: 'field_shotgun',
    name: 'Ranger Shotgun',
    category: 'Weapons & Tools',
    subCategory: 'Firearms',
    tags: ['shotgun', 'rifle', 'gun', 'weapon', 'aim', 'fire'],
    gripType: 'two_hand_rifle',
    anchor: 'primaryGrip',
    supportedActions: ['Aim', 'Fire', 'Walk', 'Trot', 'Stand'],
    moods: ['horror', 'forest_calm'],
    description: 'Two-handed pump shotgun aligned between primaryGrip, supportGrip, and muzzlePoint.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'shotgun',
  },
  {
    id: 'ranger_hat',
    name: 'Ranger Hat',
    category: 'Costumes',
    subCategory: 'Headwear',
    tags: ['hat', 'ranger', 'cap', 'headwear', 'costume'],
    gripType: 'headwear',
    anchor: 'headWorld',
    supportedActions: ['Idle', 'Walk', 'Trot', 'Aim', 'Stand'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Wide-brim forest ranger hat fitted to headWorld.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'ranger_hat',
  },
  {
    id: 'explorer_scarf',
    name: 'Explorer Scarf',
    category: 'Costumes',
    subCategory: 'Outerwear',
    tags: ['scarf', 'cloak', 'coat', 'cape', 'costume'],
    gripType: 'outerwear',
    anchor: 'torsoWorld',
    supportedActions: ['Idle', 'Walk', 'Trot', 'Aim', 'Stand'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    description: 'Wind-animated scarf draped from the shoulder collar.',
    transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    isCustom: false,
    builtInKind: 'explorer_scarf',
  },
];

export const CHARACTER_SKINS = [
  { id: 'default', label: 'Default Chalk', primary: '#f8fafc', secondary: '#bae6fd' },
  { id: 'gold_ranger', label: 'Gold Ranger', primary: '#fef08a', secondary: '#cbd5e1' },
  { id: 'cyan_neon', label: 'Cyan Runner', primary: '#67e8f9', secondary: '#e2e8f0' },
  { id: 'crimson_hunter', label: 'Crimson Hunter', primary: '#fda4af', secondary: '#f1f5f9' },
  { id: 'emerald_spirit', label: 'Emerald Spirit', primary: '#6ee7b7', secondary: '#ddd6fe' },
];

export function getSkinPreset(skinId) {
  return CHARACTER_SKINS.find((s) => s.id === skinId) || CHARACTER_SKINS[0];
}

const compiledCodeCache = new Map();

export function compileCustomDrawCode(rawCode) {
  const code = String(rawCode || '').trim();
  if (!code) {
    return { fn: null, error: 'Code editor is empty.' };
  }
  if (compiledCodeCache.has(code)) {
    return compiledCodeCache.get(code);
  }

  try {
    const trimmedFnMatch = code.match(/^(?:export\s+)?function\s+draw\s*\(/);
    const body = trimmedFnMatch
      ? `${code}\nreturn draw(ctx, env);`
      : code;
    // eslint-disable-next-line no-new-func
    const runner = new Function(
      'ctx',
      'env',
      'anchors',
      'state',
      'scale',
      't',
      'width',
      'height',
      'groundY',
      'camX',
      'x',
      'y',
      body
    );
    const result = {
      fn: (ctx, env) =>
        runner(
          ctx,
          env,
          env.anchors,
          env.state,
          env.scale,
          env.t,
          env.width,
          env.height,
          env.groundY,
          env.camX,
          env.x,
          env.y
        ),
      error: '',
    };
    compiledCodeCache.set(code, result);
    return result;
  } catch (err) {
    return {
      fn: null,
      error: err instanceof Error ? err.message : 'Syntax error in canvas code.',
    };
  }
}

function readStoredFolders() {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FOLDERS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean = {};
    for (const [cat, subs] of Object.entries(parsed)) {
      const c = String(cat || '').trim();
      if (!c) continue;
      clean[c] = Array.isArray(subs)
        ? Array.from(new Set(subs.map((s) => String(s || '').trim()).filter(Boolean)))
        : [];
    }
    return clean;
  } catch {
    return {};
  }
}

function writeStoredFolders(folderMap) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(folderMap));
}

export function getFolderStructure(catalog = null) {
  const items = Array.isArray(catalog) ? catalog : getAssetCatalog();
  const customMap = readStoredFolders();
  const subCategoriesByCategory = {};
  const categorySet = new Set(ASSET_CATEGORIES);

  for (const cat of ASSET_CATEGORIES) {
    subCategoriesByCategory[cat] = new Set();
  }

  for (const [cat, subs] of Object.entries(customMap)) {
    categorySet.add(cat);
    if (!subCategoriesByCategory[cat]) subCategoriesByCategory[cat] = new Set();
    for (const sub of subs) {
      subCategoriesByCategory[cat].add(sub);
    }
  }

  for (const item of items) {
    const cat = String(item.category || '').trim() || 'Weapons & Tools';
    const sub = String(item.subCategory || '').trim() || 'Custom';
    categorySet.add(cat);
    if (!subCategoriesByCategory[cat]) subCategoriesByCategory[cat] = new Set();
    subCategoriesByCategory[cat].add(sub);
  }

  const outSubs = {};
  for (const [cat, set] of Object.entries(subCategoriesByCategory)) {
    outSubs[cat] = Array.from(set);
  }

  return {
    categories: Array.from(categorySet),
    customCategories: Object.keys(customMap).filter((c) => !ASSET_CATEGORIES.includes(c)),
    subCategoriesByCategory: outSubs,
  };
}

export function createCustomFolder(categoryName, subCategoryName = '') {
  const cat = String(categoryName || '').trim();
  if (!cat) {
    throw new Error('Category folder name is required.');
  }
  const sub = String(subCategoryName || '').trim();
  const map = readStoredFolders();
  const existingSubs = new Set(map[cat] || []);
  if (sub) existingSubs.add(sub);
  map[cat] = Array.from(existingSubs);
  writeStoredFolders(map);
  return getFolderStructure();
}

export function deleteCustomFolder(categoryName, subCategoryName = '') {
  const cat = String(categoryName || '').trim();
  if (!cat) return getFolderStructure();
  const sub = String(subCategoryName || '').trim();
  const map = readStoredFolders();

  if (sub) {
    if (map[cat]) {
      map[cat] = map[cat].filter((s) => s !== sub);
      if (map[cat].length === 0 && ASSET_CATEGORIES.includes(cat)) {
        delete map[cat];
      }
    }
  } else {
    delete map[cat];
  }
  writeStoredFolders(map);
  return getFolderStructure();
}

function readStoredCustomAssets() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string');
  } catch {
    return [];
  }
}

function writeStoredCustomAssets(customAssets) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(customAssets));
}

export function getAssetCatalog() {
  const custom = readStoredCustomAssets();
  const byId = new Map();
  for (const asset of BUILTIN_ASSETS) {
    byId.set(asset.id, asset);
  }
  for (const asset of custom) {
    byId.set(asset.id, {
      ...asset,
      assetRole: ASSET_ROLES.includes(asset.assetRole) ? asset.assetRole : 'equipment',
      isCustom: true,
      transform: {
        offsetX: Number(asset?.transform?.offsetX) || 0,
        offsetY: Number(asset?.transform?.offsetY) || 0,
        scale: Number(asset?.transform?.scale) > 0 ? Number(asset.transform.scale) : 1,
        rotationDeg: Number(asset?.transform?.rotationDeg) || 0,
      },
      tags: Array.isArray(asset.tags) ? asset.tags : [],
      supportedActions: Array.isArray(asset.supportedActions) ? asset.supportedActions : ['Idle', 'Walk', 'Stand'],
      moods: Array.isArray(asset.moods) ? asset.moods : ['forest_calm', 'horror', 'fantasy'],
    });
  }
  return Array.from(byId.values());
}

export function saveCustomAsset(assetInput) {
  const name = String(assetInput?.name || '').trim();
  if (!name) {
    throw new Error('Asset name is required.');
  }
  const compiled = compileCustomDrawCode(assetInput.drawCode);
  if (compiled.error || !compiled.fn) {
    throw new Error(`Invalid canvas drawing code: ${compiled.error}`);
  }

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'custom_asset';

  const id = assetInput.id && assetInput.isCustom ? assetInput.id : `custom_${slug}_${Date.now().toString(36)}`;
  const tags = Array.isArray(assetInput.tags)
    ? assetInput.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
    : String(assetInput.tags || '')
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

  if (!tags.includes(name.toLowerCase())) {
    tags.unshift(name.toLowerCase());
  }

  const category = String(assetInput.category || '').trim() || 'Weapons & Tools';
  const subCategory = String(assetInput.subCategory || 'Custom').trim() || 'Custom';

  // Ensure custom category/sub-category folder is also registered in folder structure
  createCustomFolder(category, subCategory);

  const saved = {
    id,
    name,
    assetRole: ASSET_ROLES.includes(assetInput.assetRole) ? assetInput.assetRole : 'equipment',
    category,
    subCategory,
    tags,
    gripType: String(assetInput.gripType || 'single_hand'),
    anchor: String(assetInput.anchor || 'primaryGrip'),
    supportedActions: Array.isArray(assetInput.supportedActions) && assetInput.supportedActions.length
      ? assetInput.supportedActions
      : ['Idle', 'Walk', 'Trot', 'Aim', 'Fire', 'Stand'],
    moods: Array.isArray(assetInput.moods) && assetInput.moods.length
      ? assetInput.moods
      : ['forest_calm', 'horror', 'fantasy'],
    description: String(assetInput.description || 'Custom procedural canvas asset created in Asset Lab.').trim(),
    transform: {
      offsetX: Number(assetInput?.transform?.offsetX) || 0,
      offsetY: Number(assetInput?.transform?.offsetY) || 0,
      scale: Number(assetInput?.transform?.scale) > 0 ? Number(assetInput.transform.scale) : 1,
      rotationDeg: Number(assetInput?.transform?.rotationDeg) || 0,
    },
    drawCode: String(assetInput.drawCode),
    isCustom: true,
  };

  const existing = readStoredCustomAssets().filter((item) => item.id !== saved.id);
  existing.push(saved);
  writeStoredCustomAssets(existing);
  return saved;
}

export function deleteCustomAsset(assetId) {
  const next = readStoredCustomAssets().filter((item) => item.id !== assetId);
  writeStoredCustomAssets(next);
  return getAssetCatalog();
}

export function clearCustomAssets() {
  writeStoredCustomAssets([]);
  return getAssetCatalog();
}

export function exportCustomAssetsJson() {
  return JSON.stringify(readStoredCustomAssets(), null, 2);
}

export function importCustomAssetsJson(rawText) {
  const parsed = JSON.parse(String(rawText || ''));
  if (!Array.isArray(parsed)) {
    throw new Error('Asset library JSON must be an array of asset objects.');
  }
  const existing = readStoredCustomAssets();
  const byId = new Map(existing.map((a) => [a.id, a]));
  for (const item of parsed) {
    if (!item || typeof item !== 'object' || !item.name || !item.drawCode) continue;
    const saved = saveCustomAsset({ ...item, isCustom: true });
    byId.set(saved.id, saved);
  }
  return getAssetCatalog();
}
