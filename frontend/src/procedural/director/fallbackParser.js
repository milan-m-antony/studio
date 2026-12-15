import {
  compileCustomDrawCode,
  extractActionsFromDrawCode,
  getAssetCatalog,
} from '../assets/assetRegistry.js';
import {
  clampNumber,
  computeNarrationWeightedTimings,
  getBeatsForTemplate,
} from '../state/sceneState.js';
import {
  getBiomeSetSpec,
  getModelManifestSync,
  getSetPresetById,
  presetToSceneTheme,
  selectPresetForStory,
} from '../engine/setBuilder.js';

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Mode 2 (Edit Video) deterministic local rule parser.
 * Understands mood, orientation, story template, cameraZoom, caption controls, speed, and dynamic catalog assets.
 */
export function parsePromptLocally(prompt, currentState, assetCatalog = null) {
  const raw = String(prompt || '').trim();
  const p = raw.toLowerCase();
  const patch = {};
  const addAssetIds = [];
  const removeAssetIds = [];
  const changes = [];

  if (!raw) {
    return {
      action: 'noop',
      patch: {},
      reply: 'Describe an edit such as "+ Dog", "Horror Mood", "Zoom In", "Center Captions", or "16:9 Landscape".',
      source: 'fallback',
    };
  }

  if (/\b(reset|default)\b/.test(p) && !p.includes('preset') && !p.includes('zoom')) {
    return {
      action: 'reset',
      patch: {},
      reply: 'Reset sceneState back to default settings.',
      source: 'fallback',
    };
  }

  if (/\bundo\b/.test(p)) {
    return {
      action: 'undo',
      patch: {},
      reply: 'Reverted to previous sceneState.',
      source: 'fallback',
    };
  }

  if (/\b(export|render)\b.*\b(mp4|video)\b/.test(p) || p === 'export mp4') {
    return {
      action: 'export',
      patch: {},
      reply: 'Starting deterministic .MP4 export.',
      source: 'fallback',
    };
  }

  // Story template detection
  if (/\b(chase|pursuit|flee|run)\b/.test(p)) {
    patch.storyTemplate = 'chase';
    changes.push('storyTemplate -> chase');
  } else if (/\b(standoff|duel|confront|battle|fight)\b/.test(p)) {
    patch.storyTemplate = 'standoff';
    changes.push('storyTemplate -> standoff');
  } else if (/\b(discovery|relic|treasure|crystal|explore)\b/.test(p)) {
    patch.storyTemplate = 'discovery';
    changes.push('storyTemplate -> discovery');
  } else if (/\brescue\b/.test(p)) {
    patch.storyTemplate = 'rescue';
    changes.push('storyTemplate -> rescue');
  }

  // Mood detection
  if (/(horror|scary|spooky|eerie|creepy|nightmare|dark)/.test(p)) {
    patch.mood = 'horror';
    changes.push('mood -> horror');
  } else if (/(fantasy|magic|sparkle|enchant|mystic|glow|fairy)/.test(p)) {
    patch.mood = 'fantasy';
    changes.push('mood -> fantasy');
  } else if (/(calm|forest|peaceful|normal|natural)/.test(p)) {
    patch.mood = 'forest_calm';
    changes.push('mood -> forest_calm');
  }

  // Orientation detection
  if (/(16:9|16x9|landscape|widescreen|wide|horizontal)/.test(p)) {
    patch.orientation = '16:9';
    changes.push('orientation -> 16:9');
  } else if (/(9:16|9x16|portrait|shorts|vertical|reel|tiktok)/.test(p)) {
    patch.orientation = '9:16';
    changes.push('orientation -> 9:16');
  }

  // Camera zoom detection
  if (/\b(zoom in|closer|close up)\b/.test(p)) {
    patch.cameraZoom = 1.22;
    changes.push('cameraZoom -> 1.22x');
  } else if (/\b(zoom out|wide shot)\b/.test(p)) {
    patch.cameraZoom = 0.88;
    changes.push('cameraZoom -> 0.88x');
  } else if (/\breset zoom\b/.test(p)) {
    patch.cameraZoom = 1.0;
    changes.push('cameraZoom -> 1.0x');
  }

  // Caption toggles & style
  if (/\b(hide|disable|remove|off)\b.*\bcaptions?\b/.test(p)) {
    patch.captionEnabled = false;
    changes.push('captions -> hidden');
  } else if (/\b(show|enable|on)\b.*\bcaptions?\b/.test(p)) {
    patch.captionEnabled = true;
    changes.push('captions -> visible');
  }
  if (/\bcenter captions?\b/.test(p)) {
    patch.captionEnabled = true;
    patch.captionStyle = 'center';
    changes.push('captionStyle -> center');
  } else if (/\bbold captions?\b/.test(p)) {
    patch.captionEnabled = true;
    patch.captionStyle = 'bold';
    changes.push('captionStyle -> bold');
  } else if (/\bbottom captions?\b/.test(p)) {
    patch.captionEnabled = true;
    patch.captionStyle = 'bottom';
    changes.push('captionStyle -> bottom');
  }

  // Dynamic Asset Metadata Matching (built-in + custom user-saved assets)
  const catalog = Array.isArray(assetCatalog) && assetCatalog.length ? assetCatalog : getAssetCatalog();
  const activeIds = new Set([
    ...(currentState?.enabledAssetIds || []),
    ...((currentState?.sceneShots || []).flatMap((sh) => [
      ...(sh?.activeAssetIds || []),
      ...((sh?.actors || []).map((a) => a?.assetId).filter(Boolean)),
    ])),
  ]);

  // Explicit removal check across all currently active assets (including description/drawCode hints)
  const explicitRemoveMatch = p.match(/\b(?:remove|delete|hide|disable|drop)\s+(?:the\s+|a\s+|my\s+)?([a-z0-9][a-z0-9 _-]{1,36})$/i);
  if (explicitRemoveMatch) {
    const targetPhrase = explicitRemoveMatch[1].trim().toLowerCase();
    const targetRe = new RegExp(`\\b${escapeRegExp(targetPhrase)}\\b`, 'i');
    for (const activeId of activeIds) {
      const asset = catalog.find((a) => a.id === activeId);
      if (!asset) continue;
      const hay = `${asset.name || ''} ${asset.id || ''} ${(asset.tags || []).join(' ')} ${asset.description || ''}`.toLowerCase();
      const isSupermanAlias = targetPhrase === 'superman' && /\b(superman|man of steel|clark kent|krypton|heat vision)\b/.test(hay);
      if (targetRe.test(hay) || isSupermanAlias) {
        if (!removeAssetIds.includes(asset.id)) {
          removeAssetIds.push(asset.id);
          changes.push(`-${asset.name}`);
        }
      }
    }
  }

  // First check exact full-name / ID matches so "use Western Riding Horse" targets ONLY that asset, not every asset tagged "horse" or "western"
  const exactMatchedAssets = [];
  for (const asset of catalog) {
    const exactTerms = [
      String(asset.name || '').toLowerCase(),
      String(asset.id || '').toLowerCase().replace(/_/g, ' '),
    ].filter((t) => t.length >= 2);
    const exactHit = exactTerms.find((term) => new RegExp(`\\b${escapeRegExp(term)}\\b`).test(p));
    if (exactHit) {
      exactMatchedAssets.push({ asset, matchedTerm: exactHit });
    }
  }

  const candidateMatches = exactMatchedAssets.length > 0
    ? exactMatchedAssets
    : catalog
        .map((asset) => {
          const terms = Array.from(
            new Set([
              String(asset.name || '').toLowerCase(),
              String(asset.id || '').toLowerCase().replace(/_/g, ' '),
              ...(asset.tags || []).map((t) => String(t).toLowerCase()),
            ])
          ).filter((t) => t.length >= 3 && !new Set(['asset', 'custom', 'character', 'equipment', 'background', 'overlay']).has(t));
          const matchedTerm = terms.find((term) => new RegExp(`\\b${escapeRegExp(term)}\\b`).test(p));
          const walkOnFoot = asset.id === 'horse' && /\b(on foot|walk|walking|jog|jogging)\b/.test(p);
          return matchedTerm || walkOnFoot ? { asset, matchedTerm, walkOnFoot } : null;
        })
        .filter(Boolean);

  for (const entry of candidateMatches) {
    const { asset, matchedTerm, walkOnFoot } = entry;
    const negated =
      Boolean(walkOnFoot) ||
      (matchedTerm
        ? new RegExp(
            `(?:no|without|remove|hide|disable|off|drop)\\s+(?:the\\s+|a\\s+|my\\s+)?${escapeRegExp(matchedTerm)}\\b`
          ).test(p) ||
          p.includes(`-${matchedTerm}`) ||
          p.includes(`- ${matchedTerm}`)
        : false);

    const toggled = /\btoggle\b/.test(p);
    const shouldEnable = toggled ? !activeIds.has(asset.id) : !negated;

    if (shouldEnable) {
      addAssetIds.push(asset.id);
      changes.push(`+${asset.name}`);
      if (asset.isCustom && (asset.gripType === 'mount' || asset.category === 'Mounts' || asset.subCategory === 'Mounts')) {
        if (!removeAssetIds.includes('horse')) {
          removeAssetIds.push('horse');
        }
      }
    } else {
      removeAssetIds.push(asset.id);
      changes.push(`-${asset.name}`);
    }
  }

  if (addAssetIds.length) patch.addAssetIds = addAssetIds;
  if (removeAssetIds.length) patch.removeAssetIds = removeAssetIds;

  // Speed multiplier detection
  const explicitSpeed = p.match(/(?:^|\s)(\d(?:\.\d+)?)\s*x(?:\s|$|[,.!])/);
  if (explicitSpeed) {
    const s = clampNumber(parseFloat(explicitSpeed[1]), 0.7, 1.4, 1.0);
    patch.speedMultiplier = Number(s.toFixed(2));
    changes.push(`speedMultiplier -> ${patch.speedMultiplier}x`);
  } else if (/(faster|speed up|quick)/.test(p)) {
    patch.speedMultiplier = 1.25;
    changes.push('speedMultiplier -> 1.25x');
  } else if (/(slower|slow down|slow)/.test(p)) {
    patch.speedMultiplier = 0.8;
    changes.push('speedMultiplier -> 0.8x');
  }

  // Duration detection in Edit mode
  const editSecMatch = p.match(/\b(\d{1,3})\s*(?:s|sec|secs|second|seconds)\b/);
  const editMinMatch = p.match(/\b(\d{1,2})\s*(?:m|min|mins|minute|minutes)\b/);
  if (editSecMatch) {
    patch.duration = clampNumber(parseInt(editSecMatch[1], 10), 6, 300, 12);
    changes.push(`duration -> ${patch.duration}s`);
  } else if (editMinMatch) {
    patch.duration = clampNumber(parseInt(editMinMatch[1], 10) * 60, 6, 300, 60);
    changes.push(`duration -> ${patch.duration}s`);
  }

  // Character modification detection (First / Hero vs Second / Companion)
  const colorMap = {
    red: '#ef4444',
    crimson: '#f43f5e',
    blue: '#38bdf8',
    cyan: '#22d3ee',
    gold: '#f5ce4e',
    golden: '#f5ce4e',
    yellow: '#facc15',
    green: '#34d399',
    emerald: '#10b981',
    purple: '#a855f7',
    violet: '#8b5cf6',
    orange: '#fb923c',
    pink: '#f472b6',
    white: '#f8fafc',
    silver: '#cbd5e1',
  };
  let matchedColor = '';
  let matchedColorName = '';
  for (const [cName, cHex] of Object.entries(colorMap)) {
    if (new RegExp(`\\b${cName}\\b`).test(p)) {
      matchedColor = cHex;
      matchedColorName = cName;
      break;
    }
  }

  const targetsSecond = /\b(second|2nd|companion|other|fallen|victim|stranger|partner)\b/.test(p);
  const targetsFirst = /\b(first|1st|hero|ranger|main|rider|rescuer|protagonist)\b/.test(p);

  if (targetsSecond || targetsFirst || /\b(character|stickman|figure|person|man|guy)\b/.test(p)) {
    const isSecond = targetsSecond || (!targetsFirst && /\bsecond\b/.test(p));
    let charChanged = false;

    if (matchedColor) {
      if (isSecond) {
        patch.companionColor = matchedColor;
        changes.push(`companionColor -> ${matchedColorName}`);
      } else {
        patch.heroColor = matchedColor;
        changes.push(`heroColor -> ${matchedColorName}`);
      }
      charChanged = true;
    }

    if (/\b(bigger|larger|tall|taller|giant|huge|big)\b/.test(p)) {
      if (isSecond) {
        patch.companionScale = 1.25;
        changes.push('companionScale -> 1.25x');
      } else {
        patch.heroScale = 1.25;
        changes.push('heroScale -> 1.25x');
      }
      charChanged = true;
    } else if (/\b(smaller|tiny|short|shorter|mini|small)\b/.test(p)) {
      if (isSecond) {
        patch.companionScale = 0.82;
        changes.push('companionScale -> 0.82x');
      } else {
        patch.heroScale = 0.82;
        changes.push('heroScale -> 0.82x');
      }
      charChanged = true;
    }

    if (isSecond) {
      if (/\b(horse|horseback|horse back|saddle|carry|mount|back)\b/.test(p) && /\b(horse|horseback|horse back|saddle|carry|mount)\b/.test(p)) {
        patch.companionPose = 'mounted';
        if (!addAssetIds.includes('horse')) addAssetIds.push('horse');
        changes.push('companionPose -> mounted on horseback');
        charChanged = true;
      } else if (/\b(stand|standing|upright|get up|rise)\b/.test(p)) {
        patch.companionPose = 'standing';
        changes.push('companionPose -> standing');
        charChanged = true;
      } else if (/\b(kneel|kneeling|crouch|crouching)\b/.test(p)) {
        patch.companionPose = 'kneeling';
        changes.push('companionPose -> kneeling');
        charChanged = true;
      } else if (/\b(fallen|lie|lying|down|ground)\b/.test(p)) {
        patch.companionPose = 'fallen';
        changes.push('companionPose -> fallen');
        charChanged = true;
      }
    }

    if (/\b(2 friends|two friends|second friend|duo)\b/.test(p)) {
      patch.twoFriendsMode = true;
      changes.push('twoFriendsMode -> true');
      charChanged = true;
    }

    // Generic "modify the second character" / "change hero" -> apply visible upgrade
    if (!charChanged && /\b(modify|change|edit|customize|update|style|upgrade|tweak)\b/.test(p)) {
      const paletteCycle = ['#38bdf8', '#f5ce4e', '#a855f7', '#34d399', '#fb7185'];
      if (isSecond) {
        const curIdx = paletteCycle.indexOf(currentState?.companionColor || '');
        const nextCol = paletteCycle[(curIdx + 1) % paletteCycle.length];
        patch.companionColor = nextCol;
        patch.companionPose = currentState?.companionPose === 'standing' ? 'kneeling' : 'standing';
        patch.companionScale = 1.12;
        changes.push(`companionColor -> ${nextCol}`, `companionPose -> ${patch.companionPose}`);
      } else {
        const curIdx = paletteCycle.indexOf(currentState?.heroColor || '');
        const nextCol = paletteCycle[(curIdx + 1) % paletteCycle.length];
        patch.heroColor = nextCol;
        patch.heroScale = 1.12;
        changes.push(`heroColor -> ${nextCol}`, 'heroScale -> 1.12x');
      }
    }
  }

  // Creature / Animal Entrance & Hero Motion Choreography
  const mentionsAnimal = /\b(animal|beast|creature|monster|wolf|dog|hound|horse|companion|pet|predator|dragon|lion|tiger|fox)\b/.test(p);
  const mentionsJump = /\b(jump|leap|leaps|jumps|jumping|pounce|hop|bound|spring|vault)\b/.test(p);
  if (mentionsAnimal && mentionsJump) {
    patch.animalEntrance = /\b(ambush|pounce|attack)\b/.test(p) ? 'ambush_leap' : 'jump_in';
    changes.push(`animalEntrance -> ${patch.animalEntrance}`);
    const hasExistingCreature =
      /\b(beast|creature|monster|ghost|phantom|dragon)\b/.test(
        `${currentState?.storyTitle || ''} ${currentState?.ttsText || ''}`.toLowerCase()
      ) ||
      Boolean(currentState?.hasDog || currentState?.hasHorse) ||
      (currentState?.creatureType && currentState.creatureType !== 'auto');
    if (!hasExistingCreature) {
      if (/\bdog|puppy|hound\b/.test(p)) {
        if (!addAssetIds.includes('dog_companion')) addAssetIds.push('dog_companion');
        patch.creatureType = 'dog';
        changes.push('+Dog Companion');
      } else if (/\bhorse|steed\b/.test(p)) {
        if (!addAssetIds.includes('horse')) addAssetIds.push('horse');
        patch.creatureType = 'horse';
        changes.push('+Horse');
      } else {
        patch.creatureType = 'beast';
        changes.push('creatureType -> beast');
      }
    }
  } else if (mentionsAnimal && /\b(stalk|sneak|crawl|walk)\b/.test(p)) {
    patch.animalEntrance = 'stalk';
    changes.push('animalEntrance -> stalk');
  }

  if (/\b(hero|ranger|fighter|player|archer|explorer|traveler)\b/.test(p) && mentionsJump) {
    patch.heroEntrance = 'jump_in';
    changes.push('heroEntrance -> jump_in');
  } else if (/\b(hero|ranger|fighter|player|explorer)\b/.test(p) && /\b(dash|rush|sprint|charge)\b/.test(p)) {
    patch.heroEntrance = 'dash';
    changes.push('heroEntrance -> dash');
  }

  // Creature Type Swaps
  if (/\b(ghost|phantom|specter|wraith)\b/.test(p) && !/\bremove\b/.test(p)) {
    patch.creatureType = 'ghost';
    changes.push('creatureType -> ghost');
  } else if (/\b(beast|monster|wolf creature|snarling creature)\b/.test(p) && !/\bremove\b/.test(p)) {
    patch.creatureType = 'beast';
    changes.push('creatureType -> beast');
  }

  // Primary Weapon Mode Switching
  if (/\b(unarmed|no weapon|remove weapon|drop weapon|bare hands)\b/.test(p)) {
    patch.weaponMode = 'unarmed';
    if (!removeAssetIds.includes('longbow')) removeAssetIds.push('longbow');
    if (!removeAssetIds.includes('field_shotgun')) removeAssetIds.push('field_shotgun');
    changes.push('weaponMode -> unarmed');
  } else if (/\b(use|equip|switch.*to|with)\b.*\b(bow|longbow|arrow|archery)\b/.test(p) || p === 'longbow') {
    patch.weaponMode = 'longbow';
    if (!addAssetIds.includes('longbow')) addAssetIds.push('longbow');
    if (!removeAssetIds.includes('field_shotgun')) removeAssetIds.push('field_shotgun');
    changes.push('weaponMode -> longbow');
  } else if (/\b(use|equip|switch.*to|with)\b.*\b(shotgun|gun|rifle|firearm)\b/.test(p)) {
    patch.weaponMode = 'shotgun';
    if (!addAssetIds.includes('field_shotgun')) addAssetIds.push('field_shotgun');
    if (!removeAssetIds.includes('longbow')) removeAssetIds.push('longbow');
    changes.push('weaponMode -> shotgun');
  }

  // Scene Theme Switching
  if (/\b(cyber|neon|cyberpunk)\b/.test(p)) {
    patch.sceneTheme = 'cyber';
    changes.push('sceneTheme -> cyber');
  } else if (/\b(arena|colosseum|stadium|ring)\b/.test(p)) {
    patch.sceneTheme = 'arena';
    changes.push('sceneTheme -> arena');
  } else if (/\b(cosmic|space|galaxy|alien|nebula)\b/.test(p)) {
    patch.sceneTheme = 'cosmic';
    changes.push('sceneTheme -> cosmic');
  }

  // Camera Shake controls
  if (/\b(more shake|heavy shake|strong shake|camera shake|shake camera)\b/.test(p)) {
    patch.cameraShake = 1.65;
    changes.push('cameraShake -> 1.65x');
  } else if (/\b(no shake|stop shake|steady camera|disable shake|calm camera)\b/.test(p)) {
    patch.cameraShake = 0;
    changes.push('cameraShake -> 0x');
  }

  // Scene-Specific Camera Shot Override (e.g. "make scene 2 close up", "scene 4 impact")
  const sceneShotMatch = p.match(/\bscene\s*(\d{1,2})\b/);
  if (sceneShotMatch) {
    const sNum = Math.max(1, Math.min(12, parseInt(sceneShotMatch[1], 10)));
    let targetCam = null;
    if (/(close\s*up|closeup|hero|face|zoom)/.test(p)) {
      targetCam = /\b(animal|beast|creature|monster|opponent|enemy|ghost)\b/.test(p)
        ? 'opponent_closeup'
        : 'hero_closeup';
    } else if (/(impact|hit|burst|strike|clash)/.test(p)) {
      targetCam = 'impact_closeup';
    } else if (/(track|action|chase|fight|arrow)/.test(p)) {
      targetCam = 'action_tracking';
    } else if (/(victory|end|final)/.test(p)) {
      targetCam = 'victory_wide';
    } else if (/(wide|establishing|far)/.test(p)) {
      targetCam = 'wide_establishing';
    }
    if (targetCam) {
      patch.sceneShotEdit = { scene: sNum, camera: targetCam };
      changes.push(`Scene ${sNum} camera -> ${targetCam}`);
    }
  }

  if (addAssetIds.length > 0 && !patch.addAssetIds) patch.addAssetIds = addAssetIds;
  if (removeAssetIds.length > 0 && !patch.removeAssetIds) patch.removeAssetIds = removeAssetIds;

  const reply =
    changes.length > 0
      ? `Applied scene edit (${changes.join(', ')}).`
      : 'No matching edit parameter found. Try "make animal jump in", "make scene 2 close up", "use longbow", "+ Dog", "Horror mood", or "16:9".';

  return {
    action: changes.length > 0 ? 'patch' : 'noop',
    patch,
    reply,
    source: 'fallback',
  };
}

/**
 * Detect prompts asking to brainstorm multiple story ideas rather than pitching one specific story.
 */
export function isStoryIdeasRequest(prompt) {
  const p = String(prompt || '').toLowerCase().trim();
  if (!p) return false;
  return (
    /\b(story ideas|ideas|brainstorm|suggest stories|give me ideas|provide .*ideas|creative ideas|concepts|topics)\b/.test(p) ||
    /^(ideas|suggest|help me pick|what story)\??$/.test(p)
  );
}

/**
 * Mode 1A brainstorm helper: returns diverse genre concepts tailored to optional prompt keywords.
 */
export function buildStoryIdeasLocally(prompt = '') {
  const p = String(prompt || '').toLowerCase();
  const baseIdeas = [
    {
      title: 'Why Manhole Covers Are Round',
      synopsis: 'A smug mayor installs cheap square manhole covers—until a delivery truck clips one and an engineer reveals the circular constant-diameter trick.',
      prompt: 'Create a 52s Lit 3D Cutout Short: Why Manhole Covers Are Round with city_street 3D set and diagonal Blueprint X-Ray reveal',
      sceneTheme: 'city_street',
      template: 'discovery',
      fps: 30,
      duration: 52,
    },
    {
      title: 'Why Warships Were Painted Like Zebras',
      synopsis: 'Submarine captains laughed at zebra-striped battleships—until optical rangefinders completely failed to judge their speed and heading.',
      prompt: 'Create a 45s Lit 3D Cutout Short: Why Warships Were Painted Like Zebras with ocean_ship 3D set and Blueprint X-Ray optical reveal',
      sceneTheme: 'ocean_ship',
      template: 'discovery',
      fps: 30,
      duration: 45,
    },
    {
      title: 'Why Cowboys Loaded Only 5 Bullets',
      synopsis: 'Six-Gun Jack kisses his sixth bullet for the Sheriff—until a dropped revolver and a pin-on-balloon Blueprint X-Ray reveal the deadly flaw.',
      prompt: 'Create a 60s Lit 3D Cutout Short: Why Cowboys Loaded Only 5 Bullets with Blueprint X-Ray revolver & pin-on-balloon reveal',
      sceneTheme: 'western',
      template: 'standoff',
      fps: 30,
      duration: 60,
    },
    {
      title: 'Why Airplane Windows Have a Tiny Hole',
      synopsis: 'Passengers panic spotting a pinhole in their jet window—until a cabin pressure X-Ray reveals the clever bleed-valve safety trap.',
      prompt: 'Create a 45s Lit 3D Cutout Short: Why Airplane Windows Have a Tiny Hole with airplane_cabin 3D set and Blueprint X-Ray reveal',
      sceneTheme: 'airplane_cabin',
      template: 'discovery',
      fps: 60,
      duration: 45,
    },
  ];

  if (/(horror|scary|dark|ghost)/.test(p)) {
    return [
      {
        title: 'Hollow Lantern Standoff',
        synopsis: 'Under eerie horror mist and a blinding full moon, a lone hunter faces an encroaching shadow with only a flickering lantern.',
        prompt: 'Create a 24s horror standoff story in a dark haunted clearing with dramatic 24 FPS cinema framing',
        sceneTheme: 'forest',
        template: 'standoff',
        fps: 24,
        duration: 24,
      },
      ...baseIdeas.slice(0, 3),
    ];
  }
  if (/(space|cosmic|alien|sci-fi|scifi|future|cyber)/.test(p)) {
    return [
      {
        title: 'Neon Skyline Pursuit',
        synopsis: 'A cyber courier sprints across rain-slick hologram rooftops as a rival hunter closes in through neon fog.',
        prompt: 'Create a 24s cyber neon rooftop chase story in 9:16 with high speed action, dynamic angles, and 60 FPS',
        sceneTheme: 'cyber',
        template: 'chase',
        fps: 60,
        duration: 24,
      },
      ...baseIdeas.slice(0, 3),
    ];
  }
  return baseIdeas;
}

/**
 * Auto-detects `@SimplyAnimatedVisuals`-style comparison, mindset, boulder, roots & comic prompts.
 */
