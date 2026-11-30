import { compileCustomDrawCode, getAssetCatalog } from '../assets/assetRegistry.js';
import { clampNumber, getBeatsForTemplate } from '../state/sceneState.js';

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
  const activeIds = new Set(currentState?.enabledAssetIds || []);

  for (const asset of catalog) {
    const terms = Array.from(
      new Set([
        asset.name.toLowerCase(),
        asset.id.toLowerCase().replace(/_/g, ' '),
        ...(asset.tags || []).map((t) => String(t).toLowerCase()),
      ])
    ).filter((t) => t.length >= 2);

    const matchedTerm = terms.find((term) => new RegExp(`\\b${escapeRegExp(term)}\\b`).test(p));
    const walkOnFoot = asset.id === 'horse' && /\b(on foot|walk|walking|jog|jogging)\b/.test(p);

    if (!matchedTerm && !walkOnFoot) continue;

    const negated =
      walkOnFoot ||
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
    patch.duration = clampNumber(parseInt(editSecMatch[1], 10), 6, 180, 12);
    changes.push(`duration -> ${patch.duration}s`);
  } else if (editMinMatch) {
    patch.duration = clampNumber(parseInt(editMinMatch[1], 10) * 60, 6, 180, 60);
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

  const reply =
    changes.length > 0
      ? `Applied scene edit (${changes.join(', ')}).`
      : 'No scene edit matched. Mention mood, orientation, zoom, captions, or any asset name/tag.';

  return {
    action: 'patch',
    patch,
    reply,
    source: 'fallback',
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

  const isArena = /(fight|figt|figh|arena|arnea|combat|gladiator|box|boxing|ring|martial|brawl|versus|\bvs\b|warrior|champion)/.test(p);
  const isCyber = /(cyber|neon|city|hacker|future|drone|synth|street)/.test(p);
  const isCosmic = /(space|planet|star|galaxy|mars|rocket|cosmic|alien|astronaut)/.test(p);
  const isTwoFriends = /\b(two|2)\s+(friends|adventurers|explorers|travelers|companions|partners|rangers)\b|\bduo\b|\bfriends\b/.test(p);

  let sceneTheme = 'forest';
  if (isArena) sceneTheme = 'arena';
  else if (isCyber) sceneTheme = 'cyber';
  else if (isCosmic) sceneTheme = 'cosmic';

  let template = 'rescue';
  let title = 'Midnight Trail Rescue';
  let synopsis =
    'A lone ranger rides through the mist-shrouded woods, spots an injured traveler ahead, dismounts with a swinging lantern, and pulls them safely to their feet.';

  if (isArena) {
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
  if (secMatch) duration = clampNumber(parseInt(secMatch[1], 10), 6, 180, 30);
  else if (minMatch) duration = clampNumber(parseInt(minMatch[1], 10) * 60, 6, 180, 60);

  // Auto-select optimal FPS from action energy & parameters
  const fps =
    template === 'chase' || isArena || isCyber
      ? 60
      : mood === 'horror' && template === 'standoff'
      ? 24
      : currentState?.fps || 30;

  const suggested = new Set();
  if (!isArena) {
    suggested.add('lantern');
    suggested.add('backpack');
  }
  if (template === 'rescue') suggested.add('dropped_gear');
  if (!isArena && (template === 'chase' || /(horse|ride|mount)/.test(p))) suggested.add('horse');
  if (/(gun|shotgun|hunter|rifle)/.test(p)) suggested.add('field_shotgun');
  if (/(dog|puppy|hound|companion|pet)/.test(p)) suggested.add('dog_companion');
  if (!isArena && /(hat|ranger|cowboy)/.test(p)) suggested.add('ranger_hat');
  if (/(scarf|cloak|wind)/.test(p)) suggested.add('explorer_scarf');

  for (const asset of catalog) {
    if (
      p.includes(asset.name.toLowerCase()) ||
      (asset.tags || []).some((t) => p.includes(String(t).toLowerCase()))
    ) {
      suggested.add(asset.id);
    }
  }

  const cleanAssetIds = Array.from(suggested).filter((id) => validIds.has(id));

  return {
    title,
    synopsis,
    prompt: raw,
    template,
    mood,
    sceneTheme,
    fps,
    orientation,
    duration,
    suggestedAssetIds: cleanAssetIds,
    reply: `Story concept ready: "${title}" (${sceneTheme} · ${fps} FPS). Pick duration below and build script.`,
    source: 'fallback',
  };
}

/**
 * Mode 1B (Story Studio) topic-matched script + synced caption generator.
 */
export function buildScriptFromProposalLocally(proposal) {
  const tpl = proposal?.template || 'rescue';
  const sceneTheme = proposal?.sceneTheme || 'forest';
  const duration = clampNumber(proposal?.duration, 6.0, 180.0, 30.0);
  const beats = getBeatsForTemplate(tpl, duration);
  const fps = proposal?.fps === 24 || proposal?.fps === 60 ? proposal.fps : 30;

  const linesByThemeAndTpl = {
    arena: [
      'Overhead stadium floodlights ignite across the stone floor of the fighting arena.',
      'The challenger steps into the ring as sparks swirl along the barrier ropes.',
      'Across the center mark, a fierce opponent locks eyes and raises guard.',
      'Silence drops over the arena—both fighters coil for the opening strike!',
      'A blinding shockwave burst erupts as steel and fist collide mid-air!',
      'Smoke clears—one champion raises a victorious fist under the roaring lights.',
    ],
    cyber: [
      'Neon billboards paint the midnight skyline in electric cyan and violet.',
      'A courier races past holographic barriers along the upper deck.',
      'Down the rain-slick corridor, rival boots lock onto the target.',
      'Tension spikes beneath humming streetlamps as every sensor locks.',
      'Energy discharges in a blinding flash across the neon avenue!',
      'The smoke drifts away as the victor stands silhouette-sharp against the glow.',
    ],
    cosmic: [
      'Twin moons hang low above the cratered alien horizon.',
      'Stardust drifts over an ancient beacon humming with golden energy.',
      'Our explorer bounds across the ridge toward the hovering cosmic relic.',
      'Orbiting runes spin faster as the beacon answers their approach.',
      'Reaching out, the traveler lifts the radiant core skyward!',
      'Cosmic light floods the horizon with newfound energy.',
    ],
    rescue: [
      'Through the quiet midnight pines, a lone traveler presses forward.',
      'Lantern light flickers across dark roots and shifting mist.',
      'Ahead on the cold trail, someone has fallen beside their pack.',
      'Quickening pace, the rescuer closes the distance through the fog.',
      'Stepping in close with a steady hand and glowing lantern...',
      'They lift the stranger upright—together again in the moonlight.',
    ],
    chase: [
      'Under silver moonlight, shadows tear through the dark canopy.',
      'Footsteps thunder down the winding trail as the runner sprints ahead.',
      'Every turn narrows the gap through the swirling mist.',
      'No cover escapes the pursuer closing in fast.',
      'One final burst bridges the last few yards!',
      'Caught at the edge of the clearing—the pursuit ends before dawn.',
    ],
    standoff: [
      'Every shadow holds still as two rivals enter the clearing.',
      'Cold wind sweeps across the battleground beneath the moon.',
      'Across the mist, an opponent blocks the center path.',
      'Neither contender blinks as tension tightens the air.',
      'Guard breaks—a blinding flash cuts through the dark!',
      'Silence settles as the dust clears and one figure stands tall.',
    ],
    discovery: [
      'Beyond the twilight ridge, a faint golden pulse guides the way.',
      'Ancient markers trace a path untouched for centuries.',
      'Beneath towering silhouettes, a floating crystal relic hovers.',
      'Arcane sparks spiral gently toward the stars above.',
      'Stepping up to the pedestal, they lift the glowing relic aloft.',
      'Its golden beam illuminates the sky in celebration.',
    ],
  };

  const baseLines =
    linesByThemeAndTpl[sceneTheme] ||
    linesByThemeAndTpl[tpl] ||
    linesByThemeAndTpl.rescue;

  const targetCount = duration >= 110 ? 10 : duration >= 50 ? 8 : duration >= 25 ? 6 : 4;
  const lines = [];
  for (let i = 0; i < targetCount; i++) {
    lines.push(baseLines[i % baseLines.length]);
  }

  const segDur = duration / lines.length;
  const captions = lines.map((text, idx) => ({
    start: Number((idx * segDur).toFixed(2)),
    end: Number(((idx + 1) * segDur - 0.1).toFixed(2)),
    text,
  }));

  return {
    title: proposal?.title || 'Forest Tale',
    template: tpl,
    mood: proposal?.mood || 'forest_calm',
    sceneTheme,
    fps,
    orientation: proposal?.orientation || '9:16',
    duration,
    assetIds: Array.isArray(proposal?.suggestedAssetIds) ? proposal.suggestedAssetIds : [],
    narrationScript: lines.join(' '),
    captions,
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

/**
 * Mode 3 (Forge) procedural <canvas> asset generator supporting Equipment, Character, Background, and Overlay/FX,
 * plus iterative modifications on a previous blueprint.
 */
export function buildEquipmentBlueprintLocally(prompt, options = {}) {
  const raw = String(prompt || '').trim() || 'Tactical Blaster';
  const p = raw.toLowerCase();
  const prev = options?.previousBlueprint || null;

  // Detect modification intent against an existing forged blueprint
  const isModifyIntent =
    Boolean(prev) &&
    (/\b(make it|change|modify|color|bigger|larger|smaller|red|blue|cyan|gold|green|purple|orange|scope|glow|faster|slower)\b/.test(p) ||
      p.split(/\s+/).length <= 4 && !/(gun|rifle|pistol|sword|blade|crown|hat|helmet|shield|jetpack|cloak|staff|wolf|bot|robot|city|rain|snow|lightning)/.test(p));

  if (isModifyIntent && prev?.drawCode) {
    let nextCode = prev.drawCode;
    let modNotes = [];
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
    if (/\b(bigger|larger|huge|giant)\b/.test(p)) {
      nextCode = `ctx.save();\nctx.scale(1.25, 1.25);\n${nextCode}\nctx.restore();`;
      modNotes.push('scale -> 1.25x');
    } else if (/\b(smaller|tiny|mini)\b/.test(p)) {
      nextCode = `ctx.save();\nctx.scale(0.8, 0.8);\n${nextCode}\nctx.restore();`;
      modNotes.push('scale -> 0.80x');
    }
    if (/\b(glow|neon|bright|laser)\b/.test(p) && !nextCode.includes('shadowBlur')) {
      nextCode = `ctx.save();\nctx.shadowColor = '#22d3ee';\nctx.shadowBlur = 14 * scale;\n${nextCode}\nctx.restore();`;
      modNotes.push('added neon glow');
    }
    if (modNotes.length > 0) {
      const check = compileCustomDrawCode(nextCode);
      return {
        ...prev,
        name: prev.name,
        drawCode: nextCode,
        reasoning: `Modified "${prev.name}": ${modNotes.join(', ')}.`,
        compileError: check.error,
        source: 'fallback',
      };
    }
  }

  let role = options?.assetRole || 'equipment';
  if (!options?.assetRole) {
    if (/(background|backdrop|sky|city|canyon|mountains|ruins|castle|forest|cave)/.test(p)) role = 'background';
    else if (/(rain|snow|lightning|embers|storm|fog|mist|particles|fx|overlay|aura)/.test(p)) role = 'overlay';
    else if (/(character|companion|wolf|fox|robot|drone|ghost|monster|knight|npc)/.test(p)) role = 'character';
  }

  let blueprint;

  if (role === 'background') {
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
    blueprint = {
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
ctx.fillStyle = '#22d3ee';
ctx.beginPath();
ctx.arc(4 * scale, -1 * scale, 3.5 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.restore();`
        : `// Forged Spirit Companion
const bob = Math.sin(t * 3.2) * 4 * scale;
ctx.save();
ctx.translate(-34 * scale, -22 * scale + bob);
ctx.fillStyle = 'rgba(167, 139, 250, 0.85)';
ctx.beginPath();
ctx.arc(0, 0, 10 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#fef08a';
ctx.beginPath();
ctx.arc(3 * scale, -2 * scale, 2 * scale, 0, Math.PI * 2);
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
        ? `// Forged Tactical Pistol
ctx.save();
const kick = (recoilPulse || 0) * 4 * scale;
ctx.translate(-kick, 0);
ctx.fillStyle = '#334155';
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.4 * scale;
ctx.fillRect(-3 * scale, -2 * scale, 6 * scale, 11 * scale);
ctx.fillStyle = '#64748b';
ctx.fillRect(-4 * scale, -7 * scale, 22 * scale, 5.5 * scale);
ctx.fillStyle = '${isLaser ? '#22d3ee' : '#f5ce4e'}';
ctx.fillRect(14 * scale, -6 * scale, 4 * scale, 2 * scale);
ctx.restore();`
        : `// Forged Tactical Carbine Rifle
ctx.save();
const kick = (recoilPulse || 0) * 5 * scale;
ctx.translate(-kick, 0);
ctx.fillStyle = '#475569';
ctx.fillRect(-14 * scale, -3.5 * scale, 12 * scale, 6 * scale);
ctx.fillStyle = '#1e293b';
ctx.fillRect(-3 * scale, -4.5 * scale, 22 * scale, 7 * scale);
ctx.fillStyle = '#94a3b8';
ctx.fillRect(18 * scale, -3 * scale, 18 * scale, 3 * scale);
ctx.fillStyle = '${isLaser ? '#22d3ee' : '#f5ce4e'}';
ctx.fillRect(4 * scale, -7 * scale, 9 * scale, 2.5 * scale);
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
        ? `// Forged Crown
ctx.fillStyle = '#f5ce4e';
ctx.strokeStyle = '#78350f';
ctx.lineWidth = 1.4 * scale;
ctx.beginPath();
ctx.moveTo(-10 * scale, -6 * scale);
ctx.lineTo(-10 * scale, -15 * scale);
ctx.lineTo(-4 * scale, -10 * scale);
ctx.lineTo(0, -17 * scale);
ctx.lineTo(4 * scale, -10 * scale);
ctx.lineTo(10 * scale, -15 * scale);
ctx.lineTo(10 * scale, -6 * scale);
ctx.closePath();
ctx.fill();
ctx.stroke();`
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
ctx.save();
const spin = t * ${isMoto ? '7.5' : '5.2'};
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
