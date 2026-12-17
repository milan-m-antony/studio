import {
  ASSET_CATEGORIES,
  compileCustomDrawCode,
  extractActionsFromDrawCode,
  getAssetCatalog,
  getRagReferenceAssetIds,
  parseBaseCategoryName,
  PUPPET_ACTION_LIBRARY,
  PUPPET_BEARD_PRESETS,
  PUPPET_BROW_PRESETS,
  PUPPET_EYE_PRESETS,
  PUPPET_HAIR_STYLES,
  PUPPET_HATS,
  PUPPET_OUTFITS,
  resolveEquipmentPuppetSlot,
  sanitizeCustomDrawCode,
  saveCustomAsset,
  stripRedeclaredScopeParams,
} from '../assets/assetRegistry.js';
import { VALID_MOODS } from '../state/moods.js';
import { getStyleBible } from '../state/styleBibles.js';
import {
  clampNumber,
  computeNarrationWeightedTimings,
  getBeatsForTemplate,
  METAPHOR_THEMES,
  MUSIC_STYLES,
  STORY_LAYOUTS,
  STORY_TEMPLATES,
} from '../state/sceneState.js';
import { resolveMusicStyleForAnimation } from '../engine/audioMixer.js';
import { getModelManifestSync, getSetPresetById, PRESET_IDS, selectPresetForStory } from '../engine/setBuilder.js';
import { formatChoreographyRagForPrompt } from './creativeMemory.js';
import { validateScriptQualityGate } from './validateStoryboard.js';
import { NARRATION_WPS } from './validateStoryboard.js';
import {
  buildEquipmentBlueprintLocally,
  buildScriptFromProposalLocally,
  buildStoryIdeasLocally,
  buildStoryProposalLocally,
  detectMetaphorConfigFromPrompt,
  injectActionsIntoDrawCode,
  isStoryIdeasRequest,
  parsePromptLocally,
  parseRequestedNewActions,
} from './fallbackParser.js';
import { resolveStructuredEditIntent } from './editRouter.js';

const DEFAULT_OLLAMA_URL = 'http://localhost:11434';
const DEFAULT_MODEL = '';

function resolveOllamaUrls(baseUrl) {
  const cleanUrl = String(baseUrl || DEFAULT_OLLAMA_URL).replace(/\/+$/, '');
  const isLocalDefault =
    /^https?:\/\/(localhost|127\.0\.0\.1):11434$/i.test(cleanUrl);
  if (typeof window !== 'undefined' && isLocalDefault) {
    return ['/ollama', cleanUrl];
  }
  return [cleanUrl];
}

const SCENE_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    sceneState: {
      type: 'object',
      properties: {
        orientation: { type: 'string', enum: ['9:16', '16:9'] },
        mood: { type: 'string', enum: VALID_MOODS },
        storyTemplate: { type: 'string', enum: STORY_TEMPLATES },
        enabledAssetIds: {
          type: 'array',
          items: { type: 'string' },
        },
        skinId: { type: 'string' },
        heroColor: { type: 'string' },
        companionColor: { type: 'string' },
        heroScale: { type: 'number' },
        companionScale: { type: 'number' },
        companionPose: { type: 'string', enum: ['auto', 'standing', 'kneeling', 'fallen', 'mounted'] },
        twoFriendsMode: { type: 'boolean' },
        sceneTheme: { type: 'string', enum: ['forest', 'arena', 'cyber', 'cosmic'] },
        animalEntrance: { type: 'string', enum: ['auto', 'jump_in', 'ambush_leap', 'stalk'] },
        heroEntrance: { type: 'string', enum: ['auto', 'jump_in', 'dash', 'walk'] },
        creatureType: { type: 'string', enum: ['auto', 'beast', 'ghost', 'horse', 'dog'] },
        weaponMode: { type: 'string', enum: ['auto', 'longbow', 'shotgun', 'unarmed'] },
        cameraShake: { type: 'number' },
        sceneShotEdit: {
          type: 'object',
          properties: {
            scene: { type: 'number' },
            camera: {
              type: 'string',
              enum: [
                'wide_establishing',
                'hero_closeup',
                'opponent_closeup',
                'action_tracking',
                'impact_closeup',
                'victory_wide',
              ],
            },
            action: { type: 'string' },
          },
        },
        duration: { type: 'number' },
        speedMultiplier: { type: 'number' },
        cameraZoom: { type: 'number' },
        captionEnabled: { type: 'boolean' },
        captionStyle: { type: 'string', enum: ['bottom', 'center', 'bold'] },
      },
    },
  },
  required: ['reply', 'sceneState'],
};

const STORY_IDEAS_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    ideas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          synopsis: { type: 'string' },
          prompt: { type: 'string' },
          sceneTheme: { type: 'string', enum: ['forest', 'arena', 'cyber', 'cosmic', 'workshop', 'market'] },
          template: { type: 'string', enum: STORY_TEMPLATES },
          fps: { type: 'number' },
          duration: { type: 'number' },
        },
        required: ['title', 'synopsis', 'prompt', 'sceneTheme', 'template'],
      },
    },
  },
  required: ['ideas'],
};

const STORY_PROPOSAL_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    synopsis: { type: 'string' },
    template: { type: 'string', enum: STORY_TEMPLATES },
    mood: { type: 'string', enum: VALID_MOODS },
    orientation: { type: 'string', enum: ['9:16', '16:9'] },
    duration: { type: 'number' },
    fps: { type: 'number' },
    sceneTheme: { type: 'string', enum: ['forest', 'arena', 'cyber', 'cosmic', 'workshop', 'market'] },
    storyLayout: { type: 'string', enum: STORY_LAYOUTS },
    metaphorTheme: { type: 'string', enum: METAPHOR_THEMES },
    chiaroscuroMode: { type: 'boolean' },
    leftLabel: { type: 'string' },
    rightLabel: { type: 'string' },
    musicStyle: { type: 'string', enum: MUSIC_STYLES },
    suggestedAssetIds: { type: 'array', items: { type: 'string' } },
    reply: { type: 'string' },
  },
  required: ['title', 'synopsis', 'template', 'mood', 'orientation'],
};

const SCRIPT_SCHEMA = {
  type: 'object',
  properties: {
    facts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          claim: { type: 'string' },
          source: { type: 'string' },
        },
        required: ['claim', 'source'],
      },
    },
    analogy: { type: 'string' },
    narrationScript: { type: 'string' },
    mood: { type: 'string', enum: VALID_MOODS },
    musicStyle: { type: 'string', enum: MUSIC_STYLES },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          scene: { type: 'number' },
          camera: {
            type: 'string',
            enum: [
              'wide_establishing',
              'wide_isolation',
              'hero_closeup',
              'opponent_closeup',
              'action_tracking',
              'impact_closeup',
              'victory_wide',
            ],
          },
          action: { type: 'string' },
          title: { type: 'string' },
          role: { type: 'string' },
          cast: { type: 'array', items: { type: 'string' } },
          setPreset: { type: 'string', enum: PRESET_IDS },
          props: { type: 'array', items: { type: 'string' } },
          bgTheme: { type: 'string', enum: ['forest', 'market', 'workshop', 'arena', 'cyber', 'cosmic', 'mountain'] },
          visualCue: { type: 'string' },
          narration: { type: 'string' },
          zoomStart: { type: 'number' },
          zoomEnd: { type: 'number' },
          panTarget: { type: 'string' },
          speechBubble: { type: 'string' },
          dialogue: { type: 'string' },
          speaker: { type: 'string', enum: ['hero', 'opponent', 'companion', 'narrator'] },
          voice: { type: 'string' },
          leftScore: { type: 'number' },
          rightScore: { type: 'number' },
          emotion: {
            type: 'object',
            properties: {
              eyebrowTilt: { type: 'number' },
              headDroop: { type: 'number' },
              shoulderSlump: { type: 'number' },
              breathingPace: { type: 'number' },
            },
          },
          puppetConfig: {
            type: 'object',
            properties: {
              role: { type: 'string' },
              outfit: { type: 'string' },
              hat: { type: 'string' },
              hair: { type: 'string' },
              beard: { type: 'string' },
              eyeStyle: { type: 'string' },
              browStyle: { type: 'string' },
              equipment: { type: 'string' },
              viewAngle: { type: 'string', enum: ['front', 'three_quarter', 'side', 'back'] },
              customHeadAssetId: { type: 'string' },
              customTorsoAssetId: { type: 'string' },
              customHipAssetId: { type: 'string' },
              customHandAssetId: { type: 'string' },
            },
          },
        },
        required: ['camera', 'action', 'narration'],
      },
    },
    neededAssets: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          assetRole: { type: 'string', enum: ['background', 'character', 'equipment', 'overlay'] },
          visualPrompt: { type: 'string' },
        },
        required: ['name', 'assetRole', 'visualPrompt'],
      },
    },
    captions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          start: { type: 'number' },
          end: { type: 'number' },
          text: { type: 'string' },
        },
        required: ['start', 'end', 'text'],
      },
    },
  },
  required: ['narrationScript', 'scenes'],
};

const FORGE_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    assetRole: { type: 'string', enum: ['equipment', 'character', 'background', 'overlay'] },
    category: { type: 'string', enum: ASSET_CATEGORIES },
    subCategory: { type: 'string' },
    anchor: {
      type: 'string',
      enum: [
        'primaryGrip',
        'supportGrip',
        'muzzlePoint',
        'handWorld',
        'headWorld',
        'torsoWorld',
        'saddleWorld',
        'bridleWorld',
        'groundWorld',
      ],
    },
    gripType: {
      type: 'string',
      enum: [
        'single_hand',
        'two_hand_rifle',
        'headwear',
        'outerwear',
        'back_pack',
        'ground_prop',
      ],
    },
    tags: { type: 'array', items: { type: 'string' } },
    description: { type: 'string' },
    reasoning: { type: 'string' },
    drawCode: { type: 'string' },
  },
  required: ['name', 'category', 'anchor', 'gripType', 'drawCode'],
};

export async function discoverOllamaModels(baseUrl = DEFAULT_OLLAMA_URL, timeoutMs = 2000) {
  const candidates = resolveOllamaUrls(baseUrl);
  let lastError = 'Ollama unreachable';

  for (const endpoint of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new Error(`Ollama timed out after ${Math.round(timeoutMs / 1000)}s`)),
      timeoutMs
    );
    try {
      const res = await fetch(`${endpoint}/api/tags`, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const contentType = String(res.headers.get('content-type') || '');
      if (contentType.includes('text/html')) throw new Error('HTML fallback');
      const data = await res.json();
      if (!data || !Array.isArray(data.models)) throw new Error('Invalid Ollama tags payload');
      const models = data.models
        .map((m) => String(m?.name || '').trim())
        .filter(Boolean);
      return { online: true, models, error: '' };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Ollama unreachable';
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    online: false,
    models: [],
    error: lastError,
  };
}

function parseStructuredJsonSafe(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Empty response from Ollama.');
  }
  const cleaned = rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const sliced = cleaned.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1');
        return JSON.parse(sliced);
      } catch {
        // fall through
      }
    }
    throw new Error('Invalid JSON structure in Ollama reply.');
  }
}

function sanitizePatch(rawObj, currentState, validIds) {
  const candidate =
    rawObj?.sceneState && typeof rawObj.sceneState === 'object' ? rawObj.sceneState : rawObj;
  if (!candidate || typeof candidate !== 'object') {
    throw new Error('Missing sceneState object in AI response.');
  }

  const patch = {};
  if (candidate.orientation === '9:16' || candidate.orientation === '16:9') {
    patch.orientation = candidate.orientation;
  }
  if (typeof candidate.mood === 'string' && VALID_MOODS.includes(candidate.mood)) {
    patch.mood = candidate.mood;
  }
  if (typeof candidate.storyTemplate === 'string' && STORY_TEMPLATES.includes(candidate.storyTemplate)) {
    patch.storyTemplate = candidate.storyTemplate;
  }
  if (typeof candidate.skinId === 'string' && candidate.skinId.trim()) {
    patch.skinId = candidate.skinId.trim();
  }
  if (typeof candidate.heroColor === 'string' && candidate.heroColor.trim()) {
    patch.heroColor = candidate.heroColor.trim().slice(0, 32);
  }
  if (typeof candidate.companionColor === 'string' && candidate.companionColor.trim()) {
    patch.companionColor = candidate.companionColor.trim().slice(0, 32);
  }
  if (candidate.heroScale !== undefined) {
    patch.heroScale = Number(clampNumber(candidate.heroScale, 0.75, 1.45, 1.0).toFixed(2));
  }
  if (candidate.companionScale !== undefined) {
    patch.companionScale = Number(clampNumber(candidate.companionScale, 0.75, 1.45, 1.0).toFixed(2));
  }
  if (
    candidate.companionPose === 'auto' ||
    candidate.companionPose === 'standing' ||
    candidate.companionPose === 'kneeling' ||
    candidate.companionPose === 'fallen' ||
    candidate.companionPose === 'mounted'
  ) {
    patch.companionPose = candidate.companionPose;
  }
  if (typeof candidate.twoFriendsMode === 'boolean') {
    patch.twoFriendsMode = candidate.twoFriendsMode;
  }
  if (
    candidate.sceneTheme === 'forest' ||
    candidate.sceneTheme === 'western' ||
    candidate.sceneTheme === 'city' ||
    candidate.sceneTheme === 'mountain' ||
    candidate.sceneTheme === 'ocean' ||
    candidate.sceneTheme === 'workshop' ||
    candidate.sceneTheme === 'market' ||
    candidate.sceneTheme === 'arena' ||
    candidate.sceneTheme === 'cyber' ||
    candidate.sceneTheme === 'cosmic'
  ) {
    patch.sceneTheme = candidate.sceneTheme;
  }
  if (
    candidate.animalEntrance === 'auto' ||
    candidate.animalEntrance === 'jump_in' ||
    candidate.animalEntrance === 'ambush_leap' ||
    candidate.animalEntrance === 'stalk'
  ) {
    patch.animalEntrance = candidate.animalEntrance;
  }
  if (
    candidate.heroEntrance === 'auto' ||
    candidate.heroEntrance === 'jump_in' ||
    candidate.heroEntrance === 'dash' ||
    candidate.heroEntrance === 'walk'
  ) {
    patch.heroEntrance = candidate.heroEntrance;
  }
  if (
    candidate.creatureType === 'auto' ||
    candidate.creatureType === 'beast' ||
    candidate.creatureType === 'ghost' ||
    candidate.creatureType === 'horse' ||
    candidate.creatureType === 'dog'
  ) {
    patch.creatureType = candidate.creatureType;
  }
  if (
    candidate.weaponMode === 'auto' ||
    candidate.weaponMode === 'longbow' ||
    candidate.weaponMode === 'shotgun' ||
    candidate.weaponMode === 'unarmed'
  ) {
    patch.weaponMode = candidate.weaponMode;
  }
  if (candidate.cameraShake !== undefined) {
    patch.cameraShake = Number(clampNumber(candidate.cameraShake, 0, 2.0, 1.0).toFixed(2));
  }
  if (candidate.sceneShotEdit && typeof candidate.sceneShotEdit === 'object') {
    patch.sceneShotEdit = candidate.sceneShotEdit;
  }
  if (candidate.duration !== undefined) {
    patch.duration = Number(clampNumber(candidate.duration, 6, 300, currentState.duration || 12).toFixed(1));
  }
  if (Array.isArray(candidate.enabledAssetIds)) {
    const filteredIds = candidate.enabledAssetIds
      .map((id) => String(id).trim())
      .filter((id) => validIds.has(id));
    if (filteredIds.length > 0) {
      patch.enabledAssetIds = filteredIds;
    }
  }
  for (const k of ['hasHorse', 'hasDog', 'hasLantern', 'hasBackpack', 'hasDroppedGear']) {
    if (typeof candidate[k] === 'boolean') patch[k] = candidate[k];
  }
  const speedVal = candidate.speedMultiplier ?? candidate.speed;
  if (speedVal !== undefined) {
    patch.speedMultiplier = Number(
      clampNumber(speedVal, 0.7, 1.4, currentState.speedMultiplier).toFixed(2)
    );
  }
  if (candidate.cameraZoom !== undefined) {
    patch.cameraZoom = Number(clampNumber(candidate.cameraZoom, 0.85, 1.35, 1.0).toFixed(2));
  }
  if (typeof candidate.captionEnabled === 'boolean') {
    patch.captionEnabled = candidate.captionEnabled;
  }
  if (
    candidate.captionStyle === 'bottom' ||
    candidate.captionStyle === 'center' ||
    candidate.captionStyle === 'bold'
  ) {
    patch.captionStyle = candidate.captionStyle;
  }
  return patch;
}

async function resolveActiveModel(baseUrl, requestedModel) {
  const clean = String(requestedModel || '').trim();
  if (clean && clean !== '__local__') return clean;
  const probed = await discoverOllamaModels(baseUrl, 28000);
  if (probed.online && probed.models.length > 0) {
    return probed.models[0];
  }
  throw new Error(
    probed.online
      ? 'No Ollama models installed. Run "ollama pull llama3.2:3b".'
      : `Ollama is offline at ${baseUrl}. Start Ollama and click Refresh.`
  );
}

function hasValidCloudAi(cloudAi) {
  return Boolean(cloudAi && typeof cloudAi.apiKey === 'string' && cloudAi.apiKey.trim().length > 6);
}

function getCloudModelName(cloudAi) {
  if (!cloudAi) return '';
  if (typeof cloudAi.model === 'string' && cloudAi.model.trim()) return cloudAi.model.trim();
  const prov = cloudAi.provider || 'gemini';
  if (prov === 'gemini') return 'gemini-flash-latest';
  if (prov === 'groq') return 'llama-3.3-70b-versatile';
  if (prov === 'openrouter') return 'qwen/qwen-2.5-coder-32b-instruct:free';
  return 'gpt-4o-mini';
}

async function callCloudStructured(cloudAi, messages, timeoutMs, temperature = 0.3, llmOptions = {}) {
  const apiKey = String(cloudAi.apiKey || '').trim();
  const prov = cloudAi.provider || 'gemini';
  const model = getCloudModelName(cloudAi);
  const maxTokens = clampNumber(llmOptions.cloudMaxTokens ?? llmOptions.numPredict, 256, 8192, 1600);
  const controller = new AbortController();
  const clampedCloudTimeout = Math.min(90000, Math.max(8000, timeoutMs));
  const timer = setTimeout(
    () => controller.abort(new Error(`Cloud AI timed out after ${Math.round(clampedCloudTimeout / 1000)}s`)),
    clampedCloudTimeout
  );

  try {
    if (prov === 'gemini') {
      const sysParts = messages
        .filter((m) => m.role === 'system')
        .map((m) => ({ text: String(m.content || '') }));
      const chatContents = messages
        .filter((m) => m.role !== 'system')
        .map((m) => {
          const parts = [{ text: String(m.content || '') }];
          if (Array.isArray(m.images)) {
            for (const img of m.images) {
              if (typeof img !== 'string' || !img.trim()) continue;
              const dataMatch = img.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
              if (dataMatch) {
                parts.push({ inlineData: { mimeType: dataMatch[1], data: dataMatch[2] } });
              } else if (!img.startsWith('http')) {
                parts.push({ inlineData: { mimeType: 'image/jpeg', data: img } });
              }
            }
          }
          return {
            role: m.role === 'assistant' ? 'model' : 'user',
            parts,
          };
        });
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const geminiInit = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          ...(sysParts.length > 0 ? { systemInstruction: { parts: sysParts } } : {}),
          contents: chatContents,
          generationConfig: {
            temperature,
            maxOutputTokens: Math.max(maxTokens, 3200),
            responseMimeType: 'application/json',
            ...(model.includes('2.5') ? { thinkingConfig: { thinkingBudget: 512 } } : {}),
          },
        }),
      };
      let res = await fetch(endpoint, geminiInit);
      for (let retry = 0; retry < 2 && (res.status === 503 || res.status === 429 || res.status === 502); retry++) {
        await new Promise((r) => setTimeout(r, 900 * (retry + 1)));
        res = await fetch(endpoint, geminiInit);
      }
      if (!res.ok) {
        const errTxt = await res.text().catch(() => '');
        throw new Error(`Gemini HTTP ${res.status} (${model})${errTxt ? `: ${errTxt.slice(0, 140)}` : ''}`);
      }
      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      return parseStructuredJsonSafe(rawText);
    }

    const defaultBase =
      prov === 'groq'
        ? 'https://api.groq.com/openai/v1'
        : prov === 'openrouter'
        ? 'https://openrouter.ai/api/v1'
        : 'https://api.openai.com/v1';
    const baseUrl = String(cloudAi.baseUrl || defaultBase).replace(/\/+$/, '');
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages,
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      throw new Error(`${prov} HTTP ${res.status} (${model})${errTxt ? `: ${errTxt.slice(0, 140)}` : ''}`);
    }
    const data = await res.json();
    const rawText = data?.choices?.[0]?.message?.content || '';
    return parseStructuredJsonSafe(rawText);
  } finally {
    clearTimeout(timer);
  }
}

const AI_RUNTIME_STORAGE_KEY = 'studio_ai_runtime_history_v1';
const aiRuntimeListeners = new Set();

function makeProviderRuntimeSlot(defaultLabel) {
  return {
    activeCount: 0,
    provider: '',
    providerLabel: defaultLabel,
    model: '',
    taskLabel: '',
    startedAt: 0,
    lastDurationMs: 0,
    totalDurationMs: 0,
    requestCount: 0,
    lastError: '',
    lastRunAt: 0,
  };
}

function loadSavedAiRuntime() {
  const base = {
    cloud: makeProviderRuntimeSlot('Gemini'),
    ollama: makeProviderRuntimeSlot('Ollama'),
    history: [],
  };
  if (typeof window === 'undefined') return base;
  try {
    const raw = window.localStorage.getItem(AI_RUNTIME_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (parsed?.cloud) {
      Object.assign(base.cloud, parsed.cloud, { activeCount: 0, startedAt: 0 });
    }
    if (parsed?.ollama) {
      Object.assign(base.ollama, parsed.ollama, { activeCount: 0, startedAt: 0 });
    }
    if (Array.isArray(parsed?.history)) {
      base.history = parsed.history.slice(0, 12);
    }
  } catch {
    // ignore storage read errors
  }
  return base;
}

const initialRuntime = loadSavedAiRuntime();
const aiRuntimeState = {
  activeCount: 0,
  provider: '',
  providerLabel: '',
  model: '',
  taskLabel: '',
  startedAt: 0,
  lastDurationMs: initialRuntime.cloud.lastDurationMs || initialRuntime.ollama.lastDurationMs || 0,
  totalDurationMs: (initialRuntime.cloud.totalDurationMs || 0) + (initialRuntime.ollama.totalDurationMs || 0),
  requestCount: (initialRuntime.cloud.requestCount || 0) + (initialRuntime.ollama.requestCount || 0),
  lastError: '',
  byProvider: {
    cloud: initialRuntime.cloud,
    ollama: initialRuntime.ollama,
  },
  history: initialRuntime.history,
};

function persistAiRuntime() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      AI_RUNTIME_STORAGE_KEY,
      JSON.stringify({
        cloud: aiRuntimeState.byProvider.cloud,
        ollama: aiRuntimeState.byProvider.ollama,
        history: aiRuntimeState.history.slice(0, 12),
      })
    );
  } catch {
    // ignore storage quota
  }
}

function formatProviderLabel(prov) {
  const p = String(prov || '').toLowerCase();
  if (p === 'gemini') return 'Gemini';
  if (p === 'openai' || p === 'openai_compat') return 'OpenAI';
  if (p === 'openrouter') return 'OpenRouter';
  if (p === 'groq') return 'Groq';
  if (p === 'ollama') return 'Ollama';
  return p ? p.charAt(0).toUpperCase() + p.slice(1) : 'Local Engine';
}

function notifyAiRuntimeListeners() {
  const snap = getAiRuntimeStatus();
  for (const fn of aiRuntimeListeners) {
    try {
      fn(snap);
    } catch {
      // ignore listener errors
    }
  }
}

export function getAiRuntimeStatus() {
  return {
    ...aiRuntimeState,
    byProvider: {
      cloud: { ...aiRuntimeState.byProvider.cloud },
      ollama: { ...aiRuntimeState.byProvider.ollama },
    },
    history: aiRuntimeState.history.slice(),
  };
}

export function clearAiRuntimeHistory() {
  aiRuntimeState.lastDurationMs = 0;
  aiRuntimeState.totalDurationMs = 0;
  aiRuntimeState.requestCount = 0;
  aiRuntimeState.lastError = '';
  aiRuntimeState.byProvider.cloud = makeProviderRuntimeSlot('Gemini');
  aiRuntimeState.byProvider.ollama = makeProviderRuntimeSlot('Ollama');
  aiRuntimeState.history = [];
  persistAiRuntime();
  notifyAiRuntimeListeners();
}

export function subscribeAiRuntimeStatus(listener) {
  if (typeof listener !== 'function') return () => {};
  aiRuntimeListeners.add(listener);
  try {
    listener(getAiRuntimeStatus());
  } catch {
    // ignore
  }
  return () => {
    aiRuntimeListeners.delete(listener);
  };
}

function beginAiRuntimeTrack(provider, model, taskLabel) {
  const now = Date.now();
  const normProv = String(provider || 'ollama').toLowerCase();
  const label = formatProviderLabel(normProv);
  const bucket = normProv === 'ollama' ? 'ollama' : 'cloud';
  const slot = aiRuntimeState.byProvider[bucket];

  if (aiRuntimeState.activeCount === 0) {
    aiRuntimeState.startedAt = now;
  }
  aiRuntimeState.activeCount += 1;
  aiRuntimeState.provider = normProv;
  aiRuntimeState.providerLabel = label;
  aiRuntimeState.model = String(model || '').trim();
  aiRuntimeState.taskLabel = String(taskLabel || 'AI Request');
  aiRuntimeState.lastError = '';

  if (slot.activeCount === 0) {
    slot.startedAt = now;
  }
  slot.activeCount += 1;
  slot.provider = normProv;
  slot.providerLabel = label;
  slot.model = String(model || '').trim();
  slot.taskLabel = String(taskLabel || 'AI Request');
  slot.lastError = '';

  notifyAiRuntimeListeners();
  return { callStartedAt: now, bucket, provider: normProv, providerLabel: label, model: slot.model, taskLabel: slot.taskLabel };
}

function endAiRuntimeTrack(token, err = null) {
  const finishedAt = Date.now();
  const elapsed = Math.max(0, finishedAt - (token?.callStartedAt || finishedAt));
  const bucket = token?.bucket === 'ollama' ? 'ollama' : 'cloud';
  const slot = aiRuntimeState.byProvider[bucket];

  aiRuntimeState.activeCount = Math.max(0, aiRuntimeState.activeCount - 1);
  aiRuntimeState.lastDurationMs = elapsed;
  aiRuntimeState.totalDurationMs += elapsed;
  aiRuntimeState.requestCount += 1;
  if (aiRuntimeState.activeCount === 0) {
    aiRuntimeState.startedAt = 0;
  }

  slot.activeCount = Math.max(0, slot.activeCount - 1);
  slot.lastDurationMs = elapsed;
  slot.totalDurationMs += elapsed;
  slot.requestCount += 1;
  slot.lastRunAt = finishedAt;
  if (slot.activeCount === 0) {
    slot.startedAt = 0;
  }

  const errMsg = err ? String(err instanceof Error ? err.message : err).slice(0, 140) : '';
  if (errMsg) {
    aiRuntimeState.lastError = errMsg;
    slot.lastError = errMsg;
  }

  aiRuntimeState.history = [
    {
      id: `${finishedAt}_${Math.random().toString(36).slice(2, 6)}`,
      bucket,
      provider: token?.provider || bucket,
      providerLabel: token?.providerLabel || formatProviderLabel(bucket),
      model: token?.model || '',
      taskLabel: token?.taskLabel || 'AI Request',
      durationMs: elapsed,
      ok: !err,
      error: errMsg,
      finishedAt,
    },
    ...aiRuntimeState.history,
  ].slice(0, 12);

  persistAiRuntime();
  notifyAiRuntimeListeners();
}

async function callOllamaStructured(
  baseUrl,
  model,
  messages,
  schemaObj,
  timeoutMs,
  temperature = 0.2,
  llmOptions = {}
) {
  if (hasValidCloudAi(llmOptions.cloudAi)) {
    const cloudProv = llmOptions.cloudAi.provider || 'gemini';
    const cloudModel = getCloudModelName(llmOptions.cloudAi);
    const token = beginAiRuntimeTrack(cloudProv, cloudModel, llmOptions.taskLabel || 'Cloud AI Request');
    try {
      const res = await callCloudStructured(llmOptions.cloudAi, messages, timeoutMs, temperature, llmOptions);
      endAiRuntimeTrack(token, null);
      return res;
    } catch (err) {
      endAiRuntimeTrack(token, err);
      if (llmOptions.allowFailover === true && baseUrl) {
        try {
          const fallbackModel = await resolveActiveModel(baseUrl, model);
          if (fallbackModel) {
            return await callOllamaStructured(baseUrl, fallbackModel, messages, schemaObj, timeoutMs, temperature, {
              ...llmOptions,
              cloudAi: undefined,
              allowFailover: false,
              taskLabel: `${llmOptions.taskLabel || 'AI'} (Failover → Ollama)`,
            });
          }
        } catch {
          // fall through and rethrow original cloud error
        }
      }
      throw err;
    }
  }

  if (llmOptions.storyTask === true && /\b(1b|1\.5b|2b|3b|mini)\b/i.test(String(model || ''))) {
    throw new Error(`Cloud AI is required for story/script generation (local 3B model "${model}" is disabled for stories).`);
  }

  const token = beginAiRuntimeTrack('ollama', model, llmOptions.taskLabel || 'Ollama Request');
  const candidates = resolveOllamaUrls(baseUrl);
  const numCtx = clampNumber(llmOptions.numCtx, 512, 8192, 2048);
  const numPredict = clampNumber(llmOptions.numPredict, 128, 3600, 900);
  let lastError = new Error('Ollama unreachable');

  for (const endpoint of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new Error(`Ollama timed out after ${Math.round(timeoutMs / 1000)}s`)),
      timeoutMs
    );
    try {
      let response = await fetch(`${endpoint}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          stream: false,
          keep_alive: '15m',
          format: schemaObj,
          options: {
            temperature,
            num_ctx: numCtx,
            num_predict: numPredict,
            repeat_penalty: 1.18,
            repeat_last_n: 128,
          },
          messages,
        }),
      });
      if (!response.ok && schemaObj !== 'json') {
        response = await fetch(`${endpoint}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            stream: false,
            keep_alive: '15m',
            format: 'json',
            options: {
              temperature,
              num_ctx: numCtx,
              num_predict: numPredict,
              repeat_penalty: 1.18,
              repeat_last_n: 128,
            },
            messages,
          }),
        });
      }
      if (!response.ok) {
        const errTxt = await response.text().catch(() => '');
        throw new Error(`HTTP ${response.status}${errTxt ? `: ${errTxt.slice(0, 120)}` : ''}`);
      }
      const contentType = String(response.headers.get('content-type') || '');
      if (contentType.includes('text/html')) {
        throw new Error('Proxy unavailable');
      }
      const data = await response.json();
      const rawContent = data?.message?.content ?? data?.response ?? '';
      const parsedOut = parseStructuredJsonSafe(rawContent);
      endAiRuntimeTrack(token, null);
      return parsedOut;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err || 'Ollama error'));
      if (lastError.name === 'AbortError') break;
    } finally {
      clearTimeout(timer);
    }
  }

  endAiRuntimeTrack(token, lastError);
  if (llmOptions.allowFailover !== false && hasValidCloudAi(llmOptions.fallbackCloudAi)) {
    return await callOllamaStructured(baseUrl, model, messages, schemaObj, timeoutMs, temperature, {
      ...llmOptions,
      cloudAi: llmOptions.fallbackCloudAi,
      fallbackCloudAi: undefined,
      allowFailover: false,
      taskLabel: `${llmOptions.taskLabel || 'AI'} (Failover → Cloud)`,
    });
  }
  throw lastError;
}

/**
 * Mode 2 (Video Editor): Fast scene & video parameter director.
 */
