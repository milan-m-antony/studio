/**
 * Closed-vocabulary asset selector for Story-to-Production planning.
 * Pre-filters catalog by role, ranks with lemmatized tokens + synonym table,
 * applies a -4 genre mismatch penalty via `asset.genre`, and optionally queries
 * an LLM (or injected `llmFn`) over compact `id|role|name|tags` lines.
 */

const STOP_TOKENS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'man', 'boy', 'girl',
  'hero', 'leader', 'person', 'lone', 'figure', 'town', 'evil', 'dark', 'old', 'new', 'big',
  'cutout', 'animated', 'character', 'equipment', 'background', 'environment', 'overlay',
  'puppet', 'prop', 'scene', 'world', 'asset', 'style', 'lit', 'rig', 'actor',
]);

export const SYNONYM_TABLE = {
  soldier: ['guard', 'infantry', 'trooper', 'army', 'knight', 'military', 'redcoat', 'brigade'],
  bridge: ['arch', 'crossing', 'span', 'viaduct', 'pier', 'footbridge', 'suspension', 'river'],
  march: ['marching', 'walk', 'parade', 'troop', 'stride', 'cadence', 'step'],
  collapse: ['fall', 'break', 'snap', 'crumble', 'destroy', 'buckle'],
  horse: ['mount', 'stallion', 'steed', 'pony', 'mustang', 'equine'],
  cowboy: ['sheriff', 'marshal', 'lawman', 'gunslinger', 'rancher', 'western'],
  outlaw: ['bandit', 'robber', 'villain', 'criminal', 'rustler'],
  revolver: ['pistol', 'gun', 'handgun', 'sixshooter', 'firearm'],
  rifle: ['musket', 'carbine', 'longgun', 'shotgun'],
  wagon: ['cart', 'carriage', 'coach', 'stagecoach'],
  campfire: ['fire', 'bonfire', 'flame', 'hearth', 'ember'],
  lantern: ['lamp', 'torch', 'light', 'beacon'],
  river: ['water', 'creek', 'stream', 'canal', 'brook'],
  forest: ['woods', 'tree', 'woodland', 'grove', 'pine'],
  city: ['town', 'street', 'urban', 'village', 'plaza'],
  castle: ['fortress', 'citadel', 'keep', 'medieval'],
  dragon: ['wyrm', 'drake', 'wyvern', 'beast'],
  pirate: ['buccaneer', 'captain', 'corsair', 'sailor'],
};

const REVERSE_SYNONYMS = (() => {
  const map = new Map();
  for (const [canon, alts] of Object.entries(SYNONYM_TABLE)) {
    const group = new Set([canon, ...alts]);
    for (const term of group) {
      map.set(term, group);
    }
  }
  return map;
})();

export function lemmatizeToken(raw) {
  let w = String(raw || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (w.length <= 2) return w;
  if (w.endsWith('ies') && w.length > 4) w = `${w.slice(0, -3)}y`;
  else if (w.endsWith('ing') && w.length > 5) w = w.slice(0, -3);
  else if (w.endsWith('ed') && w.length > 4) w = w.slice(0, -2);
  else if (w.endsWith('es') && w.length > 4) w = w.slice(0, -2);
  else if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) w = w.slice(0, -1);
  return w;
}

export function tokenizeNormalized(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map(lemmatizeToken)
    .filter((w) => w.length >= 3 && !STOP_TOKENS.has(w));
}

export function inferStoryGenres(storyBlob) {
  const s = String(storyBlob || '').toLowerCase();
  const genres = new Set();
  if (/\b(superman|superhero|clark\s+kent|man\s+of\s+steel|metropolis|krypton|heat\s+vision)\b/.test(s)) genres.add('superhero');
  if (/\b(halloween|pumpkin|jack[- ]o[- ]lantern|trick\s+or\s+treat)\b/.test(s)) genres.add('halloween');
  if (/\b(sci[- ]?fi|cyber|neon|foundry|hologram|alien|space|galaxy|cosmos|robot|mech|drone|hover|jetpack)\b/.test(s)) genres.add('scifi');
  if (/\b(arcane|sorcerer|wizard|mage|spell|wand|staff|magic|fantasy|fairy|dragon)\b/.test(s)) genres.add('magic');
  if (/\b(cowboy|western|outlaw|saloon|frontier|gunslinger|horseback|saddle|rides?|riding)\b/.test(s)) genres.add('western');
  if (/\b(bridge|18\d\d|19\d\d|history|soldier|regiment|army|cannon|medieval|castle|knight)\b/.test(s)) genres.add('historical');
  return genres;
}

