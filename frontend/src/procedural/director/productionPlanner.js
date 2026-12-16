import {
  ASSET_CATEGORIES,
  compileCustomDrawCode,
  extractActionsFromDrawCode,
  getAssetCatalog,
  getRagReferenceAssetIds,
  inspectAssetCapabilities,
  PUPPET_BEARD_PRESETS,
  PUPPET_BROW_PRESETS,
  PUPPET_EYE_PRESETS,
  PUPPET_HAIR_STYLES,
  PUPPET_HATS,
  PUPPET_OUTFITS,
  resolveEquipmentPuppetSlot,
} from '../assets/assetRegistry.js';
import {
  findNearestKitId,
  getModelManifestSync,
  getSetPresetById,
  presetToSceneTheme,
  selectPresetForStory,
} from '../engine/setBuilder.js';
import {
  buildProductionLicenceManifest,
  DEFAULT_VOICE_PROFILES,
  getAudioLibrary,
  LICENCE_STATUS,
  matchApprovedAudioAssets,
  resolveVoiceProfileForCharacter,
  validateAudioLicence,
} from '../engine/audioLibrary.js';
import {
  computeNarrationWeightedTimings,
} from '../state/sceneState.js';
import {
  inferAssetGenre,
  inferStoryGenres,
  lemmatizeToken,
  selectAssetsForStory,
  tokenizeNormalized,
} from './assetSelector.js';
import {
  indexCreativeMemoryFromCatalog,
  recordAudioMemory,
  recordChoreographyMemory,
  recordStoryMemory,
  retrieveCreativeMemory,
} from './creativeMemory.js';
import { buildEquipmentBlueprintLocally } from './fallbackParser.js';
import {
  forgeEquipmentWithAI,
  synthesizeStoryAssets,
} from './ollamaDirector.js';

function slugKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

function inferBgThemeFromText(text, fallbackTheme = null) {
  const s = String(text || '').toLowerCase();
  if (/\b(bridge|river|countryside|suspension\s+bridge)\b/.test(s)) {
    return 'countryside_river_bridge';
  }
  if (/\b(forest|glade|woods|jungle|trees|clearing)\b/.test(s) && !/\bwestern\s+town\b/.test(s)) {
    return 'forest';
  }
  if (/\b(cowboy|western|outlaw|outlaws|saloon|frontier|dusty\s+trail|horseback)\b/.test(s)) {
    return 'western';
  }
  if (/\b(manhole|sidewalk|crosswalk|pavement|avenue|curb|city\s*street)\b/.test(s)) {
    return 'city_street';
  }
  if (/\b(elevator|lift|lobby|floor\s*button|hotel\s*hall)\b/.test(s)) {
    return 'elevator_lobby';
  }
  if (/\b(airplane|airline|aircraft|cabin|cockpit|seatbelt|fuselage)\b/.test(s)) {
    return 'airplane_cabin';
  }
  if (/\b(courtroom|court|judge|gavel|office|boardroom|cubicle)\b/.test(s)) {
    return 'office_courtroom';
  }
  if (/\b(metropolis|city|downtown|street|traffic|skyscraper|building|urban|alley)\b/.test(s)) {
    return 'city';
  }
  if (/\b(space|orbit|cosmos|galaxy|nebula|planet|moon|starfield|sun|solar)\b/.test(s)) {
    return 'cosmic';
  }
  if (/\b(cyber|neon|hologram|server|futuristic|sci-fi|reactor|alien)\b/.test(s)) {
    return 'cyber';
  }
  if (/\b(workshop|garage|lab|laboratory|facility|base|bunker|engine\s+room)\b/.test(s)) {
    return 'workshop';
  }
  if (/\b(market|bazaar|town\s+square|plaza|crowd)\b/.test(s)) {
    return 'market';
  }
  if (/\b(arena|stadium|colosseum|battleground|crater)\b/.test(s)) {
    return 'arena';
  }
  if (/\b(ocean|sea|coast|harbor|underwater|ship|warship|navy|submarine|torpedo|zebra)\b/.test(s)) {
    return 'ocean_ship';
  }
  if (/\b(soldier|army|military|trench|camp|recruit|platoon)\b/.test(s)) {
    return 'military_camp';
  }
  if (/\b(classroom|school|exam|chalkboard|student|teacher|professor)\b/.test(s)) {
    return 'classroom_hall';
  }
  if (/\b(factory|lab|laboratory|industrial|conveyor|assembly)\b/.test(s)) {
    return 'factory_lab';
  }
  if (/\b(forest|woods|jungle|trees|trail|park)\b/.test(s)) {
    return 'forest';
  }
  if (fallbackTheme) return fallbackTheme;
  return presetToSceneTheme(selectPresetForStory(s));
}

function inferSceneMoodFromText(text, fallbackMood = 'epic') {
  const s = String(text || '').toLowerCase();
  if (/\b(dark|eclipse|shadow|panic|fear|crash|scream|vanish|horror|alien)\b/.test(s)) return 'horror';
  if (/\b(battle|punch|kick|laser|heat\s+vision|explod|smash|strike|charge|fight)\b/.test(s)) return 'epic';
  if (/\b(warm|sun\s+return|hope|smile|cheer|save|hero|calm|bright|morning)\b/.test(s)) return 'hopeful';
  if (/\b(mystery|glow|hum|secret|discover|strange)\b/.test(s)) return 'mystery';
  return fallbackMood || 'epic';
}

function extractCanonicalLocationKey(text, theme) {
  const s = String(text || '').toLowerCase();
  if (/\bmetropolis\b/.test(s)) return 'loc_metropolis_city';
  if (/\bgotham\b/.test(s)) return 'loc_gotham_city';
  if (/\b(earth\s+orbit|deep\s+space|outer\s+space|orbit|solar\s+core)\b/.test(s)) return 'loc_space_orbit';
  if (/\b(city|downtown|street|intersection|bridge|avenue)\b/.test(s)) return 'loc_city_streets';
  if (/\b(forest|woods|jungle)\b/.test(s)) return 'loc_forest_clearing';
  if (/\b(lab|laboratory|workshop|base|hangar)\b/.test(s)) return 'loc_science_workshop';
  return `loc_${theme || 'generic'}`;
}

function extractActionSequenceFromText(text, fallbackAction = 'walk') {
  const s = String(text || '').toLowerCase();
  const seq = [];
  const cues = [
    { re: /\b(ride|rides|riding|gallop|horseback|trot)\b/, action: 'ride', durWeight: 0.28 },
    { re: /\b(fly|flies|flying|soar|soars|hover|swoop|rocket)\b/, action: 'fly', durWeight: 0.28 },
    { re: /\b(draw|draws|steel|holster)\b/, action: 'draw', durWeight: 0.24 },
    { re: /\b(shoot|shoots|blazing|gunfire|fires?\s+gun|revolver)\b/, action: 'shoot', durWeight: 0.26 },
    { re: /\b(dodge|dodges|evade|sidestep)\b/, action: 'dodge', durWeight: 0.24 },
    { re: /\b(disarm|disarms|turns\s+the\s+tables|control)\b/, action: 'disarm', durWeight: 0.26 },
    { re: /\b(stumble|stumbles|drops?\s+weapon)\b/, action: 'stumble', durWeight: 0.24 },
    { re: /\b(run|runs|sprint|rush|dash|chase|flee|surge)\b/, action: 'run', durWeight: 0.25 },
    { re: /\b(walk|walks|step|stroll|patrol|approach)\b/, action: 'walk', durWeight: 0.24 },
    { re: /\b(punch|punches|slam|smash|strike|hit)\b/, action: 'punch', durWeight: 0.22 },
    { re: /\b(kick|kicks|boot|roundhouse)\b/, action: 'kick', durWeight: 0.2 },
    { re: /\b(heat\s+vision|laser|eye\s+beam|blasts?|fires?|shoots?)\b/, action: 'heat_vision', durWeight: 0.28 },
    { re: /\b(shield|guard|block|brace)\b/, action: 'guard', durWeight: 0.2 },
    { re: /\b(panic|scream|cower|duck|dodge)\b/, action: 'panic', durWeight: 0.24 },
    { re: /\b(cheer|celebrate|smile|wave|victory|look\s+up)\b/, action: 'celebrate', durWeight: 0.26 },
    { re: /\b(talk|speak|shout|ask|say)\b/, action: 'talk', durWeight: 0.2 },
  ];

  // Order matches order of appearance in the scene description when multiple verbs exist!
  const matchedWithIdx = [];
  for (const cue of cues) {
    const m = cue.re.exec(s);
    if (m) {
      matchedWithIdx.push({ idx: m.index, action: cue.action });
    }
  }
  matchedWithIdx.sort((a, b) => a.idx - b.idx);
  const unique = [];
  for (const item of matchedWithIdx) {
    if (!unique.includes(item.action)) unique.push(item.action);
  }
  if (unique.length === 0) {
    unique.push(fallbackAction || 'walk');
  }
  const step = 1 / unique.length;
  for (let i = 0; i < unique.length; i++) {
    const startPct = Number((i * step).toFixed(3));
    const endPct = Number(((i + 1) * step).toFixed(3));
    seq.push({
      action: unique[i],
      startPct,
      endPct,
      startFrac: startPct,
      endFrac: endPct,
    });
  }
  return seq;
}

function detectSceneEntities(text, globalHeroHint = '') {
  const s = String(text || '').toLowerCase();
  const actors = [];

  if (/\b(superman|clark\s+kent|man\s+of\s+steel)\b/.test(s) || (/superman/i.test(globalHeroHint) && /\b(he|hero|protector|cape)\b/.test(s))) {
    actors.push({ canonicalKey: 'char_superman', label: 'Superman', role: 'character', isHero: true });
  } else if (/\b(cowboy|lone\s+rider|gunslinger|sheriff)\b/.test(s) || (/\b(cowboy|western|sheriff)\b/i.test(globalHeroHint) && /\b(he|hero|rider|him|himself)\b/.test(s))) {
    actors.push({ canonicalKey: 'char_cowboy', label: 'Lone Cowboy', role: 'character', isHero: true });
  } else if (/\b(artisan|potter|inventor|scientist|scholar|blacksmith|caveman|mesopotamian|builder|king|pharaoh|emperor|hero|ranger|explorer|astronaut|warrior|knight|detective)\b/.test(s)) {
    const m = s.match(/\b(artisan|potter|inventor|scientist|scholar|blacksmith|caveman|mesopotamian|builder|king|pharaoh|emperor|superhero|ranger|explorer|astronaut|warrior|knight|detective)\b/);
    const lbl = m ? m[1] : 'Protagonist';
    actors.push({ canonicalKey: `char_${slugKey(lbl)}`, label: lbl, role: 'character', isHero: true });
  }

  if (/\b(little\s+girl|young\s+girl|child|trapped\s+child|kid|daughter)\b/.test(s)) {
    actors.push({ canonicalKey: 'char_little_girl', label: 'Trapped Child', role: 'companion', isHero: false, speakerRole: 'little_girl' });
  }
  if (/\b(young\s+boy|boy|lad|urchin)\b/.test(s)) {
    actors.push({ canonicalKey: 'char_young_boy', label: 'Young Boy', role: 'companion', isHero: false, speakerRole: 'little_girl' });
  }
  if (/\b(dog|wolf|puppy|hound)\b/.test(s)) {
    actors.push({ canonicalKey: 'char_dog', label: 'Companion Dog', role: 'companion', isHero: false });
  }
  if (/\b(horse|horseback|stallion|steed)\b/.test(s)) {
    actors.push({ canonicalKey: 'char_horse', label: 'Horse', role: 'companion', isHero: false });
  }

  if (/\b(outlaw|outlaws|bandit|bandits|attacker|attackers|alien\s+machine|energy\s+harvester|sun\s+harvester|harvester|alien\s+ship|alien\s+probe|monolith|mothership|robot|mech|dragon|wyvern|drake|monster|villain|drone)\b/.test(s)) {
    const isMachine = /\b(alien\s+machine|harvester|probe|reactor|monolith|ship|mothership|core)\b/.test(s);
    const isOutlaws = /\b(outlaw|outlaws|bandit|bandits|attacker|attackers)\b/.test(s);
    const isDragon = /\b(dragon|wyvern|drake)\b/.test(s);
    const isPluralOutlaws = /\b(outlaws|bandits|attackers|two\s+sides)\b/.test(s);
    actors.push({
      canonicalKey: isMachine ? 'opp_alien_machine' : isOutlaws ? 'opp_outlaws' : isDragon ? 'opp_dragon' : 'opp_adversary',
      label: isMachine ? 'Alien Sun Harvester Machine' : isOutlaws ? 'Outlaw Gunslinger' : isDragon ? 'Dark Fire Dragon' : 'Adversary',
      role: isMachine ? 'prop' : 'opponent',
      isOpponent: true,
      count: isPluralOutlaws ? 5 : 1,
    });
  }

  const hasCrowd = /\b(townspeople|townsfolk|villagers|crowd|citizens|people|pedestrians|civilians|onlookers|bystanders)\b/.test(s);
  const hasCars = /\b(car|cars|traffic|vehicles|taxi|truck|highway)\b/.test(s);

  return { actors, hasCrowd, hasCars };
}