export async function directSceneWithAI(prompt, currentState, options = {}) {
  const tStart = performance.now();
  const thoughts = [];
  const trimmed = String(prompt || '').trim();
  const catalog = Array.isArray(options.assetCatalog) && options.assetCatalog.length
    ? options.assetCatalog
    : getAssetCatalog();

  if (!trimmed) {
    const emptyRes = parsePromptLocally('', currentState, catalog);
    return { ...emptyRes, thoughts: [], thoughtSec: 0 };
  }

  const tParse0 = performance.now();
  const quickLocal = parsePromptLocally(trimmed, currentState, catalog);
  thoughts.push({
    title: 'Analyzed scene context & asset catalog',
    detail: `${catalog.length} library asset(s) indexed`,
    ms: Number((performance.now() - tParse0).toFixed(1)),
  });

  if (quickLocal.action === 'reset' || quickLocal.action === 'undo' || quickLocal.action === 'export') {
    return {
      ...quickLocal,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }

  const toolResult = resolveStructuredEditIntent(trimmed, currentState, catalog);
  if (toolResult) {
    thoughts.push({
      title: `Executed Edit Tool: ${toolResult.tool}`,
      detail: toolResult.reply,
      ms: Number((performance.now() - tParse0).toFixed(1)),
    });
    return {
      action: 'patch',
      patch: toolResult.patch,
      reply: toolResult.reply,
      source: 'fallback',
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }

  if (options.forceLocal) {
    thoughts.push({
      title: 'Matched deterministic editor rules',
      detail: quickLocal.reply,
      ms: Number((performance.now() - tParse0).toFixed(1)),
    });
    return {
      ...quickLocal,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }

  const baseUrl = String(options.baseUrl || DEFAULT_OLLAMA_URL).replace(/\/+$/, '');
  const timeoutMs = clampNumber(options.timeoutMs, 1500, 90000, 45000);
  const validIds = new Set(catalog.map((a) => a.id));

  const assetSummary = catalog.map((a) => ({
    id: a.id,
    name: a.name,
    category: a.category,
    tags: a.tags,
  }));

  const allActiveIds = Array.from(
    new Set([
      ...(currentState.enabledAssetIds || []),
      ...((currentState.sceneShots || []).flatMap((sh) => [
        ...(sh?.activeAssetIds || []),
        ...((sh?.actors || []).map((a) => a?.assetId).filter(Boolean)),
      ])),
    ])
  );
  const catalogById = new Map(catalog.map((a) => [a.id, a]));
  const activeAssetDetails = allActiveIds.map((id) => {
    const a = catalogById.get(id);
    return a ? `${id} (${a.name})` : id;
  });

  const systemPrompt = [
    'You are the Video Editor AI for Studio, a procedural 2D animation studio.',
    `Asset Library: ${JSON.stringify(assetSummary)}`,
    `Currently Active Assets (global + per-scene): ${JSON.stringify(activeAssetDetails)}`,
    `Available templates: ${STORY_TEMPLATES.join(', ')}`,
    'Animation Choreography Controls you can update in sceneState:',
    '- animalEntrance: "jump_in" | "ambush_leap" | "stalk" | "auto" (use "jump_in" when user wants an animal/creature/dog to jump/leap into the frame initially)',
    '- heroEntrance: "jump_in" | "dash" | "walk" | "auto"',
    '- creatureType: "beast" | "ghost" | "horse" | "dog" | "auto"',
    '- weaponMode: "longbow" | "shotgun" | "unarmed" | "auto"',
    '- sceneTheme: "forest" | "western" | "city" | "arena" | "cyber" | "cosmic" | "market" | "workshop"',
    '- cameraShake: 0..2.0, cameraZoom: 0.85..1.35, speedMultiplier: 0.7..1.4',
    '- sceneShotEdit: { scene: number, camera: "wide_establishing"|"hero_closeup"|"opponent_closeup"|"action_tracking"|"impact_closeup"|"victory_wide"|"blueprint_xray", action?: string }',
    '- To add or remove assets cleanly, return enabledAssetIds OR addAssetIds / removeAssetIds (and you may also reference the exact timestamp/scene from `scenes` below).',
    `Current sceneState: ${JSON.stringify({
      orientation: currentState.orientation,
      mood: currentState.mood,
      sceneTheme: currentState.sceneTheme,
      storyTemplate: currentState.storyTemplate,
      enabledAssetIds: allActiveIds,
      animalEntrance: currentState.animalEntrance || 'auto',
      heroEntrance: currentState.heroEntrance || 'auto',
      creatureType: currentState.creatureType || 'auto',
      weaponMode: currentState.weaponMode || 'auto',
      speedMultiplier: currentState.speedMultiplier,
      cameraZoom: currentState.cameraZoom,
      captionEnabled: currentState.captionEnabled,
      captionStyle: currentState.captionStyle,
      scenes: Array.isArray(currentState.sceneShots)
        ? currentState.sceneShots.map((s) => `S${s.scene}[${Number(s.start || 0).toFixed(1)}s-${Number(s.end || 0).toFixed(1)}s]:${s.camera}(${s.title || s.action})`)
        : [],
    })}`,
    'Return ONLY valid JSON with non-empty sceneState changes matching the user edit: { "reply": "Short human summary of the changes applied", "sceneState": { ...only updated fields... } }.',
  ].join('\n');

  const historyMsgs = Array.isArray(options.history)
    ? options.history
        .slice(-6)
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.text)
        .map((m) => ({ role: m.role, content: String(m.text) }))
    : [];

  const tLlm0 = performance.now();
  const useCloud = hasValidCloudAi(options.cloudAi);
  let model = useCloud ? getCloudModelName(options.cloudAi) : String(options.model || '');
  try {
    if (!useCloud) {
      model = await resolveActiveModel(baseUrl, options.model);
    }
    const parsed = await callOllamaStructured(
      baseUrl,
      model,
      [{ role: 'system', content: systemPrompt }, ...historyMsgs, { role: 'user', content: trimmed }],
      SCENE_SCHEMA,
      timeoutMs,
      0.2,
      { cloudAi: options.cloudAi, cloudMaxTokens: 900 }
    );
    const rawPatch = sanitizePatch(parsed, currentState, validIds);
    // When deterministic local asset add/remove commands matched (e.g. "use Western Riding Horse" or "remove superman"),
    // never let the LLM overwrite enabledAssetIds with a stale or partial array.
    if (quickLocal?.patch?.addAssetIds || quickLocal?.patch?.removeAssetIds) {
      delete rawPatch.enabledAssetIds;
    }
    // Merge deterministic local rules with Ollama's patch so explicit commands like "+ Dog",
    // "make animal jump in", "Bold Captions", or shot edits are always honored cleanly.
    const patch = {
      ...rawPatch,
      ...(quickLocal.patch || {}),
    };
    if (rawPatch.enabledAssetIds && quickLocal.patch?.addAssetIds) {
      patch.enabledAssetIds = Array.from(
        new Set([...rawPatch.enabledAssetIds, ...quickLocal.patch.addAssetIds])
      );
    }

    const patchKeys = Object.keys(patch);
    if (patchKeys.length === 0) {
      thoughts.push({
        title: `Analyzed edit via Ollama (${model}) — no matching scene parameter changed`,
        detail: 'Returned empty patch rather than faking an edit.',
        ms: Number((performance.now() - tLlm0).toFixed(1)),
      });
      return {
        action: 'noop',
        patch: {},
        reply: 'No scene parameters matched that phrasing cleanly. Try specifying the animal jump ("make beast jump into frame"), camera angle ("make scene 2 hero closeup"), weapon ("use longbow"), mood, or asset.',
        source: 'ollama',
        model,
        thoughts,
        thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
      };
    }

    const reply =
      Object.keys(quickLocal.patch || {}).length > 0
        ? quickLocal.reply
        : typeof parsed?.reply === 'string' && parsed.reply.trim() && !/^concise confirmation$/i.test(parsed.reply.trim())
        ? parsed.reply.trim()
        : `Updated scene (${patchKeys.join(', ')}) via ${model}.`;

    thoughts.push({
      title: `Edited scene via Ollama (${model})`,
      detail: `Updated ${patchKeys.join(', ')}`,
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });

    return {
      action: 'patch',
      patch,
      reply,
      source: 'ollama',
      model,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  } catch (err) {
    const reason =
      err && err.name === 'AbortError'
        ? `Ollama timed out (${Math.round(timeoutMs / 1000)}s)`
        : err instanceof Error
        ? err.message
        : 'Ollama offline';
    const hasQuickPatch = Object.keys(quickLocal.patch || {}).length > 0;
    thoughts.push({
      title: hasQuickPatch
        ? `${reason}; applied direct stage control`
        : `${reason}`,
      detail: hasQuickPatch
        ? quickLocal.reply
        : 'Ensure Ollama is running and click Refresh in AI Studio.',
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });

    if (hasQuickPatch) {
      return {
        ...quickLocal,
        fallbackReason: reason,
        thoughts,
        thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
      };
    }

    return {
      action: 'noop',
      patch: {},
      reply: `Could not reach Ollama (${reason}). Make sure Ollama is running and select your installed model.`,
      source: 'fallback',
      fallbackReason: reason,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }
}

const BARE_ACTION_LABEL_RE = /^(look\s+up\s+shocked|guard\s+up|sprint\s+forward|leap\s+strike|lift\s+relic|victory\s+pose|advance\s+forward|lock\s+target|clash\s+strike|fire\s+attack|draw\s+bow|glide\s+overhead|lift\s+lantern|celebrate|setup|grind|payoff\s+reversal|scene\s*\d+)$/i;

function normalizeSceneDialogue(sceneRaw, spokenText) {
  const rawSpeaker = String(sceneRaw?.speaker || sceneRaw?.character || '').trim().toLowerCase();
  const rawExplicitDialogue = String(sceneRaw?.speechBubble || sceneRaw?.dialogue || sceneRaw?.line || '').trim();
  const explicitDialogue = BARE_ACTION_LABEL_RE.test(rawExplicitDialogue) ? '' : rawExplicitDialogue;
  const rawText = String(spokenText || '').trim();
  const text = BARE_ACTION_LABEL_RE.test(rawText) ? '' : rawText;

  const mapSpeakerRole = (label) => {
    if (!label) return '';
    if (label === 'hero' || label === 'protagonist' || label === 'left' || /\b(ranger|knight|hero|traveler|courier|ember|boy|girl)\b/.test(label)) {
      return 'hero';
    }
    if (label === 'opponent' || label === 'villain' || label === 'right' || /\b(dragon|beast|monster|enemy|boss|shadow|rival|ghost|demon|drone|villain)\b/.test(label)) {
      return 'opponent';
    }
    if (label === 'companion' || /\b(friend|ally|partner|companion|mother|guide)\b/.test(label)) {
      return 'companion';
    }
    if (label === 'narrator') return 'narrator';
    return '';
  };

  let speaker = mapSpeakerRole(rawSpeaker);
  let speechBubble = explicitDialogue;
  let cleanedSpoken = text;

  // Detect "Speaker: dialogue text" prefix when explicit speaker/dialogue wasn't passed
  const colonMatch = text.match(/^([A-Za-z][A-Za-z0-9 _-]{1,22}):\s*(.+)$/);
  if (colonMatch) {
    const inferredRole = mapSpeakerRole(colonMatch[1].toLowerCase());
    if (inferredRole && inferredRole !== 'narrator') {
      if (!speaker) speaker = inferredRole;
      cleanedSpoken = colonMatch[2].trim();
      if (!speechBubble) speechBubble = cleanedSpoken;
    }
  } else if (speaker && speaker !== 'narrator' && !speechBubble && cleanedSpoken) {
    // Use concise spoken line as the speech bubble when speaker is a character
    speechBubble = cleanedSpoken;
  }

  const cleanVoice = typeof sceneRaw?.voice === 'string' && sceneRaw.voice.trim() ? sceneRaw.voice.trim() : undefined;
  return {
    speaker: speaker || undefined,
    speechBubble: speechBubble ? speechBubble.slice(0, 120) : undefined,
    cleanedSpoken,
    voice: cleanVoice,
  };
}

function parseStructuredScreenplayToObj(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  const sceneHeaderRe = /(?:^|\s+)SCENE\s+(\d+)\s*(?:[—–\-:]+\s*([^(\n]{2,64}?))?\s*(?:\(\s*(\d+(?:\.\d+)?)\s*(?:[–\-]|to)\s*(\d+(?:\.\d+)?)\s*s?\s*\)|(?:\r?\n))/gi;
  const matches = [];
  let m;
  while ((m = sceneHeaderRe.exec(text)) !== null) {
    matches.push({
      index: m.index,
      headerEnd: m.index + m[0].length,
      num: Number(m[1]),
      subtitle: String(m[2] || '').trim(),
      start: m[3] !== undefined ? Number(m[3]) : undefined,
      end: m[4] !== undefined ? Number(m[4]) : undefined,
    });
  }
  if (matches.length < 2) return null;

  const titleMatch = text.match(/TITLE\s*:\s*([^\n]+?)(?=\s+(?:DURATION|ORIENTATION|FPS|STYLE|VOICEOVER|MUSIC|CAPTIONS|CAPTION_STYLE|TITLE_CARD|BUBBLES|AI_DIORAMA|VISUAL_ONLY|ENDING_QUOTE)\s*:|\s+SCENE\s+1\b|\r?\n|$)/i);
  const durMatch = text.match(/DURATION\s*:\s*(?:(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s)?|(auto))\b/i);
  const oriMatch = text.match(/ORIENTATION\s*:\s*(9:16|16:9)/i);
  const fpsMatch = text.match(/FPS\s*:\s*(24|30|60)\b/i);
  const styleMatch = text.match(/STYLE\s*:\s*([a-z0-9_]+)/i);
  const quoteMatch = text.match(/ENDING_QUOTE\s*:\s*([^\n]+?)(?=\s+SCENE\s+1\b|\r?\n|$)/i);
  const parseOnOff = (re) => {
    const m = text.match(re);
    if (!m) return undefined;
    return /^(on|true|yes|1)$/i.test(m[1].trim());
  };
  const optVoiceover = parseOnOff(/\bVOICEOVER\s*:\s*(ON|OFF|TRUE|FALSE|YES|NO)\b/i);
  const optMusic = parseOnOff(/\bMUSIC\s*:\s*(ON|OFF|TRUE|FALSE|YES|NO)\b/i);
  const optCaptions = parseOnOff(/\bCAPTIONS\s*:\s*(ON|OFF|TRUE|FALSE|YES|NO)\b/i);
  const optTitleCard = parseOnOff(/\b(?:TITLE_CARD|TITLE_OVERLAY)\s*:\s*(ON|OFF|TRUE|FALSE|YES|NO)\b/i);
  const optBubbles = parseOnOff(/\b(?:BUBBLES|SPEECH_BUBBLES)\s*:\s*(ON|OFF|TRUE|FALSE|YES|NO)\b/i);
  const optAiDiorama = parseOnOff(/\b(?:AI_DIORAMA|AI_STAGE)\s*:\s*(ON|OFF|TRUE|FALSE|YES|NO)\b/i);
  const optVisualOnly = parseOnOff(/\bVISUAL_ONLY\s*:\s*(ON|OFF|TRUE|FALSE|YES|NO)\b/i);
  const optAutoMp4 = parseOnOff(/\bAUTO_MP4\s*:\s*(ON|OFF|TRUE|FALSE|YES|NO)\b/i);
  const capStyleMatch = text.match(/\bCAPTION_STYLE\s*:\s*(bold|bottom|center)\b/i);
  const optCaptionStyle = capStyleMatch ? capStyleMatch[1].toLowerCase() : undefined;
  const title = titleMatch
    ? titleMatch[1].replace(/[\u{1F300}-\u{1FAFF}]/gu, '').trim() || titleMatch[1].trim()
    : 'Structured Story';

  const scenes = matches.map((cur, idx) => {
    const nextIdx = idx + 1 < matches.length ? matches[idx + 1].index : text.length;
    const rawBody = text.slice(cur.headerEnd, nextIdx);
    const sfxInline = rawBody.match(/\[SFX\s*:\s*([^\]]+)\]/i);
    const cameraInline = `${cur.subtitle || ''} ${rawBody}`.match(/\[CAMERA\s*:\s*([a-z0-9_]+)\s*\]/i);
    const cleanedBody = rawBody
      .replace(/\[(?:SFX|CAMERA)\s*:\s*[^\]]+\]/gi, '')
      .replace(/\b(?:TITLE|DURATION|ORIENTATION|FPS|STYLE|VOICEOVER|MUSIC|CAPTIONS|CAPTION_STYLE|TITLE_CARD|TITLE_OVERLAY|BUBBLES|SPEECH_BUBBLES|AI_DIORAMA|AI_STAGE|VISUAL_ONLY|AUTO_MP4|ENDING_QUOTE)\s*:[^\n]*/gi, '')
      .trim();

    // Match VISUAL: / VOICE: cleanly even if newlines were collapsed into spaces
    const visMatch = cleanedBody.match(/(?:^|\s)VISUAL\s*:\s*([\s\S]*?)(?=(?:\s+(?:VOICE|VOICEOVER|NARRATION|SPOKEN|DIALOGUE)\s*:)|$)/i);
    const voiceMatch = cleanedBody.match(/(?:^|\s)(?:VOICE|VOICEOVER|NARRATION|SPOKEN)\s*:\s*([\s\S]*?)(?=(?:\s+(?:VISUAL|SFX)\s*:)|$)/i);

    const flatBody = cleanedBody.replace(/\s+/g, ' ').trim();
    const visualDir = (visMatch ? visMatch[1] : flatBody)
      .replace(/\[(character|equipment|background|overlay|prop)\]/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    let spokenDir = '';
    if (voiceMatch) {
      const rawVoice = voiceMatch[1]
        .replace(/\[(character|equipment|background|overlay|prop|sfx:[^\]]*)\]/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      spokenDir = /^(none|silent|no voice|n\/a|-)$/i.test(rawVoice) ? '' : rawVoice;
    } else {
      // Clean accidental internal asset descriptors ("— Heavy Armored Golem", " Background", "[character]")
      spokenDir = flatBody
        .replace(/\[(character|equipment|background|overlay|prop)\]/gi, '')
        .replace(/\s+[—–-]\s+Heavy\s+Armored\s+Golem(?='s|\b)/gi, '')
        .replace(/\bMoonlit\s+Woodland\s+Clearing\s+Background\b/gi, 'moonlit clearing')
        .replace(/\bBackground\b/g, 'clearing')
        .replace(/\s+/g, ' ')
        .trim();
    }

    const low = `${cur.subtitle} ${visualDir}`.toLowerCase();
    const start = Number.isFinite(cur.start) ? cur.start : idx * 8;
    const end = Number.isFinite(cur.end) ? cur.end : start + 8;
    const bgTheme = /\b(forest|trees|woods|glade|woodland|clearing)\b/.test(low) && !/\btown\b/.test(low)
      ? 'forest'
      : /\b(saloon|western|cowboy|outlaw|outlaws|gunslinger|frontier|horseback|wagon|dusty\s+(?:trail|road|street|town))\b/.test(low)
      ? 'western'
      : /\b(shop|store|counter|shopkeeper|market|bazaar|stall|candlelit)\b/.test(low)
      ? 'market'
      : /\b(city|alley|skyscraper|metropolis|downtown|streetlamp)\b/.test(low)
      ? 'city'
      : /\b(space|cosmos|sun|orbit)\b/.test(low)
      ? 'cosmic'
      : undefined;
    const sfxTypes = sfxInline
      ? sfxInline[1].split(/[,;]+/).map((x) => x.trim().toLowerCase().replace(/\s+/g, '_')).filter(Boolean)
      : [];
    const explicitCam = cameraInline ? cameraInline[1].trim().toLowerCase() : '';
    const cleanSubtitle = String(cur.subtitle || '').replace(/\[CAMERA\s*:\s*[^\]]+\]/gi, '').trim();
    const isBlueprintText = /\b(blueprint\s+x-?ray|x-?ray\s+cutaway|pin\s+on\s+a?\s*balloon)\b/i.test(`${cleanSubtitle} ${visualDir}`);
    return {
      scene: cur.num || idx + 1,
      role: idx === 0 ? 'hook' : idx === matches.length - 1 ? 'payoff_and_cta' : idx === matches.length - 2 ? 'climax' : 'build_up',
      start_seconds: start,
      end_seconds: end,
      hook_line: cleanSubtitle || `Scene ${idx + 1}`,
      visual_direction: visualDir.replace(/\[CAMERA:[^\]]*\]/gi, '').trim() || cleanSubtitle,
      voiceover: spokenDir,
      ...(explicitCam ? { camera: explicitCam } : isBlueprintText ? { camera: 'blueprint_xray' } : {}),
      ...(bgTheme ? { bgTheme } : {}),
      ...(sfxTypes.length > 0 ? { sfxEvents: sfxTypes.map((tp, sIdx) => ({ tPct: 0.15 + sIdx * 0.35, type: tp, intensity: 0.85 })) } : {}),
    };
  });

  // Smart Script-Based Duration: understand spoken word count & scene count so TTS never cuts off at 12s!
  const explicitDurRaw = durMatch && durMatch[1] ? Number(durMatch[1]) : undefined;
  const totalSpokenWords = scenes
    .map((sc) => String(sc.voiceover || '').trim())
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;
  const estimatedSpeechDur = Math.max(15, Math.ceil(totalSpokenWords / 2.25 + scenes.length * 0.8));
  const durationBuckets = [15, 30, 45, 60, 90, 120, 180, 240, 300];
  const snapDur = (sec) => durationBuckets.find((b) => b >= sec) || 300;
  let resolvedDur = explicitDurRaw;
  if (!Number.isFinite(resolvedDur) || resolvedDur <= 0) {
    resolvedDur = snapDur(estimatedSpeechDur);
  } else if (resolvedDur <= 15 && totalSpokenWords >= 32 && estimatedSpeechDur > resolvedDur * 1.25) {
    resolvedDur = snapDur(estimatedSpeechDur);
  }

  // Proportionally expand scene end/start times if duration was auto-sized upward beyond original scene timestamps
  const maxRawEnd = scenes.reduce((mx, sc) => Math.max(mx, sc.end_seconds || 0), 0);
  if (maxRawEnd > 0 && resolvedDur > maxRawEnd + 1) {
    const scaleFactor = resolvedDur / maxRawEnd;
    for (const sc of scenes) {
      sc.start_seconds = Number((sc.start_seconds * scaleFactor).toFixed(2));
      sc.end_seconds = Number((sc.end_seconds * scaleFactor).toFixed(2));
    }
  }

  const hasQuotedDialogue = scenes.some((sc) => /"[^"]{2,100}"/.test(`${sc.visual_direction || ''} ${sc.voiceover || ''}`));
  const resolvedVisualOnly = optVisualOnly !== undefined ? optVisualOnly : (optVoiceover === false || totalSpokenWords === 0);
  const resolvedVoiceover = optVoiceover !== undefined ? optVoiceover : !resolvedVisualOnly;
  const autoSettings = {
    enableVoiceover: resolvedVoiceover,
    enableMusic: optMusic !== undefined ? optMusic : true,
    enableCaptions: optCaptions !== undefined ? optCaptions : (resolvedVoiceover || resolvedVisualOnly),
    ...(optCaptionStyle ? { captionStyle: optCaptionStyle } : resolvedVisualOnly ? { captionStyle: 'bold' } : {}),
    enableTitleOverlay: optTitleCard !== undefined ? optTitleCard : false,
    enableSpeechBubbles: optBubbles !== undefined ? optBubbles : hasQuotedDialogue,
    enableAiStage: optAiDiorama !== undefined ? optAiDiorama : true,
    visualOnly: resolvedVisualOnly,
    ...(optAutoMp4 !== undefined ? { autoExportMp4: optAutoMp4 } : {}),
  };

  return {
    title,
    fps: fpsMatch ? Number(fpsMatch[1]) : 60,
    ...(oriMatch ? { orientation: oriMatch[1] } : {}),
    ...(styleMatch ? { visualStyle: styleMatch[1].toLowerCase() } : { visualStyle: 'edutainment_cutout' }),
    ...(quoteMatch ? { endingQuote: quoteMatch[1].trim() } : {}),
    autoSettings,
    total_duration_seconds: resolvedDur,
    scenes,
  };
}

export function parseDirectStoryJsonPrompt(promptText, currentState = null) {
  const raw = String(promptText || '').trim();
  if (!raw) return null;

  let obj = null;
  if (raw.includes('{') || raw.includes('[')) {
    let cleaned = raw
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        obj = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        obj = null;
      }
    }
  }
  if (!obj) {
    obj = parseStructuredScreenplayToObj(raw);
  }
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.scenes) || obj.scenes.length === 0) {
    return null;
  }

  const title =
    (typeof obj.title === 'string' && obj.title.trim()) ||
    'Custom JSON Story';
  const rawScenes = obj.scenes.slice(0, 14);
  const fullSummaryText = [
    title,
    obj.sceneTheme || '',
    obj.setPreset || '',
    obj.pacing_notes?.tone || '',
    ...rawScenes.map((s) =>
      `${s?.title || ''} ${s?.hook_line || ''} ${s?.visual_direction || s?.visualCue || ''} ${s?.voice || s?.voiceover || s?.narration || s?.captionText || s?.caption || ''} ${s?.sceneTheme || ''} ${s?.setPreset || ''}`
    ),
  ]
    .join(' ')
    .toLowerCase();

  const isWesternSummary = /\b(cowboy|western|outlaw|outlaws|gunslinger|saloon|frontier|dusty\s+trail|horseback)\b/.test(fullSummaryText);
  const isOceanPirateSummary = /\b(pirate|galleon|vessel|cannon|ship|ocean|sea|navy|sailboat|rigging)\b/.test(fullSummaryText);
  const mood = VALID_MOODS.includes(obj.mood)
    ? obj.mood
    : isWesternSummary && !/\b(ghost|vampire|zombie|haunted|halloween|demon)\b/.test(fullSummaryText)
    ? 'sunset_isolation'
    : /\b(dragon|ash|dark|scorched|horror|monster|shadow|night|blood|roar|ember)\b/.test(fullSummaryText)
    ? 'horror'
    : isOceanPirateSummary
    ? /\b(ghost|fog|foggy|haunted|storm|abandoned|mist)\b/.test(fullSummaryText)
      ? 'rainy_streetlamp'
      : 'sunset_isolation'
    : /\b(magic|glow|fairy|portal|crystal|arcane|fantasy|enchant)\b/.test(fullSummaryText)
    ? 'fantasy'
    : /\b(rain|streetlamp|neon)\b/.test(fullSummaryText)
    ? 'rainy_streetlamp'
    : currentState?.mood || 'forest_calm';

  const sceneTheme =
    obj.sceneTheme === 'arena' ||
    obj.sceneTheme === 'cyber' ||
    obj.sceneTheme === 'cosmic' ||
    obj.sceneTheme === 'workshop' ||
    obj.sceneTheme === 'market' ||
    obj.sceneTheme === 'western' ||
    obj.sceneTheme === 'city' ||
    obj.sceneTheme === 'city_street' ||
    obj.sceneTheme === 'ocean_ship' ||
    obj.sceneTheme === 'ocean' ||
    obj.sceneTheme === 'castle' ||
    obj.sceneTheme === 'military_camp' ||
    obj.sceneTheme === 'classroom_hall' ||
    obj.sceneTheme === 'factory_lab' ||
    obj.sceneTheme === 'elevator_lobby' ||
    obj.sceneTheme === 'airplane_cabin' ||
    obj.sceneTheme === 'office_courtroom' ||
    obj.sceneTheme === 'forest'
      ? (obj.sceneTheme === 'ocean' ? 'ocean_ship' : obj.sceneTheme)
      : /\b(pirate|galleon|vessel|cannon|ship|ocean|sea|navy|sailboat|rigging)\b/.test(fullSummaryText)
      ? 'ocean_ship'
      : /\b(cowboy|western|outlaw|outlaws|gunslinger|saloon|frontier|dusty\s+trail|horseback)\b/.test(fullSummaryText)
      ? 'western'
      : /\b(earthquake|skyscraper|metropolis|modern\s+city|downtown)\b/.test(fullSummaryText)
      ? 'city'
      : /\b(garage|workshop|workbench|mechanic|repair|shed|house.*build|build.*bike)\b/.test(fullSummaryText)
      ? 'workshop'
      : /\b(market|bazaar|marketplace|stall|vendor|shopkeeper|town\s+square|village\s+market)\b/.test(fullSummaryText)
      ? 'market'
      : /\b(cyber|neon|city|skyline|hologram)\b/.test(fullSummaryText)
      ? 'cyber'
      : /\b(arena|colosseum|ring|duel|tournament)\b/.test(fullSummaryText)
      ? 'arena'
      : /\b(space|galaxy|cosmos|nebula|planet|orbit)\b/.test(fullSummaryText)
      ? 'cosmic'
      : 'forest';

  const template = STORY_TEMPLATES.includes(obj.template)
    ? obj.template
    : /\b(vs\.?|versus|dragon|monster|battle|roar|fight|fire|crossbow|clash|stand)\b/.test(fullSummaryText)
    ? 'standoff'
    : /\b(chase|escape|flee|run|pursu)\b/.test(fullSummaryText)
    ? 'chase'
    : /\b(rescue|save|help|fallen)\b/.test(fullSummaryText)
    ? 'rescue'
    : 'discovery';

  const fpsNum = Number(obj.fps);
  const fps = fpsNum === 24 || fpsNum === 30 || fpsNum === 60 ? fpsNum : 60;
  const orientation =
    obj.orientation === '16:9' || obj.orientation === '9:16'
      ? obj.orientation
      : currentState?.orientation || '9:16';

  const explicitTotalDur = Number(obj.total_duration_seconds ?? obj.durationSec ?? obj.duration);
  const sumSceneDurs = rawScenes.reduce((acc, s) => acc + Math.max(0, Number(s?.durationSec) || 0), 0);
  const maxSceneEnd = rawScenes.reduce((mx, s) => {
    const e = Number(s?.end_seconds ?? s?.end);
    return Number.isFinite(e) && e > mx ? e : mx;
  }, 0);
  const dur = clampNumber(
    Number.isFinite(explicitTotalDur) && explicitTotalDur > 0
      ? explicitTotalDur
      : maxSceneEnd > 0
      ? maxSceneEnd
      : sumSceneDurs > 0
      ? sumSceneDurs
      : rawScenes.length * 6,
    6,
    300,
    30
  );

  const validCamSet = new Set([
    'wide_isolation',
    'wide_establishing',
    'hero_closeup',
    'opponent_closeup',
    'action_tracking',
    'impact_closeup',
    'victory_wide',
    'blueprint_xray',
    'split_compare',
  ]);

  const inferActionFromText = (txt, role) => {
    const low = txt.toLowerCase();
    if (/\b(earthquake|quake|tremor|collaps|crumble)\b/.test(low)) return 'Earthquake Tremor';
    if (/\b(rescue|save|lift|carry|pull\s+out|trapped)\b/.test(low)) return 'Rescue & Carry';
    if (/\b(hear|listen|cry|distress)\b/.test(low)) return 'Hear Distress';
    if (/\b(bolt|shoot|fire|release|blast|strike|slash|attack|roar|breath)\b/.test(low)) return 'Fire Attack';
    if (/\b(draw|bow|crossbow|aim|lock|steady|tension)\b/.test(low)) return 'Draw Bow';
    if (/\b(glide|fly|soar|sky|sleigh|wing)\b/.test(low)) return 'Flight';
    if (/\b(lantern|lift|hold|shine|sway)\b/.test(low)) return 'Lift Lantern';
    if (/\b(sprint|run|dash|streak|charge|chase|flee|panic)\b/.test(low)) return 'Run';
    if (/\b(crouch|brace|guard|flinch|stand)\b/.test(low)) return 'Brace';
    if (/\b(calm|peace|safe|cheers?|smile|victory)\b/.test(low)) return 'Calm Resolution';
    if (role === 'climax') return 'Rescue Climax';
    if (role === 'payoff_and_cta' || role === 'payoff') return 'Resolution';
    if (role === 'build_up') return 'Approach';
    return 'Advance';
  };

  const preparedScenes = rawScenes.map((s, idx) => {
    const role = String(s?.role || s?.beatRole || '').toLowerCase();
    const hasExplicitEmptyVoice = Object.prototype.hasOwnProperty.call(s || {}, 'voiceover') && s.voiceover === '';
    const rawSpoken = hasExplicitEmptyVoice
      ? ''
      : String(s?.voice || s?.voiceover || s?.narration || s?.dialogue || s?.line || s?.captionText || s?.hook_line || '').trim();
    const dlg = normalizeSceneDialogue(s, rawSpoken);
    const spoken = hasExplicitEmptyVoice ? '' : dlg.cleanedSpoken;
    const visual = String(s?.visual_direction || s?.visualCue || s?.action || spoken).trim();
    const rawCam = String(s?.camera || s?.shotCam || '').trim();
    let cam = validCamSet.has(rawCam) ? rawCam : 'wide_establishing';
    if (!validCamSet.has(rawCam)) {
      if (rawCam === 'two_shot' || rawCam === 'ms_two') cam = 'wide_establishing';
      else if (idx === 0 || role === 'hook') cam = /\bclose/i.test(visual) ? 'hero_closeup' : 'wide_establishing';
      else if (role === 'climax' || /\b(streak|release|fire answers|impact|clash)\b/i.test(visual)) cam = 'action_tracking';
      else if (role === 'payoff_and_cta' || role === 'payoff' || role === 'callback_twist' || idx === rawScenes.length - 1) cam = 'victory_wide';
      else if (/\b(dragon|beast|eye|enemy|monster)\b/i.test(visual) && !/\bcrossbow|hero\b/i.test(visual)) cam = 'opponent_closeup';
      else if (/\b(close|crossbow|aim|draw|lantern)\b/i.test(visual)) cam = 'hero_closeup';
      else cam = idx % 2 === 1 ? 'hero_closeup' : 'action_tracking';
    }

    const action = String(s?.action || inferActionFromText(`${visual} ${spoken}`, role)).trim().slice(0, 40);
    const explicitSceneDur = Number(s?.durationSec);
    const startSec = Number(s?.start_seconds ?? s?.start);
    const endSec = Number(s?.end_seconds ?? s?.end);
    const item = {
      scene: Number(s?.scene_number ?? s?.scene ?? idx + 1),
      title: typeof s?.title === 'string' && s.title.trim() ? s.title.trim() : undefined,
      beatRole: typeof s?.beatRole === 'string' && s.beatRole.trim() ? s.beatRole.trim() : undefined,
      camera: cam,
      action,
      ...(typeof s?.expression === 'string' && s.expression.trim() ? { expression: s.expression.trim() } : {}),
      ...(typeof s?.companionAction === 'string' && s.companionAction.trim() ? { companionAction: s.companionAction.trim() } : {}),
      ...(typeof s?.companionExpression === 'string' && s.companionExpression.trim() ? { companionExpression: s.companionExpression.trim() } : {}),
      visualCue: visual.slice(0, 160),
      captionText: (spoken || String(s?.caption || '')).slice(0, 240),
    };
    if (cam === 'blueprint_xray') {
      const bpText = `${title} ${spoken} ${visual}`.toLowerCase();
      item.blueprintSpec = /\b(wheel|axle|potter|cart|wagon)\b/.test(bpText)
        ? { kind: 'wheel_axle', title: 'X-RAY: ROTATING AXLE & TORQUE' }
        : /\b(gear|lever|machine|engine|pulley|mechanics)\b/.test(bpText)
        ? { kind: 'gears_lever', title: 'X-RAY: MECHANICAL GEARS & LEVERAGE' }
        : /\b(balloon|pin|pressure)\b/.test(bpText)
        ? { kind: 'pin_balloon', title: 'ANALOGY: CONCENTRATED PRESSURE' }
        : { kind: 'revolver_five', loadedCount: 5, hammerDrops: true, title: 'X-RAY SCHEMATIC REVEAL' };
    }
    if (typeof s?.bgTheme === 'string' && s.bgTheme.trim()) {
      item.bgTheme = s.bgTheme.trim().toLowerCase();
    } else if (typeof s?.sceneTheme === 'string' && s.sceneTheme.trim()) {
      item.bgTheme = s.sceneTheme.trim().toLowerCase();
    }
    if (typeof s?.setPreset === 'string' && s.setPreset.trim()) {
      item.setPreset = s.setPreset.trim();
    } else if (typeof obj?.setPreset === 'string' && obj.setPreset.trim()) {
      item.setPreset = obj.setPreset.trim();
    }
    if (Array.isArray(s?.sfxEvents) && s.sfxEvents.length > 0) {
      item.sfxEvents = s.sfxEvents;
    } else if (typeof s?.sfx === 'string' && s.sfx.trim()) {
      item.sfxEvents = [{ atPct: 0.25, tag: s.sfx.trim(), reason: `${s.sfx.trim()} cue` }];
    }
    if (dlg.speaker) item.speaker = dlg.speaker;
    if (dlg.speechBubble) item.speechBubble = dlg.speechBubble;
    if (dlg.voice) item.voice = dlg.voice;
    if (Number.isFinite(startSec) && Number.isFinite(endSec) && endSec > startSec) {
      item.start = Number(startSec.toFixed(2));
      item.end = Number(endSec.toFixed(2));
    } else if (Number.isFinite(explicitSceneDur) && explicitSceneDur > 0.3) {
      item._explicitDurationSec = explicitSceneDur;
    }
    return item;
  });

  const hasAllExplicitTimes = preparedScenes.every((s) => typeof s.start === 'number' && typeof s.end === 'number');
  let scenes;
  if (hasAllExplicitTimes) {
    scenes = preparedScenes;
  } else if (preparedScenes.every((s) => typeof s._explicitDurationSec === 'number')) {
    let cur = 0;
    scenes = preparedScenes.map((s) => {
      const sd = s._explicitDurationSec;
      const out = { ...s, start: Number(cur.toFixed(2)), end: Number((cur + sd).toFixed(2)) };
      delete out._explicitDurationSec;
      cur += sd;
      return out;
    });
  } else {
    scenes = computeNarrationWeightedTimings(preparedScenes, dur, 0.08);
  }
  const captions = scenes
    .filter((s) => s.captionText)
    .map((s) => ({ start: s.start, end: s.end, text: s.captionText }));
  const narrationScript =
    (typeof obj.narrationScript === 'string' && obj.narrationScript.trim()) ||
    scenes.map((s) => s.captionText).filter(Boolean).join(' ');

  const resolvedMusicStyle = resolveMusicStyleForAnimation({
    musicStyle: obj.musicStyle || 'auto',
    mood,
    storyLayout: 'standard',
    metaphorTheme: 'auto',
    sceneShots: scenes,
  });

    const speechBubbles = scenes
      .filter((s) => s.speechBubble)
      .map((s) => ({ start: s.start, end: s.end, text: s.speechBubble, speaker: s.speaker || 'hero' }));

  return {
    title,
    template,
    mood,
    sceneTheme,
    ...(typeof obj.setPreset === 'string' && obj.setPreset.trim() ? { setPreset: obj.setPreset.trim() } : {}),
    ...(typeof obj.styleSkillId === 'string' && obj.styleSkillId.trim() ? { styleSkillId: obj.styleSkillId.trim() } : {}),
    visualStyle: typeof obj.visualStyle === 'string' && obj.visualStyle.trim() ? obj.visualStyle.trim().toLowerCase() : 'edutainment_cutout',
    ...(typeof obj.endingQuote === 'string' && obj.endingQuote.trim() ? { endingQuote: obj.endingQuote.trim() } : {}),
    autoSettings:
      obj.autoSettings && typeof obj.autoSettings === 'object'
        ? { captionStyle: 'bold', ...obj.autoSettings }
        : {
            enableVoiceover: Boolean(narrationScript.trim()),
            enableMusic: true,
            enableCaptions: true,
            captionStyle: 'bold',
            enableTitleOverlay: false,
            enableSpeechBubbles: speechBubbles.length > 0,
            enableAiStage: true,
            visualOnly: !narrationScript.trim(),
          },
    fps,
    orientation,
    duration: dur,
    assetIds: Array.isArray(obj.assetIds) ? obj.assetIds : [],
    neededAssets: Array.isArray(obj.neededAssets) ? obj.neededAssets : [],
    narrationScript,
    captions,
    voiceCues: captions.map((c) => ({ start: c.start, end: c.end, text: c.text, speaker: 'narrator' })),
    scenes,
    beats: getBeatsForTemplate(template, dur),
    storyLayout: 'standard',
    chiaroscuroMode: false,
    leftLabel: '',
    rightLabel: '',
    metaphorTheme: 'auto',
    musicStyle: resolvedMusicStyle,
    speechBubbles,
    source: 'fallback',
    thoughts: [
      {
        title: `Imported JSON Story Script (${scenes.length} scenes)`,
        detail: `Preserved exact voiceover, visual directions & ${dur}s timing cleanly`,
        ms: 1.0,
      },
    ],
    thoughtSec: 0.01,
  };
}

