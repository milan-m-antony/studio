/**
 * Unified Audio Asset Library, Strict Free/Licence Verification Policy,
 * Procedural SFX Catalog, and Local-First Voice Profile & TTS Abstraction.
 */

const AUDIO_LIBRARY_STORAGE_KEY = 'studio_audio_library_v1';

export const AUDIO_CATEGORIES = [
  'music',
  'sfx',
  'ambience',
  'narration',
  'dialogue',
  'voice_profile',
  'procedural',
];

export const LICENCE_STATUS = Object.freeze({
  APPROVED: 'APPROVED',
  ATTRIBUTION_REQUIRED: 'ATTRIBUTION_REQUIRED',
  REVIEW_REQUIRED: 'REVIEW_REQUIRED',
  BLOCKED: 'BLOCKED',
});

let nodeMemoryAudioStore = null;

export const PROCEDURAL_AUDIO_CATALOG = [
  {
    id: 'proc_opening_impact',
    name: 'Dramatic Opening Impact',
    category: 'sfx',
    description: 'Deep sub drop and metallic transient hit for Frame-1 hooks.',
    tags: ['impact', 'opening', 'hook', 'dramatic', 'boom'],
    duration: 0.9,
    format: 'procedural-webaudio',
    sampleRate: 44100,
    channels: 2,
    sourceType: 'procedural',
    sourceProvider: 'studio_webaudio',
    creator: 'Studio Procedural Synth',
    license: 'ORIGINAL_PROCEDURAL',
    commercialUse: true,
    sfxType: 'opening_impact',
    qualityRating: 0.9,
    starred: false,
  },
  {
    id: 'proc_city_ambience',
    name: 'Metropolis Dark City Ambience',
    category: 'ambience',
    description: 'Filtered urban wind and low city traffic murmur.',
    tags: ['city', 'metropolis', 'urban', 'street', 'dark', 'ambience'],
    duration: 4.0,
    format: 'procedural-webaudio',
    sampleRate: 44100,
    channels: 2,
    sourceType: 'procedural',
    sourceProvider: 'studio_webaudio',
    creator: 'Studio Procedural Synth',
    license: 'ORIGINAL_PROCEDURAL',
    commercialUse: true,
    sfxType: 'city_ambience',
    qualityRating: 0.85,
    starred: false,
  },
  {
    id: 'proc_car_crash',
    name: 'Car Crash Metallic Crunch',
    category: 'sfx',
    description: 'Layered low-end thud and metallic noise burst for vehicle collisions.',
    tags: ['car', 'crash', 'collision', 'vehicle', 'metropolis'],
    duration: 0.85,
    format: 'procedural-webaudio',
    sampleRate: 44100,
    channels: 2,
    sourceType: 'procedural',
    sourceProvider: 'studio_webaudio',
    creator: 'Studio Procedural Synth',
    license: 'ORIGINAL_PROCEDURAL',
    commercialUse: true,
    sfxType: 'car_crash',
    qualityRating: 0.86,
    starred: false,
  },
  {
    id: 'proc_flight_wind',
    name: 'Supersonic Wind & Flight',
    category: 'sfx',
    description: 'Sweeping bandpass air rush for takeoff and aerial flight.',
    tags: ['fly', 'flight', 'takeoff', 'wind', 'soar', 'space'],
    duration: 1.4,
    format: 'procedural-webaudio',
    sampleRate: 44100,
    channels: 2,
    sourceType: 'procedural',
    sourceProvider: 'studio_webaudio',
    creator: 'Studio Procedural Synth',
    license: 'ORIGINAL_PROCEDURAL',
    commercialUse: true,
    sfxType: 'flight',
    qualityRating: 0.88,
    starred: false,
  },
  {
    id: 'proc_punch_impact',
    name: 'Heavy Punch Impact',
    category: 'sfx',
    description: 'Tight mid-punch snap + sub body hit.',
    tags: ['punch', 'strike', 'hit', 'fight', 'combat'],
    duration: 0.45,
    format: 'procedural-webaudio',
    sampleRate: 44100,
    channels: 2,
    sourceType: 'procedural',
    sourceProvider: 'studio_webaudio',
    creator: 'Studio Procedural Synth',
    license: 'ORIGINAL_PROCEDURAL',
    commercialUse: true,
    sfxType: 'punch_impact',
    qualityRating: 0.9,
    starred: false,
  },
  {
    id: 'proc_kick_impact',
    name: 'Heavy Kick Impact',
    category: 'sfx',
    description: 'Whip transient into deep kinetic impact.',
    tags: ['kick', 'strike', 'combat', 'fight'],
    duration: 0.5,
    format: 'procedural-webaudio',
    sampleRate: 44100,
    channels: 2,
    sourceType: 'procedural',
    sourceProvider: 'studio_webaudio',
    creator: 'Studio Procedural Synth',
    license: 'ORIGINAL_PROCEDURAL',
    commercialUse: true,
    sfxType: 'kick_impact',
    qualityRating: 0.88,
    starred: false,
  },
  {
    id: 'proc_heat_vision',
    name: 'Heat Vision Laser Beam',
    category: 'sfx',
    description: 'High-energy harmonic buzz + sizzling laser beam sweep.',
    tags: ['laser', 'heat vision', 'beam', 'eye', 'burn', 'superman'],
    duration: 1.2,
    format: 'procedural-webaudio',
    sampleRate: 44100,
    channels: 2,
    sourceType: 'procedural',
    sourceProvider: 'studio_webaudio',
    creator: 'Studio Procedural Synth',
    license: 'ORIGINAL_PROCEDURAL',
    commercialUse: true,
    sfxType: 'heat_vision',
    qualityRating: 0.92,
    starred: false,
  },
  {
    id: 'proc_machine_hum',
    name: 'Alien Machine Drain Hum',
    category: 'ambience',
    description: 'Detuned low-frequency pulsing drone for alien machinery.',
    tags: ['machine', 'alien', 'drain', 'hum', 'core', 'space'],
    duration: 3.5,
    format: 'procedural-webaudio',
    sampleRate: 44100,
    channels: 2,
    sourceType: 'procedural',
    sourceProvider: 'studio_webaudio',
    creator: 'Studio Procedural Synth',
    license: 'ORIGINAL_PROCEDURAL',
    commercialUse: true,
    sfxType: 'machine_hum',
    qualityRating: 0.89,
    starred: false,
  },
  {
    id: 'proc_energy_charge',
    name: 'Solar Energy Charging',
    category: 'sfx',
    description: 'Ascending harmonic shimmer swell for power charge-ups.',
    tags: ['charge', 'power', 'energy', 'sunlight', 'solar', 'sun'],
    duration: 1.5,
    format: 'procedural-webaudio',
    sampleRate: 44100,
    channels: 2,
    sourceType: 'procedural',
    sourceProvider: 'studio_webaudio',
    creator: 'Studio Procedural Synth',
    license: 'ORIGINAL_PROCEDURAL',
    commercialUse: true,
    sfxType: 'energy_charge',
    qualityRating: 0.91,
    starred: false,
  },
  {
    id: 'proc_explosion',
    name: 'Core Explosion & Shockwave',
    category: 'sfx',
    description: 'Multi-band sub boom, crackling debris, and shockwave tail.',
    tags: ['explosion', 'explode', 'destroy', 'boom', 'shatter', 'blast'],
    duration: 1.6,
    format: 'procedural-webaudio',
    sampleRate: 44100,
    channels: 2,
    sourceType: 'procedural',
    sourceProvider: 'studio_webaudio',
    creator: 'Studio Procedural Synth',
    license: 'ORIGINAL_PROCEDURAL',
    commercialUse: true,
    sfxType: 'explosion',
    qualityRating: 0.92,
    starred: false,
  },
  {
    id: 'proc_electrical_discharge',
    name: 'Electrical Arc Discharge',
    category: 'sfx',
    description: 'Crackling high-voltage static bursts.',
    tags: ['electric', 'lightning', 'spark', 'arc', 'discharge'],
    duration: 0.65,
    format: 'procedural-webaudio',
    sampleRate: 44100,
    channels: 2,
    sourceType: 'procedural',
    sourceProvider: 'studio_webaudio',
    creator: 'Studio Procedural Synth',
    license: 'ORIGINAL_PROCEDURAL',
    commercialUse: true,
    sfxType: 'electrical_discharge',
    qualityRating: 0.85,
    starred: false,
  },
];