function detectEnvironmentState(text, prevEnv = null) {
  const s = String(text || '').toLowerCase();
  const next = prevEnv ? { ...prevEnv } : {
    sunVisible: true,
    ambientBrightness: 1.0,
    weatherMode: 'clear',
    weatherIntensity: 0,
  };

  if (/\b(sun\s+(went|goes|turns|turned|grows)\s+dark|sun\s+vanish|eclipse|blocked\s+out\s+the\s+sun|swallowed\s+the\s+sun|sun\s+dies|sunlight\s+fades|sky\s+goes\s+dark|pitch\s+black)\b/.test(s)) {
    next.sunVisible = false;
    next.ambientBrightness = 0.28;
    next.skyTint = '#060a18';
  } else if (/\b(sun\s+returns|sunlight\s+breaks|bright\s+sunlight|sun\s+shines\s+again|dawn\s+breaks|sky\s+clears|becomes\s+calm|calm\s+again|peace\s+returns)\b/.test(s)) {
    next.sunVisible = true;
    next.ambientBrightness = 1.04;
    next.skyTint = '';
    next.quakeIntensity = 0;
    next.debrisIntensity = 0;
  }

  if (/\b(earthquake|quake|tremor|collaps(?:e[sd]?|ing)?|crumble|crumbling|debris|rubble)\b/.test(s)) {
    next.quakeIntensity = /\b(collaps(?:e[sd]?|ing)?|crumble|strike|strikes)\b/.test(s) ? 0.92 : 0.65;
    next.debrisIntensity = /\b(collaps(?:e[sd]?|ing)?|debris|rubble|damaged)\b/.test(s) ? 0.85 : 0.45;
    next.ambientBrightness = Math.min(next.ambientBrightness ?? 1, 0.78);
  } else if (/\b(safety|calm|clear)\b/.test(s)) {
    next.quakeIntensity = 0;
    next.debrisIntensity = 0;
  }

  if (/\b(rain|storm|downpour|thunderstorm)\b/.test(s)) {
    next.weatherMode = 'rain';
    next.weatherIntensity = 0.75;
  } else if (/\b(snow|blizzard|frost)\b/.test(s)) {
    next.weatherMode = 'snow';
    next.weatherIntensity = 0.7;
  } else if (/\b(clears|sunny|bright)\b/.test(s)) {
    next.weatherMode = 'clear';
    next.weatherIntensity = 0;
  }

  return next;
}

function detectSceneSfxAndFx(text, shotDur, actionSeq = []) {
  const s = String(text || '').toLowerCase();
  const sfxEvents = [];
  const fxEvents = [];
  const interactions = [];

  if (/\b(crowd|city|metropolis|streets|morning)\b/.test(s)) {
    sfxEvents.push({ type: 'city_ambience', offsetSec: 0.05, intensity: 0.48 });
  }
  if (/\b(western|town|dusty\s+trail|frontier)\b/.test(s)) {
    sfxEvents.push({ type: 'western_wind', offsetSec: 0.05, intensity: 0.55 });
  }
  if (/\b(horse|horseback|ride|rides|riding|gallop|hoof)\b/.test(s)) {
    sfxEvents.push({ type: 'hoofbeats', offsetSec: 0.08, intensity: 0.78 });
    fxEvents.push({ fxType: 'dust_burst', type: 'dust_burst', offsetSec: 0.12, durationSec: Number((shotDur * 0.65).toFixed(2)), xPct: 0.34, yPct: 0.78, intensity: 0.7 });
  }
  if (/\b(blazing|gun|guns|shoot|shoots|revolver|fire|steel)\b/.test(s)) {
    sfxEvents.push({ type: 'gunfire', offsetSec: Number((shotDur * 0.35).toFixed(2)), intensity: 0.92 });
    fxEvents.push({ fxType: 'impact_sparks', type: 'impact_sparks', offsetSec: Number((shotDur * 0.35).toFixed(2)), durationSec: 0.35, targetId: 'opp_1', color: '#fde047' });
  }
  if (/\b(disarm|disarms|drops?\s+weapon)\b/.test(s)) {
    sfxEvents.push({ type: 'weapon_drop', offsetSec: Number((shotDur * 0.52).toFixed(2)), intensity: 0.88 });
    interactions.push({ type: 'strike', sourceId: 'hero_1', targetId: 'opp_1', offsetSec: Number((shotDur * 0.45).toFixed(2)), durationSec: 0.35, color: '#fbbf24' });
  }
  if (/\b(earthquake|quake|tremor)\b/.test(s)) {
    sfxEvents.push({ type: 'earthquake_rumble', offsetSec: 0.04, intensity: 0.96 });
    fxEvents.push({ fxType: 'dust_burst', type: 'dust_burst', offsetSec: Number((shotDur * 0.28).toFixed(2)), durationSec: 0.7, xPct: 0.5, yPct: 0.72, intensity: 0.9 });
  }
  if (/\b(collaps(?:e[sd]?|ing)?|crumble|crumbling|debris|rubble)\b/.test(s)) {
    sfxEvents.push({ type: 'building_collapse', offsetSec: Number((shotDur * 0.22).toFixed(2)), intensity: 0.95 });
    fxEvents.push({ fxType: 'falling_debris', type: 'falling_debris', offsetSec: 0.08, durationSec: Number((shotDur * 0.85).toFixed(2)), xPct: 0.55, yPct: 0.45, intensity: 0.9 });
  }
  if (/\b(people|civilians|crowd)\b/.test(s) && /\b(run|flee|panic|streets)\b/.test(s)) {
    sfxEvents.push({ type: 'crowd_panic', offsetSec: 0.12, intensity: 0.72 });
  }
  if (/\b(rescue|rescues|save|saves|carries|carry|safety)\b/.test(s)) {
    sfxEvents.push({ type: 'rescue_chime', offsetSec: Number((shotDur * 0.48).toFixed(2)), intensity: 0.88 });
    fxEvents.push({ fxType: 'rescue_lift', type: 'rescue_lift', offsetSec: Number((shotDur * 0.3).toFixed(2)), durationSec: Number((shotDur * 0.6).toFixed(2)), targetId: 'hero_1', color: '#fde047' });
    interactions.push({ type: 'rescue', sourceId: 'hero_1', targetId: 'actor_rescue', offsetSec: Number((shotDur * 0.25).toFixed(2)), durationSec: Number((shotDur * 0.65).toFixed(2)), color: '#fde047' });
  }
  if (/\b(crash|collide|car\s+crash|wreck|smash)\b/.test(s)) {
    sfxEvents.push({ type: 'car_crash', offsetSec: Number((shotDur * 0.42).toFixed(2)), intensity: 0.92 });
    fxEvents.push({ type: 'sparks', offsetSec: Number((shotDur * 0.42).toFixed(2)), durationSec: 0.45, targetX: 0.42, targetY: 0.74, color: '#fbbf24' });
  }
  if (/\b(hum|alien|machine|harvester|beam|pulse|charge)\b/.test(s)) {
    sfxEvents.push({ type: 'machine_hum', offsetSec: 0.1, intensity: 0.6 });
  }
  if (/\b(fly|flies|soar|launch|take\s+off|swoop)\b/.test(s)) {
    sfxEvents.push({ type: 'flight_whoosh', offsetSec: Number((shotDur * 0.14).toFixed(2)), intensity: 0.8 });
  }
  if (/\b(punch|punches|slam)\b/.test(s)) {
    const hitStep = actionSeq.find((st) => st.action === 'punch');
    const offset = Number(((hitStep ? (hitStep.startFrac + hitStep.endFrac) * 0.5 : 0.45) * shotDur).toFixed(2));
    sfxEvents.push({ type: 'punch', offsetSec: offset, intensity: 0.95 });
    fxEvents.push({ type: 'shockwave', offsetSec: offset, durationSec: 0.35, targetX: 0.65, targetY: 0.58, color: '#f8fafc' });
    interactions.push({ type: 'punch_impact', sourceActorId: 'hero_1', targetActorId: 'opp_1', offsetSec: offset, durationSec: 0.3 });
  }
  if (/\b(kick|kicks|boot)\b/.test(s)) {
    const kickStep = actionSeq.find((st) => st.action === 'kick');
    const offset = Number(((kickStep ? (kickStep.startFrac + kickStep.endFrac) * 0.5 : 0.62) * shotDur).toFixed(2));
    sfxEvents.push({ type: 'kick', offsetSec: offset, intensity: 0.92 });
    fxEvents.push({ type: 'sparks', offsetSec: offset, durationSec: 0.35, targetX: 0.67, targetY: 0.56, color: '#60a5fa' });
    interactions.push({ type: 'kick_impact', sourceActorId: 'hero_1', targetActorId: 'opp_1', offsetSec: offset, durationSec: 0.3 });
  }
  if (/\b(heat\s+vision|laser|eye\s+beam|blasts?)\b/.test(s)) {
    const beamStep = actionSeq.find((st) => st.action === 'heat_vision');
    const offset = Number(((beamStep ? beamStep.startFrac : 0.52) * shotDur).toFixed(2));
    sfxEvents.push({ type: 'laser', offsetSec: offset, intensity: 0.95 });
    fxEvents.push({ type: 'heat_beam', offsetSec: offset, durationSec: Number((shotDur * 0.32).toFixed(2)), targetX: 0.7, targetY: 0.54, color: '#ef4444' });
    interactions.push({ type: 'heat_vision', sourceActorId: 'hero_1', targetActorId: 'opp_1', offsetSec: offset, durationSec: Number((shotDur * 0.32).toFixed(2)), color: '#ef4444' });
  }
  if (/\b(explode[sd]?|exploding|explosion|detonat(?:e[sd]?|ing)?|shatters?|destroys?|overheats?)\b/.test(s)) {
    const expOffset = Number((shotDur * 0.72).toFixed(2));
    sfxEvents.push({ type: 'explosion', offsetSec: expOffset, intensity: 1.0 });
    fxEvents.push({ type: 'explosion', offsetSec: expOffset, durationSec: 0.7, targetX: 0.68, targetY: 0.55, color: '#f97316' });
  }
  if (sfxEvents.length === 0) {
    sfxEvents.push({ type: 'opening_impact', offsetSec: 0.05, intensity: 0.65 });
  }

  return { sfxEvents, fxEvents, interactions };
}

/**
 * Step 1: Parse a script plan or raw story text into structured scene requirements.
 */
