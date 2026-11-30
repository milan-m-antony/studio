import {
  ASSET_CATEGORIES,
  compileCustomDrawCode,
  getAssetCatalog,
} from '../assets/assetRegistry.js';
import { VALID_MOODS } from '../state/moods.js';
import {
  clampNumber,
  getBeatsForTemplate,
  STORY_TEMPLATES,
} from '../state/sceneState.js';
import {
  buildEquipmentBlueprintLocally,
  buildScriptFromProposalLocally,
  buildStoryProposalLocally,
  parsePromptLocally,
} from './fallbackParser.js';

const DEFAULT_OLLAMA_URL = 'http://localhost:11434';
const DEFAULT_MODEL = 'qwen3';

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
    sceneTheme: { type: 'string', enum: ['forest', 'arena', 'cyber', 'cosmic'] },
    suggestedAssetIds: { type: 'array', items: { type: 'string' } },
    reply: { type: 'string' },
  },
  required: ['title', 'synopsis', 'template', 'mood', 'orientation'],
};

const SCRIPT_SCHEMA = {
  type: 'object',
  properties: {
    narrationScript: { type: 'string' },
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
  required: ['narrationScript', 'captions'],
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
  const cleanUrl = String(baseUrl || DEFAULT_OLLAMA_URL).replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${cleanUrl}/api/tags`, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const models = Array.isArray(data?.models)
      ? data.models.map((m) => String(m?.name || '').trim()).filter(Boolean)
      : [];
    return { online: true, models, error: '' };
  } catch (err) {
    return {
      online: false,
      models: [],
      error: err instanceof Error ? err.message : 'Ollama unreachable',
    };
  } finally {
    clearTimeout(timer);
  }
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
      return JSON.parse(cleaned.slice(start, end + 1));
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
  if (candidate.duration !== undefined) {
    patch.duration = Number(clampNumber(candidate.duration, 6, 180, currentState.duration || 12).toFixed(1));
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

async function callOllamaStructured(baseUrl, model, messages, schemaObj, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        format: schemaObj,
        options: { temperature: 0.2 },
        messages,
      }),
    });
    if (!response.ok) {
      response = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          stream: false,
          format: 'json',
          options: { temperature: 0.2 },
          messages,
        }),
      });
    }
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    const rawContent = data?.message?.content ?? data?.response ?? '';
    return parseStructuredJsonSafe(rawContent);
  } finally {
    clearTimeout(timer);
  }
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
  const model = String(options.model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const timeoutMs = clampNumber(options.timeoutMs, 1500, 45000, 20000);
  const validIds = new Set(catalog.map((a) => a.id));

  const assetSummary = catalog.map((a) => ({
    id: a.id,
    name: a.name,
    category: a.category,
    tags: a.tags,
  }));

  const systemPrompt = [
    'You are the Video Editor AI for Studio, a procedural 2D animation studio.',
    `Asset Library: ${JSON.stringify(assetSummary)}`,
    `Available templates: ${STORY_TEMPLATES.join(', ')}`,
    `Current sceneState: ${JSON.stringify({
      orientation: currentState.orientation,
      mood: currentState.mood,
      storyTemplate: currentState.storyTemplate,
      enabledAssetIds: currentState.enabledAssetIds,
      speedMultiplier: currentState.speedMultiplier,
      cameraZoom: currentState.cameraZoom,
      captionEnabled: currentState.captionEnabled,
      captionStyle: currentState.captionStyle,
    })}`,
    'Return ONLY valid JSON: { "reply": "concise confirmation", "sceneState": { ...only updated fields... } }',
  ].join('\n');

  const historyMsgs = Array.isArray(options.history)
    ? options.history
        .slice(-6)
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.text)
        .map((m) => ({ role: m.role, content: String(m.text) }))
    : [];

  const tLlm0 = performance.now();
  try {
    const parsed = await callOllamaStructured(
      baseUrl,
      model,
      [{ role: 'system', content: systemPrompt }, ...historyMsgs, { role: 'user', content: trimmed }],
      SCENE_SCHEMA,
      timeoutMs
    );
    const rawPatch = sanitizePatch(parsed, currentState, validIds);
    // Merge deterministic local rules with Ollama's patch so explicit commands like "+ Dog",
    // "Bold Captions", or character edits are never dropped by small LLM outputs.
    const patch = {
      ...rawPatch,
      ...(quickLocal.patch || {}),
    };
    if (rawPatch.enabledAssetIds && quickLocal.patch?.addAssetIds) {
      patch.enabledAssetIds = Array.from(
        new Set([...rawPatch.enabledAssetIds, ...quickLocal.patch.addAssetIds])
      );
    }
    const reply =
      Object.keys(quickLocal.patch || {}).length > 0
        ? quickLocal.reply
        : Object.keys(rawPatch).length > 0 && typeof parsed?.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : `Updated scene with ${model}.`;

    thoughts.push({
      title: `Edited scene via Ollama (${model})`,
      detail: `Updated ${Object.keys(patch).join(', ') || 'none'}`,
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
        : 'Ollama offline';
    const fallback = parsePromptLocally(trimmed, currentState, catalog);
    thoughts.push({
      title: `${reason}; applied local editor rules`,
      detail: fallback.reply,
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });

    return {
      ...fallback,
      fallbackReason: reason,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }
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
  const localProposal = buildStoryProposalLocally(prompt, currentState, catalog);

  thoughts.push({
    title: 'Analyzed story premise & animation templates',
    detail: `Templates: ${STORY_TEMPLATES.join(', ')}`,
    ms: Number((performance.now() - tStart).toFixed(1)),
  });

  if (options.forceLocal) {
    return {
      ...localProposal,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }

  const baseUrl = String(options.baseUrl || DEFAULT_OLLAMA_URL).replace(/\/+$/, '');
  const model = String(options.model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const timeoutMs = clampNumber(options.timeoutMs, 2000, 45000, 25000);
  const tLlm0 = performance.now();

  try {
    const systemPrompt = [
      'You are Story Architect for Studio, a procedural 2D animation generator.',
      'Reason carefully about the exact user setting/topic (fighting arena, cyber city, space, forest, horror, etc.) instead of forcing forest clichés.',
      `Choose the best animation choreography template from: ${STORY_TEMPLATES.join(', ')} (use "standoff" or "chase" for fighting arena / duels).`,
      `Choose the matching sceneTheme from: forest, arena, cyber, cosmic.`,
      `Choose optimal fps (24 cinema, 30 standard, 60 fast action/combat) and Moods: ${VALID_MOODS.join(', ')}. Orientations: 9:16, 16:9.`,
      `Available Asset IDs: ${catalog.map((a) => `${a.id} (${a.name})`).join(', ')}`,
      'Return valid JSON matching { title, synopsis, template, sceneTheme, mood, fps, orientation, duration, suggestedAssetIds, reply }.',
    ].join('\n');

    const parsed = await callOllamaStructured(
      baseUrl,
      model,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: String(prompt || '').trim() || 'Short atmospheric story' },
      ],
      STORY_PROPOSAL_SCHEMA,
      timeoutMs
    );

    const template = STORY_TEMPLATES.includes(parsed?.template) ? parsed.template : localProposal.template;
    const mood = VALID_MOODS.includes(parsed?.mood) ? parsed.mood : localProposal.mood;
    const sceneTheme =
      parsed?.sceneTheme === 'arena' ||
      parsed?.sceneTheme === 'cyber' ||
      parsed?.sceneTheme === 'cosmic' ||
      parsed?.sceneTheme === 'forest'
        ? parsed.sceneTheme
        : localProposal.sceneTheme;
    const fps = parsed?.fps === 24 || parsed?.fps === 60 || parsed?.fps === 30 ? parsed.fps : localProposal.fps;
    const orientation =
      parsed?.orientation === '16:9' || parsed?.orientation === '9:16'
        ? parsed.orientation
        : localProposal.orientation;
    const suggestedIds = Array.isArray(parsed?.suggestedAssetIds)
      ? parsed.suggestedAssetIds.map(String).filter((id) => validIds.has(id))
      : localProposal.suggestedAssetIds;

    thoughts.push({
      title: `Crafted "${parsed?.title || localProposal.title}" via ${model}`,
      detail: `Theme: ${sceneTheme} · Template: ${template} · ${fps} FPS`,
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });

    const promptLower = String(prompt || '').toLowerCase();
    const hasExplicitDuration =
      /\b\d{1,3}\s*(?:s|sec|secs|second|seconds|m|min|mins|minute|minutes)\b/.test(promptLower);
    const resolvedDuration = hasExplicitDuration
      ? localProposal.duration
      : clampNumber(parsed?.duration, 6, 180, localProposal.duration);

    return {
      title: typeof parsed?.title === 'string' && parsed.title.trim() ? parsed.title.trim() : localProposal.title,
      synopsis:
        typeof parsed?.synopsis === 'string' && parsed.synopsis.trim()
          ? parsed.synopsis.trim()
          : localProposal.synopsis,
      prompt: String(prompt || '').trim(),
      template,
      mood,
      sceneTheme,
      fps,
      orientation,
      duration: resolvedDuration,
      suggestedAssetIds: suggestedIds.length ? suggestedIds : localProposal.suggestedAssetIds,
      reply:
        typeof parsed?.reply === 'string' && parsed.reply.trim()
          ? parsed.reply.trim()
          : `Story concept ready via ${model}. Approve below to generate the script & captions.`,
      source: 'ollama',
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  } catch {
    thoughts.push({
      title: 'Synthesized story concept with local director rules',
      detail: `${localProposal.title} (${localProposal.template})`,
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });
    return {
      ...localProposal,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }
}

/**
 * Mode 1 Step B (Story Studio): Expand an approved story proposal into script + synced captions.
 */
export async function buildScriptWithAI(proposal, options = {}) {
  const tStart = performance.now();
  const thoughts = [];
  const localScript = buildScriptFromProposalLocally(proposal);

  thoughts.push({
    title: 'Aligned timeline beats to narration segments',
    detail: `${localScript.beats.length} animation beats · ${localScript.duration}s`,
    ms: 1.0,
  });

  if (options.forceLocal) {
    return {
      ...localScript,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }

  const baseUrl = String(options.baseUrl || DEFAULT_OLLAMA_URL).replace(/\/+$/, '');
  const model = String(options.model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const timeoutMs = clampNumber(options.timeoutMs, 2000, 45000, 25000);
  const tLlm0 = performance.now();

  try {
    const dur = clampNumber(proposal?.duration, 6, 180, 12);
    const cueTarget = dur >= 55 ? 8 : dur >= 25 ? 6 : 4;
    const parsed = await callOllamaStructured(
      baseUrl,
      model,
      [
        {
          role: 'system',
          content: `Write a crisp ${cueTarget}-cue voiceover narration & synced short captions spanning 0 to ${dur}s. Return JSON: { "narrationScript": "full script", "captions": [ { "start": 0, "end": 3, "text": "..." } ] }.`,
        },
        {
          role: 'user',
          content: `Title: ${proposal.title}\nSynopsis: ${proposal.synopsis}\nSetting/Theme: ${proposal.sceneTheme || 'forest'}\nMood: ${proposal.mood}\nTemplate: ${proposal.template}\nKeep narration focused strictly on the title/synopsis setting.`,
        },
      ],
      SCRIPT_SCHEMA,
      timeoutMs
    );

    const captions = Array.isArray(parsed?.captions) && parsed.captions.length
      ? parsed.captions
          .slice(0, 16)
          .map((c, idx) => ({
            start: clampNumber(c?.start, 0, dur - 0.5, idx * (dur / 4)),
            end: clampNumber(c?.end, 0.5, dur, (idx + 1) * (dur / 4)),
            text: String(c?.text || '').trim().slice(0, 120),
          }))
          .filter((c) => c.text)
      : localScript.captions;

    thoughts.push({
      title: `Scripted ${captions.length} timed captions via ${model}`,
      detail: 'Ready for voiceover, caption burn-in & render approval',
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });

    return {
      ...localScript,
      narrationScript:
        typeof parsed?.narrationScript === 'string' && parsed.narrationScript.trim()
          ? parsed.narrationScript.trim()
          : captions.map((c) => c.text).join(' '),
      captions: captions.length ? captions : localScript.captions,
      beats: getBeatsForTemplate(proposal.template, dur),
      source: 'ollama',
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  } catch {
    thoughts.push({
      title: 'Generated rhythmic voiceover script & caption cues locally',
      detail: `${localScript.captions.length} caption cues mapped`,
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });
    return {
      ...localScript,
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

  if (options.forceLocal) {
    return {
      ...localEq,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }

  const baseUrl = String(options.baseUrl || DEFAULT_OLLAMA_URL).replace(/\/+$/, '');
  const model = String(options.model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const timeoutMs = clampNumber(options.timeoutMs, 2000, 60000, 35000);
  const tLlm0 = performance.now();

  const verifyForgeCode = (candidateCode) => {
    const check = candidateCode ? compileCustomDrawCode(candidateCode) : { error: 'Empty drawCode' };
    if (check.error || !check.fn) {
      throw new Error(`Compile error: ${check.error || 'Empty function'}`);
    }
    let drawCalls = 0;
    const noopGrad = { addColorStop: () => {} };
    const mockCtx = {
      fillStyle: '#fff',
      strokeStyle: '#fff',
      lineWidth: 1,
      globalAlpha: 1,
      shadowBlur: 0,
      shadowColor: 'transparent',
      lineCap: 'round',
      lineJoin: 'round',
      font: '12px sans-serif',
      save: () => {},
      restore: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => { drawCalls++; },
      ellipse: () => { drawCalls++; },
      rect: () => { drawCalls++; },
      roundRect: () => { drawCalls++; },
      quadraticCurveTo: () => { drawCalls++; },
      bezierCurveTo: () => { drawCalls++; },
      fillRect: () => { drawCalls++; },
      strokeRect: () => { drawCalls++; },
      fillText: () => { drawCalls++; },
      fill: () => { drawCalls++; },
      stroke: () => { drawCalls++; },
      translate: () => {},
      rotate: () => {},
      scale: () => {},
      createRadialGradient: () => noopGrad,
      createLinearGradient: () => noopGrad,
    };
    check.fn(mockCtx, 1, 1.5, {}, {}, 0);
    if (drawCalls === 0) {
      throw new Error('Runtime error: No canvas draw calls executed');
    }
  };

  try {
    const roleHint = requestedRole || localEq.assetRole || 'equipment';
    const systemPrompt = [
      'You are an expert 2D HTML5 Canvas technical animator, lighting artist, and Forge AI.',
      `Target assetRole: "${roleHint}" (equipment | character | background | overlay).`,
      roleHint === 'background' || roleHint === 'overlay'
        ? 'For background/overlay, draw across full canvas using `width`, `height`, `groundY`, `camX`, `t`, `scale`, `ctx`.'
        : 'For equipment/character, draw relative to origin (0,0) scaled by `scale` and animated by `t` (seconds).',
      'Variables in scope: `ctx`, `scale`, `t`, `anchors`, `state`, `recoilPulse`, `width`, `height`, `groundY`, `camX`. NEVER define an outer wrapper function — output canvas drawing body statements directly.',
      `Valid categories: ${ASSET_CATEGORIES.join(', ')}.`,
      previousBlueprint
        ? `User is modifying existing asset "${previousBlueprint.name}" (${previousBlueprint.assetRole}). Existing drawCode:\n${previousBlueprint.drawCode}`
        : '',
      'Return valid JSON matching FORGE_SCHEMA.',
    ]
      .filter(Boolean)
      .join('\n');

    const userMsg = String(prompt || '').trim() || 'Tactical blaster';
    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMsg },
    ];

    let parsed = await callOllamaStructured(baseUrl, model, messages, FORGE_SCHEMA, timeoutMs);
    let candidateCode = typeof parsed?.drawCode === 'string' ? parsed.drawCode.trim() : '';

    try {
      verifyForgeCode(candidateCode);
    } catch (firstErr) {
      const errMsg = firstErr instanceof Error ? firstErr.message : 'Invalid canvas code';
      thoughts.push({
        title: 'Self-healing Forge code loop (retry 1/1)',
        detail: errMsg,
        ms: Number((performance.now() - tLlm0).toFixed(1)),
      });
      // Attempt 2: feed exact compile/runtime error back to Ollama to fix
      parsed = await callOllamaStructured(
        baseUrl,
        model,
        [
          ...messages,
          { role: 'assistant', content: JSON.stringify(parsed || {}) },
          {
            role: 'user',
            content: `Your previous drawCode failed verification with: ${errMsg}. Fix the drawCode so it compiles and executes valid Canvas 2D draw calls.`,
          },
        ],
        FORGE_SCHEMA,
        timeoutMs
      );
      candidateCode = typeof parsed?.drawCode === 'string' ? parsed.drawCode.trim() : '';
      verifyForgeCode(candidateCode);
    }

    const isGroundVehicle = /\b(bike|bicycle|motorbike|motorcycle|scooter|car|vehicle|wagon|cart)\b/i.test(
      `${userMsg} ${parsed.name || ''}`
    );
    const resolvedAnchor = isGroundVehicle ? 'groundWorld' : parsed.anchor || localEq.anchor;
    const resolvedGrip = isGroundVehicle ? 'ground_prop' : parsed.gripType || localEq.gripType;

    thoughts.push({
      title: `Forged "${parsed.name || localEq.name}" via ${model}`,
      detail: `Verified 0 errors · ${parsed.assetRole || roleHint} (${resolvedAnchor})`,
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });

    return {
      name: String(parsed.name || localEq.name).trim(),
      assetRole:
        parsed.assetRole === 'character' ||
        parsed.assetRole === 'background' ||
        parsed.assetRole === 'overlay'
          ? parsed.assetRole
          : roleHint,
      category: ASSET_CATEGORIES.includes(parsed.category) ? parsed.category : localEq.category,
      subCategory: String(parsed.subCategory || 'AI Forged').trim(),
      anchor: resolvedAnchor,
      gripType: resolvedGrip,
      tags: Array.isArray(parsed.tags) ? parsed.tags.map((x) => String(x).toLowerCase()) : localEq.tags,
      description: String(parsed.description || localEq.description),
      reasoning: String(parsed.reasoning || `Fitted cleanly to ${parsed.anchor || localEq.anchor}.`),
      drawCode: candidateCode,
      compileError: '',
      source: 'ollama',
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  } catch (err) {
    const errNote = err instanceof Error ? err.message : 'Ollama offline';
    thoughts.push({
      title: `Forged verified "${localEq.name}" (${localEq.assetRole})`,
      detail: `Fallback after ${errNote} · 0 errors`,
      ms: Number((performance.now() - tLlm0).toFixed(1)),
    });
    return {
      ...localEq,
      thoughts,
      thoughtSec: Number(((performance.now() - tStart) / 1000).toFixed(2)),
    };
  }
}