/**
 * Mode 1 Step A (Story Studio): Brainstorm story concept + template + cast assets for user approval.
 */
export async function proposeStoryWithAI(prompt, currentState, options = {}) {
  const tStart = performance.now();
  const thoughts = [];
  const catalog = Array.isArray(options.assetCatalog) && options.assetCatalog.length
    ? options.assetCatalog
    : getAssetCatalog();
  const validIds = new Set(catalog.map((a) => a.id));

  if (options.forceLocal) {
    const localProposal = buildStoryProposalLocally(prompt, currentState, catalog);
    thoughts.push({
      title: 'Analyzed story premise locally',
      detail: `${localProposal.title} (${localProposal.template})`,
      ms: Number((performance.now() - tStart).toFixed(1)),
    });
    return {
      ...localProposal,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }

  const baseUrl = String(options.baseUrl || DEFAULT_OLLAMA_URL).replace(/\/+$/, '');
  const timeoutMs = clampNumber(options.timeoutMs, 2000, 120000, 60000);
  const tLlm0 = performance.now();

  const useCloud = hasValidCloudAi(options.cloudAi);

  if (isStoryIdeasRequest(prompt)) {
    const ideasTimeoutMs = clampNumber(options.timeoutMs, 5000, 120000, 90000);
    let model = useCloud ? getCloudModelName(options.cloudAi) : String(options.model || '');
    try {
      if (!useCloud) {
        model = await resolveActiveModel(baseUrl, options.model);
      }
      thoughts.push({
        title: `Brainstorming story ideas with ${model}`,
        detail: `${catalog.length} studio assets available`,
        ms: Number((performance.now() - tStart).toFixed(1)),
      });

      const ideasPrompt = [
        'You are Creative Story Brainstormer for Studio — an original "2D Cartoon in a Colourful 3D World" YouTube Shorts generator.',
        'NICHE & FORMULA: Brainstorm 4 viral 9:16 YouTube Shorts in the "Hidden Engineering, Clever Loopholes, Weird History & Everyday Design Traps" genre ("Why...", "How...", "The Genius Reason...").',
        'Each idea must follow: (0-2s Frame-1 curiosity hook -> Rule-of-Three comedic character skit -> Act 3 #1d4ed8 Blueprint X-Ray mechanical/science reveal -> punchy karma twist).',
        'Keep each synopsis and prompt concise (1 crisp sentence, max 20 words). NEVER invent generic cyberpunk/voxel/dragon clichés unless requested.',
        'For each idea provide: title, synopsis, prompt, sceneTheme (city|western|workshop|market|forest), template (discovery|standoff|chase|rescue), fps (60), duration (45 or 60).',
        'Return valid JSON: { "reply": "...", "ideas": [ ... ] }.',
      ].join('\n');

      const parsed = await callOllamaStructured(
        baseUrl,
        model,
        [
          { role: 'system', content: ideasPrompt },
          { role: 'user', content: String(prompt || '').trim() || 'Provide 4 creative story ideas' },
        ],
        'json',
        ideasTimeoutMs,
        0.7,
        { numCtx: 2048, numPredict: 900, cloudAi: options.cloudAi, cloudMaxTokens: 2400, allowFailover: false, storyTask: true }
      );

      if (!Array.isArray(parsed?.ideas) || parsed.ideas.length === 0) {
        throw new Error(`Model ${model} returned no story ideas`);
      }

      const ideas = parsed.ideas
        .slice(0, 5)
        .filter((item) => item && typeof item.title === 'string' && item.title.trim())
        .map((item) => {
          const themeText = String(item.sceneTheme || '').toLowerCase();
          const sceneTheme =
            themeText === 'western' || /cowboy|sheriff|saloon|frontier|revolver/.test(themeText)
              ? 'western'
              : themeText === 'city' || /city|street|elevator|airplane|office|manhole/.test(themeText)
              ? 'city'
              : themeText === 'workshop' || /workshop|lab|engineer|inventor|factory/.test(themeText)
              ? 'workshop'
              : themeText === 'market' || /market|bazaar|town|shop/.test(themeText)
              ? 'market'
              : themeText === 'arena' || /fight|combat|ring|battle/.test(themeText)
              ? 'arena'
              : themeText === 'cyber' || /cyber|neon|sci-fi/.test(themeText)
              ? 'cyber'
              : themeText === 'cosmic' || /space|cosmic|alien|galaxy|star/.test(themeText)
              ? 'cosmic'
              : 'forest';
          const tplRaw = String(item.template || '').toLowerCase();
          const template = STORY_TEMPLATES.includes(tplRaw) ? tplRaw : 'discovery';
          const fpsNum = Number(item.fps);
          const fps = fpsNum === 24 || fpsNum === 60 || fpsNum === 30 ? fpsNum : 60;
          const syn = String(item.synopsis || '').trim();
          const title = item.title.trim();
          return {
            title,
            synopsis: syn || title,
            prompt:
              typeof item.prompt === 'string' && item.prompt.trim()
                ? item.prompt.trim()
                : `${title}: ${syn || title}`,
            sceneTheme,
            template,
            fps,
            duration: clampNumber(item.duration, 12, 180, 30),
          };
        });

      if (ideas.length === 0) {
        throw new Error(`Model ${model} returned empty story idea items`);
      }

      thoughts.push({
        title: `Generated ${ideas.length} story ideas via ${model}`,
        detail: ideas.map((i) => i.title).join(' · '),
        ms: Number((performance.now() - tLlm0).toFixed(1)),
      });

      return {
        title: 'Story Ideas',
        synopsis: '',
        prompt: String(prompt || '').trim(),
        template: ideas[0].template,
        mood: currentState?.mood || 'forest_calm',
        sceneTheme: ideas[0].sceneTheme,
        fps: ideas[0].fps,
        orientation: currentState?.orientation || '9:16',
        duration: ideas[0].duration,
        suggestedAssetIds: [],
        source: 'ollama',
        model,
        storyIdeas: ideas,
        reply:
          typeof parsed?.reply === 'string' && parsed.reply.trim()
            ? parsed.reply.trim()
            : `Here are ${ideas.length} story ideas generated by ${model}. Click any card to start!`,
        thoughts,
        thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
      };
    } catch (err) {
      const providerLabel = useCloud ? String(options.cloudAi?.provider || 'gemini') : 'ollama';
      const activeModel = useCloud ? getCloudModelName(options.cloudAi) : model;
      const rawReason =
        err && err.name === 'AbortError'
          ? `${providerLabel} (${activeModel}) timed out after ${Math.round(ideasTimeoutMs / 1000)}s`
          : err instanceof Error
          ? err.message
          : `${providerLabel} (${activeModel}) connection failed`;
      const reason = rawReason.replace(/\s+/g, ' ').slice(0, 220);
      thoughts.push({
        title: `${providerLabel} brainstorm failed`,
        detail: reason,
        ms: Number((performance.now() - tLlm0).toFixed(1)),
      });
      return {
        failed: true,
        title: '',
        synopsis: '',
        prompt: String(prompt || '').trim(),
        template: 'discovery',
        mood: currentState?.mood || 'forest_calm',
        sceneTheme: 'town_day',
        fps: 30,
        orientation: currentState?.orientation || '9:16',
        duration: 45,
        suggestedAssetIds: [],
        storyIdeas: [],
        source: providerLabel,
        model: activeModel,
        error: reason,
        reply: `Brainstorm failed (${providerLabel} · ${activeModel}): ${reason}`,
        thoughts,
        thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
      };
    }
  }

  let model = useCloud ? getCloudModelName(options.cloudAi) : String(options.model || '');
  try {
    if (!useCloud) {
      model = await resolveActiveModel(baseUrl, options.model);
    }
    thoughts.push({
      title: `Sending story pitch to ${useCloud ? (options.cloudAi?.provider || 'Cloud AI') : 'Ollama'} (${model})`,
      detail: `${catalog.length} studio assets indexed`,
      ms: Number((performance.now() - tStart).toFixed(1)),
    });

    const proposalPromptLow = String(prompt || '').toLowerCase();
    const relevantCatalogAssets = catalog.filter((a) => {
      const toks = `${a?.name || ''} ${(a?.tags || []).join(' ')}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4 && !['custom', 'asset', 'character', 'equipment', 'background', 'overlay', 'prop', 'world', 'cutout', 'ricks'].includes(w));
      return toks.some((tok) => new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(proposalPromptLow));
    });

    const proposalStyleBible = getStyleBible(options.styleSkillId || currentState?.styleSkillId);
    const systemPrompt = [
      `You are Story Architect for Studio — directing in locked Style Skill "${proposalStyleBible.name}" (${proposalStyleBible.id}).`,
      `STYLE BIBLE RULES: ${proposalStyleBible.directorRules} (Canonical Ref: ${proposalStyleBible.references[0] || ''})`,
      'BEAT ORDER: HOOK (<=14 words, one absurd true fact, no greeting) -> SETTING (year, place, <=2 sentences) -> ACTION (3-4 escalating beats linked by "but/until/so") -> SNAP -> DEADPAN (one "Luckily ... Unluckily ..." pair) -> EXPLANATION (one idea via one everyday analogy, never narrate what is visible) -> CONSEQUENCE (the rule/result it created) -> CALLBACK TWIST (last line echoes the hook, loop-friendly, no outro).',
      'MULTI-CHARACTER CASTING: Design stories with 2-4 distinct characters (hero, crew/allies, rival, witness) so scenes never feel empty with only 1 lone character.',
      'SCRIPT & GENRE FIDELITY RULE: Preserve the user\'s EXACT topic, characters, and setting faithfully. NEVER invent unrelated cyberpunk/voxel/dragon/pirate clichés unless the user explicitly asked for them!',
      `Choose template from: ${STORY_TEMPLATES.join(', ')}, sceneTheme from: city, western, workshop, market, forest, arena, cyber, cosmic, and musicStyle from: ${MUSIC_STYLES.join(', ')}.`,
      'Choose ALWAYS fps: 60 and orientation: "9:16" for vertical YouTube Shorts. Moods: ' + VALID_MOODS.join(', ') + '.',
      relevantCatalogAssets.length > 0
        ? `ASSET MATCH RULE: Only pick matching IDs from this story-relevant list (leave [] if using default Multi-Angle Bean Puppets): ${relevantCatalogAssets.map((a) => `${a.id} (${a.name})`).join(', ')}`
        : 'ASSET MATCH RULE: Return suggestedAssetIds: [] so Studio uses Multi-Angle Bean Puppets & Lit 3D sets automatically.',
      'Return valid JSON matching { title, synopsis, template, sceneTheme, musicStyle, mood, fps, orientation, duration, suggestedAssetIds, reply }.',
    ].join('\n');

    const parsed = await callOllamaStructured(
      baseUrl,
      model,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: String(prompt || '').trim() || 'Create an original animated short story' },
      ],
      STORY_PROPOSAL_SCHEMA,
      timeoutMs,
      0.65,
      { cloudAi: options.cloudAi, cloudMaxTokens: 1000 }
    );

    const aiTitle = typeof parsed?.title === 'string' ? parsed.title.trim() : '';
    const aiSynopsis = typeof parsed?.synopsis === 'string' ? parsed.synopsis.trim() : '';
    if (!aiTitle || !aiSynopsis) {
      throw new Error(`Model ${model} returned incomplete story JSON`);
    }

    const template = STORY_TEMPLATES.includes(parsed?.template) ? parsed.template : 'discovery';
    const promptStr = String(prompt || '');
    const promptExplicitTheme =
      /\b(cowboy|western|outlaw|outlaws|gunslinger|saloon|frontier|dusty\s+trail|horseback)\b/i.test(promptStr)
        ? 'western'
        : /\b(earthquake|skyscraper|metropolis|modern\s+city|downtown)\b/i.test(promptStr)
        ? 'city'
        : /\b(garage|workshop|workbench|mechanic|repair|shed|build.*bike)\b/i.test(promptStr)
        ? 'workshop'
        : /\b(market|bazaar|marketplace|stall|vendor|shopkeeper|town\s+square|village\s+market)\b/i.test(promptStr)
        ? 'market'
        : /\b(arena|colosseum|gladiator|boxing|ring|tournament)\b/i.test(promptStr)
        ? 'arena'
        : /\b(cyber|neon|hologram|skyline)\b/i.test(promptStr)
        ? 'cyber'
        : /\b(space|galaxy|cosmos|nebula|planet|orbit|astronaut)\b/i.test(promptStr)
        ? 'cosmic'
        : '';
    const sceneTheme =
      promptExplicitTheme && (!parsed?.sceneTheme || parsed?.sceneTheme === 'forest')
        ? promptExplicitTheme
        : parsed?.sceneTheme === 'arena' ||
          parsed?.sceneTheme === 'cyber' ||
          parsed?.sceneTheme === 'cosmic' ||
          parsed?.sceneTheme === 'workshop' ||
          parsed?.sceneTheme === 'market' ||
          parsed?.sceneTheme === 'western' ||
          parsed?.sceneTheme === 'city' ||
          parsed?.sceneTheme === 'forest'
        ? parsed.sceneTheme
        : promptExplicitTheme || 'forest';
    const rawMood = VALID_MOODS.includes(parsed?.mood) ? parsed.mood : (currentState?.mood || 'forest_calm');
    const mood =
      (sceneTheme === 'market' || sceneTheme === 'workshop' || sceneTheme === 'western') &&
      (rawMood === 'rainy_streetlamp' || (sceneTheme === 'western' && rawMood === 'horror')) &&
      !/\b(rain|storm|downpour|monsoon|wet|ghost|zombie|halloween|haunted)\b/i.test(promptStr)
        ? 'sunset_isolation'
        : rawMood;
    const fps = 60;
    const orientation = '9:16';
    const storyTextLower = `${aiTitle} ${aiSynopsis} ${prompt}`.toLowerCase();
    const resolvedProposalTheme =
      /\b(cowboy|western|outlaw|outlaws|gunslinger|saloon|frontier|dusty\s+trail|horseback)\b/.test(storyTextLower)
        ? 'western'
        : /\b(earthquake|skyscraper|metropolis|modern\s+city|downtown)\b/.test(storyTextLower)
        ? 'city'
        : sceneTheme;
    const rawSuggestedIds = Array.isArray(parsed?.suggestedAssetIds)
      ? parsed.suggestedAssetIds.map(String).filter((id) => validIds.has(id))
      : [];
    const assetById = new Map(catalog.map((a) => [a.id, a]));
    const stopTokens = new Set(['custom', 'asset', 'background', 'character', 'equipment', 'overlay', 'prop', 'tool', 'world', 'hero', 'forest', 'night', 'glow', 'glowing', 'wooden', 'old', 'cinematic', 'rain', 'rack', 'ladder']);
    const matchesStorySemantics = (asset) => {
      if (!asset) return false;
      const toks = `${asset.name || ''} ${(asset.tags || []).join(' ')}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4 && !stopTokens.has(w));
      return toks.some((tok) => new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(storyTextLower));
    };
    const filteredSuggested = rawSuggestedIds.filter((id) => matchesStorySemantics(assetById.get(id)));
    for (const a of catalog) {
      if (filteredSuggested.length >= 4) break;
      if (!filteredSuggested.includes(a.id) && matchesStorySemantics(a) && (a.isCustom || a.gripType === 'mount')) {
        filteredSuggested.push(a.id);
      }
    }
    const suggestedIds = filteredSuggested;

    thoughts.push({
      title: `Crafted "${aiTitle}" via ${model}`,
      detail: `Theme: ${resolvedProposalTheme} · Template: ${template} · ${fps} FPS`,
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });

    const promptLower = String(prompt || '').toLowerCase();
    const secMatch = promptLower.match(/\b(\d{1,3})\s*(?:s|sec|secs|second|seconds)\b/);
    const minMatch = promptLower.match(/\b(\d{1,2})\s*(?:m|min|mins|minute|minutes)\b/);
    const explicitDuration = secMatch
      ? clampNumber(parseInt(secMatch[1], 10), 6, 300, 30)
      : minMatch
      ? clampNumber(parseInt(minMatch[1], 10) * 60, 6, 300, 60)
      : null;
    const resolvedDuration = explicitDuration ?? clampNumber(parsed?.duration, 15, 300, 45);
    const localMetaphorHint = detectMetaphorConfigFromPrompt(String(prompt || ''));
    const hasExplicitMetaphorIntent =
      Boolean(localMetaphorHint) ||
      /\b(split[\s-]?screen|simply animated|chiaroscuro|fail stairs|tree roots)\b/i.test(promptLower);
    const resolvedLayout =
      hasExplicitMetaphorIntent && STORY_LAYOUTS.includes(parsed?.storyLayout)
        ? parsed.storyLayout
        : localMetaphorHint?.storyLayout || 'standard';
    const resolvedTheme =
      resolvedLayout !== 'standard' && METAPHOR_THEMES.includes(parsed?.metaphorTheme)
        ? parsed.metaphorTheme
        : localMetaphorHint?.metaphorTheme || 'auto';
    const resolvedChiaroscuro =
      resolvedLayout !== 'standard'
        ? true
        : typeof parsed?.chiaroscuroMode === 'boolean' && hasExplicitMetaphorIntent
        ? parsed.chiaroscuroMode
        : false;
    const resolvedMusic = MUSIC_STYLES.includes(parsed?.musicStyle)
      ? parsed.musicStyle
      : localMetaphorHint?.musicStyle || 'auto';

    return {
      title: aiTitle,
      synopsis: aiSynopsis,
      prompt: String(prompt || '').trim(),
      template,
      mood,
      sceneTheme: resolvedProposalTheme,
      fps,
      orientation,
      duration: resolvedDuration,
      suggestedAssetIds: suggestedIds,
      storyLayout: resolvedLayout,
      metaphorTheme: resolvedTheme,
      chiaroscuroMode: resolvedChiaroscuro,
      leftLabel: typeof parsed?.leftLabel === 'string' && parsed.leftLabel.trim() ? parsed.leftLabel.trim() : localMetaphorHint?.leftLabel || '',
      rightLabel: typeof parsed?.rightLabel === 'string' && parsed.rightLabel.trim() ? parsed.rightLabel.trim() : localMetaphorHint?.rightLabel || '',
      musicStyle: resolvedMusic,
      timelapseCounter: localMetaphorHint?.timelapseCounter,
      reply:
        typeof parsed?.reply === 'string' && parsed.reply.trim()
          ? parsed.reply.trim()
          : `Story concept crafted via ${model}. Pick duration below and generate script.`,
      source: 'ollama',
      model,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  } catch (err) {
    const reason =
      err && err.name === 'AbortError'
        ? `Ollama timed out after ${Math.round(timeoutMs / 1000)}s`
        : err instanceof Error
        ? err.message
        : 'Ollama connection failed';
    const activeProv = hasValidCloudAi(options.cloudAi) ? String(options.cloudAi?.provider || 'gemini') : 'ollama';
    const activeModel = hasValidCloudAi(options.cloudAi) ? getCloudModelName(options.cloudAi) : model;
    thoughts.push({
      title: `Story proposal failed (${activeProv} · ${activeModel})`,
      detail: reason,
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });

    return {
      failed: true,
      title: '',
      synopsis: '',
      prompt: String(prompt || '').trim(),
      template: 'discovery',
      mood: currentState?.mood || 'forest_calm',
      sceneTheme: 'town_day',
      fps: 30,
      orientation: currentState?.orientation || '9:16',
      duration: 45,
      suggestedAssetIds: [],
      source: activeProv,
      model: activeModel,
      error: reason,
      reply: `Story proposal failed (${activeProv} · ${activeModel}): ${reason}`,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }
}

export function autoDressPuppetForSceneText(sceneText, catalog = null) {
  const txt = String(sceneText || '').toLowerCase();
  const catList = Array.isArray(catalog) ? catalog : getAssetCatalog() || [];
  const cfg = {
    outfit: 'default',
    hat: 'none',
    hair: 'short',
    beard: 'none',
    eyeStyle: 'normal',
    browStyle: 'neutral',
    equipment: '',
    viewAngle: 'three_quarter',
  };

  if (/\b(cowboy|sheriff|gunslinger|western|frontier|saloon)\b/.test(txt)) {
    cfg.outfit = /\bsheriff\b/.test(txt) ? 'sheriff_coat' : /\boutlaw|bandit\b/.test(txt) ? 'outlaw_duster' : 'cowboy_vest';
    cfg.hat = 'cowboy';
    cfg.beard = /\bsheriff\b/.test(txt) ? 'sheriff_stash' : 'stubble';
  } else if (/\b(engineer|inspector|manhole|blueprint|construction)\b/.test(txt)) {
    cfg.outfit = 'engineer_vest';
    cfg.hat = 'hard_hat';
    cfg.equipment = 'blueprint_roll';
  } else if (/\b(scientist|inventor|doctor|lab|experiment)\b/.test(txt)) {
    cfg.outfit = 'lab_coat';
    cfg.hair = 'spiky';
    cfg.equipment = 'clipboard';
  } else if (/\b(mayor|president|executive|boss|ceo|rich)\b/.test(txt)) {
    cfg.outfit = 'tuxedo';
    cfg.hat = 'top_hat';
    cfg.beard = 'mustache';
  } else if (/\b(king|queen|royal|emperor|monarch|princess)\b/.test(txt)) {
    cfg.outfit = /\bprincess|queen\b/.test(txt) ? 'dress' : 'royal_robe';
    cfg.hat = 'crown';
  } else if (/\b(woman|lady|girl|bride|waitress)\b/.test(txt)) {
    cfg.outfit = 'dress';
    cfg.hair = 'long';
  } else if (/\b(knight|guard|warrior|soldier)\b/.test(txt)) {
    cfg.outfit = 'knight_armor';
    cfg.hat = 'helmet';
  } else if (/\b(driver|mechanic|worker|plumber|builder)\b/.test(txt)) {
    cfg.outfit = 'worker_overalls';
    cfg.hat = 'cap';
    cfg.equipment = 'wrench';
  } else if (/\b(captain|pilot|sailor|pirate)\b/.test(txt)) {
    cfg.outfit = 'captain_coat';
    cfg.beard = 'goatee';
  } else if (/\b(judge|lawyer|court)\b/.test(txt)) {
    cfg.outfit = 'suit_tie';
    cfg.equipment = 'gavel';
  } else if (/\b(chef|cook|baker|barber)\b/.test(txt)) {
    cfg.outfit = 'apron';
  }

  let merged = { ...cfg };
  for (const asset of catList) {
    if (!asset || !asset.drawCode) continue;
    const kwText = `${asset.name || ''} ${asset.subCategory || ''} ${(asset.tags || []).join(' ')}`.toLowerCase();
    const words = kwText.split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
    const matchesScene = words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(txt));
    if (!matchesScene) continue;
    if ((asset.assetRole || 'equipment') === 'equipment') {
      merged = resolveEquipmentPuppetSlot(asset, merged);
    } else if (asset.assetRole === 'character' && asset.puppetConfig && typeof asset.puppetConfig === 'object') {
      merged = { ...merged, ...asset.puppetConfig };
    }
  }
  return merged;
}

/**
 * Mode 1 Step B (Story Studio): Expand an approved story proposal into script + synced captions.
 */
export async function buildScriptWithAI(proposal, options = {}) {
  const tStart = performance.now();
  const thoughts = [];

  if (options.forceLocal) {
    const localScript = buildScriptFromProposalLocally(proposal);
    thoughts.push({
      title: 'Aligned timeline beats to narration segments',
      detail: `${localScript.beats.length} animation beats · ${localScript.duration}s`,
      ms: 1.0,
    });
    return {
      ...localScript,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }

  const baseUrl = String(options.baseUrl || DEFAULT_OLLAMA_URL).replace(/\/+$/, '');
  const timeoutMs = clampNumber(options.timeoutMs, 2000, 120000, 60000);
  const tLlm0 = performance.now();

  const useCloud = hasValidCloudAi(options.cloudAi);
  let model = useCloud ? getCloudModelName(options.cloudAi) : String(options.model || '');
  try {
    if (!useCloud) {
      model = await resolveActiveModel(baseUrl, options.model);
    }
    const dur = clampNumber(proposal?.duration, 6, 300, 30);
    const cueTarget = dur >= 210 ? 18 : dur >= 120 ? 14 : dur >= 75 ? 12 : dur >= 40 ? 10 : dur >= 25 ? 8 : 5;
    const avgSecPerScene = dur / Math.max(1, cueTarget);
    const minW = Math.max(10, Math.round(avgSecPerScene * (NARRATION_WPS - 0.3)));
    const maxW = Math.max(minW + 4, Math.round(avgSecPerScene * (NARRATION_WPS + 0.4)));
    const targetWordsPerScene = `${minW} to ${maxW} words`;
    const totalWordBudget = Math.round(clampNumber(dur * NARRATION_WPS, 170, 260, 182));
    const validCams = [
      'wide_isolation',
      'wide_establishing',
      'hero_closeup',
      'opponent_closeup',
      'action_tracking',
      'impact_closeup',
      'victory_wide',
      'blueprint_xray',
    ];

    thoughts.push({
      title: `Writing ${cueTarget}-scene script with ${model}`,
      detail: `Duration: ${dur}s · Theme: ${proposal.sceneTheme || 'forest'}`,
      ms: Number((performance.now() - tStart).toFixed(1)),
    });

    const catalogList = getAssetCatalog() || [];
    const customEquipList = catalogList
      .filter((a) => (a.assetRole || 'equipment') === 'equipment' && Boolean(a.drawCode))
      .slice(0, 12)
      .map((a) => `${a.id} ("${a.name}", anchor=${a.anchor})`);
    const composedCharsList = catalogList
      .filter((a) => a.assetRole === 'character' && a.puppetConfig)
      .slice(0, 8)
      .map((a) => `${a.id} ("${a.name}")`);
    const wardrobeInventory = [
      `Outfits: ${PUPPET_OUTFITS.join(', ')}`,
      `Hats: ${PUPPET_HATS.join(', ')}`,
      `Hair: ${PUPPET_HAIR_STYLES.join(', ')}`,
      `Eyes: ${PUPPET_EYE_PRESETS.join(', ')}`,
      `Beards: ${PUPPET_BEARD_PRESETS.join(', ')}`,
      `Standard Actions (use in scene "action"): ${PUPPET_ACTION_LIBRARY.join(', ')}`,
      customEquipList.length ? `Saved Library Equipment Sockets: ${customEquipList.join('; ')}` : '',
      composedCharsList.length ? `Saved Composed Characters: ${composedCharsList.join('; ')}` : '',
    ].filter(Boolean).join('\n');

    const storyTokens = new Set(
      `${proposal?.title || ''} ${proposal?.synopsis || ''} ${proposal?.prompt || ''}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3)
    );
    const isVehicleStory = /\b(car|truck|taxi|bus|ambulance|police|vehicle|traffic|highway)\b/i.test(
      `${proposal?.title || ''} ${proposal?.prompt || ''}`
    );
    const kitCatalog = getModelManifestSync().filter((k) => isVehicleStory || k.category !== 'vehicle');
    const kitPromptLines = kitCatalog
      .map((k) => ({
        k,
        score: (k.tags || []).reduce((acc, tg) => acc + (storyTokens.has(String(tg).toLowerCase()) ? 1 : 0), 0),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 80)
      .map(({ k }) => `${k.id}|${Array.isArray(k.tags) ? k.tags.slice(0, 5).join(',') : ''}`)
      .join('\n');

    const choreoRagBlock = formatChoreographyRagForPrompt(
      `${proposal?.title || ''} ${proposal?.synopsis || ''} ${proposal?.prompt || ''}`,
      4
    );

    const scriptStyleBible = getStyleBible(options.styleSkillId || proposal?.styleSkillId);
    const scriptSysPrompt = [
      `Direct a high-retention ${cueTarget}-scene Animated Short in locked Style Skill "${scriptStyleBible.name}" spanning 0 to ${dur}s (~${totalWordBudget} words total at ${NARRATION_WPS} words/sec).`,
      `STYLE BIBLE FORMULA: ${scriptStyleBible.directorRules} (Reference: ${scriptStyleBible.references[0] || ''})`,
      'MULTI-CHARACTER RULE: Populate wide/dialogue scenes with 2-3 distinct characters in `actors[]` (varied outfits, hats, beards, hair, facing each other) so the stage is lively.',
      'MANDATORY BEAT ORDER: HOOK (<=14 words, one absurd true fact, no greeting) -> SETTING (year, place, <=2 sentences) -> ACTION (3-4 escalating beats linked by "but/until/so") -> SNAP -> DEADPAN (one "Luckily ... Unluckily ..." pair) -> EXPLANATION (one idea via one everyday analogy, never narrate what is visible; Blueprint X-ray is an optional visual ONLY for EXPLANATION) -> CONSEQUENCE (the rule/result it created) -> CALLBACK TWIST (last line echoes the hook, loop-friendly, no outro).',
      'FACT & ANALOGY GROUNDING: Output JSON with `facts: [{ claim, source }]` and `analogy` BEFORE `scenes`; every joke and deadpan beat must derive directly from `facts`.',
      '- Continuous Camera + 5-Frame Whip-Pan: Alternate shot cameras across (' + validCams.join(', ') + ') every 1.8s–4.5s with gliding push-in/creep across holds, and per-scene bgTheme switches (city_street, ocean_ship, military_camp, classroom_hall, factory_lab, elevator_lobby, airplane_cabin, office_courtroom, western, workshop).',
      `- REQUIRED setPreset per scene: Every scene MUST set "setPreset" to one of (${PRESET_IDS.join(', ')}).`,
      choreoRagBlock
        ? `- RETRIEVED CHOREOGRAPHY RAG PATTERNS (stage concrete visual gags, props, POVs & cutaways like these):\n${choreoRagBlock}`
        : '',
      kitPromptLines
        ? `- Scene Props (optional "props": string[]): Pick matching manifest prop IDs from:\n${kitPromptLines}`
        : '',
      `- Fast Narration Budget: Write ${targetWordsPerScene} per scene (~${totalWordBudget} words total, clamped 170–260 for standard Shorts) at ${NARRATION_WPS} wps so Kokoro-82M speech fills the ${dur}s timeline cleanly without trailing silence. Keep stage cues strictly in "visualCue", never inside "narration".`,
      '- Multi-Angle Auto-Dressing & Unified Action Library: Auto-dress characters per scene inside optional `puppetConfig` (picking matching `outfit`, `hat`, `hair`, `beard`, `eyeStyle`, `browStyle`, `viewAngle`, `equipment`, OR matching `customHeadAssetId` / `customTorsoAssetId` / `customHipAssetId` / `customHandAssetId` from Saved Library Equipment below) and pick concrete storytelling gestures (`Point`, `Wave`, `Shrug`, `Facepalm`, `Think`, `CrossArms`, `Clap`, `Laugh`, `Shock`, `Cry`, `Sit`, `Crouch`, `Kneel`, `LieDown`, `Aim`, `Shoot`, `Slash`, `Throw`) for `action`:',
      wardrobeInventory,
      /\bstickman\s+only\b/i.test(String(proposal?.prompt || ''))
        ? ''
        : 'ALSO specify "neededAssets": 5 to 8 rich custom 2D assets tailored specifically to THIS story (1 environment/world or landmark, 2–3 characters/companions/rivals, 2–3 signature props/objects/items/vehicles mentioned in the script, and 1 weather/atmosphere overlay FX) with detailed "visualPrompt" descriptions so rich multi-layered characters, props & worlds fill every scene.',
      'Return JSON matching SCRIPT_SCHEMA with `facts` and `analogy` before `scenes`.',
    ].filter(Boolean).join('\n');

    const scriptUserMsg = `Title: ${proposal.title}\nSynopsis: ${proposal.synopsis}${proposal.prompt ? `\nUser Story / Script Reference: ${String(proposal.prompt).slice(0, 1400)}` : ''}\nTarget Duration: ${dur} seconds (${cueTarget} scenes, ~${totalWordBudget} words @ ${NARRATION_WPS} wps)\nSetting/Theme: ${proposal.sceneTheme || 'forest'}\nMood: ${proposal.mood}\nTemplate: ${proposal.template}`;

    let parsed = await callOllamaStructured(
      baseUrl,
      model,
      [
        { role: 'system', content: scriptSysPrompt },
        { role: 'user', content: scriptUserMsg },
      ],
      SCRIPT_SCHEMA,
      timeoutMs,
      0.65,
      { cloudAi: options.cloudAi, cloudMaxTokens: 3200, numCtx: 2560, numPredict: 1400, allowFailover: false, storyTask: true }
    );

    const hasFactsAndAnalogy = (obj) =>
      Array.isArray(obj?.facts) &&
      obj.facts.length > 0 &&
      obj.facts.some((f) => f && typeof f.claim === 'string' && f.claim.trim()) &&
      typeof obj?.analogy === 'string' &&
      obj.analogy.trim().length > 0;

    if (!hasFactsAndAnalogy(parsed)) {
      parsed = await callOllamaStructured(
        baseUrl,
        model,
        [
          { role: 'system', content: scriptSysPrompt },
          {
            role: 'user',
            content: `${scriptUserMsg}\n\nIMPORTANT: Your previous response omitted required \`facts: [{claim, source}]\` or \`analogy\`. Include both BEFORE \`scenes\` now.`,
          },
        ],
        SCRIPT_SCHEMA,
        timeoutMs,
        0.55,
        { cloudAi: options.cloudAi, cloudMaxTokens: 3200, numCtx: 2560, numPredict: 1400, allowFailover: false, storyTask: true }
      );
    }

    if (!hasFactsAndAnalogy(parsed)) {
      throw new Error(`Model ${model} omitted required facts/analogy after retry`);
    }

    const validCamSet = new Set(validCams);
    const rawScenes =
      Array.isArray(parsed?.scenes) && parsed.scenes.length > 0 ? parsed.scenes.slice(0, 14) : [];
    if (rawScenes.length === 0) {
      throw new Error(`Model ${model} returned no script scenes`);
    }

    const buildPreparedScenes = (rawList) =>
      rawList.map((s, idx) => {
        const rawLine = String(s?.narration || s?.dialogue || s?.voiceover || s?.line || '').trim();
        const dlg = normalizeSceneDialogue(s, rawLine);
        const cleanLine = dlg.cleanedSpoken;
        const text = cleanLine.length <= 240 ? cleanLine : cleanLine.slice(0, 240).replace(/\s+\S*$/, '').trim();
        const rawAction = String(s?.action || s?.title || `Beat ${idx + 1}`).trim();
        const cleanAction = rawAction.length <= 40 ? rawAction : rawAction.slice(0, 40).replace(/\s+\S*$/, '').trim() || rawAction.slice(0, 40);
        const cam = validCamSet.has(s?.camera)
          ? s.camera
          : idx === Math.floor(rawList.length * 0.65)
          ? 'blueprint_xray'
          : validCams[idx % (validCams.length - 1)];
        const validPreset = PRESET_IDS.includes(s?.setPreset)
          ? s.setPreset
          : selectPresetForStory(`${s?.visualCue || ''} ${text} ${proposal?.title || ''}`);
        const validProps = Array.isArray(s?.props) ? s.props.filter((p) => typeof p === 'string' && p.trim()) : [];
        const sceneItem = {
          scene: idx + 1,
          title: typeof s?.title === 'string' ? s.title.trim() : cleanAction,
          role: typeof s?.role === 'string' && s.role.trim() ? s.role.trim() : (idx === 0 ? 'hook' : 'action'),
          cast: Array.isArray(s?.cast) && s.cast.length > 0 ? s.cast.map(String) : ['hero'],
          camera: cam,
          action: cleanAction,
          setPreset: validPreset,
          ...(validProps.length > 0 ? { props: validProps } : {}),
          setSpec: getSetPresetById(validPreset, validProps),
          visualCue: String(s?.visualCue || cleanAction || text).trim().slice(0, 140),
          captionText: text,
        };
        if (cam === 'blueprint_xray') {
          const bpText = `${proposal?.title || ''} ${text} ${sceneItem.visualCue}`.toLowerCase();
          sceneItem.blueprintSpec = /\b(revolver|gun|pistol|bullet|chamber|holster|cowboy)\b/.test(bpText)
            ? { kind: 'revolver_five', loadedCount: 5, hammerDrops: true, title: 'X-RAY: CHAMBER MECHANICS' }
            : /\b(wheel|axle|potter|cart|wagon)\b/.test(bpText)
            ? { kind: 'wheel_axle', title: 'X-RAY: ROTATING AXLE & TORQUE' }
            : /\b(balloon|pin|pressure)\b/.test(bpText)
            ? { kind: 'pin_balloon', title: 'ANALOGY: CONCENTRATED PRESSURE' }
            : { kind: 'gears_lever', title: `X-RAY: ${(sceneItem.title || 'MECHANICAL SYSTEM').toUpperCase().slice(0, 32)}` };
        }
        if (Number.isFinite(Number(s?.zoomStart))) sceneItem.zoomStart = Number(clampNumber(s.zoomStart, 0.85, 1.85, 1.0).toFixed(2));
        if (Number.isFinite(Number(s?.zoomEnd))) sceneItem.zoomEnd = Number(clampNumber(s.zoomEnd, 0.85, 1.85, 1.0).toFixed(2));
        if (s?.panTarget) sceneItem.panTarget = s.panTarget;
        if (typeof s?.bgTheme === 'string' && s.bgTheme.trim()) sceneItem.bgTheme = s.bgTheme.trim().toLowerCase();
        if (dlg.speaker) sceneItem.speaker = dlg.speaker;
        if (dlg.speechBubble) sceneItem.speechBubble = dlg.speechBubble;
        if (dlg.voice) sceneItem.voice = dlg.voice;
        if (Number.isFinite(Number(s?.leftScore))) sceneItem.leftScore = Number(s.leftScore);
        if (Number.isFinite(Number(s?.rightScore))) sceneItem.rightScore = Number(s.rightScore);
        if (s?.emotion && typeof s.emotion === 'object') sceneItem.emotion = s.emotion;
        const autoWardrobe = autoDressPuppetForSceneText(
          `${proposal?.title || ''} ${text} ${sceneItem.visualCue}`,
          catalogList
        );
        sceneItem.puppetConfig =
          s?.puppetConfig && typeof s.puppetConfig === 'object'
            ? { ...autoWardrobe, ...s.puppetConfig }
            : autoWardrobe;
        return sceneItem;
      });

    let preparedScenes = buildPreparedScenes(rawScenes);
    const pitchForGate = `${proposal?.title || ''} ${proposal?.synopsis || ''} ${proposal?.prompt || ''}`;
    let gate = validateScriptQualityGate({ title: proposal?.title || '', scenes: preparedScenes }, pitchForGate);
    if (!gate.passed) {
      const retryParsed = await callOllamaStructured(
        baseUrl,
        model,
        [
          { role: 'system', content: scriptSysPrompt },
          {
            role: 'user',
            content: `${scriptUserMsg}\n\nQUALITY GATE ERRORS TO FIX (do not use placeholder "Scene N" or "Idle" titles; ensure >=6 words per narration, setPreset, cast[], role, and >=70% pitch content overlap):\n- ${gate.errors.join('\n- ')}`,
          },
        ],
        SCRIPT_SCHEMA,
        timeoutMs,
        0.5,
        { cloudAi: options.cloudAi, cloudMaxTokens: 3200, numCtx: 2560, numPredict: 1400, allowFailover: false, storyTask: true }
      );
      const retryRaw = Array.isArray(retryParsed?.scenes) && retryParsed.scenes.length > 0 ? retryParsed.scenes.slice(0, 14) : [];
      if (retryRaw.length > 0) {
        preparedScenes = buildPreparedScenes(retryRaw);
        gate = validateScriptQualityGate({ title: proposal?.title || '', scenes: preparedScenes }, pitchForGate);
      }
      if (!gate.passed) {
        throw new Error(`Script quality gate failed: ${gate.errors.join(' | ')}`);
      }
    }
    const neededAssets = Array.isArray(parsed?.neededAssets)
      ? parsed.neededAssets
          .filter((a) => a && typeof a.name === 'string' && a.name.trim())
          .slice(0, 8)
          .map((a) => ({
            name: String(a.name).trim().slice(0, 64),
            assetRole: ['background', 'character', 'equipment', 'overlay'].includes(a.assetRole)
              ? a.assetRole
              : 'equipment',
            visualPrompt: String(a.visualPrompt || a.name).trim().slice(0, 220),
          }))
      : [];
    const scenes = computeNarrationWeightedTimings(preparedScenes, dur, 0.08);

    const captions = scenes
      .filter((s) => s.captionText)
      .map((s) => ({ start: s.start, end: s.end, text: s.captionText }));

    const combinedSceneText = scenes.map((s) => s.captionText).filter(Boolean).join(' ').trim();
    const rawNarration = typeof parsed?.narrationScript === 'string' ? parsed.narrationScript.trim() : '';
    const isPlaceholderNarration =
      !rawNarration ||
      /^(full[\s_-]*voiceover|voiceover|narration|script|spoken script)\.?$/i.test(rawNarration) ||
      (scenes.length >= 3 && rawNarration.length < Math.min(40, combinedSceneText.length * 0.35));

    const narrationScript = isPlaceholderNarration ? combinedSceneText : rawNarration;

    if (!narrationScript) {
      throw new Error(`Model ${model} returned empty narrationScript`);
    }

    thoughts.push({
      title: `Directed ${scenes.length}-shot multi-angle script via ${model}`,
      detail: `${scenes.map((s) => s.camera.replace(/_/g, ' ')).slice(0, 4).join(' → ')}`,
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });

    const resolvedMood = VALID_MOODS.includes(parsed?.mood) ? parsed.mood : proposal.mood;
    const resolvedMusicStyle = resolveMusicStyleForAnimation({
      musicStyle: MUSIC_STYLES.includes(parsed?.musicStyle) ? parsed.musicStyle : proposal.musicStyle || 'auto',
      mood: resolvedMood,
      sceneTheme: proposal.sceneTheme || 'forest',
      template: proposal.template || 'discovery',
      storyLayout: proposal.storyLayout || 'standard',
      metaphorTheme: proposal.metaphorTheme || 'auto',
      sceneShots: scenes,
    });
    const speechBubbles = scenes
      .filter((s) => s.speechBubble)
      .map((s) => ({ start: s.start, end: s.end, text: s.speechBubble, speaker: s.speaker || 'crowd' }));

    const storyThemeBlob = `${proposal?.sceneTheme || ''} ${proposal?.prompt || ''} ${proposal?.title || ''} ${combinedSceneText}`.toLowerCase();
    const resolvedSceneTheme =
      proposal?.sceneTheme && proposal.sceneTheme !== 'forest'
        ? proposal.sceneTheme
        : /\b(garage|workshop|workbench|mechanic|repair|shed|build.*bike)\b/.test(storyThemeBlob)
        ? 'workshop'
        : /\b(market|bazaar|marketplace|stall|vendor|shopkeeper|spice\s+market|town\s+square)\b/.test(storyThemeBlob)
        ? 'market'
        : /\b(arena|colosseum|gladiator|boxing|ring|tournament)\b/.test(storyThemeBlob)
        ? 'arena'
        : /\b(cyber|neon|hologram|skyline)\b/.test(storyThemeBlob)
        ? 'cyber'
        : /\b(space|galaxy|cosmos|nebula|planet|orbit|astronaut)\b/.test(storyThemeBlob)
        ? 'cosmic'
        : proposal?.sceneTheme || 'forest';

    return {
      title: proposal.title,
      template: proposal.template,
      mood: resolvedMood,
      sceneTheme: resolvedSceneTheme,
      fps: proposal.fps === 24 || proposal.fps === 30 ? proposal.fps : 60,
      orientation: proposal.orientation || '9:16',
      duration: dur,
      assetIds: proposal.suggestedAssetIds || [],
      neededAssets,
      narrationScript,
      captions,
      voiceCues: captions.map((c) => ({ start: c.start, end: c.end, text: c.text, speaker: 'narrator' })),
      scenes,
      beats: getBeatsForTemplate(proposal.template, dur),
      storyLayout: proposal.storyLayout || 'standard',
      chiaroscuroMode: Boolean(proposal.chiaroscuroMode || (proposal.storyLayout && proposal.storyLayout !== 'standard')),
      leftLabel: proposal.leftLabel || '',
      rightLabel: proposal.rightLabel || '',
      metaphorTheme: proposal.metaphorTheme || 'auto',
      musicStyle: resolvedMusicStyle,
      speechBubbles,
      timelapseCounter: proposal.timelapseCounter,
      source: hasValidCloudAi(options.cloudAi) ? (options.cloudAi?.provider || 'gemini') : 'ollama',
      model: hasValidCloudAi(options.cloudAi) ? getCloudModelName(options.cloudAi) : model,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  } catch (err) {
    const activeProv = hasValidCloudAi(options.cloudAi) ? String(options.cloudAi?.provider || 'gemini') : 'ollama';
    const activeModel = hasValidCloudAi(options.cloudAi) ? getCloudModelName(options.cloudAi) : model;
    const reason =
      err && err.name === 'AbortError'
        ? `${activeProv} (${activeModel}) timed out after ${Math.round(timeoutMs / 1000)}s`
        : err instanceof Error
        ? err.message
        : `${activeProv} (${activeModel}) connection failed`;
    thoughts.push({
      title: `Script generation failed (${activeProv} · ${activeModel})`,
      detail: reason,
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });
    return {
      failed: true,
      error: reason,
      title: proposal?.title || '',
      template: proposal?.template || 'discovery',
      mood: proposal?.mood || 'forest_calm',
      sceneTheme: proposal?.sceneTheme || 'town_day',
      fps: 30,
      orientation: proposal?.orientation || '9:16',
      duration: proposal?.duration || 30,
      scenes: [],
      captions: [],
      voiceCues: [],
      source: activeProv,
      model: activeModel,
      reply: `Script generation failed (${activeProv} · ${activeModel}): ${reason}`,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }
}

/**
 * Mode 3 (Equipment Forge): Thinks through anchor & silhouette, then generates tested <canvas> drawCode.
 */
export async function forgeEquipmentWithAI(prompt, options = {}) {
  const tStart = performance.now();
  const thoughts = [];
  const requestedRole = options.assetRole || undefined;
  const previousBlueprint = options.previousBlueprint || null;
  const localEq = buildEquipmentBlueprintLocally(prompt, {
    assetRole: requestedRole,
    previousBlueprint,
  });

  thoughts.push({
    title: `Analyzed ${localEq.assetRole} blueprint & anchors`,
    detail: `Matched ${localEq.name} (${localEq.anchor} · ${localEq.gripType})`,
    ms: 1.0,
  });

  if (options.forceLocal || (previousBlueprint && String(localEq.reasoning || '').startsWith('Modified '))) {
    return {
      ...localEq,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }

  const baseUrl = String(options.baseUrl || DEFAULT_OLLAMA_URL).replace(/\/+$/, '');
  const timeoutMs = clampNumber(options.timeoutMs, 2000, 60000, 45000);
  const tLlm0 = performance.now();

  const verifyForgeCode = (candidateCode) => {
    validateBlueprintSandbox(candidateCode, localEq.assetRole || requestedRole || 'equipment');
  };

  const useCloud = hasValidCloudAi(options.cloudAi);
  let model = useCloud ? getCloudModelName(options.cloudAi) : String(options.model || '');
  try {
    if (!useCloud) {
      model = await resolveActiveModel(baseUrl, options.model);
    }
    const roleHint = requestedRole || localEq.assetRole || 'equipment';
    const hasEmbeddedImagePrev = Boolean(
      previousBlueprint &&
        (previousBlueprint.imageUrl || String(previousBlueprint.drawCode || '').includes('data:image/'))
    );
    const compactPrevCode =
      !useCloud && String(previousBlueprint?.drawCode || '').length > 1400
        ? `User wants to upgrade existing "${previousBlueprint.name}" (${previousBlueprint.assetRole}) with finer anatomy, multi-stop gradients, rim lighting, and tailored // @actions: .... Generate fresh crisp drawCode.`
        : `User is modifying existing asset "${previousBlueprint?.name}" (${previousBlueprint?.assetRole}). Existing drawCode:\n${previousBlueprint?.drawCode || ''}`;
    const prevCodeContext = previousBlueprint
      ? hasEmbeddedImagePrev
        ? `User previously uploaded "${previousBlueprint.name}" (${previousBlueprint.assetRole}). Rewrite this subject as pure procedural multi-part HTML5 Canvas 2D vector code with articulated parts and tailored // @actions: ... (DO NOT embed base64 or drawImage).`
        : compactPrevCode
      : '';

    const isAnimalQuery = /\b(panda|deer|stag|frog|dragon|wyvern|wolf|dog|horse|bird|owl|bear|elephant|lion|tiger|fox|creature|beast|monster)\b/i.test(prompt);
    const referenceExamples = selectLibraryReferenceExamples(
      roleHint === 'character'
        ? isAnimalQuery
          ? 'animal'
          : 'human'
        : roleHint === 'background'
        ? 'environment'
        : roleHint === 'overlay'
        ? 'weather_fx'
        : 'prop',
      roleHint,
      prompt,
      useCloud ? 3 : 2,
      options.packAssetIds || null
    );

    const systemPrompt = useCloud
      ? [
          'You are an expert HTML5 Canvas Cutout Vector & Multi-Angle Face Kit Puppet artist for Studio (Animated Shorts style).',
          `Target assetRole: "${roleHint}" (equipment | character | background | overlay).`,
          roleHint === 'background'
            ? 'CUTOUT 1-POINT PERSPECTIVE & LIT 3D COMPATIBLE BACKDROP CONTRACT: Draw across overshoot bounds (-width*0.45 .. width*1.45, -height*0.35 .. height*1.35) using `width`, `height`, `groundY`, `camX`, `t`, `scale`, `ctx`. Build 4 crisp depth layers with toon `#0f172a`/`#1c1917` dark edge seams, sculpted cumulus clouds, atmospheric haze, directional lit/shadow faces, and `#1d4ed8` Blue Blueprint schematic support above `y < 1440`.'
            : roleHint === 'overlay'
            ? 'SCREEN-SPACE & IN-WORLD INFOGRAPHIC FX CONTRACT: Draw transparently across `(0..width, 0..height)` using `width`, `height`, `groundY`, `camX`, `t`, `scale`, `ctx` with bold `#1c1917` thought bubbles, engineering dimension callouts/gauges, comic badges (`!`, `✔`, `🚫`, `THUD!`), smoke puffs, or scatter bursts keeping bottom caption zone (`y >= 1440`) clear.'
            : roleHint === 'character'
            ? 'MULTI-ANGLE FACE KIT CHARACTER & SOCKET CONTRACT: Origin (0,0) = feet on ground (`groundWorld`); draw upward matching socket heights `hipWorld` (`-38*scale`), `torsoWorld` (`-60*scale`), `headWorld` (`-82*scale`). Circular/oval head (`#fafaf9`) with curved bottom crescent chin shadow (`rgba(15,23,42,0.14)`), TWO SOLID BLACK OVAL EYES (white sclera ONLY on extreme shock/scream), NO NOSE, short crisp brows, small expressive mouth, and ~3s eye blinking from `t`. Limb strokes = `0.06 * H`, hands = SOLID BALLS OF INK (NO fingers!), bold `#1c1917` outlines, plus MANDATORY 4-ANGLE SUPPORT: read `const angle = String(typeof viewAngle !== "undefined" ? viewAngle : state?.viewAngle || helpers?.viewAngle || "front").toLowerCase();` rendering `front`, `three_quarter`, `side`, and `back` (ZERO face/eyes/mouth, full back hair/hat & back seams on `back`). Support gestures like Point, Wave, Shrug, Think, Laugh, Shock, Aim, Shoot cleanly.'
            : 'SOCKET-FITTED EQUIPMENT CONTRACT: Studio fits your asset directly onto Base Character sockets (`headWorld` hats/hair, `torsoWorld` dresses/coats/armor, `hipWorld` holsters/scabbards/belts, `primaryGrip` weapons/tools, or dual-anchor `hipWorld` + `primaryGrip` using `anchors.hipLocal` / `anchors.gripLocal` & `state.isWeaponDrawn` so holstered weapons rest at hip on Idle/Walk and snap to hand on Aim/Shoot!). Match `#1c1917` ink outlines (`3.5*scale`–`5*scale`), handle `viewAngle` (`front|three_quarter|side|back`), draw +X rightward for `flipX` safety (NEVER upside down!), and react to `Idle`, `Walk`, `Aim`, `Shoot`.',
          'Variables already injected in scope (DO NOT redeclare): `ctx`, `scale`, `t`, `anchors`, `state`, `action`, `viewAngle`, `recoilPulse`, `width`, `height`, `groundY`, `camX`, `spring`, `tween`, `noise1D`, `lerp`, `clamp`, `smoothstep`, `easeOut`, `easeInOut`, `glowCtx`, `drawRimLight`, `helpers`.',
          'MANDATORY HEADER & ACTIONS: Start `drawCode` with `// @format: cutout_vector` and `// @actions: ...` listing ONLY the exact tailored actions implemented cleanly via `act` in your code (NEVER emit hardcoded superhero actions unless requested). Normalize `const act = String(action || state?.action || "idle").toLowerCase();` and animate EVERY declared action clearly.',
          referenceExamples ? `STUDY THESE ★ STARRED CUTOUT LIBRARY REFERENCES:\n${referenceExamples}` : '',
          `Valid categories: ${ASSET_CATEGORIES.join(', ')}.`,
          prevCodeContext,
          'Return valid JSON: { "name": "...", "assetRole": "...", "category": "...", "subCategory": "...", "anchor": "...", "gripType": "...", "tags": [...], "description": "...", "reasoning": "...", "drawCode": "..." }.',
        ]
          .filter(Boolean)
          .join('\n')
      : [
          'You are a Studio Multi-Angle Face Kit Cutout Vector Animator for local Ollama inference.',
          `Target assetRole: "${roleHint}" (equipment | character | background | overlay).`,
          roleHint === 'background' || roleHint === 'overlay'
            ? 'Fill canvas overshoot `-width*0.3..width*1.3` using `width`, `height`, `groundY`, `camX`, `t`, `scale`, `ctx`. Keep Cutout `#1c1917` bold ink outlines, sculpted clouds, and 1-point perspective depth.'
            : 'Multi-Angle Face Kit Cutout Style: origin `(0,0)` at feet (character) or hand grip (+X rightward, flipX-safe). Head `H=108*scale` with curved bottom crescent chin shadow, solid black oval eyes, zero nose, `0.06*H` limbs, solid ink ball hands (no fingers), support `viewAngle` (`front|three_quarter|side|back`), and `t`-driven blinking/snappy action animation.',
          'Variables in scope (DO NOT redeclare): `ctx`, `scale`, `t`, `anchors`, `state`, `action`, `viewAngle`, `recoilPulse`, `width`, `height`, `groundY`, `camX`, `lerp`, `clamp`, `smoothstep`, `easeOut`, `easeInOut`, `helpers`.',
          'ALWAYS start `drawCode` with `// @format: cutout_vector` and `// @actions: ...` (ONLY actions actually animated below), handle `viewAngle` (`front|three_quarter|side|back` with zero face on `back`), wrap in `ctx.save(); ... ctx.restore();`, NO markdown fences.',
          referenceExamples ? `★ STARRED REFERENCE EXAMPLE:\n${referenceExamples}` : '',
          `Valid categories: ${ASSET_CATEGORIES.join(', ')}.`,
          prevCodeContext,
          'Return valid JSON: { "name": "...", "assetRole": "...", "category": "...", "subCategory": "...", "anchor": "...", "gripType": "...", "tags": [...], "description": "...", "reasoning": "...", "drawCode": "..." }.',
        ]
          .filter(Boolean)
          .join('\n');

    const userMsg = String(prompt || '').trim() || 'Tactical blaster';
    const requestedNewActions = parseRequestedNewActions(userMsg);
    if (
      !useCloud &&
      previousBlueprint?.drawCode &&
      (requestedNewActions.length > 0 ||
        (localEq?.drawCode &&
          (localEq.drawCode.includes('sculptedPandaV2') || localEq.drawCode.includes('sculptedStagV2')) &&
          !previousBlueprint.drawCode.includes('sculptedPandaV2') &&
          !previousBlueprint.drawCode.includes('sculptedStagV2')))
    ) {
      const enrichedCode = injectActionsIntoDrawCode(localEq.drawCode || previousBlueprint.drawCode, requestedNewActions);
      verifyForgeCode(enrichedCode);
      const acts = extractActionsFromDrawCode(enrichedCode);
      return {
        ...localEq,
        drawCode: enrichedCode,
        supportedActions: acts,
        source: 'fallback',
        thoughts: [
          {
            title: 'Upgraded procedural Cutout rig',
            detail: `${localEq.reasoning || 'Applied requested edits'} (${acts.join(', ')})`,
            ms: Number((performance.now() - tStart).toFixed(1)),
          },
        ],
        thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
      };
    }
    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMsg },
    ];

    let parsed = await callOllamaStructured(baseUrl, model, messages, 'json', timeoutMs, 0.4, {
      numCtx: 8192,
      numPredict: 2600,
      cloudAi: options.cloudAi,
      cloudMaxTokens: 5200,
    });
    let candidateCode = sanitizeCustomDrawCode(
      stripRedeclaredScopeParams(typeof parsed?.drawCode === 'string' ? parsed.drawCode.trim() : '')
    ).code;

    const repairHistory = [...messages];
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        verifyForgeCode(candidateCode);
        break;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Invalid canvas code';
        const elapsedMs = performance.now() - tLlm0;
        if (elapsedMs > 25000 && !useCloud) {
          throw err;
        }
        thoughts.push({
          title: `Stage ${attempt}/2 Self-Healing Repair`,
          detail: errMsg,
          ms: Number(elapsedMs.toFixed(1)),
        });
        repairHistory.push({ role: 'assistant', content: JSON.stringify(parsed || {}) });
        repairHistory.push({
          role: 'user',
          content: `Your previous drawCode failed Stage 1/2 validation with: ${errMsg}. Fix ONLY the drawCode: ensure zero syntax/runtime errors, >=8 draw primitives, >=2 distinct colors, animate actions continuously using 't' (NEVER freeze at static progress), normalize action names with .toLowerCase(), and stay within [-120*scale..120*scale].`,
        });
        parsed = await callOllamaStructured(
          baseUrl,
          model,
          repairHistory,
          'json',
          timeoutMs,
          0.25,
          { numCtx: 8192, numPredict: 2400, cloudAi: options.cloudAi, cloudMaxTokens: 4600 }
        );
        candidateCode = sanitizeCustomDrawCode(
          stripRedeclaredScopeParams(typeof parsed?.drawCode === 'string' ? parsed.drawCode.trim() : '')
        ).code;
        if (attempt === 2) {
          verifyForgeCode(candidateCode);
        }
      }
    }

    if (requestedNewActions.length > 0) {
      candidateCode = injectActionsIntoDrawCode(candidateCode, requestedNewActions);
      verifyForgeCode(candidateCode);
    }

    // Guarantee top `// @actions:` header matches any detected actions (including regex .test() actions)
    const detectedAfterForge = extractActionsFromDrawCode(candidateCode);
    if (!/^\s*(?:\/\/|\*)\s*@(?:actions?|states?)\s*:/im.test(candidateCode) && detectedAfterForge.length > 0) {
      candidateCode = `// @format: cutout_vector\n// @actions: ${detectedAfterForge.join(', ')}\n${candidateCode}`;
    }

    const forgeLabelText = `${userMsg} ${parsed.name || ''}`;
    const effectiveRole =
      parsed.assetRole === 'character' ||
      parsed.assetRole === 'background' ||
      parsed.assetRole === 'overlay'
        ? parsed.assetRole
        : roleHint;
    const isGroundVehicle = /\b(bike|bicycle|motorbike|motorcycle|scooter|car|vehicle|wagon|cart)\b/i.test(forgeLabelText);
    const isHandWeapon = /\b(sword|dagger|blade|knife|axe|bow|gun|blaster|rifle|staff|wand|spear|torch|lantern)\b/i.test(forgeLabelText);
    const isHeadwear = /\b(hat|crown|helmet|hood|mask|cap)\b/i.test(forgeLabelText);
    const isOuterwear = /\b(cape|cloak|scarf|wings|jetpack|armor|backpack)\b/i.test(forgeLabelText);
    const resolvedAnchor =
      effectiveRole === 'character' || effectiveRole === 'background' || effectiveRole === 'overlay' || isGroundVehicle
        ? 'groundWorld'
        : isHandWeapon
        ? 'primaryGrip'
        : isHeadwear
        ? 'headWorld'
        : isOuterwear
        ? 'torsoWorld'
        : parsed.anchor || localEq.anchor;
    const resolvedGrip = isGroundVehicle
      ? 'ground_prop'
      : effectiveRole === 'character'
      ? parsed.gripType && parsed.gripType !== 'single_hand'
        ? parsed.gripType
        : localEq.gripType || 'companion'
      : parsed.gripType || localEq.gripType;

    thoughts.push({
      title: `Forged "${parsed.name || userMsg}" via ${model}`,
      detail: `Verified 0 errors · ${parsed.assetRole || roleHint} (${resolvedAnchor})`,
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });

    const cleanName = String(parsed.name || '').trim();
    const resolvedName =
      cleanName && !/^(equipment|asset|object|item|prop|character|background|overlay)$/i.test(cleanName)
        ? cleanName
        : localEq.name;

    return {
      name: resolvedName,
      assetRole:
        parsed.assetRole === 'character' ||
        parsed.assetRole === 'background' ||
        parsed.assetRole === 'overlay'
          ? parsed.assetRole
          : roleHint,
      category: ASSET_CATEGORIES.includes(parseBaseCategoryName(parsed.category))
        ? parseBaseCategoryName(parsed.category)
        : localEq.category,
      subCategory: String(parsed.subCategory || 'AI Forged').trim(),
      anchor: resolvedAnchor,
      gripType: resolvedGrip,
      tags: Array.isArray(parsed.tags) ? parsed.tags.map((x) => String(x).toLowerCase()) : localEq.tags,
      description: String(parsed.description || userMsg),
      reasoning: String(parsed.reasoning || `Fitted cleanly to ${parsed.anchor || resolvedAnchor}.`),
      drawCode: candidateCode,
      supportedActions: extractActionsFromDrawCode(candidateCode),
      compileError: '',
      source: useCloud ? (options.cloudAi?.provider || 'cloud') : 'ollama',
      model,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  } catch (err) {
    const errNote = err instanceof Error ? err.message : 'Ollama offline';
    // If local blueprint synthesizer has a valid, detailed fallback for this prompt, rescue cleanly instead of failing
    if (localEq?.drawCode) {
      try {
        verifyForgeCode(localEq.drawCode);
        thoughts.push({
          title: 'Rescued with Studio procedural blueprint',
          detail: `Ollama output failed (${errNote}); synthesized verified ${localEq.name} locally.`,
          ms: Number((performance.now() - tLlm0).toFixed(1)),
        });
        return {
          ...localEq,
          reasoning: `${localEq.reasoning || ''} (Auto-synthesized after LLM syntax error: ${errNote})`.trim(),
          compileError: '',
          source: 'fallback',
          thoughts,
          thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
        };
      } catch {
        // fall through to error return
      }
    }
    thoughts.push({
      title: 'Forge generation failed',
      detail: errNote,
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });
    return {
      ...localEq,
      drawCode: '',
      compileError: errNote,
      error: `Could not generate custom asset via ${useCloud ? (options.cloudAi?.provider || 'Cloud AI') : 'local Ollama'}: ${errNote}`,
      source: 'fallback',
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }
}

/**
 * Retrieves the top 1-2 closest high-detail working `drawCode` examples from `getAssetCatalog()`
 * + curated species blueprints for few-shot RAG prompting in Pass 2 & text Forge.
 */
/**
 * Phase 2: Separates Starred & Library entries into explicit Production, Style, Animation & Fallback buckets
 * while preserving full working code & verified actions without inventing unimplemented capabilities.
 */
export function retrieveCategorizedReferences(subjectCategory, roleHint, subjectQuery = '', maxExamples = 2, packAssetIds = null) {
  const queryWords = String(subjectQuery || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  let catalog = [];
  try {
    catalog = getAssetCatalog() || [];
  } catch {
    catalog = [];
  }

  const curatedSeeds = [];
  const seedSpecs =
    roleHint === 'character'
      ? subjectCategory === 'human'
        ? [{ key: 'western cowboy sheriff', role: 'character' }]
        : [
            { key: 'panda bear', role: 'character' },
            { key: 'spotted green frog', role: 'character' },
          ]
      : roleHint === 'equipment'
      ? [{ key: 'western revolver', role: 'equipment' }]
      : roleHint === 'background'
      ? [{ key: 'western street perspective backdrop', role: 'background' }]
      : roleHint === 'overlay'
      ? [{ key: 'comic bang smoke overlay', role: 'overlay' }]
      : [];

  for (const spec of seedSpecs) {
    try {
      const bp = buildEquipmentBlueprintLocally(spec.key, { assetRole: spec.role });
      if (bp?.drawCode) {
        curatedSeeds.push({
          id: `curated_${spec.key}`,
          name: bp.name,
          assetRole: bp.assetRole,
          tags: bp.tags || [],
          subCategory: bp.subCategory || 'Cutout Reference',
          drawCode: bp.drawCode,
        });
      }
    } catch {
      // skip
    }
  }

  const isModernRefCode = (asset) => {
    const code = String(asset?.drawCode || '');
    if (!code) return false;
    if (/@format:\s*(?:cutout_25d|layered_25d)\b/i.test(code)) return false;
    if ((asset.assetRole || 'equipment') === 'character' && !/\bviewAngle\b/.test(code)) return false;
    return true;
  };
  const starredSet = new Set(getRagReferenceAssetIds());
  const starredOnly = catalog.filter(
    (a) =>
      a &&
      starredSet.has(a.id) &&
      typeof a.drawCode === 'string' &&
      a.drawCode.trim().length >= 360 &&
      !a.drawCode.includes('data:image/') &&
      isModernRefCode(a)
  );
  const candidates = (starredOnly.length > 0 ? starredOnly : [...catalog, ...curatedSeeds]).filter(
    (a) =>
      a &&
      typeof a.drawCode === 'string' &&
      a.drawCode.trim().length >= 360 &&
      !a.drawCode.includes('data:image/') &&
      isModernRefCode(a) &&
      /createLinearGradient|createRadialGradient|bezierCurveTo|quadraticCurveTo|roundRect|#1c1917/.test(a.drawCode)
  );
  if (candidates.length === 0) {
    return { productionAssets: [], styleReferences: [], animationReferences: [], fallbackAssets: [] };
  }

  const packSet = Array.isArray(packAssetIds) && packAssetIds.length > 0 ? new Set(packAssetIds.map(String)) : null;
  const effectiveMax = starredSet.size > 0
    ? Math.max(maxExamples, Math.min(4, starredSet.size + 1))
    : Math.max(1, maxExamples);

  const scored = candidates.map((asset) => {
    let styleScore = 0;
    let animScore = 0;
    let prodScore = 0;
    const isStarred = starredSet.has(asset.id);
    const inActivePack = Boolean(packSet && packSet.has(asset.id));
    const isSeed = String(asset.id || '').startsWith('curated_');
    const code = String(asset.drawCode || '');
    const codeActions = extractActionsFromDrawCode(code);
    const verifiedActions = Array.from(
      new Set([
        ...(codeActions.length > 0 ? codeActions : []),
        ...(Array.isArray(asset.supportedActions) ? asset.supportedActions : []),
      ])
    );

    if (isStarred) {
      styleScore += asset.assetRole === roleHint ? 180 : 110;
      animScore += codeActions.length >= 2 ? 160 : 80;
    }
    if (inActivePack) {
      styleScore += 65;
      animScore += 55;
      prodScore += 40;
    }
    if (asset.assetRole === roleHint) {
      styleScore += 12;
      animScore += 10;
      prodScore += 12;
    }
    if (asset.isCustom && code.length >= 550) styleScore += 10;
    if (/createLinearGradient|createRadialGradient/.test(code)) styleScore += 6;
    if (/bezierCurveTo|quadraticCurveTo/.test(code)) styleScore += 5;
    if (/\b(glowCtx|drawRimLight)\b/.test(code)) styleScore += 5;
    if (codeActions.length >= 3) animScore += 18;
    if (/\b(actionProgress|yawDeg|cosYaw|sinYaw)\b/.test(code)) animScore += 12;

    const label = `${asset.name || ''} ${asset.category || ''} ${asset.subCategory || ''} ${(asset.tags || []).join(' ')}`.toLowerCase();
    for (const w of queryWords) {
      if (new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(label)) {
        prodScore += 10;
        styleScore += 3;
      }
    }

    return {
      asset,
      isStarred,
      isSeed,
      verifiedActions: verifiedActions.length ? verifiedActions : ['Idle'],
      codeActions,
      styleScore,
      animScore,
      prodScore,
    };
  });

  const pickTop = (sortField, filterFn, limit) => {
    const out = [];
    const seen = new Set();
    for (const item of scored.filter(filterFn).sort((a, b) => b[sortField] - a[sortField])) {
      const nm = String(item.asset.name || '').toLowerCase();
      if (seen.has(nm)) continue;
      seen.add(nm);
      out.push(item);
      if (out.length >= limit) break;
    }
    return out;
  };

  return {
    productionAssets: pickTop('prodScore', (i) => !i.isSeed && i.prodScore >= 14, effectiveMax),
    styleReferences: pickTop('styleScore', () => true, effectiveMax),
    animationReferences: pickTop('animScore', (i) => i.codeActions.length >= 2, effectiveMax),
    fallbackAssets: pickTop('styleScore', (i) => i.isSeed || !i.asset.isCustom, 2),
  };
}

export function selectLibraryReferenceExamples(subjectCategory, roleHint, subjectQuery = '', maxExamples = 2, packAssetIds = null) {
  const { styleReferences, animationReferences } = retrieveCategorizedReferences(
    subjectCategory,
    roleHint,
    subjectQuery,
    maxExamples,
    packAssetIds
  );
  const combined = [...styleReferences];
  for (const animItem of animationReferences) {
    if (!combined.some((c) => c.asset.id === animItem.asset.id)) {
      combined.push(animItem);
    }
  }
  if (combined.length === 0) return '';

  return combined
    .slice(0, Math.max(2, maxExamples + 1))
    .map(({ asset, isStarred, verifiedActions, codeActions }) => {
      const charLimit = isStarred ? 9000 : 3600;
      const snippet = String(asset.drawCode || '').trim().slice(0, charLimit);
      const refKind = codeActions.length >= 2 ? 'STYLE + ANIMATION REFERENCE' : 'STYLE REFERENCE';
      const metaHeader = `Category: ${asset.category || 'General'} / ${asset.subCategory || 'General'} | Role: ${asset.assetRole} | Anchor: ${asset.anchor || 'groundWorld'} | Verified Actions: ${verifiedActions.join(', ')}`;
      const prefix = isStarred
        ? `/* ★ STARRED ${refKind}: ${asset.name} (${metaHeader}) — LEARN PROPORTIONS, SHADING, OUTLINES & MOTION (DO NOT COPY AS UNRELATED PRODUCTION ASSET) */`
        : `/* Library Reference: ${asset.name} [${refKind}] (${metaHeader}) */`;
      return `${prefix}\n${snippet}`;
    })
    .join('\n\n');
}

function renderAuditSnapshotOnCanvas(compiledFn, width, height, roleHint, actName, tSec) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const gc = document.createElement('canvas');
  gc.width = width;
  gc.height = height;
  const glowCtx = gc.getContext('2d');

  ctx.clearRect(0, 0, width, height);
  const scale = roleHint === 'background' || roleHint === 'overlay' ? width / 540 : Math.min(width, height) / 140;
  ctx.save();
  if (roleHint !== 'background' && roleHint !== 'overlay') {
    ctx.translate(width * 0.5, height * 0.84);
  }
  const lowAct = String(actName || 'idle').toLowerCase();
  compiledFn(ctx, {
    scale,
    t: tSec,
    width,
    height,
    groundY: height * 0.84,
    camX: lowAct === 'pan' || lowAct === 'walk' ? tSec * 40 : 0,
    x: 0,
    y: 0,
    action: lowAct,
    state: {
      action: lowAct,
      state: lowAct,
      stateName: lowAct,
      scale,
      t: tSec,
      progress: (tSec * 0.45) % 1,
      intensity: lowAct === 'heavy' ? 1.0 : lowAct === 'medium' ? 0.65 : 0.7,
    },
    anchors: {},
    recoilPulse: lowAct === 'fire' || lowAct === 'attack' ? 0.6 : 0,
    glowCtx,
    drawRimLight: () => {},
  });
  ctx.restore();
  return { canvas: c, ctx, glowCanvas: gc };
}

function validateBlueprintSandbox(drawCode, assetRole = 'equipment', expectedActions = null) {
  const { code } = sanitizeCustomDrawCode(drawCode);
  const compiled = compileCustomDrawCode(code);
  if (compiled.error || !compiled.fn) {
    throw new Error(compiled.error || 'Empty draw code');
  }

  const parsedActs = extractActionsFromDrawCode(code);
  const testActions = Array.from(
    new Set([
      'idle',
      ...(Array.isArray(expectedActions) ? expectedActions : []),
      ...parsedActs,
    ].map((a) => String(a || '').trim().toLowerCase()).filter(Boolean))
  ).slice(0, 4);

  const usedColors = new Set();
  const noopGrad = {
    addColorStop: (_off, col) => {
      if (typeof col === 'string' && col.trim()) usedColors.add(col.trim().toLowerCase());
    },
  };

  let baseCalls = 0;
  let maxAbsCoord = 0;
  const fingerprintsByAct = new Map();

  for (const act of testActions) {
    for (const tSec of [0.0, 0.7, 1.4]) {
      let calls = 0;
      const fpNums = [];
      const trackCoords = (...nums) => {
        for (const n of nums) {
          if (typeof n === 'number') {
            if (!Number.isFinite(n)) {
              throw new Error(`NaN/Infinity coordinate produced during action '${act}' at t=${tSec}`);
            }
            maxAbsCoord = Math.max(maxAbsCoord, Math.abs(n));
            if (fpNums.length < 48) fpNums.push(Math.round(n * 10) / 10);
          }
        }
      };
      let _fill = '#fff';
      let _stroke = '#fff';
      const mockCtx = {
        get fillStyle() { return _fill; },
        set fillStyle(v) {
          _fill = v;
          if (typeof v === 'string' && v.trim()) usedColors.add(v.trim().toLowerCase());
        },
        get strokeStyle() { return _stroke; },
        set strokeStyle(v) {
          _stroke = v;
          if (typeof v === 'string' && v.trim()) usedColors.add(v.trim().toLowerCase());
        },
        lineWidth: 1,
        globalAlpha: 1,
        globalCompositeOperation: 'source-over',
        shadowBlur: 0,
        shadowColor: 'transparent',
        shadowOffsetX: 0,
        shadowOffsetY: 0,
        lineCap: 'round',
        lineJoin: 'round',
        miterLimit: 10,
        lineDashOffset: 0,
        font: '12px sans-serif',
        textAlign: 'left',
        textBaseline: 'alphabetic',
        save: () => {},
        restore: () => {},
        beginPath: () => {},
        closePath: () => {},
        moveTo: (x, y) => { trackCoords(x, y); },
        lineTo: (x, y) => { trackCoords(x, y); },
        arc: (x, y, r) => { calls++; trackCoords(x, y, r); },
        arcTo: (x1, y1, x2, y2, r) => { calls++; trackCoords(x1, y1, x2, y2, r); },
        ellipse: (x, y, rx, ry) => { calls++; trackCoords(x, y, rx, ry); },
        rect: (x, y, w, h) => { calls++; trackCoords(x, y, w, h); },
        roundRect: (x, y, w, h) => { calls++; trackCoords(x, y, w, h); },
        quadraticCurveTo: (cx, cy, x, y) => { calls++; trackCoords(cx, cy, x, y); },
        bezierCurveTo: (c1x, c1y, c2x, c2y, x, y) => { calls++; trackCoords(c1x, c1y, c2x, c2y, x, y); },
        fillRect: (x, y, w, h) => { calls++; trackCoords(x, y, w, h); },
        strokeRect: (x, y, w, h) => { calls++; trackCoords(x, y, w, h); },
        clearRect: () => {},
        fillText: (_txt, x, y) => { calls++; trackCoords(x, y); },
        strokeText: (_txt, x, y) => { calls++; trackCoords(x, y); },
        measureText: (txt) => ({ width: String(txt || '').length * 7 }),
        fill: () => { calls++; },
        stroke: () => { calls++; },
        clip: () => {},
        setLineDash: () => {},
        getLineDash: () => [],
        translate: (x, y) => { trackCoords(x, y); },
        rotate: (rad) => { if (typeof rad === 'number' && Number.isFinite(rad) && fpNums.length < 48) fpNums.push(Math.round(rad * 1000)); },
        scale: (sx, sy) => { trackCoords(sx, sy); },
        transform: () => {},
        setTransform: () => {},
        resetTransform: () => {},
        createRadialGradient: () => noopGrad,
        createLinearGradient: () => noopGrad,
        createConicGradient: () => noopGrad,
        createPattern: () => null,
        drawImage: () => { calls++; },
      };

      const progressVal = (tSec * 0.45) % 1;
      const stateObj = {
        action: act,
        state: act,
        stateName: act,
        scale: 1,
        t: tSec,
        progress: progressVal,
        yawDeg: 90,
        yawRad: Math.PI / 2,
        cosYaw: 0,
        sinYaw: 1,
        viewFacing: 'side',
        intensity: act === 'heavy' ? 1.0 : act === 'medium' ? 0.65 : 0.7,
      };
      compiled.fn(mockCtx, {
        scale: 1,
        t: tSec,
        anchors: {},
        state: stateObj,
        action: act,
        yawDeg: 90,
        yawRad: Math.PI / 2,
        cosYaw: 0,
        sinYaw: 1,
        viewFacing: 'side',
        recoilPulse: act === 'fire' || act === 'attack' ? 0.6 : 0,
        width: 540,
        height: 960,
        groundY: 740,
        camX: act === 'walk' || act === 'pan' ? tSec * 40 : 0,
        spring: (target) => target,
        tween: (a, b, p) => a + (b - a) * Math.max(0, Math.min(1, p)),
        noise1D: (v) => 0.5 + 0.25 * Math.sin(v * 2.1),
        glowCtx: mockCtx,
        drawRimLight: () => {},
        helpers: {
          scale: 1,
          t: tSec,
          progress: progressVal,
          yawDeg: 90,
          yawRad: Math.PI / 2,
          cosYaw: 0,
          sinYaw: 1,
          viewFacing: 'side',
          width: 540,
          height: 960,
          groundY: 740,
          camX: act === 'walk' || act === 'pan' ? tSec * 40 : 0,
          x: 0,
          y: 0,
          action: act,
          recoilPulse: act === 'fire' || act === 'attack' ? 0.6 : 0,
          anchors: {},
          spring: (target) => target,
          tween: (a, b, p) => a + (b - a) * Math.max(0, Math.min(1, p)),
          noise1D: (v) => 0.5 + 0.25 * Math.sin(v * 2.1),
          glowCtx: mockCtx,
          drawRimLight: () => {},
        },
      });
      if (tSec === 0.0 && act === testActions[0]) baseCalls = calls;
      if (!fingerprintsByAct.has(act)) fingerprintsByAct.set(act, []);
      fingerprintsByAct.get(act).push(fpNums.join(','));
    }
  }

  const minPrims =
    assetRole === 'character'
      ? 24
      : assetRole === 'background'
      ? 16
      : assetRole === 'equipment'
      ? 8
      : 6;
  if (baseCalls < minPrims) {
    throw new Error(`Stage 2 Detail Audit failed: too few primitives (${baseCalls} draw calls < ${minPrims}) — needs multi-layered cutout anatomy`);
  }
  const minColors = assetRole === 'character' || assetRole === 'background' ? 4 : 2;
  if (usedColors.size < minColors) {
    throw new Error(`Stage 2 Detail Audit failed: Blueprint lacks multi-color shading/detail (${usedColors.size} < ${minColors})`);
  }
  const hasGradientOrCurve = /createLinearGradient|createRadialGradient|bezierCurveTo|quadraticCurveTo/.test(code);
  if (assetRole === 'character' && !hasGradientOrCurve) {
    throw new Error('Stage 2 Detail Audit failed: character lacks multi-stop cel shading or curved cutout silhouettes');
  }
  if (assetRole !== 'background' && assetRole !== 'overlay' && maxAbsCoord > 180) {
    throw new Error(`Stage 1 Bounds Audit failed: Blueprint coordinates exceed local anchor bounds (${Math.round(maxAbsCoord)}px)`);
  }

  // Stage 2 Motion Audit: check active non-static actions actually animate between t=0 and t=0.7
  const dynamicActs = testActions.filter((a) => !/^(none|static)$/.test(a));
  if (dynamicActs.length > 0 && parsedActs.length > 0) {
    const activeNonIdle = dynamicActs.filter((a) => a !== 'idle');
    const actsToVerify = activeNonIdle.length > 0 ? activeNonIdle.slice(0, 2) : [dynamicActs[0]];
    let anyCoordinateMotion = false;
    const idleFp = (fingerprintsByAct.get('idle') || [])[0] || '';
    for (const act of actsToVerify) {
      const fps = fingerprintsByAct.get(act) || [];
      if (fps.length >= 2 && (fps[0] !== fps[1] || (idleFp && fps[0] !== idleFp))) {
        anyCoordinateMotion = true;
        break;
      }
    }

    // Browser offscreen pixel comparison audit (t = 0.0 vs t = 0.7)
    if (typeof document !== 'undefined') {
      const snap0 = renderAuditSnapshotOnCanvas(compiled.fn, 140, 140, assetRole, actsToVerify[0], 0.0);
      const snap7 = renderAuditSnapshotOnCanvas(compiled.fn, 140, 140, assetRole, actsToVerify[0], 0.7);
      if (snap0 && snap7) {
        try {
          const d0 = snap0.ctx.getImageData(0, 0, 140, 140).data;
          const d7 = snap7.ctx.getImageData(0, 0, 140, 140).data;
          let nonEmpty = 0;
          let pixelDiff = 0;
          for (let i = 0; i < d0.length; i += 4) {
            if (d0[i + 3] > 12) nonEmpty++;
            if (
              Math.abs(d0[i] - d7[i]) +
                Math.abs(d0[i + 1] - d7[i + 1]) +
                Math.abs(d0[i + 2] - d7[i + 2]) +
                Math.abs(d0[i + 3] - d7[i + 3]) >
              18
            ) {
              pixelDiff++;
            }
          }
          if (nonEmpty < 20) {
            throw new Error(`Stage 2 Offscreen Audit failed: '${actsToVerify[0]}' drew empty canvas (${nonEmpty} visible pixels)`);
          }
          if (pixelDiff === 0 && activeNonIdle.length > 0) {
            throw new Error(`Stage 2 Offscreen Motion Audit failed: action '${actsToVerify[0]}' is frozen (0 pixel difference between t=0.0s and t=0.7s). Animate with 't' or 'state.progress' and lowercase action checks.`);
          }
        } catch (err) {
          if (err instanceof Error && err.message.startsWith('Stage 2')) throw err;
        }
      }
    } else if (!anyCoordinateMotion && activeNonIdle.length > 0) {
      throw new Error(`Stage 2 Motion Audit failed: action '${actsToVerify[0]}' coordinates did not change between t=0.0s and t=0.7s. Animate using 't' (not static 0).`);
    }
  }
}

const GENERIC_MATCH_TOKENS = new Set([
  'forest', 'character', 'companion', 'hero', 'custom', 'tool', 'prop', 'overlay',
  'background', 'world', 'night', 'woods', 'nature', 'fantasy', 'horror', 'idle',
  'walk', 'trot', 'stand', 'aim', 'fire', 'travel', 'spot', 'reach', 'mount',
  'creature', 'spirit', 'weather', 'atmosphere', 'arena', 'space', 'sci-fi',
]);

function matchesWordBoundary(text, token) {
  const clean = String(token || '').trim().toLowerCase();
  if (clean.length < 3 || GENERIC_MATCH_TOKENS.has(clean)) return false;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(text);
}

function getAssetSlotKey(asset) {
  const role = asset.assetRole || 'equipment';
  if (
    asset.gripType === 'mount' ||
    asset.builtInKind === 'horse' ||
    /\b(riding\s+horse|western\s+horse|horseback)\b/i.test(`${asset.name || ''} ${(asset.tags || []).join(' ')}`)
  ) {
    return 'mount';
  }
  if (role === 'background') return 'background';
  if (role === 'overlay') return 'overlay';
  if (role === 'character') return 'character';
  if (
    asset.builtInKind === 'shotgun' ||
    asset.builtInKind === 'longbow' ||
    asset.gripType === 'two_hand_rifle' ||
    asset.anchor === 'primaryGrip'
  ) {
    return 'weapon';
  }
  if (asset.gripType === 'headwear' || asset.anchor === 'headWorld') return 'headwear';
  if (asset.gripType === 'outerwear') return 'outerwear';
  if (asset.gripType === 'back_pack') return 'back_pack';
  if (asset.builtInKind === 'dog') return 'dog';
  if (asset.anchor === 'handWorld' || asset.builtInKind === 'lantern') return 'handWorld';
  return 'ground_prop';
}

function mapSceneCueToActionNames(sceneObj) {
  const txt = `${sceneObj?.action || ''} ${sceneObj?.visualCue || ''}`.toLowerCase();
  const needed = [];
  if (/\b(sprint|dash|rush|run|chase|gallop|flee)\b/.test(txt)) needed.push('Run');
  if (/\b(walk|travel|approach|march|patrol|step|advance)\b/.test(txt)) needed.push('Walk');
  if (/\b(fly|soar|hover|glide|wing|swoop)\b/.test(txt)) needed.push('Fly');
  if (/\b(roar|snarl|breath|fire|flame|attack|strike|slash|clash|leap|pounce)\b/.test(txt)) needed.push('Attack');
  if (/\b(guard|brace|defend|shield|block)\b/.test(txt)) needed.push('Guard');
  if (/\b(crouch|duck|kneel|drop|stumble|hide)\b/.test(txt)) needed.push('Crouch');
  if (/\b(celebrate|victory|cheer|triumph|salute|aloft)\b/.test(txt)) needed.push('Celebrate');
  if (/\b(look|eyes|glow|spot|scan|shocked|glance)\b/.test(txt)) needed.push('Look');
  return needed;
}

/**
 * Per-Story AI Asset Synthesizer:
 * Extracts entities from a multi-scene script, matches structured Asset Library metadata
 * (`id`, `name`, `tags`, `category`, `subCategory`, `gripType`, `supportedActions`, `moods`),
 * enforces 1-per-slot caps so unwanted characters/weapons/backgrounds never stack,
 * and synthesizes + sandbox-validates missing HTML5 <canvas> visual props/overlays/companions.
 */
export async function synthesizeStoryAssets(scriptPlan, options = {}) {
  const catalog = Array.isArray(options.assetCatalog) && options.assetCatalog.length
    ? options.assetCatalog
    : getAssetCatalog();
  const mood = String(scriptPlan?.mood || 'forest_calm');
  const sceneLines = Array.isArray(scriptPlan?.scenes)
    ? scriptPlan.scenes.map((s) => `${s.action || ''} ${s.visualCue || ''} ${s.captionText || ''}`)
    : [];
  const fullText = `${scriptPlan?.title || ''} ${scriptPlan?.narrationScript || ''} ${sceneLines.join(' ')}`.toLowerCase();

  const GENERIC_ASSET_TAGS = new Set([
    'forest', 'character', 'companion', 'hero', 'custom', 'tool', 'prop', 'overlay',
    'background', 'world', 'night', 'woods', 'nature', 'fantasy', 'horror', 'idle',
    'walk', 'trot', 'stand', 'aim', 'fire', 'travel', 'spot', 'reach', 'mount',
    'creature', 'spirit', 'weather', 'atmosphere', 'arena', 'space', 'sci-fi',
    'time', 'magic', 'mystic', 'glow', 'glowing', 'light', 'dark', 'cinematic', 'silhouette',
    'man', 'woman', 'boy', 'girl', 'guy', 'person', 'human', 'worker', 'builder',
    'hardworking', 'house', 'home', 'garage', 'workshop', 'room', 'shed', 'shop',
    'work', 'build', 'make', 'day', 'morning', 'evening', 'moon', 'moonlit', 'sun', 'story',
    'wooden', 'wood', 'stone', 'metal', 'iron', 'gold', 'golden', 'bright', 'deep',
    'water', 'muddy', 'heavy', 'tiny', 'small', 'wild', 'ember', 'embers', 'spark', 'shadow', 'shadows',
  ]);
  const strictWeaponGuards = {
    field_shotgun: /\b(shotgun|rifle|pistol|gun|firearm|shoot|bullet)\b/,
    longbow: /\b(longbow|bow|arrow|archery|archer|quiver)\b/,
    horse: /\b(horse|horseback|steed|pony|gallop|saddle)\b/,
    dog_companion: /\b(dog|puppy|hound|canine)\b/,
    lantern: /\b(lantern|lamp|candle|torch)\b/,
    backpack: /\b(backpack|rucksack)\b/,
    dropped_gear: /\b(dropped gear|fallen satchel|rescue)\b/,
  };

  const explicitIds = new Set(Array.isArray(scriptPlan?.assetIds) ? scriptPlan.assetIds : []);
  const starredSet = new Set(getRagReferenceAssetIds());
  const scoredById = new Map();
  const isSuperheroStory = /\b(superman|superhero|clark\s+kent|man\s+of\s+steel|metropolis|krypton|heat\s+vision)\b/.test(fullText);
  const isHalloweenStory = /\b(halloween|pumpkin|jack[- ]o[- ]lantern|trick\s+or\s+treat)\b/.test(fullText);
  const isSciFiStory = /\b(sci[- ]?fi|cyber|neon|foundry|hologram|alien|space|galaxy|cosmos|robot|mech|drone|hover|jetpack)\b/.test(fullText);
  const isMagicStory = /\b(arcane|sorcerer|wizard|mage|spell|wand|staff|magic|fantasy|fairy|dragon)\b/.test(fullText);

  for (const asset of catalog) {
    // Never auto-add built-in forest_ranger as an extra enabled asset — it is already the default hero rig
    if (asset.id === 'forest_ranger' && !explicitIds.has(asset.id)) continue;

    // Enforce strict subject presence for built-in iconic props/weapons/animals
    if (strictWeaponGuards[asset.id] && !strictWeaponGuards[asset.id].test(fullText)) {
      continue;
    }
    const genreHay = `${asset.name || ''} ${(asset.tags || []).join(' ')}`.toLowerCase();
    if (!isSuperheroStory && /\b(superman|clark\s+kent|man\s+of\s+steel|krypton|superhero)\b/.test(genreHay)) continue;
    if (!isHalloweenStory && /\b(halloween|pumpkin|jack[- ]o[- ]lantern)\b/.test(genreHay)) continue;
    if (!isSciFiStory && /\b(sci[- ]?fi|cybernetic|foundry|hover\s+jet|jet\s+pack|phantom)\b/.test(genreHay)) continue;
    if (!isMagicStory && /\b(arcane|sorcerer|crystal\s+staff|wizard)\b/.test(genreHay)) continue;

    const role = asset.assetRole || 'equipment';
    const rawCode = String(asset.drawCode || '');
    // Skip low-detail custom stubs & low-detail custom backgrounds so Studio Cutout engine stays sharp
    if (asset.isCustom && role === 'background' && (rawCode.length < 650 || !/createLinearGradient|createRadialGradient/.test(rawCode))) {
      continue;
    }
    if (asset.isCustom && (role === 'character' || role === 'equipment') && rawCode.length < 220) {
      continue;
    }

    const nameMatch = matchesWordBoundary(fullText, asset.name);
    const nameTokens = String(asset.name || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !GENERIC_ASSET_TAGS.has(w));
    let nameTokenHits = 0;
    for (const tok of nameTokens) {
      if (matchesWordBoundary(fullText, tok)) {
        nameTokenHits += 1;
      }
    }

    const tags = Array.isArray(asset.tags) ? asset.tags : [];
    let specificTagHits = 0;
    for (const tag of tags) {
      const cleanTag = String(tag || '').trim().toLowerCase();
      if (cleanTag.length < 3 || GENERIC_ASSET_TAGS.has(cleanTag)) continue;
      if (matchesWordBoundary(fullText, cleanTag)) {
        specificTagHits += 1;
      }
    }

    const isExplicit = explicitIds.has(asset.id);
    const slot = getAssetSlotKey(asset);
    const isWesternOrRidingStory = /\b(cowboy|western|outlaw|saloon|frontier|gunslinger|horseback|saddle|rides?|riding)\b/.test(fullText);
    const isWesternMountAsset = /\b(western|riding)\b/i.test(`${asset.name || ''} ${(asset.tags || []).join(' ')}`);
    if (isWesternMountAsset && !isWesternOrRidingStory) {
      continue;
    }
    const isMountStoryMatch =
      slot === 'mount' &&
      isWesternOrRidingStory &&
      /\b(horse|horseback|cowboy|steed|gallop|saddle|rides?|riding)\b/.test(fullText) &&
      (nameTokenHits >= 1 || specificTagHits >= 1 || /\b(horse|mount|western)\b/i.test(asset.name || ''));
    const hasSemanticMatch =
      nameMatch ||
      isMountStoryMatch ||
      nameTokenHits >= 2 ||
      (nameTokenHits >= 1 && specificTagHits >= 2) ||
      (isExplicit && (nameMatch || nameTokenHits >= 1));
    if (!hasSemanticMatch) continue;

    const qualityBonus =
      rawCode.length >= 600 && /createLinearGradient|createRadialGradient|bezierCurveTo|quadraticCurveTo/.test(rawCode)
        ? 4
        : 0;
    const isStarred = starredSet.has(asset.id);
    const isCustomMount = Boolean(asset.isCustom && slot === 'mount');
    const westernMountBonus =
      isCustomMount && /\b(cowboy|western|outlaw|saloon|frontier|rider)\b/.test(fullText) && /\b(western|cowboy)\b/i.test(`${asset.name || ''} ${(asset.tags || []).join(' ')}`)
        ? 14
        : 0;
    let score =
      (nameMatch ? 14 : 0) +
      nameTokenHits * 7 +
      specificTagHits * 4 +
      (isExplicit ? 6 : 0) +
      (isStarred ? 10 : 0) +
      (isCustomMount ? 18 : 0) +
      westernMountBonus +
      qualityBonus;

    const matchesMood = !asset.moods || asset.moods.includes(mood);
    if (matchesMood) {
      if (asset.isCustom) score += 4;
      scoredById.set(asset.id, { asset, score });
    }
  }

  // Library Asset Brain: rich multi-slot selection (up to 3 characters, 4 ground props, 2 weapons, 1 mount, 1 overlay, 1 background)
  const slotMax = { character: 3, ground_prop: 4, weapon: 2, mount: 1, overlay: 1, background: 1 };
  const selectedPerSlot = new Map();
  const sortedEntries = Array.from(scoredById.values()).sort((a, b) => b.score - a.score);
  for (const entry of sortedEntries) {
    const slot = getAssetSlotKey(entry.asset);
    const minThreshold =
      slot === 'ground_prop'
        ? 10
        : slot === 'background' || slot === 'character'
        ? 9
        : 7;
    if (entry.score < minThreshold) continue;
    const list = selectedPerSlot.get(slot) || [];
    const cap = slotMax[slot] || 1;
    if (list.length < cap) {
      list.push(entry);
      selectedPerSlot.set(slot, list);
    }
  }
  const bestPerSlot = new Map();
  for (const [slot, list] of selectedPerSlot.entries()) {
    if (list.length > 0) bestPerSlot.set(slot, list[0]);
  }

  const validCatalogIds = new Set(catalog.map((a) => a.id));
  const matchedIds = new Set(
    Array.from(selectedPerSlot.values())
      .flat()
      .map((e) => e.asset.id)
  );
  // Prefer custom mount (e.g. Western Riding Horse) over generic built-in white horse
  const selectedMount = bestPerSlot.get('mount');
  if (selectedMount?.asset?.isCustom) {
    matchedIds.delete('horse');
  }

  // Build bespoke entities needed for this story whenever Library Brain has NO matching slot
  // or when the script explicitly requests a different subject than what's in the Library slot.
  const candidateEntities = [];
  const requestedNeeded = Array.isArray(scriptPlan?.neededAssets) ? scriptPlan.neededAssets : [];
  const hasCloudForge = hasValidCloudAi(options.cloudAi);
  const scriptTheme = String(scriptPlan?.sceneTheme || '').toLowerCase();
  const hasRichBuiltInTheme = ['market', 'workshop', 'arena', 'cyber', 'cosmic', 'mountain', 'western'].includes(scriptTheme);
  for (const need of requestedNeeded) {
    let role = need?.assetRole || 'equipment';
    const needLabel = `${need?.name || ''} ${need?.visualPrompt || ''}`.toLowerCase();
    const looksLikeObject = /\b(box|chest|crate|table|chair|door|lantern|lamp|torch|sword|axe|staff|wand|relic|book|scroll|key|shield|ladder|boat|orb|crystal|mirror|clock|hourglass|bag|satchel|revolver|pistol|gun|holster|saddle|reins|barrel|wagon|cover)\b/.test(needLabel);
    const looksLikeActor = /\b(woman|man|boy|girl|knight|warrior|phantom|figure|person|ranger|wolf|owl|dragon|hero|guardian|monkey|bear|deer|monster|spirit|ghost|villager|soldier|mage|wizard|cowboy|outlaw|outlaws|bandit|attacker|rider|sheriff|gunslinger)\b/.test(needLabel);
    if (role === 'character' && looksLikeObject && !looksLikeActor) {
      role = 'equipment';
    }
    if (role === 'background' && !hasCloudForge && hasRichBuiltInTheme) {
      continue;
    }
    const slot =
      role === 'background'
        ? 'background'
        : role === 'character'
        ? 'character'
        : role === 'overlay'
        ? 'overlay'
        : looksLikeObject && !/\b(sword|axe|bow|gun|rifle|staff|wand|shield)\b/.test(needLabel)
        ? 'ground_prop'
        : 'weapon';
    const needTokens = `${need?.name || ''} ${need?.visualPrompt || ''}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !GENERIC_ASSET_TAGS.has(w));
    const existingSlot = bestPerSlot.get(slot);
    const existingMatchesNeed =
      existingSlot &&
      (matchesWordBoundary(existingSlot.asset.name, String(need?.name || '')) ||
        needTokens.some((tok) => matchesWordBoundary(`${existingSlot.asset.name} ${(existingSlot.asset.tags || []).join(' ')}`, tok)));

    if (!existingMatchesNeed) {
      if (existingSlot) {
        matchedIds.delete(existingSlot.asset.id);
        bestPerSlot.delete(slot);
      }
      candidateEntities.push({
        prompt: need.visualPrompt || need.name,
        suggestedName: need.name,
        assetRole: role,
        matchKey: String(need.name || '').toLowerCase(),
        slot,
      });
    }
  }

  const wantsRain = /\b(rain|storm|tempest|downpour|monsoon)\b/.test(fullText);
  const wantsSnow = /\b(snow|blizzard|frost|winter|ice)\b/.test(fullText);
  const existingOverlay = bestPerSlot.get('overlay');
  if (
    existingOverlay &&
    ((!wantsRain && /\brain\b/i.test(`${existingOverlay.asset.id} ${existingOverlay.asset.name}`)) ||
      (!wantsSnow && /\bsnow\b/i.test(`${existingOverlay.asset.id} ${existingOverlay.asset.name}`)))
  ) {
    matchedIds.delete(existingOverlay.asset.id);
    bestPerSlot.delete('overlay');
  }

  if (!bestPerSlot.has('overlay') && !candidateEntities.some((c) => c.slot === 'overlay')) {
    if (/\b(snow|blizzard|frost)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Drifting Snow FX', assetRole: 'overlay', matchKey: 'snow', slot: 'overlay' });
    } else if (wantsRain) {
      candidateEntities.push({ prompt: 'Storm Rain FX', assetRole: 'overlay', matchKey: 'rain', slot: 'overlay' });
    } else if (/\b(ember|ash|spark|spore|firefly|time|hour|dust|memory|memories|spice|market)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Floating Golden Dust & Embers FX', assetRole: 'overlay', matchKey: 'ember', slot: 'overlay' });
    }
  }

  const isWorkshopStory = /\b(garage|workshop|workbench|mechanic|repair|shed|build.*bike)\b/.test(fullText);
  const wantsPureStickman = /\bstickman\b/.test(fullText);
  if (!wantsPureStickman && !isWorkshopStory && !bestPerSlot.has('character') && !candidateEntities.some((c) => c.slot === 'character')) {
    if (/\b(cowboy|gunslinger|outlaw|bandit|sheriff)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Lone Cowboy Gunslinger with Stetson hat, leather vest, revolver holster, and spurs', assetRole: 'character', matchKey: 'cowboy', slot: 'character' });
    } else if (/\b(monkey|chimp|baboon|macaque|ape)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Mischievous Brown Monkey with curling tail, round ears, bright eyes, and nimble paws', assetRole: 'character', matchKey: 'monkey', slot: 'character' });
    } else if (/\b(dragon|wyvern|drake)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Crimson Fire Dragon', assetRole: 'character', matchKey: 'dragon', slot: 'character' });
    } else if (/\b(drone|bot|robot|cyborg|android|mech)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Hover Scout Drone', assetRole: 'character', matchKey: 'drone', slot: 'character' });
    } else if (/\b(knight|paladin|warrior|samurai|ninja|soldier|champion|gladiator|king|queen|prince)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Armored Knight', assetRole: 'character', matchKey: 'knight', slot: 'character' });
    } else if (/\b(wolf|hound|beast|predator)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Shadow Forest Wolf', assetRole: 'character', matchKey: 'wolf', slot: 'character' });
    } else if (/\b(golem|colossus|guardian|titan|giant)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Crystal Golem', assetRole: 'character', matchKey: 'golem', slot: 'character' });
    } else if (/\b(owl|spirit|memory|identity|shadow|phantom|mage|wizard)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Clockwork Brass Owl', assetRole: 'character', matchKey: 'owl', slot: 'character' });
    }
  }

  if (!wantsPureStickman && !bestPerSlot.has('weapon') && !candidateEntities.some((c) => c.slot === 'weapon')) {
    if (/\b(crossbow|longbow|bow|bolt|arrow)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Blazing Heavy Crossbow', assetRole: 'equipment', matchKey: 'crossbow', slot: 'weapon' });
    } else if (/\b(sword|blade|plasma|katana|dagger|steel)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Glowing Runic Sword', assetRole: 'equipment', matchKey: 'sword', slot: 'weapon' });
    } else if (/\b(axe|cleaver|hammer)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Heavy Battle Axe', assetRole: 'equipment', matchKey: 'axe', slot: 'weapon' });
    } else if (/\b(staff|wand|arcane|relic|clock|hourglass|mage|magic)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Arcane Crystal Staff', assetRole: 'equipment', matchKey: 'staff', slot: 'weapon' });
    } else if (/\b(jetpack|thruster|flight|rocket)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Steampunk Jetpack', assetRole: 'equipment', matchKey: 'jetpack', slot: 'weapon' });
    }
  }

  if (!bestPerSlot.has('background') && !candidateEntities.some((c) => c.slot === 'background')) {
    if (/\b(cyber|neon|skyline|city)\b/.test(fullText)) {
      candidateEntities.push({ prompt: 'Neon Skyline Backdrop', assetRole: 'background', matchKey: 'skyline', slot: 'background' });
    }
  }

  const existingNames = new Set(catalog.map((a) => String(a.name || '').toLowerCase()));
  const generatedBlueprints = [];
  const savedAssets = [];
  const adaptedAssets = [];
  const slotCounts = new Map();
  for (const [slot, list] of selectedPerSlot.entries()) {
    slotCounts.set(slot, list.length);
  }
  const canUseAiForge = hasValidCloudAi(options.cloudAi) || (options.model && options.model !== '__local__');

  for (const ent of candidateEntities) {
    const cap = ent.slot === 'character' ? 3 : ent.slot === 'ground_prop' ? 4 : ent.slot === 'weapon' ? 2 : 1;
    const curCount = slotCounts.get(ent.slot) || 0;
    if (curCount >= cap) continue;
    const entTokens = String(ent.matchKey || ent.suggestedName || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !GENERIC_ASSET_TAGS.has(w));
    const exactExisting = catalog.find((a) => {
      const aName = String(a.name || '');
      const aRole = a.assetRole || 'equipment';
      if (ent.assetRole && aRole !== ent.assetRole && !(ent.slot === 'weapon' && aRole === 'equipment')) return false;
      if (a.isCustom && String(a.drawCode || '').length < 220) return false;
      return (
        matchesWordBoundary(aName, ent.matchKey) ||
        (ent.suggestedName && aName.toLowerCase() === String(ent.suggestedName).toLowerCase()) ||
        entTokens.some((tok) => matchesWordBoundary(aName, tok))
      );
    });
    if (exactExisting) {
      matchedIds.add(exactExisting.id);
      slotCounts.set(ent.slot, curCount + 1);
      continue;
    }

    let bp = null;
    if (canUseAiForge) {
      try {
        const forged = await forgeEquipmentWithAI(ent.prompt, {
          assetRole: ent.assetRole,
          baseUrl: options.baseUrl,
          model: options.model,
          cloudAi: options.cloudAi,
          packAssetIds: options.packAssetIds,
          timeoutMs: 42000,
        });
        if (forged?.drawCode && !forged.compileError) {
          bp = forged;
        }
      } catch {
        // Fall through to deterministic Canvas 2D blueprint generator
      }
    }
    if (!bp) {
      bp = buildEquipmentBlueprintLocally(ent.prompt, { assetRole: ent.assetRole });
    }
    if (!bp?.drawCode) continue;
    if (ent.suggestedName && !bp.name) {
      bp.name = ent.suggestedName;
    }

    try {
      validateBlueprintSandbox(bp.drawCode, bp.assetRole || ent.assetRole);
      generatedBlueprints.push(bp);
      slotCounts.set(ent.slot, curCount + 1);
      if (options.persistToLibrary && !existingNames.has(bp.name.toLowerCase())) {
        const saved = saveCustomAsset({
          isCustom: true,
          name: bp.name,
          assetRole: bp.assetRole || ent.assetRole,
          category: bp.category,
          subCategory: bp.subCategory || 'Story Synthesized',
          tags: bp.tags,
          gripType: bp.gripType,
          anchor: bp.anchor,
          supportedActions: bp.supportedActions || ['Idle', 'Walk', 'Look'],
          moods: ['forest_calm', 'horror', 'fantasy', 'candlelit_room', 'rainy_streetlamp', 'sunset_isolation'],
          description: bp.description,
          transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
          drawCode: bp.drawCode,
        });
        existingNames.add(saved.name.toLowerCase());
        savedAssets.push(saved);
        matchedIds.add(saved.id);
      }
    } catch {
      // Skip any blueprint that fails sandbox compile or runtime execution
    }
  }

  const finalIds = Array.from(matchedIds).filter(
    (id) => validCatalogIds.has(id) || savedAssets.some((s) => s.id === id)
  );

  // Scene-Adaptive Action Modifier: inspect matched custom Library assets and inject missing scene movements
  const rawScenes = Array.isArray(scriptPlan?.scenes) ? scriptPlan.scenes : [];
  const sceneNeededActions = Array.from(
    new Set(rawScenes.flatMap((sc) => mapSceneCueToActionNames(sc)))
  );
  const fullCatalogMap = new Map(catalog.map((a) => [a.id, a]));
  for (const s of savedAssets) fullCatalogMap.set(s.id, s);

  if (sceneNeededActions.length > 0) {
    for (const id of finalIds) {
      const asset = fullCatalogMap.get(id);
      if (!asset || !asset.isCustom || !asset.drawCode) continue;
      if (asset.assetRole !== 'character' && asset.assetRole !== 'equipment') continue;
      const existingActs = new Set(
        [...(asset.supportedActions || []), ...extractActionsFromDrawCode(asset.drawCode)]
          .map((a) => String(a || '').trim().toLowerCase())
          .filter(Boolean)
      );
      const missingActs = sceneNeededActions.filter((req) => !existingActs.has(req.toLowerCase())).slice(0, 4);
      if (missingActs.length > 0) {
        try {
          const updatedCode = injectActionsIntoDrawCode(asset.drawCode, missingActs);
          const compiled = compileCustomDrawCode(updatedCode);
          if (!compiled.error) {
            const adapted = {
              ...asset,
              drawCode: updatedCode,
              supportedActions: Array.from(new Set([...(asset.supportedActions || []), ...missingActs])),
            };
            fullCatalogMap.set(id, adapted);
            adaptedAssets.push(adapted);
          }
        } catch {
          // keep original if injection fails
        }
      }
    }
  }

  const sceneAssetBindings = rawScenes.map((sceneObj, sIdx) => {
    const sText = `${sceneObj?.action || ''} ${sceneObj?.visualCue || ''} ${sceneObj?.captionText || ''}`.toLowerCase();
    const sCam = String(sceneObj?.camera || 'wide_establishing');
    const activeInScene = [];

    for (const id of finalIds) {
      const asset = fullCatalogMap.get(id);
      if (!asset) continue;
      const role = asset.assetRole || 'equipment';
      const slot = getAssetSlotKey(asset);

      // Backgrounds & hero wearables remain active across the story
      if (role === 'background' || slot === 'headwear' || slot === 'outerwear' || slot === 'back_pack') {
        activeInScene.push(id);
        continue;
      }

      // Check direct mention in this scene's text
      const directHit =
        matchesWordBoundary(sText, asset.name) ||
        (Array.isArray(asset.tags) && asset.tags.some((t) => matchesWordBoundary(sText, t)));

      // Check whether ANY scene in the script explicitly mentions this asset
      const anySceneHit = rawScenes.some((other) => {
        const oText = `${other?.action || ''} ${other?.visualCue || ''} ${other?.captionText || ''}`.toLowerCase();
        return (
          matchesWordBoundary(oText, asset.name) ||
          (Array.isArray(asset.tags) && asset.tags.some((t) => matchesWordBoundary(oText, t)))
        );
      });

      if (role === 'overlay') {
        if (directHit || !anySceneHit || sCam === 'impact_closeup' || sCam === 'action_tracking') {
          activeInScene.push(id);
        }
        continue;
      }

      if (slot === 'weapon') {
        const actionWeaponCue =
          /\b(draw|aim|fire|shoot|shot|blast|slash|strike|attack|clash|duel|bow|arrow|gun|sword|blade|guard|defend)\b/.test(sText) ||
          sCam === 'action_tracking' ||
          sCam === 'impact_closeup' ||
          sCam === 'opponent_closeup';
        if (directHit || actionWeaponCue) {
          activeInScene.push(id);
        }
        continue;
      }

      if (slot === 'mount' || asset.builtInKind === 'horse') {
        const mountCue =
          /\b(ride|riding|gallop|horse|steed|bike|bicycle|chase|travel|approach|escape|race)\b/.test(sText) ||
          sCam === 'wide_establishing' ||
          sCam === 'action_tracking' ||
          sIdx === 0;
        if (directHit || mountCue) {
          activeInScene.push(id);
        }
        continue;
      }

      if (asset.builtInKind === 'dropped_gear') {
        const rescueCue =
          /\b(spot|approach|reach|drop|gear|fallen|injur|rescue|pull|lift|help)\b/.test(sText) ||
          sIdx >= 1;
        if (directHit || rescueCue) {
          activeInScene.push(id);
        }
        continue;
      }

      if (role === 'character' || slot === 'dog' || slot === 'handWorld') {
        if (slot === 'handWorld' && asset.builtInKind === 'lantern') {
          const isWeaponOrCombatScene =
            sCam === 'action_tracking' ||
            sCam === 'impact_closeup' ||
            /\b(bow|arrow|shoot|shot|fire|aim|gun|sword|blade|axe|strike|clash|combat|fight|attack|defeat|victory)\b/.test(sText);
          if (!isWeaponOrCombatScene || directHit) {
            activeInScene.push(id);
          }
          continue;
        }
        // If specific scenes mention this companion/prop, activate it in those scenes (plus adjacent climax/victory)
        if (anySceneHit) {
          if (directHit || sCam === 'victory_wide' || sCam === 'impact_closeup') {
            activeInScene.push(id);
          }
        } else if (role === 'character' || sCam === 'wide_establishing' || sCam === 'victory_wide') {
          activeInScene.push(id);
        }
        continue;
      }

      // Never spoil upcoming ground/hand props in Scene 1 establishing/travel shots unless Scene 1 explicitly names them
      if (directHit) {
        activeInScene.push(id);
      } else if (!anySceneHit && sIdx > 0 && sCam !== 'hero_closeup' && sCam !== 'opponent_closeup') {
        activeInScene.push(id);
      }
    }

    let focalEntity = 'auto';
    if (sCam === 'hero_closeup') {
      focalEntity = 'hero';
    } else if (sCam === 'opponent_closeup') {
      const hasCompanionFocus = /\b(dog|wolf|horse|hound|companion|drone|spirit)\b/.test(sText);
      const hasPropFocus = /\b(relic|crystal|shrine|lantern|gear|artifact)\b/.test(sText);
      focalEntity = hasCompanionFocus ? 'companion' : hasPropFocus ? 'prop' : 'opponent';
    } else if (sCam === 'impact_closeup') {
      focalEntity = 'opponent';
    }

    return {
      scene: Number(sceneObj?.scene || sIdx + 1),
      activeAssetIds: activeInScene,
      focalEntity,
    };
  });

  // Live RAG & Dataset Feedback Loop: log verified forged blueprints for future reference & fine-tuning
  if (generatedBlueprints.length > 0 && typeof fetch === 'function') {
    for (const bp of generatedBlueprints.slice(0, 3)) {
      void appendDatasetRecord({
        type: 'asset_forge',
        prompt: bp.description || bp.name,
        assetRole: bp.assetRole || 'equipment',
        name: bp.name,
        drawCode: bp.drawCode,
      }).catch(() => {});
    }
  }

  return {
    matchedAssetIds: finalIds,
    sceneAssetBindings,
    generatedBlueprints,
    savedAssets,
    adaptedAssets,
  };
}

const SUBJECT_CATEGORIES = new Set([
  'human',
  'animal',
  'environment',
  'weather_fx',
  'prop',
  'fantasy_scifi',
]);

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function isVisionCapableOllamaModel(modelName) {
  const m = String(modelName || '').toLowerCase();
  return /(llava|vision|gemma3|qwen2\.?5vl|minicpm-v|moondream|pixtral|granite.*vision)/.test(m);
}

function defaultActionsForCategory(subjectCategory, nameLower) {
  if (subjectCategory === 'human') {
    if (/\b(desk|work|office|study|overthink|think)\b/.test(nameLower)) {
      return ['Idle', 'SitDesk', 'Overthink', 'PhoneScroll', 'Wave'];
    }
    return ['Idle', 'Walk', 'Run', 'Wave', 'SitDesk'];
  }
  if (subjectCategory === 'animal') {
    if (/\b(panda|bear|grizzly|koala)\b/.test(nameLower)) {
      return ['Idle', 'Walk', 'Chew', 'Sit', 'Roll'];
    }
    if (/\b(rat|mouse|mice|rodent|hamster|gerbil|squirrel|rabbit|bunny|hare)\b/.test(nameLower)) {
      return ['Idle', 'Walk', 'Run', 'SniffGround', 'TwitchWhiskers', 'Scamper', 'SitAlert', 'WagTail'];
    }
    if (/\b(frog|toad|bullfrog|treefrog|amphibian)\b/.test(nameLower)) {
      return ['Idle', 'Crouch', 'Hop', 'Walk', 'Croak'];
    }
    if (/\b(bird|eagle|owl|hawk|falcon|crow|phoenix|wing)\b/.test(nameLower)) {
      return ['Idle', 'Perch', 'Flap', 'Glide', 'Peck'];
    }
    if (/\b(fish|shark|whale|dolphin|koi|octopus|swim)\b/.test(nameLower)) {
      return ['Idle', 'Swim', 'Dart', 'Surface'];
    }
    return ['Idle', 'Trot', 'Gallop', 'RearUp', 'Graze'];
  }
  if (subjectCategory === 'environment') {
    return ['Dawn', 'Day', 'Sunset', 'Night2AM', 'Stormy'];
  }
  if (subjectCategory === 'weather_fx') {
    return ['Light', 'Medium', 'Heavy'];
  }
  if (subjectCategory === 'prop') {
    if (/\b(car|truck|bike|motorcycle|ship|boat|vehicle|rover)\b/.test(nameLower)) {
      return ['Parked', 'Cruising', 'HeadlightsOn', 'Turbo'];
    }
    if (/\b(door|chest|gate|window|portal|box)\b/.test(nameLower)) {
      return ['Closed', 'Open', 'Glowing'];
    }
    return ['Off', 'Glowing', 'AlarmRinging', 'Pulse'];
  }
  return ['Hover', 'ScanBeam', 'TentacleWave', 'EnergyPulse'];
}

function defaultPaletteForCategory(subjectCategory, nameLower) {
  if (subjectCategory === 'human') {
    return {
      base: '#3b82f6',
      shadow: '#1e3a8a',
      highlight: '#93c5fd',
      outline: '#0f172a',
      emissiveGlow: '#fde68a',
    };
  }
  if (subjectCategory === 'animal') {
    if (/\b(rat|mouse|mice|rodent|hamster|gerbil|squirrel|rabbit|bunny|hare)\b/.test(nameLower)) {
      return {
        base: '#94a3b8',
        shadow: '#475569',
        highlight: '#e2e8f0',
        outline: '#0f172a',
        emissiveGlow: '#fda4af',
      };
    }
    if (/\b(frog|toad)\b/.test(nameLower)) {
      return {
        base: '#4d7c0f',
        shadow: '#1a2e05',
        highlight: '#bef264',
        outline: '#0f172a',
        emissiveGlow: '#facc15',
      };
    }
    return {
      base: '#92400e',
      shadow: '#451a03',
      highlight: '#f59e0b',
      outline: '#0f172a',
      emissiveGlow: '#fde047',
    };
  }
  if (subjectCategory === 'environment') {
    return {
      base: '#1e293b',
      shadow: '#090d16',
      highlight: '#64748b',
      outline: '#020617',
      emissiveGlow: '#fbbf24',
    };
  }
  if (subjectCategory === 'weather_fx') {
    return {
      base: '#60a5fa',
      shadow: '#1d4ed8',
      highlight: '#dbeafe',
      outline: '#0f172a',
      emissiveGlow: '#f97316',
    };
  }
  if (subjectCategory === 'prop') {
    return {
      base: '#f59e0b',
      shadow: '#92400e',
      highlight: '#fef08a',
      outline: '#0f172a',
      emissiveGlow: '#fb923c',
    };
  }
  return {
    base: '#8b5cf6',
    shadow: '#3b0764',
    highlight: '#c4b5fd',
    outline: '#0f172a',
    emissiveGlow: '#22d3ee',
  };
}

function defaultPartsForCategory(subjectCategory, nameLower) {
  if (subjectCategory === 'human') {
    return [
      { id: 'torso', parentId: null, anchor: [0, -34], pivot: [0, -22], depthSide: 'mid', shape: 'tapered torso tunic with chest rise', emissive: false },
      { id: 'leftLeg', parentId: 'torso', anchor: [-5, -20], pivot: [-5, -20], depthSide: 'far', shape: 'articulated far leg & boot', emissive: false },
      { id: 'rightLeg', parentId: 'torso', anchor: [5, -20], pivot: [5, -20], depthSide: 'near', shape: 'articulated near leg & boot', emissive: false },
      { id: 'leftArm', parentId: 'torso', anchor: [-9, -44], pivot: [-9, -44], depthSide: 'far', shape: 'articulated far forearm & hand', emissive: false },
      { id: 'head', parentId: 'torso', anchor: [0, -56], pivot: [0, -48], depthSide: 'mid', shape: 'oval head with blinking eyes & brow curve', emissive: false },
      { id: 'rightArm', parentId: 'torso', anchor: [9, -44], pivot: [9, -44], depthSide: 'near', shape: 'articulated near forearm & hand', emissive: false },
    ];
  }
  if (subjectCategory === 'animal') {
    if (/\b(rat|mouse|mice|rodent|hamster|gerbil|squirrel|rabbit|bunny|hare)\b/.test(nameLower)) {
      return [
        { id: 'tail', parentId: 'torso', anchor: [-17, -12], pivot: [-17, -12], depthSide: 'far', shape: 'long curved pink bezier tail', emissive: false },
        { id: 'farPaws', parentId: 'torso', anchor: [-10, -4], pivot: [-10, -8], depthSide: 'far', shape: 'far fore & hind paws', emissive: false },
        { id: 'torso', parentId: null, anchor: [0, -15], pivot: [0, -12], depthSide: 'mid', shape: 'rounded gray furred rodent body & pale belly', emissive: false },
        { id: 'head', parentId: 'torso', anchor: [15, -16], pivot: [10, -14], depthSide: 'near', shape: 'tapered snout, pink nose, dark bead eye & twitching whiskers', emissive: false },
        { id: 'ears', parentId: 'head', anchor: [-3, -7], pivot: [-3, -7], depthSide: 'near', shape: 'two large round pink-lined ears', emissive: false },
        { id: 'nearPaws', parentId: 'torso', anchor: [8, -4], pivot: [8, -8], depthSide: 'near', shape: 'scampering near fore & hind paws', emissive: false },
      ];
    }
    if (/\b(frog|toad)\b/.test(nameLower)) {
      return [
        { id: 'farHindLeg', parentId: 'torso', anchor: [-8, -8], pivot: [-4, -10], depthSide: 'far', shape: 'folded muscular hind thigh', emissive: false },
        { id: 'torso', parentId: null, anchor: [0, -14], pivot: [0, -8], depthSide: 'mid', shape: 'spotted amphibian torso with cream belly', emissive: false },
        { id: 'vocalSac', parentId: 'torso', anchor: [12, -11], pivot: [10, -11], depthSide: 'mid', shape: 'expanding throat sac', emissive: false },
        { id: 'eyes', parentId: 'torso', anchor: [12, -24], pivot: [12, -24], depthSide: 'near', shape: 'golden raised eye domes with slit pupils', emissive: true },
        { id: 'nearHindLeg', parentId: 'torso', anchor: [-7, -7], pivot: [-5, -9], depthSide: 'near', shape: 'articulated near hind leg & webbed foot', emissive: false },
      ];
    }
    return [
      { id: 'farLegs', parentId: 'torso', anchor: [-10, -14], pivot: [-10, -24], depthSide: 'far', shape: 'far fore & hind legs', emissive: false },
      { id: 'tail', parentId: 'torso', anchor: [-18, -26], pivot: [-16, -26], depthSide: 'far', shape: 'flowing bezier tail', emissive: false },
      { id: 'torso', parentId: null, anchor: [0, -24], pivot: [0, -24], depthSide: 'mid', shape: 'muscular animal torso with chest & flank gradient', emissive: false },
      { id: 'head', parentId: 'torso', anchor: [16, -34], pivot: [12, -28], depthSide: 'near', shape: 'animal head, muzzle, ears & glowing eye', emissive: true },
      { id: 'nearLegs', parentId: 'torso', anchor: [8, -14], pivot: [8, -24], depthSide: 'near', shape: 'near articulated legs with hooves/paws', emissive: false },
    ];
  }
  if (subjectCategory === 'environment') {
    return [
      { id: 'skyDome', parentId: null, anchor: [0, 0], pivot: [0, 0], depthSide: 'far', shape: 'atmospheric multi-stop sky gradient + sun/moon disc', emissive: true },
      { id: 'farRidges', parentId: null, anchor: [0, 0.55], pivot: [0, 0.55], depthSide: 'far', shape: '0.25x parallax distant peaks & haze', emissive: false },
      { id: 'midSilhouettes', parentId: null, anchor: [0, 0.72], pivot: [0, 0.72], depthSide: 'mid', shape: '0.65x parallax structures/trees with window/lantern glow', emissive: true },
      { id: 'foregroundGround', parentId: null, anchor: [0, 0.85], pivot: [0, 0.85], depthSide: 'near', shape: '1.25x parallax ground silhouettes & floor bounce', emissive: false },
    ];
  }
  if (subjectCategory === 'weather_fx') {
    return [
      { id: 'ambientVeil', parentId: null, anchor: [0, 0], pivot: [0, 0], depthSide: 'far', shape: 'soft atmospheric wash & mist ribbons', emissive: false },
      { id: 'primaryParticles', parentId: null, anchor: [0, 0.5], pivot: [0, 0.5], depthSide: 'mid', shape: 'intensity-scaled streaks, embers, flames, or snowflakes', emissive: true },
      { id: 'groundSplashes', parentId: null, anchor: [0, 0.78], pivot: [0, 0.78], depthSide: 'near', shape: 'impact ripples, glowing sparks & floor reflection', emissive: true },
    ];
  }
  if (subjectCategory === 'prop') {
    return [
      { id: 'bodyShell', parentId: null, anchor: [0, -18], pivot: [0, 0], depthSide: 'mid', shape: 'chamfered multi-stop cel housing/chassis', emissive: false },
      { id: 'emissiveCore', parentId: 'bodyShell', anchor: [0, -24], pivot: [0, -24], depthSide: 'near', shape: 'state-reactive lamp/screen/headlight emitter', emissive: true },
      { id: 'trimDetail', parentId: 'bodyShell', anchor: [0, -12], pivot: [0, -12], depthSide: 'near', shape: 'metallic rivets, hinges, or dial hands', emissive: false },
    ];
  }
  return [
    { id: 'backAppendages', parentId: 'coreBody', anchor: [-10, -32], pivot: [-6, -32], depthSide: 'far', shape: 'organic tentacles, fin spines, or hovering rings', emissive: false },
    { id: 'coreBody', parentId: null, anchor: [0, -40], pivot: [0, -36], depthSide: 'mid', shape: 'levitating multi-stop sci-fi/alien cranium & torso', emissive: false },
    { id: 'sensorEyes', parentId: 'coreBody', anchor: [6, -46], pivot: [6, -46], depthSide: 'near', shape: 'glowing multi-eye visor or crystalline eye cluster', emissive: true },
    { id: 'frontTendrils', parentId: 'coreBody', anchor: [8, -28], pivot: [8, -32], depthSide: 'near', shape: 'wave-animated anterior tentacles / orbiting shards', emissive: true },
  ];
}

function normalizePass1Blueprint(rawParsed, fallbackObj) {
  const src = rawParsed && typeof rawParsed === 'object' ? rawParsed : {};
  const rawCat = String(src.subjectCategory || fallbackObj.subjectCategory || 'fantasy_scifi').toLowerCase();
  const subjectCategory = SUBJECT_CATEGORIES.has(rawCat) ? rawCat : fallbackObj.subjectCategory;
  const subjectName = String(src.subjectName || src.name || fallbackObj.subjectName || 'Custom Subject')
    .trim()
    .slice(0, 48);

  const inferredRole =
    src.assetRole === 'character' ||
    src.assetRole === 'equipment' ||
    src.assetRole === 'background' ||
    src.assetRole === 'overlay'
      ? src.assetRole
      : subjectCategory === 'environment'
      ? 'background'
      : subjectCategory === 'weather_fx'
      ? 'overlay'
      : subjectCategory === 'prop'
      ? 'equipment'
      : 'character';

  const fallbackPal = fallbackObj.palette;
  const rawPal = src.palette && typeof src.palette === 'object' ? src.palette : {};
  const palette = {
    base: HEX_COLOR_RE.test(String(rawPal.base || '')) ? String(rawPal.base) : fallbackPal.base,
    shadow: HEX_COLOR_RE.test(String(rawPal.shadow || '')) ? String(rawPal.shadow) : fallbackPal.shadow,
    highlight: HEX_COLOR_RE.test(String(rawPal.highlight || '')) ? String(rawPal.highlight) : fallbackPal.highlight,
    outline: HEX_COLOR_RE.test(String(rawPal.outline || '')) ? String(rawPal.outline) : fallbackPal.outline,
    emissiveGlow: HEX_COLOR_RE.test(String(rawPal.emissiveGlow || ''))
      ? String(rawPal.emissiveGlow)
      : fallbackPal.emissiveGlow,
  };

  const parts =
    Array.isArray(src.parts) && src.parts.length > 0
      ? src.parts.slice(0, 12).map((pt, idx) => ({
          id: String(pt?.id || `part_${idx + 1}`).slice(0, 32),
          parentId: pt?.parentId ? String(pt.parentId).slice(0, 32) : null,
          anchor: Array.isArray(pt?.anchor) && pt.anchor.length >= 2
            ? [Number(pt.anchor[0]) || 0, Number(pt.anchor[1]) || 0]
            : [0, -24],
          pivot: Array.isArray(pt?.pivot) && pt.pivot.length >= 2
            ? [Number(pt.pivot[0]) || 0, Number(pt.pivot[1]) || 0]
            : [0, -24],
          depthSide:
            pt?.depthSide === 'far' || pt?.depthSide === 'near' ? pt.depthSide : 'mid',
          shape: String(pt?.shape || 'sculpted layered vector part').slice(0, 120),
          emissive: Boolean(pt?.emissive),
        }))
      : fallbackObj.parts;

  const rawActions = Array.isArray(src.tailoredActions)
    ? src.tailoredActions
    : Array.isArray(src.actions)
    ? src.actions
    : fallbackObj.tailoredActions;
  const tailoredActions = Array.from(
    new Set(
      rawActions
        .map((a) => String(a || '').trim())
        .filter((a) => a.length >= 2 && a.length <= 28)
    )
  ).slice(0, 6);

  return {
    ...fallbackObj,
    ...src,
    subjectCategory,
    subjectName,
    name: subjectName,
    assetRole: inferredRole,
    palette,
    parts,
    tailoredActions: tailoredActions.length > 0 ? tailoredActions : fallbackObj.tailoredActions,
    fx: { ...fallbackObj.fx, ...(src.fx && typeof src.fx === 'object' ? src.fx : {}) },
  };
}

/**
 * Compresses & caps uploaded PNG/JPG/WebP images to <=1024px clean base64 data URLs before Vision API calls.
 */
export async function prepareUploadedImageForVision(file, maxDimension = 1024) {
  if (!file) throw new Error('No image file selected.');
  const rawDataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read uploaded image.'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return {
      dataUrl: rawDataUrl,
      name: file.name || 'image.png',
      mimeType: file.type || 'image/png',
      width: 960,
      height: 540,
    };
  }

  return await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const origW = img.naturalWidth || 960;
      const origH = img.naturalHeight || 540;
      const maxCap = Math.max(256, Number(maxDimension) || 1024);
      const ratio = Math.min(1, maxCap / Math.max(origW, origH));
      const targetW = Math.max(64, Math.round(origW * ratio));
      const targetH = Math.max(64, Math.round(origH * ratio));
      try {
        const c = document.createElement('canvas');
        c.width = targetW;
        c.height = targetH;
        const gctx = c.getContext('2d');
        if (!gctx) {
          resolve({
            dataUrl: rawDataUrl,
            name: file.name || 'image.png',
            mimeType: file.type || 'image/png',
            width: origW,
            height: origH,
          });
          return;
        }
        gctx.drawImage(img, 0, 0, targetW, targetH);
        const preferPng = /png/i.test(String(file.type || file.name)) && targetW * targetH <= 768 * 768;
        const mimeType = preferPng ? 'image/png' : 'image/jpeg';
        const compressed = preferPng ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.86);
        const finalUrl = compressed.length < rawDataUrl.length || ratio < 1 ? compressed : rawDataUrl;
        resolve({
          dataUrl: finalUrl,
          name: file.name || 'image.png',
          mimeType,
          width: targetW,
          height: targetH,
        });
      } catch {
        resolve({
          dataUrl: rawDataUrl,
          name: file.name || 'image.png',
          mimeType: file.type || 'image/png',
          width: origW,
          height: origH,
        });
      }
    };
    img.onerror = () =>
      resolve({
        dataUrl: rawDataUrl,
        name: file.name || 'image.png',
        mimeType: file.type || 'image/png',
        width: 960,
        height: 540,
      });
    img.src = rawDataUrl;
  });
}

/**
 * Appends a verified Studio training example to `c:\projects\Studio\dataset\studio_finetune.jsonl`
 * via the Vite Studio dataset endpoint (safe no-op outside browser/dev server).
 */
export async function appendDatasetRecord(record) {
  if (typeof fetch !== 'function' || !record || typeof record !== 'object') {
    return false;
  }
  try {
    const payload = {
      record: {
        timestamp: new Date().toISOString(),
        ...record,
      },
    };
    const res = await fetch('/__studio_dataset/append', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return Boolean(res.ok);
  } catch {
    return false;
  }
}

async function samplePaletteFromImageDataUrl(dataUrl) {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof dataUrl !== 'string' ||
    !dataUrl.startsWith('data:image/')
  ) {
    return null;
  }
  return await new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), 1500);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const c = document.createElement('canvas');
        c.width = 48;
        c.height = 48;
        const gctx = c.getContext('2d');
        if (!gctx) return resolve(null);
        gctx.drawImage(img, 0, 0, 48, 48);
        const pixels = gctx.getImageData(0, 0, 48, 48).data;
        const buckets = new Map();
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] < 80) continue;
          const r = pixels[i];
          const g = pixels[i + 1];
          const b = pixels[i + 2];
          // Quantize into 24-step buckets so dominant colors cluster cleanly
          const qr = Math.round(r / 24) * 24;
          const qg = Math.round(g / 24) * 24;
          const qb = Math.round(b / 24) * 24;
          const key = `${qr},${qg},${qb}`;
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          const prev = buckets.get(key) || { r, g, b, lum, sat, count: 0 };
          prev.count += 1;
          buckets.set(key, prev);
        }
        const entries = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
        if (entries.length === 0) return resolve(null);
        const toHex = (e) =>
          `#${[e.r, e.g, e.b].map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')}`;
        const nonNearExtreme = entries.filter((e) => e.lum > 24 && e.lum < 240);
        const baseEntry = nonNearExtreme[0] || entries[0];
        const sortedByLum = [...entries].sort((a, b) => a.lum - b.lum);
        const shadowEntry = sortedByLum[Math.min(1, sortedByLum.length - 1)] || baseEntry;
        const highlightEntry = sortedByLum[Math.max(0, sortedByLum.length - 1)] || baseEntry;
        const vividEntry = [...entries].sort((a, b) => b.sat - a.sat)[0] || highlightEntry;
        resolve({
          base: toHex(baseEntry),
          shadow: toHex(shadowEntry),
          highlight: toHex(highlightEntry),
          outline: '#0f172a',
          emissiveGlow: toHex(vividEntry),
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = dataUrl;
  });
}

/**
 * Pass 1 — Universal Vision Visual Detection:
 * Extracts structured `subjectCategory`, `subjectName`, `palette`, hierarchical `parts`,
 * and 4-6 `tailoredActions` from an uploaded PNG/JPG (Cloud Vision / Ollama Vision / heuristic fallback).
 */
export async function analyzeUploadedImageForForge(imageInfo, options = {}) {
  const dataUrl = String(imageInfo?.dataUrl || '').trim();
  const rawName = String(imageInfo?.name || 'Uploaded Subject')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  const userNote = String(options?.userPrompt || '').trim();
  const combinedHint = `${rawName} ${userNote}`.trim();
  const w = Number(imageInfo?.width) || 960;
  const h = Number(imageInfo?.height) || 540;
  const isWide = w >= h * 1.25;
  const nameLower = combinedHint.toLowerCase();

  const localFallback = (sampledPal = null) => {
    let subjectCategory = 'fantasy_scifi';
    if (/\b(rain|snow|fog|mist|campfire|bonfire|fire|ember|storm|wind|lightning|sunbeam)\b/.test(nameLower)) {
      subjectCategory = 'weather_fx';
    } else if (/\b(bg|backdrop|forest|room|city|meadow|mountain|sunset|night|sky|landscape|scene|street|castle|alley|desk|office)\b/.test(nameLower)) {
      subjectCategory = 'environment';
    } else if (/\b(man|woman|boy|girl|person|human|hero|knight|worker|student|wizard|ninja|samurai|portrait)\b/.test(nameLower)) {
      subjectCategory = 'human';
    } else if (/\b(frog|toad|rat|mouse|mice|rodent|hamster|squirrel|rabbit|bunny|horse|wolf|fox|dog|cat|lion|tiger|bear|panda|elephant|donkey|deer|cow|bird|eagle|owl|fish|shark|animal|pet)\b/.test(nameLower)) {
      subjectCategory = 'animal';
    } else if (/\b(sword|blade|gun|rifle|lamp|lantern|clock|phone|car|bike|bicycle|truck|door|chest|chair|box|gift|bottle|hat|crown|shield)\b/.test(nameLower)) {
      subjectCategory = 'prop';
    } else if (/\b(alien|ufo|monster|dragon|mech|robot|drone|spirit|crystal|portal|orb|tentacle|demon|cyber)\b/.test(nameLower)) {
      subjectCategory = 'fantasy_scifi';
    } else if (isWide) {
      subjectCategory = 'environment';
    }

    const assetRole =
      subjectCategory === 'environment'
        ? 'background'
        : subjectCategory === 'weather_fx'
        ? 'overlay'
        : subjectCategory === 'prop'
        ? 'equipment'
        : 'character';
    const motion =
      /\b(horse|gallop|run|sprint|chase)\b/.test(nameLower)
        ? 'gallopBounce'
        : assetRole === 'background'
        ? 'drift'
        : 'breathe';
    const fx = {
      campfire: /\b(camp|fire|hearth|flame|bonfire)\b/.test(nameLower),
      sunbeams: /\b(golden|meadow|sun|ray|morning|sunset|forest)\b/.test(nameLower),
      mist: /\b(mist|fog|night|forest|spooky)\b/.test(nameLower),
      dustMotes: /\b(golden|room|dust|candle|magic|sunset|meadow)\b/.test(nameLower),
      rainStreaks: /\b(rain|storm|streetlamp|wet)\b/.test(nameLower),
    };
    const niceName = rawName ? rawName.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 42) : 'Custom Subject';
    return {
      subjectCategory,
      subjectName: niceName,
      name: niceName,
      assetRole,
      palette: sampledPal || defaultPaletteForCategory(subjectCategory, nameLower),
      parts: defaultPartsForCategory(subjectCategory, nameLower),
      tailoredActions: defaultActionsForCategory(subjectCategory, nameLower),
      motion,
      fx,
      description: `Detected ${subjectCategory.replace('_', ' / ')} blueprint "${niceName}" (${w}x${h}).`,
      source: 'local',
    };
  };
  const fallbackWithPixels = async () => localFallback(await samplePaletteFromImageDataUrl(dataUrl));

  const useCloud = hasValidCloudAi(options.cloudAi);
  const visionOllama = !useCloud && isVisionCapableOllamaModel(options.model);
  if ((!useCloud && !visionOllama) || !dataUrl.startsWith('data:image/')) {
    return await fallbackWithPixels();
  }

  const sysPrompt = [
    'You are Pass 1 (Visual Blueprint Extractor) of a Cutout Vector & Lit 3D animation compiler.',
    'Inspect the uploaded image closely (silhouette, proportions, exact colors, limbs/appendages, glow areas, environment depth).',
    'Return ONLY valid JSON matching this schema:',
    '{',
    '  "subjectCategory": "human" | "animal" | "environment" | "weather_fx" | "prop" | "fantasy_scifi",',
    '  "subjectName": "concise 2-4 word name",',
    '  "assetRole": "character" | "equipment" | "background" | "overlay",',
    '  "palette": { "base": "#hex", "shadow": "#hex", "highlight": "#hex", "outline": "#hex", "emissiveGlow": "#hex" },',
    '  "parts": [{ "id": "string", "parentId": "string|null", "anchor": [x, y], "pivot": [x, y], "depthSide": "far"|"mid"|"near", "shape": "short geometric/bezier description", "emissive": boolean }],',
    '  "tailoredActions": ["4-6 context-authentic actions or states invented specifically for this subject"],',
    '  "motion": "none" | "breathe" | "drift" | "gallopBounce",',
    '  "fx": { "campfire": boolean, "sunbeams": boolean, "mist": boolean, "dustMotes": boolean, "rainStreaks": boolean },',
    '  "description": "one concise visual summary sentence"',
    '}',
    'NEVER force human limbs on animals, aliens, tentacles, props, backgrounds, or weather FX.',
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16000);

  try {
    if (useCloud) {
      const cloudAi = options.cloudAi;
      const prov = cloudAi.provider || 'gemini';
      const model = getCloudModelName(cloudAi);
      const apiKey = String(cloudAi.apiKey || '').trim();

      if (prov === 'gemini') {
        const m = dataUrl.match(/^data:(image\/[\w+.-]+);base64,(.+)$/);
        if (!m) return await fallbackWithPixels();
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sysPrompt }] },
            contents: [
              {
                role: 'user',
                parts: [
                  { text: `Image name: "${rawName}". ${userNote ? `User notes: "${userNote}". ` : ''}Extract the Pass 1 Visual Blueprint JSON.` },
                  { inlineData: { mimeType: m[1], data: m[2] } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 900,
              responseMimeType: 'application/json',
              ...(model.includes('2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
            },
          }),
        });
        if (!res.ok) return await fallbackWithPixels();
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        return {
          ...normalizePass1Blueprint(parseStructuredJsonSafe(rawText), localFallback()),
          source: prov,
        };
      }

      const defaultBase =
        prov === 'openrouter'
          ? 'https://openrouter.ai/api/v1'
          : prov === 'groq'
          ? 'https://api.groq.com/openai/v1'
          : 'https://api.openai.com/v1';
      const baseUrl = String(cloudAi.baseUrl || defaultBase).replace(/\/+$/, '');
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0.2,
          max_tokens: 900,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: sysPrompt },
            {
              role: 'user',
              content: [
                { type: 'text', text: `Image name: "${rawName}". ${userNote ? `User notes: "${userNote}". ` : ''}Extract Pass 1 Visual Blueprint JSON.` },
                { type: 'image_url', image_url: { url: dataUrl } },
              ],
            },
          ],
        }),
      });
      if (!res.ok) return await fallbackWithPixels();
      const data = await res.json();
      const rawText = data?.choices?.[0]?.message?.content || '';
      return {
        ...normalizePass1Blueprint(parseStructuredJsonSafe(rawText), localFallback()),
        source: prov,
      };
    }

    // Ollama multimodal vision path
    const b64Match = dataUrl.match(/^data:image\/[\w+.-]+;base64,(.+)$/);
    if (!b64Match) return await fallbackWithPixels();
    const candidates = resolveOllamaUrls(options.baseUrl);
    for (const endpoint of candidates) {
      try {
        const res = await fetch(`${endpoint}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model: options.model,
            stream: false,
            format: 'json',
            messages: [
              { role: 'system', content: sysPrompt },
              {
                role: 'user',
                content: `Image name: "${rawName}". ${userNote ? `User notes: "${userNote}". ` : ''}Extract Pass 1 Visual Blueprint JSON.`,
                images: [b64Match[1]],
              },
            ],
          }),
        });
        if (!res.ok) continue;
        const data = await res.json();
        const rawText = data?.message?.content ?? data?.response ?? '';
        if (rawText) {
          return {
            ...normalizePass1Blueprint(parseStructuredJsonSafe(rawText), localFallback()),
            source: 'ollama',
          };
        }
      } catch {
        // Try next candidate
      }
    }
    return await fallbackWithPixels();
  } catch {
    return await fallbackWithPixels();
  } finally {
    clearTimeout(timer);
  }
}

function getCategoryRigRulesPrompt(subjectCategory) {
  switch (subjectCategory) {
    case 'human':
      return 'CATEGORY RIG RULES (Human): Build hierarchical pivot joints (head, torso, leftArm/far, rightArm/near, leftLeg/far, rightLeg/near, blinking eyes, eyebrow emotion tilts, subtle chest breathing). Implement tailored actions/states like Idle, Walk, Run, SitDesk, Overthink, PhoneScroll, Wave.';
    case 'animal':
      return 'CATEGORY RIG RULES (Animal/Creature): Enforce species-accurate anatomy and gait cycles (e.g. Trot/Gallop/RearUp/Graze for quadrupeds, Crouch/Hop/Croak for frogs, Perch/Flap/Glide for birds, Swim/Dart for fish) with darker shaded far-side legs.';
    case 'environment':
      return 'CATEGORY RIG RULES (Background/Environment): Render across full width x height with layered perspective depth (0.2x far sky/hills to 1.4x foreground ground silhouettes) plus lighting/time-of-day states (Dawn, Day, Sunset, Night2AM, Stormy) and glowCtx light sources.';
    case 'weather_fx':
      return 'CATEGORY RIG RULES (Weather/Atmospheric FX): Render across width x height scaling particle count, velocity, wind slant, ground splashes, and glowCtx flashes/embers by state intensity (Light, Medium, Heavy).';
    case 'prop':
      return 'CATEGORY RIG RULES (Prop/Vehicle/Interactive): Render beveled cutout shading + functional states (e.g. Off, Glowing, AlarmRinging or Parked, Cruising, HeadlightsOn or Closed, Open) with glowCtx bloom on active lights.';
    default:
      return 'CATEGORY RIG RULES (Fantasy/Sci-Fi/Unknown): NEVER force rigid human limbs onto unfamiliar subjects. Directly rig every detected part/appendage in `parts` (tentacles, multiple eyes, wings, horns, floating crystals/shards) with organic sinusoidal wave physics, levitation hover, and glowCtx bloom for states like Hover, ScanBeam, TentacleWave, EnergyPulse.';
  }
}

function synthesizeUniversalCategoryBlueprint(detection, userPrompt = '', roleHint = 'character') {
  const cat = detection?.subjectCategory || 'fantasy_scifi';
  const pal = detection?.palette || defaultPaletteForCategory(cat, '');
  const actions =
    Array.isArray(detection?.tailoredActions) && detection.tailoredActions.length > 0
      ? detection.tailoredActions
      : defaultActionsForCategory(cat, String(detection?.subjectName || '').toLowerCase());
  const actionsTag = actions.join(', ');
  const subjectName = detection?.subjectName || detection?.name || 'Alien Sentinel';
  const promptText = `${subjectName} ${userPrompt}`.toLowerCase();

  // Reuse specialized animal/prop/environment builders when text Forge covers the species accurately
  if (cat === 'animal' || /\b(frog|toad|elephant|rat|mouse|mice|rodent|hamster|rabbit|bunny|squirrel|donkey|deer|dragon|bird|eagle|owl|cow|wolf|fox|dog|horse)\b/.test(promptText)) {
    const localAnimal = buildEquipmentBlueprintLocally(
      `${subjectName}. ${userPrompt}`,
      { assetRole: 'character' }
    );
    return {
      ...localAnimal,
      name: subjectName,
      supportedActions: extractActionsFromDrawCode(localAnimal.drawCode),
      detectedBlueprint: detection,
    };
  }
  if (cat === 'human') {
    const localHuman = buildEquipmentBlueprintLocally(
      `human warrior ${subjectName}. ${userPrompt}`,
      { assetRole: 'character' }
    );
    return {
      ...localHuman,
      name: subjectName,
      supportedActions: extractActionsFromDrawCode(localHuman.drawCode),
      detectedBlueprint: detection,
    };
  }
  if (
    cat === 'prop' &&
    /\b(helmet|hat|crown|sword|blade|axe|hammer|spear|bow|gun|rifle|pistol|shield|cloak|cape|armor|staff|wand|lantern|lamp|bike|bicycle|car|truck|boat|ship|tree|house|door|portal|chest|campfire)\b/.test(promptText)
  ) {
    const localProp = buildEquipmentBlueprintLocally(`${subjectName}. ${userPrompt}`, {
      assetRole: roleHint === 'character' ? 'equipment' : roleHint || 'equipment',
    });
    return {
      ...localProp,
      name: subjectName,
      supportedActions: extractActionsFromDrawCode(localProp.drawCode),
      detectedBlueprint: detection,
    };
  }
  if (cat === 'environment') {
    const drawCode = `// Universal Cutout Environment Blueprint (${subjectName})
// @actions: ${actionsTag}
export default {
  actions: ${JSON.stringify(actions)},
  draw(ctx, state, t, helpers) {
    const W = helpers.width || 960;
    const H = helpers.height || 540;
    const s = helpers.scale || 1;
    const gY = helpers.groundY || H * 0.78;
    const pan = helpers.camX || 0;
    const mode = String(state?.action || helpers.action || '${actions[0] || 'Night2AM'}').toLowerCase();
    const isNight = mode.includes('night') || mode.includes('storm');
    const isSunset = mode.includes('sunset') || mode.includes('dawn');
    const isStorm = mode.includes('storm');

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, isStorm ? '#040711' : isNight ? '#060a18' : isSunset ? '#2e1065' : '${pal.shadow}');
    sky.addColorStop(0.6, isSunset ? '#c2410c' : '${pal.base}');
    sky.addColorStop(1, isNight ? '#0f172a' : '${pal.highlight}');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Celestial Disc + glowCtx bloom
    const sunX = W * 0.76;
    const sunY = isSunset ? H * 0.44 : H * 0.22;
    ctx.fillStyle = isNight ? '#fef9c3' : '${pal.emissiveGlow}';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 24 * s, 0, Math.PI * 2);
    ctx.fill();
    if (helpers.glowCtx) {
      const gg = helpers.glowCtx.createRadialGradient(sunX, sunY, 4 * s, sunX, sunY, 88 * s);
      gg.addColorStop(0, isNight ? 'rgba(254,249,195,0.6)' : 'rgba(251,191,36,0.75)');
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      helpers.glowCtx.fillStyle = gg;
      helpers.glowCtx.beginPath();
      helpers.glowCtx.arc(sunX, sunY, 88 * s, 0, Math.PI * 2);
      helpers.glowCtx.fill();
    }

    // Far Layer (0.25x parallax)
    ctx.fillStyle = '${pal.shadow}';
    ctx.beginPath();
    ctx.moveTo(0, gY);
    for (let i = 0; i <= 8; i++) {
      const px = (i / 8) * W - ((pan * 0.25) % 40);
      const py = gY - (52 + Math.sin(i * 1.4) * 28) * s;
      ctx.lineTo(px, py);
    }
    ctx.lineTo(W, gY);
    ctx.closePath();
    ctx.fill();

    // Mid Layer (0.65x parallax ridges + windows)
    ctx.fillStyle = '${pal.outline}';
    for (let i = 0; i < 7; i++) {
      const bx = ((i * 135 - pan * 0.65) % (W + 140) + (W + 140)) % (W + 140) - 70;
      const bh = (68 + (i % 3) * 32) * s;
      ctx.fillRect(bx, gY - bh, 52 * s, bh);
      if (isNight || isSunset) {
        ctx.fillStyle = '${pal.emissiveGlow}';
        ctx.fillRect(bx + 14 * s, gY - bh + 18 * s, 9 * s, 12 * s);
        ctx.fillRect(bx + 29 * s, gY - bh + 18 * s, 9 * s, 12 * s);
        ctx.fillStyle = '${pal.outline}';
      }
    }

    // Ground & near 1.25x foreground lip
    ctx.fillStyle = '#050811';
    ctx.fillRect(0, gY, W, H - gY);
  }
};`;
    return {
      name: subjectName,
      assetRole: 'background',
      category: 'Backgrounds',
      subCategory: 'Vision Cutout',
      anchor: 'groundWorld',
      gripType: 'ground_prop',
      tags: ['environment', 'parallax', ...actions.map((a) => a.toLowerCase())],
      description: detection?.description || `Multi-layer cutout backdrop for ${subjectName}.`,
      reasoning: `Synthesized category-aware cutout environment from Pass 1 blueprint.`,
      drawCode,
      supportedActions: actions,
      detectedBlueprint: detection,
      compileError: '',
      source: 'fallback',
    };
  }

  if (cat === 'weather_fx') {
    const drawCode = `// Universal Cutout Weather / FX (${subjectName})
// @actions: ${actionsTag}
export default {
  actions: ${JSON.stringify(actions)},
  draw(ctx, state, t, helpers) {
    const W = helpers.width || 540;
    const H = helpers.height || 960;
    const s = helpers.scale || 1;
    const gY = helpers.groundY || H * 0.78;
    const mode = String(state?.action || helpers.action || 'medium').toLowerCase();
    const mult = mode.includes('heavy') ? 1.8 : mode.includes('light') ? 0.55 : 1.1;
    const count = Math.round(36 * mult);

    ctx.save();
    ctx.strokeStyle = '${pal.base}';
    ctx.fillStyle = '${pal.highlight}';
    ctx.lineWidth = (1.3 * mult * 0.85) * s;
    for (let i = 0; i < count; i++) {
      const rx = ((i * 73 + t * 145 * mult) % (W + 40)) - 20;
      const ry = ((i * 59 + t * 380 * mult) % gY);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 6 * s * mult, ry + 16 * s);
      ctx.stroke();
      if (i % 5 === 0) {
        const rippleR = ((t * 3 + i * 0.37) % 1) * 9 * s;
        ctx.globalAlpha = 1 - rippleR / (9 * s);
        ctx.beginPath();
        ctx.ellipse(rx, gY + (i % 14) * s, rippleR, rippleR * 0.32, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    if (helpers.glowCtx && mode.includes('heavy')) {
      const flash = Math.max(0, Math.sin(t * 7.5) > 0.94 ? 0.55 : 0);
      if (flash > 0.01) {
        helpers.glowCtx.fillStyle = 'rgba(186, 230, 253, ' + flash + ')';
        helpers.glowCtx.fillRect(0, 0, W, gY);
      }
    }
    ctx.restore();
  }
};`;
    return {
      name: subjectName,
      assetRole: 'overlay',
      category: 'Effects',
      subCategory: 'Vision Cutout FX',
      anchor: 'groundWorld',
      gripType: 'ground_prop',
      tags: ['weather', 'fx', ...actions.map((a) => a.toLowerCase())],
      description: detection?.description || `Intensity-driven cutout atmospheric overlay (${subjectName}).`,
      reasoning: `Synthesized category-aware weather FX from Pass 1 blueprint.`,
      drawCode,
      supportedActions: actions,
      detectedBlueprint: detection,
      compileError: '',
      source: 'fallback',
    };
  }

  // Universal Unknown / Fantasy / Sci-Fi / Prop Creature Rig (e.g. Aliens, Tentacle Monsters, Orbiting Relics)
  const drawCode = `// Universal Cutout Sci-Fi / Fantasy Subject (${subjectName})
// @actions: ${actionsTag}
export default {
  actions: ${JSON.stringify(actions)},
  draw(ctx, state, t, helpers) {
    const s = helpers.scale || 1;
    const act = String(state?.action || helpers.action || 'hover').toLowerCase();
    const isScan = act.includes('scan') || act.includes('beam') || act.includes('attack') || act.includes('alarm');
    const isPulse = act.includes('pulse') || act.includes('glow') || act.includes('energy');
    const isWave = act.includes('wave') || act.includes('tentacle');
    const hoverY = (-46 + Math.sin(t * (isPulse ? 4.4 : 2.5)) * (isPulse ? 7 : 4.5)) * s;

    ctx.save();
    // Ground Contact Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 1.5 * s, 20 * s, 5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, hoverY);
    ctx.strokeStyle = '${pal.outline}';
    ctx.lineWidth = 1.6 * s;
    ctx.lineCap = 'round';

    // Far-side organic tentacles / fins (darker shaded for layer separation)
    for (let i = -1; i <= 1; i++) {
      const sway = Math.sin(t * (isWave ? 7.2 : 3.6) + i * 1.4) * (isWave ? 11 : 6) * s;
      ctx.strokeStyle = '${pal.shadow}';
      ctx.lineWidth = 3.8 * s;
      ctx.beginPath();
      ctx.moveTo(i * 7 * s, 10 * s);
      ctx.quadraticCurveTo(i * 12 * s + sway, 22 * s, i * 15 * s - sway * 0.5, 34 * s);
      ctx.stroke();
    }

    // Main sculpted multi-stop cutout body/cranium
    const bodyGrad = ctx.createLinearGradient(-16 * s, -28 * s, 16 * s, 18 * s);
    bodyGrad.addColorStop(0, '${pal.highlight}');
    bodyGrad.addColorStop(0.5, '${pal.base}');
    bodyGrad.addColorStop(1, '${pal.shadow}');
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = '${pal.outline}';
    ctx.lineWidth = 1.7 * s;
    ctx.beginPath();
    ctx.ellipse(0, -6 * s, 18 * s, 21 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Near-side tendrils & glowing crests
    for (const side of [-1, 1]) {
      const swing = Math.cos(t * (isWave ? 7.6 : 4.1) + side) * (isWave ? 10 : 5) * s;
      ctx.strokeStyle = '${pal.base}';
      ctx.lineWidth = 3.4 * s;
      ctx.beginPath();
      ctx.moveTo(side * 12 * s, 4 * s);
      ctx.quadraticCurveTo(side * 22 * s, 14 * s + swing, side * 18 * s + swing * 0.6, 26 * s);
      ctx.stroke();
    }

    // Rim Light Edge Highlight
    if (typeof helpers.drawRimLight === 'function') {
      helpers.drawRimLight(ctx, 0, -6 * s, 19 * s, '${pal.emissiveGlow}', 0.45);
    }

    // Multi-eye / Emissive Sensor Core + glowCtx Bloom
    const eyeGlow = isPulse || isScan ? 1.0 : 0.72 + Math.sin(t * 4) * 0.2;
    for (const [ex, ey, er] of [[-6, -9, 3.2], [6, -9, 3.2], [0, -16, 2.4]]) {
      ctx.fillStyle = '${pal.emissiveGlow}';
      ctx.beginPath();
      ctx.arc(ex * s, ey * s, er * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(ex * s, ey * s, (er * 0.38) * s, 0, Math.PI * 2);
      ctx.fill();
    }

    if (isScan) {
      const beamGrad = ctx.createLinearGradient(0, -6 * s, 0, 46 * s);
      beamGrad.addColorStop(0, 'rgba(34, 211, 238, 0.55)');
      beamGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(-6 * s, -4 * s);
      ctx.lineTo(-24 * s, 46 * s);
      ctx.lineTo(24 * s, 46 * s);
      ctx.lineTo(6 * s, -4 * s);
      ctx.closePath();
      ctx.fill();
    }

    if (helpers.glowCtx) {
      helpers.glowCtx.save();
      const rg = helpers.glowCtx.createRadialGradient(0, -10 * s, 2 * s, 0, -10 * s, (isPulse ? 42 : 28) * s);
      rg.addColorStop(0, '${pal.emissiveGlow}');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      helpers.glowCtx.globalAlpha = eyeGlow;
      helpers.glowCtx.fillStyle = rg;
      helpers.glowCtx.beginPath();
      helpers.glowCtx.arc(0, -10 * s, (isPulse ? 42 : 28) * s, 0, Math.PI * 2);
      helpers.glowCtx.fill();
      helpers.glowCtx.restore();
    }
    ctx.restore();
  }
};`;
  return {
    name: subjectName,
    assetRole: roleHint === 'equipment' && cat === 'prop' ? 'equipment' : 'character',
    category: cat === 'prop' ? 'Props' : 'Characters',
    subCategory: 'Vision Cutout',
    anchor: 'groundWorld',
    gripType: cat === 'prop' ? 'ground_prop' : 'companion',
    tags: [cat, subjectName.toLowerCase(), ...actions.map((a) => a.toLowerCase())],
    description: detection?.description || `Category-aware cutout procedural asset for ${subjectName}.`,
    reasoning: `Rigged from Pass 1 detected parts (${(detection?.parts || []).map((p) => p.id).join(', ')}) with ${actions.join(', ')}.`,
    drawCode,
    supportedActions: actions,
    detectedBlueprint: detection,
    compileError: '',
    source: 'fallback',
  };
}

async function callVisionStructuredImages(sysPrompt, userText, dataUrls, options, signal, maxTokens = 4096) {
  const useCloud = hasValidCloudAi(options.cloudAi);
  const visionOllama = !useCloud && isVisionCapableOllamaModel(options.model);
  const validImgs = (Array.isArray(dataUrls) ? dataUrls : [dataUrls]).filter(
    (u) => typeof u === 'string' && u.startsWith('data:image/')
  );
  if ((!useCloud && !visionOllama) || validImgs.length === 0) {
    return { rawText: '', usedModelName: options.model || '' };
  }

  let rawText = '';
  let usedModelName = options.model || '';
  const trackProv = useCloud ? (options.cloudAi?.provider || 'gemini') : 'ollama';
  const trackModel = useCloud ? getCloudModelName(options.cloudAi) : options.model || '';
  const trackToken = beginAiRuntimeTrack(trackProv, trackModel, 'Vision Synthesis');
  try {
  if (useCloud) {
    const cloudAi = options.cloudAi;
    const prov = cloudAi.provider || 'gemini';
    const model = getCloudModelName(cloudAi);
    usedModelName = model;
    const apiKey = String(cloudAi.apiKey || '').trim();

    if (prov === 'gemini') {
      const parts = [{ text: userText }];
      for (const u of validImgs) {
        const m = u.match(/^data:(image\/[\w+.-]+);base64,(.+)$/);
        if (m) parts.push({ inlineData: { mimeType: m[1], data: m[2] } });
      }
      if (parts.length > 1) {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sysPrompt }] },
            contents: [{ role: 'user', parts }],
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: maxTokens,
              responseMimeType: 'application/json',
              ...(model.includes('2.5') ? { thinkingConfig: { thinkingBudget: 512 } } : {}),
            },
          }),
        });
        if (res.ok) {
          const data = await res.json();
          rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        }
      }
    } else {
      const defaultBase =
        prov === 'openrouter'
          ? 'https://openrouter.ai/api/v1'
          : prov === 'groq'
          ? 'https://api.groq.com/openai/v1'
          : 'https://api.openai.com/v1';
      const baseUrl = String(cloudAi.baseUrl || defaultBase).replace(/\/+$/, '');
      const content = [{ type: 'text', text: userText }];
      for (const u of validImgs) {
        content.push({ type: 'image_url', image_url: { url: u } });
      }
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        signal,
        body: JSON.stringify({
          model,
          temperature: 0.3,
          max_tokens: Math.min(4096, maxTokens),
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: sysPrompt },
            { role: 'user', content },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        rawText = data?.choices?.[0]?.message?.content || '';
      }
    }
  } else if (visionOllama) {
    const b64List = validImgs
      .map((u) => u.match(/^data:image\/[\w+.-]+;base64,(.+)$/)?.[1])
      .filter(Boolean);
    if (b64List.length > 0) {
      const candidates = resolveOllamaUrls(options.baseUrl);
      for (const endpoint of candidates) {
        try {
          const res = await fetch(`${endpoint}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal,
            body: JSON.stringify({
              model: options.model,
              stream: false,
              format: 'json',
              messages: [
                { role: 'system', content: sysPrompt },
                { role: 'user', content: userText, images: b64List },
              ],
            }),
          });
          if (res.ok) {
            const data = await res.json();
            rawText = data?.message?.content ?? data?.response ?? '';
            if (rawText) break;
          }
        } catch {
          // continue
        }
      }
    }
  }
  endAiRuntimeTrack(trackToken, null);
  return { rawText, usedModelName };
  } catch (err) {
    endAiRuntimeTrack(trackToken, err);
    throw err;
  }
}

