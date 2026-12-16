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

  // Tool 3: add_asset ("use X from asset" / "add X" / "+ X") — only intercept when a real catalog asset matches cleanly
  const addMatch = raw.match(/^(?:\+\s*|add\s+|use\s+|equip\s+|include\s+)(?:the\s+|a\s+|an\s+)?([a-z0-9 _-]+)$/i);
  if (addMatch) {
    const targetPhrase = addMatch[1].trim();
    const isGenericPronounOrScene = /^(?:that|it|this|them|in\s+blueprint\s+reveal|blueprint\s+reveal|scene\s+\d+)$/i.test(targetPhrase);
    if (!isGenericPronounOrScene) {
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
  if (durSec && /\b(make|set|change|duration|video|length|length|short)\b/.test(p)) {
    const nextDur = clampNumber(parseInt(durSec[1], 10), 6, 300, currentState?.duration || 30);
    return {
      tool: 'set_duration',
      patch: { duration: nextDur },
      reply: `Rescaled timeline & scenes to ${nextDur}s.`,
    };
  }

  return null;
}

function extractStoryKeywords(currentState) {
  const title = String(currentState?.storyTitle || '').trim();
  const tts = String(currentState?.ttsText || '').trim();
  const shotText = (currentState?.sceneShots || [])
    .map((s) => `${s?.title || ''} ${s?.caption || ''} ${s?.narration || ''}`)
    .join(' ');
  const combined = `${title} ${tts} ${shotText}`.trim();
  const low = combined.toLowerCase();
  const hasStory = Boolean(
    title && title !== 'Untitled Scene' && (tts.length > 10 || (currentState?.sceneShots || []).length > 0)
  );
  const stopWords = new Set([
    'about', 'after', 'before', 'their', 'there', 'where', 'which', 'while', 'would',
    'could', 'should', 'these', 'those', 'through', 'under', 'until', 'scene', 'untitled',
    'story', 'short', 'shorts', 'video', 'every', 'never', 'really', 'actually',
  ]);
  const words = combined
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stopWords.has(w.toLowerCase()));
  const uniqueNouns = Array.from(new Set(words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()))).slice(0, 6);
  const bgTheme = String(currentState?.bgTheme || '').toLowerCase();
  return { title, combined, low, hasStory, uniqueNouns, bgTheme };
}

/**
 * Generates dynamic YouTube Shorts Edit chips tailored to the currently loaded story.
 * Zero hardcoded demo stories or non-Shorts 16:9 chips.
 */
export function buildDynamicEditChips(currentState) {
  const { hasStory, low, uniqueNouns } = extractStoryKeywords(currentState);
  const chips = [];

  if (hasStory) {
    const focusNoun = uniqueNouns[0] || 'Hero';
    if (/\b(cowboy|sheriff|outlaw|revolver|saloon|frontier|holster|western)\b/.test(low)) {
      chips.push({ label: 'Saloon Push-In', prompt: 'Zoom in tight on the standoff confrontation' });
      chips.push({ label: 'Smug Half-Lid', prompt: 'Set character expression to half_lid smug' });
    } else if (/\b(ship|warship|navy|submarine|ocean|torpedo|zebra|sea)\b/.test(low)) {
      chips.push({ label: 'Ocean Horizon Pan', prompt: 'Add smooth slow camera pan across the horizon' });
      chips.push({ label: 'Shocked Reaction', prompt: 'Set character expression to wide shock' });
    } else if (/\b(soldier|army|war|battle|helmet|trench)\b/.test(low)) {
      chips.push({ label: 'Battle Close-Up', prompt: 'Zoom in dramatically on the lead character' });
      chips.push({ label: 'Smug Grin', prompt: 'Set character expression to neutral grin' });
    } else {
      chips.push({ label: `${focusNoun} Close-Up`, prompt: `Zoom in on ${focusNoun} during the key beat` });
      chips.push({ label: 'Smug Expression', prompt: 'Set character expression to half_lid smug' });
    }
    chips.push({ label: 'Blueprint X-Ray', prompt: 'Convert the explanation beat to a #1d4ed8 blueprint xray cutaway' });
  } else {
    chips.push({ label: 'Blueprint X-Ray', prompt: 'Make scene 2 a #1d4ed8 blueprint xray cutaway' });
    chips.push({ label: 'Expressive Grin', prompt: 'Set character expression to neutral grin' });
  }

  chips.push(
    Number(currentState?.cameraZoom || 1) > 1.08
      ? { label: 'Reset Zoom', prompt: 'Reset zoom' }
      : { label: 'Zoom In', prompt: 'Zoom In' }
  );
  chips.push({ label: 'Bold Captions', prompt: 'Bold Captions' });
  if (Number(currentState?.duration || 30) < 50) {
    chips.push({ label: 'Make 60s', prompt: 'Make it 60 seconds' });
  }
  return chips.slice(0, 6);
}

/**
 * Generates dynamic Forge asset suggestions adapted to the active story & selected role.
 */