export function detectMetaphorConfigFromPrompt(promptText) {
  const raw = String(promptText || '').trim();
  const p = raw.toLowerCase();

  // Do not hijack multi-scene narrative scripts or action/western/superhero stories into a stickman metaphor layout
  // unless the user explicitly asks for split-screen / cutaway / chiaroscuro / simply animated.
  if (
    /\b(scene\s*1|cowboy|western|outlaw|superman|earthquake|knight|dragon|horse|revolver|saloon|gunslinger)\b/.test(p) &&
    !/\b(split[\s-]?screen|simply animated|chiaroscuro|cutaway)\b/.test(p)
  ) {
    return null;
  }

  const vsMatch = raw.match(/\b([a-z0-9][a-z0-9 '&-]{1,22})\s+(?:vs\.?|versus|over)\s+([a-z0-9][a-z0-9 '&-]{1,22})/i);
  const isMindsetKeywords = /\b(working hard|working smart|consistency|intensity|ego|confidence|boss|leader|grades|doctor|trust the timing|boulder|not worth it|fail stairs|tree roots|cutaway|mindset|discipline|simply animated|chiaroscuro|split screen|split-screen|underwater|giving 120|one more kick|chained swimmer|tunnel.*gold|digging.*gold|pickaxe)\b/.test(p);

  if (!vsMatch && !isMindsetKeywords) {
    return null;
  }

  let storyLayout = 'split_lr';
  let metaphorTheme = 'campfire';
  let leftLabel = vsMatch ? vsMatch[1].trim().toUpperCase().slice(0, 22) : 'INTENSITY';
  let rightLabel = vsMatch ? vsMatch[2].trim().toUpperCase().slice(0, 22) : 'CONSISTENCY';
  let title = vsMatch ? `${vsMatch[1].trim()} vs ${vsMatch[2].trim()}` : 'The Power of Consistency';
  let synopsis = 'Two paths collide across high-contrast chiaroscuro frames — flashy speed fades while quiet consistency wins.';
  let musicStyle = 'minimal_piano';
  let timelapseCounter = { enabled: true, prefix: 'DAY ', startVal: 1, endVal: 365, unit: '' };
  let bubbleSetup = 'NOT WORTH IT';

  if (/\b(underwater|giving 120|one more kick|chained|swim|drown|ocean chain)\b/.test(p)) {
    storyLayout = 'diorama';
    metaphorTheme = 'underwater_chains';
    leftLabel = 'QUITTING';
    rightLabel = 'GIVING 120%';
    title = vsMatch ? `${vsMatch[1].trim()} vs ${vsMatch[2].trim()}` : 'Quitting vs Giving 120%';
    synopsis = 'Chained underwater, one stops kicking while the other refuses to quit until the chain snaps and breaks through to sunlight.';
    musicStyle = 'epic_drive';
    timelapseCounter = { enabled: false, prefix: '', startVal: 1, endVal: 10, unit: '' };
    bubbleSetup = 'ONE MORE KICK!';
  } else if (/\b(tunnel|pickaxe|gold nugget|husband.*wife|illness.*debt|digging.*gold)\b/.test(p)) {
    storyLayout = 'diorama';
    metaphorTheme = 'tunnel_gold';
    leftLabel = 'LOYALTY';
    rightLabel = 'PERSEVERANCE';
    title = 'Hold the Line Together';
    synopsis = 'Above ground one braces crashing boulders of adversity while below ground the other digs steadily until striking gold together.';
    musicStyle = 'minimal_piano';
    timelapseCounter = { enabled: false, prefix: '', startVal: 1, endVal: 10, unit: '' };
    bubbleSetup = 'NO.';
  } else if (/\b(boss|leader|rope|pull|workers|team)\b/.test(p)) {
    storyLayout = 'split_tb';
    metaphorTheme = 'rope_pull';
    leftLabel = 'BOSS';
    rightLabel = 'LEADER';
    title = 'Boss vs Leader';
    synopsis = 'Top vs Bottom comparison: a boss rides on the back of workers while a true leader pulls side-by-side at the front.';
    musicStyle = 'dark_pulse';
    timelapseCounter = { enabled: false, prefix: '', startVal: 1, endVal: 10, unit: '' };
    bubbleSetup = 'FASTER!';
  } else if (/\b(ego|confidence|root|roots|tree|trees|plant|sprout|cutaway)\b/.test(p)) {
    storyLayout = 'cutaway_roots';
    metaphorTheme = 'trees_roots';
    leftLabel = 'EGO';
    rightLabel = 'CONFIDENCE';
    title = 'Ego vs Confidence';
    synopsis = 'Above ground ego stands tall on shallow weak roots, while confidence silently builds unbreakable glowing roots underground.';
    musicStyle = 'minimal_piano';
    timelapseCounter = { enabled: true, prefix: 'MONTH ', startVal: 1, endVal: 24, unit: '' };
    bubbleSetup = 'SO SMALL!';
  } else if (/\b(fail|stairs|stair|steps)\b/.test(p)) {
    storyLayout = 'incline_climb';
    metaphorTheme = 'stairs';
    leftLabel = 'FAIL';
    rightLabel = 'SUCCESS';
    title = 'Every Fail Is One Step Higher';
    synopsis = 'In deep monochrome darkness, a glowing silhouette climbs glowing FAIL steps one by one until reaching the summit.';
    musicStyle = 'dark_pulse';
    timelapseCounter = { enabled: true, prefix: 'ATTEMPT ', startVal: 1, endVal: 100, unit: '' };
    bubbleSetup = 'GIVE UP!';
  } else if (/\b(boulder|hill|incline|slope|not worth it|consistency)\b/.test(p) && !/\b(fire|campfire|intensity)\b/.test(p)) {
    storyLayout = 'incline_climb';
    metaphorTheme = 'boulder';
    leftLabel = 'DOUBTERS';
    rightLabel = 'DISCIPLINE';
    title = 'The Power of Consistency';
    synopsis = 'While seated grey doubters whisper it is not worth it, one luminous hero keeps pushing the boulder uphill under a sharp spotlight.';
    musicStyle = 'dark_pulse';
    timelapseCounter = { enabled: true, prefix: 'DAY ', startVal: 1, endVal: 365, unit: '' };
    bubbleSetup = 'NOT WORTH IT';
  } else if (/\b(grades|doctor|school|class|classroom|revenge|bully|study)\b/.test(p)) {
    storyLayout = 'interior_comic';
    metaphorTheme = 'classroom';
    leftLabel = 'DOUBT';
    rightLabel = 'SUCCESS';
    title = 'The Best Revenge Is Success';
    synopsis = 'Mocked by laughing classmates over an F grade, a silent white silhouette stays locked in until their transformation silences the room.';
    musicStyle = 'lofi_warm';
    timelapseCounter = { enabled: true, prefix: 'YEAR ', startVal: 1, endVal: 6, unit: '' };
    bubbleSetup = "WITH THESE GRADES, YOU'LL NEVER BE A DOCTOR.";
  } else if (/\b(work(?:ing)?\s*smart|work(?:ing)?\s*hard|fish|fishing|river)\b/.test(p)) {
    storyLayout = 'split_lr';
    metaphorTheme = 'fishing';
    leftLabel = 'WORKING HARD';
    rightLabel = 'WORKING SMART';
    title = 'Work Smart Over Hard';
    synopsis = 'Left burns energy stabbing empty water; right quietly casts a smart line under soft rim light and lands the catch.';
    musicStyle = 'lofi_warm';
    timelapseCounter = { enabled: false, prefix: 'HOUR ', startVal: 1, endVal: 8, unit: '' };
    bubbleSetup = '';
  } else if (/\b(talent|basketball|hoop|score)\b/.test(p)) {
    storyLayout = 'split_lr';
    metaphorTheme = 'basketball';
    leftLabel = vsMatch ? vsMatch[1].trim().toUpperCase().slice(0, 18) : 'TALENT';
    rightLabel = vsMatch ? vsMatch[2].trim().toUpperCase().slice(0, 18) : 'DISCIPLINE';
    title = vsMatch ? title : 'Talent vs Discipline';
    synopsis = 'Dual spotlights track early talent pulling ahead while silent daily reps overtake the scoreboard.';
    musicStyle = 'epic_drive';
    timelapseCounter = { enabled: false, prefix: '', startVal: 1, endVal: 10, unit: '' };
    bubbleSetup = '';
  }

  return {
    storyLayout,
    metaphorTheme,
    chiaroscuroMode: true,
    skinId: 'luminescent_minimal',
    leftLabel,
    rightLabel,
    title,
    synopsis,
    musicStyle,
    timelapseCounter,
    bubbleSetup,
  };
}

/**
 * Mode 1A (Story Studio) topic-aware story brain (handles Arena/Combat, Cyber, Space, Chase, Horror, Discovery, Rescue).
 */
export function buildStoryProposalLocally(prompt, currentState, assetCatalog = null) {
  const raw = String(prompt || '').trim();
  const p = raw.toLowerCase();
  const catalog = Array.isArray(assetCatalog) && assetCatalog.length ? assetCatalog : getAssetCatalog();
  const validIds = new Set(catalog.map((a) => a.id));

  if (isStoryIdeasRequest(raw)) {
    const storyIdeas = buildStoryIdeasLocally(raw);
    const first = storyIdeas[0];
    return {
      title: 'Story Brainstorm (4 Ideas)',
      synopsis: 'Choose any concept below to pitch and generate a full multi-scene script.',
      prompt: raw,
      template: first.template,
      mood: 'forest_calm',
      sceneTheme: first.sceneTheme,
      fps: first.fps,
      orientation: currentState?.orientation || '9:16',
      duration: first.duration,
      suggestedAssetIds: [],
      reply: `Brainstormed ${storyIdeas.length} original story ideas. Click any idea below to develop it into a script.`,
      source: 'fallback',
      storyIdeas,
    };
  }

  const metaphorCfg = detectMetaphorConfigFromPrompt(raw);
  const isWorkshop = !metaphorCfg && /\b(garage|workshop|workbench|mechanic|repair|shed|build.*bike)\b/.test(p);
  const isMarket = !metaphorCfg && /\b(market|bazaar|marketplace|stall|vendor|shopkeeper|town\s+square|village\s+market)\b/.test(p);
  const isArena = !metaphorCfg && /(fight|figt|figh|arena|arnea|combat|gladiator|box|boxing|ring|martial|brawl|warrior|champion)/.test(p);
  const isCyber = !isMarket && /(cyber|neon|city|hacker|future|drone|synth|street)/.test(p);
  const isCosmic = /(space|planet|star|galaxy|mars|rocket|cosmic|alien|astronaut)/.test(p);
  const isTwoFriends = /\b(two|2)\s+(friends|adventurers|explorers|travelers|companions|partners|rangers)\b|\bduo\b|\bfriends\b/.test(p);

  let sceneTheme = '';
  if (isWorkshop) sceneTheme = 'workshop';
  else if (isMarket) sceneTheme = 'market';
  else if (isArena) sceneTheme = 'arena';
  else if (isCyber) sceneTheme = 'cyber';
  else if (isCosmic) sceneTheme = 'cosmic';
  else sceneTheme = presetToSceneTheme(selectPresetForStory(raw));

  let template = 'rescue';
  let title = 'Midnight Trail Rescue';
  let synopsis =
    'A lone ranger rides through the mist-shrouded woods, spots an injured traveler ahead, dismounts with a swinging lantern, and pulls them safely to their feet.';

  if (metaphorCfg) {
    template = 'discovery';
    title = metaphorCfg.title;
    synopsis = metaphorCfg.synopsis;
  } else if (isArena) {
    template = 'standoff';
    title = /boss|champion|final/.test(p) ? 'Arena Champions Clash' : 'Floodlit Fighting Arena';
    synopsis =
      'Under roaring stadium spotlights in the fighting arena, two rival contenders square off, trade fierce feints and shockwave strikes, and clash for the championship.';
  } else if (/(chase|pursuit|flee|sprint|runaway|escape|race)/.test(p)) {
    template = 'chase';
    title = isCyber ? 'Neon Skyline Pursuit' : isCosmic ? 'Zero-G Escape Chase' : 'Midnight Pursuit';
    synopsis = isCyber
      ? 'Through neon-lit city rooftops and hologram haze, a hunter closes the gap on an elusive target in a high-speed pursuit.'
      : 'At full sprint across shifting terrain, the pursuer chases a shadowy runner, closing the gap for a sudden final intercept.';
  } else if (/(standoff|duel|confront|monster|hunter|shotgun|battle)/.test(p)) {
    template = 'standoff';
    title = isCyber ? 'Neon Sector Standoff' : 'Clearing Standoff';
    synopsis =
      'Rivals lock eyes across the tense battleground, brace under stark dramatic light, unleash a decisive burst, and settle the score.';
  } else if (/(relic|treasure|crystal|discover|mystery|secret|glow|artifact)/.test(p) || isTwoFriends || isCosmic) {
    template = 'discovery';
    title = isTwoFriends
      ? 'Two Friends & the Relic'
      : isCosmic
      ? 'Signal From the Relic'
      : 'Relic of the Pines';
    synopsis = isTwoFriends
      ? 'Two friends venture side by side into glowing twilight terrain, uncover a levitating golden crystal relic, and celebrate its power together.'
      : 'Guided by faint arcane glimmers, the explorer uncovers a floating golden crystal shrine and lifts its power aloft.';
  }

  let mood = currentState?.mood || 'forest_calm';
  if (isArena) mood = 'horror';
  else if (isCyber || isCosmic) mood = 'fantasy';
  if (/(horror|scary|monster|nightmare|dark|ghost)/.test(p)) mood = 'horror';
  else if (/(fantasy|relic|crystal|magic|arcane|wizard)/.test(p)) mood = 'fantasy';
  else if (/(calm|forest|peaceful)/.test(p)) mood = 'forest_calm';

  let orientation = currentState?.orientation || '9:16';
  if (/(16:9|landscape|widescreen|cinema|youtube)/.test(p)) orientation = '16:9';
  else if (/(9:16|shorts|portrait|reel|vertical)/.test(p)) orientation = '9:16';

  let duration = 30;
  const secMatch = p.match(/\b(\d{1,3})\s*(?:s|sec|secs|second|seconds)\b/);
  const minMatch = p.match(/\b(\d{1,2})\s*(?:m|min|mins|minute|minutes)\b/);
  if (secMatch) duration = clampNumber(parseInt(secMatch[1], 10), 6, 300, 30);
  else if (minMatch) duration = clampNumber(parseInt(minMatch[1], 10) * 60, 6, 300, 60);

  // Auto-select optimal FPS from action energy & parameters
  const fps =
    template === 'chase' || isArena || isCyber
      ? 60
      : mood === 'horror' && template === 'standoff'
      ? 24
      : currentState?.fps || 30;

  const GENERIC_PROPOSAL_TOKENS = new Set([
    'forest', 'character', 'companion', 'hero', 'custom', 'tool', 'prop', 'overlay',
    'background', 'world', 'night', 'woods', 'nature', 'fantasy', 'horror', 'idle',
    'walk', 'trot', 'stand', 'aim', 'fire', 'travel', 'spot', 'reach', 'mount',
    'creature', 'spirit', 'weather', 'atmosphere', 'arena', 'space', 'sci-fi',
  ]);
  const hasWord = (text, token) => {
    const clean = String(token || '').trim().toLowerCase();
    if (clean.length < 3 || GENERIC_PROPOSAL_TOKENS.has(clean)) return false;
    return new RegExp(`\\b${escapeRegExp(clean)}\\b`, 'i').test(text);
  };

  const suggested = new Set();
  // Strict exact-noun matching: never auto-attach guns, horses, lanterns, or random Library items unless explicitly mentioned
  if (!isArena && /\b(lantern|lamp|torch)\b/.test(p)) suggested.add('lantern');
  if (!isArena && /\b(backpack|rucksack)\b/.test(p)) suggested.add('backpack');
  if (template === 'rescue' && /\b(rescue|fallen|dropped|injured|save)\b/.test(p)) suggested.add('dropped_gear');
  if (!isArena && /\b(horse|horseback|gallop|steed|pony)\b/.test(p)) suggested.add('horse');
  if (/\b(shotgun|rifle|pistol|firearm|gunman)\b/.test(p)) suggested.add('field_shotgun');
  if (/\b(longbow|bow|arrow|archer|archery|quiver)\b/.test(p)) suggested.add('longbow');
  if (/\b(dog|puppy|hound)\b/.test(p)) suggested.add('dog_companion');
  if (!isArena && /\b(ranger hat|cowboy hat|fedora)\b/.test(p)) suggested.add('ranger_hat');
  if (/\b(scarf|muffler)\b/.test(p)) suggested.add('explorer_scarf');

  for (const asset of catalog) {
    if (asset.id === 'forest_ranger') continue;
    const cleanName = String(asset.name || '').trim().toLowerCase();
    const tagHits = (asset.tags || []).filter((tag) => hasWord(p, tag)).length;
    if ((cleanName.length >= 3 && hasWord(p, cleanName)) || tagHits >= 2) {
      suggested.add(asset.id);
    }
  }

  const cleanAssetIds = Array.from(suggested).filter((id) => validIds.has(id));

  const visualStyle = /\b(whiteboard|sketch\s*board|hand[-\s]*drawn\s*board)\b/.test(p)
    ? 'b9_whiteboard'
    : /\b(white\s+on\s+black|black\s+canvas)\b/.test(p)
    ? 'a1_bw_black'
    : /\b(classic\s*b&w|black\s+on\s+white|black\s+and\s+white|monochrome\s+ink)\b/.test(p)
    ? 'a1_bw_white'
    : /\b(minimal\s*tech|tech\s*grid|clean\s*ui|software\s*demo)\b/.test(p)
    ? 'a2_minimal_tech'
    : /\b(colorful\s*story|red\s*beanie|twilight\s*cliff)\b/.test(p)
    ? 'a2_colorful_story'
    : /\b(character\s*explainer|explainer\s*host|avatar\s*explainer)\b/.test(p)
    ? 'b5_explainer'
    : currentState?.visualStyle || 'auto';

  return {
    title,
    synopsis,
    prompt: raw,
    template,
    mood,
    sceneTheme,
    visualStyle,
    fps,
    orientation,
    duration,
    suggestedAssetIds: cleanAssetIds,
    reply: metaphorCfg
      ? `Chiaroscuro Short concept ready: "${title}" (${metaphorCfg.storyLayout} · ${metaphorCfg.musicStyle}).`
      : `Story concept ready: "${title}" (${sceneTheme} · ${fps} FPS). Pick duration below and build script.`,
    source: 'fallback',
    ...(metaphorCfg
      ? {
          storyLayout: metaphorCfg.storyLayout,
          chiaroscuroMode: true,
          leftLabel: metaphorCfg.leftLabel,
          rightLabel: metaphorCfg.rightLabel,
          metaphorTheme: metaphorCfg.metaphorTheme,
          musicStyle: metaphorCfg.musicStyle,
          timelapseCounter: metaphorCfg.timelapseCounter,
        }
      : {}),
  };
}

/**
 * Mode 1B (Story Studio) topic-matched script + synced caption generator.
 */