/**
 * Pass 2 — Universal Category-Aware Cutout Rig Synthesis:
 * Consumes the Pass 1 JSON Detection Blueprint (+ reference image when Vision is active)
 * to emit multi-action `draw(ctx, state, t, helpers)` / `export default { actions, draw }` cutout code.
 */
export async function forgeImageToVectorCodeWithAI(imageInfo, detection, userPrompt = '', options = {}) {
  const tStart = performance.now();
  const blueprint =
    detection && detection.subjectCategory
      ? detection
      : await analyzeUploadedImageForForge(imageInfo, {
          userPrompt,
          baseUrl: options.baseUrl,
          model: options.model,
          cloudAi: options.cloudAi,
        });

  const roleHint = options.assetRole || blueprint?.assetRole || 'character';
  const subjectName = blueprint?.subjectName || blueprint?.name || String(imageInfo?.name || 'Custom Subject').replace(/\.[^.]+$/, '');
  const fullPrompt = `${subjectName}${userPrompt ? `. User instructions: ${userPrompt}` : ''}`;
  const dataUrl = String(imageInfo?.dataUrl || '').trim();
  const useCloud = hasValidCloudAi(options.cloudAi);
  const visionOllama = !useCloud && isVisionCapableOllamaModel(options.model);

  const blueprintJsonSummary = JSON.stringify(
    {
      subjectCategory: blueprint.subjectCategory,
      subjectName,
      palette: blueprint.palette,
      parts: blueprint.parts,
      tailoredActions: blueprint.tailoredActions,
    },
    null,
    2
  );

  const prevBp = options.previousBlueprint;
  const refinementContext =
    prevBp && prevBp.drawCode
      ? [
          `REFINEMENT MODE: User is refining existing "${prevBp.name || subjectName}" code.`,
          `User modification instructions: "${userPrompt || 'Make it much more realistic, anatomically proportioned, with multi-stop fur/material gradients, sculpted limbs/joints, articulated eyes, and subtle rim lighting.'}".`,
          'Upgrade and enrich the existing drawCode anatomy, shading, and motion rather than simplifying it.',
          `Existing drawCode:\n${String(prevBp.drawCode).slice(0, 3600)}`,
        ].join('\n')
      : '';

  const libraryRefs = selectLibraryReferenceExamples(
    blueprint.subjectCategory,
    roleHint,
    fullPrompt,
    useCloud ? 2 : 1,
    options.packAssetIds || null
  );
  const catRules = getCategoryRigRulesPrompt(blueprint.subjectCategory);
  const sysPrompt = [
    'You are Pass 2 (Universal Category-Aware Cutout Vector Synthesizer) for Studio.',
    'Generate PURE editable deterministic JavaScript animated continuously from timestamp `t` or looping `state.progress` (NEVER embed base64 or drawImage; NEVER freeze `progress = 0`!).',
    `Target assetRole: "${roleHint}", subjectCategory: "${blueprint.subjectCategory}".`,
    catRules,
    'CODE FORMAT: Return `export default { actions: [...], draw(ctx, state, t, helpers) { ... } }` OR clean procedural statements.',
    'CRITICAL RUNTIME RULE: Inside `draw(ctx, state, t, helpers)`, ALWAYS read `const act = String(state?.action || state?.animAction || state?.pose || helpers?.action || "idle").toLowerCase();`, `const s = helpers?.scale || state?.scale || 1;`, and drive motion cleanly from `t` (elapsed seconds, e.g. `Math.sin(t * 5)`). Match lowercase action strings (`act === "crouch"`, NOT `"Crouch"`), and ensure EVERY declared action produces distinct geometry (`crouch` lowers hips/bends knees, `sit` sits forward, `jump` arcs upward, `walk`/`run` swings opposite limbs).',
    'LAYERED CUTOUT -> 3D RIG CONTRACT: Start with `// @format: cutout_vector` and draw parts in depth order (`// [part:leg_far]`, `// [part:arm_far]`, `// [part:torso]`, `// [part:head]`, `// [part:hair_or_goggles]`, `// [part:scarf_or_cape]`, `// [part:leg_near]`, `// [part:arm_near]`, `// [part:weapon]`) so Studio captures crisp layers for transparent CanvasTexture billboards.',
    'COORDINATE RULES: For character/prop at groundWorld, (0,0) is ground contact directly under feet — draw upward into negative Y (-55*s to -95*s). For background/overlay, draw across `helpers.width` x `helpers.height` using `helpers.groundY`, `helpers.camX`.',
    'CUTOUT QUALITY STANDARD: Use exact hex colors from Pass 1 `palette`, bold `#1c1917` ink outlines (`3.5*s`–`5*s`), multi-stop `createLinearGradient`/`createRadialGradient` cel shading, darker shading on `far`-side limbs, sculpted bezier contours, `helpers.drawRimLight(ctx, x, y, r, color, alpha)` edge highlights, and `helpers.glowCtx` radial bloom on emissive features.',
    libraryRefs ? `STUDY THESE WORKING STUDIO LIBRARY EXAMPLES (match this anatomy, bezier curves & animation style):\n${libraryRefs}` : '',
    'Pass 1 Detected Blueprint JSON:\n' + blueprintJsonSummary,
    refinementContext,
    `Valid categories: ${ASSET_CATEGORIES.join(', ')}.`,
    'Return ONLY valid JSON: { "name": "...", "assetRole": "...", "category": "...", "subCategory": "...", "anchor": "...", "gripType": "...", "tags": [...], "actions": [...], "description": "...", "reasoning": "...", "drawCode": "..." }.',
  ]
    .filter(Boolean)
    .join('\n');

  if ((useCloud || visionOllama) && dataUrl.startsWith('data:image/')) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 52000);
    const reqActs = parseRequestedNewActions(userPrompt);
    const pipelineThoughts = [
      {
        title: `Pass 1 Vision Detection: "${subjectName}" (${blueprint.subjectCategory})`,
        detail: `${blueprint.parts.length} parts · Actions: ${blueprint.tailoredActions.join(', ')}`,
        ms: Number(((performance.now() - tStart) * 0.25).toFixed(1)),
      },
    ];
    try {
      let { rawText, usedModelName } = await callVisionStructuredImages(
        sysPrompt,
        `Synthesize multi-action Cutout Vector Canvas code for "${fullPrompt}" matching the uploaded reference, Library conventions, and Pass 1 blueprint.`,
        [dataUrl],
        options,
        controller.signal,
        4096
      );

      if (rawText) {
        let parsed = parseStructuredJsonSafe(rawText);
        let code = sanitizeCustomDrawCode(
          stripRedeclaredScopeParams(typeof parsed?.drawCode === 'string' ? parsed.drawCode.trim() : '')
        ).code;
        if (code && reqActs.length > 0) {
          code = injectActionsIntoDrawCode(code, reqActs);
        }

        // Stage 1 & Stage 2 Validation + up to 2 Automatic Self-Repair Retries
        let verified = false;
        for (let repairAttempt = 0; repairAttempt <= 2; repairAttempt++) {
          if (!code || code.includes('data:image/')) break;
          try {
            validateBlueprintSandbox(code, roleHint, blueprint.tailoredActions);
            verified = true;
            break;
          } catch (valErr) {
            const errMsg = valErr instanceof Error ? valErr.message : 'Validation failed';
            if (repairAttempt >= 2) break;
            pipelineThoughts.push({
              title: `Stage ${repairAttempt + 1}/2 Auto-Repair Loop`,
              detail: errMsg,
              ms: Number((performance.now() - tStart).toFixed(1)),
            });
            const repairRes = await callVisionStructuredImages(
              sysPrompt,
              `Your previous drawCode failed validation with: "${errMsg}". Repair ONLY drawCode inside JSON { "drawCode": "..." } so it has >=8 detailed primitives, >=2 colors, lowercase action branching ('const act = String(state?.action || helpers?.action || "idle").toLowerCase()'), real continuous animation driven by 't' across EVERY exported action (zero frozen progress), and no syntax errors.\nPrevious broken drawCode:\n${code.slice(0, 3200)}`,
              [dataUrl],
              options,
              controller.signal,
              3600
            );
            if (!repairRes.rawText) break;
            const repParsed = parseStructuredJsonSafe(repairRes.rawText);
            const nextRaw = typeof repParsed?.drawCode === 'string' ? repParsed.drawCode.trim() : '';
            if (!nextRaw) break;
            code = sanitizeCustomDrawCode(stripRedeclaredScopeParams(nextRaw)).code;
            if (reqActs.length > 0) code = injectActionsIntoDrawCode(code, reqActs);
          }
        }

        // Stage 3: Vision Self-Critique Visual Comparison Pass (rendered Canvas vs uploaded Reference Image)
        if (verified && typeof document !== 'undefined') {
          try {
            const preCompiled = compileCustomDrawCode(code);
            if (preCompiled.fn) {
              const snap = document.createElement('canvas');
              snap.width = 320;
              snap.height = 320;
              const sCtx = snap.getContext('2d');
              if (sCtx) {
                sCtx.fillStyle = '#0d1018';
                sCtx.fillRect(0, 0, 320, 320);
                const renderedPass = renderAuditSnapshotOnCanvas(
                  preCompiled.fn,
                  320,
                  320,
                  roleHint,
                  blueprint.tailoredActions?.[1] || blueprint.tailoredActions?.[0] || 'idle',
                  0.35
                );
                if (renderedPass) {
                  sCtx.drawImage(renderedPass.canvas, 0, 0);
                  const snapshotUrl = snap.toDataURL('image/png');
                  const critiqueRes = await callVisionStructuredImages(
                    'You are a Studio Stage-3 Vision Quality Reviewer. Compare Image 1 (ground-truth reference) with Image 2 (the current Canvas 2D vector render). Identify missing anatomical parts, wrong colors, proportion mistakes, or flat shapes. Return JSON: { "needsFix": boolean, "critique": "concise diagnosis", "drawCode": "improved pure Canvas2D drawCode if needsFix is true, else empty" }.',
                    `Compare Image 1 ("${subjectName}") vs Image 2 (current render).\nCurrent drawCode:\n${code.slice(0, 3400)}`,
                    [dataUrl, snapshotUrl],
                    options,
                    controller.signal,
                    4096
                  );
                  if (critiqueRes.rawText) {
                    const cp = parseStructuredJsonSafe(critiqueRes.rawText);
                    const improvedRaw = typeof cp?.drawCode === 'string' ? cp.drawCode.trim() : '';
                    if (cp?.needsFix && improvedRaw && !improvedRaw.includes('data:image/')) {
                      let candidateImproved = sanitizeCustomDrawCode(
                        stripRedeclaredScopeParams(improvedRaw)
                      ).code;
                      if (reqActs.length > 0) {
                        candidateImproved = injectActionsIntoDrawCode(candidateImproved, reqActs);
                      }
                      validateBlueprintSandbox(candidateImproved, roleHint, blueprint.tailoredActions);
                      code = candidateImproved;
                      pipelineThoughts.push({
                        title: 'Stage 3 Vision Self-Critique Applied',
                        detail: String(cp.critique || 'Refined proportions, colors & detail after visual comparison.'),
                        ms: Number((performance.now() - tStart).toFixed(1)),
                      });
                    }
                  }
                }
              }
            }
          } catch {
            // Keep already-verified Stage 1/2 code if Stage 3 critique times out or fails
          }
        }

        if (verified && code && !code.includes('data:image/')) {
          const extracted = extractActionsFromDrawCode(code);
          const parsedActs = Array.isArray(parsed?.actions) ? parsed.actions.map(String) : [];
          const supportedActions =
            extracted.length > 0
              ? extracted
              : parsedActs.length > 0
              ? parsedActs
              : blueprint.tailoredActions || ['Idle', 'Walk'];
          pipelineThoughts.push({
            title: `Pass 2 Category-Aware Cutout Synthesis (${usedModelName})`,
            detail: `Verified rig with ${supportedActions.join(', ')}`,
            ms: Number((performance.now() - tStart).toFixed(1)),
          });
          return {
            name: String(parsed?.name || subjectName).slice(0, 64),
            assetRole: roleHint,
            category: ASSET_CATEGORIES.includes(parseBaseCategoryName(parsed?.category))
              ? parseBaseCategoryName(parsed.category)
              : roleHint === 'background'
              ? 'Backgrounds'
              : roleHint === 'overlay'
              ? 'Effects'
              : 'Characters',
            subCategory: String(parsed?.subCategory || 'Vision Cutout').slice(0, 48),
            anchor: roleHint === 'equipment' ? parsed?.anchor || 'primaryGrip' : 'groundWorld',
            gripType:
              parsed?.gripType ||
              (roleHint === 'character'
                ? 'companion'
                : roleHint === 'background'
                ? 'background_layer'
                : roleHint === 'overlay'
                ? 'overlay_layer'
                : 'ground_prop'),
            tags: Array.isArray(parsed?.tags) ? parsed.tags : [subjectName.toLowerCase(), blueprint.subjectCategory],
            description: String(parsed?.description || blueprint.description || `Pure Cutout Vector Canvas code generated from ${subjectName}.`),
            reasoning: String(parsed?.reasoning || `Two-pass Vision synthesis (${blueprint.subjectCategory}) via ${usedModelName}.`),
            drawCode: code,
            supportedActions,
            detectedBlueprint: blueprint,
            compileError: '',
            source: useCloud ? options.cloudAi?.provider || 'cloud' : 'ollama',
            model: usedModelName,
            thoughts: pipelineThoughts,
            thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
          };
        }
      }
    } catch {
      // Fall through cleanly to local LLM or universal synthesizer
    } finally {
      clearTimeout(timer);
    }
  }

  // Fallback when Vision is unavailable (or text-only Ollama): synthesize via Pass 1 blueprint or text Forge
  try {
    const reqActs = parseRequestedNewActions(userPrompt);
    let universal = synthesizeUniversalCategoryBlueprint(blueprint, userPrompt, roleHint);
    if (prevBp && (reqActs.length > 0 || userPrompt.trim())) {
      const refined = buildEquipmentBlueprintLocally(userPrompt, {
        previousBlueprint:
          universal.drawCode?.includes('sculptedPandaV2') || universal.drawCode?.includes('sculptedStagV2')
            ? universal
            : prevBp,
        assetRole: roleHint,
      });
      universal = {
        ...universal,
        ...refined,
        detectedBlueprint: blueprint,
      };
    }
    if (reqActs.length > 0 && universal?.drawCode) {
      const injected = injectActionsIntoDrawCode(universal.drawCode, reqActs);
      universal = {
        ...universal,
        drawCode: injected,
        supportedActions: extractActionsFromDrawCode(injected),
      };
    }
    const hasCuratedSpecies =
      universal?.drawCode &&
      /(sculptedPandaV2|sculptedStagV2|Forged Cute Rodent|Forged Spotted Green Frog|Forged Detailed Fire Dragon|Universal Cutout)/.test(
        universal.drawCode
      );
    if (options.model && !options.forceLocal && !hasCuratedSpecies) {
      const llmPrompt = [
        `Create deterministic Cutout Vector Canvas code for "${fullPrompt}" matching Pass 1 blueprint (${blueprint.subjectCategory}):`,
        blueprintJsonSummary,
        catRules,
      ].join('\n');
      try {
        const llmAttempt = await forgeEquipmentWithAI(llmPrompt, {
          baseUrl: options.baseUrl,
          model: options.model,
          assetRole: roleHint,
          previousBlueprint: prevBp,
          cloudAi: options.cloudAi,
          timeoutMs: options.timeoutMs || 45000,
        });
        if (!llmAttempt.error && llmAttempt.drawCode) {
          const extracted = extractActionsFromDrawCode(llmAttempt.drawCode);
          return {
            ...llmAttempt,
            name: subjectName,
            supportedActions: extracted.length > 0 ? extracted : blueprint.tailoredActions,
            detectedBlueprint: blueprint,
          };
        }
      } catch {
        // Use universal category synthesizer below
      }
    }
    return {
      ...universal,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
      thoughts: [
        {
          title: `Pass 1 Detection: "${subjectName}" (${blueprint.subjectCategory})`,
          detail: `${blueprint.parts.length} hierarchical parts · Actions: ${blueprint.tailoredActions.join(', ')}`,
          ms: Number((performance.now() - tStart).toFixed(1)),
        },
      ],
    };
  } catch {
    return synthesizeUniversalCategoryBlueprint(blueprint, userPrompt, roleHint);
  }
}

