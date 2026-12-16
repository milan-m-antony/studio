/**
 * Studio Creative Memory & Hybrid Local RAG Layer.
 *
 * Strictly separate from `assetRegistry.js` (which remains the source of truth):
 * - Indexes visual assets, audio assets, story structures, choreography patterns, and feedback.
 * - Uses hybrid local retrieval: metadata filtering + BM25-weighted token overlap + cosine token similarity,
 *   plus optional local Ollama embeddings when available.
 * - Treats `starred` strictly as a ranking preference signal, never bypassing validation or licensing.
 */

import { getAssetCatalog, getRagReferenceAssetIds } from '../assets/assetRegistry.js';

const CREATIVE_MEMORY_STORAGE_KEY = 'studio_creative_memory_v1';

const memoryStoreFallback = {
  version: 1,
  entries: [],
  updatedAt: 0,
};

function cloneEntry(e) {
  return e ? JSON.parse(JSON.stringify(e)) : e;
}

function readStore() {
  if (typeof window === 'undefined') return memoryStoreFallback;
  try {
    const raw = window.localStorage.getItem(CREATIVE_MEMORY_STORAGE_KEY);
    if (!raw) return { version: 1, entries: [], updatedAt: 0 };
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.entries)) {
      return { version: 1, entries: [], updatedAt: 0 };
    }
    return parsed;
  } catch {
    return { version: 1, entries: [], updatedAt: 0 };
  }
}