export function inferAssetGenre(asset) {
  const explicit = String(asset?.genre || '').trim().toLowerCase();
  if (explicit) return explicit;
  const hay = `${asset?.name || ''} ${(asset?.tags || []).join(' ')} ${asset?.description || ''}`.toLowerCase();
  if (/\b(superman|clark\s+kent|man\s+of\s+steel|krypton|superhero)\b/.test(hay)) return 'superhero';
  if (/\b(halloween|pumpkin|jack[- ]o[- ]lantern)\b/.test(hay)) return 'halloween';
  if (/\b(sci[- ]?fi|cybernetic|foundry|hover\s+jet|jet\s+pack|phantom)\b/.test(hay)) return 'scifi';
  if (/\b(arcane|sorcerer|crystal\s+staff|wizard)\b/.test(hay)) return 'magic';
  if (/\b(western|cowboy|sheriff|saloon|frontier)\b/.test(hay)) return 'western';
  return '';
}

function isRoleCompatible(req, asset) {
  const isHorseReq = req?.canonicalKey === 'char_horse';
  const isMountAsset =
    asset?.gripType === 'mount' ||
    asset?.category === 'Mounts' ||
    asset?.subCategory === 'Mounts' ||
    /\b(horse|mount|stallion|steed|pony)\b/i.test(asset?.name || '');
  if (isHorseReq) {
    return isMountAsset || asset?.assetRole === 'companion';
  }
  const reqRole = req?.assetRole;
  if (!reqRole) return true;
  if (reqRole === 'opponent') {
    return asset?.assetRole === 'character' || asset?.assetRole === 'opponent';
  }
  return asset?.assetRole === reqRole;
}

export function rankCandidatesForRequirement(req, catalog = [], starredSet = new Set(), storyGenres = new Set()) {
  const reqLabelTokens = tokenizeNormalized(req?.label || req?.promptHint || '');
  const reqTokenSet = new Set(reqLabelTokens);
  const isHorseReq = req?.canonicalKey === 'char_horse';
  const isWesternStory = storyGenres.has('western');

  const scored = [];
  for (const asset of catalog) {
    if (!asset || !asset.id) continue;
    if (!isRoleCompatible(req, asset)) continue;

    const hayRaw = `${asset.name || ''} ${(asset.tags || []).join(' ')} ${asset.description || ''} ${asset.subCategory || ''}`;
    const hayTokens = new Set(tokenizeNormalized(hayRaw));

    let semanticScore = 0;
    for (const tok of reqTokenSet) {
      if (hayTokens.has(tok)) {
        semanticScore += 3.0;
        continue;
      }
      const synGroup = REVERSE_SYNONYMS.get(tok);
      if (synGroup) {
        for (const alt of synGroup) {
          if (hayTokens.has(alt) || hayTokens.has(lemmatizeToken(alt))) {
            semanticScore += 2.2;
            break;
          }
        }
      }
    }

    const isMountAsset =
      asset.gripType === 'mount' ||
      asset.category === 'Mounts' ||
      asset.subCategory === 'Mounts' ||
      /\b(horse|mount|stallion|steed|pony)\b/i.test(asset.name || '');
    if (isHorseReq && isMountAsset) {
      semanticScore += 4.0;
      if (asset.isCustom) semanticScore += 4.0;
      if (isWesternStory && hayTokens.has('western')) semanticScore += 4.0;
    }

    const assetGenre = inferAssetGenre(asset);
    const genrePenalty = assetGenre && storyGenres.size > 0 && !storyGenres.has(assetGenre) ? -4.0 : 0;

    let totalScore = semanticScore + genrePenalty;
    if (semanticScore >= 2.2 && starredSet.has(asset.id)) {
      totalScore += 1.25;
    }

    scored.push({
      asset,
      semanticScore,
      genrePenalty,
      score: totalScore,
    });
  }

  scored.sort((a, b) => b.score - a.score || b.semanticScore - a.semanticScore);
  return scored.slice(0, 40);
}

async function callDefaultCloudSelector(prompt, cloudAi) {
  const apiKey = String(cloudAi?.apiKey || '').trim();
  if (!apiKey || typeof fetch !== 'function') return null;
  const provider = String(cloudAi?.provider || 'openai').toLowerCase();
  const model = String(cloudAi?.model || (provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'));
  const baseUrl = String(
    cloudAi?.baseUrl ||
      (provider === 'gemini'
        ? 'https://generativelanguage.googleapis.com/v1beta/openai'
        : 'https://api.openai.com/v1')
  ).replace(/\/+$/, '');

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'Select exact asset IDs from the provided catalog list. Return ONLY JSON mapping canonicalKey -> { "assetId": string | null, "confidence": number }.',
        },
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) return null;
  return JSON.parse(content);
}