export function buildScriptFromProposalLocally(proposal) {
  const tpl = proposal?.template || 'rescue';
  const sceneTheme = proposal?.sceneTheme || 'forest';
  const duration = clampNumber(proposal?.duration, 6.0, 300.0, 30.0);
  const beats = getBeatsForTemplate(tpl, duration);
  const fps = proposal?.fps === 24 || proposal?.fps === 60 ? proposal.fps : 30;
  const detectedMetaphor =
    proposal?.storyLayout && proposal.storyLayout !== 'standard'
      ? proposal
      : detectMetaphorConfigFromPrompt(`${proposal?.prompt || ''} ${proposal?.title || ''}`);

  if (detectedMetaphor && detectedMetaphor.storyLayout && detectedMetaphor.storyLayout !== 'standard') {
    const lLbl = detectedMetaphor.leftLabel || 'FLASH';
    const rLbl = detectedMetaphor.rightLabel || 'DISCIPLINE';
    const setupLines = [
      `Watch why ${lLbl} loses to ${rLbl} every single time.`,
      `Day one: ${lLbl} chases noise while ${rLbl} moves in silence.`,
      `They mock your slow start — stay locked inside the spotlight.`,
      `Months pass in quiet repetition while nobody is watching.`,
      `The turning point hits: shallow hype cracks under pressure!`,
      `Deep foundations win — quiet consistency claims the summit.`,
    ];
    const captions = computeNarrationWeightedTimings(setupLines, duration, 0.08).map((c) => ({
      start: c.start,
      end: c.end,
      text: c.text,
    }));
    const cams = ['hero_closeup', 'action_tracking', 'opponent_closeup', 'wide_establishing', 'impact_closeup', 'victory_wide'];
    const scenes = captions.map((cue, idx) => {
      const beatPhase = idx <= 1 ? 'Setup' : idx <= 3 ? 'Grind' : 'Payoff Reversal';
      const scenePreset = selectPresetForStory(`${cue.text} ${proposal?.title || ''} ${proposal?.prompt || ''}`);
      return {
        scene: idx + 1,
        start: cue.start,
        end: cue.end,
        camera: cams[idx % cams.length],
        action: beatPhase,
        setPreset: scenePreset,
        setSpec: getSetPresetById(scenePreset),
        visualCue: `${beatPhase} · ${detectedMetaphor.metaphorTheme}`,
        captionText: cue.text,
        zoomStart: idx <= 1 ? 1.06 : idx <= 3 ? 1.01 : 1.03,
        zoomEnd: idx <= 1 ? 1.02 : idx <= 3 ? 1.03 : 1.0,
        ...(idx === 2 && detectedMetaphor.bubbleSetup ? { speechBubble: detectedMetaphor.bubbleSetup } : {}),
        ...(detectedMetaphor.metaphorTheme === 'basketball'
          ? { leftScore: Math.min(4, idx + 2), rightScore: idx < 4 ? idx + 1 : idx * 3 }
          : {}),
      };
    });
    const speechBubbles = detectedMetaphor.bubbleSetup
      ? [
          {
            start: captions[1]?.start ?? 2.2,
            end: captions[3]?.end ?? Math.min(duration * 0.65, 8.5),
            text: detectedMetaphor.bubbleSetup,
            speaker: 'crowd',
          },
        ]
      : [];
    return {
      title: proposal?.title || detectedMetaphor.title,
      template: tpl,
      mood: proposal?.mood || 'forest_calm',
      sceneTheme,
      fps,
      orientation: proposal?.orientation || '9:16',
      duration,
      assetIds: Array.isArray(proposal?.suggestedAssetIds) ? proposal.suggestedAssetIds : [],
      narrationScript: setupLines.join(' '),
      captions,
      scenes,
      beats,
      source: 'fallback',
      storyLayout: detectedMetaphor.storyLayout,
      visualStyle: proposal?.visualStyle || 'auto',
      chiaroscuroMode: true,
      leftLabel: lLbl,
      rightLabel: rLbl,
      metaphorTheme: detectedMetaphor.metaphorTheme,
      musicStyle: detectedMetaphor.musicStyle || 'minimal_piano',
      speechBubbles,
      timelapseCounter: detectedMetaphor.timelapseCounter,
    };
  }

  const cleanTitle = String(proposal?.title || 'The Hidden Signal').trim();
  const linesByThemeAndTpl = {
    market: [
      `Stop scrolling — trouble just hit the crowded spice stalls of ${cleanTitle} in broad daylight!`,
      'Wooden crates tumble across the cobblestones while startled shoppers scatter away from the awning.',
      'High above the market roof, a nimble mischief-maker flashes a grin and bolts with the prize!',
      'Our hero vaults over stacked fruit baskets, refusing to lose sight of the winding trail.',
      'Ducking beneath swaying hanging lanterns, he weaves past busy vendors shouting warnings ahead.',
      'Near the narrow alley bend, the thief dodges left and kicks a spice cart sideways!',
      'With split-second reflexes, our hero leaps clean over the spilled crates in mid-air.',
      'Cornered beside the stone arch, the rival pauses for a breath and braces to jump.',
      'Our hero fakes a left lunge, predicting the bounce and blocking the only high escape.',
      'Stalls rattle loudly as one final decisive grab settles the entire market chase!',
      'Stepping back into the warm dusk light, our hero lifts the recovered prize high.',
      'Order returns to the bustling square while the grateful market crowd cheers the save.',
    ],
    arena: [
      `Stop scrolling — ${cleanTitle} is about to collide inside the grand arena!`,
      'Overhead spotlights lock onto the center ring while golden sparks erupt across the stone.',
      'Across the scarred floor, a fierce rival steps forward with steel raised in guard.',
      'Nobody blinks as both fighters coil low, measuring every breath before the opening exchange.',
      'A sudden feint forces an awkward stumble, cracking the ring edge with flying debris!',
      'Quickly recovering balance, our hero counters with a sweeping strike that sends sparks flying.',
      'The rival refuses to yield, charging back through the smoke with relentless power.',
      'Every second counts as both blades lock together under the blinding stadium floodlights.',
      'Spotting a brief opening in the guard, our hero pivots and leaps high overhead!',
      'A thunderous shockwave explodes as pure force meets tempered steel right in mid-air!',
      'Dust and embers settle slowly across the floor while the crowd rises in awe.',
      'One true victor stands tall under the roaring lights, claiming the hard-won championship.',
    ],
    cyber: [
      `What just triggered the emergency skyline alert across ${cleanTitle} tonight?`,
      'Cold rain hits neon asphalt as a lone courier sprints past automated patrol drones.',
      'Wait — down the violet corridor, red scanner beams lock directly onto the signal!',
      'Sliding beneath a flickering holographic gate, the runner disappears into the lower alley.',
      'Every heartbeat counts while heavy cybernetic floodlights sweep across the wet steel rooftops.',
      'A sudden drone ambush blocks the overpass, forcing a sharp mid-air evade!',
      'Sparks erupt off the railing as our hero counters and clears the narrow gap.',
      'Ahead, the central relay tower pulses with unstable energy ready to overload.',
      'Dashing up the service catwalk, they dodge a blinding plasma arc by inches.',
      'One surge of focused power tears right across the midnight avenue toward the core!',
      'Systems stabilize as the rogue signal shuts down and the skyline dims.',
      'When the static finally clears, a lone silhouette stands victorious above the neon city.',
    ],
    cosmic: [
      `Something ancient and impossible just woke up inside ${cleanTitle} tonight.`,
      'Golden runes spiral slowly above a floating relic beneath twin silver moons.',
      'Crossing the jagged crater ridge, a lone explorer spots the faint beacon pulsing.',
      'Wait — the crystal core reacts, flooding the entire dark horizon with starlight!',
      'Gravity trembles underfoot as drifting meteors crack the stone ledge nearby.',
      'Stepping carefully past glowing fissures, our hero shields their eyes from the glare.',
      'A sudden shockwave knocks loose boulders tumbling down the silent lunar slope!',
      'Leaping across the widening rift, they steady their footing near the altar.',
      'Reaching boldly into the shimmering aura, they grip the radiant core with both hands.',
      'Twin beams of golden starlight erupt skyward, illuminating every distant peak.',
      'The cosmic storm subsides into a tranquil, luminous glow across the valley.',
      'From shadow to starlit wonder, the silent horizon will never look the same again.',
    ],
    rescue: [
      `In ${cleanTitle}, a single strange sound in the dark changes everything.`,
      'Through thick drifting fog, a solitary ranger sweeps a warm lantern across the pine trail.',
      'Wait — up ahead beside an overturned pack, someone lies injured on the cold ground!',
      'Quickening his stride, the rescuer rushes forward through the mist before strength fades.',
      'Kneeling carefully beside his fallen companion, he checks for danger in the shadows.',
      'Distant wind howls through the tall pines while the lantern flickers in the chill.',
      'Extending a steady open hand, he locks a firm grip with his exhausted friend.',
      'Planting both boots firmly into the earth, he leans back and pulls upward with effort.',
      'Step by careful step, the injured traveler rises from kneeling onto trembling feet.',
      'Supporting each other shoulder to shoulder, they catch their breath beneath the moonlight.',
      'With gear recovered and spirits restored, neither traveler has to walk alone anymore.',
      'Against all odds, two friends stand together under the first breaking light of dawn.',
    ],
    chase: [
      `Don't blink — the high-stakes chase in ${cleanTitle} starts right now!`,
      'Heavy footsteps thunder through the dark clearing at full breakneck speed.',
      'Branches whip past while the fleeing target weaves desperately between narrow trunks.',
      'Every sharp turn cuts the distance closer — there is zero time to slow down!',
      'A fallen log blocks the path ahead, forcing a sudden explosive leap into mid-air.',
      'Landing hard in a spray of dust, the pursuer keeps full momentum without blinking.',
      'Out of the deep shadows, the pursuer closes in within inches of the collar!',
      'One desperate sidestep buys a brief second near the steep rocky drop.',
      'Spotting the dead end ahead, the runner pivots sharply for one last dodge.',
      'One final athletic burst bridges the gap right at the edge of the cliff!',
      'Stopped cold at the rim, both figures pant heavily beneath the pale moon.',
      'The breathless race ends before dawn as justice finally catches up.',
    ],
    standoff: [
      `Two rivals. One decisive moment. Watch closely how ${cleanTitle} ends.`,
      'Cold mist freezes around the silent clearing while both fighters lock eyes tight.',
      'Neither side flinches as tension builds across every inch of the narrow ground.',
      'One wrong move ends everything — fingers hover ready over steel and grit.',
      'A sudden feint breaks the stillness, drawing an instant defensive parry!',
      'Sparks scatter across the dark floor as blades clash and rebound apart.',
      'Pacing in a tight circle, both rivals search for a single unguarded opening.',
      'Wait for the signal — breathing slows as peak tension grips the entire frame!',
      'With lightning footwork, our hero ducks a sweeping strike and steps inside.',
      'A blinding flash splits the dark in a single decisive split second!',
      'Dust settles slowly across the scarred ground while the echoes fade away.',
      'Silence returns at last as one unshaken figure remains standing tall.',
    ],
    discovery: [
      `Nobody was ever supposed to find what hides deep inside ${cleanTitle}.`,
      'Faint golden sparks drift through the mist toward a mysterious silhouette ahead.',
      'Pushing aside tangled shadows, an explorer follows the warm pulse along the trail.',
      'Closer now — an ancient geometric seal glows brightly across the cold stone floor!',
      'Wait until you see what awakens the instant a hand touches the rim!',
      'Low rumble shakes the ground as hidden runes ignite one by one in sequence.',
      'Stepping back in awe, the explorer watches light spiral upward into the night.',
      'A sudden gust sweeps the dust aside, revealing a radiant relic suspended aloft.',
      'Reaching forward with steady resolve, they lift the glowing artifact toward the sky.',
      'Golden energy erupts across the entire horizon, banishing every trace of shadow!',
      'The ancient power settles gently into a calm, guiding beacon in their hands.',
      'From hidden mystery to golden awe — nothing in this world stays the same.',
    ],
  };

  const baseLines =
    linesByThemeAndTpl[sceneTheme] ||
    linesByThemeAndTpl[tpl] ||
    linesByThemeAndTpl.discovery;

  const targetCount = duration >= 110 ? 14 : duration >= 50 ? 12 : duration >= 40 ? 9 : duration >= 25 ? 6 : 4;
  const synopsisSentences = String(proposal?.synopsis || '')
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);

  const lines = [];
  if (synopsisSentences.length >= 2) {
    for (const s of synopsisSentences) {
      lines.push(s);
    }
  } else {
    for (let i = 0; i < targetCount; i++) {
      lines.push(baseLines[i % baseLines.length]);
    }
  }

  const themeBlob = `${proposal?.title || ''} ${proposal?.synopsis || ''}`;
  const inferredTheme =
    /\b(city|metropolis|building|buildings|street|streets|earthquake|downtown|skyscraper)\b/i.test(themeBlob)
      ? 'city'
      : /\b(cowboy|western|outlaw|outlaws|horseback|revolver|saloon|frontier|dusty\s+trail)\b/i.test(themeBlob)
      ? 'western'
      : /\b(ocean|sea|coral|reef|diver|underwater|harbor)\b/i.test(themeBlob)
      ? 'ocean'
      : /\b(space|orbit|galaxy|cosmos|planet|moon)\b/i.test(themeBlob)
      ? 'cosmic'
      : /\b(cyber|futuristic|neon|hologram|sci-fi)\b/i.test(themeBlob)
      ? 'cyber'
      : sceneTheme;

  const inferStorySceneDirection = (sentence, idx, total) => {
    const low = sentence.toLowerCase();
    if (/\b(earthquake|quake|tremor|shaking|shake)\b/.test(low)) {
      return { action: 'Earthquake Tremor', camera: idx === 0 ? 'wide_establishing' : 'action_tracking', zoomStart: 1.0, zoomEnd: 1.18 };
    }
    if (/\b(collaps|crumble|crumbling|falling\s+building|rubble|wreck)\b/.test(low)) {
      return { action: 'Buildings Collapse', camera: 'wide_establishing', zoomStart: 1.05, zoomEnd: 1.24 };
    }
    if (/\b(run|flee|panic|crowd|people|citizens|streets)\b/.test(low)) {
      return { action: 'Civilians Flee', camera: 'action_tracking', zoomStart: 1.04, zoomEnd: 1.22 };
    }
    if (/\b(hear|hears|listen|cry|trapped|under\s+debris|beneath\s+debris)\b/.test(low)) {
      return { action: 'Hear Distress', camera: 'hero_closeup', zoomStart: 1.35, zoomEnd: 1.62 };
    }
    if (/\b(fly|flies|soar|launch|sky|damaged\s+area)\b/.test(low)) {
      return { action: 'Flight To Ruins', camera: 'action_tracking', zoomStart: 1.06, zoomEnd: 1.26 };
    }
    if (/\b(rescue|rescues|save|saves|lift|carries|carry|pull\s+out|safety)\b/.test(low)) {
      return { action: 'Rescue & Carry', camera: 'impact_closeup', zoomStart: 1.24, zoomEnd: 1.48 };
    }
    if (/\b(calm|peace|safe|sun\s+returns|cheers?|quiet)\b/.test(low)) {
      return { action: 'Calm Resolution', camera: 'victory_wide', zoomStart: 1.12, zoomEnd: 1.0 };
    }
    if (/\b(punch|kick|strike|hit|clash|fight|battle)\b/.test(low)) {
      return { action: 'Combat Strike', camera: 'action_tracking', zoomStart: 1.14, zoomEnd: 1.36 };
    }
    if (/\b(heat\s+vision|laser|beam|blast|explod)\b/.test(low)) {
      return { action: 'Energy Blast', camera: 'impact_closeup', zoomStart: 1.22, zoomEnd: 1.45 };
    }
    if (idx === 0) return { action: 'Opening Reveal', camera: 'wide_establishing', zoomStart: 1.18, zoomEnd: 1.02 };
    if (idx === total - 1) return { action: 'Final Resolution', camera: 'victory_wide', zoomStart: 1.1, zoomEnd: 1.0 };
    return { action: `Story Beat ${idx + 1}`, camera: idx % 2 === 0 ? 'action_tracking' : 'hero_closeup', zoomStart: 1.04, zoomEnd: 1.2 };
  };

  const captions = computeNarrationWeightedTimings(lines, duration, 0.08).map((c) => ({
    start: c.start,
    end: c.end,
    text: c.text,
  }));

  const scenes = captions.map((cue, idx) => {
    const dir = inferStorySceneDirection(cue.text, idx, captions.length);
    const lowCue = cue.text.toLowerCase();
    const perSceneTheme =
      /\b(forest|glade|trees|woods|clearing)\b/.test(lowCue)
        ? 'forest'
        : /\b(western|town|dusty\s+trail|saloon|cowboy|horse)\b/.test(lowCue)
        ? 'western'
        : inferredTheme;
    const scenePreset = selectPresetForStory(`${cue.text} ${proposal?.title || ''} ${proposal?.prompt || ''}`);
    const cueTokens = new Set(String(cue.text || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
    const isVehCue = /\b(car|truck|taxi|bus|ambulance|police|vehicle|drive|traffic)\b/.test(lowCue);
    const matchingProps = getModelManifestSync()
      .filter((m) => m && (isVehCue || m.category !== 'vehicle'))
      .map((m) => ({
        id: m.id,
        hits: (m.tags || []).reduce((acc, tg) => acc + (cueTokens.has(String(tg).toLowerCase()) ? 1 : 0), 0),
      }))
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits)
      .slice(0, 3)
      .map((x) => x.id);
    return {
      scene: idx + 1,
      start: cue.start,
      end: cue.end,
      camera: dir.camera,
      action: dir.action,
      bgTheme: perSceneTheme,
      setPreset: scenePreset,
      props: matchingProps,
      setSpec: getSetPresetById(scenePreset, matchingProps),
      visualCue: cue.text,
      captionText: cue.text,
      zoomStart: dir.zoomStart,
      zoomEnd: dir.zoomEnd,
    };
  });

  return {
    title: proposal?.title || 'Story Production',
    template: tpl,
    mood: /\b(earthquake|disaster|collapse|panic)\b/i.test(lines.join(' ')) ? 'horror' : proposal?.mood || 'forest_calm',
    sceneTheme: inferredTheme,
    visualStyle: proposal?.visualStyle || 'auto',
    fps,
    orientation: proposal?.orientation || '9:16',
    duration,
    assetIds: Array.isArray(proposal?.suggestedAssetIds) ? proposal.suggestedAssetIds : [],
    narrationScript: lines.join(' '),
    captions,
    scenes,
    beats,
    source: 'fallback',
  };
}

/**
 * Smart Voice Picker: chooses the best-matching narrator voice based on mood, template & script text.
 */
export function pickBestVoiceForStory({ mood, template, title, narrationScript } = {}) {
  const text = `${title || ''} ${narrationScript || ''}`.toLowerCase();
  if (mood === 'horror' || /\b(ghost|terror|nightmare|dark|shadow|blood|haunt|scream|eerie)\b/.test(text)) {
    return 'en-GB-RyanNeural';
  }
  if (template === 'chase' || template === 'standoff' || /\b(run|sprint|chase|shoot|duel|urgent|fast|danger|battle)\b/.test(text)) {
    return 'en-US-GuyNeural';
  }
  if (mood === 'fantasy' || /\b(magic|enchanted|crystal|fairy|spark|glow|arcane|mystic|wonder|princess|girl)\b/.test(text)) {
    return 'en-US-AriaNeural';
  }
  if (/\b(ancient|legend|wise|mentor|king|kingdom|chronicle|history|century|centuries)\b/.test(text)) {
    return 'en-US-ChristopherNeural';
  }
  return 'en-US-AndrewMultilingualNeural';
}

const ACTION_TYPO_MAP = {
  jumb: 'Jump',
  jum: 'Jump',
  junp: 'Jump',
  crok: 'Croak',
  wal: 'Walk',
  ru: 'Run',
  flp: 'Flap',
  wav: 'Wave',
  slep: 'Sleep',
  danc: 'Dance',
  ror: 'Roar',
};

export function parseRequestedNewActions(promptText) {
  const raw = String(promptText || '').trim();
  if (!raw) return [];
  const results = new Set();
  const norm = (tok) => {
    const low = tok.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!low || low.length < 2 || /^(action|actions|it|more|the|to|and|with|for|new|real|detail|detailed)$/.test(low)) {
      return '';
    }
    if (ACTION_TYPO_MAP[low]) return ACTION_TYPO_MAP[low];
    return low.charAt(0).toUpperCase() + low.slice(1);
  };

  // Match patterns like "add action-jumb", "add action jump", "add jump action", "with roar action"
  const p1 = /\b(?:add|include|append|give|create)\s+(?:an?\s+)?(?:actions?[\s:-]+)?([a-zA-Z0-9_-]{2,20})(?:\s+actions?)?/gi;
  let m;
  while ((m = p1.exec(raw)) !== null) {
    const cleaned = norm(m[1]);
    if (cleaned) results.add(cleaned);
  }
  const p2 = /\bactions?[\s:-]+([a-zA-Z0-9_,-]{2,24})/gi;
  while ((m = p2.exec(raw)) !== null) {
    for (const part of m[1].split(',')) {
      const cleaned = norm(part);
      if (cleaned) results.add(cleaned);
    }
  }
  return Array.from(results);
}

export function injectActionsIntoDrawCode(rawCode, requestedActions) {
  let code = String(rawCode || '').trim();
  const additions = (Array.isArray(requestedActions) ? requestedActions : []).filter(Boolean);
  if (!code || additions.length === 0) return code;

  // 1. Ensure @actions tag includes all requested actions
  const tagRe = /(^\s*\/\/\s*@actions?\s*:\s*)([^\r\n]+)/im;
  if (tagRe.test(code)) {
    code = code.replace(tagRe, (_m, prefix, listStr) => {
      const existing = listStr
        .split(/[|,;/]+/)
        .map((s) => s.trim())
        .filter((s) => s && !/^none$/i.test(s));
      const seen = new Set(existing.map((s) => s.toLowerCase()));
      for (const a of additions) {
        if (!seen.has(a.toLowerCase())) {
          existing.push(a);
          seen.add(a.toLowerCase());
        }
      }
      return `${prefix}${existing.join(', ')}`;
    });
  } else {
    code = `// @actions: Idle, Walk, ${additions.join(', ')}\n${code}`;
  }

  // 2. Ensure `actions: [...]` or `const actions = [...]` array also includes them
  const arrRe = /(\b(?:actions|states)\s*[:=]\s*\[)([^\]]*)(\])/;
  if (arrRe.test(code)) {
    code = code.replace(arrRe, (_m, pre, inner, post) => {
      const items = [];
      const itemRe = /['"]([^'"]+)['"]/g;
      let im;
      while ((im = itemRe.exec(inner)) !== null) items.push(im[1]);
      const seen = new Set(items.map((s) => s.toLowerCase()));
      for (const a of additions) {
        if (!seen.has(a.toLowerCase())) {
          items.push(a);
          seen.add(a.toLowerCase());
        }
      }
      return `${pre}${items.map((x) => `'${x}'`).join(', ')}${post}`;
    });
  }

  // 3. Inject motion transform wrapper if code does not yet branch on the new action(s)
  const missingKinematics = additions.filter(
    (a) => !new RegExp(`['"]${a.toLowerCase()}['"]`, 'i').test(code.replace(tagRe, '').replace(arrRe, ''))
  );
  if (missingKinematics.length === 0) {
    return code;
  }

  const buildMotionWrapper = (varAct, varT, varScale) => {
    const blocks = missingKinematics.map((a) => {
      const low = a.toLowerCase();
      if (low === 'jump' || low === 'hop' || low === 'leap' || low === 'bounce') {
        return `if (${varAct} === '${low}') { const __jp = Math.abs(Math.sin(${varT} * 5.2)); ctx.translate(0, -__jp * 28 * ${varScale}); ctx.rotate(Math.sin(${varT} * 5.2) * 0.12); }`;
      }
      if (low === 'fly' || low === 'hover' || low === 'soar' || low === 'glide') {
        return `if (${varAct} === '${low}') { ctx.translate(Math.sin(${varT} * 2.4) * 5 * ${varScale}, -(26 + Math.sin(${varT} * 3.8) * 9) * ${varScale}); ctx.rotate(Math.sin(${varT} * 2.4) * 0.09); }`;
      }
      if (low === 'run' || low === 'sprint' || low === 'dash' || low === 'gallop') {
        return `if (${varAct} === '${low}') { const __rn = Math.abs(Math.sin(${varT} * 9.2)); ctx.translate(Math.sin(${varT} * 4.6) * 3 * ${varScale}, -__rn * 7 * ${varScale}); ctx.rotate(0.11 + Math.sin(${varT} * 9.2) * 0.05); }`;
      }
      if (low === 'walk' || low === 'trot' || low === 'travel' || low === 'march') {
        return `if (${varAct} === '${low}') { const __wk = Math.abs(Math.sin(${varT} * 5.4)); ctx.translate(0, -__wk * 4 * ${varScale}); ctx.rotate(Math.sin(${varT} * 5.4) * 0.045); }`;
      }
      if (low === 'crouch' || low === 'duck' || low === 'sneak' || low === 'hide') {
        return `if (${varAct} === '${low}') { ctx.translate(0, 6 * ${varScale}); ctx.scale(1.06, 0.84); }`;
      }
      if (low === 'celebrate' || low === 'cheer' || low === 'victory') {
        return `if (${varAct} === '${low}') { const __cb = Math.abs(Math.sin(${varT} * 6.4)); ctx.translate(0, -__cb * 14 * ${varScale}); ctx.rotate(Math.sin(${varT} * 6.4) * 0.1); }`;
      }
      if (low === 'guard' || low === 'brace' || low === 'defend') {
        return `if (${varAct} === '${low}') { ctx.translate(-3 * ${varScale}, 2 * ${varScale}); ctx.rotate(-0.08); }`;
      }
      if (low === 'roar' || low === 'attack' || low === 'growl' || low === 'breathefire' || low === 'fire') {
        return `if (${varAct} === '${low}') { ctx.translate(Math.sin(${varT} * 14) * 2.5 * ${varScale}, -4 * ${varScale}); ctx.rotate(-0.12); }`;
      }
      if (low === 'look' || low === 'scan' || low === 'examine') {
        return `if (${varAct} === '${low}') { ctx.rotate(Math.sin(${varT} * 2.6) * 0.08); }`;
      }
      if (low === 'sleep' || low === 'rest' || low === 'nap') {
        return `if (${varAct} === '${low}') { const __sp = 1 + Math.sin(${varT} * 1.6) * 0.04; ctx.scale(1.04, __sp * 0.9); }`;
      }
      if (low === 'spin' || low === 'roll' || low === 'flip') {
        return `if (${varAct} === '${low}') { ctx.translate(0, -24 * ${varScale}); ctx.rotate(${varT} * 4.5); ctx.translate(0, 24 * ${varScale}); }`;
      }
      return `if (${varAct} === '${low}') { ctx.translate(Math.sin(${varT} * 4.2) * 4 * ${varScale}, -Math.abs(Math.sin(${varT} * 4.8)) * 12 * ${varScale}); ctx.rotate(Math.sin(${varT} * 4.2) * 0.08); }`;
    });
    return blocks.join('\n  ');
  };

  // Module style (`export default { ..., draw(ctx, state, t, helpers) { ... } }`)
  const drawBodyRe = /(\bdraw\s*\(\s*([a-zA-Z_$][\w$]*)\s*,\s*([a-zA-Z_$][\w$]*)\s*,\s*([a-zA-Z_$][\w$]*)\s*(?:,\s*([a-zA-Z_$][\w$]*))?\s*\)\s*\{)/;
  if (drawBodyRe.test(code)) {
    return code.replace(drawBodyRe, (_m, head, _ctxName, stateName, tName, helpersName) => {
      const actExpr = helpersName
        ? `String(${stateName}?.action || ${helpersName}?.action || 'idle').toLowerCase()`
        : `String(${stateName}?.action || 'idle').toLowerCase()`;
      const scaleExpr = helpersName ? `(${helpersName}?.scale || 1)` : `(${stateName}?.scale || 1)`;
      const motion = buildMotionWrapper('__injAct', tName, '__injS');
      return `${head}
  const __injAct = ${actExpr};
  const __injS = ${scaleExpr};
  ctx.save();
  ${motion}
  try {`;
    }).replace(/\}\s*\};?\s*$/, `  } finally { ctx.restore(); }\n  }\n};`);
  }

  // Raw Studio script body
  const motion = buildMotionWrapper('__injAct', 't', '(scale || 1)');
  return `// @actions: ${(code.match(tagRe)?.[2] || additions.join(', '))}
const __injAct = String(action || 'idle').toLowerCase();
ctx.save();
${motion}
try {
${code}
} finally { ctx.restore(); }`;
}

/**
 * Mode 3 (Forge) procedural <canvas> asset generator supporting Equipment, Character, Background, and Overlay/FX,
 * plus iterative modifications on a previous blueprint.
 */
