import {
  ASSET_CATEGORIES,
  compileCustomDrawCode,
  extractActionsFromDrawCode,
  getAssetCatalog,
  getRagReferenceAssetIds,
} from '../assets/assetRegistry.js';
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

function inferBgThemeFromText(text, fallbackTheme = 'forest') {
  const s = String(text || '').toLowerCase();
  if (/\b(metropolis|city|downtown|street|traffic|skyscraper|building|bridge|urban|alley)\b/.test(s)) {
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
  if (/\b(ocean|sea|coast|harbor|underwater|ship)\b/.test(s)) {
    return 'ocean';
  }
  if (/\b(forest|woods|jungle|trees|trail|park)\b/.test(s)) {
    return 'forest';
  }
  return fallbackTheme || 'city';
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
    { re: /\b(fly|flies|flying|soar|soars|hover|swoop|rocket)\b/, action: 'fly', durWeight: 0.28 },
    { re: /\b(run|runs|sprint|rush|dash|chase|flee)\b/, action: 'run', durWeight: 0.25 },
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
  } else if (/\b(hero|ranger|explorer|astronaut|warrior|knight|girl|woman|boy|detective)\b/.test(s)) {
    const m = s.match(/\b(superhero|ranger|explorer|astronaut|warrior|knight|detective)\b/);
    const lbl = m ? m[1] : 'Hero';
    actors.push({ canonicalKey: `char_${slugKey(lbl)}`, label: lbl, role: 'character', isHero: true });
  }

  if (/\b(little\s+girl|young\s+girl|child|kid|daughter)\b/.test(s)) {
    actors.push({ canonicalKey: 'char_little_girl', label: 'Little Girl', role: 'companion', isHero: false, speakerRole: 'little_girl' });
  }
  if (/\b(dog|wolf|puppy|hound)\b/.test(s)) {
    actors.push({ canonicalKey: 'char_dog', label: 'Companion Dog', role: 'companion', isHero: false });
  }
  if (/\b(horse|stallion|steed)\b/.test(s)) {
    actors.push({ canonicalKey: 'char_horse', label: 'Horse', role: 'companion', isHero: false });
  }

  if (/\b(alien\s+machine|energy\s+harvester|sun\s+harvester|harvester|alien\s+ship|alien\s+probe|monolith|mothership|robot|mech|dragon|monster|villain|drone)\b/.test(s)) {
    const isMachine = /\b(alien\s+machine|harvester|probe|reactor|monolith|ship|mothership|core)\b/.test(s);
    actors.push({
      canonicalKey: isMachine ? 'opp_alien_machine' : 'opp_adversary',
      label: isMachine ? 'Alien Sun Harvester Machine' : 'Adversary',
      role: isMachine ? 'prop' : 'opponent',
      isOpponent: true,
    });
  }

  const hasCrowd = /\b(crowd|citizens|people|pedestrians|civilians|onlookers|bystanders)\b/.test(s);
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
  } else if (/\b(sun\s+returns|sunlight\s+breaks|bright\s+sunlight|sun\s+shines\s+again|dawn\s+breaks|sky\s+clears)\b/.test(s)) {
    next.sunVisible = true;
    next.ambientBrightness = 1.05;
    next.skyTint = '';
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
  const scenes = timedScenes.map((s, idx) => {
    const text = `${s.title || ''} ${s.visualCue || ''} ${s.captionText || ''}`.trim();
    const bgTheme = s.bgTheme || inferBgThemeFromText(text, defaultTheme);
    const locationKey = extractCanonicalLocationKey(text, bgTheme);
    const mood = s.mood || inferSceneMoodFromText(text, defaultMood);
    const entities = detectSceneEntities(text, globalHeroHint);
    const actionSeq = extractActionSequenceFromText(text, s.action || 'walk');
    const envState = detectEnvironmentState(text, runningEnv);
    runningEnv = envState;
    const shotDur = Math.max(0.6, (s.end || 2) - (s.start || 0));
    const { sfxEvents, fxEvents, interactions } = detectSceneSfxAndFx(text, shotDur, actionSeq);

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
          promptHint: `${act.label} 2.5D animated ${act.role} for ${title}`,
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

  return {
    title,
    narrationScript,
    duration: targetDur,
    mood: defaultMood,
    sceneTheme: defaultTheme,
    orientation: plan.orientation || '9:16',
    fps: Number(plan.fps || 60),
    template: plan.template || 'epic',
    musicStyle: plan.musicStyle || 'auto',
    scenes,
    uniqueRequirements: Array.from(uniqueResources.values()),
  };
}

/**
 * Step 2: Inspect AssetRegistry + Creative Memory + AudioLibrary (with Licence validation).
 */
export function inspectAvailableResources(analysis, options = {}) {
  const catalog = Array.isArray(options.assetCatalog) ? options.assetCatalog : getAssetCatalog();
  const starredSet = new Set(options.starredIds || getRagReferenceAssetIds());
  const audioLibrary = Array.isArray(options.audioLibrary) ? options.audioLibrary : getAudioLibrary();

  indexCreativeMemoryFromCatalog(catalog);

  const visualMatches = {};
  for (const req of analysis.uniqueRequirements) {
    const ragHits = retrieveCreativeMemory({
      query: `${req.label} ${req.promptHint} ${(req.requiredActions || []).join(' ')}`,
      kind: 'visual',
      role: req.assetRole === 'opponent' ? 'character' : req.assetRole,
      requiredActions: req.requiredActions,
      limit: 6,
    });

    // Direct catalog scoring with explicit Starred priority
    let bestCatalogMatch = null;
    let bestScore = 0;
    const reqTokens = req.label.toLowerCase().split(/\s+/).filter((w) => w.length > 2);

    for (const asset of catalog) {
      const roleMatch =
        asset.assetRole === req.assetRole ||
        (req.assetRole === 'opponent' && asset.assetRole === 'character');
      if (!roleMatch) continue;
      const hay = `${asset.name || ''} ${(asset.tags || []).join(' ')} ${asset.description || ''}`.toLowerCase();
      let score = 0;
      for (const tok of reqTokens) {
        if (hay.includes(tok)) score += 3.0;
      }
      if (starredSet.has(asset.id)) score += 1.25;
      const memHit = ragHits.find((h) => h.entry.refId === asset.id);
      if (memHit) score += memHit.score * 0.4;

      if (score > bestScore && score >= 2.8) {
        bestScore = score;
        bestCatalogMatch = asset;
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

/**
 * Step 4: Execute the Resource Plan cleanly (reuse existing + forge missing ONCE per canonical key).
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

      let bp = null;
      if (options.allowAiSynthesis !== false && (options.cloudAi?.apiKey || options.baseUrl)) {
        try {
          const forged = await forgeEquipmentWithAI(item.requirement.promptHint, {
            assetRole: item.assetRole === 'opponent' ? 'character' : item.assetRole,
            baseUrl: options.baseUrl,
            model: options.model,
            cloudAi: options.cloudAi,
            ragReferenceIds: inspection.visualMatches[item.canonicalKey]?.ragReferences?.map((r) => r.entry.refId),
            timeoutMs: options.timeoutMs || 28000,
          });
          if (forged && !forged.error && !forged.compileError && forged.drawCode) {
            bp = forged;
          }
        } catch {
          // Fall back cleanly below
        }
      }

      if (!bp) {
        bp = buildEquipmentBlueprintLocally(item.requirement.promptHint, {
          assetRole: item.assetRole === 'opponent' ? 'character' : item.assetRole,
          name: item.assetName,
        });
      }

      const compiledCheck = compileCustomDrawCode(bp.drawCode || '');
      const validation = { ok: Boolean(compiledCheck && !compiledCheck.error && typeof compiledCheck.fn === 'function') };
      if (validation.ok && bp.drawCode) {
        const finalBp = {
          ...bp,
          name: bp.name || item.assetName,
          assetRole: item.assetRole === 'opponent' ? 'opponent' : (bp.assetRole || item.assetRole),
          canonicalKey: item.canonicalKey,
          supportedActions: bp.supportedActions || extractActionsFromDrawCode(bp.drawCode),
        };
        generatedBlueprints.push(finalBp);

        let finalAssetId = `gen_${item.canonicalKey}`;
        if (typeof options.onSaveCustomAsset === 'function') {
          try {
            const saved = options.onSaveCustomAsset({
              isCustom: true,
              name: finalBp.name,
              assetRole: finalBp.assetRole === 'opponent' ? 'character' : finalBp.assetRole,
              category: finalBp.category || (finalBp.assetRole === 'background' ? 'Backgrounds' : ASSET_CATEGORIES?.[0] || 'Characters'),
              subCategory: 'AI Planned',
              tags: finalBp.tags || [item.canonicalKey],
              gripType: finalBp.gripType || (finalBp.assetRole === 'background' ? 'background_layer' : 'character'),
              anchor: finalBp.anchor || 'groundWorld',
              supportedActions: finalBp.supportedActions,
              description: finalBp.description || item.requirement.promptHint,
              transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
              drawCode: finalBp.drawCode,
            });
            if (saved?.id) finalAssetId = saved.id;
          } catch {
            // Keep generated ID
          }
        }

        resolvedByKey[item.canonicalKey] = {
          canonicalKey: item.canonicalKey,
          assetId: finalAssetId,
          assetName: finalBp.name,
          assetRole: item.assetRole,
          disposition: 'GENERATE',
        };
      } else {
        resolvedByKey[item.canonicalKey] = {
          canonicalKey: item.canonicalKey,
          assetId: item.requirement.isHero ? '__hero__' : `fallback_${item.canonicalKey}`,
          assetName: item.assetName,
          assetRole: item.assetRole,
          disposition: 'FALLBACK',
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

      const startX = entity.isHero ? 0.24 : entity.isOpponent ? 0.72 : 0.36 + eIdx * 0.14;
      const endX = entity.isHero
        ? (sc.actionSequence.some((a) => a.action === 'fly' || a.action === 'punch') ? 0.52 : 0.34)
        : startX;
      const actorId = entity.isHero ? 'hero_1' : entity.isOpponent ? 'opp_1' : `actor_${idx + 1}_${eIdx + 1}`;
      if (entity.isHero) heroAssigned = true;

      const isFly0 = entity.isHero && sc.actionSequence[0]?.action === 'fly';
      const isFlyAny = entity.isHero && sc.actionSequence.some((a) => a.action === 'fly');
      actors.push({
        id: actorId,
        assetId,
        role: entity.role,
        label: entity.label,
        scale: entity.role === 'companion' && /girl/i.test(entity.label) ? 0.78 : entity.isOpponent ? 1.15 : 1.0,
        facing: entity.isOpponent ? 'left' : 'right',
        path: [
          { tPct: 0, xPct: startX, ...(isFly0 ? { yPct: 0.42 } : {}) },
          { tPct: 1, xPct: endX, ...(isFlyAny ? { yPct: 0.56 } : {}) },
        ],
        action: sc.actionSequence[0]?.action || 'idle',
        actionSequence: sc.actionSequence,
      });
    });

    if (!heroAssigned) {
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

    if (sc.entities.hasCrowd) {
      actors.push({
        id: `crowd_${idx + 1}_a`,
        assetId: '__crowd__',
        role: 'crowd',
        scale: 0.9,
        facing: 'left',
        path: [
          { tPct: 0, xPct: 0.18 },
          { tPct: 1, xPct: 0.12 },
        ],
        action: sc.mood === 'horror' ? 'panic' : 'walk',
      });
      actors.push({
        id: `crowd_${idx + 1}_b`,
        assetId: '__crowd__',
        role: 'crowd',
        scale: 0.88,
        facing: 'right',
        path: [
          { tPct: 0, xPct: 0.78 },
          { tPct: 1, xPct: 0.85 },
        ],
        action: sc.mood === 'horror' ? 'panic' : 'walk',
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

  const passed = checks.every((c) => c.passed);
  return {
    passed,
    checks,
    warnings,
    repairs,
    licenceManifest,
  };
}

/**
 * Full end-to-end automated pipeline:
 * SCRIPT → ANALYSIS → RESOURCE DISCOVERY → RESOURCE CREATION → SCENE BINDINGS → AUDIO & LICENCE → VALIDATION
 */
export async function planProductionFromScript(scriptPlan, options = {}) {
  const analysis = analyzeScript(scriptPlan, options);
  const inspection = inspectAvailableResources(analysis, options);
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

  const manifest = {
    version: 1,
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
export function manifestToScenePatch(manifest) {
  if (!manifest) return {};
  const captions = (manifest.sceneShots || [])
    .filter((s) => String(s.captionText || '').trim())
    .map((s) => ({
      start: s.start,
      end: s.end,
      text: s.captionText,
    }));

  return {
    storyTitle: manifest.title,
    storyTemplate: manifest.template || 'epic',
    sceneTheme: manifest.sceneTheme || 'city',
    mood: manifest.mood || 'epic',
    duration: manifest.duration,
    fps: manifest.fps || 60,
    orientation: manifest.orientation || '9:16',
    enabledAssetIds: manifest.enabledAssetIds || [],
    sceneShots: manifest.sceneShots || [],
    captions,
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

  // Check if a specific scene number was targeted (e.g. "scene 4" or "scene 5")
  const sceneNumMatches = [...prompt.matchAll(/\bscene\s*#?(\d+)\b/gi)].map((m) => Number(m[1]));
  const targetsAll = sceneNumMatches.length === 0;

  const newEnvCue = detectEnvironmentState(prompt, null);
  const hasEnvEdit = /\b(rain|snow|dark|eclipse|sun|bright|night|clear)\b/i.test(prompt);
  const newActionSeq = extractActionSequenceFromText(prompt, '');
  const hasActionEdit = /\b(fly|punch|kick|heat\s+vision|laser|run|walk|panic|celebrate|guard)\b/i.test(prompt);
  const newTheme = /\b(city|metropolis|cosmic|space|forest|workshop|cyber|arena|ocean|market)\b/i.test(prompt)
    ? inferBgThemeFromText(prompt, cloned.sceneTheme)
    : null;

  for (const shot of shots) {
    const isTargeted = targetsAll
      ? (sceneNumMatches.length === 0 && (hasEnvEdit || hasActionEdit || Boolean(newTheme)))
      : sceneNumMatches.includes(Number(shot.scene));

    if (!isTargeted) continue;
    modified.add(Number(shot.scene));

    if (newTheme) {
      shot.bgTheme = newTheme;
    }
    if (hasEnvEdit) {
      shot.environmentState = {
        ...(shot.environmentState || {}),
        ...(newEnvCue.weatherMode !== 'clear' ? { weatherMode: newEnvCue.weatherMode, weatherIntensity: newEnvCue.weatherIntensity } : {}),
        ...( /\b(dark|eclipse|night)\b/i.test(prompt) ? { sunVisible: false, ambientBrightness: 0.3 } : {}),
        ...( /\b(sun|bright|clear|dawn)\b/i.test(prompt) ? { sunVisible: true, ambientBrightness: 1.05 } : {}),
      };
    }
    if (hasActionEdit && Array.isArray(shot.actors) && shot.actors.length > 0) {
      const hero = shot.actors.find((a) => a.id === 'hero_1' || a.role === 'character') || shot.actors[0];
      hero.action = newActionSeq[0]?.action || hero.action;
      hero.actionSequence = newActionSeq;
      const { sfxEvents, fxEvents, interactions } = detectSceneSfxAndFx(prompt, shot.end - shot.start, newActionSeq);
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