export const DEFAULT_VOICE_PROFILES = [
  {
    id: 'voice_narrator_cinematic',
    characterId: 'narrator',
    engine: 'edge_tts',
    model: 'neural',
    voiceId: 'en-US-AndrewNeural',
    language: 'en',
    locale: 'en-US',
    genderPresentation: 'masculine',
    pitch: 1.0,
    speed: 1.0,
    style: 'cinematic storytelling',
    emotionalRange: ['dramatic', 'calm', 'urgent'],
    licence: 'APPROVED',
  },
  {
    id: 'voice_hero_baritone',
    characterId: 'hero',
    engine: 'edge_tts',
    model: 'neural',
    voiceId: 'en-US-ChristopherNeural',
    language: 'en',
    locale: 'en-US',
    genderPresentation: 'masculine',
    pitch: 0.92,
    speed: 0.96,
    style: 'deep confident heroic',
    emotionalRange: ['determined', 'calm', 'gentle'],
    licence: 'APPROVED',
  },
  {
    id: 'voice_child_gentle',
    characterId: 'little_girl',
    engine: 'edge_tts',
    model: 'neural',
    voiceId: 'en-US-AnaNeural',
    fallbackVoiceId: 'en-US-AriaNeural',
    language: 'en',
    locale: 'en-US',
    genderPresentation: 'youthful',
    pitch: 1.18,
    speed: 0.95,
    style: 'gentle emotional youthful',
    emotionalRange: ['pleading', 'hopeful'],
    licence: 'APPROVED',
  },
  {
    id: 'voice_companion_story',
    characterId: 'companion',
    engine: 'edge_tts',
    model: 'neural',
    voiceId: 'en-US-AriaNeural',
    language: 'en',
    locale: 'en-US',
    genderPresentation: 'feminine',
    pitch: 1.04,
    speed: 1.0,
    style: 'expressive storyteller',
    emotionalRange: ['warm', 'urgent'],
    licence: 'APPROVED',
  },
  {
    id: 'voice_opponent_synthetic',
    characterId: 'opponent',
    engine: 'edge_tts',
    model: 'neural',
    voiceId: 'en-GB-RyanNeural',
    language: 'en',
    locale: 'en-GB',
    genderPresentation: 'masculine',
    pitch: 0.84,
    speed: 0.92,
    style: 'ominous deep antagonist',
    emotionalRange: ['menacing', 'cold'],
    licence: 'APPROVED',
  },
];