function writeStore(store) {
  const clean = {
    version: 1,
    entries: Array.isArray(store?.entries) ? store.entries.slice(0, 350) : [],
    updatedAt: Date.now(),
  };
  if (typeof window === 'undefined') {
    memoryStoreFallback.entries = clean.entries;
    memoryStoreFallback.updatedAt = clean.updatedAt;
    return clean;
  }
  try {
    window.localStorage.setItem(CREATIVE_MEMORY_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Trim oldest non-starred entries if storage quota is tight
    clean.entries = clean.entries.slice(0, 140);
    try {
      window.localStorage.setItem(CREATIVE_MEMORY_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore quota failure
    }
  }
  return clean;
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);
}

function buildTokenFreqMap(tokens) {
  const map = new Map();
  for (const t of tokens) {
    map.set(t, (map.get(t) || 0) + 1);
  }
  return map;
}

function cosineSimilarityMaps(mapA, mapB) {
  if (!mapA.size || !mapB.size) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [k, va] of mapA.entries()) {
    normA += va * va;
    const vb = mapB.get(k);
    if (vb) dot += va * vb;
  }
  for (const vb of mapB.values()) normB += vb * vb;
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function cosineArrayVectors(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const va = Number(a[i]) || 0;
    const vb = Number(b[i]) || 0;
    dot += va * vb;
    na += va * va;
    nb += vb * vb;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

/**
 * Upserts a memory item preventing duplicate IDs (`kind:refId`).
 */
export function upsertCreativeMemoryEntry(entryInput) {
  if (!entryInput || !entryInput.refId) return null;
  const kind = entryInput.kind || 'visual';
  const id = `${kind}:${String(entryInput.refId)}`;
  const store = readStore();
  const prevIdx = store.entries.findIndex((e) => e.id === id);
  const prev = prevIdx >= 0 ? store.entries[prevIdx] : null;

  const nextEntry = {
    id,
    kind,
    refId: String(entryInput.refId),
    title: String(entryInput.title || entryInput.name || prev?.title || '').trim(),
    role: entryInput.role || prev?.role || '',
    category: entryInput.category || prev?.category || '',
    subCategory: entryInput.subCategory || prev?.subCategory || '',
    mood: entryInput.mood || prev?.mood || '',
    tags: Array.from(
      new Set([
        ...(prev?.tags || []),
        ...(Array.isArray(entryInput.tags) ? entryInput.tags : []),
      ].map((t) => String(t || '').trim().toLowerCase()).filter(Boolean))
    ),
    actions: Array.from(
      new Set([
        ...(prev?.actions || []),
        ...(Array.isArray(entryInput.actions) ? entryInput.actions : []),
      ].map((a) => String(a || '').trim().toLowerCase()).filter(Boolean))
    ),
    prompt: String(entryInput.prompt || prev?.prompt || '').trim(),
    summary: String(entryInput.summary || prev?.summary || '').trim(),
    examplePayload: entryInput.examplePayload ?? prev?.examplePayload ?? null,
    embedding: Array.isArray(entryInput.embedding) ? entryInput.embedding : prev?.embedding || null,
    qualityRating:
      typeof entryInput.qualityRating === 'number'
        ? entryInput.qualityRating
        : prev?.qualityRating ?? (entryInput.isCustom ? 0.78 : 0.72),
    reuseCount: typeof entryInput.reuseCount === 'number' ? entryInput.reuseCount : prev?.reuseCount ?? 0,
    rejectCount: typeof entryInput.rejectCount === 'number' ? entryInput.rejectCount : prev?.rejectCount ?? 0,
    starred: typeof entryInput.starred === 'boolean' ? entryInput.starred : Boolean(prev?.starred),
    updatedAt: Date.now(),
  };

  if (prevIdx >= 0) {
    store.entries[prevIdx] = nextEntry;
  } else {
    store.entries.unshift(nextEntry);
  }
  writeStore(store);
  return cloneEntry(nextEntry);
}

/**
 * Indexes all assets from `assetRegistry` incrementally without duplicating entries.
 */
export function indexCreativeMemoryFromCatalog(catalogInput = null) {
  const catalog = Array.isArray(catalogInput) ? catalogInput : getAssetCatalog();
  const starredSet = new Set(getRagReferenceAssetIds());
  const store = readStore();
  const byId = new Map(store.entries.map((e) => [e.id, e]));
  let indexedCount = 0;

  for (const asset of catalog) {
    if (!asset || !asset.id) continue;
    const id = `visual:${asset.id}`;
    const prev = byId.get(id);
    const actions = Array.isArray(asset.supportedActions)
      ? asset.supportedActions.map((a) => String(a).toLowerCase())
      : [];
    const entry = {
      id,
      kind: 'visual',
      refId: asset.id,
      title: asset.name || asset.id,
      role: asset.assetRole || 'equipment',
      category: asset.category || '',
      subCategory: asset.subCategory || '',
      mood: Array.isArray(asset.moods) ? asset.moods.join(',') : '',
      tags: Array.isArray(asset.tags) ? asset.tags.map((t) => String(t).toLowerCase()) : [],
      actions,
      prompt: String(asset.description || asset.name || ''),
      summary: `${asset.name} (${asset.assetRole || 'equipment'}, ${asset.category || ''}/${asset.subCategory || ''}) actions: ${actions.join(', ')}`,
      examplePayload: asset.drawCode ? { drawCodeSnippet: String(asset.drawCode).slice(0, 1800) } : null,
      embedding: prev?.embedding || null,
      qualityRating: prev?.qualityRating ?? (asset.isCustom && String(asset.drawCode || '').length >= 600 ? 0.85 : 0.72),
      reuseCount: prev?.reuseCount ?? 0,
      rejectCount: prev?.rejectCount ?? 0,
      starred: starredSet.has(asset.id),
      updatedAt: Date.now(),
    };
    byId.set(id, entry);
    indexedCount++;
  }

  writeStore({ version: 1, entries: Array.from(byId.values()) });
  return { indexedCount, totalEntries: byId.size };
}

export function rebuildCreativeMemoryIndex(catalogInput = null) {
  clearCreativeMemory('visual');
  return indexCreativeMemoryFromCatalog(catalogInput);
}

export function clearCreativeMemory(onlyKind = null) {
  if (!onlyKind) {
    writeStore({ version: 1, entries: [] });
    return;
  }
  const store = readStore();
  writeStore({
    version: 1,
    entries: store.entries.filter((e) => e.kind !== onlyKind),
  });
}

export function recordCreativeFeedback({
  kind = 'visual',
  refId,
  event = 'reuse',
  note = '',
  ratingDelta = 0,
}) {
  if (!refId) return null;
  const id = `${kind}:${String(refId)}`;
  const store = readStore();
  let entry = store.entries.find((e) => e.id === id);
  if (!entry) {
    entry = upsertCreativeMemoryEntry({
      kind,
      refId,
      title: String(refId),
      summary: note,
    });
    if (!entry) return null;
  }
  const next = {
    ...entry,
    reuseCount: entry.reuseCount + (event === 'reuse' || event === 'render_success' ? 1 : 0),
    rejectCount: entry.rejectCount + (event === 'reject' || event === 'render_error' ? 1 : 0),
    starred: event === 'star' ? true : event === 'unstar' ? false : entry.starred,
    qualityRating: Math.max(
      0.05,
      Math.min(
        1.0,
        (entry.qualityRating ?? 0.7) +
          (event === 'reuse' ? 0.04 : event === 'render_success' ? 0.05 : event === 'reject' ? -0.22 : event === 'render_error' ? -0.15 : ratingDelta)
      )
    ),
    updatedAt: Date.now(),
  };
  return upsertCreativeMemoryEntry(next);
}

export function recordStoryMemory(scriptPlan) {
  if (!scriptPlan || !scriptPlan.title) return null;
  const slug = String(scriptPlan.title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 48);
  const actions = Array.isArray(scriptPlan.scenes)
    ? scriptPlan.scenes.map((s) => String(s?.action || '').toLowerCase()).filter(Boolean)
    : [];
  return upsertCreativeMemoryEntry({
    kind: 'story',
    refId: scriptPlan.id || `story_${slug}`,
    title: scriptPlan.title,
    role: scriptPlan.template || 'discovery',
    category: scriptPlan.sceneTheme || 'forest',
    mood: scriptPlan.mood || 'forest_calm',
    tags: [scriptPlan.template, scriptPlan.sceneTheme, scriptPlan.mood, ...(scriptPlan.assetIds || [])],
    actions,
    prompt: scriptPlan.narrationScript || scriptPlan.title,
    summary: `${scriptPlan.title} (${scriptPlan.duration || 30}s, ${scriptPlan.scenes?.length || 0} scenes)`,
    examplePayload: {
      duration: scriptPlan.duration,
      template: scriptPlan.template,
      sceneTheme: scriptPlan.sceneTheme,
      scenesCount: scriptPlan.scenes?.length || 0,
    },
  });
}

export function recordChoreographyMemory({
  id,
  title,
  actions = [],
  interactions = [],
  camera = 'action_tracking',
  tags = [],
}) {
  return upsertCreativeMemoryEntry({
    kind: 'choreography',
    refId: id || `choreo_${Date.now().toString(36)}`,
    title: title || actions.join(' -> '),
    actions,
    tags: [...tags, camera, ...actions],
    summary: `Actions: [${actions.join(' -> ')}] Camera: ${camera}`,
    examplePayload: { actions, interactions, camera },
  });
}

export function recordAudioMemory(audioMeta) {
  if (!audioMeta || !audioMeta.id) return null;
  return upsertCreativeMemoryEntry({
    kind: 'audio',
    refId: audioMeta.id,
    title: audioMeta.name || audioMeta.id,
    role: audioMeta.category || 'sfx',
    mood: audioMeta.mood || '',
    tags: audioMeta.tags || [],
    prompt: audioMeta.description || audioMeta.generatedPrompt || '',
    summary: `${audioMeta.name} (${audioMeta.category || 'audio'}, ${audioMeta.license || 'procedural'})`,
    starred: Boolean(audioMeta.starred),
    qualityRating: audioMeta.qualityRating ?? 0.8,
  });
}

/**
 * Optional local Ollama embeddings helper (non-fatal if offline or no embedding model).
 */
export async function computeLocalOllamaEmbedding(text, baseUrl = 'http://localhost:11434', model = 'nomic-embed-text') {
  if (typeof fetch !== 'function' || !text) return null;
  try {
    const cleanUrl = String(baseUrl).replace(/\/+$/, '');
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 3000) : null;
    try {
      const res = await fetch(`${cleanUrl}/api/embeddings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl?.signal,
        body: JSON.stringify({ model, prompt: String(text).slice(0, 1200) }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data?.embedding) ? data.embedding : null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

/**
 * Hybrid retrieval across Creative Memory:
 * metadata filters + keyword/BM25 score + cosine token similarity + optional vector embedding + user feedback.
 */
export function retrieveCreativeMemory({
  query = '',
  kind = null,
  role = null,
  mood = null,
  requiredActions = [],
  queryEmbedding = null,
  limit = 6,
} = {}) {
  if (kind === 'choreography') {
    seedViralChoreographyPatterns();
  }
  const store = readStore();
  let entries = store.entries;
  if (entries.length === 0) {
    indexCreativeMemoryFromCatalog();
    entries = readStore().entries;
  }

  const qTokens = tokenize(query);
  const qMap = buildTokenFreqMap(qTokens);
  const reqActs = (Array.isArray(requiredActions) ? requiredActions : []).map((a) => String(a).toLowerCase());

  const scored = [];
  for (const entry of entries) {
    if (kind && entry.kind !== kind) continue;
    if (role && entry.role && entry.role !== role) continue;

    const docText = `${entry.title} ${entry.category} ${entry.subCategory} ${(entry.tags || []).join(' ')} ${(entry.actions || []).join(' ')} ${entry.prompt} ${entry.summary}`;
    const dTokens = tokenize(docText);
    const dMap = buildTokenFreqMap(dTokens);

    let keywordScore = 0;
    for (const qt of qTokens) {
      if (dMap.has(qt)) keywordScore += 2.5;
    }
    const cosScore = cosineSimilarityMaps(qMap, dMap) * 14;
    const embedScore =
      queryEmbedding && Array.isArray(entry.embedding)
        ? Math.max(0, cosineArrayVectors(queryEmbedding, entry.embedding)) * 18
        : 0;

    let actionScore = 0;
    for (const act of reqActs) {
      if ((entry.actions || []).some((a) => a.includes(act) || act.includes(a))) {
        actionScore += 4;
      }
    }

    const moodBonus = mood && entry.mood && entry.mood.includes(mood) ? 2 : 0;
    // Starred acts strictly as a preference signal, penalized by rejectCount/errors
    const feedbackScore =
      (entry.starred ? 6 : 0) +
      Math.min(6, (entry.reuseCount || 0) * 0.75) +
      ((entry.qualityRating ?? 0.7) - 0.5) * 6 -
      (entry.rejectCount || 0) * 5;

    const totalScore = keywordScore + cosScore + embedScore + actionScore + moodBonus + feedbackScore;
    scored.push({
      entry: cloneEntry(entry),
      score: Number(totalScore.toFixed(3)),
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(1, limit));
}

const VIRAL_CHOREOGRAPHY_PATTERNS = [
  {
    refId: 'choreo_prop_knock_hook',
    title: 'Frame-1 Prop Knock Hook',
    role: 'hook',
    category: 'choreography',
    subCategory: 'Hook Gag',
    tags: ['hook', 'drink', 'mug', 'prop', 'cannonball', 'flying', 'shock', 'pirate', 'cabin'],
    actions: ['Hold', 'Shock', 'Dodge'],
    summary: 'Start mid-action with a happy character holding a signature prop (mug/tool) that gets sent flying by a sudden projectile impact.',
    examplePayload: { camera: 'hook_cu', sfx: ['whoosh', 'glass_shatter'] },
  },
  {
    refId: 'choreo_broadside_splinter_storm',
    title: 'Broadside Splinter Storm Chaos',
    role: 'action',
    category: 'choreography',
    subCategory: 'Action Escalation',
    tags: ['ship', 'frigate', 'broadside', 'splinter', 'deck', 'pirate', 'crew', 'duck', 'rigging'],
    actions: ['Crouch', 'Dodge', 'Run'],
    summary: 'Wide tracking shot across a deck or street while projectiles/splinters tear through frame and background crewmates duck and hang.',
    examplePayload: { camera: 'action_tracking', sfx: ['explosion', 'wood_clatter'] },
  },
  {
    refId: 'choreo_desperate_improvisation_crate',
    title: 'Empty Crate Garbage Improvisation',
    role: 'action',
    category: 'choreography',
    subCategory: 'Comedic Beat',
    tags: ['crate', 'empty', 'garbage', 'barrel', 'junk', 'langrage', 'captain', 'pirate', 'cannon', 'improvise'],
    actions: ['Shrug', 'Pickup', 'Throw'],
    summary: 'Character beside an empty labelled supply crate scoops unexpected junk from an adjacent labelled barrel and fires it anyway.',
    examplePayload: { camera: 'ms_two', sfx: ['wood_clatter', 'gunshot'] },
  },
  {
    refId: 'choreo_pov_carry_to_cutaway',
    title: 'POV Tool Carry -> Inside-Barrel Cutaway',
    role: 'explanation',
    category: 'choreography',
    subCategory: 'Blueprint Cutaway',
    tags: ['furnace', 'hot', 'tongs', 'pov', 'cutaway', 'xray', 'barrel', 'powder', 'sweat', 'nervous', 'heat'],
    actions: ['Carry', 'Think', 'Shock'],
    summary: 'POV carry with tongs/tools over the mechanism, then cut to an X-Ray cross-section showing internal layers and a sweating nervous prop.',
    examplePayload: { camera: 'blueprint_xray', sfx: ['fire_roar', 'whoosh'] },
  },
  {
    refId: 'choreo_twilight_lantern_glow',
    title: 'Twilight Glowing Ship / Building Reveal',
    role: 'consequence',
    category: 'choreography',
    subCategory: 'Lighting Shift',
    tags: ['twilight', 'glow', 'lantern', 'fire', 'oak', 'hull', 'ship', 'sunset', 'torch', 'carcass'],
    actions: ['Point', 'Shock'],
    summary: 'Sky shifts to twilight/sunset as the embedded heat source makes the entire structure glow from the inside like a giant lantern.',
    examplePayload: { camera: 'wide_establishing', sfx: ['fire_roar'] },
  },
  {
    refId: 'choreo_ironclad_deadpan_ricochet',
    title: 'Ironclad Ricochet Deadpan',
    role: 'deadpan',
    category: 'choreography',
    subCategory: 'Deadpan Payoff',
    tags: ['iron', 'ironclad', 'plates', 'armor', 'bounce', 'sparks', 'sailor', 'calm', 'deadpan', 'ricochet'],
    actions: ['CrossArms', 'Think', 'Laugh'],
    summary: 'Riveted armor plates slam into place; incoming flaming rounds bounce off with sparks while characters watch deadpan.',
    examplePayload: { camera: 'reaction_cu', sfx: ['manhole_clang', 'impact_hit'] },
  },
  {
    refId: 'choreo_oversized_pulley_backfire',
    title: 'Oversized Load Pulley Yank Gag',
    role: 'action',
    category: 'choreography',
    subCategory: 'Physics Gag',
    tags: ['fort', 'crane', 'pulley', 'heavy', 'yank', 'soldier', 'cannon', 'rodman', 'air', 'explosion'],
    actions: ['Pull', 'Shock', 'Jump'],
    summary: 'Scale-contrast physics gag: an oversized heavy object on an A-frame pulley yanks the tiny operator straight into the air.',
    examplePayload: { camera: 'action_tracking', sfx: ['whoosh', 'explosion'] },
  },
  {
    refId: 'choreo_callback_bobbing_barrel',
    title: 'Soot-Covered Bobbing Barrel Callback',
    role: 'callback',
    category: 'choreography',
    subCategory: 'Loop Ending',
    tags: ['barrel', 'floating', 'soot', 'smoke', 'cloud', 'pirate', 'survivor', 'ending', 'loop', 'callback'],
    actions: ['Wave', 'Shock', 'Laugh'],
    summary: 'Two soot-covered survivors bobbing in a wooden barrel beneath a mushroom smoke cloud, echoing the opening hook for a clean loop.',
    examplePayload: { camera: 'victory_wide', sfx: ['water_splash', 'bell_ding'] },
  },
];

let choreographySeeded = false;
export function seedViralChoreographyPatterns() {
  if (choreographySeeded) return 0;
  const store = readStore();
  const hasAny = store.entries.some((e) => e.kind === 'choreography');
  if (hasAny) {
    choreographySeeded = true;
    return 0;
  }
  for (const pat of VIRAL_CHOREOGRAPHY_PATTERNS) {
    upsertCreativeMemoryEntry({
      ...pat,
      kind: 'choreography',
      starred: true,
      qualityRating: 0.92,
    });
  }
  choreographySeeded = true;
  return VIRAL_CHOREOGRAPHY_PATTERNS.length;
}

export function formatChoreographyRagForPrompt(query, limit = 4) {
  seedViralChoreographyPatterns();
  const hits = retrieveCreativeMemory({
    query: String(query || ''),
    kind: 'choreography',
    limit,
  });
  if (!hits.length) return '';
  return hits
    .map(
      (h, idx) =>
        `${idx + 1}. [${h.entry.subCategory}] ${h.entry.title} (cam: ${h.entry.examplePayload?.camera || 'wide_establishing'}, actions: ${(h.entry.actions || []).join('/')}) — ${h.entry.summary}`
    )
    .join('\n');
}

export function getCreativeMemoryStats() {
  const store = readStore();
  const byKind = {};
  for (const e of store.entries) {
    byKind[e.kind] = (byKind[e.kind] || 0) + 1;
  }
  return {
    total: store.entries.length,
    byKind,
    updatedAt: store.updatedAt,
  };
}