export function buildDynamicForgeChips(currentState, forgeRole = 'equipment', hasRecentForge = false) {
  const { hasStory, low, uniqueNouns } = extractStoryKeywords(currentState);
  const subject = uniqueNouns[0] || 'Story';

  if (hasRecentForge) {
    return [
      { label: 'Tune Colors', prompt: 'Refine color contrast and bold #1c1917 ink outlines' },
      { label: 'Scale 1.25x', prompt: 'Make it bigger' },
      { label: 'Add 4 Angles', prompt: 'Ensure clean front, three_quarter, side, and back angle views' },
    ];
  }

  const byRole = {
    equipment: [],
    character: [],
    background: [],
    overlay: [],
  };

  if (hasStory) {
    if (/\b(cowboy|sheriff|outlaw|revolver|saloon|frontier|western)\b/.test(low)) {
      byRole.equipment.push(
        { label: 'Revolver + Holster', prompt: 'Dual-anchor brass six-shooter revolver with leather hip holster for Bean Puppet' },
        { label: 'Frontier Hat', prompt: 'Wide-brim cowboy hat anchored to headWorld across 4 viewing angles' },
      );
      byRole.character.push(
        { label: 'Cowboy Puppet', prompt: 'Bean-Character cowboy puppet with 4 viewing angles and expressive face kit' },
        { label: 'Outlaw Puppet', prompt: 'Menacing Bean-Character outlaw puppet with smirk expression and 4 viewing angles' },
      );
      byRole.background.push(
        { label: '3D Frontier Street', prompt: 'Lit 3D western street backdrop with toon-inked saloon and boardwalks' },
      );
      byRole.overlay.push(
        { label: 'Muzzle Burst FX', prompt: 'Crisp cutout comic BANG starburst and gunsmoke puff overlay' },
      );
    } else if (/\b(ship|warship|navy|submarine|ocean|torpedo|zebra)\b/.test(low)) {
      byRole.equipment.push(
        { label: 'Naval Binoculars', prompt: 'Brass naval binoculars anchored to primaryGrip with bold #1c1917 outline' },
        { label: 'Officer Cap', prompt: 'White naval officer cap anchored to headWorld across 4 viewing angles' },
      );
      byRole.character.push(
        { label: 'Sailor Puppet', prompt: 'Bean-Character naval lookout puppet with 4 viewing angles and expressive brows' },
        { label: 'Captain Puppet', prompt: 'Bean-Character ship captain puppet in navy coat with 4 viewing angles' },
      );
      byRole.background.push(
        { label: 'Lit 3D Open Ocean', prompt: 'Lit 3D ocean waters and toon-inked warship deck with directional sunlight' },
      );
      byRole.overlay.push(
        { label: 'Sonar Ring FX', prompt: '#1d4ed8 Blueprint target reticle and acoustic sonar pulse overlay' },
      );
    } else {
      byRole.equipment.push(
        { label: `${subject} Prop`, prompt: `Story-matched hand tool prop for "${subject}" with bold #1c1917 ink outlines` },
        { label: `${subject} Headgear`, prompt: `Role-matched headgear for "${subject}" anchored to headWorld across 4 angles` },
      );
      byRole.character.push(
        { label: `${subject} Hero`, prompt: `Bean-Character hero puppet for "${subject}" supporting front, 3/4, side, and back views` },
        { label: `${subject} Rival`, prompt: `Bean-Character comic rival puppet for "${subject}" with expressive brows and 4 angles` },
      );
      byRole.background.push(
        { label: `${subject} 3D Set`, prompt: `Lit 3D toon-inked stage environment matching "${subject}" with soft sunlight shadows` },
      );
      byRole.overlay.push(
        { label: 'Blueprint Callout', prompt: '#1d4ed8 Blueprint force arrows and measurement badge overlay FX' },
        { label: 'Comic Impact FX', prompt: 'Crisp cutout comic exclamation burst and dust puff overlay FX' },
      );
    }
  } else {
    byRole.equipment.push(
      { label: 'Hand Prop', prompt: 'Expressive hand-held story prop anchored to primaryGrip with #1c1917 ink contour' },
      { label: 'Role Hat', prompt: 'Modular role hat anchored to headWorld supporting front, 3/4, side, and back views' },
    );
    byRole.character.push(
      { label: 'Bean Hero Puppet', prompt: 'Modular Bean-Character protagonist puppet with 4 viewing angles and live facial acting' },
      { label: 'Comic Rival Puppet', prompt: 'Modular Bean-Character comic rival puppet with smug brow expression and 4 angles' },
    );
    byRole.background.push(
      { label: 'Lit 3D City Set', prompt: 'Lit 3D toon-inked street environment with crisp directional sun shadows' },
      { label: '3D Workshop Set', prompt: 'Lit 3D toon-inked engineering workshop set with directional light and props' },
    );
    byRole.overlay.push(
      { label: 'Blueprint Callout', prompt: '#1d4ed8 Blueprint mechanical stress arrows and measurement label overlay FX' },
      { label: 'Comic Burst FX', prompt: 'Crisp cutout impact burst and cartoon smoke puffs overlay FX' },
    );
  }

  return (byRole[forgeRole] || byRole.equipment).slice(0, 4);
}