/**
 * Evaluates licence & attribution compliance strictly before allowing automatic audio usage.
 */
export function validateAudioLicence(assetOrMeta) {
  if (!assetOrMeta || typeof assetOrMeta !== 'object') {
    return {
      status: LICENCE_STATUS.BLOCKED,
      allowedAutoUse: false,
      requiresAttribution: false,
      reason: 'Missing asset metadata.',
      attributionText: '',
    };
  }

  const lic = String(assetOrMeta.license || '').trim();
  const licLower = lic.toLowerCase();
  const sourceType = String(assetOrMeta.sourceType || '').toLowerCase();

  // Explicit blocked licences (NC, ND, proprietary, restricted)
  if (
    /\b(cc[-_\s]*by[-_\s]*nc(?:[-_\s]*sa|[-_\s]*nd)?|non[-_\s]*commercial|all[-_\s]*rights[-_\s]*reserved|proprietary|copyrighted|restricted|nd\b|nc\b)/i.test(
      licLower
    ) ||
    assetOrMeta.commercialUse === false
  ) {
    return {
      status: LICENCE_STATUS.BLOCKED,
      allowedAutoUse: false,
      requiresAttribution: false,
      reason: `Licence "${lic || 'restricted'}" forbids commercial/automated reuse.`,
      attributionText: '',
    };
  }

  // Approved CC0 / Original Procedural / Public Domain
  if (
    sourceType === 'procedural' ||
    /\b(original_procedural|cc0|cc-zero|public\s*domain|pd|mit|apache-2\.0)\b/i.test(licLower)
  ) {
    return {
      status: LICENCE_STATUS.APPROVED,
      allowedAutoUse: true,
      requiresAttribution: false,
      reason: 'Verified CC0 / original procedural / permissive licence.',
      attributionText: '',
    };
  }

  // CC-BY / Attribution licenses (only valid automatically when creator + attribution exist and commercialUse !== false)
  if (/\b(cc[-_\s]*by(\s*4\.0|\s*3\.0)?|youtube\s*audio\s*library\s*attribution)\b/i.test(licLower)) {
    const creator = String(assetOrMeta.creator || '').trim();
    const attr = String(assetOrMeta.attribution || (creator ? `Audio by ${creator} (${lic})` : '')).trim();
    if (!attr || !creator) {
      return {
        status: LICENCE_STATUS.REVIEW_REQUIRED,
        allowedAutoUse: false,
        requiresAttribution: true,
        reason: `Licence "${lic}" requires creator & attribution metadata before automatic use.`,
        attributionText: '',
      };
    }
    return {
      status: LICENCE_STATUS.ATTRIBUTION_REQUIRED,
      allowedAutoUse: true,
      requiresAttribution: true,
      reason: `Permitted under ${lic} with recorded attribution.`,
      attributionText: attr,
    };
  }

  // Unknown or missing license must NEVER be auto-used
  return {
    status: LICENCE_STATUS.REVIEW_REQUIRED,
    allowedAutoUse: false,
    requiresAttribution: false,
    reason: lic ? `Unverified licence "${lic}" requires user review.` : 'Missing licence information.',
    attributionText: '',
  };
}