function parseLlmSelectionPayload(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

/**
 * Select catalog assets for story requirements using a closed vocabulary.
 * @returns {Promise<Record<string, { asset: any | null, assetId: string | null, confidence: number, score: number, source: 'llm' | 'prefilter' | 'none', candidates: any[] }>>}
 */
export async function selectAssetsForStory({
  requirements = [],
  catalog = [],
  starredIds = [],
  cloudAi = null,
  llmFn = null,
  storyContext = '',
} = {}) {
  const starredSet = new Set(Array.isArray(starredIds) ? starredIds : []);
  const catalogById = new Map((catalog || []).filter((a) => a && a.id).map((a) => [a.id, a]));
  const storyGenres = inferStoryGenres(storyContext);

  const rankedByKey = new Map();
  const unionCandidates = new Map();

  for (const req of requirements || []) {
    if (!req || !req.canonicalKey) continue;
    const top40 = rankCandidatesForRequirement(req, catalog, starredSet, storyGenres);
    rankedByKey.set(req.canonicalKey, top40);
    for (const item of top40) {
      if (!unionCandidates.has(item.asset.id)) {
        unionCandidates.set(item.asset.id, item.asset);
      }
    }
  }

  let llmSelections = null;
  if ((typeof llmFn === 'function' || cloudAi?.apiKey) && unionCandidates.size > 0 && rankedByKey.size > 0) {
    const catalogLines = Array.from(unionCandidates.values()).map((a) => {
      const role = a.assetRole || 'prop';
      const tags = Array.isArray(a.tags) ? a.tags.slice(0, 8).join(',') : '';
      return `${a.id}|${role}|${a.name || a.id}|${tags}`;
    });
    const reqLines = (requirements || [])
      .filter((r) => r && r.canonicalKey)
      .map((r) => `${r.canonicalKey}|${r.assetRole || ''}|${r.label || ''}|${r.promptHint || ''}`);

    const prompt = [
      'Story context:',
      String(storyContext || '').slice(0, 400),
      '',
      'Requirements (canonicalKey|role|label|hint):',
      ...reqLines,
      '',
      'Catalog (id|role|name|tags):',
      ...catalogLines,
      '',
      'Return JSON { [canonicalKey]: { "assetId": string | null, "confidence": number } }. Use null if no asset clearly matches.',
    ].join('\n');

    try {
      const rawResp = typeof llmFn === 'function'
        ? await llmFn({ prompt, requirements, catalogLines, candidates: Array.from(unionCandidates.values()) })
        : await callDefaultCloudSelector(prompt, cloudAi);
      llmSelections = parseLlmSelectionPayload(rawResp);
    } catch {
      llmSelections = null;
    }
  }

  const results = {};
  for (const req of requirements || []) {
    if (!req || !req.canonicalKey) continue;
    const key = req.canonicalKey;
    const top40 = rankedByKey.get(key) || [];
    const llmPick = llmSelections && typeof llmSelections === 'object' ? llmSelections[key] : null;

    let chosenAsset = null;
    let confidence = 0;
    let score = 0;
    let source = 'none';

    if (llmPick && typeof llmPick === 'object') {
      const conf = Number(llmPick.confidence ?? 0);
      const pickedId = typeof llmPick.assetId === 'string' ? llmPick.assetId : null;
      if (pickedId && conf >= 0.6 && catalogById.has(pickedId)) {
        const candidateAsset = catalogById.get(pickedId);
        if (isRoleCompatible(req, candidateAsset)) {
          const rankedHit = top40.find((c) => c.asset.id === pickedId);
          const candidateScore = rankedHit ? rankedHit.score : 3.5;
          if (candidateScore >= 3.0) {
            chosenAsset = candidateAsset;
            confidence = conf;
            score = candidateScore;
            source = 'llm';
          }
        }
      }
    }

    if (!chosenAsset && !llmSelections) {
      // Offline / no-LLM fallback: use ranked pre-filter alone, requiring genuine semantic match (>= 3.0)
      const best = top40[0];
      if (best && best.semanticScore >= 3.0 && best.score >= 3.0) {
        chosenAsset = best.asset;
        confidence = Math.min(0.95, 0.55 + best.score * 0.05);
        score = best.score;
        source = 'prefilter';
      }
    }

    results[key] = {
      asset: chosenAsset,
      assetId: chosenAsset ? chosenAsset.id : null,
      confidence,
      score,
      source,
      candidates: top40,
    };
  }

  return results;
}