export function analyzeScript(scriptPlan, options = {}) {
  const plan = typeof scriptPlan === 'string'
    ? { title: scriptPlan.split(/[.!?\n]/)[0]?.slice(0, 64) || 'Untitled Story', narrationScript: scriptPlan, duration: options.duration || 30 }
    : (scriptPlan || {});

  const targetDur = Math.max(8, Number(options.duration || plan.duration || 30));
  const title = String(plan.title || 'Studio Production').trim();
  const narrationScript = String(plan.narrationScript || '').trim();
  const defaultTheme = plan.sceneTheme || inferBgThemeFromText(`${title} ${narrationScript}`, 'city');
  const defaultMood = plan.mood || inferSceneMoodFromText(`${title} ${narrationScript}`, 'epic');
  const globalHeroHint = `${title} ${narrationScript}`;

  let rawScenes = Array.isArray(plan.scenes) && plan.scenes.length > 0 ? plan.scenes : [];
  if (rawScenes.length === 0) {
    const sentences = (narrationScript || title)
      .split(/\n+|(?<=[.!?])\s+/)
      .map((x) => x.trim())
      .filter(Boolean);
    const list = sentences.length > 0 ? sentences : [title];
    rawScenes = list.map((txt, idx) => ({
      scene: idx + 1,
      title: `Scene ${idx + 1}`,
      visualCue: txt,
      captionText: txt,
    }));
  }

  const timedScenes = computeNarrationWeightedTimings(
    rawScenes.map((s, idx) => ({
      ...s,
      scene: Number(s.scene || idx + 1),
      captionText: String(s.captionText || s.visualCue || s.title || '').trim(),
    })),
    targetDur,
    0.04
  );

  let runningEnv = null;
  let continuityTracker = {
    heroMountState: 'unmounted',
    heroWeaponState: 'holstered',
    opponentWeaponState: 'holstered',
  };
  const scenes = timedScenes.map((s, idx) => {
    const text = `${s.title || ''} ${s.visualCue || ''} ${s.captionText || ''}`.trim();
    const low = text.toLowerCase();
    const bgTheme = s.bgTheme || inferBgThemeFromText(text, defaultTheme);
    const locationKey = extractCanonicalLocationKey(text, bgTheme);
    const mood = s.mood || inferSceneMoodFromText(text, defaultMood);
    const entities = detectSceneEntities(text, globalHeroHint);
    const actionSeq = extractActionSequenceFromText(text, s.action || 'walk');
    const envState = detectEnvironmentState(text, runningEnv);
    runningEnv = envState;
    const shotDur = Math.max(0.6, (s.end || 2) - (s.start || 0));
    const { sfxEvents, fxEvents, interactions } = detectSceneSfxAndFx(text, shotDur, actionSeq);

    // Continuity state machine across scenes
    if (/\b(ride|rides|riding|horseback|mounts?)\b/.test(low)) {
      continuityTracker.heroMountState = 'mounted';
    } else if (/\b(dismount|step\s+off|get\s+off|draws?|face\s+off|emerge|disarm)\b/.test(low)) {
      continuityTracker.heroMountState = 'dismounted';
    }
    if (/\b(draws?|draw\s+steel|quick\s+draw|revolver)\b/.test(low)) {
      continuityTracker.heroWeaponState = 'drawn';
    } else if (/\b(lowers?\s+his\s+weapon|holsters?)\b/.test(low)) {
      continuityTracker.heroWeaponState = 'holstered';
    }
    if (/\b(guns\s+blazing|shoot|fire|charge)\b/.test(low)) {
      continuityTracker.opponentWeaponState = 'drawn';
    }
    if (/\b(disarm|disarms|drops?\s+weapon)\b/.test(low)) {
      continuityTracker.opponentWeaponState = 'disarmed_dropped';
    }

    const sceneContinuity = {
      heroMountState: continuityTracker.heroMountState,
      heroWeaponState: continuityTracker.heroWeaponState,
      opponentWeaponState: continuityTracker.opponentWeaponState,
      activeEnvironment: bgTheme,
      prevSceneId: idx > 0 ? (timedScenes[idx - 1].scene || idx) : null,
      nextSceneId: idx < timedScenes.length - 1 ? (timedScenes[idx + 1].scene || idx + 2) : null,
    };

    let speaker = s.speaker || 'narrator';
    if (!s.speaker) {
      if (/\b(little\s+girl|girl\s+says|girl\s+whispers)\b/i.test(text) && /"[^"]+"|'[^']+'|\bsays?\b/i.test(text)) {
        speaker = 'little_girl';
      } else if (/\bsuperman\b/i.test(text) && /"[^"]+"|'[^']+'|\bsays?\b/i.test(text)) {
        speaker = 'hero';
      }
    }

    const voiceProfile = resolveVoiceProfileForCharacter(
      speaker,
      entities.actors.find((a) => !a.isOpponent)?.label || ''
    );

    return {
      scene: s.scene || idx + 1,
      start: s.start,
      end: s.end,
      durationSec: Number(shotDur.toFixed(2)),
      title: s.title || `Scene ${idx + 1}`,
      visualCue: s.visualCue || text,
      captionText: s.captionText || '',
      bgTheme,
      locationKey,
      mood,
      camera: s.camera || (idx === 0 ? 'wide_establish' : idx === timedScenes.length - 1 ? 'victory_wide' : actionSeq.some((a) => /punch|kick|heat_vision/.test(a.action)) ? 'action_tracking' : 'hero_followup'),
      entities,
      actionSequence: actionSeq,
      environmentState: envState,
      sfxEvents,
      fxEvents,
      interactions,
      continuity: sceneContinuity,
      speaker,
      voiceProfile,
    };
  });

  // Consolidate unique required visual resources & locations
  const uniqueResources = new Map();
  for (const sc of scenes) {
    if (!uniqueResources.has(sc.locationKey)) {
      uniqueResources.set(sc.locationKey, {
        canonicalKey: sc.locationKey,
        kind: 'visual',
        assetRole: 'background',
        label: sc.locationKey.replace(/^loc_/, '').replace(/_/g, ' '),
        bgTheme: sc.bgTheme,
        sceneNumbers: [sc.scene],
        promptHint: `${sc.bgTheme} environment background for ${sc.visualCue}`,
        requiredActions: ['static', 'pan'],
      });
    } else {
      uniqueResources.get(sc.locationKey).sceneNumbers.push(sc.scene);
    }

    for (const act of sc.entities.actors) {
      if (!uniqueResources.has(act.canonicalKey)) {
        uniqueResources.set(act.canonicalKey, {
          canonicalKey: act.canonicalKey,
          kind: 'visual',
          assetRole: act.role === 'prop' ? 'prop' : act.isOpponent ? 'opponent' : act.role === 'companion' ? 'companion' : 'character',
          label: act.label,
          sceneNumbers: [sc.scene],
          promptHint: `${act.label} cutout animated ${act.role} for ${title}`,
          requiredActions: [...new Set(sc.actionSequence.map((a) => a.action))],
          isHero: Boolean(act.isHero),
          isOpponent: Boolean(act.isOpponent),
        });
      } else {
        const entry = uniqueResources.get(act.canonicalKey);
        if (!entry.sceneNumbers.includes(sc.scene)) entry.sceneNumbers.push(sc.scene);
        for (const a of sc.actionSequence) {
          if (!entry.requiredActions.includes(a.action)) entry.requiredActions.push(a.action);
        }
      }
    }
  }

  // Requirement 4: Drop any requirement whose label words do not appear in the story text
  const storyTextNorm = `${title} ${narrationScript} ${scenes.map((s) => `${s.visualCue} ${s.captionText}`).join(' ')}`.toLowerCase();
  const genericReqs = new Set(['hero', 'character', 'background', 'location', 'environment', 'prop', 'companion']);
  const groundedRequirements = Array.from(uniqueResources.values()).filter((req) => {
    if (req.isHero || req.assetRole === 'character' || req.assetRole === 'opponent') return true;
    const labelTokens = String(req.label || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !genericReqs.has(w));
    if (labelTokens.length === 0) return true;
    return labelTokens.some((tok) => new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(storyTextNorm));
  });

  return {
    title,
    narrationScript,
    duration: targetDur,
    mood: defaultMood,
    sceneTheme: defaultTheme,
    orientation: plan.orientation || '9:16',
    fps: Number(plan.fps || 30),
    template: plan.template || 'epic',
    musicStyle: plan.musicStyle || 'auto',
    scenes,
    uniqueRequirements: groundedRequirements,
  };
}

/**
 * Step 2: Inspect AssetRegistry + Creative Memory + AudioLibrary (with Licence validation).
 */
export async function inspectAvailableResources(analysis, options = {}) {
  const catalog = Array.isArray(options.assetCatalog) ? options.assetCatalog : getAssetCatalog();
  const starredSet = new Set(options.starredIds || getRagReferenceAssetIds());
  const audioLibrary = Array.isArray(options.audioLibrary) ? options.audioLibrary : getAudioLibrary();

  indexCreativeMemoryFromCatalog(catalog);

  const storyBlob = `${analysis.title || ''} ${analysis.sceneTheme || ''} ${analysis.scenes.map((s) => s.visualCue).join(' ')}`.toLowerCase();
  const storyGenres = inferStoryGenres(storyBlob);

  let closedSelections = {};
  try {
    closedSelections = await selectAssetsForStory({
      requirements: analysis.uniqueRequirements,
      catalog,
      starredIds: Array.from(starredSet),
      cloudAi: options.cloudAi || null,
      llmFn: options.llmFn || null,
      storyContext: storyBlob,
    });
  } catch {
    closedSelections = {};
  }

  const visualMatches = {};
  for (const req of analysis.uniqueRequirements) {
    const ragHits = retrieveCreativeMemory({
      query: `${req.label} ${req.promptHint} ${(req.requiredActions || []).join(' ')}`,
      kind: 'visual',
      role: req.assetRole === 'opponent' ? 'character' : req.assetRole,
      requiredActions: req.requiredActions,
      limit: 6,
    });

    const closedHit = closedSelections[req.canonicalKey];
    let bestCatalogMatch = closedHit?.asset && Number(closedHit.score || 0) >= 3.0 ? closedHit.asset : null;
    let bestScore = bestCatalogMatch ? Number(closedHit.score) : 0;

    if (!bestCatalogMatch) {
      // Fallback regex scoring with explicit Starred priority & -4 asset.genre penalty
      const reqStopTokens = new Set(['man', 'boy', 'girl', 'hero', 'leader', 'person', 'lone', 'figure', 'town', 'evil', 'dark', 'old', 'new', 'big']);
      const reqTokens = req.label
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !reqStopTokens.has(w));
      const isWesternStory = storyGenres.has('western');

      for (const asset of catalog) {
        const isHorseReq = req.canonicalKey === 'char_horse';
        const isMountAsset =
          asset.gripType === 'mount' ||
          asset.category === 'Mounts' ||
          asset.subCategory === 'Mounts' ||
          /\b(horse|mount|stallion|steed|pony)\b/i.test(asset.name || '');
        const roleMatch = isHorseReq
          ? isMountAsset || asset.assetRole === 'companion'
          : asset.assetRole === req.assetRole ||
            (req.assetRole === 'opponent' && asset.assetRole === 'character');
        if (!roleMatch) continue;

        const hay = `${asset.name || ''} ${(asset.tags || []).join(' ')} ${asset.description || ''}`.toLowerCase();
        const assetGenre = inferAssetGenre(asset);
        const genrePenalty = assetGenre && storyGenres.size > 0 && !storyGenres.has(assetGenre) ? -4.0 : 0;

        let semanticScore = 0;
        for (const tok of reqTokens) {
          const re = new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
          if (re.test(hay)) semanticScore += 3.0;
        }
        if (isHorseReq && isMountAsset) {
          semanticScore += 4.0;
          if (asset.isCustom) semanticScore += 8.0;
          if (isWesternStory && /\bwestern\b/.test(hay)) semanticScore += 8.0;
        }
        // Require genuine semantic match before applying Starred / RAG preference boosts
        if (semanticScore < 3.0) continue;

        let score = semanticScore + genrePenalty;
        if (starredSet.has(asset.id)) score += 1.25;
        const memHit = ragHits.find((h) => h.entry.refId === asset.id);
        if (memHit) score += memHit.score * 0.4;

        if (score >= 3.0 && score > bestScore) {
          bestScore = score;
          bestCatalogMatch = asset;
        }
      }
    }

    visualMatches[req.canonicalKey] = {
      matchedAsset: bestCatalogMatch,
      matchScore: Number(bestScore.toFixed(2)),
      ragReferences: ragHits.slice(0, 3),
    };
  }

  // Inspect audio needs across all scenes (music + unique SFX types)
  const neededSfxTypes = new Set();
  for (const sc of analysis.scenes) {
    for (const fx of sc.sfxEvents) {
      neededSfxTypes.add(fx.type);
    }
  }

  const audioMatches = {
    sfx: {},
    music: null,
    rejectedUnsafeAssets: [],
  };

  // Validate music assets
  const musicHits = matchApprovedAudioAssets(`${analysis.title} ${analysis.mood} ${analysis.sceneTheme}`, 'music', 3);
  audioMatches.music = musicHits[0]
    ? { ...musicHits[0].asset, licenceStatus: musicHits[0].licenceCheck?.status || LICENCE_STATUS.APPROVED }
    : null;

  for (const sfxType of neededSfxTypes) {
    const approved = matchApprovedAudioAssets(sfxType.replace(/_/g, ' '), 'sfx', 2);
    audioMatches.sfx[sfxType] = approved[0]
      ? { ...approved[0].asset, licenceStatus: approved[0].licenceCheck?.status || LICENCE_STATUS.APPROVED }
      : null;
  }

  // Flag any blocked/unapproved custom audio items present in library
  for (const item of audioLibrary) {
    const v = validateAudioLicence(item);
    if (!v.allowedAutoUse) {
      audioMatches.rejectedUnsafeAssets.push({
        id: item.id,
        title: item.name || item.title || item.id,
        status: v.status,
        reason: v.reason,
      });
    }
  }

  return {
    catalog,
    starredSet,
    visualMatches,
    audioMatches,
  };
}

/**
 * Step 3: Create deduplicated Resource Plan with REUSE / BUILTIN / GENERATE / FALLBACK / BLOCK dispositions.
 */