export function buildEquipmentBlueprintLocally(prompt, options = {}) {
  const raw = String(prompt || '').trim() || 'Tactical Blaster';
  const p = raw.toLowerCase();
  const prev = options?.previousBlueprint || null;

  // Detect modification intent against an existing forged blueprint
  const requestedNewActions = parseRequestedNewActions(raw);
  const isModifyIntent =
    Boolean(prev) &&
    (requestedNewActions.length > 0 ||
      /(make\s*it|change|modify|color|bigger|larger|smaller|red|blue|cyan|gold|green|purple|orange|scope|glow|faster|slower|\breal\b|realistic|relastic|detailed|more\s*detail|details|anatomy|improve|better|enhance|refine|polish|upgrade|edit|add\s*action)/.test(p) ||
      p.split(/\s+/).length <= 4 && !/(gun|rifle|pistol|sword|blade|crown|hat|helmet|shield|jetpack|cloak|staff|wolf|bot|robot|city|rain|snow|lightning)/.test(p));

  if (isModifyIntent && prev?.drawCode) {
    let nextCode = prev.drawCode;
    let modNotes = [];
    let nextMeta = null;

    if (requestedNewActions.length > 0) {
      nextCode = injectActionsIntoDrawCode(nextCode, requestedNewActions);
      modNotes.push(`added action(s): ${requestedNewActions.join(', ')}`);
    }
    const colorSwap = {
      red: '#ef4444',
      crimson: '#f43f5e',
      blue: '#38bdf8',
      cyan: '#22d3ee',
      gold: '#f5ce4e',
      green: '#34d399',
      purple: '#a855f7',
      orange: '#fb923c',
    };
    for (const [cName, cHex] of Object.entries(colorSwap)) {
      if (new RegExp(`\\b${cName}\\b`).test(p)) {
        nextCode = nextCode.replace(/#[0-9a-fA-F]{6}/, cHex);
        modNotes.push(`accent color -> ${cName}`);
        break;
      }
    }
    if (/(bigger|larger|huge|giant|scale\s*up|grow|zoom\s*in)/.test(p)) {
      nextCode = `ctx.save();\nctx.scale(1.25, 1.25);\n${nextCode}\nctx.restore();`;
      modNotes.push('scale -> 1.25x');
    } else if (/(smaller|tiny|mini|scale\s*down|shrink|zoom\s*out)/.test(p)) {
      nextCode = `ctx.save();\nctx.scale(0.8, 0.8);\n${nextCode}\nctx.restore();`;
      modNotes.push('scale -> 0.80x');
    }
    const isHeadlightGlow = /\b(headlight|lamp|beam|bulb|front light)\b/.test(p) && /\b(glow|bright|brighter|light|shine|beam|stronger)\b/.test(p);
    if (isHeadlightGlow) {
      if (nextCode.includes('0.55')) {
        nextCode = nextCode.replace(/0\.55/g, '0.92');
      }
      nextCode = `${nextCode}
// Targeted Headlight Glow Boost
ctx.save();
const hx = 16 * scale, hy = -27 * scale;
const hGlow = ctx.createRadialGradient(hx, hy, 1 * scale, hx, hy, 20 * scale);
hGlow.addColorStop(0, 'rgba(255, 255, 224, 0.95)');
hGlow.addColorStop(0.4, 'rgba(254, 240, 138, 0.55)');
hGlow.addColorStop(1, 'rgba(254, 240, 138, 0)');
ctx.fillStyle = hGlow;
ctx.beginPath();
ctx.arc(hx, hy, 20 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.restore();`;
      modNotes.push('boosted headlight glow only');
    } else if (/\b(glow|neon|bright|laser)\b/.test(p) && !nextCode.includes('shadowBlur')) {
      nextCode = `ctx.save();\nctx.shadowColor = '#f5ce4e';\nctx.shadowBlur = 10 * scale;\n${nextCode}\nctx.restore();`;
      modNotes.push('added rim glow');
    }
    if (/(\breal\b|realistic|relastic|detailed|more\s*detail|details|anatomy|improve|better|enhance|refine|polish|upgrade)/.test(p)) {
      const prevSubject = `${prev.name || ''} ${(prev.tags || []).join(' ')} ${p}`.toLowerCase();
      if (/\b(deer|stag|buck|elk|reindeer)\b/.test(prevSubject) && !prev.drawCode.includes('sculptedStagV2')) {
        const upgradedStag = buildEquipmentBlueprintLocally(
          `realistic detailed majestic red deer stag ${p}`,
          { assetRole: 'character' }
        );
        nextCode = requestedNewActions.length > 0
          ? injectActionsIntoDrawCode(upgradedStag.drawCode, requestedNewActions)
          : upgradedStag.drawCode;
        nextMeta = upgradedStag;
        modNotes.push('upgraded to sculpted cutout anatomy, tapered limbs & antlers');
      } else if (/\b(panda|giant\s*panda)\b/.test(prevSubject) && !prev.drawCode.includes('sculptedPandaV2')) {
        const upgradedPanda = buildEquipmentBlueprintLocally(
          `realistic detailed giant panda bear ${p}`,
          { assetRole: 'character' }
        );
        nextCode = requestedNewActions.length > 0
          ? injectActionsIntoDrawCode(upgradedPanda.drawCode, requestedNewActions)
          : upgradedPanda.drawCode;
        nextMeta = upgradedPanda;
        modNotes.push('upgraded to sculpted cutout bear anatomy, shaded fur coat & paws');
      }
      if (!nextMeta && !nextCode.includes('extraDetailPass')) {
        if (nextCode.includes('wheelY')) {
          nextCode = `${nextCode}
// extraDetailPass: disc brakes, bottle cage & front fender
ctx.save();
ctx.strokeStyle = '#94a3b8';
ctx.lineWidth = 1.3 * scale;
for (const wx of [-22 * scale, 22 * scale]) {
  ctx.beginPath();
  ctx.arc(wx, -11.5 * scale, 4.6 * scale, 0, Math.PI * 2);
  ctx.stroke();
}
// Front fender
ctx.strokeStyle = '#334155';
ctx.lineWidth = 2.4 * scale;
ctx.beginPath();
ctx.arc(22 * scale, -11.5 * scale, 14.5 * scale, Math.PI * 1.15, Math.PI * 1.75);
ctx.stroke();
// Water bottle & cage on down tube
ctx.fillStyle = '#e2e8f0';
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.2 * scale;
ctx.save();
ctx.translate(4 * scale, -18 * scale);
ctx.rotate(-0.62);
ctx.beginPath();
ctx.roundRect(-2.2 * scale, -5 * scale, 4.4 * scale, 9 * scale, 1.5 * scale);
ctx.fill();
ctx.stroke();
ctx.restore();
ctx.restore();`;
          modNotes.push('added disc brakes, front fender & bottle cage');
        } else if (prev.assetRole === 'character') {
          nextCode = `${nextCode}
// extraDetailPass: organic fur highlights & rim light
ctx.save();
if (typeof drawRimLight === 'function') {
  drawRimLight(ctx, 0, -26 * scale, 24 * scale, '#fde68a', 0.42);
}
ctx.globalAlpha = 0.28;
ctx.fillStyle = '#fde68a';
for (const [dx, dy, dr] of [[-7, -25, 1.8], [-2, -27, 1.5], [4, -24, 1.7], [-5, -21, 1.3]]) {
  ctx.beginPath();
  ctx.arc(dx * scale, dy * scale, dr * scale, 0, Math.PI * 2);
  ctx.fill();
}
ctx.restore();`;
          modNotes.push('added organic coat dapples & rim light');
        } else {
          nextCode = `${nextCode}
// extraDetailPass: specular rim & rivets
ctx.save();
ctx.globalAlpha = 0.55;
ctx.strokeStyle = '#ffffff';
ctx.lineWidth = 1.2 * scale;
ctx.beginPath();
ctx.moveTo(-8 * scale, -10 * scale);
ctx.lineTo(8 * scale, -10 * scale);
ctx.stroke();
ctx.fillStyle = '#f5ce4e';
for (const rx of [-6, 0, 6]) {
  ctx.beginPath();
  ctx.arc(rx * scale, -4 * scale, 1.1 * scale, 0, Math.PI * 2);
  ctx.fill();
}
ctx.restore();`;
          modNotes.push('added specular trim & rivet details');
        }
      }
    }
    if (modNotes.length > 0) {
      const check = compileCustomDrawCode(nextCode);
      const mergedActions = extractActionsFromDrawCode(nextCode);
      return {
        ...(nextMeta || prev),
        name: prev.name || nextMeta?.name,
        drawCode: nextCode,
        supportedActions: mergedActions.length > 0 ? mergedActions : prev.supportedActions,
        reasoning: `Modified "${prev.name}": ${modNotes.join(', ')}.`,
        compileError: check.error,
        source: 'fallback',
      };
    }
  }

  let role = options?.assetRole || 'equipment';
  const isCharacterCreature = /\b(cowboy|outlaw|outlaws|bandit|sheriff|gunslinger|rider|attacker|panda|frog|toad|bullfrog|treefrog|amphibian|dragon|bird|eagle|owl|phoenix|elephant|mammoth|rat|mouse|mice|rodent|hamster|gerbil|squirrel|chipmunk|rabbit|bunny|hare|donkey|mule|deer|stag|cow|bull|wolf|fox|lion|tiger|bear|cat|dog|knight|warrior|wizard|mage|ninja|samurai|pirate|astronaut|robot|drone|ghost|monster|character|companion|npc)\b/.test(p);
  const isGearItem = !isCharacterCreature && /\b(helmet|hat|crown|sword|blade|axe|hammer|spear|bow|gun|rifle|pistol|revolver|holster|saddle|shield|cloak|cape|armor|staff|wand|lantern|bike|bicycle|car|truck|boat|ship|tree|house|door|portal|chest|campfire)\b/.test(p);
  if (!options?.assetRole) {
    if (/(background|backdrop|sky|city|canyon|mountains|ruins|castle|forest|cave|western\s+town|dusty\s+trail|clearing)/.test(p)) role = 'background';
    else if (/(rain|snow|lightning|embers|storm|fog|mist|particles|fx|overlay|aura)/.test(p)) role = 'overlay';
    else if (isCharacterCreature || /(character|companion)/.test(p)) role = 'character';
  } else if (role === 'equipment' && !isGearItem && isCharacterCreature) {
    role = 'character';
  }

  let blueprint;

  if (role === 'background' && /\b(western|cowboy|trail|saloon|mesa|canyon|town)\b/.test(p)) {
    blueprint = {
      name: raw.length <= 28 ? raw : 'Western Frontier Trail',
      assetRole: 'background',
      category: 'Backgrounds',
      subCategory: 'Western',
      anchor: 'groundWorld',
      gripType: 'background_layer',
      supportedActions: ['Static', 'Pan'],
      tags: ['western', 'town', 'trail', 'background', 'sunset'],
      description: 'Lit Western sunset mesa, wooden frontier town, and dusty trail parallax backdrop.',
      drawCode: `// @format: layered_25d
// @actions: Static, Pan
const act = String(action || 'pan').toLowerCase();
const W = width || 540, H = height || 960, gY = groundY || H * 0.78;
const px = act === 'pan' ? (camX || 0) + t * 24 : (camX || 0);
const sky = ctx.createLinearGradient(0, -H * 0.25, 0, gY);
sky.addColorStop(0, '#1e1b2e'); sky.addColorStop(0.48, '#9a3412'); sky.addColorStop(1, '#fdba74');
ctx.fillStyle = sky; ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);
const mesaStep = 140 * scale, mesaOff = -((px * 0.14) % mesaStep);
ctx.fillStyle = '#5b2316';
for (let i = -2; i < Math.ceil(W / mesaStep) + 3; i++) {
  const mx = i * mesaStep + mesaOff;
  ctx.beginPath(); ctx.moveTo(mx, gY); ctx.lineTo(mx + 24 * scale, gY - 56 * scale);
  ctx.lineTo(mx + 96 * scale, gY - 56 * scale); ctx.lineTo(mx + 124 * scale, gY); ctx.closePath(); ctx.fill();
}
const bStep = 115 * scale, bOff = -((px * 0.36) % bStep);
for (let i = -2; i < Math.ceil(W / bStep) + 3; i++) {
  const bx = i * bStep + bOff, bh = (56 + (i % 2) * 20) * scale;
  ctx.fillStyle = '#291711'; ctx.fillRect(bx, gY - bh, 68 * scale, bh);
  ctx.fillStyle = 'rgba(253,186,116,0.5)'; ctx.fillRect(bx + 14 * scale, gY - bh + 16 * scale, 14 * scale, 16 * scale);
}
const gGrad = ctx.createLinearGradient(0, gY, 0, H * 1.2);
gGrad.addColorStop(0, '#7c3f1d'); gGrad.addColorStop(1, '#3b1d0e');
ctx.fillStyle = gGrad; ctx.fillRect(-W * 0.35, gY, W * 1.7, H * 0.65);`,
    };
  } else if (role === 'character' && /\b(cowboy|outlaw|outlaws|bandit|sheriff|gunslinger|attacker)\b/.test(p)) {
    const isOutlaw = /\b(outlaw|outlaws|bandit|attacker|villain)\b/.test(p);
    blueprint = {
      name: raw.length <= 28 ? raw : isOutlaw ? 'Outlaw Gunslinger' : 'Lone Cowboy Hero',
      assetRole: 'character',
      category: 'Characters',
      subCategory: isOutlaw ? 'Outlaws' : 'Heroes',
      anchor: 'groundWorld',
      gripType: isOutlaw ? 'opponent' : 'hero_override',
      supportedActions: ['Idle', 'Walk', 'Run', 'Draw', 'Shoot', 'Dodge', 'Disarm', 'Stumble'],
      tags: ['western', isOutlaw ? 'outlaw' : 'cowboy', 'gunslinger', 'cutout'],
      description: `Multi-Angle Face Kit cutout ${isOutlaw ? 'Outlaw Gunslinger with bandana' : 'Cowboy with Stetson hat, duster coat & holster'} supporting front, 3/4, side & back views.`,
      drawCode: `// @format: cutout_vector
// @actions: Idle, Walk, Run, Draw, Shoot, Dodge, Disarm, Stumble
const s = (typeof scale === 'number' && scale > 0) ? scale : 1;
const H = 96 * s;
const lw = Math.max(1.8, 0.06 * H);
const act = String(action || 'idle').toLowerCase();
const angle = String((typeof viewAngle !== 'undefined' ? viewAngle : state?.viewAngle || helpers?.viewAngle) || 'front').toLowerCase();
const isBack = angle === 'back';
const isSide = angle === 'side';
const isThreeQ = angle === 'three_quarter';
const faceShiftX = isSide ? 0.24 * H : isThreeQ ? 0.11 * H : 0;
const torsoW = isSide ? 11 * s : isThreeQ ? 15 * s : 17 * s;
const hipW = isSide ? 2.5 * s : 6 * s;
const isMove = act === 'walk' || act === 'run';
const phase = t * (act === 'run' ? 11 : 6);
const stride = isMove ? Math.sin(phase) * (act === 'run' ? 12 : 8) * s : 0;
const dodgeY = act === 'dodge' ? 13 * s : act === 'stumble' ? 16 * s : 0;
const lean = act === 'stumble' ? -0.34 : act === 'run' ? 0.16 : act === 'dodge' ? 0.22 : 0;
const bob = (isMove ? Math.abs(Math.sin(phase)) * 2.8 : Math.sin(t * 2.2) * 1.1) * s - dodgeY;
const ink = '#1c1917';
ctx.save();
ctx.lineCap = 'round';
ctx.lineJoin = 'round';
ctx.fillStyle = 'rgba(0,0,0,0.35)';
ctx.beginPath(); ctx.ellipse(0, 1.5 * s, 16 * s, 4.2 * s, 0, 0, Math.PI * 2); ctx.fill();
// Legs
ctx.strokeStyle = ink; ctx.lineWidth = lw;
ctx.beginPath(); ctx.moveTo(-hipW, -27 * s - bob); ctx.lineTo(-hipW - stride * 0.8, -3 * s); ctx.stroke();
ctx.beginPath(); ctx.moveTo(hipW, -27 * s - bob); ctx.lineTo(hipW + stride * 0.8, -3 * s); ctx.stroke();
// Torso duster capsule
ctx.save(); ctx.translate(0, -44 * s - bob); ctx.rotate(lean);
ctx.fillStyle = '${isOutlaw ? '#3f3f46' : '#78350f'}';
ctx.strokeStyle = ink; ctx.lineWidth = 3.2 * s;
ctx.beginPath(); ctx.roundRect(-torsoW * 0.88, -16 * s, torsoW * 1.76, 33 * s, 11 * s); ctx.fill(); ctx.stroke();
if (!isBack) {
  ctx.fillStyle = '#0f172a'; ctx.fillRect(-torsoW * 0.84, 5 * s, torsoW * 1.68, 4 * s);
  ctx.fillStyle = '#f59e0b'; ctx.fillRect(faceShiftX * 0.25 - 2.5 * s, 4.5 * s, 5 * s, 5 * s);
  ctx.fillStyle = '${isOutlaw ? '#991b1b' : '#b45309'}';
  ctx.beginPath(); ctx.moveTo(faceShiftX - 6 * s, -15 * s); ctx.lineTo(faceShiftX + 7 * s, -14 * s); ctx.lineTo(faceShiftX, -7 * s); ctx.closePath(); ctx.fill(); ctx.stroke();
} else {
  ctx.beginPath(); ctx.moveTo(0, -13 * s); ctx.lineTo(0, 14 * s); ctx.lineWidth = 1.8 * s; ctx.stroke();
}
ctx.restore();
// Face Kit Head + Stetson Hat
ctx.save(); ctx.translate(0, -76 * s - bob);
const hr = 19 * s;
ctx.fillStyle = '#fafaf9'; ctx.strokeStyle = ink; ctx.lineWidth = 3.4 * s;
ctx.beginPath(); ctx.arc(0, 0, hr, 0, Math.PI * 2); ctx.fill();
ctx.save(); ctx.clip();
ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
ctx.beginPath(); ctx.arc(0, 5 * s, hr, 0, Math.PI * 2); ctx.arc(0, -2.5 * s, hr * 0.96, 0, Math.PI * 2, true); ctx.fill('evenodd');
if (isBack) { ctx.fillStyle = '#292524'; ctx.fillRect(-hr, -hr, hr * 2, hr * 1.7); }
ctx.restore(); ctx.stroke();
if (!isBack) {
  const eyeH = (t % 3.1) > 2.96 ? 0.6 * s : 3.3 * s;
  ctx.fillStyle = ink;
  if (isSide) {
    ctx.beginPath(); ctx.ellipse(faceShiftX, -2.5 * s, 2.2 * s, eyeH, 0, 0, Math.PI * 2); ctx.fill();
  } else {
    const sp = isThreeQ ? 5.2 * s : 6.2 * s;
    ctx.beginPath(); ctx.ellipse(faceShiftX - sp, -2.5 * s, 2.2 * s, eyeH, 0, 0, Math.PI * 2);
    ctx.ellipse(faceShiftX + sp, -2.5 * s, 2.2 * s, eyeH, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.lineWidth = 2.2 * s;
  ctx.beginPath(); ctx.moveTo(faceShiftX - 4 * s, 6 * s); ctx.lineTo(faceShiftX + 4 * s, 6 * s); ctx.stroke();
}
ctx.fillStyle = '${isOutlaw ? '#18181b' : '#451a03'}'; ctx.strokeStyle = ink; ctx.lineWidth = 3 * s;
ctx.beginPath(); ctx.ellipse(0, -11 * s, (isSide ? 18 : 26) * s, 4.8 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
ctx.beginPath(); ctx.roundRect(-13 * s, -24 * s, 26 * s, 13 * s, 4 * s); ctx.fill(); ctx.stroke();
ctx.restore();
// Gun arm with solid ink ball hand
const armRaise = act === 'shoot' || act === 'draw' || act === 'disarm' ? -54 * s : -30 * s;
const handX = isSide ? 16 * s : torsoW + 5 * s;
ctx.strokeStyle = ink; ctx.lineWidth = lw;
ctx.beginPath(); ctx.moveTo(isSide ? 2 * s : torsoW * 0.85, -52 * s - bob); ctx.lineTo(handX, armRaise - bob); ctx.stroke();
ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(handX, armRaise - bob, 3.4 * s, 0, Math.PI * 2); ctx.fill();
if (!isBack && (act === 'shoot' || act === 'draw')) {
  ctx.fillStyle = '#475569'; ctx.strokeStyle = ink; ctx.lineWidth = 2 * s;
  ctx.fillRect(handX, armRaise - bob - 2.5 * s, 12 * s, 4 * s);
  ctx.strokeRect(handX, armRaise - bob - 2.5 * s, 12 * s, 4 * s);
  if (act === 'shoot' && Math.sin(t * 24) > 0.2) {
    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(handX + 14 * s, armRaise - bob, 5 * s, 0, Math.PI * 2); ctx.fill();
  }
}
ctx.restore();`,
    };
  } else if (role === 'equipment' && /\b(revolver|pistol|six[- ]?shooter|holster)\b/.test(p)) {
    blueprint = {
      name: raw.length <= 28 ? raw : 'Western Six-Shooter Revolver',
      assetRole: 'equipment',
      category: 'Weapons',
      subCategory: 'Firearms',
      anchor: 'primaryGrip',
      gripType: 'single_hand',
      supportedActions: ['Idle', 'Draw', 'Fire'],
      tags: ['revolver', 'gun', 'western', 'pistol'],
      description: 'Detailed blued-steel Western revolver with walnut grip & muzzle flash.',
      drawCode: `// @format: cutout_vector
// @actions: Idle, Draw, Fire
const act = String(action || 'idle').toLowerCase();
ctx.save();
ctx.fillStyle = '#78350f'; ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.4 * scale;
ctx.beginPath(); ctx.roundRect(-5 * scale, -1 * scale, 6 * scale, 10 * scale, 2 * scale); ctx.fill(); ctx.stroke();
const steel = ctx.createLinearGradient(-2 * scale, -6 * scale, 20 * scale, -1 * scale);
steel.addColorStop(0, '#94a3b8'); steel.addColorStop(1, '#334155');
ctx.fillStyle = steel;
ctx.beginPath(); ctx.roundRect(-2 * scale, -6 * scale, 21 * scale, 4.5 * scale, 1.5 * scale); ctx.fill(); ctx.stroke();
ctx.fillRect(2 * scale, -5 * scale, 7 * scale, 7 * scale);
if (act === 'fire' || recoilPulse > 0.25) {
  ctx.fillStyle = 'rgba(253, 224, 71, 0.92)';
  ctx.beginPath(); ctx.arc(22 * scale, -4 * scale, 6 * scale, 0, Math.PI * 2); ctx.fill();
}
ctx.restore();`,
    };
  } else if (role === 'background') {
    const isCyber = /(cyber|neon|city|future|sci)/.test(p);
    blueprint = {
      name: raw.length <= 28 ? raw : isCyber ? 'Neon Skyline Backdrop' : 'Midnight Peaks Backdrop',
      assetRole: 'background',
      category: 'Environment',
      subCategory: 'Backdrops',
      anchor: 'groundWorld',
      gripType: 'ground_prop',
      tags: ['background', 'environment', isCyber ? 'neon' : 'mountains'],
      description: 'Full-canvas layered parallax backdrop with lighting and atmospheric haze.',
      drawCode: `// Forged Procedural Backdrop
const W = width || 540;
const H = height || 960;
const gY = groundY || H * 0.78;
const sky = ctx.createLinearGradient(0, 0, 0, gY);
sky.addColorStop(0, '${isCyber ? '#090d1f' : '#0b1020'}');
sky.addColorStop(1, '${isCyber ? '#1e1b4b' : '#16243b'}');
ctx.fillStyle = sky;
ctx.fillRect(0, 0, W, gY);
ctx.fillStyle = '${isCyber ? '#1e293b' : '#0f172a'}';
for (let i = 0; i < 8; i++) {
  const bx = ((i * 110 - (camX || 0) * 0.2) % (W + 120)) - 40;
  const bh = (60 + (i % 3) * 45) * scale;
  ctx.fillRect(bx, gY - bh, 72 * scale, bh);
  ${isCyber ? "ctx.fillStyle = '#22d3ee'; ctx.fillRect(bx + 12 * scale, gY - bh + 14 * scale, 10 * scale, 5 * scale); ctx.fillStyle = '#1e293b';" : ''}
}
ctx.fillStyle = '#0c121e';
ctx.fillRect(0, gY, W, H - gY);`,
    };
  } else if (role === 'overlay') {
    const isSnow = /(snow|blizzard|winter|ice)/.test(p);
    const isEmber = /(ember|fire|spark|ash)/.test(p);
    blueprint = {
      name: raw.length <= 28 ? raw : isSnow ? 'Drifting Snow FX' : isEmber ? 'Floating Embers FX' : 'Storm Rain FX',
      assetRole: 'overlay',
      category: 'Effects & FX',
      subCategory: 'Atmospheric FX',
      anchor: 'groundWorld',
      gripType: 'ground_prop',
      tags: ['overlay', 'fx', isSnow ? 'snow' : isEmber ? 'embers' : 'rain'],
      description: 'Animated full-screen atmospheric particle & weather overlay.',
      drawCode: isSnow
        ? `// Forged Snow Overlay
const W = width || 540; const H = height || 960;
ctx.save();
ctx.fillStyle = 'rgba(241, 245, 249, 0.8)';
for (let i = 0; i < 34; i++) {
  const sx = ((i * 67 + Math.sin(t * 1.4 + i) * 28) % W + W) % W;
  const sy = ((i * 53 + t * (48 + (i % 4) * 14)) % H);
  ctx.beginPath();
  ctx.arc(sx, sy, (1.6 + (i % 3) * 0.8) * scale, 0, Math.PI * 2);
  ctx.fill();
}
ctx.restore();`
        : isEmber
        ? `// Forged Embers Overlay
const W = width || 540; const H = height || 960;
ctx.save();
for (let i = 0; i < 28; i++) {
  const ex = ((i * 73 + Math.sin(t * 2 + i) * 22) % W + W) % W;
  const ey = H - ((i * 49 + t * (55 + (i % 3) * 18)) % H);
  ctx.fillStyle = i % 2 === 0 ? 'rgba(251, 146, 60, 0.85)' : 'rgba(250, 204, 21, 0.75)';
  ctx.beginPath();
  ctx.arc(ex, ey, (1.8 + (i % 2)) * scale, 0, Math.PI * 2);
  ctx.fill();
}
ctx.restore();`
        : `// Forged Rain Overlay
const W = width || 540; const H = height || 960;
ctx.save();
ctx.strokeStyle = 'rgba(148, 197, 255, 0.48)';
ctx.lineWidth = 1.3 * scale;
for (let i = 0; i < 42; i++) {
  const rx = ((i * 59 - t * 40) % W + W) % W;
  const ry = ((i * 47 + t * 380) % H);
  ctx.beginPath();
  ctx.moveTo(rx, ry);
  ctx.lineTo(rx - 4 * scale, ry + 16 * scale);
  ctx.stroke();
}
ctx.restore();`,
    };
  } else if (role === 'character') {
    const isBot = /(bot|drone|robot|mech|cyber)/.test(p);
    const isPanda = /\b(panda|giant\s*panda)\b/.test(p);
    const isFrog = /\b(frog|toad|bullfrog|treefrog|amphibian)\b/.test(p);
    const isElephant = /\b(elephant|mammoth)\b/.test(p);
    const isRodent = /\b(rat|mouse|mice|rodent|hamster|gerbil|guinea\s*pig|squirrel|chipmunk|rabbit|bunny|hare)\b/.test(p);
    const isEquine = /\b(donkey|mule|burro|pony|zebra|steed)\b/.test(p);
    const isDeer = /\b(deer|stag|elk|reindeer|moose)\b/.test(p);
    const isWinged = /\b(bird|eagle|hawk|owl|raven|crow|phoenix|dragon|bat|griffin|pegasus|butterfly|bee|fly|wing)\b/.test(p);
    const isDragon = /\b(dragon|wyvern|drake)\b/.test(p);
    const isMonkey = /\b(monkey|chimp|baboon|macaque|ape)\b/.test(p);
    const isPredator = /\b(wolf|fox|dog|hound|lion|tiger|cat|panther|leopard|bear)\b/.test(p);
    const isHumanoid = /\b(knight|warrior|wizard|mage|witch|ninja|samurai|pirate|astronaut|soldier|king|queen|villager|girl|boy|man|woman|elf|orc|goblin|skeleton|zombie|hero|guard|monk|archer|cowboy|outlaw|bandit|sheriff|gunslinger|rider|stranger|traveler|shopkeeper|merchant|clerk|child|kid|civilian|townspeople|superman|shadow|phantom|figure|person)\b/.test(p);
    const hasPackGear = /\b(steampunk|pack|saddle|saddlebag|cargo|brass|rope|blanket)\b/.test(p);
    const isQuadruped =
      isEquine ||
      isDeer ||
      isPredator ||
      /\b(cow|bull|calf|ox|cattle|sheep|goat|pig|camel|rhino|hippo|animal|creature)\b/.test(p);
    const isCow = /\b(cow|bull|calf|ox|cattle)\b/.test(p);
    blueprint = isPanda
      ? {
          name: raw.length <= 28 && !/(\breal\b|realistic|relastic|detailed|modify|make it)/i.test(raw) ? raw : 'Giant Panda Bear',
          assetRole: 'character',
          category: 'Characters & NPCs',
          subCategory: 'Creatures',
          anchor: 'groundWorld',
          gripType: 'companion',
          tags: ['character', 'animal', 'panda', 'bear', 'realistic'],
          description: 'Sculpted Giant Panda with shaded fur gradients, dark shoulder harness, articulated paws, eye patches & bamboo shoot.',
          drawCode: `// Forged Realistic Cutout Giant Panda (sculptedPandaV2, origin 0,0 = ground feet)
// @actions: Idle, Walk, Chew, Sit, Roll
export default {
  actions: ['Idle', 'Walk', 'Chew', 'Sit', 'Roll'],
  draw(ctx, state, t, helpers) {
    const s = (helpers.scale || 1) * 1.15;
    const act = String(state?.action || helpers.action || 'idle').toLowerCase();
    const isWalk = act === 'walk' || act === 'run';
    const isSit = act === 'sit' || act === 'chew';
    const isChew = act === 'chew';
    const isRoll = act === 'roll';
    const isJump = act === 'jump' || act === 'hop';
    const spd = act === 'run' ? 8.2 : 4.8;
    const stride = isWalk ? Math.sin(t * spd) * 7.5 * s : 0;
    const jumpArc = isJump ? Math.abs(Math.sin(t * 5.2)) * 28 * s : 0;
    const bob = (isWalk ? Math.abs(Math.sin(t * spd)) * 2.2 * s : Math.sin(t * 2.1) * 0.8 * s) + jumpArc;
    const chewBob = isChew ? Math.sin(t * 7.5) * 1.4 * s : 0;

    ctx.save();
    // Ground Contact Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0, 1.5 * s, Math.max(12, 26 - jumpArc * 0.25) * s, 5.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isRoll) {
      ctx.translate(Math.sin(t * 2.4) * 12 * s, -22 * s);
      ctx.rotate(t * 4.2);
      ctx.translate(0, 22 * s);
    }

    ctx.translate(0, -bob);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    function drawBearLeg(hx, hy, fx, fy, fillCol) {
      ctx.fillStyle = fillCol;
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.4 * s;
      ctx.beginPath();
      ctx.moveTo(hx - 5.2 * s, hy);
      ctx.quadraticCurveTo(fx - 5.5 * s, (hy + fy) * 0.55, fx - 4.4 * s, fy - 1.5 * s);
      ctx.quadraticCurveTo(fx, fy + 1.5 * s, fx + 4.4 * s, fy - 1.5 * s);
      ctx.quadraticCurveTo(fx + 5.2 * s, (hy + fy) * 0.5, hx + 4.8 * s, hy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Far-side Hind & Front Legs (darker depth-separated tone #090d16)
    if (!isSit) {
      drawBearLeg(-13 * s, -15 * s, -13 * s - stride, 0, '#090d16');
      drawBearLeg(11 * s, -15 * s, 11 * s + stride, 0, '#090d16');
    }

    // Sculpted White-Cream Fur Body + Subtle Underbelly Shading
    const furGrad = ctx.createLinearGradient(0, -40 * s, 0, -10 * s);
    furGrad.addColorStop(0, '#ffffff');
    furGrad.addColorStop(0.65, '#f1f5f9');
    furGrad.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = furGrad;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    if (isSit) {
      ctx.ellipse(-2 * s, -18 * s, 19 * s, 16.5 * s, -0.18, 0, Math.PI * 2);
    } else {
      ctx.moveTo(-20 * s, -24 * s);
      ctx.bezierCurveTo(-19 * s, -39 * s, -4 * s, -39 * s, 8 * s, -36 * s);
      ctx.bezierCurveTo(18 * s, -35 * s, 21 * s, -22 * s, 18 * s, -14 * s);
      ctx.bezierCurveTo(11 * s, -11 * s, -8 * s, -11 * s, -17 * s, -15 * s);
      ctx.quadraticCurveTo(-21 * s, -19 * s, -20 * s, -24 * s);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Signature Black Shoulder Saddle Harness
    const bandGrad = ctx.createLinearGradient(2 * s, -37 * s, 18 * s, -16 * s);
    bandGrad.addColorStop(0, '#1e293b');
    bandGrad.addColorStop(1, '#090d16');
    ctx.fillStyle = bandGrad;
    ctx.beginPath();
    ctx.ellipse(9 * s, isSit ? -24 * s : -25 * s, 7.2 * s, 12.5 * s, -0.22, 0, Math.PI * 2);
    ctx.fill();

    // Small Round Black Tail
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-19.5 * s, isSit ? -9 * s : -23 * s, 3.2 * s, 0, Math.PI * 2);
    ctx.fill();

    // Near-side Legs (seated tucked paws vs walking stride)
    if (isSit) {
      drawBearLeg(-10 * s, -11 * s, -11 * s, 0, '#1e293b');
      drawBearLeg(9 * s, -12 * s, 15 * s, -1 * s, '#1e293b');
      // Soft pink/grey paw pad highlight
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(16.5 * s, -3 * s, 2.1 * s, 0, Math.PI * 2);
      ctx.fill();
    } else {
      drawBearLeg(-10 * s, -15 * s, -10 * s + stride, 0, '#1e293b');
      drawBearLeg(13 * s, -15 * s, 13 * s - stride, 0, '#1e293b');
    }

    // Panda Head (sculpted cheek fur + black ears + characteristic eye patches + muzzle)
    ctx.save();
    ctx.translate(isSit ? 6 * s : 16 * s, (isSit ? -36 : -30) * s + chewBob * 0.4);

    // Black Fuzzy Ears
    ctx.fillStyle = '#090d16';
    for (const [ex, ey] of [[-5, -10.5], [7.5, -9.5]]) {
      ctx.beginPath();
      ctx.arc(ex * s, ey * s, 4.3 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Head Sphere with Warm White Fur Gradient
    const headGrad = ctx.createRadialGradient(-2 * s, -4 * s, 2 * s, 1 * s, -1 * s, 14 * s);
    headGrad.addColorStop(0, '#ffffff');
    headGrad.addColorStop(0.75, '#f1f5f9');
    headGrad.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = headGrad;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.55 * s;
    ctx.beginPath();
    ctx.ellipse(1.5 * s, -1 * s, 12.2 * s, 10.6 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tilted Charcoal Eye Patches
    ctx.fillStyle = '#0f172a';
    for (const [px, py, rot] of [[-1.5, -2.5, -0.35], [7.5, -2.0, 0.3]]) {
      ctx.save();
      ctx.translate(px * s, py * s);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.1 * s, 2.3 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0.7 * s, -0.6 * s, 0.85 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Wet Dark Nose & Gentle Muzzle Smile
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.ellipse(5.5 * s, 2.2 * s, 2.4 * s, 1.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.arc(4.2 * s, 4.3 * s, 1.8 * s, 0.1, Math.PI * 0.85);
    ctx.arc(7.2 * s, 4.3 * s, 1.8 * s, 0.15, Math.PI * 0.9);
    ctx.stroke();

    // Fresh Green Bamboo Stalk when Chewing/Sitting
    if (isChew || isSit) {
      ctx.save();
      ctx.translate(10 * s, 6 * s + chewBob);
      ctx.rotate(-0.35);
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 2.6 * s;
      ctx.beginPath();
      ctx.moveTo(0, 12 * s);
      ctx.lineTo(0, -14 * s);
      ctx.stroke();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.ellipse(3.5 * s, -9 * s, 4.2 * s, 1.6 * s, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    if (typeof helpers.drawRimLight === 'function') {
      helpers.drawRimLight(ctx, 2 * s, -24 * s, 22 * s, '#ffffff', 0.28);
    }
    ctx.restore();
  }
};`,
        }
      : isFrog
      ? {
          name: raw.length <= 28 ? raw : 'Spotted Green Frog',
          assetRole: 'character',
          category: 'Characters & NPCs',
          subCategory: 'Creatures',
          anchor: 'groundWorld',
          gripType: 'companion',
          tags: ['character', 'animal', 'frog', 'amphibian'],
          description: 'Articulated spotted green frog with extending hind legs, pulsing vocal sac, blinking golden eyes, and hop cycle.',
          drawCode: `// Forged Spotted Green Frog (origin 0,0 = ground feet)
// @actions: Idle, Hop, Jump, Walk, Croak
const act = String(action || 'idle').toLowerCase();
const isHop = act === 'hop' || act === 'jump';
const isWalk = act === 'walk' || act === 'run';
const isCroak = act === 'croak' || act === 'attack';
const hopPhase = isHop ? Math.abs(Math.sin(t * 4.8)) : isWalk ? Math.abs(Math.sin(t * 7.2)) * 0.45 : 0;
const hopY = hopPhase * (isHop ? 26 : 9) * scale;
const crouch = isHop ? Math.max(0, Math.cos(t * 4.8)) * 4 * scale : Math.sin(t * 2.4) * 1.1 * scale;
const legExtend = hopPhase * 11 * scale;
const throatPulse = isCroak ? (0.65 + 0.35 * Math.sin(t * 9)) * 7 * scale : (0.5 + 0.5 * Math.sin(t * 3.1)) * 2.5 * scale;
const blink = Math.sin(t * 2.7) > 0.96 ? 0.18 : 1;
ctx.save();
// Ground shadow
ctx.fillStyle = 'rgba(0,0,0,0.34)';
ctx.beginPath();
ctx.ellipse(0, 1.5 * scale, (22 - hopPhase * 6) * scale, (4.8 - hopPhase * 1.2) * scale, 0, 0, Math.PI * 2);
ctx.fill();
ctx.translate(0, -hopY + crouch);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.6 * scale;
// Far Hind Leg
ctx.fillStyle = '#365314';
ctx.beginPath();
ctx.ellipse(-9 * scale - legExtend * 0.55, -8 * scale + legExtend * 0.35, 11 * scale, 6 * scale, -0.45 + hopPhase * 0.55, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
// Torso & Belly Gradient
const bodyGrad = ctx.createLinearGradient(0, -34 * scale, 0, -2 * scale);
bodyGrad.addColorStop(0, '#65a30d');
bodyGrad.addColorStop(0.6, '#4d7c0f');
bodyGrad.addColorStop(1, '#bef264');
ctx.fillStyle = bodyGrad;
ctx.beginPath();
ctx.ellipse(0, -14 * scale, 18 * scale, 12.5 * scale, -0.22, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
// Cream belly highlight
ctx.fillStyle = '#ecfccb';
ctx.beginPath();
ctx.ellipse(3 * scale, -9 * scale, 12 * scale, 6.5 * scale, -0.15, 0, Math.PI * 2);
ctx.fill();
// Inflating Vocal Sac (Throat)
if (throatPulse > 0.5) {
  ctx.fillStyle = '#d9f99d';
  ctx.beginPath();
  ctx.ellipse(14 * scale, -11 * scale, (4.5 + throatPulse * 0.45) * scale, (3.8 + throatPulse * 0.55) * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}
// Dorsal Spots
ctx.fillStyle = '#1a2e05';
for (const [sx, sy, sr] of [[-8, -19, 2.4], [-1, -22, 2.8], [-12, -14, 2.0], [5, -18, 2.1]]) {
  ctx.beginPath();
  ctx.ellipse(sx * scale, sy * scale, sr * scale, (sr * 0.72) * scale, -0.3, 0, Math.PI * 2);
  ctx.fill();
}
// Snout & Head Ridge
ctx.fillStyle = '#65a30d';
ctx.beginPath();
ctx.ellipse(13 * scale, -18 * scale, 9.5 * scale, 6.8 * scale, 0.1, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
// Mouth Line
ctx.beginPath();
ctx.moveTo(8 * scale, -15 * scale);
ctx.quadraticCurveTo(16 * scale, -13.5 * scale, 22 * scale, -16 * scale);
ctx.stroke();
// Golden Bulging Eyes
for (const [ex, ey] of [[10, -25], [16, -24]]) {
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(ex * scale, ey * scale, 4.1 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(ex * scale, ey * scale, 2.2 * scale, 1.4 * blink * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc((ex + 0.8) * scale, (ey - 1.1) * scale, 0.8 * scale, 0, Math.PI * 2);
  ctx.fill();
}
// Front Forearm & Webbed Foot
ctx.fillStyle = '#84cc16';
ctx.beginPath();
ctx.roundRect(7 * scale, -10 * scale, 5.5 * scale, 10 * scale, 2.5 * scale);
ctx.fill();
ctx.stroke();
// Near Muscular Hind Thigh + Folded Shin
ctx.fillStyle = '#4d7c0f';
ctx.beginPath();
ctx.ellipse(-6 * scale - legExtend * 0.5, -9 * scale + legExtend * 0.35, 11 * scale, 6.2 * scale, -0.38 + hopPhase * 0.6, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#65a30d';
ctx.beginPath();
ctx.roundRect(-14 * scale - legExtend, -4 * scale + legExtend * 0.6, 13 * scale, 4 * scale, 2 * scale);
ctx.fill();
ctx.stroke();
ctx.restore();`,
        }
      : isElephant
      ? {
          name: raw.length <= 28 ? raw : 'Forest Elephant',
          assetRole: 'character',
          category: 'Characters & NPCs',
          subCategory: 'Creatures',
          anchor: 'groundWorld',
          gripType: 'companion',
          tags: ['character', 'animal', 'elephant'],
          description: 'Detailed articulated elephant with curved trunk, large ear, ivory tusk, and animated stride.',
          drawCode: `// Forged Detailed Elephant (origin 0,0 = ground feet)
// @actions: Idle, Walk, Run
const isMove = action === 'walk' || action === 'run';
const spd = action === 'run' ? 8.5 : 4.5;
const stride = isMove ? Math.sin(t * spd) * 7 * scale : 0;
const bob = isMove ? Math.abs(Math.sin(t * spd)) * 2 * scale : Math.sin(t * 2) * 0.8 * scale;
const trunkSwing = Math.sin(t * 2.6) * 3.5 * scale;
ctx.save();
// Ground shadow
ctx.fillStyle = 'rgba(0,0,0,0.34)';
ctx.beginPath();
ctx.ellipse(0, 1.5 * scale, 28 * scale, 5.5 * scale, 0, 0, Math.PI * 2);
ctx.fill();
// Tail
ctx.strokeStyle = '#475569';
ctx.lineWidth = 2.4 * scale;
ctx.lineCap = 'round';
ctx.beginPath();
ctx.moveTo(-21 * scale, -26 * scale - bob);
ctx.quadraticCurveTo(-28 * scale, -21 * scale + Math.sin(t * 3.5) * 3 * scale, -26 * scale, -12 * scale);
ctx.stroke();
// 4 Thick Pillar Legs
for (const [lx, ph] of [[-15, 1], [-8, -1], [8, -1], [14, 1]]) {
  ctx.strokeStyle = ph > 0 ? '#64748b' : '#475569';
  ctx.lineWidth = 6.2 * scale;
  ctx.beginPath();
  ctx.moveTo(lx * scale, -18 * scale - bob);
  ctx.lineTo(lx * scale + stride * ph * 0.5, -9 * scale);
  ctx.lineTo(lx * scale + stride * ph, -1 * scale);
  ctx.stroke();
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect((lx - 2.6) * scale + stride * ph, -2.5 * scale, 5.2 * scale, 2.5 * scale);
}
// Massive Body
const bodyGrad = ctx.createLinearGradient(0, -40 * scale, 0, -14 * scale);
bodyGrad.addColorStop(0, '#94a3b8');
bodyGrad.addColorStop(1, '#475569');
ctx.fillStyle = bodyGrad;
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.6 * scale;
ctx.beginPath();
ctx.ellipse(-2 * scale, -27 * scale - bob, 22 * scale, 14 * scale, 0, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
// Head, Trunk, Ivory Tusk, Large Ear & Eye
ctx.save();
ctx.translate(18 * scale, -32 * scale - bob);
ctx.fillStyle = '#64748b';
ctx.beginPath();
ctx.arc(0, 0, 11 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
// Curved Trunk
ctx.strokeStyle = '#64748b';
ctx.lineWidth = 5.4 * scale;
ctx.beginPath();
ctx.moveTo(8 * scale, 1 * scale);
ctx.quadraticCurveTo(17 * scale, 9 * scale, 14 * scale + trunkSwing, 19 * scale);
ctx.quadraticCurveTo(12 * scale + trunkSwing, 23 * scale, 17 * scale + trunkSwing, 22 * scale);
ctx.stroke();
// Ivory Tusk
ctx.fillStyle = '#fef3c7';
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.2 * scale;
ctx.beginPath();
ctx.moveTo(6 * scale, 5 * scale);
ctx.quadraticCurveTo(14 * scale, 9 * scale, 17 * scale, 3 * scale);
ctx.quadraticCurveTo(12 * scale, 6 * scale, 6 * scale, 2 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Large Ear
ctx.fillStyle = '#475569';
ctx.beginPath();
ctx.ellipse(-5 * scale, 0, 7.5 * scale, 10.5 * scale, -0.15, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
// Eye
ctx.fillStyle = '#0f172a';
ctx.beginPath();
ctx.arc(4 * scale, -3 * scale, 1.7 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#ffffff';
ctx.beginPath();
ctx.arc(4.5 * scale, -3.4 * scale, 0.6 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.restore();
ctx.restore();`,
        }
      : isRodent
      ? {
          name:
            raw.length <= 28 && !/(\bthis is not\b|\bmake\s+(?:a\s+)?rat\b|realistic|relastic|detailed)/i.test(raw)
              ? raw
              : /\b(mouse|mice)\b/.test(p)
              ? 'Cute Field Mouse'
              : /\b(rabbit|bunny|hare)\b/.test(p)
              ? 'Cottontail Bunny'
              : 'Cute Gray Rat',
          assetRole: 'character',
          category: 'Characters & NPCs',
          subCategory: 'Creatures',
          anchor: 'groundWorld',
          gripType: 'companion',
          tags: ['character', 'animal', 'rat', 'mouse', 'rodent'],
          supportedActions: ['Idle', 'Walk', 'Run', 'SniffGround', 'TwitchWhiskers', 'Scamper', 'SitAlert', 'WagTail'],
          description: 'Sculpted gray rodent with rounded pink-lined ears, tapered whiskered snout, arched furred back, scampering paws, and long curling tail.',
          drawCode: `// Forged Cute Rodent (origin 0,0 = ground feet)
// @actions: Idle, Walk, Run, SniffGround, TwitchWhiskers, Scamper, SitAlert, WagTail
const s = scale || 1;
const act = String((state && state.action) || (helpers && helpers.action) || action || 'idle').toLowerCase();
const isRun = act === 'run' || act.includes('scamper');
const isWalk = act === 'walk' || isRun;
const isSniff = act.includes('sniff');
const isTwitch = act.includes('whisker') || act.includes('twitch');
const isSit = act.includes('sit') || act.includes('alert');
const isWag = act.includes('wag') || act.includes('tail');
const coatWarm = /\b(brown|tan|cinnamon|chestnut)\b/.test('${p}') ? '#92400e' : /\b(white|snow|albino)\b/.test('${p}') ? '#e2e8f0' : '#94a3b8';
const coatDark = /\b(brown|tan|cinnamon|chestnut)\b/.test('${p}') ? '#5c2809' : /\b(white|snow|albino)\b/.test('${p}') ? '#94a3b8' : '#475569';
const coatMid = /\b(brown|tan|cinnamon|chestnut)\b/.test('${p}') ? '#78350f' : /\b(white|snow|albino)\b/.test('${p}') ? '#cbd5e1' : '#64748b';
const spd = isRun ? 13 : isWalk ? 6.8 : 2.6;
const stride = isWalk ? Math.sin(t * spd) * (isRun ? 9 : 6) * s : 0;
const bob = isWalk ? Math.abs(Math.sin(t * spd)) * (isRun ? 4.2 : 2.2) * s : Math.sin(t * 2.4) * 1.1 * s;
const bodyPitch = isSit ? -0.38 : isSniff ? 0.22 + Math.sin(t * 10) * 0.06 : isRun ? Math.sin(t * spd) * 0.07 : 0;
const headBob = isSniff ? 4.5 * s + Math.abs(Math.sin(t * 11)) * 2.5 * s : isSit ? -6 * s : 0;
const tailWag = Math.sin(t * (isWag ? 11 : isRun ? 9 : 3.2)) * (isWag ? 9 : 4.5) * s;
const whiskerAmp = isTwitch || isSniff ? Math.sin(t * 22) * 3.2 * s : Math.sin(t * 4) * 0.9 * s;
const earTwitch = isTwitch || isSit ? Math.sin(t * 14) * 0.14 : Math.sin(t * 2.5) * 0.04;

ctx.save();
// Ground Contact Shadow
ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
ctx.beginPath();
ctx.ellipse(0, 1.5 * s, (isSit ? 17 : 23) * s, 4.8 * s, 0, 0, Math.PI * 2);
ctx.fill();

ctx.save();
ctx.translate(0, (isSit ? -3 : 0) * s - bob);
ctx.rotate(bodyPitch);

// Long Smooth Curved Pink Tail
ctx.strokeStyle = '#fda4af';
ctx.lineWidth = 3.2 * s;
ctx.lineCap = 'round';
ctx.beginPath();
ctx.moveTo(-17 * s, -12 * s);
ctx.bezierCurveTo(-30 * s, -10 * s + tailWag * 0.4, -36 * s, -22 * s - tailWag, -44 * s, -17 * s + tailWag * 0.8);
ctx.stroke();
ctx.strokeStyle = '#be185d';
ctx.lineWidth = 0.8 * s;
ctx.stroke();

// Far-side Hind & Fore Paws (darker depth separation)
ctx.fillStyle = '#f9a8d4';
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.2 * s;
for (const [px, py, ph] of [[-11, -2.5, -1], [10, -2.5, 1]]) {
  ctx.save();
  ctx.translate(px * s + stride * 0.85 * ph, py * s);
  ctx.fillStyle = coatDark;
  ctx.beginPath();
  ctx.ellipse(0, -3.5 * s, 4.4 * s, 4.8 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f472b6';
  ctx.beginPath();
  ctx.ellipse(2.5 * s, 1 * s, 4.5 * s, 2.2 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// Sculpted Plump Rodent Torso + Soft Pale Belly
const coatGrad = ctx.createLinearGradient(0, -28 * s, 0, -4 * s);
coatGrad.addColorStop(0, coatWarm);
coatGrad.addColorStop(0.65, coatMid);
coatGrad.addColorStop(1, coatDark);
ctx.fillStyle = coatGrad;
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.6 * s;
ctx.beginPath();
ctx.moveTo(-19 * s, -11 * s);
ctx.bezierCurveTo(-20 * s, -26 * s, -3 * s, -29 * s, 12 * s, -20 * s);
ctx.bezierCurveTo(18 * s, -15 * s, 17 * s, -6 * s, 8 * s, -5.5 * s);
ctx.quadraticCurveTo(-8 * s, -4.5 * s, -19 * s, -11 * s);
ctx.closePath();
ctx.fill();
ctx.stroke();

// Soft Underside Highlight
ctx.fillStyle = '#e2e8f0';
ctx.globalAlpha = 0.65;
ctx.beginPath();
ctx.ellipse(-2 * s, -8.5 * s, 11.5 * s, 3.8 * s, -0.05, 0, Math.PI * 2);
ctx.fill();
ctx.globalAlpha = 1;

// Near-side Fore & Hind Paws
for (const [px, py, ph] of [[-12, -2.2, 1], [8.5, -2.2, -1]]) {
  ctx.save();
  ctx.translate(px * s + stride * ph, py * s);
  ctx.fillStyle = coatMid;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.ellipse(0, -4 * s, 4.8 * s, 5.2 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fda4af';
  ctx.beginPath();
  ctx.ellipse(2.8 * s, 1 * s, 4.8 * s, 2.3 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// Far Round Ear (behind head)
ctx.save();
ctx.translate(14 * s, -24 * s + headBob * 0.7);
ctx.rotate(-0.2 + earTwitch * 0.7);
ctx.fillStyle = coatDark;
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.4 * s;
ctx.beginPath();
ctx.ellipse(0, 0, 5.5 * s, 6.8 * s, 0, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.restore();

// Tapered Rodent Head + Snout
ctx.save();
ctx.translate(15 * s, -16 * s + headBob);
if (isSniff) ctx.rotate(0.18 + Math.sin(t * 14) * 0.08);
const headGrad = ctx.createLinearGradient(-4 * s, -9 * s, 16 * s, 6 * s);
headGrad.addColorStop(0, coatWarm);
headGrad.addColorStop(1, coatMid);
ctx.fillStyle = headGrad;
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * s;
ctx.beginPath();
ctx.moveTo(-6 * s, -6 * s);
ctx.quadraticCurveTo(3 * s, -11 * s, 16 * s, -1.5 * s);
ctx.quadraticCurveTo(17.5 * s, 2.5 * s, 9 * s, 5.5 * s);
ctx.quadraticCurveTo(-4 * s, 7 * s, -7 * s, 0);
ctx.closePath();
ctx.fill();
ctx.stroke();

// Near Large Round Pink-Lined Ear
ctx.save();
ctx.translate(-3.5 * s, -7.5 * s);
ctx.rotate(-0.35 + earTwitch);
ctx.fillStyle = coatWarm;
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.4 * s;
ctx.beginPath();
ctx.ellipse(0, 0, 6.2 * s, 7.6 * s, 0, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#fda4af';
ctx.beginPath();
ctx.ellipse(0.6 * s, 0.4 * s, 3.7 * s, 4.8 * s, 0, 0, Math.PI * 2);
ctx.fill();
ctx.restore();

// Cute Pink Nose Tip
ctx.fillStyle = '#fb7185';
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.1 * s;
ctx.beginPath();
ctx.arc(16.2 * s, 0.2 * s, 2.3 * s, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();

// Expressive Dark Bead Eye + Specular Highlight
ctx.fillStyle = '#0f172a';
ctx.beginPath();
ctx.arc(6.5 * s, -2.5 * s, 2.3 * s, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#ffffff';
ctx.beginPath();
ctx.arc(7.3 * s, -3.3 * s, 0.85 * s, 0, Math.PI * 2);
ctx.fill();

// Twitching Whiskers
ctx.strokeStyle = '#e2e8f0';
ctx.lineWidth = 1.0 * s;
for (const [wy, ang] of [[-1.5, -2.5], [0.5, 0.5], [2.2, 3.2]]) {
  ctx.beginPath();
  ctx.moveTo(13 * s, wy * s);
  ctx.quadraticCurveTo(18 * s, (wy - 0.5) * s + whiskerAmp * 0.5, 24 * s, (ang + wy) * s + whiskerAmp);
  ctx.stroke();
}

// Rim Light Edge Highlight
if (typeof drawRimLight === 'function') {
  drawRimLight(ctx, 2 * s, -2 * s, 14 * s, '#e2e8f0', 0.35);
}
ctx.restore();
ctx.restore();
ctx.restore();`,
        }
      : isEquine
      ? {
          name:
            raw.length <= 28
              ? raw
              : hasPackGear
              ? 'Steampunk Pack Donkey'
              : 'Pack Donkey',
          assetRole: 'character',
          category: 'Characters & NPCs',
          subCategory: 'Creatures',
          anchor: 'groundWorld',
          gripType: 'companion',
          tags: ['character', 'animal', 'donkey', ...(hasPackGear ? ['steampunk', 'pack', 'saddle'] : [])],
          description: hasPackGear
            ? 'Articulated steampunk pack donkey with leather saddle blanket, brass-buckled cargo bags, coiled rope, long ears, and animated hooves.'
            : 'Articulated donkey with long expressive ears, dark hooves, swishing tufted tail, and animated stride.',
          drawCode: `// Forged Detailed ${hasPackGear ? 'Steampunk Pack Donkey' : 'Donkey'} (origin 0,0 = ground feet)
// @actions: Idle, Walk, Jump, Run
const isMove = action === 'walk' || action === 'run';
const isJump = action === 'jump';
const spd = action === 'run' ? 11.5 : 6.0;
const stride = isMove ? Math.sin(t * spd) * 8 * scale : 0;
const jumpY = isJump ? Math.abs(Math.sin(t * 4.5)) * 18 * scale : 0;
const bob = (isMove ? Math.abs(Math.sin(t * spd)) * 2.4 * scale : Math.sin(t * 2.2) * 0.8 * scale) + jumpY;
const earBob = Math.sin(t * 3.1) * 0.08;
ctx.save();
// Ground shadow
ctx.fillStyle = 'rgba(0,0,0,0.34)';
ctx.beginPath();
ctx.ellipse(0, 1.5 * scale, 22 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
ctx.fill();
// Swishing tufted tail
ctx.strokeStyle = '#574232';
ctx.lineWidth = 2.4 * scale;
ctx.lineCap = 'round';
ctx.beginPath();
ctx.moveTo(-17 * scale, -25 * scale - bob);
ctx.quadraticCurveTo(-25 * scale, -20 * scale + Math.sin(t * 4.2) * 4 * scale, -24 * scale, -11 * scale);
ctx.stroke();
ctx.fillStyle = '#0f172a';
ctx.beginPath();
ctx.ellipse(-24 * scale, -10.5 * scale, 2.2 * scale, 3.2 * scale, 0.2, 0, Math.PI * 2);
ctx.fill();
// 4 Articulated Legs + Dark Hooves
for (const [lx, ph] of [[-12, 1], [-7, -1], [8, -1], [13, 1]]) {
  ctx.strokeStyle = ph > 0 ? '#78583e' : '#574232';
  ctx.lineWidth = 3.6 * scale;
  ctx.beginPath();
  ctx.moveTo(lx * scale, -16 * scale - bob);
  ctx.lineTo(lx * scale + stride * ph * 0.5, -8 * scale - jumpY * 0.5);
  ctx.lineTo(lx * scale + stride * ph, -jumpY);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect((lx - 2) * scale + stride * ph, -3 * scale - jumpY, 4 * scale, 3 * scale);
}
// Weathered Brown Coat Torso
const coatGrad = ctx.createLinearGradient(0, -32 * scale, 0, -15 * scale);
coatGrad.addColorStop(0, '#8c6648');
coatGrad.addColorStop(1, '#5c402c');
ctx.fillStyle = coatGrad;
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.6 * scale;
ctx.beginPath();
ctx.roundRect(-18 * scale, -30 * scale - bob, 35 * scale, 15.5 * scale, 7 * scale);
ctx.fill();
ctx.stroke();
${
  hasPackGear
    ? `// Leather Saddle Blanket, Brass-Buckled Cargo Saddlebags & Coiled Rope
ctx.fillStyle = '#991b1b';
ctx.beginPath();
ctx.roundRect(-9 * scale, -31.5 * scale - bob, 18 * scale, 7 * scale, 2 * scale);
ctx.fill();
ctx.stroke();
// Cargo Saddlebag
ctx.fillStyle = '#451a03';
ctx.beginPath();
ctx.roundRect(-7 * scale, -27 * scale - bob, 14 * scale, 10 * scale, 2.5 * scale);
ctx.fill();
ctx.stroke();
// Brass Buckles & Rivets
ctx.fillStyle = '#f5ce4e';
ctx.fillRect(-4.5 * scale, -24.5 * scale - bob, 3 * scale, 2.4 * scale);
ctx.fillRect(1.5 * scale, -24.5 * scale - bob, 3 * scale, 2.4 * scale);
// Coiled Rope on Back
ctx.strokeStyle = '#d6b47a';
ctx.lineWidth = 2.0 * scale;
for (let r = 0; r < 3; r++) {
  ctx.beginPath();
  ctx.ellipse(-6 * scale + r * 2.2 * scale, -32.5 * scale - bob, 2.8 * scale, 1.8 * scale, 0.2, 0, Math.PI * 2);
  ctx.stroke();
}`
    : ''
}
// Neck, Head, Long Expressive Ears, Snout & Eye
ctx.save();
ctx.translate(16 * scale, -28 * scale - bob);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * scale;
// Neck
ctx.fillStyle = '#78583e';
ctx.beginPath();
ctx.moveTo(-4 * scale, 4 * scale);
ctx.lineTo(2 * scale, -9 * scale);
ctx.lineTo(8 * scale, -7 * scale);
ctx.lineTo(4 * scale, 7 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Long Expressive Donkey Ears
for (const [ex, er] of [[2, -0.22 + earBob], [5.5, 0.12 - earBob]]) {
  ctx.save();
  ctx.translate(ex * scale, -10 * scale);
  ctx.rotate(er);
  ctx.fillStyle = '#6b4d35';
  ctx.beginPath();
  ctx.ellipse(0, -6.5 * scale, 2.4 * scale, 7.5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#d6b49c';
  ctx.beginPath();
  ctx.ellipse(0.3 * scale, -6 * scale, 1.1 * scale, 4.8 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
// Head & Muzzle
ctx.fillStyle = '#78583e';
ctx.beginPath();
ctx.roundRect(0, -11 * scale, 13 * scale, 9.5 * scale, 4 * scale);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#d6c7b8';
ctx.beginPath();
ctx.roundRect(8 * scale, -7.5 * scale, 6 * scale, 6 * scale, 2.5 * scale);
ctx.fill();
ctx.stroke();
// Eye
ctx.fillStyle = '#0f172a';
ctx.beginPath();
ctx.arc(6.5 * scale, -7.2 * scale, 1.5 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#ffffff';
ctx.beginPath();
ctx.arc(6.9 * scale, -7.6 * scale, 0.5 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.restore();
ctx.restore();`,
        }
      : isDeer
      ? {
          name: raw.length <= 28 && !/(realistic|relastic|detailed|make it)/i.test(raw) ? raw : 'Majestic Red Stag',
          assetRole: 'character',
          category: 'Characters & NPCs',
          subCategory: 'Creatures',
          anchor: 'groundWorld',
          gripType: 'companion',
          tags: ['character', 'animal', 'deer', 'stag', 'realistic'],
          description: 'Sculpted red stag with tapered muscular limbs, dappled chestnut coat gradient, chest ruff, multi-tine antlers, and natural gait.',
          drawCode: `// Forged Realistic Cutout Red Stag (sculptedStagV2, origin 0,0 = ground feet)
// @actions: Idle, Trot, Gallop, RearUp, Graze
const act = String(action || 'idle').toLowerCase();
const isGallop = act === 'gallop' || act === 'run';
const isTrot = act === 'trot' || act === 'walk';
const isRear = act === 'rearup' || act === 'jump';
const isGraze = act === 'graze';
const spd = isGallop ? 11.5 : 6.2;
const phase = t * spd;
const stride = isGallop ? Math.sin(phase) * 11.5 : isTrot ? Math.sin(phase) * 7.5 : 0;
const legLift = isGallop ? Math.max(0, Math.cos(phase)) * 5.5 : isTrot ? Math.max(0, Math.cos(phase)) * 3.0 : 0;
const bob = isGallop ? Math.abs(Math.sin(phase)) * 4.2 : isTrot ? Math.abs(Math.sin(phase)) * 2.0 : Math.sin(t * 2.0) * 0.65;
const pitch = isRear ? -0.34 : isGallop ? Math.cos(phase) * 0.08 : 0;
const neckPitch = isGraze ? 0.88 + Math.sin(t * 2.6) * 0.06 : isRear ? -0.14 : Math.sin(t * 2.1) * 0.03;
const earFlick = Math.sin(t * 3.7) > 0.85 ? 0.16 : 0;
const s = scale || 1;

function drawDeerLeg(hipX, hipY, kneeX, footX, footY, fillMain, isRearSide) {
  const thW = isRearSide ? 3.2 * s : 3.6 * s;
  ctx.fillStyle = fillMain;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.moveTo(hipX - thW, hipY);
  ctx.quadraticCurveTo(kneeX - 2.1 * s, (hipY + footY) * 0.5, kneeX - 1.3 * s, (hipY + footY) * 0.52);
  ctx.lineTo(footX - 1.0 * s, footY - 2 * s);
  ctx.lineTo(footX + 1.2 * s, footY - 2 * s);
  ctx.lineTo(kneeX + 1.3 * s, (hipY + footY) * 0.52);
  ctx.quadraticCurveTo(hipX + thW, (hipY + hipY + footY) * 0.34, hipX + thW, hipY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Cloven Dark Hoof
  ctx.fillStyle = '#090d16';
  ctx.beginPath();
  ctx.moveTo(footX - 1.3 * s, footY - 2.4 * s);
  ctx.lineTo(footX + 2.3 * s, footY);
  ctx.lineTo(footX - 1.5 * s, footY);
  ctx.closePath();
  ctx.fill();
}

ctx.save();
// Ground Shadow
ctx.fillStyle = 'rgba(0,0,0,0.34)';
ctx.beginPath();
ctx.ellipse(0, 1.5 * s, (isGallop ? 24 : 21) * s, 4.5 * s, 0, 0, Math.PI * 2);
ctx.fill();

ctx.translate(0, -bob * s);
if (Math.abs(pitch) > 0.001) {
  ctx.translate(-10 * s, -22 * s);
  ctx.rotate(pitch);
  ctx.translate(10 * s, 22 * s);
}

// Far Legs (darker shaded #4a210d for depth separation)
drawDeerLeg(-13 * s, -24 * s, (-13 - stride * 0.35) * s, (-14 - stride) * s, -legLift * s, '#4a210d', true);
drawDeerLeg(10 * s, -23 * s, (10 + stride * 0.45) * s, (11 + stride) * s, -legLift * s, '#4a210d', false);

// White-Underside Tail
const tailWig = Math.sin(t * 4.5) * 0.14;
ctx.save();
ctx.translate(-18.5 * s, -30 * s);
ctx.rotate(-0.45 + tailWig);
ctx.fillStyle = '#7c3614';
ctx.beginPath();
ctx.ellipse(-2 * s, 0, 4.2 * s, 2.0 * s, 0, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#f8fafc';
ctx.beginPath();
ctx.ellipse(-2 * s, 1.2 * s, 3.2 * s, 1.4 * s, 0, 0, Math.PI * 2);
ctx.fill();
ctx.restore();

// Sculpted Anatomical Torso (deep chest, slender flank, muscular haunch)
const coatGrad = ctx.createLinearGradient(0, -39 * s, 0, -17 * s);
coatGrad.addColorStop(0, '#4f210b');
coatGrad.addColorStop(0.42, '#8b3e16');
coatGrad.addColorStop(0.82, '#b45b28');
coatGrad.addColorStop(1, '#e7c6a5');
ctx.fillStyle = coatGrad;
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.45 * s;
ctx.beginPath();
ctx.moveTo(-19 * s, -28 * s);
ctx.bezierCurveTo(-18 * s, -37 * s, -6 * s, -36 * s, 4 * s, -35 * s);
ctx.bezierCurveTo(13 * s, -36 * s, 18 * s, -30 * s, 17 * s, -21 * s);
ctx.bezierCurveTo(15 * s, -16 * s, 6 * s, -17 * s, -3 * s, -19 * s);
ctx.bezierCurveTo(-10 * s, -20 * s, -17 * s, -18 * s, -19 * s, -28 * s);
ctx.closePath();
ctx.fill();
ctx.stroke();

// Pale Belly Highlight & Dappled Stag Spots
ctx.fillStyle = '#f5eadb';
ctx.beginPath();
ctx.ellipse(2 * s, -19.5 * s, 10.5 * s, 2.6 * s, -0.05, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = 'rgba(245, 224, 196, 0.36)';
for (const [sx, sy, sr] of [[-11, -31, 1.3], [-5, -30, 1.5], [1, -31, 1.2], [-8, -28, 1.1]]) {
  ctx.beginPath();
  ctx.arc(sx * s, sy * s, sr * s, 0, Math.PI * 2);
  ctx.fill();
}

// Near Legs (warmer chestnut #8f4219)
drawDeerLeg(-10 * s, -24 * s, (-10 + stride * 0.45) * s, (-11 + stride) * s, 0, '#8f4219', true);
drawDeerLeg(12.5 * s, -23 * s, (12.5 - stride * 0.35) * s, (13.5 - stride) * s, 0, '#8f4219', false);

// Muscular Neck Ruff + Arched Neck + Sculpted Angular Head + Multi-Tine Antlers
ctx.save();
ctx.translate(12 * s, -31 * s);
ctx.rotate(neckPitch);

// Neck + Dark Mane Ruff
const neckGrad = ctx.createLinearGradient(-4 * s, 4 * s, 10 * s, -14 * s);
neckGrad.addColorStop(0, '#5a2912');
neckGrad.addColorStop(0.55, '#8b3e16');
neckGrad.addColorStop(1, '#a0522d');
ctx.fillStyle = neckGrad;
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.4 * s;
ctx.beginPath();
ctx.moveTo(-4.5 * s, 5 * s);
ctx.quadraticCurveTo(1 * s, -6 * s, 5 * s, -16 * s);
ctx.lineTo(10.5 * s, -14 * s);
ctx.quadraticCurveTo(8 * s, 0, 5.5 * s, 8 * s);
ctx.closePath();
ctx.fill();
ctx.stroke();

// Cream Throat Patch
ctx.fillStyle = '#f5eadb';
ctx.beginPath();
ctx.moveTo(5.5 * s, 5 * s);
ctx.quadraticCurveTo(8.5 * s, -4 * s, 9.8 * s, -11 * s);
ctx.lineTo(7.4 * s, -11 * s);
ctx.quadraticCurveTo(6.2 * s, -2 * s, 3.8 * s, 4 * s);
ctx.closePath();
ctx.fill();

// Multi-Tine Antlers (Far & Near with Ivory Tips)
ctx.lineCap = 'round';
for (const [ax, aCol, tipCol] of [[5.5, '#92704b', '#fef3c7'], [7.5, '#cbb28c', '#fffbeb']]) {
  ctx.strokeStyle = aCol;
  ctx.lineWidth = 2.1 * s;
  ctx.beginPath();
  ctx.moveTo(ax * s, -17.5 * s);
  ctx.quadraticCurveTo((ax - 2) * s, -26 * s, (ax - 5.5) * s, -32 * s);
  ctx.moveTo((ax - 1.5) * s, -22 * s);
  ctx.lineTo((ax + 4.5) * s, -25.5 * s);
  ctx.moveTo((ax - 3.5) * s, -27.5 * s);
  ctx.lineTo((ax + 2.5) * s, -31.5 * s);
  ctx.moveTo((ax - 5.5) * s, -32 * s);
  ctx.lineTo((ax - 7.5) * s, -36 * s);
  ctx.moveTo((ax - 5.5) * s, -32 * s);
  ctx.lineTo((ax - 1.5) * s, -35.5 * s);
  ctx.stroke();
  // Pale Ivory Tine Tips
  ctx.fillStyle = tipCol;
  for (const [tx, ty] of [[ax + 4.5, -25.5], [ax + 2.5, -31.5], [ax - 7.5, -36], [ax - 1.5, -35.5]]) {
    ctx.beginPath();
    ctx.arc(tx * s, ty * s, 0.9 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Folded Alert Ears
ctx.save();
ctx.translate(4.5 * s, -17 * s);
ctx.rotate(-0.45 + earFlick);
ctx.fillStyle = '#7c3614';
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.2 * s;
ctx.beginPath();
ctx.ellipse(-2.5 * s, -2.5 * s, 4.2 * s, 2.0 * s, -0.35, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#e7c6a5';
ctx.beginPath();
ctx.ellipse(-2.5 * s, -2.5 * s, 2.4 * s, 1.0 * s, -0.35, 0, Math.PI * 2);
ctx.fill();
ctx.restore();

// Refined Angular Deer Head & Tapered Muzzle
ctx.fillStyle = '#8b3e16';
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.35 * s;
ctx.beginPath();
ctx.moveTo(4 * s, -17.5 * s);
ctx.quadraticCurveTo(10 * s, -19.5 * s, 14 * s, -16 * s);
ctx.lineTo(19.5 * s, -13 * s);
ctx.quadraticCurveTo(20.2 * s, -10 * s, 17 * s, -9.2 * s);
ctx.lineTo(9 * s, -9.8 * s);
ctx.quadraticCurveTo(4 * s, -11.5 * s, 4 * s, -17.5 * s);
ctx.closePath();
ctx.fill();
ctx.stroke();

// Pale Muzzle Chin & Wet Nose
ctx.fillStyle = '#f5eadb';
ctx.beginPath();
ctx.ellipse(15.5 * s, -10.5 * s, 3.2 * s, 1.4 * s, 0.1, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#0f172a';
ctx.beginPath();
ctx.arc(19.0 * s, -12.2 * s, 1.45 * s, 0, Math.PI * 2);
ctx.fill();

// Expressive Eye with Specular Catchlight
ctx.fillStyle = '#0f172a';
ctx.beginPath();
ctx.arc(11.8 * s, -15.2 * s, 1.45 * s, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#ffffff';
ctx.beginPath();
ctx.arc(12.2 * s, -15.6 * s, 0.55 * s, 0, Math.PI * 2);
ctx.fill();

ctx.restore();

// Rim Light Edge Highlight
if (typeof drawRimLight === 'function') {
  drawRimLight(ctx, 2 * s, -29 * s, 19 * s, '#fde68a', 0.35);
}
ctx.restore();`,
        }
      : isMonkey
      ? {
          name: raw.length <= 28 ? raw : 'Mischievous Market Monkey',
          assetRole: 'character',
          category: 'Characters & NPCs',
          subCategory: 'Creatures',
          anchor: 'groundWorld',
          gripType: 'companion',
          tags: ['character', 'monkey', 'primate', 'creature'],
          description: 'Nimble brown monkey with curling tail, round ears, tan muzzle, and expressive hopping/running animation.',
          drawCode: `// @format: layered_25d
// @actions: Idle, Walk, Jump, Run, Attack
const act = String(action || state?.action || 'idle').toLowerCase();
const isRun = act === 'run' || act === 'jump';
const isWalk = act === 'walk';
const isAtk = act === 'attack';
const stride = isRun ? Math.sin(t * 14) * 9 * scale : isWalk ? Math.sin(t * 7) * 6 * scale : 0;
const hop = isRun ? Math.abs(Math.sin(t * 7)) * 10 * scale : isWalk ? Math.abs(Math.sin(t * 7)) * 2.5 * scale : Math.sin(t * 3) * 1.2 * scale;
const s = scale;
ctx.save();
ctx.fillStyle = 'rgba(0,0,0,0.3)';
ctx.beginPath();
ctx.ellipse(0, 1.5 * s, 14 * s, 4 * s, 0, 0, Math.PI * 2);
ctx.fill();
ctx.translate(0, -hop);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.6 * s;
// [part:tail]
const tailWave = Math.sin(t * 5.2) * 8 * s;
ctx.strokeStyle = '#78350f';
ctx.lineWidth = 3.8 * s;
ctx.lineCap = 'round';
ctx.beginPath();
ctx.moveTo(-8 * s, -16 * s);
ctx.bezierCurveTo(-24 * s, -18 * s + tailWave, -28 * s, -38 * s - tailWave * 0.5, -18 * s, -42 * s);
ctx.stroke();
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.6 * s;
// [part:leg_far]
ctx.fillStyle = '#5c2d16';
ctx.beginPath();
ctx.roundRect(-7 * s - stride * 0.6, -15 * s, 6 * s, 15 * s, 3 * s);
ctx.fill();
ctx.stroke();
// [part:arm_far]
ctx.beginPath();
ctx.roundRect(4 * s + stride * 0.5, -34 * s, 5.5 * s, 18 * s, 2.8 * s);
ctx.fill();
ctx.stroke();
// [part:torso]
const bodyGrad = ctx.createLinearGradient(-10 * s, -40 * s, 10 * s, -10 * s);
bodyGrad.addColorStop(0, '#92400e');
bodyGrad.addColorStop(1, '#78350f');
ctx.fillStyle = bodyGrad;
ctx.beginPath();
ctx.ellipse(0, -24 * s, 11 * s, 15 * s, 0.12, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#fde68a';
ctx.beginPath();
ctx.ellipse(2 * s, -23 * s, 6.5 * s, 10.5 * s, 0.1, 0, Math.PI * 2);
ctx.fill();
// [part:head]
ctx.fillStyle = '#78350f';
ctx.beginPath();
ctx.arc(-9 * s, -44 * s, 4.5 * s, 0, Math.PI * 2);
ctx.arc(10 * s, -44 * s, 4.5 * s, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#92400e';
ctx.beginPath();
ctx.arc(1 * s, -45 * s, 10.5 * s, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#fde68a';
ctx.beginPath();
ctx.ellipse(3.5 * s, -42.5 * s, 7 * s, 5.5 * s, 0, 0, Math.PI * 2);
ctx.fill();
// [part:eyes]
ctx.fillStyle = '#0f172a';
ctx.beginPath();
ctx.arc(1 * s, -46.5 * s, 1.8 * s, 0, Math.PI * 2);
ctx.arc(6.5 * s, -46.5 * s, 1.8 * s, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#ffffff';
ctx.beginPath();
ctx.arc(1.5 * s, -47 * s, 0.7 * s, 0, Math.PI * 2);
ctx.arc(7 * s, -47 * s, 0.7 * s, 0, Math.PI * 2);
ctx.fill();
// [part:leg_near]
ctx.fillStyle = '#92400e';
ctx.beginPath();
ctx.roundRect(-2 * s + stride * 0.7, -15 * s, 6.5 * s, 15 * s, 3 * s);
ctx.fill();
ctx.stroke();
// [part:arm_near]
ctx.save();
ctx.translate(-3 * s, -32 * s);
ctx.rotate((isAtk ? -0.9 : 0.25) - stride * 0.05);
ctx.fillStyle = '#b45309';
ctx.beginPath();
ctx.roundRect(-3 * s, 0, 6 * s, 17 * s, 3 * s);
ctx.fill();
ctx.stroke();
ctx.restore();
ctx.restore();`,
        }
      : isDragon
      ? {
          name: raw.length <= 28 ? raw : 'Crimson Fire Dragon',
          assetRole: 'character',
          category: 'Characters & NPCs',
          subCategory: 'Creatures',
          anchor: 'groundWorld',
          gripType: 'companion',
          tags: ['character', 'dragon', 'fire', 'winged'],
          description: 'Articulated crimson dragon with scalloped bat wings, horned reptilian jaw, clawed legs, spiked tail, and flame breath.',
          drawCode: `// Forged Detailed Fire Dragon (origin 0,0 = ground feet)
// @actions: Idle, Walk, Jump, Run, Attack
const isFly = action === 'fly' || action === 'jump' || action === 'run';
const isWalk = action === 'walk';
const fireOn = action === 'attack' || Boolean(state?.fire) || Boolean(state?.active);
const flap = Math.sin(t * (isFly ? 12 : 4.2)) * (isFly ? 18 : 6) * scale;
const hover = isFly ? (-36 + Math.sin(t * 3.8) * 7) * scale : 0;
const stride = isWalk ? Math.sin(t * 5.5) * 6.5 * scale : 0;
const stepBob = isWalk ? Math.abs(Math.sin(t * 5.5)) * 2 * scale : Math.sin(t * 2.2) * 1 * scale;
const jawOpen = fireOn ? 0.42 + 0.12 * Math.sin(t * 16) : 0.06;
ctx.save();
// Ground shadow
ctx.fillStyle = 'rgba(0,0,0,0.36)';
ctx.beginPath();
ctx.ellipse(0, 1.5 * scale, (isFly ? 20 : 28) * scale, 5 * scale, 0, 0, Math.PI * 2);
ctx.fill();
ctx.translate(0, hover - stepBob);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.6 * scale;
// Far Scalloped Bat Wing
ctx.fillStyle = '#7f1d1d';
ctx.beginPath();
ctx.moveTo(-2 * scale, -26 * scale);
ctx.lineTo(-18 * scale, -48 * scale - flap);
ctx.lineTo(-34 * scale, -34 * scale - flap * 0.85);
ctx.quadraticCurveTo(-24 * scale, -28 * scale - flap * 0.4, -18 * scale, -22 * scale);
ctx.quadraticCurveTo(-10 * scale, -20 * scale, -4 * scale, -18 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Whipping Spiked Tail
const tailWag = Math.sin(t * 5.5) * 6 * scale;
ctx.strokeStyle = '#991b1b';
ctx.lineWidth = 4.6 * scale;
ctx.lineCap = 'round';
ctx.beginPath();
ctx.moveTo(-14 * scale, -16 * scale);
ctx.quadraticCurveTo(-30 * scale, -10 * scale + tailWag, -42 * scale, -22 * scale - tailWag * 0.6);
ctx.stroke();
ctx.fillStyle = '#f5ce4e';
for (const [tx, ty] of [[-24, -14], [-32, -16], [-42, -22]]) {
  ctx.beginPath();
  ctx.moveTo(tx * scale, (ty - 4) * scale + tailWag * 0.3);
  ctx.lineTo((tx - 3) * scale, (ty - 9) * scale + tailWag * 0.3);
  ctx.lineTo((tx + 3) * scale, (ty - 3) * scale + tailWag * 0.3);
  ctx.closePath();
  ctx.fill();
}
// 4 Clawed Dragon Legs (grounded when walking/idle, tucked when flying)
if (!isFly) {
  for (const [lx, ph] of [[-11, 1], [-5, -1], [7, -1], [12, 1]]) {
    ctx.strokeStyle = ph > 0 ? '#b91c1c' : '#7f1d1d';
    ctx.lineWidth = 4.4 * scale;
    ctx.beginPath();
    ctx.moveTo(lx * scale, -14 * scale);
    ctx.lineTo(lx * scale + stride * ph * 0.5, -7 * scale);
    ctx.lineTo(lx * scale + stride * ph, -1 * scale);
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect((lx + 1) * scale + stride * ph, -2.5 * scale, 3 * scale, 2.5 * scale);
  }
}
// Armored Crimson Torso + Belly Scales
const bodyGrad = ctx.createLinearGradient(0, -32 * scale, 0, -10 * scale);
bodyGrad.addColorStop(0, '#dc2626');
bodyGrad.addColorStop(1, '#7f1d1d');
ctx.fillStyle = bodyGrad;
ctx.beginPath();
ctx.ellipse(0, -20 * scale, 18 * scale, 10 * scale, -0.1, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#fbbf24';
ctx.beginPath();
ctx.ellipse(1 * scale, -14 * scale, 12 * scale, 4 * scale, -0.08, 0, Math.PI);
ctx.fill();
// Serpentine Neck + Horned Reptilian Head + Hinged Jaw
ctx.save();
ctx.translate(14 * scale, -24 * scale);
ctx.fillStyle = '#b91c1c';
ctx.beginPath();
ctx.moveTo(-4 * scale, 6 * scale);
ctx.quadraticCurveTo(4 * scale, -4 * scale, 8 * scale, -14 * scale);
ctx.lineTo(14 * scale, -11 * scale);
ctx.quadraticCurveTo(9 * scale, 0, 2 * scale, 9 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Head & Horns
ctx.save();
ctx.translate(12 * scale, -14 * scale);
// Curved Horns
ctx.strokeStyle = '#fde047';
ctx.lineWidth = 2.6 * scale;
ctx.beginPath();
ctx.moveTo(-2 * scale, -4 * scale);
ctx.quadraticCurveTo(-10 * scale, -12 * scale, -14 * scale, -8 * scale);
ctx.moveTo(2 * scale, -5 * scale);
ctx.quadraticCurveTo(-4 * scale, -14 * scale, -8 * scale, -12 * scale);
ctx.stroke();
// Upper Snout
ctx.fillStyle = '#dc2626';
ctx.beginPath();
ctx.moveTo(-5 * scale, 2 * scale);
ctx.lineTo(-4 * scale, -6 * scale);
ctx.lineTo(15 * scale, -4 * scale);
ctx.lineTo(17 * scale, 1 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Hinged Lower Jaw
ctx.save();
ctx.rotate(jawOpen);
ctx.fillStyle = '#991b1b';
ctx.beginPath();
ctx.moveTo(-3 * scale, 2 * scale);
ctx.lineTo(15 * scale, 1.5 * scale);
ctx.lineTo(12 * scale, 5.5 * scale);
ctx.lineTo(-2 * scale, 5 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
ctx.restore();
// Glowing Dragon Eye
ctx.fillStyle = '#fef08a';
ctx.beginPath();
ctx.arc(4 * scale, -2.5 * scale, 2 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#0f172a';
ctx.fillRect(3.7 * scale, -4 * scale, 0.9 * scale, 3 * scale);
// Roaring Flame Breath Cone + Ember Sparks
if (fireOn) {
  const fPulse = 0.85 + 0.18 * Math.sin(t * 22);
  const fGrad = ctx.createRadialGradient(18 * scale, 2 * scale, 2 * scale, 48 * scale, 2 * scale, 32 * scale * fPulse);
  fGrad.addColorStop(0, 'rgba(254, 249, 195, 0.96)');
  fGrad.addColorStop(0.45, 'rgba(249, 115, 22, 0.82)');
  fGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
  ctx.fillStyle = fGrad;
  ctx.beginPath();
  ctx.moveTo(15 * scale, 0);
  ctx.lineTo(62 * scale * fPulse, -13 * scale);
  ctx.lineTo(62 * scale * fPulse, 16 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fde047';
  for (let i = 0; i < 6; i++) {
    const sx = (22 + ((i * 9 + t * 48) % 38)) * scale;
    const sy = Math.sin(t * 14 + i * 2) * 8 * scale;
    ctx.beginPath();
    ctx.arc(sx, sy, 1.4 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
}
ctx.restore();
ctx.restore();
// Near Scalloped Bat Wing
ctx.fillStyle = '#b91c1c';
ctx.beginPath();
ctx.moveTo(2 * scale, -22 * scale);
ctx.lineTo(-10 * scale, -50 * scale + flap);
ctx.lineTo(-28 * scale, -36 * scale + flap * 0.85);
ctx.quadraticCurveTo(-18 * scale, -28 * scale + flap * 0.35, -12 * scale, -20 * scale);
ctx.quadraticCurveTo(-4 * scale, -18 * scale, 2 * scale, -16 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
ctx.restore();`,
        }
      : isWinged
      ? {
          name: raw.length <= 28 ? raw : isDragon ? 'Sky Dragon' : 'Winged Falcon',
          assetRole: 'character',
          category: 'Characters & NPCs',
          subCategory: 'Creatures',
          anchor: 'groundWorld',
          gripType: 'companion',
          tags: ['character', 'winged', isDragon ? 'dragon' : 'bird'],
          description: 'Articulated winged creature with flapping wings, tail, and glowing eye.',
          drawCode: `// Forged Detailed Winged Creature (origin 0,0 = ground)
// @actions: Idle, Walk, Jump, Run, Attack
const isFly = action === 'fly' || action === 'jump' || action === 'run';
const flap = Math.sin(t * (isFly ? 12 : 5)) * 13 * scale;
const hover = isFly ? (-44 + Math.sin(t * 3.8) * 7) * scale : (-26 + Math.sin(t * 2.6) * 3) * scale;
const fireOn = action === 'attack' || Boolean(state?.fire) || Boolean(state?.active);
ctx.save();
ctx.fillStyle = 'rgba(0,0,0,0.32)';
ctx.beginPath();
ctx.ellipse(0, 1.5 * scale, 22 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
ctx.fill();
ctx.translate(0, hover);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * scale;
// Far Wing
ctx.fillStyle = '${isDragon ? '#7f1d1d' : '#334155'}';
ctx.beginPath();
ctx.moveTo(-2 * scale, -4 * scale);
ctx.quadraticCurveTo(-18 * scale, -22 * scale - flap, -28 * scale, -8 * scale - flap * 0.7);
ctx.lineTo(-6 * scale, 2 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Whipping Tail
ctx.strokeStyle = '${isDragon ? '#991b1b' : '#475569'}';
ctx.lineWidth = 3.2 * scale;
ctx.beginPath();
ctx.moveTo(-12 * scale, 2 * scale);
ctx.quadraticCurveTo(-24 * scale, 6 * scale + Math.sin(t * 6) * 5 * scale, -32 * scale, -2 * scale + Math.cos(t * 6) * 4 * scale);
ctx.stroke();
// Body
ctx.fillStyle = '${isDragon ? '#b91c1c' : '#475569'}';
ctx.beginPath();
ctx.ellipse(0, 0, 14 * scale, 7 * scale, -0.15, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
// Head & Beak/Horns
ctx.fillStyle = '${isDragon ? '#991b1b' : '#64748b'}';
ctx.beginPath();
ctx.arc(13 * scale, -4 * scale, 6 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#f5ce4e';
ctx.beginPath();
ctx.moveTo(18 * scale, -5 * scale);
ctx.lineTo(25 * scale, -3 * scale);
ctx.lineTo(18 * scale, -1 * scale);
ctx.closePath();
ctx.fill();
// Flame Breath Cone on Attack / Fire
if (fireOn) {
  const fPulse = 0.8 + 0.2 * Math.sin(t * 22);
  const fGrad = ctx.createRadialGradient(24 * scale, -3 * scale, 2 * scale, 48 * scale, -3 * scale, 28 * scale * fPulse);
  fGrad.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
  fGrad.addColorStop(0.5, 'rgba(249, 115, 22, 0.75)');
  fGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = fGrad;
  ctx.beginPath();
  ctx.moveTo(22 * scale, -4 * scale);
  ctx.lineTo(54 * scale * fPulse, -13 * scale);
  ctx.lineTo(54 * scale * fPulse, 7 * scale);
  ctx.closePath();
  ctx.fill();
}
// Near Wing
ctx.fillStyle = '${isDragon ? '#dc2626' : '#64748b'}';
ctx.beginPath();
ctx.moveTo(2 * scale, -2 * scale);
ctx.quadraticCurveTo(-12 * scale, -24 * scale + flap, -24 * scale, -10 * scale + flap * 0.8);
ctx.lineTo(-4 * scale, 4 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Eye
ctx.fillStyle = '#fef08a';
ctx.beginPath();
ctx.arc(15 * scale, -5 * scale, 1.5 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.restore();`,
        }
      : isHumanoid
      ? (() => {
          const isCowboy = /\b(cowboy|gunslinger|sheriff|ranger|stranger)\b/.test(p);
          const isOutlaw = /\b(outlaw|bandit|pirate|villain|thief)\b/.test(p);
          const isShadow = /\b(shadow|phantom|ghost|specter|wraith|dark)\b/.test(p);
          const isShopkeeper = /\b(shopkeeper|merchant|clerk|villager|townspeople)\b/.test(p);
          const isSuper = /\b(superman|cape|superhero|hero)\b/.test(p) && !isCowboy && !isOutlaw;
          const isChild = /\b(boy|girl|child|kid)\b/.test(p);
          const coatTop = isCowboy ? '#78350f' : isOutlaw ? '#1f2937' : isShadow ? '#090d16' : isShopkeeper ? '#7c2d12' : isSuper ? '#1d4ed8' : '#3b4d63';
          const coatBot = isCowboy ? '#451a03' : isOutlaw ? '#090d16' : isShadow ? '#020617' : isShopkeeper ? '#431407' : isSuper ? '#1e3a8a' : '#1e293b';
          const accent = isCowboy ? '#dc2626' : isOutlaw ? '#ef4444' : isShadow ? '#a855f7' : isShopkeeper ? '#f59e0b' : isSuper ? '#dc2626' : '#f5ce4e';
          const skinTop = isShadow ? '#1e1b4b' : '#fde68a';
          const skinBot = isShadow ? '#090d16' : '#f59e0b';
          const scaleFactor = isChild ? '0.82' : '1.08';
          const hasHat = isCowboy || isOutlaw;
          const hasCape = isSuper || isShadow;
          const charLabel = raw.length <= 30 ? raw : isCowboy ? 'Gunslinger Wanderer' : isOutlaw ? 'Outlaw Raider' : isShadow ? 'Midnight Shadow Stalker' : isShopkeeper ? 'Veteran Shopkeeper' : isSuper ? 'Caped Guardian' : 'Stylized Story Character';
          return {
            name: charLabel,
            assetRole: 'character',
            category: 'Characters & NPCs',
            subCategory: 'Heroes & NPCs',
            anchor: 'groundWorld',
            gripType: 'companion',
            tags: ['character', 'cutout', 'humanoid', ...(isCowboy ? ['western', 'cowboy'] : isOutlaw ? ['outlaw', 'villain'] : isShadow ? ['horror', 'shadow'] : ['npc'])],
            description: `Multi-Angle Face Kit cutout ${charLabel} supporting front, 3/4, side, and back views with clean ink outlines.`,
            drawCode: `// @format: cutout_vector
// @name: ${charLabel}
// @actions: Idle, Walk, Run, Attack, Laugh
const s = ((typeof scale === 'number' && scale > 0) ? scale : 1) * ${scaleFactor};
const H = 94 * s;
const lw = Math.max(1.8, 0.06 * H);
const act = String((typeof action !== 'undefined' ? action : state?.action) || 'idle').toLowerCase();
const angle = String((typeof viewAngle !== 'undefined' ? viewAngle : state?.viewAngle || helpers?.viewAngle) || 'front').toLowerCase();
const isRun = act === 'run' || act === 'sprint';
const isWalk = act === 'walk' || act === 'approach' || isRun;
const isLaugh = act === 'laugh' || act === 'celebrate';
const isAtk = act === 'attack' || act === 'quickdraw' || act === 'shoot' || act === 'punch' || act === 'slash';
const phase = t * (isRun ? 11.5 : 5.8);
const stride = isWalk ? Math.sin(phase) * (isRun ? 12 : 8) * s : (isAtk ? 5 * s : 0);
const bob = (isWalk ? Math.abs(Math.sin(phase)) * 2.5 : isLaugh ? Math.abs(Math.sin(t * 14)) * 3.5 : Math.sin(t * 2.4) * 0.8) * s;
const ink = '#1c1917';

ctx.save();
ctx.lineCap = 'round';
ctx.lineJoin = 'round';

// Ground shadow
ctx.fillStyle = 'rgba(2, 6, 23, 0.35)';
ctx.beginPath();
ctx.ellipse(0, 1.5 * s, 16 * s, 4 * s, 0, 0, Math.PI * 2);
ctx.fill();

const isBack = angle === 'back';
const isSide = angle === 'side';
const isThreeQ = angle === 'three_quarter';
const faceShiftX = isSide ? 0.24 * H : isThreeQ ? 0.11 * H : 0;
const torsoW = isSide ? 11 * s : isThreeQ ? 15 * s : 17 * s;
const hipW = isSide ? 2.5 * s : 6.2 * s;
const hipY = -28 * s - bob;

// Back leg
ctx.strokeStyle = ink;
ctx.lineWidth = lw;
ctx.beginPath();
ctx.moveTo(-hipW, hipY);
ctx.lineTo(-hipW - stride * 0.85, -3 * s - (isWalk ? Math.max(0, -Math.cos(phase)) * 4.5 * s : 0));
ctx.stroke();

// Front leg
ctx.beginPath();
ctx.moveTo(hipW, hipY);
ctx.lineTo(hipW + stride * 0.85, -3 * s - (isWalk ? Math.max(0, Math.cos(phase)) * 4.5 * s : 0));
ctx.stroke();

${hasCape ? `// Back Cape
if (isBack || isSide || isThreeQ) {
  ctx.fillStyle = '${accent}';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.moveTo(isSide ? -4 * s : -torsoW * 0.75, -56 * s - bob);
  ctx.lineTo(isSide ? -20 * s : torsoW * 0.75, -14 * s);
  ctx.lineTo(-torsoW * 0.9, -14 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}` : ''}

// Far arm (with solid ink ball hand)
const farArmX = isSide ? 4 * s : -torsoW - 4 * s;
const farHandY = isAtk ? -54 * s : -30 * s + Math.sin(phase) * (isWalk ? 6 * s : 1 * s);
ctx.strokeStyle = ink;
ctx.lineWidth = lw;
ctx.beginPath();
ctx.moveTo(isSide ? 2 * s : -torsoW * 0.85, -52 * s - bob);
ctx.lineTo(farArmX, farHandY - bob);
ctx.stroke();
ctx.fillStyle = ink;
ctx.beginPath();
ctx.arc(farArmX, farHandY - bob, 3.2 * s, 0, Math.PI * 2);
ctx.fill();

// Pill-Capsule Torso
ctx.save();
ctx.translate(0, -44 * s - bob);
ctx.fillStyle = '${coatTop}';
ctx.strokeStyle = ink;
ctx.lineWidth = 3.2 * s;
ctx.beginPath();
ctx.roundRect(-torsoW * 0.88, -16 * s, torsoW * 1.76, 33 * s, Math.min(torsoW * 0.85, 13 * s));
ctx.fill();
ctx.stroke();
if (isBack) {
  ctx.beginPath();
  ctx.moveTo(0, -13 * s);
  ctx.lineTo(0, 15 * s);
  ctx.lineWidth = 1.8 * s;
  ctx.stroke();
} else {
  ctx.fillStyle = '${accent}';
  ctx.fillRect(-torsoW * 0.84, 5 * s, torsoW * 1.68, 4 * s);
}
ctx.restore();

// Near arm (with solid ink ball hand)
const nearArmStartX = isSide ? 2 * s : torsoW * 0.85;
const nearHandX = isAtk ? 24 * s : isSide ? 11 * s + stride * 0.45 : torsoW + 5 * s;
const nearHandY = isAtk ? -56 * s : -30 * s - bob - (isWalk ? stride * 0.45 : 0);
ctx.strokeStyle = ink;
ctx.lineWidth = lw;
ctx.beginPath();
ctx.moveTo(nearArmStartX, -52 * s - bob);
ctx.lineTo(nearHandX, nearHandY);
ctx.stroke();
ctx.fillStyle = ink;
ctx.beginPath();
ctx.arc(nearHandX, nearHandY, 3.4 * s, 0, Math.PI * 2);
ctx.fill();

// Face-Kit Head (circular head + bottom crescent chin shadow + zero nose + 4-angle support)
ctx.save();
ctx.translate(0, -76 * s - bob);
const headR = 19 * s;
ctx.fillStyle = '#fafaf9';
ctx.strokeStyle = ink;
ctx.lineWidth = 3.4 * s;
ctx.beginPath();
ctx.arc(0, 0, headR, 0, Math.PI * 2);
ctx.fill();
// Bottom crescent chin shadow
ctx.save();
ctx.clip();
ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
ctx.beginPath();
ctx.arc(0, 5 * s, headR, 0, Math.PI * 2);
ctx.arc(0, -2.5 * s, headR * 0.96, 0, Math.PI * 2, true);
ctx.fill('evenodd');
if (isBack) {
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-headR, -headR, headR * 2, headR * 1.65);
}
ctx.restore();
ctx.stroke();

if (!isBack) {
  const blink = (t % 3.1) > 2.96;
  const eyeH = blink ? 0.6 * s : 3.4 * s;
  ctx.fillStyle = ink;
  if (isSide) {
    ctx.beginPath();
    ctx.ellipse(faceShiftX, -2.5 * s, 2.2 * s, eyeH, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const eyeSpread = isThreeQ ? 5.2 * s : 6.2 * s;
    ctx.beginPath();
    ctx.ellipse(faceShiftX - eyeSpread, -2.5 * s, 2.2 * s, eyeH, 0, 0, Math.PI * 2);
    ctx.ellipse(faceShiftX + eyeSpread, -2.5 * s, 2.2 * s, eyeH, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = 2.4 * s;
  ctx.beginPath();
  if (isLaugh) {
    ctx.arc(faceShiftX, 5.5 * s, 4.5 * s, 0, Math.PI);
  } else {
    ctx.moveTo(faceShiftX - 4 * s, 6.5 * s);
    ctx.lineTo(faceShiftX + 4 * s, 6.5 * s);
  }
  ctx.stroke();
}

${hasHat ? `// Broad brimmed Hat (adapts cleanly on front / 3/4 / side / back)
ctx.fillStyle = '${isCowboy ? '#451a03' : '#0f172a'}';
ctx.strokeStyle = ink;
ctx.lineWidth = 3 * s;
ctx.beginPath();
ctx.ellipse(0, -11 * s, (isSide ? 18 : 26) * s, 4.8 * s, 0, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.beginPath();
ctx.roundRect(-13 * s, -24 * s, 26 * s, 13 * s, 4 * s);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '${accent}';
ctx.fillRect(-12.5 * s, -15 * s, 25 * s, 3 * s);` : ''}
ctx.restore();
ctx.restore();`,
          };
        })()
      : isQuadruped
      ? {
          name: raw.length <= 28 ? raw : isCow ? 'Spotted Dairy Cow' : 'Forest Creature',
          assetRole: 'character',
          category: 'Characters & NPCs',
          subCategory: 'Creatures',
          anchor: 'groundWorld',
          gripType: 'companion',
          tags: ['character', 'animal', isCow ? 'cow' : 'creature'],
          description: 'Detailed articulated quadruped character with animated legs, tail, ears/horns, and expressive eyes.',
          drawCode: `// Forged Detailed Quadruped Character (origin 0,0 = ground feet)
// @actions: Idle, Walk, Run
const isMove = action === 'walk' || action === 'run';
const spd = action === 'run' ? 10 : 5.5;
const stride = isMove ? Math.sin(t * spd) * 7 * scale : 0;
const bob = isMove ? Math.abs(Math.sin(t * spd)) * 2 * scale : Math.sin(t * 2.2) * 0.8 * scale;
ctx.save();
// Ground shadow
ctx.fillStyle = 'rgba(0,0,0,0.32)';
ctx.beginPath();
ctx.ellipse(0, 1 * scale, 22 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
ctx.fill();
// Tail
ctx.strokeStyle = '${isCow ? '#1e293b' : '#475569'}';
ctx.lineWidth = 2.2 * scale;
ctx.lineCap = 'round';
ctx.beginPath();
ctx.moveTo(-17 * scale, -22 * scale - bob);
ctx.quadraticCurveTo(-24 * scale, -18 * scale + Math.sin(t * 4) * 3 * scale, -23 * scale, -10 * scale);
ctx.stroke();
// 4 Articulated Legs
for (const [lx, ph] of [[-12, 1], [-7, -1], [8, -1], [13, 1]]) {
  ctx.strokeStyle = ph > 0 ? '${isCow ? '#e2e8f0' : '#64748b'}' : '${isCow ? '#94a3b8' : '#334155'}';
  ctx.lineWidth = 3.6 * scale;
  ctx.beginPath();
  ctx.moveTo(lx * scale, -15 * scale - bob);
  ctx.lineTo(lx * scale + stride * ph * 0.5, -7 * scale);
  ctx.lineTo(lx * scale + stride * ph, 0);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect((lx - 1.8) * scale + stride * ph, -2.5 * scale, 3.6 * scale, 2.5 * scale);
}
// Torso
ctx.fillStyle = '${isCow ? '#f8fafc' : '#64748b'}';
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.6 * scale;
ctx.beginPath();
ctx.roundRect(-18 * scale, -29 * scale - bob, 35 * scale, 16 * scale, 7 * scale);
ctx.fill();
ctx.stroke();
${isCow ? `// Cow spots / markings
ctx.fillStyle = '#1e293b';
ctx.beginPath();
ctx.ellipse(-6 * scale, -23 * scale - bob, 5.5 * scale, 4 * scale, 0.3, 0, Math.PI * 2);
ctx.fill();
ctx.beginPath();
ctx.ellipse(6 * scale, -20 * scale - bob, 4 * scale, 3.2 * scale, -0.2, 0, Math.PI * 2);
ctx.fill();` : ''}
// Head, horns/ears, snout & eye
ctx.save();
ctx.translate(18 * scale, -27 * scale - bob);
ctx.fillStyle = '${isCow ? '#f8fafc' : '#64748b'}';
ctx.beginPath();
ctx.roundRect(-5 * scale, -6 * scale, 13 * scale, 11 * scale, 4 * scale);
ctx.fill();
ctx.stroke();
${isCow || /\b(goat|ram|buffalo|bison)\b/.test(p) ? `// Horns
ctx.strokeStyle = '#fbbf24';
ctx.lineWidth = 2.2 * scale;
ctx.beginPath();
ctx.moveTo(-2 * scale, -6 * scale);
ctx.lineTo(-5 * scale, -11 * scale);
ctx.moveTo(3 * scale, -6 * scale);
ctx.lineTo(6 * scale, -11 * scale);
ctx.stroke();` : `// Soft Mammal Ears
ctx.fillStyle = '#475569';
ctx.beginPath();
ctx.ellipse(-2 * scale, -8 * scale, 3.2 * scale, 4.5 * scale, -0.25, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();`}
// Muzzle
ctx.fillStyle = '${isCow ? '#fda4af' : '#334155'}';
ctx.beginPath();
ctx.roundRect(4 * scale, -1 * scale, 6.5 * scale, 6 * scale, 2.5 * scale);
ctx.fill();
// Eye
ctx.fillStyle = '#0f172a';
ctx.beginPath();
ctx.arc(2.5 * scale, -2.5 * scale, 1.5 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.restore();
ctx.restore();`,
        }
      : {
      name: raw.length <= 28 ? raw : isBot ? 'Hover Scout Drone' : 'Shadow Spirit Companion',
      assetRole: 'character',
      category: 'Companions & Mounts',
      subCategory: 'Custom Characters',
      anchor: 'groundWorld',
      gripType: 'ground_prop',
      tags: ['character', 'companion', isBot ? 'drone' : 'spirit'],
      description: 'Animated custom companion character anchored near the hero.',
      drawCode: isBot
        ? `// Forged Hover Drone Companion
const hoverY = (-52 + Math.sin(t * 3.5) * 6) * scale;
ctx.save();
ctx.translate(-38 * scale, hoverY);
ctx.fillStyle = '#334155';
ctx.strokeStyle = '#38bdf8';
ctx.lineWidth = 1.8 * scale;
ctx.beginPath();
ctx.arc(0, 0, 11 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#0f172a';
ctx.beginPath();
ctx.arc(2 * scale, -1 * scale, 5.5 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#22d3ee';
ctx.beginPath();
ctx.arc(4 * scale, -1 * scale, 3.2 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.strokeStyle = '#94a3b8';
ctx.beginPath();
ctx.moveTo(-10 * scale, -9 * scale);
ctx.lineTo(10 * scale, -9 * scale);
ctx.stroke();
ctx.restore();`
        : `// Forged Spirit Companion
const bob = Math.sin(t * 3.2) * 4 * scale;
ctx.save();
ctx.translate(-34 * scale, -22 * scale + bob);
ctx.fillStyle = 'rgba(139, 92, 246, 0.25)';
ctx.beginPath();
ctx.arc(0, 0, 15 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = 'rgba(167, 139, 250, 0.9)';
ctx.strokeStyle = '#c4b5fd';
ctx.lineWidth = 1.4 * scale;
ctx.beginPath();
ctx.arc(0, 0, 10 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#fef08a';
ctx.beginPath();
ctx.arc(3 * scale, -2 * scale, 2.2 * scale, 0, Math.PI * 2);
ctx.arc(-2 * scale, -2 * scale, 1.8 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.restore();`,
    };
  } else if (/(gun|rifle|pistol|blaster|shotgun|carbine|smg|sniper|revolver|weapon|firearm)/.test(p)) {
    const isPistol = /(pistol|revolver|handgun|blaster)/.test(p);
    const isLaser = /(laser|plasma|sci|neon|cyan|blaster)/.test(p);
    blueprint = {
      name: raw.length <= 28 ? raw : isPistol ? 'Tactical Sidearm' : 'Tactical Carbine',
      assetRole: 'equipment',
      category: 'Weapons & Tools',
      subCategory: 'Firearms',
      anchor: 'primaryGrip',
      gripType: isPistol ? 'single_hand' : 'two_hand_rifle',
      tags: ['gun', 'weapon', isPistol ? 'pistol' : 'rifle', ...(isLaser ? ['laser', 'glow'] : ['steel'])],
      description: `Forged ${isPistol ? 'single-hand sidearm' : 'two-hand carbine'} aligned to primaryGrip with recoil pulse.`,
      drawCode: isPistol
        ? `// Detailed Tactical Sidearm
// @actions: Idle, Fire
ctx.save();
const kick = (recoilPulse || 0) * 4.5 * scale;
ctx.translate(-kick, 0);
ctx.rotate(-(recoilPulse || 0) * 0.12);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * scale;
// Grip
ctx.fillStyle = '#334155';
ctx.beginPath();
ctx.roundRect(-3 * scale, -1 * scale, 6.5 * scale, 12 * scale, 2 * scale);
ctx.fill();
ctx.stroke();
// Receiver & Slide gradient
const slideGrad = ctx.createLinearGradient(0, -8 * scale, 0, -1 * scale);
slideGrad.addColorStop(0, '#94a3b8');
slideGrad.addColorStop(1, '#334155');
ctx.fillStyle = slideGrad;
ctx.beginPath();
ctx.roundRect(-5 * scale, -8 * scale, 24 * scale, 6.5 * scale, 2 * scale);
ctx.fill();
ctx.stroke();
// Trigger guard & accent sight
ctx.fillStyle = '${isLaser ? '#22d3ee' : '#f5ce4e'}';
ctx.beginPath();
ctx.roundRect(14 * scale, -7 * scale, 4.5 * scale, 2.2 * scale, 1 * scale);
ctx.fill();
ctx.restore();`
        : `// Detailed Tactical Carbine Rifle
// @actions: Idle, Fire
ctx.save();
const kick = (recoilPulse || 0) * 6 * scale;
ctx.translate(-kick, 0);
ctx.rotate(-(recoilPulse || 0) * 0.1);
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * scale;
// Stock
ctx.fillStyle = '#78350f';
ctx.beginPath();
ctx.moveTo(-16 * scale, -3.5 * scale);
ctx.lineTo(-3 * scale, -4 * scale);
ctx.lineTo(-3 * scale, 3 * scale);
ctx.lineTo(-16 * scale, 5 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Receiver body
const recGrad = ctx.createLinearGradient(0, -5.5 * scale, 0, 3 * scale);
recGrad.addColorStop(0, '#475569');
recGrad.addColorStop(1, '#1e293b');
ctx.fillStyle = recGrad;
ctx.beginPath();
ctx.roundRect(-4 * scale, -5 * scale, 23 * scale, 7.5 * scale, 2 * scale);
ctx.fill();
ctx.stroke();
// Barrel & handguard
ctx.fillStyle = '#94a3b8';
ctx.beginPath();
ctx.roundRect(18 * scale, -3.5 * scale, 19 * scale, 3.2 * scale, 1.2 * scale);
ctx.fill();
ctx.stroke();
// Optic sight & glowing core
ctx.fillStyle = '${isLaser ? '#22d3ee' : '#f5ce4e'}';
ctx.beginPath();
ctx.roundRect(3 * scale, -8 * scale, 10 * scale, 2.8 * scale, 1 * scale);
ctx.fill();
ctx.stroke();
ctx.restore();`,
    };
  } else if (/(sword|blade|katana|saber|knife|dagger)/.test(p)) {
    const isPlasma = /(plasma|laser|neon|cyan|energy|glow)/.test(p);
    blueprint = {
      name: raw.length <= 28 ? raw : isPlasma ? 'Plasma Blade' : 'Ranger Sabre',
      assetRole: 'equipment',
      category: 'Weapons & Tools',
      subCategory: 'Melee Blades',
      anchor: 'primaryGrip',
      gripType: 'single_hand',
      tags: ['sword', 'blade', 'melee', ...(isPlasma ? ['plasma', 'glow'] : ['steel'])],
      description: `AI-forged ${isPlasma ? 'energy' : 'steel'} blade balanced for primaryGrip.`,
      drawCode: `// Forged Blade
ctx.save();
ctx.rotate(-0.18);
ctx.fillStyle = '#334155';
ctx.fillRect(-5 * scale, -2.5 * scale, 10 * scale, 5 * scale);
ctx.fillStyle = '#f5ce4e';
ctx.fillRect(4 * scale, -7 * scale, 3 * scale, 14 * scale);
const bladeCol = '${isPlasma ? '#22d3ee' : '#e2e8f0'}';
ctx.fillStyle = bladeCol;
ctx.beginPath();
ctx.moveTo(7 * scale, -3.5 * scale);
ctx.lineTo(38 * scale, -1.5 * scale);
ctx.lineTo(44 * scale, 0);
ctx.lineTo(38 * scale, 1.5 * scale);
ctx.lineTo(7 * scale, 3.5 * scale);
ctx.closePath();
ctx.fill();
ctx.restore();`,
    };
  } else if (/(hat|helmet|crown|hood|visor|cap)/.test(p)) {
    const isCrown = /(crown|king|gold)/.test(p);
    blueprint = {
      name: raw.length <= 28 ? raw : isCrown ? 'Golden Crown' : 'Tactical Visor Helm',
      assetRole: 'equipment',
      category: 'Costumes',
      subCategory: 'Headwear',
      anchor: 'headWorld',
      gripType: 'headwear',
      tags: ['hat', 'headwear', 'costume', isCrown ? 'crown' : 'helmet'],
      description: `Forged headwear fitted to headWorld.`,
      drawCode: isCrown
        ? `// Detailed Royal Jeweled Crown
// @actions: Idle, Gleam
ctx.save();
const gleam = action === 'gleam' ? 0.6 + 0.4 * Math.sin(t * 5) : 0.3 + 0.2 * Math.sin(t * 2.5);
// Velvet inner cap
ctx.fillStyle = '#881337';
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.4 * scale;
ctx.beginPath();
ctx.ellipse(0, -14 * scale, 11 * scale, 7 * scale, 0, Math.PI, 0);
ctx.fill();
ctx.stroke();
// Gold crown silhouette with gradient
const goldGrad = ctx.createLinearGradient(0, -24 * scale, 0, -4 * scale);
goldGrad.addColorStop(0, '#fef08a');
goldGrad.addColorStop(0.5, '#f5ce4e');
goldGrad.addColorStop(1, '#b45309');
ctx.fillStyle = goldGrad;
ctx.beginPath();
ctx.moveTo(-13 * scale, -4 * scale);
ctx.lineTo(-14 * scale, -19 * scale);
ctx.lineTo(-7 * scale, -12 * scale);
ctx.lineTo(0, -23 * scale);
ctx.lineTo(7 * scale, -12 * scale);
ctx.lineTo(14 * scale, -19 * scale);
ctx.lineTo(13 * scale, -4 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
// Crown base band
ctx.fillStyle = '#d97706';
ctx.beginPath();
ctx.roundRect(-13.5 * scale, -7 * scale, 27 * scale, 4.5 * scale, 1.5 * scale);
ctx.fill();
ctx.stroke();
// Tip pearls
for (const [px, py] of [[-14, -19], [0, -23], [14, -19]]) {
  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.arc(px * scale, py * scale, 2 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}
// Embedded Ruby & Sapphires
ctx.fillStyle = '#e11d48';
ctx.beginPath();
ctx.arc(0, -5 * scale, 2.2 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#38bdf8';
ctx.beginPath();
ctx.arc(-7.5 * scale, -5 * scale, 1.6 * scale, 0, Math.PI * 2);
ctx.arc(7.5 * scale, -5 * scale, 1.6 * scale, 0, Math.PI * 2);
ctx.fill();
// Gleam sparkle
ctx.fillStyle = \`rgba(255,255,255,\${gleam.toFixed(2)})\`;
ctx.beginPath();
ctx.arc(0, -23 * scale, 3 * scale * gleam, 0, Math.PI * 2);
ctx.fill();
ctx.restore();`
        : `// Forged Visor Helmet
ctx.fillStyle = '#334155';
ctx.beginPath();
ctx.arc(0, -3 * scale, 10.5 * scale, Math.PI, 0);
ctx.closePath();
ctx.fill();
ctx.fillStyle = '#22d3ee';
ctx.fillRect(-1 * scale, -7 * scale, 10 * scale, 4 * scale);`,
    };
  } else if (/(shield|buckler|aegis|barrier)/.test(p)) {
    blueprint = {
      name: raw.length <= 28 ? raw : 'Aegis Buckler',
      category: 'Weapons & Tools',
      subCategory: 'Defense',
      anchor: 'supportGrip',
      gripType: 'single_hand',
      tags: ['shield', 'defense', 'armor'],
      description: 'Reinforced round buckler mounted on supportGrip.',
      drawCode: `// Forged Shield
ctx.fillStyle = '#1e293b';
ctx.strokeStyle = '#f5ce4e';
ctx.lineWidth = 2 * scale;
ctx.beginPath();
ctx.ellipse(0, 0, 7 * scale, 14 * scale, 0, 0, Math.PI * 2);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#f5ce4e';
ctx.beginPath();
ctx.arc(0, 0, 2.8 * scale, 0, Math.PI * 2);
ctx.fill();`,
    };
  } else if (/(jetpack|wing|wings|cape|cloak)/.test(p)) {
    const isJet = /(jetpack|thruster|rocket)/.test(p);
    blueprint = {
      name: raw.length <= 28 ? raw : isJet ? 'Thruster Jetpack' : 'Midnight Cloak',
      category: 'Costumes',
      subCategory: isJet ? 'Backpacks' : 'Outerwear',
      anchor: 'torsoWorld',
      gripType: 'back_pack',
      tags: ['torso', isJet ? 'jetpack' : 'cloak', 'costume'],
      description: `Dorsal ${isJet ? 'thruster pack' : 'flowing cloak'} aligned to torsoWorld.`,
      drawCode: isJet
        ? `// Forged Jetpack
ctx.fillStyle = '#475569';
ctx.beginPath();
ctx.roundRect(-14 * scale, -10 * scale, 10 * scale, 18 * scale, 3 * scale);
ctx.fill();
ctx.fillStyle = '#fb923c';
ctx.beginPath();
ctx.moveTo(-12 * scale, 8 * scale);
ctx.lineTo(-9 * scale, (16 + Math.sin(t * 24) * 3) * scale);
ctx.lineTo(-6 * scale, 8 * scale);
ctx.fill();`
        : `// Forged Cloak
ctx.fillStyle = '#312e81';
ctx.beginPath();
ctx.moveTo(-4 * scale, -12 * scale);
ctx.quadraticCurveTo((-18 - Math.sin(t * 5) * 3) * scale, 4 * scale, (-20 - Math.sin(t * 6) * 4) * scale, 20 * scale);
ctx.lineTo(-5 * scale, 14 * scale);
ctx.closePath();
ctx.fill();`,
    };
  } else if (/(bike|bicycle|motorbike|motorcycle|scooter|cycle)/.test(p)) {
    const isMoto = /(moto|motorcycle|scooter)/.test(p);
    blueprint = {
      name: raw.length <= 28 ? raw : isMoto ? 'Street Motorcycle' : 'Trail Bicycle',
      assetRole: 'equipment',
      category: 'Companions & Mounts',
      subCategory: 'Vehicles',
      anchor: 'groundWorld',
      gripType: 'ground_prop',
      tags: ['bike', 'vehicle', isMoto ? 'motorcycle' : 'bicycle'],
      description: `Procedural ${isMoto ? 'motorcycle' : 'bicycle'} with rotating spoked wheels anchored at groundWorld.`,
      drawCode: `// Forged Detailed ${isMoto ? 'Motorcycle' : 'Bicycle'} (origin 0,0 = groundWorld)
// @actions: Idle, Ride, Run
ctx.save();
const isRun = action === 'run' || action === 'trot';
const isRide = action === 'ride' || action === 'walk';
const spin = isRun ? t * 14.0 : isRide ? t * 6.5 : 0;
const wheelR = ${isMoto ? '12.5' : '11.5'} * scale;
const rearX = -22 * scale;
const frontX = 22 * scale;
const wheelY = -wheelR;

// Ground shadow
ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
ctx.beginPath();
ctx.ellipse(0, 1.5 * scale, 34 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
ctx.fill();

const drawWheel = (wx, wy, r) => {
  // Rubber tire
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = ${isMoto ? '4.6' : '3.4'} * scale;
  ctx.beginPath();
  ctx.arc(wx, wy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Metallic rim
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.4 * scale;
  ctx.beginPath();
  ctx.arc(wx, wy, r - 1.6 * scale, 0, Math.PI * 2);
  ctx.stroke();
  // Rotating spokes
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.72)';
  ctx.lineWidth = 1.0 * scale;
  for (let i = 0; i < 6; i++) {
    const a = spin + i * (Math.PI / 6);
    ctx.beginPath();
    ctx.moveTo(wx + Math.cos(a) * (r - 2 * scale), wy + Math.sin(a) * (r - 2 * scale));
    ctx.lineTo(wx - Math.cos(a) * (r - 2 * scale), wy - Math.sin(a) * (r - 2 * scale));
    ctx.stroke();
  }
  // Hub
  ctx.fillStyle = '#f5ce4e';
  ctx.beginPath();
  ctx.arc(wx, wy, 2.3 * scale, 0, Math.PI * 2);
  ctx.fill();
};
drawWheel(rearX, wheelY, wheelR);
drawWheel(frontX, wheelY, wheelR);

// Rear fender & tail light
ctx.strokeStyle = '#334155';
ctx.lineWidth = 2.6 * scale;
ctx.beginPath();
ctx.arc(rearX, wheelY, wheelR + 3.2 * scale, Math.PI * 1.05, Math.PI * 1.75);
ctx.stroke();
ctx.fillStyle = '#ef4444';
ctx.beginPath();
ctx.arc(rearX - 11 * scale, wheelY - 8 * scale, 2.2 * scale, 0, Math.PI * 2);
ctx.fill();

// Frame & front suspension fork
ctx.strokeStyle = '${isMoto ? '#ef4444' : '#38bdf8'}';
ctx.lineWidth = ${isMoto ? '3.8' : '2.6'} * scale;
ctx.lineCap = 'round';
ctx.lineJoin = 'round';
ctx.beginPath();
ctx.moveTo(rearX, wheelY);
ctx.lineTo(-2 * scale, wheelY);
ctx.lineTo(-6 * scale, -26 * scale);
ctx.lineTo(rearX, wheelY);
ctx.moveTo(-6 * scale, -26 * scale);
ctx.lineTo(13 * scale, -27 * scale);
ctx.lineTo(-2 * scale, wheelY);
ctx.stroke();

// Front fork & stem
ctx.strokeStyle = '#94a3b8';
ctx.lineWidth = 2.5 * scale;
ctx.beginPath();
ctx.moveTo(frontX, wheelY);
ctx.lineTo(12 * scale, -32 * scale);
ctx.stroke();

// Crankset & pedal
ctx.fillStyle = '#475569';
ctx.beginPath();
ctx.arc(-2 * scale, wheelY, 3.8 * scale, 0, Math.PI * 2);
ctx.fill();
const pedX = -2 * scale + Math.cos(spin) * 6 * scale;
const pedY = wheelY + Math.sin(spin) * 6 * scale;
ctx.strokeStyle = '#e2e8f0';
ctx.lineWidth = 1.6 * scale;
ctx.beginPath();
ctx.moveTo(-2 * scale, wheelY);
ctx.lineTo(pedX, pedY);
ctx.stroke();

// Contoured Saddle & Handlebars
ctx.strokeStyle = '#f5ce4e';
ctx.lineWidth = 3.2 * scale;
ctx.beginPath();
ctx.moveTo(-11 * scale, -28 * scale);
ctx.lineTo(-2 * scale, -28 * scale);
ctx.moveTo(9 * scale, -33 * scale);
ctx.lineTo(17 * scale, -34 * scale);
ctx.stroke();

// Headlight cone & lamp
const headX = 16 * scale;
const headY = -27 * scale;
const beam = ctx.createRadialGradient(headX + 16 * scale, headY + 2 * scale, 2 * scale, headX + 16 * scale, headY + 2 * scale, 26 * scale);
beam.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
beam.addColorStop(1, 'rgba(254, 240, 138, 0)');
ctx.fillStyle = beam;
ctx.beginPath();
ctx.moveTo(headX, headY - 2 * scale);
ctx.lineTo(headX + 38 * scale, headY - 9 * scale);
ctx.lineTo(headX + 38 * scale, headY + 13 * scale);
ctx.lineTo(headX, headY + 2 * scale);
ctx.closePath();
ctx.fill();

ctx.fillStyle = '#fef08a';
ctx.beginPath();
ctx.arc(headX, headY, 2.6 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.restore();`,
    };
  } else if (/(staff|wand|crystal|relic|torch|lantern|magic|orb)/.test(p)) {
    // Arcane / Crystal Staff or Glow Torch
    blueprint = {
      name: raw.length <= 28 ? raw : 'Crystal Relic Staff',
      assetRole: 'equipment',
      category: 'Lighting & Props',
      subCategory: 'Arcane Gear',
      anchor: 'handWorld',
      gripType: 'single_hand',
      tags: ['staff', 'crystal', 'magic', 'light', 'glow'],
      description: 'Forged mystic staff with an animated radial crystal head.',
      drawCode: `// Forged Crystal Staff
ctx.strokeStyle = '#78350f';
ctx.lineWidth = 2.6 * scale;
ctx.beginPath();
ctx.moveTo(-6 * scale, 18 * scale);
ctx.lineTo(14 * scale, -22 * scale);
ctx.stroke();

const pulse = 0.8 + 0.2 * Math.sin(t * 5);
const g = ctx.createRadialGradient(14 * scale, -22 * scale, 1, 14 * scale, -22 * scale, 18 * scale * pulse);
g.addColorStop(0, 'rgba(34, 211, 238, 0.9)');
g.addColorStop(1, 'rgba(34, 211, 238, 0)');
ctx.fillStyle = g;
ctx.beginPath();
ctx.arc(14 * scale, -22 * scale, 18 * scale * pulse, 0, Math.PI * 2);
ctx.fill();

ctx.fillStyle = '#a5f3fc';
ctx.beginPath();
ctx.moveTo(14 * scale, -28 * scale);
ctx.lineTo(19 * scale, -22 * scale);
ctx.lineTo(14 * scale, -16 * scale);
ctx.lineTo(9 * scale, -22 * scale);
ctx.closePath();
ctx.fill();`,
    };
  } else if (/(axe|hammer|mace|spear|halberd|bow|crossbow|scythe)/.test(p)) {
    const isBow = /(bow|crossbow)/.test(p);
    blueprint = {
      name: raw.length <= 28 ? raw : isBow ? 'Hunter Longbow' : 'Battle Axe',
      assetRole: 'equipment',
      category: 'Weapons & Tools',
      subCategory: isBow ? 'Ranged' : 'Melee Heavy',
      anchor: 'primaryGrip',
      gripType: 'single_hand',
      tags: ['weapon', isBow ? 'bow' : 'axe', 'melee'],
      description: `Forged ${isBow ? 'curved longbow' : 'heavy battle weapon'} aligned to primaryGrip.`,
      drawCode: isBow
        ? `// Forged Hunter Longbow
ctx.save();
ctx.strokeStyle = '#78350f';
ctx.lineWidth = 3 * scale;
ctx.beginPath();
ctx.arc(-4 * scale, 0, 22 * scale, -1.1, 1.1);
ctx.stroke();
ctx.strokeStyle = '#e2e8f0';
ctx.lineWidth = 1.2 * scale;
ctx.beginPath();
ctx.moveTo(6 * scale, -19 * scale);
ctx.lineTo(6 * scale, 19 * scale);
ctx.stroke();
ctx.restore();`
        : `// Forged Heavy Battle Axe
// @actions: Idle, Slash
ctx.save();
ctx.strokeStyle = '#78350f';
ctx.lineWidth = 3.2 * scale;
ctx.beginPath();
ctx.moveTo(-4 * scale, 14 * scale);
ctx.lineTo(2 * scale, -24 * scale);
ctx.stroke();
ctx.fillStyle = '#94a3b8';
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * scale;
ctx.beginPath();
ctx.moveTo(1 * scale, -22 * scale);
ctx.quadraticCurveTo(16 * scale, -26 * scale, 14 * scale, -10 * scale);
ctx.lineTo(1 * scale, -14 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();
ctx.restore();`,
    };
  } else if (/(car|truck|van|bus|boat|ship|spaceship|rocket|tank|train|wagon|cart)/.test(p)) {
    const isSpace = /(spaceship|rocket)/.test(p);
    blueprint = {
      name: raw.length <= 28 ? raw : isSpace ? 'Starfighter Craft' : 'Armored Rover',
      assetRole: 'equipment',
      category: 'Companions & Mounts',
      subCategory: 'Vehicles',
      anchor: 'groundWorld',
      gripType: 'ground_prop',
      tags: ['vehicle', isSpace ? 'spaceship' : 'car'],
      description: 'Detailed multi-part procedural vehicle anchored at groundWorld.',
      drawCode: `// Forged Procedural Vehicle (origin 0,0 = groundWorld)
// @actions: Idle, Ride, Run
const bob = action === 'run' || action === 'ride' ? Math.sin(t * 10) * 1.5 * scale : 0;
ctx.save();
ctx.fillStyle = 'rgba(0,0,0,0.34)';
ctx.beginPath();
ctx.ellipse(0, 1.5 * scale, 34 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '${isSpace ? '#38bdf8' : '#ef4444'}';
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.6 * scale;
ctx.beginPath();
ctx.roundRect(-28 * scale, -24 * scale + bob, 56 * scale, 15 * scale, 5 * scale);
ctx.fill();
ctx.stroke();
ctx.fillStyle = '#bae6fd';
ctx.beginPath();
ctx.roundRect(-12 * scale, -33 * scale + bob, 26 * scale, 11 * scale, 4 * scale);
ctx.fill();
ctx.stroke();
for (const wx of [-17 * scale, 17 * scale]) {
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(wx, -7 * scale, 7.5 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.arc(wx, -7 * scale, 3 * scale, 0, Math.PI * 2);
  ctx.fill();
}
ctx.restore();`,
    };
  } else if (/(tree|pine|oak|house|cabin|castle|tower|bridge|door|gate|portal|chest|campfire|rock|pillar|statue|fountain|lamp)/.test(p)) {
    const isTree = /(tree|pine|oak)/.test(p);
    blueprint = {
      name: raw.length <= 28 ? raw : isTree ? 'Ancient Pine' : 'Stone Structure',
      assetRole: 'equipment',
      category: 'Backgrounds & Worlds',
      subCategory: 'Structures',
      anchor: 'groundWorld',
      gripType: 'ground_prop',
      tags: ['structure', 'prop', isTree ? 'tree' : 'stone'],
      description: 'Detailed world structure anchored at groundWorld.',
      drawCode: isTree
        ? `// Forged Cutout Ancient Pine Tree
ctx.save();
ctx.fillStyle = 'rgba(0,0,0,0.3)';
ctx.beginPath();
ctx.ellipse(0, 1.5 * scale, 18 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
ctx.fill();
const trunkGrad = ctx.createLinearGradient(-6 * scale, -26 * scale, 6 * scale, 0);
trunkGrad.addColorStop(0, '#92400e');
trunkGrad.addColorStop(0.55, '#78350f');
trunkGrad.addColorStop(1, '#451a03');
ctx.fillStyle = trunkGrad;
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * scale;
ctx.beginPath();
ctx.moveTo(-6 * scale, 0);
ctx.lineTo(-4 * scale, -28 * scale);
ctx.lineTo(4 * scale, -28 * scale);
ctx.lineTo(6 * scale, 0);
ctx.closePath();
ctx.fill();
ctx.stroke();

const sway = Math.sin(t * 1.4) * 2 * scale;
for (const [yTop, wHalf, yBase, cDark, cLight] of [
  [-58, 24, -22, '#14532d', '#22c55e'],
  [-74, 18, -40, '#166534', '#4ade80'],
  [-88, 12, -56, '#15803d', '#86efac'],
]) {
  const tierGrad = ctx.createLinearGradient(-wHalf * scale, yTop * scale, wHalf * scale, yBase * scale);
  tierGrad.addColorStop(0, cLight);
  tierGrad.addColorStop(0.55, cDark);
  tierGrad.addColorStop(1, '#052e16');
  ctx.fillStyle = tierGrad;
  ctx.beginPath();
  ctx.moveTo(sway, yTop * scale);
  ctx.lineTo(wHalf * scale + sway * 0.3, yBase * scale);
  ctx.lineTo(0, (yBase + 3) * scale);
  ctx.lineTo(-wHalf * scale + sway * 0.3, yBase * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}
ctx.restore();`
        : `// Forged Cutout Stone Portal / Structure
ctx.save();
ctx.fillStyle = 'rgba(0,0,0,0.34)';
ctx.beginPath();
ctx.ellipse(0, 1.5 * scale, 24 * scale, 5.5 * scale, 0, 0, Math.PI * 2);
ctx.fill();
const stoneGrad = ctx.createLinearGradient(-22 * scale, -56 * scale, 22 * scale, 0);
stoneGrad.addColorStop(0, '#64748b');
stoneGrad.addColorStop(0.5, '#334155');
stoneGrad.addColorStop(1, '#1e293b');
ctx.fillStyle = stoneGrad;
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.6 * scale;
ctx.beginPath();
ctx.roundRect(-22 * scale, -56 * scale, 44 * scale, 56 * scale, [20 * scale, 20 * scale, 0, 0]);
ctx.fill();
ctx.stroke();
// Carved portal recess & glowing core
const portalGlow = ctx.createRadialGradient(0, -24 * scale, 2 * scale, 0, -24 * scale, 18 * scale);
portalGlow.addColorStop(0, '#bae6fd');
portalGlow.addColorStop(0.5, 'rgba(56, 189, 248, 0.55)');
portalGlow.addColorStop(1, '#0f172a');
ctx.fillStyle = portalGlow;
ctx.beginPath();
ctx.roundRect(-12 * scale, -44 * scale, 24 * scale, 44 * scale, [12 * scale, 12 * scale, 0, 0]);
ctx.fill();
ctx.stroke();
// Keystone & plinths
ctx.fillStyle = '#f5ce4e';
ctx.beginPath();
ctx.arc(0, -50 * scale, 2.8 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#475569';
ctx.fillRect(-25 * scale, -5 * scale, 50 * scale, 5 * scale);
ctx.strokeRect(-25 * scale, -5 * scale, 50 * scale, 5 * scale);
ctx.restore();`,
    };
  } else {
    // Do NOT fake an unrelated crystal wand — return an honest error when Ollama is offline/timed out
    return {
      name: raw.length <= 28 ? raw : 'Custom Asset',
      assetRole: role,
      category: role === 'character' ? 'Companions & Mounts' : role === 'background' ? 'Environment' : role === 'overlay' ? 'Effects & FX' : 'Weapons & Tools',
      subCategory: 'Custom',
      anchor: 'groundWorld',
      gripType: 'ground_prop',
      tags: ['custom'],
      description: `Could not generate custom canvas code for "${raw}" locally.`,
      drawCode: '',
      reasoning: `No local template matches "${raw}".`,
      compileError: `Ollama timed out or offline — could not synthesize custom <canvas> code for "${raw}". Ensure Ollama is running or try a faster model.`,
      source: 'fallback',
    };
  }

  const check = compileCustomDrawCode(blueprint.drawCode);
  return {
    ...blueprint,
    assetRole: blueprint.assetRole || 'equipment',
    reasoning:
      blueprint.assetRole === 'background' || blueprint.assetRole === 'overlay'
        ? `Generated full-canvas ${blueprint.assetRole} layer using width, height, groundY, and t.`
        : `Selected ${blueprint.anchor} (${blueprint.gripType}) so the silhouette reads cleanly during Travel, Aim, and Hero poses.`,
    compileError: check.error,
    source: 'fallback',
  };
}