export function getAudioLibrary() {
  let userItems = [];
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(AUDIO_LIBRARY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) userItems = parsed;
      }
    } catch {
      userItems = [];
    }
  } else if (Array.isArray(nodeMemoryAudioStore)) {
    userItems = nodeMemoryAudioStore;
  }

  const byId = new Map();
  for (const proc of PROCEDURAL_AUDIO_CATALOG) {
    byId.set(proc.id, { ...proc, licenceCheck: validateAudioLicence(proc) });
  }
  for (const item of userItems) {
    if (!item || !item.id) continue;
    byId.set(item.id, { ...item, licenceCheck: validateAudioLicence(item) });
  }
  return Array.from(byId.values());
}

export function saveAudioLibraryAsset(assetInput) {
  const name = String(assetInput?.name || '').trim();
  if (!name) throw new Error('Audio asset name is required.');
  const licenceCheck = validateAudioLicence(assetInput);
  if (licenceCheck.status === LICENCE_STATUS.BLOCKED) {
    throw new Error(`Blocked audio licence: ${licenceCheck.reason}`);
  }
  const clean = {
    id: String(assetInput.id || `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`),
    name,
    category: AUDIO_CATEGORIES.includes(assetInput.category) ? assetInput.category : 'sfx',
    description: String(assetInput.description || name).trim(),
    tags: Array.isArray(assetInput.tags)
      ? assetInput.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
      : name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3),
    duration: Number(assetInput.duration) || 1.0,
    format: String(assetInput.format || 'audio/wav'),
    sampleRate: Number(assetInput.sampleRate) || 44100,
    channels: Number(assetInput.channels) || 2,
    sourceType: String(assetInput.sourceType || 'user_import'),
    sourceProvider: String(assetInput.sourceProvider || 'local'),
    sourceUrl: String(assetInput.sourceUrl || ''),
    creator: String(assetInput.creator || ''),
    license: String(assetInput.license || 'UNKNOWN'),
    licenseVersion: String(assetInput.licenseVersion || ''),
    attribution: String(assetInput.attribution || ''),
    commercialUse: typeof assetInput.commercialUse === 'boolean' ? assetInput.commercialUse : undefined,
    downloadDate: assetInput.downloadDate || new Date().toISOString(),
    checksum: String(assetInput.checksum || ''),
    qualityRating: Number(assetInput.qualityRating ?? 0.8),
    starred: Boolean(assetInput.starred),
    generatedPrompt: String(assetInput.generatedPrompt || ''),
    generationEngine: String(assetInput.generationEngine || ''),
    dataUrl: assetInput.dataUrl || undefined,
    sfxType: assetInput.sfxType || undefined,
  };

  let existing = [];
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(AUDIO_LIBRARY_STORAGE_KEY);
      existing = raw ? JSON.parse(raw) : [];
    } catch {
      existing = [];
    }
    const next = [clean, ...(Array.isArray(existing) ? existing.filter((i) => i.id !== clean.id) : [])].slice(0, 60);
    window.localStorage.setItem(AUDIO_LIBRARY_STORAGE_KEY, JSON.stringify(next));
  } else {
    nodeMemoryAudioStore = [clean, ...(Array.isArray(nodeMemoryAudioStore) ? nodeMemoryAudioStore.filter((i) => i.id !== clean.id) : [])];
  }
  return { ...clean, licenceCheck };
}

export function clearAudioLibraryForTests() {
  nodeMemoryAudioStore = null;
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(AUDIO_LIBRARY_STORAGE_KEY);
  }
}

/**
 * Matches only APPROVED / ATTRIBUTION_REQUIRED audio assets; strictly rejects BLOCKED or REVIEW_REQUIRED.
 */