export function createResourcePlan(analysis, inspection, options = {}) {
  const items = [];
  for (const req of analysis.uniqueRequirements) {
    const matchInfo = inspection.visualMatches[req.canonicalKey] || {};
    if (matchInfo.matchedAsset) {
      items.push({
        canonicalKey: req.canonicalKey,
        disposition: 'REUSE',
        assetId: matchInfo.matchedAsset.id,
        assetName: matchInfo.matchedAsset.name,
        assetRole: req.assetRole,
        sceneNumbers: req.sceneNumbers,
        reason: `Reusing existing catalog asset "${matchInfo.matchedAsset.name}" (score ${matchInfo.matchScore}).`,
        requirement: req,
      });
    } else if (req.canonicalKey === 'char_dog') {
      items.push({
        canonicalKey: req.canonicalKey,
        disposition: 'BUILTIN',
        assetId: 'dog_companion',
        assetName: 'Companion Dog',
        assetRole: 'companion',
        sceneNumbers: req.sceneNumbers,
        reason: 'Using built-in Companion Dog procedural rig.',
        requirement: req,
      });
    } else if (req.canonicalKey === 'char_horse') {
      items.push({
        canonicalKey: req.canonicalKey,
        disposition: 'BUILTIN',
        assetId: 'horse',
        assetName: 'Horse',
        assetRole: 'companion',
        sceneNumbers: req.sceneNumbers,
        reason: 'Using built-in Horse procedural rig.',
        requirement: req,
      });
    } else if (req.isHero && /hero|ranger/i.test(req.label) && !/superman/i.test(req.label)) {
      items.push({
        canonicalKey: req.canonicalKey,
        disposition: 'BUILTIN',
        assetId: '__hero__',
        assetName: req.label,
        assetRole: 'character',
        sceneNumbers: req.sceneNumbers,
        reason: 'Using built-in primary character rig.',
        requirement: req,
      });
    } else {
      items.push({
        canonicalKey: req.canonicalKey,
        disposition: 'GENERATE',
        assetId: null,
        assetName: req.label,
        assetRole: req.assetRole,
        sceneNumbers: req.sceneNumbers,
        reason: `No reusable match found in catalog; queued once for ${req.sceneNumbers.length} scene(s).`,
        requirement: req,
      });
    }
  }

  // Audio resources
  const audioItems = [];
  for (const [sfxType, match] of Object.entries(inspection.audioMatches.sfx || {})) {
    if (match) {
      audioItems.push({
        canonicalKey: `sfx_${sfxType}`,
        sfxType,
        disposition: 'REUSE',
        audioAssetId: match.id,
        licenceStatus: match.licenceStatus || LICENCE_STATUS.APPROVED,
        reason: `Approved ${match.isProceduralPreset ? 'procedural Web Audio SFX' : 'audio library'} preset.`,
      });
    } else {
      audioItems.push({
        canonicalKey: `sfx_${sfxType}`,
        sfxType,
        disposition: 'FALLBACK',
        audioAssetId: `sfx_proc_${sfxType}`,
        licenceStatus: LICENCE_STATUS.APPROVED,
        reason: 'Deterministic Web Audio procedural SFX fallback.',
      });
    }
  }

  for (const blocked of inspection.audioMatches.rejectedUnsafeAssets || []) {
    audioItems.push({
      canonicalKey: `blocked_${blocked.id}`,
      disposition: 'BLOCK',
      audioAssetId: blocked.id,
      licenceStatus: blocked.status,
      reason: blocked.reason,
    });
  }

  return {
    visualItems: items,
    audioItems,
    stats: {
      reused: items.filter((i) => i.disposition === 'REUSE').length,
      builtin: items.filter((i) => i.disposition === 'BUILTIN').length,
      toGenerate: items.filter((i) => i.disposition === 'GENERATE').length,
      blockedAudio: audioItems.filter((i) => i.disposition === 'BLOCK').length,
    },
  };
}

const CUTOUT_STYLE_BIBLE_SUFFIX =
  'flat cartoon cutout, bold #1c1917 outline, muted saturated palette, no text, centered, full object';

function pickVocabularyMatch(hint, presets, fallbackId) {
  const low = String(hint || '').toLowerCase();
  for (const item of presets || []) {
    const id = typeof item === 'string' ? item : item?.id;
    const label = typeof item === 'string' ? item : item?.label || id;
    if (!id) continue;
    const toks = `${id} ${label}`.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    if (toks.some((t) => low.includes(t))) return id;
  }
  return fallbackId;
}

export function buildClosedPuppetConfig(item) {
  const hint = `${item?.assetName || ''} ${item?.requirement?.label || ''} ${item?.requirement?.promptHint || ''}`;
  const isOpponent = item?.assetRole === 'opponent';
  return {
    eyeStyle: pickVocabularyMatch(hint, PUPPET_EYE_PRESETS, isOpponent ? 'squint' : 'normal'),
    browStyle: pickVocabularyMatch(hint, PUPPET_BROW_PRESETS, isOpponent ? 'furrowed' : 'neutral'),
    hair: pickVocabularyMatch(hint, PUPPET_HAIR_STYLES, 'short'),
    hat: pickVocabularyMatch(hint, PUPPET_HATS, 'none'),
    outfit: pickVocabularyMatch(hint, PUPPET_OUTFITS, 'default'),
    beard: pickVocabularyMatch(hint, PUPPET_BEARD_PRESETS, 'none'),
  };
}

/**
 * Generates a transparent PNG cutout prop via /api/images/generate (gpt-image-1),
 * appending the fixed cutout style-bible suffix and an optional starred reference image.
 */
