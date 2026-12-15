import { clampNumber } from '../state/sceneState.js';

function escapeRe(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getAllActiveIds(currentState) {
  return Array.from(
    new Set([
      ...(currentState?.enabledAssetIds || []),
      ...((currentState?.sceneShots || []).flatMap((sh) => [
        ...(sh?.activeAssetIds || []),
        ...((sh?.actors || []).map((a) => a?.assetId).filter(Boolean)),
      ])),
    ])
  );
}

function findMatchingAssets(phrase, candidateAssets) {
  const clean = String(phrase || '')
    .replace(/\b(from\s+asset|from\s+library|in\s+scene|on\s+stage|asset|character)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!clean || clean.length < 2) return [];

  const exactRe = new RegExp(`\\b${escapeRe(clean)}\\b`, 'i');
  const exactHits = candidateAssets.filter((a) => {
    const nameLow = String(a?.name || '').toLowerCase();
    const idLow = String(a?.id || '').toLowerCase().replace(/_/g, ' ');
    return nameLow === clean || idLow === clean || exactRe.test(nameLow) || exactRe.test(idLow);
  });
  if (exactHits.length > 0) return exactHits;

  const isSupermanQuery = /\bsuperman\b/i.test(clean);
  const tokens = clean.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  return candidateAssets.filter((a) => {
    const hay = `${a?.name || ''} ${a?.id || ''} ${(a?.tags || []).join(' ')} ${a?.description || ''}`.toLowerCase();
    if (isSupermanQuery && /\b(superman|man\s+of\s+steel|clark\s+kent|krypton|heat\s+vision)\b/.test(hay)) {
      return true;
    }
    return tokens.length > 0 && tokens.every((tok) => new RegExp(`\\b${escapeRe(tok)}\\b`, 'i').test(hay));
  });
}

function isCustomMountAsset(asset) {
  return Boolean(
    asset?.isCustom &&
      (asset.gripType === 'mount' || asset.category === 'Mounts' || asset.subCategory === 'Mounts')
  );
}

/**
 * Deterministic Tool-Calling Edit Router.
 * Converts natural-language Edit commands into verified state patches across
 * global `enabledAssetIds` and per-scene `sceneShots[*].activeAssetIds` / `actors`.
 */
export function resolveStructuredEditIntent(promptText, currentState, catalog = []) {
  const raw = String(promptText || '').trim();
  if (!raw || !Array.isArray(catalog)) return null;
  const p = raw.toLowerCase();
  const activeIds = getAllActiveIds(currentState);
  const activeAssets = activeIds.map((id) => catalog.find((a) => a.id === id)).filter(Boolean);

  // Tool 1: replace_asset ("replace X with Y" / "swap X with Y" / "use Y instead of X")
  const swapMatch =
    raw.match(/\b(?:replace|swap|change)\s+(?:the\s+)?(.+?)\s+(?:with|to|for)\s+(?:the\s+)?(.+)$/i) ||
    raw.match(/\buse\s+(?:the\s+)?(.+?)\s+instead\s+of\s+(?:the\s+)?(.+)$/i);
  if (swapMatch) {
    const isInsteadForm = /\binstead\s+of\b/i.test(raw);
    const oldPhrase = isInsteadForm ? swapMatch[2] : swapMatch[1];
    const newPhrase = isInsteadForm ? swapMatch[1] : swapMatch[2];
    const oldMatches = findMatchingAssets(oldPhrase, activeAssets.length ? activeAssets : catalog);
    const newMatches = findMatchingAssets(newPhrase, catalog);
    if (oldMatches.length > 0 && newMatches.length > 0) {
      const removeAssetIds = oldMatches.map((a) => a.id);
      const addAssetIds = [newMatches[0].id];
      if (isCustomMountAsset(newMatches[0]) && !removeAssetIds.includes('horse')) {
        removeAssetIds.push('horse');
      }
      return {
        tool: 'replace_asset',
        patch: { removeAssetIds, addAssetIds },
        reply: `Replaced ${oldMatches.map((a) => a.name).join(', ')} with ${newMatches[0].name}.`,
      };
    }
  }

  // Tool 2: remove_asset ("remove X" / "delete X" / "hide X" / "no X")
  const removeMatch = raw.match(/\b(?:remove|delete|hide|disable|drop|no)\s+(?:the\s+|a\s+|my\s+)?(.+)$/i);
  if (removeMatch) {
    const targetPhrase = removeMatch[1].trim();
    const matches = findMatchingAssets(targetPhrase, activeAssets);
    const patch = {};
    const actions = [];
    if (matches.length > 0) {
      patch.removeAssetIds = matches.map((a) => a.id);
      actions.push(`removed ${matches.map((a) => a.name).join(', ')}`);
    }
    if (/\brain\b/i.test(targetPhrase)) {
      patch.ambientParticleMode = 'dust';
      if (currentState?.mood === 'rainy_streetlamp') {
        patch.mood = currentState?.sceneTheme === 'western' ? 'sunset_isolation' : 'forest_calm';
      }
      actions.push('cleared rain weather');
    }
    if (actions.length > 0) {
      return {
        tool: 'remove_asset',
        patch,
        reply: `Updated scene (${actions.join('; ')}).`,
      };
    }
  }

  // Tool 3: add_asset ("use X from asset" / "add X" / "+ X")
  const addMatch = raw.match(/^(?:\+\s*|add\s+|use\s+|equip\s+)(?:the\s+|a\s+)?(.+)$/i);
  if (addMatch) {
    const targetPhrase = addMatch[1].trim();
    const matches = findMatchingAssets(targetPhrase, catalog);
    if (matches.length > 0) {
      const chosen = matches[0];
      const patch = { addAssetIds: [chosen.id] };
      if (isCustomMountAsset(chosen)) {
        patch.removeAssetIds = ['horse'];
        patch.hasHorse = false;
      }
      return {
        tool: 'add_asset',
        patch,
        reply: `Enabled ${chosen.name}${isCustomMountAsset(chosen) ? ' (replaced built-in Horse)' : ''}.`,
      };
    }
  }

  // Tool 4: Cutout / Blueprint X-Ray / Expression Edutainment edits
  if (/\b(cutout|edutainment|bean\s*puppet|2\.5d\s*cutout)\b/i.test(raw)) {
    return {
      tool: 'switch_style',
      patch: { visualStyle: 'edutainment_cutout', captionStyle: 'bold' },
      reply: 'Switched scene style to Lit 3D Cutout Shorts.',
    };
  }
  if (/\b(story\s*pack|2\.5d\s*pack)\b/i.test(raw)) {
    return {
      tool: 'switch_style',
      patch: { visualStyle: 'story_pack_25d' },
      reply: 'Switched scene style to Cutout Vector Stage.',
    };
  }
  if (/\b(blueprint|x-?ray|cutaway)\b/i.test(raw) && Array.isArray(currentState?.sceneShots) && currentState.sceneShots.length > 0) {
    const sceneNumMatch = p.match(/\bscene\s*(\d+)\b/);
    const targetScene = sceneNumMatch ? clampNumber(parseInt(sceneNumMatch[1], 10), 1, currentState.sceneShots.length, 2) : 2;
    const isPin = /\b(pin|balloon)\b/i.test(raw);
    const nextShots = currentState.sceneShots.map((s) =>
      Number(s.scene) === targetScene
        ? {
            ...s,
            camera: 'blueprint_xray',
            blueprintSpec: {
              kind: isPin ? 'pin_balloon' : 'revolver_five',
              loadedCount: /\b(6|six)\b/i.test(raw) ? 6 : 5,
              hammerDrops: true,
              title: isPin ? 'PIN ON A BALLOON ANALOGY' : 'X-RAY MECHANICAL CUTAWAY',
            },
          }
        : s
    );
    return {
      tool: 'blueprint_cutaway',
      patch: { sceneShots: nextShots },
      reply: `Switched Scene ${targetScene} to #1d4ed8 Blue Blueprint X-Ray Cutaway.`,
    };
  }
  if (/\b(smug|laugh|cry|tears|shock|wink|half[-_ ]?lid|sweat)\b/i.test(raw) && Array.isArray(currentState?.sceneShots) && currentState.sceneShots.length > 0) {
    const eye = /\bshock\b/i.test(raw) ? 'shock' : /\bcry|tears\b/i.test(raw) ? 'cry' : /\bwink\b/i.test(raw) ? 'wink' : /\bsmug\b/i.test(raw) ? 'squint' : 'half_lid';
    const brow = /\bsmug\b/i.test(raw) ? 'smug' : /\blaugh\b/i.test(raw) ? 'laugh' : /\bshock\b/i.test(raw) ? 'raised' : 'neutral';
    const mouth = /\blaugh\b/i.test(raw) ? 'laugh' : /\bcry\b/i.test(raw) ? 'scream' : /\bsmug\b/i.test(raw) ? 'smirk' : 'flat';
    const nextShots = currentState.sceneShots.map((s) => ({
      ...s,
      actors: Array.isArray(s.actors)
        ? s.actors.map((a) => ({
            ...a,
            puppetConfig: {
              ...(a.puppetConfig || {}),
              eyeStyle: eye,
              browStyle: brow,
              mouthStyle: mouth,
              ...( /\btears\b/i.test(raw) ? { tears: true } : {} ),
              ...( /\bsweat\b/i.test(raw) ? { sweat: true } : {} ),
            },
          }))
        : s.actors,
    }));
    return {
      tool: 'puppet_expression',
      patch: { sceneShots: nextShots, visualStyle: 'edutainment_cutout' },
      reply: `Updated Bean Puppet facial acting (${eye}, ${brow}, ${mouth}).`,
    };
  }

  // Tool 5: set_duration ("make 60s" / "change video to 45 seconds")
  const durSec = p.match(/\b(\d{1,3})\s*(?:s|sec|secs|second|seconds)\b/);
  if (durSec && /\b(make|set|change|duration|video|length|short)\b/.test(p)) {
    const nextDur = clampNumber(parseInt(durSec[1], 10), 6, 300, currentState?.duration || 30);
    return {
      tool: 'set_duration',
      patch: { duration: nextDur },
      reply: `Rescaled timeline & scenes to ${nextDur}s.`,
    };
  }

  return null;
}