export function matchApprovedAudioAssets(queryText, category = null, limit = 4) {
  const words = String(queryText || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  const lib = getAudioLibrary();
  const scored = [];
  for (const item of lib) {
    if (category && item.category !== category) continue;
    const lic = item.licenceCheck || validateAudioLicence(item);
    if (!lic.allowedAutoUse) continue;
    const blob = `${item.name} ${item.description} ${(item.tags || []).join(' ')} ${item.sfxType || ''}`.toLowerCase();
    let score = item.starred ? 5 : 0;
    for (const w of words) {
      if (blob.includes(w)) score += 3;
    }
    if (score > 0 || words.length === 0) {
      scored.push({ asset: item, licenceCheck: lic, score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(1, limit));
}

export function buildProductionLicenceManifest(usedAudioIds = []) {
  const libMap = new Map(getAudioLibrary().map((a) => [a.id, a]));
  const records = [];
  const attributions = [];
  let hasBlockedOrUnverified = false;

  for (const id of Array.from(new Set(usedAudioIds))) {
    const asset = libMap.get(id);
    if (!asset) continue;
    const check = validateAudioLicence(asset);
    if (!check.allowedAutoUse) hasBlockedOrUnverified = true;
    if (check.requiresAttribution && check.attributionText) {
      attributions.push(check.attributionText);
    }
    records.push({
      id: asset.id,
      name: asset.name,
      category: asset.category,
      sourceProvider: asset.sourceProvider,
      license: asset.license,
      status: check.status,
      allowedAutoUse: check.allowedAutoUse,
      attributionText: check.attributionText,
    });
  }

  return {
    verifiedAllApproved: !hasBlockedOrUnverified,
    attributions: Array.from(new Set(attributions)),
    records,
  };
}

/**
 * Selects a consistent voice profile for a story character role.
 */
export function resolveVoiceProfileForCharacter(speakerRole = 'narrator', characterName = '') {
  const nameLower = `${speakerRole} ${characterName}`.toLowerCase();
  if (/\b(girl|child|kid|daughter|boy|young)\b/.test(nameLower)) {
    return { ...DEFAULT_VOICE_PROFILES[2] };
  }
  if (/\b(superman|hero|knight|champion|warrior|protagonist)\b/.test(nameLower) || speakerRole === 'hero') {
    return { ...DEFAULT_VOICE_PROFILES[1] };
  }
  if (/\b(mother|mom|companion|woman|friend|helper|princess)\b/.test(nameLower) || speakerRole === 'companion') {
    return { ...DEFAULT_VOICE_PROFILES[3] };
  }
  if (/\b(alien|machine|villain|monster|robot|opponent|dragon)\b/.test(nameLower) || speakerRole === 'opponent') {
    return { ...DEFAULT_VOICE_PROFILES[4] };
  }
  return { ...DEFAULT_VOICE_PROFILES[0] };
}

/**
 * TTS provider chain abstraction (local Kokoro/Piper HTTP if configured -> Edge-TTS backend -> Browser Speech fallback flag).
 */
export async function synthesizeVoiceWithProviders({
  text,
  profile,
  edgeTtsSynthFn = null,
  kokoroUrl = '',
  piperUrl = '',
}) {
  const clean = String(text || '').trim();
  if (!clean) throw new Error('Empty TTS text');
  const voiceProfile = profile || DEFAULT_VOICE_PROFILES[0];

  // 1. Optional local Kokoro TTS endpoint (user-installed local container)
  if (kokoroUrl && typeof fetch === 'function') {
    try {
      const res = await fetch(`${String(kokoroUrl).replace(/\/+$/, '')}/v1/audio/speech`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: clean, voice: voiceProfile.kokoroVoice || 'af_heart', speed: voiceProfile.speed || 1.0 }),
      });
      if (res.ok) {
        return { arrayBuffer: await res.arrayBuffer(), voice: 'kokoro-local', engine: 'kokoro', duration: 0 };
      }
    } catch {
      // fall through
    }
  }

  // 2. Optional local Piper TTS endpoint
  if (piperUrl && typeof fetch === 'function') {
    try {
      const res = await fetch(String(piperUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: clean }),
      });
      if (res.ok) {
        return { arrayBuffer: await res.arrayBuffer(), voice: 'piper-local', engine: 'piper', duration: 0 };
      }
    } catch {
      // fall through
    }
  }

  // 3. Existing local Edge-TTS backend
  if (typeof edgeTtsSynthFn === 'function') {
    const out = await edgeTtsSynthFn(clean, voiceProfile.voiceId);
    return { ...out, engine: 'edge_tts' };
  }

  return { arrayBuffer: null, voice: voiceProfile.voiceId, engine: 'browser_speech', duration: 0 };
}