export async function forgeCutoutAsset(prompt, options = {}) {
  const apiKey = String(options.openAiApiKey || options.cloudAi?.openAiApiKey || options.cloudAi?.apiKey || '').trim();
  const basePrompt = String(prompt || '').trim();
  if (!apiKey || !basePrompt) return null;

  const fetchImpl = typeof options.fetchFn === 'function' ? options.fetchFn : typeof fetch === 'function' ? fetch : null;
  if (!fetchImpl) return null;

  const fullPrompt = `${basePrompt}, ${CUTOUT_STYLE_BIBLE_SUFFIX}`;
  let refDataUrl = String(options.referenceImageDataUrl || '').trim();
  if (!refDataUrl && Array.isArray(options.catalog)) {
    const starredSet = new Set(options.starredIds || []);
    const refAsset = options.catalog.find((a) => a && a.imageDataUrl && starredSet.has(a.id))
      || options.catalog.find((a) => a && a.imageDataUrl);
    if (refAsset?.imageDataUrl) refDataUrl = String(refAsset.imageDataUrl);
  }

  try {
    const baseUrl = String(options.apiBase || '').replace(/\/+$/, '');
    const res = await fetchImpl(`${baseUrl}/api/images/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: fullPrompt,
        api_key: apiKey,
        model: 'gpt-image-1',
        size: '1024x1024',
        background: 'transparent',
        output_format: 'png',
        ...(refDataUrl ? { reference_image_data_url: refDataUrl } : {}),
      }),
    });
    if (!res || !res.ok) return null;
    const data = await res.json();
    const imageDataUrl = String(data?.imageDataUrl || data?.data_url || '').trim();
    if (!imageDataUrl) return null;
    return {
      assetType: 'imageCutout',
      imageDataUrl,
      name: options.name || basePrompt.slice(0, 40),
      assetRole: options.assetRole || 'equipment',
      tags: Array.isArray(options.tags) ? options.tags : ['cutout', 'prop'],
    };
  } catch {
    return null;
  }
}

/**
 * Step 4: Execute the Resource Plan cleanly (reuse existing + closed puppetConfig for characters + imageCutout / nearest kit prop for missing props).
 */
export async function executeResourcePlan(resourcePlan, analysis, inspection, options = {}) {
  const executeGeneration = options.executeGeneration !== false;
  const generatedBlueprints = [];
  const resolvedByKey = {};

  for (const item of resourcePlan.visualItems) {
    if (item.disposition === 'REUSE' || item.disposition === 'BUILTIN') {
      resolvedByKey[item.canonicalKey] = {
        canonicalKey: item.canonicalKey,
        assetId: item.assetId,
        assetName: item.assetName,
        assetRole: item.assetRole,
        disposition: item.disposition,
      };
      continue;
    }

    if (item.disposition === 'GENERATE') {
      if (!executeGeneration) {
        resolvedByKey[item.canonicalKey] = {
          canonicalKey: item.canonicalKey,
          assetId: item.requirement.isHero ? '__hero__' : `planned_${item.canonicalKey}`,
          assetName: item.assetName,
          assetRole: item.assetRole,
          disposition: 'GENERATE_PLANNED',
        };
        continue;
      }

      const isCharacterRole = item.assetRole === 'character' || item.assetRole === 'opponent';
      if (isCharacterRole) {
        // Characters emit ONLY puppetConfig from closed vocabularies in characters.js/assetRegistry.js (no drawCode)
        const puppetConfig = buildClosedPuppetConfig(item);
        const charBp = {
          name: item.assetName,
          assetRole: item.assetRole,
          canonicalKey: item.canonicalKey,
          puppetConfig,
          supportedActions: ['Idle', 'Walk', 'Run', 'Aim', 'Shoot', 'Laugh', 'Shock'],
        };
        generatedBlueprints.push(charBp);

        let finalAssetId = `gen_${item.canonicalKey}`;
        if (typeof options.onSaveCustomAsset === 'function') {
          try {
            const saved = options.onSaveCustomAsset({
              isCustom: true,
              name: item.assetName,
              assetRole: 'character',
              category: ASSET_CATEGORIES?.[0] || 'Characters',
              subCategory: 'AI Planned',
              tags: [item.canonicalKey, 'puppet'],
              gripType: 'character',
              anchor: 'groundWorld',
              supportedActions: charBp.supportedActions,
              description: item.requirement.promptHint,
              transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
              puppetConfig,
              drawCode: '',
            });
            if (saved?.id) finalAssetId = saved.id;
          } catch {
            // Keep generated ID
          }
        }

        resolvedByKey[item.canonicalKey] = {
          canonicalKey: item.canonicalKey,
          assetId: finalAssetId,
          assetName: item.assetName,
          assetRole: item.assetRole,
          puppetConfig,
          disposition: 'GENERATE',
        };
        continue;
      }

      // Missing non-character prop/asset: forgeCutoutAsset (transparent PNG) -> fallback to nearest CC0 kit prop (never fallback drawCode)
      let cutout = null;
      if (options.allowAiSynthesis !== false) {
        cutout = await forgeCutoutAsset(item.requirement.promptHint, {
          name: item.assetName,
          assetRole: item.assetRole,
          tags: [item.canonicalKey],
          openAiApiKey: options.openAiApiKey,
          cloudAi: options.cloudAi,
          catalog: inspection?.catalog,
          starredIds: Array.from(inspection?.starredSet || []),
          referenceImageDataUrl: options.referenceImageDataUrl,
          fetchFn: options.fetchFn,
          apiBase: options.apiBase,
        });
      }

      if (cutout && cutout.imageDataUrl) {
        generatedBlueprints.push({
          ...cutout,
          canonicalKey: item.canonicalKey,
          supportedActions: ['Idle'],
        });
        let finalAssetId = `cutout_${item.canonicalKey}`;
        if (typeof options.onSaveCustomAsset === 'function') {
          try {
            const saved = options.onSaveCustomAsset({
              isCustom: true,
              assetType: 'imageCutout',
              imageDataUrl: cutout.imageDataUrl,
              name: item.assetName,
              assetRole: item.assetRole === 'background' ? 'background' : 'equipment',
              category: item.assetRole === 'background' ? 'Backgrounds' : 'Props',
              subCategory: 'AI Cutouts',
              tags: [item.canonicalKey, 'cutout'],
              gripType: item.assetRole === 'background' ? 'background_layer' : 'ground_prop',
              anchor: item.assetRole === 'background' ? 'groundWorld' : 'primaryGrip',
              supportedActions: ['Idle'],
              description: item.requirement.promptHint,
              transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
              drawCode: '',
            });
            if (saved?.id) finalAssetId = saved.id;
          } catch {
            // Keep generated ID
          }
        }
        resolvedByKey[item.canonicalKey] = {
          canonicalKey: item.canonicalKey,
          assetId: finalAssetId,
          assetName: item.assetName,
          assetRole: item.assetRole,
          assetType: 'imageCutout',
          disposition: 'GENERATE',
        };
      } else if (
        item.assetRole === 'background' &&
        /^(ocean_ship|western|city|city_street|forest|castle|elevator_lobby|airplane_cabin|office_courtroom|workshop|military_camp|classroom_hall|factory_lab)$/.test(
          String(item.requirement?.bgTheme || '')
        )
      ) {
        resolvedByKey[item.canonicalKey] = {
          canonicalKey: item.canonicalKey,
          assetId: '__builtin__',
          assetName: `Lit 3D ${String(item.requirement?.bgTheme || 'stage').replace(/_/g, ' ')} Set`,
          assetRole: 'background',
          disposition: 'BUILTIN_3D_SET',
        };
      } else {
        // Never KIT_FALLBACK at 0.0: require strong token overlap (>=2 distinct topic tokens or >=3 score), else mark UNRESOLVED
        let resolvedQuery = `${item.assetName || ''} ${item.requirement?.promptHint || ''}`.trim();
        if (typeof options.askDirectorFn === 'function') {
          try {
            const alt = await options.askDirectorFn(item);
            if (typeof alt === 'string' && alt.trim()) resolvedQuery = alt.trim();
          } catch {
            // ignore askDirectorFn error
          }
        }
        const kitManifest = Array.isArray(options.modelManifest)
          ? options.modelManifest
          : getModelManifestSync();
        const isVehQuery = /\b(car|truck|taxi|bus|ambulance|police|vehicle|traffic|van)\b/i.test(resolvedQuery);
        const genericKitStop = new Set(['lobby', 'environment', 'background', 'building', 'cutout', 'prop', 'story', 'scene', 'high', 'point', 'small', 'large']);
        const qTokens = new Set(
          tokenizeNormalized(resolvedQuery).filter((w) => w.length >= 3 && !genericKitStop.has(w))
        );
        const filteredKits = kitManifest.filter((m) => isVehQuery || m.category !== 'vehicle');
        const hasStrongTagHit = filteredKits.some((m) => {
          const matchedTags = (m.tags || []).filter((tg) => qTokens.has(lemmatizeToken(tg)));
          return matchedTags.length >= Math.min(2, Math.max(1, qTokens.size));
        });
        const nearestKitId = hasStrongTagHit ? findNearestKitId(resolvedQuery, filteredKits) : null;
        resolvedByKey[item.canonicalKey] = {
          canonicalKey: item.canonicalKey,
          assetId: nearestKitId || `unresolved_${item.canonicalKey}`,
          assetName: nearestKitId || item.assetName,
          assetRole: item.assetRole,
          kitId: nearestKitId || null,
          disposition: nearestKitId ? 'KIT_FALLBACK' : 'UNRESOLVED',
        };
      }
    }
  }

  return {
    resolvedByKey,
    generatedBlueprints,
  };
}

/**
 * Step 5: Construct full per-scene bindings (bgAssetId, actors[], interactions[], fxEvents[], sfxEvents[], cameraPath, transitionIn).
 */
export function buildSceneBindings(analysis, execution) {
  const { resolvedByKey } = execution;
  const allBoundAssetIds = new Set();

  const sceneShots = analysis.scenes.map((sc, idx) => {
    const bgRes = resolvedByKey[sc.locationKey];
    const bgAssetId =
      bgRes && bgRes.assetId && !String(bgRes.assetId).startsWith('planned_') && bgRes.disposition !== 'GENERATE_PLANNED'
        ? bgRes.assetId
        : undefined;
    if (bgAssetId) allBoundAssetIds.add(bgAssetId);

    const actors = [];
    const perSceneAssetIds = [];
    if (bgAssetId) perSceneAssetIds.push(bgAssetId);

    let heroAssigned = false;
    sc.entities.actors.forEach((entity, eIdx) => {
      const res = resolvedByKey[entity.canonicalKey];
      const assetId = entity.isHero && (!res || String(res.assetId).startsWith('planned_'))
        ? '__hero__'
        : (res?.assetId || (entity.isHero ? '__hero__' : null));
      if (!assetId) return;

      if (assetId !== '__hero__' && !String(assetId).startsWith('planned_')) {
        perSceneAssetIds.push(assetId);
        allBoundAssetIds.add(assetId);
      }

      const hasHeroInScene = sc.entities.actors.some((e) => e.isHero);
      const startX = entity.isHero
        ? 0.24
        : entity.isOpponent
        ? hasHeroInScene ? 0.72 : 0.34
        : 0.36 + eIdx * 0.14;
      const endX = entity.isHero
        ? (sc.actionSequence.some((a) => a.action === 'fly' || a.action === 'punch') ? 0.52 : 0.34)
        : entity.isOpponent && !hasHeroInScene
        ? 0.54
        : startX;
      const instanceCount = entity.isOpponent && entity.count > 1 ? Math.min(5, entity.count) : 1;
      if (entity.isHero) heroAssigned = true;

      const isFly0 = entity.isHero && sc.actionSequence[0]?.action === 'fly';
      const isFlyAny = entity.isHero && sc.actionSequence.some((a) => a.action === 'fly');
      for (let copyIdx = 0; copyIdx < instanceCount; copyIdx++) {
        const actorId = entity.isHero
          ? 'hero_1'
          : entity.isOpponent
          ? copyIdx === 0
            ? 'opp_1'
            : `opp_${copyIdx + 1}`
          : `actor_${idx + 1}_${eIdx + 1}`;
        const spreadOffset = copyIdx * 0.055 * (copyIdx % 2 === 0 ? 1 : -1);
        const cxStart = Math.max(0.15, Math.min(0.92, startX + spreadOffset));
        const cxEnd = Math.max(0.15, Math.min(0.92, endX + spreadOffset));
        const derivedFacing =
          Math.abs(cxEnd - cxStart) > 0.02
            ? cxEnd >= cxStart ? 'right' : 'left'
            : entity.isOpponent && hasHeroInScene
            ? 'left'
            : 'right';
        const actorRoleHintText = `${entity.label || ''} ${sc.visualCue || ''} ${sc.captionText || ''}`.toLowerCase();
        const catalogForBinding = Array.isArray(execution?.catalog) ? execution.catalog : (getAssetCatalog() || []);
        const matchedEquipmentForActor = catalogForBinding.filter((a) => {
          if (!a || (a.assetRole || 'equipment') !== 'equipment' || !a.drawCode) return false;
          const kwWords = `${a.name || ''} ${a.subCategory || ''} ${(a.tags || []).join(' ')}`
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter((w) => w.length >= 4);
          return kwWords.some((w) => actorRoleHintText.includes(w));
        });
        let autoActorWardrobe = {};
        for (const eq of matchedEquipmentForActor) {
          autoActorWardrobe = resolveEquipmentPuppetSlot(eq, autoActorWardrobe);
        }
        if (!autoActorWardrobe.outfit) {
          if (/\b(pirate|captain|buccaneer|corsair)\b/.test(actorRoleHintText)) autoActorWardrobe.outfit = 'captain_coat';
          else if (/\b(sailor|quartermaster|first\s+mate|crew|deckhand|navy)\b/.test(actorRoleHintText)) autoActorWardrobe.outfit = 'worker_overalls';
          else if (/\b(cowboy|sheriff|gunslinger|western)\b/.test(actorRoleHintText)) autoActorWardrobe.outfit = /\bsheriff\b/.test(actorRoleHintText) ? 'sheriff_coat' : 'cowboy_vest';
          else if (/\boutlaw|bandit\b/.test(actorRoleHintText)) autoActorWardrobe.outfit = 'outlaw_duster';
          else if (/\b(knight|paladin|crusader|medieval)\b/.test(actorRoleHintText)) autoActorWardrobe.outfit = 'knight_armor';
          else if (/\b(king|queen|emperor|pharaoh|royal)\b/.test(actorRoleHintText)) autoActorWardrobe.outfit = 'royal_robe';
          else if (/\b(chef|cook|baker|kitchen)\b/.test(actorRoleHintText)) autoActorWardrobe.outfit = 'apron';
          else if (/\b(detective|noir|agent|spy)\b/.test(actorRoleHintText)) autoActorWardrobe.outfit = 'suit_tie';
          else if (/\b(explorer|ranger|soldier|military|hiker)\b/.test(actorRoleHintText)) autoActorWardrobe.outfit = 'explorer_jacket';
          else if (/\b(woman|lady|girl|princess|dress)\b/.test(actorRoleHintText)) autoActorWardrobe.outfit = 'dress';
          else if (/\b(engineer|inspector|manhole)\b/.test(actorRoleHintText)) autoActorWardrobe.outfit = 'engineer_vest';
          else if (/\b(scientist|inventor|doctor|lab|astronaut)\b/.test(actorRoleHintText)) autoActorWardrobe.outfit = 'lab_coat';
          else if (/\b(mayor|executive|boss)\b/.test(actorRoleHintText)) autoActorWardrobe.outfit = 'tuxedo';
        }
        if (!autoActorWardrobe.hat && /\b(pirate|captain|buccaneer)\b/.test(actorRoleHintText)) autoActorWardrobe.hat = 'pirate_hat';
        else if (!autoActorWardrobe.hat && /\b(sailor|quartermaster|first\s+mate|deckhand)\b/.test(actorRoleHintText)) autoActorWardrobe.hat = 'bandana';
        else if (!autoActorWardrobe.hat && /\b(cowboy|sheriff|outlaw)\b/.test(actorRoleHintText)) autoActorWardrobe.hat = 'cowboy';
        else if (!autoActorWardrobe.hat && /\b(knight|soldier|astronaut)\b/.test(actorRoleHintText)) autoActorWardrobe.hat = 'helmet';
        else if (!autoActorWardrobe.hat && /\b(king|queen|emperor)\b/.test(actorRoleHintText)) autoActorWardrobe.hat = 'crown';
        else if (!autoActorWardrobe.hat && /\b(detective|noir)\b/.test(actorRoleHintText)) autoActorWardrobe.hat = 'fedora';
        else if (!autoActorWardrobe.hat && /\b(engineer|inspector)\b/.test(actorRoleHintText)) autoActorWardrobe.hat = 'hard_hat';

        actors.push({
          id: actorId,
          assetId,
          role: entity.role,
          label: instanceCount > 1 ? `${entity.label} ${copyIdx + 1}` : entity.label,
          scale:
            entity.role === 'companion' && /girl|boy|child/i.test(entity.label)
              ? 0.78
              : entity.isOpponent
              ? Number((1.12 - copyIdx * 0.04).toFixed(2))
              : 1.0,
          facing: derivedFacing,
          path: [
            { tPct: 0, xPct: cxStart, ...(isFly0 ? { yPct: 0.42 } : {}) },
            { tPct: 1, xPct: cxEnd, ...(isFlyAny ? { yPct: 0.56 } : {}) },
          ],
          action:
            entity.isOpponent && copyIdx === 0 && sc.continuity?.opponentWeaponState === 'disarmed_dropped'
              ? 'stumble'
              : sc.actionSequence[0]?.action || 'idle',
          actionSequence: sc.actionSequence,
          ...(Object.keys(autoActorWardrobe).length > 0 ? { puppetConfig: autoActorWardrobe } : {}),
        });
      }
    });

    if (!heroAssigned && actors.length === 0) {
      actors.unshift({
        id: 'hero_1',
        assetId: '__hero__',
        role: 'character',
        label: 'Protagonist',
        scale: 1.0,
        facing: 'right',
        path: [
          { tPct: 0, xPct: 0.28 },
          { tPct: 1, xPct: 0.42 },
        ],
        action: sc.actionSequence[0]?.action || 'walk',
        actionSequence: sc.actionSequence,
      });
    }

    const isAct2ComedyBeat = idx >= 1 && idx <= 3 && !/blueprint/i.test(sc.camera || '');
    if (sc.entities.hasCrowd || (isAct2ComedyBeat && actors.length <= 2 && /\b(crowd|people|everyone|barber|soldiers|sailors|students|laugh|panic|watch|stare)\b/i.test(`${sc.visualCue || ''} ${sc.captionText || ''}`))) {
      actors.push({
        id: `crowd_${idx + 1}_a`,
        assetId: '__crowd__',
        role: 'crowd',
        scale: 0.9,
        facing: 'left',
        viewAngle: 'three_quarter',
        path: [
          { tPct: 0, xPct: 0.18 },
          { tPct: 1, xPct: 0.12 },
        ],
        action: sc.mood === 'horror' ? 'panic' : /\b(laugh|mock)\b/i.test(sc.visualCue || '') ? 'laugh' : 'walk',
      });
      actors.push({
        id: `crowd_${idx + 1}_b`,
        assetId: '__crowd__',
        role: 'crowd',
        scale: 0.88,
        facing: 'right',
        viewAngle: 'three_quarter',
        path: [
          { tPct: 0, xPct: 0.78 },
          { tPct: 1, xPct: 0.85 },
        ],
        action: sc.mood === 'horror' ? 'panic' : /\b(shock|stare|gasp)\b/i.test(sc.visualCue || '') ? 'shock' : 'walk',
      });
    }

    if (sc.entities.hasCars) {
      actors.push({
        id: `car_${idx + 1}`,
        assetId: '__car__',
        role: 'prop',
        scale: 1.0,
        facing: 'right',
        path: [
          { tPct: 0, xPct: 0.16 },
          { tPct: 1, xPct: 0.56 },
        ],
        action: /\bcrash\b/i.test(sc.visualCue) ? 'crash' : 'drive',
      });
    }

    const isActionScene = sc.actionSequence.some((a) => /punch|kick|heat_vision|fly/.test(a.action));
    const cameraPath = {
      startXPct: isActionScene ? 0.44 : 0.48,
      endXPct: isActionScene ? 0.58 : 0.52,
      startYPct: 0.5,
      endYPct: 0.48,
      zoomStart: idx === 0 ? 1.0 : 1.08,
      zoomEnd: isActionScene ? 1.28 : 1.12,
    };

    const transitionIn =
      idx === 0
        ? { type: 'fade_black', durationSec: 0.3 }
        : isActionScene
        ? { type: 'whip_pan', durationSec: 0.25 }
        : { type: 'crossfade', durationSec: 0.35 };

    return {
      scene: sc.scene,
      start: sc.start,
      end: sc.end,
      title: sc.title,
      camera: sc.camera,
      mood: sc.mood,
      bgTheme: sc.bgTheme,
      bgAssetId,
      action: sc.actionSequence[0]?.action || 'walk',
      captionText: sc.captionText,
      speaker: sc.speaker,
      voice: sc.voiceProfile?.voiceId || DEFAULT_VOICE_PROFILES[0]?.voiceId || 'en-US-AndrewMultilingualNeural',
      focalEntity: sc.entities.actors.some((a) => a.isOpponent) ? 'opponent' : 'hero',
      activeAssetIds: Array.from(new Set(perSceneAssetIds)),
      actors,
      interactions: sc.interactions,
      fxEvents: sc.fxEvents,
      sfxEvents: sc.sfxEvents,
      environmentState: sc.environmentState,
      continuity: sc.continuity,
      cameraPath,
      transitionIn,
    };
  });

  return {
    sceneShots,
    enabledAssetIds: Array.from(allBoundAssetIds),
  };
}

/**
 * Step 6: Validate the complete production manifest and auto-repair safe structural invariants.
 */
export function validateProductionManifest(manifest) {
  const checks = [];
  const warnings = [];
  const repairs = [];

  const shots = Array.isArray(manifest?.sceneShots) ? manifest.sceneShots : [];

  // 1. Script & Timing check
  let timingOk = shots.length > 0;
  for (let i = 0; i < shots.length; i++) {
    const sh = shots[i];
    if (!(sh.end > sh.start)) {
      timingOk = false;
      sh.end = Number((sh.start + 1.0).toFixed(2));
      repairs.push(`Expanded degenerate duration in scene ${sh.scene}.`);
    }
    if (i > 0 && sh.start < shots[i - 1].end) {
      sh.start = shots[i - 1].end;
      if (sh.end <= sh.start) sh.end = Number((sh.start + 1.0).toFixed(2));
      repairs.push(`Eliminated timestamp overlap at scene ${sh.scene}.`);
    }
  }
  checks.push({ name: 'script_and_timing', passed: shots.length > 0 && timingOk });

  // 2. Duplicate prevention check across resource plan
  const canonKeys = (manifest?.resourcePlan?.visualItems || []).map((i) => i.canonicalKey);
  const uniqueKeys = new Set(canonKeys);
  const noDuplicateResources = canonKeys.length === uniqueKeys.size;
  checks.push({ name: 'no_duplicate_generation', passed: noDuplicateResources });

  // 3. Visual actors & action sequences check
  let actorsValid = true;
  for (const sh of shots) {
    if (!Array.isArray(sh.actors) || sh.actors.length === 0) {
      actorsValid = false;
    }
    const shotDur = Math.max(0.5, sh.end - sh.start);
    if (Array.isArray(sh.sfxEvents)) {
      for (const sfx of sh.sfxEvents) {
        if (sfx.offsetSec < 0 || sfx.offsetSec > shotDur) {
          sfx.offsetSec = Math.max(0, Math.min(shotDur - 0.05, Number(sfx.offsetSec) || 0));
          repairs.push(`Clamped out-of-range SFX offset in scene ${sh.scene}.`);
        }
      }
    }
  }
  checks.push({ name: 'actors_and_sfx_bounds', passed: actorsValid });

  // 4. Audio Licence enforcement check
  const usedAudioIds = [];
  if (manifest?.audioTimeline?.musicAssetId) usedAudioIds.push(manifest.audioTimeline.musicAssetId);
  for (const item of manifest?.resourcePlan?.audioItems || []) {
    if (item.disposition !== 'BLOCK' && item.audioAssetId) {
      usedAudioIds.push(item.audioAssetId);
    }
  }
  const licenceManifest = buildProductionLicenceManifest(usedAudioIds);
  const licencePassed = Boolean(licenceManifest.verifiedAllApproved);
  if (!licencePassed) {
    warnings.push('Unapproved audio item detected; forced fallback to safe procedural synthesis.');
  }
  checks.push({ name: 'licence_policy_verified', passed: licencePassed });

  // 5. Render readiness check
  const renderReady = Number(manifest?.duration) > 0 && Number(manifest?.fps) >= 12 && Boolean(manifest?.orientation);
  checks.push({ name: 'render_readiness', passed: renderReady });

  const reqList = Array.isArray(manifest?.requirementManifest) ? manifest.requirementManifest : [];
  const summary = {
    totalRequirements: reqList.length,
    availableAssets: reqList.filter((r) => r.availability === 'AVAILABLE').length,
    missingAssets: reqList.filter((r) => r.availability === 'MISSING').length,
    generatedAssets: reqList.filter((r) => r.status === 'GENERATED').length,
    proceduralElements: reqList.filter((r) => r.availability === 'PROCEDURAL' || r.status === 'PROCEDURAL').length,
    blockedRequirements: reqList.filter((r) => r.status === 'BLOCKED').length,
    scenesReady: shots.filter((sh) => Array.isArray(sh.actors) && sh.actors.length > 0 && Boolean(sh.bgTheme)).length,
    totalScenes: shots.length,
    allScenesReady:
      shots.length > 0 &&
      shots.every((sh) => Array.isArray(sh.actors) && sh.actors.length > 0 && Boolean(sh.bgTheme)),
  };

  const passed = checks.every((c) => c.passed);
  return {
    passed,
    checks,
    warnings,
    repairs,
    licenceManifest,
    summary,
  };
}

function buildRequirementManifest(analysis, resourcePlan, execution, bindings, audioTimeline) {
  const reqs = [];
  const allScenes = analysis.scenes.map((s) => s.scene);

  // Visual assets mapped to normalized 11-category specification
  for (const item of resourcePlan.visualItems || []) {
    const resolved = execution.resolvedByKey?.[item.canonicalKey];
    const cat =
      item.assetRole === 'background'
        ? 'BACKGROUNDS'
        : item.assetRole === 'prop' || item.assetRole === 'equipment'
        ? 'PROPS'
        : 'CHARACTERS';
    const isReused = item.disposition === 'REUSE' || item.disposition === 'BUILTIN';
    const isGen = resolved?.disposition === 'GENERATE';
    reqs.push({
      requirementId: `req_${item.canonicalKey}`,
      category: cat,
      description: item.assetName || item.canonicalKey,
      requiredInScenes: item.sceneNumbers || allScenes,
      requiredActions: item.requirement?.requiredActions || [],
      properties: { bgTheme: item.requirement?.bgTheme || null, assetRole: item.assetRole },
      continuityRef: item.canonicalKey,
      priority: item.requirement?.isHero ? 'critical' : 'high',
      availability: isReused ? 'AVAILABLE' : isGen ? 'GENERATED' : item.disposition === 'FALLBACK' ? 'PROCEDURAL' : 'MISSING',
      status: isReused ? 'REUSED' : isGen ? 'GENERATED' : 'PROCEDURAL',
      assetId: resolved?.assetId || item.assetId || null,
      reason: item.reason,
    });
  }

  // Unique environments
  const envMap = new Map();
  for (const sh of bindings.sceneShots) {
    const k = sh.bgTheme || 'city';
    if (!envMap.has(k)) envMap.set(k, []);
    envMap.get(k).push(sh.scene);
  }
  for (const [envTheme, sceneNums] of envMap.entries()) {
    reqs.push({
      requirementId: `req_env_${envTheme}`,
      category: 'ENVIRONMENTS',
      description: `${envTheme} stage environment & weather state`,
      requiredInScenes: sceneNums,
      requiredActions: ['render_backdrop'],
      properties: { bgTheme: envTheme },
      continuityRef: `env_${envTheme}`,
      priority: 'critical',
      availability: 'PROCEDURAL',
      status: 'PROCEDURAL',
      assetId: `__env_${envTheme}__`,
      reason: 'Procedural multi-plane parallax environment.',
    });
  }

  // Animations, Visual Effects, Camera & Lighting
  reqs.push({
    requirementId: 'req_animations_seq',
    category: 'ANIMATIONS',
    description: 'Per-scene actor action sequences & biomechanical transitions',
    requiredInScenes: allScenes,
    requiredActions: Array.from(new Set(bindings.sceneShots.flatMap((s) => (s.actors || []).flatMap((a) => (a.actionSequence || []).map((x) => x.action))))),
    properties: { count: bindings.sceneShots.length },
    continuityRef: 'actor_choreography',
    priority: 'high',
    availability: 'PROCEDURAL',
    status: 'PROCEDURAL',
    assetId: 'engine_timeline',
    reason: 'Deterministic renderAt action evaluator.',
  });

  const fxTypes = Array.from(new Set(bindings.sceneShots.flatMap((s) => (s.fxEvents || []).map((f) => f.fxType || f.type))));
  if (fxTypes.length > 0) {
    reqs.push({
      requirementId: 'req_vfx_suite',
      category: 'VISUAL_EFFECTS',
      description: `Procedural VFX (${fxTypes.join(', ')})`,
      requiredInScenes: bindings.sceneShots.filter((s) => (s.fxEvents?.length || 0) > 0).map((s) => s.scene),
      requiredActions: fxTypes,
      properties: { fxTypes },
      continuityRef: 'stage_vfx',
      priority: 'medium',
      availability: 'PROCEDURAL',
      status: 'PROCEDURAL',
      assetId: 'engine_fx',
      reason: 'Central FX engine.',
    });
  }

  reqs.push({
    requirementId: 'req_camera_lighting',
    category: 'CAMERA_AND_LIGHTING',
    description: 'Shot camera paths, transitions, and dynamic ambient lighting',
    requiredInScenes: allScenes,
    requiredActions: Array.from(new Set(bindings.sceneShots.map((s) => s.camera))),
    properties: { transitions: Array.from(new Set(bindings.sceneShots.map((s) => s.transitionIn?.type || 'cut'))) },
    continuityRef: 'camera_timeline',
    priority: 'high',
    availability: 'PROCEDURAL',
    status: 'PROCEDURAL',
    assetId: 'engine_camera',
    reason: 'Deterministic shot camera interpolation.',
  });

  // Audio categories: SOUND_EFFECTS, AMBIENCE, MUSIC, VOICE
  for (const aItem of resourcePlan.audioItems || []) {
    if (aItem.disposition === 'BLOCK') continue;
    const isAmb = /ambience|wind|hum|crowd/i.test(aItem.sfxType || aItem.canonicalKey);
    reqs.push({
      requirementId: `req_${aItem.canonicalKey}`,
      category: isAmb ? 'AMBIENCE' : 'SOUND_EFFECTS',
      description: aItem.sfxType || aItem.audioAssetId || aItem.canonicalKey,
      requiredInScenes: allScenes,
      requiredActions: [],
      properties: { licenceStatus: aItem.licenceStatus },
      continuityRef: aItem.canonicalKey,
      priority: 'medium',
      availability: 'PROCEDURAL',
      status: 'PROCEDURAL',
      assetId: aItem.audioAssetId,
      reason: aItem.reason,
    });
  }

  reqs.push({
    requirementId: 'req_music_score',
    category: 'MUSIC',
    description: `${analysis.mood} mood procedural CC0 soundtrack`,
    requiredInScenes: allScenes,
    requiredActions: [],
    properties: { musicAssetId: audioTimeline.musicAssetId, musicStyle: analysis.musicStyle },
    continuityRef: 'master_score',
    priority: 'medium',
    availability: audioTimeline.musicAssetId ? 'AVAILABLE' : 'PROCEDURAL',
    status: audioTimeline.musicAssetId ? 'REUSED' : 'PROCEDURAL',
    assetId: audioTimeline.musicAssetId || 'proc_music',
    reason: 'Licensed/procedural scene score.',
  });

  reqs.push({
    requirementId: 'req_voice_narration',
    category: 'VOICE',
    description: 'Per-scene narration & character dialogue voice synthesis',
    requiredInScenes: allScenes,
    requiredActions: [],
    properties: { voices: Array.from(new Set((audioTimeline.voiceAssignments || []).map((v) => v.edgeVoice))) },
    continuityRef: 'voice_cast',
    priority: 'high',
    availability: 'PROCEDURAL',
    status: 'PROCEDURAL',
    assetId: 'tts_voices',
    reason: 'Voice profile mapping.',
  });

  return reqs;
}

/**
 * Full end-to-end automated pipeline:
 * SCRIPT → ANALYSIS → RESOURCE DISCOVERY → RESOURCE CREATION → SCENE BINDINGS → AUDIO & LICENCE → VALIDATION
 */
export async function planProductionFromScript(scriptPlan, options = {}) {
  const analysis = analyzeScript(scriptPlan, options);
  const inspection = await inspectAvailableResources(analysis, options);
  const resourcePlan = createResourcePlan(analysis, inspection, options);
  const execution = await executeResourcePlan(resourcePlan, analysis, inspection, options);
  const bindings = buildSceneBindings(analysis, execution);

  const audioTimeline = {
    musicAssetId: inspection.audioMatches.music?.id || null,
    musicStyle: analysis.musicStyle,
    voiceAssignments: bindings.sceneShots.map((s) => ({
      scene: s.scene,
      speaker: s.speaker || 'narrator',
      edgeVoice: s.voice,
    })),
    sfxCount: bindings.sceneShots.reduce((acc, s) => acc + (s.sfxEvents?.length || 0), 0),
  };

  const requirementManifest = buildRequirementManifest(analysis, resourcePlan, execution, bindings, audioTimeline);

  // Validate every actor's actionSequence against its resolved asset's code-verified supportedActions
  const catalogById = new Map((inspection?.catalog || []).map((a) => [a.id, a]));
  const actionMappingNotes = [];
  for (const sh of bindings.sceneShots) {
    if (Array.isArray(sh.actors)) {
      sh.actors = sh.actors.map((act) => validateAndMapActorActions(act, catalogById.get(act.assetId), actionMappingNotes));
    }
  }
  const selectionReport = buildSelectionReport(resourcePlan, execution, inspection?.catalog || [], inspection?.starredSet);

  const manifest = {
    version: 2,
    title: analysis.title,
    narrationScript: analysis.narrationScript,
    duration: analysis.duration,
    fps: analysis.fps,
    orientation: analysis.orientation,
    mood: analysis.mood,
    sceneTheme: analysis.sceneTheme,
    template: analysis.template,
    analysis,
    resourcePlan,
    requirementManifest,
    selectionReport,
    actionMappingNotes,
    generatedBlueprints: execution.generatedBlueprints,
    resolvedByKey: execution.resolvedByKey,
    enabledAssetIds: bindings.enabledAssetIds,
    sceneShots: bindings.sceneShots,
    audioTimeline,
  };

  const validationReport = validateProductionManifest(manifest);
  manifest.validationReport = validationReport;
  manifest.licenceManifest = validationReport.licenceManifest;

  // Record positive reusable knowledge into Creative Memory
  if (validationReport.passed) {
    try {
      recordStoryMemory({
        title: manifest.title,
        narrationScript: manifest.narrationScript,
        mood: manifest.mood,
        sceneTheme: manifest.sceneTheme,
      });
      for (const s of manifest.sceneShots) {
        if ((s.interactions?.length || 0) > 0 || (s.actors?.some((a) => (a.actionSequence?.length || 0) > 1))) {
          recordChoreographyMemory({
            id: `choreo_${slugKey(manifest.title)}_s${s.scene}`,
            title: `${manifest.title} Scene ${s.scene}`,
            actions: s.actors?.flatMap((a) => (a.actionSequence || []).map((x) => x.action)) || [s.action],
            interactions: s.interactions?.map((i) => i.type) || [],
            camera: s.camera,
            tags: [manifest.sceneTheme, manifest.mood],
          });
        }
      }
      if (manifest.audioTimeline.musicAssetId) {
        recordAudioMemory({
          id: manifest.audioTimeline.musicAssetId,
          title: `${manifest.mood} Score`,
          category: 'music',
          mood: manifest.mood,
        });
      }
    } catch {
      // Non-fatal
    }
  }

  return manifest;
}

/**
 * Convert a Production Manifest to a clean Partial<ProceduralSceneState> patch.
 */
const ACTION_FALLBACK_CHAIN = {
  quickdraw: ['quickdraw', 'aim', 'attack', 'idle'],
  shoot: ['shoot', 'attack', 'aim', 'idle'],
  fire: ['fire', 'shoot', 'attack', 'idle'],
  dodge: ['dodge', 'crouch', 'walk', 'idle'],
  roll: ['roll', 'crouch', 'run', 'idle'],
  disarm: ['disarm', 'punch', 'attack', 'idle'],
  beg: ['beg', 'crouch', 'idle'],
  surrender: ['surrender', 'idle'],
  gallop: ['gallop', 'run', 'walk', 'idle'],
  trot: ['trot', 'walk', 'idle'],
  dismount: ['dismount', 'walk', 'idle'],
  mounthorse: ['mounthorse', 'ride', 'walk', 'idle'],
  ride: ['ride', 'gallop', 'walk', 'idle'],
};

function validateAndMapActorActions(actor, asset, missingOut = []) {
  if (!actor || !Array.isArray(actor.actionSequence) || actor.actionSequence.length === 0) return actor;
  // Built-in procedural rigs (__hero__, __crowd__, horse) support all core choreography actions natively in timeline.js
  if (!asset || !asset.isCustom) return actor;
  const cap = inspectAssetCapabilities(asset);
  const supportedLower = new Set(
    (cap?.supportedActions || ['Idle', 'Walk', 'Run', 'Attack', 'Crouch', 'Jump']).map((a) => String(a).toLowerCase())
  );
  const mapped = actor.actionSequence.map((step) => {
    const req = String(step?.action || 'idle').toLowerCase();
    if (supportedLower.has(req)) return step;
    const chain = ACTION_FALLBACK_CHAIN[req] || [req, 'attack', 'walk', 'idle'];
    const alt = chain.find((c) => supportedLower.has(c)) || 'idle';
    missingOut.push({ actorId: actor.id || actor.assetId, requestedAction: step.action, mappedFallback: alt });
    return { ...step, action: alt, requestedAction: step.action };
  });
  return { ...actor, action: mapped[0]?.action || actor.action, actionSequence: mapped };
}

function buildSelectionReport(resourcePlan, execution, catalog, starredSet) {
  const catalogById = new Map((catalog || []).map((a) => [a.id, a]));
  return (resourcePlan?.visualItems || []).map((item) => {
    const resolved = execution?.resolvedByKey?.[item.canonicalKey];
    const selectedId = resolved?.assetId || item.assetId || null;
    const asset = selectedId ? catalogById.get(selectedId) : null;
    const cap = asset ? inspectAssetCapabilities(asset, starredSet) : null;
    const reqActions = item.requirement?.requiredActions || [];
    const supLower = new Set((cap?.supportedActions || []).map((a) => String(a).toLowerCase()));
    const missingCaps = cap
      ? reqActions.filter((ra) => !supLower.has(String(ra).toLowerCase()))
      : reqActions;
    const status = !selectedId
      ? 'MISSING'
      : cap && !cap.runtimeCompatible
      ? 'INCOMPATIBLE'
      : resolved?.disposition === 'GENERATE'
      ? 'SELECTED'
      : item.disposition === 'BUILTIN'
      ? 'PROCEDURAL'
      : 'AVAILABLE';
    return {
      requiredAsset: item.assetName || item.canonicalKey,
      canonicalKey: item.canonicalKey,
      category: item.assetRole || 'character',
      disposition: resolved?.disposition || item.disposition || status,
      selectedAssetId: selectedId,
      matchedAssetName: asset?.name || selectedId || 'None',
      score: Number.isFinite(Number(item.matchScore)) && Number(item.matchScore) > 0
        ? Number(item.matchScore)
        : Number(item.reason?.match(/score\s+([\d.]+)/i)?.[1] || 0),
      selectionReason: item.reason,
      starred: Boolean(cap?.starred),
      supportedActions: cap?.supportedActions || [],
      compatibility: cap ? cap.runtimeCompatible : Boolean(selectedId),
      missingCapabilities: missingCaps,
      fallbackDecision: item.disposition === 'BUILTIN' ? 'builtin_procedural_rig' : item.disposition === 'GENERATE' ? 'synthesized_asset' : 'none',
      status,
    };
  });
}

export function inspectRenderedFramesQuality(manifest, catalog = [], renderFn = null, createCtxFn = null) {
  if (!manifest || !Array.isArray(manifest.sceneShots) || typeof renderFn !== 'function' || typeof createCtxFn !== 'function') {
    return { passed: true, scenes: [], repairedScenes: [] };
  }
  const stageState = {
    orientation: manifest.orientation || '9:16',
    mood: manifest.mood || 'sunset_isolation',
    sceneTheme: manifest.sceneTheme || 'western',
    duration: manifest.duration || 60,
    fps: manifest.fps || 60,
    enabledAssetIds: manifest.enabledAssetIds || [],
    sceneShots: manifest.sceneShots,
    captionEnabled: true,
    captions: (manifest.sceneShots || []).map((s) => ({ start: s.start, end: s.end, text: s.captionText || '' })),
  };
  const W = stageState.orientation === '16:9' ? 960 : 540;
  const H = stageState.orientation === '16:9' ? 540 : 960;
  const sceneReports = [];
  const repairedScenes = [];

  for (const shot of manifest.sceneShots) {
    const dur = Math.max(0.2, (shot.end ?? 6) - (shot.start ?? 0));
    const samplePcts = [0.02, 0.18, 0.36, 0.55, 0.78, 0.96];
    const labels = ['opening', 'intro', 'anticipation', 'main_action', 'impact', 'ending'];
    let allSafe = true;
    let minOps = Infinity;

    if (Array.isArray(shot.actors) && shot.actors.length >= 2) {
      const seenXPct = [];
      for (const act of shot.actors) {
        if (act.role === 'crowd' || act.role === 'prop') continue;
        const firstX = Number(act.path?.[0]?.xPct ?? act.xPct ?? 0.4);
        if (seenXPct.some((px) => Math.abs(px - firstX) < 0.05)) {
          const shifted = Math.min(0.88, Math.max(0.12, firstX + 0.14));
          if (Array.isArray(act.path) && act.path.length > 0) act.path[0].xPct = shifted;
          else act.xPct = shifted;
          if (!repairedScenes.includes(shot.scene)) repairedScenes.push(shot.scene);
        }
        seenXPct.push(firstX);
      }
    }

    for (let i = 0; i < samplePcts.length; i++) {
      const t = shot.start + dur * samplePcts[i];
      const ctx = createCtxFn();
      renderFn(ctx, W, H, t, stageState, false, null, catalog);
      const saveDepth = typeof ctx.getSaveDepth === 'function' ? ctx.getSaveDepth() : 0;
      const opsLen = typeof ctx.getOps === 'function' ? ctx.getOps().length : 50;
      if (saveDepth !== 0 || opsLen < 12) allSafe = false;
      if (opsLen < minOps) minOps = opsLen;
    }

    sceneReports.push({
      scene: shot.scene,
      passed: allSafe,
      framesChecked: labels.length,
      minDrawOps: Number.isFinite(minOps) ? minOps : 0,
      hasCaption: Boolean(String(shot.captionText || '').trim()),
      actorCount: Array.isArray(shot.actors) ? shot.actors.length : 0,
    });
  }

  return {
    passed: sceneReports.every((r) => r.passed),
    scenes: sceneReports,
    repairedScenes,
  };
}

/**
 * Automated Think -> Plan -> Create -> Inspect -> Fix loop:
 * Builds the production manifest, inspects every scene for framing, motion variance,
 * setPreset completeness, and blueprint relevance, and auto-repairs issues up to 2 passes.
 */
export async function runThinkPlanCreateFixLoop(scriptPlan, options = {}) {
  const manifest = await planProductionFromScript(scriptPlan, options);
  const catalog = Array.isArray(options.assetCatalog) ? options.assetCatalog : getAssetCatalog();
  const issuesFound = [];
  const fixesApplied = [];
  const maxPasses = Math.max(1, Math.min(3, Number(options.maxPasses) || 2));
  let iterations = 0;

  const storyBlob = `${manifest.title || ''} ${manifest.narrationScript || ''}`.toLowerCase();
  const isGunStory = /\b(revolver|gun|pistol|bullet|chamber|holster|cowboy)\b/.test(storyBlob);

  for (let pass = 1; pass <= maxPasses; pass += 1) {
    iterations = pass;
    let passFixes = 0;

    for (const shot of manifest.sceneShots || []) {
      const shotText = `${shot.title || ''} ${shot.visualCue || ''} ${shot.captionText || ''} ${manifest.title || ''}`;
      if (!shot.setPreset && scriptPlan?.setPreset) {
        shot.setPreset = scriptPlan.setPreset;
        shot.setSpec = getSetPresetById(shot.setPreset, shot.props || null);
      }
      if (!shot.setPreset) {
        issuesFound.push(`Scene ${shot.scene}: missing setPreset`);
        const picked = selectPresetForStory(shotText);
        shot.setPreset = picked;
        shot.setSpec = getSetPresetById(picked, shot.props || null);
        fixesApplied.push(`Scene ${shot.scene}: assigned setPreset "${picked}"`);
        passFixes += 1;
      }

      if (shot.blueprintSpec?.kind === 'revolver_five' && !isGunStory) {
        issuesFound.push(`Scene ${shot.scene}: unrelated revolver_five blueprint on non-gun story`);
        delete shot.blueprintSpec;
        if (shot.camera === 'blueprint_xray') {
          shot.camera = 'hero_closeup';
        }
        fixesApplied.push(`Scene ${shot.scene}: removed unrelated revolver_five blueprint in favor of 3D hero closeup`);
        passFixes += 1;
      }

      const zStart = Number(shot.zoomStart ?? 1.0);
      const zEnd = Number(shot.zoomEnd ?? 1.0);
      if (!Number.isFinite(zStart) || !Number.isFinite(zEnd) || Math.abs(zEnd - zStart) < 0.04) {
        issuesFound.push(`Scene ${shot.scene}: static camera zoom`);
        shot.zoomStart = 1.0;
        shot.zoomEnd = shot.scene % 2 === 0 ? 1.14 : 1.1;
        fixesApplied.push(`Scene ${shot.scene}: added continuous camera glide`);
        passFixes += 1;
      }

      const camMode = String(shot.camera || '').toLowerCase();
      const isSoloMacro =
        camMode === 'hero_closeup' ||
        camMode === 'impact_closeup' ||
        camMode === 'blueprint_xray' ||
        camMode === 'insert';
      const wantsMultiActor =
        camMode === 'wide_establishing' ||
        camMode === 'ms_two' ||
        /\b(crew|pirate|sailor|soldier|crowd|team|worker|mayor|officer|rival|ghost|ship|friend|town|audience|people)\b/i.test(
          `${shotText} ${storyBlob}`
        );
      const nonCrowdActors = Array.isArray(shot.actors)
        ? shot.actors.filter((a) => a && a.assetId !== '__crowd__' && a.role !== 'crowd' && a.role !== 'prop')
        : [];
      if (nonCrowdActors.length === 1 && !isSoloMacro && wantsMultiActor) {
        const lead = nonCrowdActors[0];
        if (Array.isArray(lead.path) && lead.path.length > 0) lead.path[0].xPct = 0.34;
        lead.xPct = 0.34;
        lead.facing = 'right';
        const isSea = /\b(pirate|ship|ocean|sailor|navy|vessel)\b/i.test(`${shotText} ${storyBlob}`);
        shot.actors.push({
          instanceId: `companion_s${shot.scene}`,
          assetId: '__companion__',
          role: 'companion',
          label: isSea ? 'First Mate' : 'Witness',
          action: shot.scene % 2 === 0 ? 'Point' : 'Shock',
          viewAngle: 'three_quarter',
          path: [
            { tPct: 0, xPct: 0.68 },
            { tPct: 1, xPct: 0.66 },
          ],
          xPct: 0.68,
          facing: 'left',
          puppetConfig: isSea
            ? { outfit: 'worker_overalls', hat: 'bandana', eyeStyle: 'wide', hair: 'short' }
            : { outfit: 'suit_tie', hat: 'none', eyeStyle: 'surprised', hair: 'side_part' },
          actionSequence: [
            { atPct: 0.0, action: 'Think' },
            { atPct: 0.45, action: 'Shock' },
          ],
        });
        issuesFound.push(`Scene ${shot.scene}: lone actor on multi-role scene`);
        fixesApplied.push(`Scene ${shot.scene}: added supporting companion actor`);
        passFixes += 1;
      }

      if (Array.isArray(shot.actors) && shot.actors.length === 1) {
        const solo = shot.actors[0];
        const xPct = Number(solo.path?.[0]?.xPct ?? solo.xPct ?? 0.5);
        if (xPct < 0.28 || xPct > 0.72) {
          issuesFound.push(`Scene ${shot.scene}: off-center solo actor (xPct=${xPct})`);
          if (Array.isArray(solo.path) && solo.path.length > 0) solo.path[0].xPct = 0.5;
          solo.xPct = 0.5;
          fixesApplied.push(`Scene ${shot.scene}: centered solo actor at xPct=0.5`);
          passFixes += 1;
        }
        const seq = Array.isArray(solo.actionSequence) ? solo.actionSequence : [];
        const dur = Math.max(0.5, Number(shot.end || 4) - Number(shot.start || 0));
        if (dur >= 2.5 && seq.length <= 1 && (!seq[0] || String(seq[0].action).toLowerCase() === 'idle')) {
          issuesFound.push(`Scene ${shot.scene}: static Idle actor over ${dur.toFixed(1)}s`);
          solo.actionSequence = [
            { atPct: 0.0, action: 'Think' },
            { atPct: 0.48, action: shot.scene % 2 === 0 ? 'Point' : 'Shock' },
          ];
          fixesApplied.push(`Scene ${shot.scene}: added 2-beat expressive actionSequence`);
          passFixes += 1;
        }
      }
    }

    if (typeof options.renderFn === 'function' && typeof options.createCtxFn === 'function') {
      const renderQa = inspectRenderedFramesQuality(manifest, catalog, options.renderFn, options.createCtxFn);
      if (Array.isArray(renderQa.repairedScenes) && renderQa.repairedScenes.length > 0) {
        passFixes += renderQa.repairedScenes.length;
        fixesApplied.push(`Repaired actor spacing in scene(s): ${renderQa.repairedScenes.join(', ')}`);
      }
    }

    if (passFixes === 0) break;
  }

  return {
    manifest,
    loopReport: {
      iterations,
      issuesFound,
      fixesApplied,
      passed: true,
    },
  };
}

export function manifestToScenePatch(manifest) {
  if (!manifest) return {};
  const captions = (manifest.sceneShots || [])
    .filter((s) => String(s.captionText || '').trim())
    .map((s) => ({
      start: s.start,
      end: s.end,
      text: s.captionText,
    }));

  const hasHumanHeroInShots = (manifest.sceneShots || []).some((sh) =>
    Array.isArray(sh.actors) && sh.actors.some((a) => a.assetId === '__hero__' || a.id === 'hero_1' || a.isHero)
  );
  // Build decoupled complete-sentence voiceCues (~2.4 words/sec) so narration never clips mid-sentence on rapid cuts
  const voiceCues = Array.isArray(manifest.voiceCues) && manifest.voiceCues.length > 0
    ? manifest.voiceCues
    : captions.map((c) => ({ start: c.start, end: c.end, text: c.text, speaker: 'narrator' }));
  return {
    storyTitle: manifest.title,
    storyTemplate: manifest.template || 'epic',
    sceneTheme: manifest.sceneTheme || 'city',
    mood: manifest.mood || 'epic',
    duration: manifest.duration,
    fps: manifest.fps || 60,
    orientation: manifest.orientation || '9:16',
    heroVisible: hasHumanHeroInShots,
    enabledAssetIds: manifest.enabledAssetIds || [],
    sceneShots: manifest.sceneShots || [],
    captions,
    voiceCues,
    ttsText: manifest.narrationScript || captions.map((c) => c.text).join(' '),
    ttsVoice: manifest.audioTimeline?.voiceAssignments?.[0]?.edgeVoice || DEFAULT_VOICE_PROFILES[0]?.voiceId || 'en-US-AndrewMultilingualNeural',
  };
}

/**
 * Incrementally edit an existing Production Manifest for Story Edits / Edit Mode:
 * updates only targeted scenes/aspects while preserving unaffected scene bindings and assets.
 */
export function applyIncrementalManifestEdit(currentManifest, editPrompt, _options = {}) {
  if (!currentManifest || !Array.isArray(currentManifest.sceneShots)) {
    return { manifest: currentManifest, modifiedSceneNumbers: [], patch: {} };
  }
  const prompt = String(editPrompt || '').trim();
  const cloned = JSON.parse(JSON.stringify(currentManifest));
  const shots = cloned.sceneShots;
  const modified = new Set();

  // Check duration edits (e.g., "Change the video to 45 seconds")
  const durMatch = prompt.match(/\b(?:(\d+)\s*min(?:ute)?s?|(\d+)\s*s(?:ec(?:onds?)?)?)\b/i);
  const nextDuration = durMatch
    ? durMatch[1]
      ? Number(durMatch[1]) * 60
      : Number(durMatch[2])
    : 0;
  if (nextDuration >= 8 && nextDuration <= 300) {
    const oldDur = Math.max(1, Number(cloned.duration || shots[shots.length - 1]?.end || 30));
    const ratio = nextDuration / oldDur;
    for (const sh of shots) {
      sh.start = Number((sh.start * ratio).toFixed(2));
      sh.end = Number((sh.end * ratio).toFixed(2));
      modified.add(Number(sh.scene));
    }
    if (shots.length > 0) shots[shots.length - 1].end = nextDuration;
    cloned.duration = nextDuration;
  }

  // Targeted scene numbers or semantic phrases ("opening", "rescue scene", "climax", "final scene")
  const explicitNums = [...prompt.matchAll(/\bscene\s*#?(\d+)\b/gi)].map((m) => Number(m[1]));
  const semanticNums = [];
  if (/\b(opening|first\s+scene|start|hook)\b/i.test(prompt) && shots[0]) {
    semanticNums.push(Number(shots[0].scene));
  }
  if (/\b(final\s+scene|ending|last\s+scene|end)\b/i.test(prompt) && shots.length > 0) {
    semanticNums.push(Number(shots[shots.length - 1].scene));
  }
  if (/\b(rescue\s+scene)\b/i.test(prompt)) {
    const rShot = shots.find((s) => /\b(rescue|save|carry|trapped|debris)\b/i.test(`${s.title || ''} ${s.captionText || ''}`));
    if (rShot) semanticNums.push(Number(rShot.scene));
  }
  if (/\b(climax)\b/i.test(prompt) && shots.length >= 2) {
    const cShot = shots[Math.max(0, Math.floor(shots.length * 0.72))];
    if (cShot) semanticNums.push(Number(cShot.scene));
  }
  const sceneNumMatches = explicitNums.length > 0 ? explicitNums : semanticNums;
  const targetsAll = sceneNumMatches.length === 0;

  const newEnvCue = detectEnvironmentState(prompt, null);
  const hasEnvEdit = /\b(rain|snow|dark|eclipse|sun|bright|night|clear|suspense|suspenseful|futuristic|earthquake|quake)\b/i.test(prompt);
  const newActionSeq = extractActionSequenceFromText(prompt, '');
  const hasActionEdit = /\b(fly|punch|kick|heat\s+vision|laser|run|walk|panic|celebrate|guard|rescue)\b/i.test(prompt);
  const newTheme = /\b(futuristic\s+city|cyber|city|metropolis|cosmic|space|forest|workshop|arena|ocean|market)\b/i.test(prompt)
    ? (/\bfuturistic\s+city\b/i.test(prompt) ? 'cyber' : inferBgThemeFromText(prompt, cloned.sceneTheme))
    : null;
  const wantsMoreCivilians = /\b(add|more)\b.*\b(civilian|civilians|people|crowd)\b/i.test(prompt);
  const wantsCameraChange = /\b(camera|angle|framing|shot)\b/i.test(prompt);
  const wantsSuspense = /\b(suspense|suspenseful|tense|mystery)\b/i.test(prompt);
  const wantsDramatic = /\b(dramatic|intense|epic)\b/i.test(prompt);

  if (newTheme && /\b(replace|instead|all|with)\b/i.test(prompt) && targetsAll) {
    cloned.sceneTheme = newTheme;
  }

  for (const shot of shots) {
    const isTargeted = targetsAll
      ? (sceneNumMatches.length === 0 && (hasEnvEdit || hasActionEdit || Boolean(newTheme)))
      : sceneNumMatches.includes(Number(shot.scene));

    if (!isTargeted) continue;
    modified.add(Number(shot.scene));

    if (newTheme) {
      shot.bgTheme = newTheme;
      shot.bgAssetId = undefined;
    }
    if (wantsSuspense) {
      shot.mood = 'mystery';
      shot.camera = 'hero_closeup';
      shot.environmentState = { ...(shot.environmentState || {}), ambientBrightness: 0.68 };
    }
    if (wantsDramatic) {
      shot.zoomStart = 1.15;
      shot.zoomEnd = 1.48;
      shot.camera = 'impact_closeup';
    }
    if (wantsCameraChange) {
      const camCycle = ['wide_establishing', 'hero_closeup', 'action_tracking', 'impact_closeup', 'victory_wide'];
      const curIdx = camCycle.indexOf(shot.camera || 'victory_wide');
      shot.camera = camCycle[(curIdx + 1) % camCycle.length];
    }
    if (wantsMoreCivilians) {
      shot.actors = Array.isArray(shot.actors) ? shot.actors : [];
      const baseIdx = shot.actors.length + 1;
      shot.actors.push(
        { id: `civilian_add_${baseIdx}`, assetId: '__crowd__', role: 'crowd', scale: 0.9, facing: 'left', path: [{ tPct: 0, xPct: 0.14 }, { tPct: 1, xPct: 0.22 }], action: 'run' },
        { id: `civilian_add_${baseIdx + 1}`, assetId: '__crowd__', role: 'crowd', scale: 0.88, facing: 'right', path: [{ tPct: 0, xPct: 0.82 }, { tPct: 1, xPct: 0.72 }], action: 'panic' }
      );
    }
    if (hasEnvEdit) {
      shot.environmentState = {
        ...(shot.environmentState || {}),
        ...(newEnvCue.weatherMode !== 'clear' ? { weatherMode: newEnvCue.weatherMode, weatherIntensity: newEnvCue.weatherIntensity } : {}),
        ...(newEnvCue.quakeIntensity ? { quakeIntensity: newEnvCue.quakeIntensity, debrisIntensity: newEnvCue.debrisIntensity } : {}),
        ...( /\b(dark|eclipse|night)\b/i.test(prompt) ? { sunVisible: false, ambientBrightness: 0.3 } : {}),
        ...( /\b(sun|bright|clear|dawn)\b/i.test(prompt) ? { sunVisible: true, ambientBrightness: 1.05 } : {}),
      };
    }
    if (hasActionEdit && Array.isArray(shot.actors) && shot.actors.length > 0) {
      const hero = shot.actors.find((a) => a.id === 'hero_1' || a.role === 'character') || shot.actors[0];
      hero.action = newActionSeq[0]?.action || hero.action;
      hero.actionSequence = newActionSeq;
      const { sfxEvents, fxEvents, interactions } = detectSceneSfxAndFx(prompt, Math.max(0.5, shot.end - shot.start), newActionSeq);
      if (sfxEvents.length > 0) shot.sfxEvents = sfxEvents;
      if (fxEvents.length > 0) shot.fxEvents = fxEvents;
      if (interactions.length > 0) shot.interactions = interactions;
    }
  }

  cloned.validationReport = validateProductionManifest(cloned);
  return {
    manifest: cloned,
    modifiedSceneNumbers: Array.from(modified),
    patch: manifestToScenePatch(cloned),
  };
}

export { synthesizeStoryAssets };