/**
 * Generates an animated Cutout Vector Canvas blueprint backed by an uploaded PNG/JPG image + optional FX cues.
 */
export function buildImageHybridBlueprint(imageInfo, detection, userPrompt = '', roleOverride = undefined) {
  const role = roleOverride || detection?.assetRole || 'background';
  const motion = /\bgallop\b/i.test(userPrompt)
    ? 'gallopBounce'
    : /\bdrift\b/i.test(userPrompt)
    ? 'drift'
    : /\bbreathe\b/i.test(userPrompt)
    ? 'breathe'
    : detection?.motion || (role === 'background' ? 'drift' : 'breathe');
  const dataUrl = String(imageInfo?.dataUrl || '');
  const assetName = String(detection?.name || imageInfo?.name || 'Hybrid Image Asset')
    .replace(/\.[^.]+$/, '')
    .trim()
    .slice(0, 48);
  const category =
    role === 'background'
      ? 'Backgrounds'
      : role === 'character'
      ? 'Characters'
      : role === 'overlay'
      ? 'Effects'
      : 'Props';
  const anchor = role === 'equipment' || role === 'character' ? 'groundWorld' : 'groundWorld';
  const gripType =
    role === 'background'
      ? 'background_layer'
      : role === 'overlay'
      ? 'overlay_layer'
      : role === 'character'
      ? 'hero_override'
      : 'ground_prop';

  const drawCode = `// AI Image-to-Cutout Hybrid Asset (${role} · ${motion})
// @actions: Idle, Walk, Breathe
const imgSrc = ${JSON.stringify(dataUrl)};
const cache = globalThis.__studioImgCache || (globalThis.__studioImgCache = new Map());
let img = cache.get(imgSrc);
if (!img && typeof Image !== 'undefined') {
  img = new Image();
  img.src = imgSrc;
  cache.set(imgSrc, img);
}
if (!img || !img.complete || img.naturalWidth <= 0) return;

const iw = img.naturalWidth;
const ih = img.naturalHeight;
const act = String(action || 'idle').toLowerCase();
const isMoving = act === 'walk' || act === 'run' || act === 'trot';
const mot = '${motion}';

let mx = 0;
let my = 0;
let mRot = 0;
let mScale = 1;
if (mot === 'gallopBounce' || isMoving) {
  my = -Math.abs(Math.sin(t * 6.2)) * 7 * scale;
  mRot = Math.sin(t * 6.2 - 0.35) * 0.04;
} else if (mot === 'drift') {
  mx = Math.sin(t * 0.7) * 12 * scale;
} else if (mot === 'breathe') {
  my = Math.sin(t * 1.8) * 2.5 * scale;
  mScale = 1 + Math.sin(t * 1.8) * 0.015;
}

ctx.save();
${
  role === 'background' || role === 'overlay'
    ? `const W = width || 960;
const H = height || 540;
const fit = Math.max((W * 1.12) / iw, (H * 1.12) / ih) * mScale;
const dw = iw * fit;
const dh = ih * fit;
ctx.translate(W * 0.5 + mx - (camX || 0) * 0.12, H * 0.5 + my);
ctx.rotate(mRot);
ctx.drawImage(img, -dw * 0.5, -dh * 0.5, dw, dh);`
    : `const targetH = 92 * scale * mScale;
const ratio = iw / ih;
const dh = targetH;
const dw = targetH * ratio;
ctx.translate(mx, my);
ctx.rotate(mRot);
ctx.drawImage(img, -dw * 0.5, -dh, dw, dh);`
}
ctx.restore();`;

  return {
    name: assetName,
    assetRole: role,
    category,
    subCategory: 'Image Hybrid',
    anchor,
    gripType,
    tags: [assetName.toLowerCase(), role, 'image', 'hybrid', motion.toLowerCase()],
    description: detection?.description || `AI-detected cutout ${role} asset from uploaded image.`,
    reasoning: `Detected "${assetName}" as ${role} (${motion} motion). ${userPrompt ? `Applied prompt: "${userPrompt}".` : ''}`,
    drawCode,
    compileError: '',
    source: detection?.source && detection.source !== 'local' ? 'ollama' : 'fallback',
    detectedFx: detection?.fx || {},
    detectedMotion: motion,
    imageUrl: dataUrl,
  };
}

/**
 * Inspects pasted/generated Canvas 2D `drawCode` and infers clean structured metadata
 * (name, description, tags, assetRole, category, subCategory, anchor, gripType)
 * using Cloud AI or local Ollama when available, returning null on offline fallback.
 */
export async function detectAssetMetadataWithAI(drawCode, options = {}) {
  const code = String(drawCode || '').trim();
  if (!code) return null;
  const useCloud = hasValidCloudAi(options.cloudAi);
  const baseUrl = String(options.baseUrl || DEFAULT_OLLAMA_URL).replace(/\/+$/, '');
  const timeoutMs = clampNumber(options.timeoutMs, 3000, 30000, 15000);
  try {
    const model = useCloud ? getCloudModelName(options.cloudAi) : await resolveActiveModel(baseUrl, options.model);
    if (!model) return null;
    const systemPrompt = [
      'You are Studio Asset Metadata Classifier.',
      'Analyze the provided HTML5 Canvas 2D drawing code and infer accurate metadata for the Studio Asset Library.',
      'NEVER copy `@actions:` or code comments verbatim as the Name — give a clean, human-readable 1-4 word Asset Name (e.g. "Monkey", "Runic Broadsword", "Cinematic Rain", "Sport Motorcycle").',
      'Return ONLY valid JSON: { "name": "...", "assetRole": "equipment"|"character"|"background"|"overlay", "category": "...", "subCategory": "...", "anchor": "groundWorld"|"primaryGrip"|"supportGrip"|"headWorld"|"torsoWorld"|"handWorld"|"saddleWorld", "gripType": "ground_prop"|"single_hand"|"two_hand_rifle"|"companion"|"mount", "tags": ["..."], "description": "1 concise sentence describing what it draws and its actions." }.',
      `Valid categories: ${ASSET_CATEGORIES.join(', ')}.`,
    ].join('\n');
    const parsed = await callOllamaStructured(
      baseUrl,
      model,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Detect metadata for this Canvas 2D asset code:\n${code.slice(0, 3200)}` },
      ],
      'json',
      timeoutMs,
      0.2,
      {
        numCtx: 2048,
        numPredict: 500,
        cloudAi: options.cloudAi,
        cloudMaxTokens: 700,
      }
    );
    if (!parsed || typeof parsed !== 'object' || !String(parsed.name || '').trim()) return null;
    const baseCat = parseBaseCategoryName(parsed.category);
    return {
      name: String(parsed.name).trim().slice(0, 64),
      assetRole:
        parsed.assetRole === 'character' ||
        parsed.assetRole === 'equipment' ||
        parsed.assetRole === 'background' ||
        parsed.assetRole === 'overlay'
          ? parsed.assetRole
          : 'equipment',
      category: ASSET_CATEGORIES.includes(baseCat) ? baseCat : String(parsed.category || '').trim() || 'Props',
      subCategory: String(parsed.subCategory || 'General').trim().slice(0, 48),
      anchor: String(parsed.anchor || 'groundWorld').trim(),
      gripType: String(parsed.gripType || 'ground_prop').trim(),
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
        : [],
      description: String(parsed.description || '').trim(),
    };
  } catch {
    return null;
  }
}

/**
 * Builds a copy-paste-ready External AI Script Prompt so users can ask ChatGPT / Gemini / Claude
 * to generate scripts directly in Studio's native multi-scene + SFX + dialogue + style format.
 */
export function buildExternalStoryScriptPrompt({
  assetCatalog = null,
  activePackName = '',
  visualStyle = 'edutainment_cutout',
  styleSkillId = '',
  duration = 0,
  orientation = '9:16',
} = {}) {
  const cat = Array.isArray(assetCatalog) && assetCatalog.length ? assetCatalog : getAssetCatalog();
  const customAssets = cat
    .filter((a) => a && a.isCustom && a.name)
    .slice(0, 12)
    .map((a) => `${a.name} [${a.assetRole || 'prop'}]`)
    .join(', ');
  const targetDurNum = Number(duration) >= 15 ? Math.max(15, Math.min(180, Number(duration))) : 52;
  const wordBudget = Math.round(clampNumber(targetDurNum * NARRATION_WPS, 170, 260, 182));
  const durInstruction =
    Number(duration) >= 15
      ? `${targetDurNum} SECONDS (~${wordBudget} words @ ${NARRATION_WPS} wps)`
      : `52 SECONDS (~${wordBudget} words in English @ ${NARRATION_WPS} wps, continuous seamless loop)`;
  const activeStyleLabel = styleSkillId || 'auto-pick best fit';

  return [
    'You are writing a high-retention Edutainment Short formatted STRICTLY for Studio.',
    `FIRST: Ask the user which Studio style they want (or confirm the active default "${activeStyleLabel}") before generating:`,
    '  - 3D Three.js Styles: video-rick-clips-3d-stickman (2D puppets in Lit 3D), video-zack-d-3d-explainer (3D PBR Physics), video-fern-3d-noir-documentary (3D Noir), video-engineered-within-3d-cutaway (3D Cutaway), video-three-d-series-civil-physics (Civil/Industrial 3D), video-pixelatepast-blocky-storytime (Blocky 3D), video-guldies-claymation-stopmotion (Stop-Motion Clay), video-zelva-25d-parallax-story (2.5D Ink-Wash)',
    '  - 2D Vector/Canvas Styles: video-all-answers-science-paradox (Blueprint Paradox), video-cgp-grey-stickman-essay (Stickman Essay), video-vox-editorial-explainer (Vox Editorial), video-minutephysics-whiteboard-doodle (Whiteboard Doodle), video-paint-explainer-comic-listicle (MS-Paint Comic), video-aimkid-rubber-hose-cartoon (Rubber-Hose), video-mythic-shadow-puppet-theater (Shadow Puppet), video-ghibli-anime-cooking-asmr (Cozy Cooking ASMR)',
    'Once the user confirms (or says "use default"), output the script using these exact headers and rules:',
    '',
    'FORMAT RULES (keep VISUAL stage direction and VOICE narration on SEPARATE lines):',
    'TITLE: <Punchy curiosity-gap title>',
    `DURATION: ${durInstruction}`,
    `ORIENTATION: ${orientation === '16:9' ? '16:9' : '9:16'}`,
    'FPS: 60 (or 30 for clay/2D posterized styles)',
    `STYLE: ${visualStyle && visualStyle !== 'auto' ? visualStyle : 'edutainment_cutout'}`,
    `STYLE_SKILL: ${styleSkillId || '<chosen style id from list above>'}`,
    'VOICEOVER: <ON | OFF>  (local Apache-2.0 Kokoro-82M male narrator: am_michael / am_adam / bm_george + faster-whisper word sync)',
    'MUSIC: <ON | OFF>      (automatically ducked -18 dB under speech)',
    'CAPTIONS: <ON | OFF>   (1–3 bold centered words strictly above bottom 380px & left of right 180px)',
    'CAPTION_STYLE: bold',
    'TITLE_CARD: OFF        (instant Frame-1 mid-action hook)',
    'BUBBLES: <ON | OFF>    (ON for witty dialogue / in-world thought bubbles)',
    'AI_DIORAMA: <ON | OFF>',
    'VISUAL_ONLY: <ON | OFF>',
    'ENDING_QUOTE: ""       (NO dry ending comparison card — cut abruptly on twist into loop!)',
    '',
    'SCENE 1 — HOOK & SETTING (0–7s)',
    'VISUAL: <Lit Three.js everyday set (city_street / ocean_ship / military_camp / classroom_hall / factory_lab) + Multi-Angle Puppet in mid-action + [SFX: impact_hit]>',
    'VOICE: <HOOK: <=14 words, one absurd true fact, ZERO greetings -> SETTING: year, place, <=2 sentences>',
    '',
    'SCENE 2 — ACTION & SNAP + DEADPAN (7–28s)',
    'VISUAL: <3–4 escalating beats linked by "but/until/so" -> SNAP -> DEADPAN reaction beat [SFX: whoosh]>',
    'VOICE: <Escalating action beats + one "Luckily ... Unluckily ..." deadpan pair derived from facts>',
    '',
    'SCENE 3 — EXPLANATION (28–40s, optional blueprint_xray visual)',
    'VISUAL: <Optional blueprint_xray cutaway or in-world visual analogy with Callouts (+5 cm / 90° STRESS) & Badges (!, ✔, 🚫) [SFX: pop]>',
    `VOICE: <One idea explained via one everyday analogy at ${NARRATION_WPS} wps — never narrate what is visible>`,
    '',
    'SCENE 4 — CONSEQUENCE & CALLBACK TWIST (40–52s)',
    'VISUAL: <Rule/result created + final visual payoff echoing Scene 1 [SFX: manhole_clang]>',
    'VOICE: <CONSEQUENCE: the rule/result it created -> CALLBACK TWIST: last line echoes the hook, loop-friendly, ZERO outro>',
    '',
    'COMMERCIAL-SAFE CC0 SFX TAGS (`assets/sfx/`): gunshot, footsteps_dirt, glass_shatter, horse_gallop, whoosh, pop, thunder, fire_roar, crowd_laugh, wood_clatter, impact_hit, bell_ding, explosion, coin_clink, thud, manhole_clang, car_horn, elevator_ding',
    customAssets ? `AVAILABLE ★ STARRED ASSETS FOR VISUAL LINES ONLY: ${customAssets}` : '',
    '',
    'RETENTION & EDUTAINMENT RULES:',
    '- Output `facts: [{ claim, source }]` and `analogy` before `scenes`; all jokes derive from `facts`.',
    '- NEVER put asset titles, camera cues, `[CAMERA]`, `[SFX]`, or headers inside `VOICE:` lines.',
    `- Size spoken narration to ~${wordBudget} words (${NARRATION_WPS} wps, clamped 170–260 for 52s Shorts) using complete sentences.`,
    '',
    'MY TOPIC / IDEA: <Write your story topic here>',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Code Engine Mode (0 cost with Gemini API key or Ollama):
 * Synthesizes a bespoke interactive HTML5 <canvas> storyboard stage (`storyStageCode`)
 * with synced `sfxEvents` and `speechBubbles` tailored to the exact script & assets.
 */
export async function generateStoryStageCodeWithAI(scriptPlan, options = {}) {
  if (!scriptPlan || !Array.isArray(scriptPlan.scenes) || scriptPlan.scenes.length === 0) return null;
  const useCloud = hasValidCloudAi(options.cloudAi);
  const baseUrl = String(options.baseUrl || DEFAULT_OLLAMA_URL).replace(/\/+$/, '');
  if (!useCloud && !baseUrl) return null;

  let model = useCloud ? getCloudModelName(options.cloudAi) : String(options.model || '');
  try {
    if (!useCloud) {
      model = await resolveActiveModel(baseUrl, options.model);
    }
    if (!model) return null;

    const dur = clampNumber(scriptPlan.duration, 8, 180, 30);
    const catalog = Array.isArray(options.assetCatalog) ? options.assetCatalog : getAssetCatalog();
    const customActors = catalog
      .filter((a) => a && (a.assetRole === 'character' || a.gripType === 'mount') && a.drawCode)
      .slice(0, 6)
      .map((a, idx) => `renderCustomActor(${idx}, ...) => "${a.name}" (${a.category || 'Character'})`);

    const sceneSummary = scriptPlan.scenes
      .slice(0, 10)
      .map((s) => `Scene ${s.scene} (${Number(s.start || 0).toFixed(1)}s–${Number(s.end || dur).toFixed(1)}s): ${s.visualCue || s.captionText || s.action}`)
      .join('\n');

    const sysPrompt = [
      'You are Code Engine Cutout Shorts Director for Studio ("2D Cartoon in a Colourful 3D World" Animated Edutainment Shorts style).',
      'Write a single continuous, deterministic HTML5 Canvas drawing script (`storyStageCode`) that animates EVERY physical prop, 1-point perspective scene, camera cut, #1d4ed8 Blueprint X-Ray cutaway, and Bean-Character interaction across `t = 0..duration` (`progress = t / duration`).',
      'IN SCOPE VARIABLES & PRE-BUILT STUDIO HELPERS (NEVER redeclare `width`, `ctx`, `t`, `clamp`, `lerp`, etc. — call them directly!):',
      '- Core state: `ctx`, `width`, `height`, `groundY`, `t`, `duration`, `progress`, `scale`, `state`, `palette`, `activeShot`, `glowCtx`',
      '- Math helpers: `clamp(v, lo, hi)`, `lerp(a, b, p)`, `easeOut(p)`, `easeInOut(p)`',
      '- Puppet & Acting: `drawBeanPuppet(ctx, { x, y, s, role, outfit, hat, hair, beard, eyeStyle, browStyle, mouthStyle, viewAngle, lookX, lookY, headTilt, rUpperAng, rForeAng, lUpperAng, lForeAng, gun, gunAngle, gunFlipX, muzzleFlash, gunRecoil, hatLift, tears, sweat, hopY, bandagedFoot, goldSparkle, rHandProp, lHandProp, t })`',
      '- Backdrops & Props: `drawTownBackdrop(camShift, showChurch)`, `drawRealisticCloud(ctx, cx, cy, s, t, seed)`, `drawWaterTower(ctx, x, y, s)`, `drawDetailedRevolver(ctx, x, y, scale, rot, opts)`, `drawDetailedBottle(ctx, x, y, col, labelCol, brokenProg)`, `drawBulletTracer(ctx, x1, y1, x2, y2, prog)`, `drawComicBurst(ctx, x, y, text, scale, prog)`, `drawBlueprintXRayScene(ctx, { width, height, isPortrait: true }, t, localT, spec)`',
      customActors.length > 0
        ? `- Equipped Starred Custom Actors (call \`renderCustomActor(index, { x, y: groundY, groundY, scale: scale, action: 'walk'|'run'|'idle'|'attack'|'jump', facing: 1|-1 })\` when matching story roles!): ${customActors.join('; ')}`
        : '- Use `drawBeanPuppet` with rich `eyeStyle` (`normal`|`squint`|`aim`|`happy`|`cry`|`shock`|`wink`), `browStyle` (`neutral`|`raised`|`furrowed`|`smug`|`laugh`), `mouthStyle` (`flat`|`grin`|`grin_gold`|`laugh`|`scream`|`open_o`|`kiss`|`smirk`), `sweat`, `tears`, and `hopY`.',
      'LIT 3D CUTOUT EDUTAINMENT DIRECTION (REFERENCE STANDARD):',
      '1. RAPID VISUAL CUTS (`1.8s–4.0s`): Partition `t` into clear visual beats matching the scenes (never leave characters standing static in one wide shot!). Use `drawTownBackdrop` or rich custom painted rooms/decks/boards, plus foreground props (`drawDetailedBottle`, `drawDetailedRevolver`, scoreboards, tools, gauges, `drawComicBurst`, `drawBulletTracer`).',
      '2. ACT 3 BLUEPRINT X-RAY BEAT: During the mechanical/science explanation scene (`~58%–78%`), call `drawBlueprintXRayScene` or paint a `#1d4ed8` Blue Blueprint Grid (`60px` white grid lines) with translucent vector cross-sections, animated gears/arrows, or visual analogies before cutting back to the comedic twist.',
      '3. SAFE ZONE & CLEAN CODE: Keep bottom `24%` clear for bold Shorts captions, set `"endingQuote": ""`, and wrap drawing cleanly in `ctx.save(); ... ctx.restore();` (zero uncaught errors, zero NaN math, NO markdown fences, NO function wrapper).',
      '4. Also return synchronized `sfxEvents` (`[{ tPct: 0..1, type: "viral_bass_drop"|"viral_whoosh"|"viral_pop"|"viral_riser"|"viral_ding"|"chain_snap"|"water_splash"|"pickaxe_hit"|"car_screech"|"door_slam"|"bell_ding"|"gunfire"|"hoofbeats"|"explosion", intensity: 0.5..1 }]`).',
      'Return valid JSON: { "storyStageCode": "...", "endingQuote": "", "sfxEvents": [ ... ] }.',
    ].join('\n');

    const userMsg = `Title: ${scriptPlan.title}\nDuration: ${dur}s (${scriptPlan.orientation || '9:16'})\nVisual Style: ${scriptPlan.visualStyle || 'auto'}\nScenes:\n${sceneSummary}`;
    const timeoutMs = clampNumber(options.timeoutMs, 5000, 75000, 42000);
    let parsed = await callOllamaStructured(
      baseUrl,
      model,
      [{ role: 'system', content: sysPrompt }, { role: 'user', content: userMsg }],
      'json',
      timeoutMs,
      0.45,
      { numCtx: 8192, numPredict: 3200, cloudAi: options.cloudAi, cloudMaxTokens: 6000 }
    );

    const validateStageCode = (rawCode) => {
      const cleaned = sanitizeCustomDrawCode(stripRedeclaredScopeParams(String(rawCode || '').trim())).code;
      const compiled = compileCustomDrawCode(cleaned);
      if (compiled.error || !compiled.fn) throw new Error(compiled.error || 'Empty stage code');
      const fps = [];
      let maxCalls = 0;
      for (const sampleT of [0.05, dur * 0.5, dur * 0.88]) {
        let calls = 0;
        const pts = [];
        const stubGrad = { addColorStop: () => {} };
        const mock = {
          fillStyle: '#fff', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over',
          lineCap: 'round', lineJoin: 'round', shadowBlur: 0, shadowColor: 'transparent', font: '12px sans-serif',
          textAlign: 'left', textBaseline: 'middle',
          save: () => {}, restore: () => {}, beginPath: () => {}, closePath: () => {},
          moveTo: (x, y) => pts.push(Math.round(x), Math.round(y)),
          lineTo: (x, y) => pts.push(Math.round(x), Math.round(y)),
          arc: (x, y, r) => { calls++; pts.push(Math.round(x), Math.round(y), Math.round(r)); },
          ellipse: (x, y, rx, ry) => { calls++; pts.push(Math.round(x), Math.round(y), Math.round(rx), Math.round(ry)); },
          rect: (x, y, w, h) => { calls++; pts.push(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); },
          roundRect: (x, y, w, h) => { calls++; pts.push(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); },
          fillRect: (x, y, w, h) => { calls++; pts.push(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); },
          strokeRect: (x, y, w, h) => { calls++; },
          quadraticCurveTo: () => { calls++; },
          bezierCurveTo: () => { calls++; },
          fillText: () => { calls++; },
          strokeText: () => { calls++; },
          measureText: (txt) => ({ width: String(txt || '').length * 7 }),
          fill: () => { calls++; },
          stroke: () => { calls++; },
          clip: () => {}, translate: () => {}, rotate: () => {}, scale: () => {},
          clearRect: () => {},
          arcTo: () => { calls++; },
          setLineDash: () => {},
          getLineDash: () => [],
          createPattern: () => null,
          createLinearGradient: () => stubGrad,
          createRadialGradient: () => stubGrad,
        };
        const mockClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
        const mockLerp = (a, b, p) => a + (b - a) * mockClamp(p, 0, 1);
        const mockEaseOut = (p) => 1 - Math.pow(1 - mockClamp(p, 0, 1), 3);
        const mockEaseInOut = (p) => { const u = mockClamp(p, 0, 1); return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; };
        const countDraw = (n = 6) => () => { calls += n; pts.push(Math.round(sampleT * 100)); };
        compiled.fn(mock, {
          width: 540, height: 960, groundY: 690, t: sampleT, duration: dur, progress: sampleT / dur,
          scale: 1.4, camX: 0, state: { visualStyle: scriptPlan.visualStyle || 'auto' },
          palette: { skyTop: '#0b0e17', accent: '#f5ce4e' }, activeShot: scriptPlan.scenes[0],
          glowCtx: mock,
          clamp: mockClamp,
          lerp: mockLerp,
          easeOut: mockEaseOut,
          easeInOut: mockEaseInOut,
          drawBeanPuppet: countDraw(8),
          drawCartoonCharacter: countDraw(8),
          drawCutoutPerspectiveBackdrop: countDraw(10),
          drawTownBackdrop: countDraw(10),
          drawBlueprintXRayScene: countDraw(10),
          drawBlueprintCutaway: countDraw(10),
          drawDetailedRevolver: countDraw(6),
          drawDetailedBottle: countDraw(5),
          drawBulletTracer: countDraw(3),
          drawComicBurst: countDraw(6),
          drawRealisticCloud: countDraw(5),
          drawWaterTower: countDraw(6),
          renderCustomActor: () => { calls += 6; }, drawBubble: () => { calls += 3; }, drawRimLight: () => {},
        });
        if (pts.some((n) => !Number.isFinite(n))) throw new Error('NaN coordinate in stage code');
        maxCalls = Math.max(maxCalls, calls);
        fps.push(pts.slice(0, 32).join(','));
      }
      if (maxCalls < 18) throw new Error(`Insufficient stage detail (${maxCalls} < 18 draw calls)`);
      if (fps[0] === fps[1] && fps[1] === fps[2]) throw new Error('Stage diorama is static across time');
      return cleaned;
    };

    const validatedCode = validateStageCode(parsed?.storyStageCode);
    const sfxEvents = Array.isArray(parsed?.sfxEvents)
      ? parsed.sfxEvents
          .filter((e) => e && typeof e.type === 'string')
          .slice(0, 14)
          .map((e) => ({
            tPct: clampNumber(e.tPct, 0, 0.98, 0.1),
            type: e.type.trim().toLowerCase(),
            intensity: clampNumber(e.intensity, 0.2, 1.2, 0.85),
          }))
      : [];
    return {
      storyStageCode: validatedCode,
      endingQuote: typeof parsed?.endingQuote === 'string' ? parsed.endingQuote.trim().slice(0, 200) : '',
      sfxEvents,
      model,
      source: useCloud ? (options.cloudAi?.provider || 'cloud') : 'ollama',
    };
  } catch {
    return null;
  }
}

/**
 * Narrow surgical AI repair for a single Canvas drawCode compile/runtime error when local
 * deterministic auto-fixing cannot resolve an unknown identifier or logic typo.
 * Preserves all unrelated lines, style, actions, and geometry.
 */
export async function surgicalPatchAssetErrorWithAI(drawCode, errorMessage, options = {}) {
  const sourceCode = String(drawCode || '');
  const errStr = String(errorMessage || '').trim();
  if (!sourceCode.trim() || !errStr) {
    return { code: sourceCode, fixed: false, note: 'Missing code or error details.' };
  }
  const cloudCfg = normalizeCloudConfig(options.cloudAi);
  const useCloud = isCloudProviderReady(cloudCfg);
  const baseUrl = normalizeOllamaBaseUrl(options.baseUrl);
  const model = options.model || DEFAULT_OLLAMA_MODEL;

  const lineNumMatch = errStr.match(/Line\s+(\d+)/i);
  const targetLineHint = lineNumMatch ? `Target error is near line ${lineNumMatch[1]}.` : '';
  const systemPrompt = [
    'You are performing a SURGICAL SINGLE-ERROR PATCH on Studio Canvas 2D JavaScript code.',
    'STRICT RULES:',
    '- Fix ONLY the exact cause of the reported error while leaving 95%+ of the existing code, comments, artwork, and actions untouched.',
    '- Do NOT rewrite the character or prop design.',
    '- Studio already injects `ctx`, `scale`, `t`, `action`, `viewAngle`, `width`, `height`, `groundY`, `camX`, `state`, `anchors`, `recoilPulse`, `lerp`, `clamp`, `smoothstep`, `easeOut`, `easeInOut`, `helpers`.',
    'Return ONLY valid JSON: { "fixedCode": "...", "fixNote": "brief 1-line summary of the exact surgical fix" }.',
  ].join('\n');
  const userPrompt = [
    `ERROR TO FIX: ${errStr}`,
    targetLineHint,
    '',
    'CODE:',
    sourceCode.slice(0, 14000),
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const raw = useCloud
      ? await requestCloudChatCompletion(cloudCfg, [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ], 0.1, true, { maxTokens: 4096, signal: options.signal, taskLabel: 'Surgical Code Fix' })
      : await requestOllamaChat(baseUrl, model, [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ], 0.1, true, { numPredict: 3072, timeoutMs: options.timeoutMs || 35000, signal: options.signal, taskLabel: 'Surgical Code Fix' });

    const parsed = parseJsonLoose(raw);
    const candidate = sanitizeCustomDrawCode(parsed?.fixedCode || raw).code;
    if (!candidate) {
      return { code: sourceCode, fixed: false, note: 'AI did not return patched code.' };
    }
    const compiled = compileCustomDrawCode(candidate);
    if (compiled.error) {
      return { code: candidate, fixed: false, note: compiled.error };
    }
    return {
      code: candidate,
      fixed: true,
      note: typeof parsed?.fixNote === 'string' && parsed.fixNote.trim() ? parsed.fixNote.trim() : `Patched ${errStr}`,
    };
  } catch (err) {
    return {
      code: sourceCode,
      fixed: false,
      note: err instanceof Error ? err.message : 'AI surgical patch failed.',
    };
  }
}

export async function callCloudChatJson(cloudAi, systemPrompt, userPrompt, opts = {}) {
  if (!cloudAi?.apiKey) return null;
  const messages = [
    { role: 'system', content: String(systemPrompt || '') },
    {
      role: 'user',
      content: String(userPrompt || ''),
      ...(opts.imageDataUrl ? { images: [opts.imageDataUrl] } : {}),
    },
  ];
  const res = await callCloudStructured(cloudAi, messages, opts.timeoutMs ?? 30000, opts.temperature ?? 0.25, opts);
  if (!res?.data && res?.error) {
    throw new Error(res.error);
  }
  return res?.data || null;
}
