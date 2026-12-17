import assert from 'node:assert/strict';
import {
  createInitialSceneState,
  applyScenePatch,
  buildStoryResetPatch,
  computeNarrationWeightedTimings,
  rebalanceShotsWithTtsDurations,
  parseSceneJson,
  computeShotConfigHash,
  syncShotLocksAndHashes,
  VISUAL_STYLES,
} from '../src/procedural/state/sceneState.js';
import { getStyleBible, STYLE_BIBLE_LIST } from '../src/procedural/state/styleBibles.js';
import { buildCowboyFiveBulletsPreset, buildManholeRoundTrapPreset } from '../src/procedural/director/edutainmentPresets.js';
import {
  buildStoryProposalLocally,
  buildScriptFromProposalLocally,
  buildEquipmentBlueprintLocally,
  detectMetaphorConfigFromPrompt,
  parsePromptLocally,
} from '../src/procedural/director/fallbackParser.js';
import {
  selectLibraryReferenceExamples,
  retrieveCategorizedReferences,
  synthesizeStoryAssets,
  buildScriptWithAI,
  proposeStoryWithAI,
  parseDirectStoryJsonPrompt,
  buildExternalStoryScriptPrompt,
  autoDressPuppetForSceneText,
} from '../src/procedural/director/ollamaDirector.js';
import {
  getAssetCatalog,
  saveCustomAsset,
  inspectAssetCapabilities,
  extractActionsFromDrawCode,
  getCatalogForPack,
  saveStoryPack,
  getStoryPacks,
  pruneUnstarredAssets,
  upgradeStarredAssetsToCutoutStyle,
  compileCustomDrawCode,
  autoFixDrawCodeError,
  resolveEquipmentPuppetSlot,
  PUPPET_OUTFITS,
  PUPPET_HATS,
  PUPPET_HAIR_STYLES,
  PUPPET_EYE_PRESETS,
  PUPPET_BROW_PRESETS,
  PUPPET_BEARD_PRESETS,
  PUPPET_ACTION_LIBRARY,
  PUPPET_VIEW_ANGLES,
} from '../src/procedural/assets/assetRegistry.js';
import { computeDeterministicBlink, drawBeanPuppet, evaluatePuppetSkeleton } from '../src/procedural/engine/characters.js';
import {
  drawBulletTracer,
  drawComicBurst,
  drawDetailedBottle,
  drawRealisticCloud,
  drawWaterTower,
} from '../src/procedural/engine/environment.js';
import { computeCameraCreepZoom, computeShotCamera, getStageMetrics, renderAt, renderSandboxDummy } from '../src/procedural/engine/timeline.js';
import { renderThreeStageFrame, resolveShotDofParams } from '../src/procedural/engine/threeStageRenderer.js';
import {
  NARRATION_WPS,
  estimateMinVoiceDurationSec,
  validateAndPatchStoryboard,
  validateScriptQualityGate,
} from '../src/procedural/director/validateStoryboard.js';
import { extractStoryboardSfxCues, normalizeSfxTag } from '../src/procedural/engine/sfxResolver.js';
import {
  COMIC_OUTLINE_HEX,
  applyInvertedHullOutline,
  extractStoryboardModelNeeds,
  formatCreditsAttributionLine,
  isMechanicalPropKeyword,
  normalizeModelQuery,
  normalizeResolvedModel,
  prioritizeModelCandidates,
  resolveStoryboardModels,
} from '../src/procedural/engine/modelResolver.js';
import {
  analyzeExportFrameLumaSeq,
  analyzeMixedAudioLevels,
} from '../src/procedural/export/mp4Exporter.js';
import {
  anticipationCurve,
  easeOutBack,
  expShakeDecay,
  findActiveWhisperWord,
  hatSpringOffset,
  headSnapBounce,
  impactFlashIntensity,
  snapExpo,
  whipPanStepAtTime,
} from '../src/procedural/engine/motionHelpers.js';
import {
  ZZFX_VIRAL_PRESETS,
  synthesizeZzfxSamples,
  resolveMusicStyleForAnimation,
} from '../src/procedural/engine/audioMixer.js';
import {
  indexCreativeMemoryFromCatalog,
  retrieveCreativeMemory,
  recordCreativeFeedback,
  recordChoreographyMemory,
  getCreativeMemoryStats,
} from '../src/procedural/director/creativeMemory.js';
import {
  validateAudioLicence,
  saveAudioLibraryAsset,
  matchApprovedAudioAssets,
  resolveVoiceProfileForCharacter,
  LICENCE_STATUS,
} from '../src/procedural/engine/audioLibrary.js';
import {
  buildClosedPuppetConfig,
  executeResourcePlan,
  forgeCutoutAsset,
  planProductionFromScript,
  runThinkPlanCreateFixLoop,
  manifestToScenePatch,
  applyIncrementalManifestEdit,
  inspectRenderedFramesQuality,
} from '../src/procedural/director/productionPlanner.js';
import { formatChoreographyRagForPrompt } from '../src/procedural/director/creativeMemory.js';
import { selectAssetsForStory } from '../src/procedural/director/assetSelector.js';
import { buildStoryPackage, SHOT_TYPES, validateStoryPackage } from '../src/procedural/director/storyPackage.js';
import * as THREE from 'three';
import {
  applyMutedToonMaterials,
  buildSet,
  cullSightLineObstructions,
  findNearestKitId,
  getBiomeSetSpec,
  getSetPresetById,
  isConfirmedMissingExternalTextureUrl,
  registerResolvedTextures,
  selectPresetForStory,
  selectTextureRoleForName,
  setModelManifest,
  setSetPresets,
} from '../src/procedural/engine/setBuilder.js';
import {
  enforceBiomeWeather,
  evaluateScenePhysicsAt,
} from '../src/procedural/engine/physicsSolver.js';
import {
  buildDynamicEditChips,
  buildDynamicForgeChips,
  resolveStructuredEditIntent,
} from '../src/procedural/director/editRouter.js';
import { renderCustomAssetAtAnchor } from '../src/procedural/engine/assets.js';
import {
  analyzeAssetCodeFeatures,
  buildAssetChatPrompt,
} from '../src/procedural/director/assetPromptBuilder.js';

function createMockCtx() {
  const ops = [];
  let saveDepth = 0;
  const noopGrad = { addColorStop: () => {} };
  return {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    shadowColor: 'transparent',
    shadowBlur: 0,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() { saveDepth += 1; ops.push(['save']); },
    restore() { saveDepth -= 1; ops.push(['restore']); },
    beginPath() { ops.push(['beginPath']); },
    closePath() { ops.push(['closePath']); },
    moveTo(x, y) { ops.push(['moveTo', +x.toFixed(2), +y.toFixed(2)]); },
    lineTo(x, y) { ops.push(['lineTo', +x.toFixed(2), +y.toFixed(2)]); },
    arc(x, y, r) { ops.push(['arc', +x.toFixed(2), +y.toFixed(2), +r.toFixed(2)]); },
    arcTo() { ops.push(['arcTo']); },
    ellipse(x, y, rx, ry) { ops.push(['ellipse', +x.toFixed(2), +y.toFixed(2), +rx.toFixed(2), +ry.toFixed(2)]); },
    rect(x, y, w, h) { ops.push(['rect', +x.toFixed(2), +y.toFixed(2), +w.toFixed(2), +h.toFixed(2)]); },
    roundRect(x, y, w, h) { ops.push(['roundRect', +x.toFixed(2), +y.toFixed(2), +w.toFixed(2), +h.toFixed(2)]); },
    quadraticCurveTo() { ops.push(['quad']); },
    bezierCurveTo() { ops.push(['bezier']); },
    fillRect(x, y, w, h) { ops.push(['fillRect', +x.toFixed(2), +y.toFixed(2), +w.toFixed(2), +h.toFixed(2)]); },
    strokeRect(x, y, w, h) { ops.push(['strokeRect', +x.toFixed(2), +y.toFixed(2), +w.toFixed(2), +h.toFixed(2)]); },
    clearRect() {},
    fillText(txt, x, y) { ops.push(['fillText', txt, +x.toFixed(2), +y.toFixed(2)]); },
    strokeText(txt, x, y) { ops.push(['strokeText', txt, +x.toFixed(2), +y.toFixed(2)]); },
    measureText(txt) { return { width: String(txt || '').length * 7 }; },
    fill() { ops.push(['fill']); },
    stroke() { ops.push(['stroke']); },
    clip() {},
    setLineDash() {},
    getLineDash() { return []; },
    translate(x, y) { ops.push(['translate', +x.toFixed(2), +y.toFixed(2)]); },
    rotate(a) { ops.push(['rotate', +a.toFixed(3)]); },
    scale(sx, sy) { ops.push(['scale', +sx.toFixed(3), +sy.toFixed(3)]); },
    transform() {},
    setTransform() {},
    resetTransform() {},
    createRadialGradient() { return noopGrad; },
    createLinearGradient() { return noopGrad; },
    createConicGradient() { return noopGrad; },
    createPattern() { return null; },
    drawImage() { ops.push(['drawImage']); },
    getSaveDepth: () => saveDepth,
    getOps: () => ops,
  };
}

const catalog = getAssetCatalog();
const baseState = createInitialSceneState();

// 1. Selective story asset matching (no unrelated library dump)
const cyberProposal = buildStoryProposalLocally('Neon cyber city race with a hover drone', baseState, catalog);
assert.equal(cyberProposal.sceneTheme, 'cyber');
assert.ok(!cyberProposal.suggestedAssetIds.includes('lantern'), 'cyber race should not auto-add lantern');
assert.ok(!cyberProposal.suggestedAssetIds.includes('backpack'), 'cyber race should not auto-add backpack');
assert.ok(!cyberProposal.suggestedAssetIds.includes('horse'), 'cyber race should not auto-add horse');

// 2. Narration-weighted pacing & TTS-duration rebalancing
const weighted = computeNarrationWeightedTimings([
  { captionText: 'Short.' },
  { captionText: 'This is a much longer spoken narration sentence with many words describing the hero crossing the bridge.' },
  { captionText: 'End.' },
], 18.0, 0.08);
assert.equal(weighted.length, 3);
assert.equal(weighted[0].start, 0);
assert.equal(weighted[2].end, 18);
assert.ok((weighted[1].end - weighted[1].start) > (weighted[0].end - weighted[0].start) * 1.5);

const rebalanced = rebalanceShotsWithTtsDurations(
  [
    { scene: 1, start: 0, end: 5, camera: 'wide_establishing', action: 'A', visualCue: '', captionText: 'One' },
    { scene: 2, start: 5, end: 10, camera: 'action_tracking', action: 'B', visualCue: '', captionText: 'Two' },
    { scene: 3, start: 10, end: 15, camera: 'victory_wide', action: 'C', visualCue: '', captionText: 'Three' },
  ],
  [2.0, 7.0, 3.0],
  15.0,
  0.08
);
assert.equal(rebalanced[0].start, 0);
assert.equal(rebalanced[2].end, 15);
assert.ok(rebalanced[1].end - rebalanced[1].start > 7.0, 'scene 2 should fit its 7.0s TTS duration');

// 3. Per-scene asset binding + lantern/weapon mutual exclusion
const scriptPlan = buildScriptFromProposalLocally({ ...cyberProposal, duration: 24 });
scriptPlan.scenes[0].action = 'Arrival';
scriptPlan.scenes[0].visualCue = 'Explorer holds a lantern in the dark';
scriptPlan.scenes[0].captionText = 'With a glowing lantern, she scans the mist.';
scriptPlan.scenes[1].camera = 'action_tracking';
scriptPlan.scenes[1].action = 'Bow Strike';
scriptPlan.scenes[1].visualCue = 'Hero draws a longbow and fires an arrow';
scriptPlan.scenes[1].captionText = 'She draws her bow and looses an arrow!';
const synth = await synthesizeStoryAssets(
  {
    title: 'Lantern & Bow',
    narrationScript: scriptPlan.scenes.map((s) => s.captionText).join(' '),
    scenes: scriptPlan.scenes,
    assetIds: ['lantern', 'longbow'],
    mood: 'fantasy',
  },
  { assetCatalog: catalog, persistToLibrary: false }
);
assert.ok(Array.isArray(synth.sceneAssetBindings) && synth.sceneAssetBindings.length === scriptPlan.scenes.length);
assert.ok(!synth.sceneAssetBindings[1].activeAssetIds.includes('lantern'), 'lantern should not bind to bow combat scene');

// 4. Deterministic renderAt(t), error isolation, per-scene visibility & heroOverride
const brokenCustomAsset = {
  id: 'broken_test_prop',
  name: 'Broken Test Prop',
  assetRole: 'equipment',
  anchor: 'primaryGrip',
  transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
  isCustom: true,
  drawCode: 'throw new Error("boom in custom drawCode");',
};
const markerCustomAsset = {
  id: 'marker_test_prop',
  name: 'Marker Test Prop',
  assetRole: 'equipment',
  anchor: 'primaryGrip',
  transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
  isCustom: true,
  drawCode: 'ctx.fillStyle = "#123456"; ctx.fillRect(1, 2, 3, 4);',
};
const heroOverrideAsset = {
  id: 'hero_override_bot',
  name: 'Hero Override Bot',
  assetRole: 'character',
  gripType: 'hero_override',
  anchor: 'groundWorld',
  transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
  isCustom: true,
  drawCode: 'ctx.fillStyle = "#abcdef"; ctx.fillRect(-5, -20, 10, 20);',
};
const testCatalog = [...catalog, brokenCustomAsset, markerCustomAsset, heroOverrideAsset];
const testState = createInitialSceneState({
  storyTitle: 'Determinism Test',
  duration: 12,
  enabledAssetIds: ['broken_test_prop', 'marker_test_prop', 'hero_override_bot'],
  sceneShots: [
    {
      scene: 1,
      start: 0,
      end: 5.9,
      camera: 'wide_establishing',
      action: 'Travel',
      visualCue: 'Hero walks in',
      captionText: 'Scene one.',
      activeAssetIds: ['broken_test_prop'],
      focalEntity: 'hero',
    },
    {
      scene: 2,
      start: 6.0,
      end: 12.0,
      camera: 'opponent_closeup',
      action: 'Attack',
      visualCue: 'Hero draws blade',
      captionText: 'Scene two.',
      activeAssetIds: ['broken_test_prop', 'marker_test_prop', 'hero_override_bot'],
      focalEntity: 'opponent',
    },
  ],
});

const ctxA = createMockCtx();
const ctxB = createMockCtx();
renderAt(ctxA, 540, 960, 7.5, testState, false, null, testCatalog);
renderAt(ctxB, 540, 960, 7.5, testState, false, null, testCatalog);
assert.equal(ctxA.getSaveDepth(), 0, 'save/restore must stay balanced when custom drawCode throws');
assert.deepEqual(ctxA.getOps(), ctxB.getOps(), 'renderAt(t) must be 100% deterministic');

const ctxScene1 = createMockCtx();
renderAt(ctxScene1, 540, 960, 2.0, testState, false, null, testCatalog);
const hasMarkerInScene1 = ctxScene1.getOps().some((op) => op[0] === 'fillRect' && op[1] === 1 && op[2] === 2 && op[3] === 3 && op[4] === 4);
const hasMarkerInScene2 = ctxA.getOps().some((op) => op[0] === 'fillRect' && op[1] === 1 && op[2] === 2 && op[3] === 3 && op[4] === 4);
const hasHeroOverrideInScene2 = ctxA.getOps().some((op) => op[0] === 'fillRect' && op[1] === -5 && op[2] === -20 && op[3] === 10 && op[4] === 20);
assert.equal(hasMarkerInScene1, false, 'marker_test_prop should NOT render in Scene 1');
assert.equal(hasMarkerInScene2, true, 'marker_test_prop SHOULD render in Scene 2');
assert.equal(hasHeroOverrideInScene2, true, 'heroOverrideAsset SHOULD render in Scene 2');

// Regression: No silent failover on cloud error (shows real error, generates nothing)
{
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('Mock Gemini failure', { status: 500 });
  try {
    const propFail = await proposeStoryWithAI(
      'Dark shadowy figures grasp at solitary runner who breaks free into blinding forward beam.',
      { mood: 'horror', orientation: '9:16' },
      { assetCatalog: catalog, timeoutMs: 2500, cloudAi: { provider: 'gemini', apiKey: 'test-key-123', model: 'gemini-flash-latest' } }
    );
    assert.equal(propFail.failed, true, 'proposeStoryWithAI must fail loudly on cloud error');
    assert.ok(propFail.error && propFail.error.includes('500'), 'proposeStoryWithAI must surface HTTP status');

    const scriptFail = await buildScriptWithAI(
      { title: 'Runner Escape', synopsis: 'Runner breaks free.', prompt: 'Runner breaks free', duration: 30 },
      { timeoutMs: 2500, cloudAi: { provider: 'gemini', apiKey: 'test-key-123', model: 'gemini-flash-latest' } }
    );
    assert.equal(scriptFail.failed, true, 'buildScriptWithAI must fail loudly on cloud error');
    assert.equal(scriptFail.scenes.length, 0, 'buildScriptWithAI must generate zero scenes on cloud error');
    assert.ok(scriptFail.error && scriptFail.error.includes('500') && scriptFail.error.includes('gemini-flash-latest'));

    // Also verify no ReferenceError ("model is not defined") when offline without cloudAi
    const offlineScriptFail = await buildScriptWithAI(
      { title: 'Runner Escape', synopsis: 'Runner breaks free.', prompt: 'Runner breaks free', duration: 30 },
      { timeoutMs: 1500, model: 'llama3.2:3b' }
    );
    assert.equal(offlineScriptFail.failed, true);
    assert.ok(!String(offlineScriptFail.error || '').includes('model is not defined'), 'catch block must never throw ReferenceError: model is not defined');
  } finally {
    globalThis.fetch = origFetch;
  }

  const badGate = validateScriptQualityGate(
    {
      title: 'Broughton Bridge Collapse',
      scenes: [
        { title: 'Scene 2', role: 'hook', setPreset: 'countryside_river_bridge', cast: ['soldier'], narration: 'Sixty soldiers marched onto the bridge.' },
        { title: 'Idle', role: 'action', setPreset: 'countryside_river_bridge', cast: ['soldier'], narration: 'The bridge swayed under their steady cadence.' },
      ],
    },
    '1831 Broughton Bridge collapse as soldiers marched'
  );
  assert.equal(badGate.passed, false, 'Quality gate must reject Scene 2 and Idle placeholder titles');
  assert.ok(badGate.errors.some((e) => e.includes('Scene 2') || e.includes('Idle')));

  // Library Asset Brain: multi-word custom Library matching, 1-per-slot prop cap, action adaptation, and reference RAG
  const libDragon = {
    id: 'lib_crimson_dragon',
    isCustom: true,
    name: 'Crimson Fire Dragon',
    assetRole: 'character',
    anchor: 'groundWorld',
    tags: ['dragon', 'wyvern', 'fire'],
    moods: ['forest_calm', 'horror', 'fantasy'],
    supportedActions: ['Idle', 'Walk'],
    drawCode: `// @actions: Idle, Walk
ctx.save();
const g = ctx.createLinearGradient(-20, -60, 20, 0);
g.addColorStop(0, '#dc2626');
g.addColorStop(1, '#7f1d1d');
ctx.fillStyle = g;
ctx.beginPath();
ctx.moveTo(-20, -20);
ctx.bezierCurveTo(-15, -55, 18, -55, 22, -18);
ctx.closePath();
ctx.fill();
${Array.from({ length: 14 }, (_, k) => `ctx.fillRect(${k}, -15, 2, 2);`).join('\n')}
ctx.restore();`,
  };
  const dragonSynth = await synthesizeStoryAssets(
    {
      title: 'Ember vs. The Dragon',
      narrationScript: 'A crimson dragon swoops over the lantern while we guard.',
      mood: 'horror',
      scenes: [
        { scene: 1, camera: 'wide_establishing', action: 'Fly Overhead', visualCue: 'Dragon flies above ridge', captionText: 'Dragon swoops in.' },
        { scene: 2, camera: 'impact_closeup', action: 'Roar Attack', visualCue: 'Dragon breathes fire', captionText: 'Guard against the roar.' },
      ],
    },
    { assetCatalog: [...catalog, libDragon], persistToLibrary: false }
  );
  assert.ok(dragonSynth.matchedAssetIds.includes('lib_crimson_dragon'), 'Library Brain must match multi-word Library Dragon');
  assert.ok(
    Array.isArray(dragonSynth.adaptedAssets) && dragonSynth.adaptedAssets.some((a) => a.id === 'lib_crimson_dragon' && a.supportedActions.includes('Fly')),
    'Library Brain must adapt matched Library asset with missing Fly/Attack scene movements'
  );
  const humanRef = selectLibraryReferenceExamples('human', 'character', 'brave knight', 1);
  assert.ok(humanRef.includes('Library Reference:'), 'selectLibraryReferenceExamples must return Studio 2.5D reference for human characters');

  // Direct JSON story script import
  const parsedJsonScript = parseDirectStoryJsonPrompt(
    JSON.stringify({
      title: 'Ember vs. The Dragon',
      format: 'multi_scene_voiceover_script',
      total_duration_seconds: 30,
      scenes: [
        {
          scene_number: 1,
          role: 'hook',
          start_seconds: 0,
          end_seconds: 8,
          visual_direction: 'Ash drifts over a scorched cliff as a brass lantern sways.',
          voiceover: 'Everyone thought a tiny lantern meant nothing when a dragon woke up.',
        },
        {
          scene_number: 2,
          role: 'climax',
          start_seconds: 8,
          end_seconds: 22,
          visual_direction: 'Close-up on the crossbow limbs bending back and a blazing bolt streaking.',
          voiceover: 'One release—and fire answers fire.',
        },
        {
          scene_number: 3,
          role: 'payoff_and_cta',
          start_seconds: 22,
          end_seconds: 30,
          visual_direction: 'High above the ridge, a sleigh glides across the night sky.',
          voiceover: 'Would you stand your ground when the sky turns to flame?',
        },
      ],
    })
  );
  assert.ok(parsedJsonScript && parsedJsonScript.title === 'Ember vs. The Dragon', 'Direct JSON script must preserve title');
  assert.equal(parsedJsonScript.scenes.length, 3, 'Direct JSON script must import all 3 scenes');
  assert.equal(parsedJsonScript.duration, 30, 'Direct JSON script must preserve total_duration_seconds');
  assert.equal(parsedJsonScript.scenes[0].start, 0);
  assert.equal(parsedJsonScript.scenes[0].end, 8);
  assert.equal(parsedJsonScript.mood, 'horror');

  // Direct two-character dialogue JSON + Stage speech bubble render
  const dlgScript = parseDirectStoryJsonPrompt(
    JSON.stringify({
      title: 'Two Voices in the Rain',
      total_duration_seconds: 16,
      scenes: [
        {
          scene_number: 1,
          start_seconds: 0,
          end_seconds: 8,
          speaker: 'hero',
          dialogue: 'Stand down, we do not have to fight!',
          visual_direction: 'Hero raises lantern facing opponent.',
        },
        {
          scene_number: 2,
          start_seconds: 8,
          end_seconds: 16,
          voiceover: 'Opponent: Then show me your resolve!',
          visual_direction: 'Opponent steps forward in the rain.',
        },
      ],
    })
  );
  assert.equal(dlgScript.scenes[0].speaker, 'hero');
  assert.equal(dlgScript.scenes[0].speechBubble, 'Stand down, we do not have to fight!');
  assert.equal(dlgScript.scenes[1].speaker, 'opponent');
  assert.equal(dlgScript.scenes[1].captionText, 'Then show me your resolve!');
  const dlgCtx = createMockCtx();
  renderAt(
    dlgCtx,
    960,
    540,
    2.5,
    { ...createInitialSceneState(), sceneShots: dlgScript.scenes, speechBubbles: dlgScript.speechBubbles, orientation: '16:9' },
    false,
    null,
    catalog
  );
  assert.equal(dlgCtx.getSaveDepth(), 0, 'Dialogue speech bubble renderAt must keep saveDepth balanced');

  const oppSentinel = {
    id: 'custom_opp_sentinel',
    isCustom: true,
    name: 'Shadow Sentinel',
    assetRole: 'character',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Walk', 'Run', 'Attack', 'Crouch'],
    drawCode: 'ctx.fillRect(-10, -40, 20, 40);',
  };
  for (const tpl of ['discovery', 'standoff', 'chase']) {
    const testShots = [
      { scene: 1, start: 0, end: 8, camera: 'wide_establishing', action: 'walk', captionText: 'One' },
      { scene: 2, start: 8, end: 16, camera: 'opponent_closeup', action: 'look', captionText: 'Two' },
      { scene: 3, start: 16, end: 24, camera: 'action_tracking', action: 'run', captionText: 'Three' },
      { scene: 4, start: 24, end: 30, camera: 'victory_wide', action: 'celebrate', captionText: 'Four' },
    ];
    for (const sec of [0.5, 9.17, 17.74, 25.0]) {
      const mCtx = createMockCtx();
      renderAt(
        mCtx,
        960,
        540,
        sec,
        {
          ...createInitialSceneState(),
          mood: 'horror',
          storyTemplate: tpl,
          orientation: '16:9',
          duration: 30,
          enabledAssetIds: ['custom_opp_sentinel'],
          sceneShots: testShots,
        },
        false,
        null,
        [...catalog, oppSentinel]
      );
      assert.equal(mCtx.getSaveDepth(), 0, `renderAt unbalanced saveDepth for ${tpl} at ${sec}s`);
    }
  }
}

// 9. Creative Memory + Audio Licence Policy + Voice Profile Checks
{
  const cat = getAssetCatalog();
  indexCreativeMemoryFromCatalog(cat);
  const beforeStats = getCreativeMemoryStats();
  assert.ok(beforeStats.total >= 1, 'Creative Memory should index catalog entries');

  recordChoreographyMemory({
    id: 'choreo_superman_combo',
    title: 'Fly Punch Kick Heat Vision Combo',
    actions: ['fly', 'punch', 'kick', 'heat_vision'],
    interactions: ['punch_impact', 'heat_vision'],
    camera: 'action_tracking',
    tags: ['superhero', 'combat', 'aerial'],
  });
  recordCreativeFeedback({
    kind: 'choreography',
    refId: 'choreo_superman_combo',
    event: 'export_success',
    ratingDelta: 2,
  });
  const memHits = retrieveCreativeMemory({
    query: 'superhero fly punch kick heat vision aerial',
    kind: 'choreography',
    requiredActions: ['fly', 'punch', 'heat_vision'],
    limit: 3,
  });
  assert.ok(memHits.length >= 1 && memHits[0].entry.refId === 'choreo_superman_combo', 'Creative Memory should rank boosted choreography first');

  // Audio licence guard checks
  const blockedCheck = validateAudioLicence({
    id: 'yt_rip_song',
    name: 'Trending Pop Hit (YouTube Rip)',
    license: 'ALL_RIGHTS_RESERVED',
    sourceUrl: 'https://youtube.com/watch?v=blocked123',
  });
  assert.equal(blockedCheck.allowedAutoUse, false);
  assert.equal(blockedCheck.status, LICENCE_STATUS.BLOCKED);

  const reviewCheck = validateAudioLicence({
    id: 'unknown_sfx',
    name: 'Mystery Sound',
    license: 'UNKNOWN',
  });
  assert.equal(reviewCheck.allowedAutoUse, false);
  assert.equal(reviewCheck.status, LICENCE_STATUS.REVIEW_REQUIRED);

  const ccByCheck = validateAudioLicence({
    id: 'freesound_boom',
    name: 'Boom Impact',
    license: 'CC_BY',
    creator: 'Author Name',
    attribution: 'Author Name (CC-BY 4.0)',
  });
  assert.equal(ccByCheck.allowedAutoUse, true);
  assert.equal(ccByCheck.status, LICENCE_STATUS.ATTRIBUTION_REQUIRED);

  assert.throws(
    () =>
      saveAudioLibraryAsset({
        id: 'test_blocked_track',
        name: 'Blocked Combat Laser Song',
        category: 'sfx',
        tags: ['laser', 'heat_vision'],
        license: 'COPYRIGHTED',
      }),
    /Blocked audio licence/,
    'Saving copyrighted/blocked audio must throw a policy rejection'
  );
  saveAudioLibraryAsset({
    id: 'test_review_track',
    name: 'Unverified Laser Track',
    category: 'sfx',
    tags: ['laser', 'heat_vision'],
    license: 'UNKNOWN',
  });
  const approvedLasers = matchApprovedAudioAssets('laser heat vision', 'sfx', 5);
  assert.ok(
    approvedLasers.every((h) => h.asset.id !== 'test_review_track' && h.asset.id !== 'test_blocked_track'),
    'Unverified or blocked audio asset must never be auto-selected'
  );

  // Speaker voice differentiation
  const girlVoice = resolveVoiceProfileForCharacter('little_girl', 'Little Girl');
  const heroVoice = resolveVoiceProfileForCharacter('hero', 'Superman');
  const oppVoice = resolveVoiceProfileForCharacter('opponent', 'Alien Machine');
  assert.notEqual(girlVoice.voiceId, oppVoice.voiceId, 'Little girl and opponent must receive distinct voices');
  assert.notEqual(heroVoice.voiceId, oppVoice.voiceId, 'Hero and opponent must receive distinct voices');
}

// 10. End-to-End Automated Production Pipeline ("Superman — The Day the Sun Went Dark")
{
  const supermanScript = {
    title: 'Superman — The Day the Sun Went Dark',
    narrationScript:
      'In bright Metropolis, crowds walk and cars fill the streets. Suddenly an alien machine absorbs the sunlight and the sun goes dark. Cars crash in panic while a little girl asks if Superman will save them. Superman flies straight into the dark sky. High above, Superman flies, punches, kicks, and fires heat vision into the alien machine core! The alien machine explodes and the warm sun returns over Metropolis as crowds cheer!',
    duration: 28,
    fps: 60,
    orientation: '9:16',
    scenes: [
      {
        scene: 1,
        title: 'Metropolis Morning',
        visualCue: 'Sunny Metropolis streets with crowds of citizens walking and cars driving smoothly.',
        captionText: 'In bright Metropolis, crowds walk and cars fill the morning streets.',
      },
      {
        scene: 2,
        title: 'The Eclipse Machine',
        visualCue: 'An alien machine activates in orbit, blocking the sunlight until the sun went dark over Metropolis.',
        captionText: 'Suddenly an alien machine steals the light, and the sun goes dark.',
      },
      {
        scene: 3,
        title: 'Street Panic',
        visualCue: 'Cars crash in the dark Metropolis streets as citizens panic and a little girl says "Will Superman save us?"',
        captionText: 'Cars crash below while a little girl asks if Superman will save them.',
        speaker: 'little_girl',
      },
      {
        scene: 4,
        title: 'Man of Steel Launches',
        visualCue: 'Superman flies upward from Metropolis into the storm clouds.',
        captionText: 'Superman flies up into the darkened sky without hesitation.',
      },
      {
        scene: 5,
        title: 'Orbital Showdown',
        visualCue: 'In deep space orbit, Superman flies toward the alien machine, punches it, kicks it, and blasts heat vision at its core!',
        captionText: 'High in orbit, Superman punches, kicks, and blasts heat vision at the machine!',
      },
      {
        scene: 6,
        title: 'Solar Restoration',
        visualCue: 'The alien machine explodes in space and the sun returns, shining brightly again.',
        captionText: 'The alien machine explodes — and sunlight floods back across Earth!',
      },
      {
        scene: 7,
        title: 'Metropolis Celebrates',
        visualCue: 'Back in sunny Metropolis, crowds cheer as Superman hovers proudly above the street.',
        captionText: 'Down in Metropolis, crowds cheer as the Man of Steel hovers above.',
      },
    ],
  };

  const savedAssets = [];
  const baseCatalog = getAssetCatalog();
  const manifest = await planProductionFromScript(supermanScript, {
    duration: 28,
    assetCatalog: baseCatalog,
    executeGeneration: true,
    allowAiSynthesis: false,
    onSaveCustomAsset: (assetInput) => {
      const created = {
        ...assetInput,
        id: `test_gen_${savedAssets.length + 1}_${String(assetInput.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      };
      savedAssets.push(created);
      return created;
    },
  });

  assert.equal(manifest.sceneShots.length, 7, 'Manifest should contain all 7 Superman scenes');
  assert.equal(manifest.validationReport.passed, true, `Manifest validation must pass: ${JSON.stringify(manifest.validationReport)}`);

  // Duplicate prevention: Superman generated/matched once, Metropolis BG generated/matched once
  const bgKeys = manifest.resourcePlan.visualItems.filter((i) => i.canonicalKey === 'loc_metropolis_city');
  assert.equal(bgKeys.length, 1, 'Metropolis background requirement must be deduplicated across scenes');
  const heroKeys = manifest.resourcePlan.visualItems.filter((i) => i.canonicalKey === 'char_superman');
  assert.equal(heroKeys.length, 1, 'Superman hero asset requirement must be deduplicated across scenes');

  // Verify shared Metropolis background reused in scenes 1, 2, 3, 7 and switched to space in scene 5
  const s1 = manifest.sceneShots[0];
  const s2 = manifest.sceneShots[1];
  const s5 = manifest.sceneShots[4];
  const s6 = manifest.sceneShots[5];
  const s7 = manifest.sceneShots[6];
  assert.ok(s1.bgAssetId && s1.bgAssetId === s7.bgAssetId, 'Scenes 1 and 7 should reuse the same Metropolis background ID');
  assert.notEqual(s5.bgAssetId, s1.bgAssetId, 'Orbit combat in Scene 5 must switch away from Metropolis city background');
  assert.equal(s2.environmentState?.sunVisible, false, 'Scene 2 must darken sky with sunVisible=false');
  assert.equal(s6.environmentState?.sunVisible, true, 'Scene 6 must restore sunVisible=true when sun returns');

  // Verify Scene 5 multi-action choreography sequence (fly -> punch -> kick -> heat_vision)
  const s5Hero = s5.actors.find((a) => a.id === 'hero_1');
  assert.ok(s5Hero && Array.isArray(s5Hero.actionSequence) && s5Hero.actionSequence.length >= 4, 'Scene 5 hero must carry fly->punch->kick->heat_vision actionSequence');
  assert.deepEqual(
    s5Hero.actionSequence.map((x) => x.action),
    ['fly', 'punch', 'kick', 'heat_vision'],
    'Scene 5 actionSequence order must preserve script choreography order'
  );
  assert.ok(s5.interactions.some((ix) => ix.type === 'heat_vision'), 'Scene 5 must bind heat_vision interaction');
  assert.ok(s5.sfxEvents.some((fx) => fx.type === 'punch') && s5.sfxEvents.some((fx) => fx.type === 'laser'), 'Scene 5 must schedule punch and laser SFX events');
  assert.ok(s6.fxEvents.some((fx) => fx.type === 'explosion'), 'Scene 6 must schedule machine explosion VFX');

  // Render full timeline across all 7 scenes & assert determinism + saveDepth === 0
  const fullCatalog = [...baseCatalog, ...savedAssets];
  const stageState = {
    ...createInitialSceneState(),
    ...manifestToScenePatch(manifest),
  };
  for (const shot of manifest.sceneShots) {
    const midT = (shot.start + shot.end) * 0.5;
    const ctxA = createMockCtx();
    const ctxB = createMockCtx();
    renderAt(ctxA, 540, 960, midT, stageState, false, null, fullCatalog);
    renderAt(ctxB, 540, 960, midT, stageState, false, null, fullCatalog);
    assert.equal(ctxA.getSaveDepth(), 0, `Superman renderAt saveDepth must be 0 at scene ${shot.scene} (${midT.toFixed(2)}s)`);
    assert.deepEqual(ctxA.getOps(), ctxB.getOps(), `Superman renderAt must be deterministic at scene ${shot.scene}`);
  }

  // Verify Story Edits Forge incremental edit modifies ONLY Scene 4
  const beforeS3Snapshot = JSON.stringify(manifest.sceneShots[2]);
  const incEdit = applyIncrementalManifestEdit(manifest, 'Make scene 4 dark rain storm');
  assert.deepEqual(incEdit.modifiedSceneNumbers, [4], 'Incremental edit must target ONLY Scene 4');
  assert.equal(incEdit.manifest.sceneShots[3].environmentState.weatherMode, 'rain', 'Scene 4 should receive rain weather update');
  assert.equal(JSON.stringify(incEdit.manifest.sceneShots[2]), beforeS3Snapshot, 'Unaffected Scene 3 must remain byte-identical after incremental edit');
}

// 11. Role-Specific & Starred-Reference-Aware Asset AI Prompt Builder
{
  const starredHero = {
    id: 'starred_man_of_steel',
    name: 'Man of Steel Hero',
    isCustom: true,
    assetRole: 'character',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Walk', 'Run', 'Fly', 'Punch', 'Kick', 'Heat_Vision'],
    drawCode: `// @format: layered_25d
// @actions: Idle, Walk, Run, Fly, Punch, Kick, Heat_Vision
const act = String(action || 'idle').toLowerCase();
const prog = Number(state?.actionProgress ?? 0);
const g = ctx.createLinearGradient(-10 * scale, -70 * scale, 10 * scale, 0);
g.addColorStop(0, '#1d4ed8');
g.addColorStop(1, '#1e3a8a');
ctx.save();
ctx.fillStyle = g;
ctx.beginPath();
ctx.moveTo(-8 * scale, -50 * scale);
ctx.bezierCurveTo(-22 * scale, -40 * scale, -26 * scale, -18 * scale, -14 * scale, -4 * scale);
ctx.fill();
if (glowCtx && act === 'heat_vision') {
  glowCtx.fillStyle = 'rgba(239, 68, 68, 0.75)';
  glowCtx.fillRect(6 * scale, -64 * scale, (30 + prog * 40) * scale, 3 * scale);
}
// Repeat geometry detail for length threshold
ctx.fillRect(-5 * scale, -45 * scale, 10 * scale, 20 * scale);
ctx.restore();`,
  };
  const starredCityBg = {
    id: 'starred_metropolis_bg',
    name: 'Metropolis Noon Skyline',
    isCustom: true,
    assetRole: 'background',
    anchor: 'groundWorld',
    supportedActions: ['Static', 'Pan'],
    drawCode: `// @format: layered_25d
// @actions: Static, Pan
const px = String(action || '').toLowerCase() === 'pan' ? (camX || 0) + t * 24 : (camX || 0);
const sky = ctx.createLinearGradient(0, 0, 0, groundY);
sky.addColorStop(0, '#0284c7');
sky.addColorStop(1, '#bae6fd');
ctx.fillStyle = sky;
ctx.fillRect(0, 0, width, groundY);
ctx.fillStyle = '#334155';
for (let i = 0; i < 6; i++) {
  ctx.fillRect(((i * 95 - px * 0.45) % width), groundY - 120, 48, 120);
}
ctx.fillStyle = '#1e293b';
ctx.fillRect(0, groundY, width, height - groundY);`,
  };

  const feat = analyzeAssetCodeFeatures(starredHero);
  assert.ok(feat.actions.includes('Heat_Vision') && feat.actions.includes('Fly'), 'Feature analyzer must extract custom hero actions');
  assert.ok(feat.techniques.some((t) => t.includes('gradients')) && feat.techniques.some((t) => t.includes('glowCtx')), 'Feature analyzer must detect gradient & glowCtx usage');

  const testCatalog = [starredHero, starredCityBg];
  const charPrompt = buildAssetChatPrompt({
    role: 'character',
    description: 'Superman superhero flying and shooting heat vision laser beams',
    catalog: testCatalog,
    starredIds: ['starred_man_of_steel'],
  });
  const eqPrompt = buildAssetChatPrompt({
    role: 'equipment',
    anchor: 'primaryGrip',
    catalog: testCatalog,
    starredIds: ['starred_man_of_steel'],
  });
  const bgPrompt = buildAssetChatPrompt({
    role: 'background',
    description: 'Dark Metropolis during alien solar eclipse',
    catalog: testCatalog,
    starredIds: ['starred_metropolis_bg'],
  });
  const ovPrompt = buildAssetChatPrompt({
    role: 'overlay',
    catalog: testCatalog,
    starredIds: ['starred_man_of_steel'],
  });

  // Ensure none contain old unwanted boilerplate banners
  for (const [label, pr] of [
    ['character', charPrompt],
    ['equipment', eqPrompt],
    ['background', bgPrompt],
    ['overlay', ovPrompt],
  ]) {
    assert.ok(!pr.includes('STUDIO 2D CANVAS ASSET REFERENCE'), `${label} prompt must not contain old boilerplate comment banner`);
    assert.ok(!pr.includes('Copy this entire comment + starter'), `${label} prompt must not contain copy-comment instructions`);
  }

  // Verify role-specific guidance & Starred analysis injection
  assert.ok(charPrompt.includes('renderCustomSceneLayer'), 'Character prompt must explain character scene layer engine');
  assert.ok(charPrompt.includes('Man of Steel Hero') && charPrompt.includes('LEARNED FROM YOUR STARRED REFERENCE ASSETS'), 'Character prompt must analyze & embed starred character reference');
  assert.ok(charPrompt.includes('Superman superhero flying'), 'Character prompt must embed user target description');
  assert.ok(eqPrompt.includes('renderCustomAssetAtAnchor') && eqPrompt.includes('recoilPulse'), 'Equipment prompt must explain anchor/recoil engine');
  assert.ok(bgPrompt.includes('groundY') && bgPrompt.includes('Metropolis Noon Skyline') && bgPrompt.includes('camX'), 'Background prompt must analyze starred backdrop parallax & groundY');
  assert.ok(ovPrompt.includes('NEVER fill an opaque background rectangle'), 'Overlay prompt must enforce full transparency rules');
  assert.notEqual(charPrompt, eqPrompt, 'Character and Equipment prompts must differ cleanly');
  assert.notEqual(bgPrompt, ovPrompt, 'Background and Overlay prompts must differ cleanly');
}

// 12. Preview Regression Guard: Hero Override + Custom Opponent + Grip Equipment Render Together When actors[] Present
{
  let heroDrawn = false;
  let oppDrawn = false;
  let staffDrawn = false;
  // Detect execution via deterministic marker fillRect dimensions
  const customSeeker = {
    id: 'test_relic_seeker',
    isCustom: true,
    name: 'Determined Relic Seeker',
    assetRole: 'character',
    subCategory: 'Heroes',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Walk', 'Run', 'Jump', 'Guard'],
    drawCode: 'ctx.fillRect(-13, -71, 26, 71);',
  };
  const customSorcerer = {
    id: 'test_astral_sorcerer',
    isCustom: true,
    name: 'Astral Sorcerer',
    assetRole: 'character',
    gripType: 'opponent',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Attack', 'Crouch'],
    drawCode: 'ctx.fillRect(-17, -77, 34, 77);',
  };
  const customStaff = {
    id: 'test_crystal_staff',
    isCustom: true,
    name: 'Crystal Staff',
    assetRole: 'equipment',
    gripType: 'single_hand',
    anchor: 'primaryGrip',
    supportedActions: ['Idle', 'Glow'],
    drawCode: 'ctx.fillRect(0, -19, 43, 7);',
  };
  const shots = [
    {
      scene: 1,
      start: 0,
      end: 6,
      camera: 'action_tracking',
      action: 'run',
      captionText: 'Relic seeker sprints toward the sorcerer!',
      actors: [
        {
          id: 'hero_1',
          assetId: '__hero__',
          role: 'character',
          path: [
            { tPct: 0, xPct: 0.25 },
            { tPct: 1, xPct: 0.45 },
          ],
          actionSequence: [{ action: 'run', startPct: 0, endPct: 1 }],
        },
      ],
    },
  ];
  const rCtx = createMockCtx();
  renderAt(
    rCtx,
    540,
    960,
    2.5,
    {
      ...createInitialSceneState(),
      orientation: '9:16',
      enabledAssetIds: ['test_relic_seeker', 'test_astral_sorcerer', 'test_crystal_staff'],
      sceneShots: shots,
    },
    false,
    null,
    [...catalog, customSeeker, customSorcerer, customStaff]
  );
  assert.equal(rCtx.getSaveDepth(), 0, 'Preview regression test must preserve saveDepth === 0');
  const opsStr = JSON.stringify(rCtx.getOps());
  heroDrawn = opsStr.includes('-13,-71,26,71');
  oppDrawn = opsStr.includes('-17,-77,34,77');
  staffDrawn = opsStr.includes('0,-19,43,7');
  assert.ok(heroDrawn, 'Primary custom hero override must render cleanly even when activeShot.actors contains __hero__');
  assert.ok(oppDrawn, 'Custom opponent must still render cleanly when activeShot.actors contains hero_1');
  assert.ok(staffDrawn, 'Grip equipment must still attach to rendered hero primaryGrip anchor');
}

// 13. Section 9 Real Story Test: Superman Earthquake & Rescue (30s -> 45s, Edits, Unrelated Story Isolation)
{
  const earthquakeSynopsis =
    'An earthquake strikes a modern city. Buildings begin collapsing. People run through the streets. Superman hears a child trapped beneath debris, flies into the damaged area, rescues the child and carries them to safety. The city slowly becomes calm again.';
  const quakeScript = buildScriptFromProposalLocally({
    title: 'Superman: Earthquake Rescue',
    synopsis: earthquakeSynopsis,
    duration: 30,
    fps: 30,
    orientation: '9:16',
    mood: 'epic',
  });
  assert.equal(quakeScript.sceneTheme, 'city', 'Earthquake city story must select city theme, not forest');
  assert.equal(quakeScript.scenes.length, 5, 'All 5 story sentences must become discrete scenes');
  assert.ok(
    quakeScript.scenes.every((s) => !/Look Up Shocked|Sprint Forward|Guard Up|Dramatic Freeze/i.test(`${s.action} ${s.visualCue}`)),
    'Script scenes must use real story actions rather than generic hardcoded labels'
  );

  const quakeManifest = await planProductionFromScript(quakeScript, {
    duration: 30,
    assetCatalog: catalog,
    executeGeneration: true,
    allowAiSynthesis: false,
  });
  assert.equal(quakeManifest.duration, 30, 'Authoritative duration must stay exactly 30s');
  assert.equal(quakeManifest.fps, 30, 'Authoritative FPS must stay 30fps (900 frames)');
  assert.equal(quakeManifest.sceneShots[quakeManifest.sceneShots.length - 1].end, 30, 'Final scene must end cleanly at 30.0s');
  assert.equal(quakeManifest.validationReport.passed, true, 'Earthquake manifest must pass all validation checks');

  const sEarthquake = quakeManifest.sceneShots[0];
  const sCollapse = quakeManifest.sceneShots[1];
  const sCivilians = quakeManifest.sceneShots[2];
  const sRescue = quakeManifest.sceneShots[3];
  const sCalm = quakeManifest.sceneShots[4];

  assert.ok(sEarthquake.environmentState.quakeIntensity > 0.5, 'Scene 1 earthquake must activate camera/world quakeIntensity');
  assert.ok(sCollapse.fxEvents.some((f) => (f.fxType || f.type) === 'falling_debris'), 'Collapsing buildings scene must emit falling_debris FX');
  assert.ok(sCollapse.sfxEvents.some((s) => s.type === 'building_collapse'), 'Collapsing buildings scene must emit building_collapse SFX');
  assert.ok(sCivilians.actors.some((a) => a.assetId === '__crowd__'), 'Civilians running scene must include crowd actors');
  assert.ok(sRescue.sfxEvents.some((s) => s.type === 'rescue_chime') && sRescue.fxEvents.some((f) => (f.fxType || f.type) === 'rescue_lift'), 'Rescue scene must bind rescue VFX & SFX');
  assert.equal(sCalm.environmentState.quakeIntensity, 0, 'Calm ending must clear earthquake intensity');

  const quakeStageState = { ...createInitialSceneState(), ...manifestToScenePatch(quakeManifest) };
  for (const shot of quakeManifest.sceneShots) {
    const qCtx = createMockCtx();
    renderAt(qCtx, 540, 960, (shot.start + shot.end) * 0.5, quakeStageState, false, null, catalog);
    assert.equal(qCtx.getSaveDepth(), 0, `Earthquake renderAt saveDepth must be 0 at scene ${shot.scene}`);
    assert.ok(qCtx.getOps().length > 20, `Earthquake scene ${shot.scene} must not render blank`);
  }

  // Natural-language Story Edits Forge checks
  const edit45 = applyIncrementalManifestEdit(quakeManifest, 'Change the video to 45 seconds');
  assert.equal(edit45.manifest.duration, 45, 'Duration edit must rescale manifest cleanly to 45s');
  assert.equal(edit45.manifest.sceneShots[4].end, 45, 'Last scene must end at 45s after rescale');

  const editCivs = applyIncrementalManifestEdit(edit45.manifest, 'Add two civilians to the rescue scene');
  const rescueCrowdCount = editCivs.manifest.sceneShots[3].actors.filter((a) => a.assetId === '__crowd__').length;
  assert.ok(rescueCrowdCount >= 2, 'Adding two civilians to the rescue scene must append 2 crowd actors');

  const editSusp = applyIncrementalManifestEdit(editCivs.manifest, 'Make the opening more suspenseful');
  assert.equal(editSusp.manifest.sceneShots[0].mood, 'mystery', 'Opening suspense edit must shift Scene 1 mood to mystery');

  const editCam = applyIncrementalManifestEdit(editSusp.manifest, 'Use a different camera angle for the final scene');
  assert.notEqual(editCam.manifest.sceneShots[4].camera, editSusp.manifest.sceneShots[4].camera, 'Final scene camera edit must switch angle');

  // Unrelated story isolation check (zero leftover Superman/Earthquake assets or SFX)
  const oceanScript = buildScriptFromProposalLocally({
    title: 'Coral Reef Discovery',
    synopsis: 'A calm diver glides through a bright ocean reef. Colorful fish swim past glowing coral. Sunlight shimmers across the peaceful sea.',
    duration: 18,
    fps: 30,
    orientation: '16:9',
  });
  const oceanManifest = await planProductionFromScript(oceanScript, { duration: 18, assetCatalog: catalog, executeGeneration: true, allowAiSynthesis: false });
  assert.equal(oceanManifest.sceneTheme, 'ocean', 'Unrelated ocean story must switch cleanly to ocean theme');
  assert.ok(
    oceanManifest.sceneShots.every((sh) => !sh.sfxEvents.some((s) => /earthquake_rumble|building_collapse/.test(s.type))),
    'Unrelated ocean story must not inherit earthquake/collapse SFX from previous story'
  );
}

// 14. Cowboy Western 7-Scene Verification (Western Riding Horse Reuse, Per-Scene Town->Forest Switch, No Fallen Stickman)
{
  const westernRidingHorse = {
    id: 'custom_western_riding_horse',
    isCustom: true,
    name: 'Western Riding Horse',
    assetRole: 'character',
    category: 'Mounts',
    subCategory: 'Equine',
    gripType: 'mount',
    anchor: 'groundWorld',
    tags: ['western riding horse', 'horse', 'mount', 'western', 'animal'],
    supportedActions: ['Idle', 'Walk', 'Gallop', 'Rear', 'Lasso', 'Shoot'],
    drawCode: `// @format: layered_25d
// @actions: Idle, Walk, Gallop, Rear, Lasso, Shoot
const act = String(action || 'idle').toLowerCase();
const bodyG = ctx.createLinearGradient(-15 * scale, -34 * scale, 15 * scale, -18 * scale);
bodyG.addColorStop(0, '#9a3412'); bodyG.addColorStop(1, '#451a03');
ctx.save();
ctx.fillStyle = bodyG;
ctx.beginPath(); ctx.ellipse(0, -26 * scale, 20 * scale, 10 * scale, 0, 0, Math.PI * 2); ctx.fill();
ctx.fillRect(-10 * scale, -22 * scale, 4 * scale, 22 * scale);
ctx.fillRect(10 * scale, -22 * scale, 4 * scale, 22 * scale);
// Saddle + Cowboy rider silhouette marker
ctx.fillStyle = '#78350f'; ctx.fillRect(-7 * scale, -38 * scale, 14 * scale, 8 * scale);
ctx.fillStyle = '#0f172a'; ctx.fillRect(-5 * scale, -54 * scale, 10 * scale, 16 * scale);
ctx.restore();`,
  };
  const unrelatedStaff = {
    id: 'arcane_crystal_staff',
    isCustom: true,
    name: 'Arcane Crystal Staff',
    assetRole: 'equipment',
    anchor: 'primaryGrip',
    tags: ['arcane', 'magic', 'crystal', 'staff'],
    drawCode: 'const g = ctx.createLinearGradient(0, 0, 10, 10); ctx.fillStyle = g; ctx.fillRect(0, -30, 4, 60);'.repeat(5),
  };

  const cowboySynopsis = [
    'A lone cowboy rides into town on horseback past watching townspeople and a young boy, shrouded in mystery.',
    'The horse stops at the edge of a dense, tranquil forest glade.',
    'Outlaws emerge from the trees, their eyes fixed on the lone rider.',
    'The two sides face off in the center as tension rises.',
    'With a steady hand, he draws his revolver, ready to defend himself.',
    'The outlaws charge forward, guns blazing.',
    'With a swift move, the cowboy disarms one of his attackers and gains control.',
  ].join(' ');

  const westernScript = buildScriptFromProposalLocally({
    title: 'Lone Cowboy & Outlaws',
    synopsis: cowboySynopsis,
    duration: 60,
    fps: 30,
    orientation: '16:9',
  });
  assert.equal(westernScript.scenes.length, 7, 'Western script must have all 7 scenes');
  assert.equal(westernScript.scenes[0].bgTheme, 'western', 'Scene 1 town ride must use western theme');
  assert.equal(westernScript.scenes[1].bgTheme, 'forest', 'Scene 2 forest glade must switch cleanly to forest theme');

  const westernCatalog = [...catalog, westernRidingHorse, unrelatedStaff];
  const westernSynth = await synthesizeStoryAssets(westernScript, {
    assetCatalog: westernCatalog,
    persistToLibrary: false,
  });
  assert.ok(westernSynth.matchedAssetIds.includes('custom_western_riding_horse'), 'Western Riding Horse must be matched automatically');
  assert.ok(!westernSynth.matchedAssetIds.includes('horse'), 'Built-in generic white horse must NOT replace Western Riding Horse');
  assert.ok(!westernSynth.matchedAssetIds.includes('arcane_crystal_staff'), 'Unrelated Arcane Crystal Staff must NEVER leak into Western story');

  const westernManifest = await planProductionFromScript(westernScript, {
    duration: 60,
    assetCatalog: westernCatalog,
    executeGeneration: true,
    allowAiSynthesis: false,
  });
  assert.equal(westernManifest.validationReport.passed, true, 'Western production manifest must pass validation');
  assert.equal(westernManifest.validationReport.summary.allScenesReady, true, 'All 7 Western scenes must be READY');
  assert.equal(westernManifest.validationReport.summary.blockedRequirements, 0, 'Zero blocked requirements in Western manifest');
  assert.ok(Array.isArray(westernManifest.requirementManifest) && westernManifest.requirementManifest.length >= 8, '11-category requirementManifest must be populated');
  assert.ok(westernManifest.sceneShots[0].sfxEvents.some((s) => s.type === 'hoofbeats'), 'Scene 1 ride must schedule hoofbeats SFX');
  assert.ok(westernManifest.sceneShots[2].actors.filter((a) => a.role === 'opponent').length === 5, 'Scene 3 must spawn 5 distinguishable outlaw actors');
  assert.ok(westernManifest.sceneShots[0].actors.some((a) => /boy/i.test(a.label || '')), 'Scene 1 must include young boy companion');
  assert.equal(westernManifest.sceneShots[4].continuity.heroWeaponState, 'drawn', 'Scene 5 must transition heroWeaponState to drawn');
  assert.equal(westernManifest.sceneShots[5].continuity.heroWeaponState, 'drawn', 'Scene 6 must preserve heroWeaponState drawn continuity');
  assert.equal(westernManifest.sceneShots[6].continuity.opponentWeaponState, 'disarmed_dropped', 'Scene 7 must track outlaw disarm & dropped weapon continuity');
  assert.ok(westernManifest.sceneShots[5].sfxEvents.some((s) => s.type === 'gunfire'), 'Scene 6 guns blazing must schedule gunfire SFX');
  assert.ok(westernManifest.sceneShots[6].sfxEvents.some((s) => s.type === 'weapon_drop'), 'Scene 7 disarm must schedule weapon_drop SFX');

  const wState = {
    ...createInitialSceneState(),
    ...manifestToScenePatch(westernManifest),
    enabledAssetIds: Array.from(new Set([...westernSynth.matchedAssetIds, ...westernManifest.enabledAssetIds])),
  };
  for (const sh of westernManifest.sceneShots) {
    const wCtx = createMockCtx();
    renderAt(wCtx, 960, 540, (sh.start + sh.end) * 0.5, wState, false, null, westernCatalog);
    assert.equal(wCtx.getSaveDepth(), 0, `Western renderAt saveDepth must be 0 at scene ${sh.scene}`);
  }
}

// 15. Structured Screenplay Parser & Metaphor/Bubble Guard: THE LAST GUNSLINGER (60s · 60fps)
{
  const gunslingerPrompt = `TITLE: THE LAST GUNSLINGER 🤠

DURATION: 60 SECONDS

SCENE 1 — THE STRANGER ARRIVES (0–8s)
A lone cowboy rides through the dusty streets of a forgotten Western town. His black horse slows as he approaches the saloon. Behind the swinging doors, frightened townspeople watch in silence. Nobody knows who he is.

SCENE 2 — TROUBLE IN TOWN (8–16s)
A young boy runs toward the stranger, begging for help. Five ruthless outlaws have taken control of the town and threatened anyone who stands against them. The cowboy looks toward the distant forest. He knows exactly who they are.

SCENE 3 — THE OUTLAWS APPEAR (16–25s)
Five outlaws emerge from the trees, spreading across the dusty road. Their leader steps forward, laughing as he recognizes the stranger. The townspeople quickly hide. The cowboy remains perfectly still.

SCENE 4 — THE FINAL WARNING (25–34s)
The outlaw leader points his weapon at the cowboy and demands that he leave town. The cowboy slowly removes his hat and looks him in the eyes. "You should have stayed away from this town." The wind sweeps dust across the street.

SCENE 5 — THE QUICK DRAW (34–43s)
The leader reaches for his weapon. In a flash, the cowboy draws his revolver. A gunshot echoes through the town. The leader's weapon flies from his hand and lands in the dirt. The other outlaws freeze in disbelief.

SCENE 6 — FIVE AGAINST ONE (43–51s)
The remaining outlaws charge. The cowboy dives behind a wooden wagon as gunfire tears through the street. He rolls out, dodges an attack, and disarms one outlaw with a powerful strike. The others begin to panic.

SCENE 7 — THE LAST GUNSLINGER (51–60s)
The final outlaw drops his weapon and surrenders. The townspeople slowly emerge from hiding. The young boy smiles as the cowboy returns his hat and climbs onto his horse. As the sun sets, he rides toward the horizon. Nobody ever learns his name. But the town remembers its mysterious gunslinger.`;

  assert.equal(
    detectMetaphorConfigFromPrompt(gunslingerPrompt),
    null,
    'Structured Western screenplay must NEVER be hijacked by stickman metaphor layout'
  );

  const parsedPlan = parseDirectStoryJsonPrompt(gunslingerPrompt, createInitialSceneState());
  assert.ok(parsedPlan, 'Structured screenplay must parse directly without LLM rewrite');
  const collapsedPlan = parseDirectStoryJsonPrompt(gunslingerPrompt.replace(/\s+/g, ' '), createInitialSceneState());
  assert.ok(collapsedPlan && collapsedPlan.scenes.length === 7, 'Single-line pasted screenplay must also preserve all 7 scenes');
  assert.equal(parsedPlan.title, 'THE LAST GUNSLINGER', 'Title must be preserved cleanly');
  assert.equal(parsedPlan.duration, 60, 'Duration must be 60s');
  assert.equal(parsedPlan.fps, 60, 'Default FPS must be 60fps');
  assert.equal(parsedPlan.storyLayout, 'standard', 'Story layout must remain standard');
  assert.equal(parsedPlan.sceneTheme, 'western', 'Scene theme must resolve to western');
  assert.equal(parsedPlan.scenes.length, 7, 'All 7 scenes must be preserved');
  assert.equal(parsedPlan.scenes[0].start, 0);
  assert.equal(parsedPlan.scenes[0].end, 8);
  assert.equal(parsedPlan.scenes[6].start, 51);
  assert.equal(parsedPlan.scenes[6].end, 60);

  const gsCatalog = [
    ...catalog,
    {
      id: 'custom_man_of_steel',
      isCustom: true,
      name: 'Man of Steel Superman',
      assetRole: 'character',
      tags: ['superman', 'man', 'hero', 'cape', 'laser', 'town', 'leader'],
      drawCode: 'const g = ctx.createLinearGradient(0, -60, 0, 0); ctx.fillStyle = g; ctx.fillRect(-10, -60, 20, 60);'.repeat(4),
    },
    {
      id: 'custom_halloween_spooky',
      isCustom: true,
      name: 'Halloween Night Pumpkins',
      assetRole: 'overlay',
      tags: ['halloween', 'night', 'shadow', 'frightened', 'dark'],
      drawCode: 'const g = ctx.createLinearGradient(0, 0, 10, 10); ctx.fillStyle = g; ctx.fillRect(0, 0, 20, 20);'.repeat(12),
    },
    {
      id: 'custom_western_horse_mount',
      isCustom: true,
      name: 'Western Riding Horse',
      assetRole: 'equipment',
      category: 'Mounts',
      subCategory: 'Mounts',
      gripType: 'mount',
      anchor: 'groundWorld',
      tags: ['western', 'horse', 'mount', 'saddle'],
      drawCode: 'const g = ctx.createLinearGradient(0, -30, 20, 0); ctx.fillStyle = g; ctx.fillRect(-15, -30, 30, 30);'.repeat(5),
    },
  ];
  const gsSynth = await synthesizeStoryAssets(parsedPlan, {
    assetCatalog: gsCatalog,
    persistToLibrary: false,
  });
  assert.ok(!gsSynth.matchedAssetIds.includes('custom_man_of_steel'), 'Superman must NEVER leak into Cowboy Western story');
  assert.ok(!gsSynth.matchedAssetIds.includes('custom_halloween_spooky'), 'Halloween must NEVER leak into Cowboy Western story');
  assert.ok(gsSynth.matchedAssetIds.includes('custom_western_horse_mount'), 'Library -> Mounts -> Western Riding Horse must be selected');

  const gsManifest = await planProductionFromScript(parsedPlan, {
    duration: 60,
    assetCatalog: gsCatalog,
    executeGeneration: true,
    allowAiSynthesis: false,
  });
  assert.equal(gsManifest.validationReport.passed, true, 'Gunslinger manifest must pass validation');
  assert.ok(!gsManifest.enabledAssetIds.includes('custom_man_of_steel'), 'Planner must NEVER bind Superman to Cowboy Western story');
  assert.ok(!gsManifest.enabledAssetIds.includes('custom_halloween_spooky'), 'Planner must NEVER bind Halloween to Cowboy Western story');
  assert.ok(gsManifest.enabledAssetIds.includes('custom_western_horse_mount'), 'Planner must reuse Western Riding Horse (Mounts)');
  assert.ok(!gsManifest.enabledAssetIds.includes('horse'), 'Built-in white horse must NOT replace Western Riding Horse');
  assert.notEqual(parsedPlan.mood, 'horror', 'Western gunslinger story must not default to horror Halloween mood');

  const gsState = {
    ...createInitialSceneState(),
    ...manifestToScenePatch(gsManifest),
    speechBubblesEnabled: false,
    speechBubbles: [{ start: 25, end: 34, text: 'You should have stayed away from this town.', speaker: 'hero' }],
  };
  for (const sh of gsManifest.sceneShots) {
    const gsCtx = createMockCtx();
    renderAt(gsCtx, 540, 960, (sh.start + sh.end) * 0.5, gsState, false, null, catalog);
    assert.equal(gsCtx.getSaveDepth(), 0, `Gunslinger renderAt saveDepth must be 0 at scene ${sh.scene}`);
  }

  // Edit-mode propagation check: "use Western Riding Horse from asset" & "remove Superman" must update sceneShots[*].activeAssetIds
  const editAddHorse = parsePromptLocally(
    'use Western Riding Horse from asset',
    { ...gsState, enabledAssetIds: ['horse', 'custom_man_of_steel'], sceneShots: [{ scene: 1, start: 0, end: 8, activeAssetIds: ['horse', 'custom_man_of_steel'] }] },
    gsCatalog
  );
  assert.ok(editAddHorse.patch.addAssetIds?.includes('custom_western_horse_mount'), 'Edit mode must match Western Riding Horse exactly');
  assert.ok(editAddHorse.patch.removeAssetIds?.includes('horse'), 'Adding custom mount must automatically remove built-in horse');
  const afterAddHorse = applyScenePatch(
    { ...gsState, enabledAssetIds: ['horse', 'custom_man_of_steel'], sceneShots: [{ scene: 1, start: 0, end: 8, activeAssetIds: ['horse', 'custom_man_of_steel'] }] },
    editAddHorse.patch
  );
  assert.ok(afterAddHorse.sceneShots[0].activeAssetIds.includes('custom_western_horse_mount'), 'sceneShots[0].activeAssetIds must receive Western Riding Horse');
  assert.ok(!afterAddHorse.sceneShots[0].activeAssetIds.includes('horse'), 'sceneShots[0].activeAssetIds must drop built-in horse');

  const editRemSup = parsePromptLocally('remove superman', afterAddHorse, gsCatalog);
  const afterRemSup = applyScenePatch(afterAddHorse, editRemSup.patch);
  assert.ok(!afterRemSup.enabledAssetIds.includes('custom_man_of_steel'), 'remove superman must remove Superman from enabledAssetIds');
  assert.ok(!afterRemSup.sceneShots[0].activeAssetIds.includes('custom_man_of_steel'), 'remove superman must remove Superman from sceneShots[0].activeAssetIds');
}

// 16. Hybrid Stack: Matter.js Deterministic Physics + Biome Weather + Structured Edit Tool Router
{
  assert.equal(
    enforceBiomeWeather('western', 'rain', 'A cowboy rides through the dusty desert town'),
    'dust',
    'Biome engine must block rain in desert/western scenes unless script explicitly mentions rain'
  );
  assert.equal(
    enforceBiomeWeather('western', 'rain', 'A thunderstorm and heavy rain hit the frontier town'),
    'rain',
    'Biome engine must allow rain when script explicitly requests rain/storm'
  );

  const testShot = {
    scene: 5,
    start: 0,
    end: 5,
    visualCue: 'The cowboy disarms the outlaw and his weapon flies to the dirt',
    continuity: { opponentWeaponState: 'disarmed_dropped' },
    environmentState: { quakeIntensity: 0.75, debrisIntensity: 0.65 },
  };
  const physA = evaluateScenePhysicsAt(testShot, 1.5, 540, 960, 740, 1);
  const physB = evaluateScenePhysicsAt(testShot, 1.5, 540, 960, 740, 1);
  assert.ok(physA.droppedWeapons.length === 1, 'Matter.js must simulate dropped weapon rigid body');
  assert.ok(physA.debrisBodies.length >= 4, 'Matter.js must simulate falling debris bodies');
  assert.deepEqual(physA, physB, 'Matter.js physics evaluation must be 100% deterministic at any timestamp t');

  const toolCatalog = [
    ...catalog,
    {
      id: 'custom_man_of_steel',
      isCustom: true,
      name: 'Man of Steel',
      assetRole: 'character',
      tags: ['hero', 'cape', 'krypton'],
    },
    {
      id: 'custom_western_riding_horse',
      isCustom: true,
      name: 'Western Riding Horse',
      assetRole: 'equipment',
      category: 'Mounts',
      subCategory: 'Mounts',
      gripType: 'mount',
      tags: ['western', 'horse', 'mount'],
    },
  ];
  const stateWithSup = {
    ...createInitialSceneState(),
    enabledAssetIds: ['horse', 'custom_man_of_steel'],
    sceneShots: [{ scene: 1, start: 0, end: 8, activeAssetIds: ['horse', 'custom_man_of_steel'] }],
  };

  const remTool = resolveStructuredEditIntent('remove superman', stateWithSup, toolCatalog);
  assert.equal(remTool?.tool, 'remove_asset');
  assert.ok(remTool?.patch.removeAssetIds?.includes('custom_man_of_steel'), 'Tool router must resolve superman alias across Man of Steel');

  const swapTool = resolveStructuredEditIntent('replace horse with Western Riding Horse', stateWithSup, toolCatalog);
  assert.equal(swapTool?.tool, 'replace_asset');
  assert.ok(swapTool?.patch.addAssetIds?.includes('custom_western_riding_horse'));
  assert.ok(swapTool?.patch.removeAssetIds?.includes('horse'));

  const durTool = resolveStructuredEditIntent('make video 45 seconds', stateWithSup, toolCatalog);
  assert.equal(durTool?.tool, 'set_duration');
  assert.equal(durTool?.patch.duration, 45);
}

// 17. Master Phases 1-8: Asset Capability Extraction, Categorized Starred Refs, Selection Report, Action Validation & 42-Frame Visual QC
{
  const testAsset = {
    id: 'custom_cowboy_hero_test',
    isCustom: true,
    name: 'Lone Cowboy',
    assetRole: 'character',
    category: 'Characters & NPCs',
    drawCode: `// @actions: Idle, Walk, Aim
const act = String(action || 'idle').toLowerCase();
const g = ctx.createLinearGradient(0, -60, 0, 0);
g.addColorStop(0, '#92400e'); g.addColorStop(1, '#451a03');
ctx.fillStyle = g;
if (act === 'shoot') { ctx.fillRect(0, -40, 20, 4); }
else if (act === 'dodge') { ctx.fillRect(-10, -30, 18, 30); }
else { ctx.fillRect(-8, -55, 16, 55); }`,
  };
  const cap = inspectAssetCapabilities(testAsset, new Set(['custom_cowboy_hero_test']));
  assert.ok(cap && cap.runtimeCompatible === true, 'Valid custom drawCode must pass runtimeCompatible');
  assert.equal(cap.starred, true, 'Starred set must mark asset as starred');
  assert.ok(cap.supportedActions.includes('Shoot') && cap.supportedActions.includes('Dodge'), 'Code-level action extraction must detect shoot & dodge alongside @actions header');

  const refs = retrieveCategorizedReferences('human', 'character', 'lone cowboy shootout', 2);
  assert.ok(refs.styleReferences.length >= 1, 'Style references must be retrieved separately');
  assert.ok(refs.animationReferences.length >= 1, 'Animation references must be retrieved separately');

  const gsPrompt = `TITLE: THE LAST GUNSLINGER
DURATION: 60 SECONDS
SCENE 1 — THE STRANGER ARRIVES (0–8s)
A lone cowboy rides through the dusty streets of a forgotten Western town on his horse.
SCENE 2 — TROUBLE IN TOWN (8–16s)
A young boy runs toward the stranger begging for help against five outlaws.
SCENE 3 — THE OUTLAWS APPEAR (16–25s)
Five outlaws emerge from the trees led by their leader while townspeople hide.
SCENE 4 — THE FINAL WARNING (25–34s)
The outlaw leader threatens the cowboy with his revolver as wind sweeps dust across the street.
SCENE 5 — THE QUICK DRAW (34–43s)
The cowboy draws his revolver and shoots, disarming the outlaw leader whose weapon flies into the dirt.
SCENE 6 — FIVE AGAINST ONE (43–51s)
The remaining outlaws charge with gunfire as the cowboy dodges, rolls behind a wagon, and strikes an attacker.
SCENE 7 — THE LAST GUNSLINGER (51–60s)
The final outlaw surrenders and drops his weapon as the cowboy mounts his horse and rides into the sunset.`;

  const gsPlan = parseDirectStoryJsonPrompt(gsPrompt, createInitialSceneState());
  const gsCat = [
    ...catalog,
    testAsset,
    {
      id: 'custom_western_horse_mount',
      isCustom: true,
      name: 'Western Riding Horse',
      assetRole: 'equipment',
      category: 'Mounts',
      subCategory: 'Mounts',
      gripType: 'mount',
      tags: ['western', 'horse', 'mount'],
      drawCode: `const g = ctx.createLinearGradient(0, -30, 20, 0); ctx.fillStyle = g; ctx.fillRect(-15, -30, 30, 30);`.repeat(5),
    },
  ];
  const manifest = await planProductionFromScript(gsPlan, {
    duration: 60,
    assetCatalog: gsCat,
    executeGeneration: true,
    allowAiSynthesis: false,
  });
  assert.ok(Array.isArray(manifest.selectionReport) && manifest.selectionReport.length > 0, 'Selection report must be generated');
  assert.equal(manifest.duration, 60, '60-second production duration must be preserved');
  assert.equal(manifest.sceneShots.length, 7, 'All 7 Gunslinger scenes must be planned');

  const qc = inspectRenderedFramesQuality(manifest, gsCat, renderAt, createMockCtx);
  assert.equal(qc.passed, true, 'All 7 scenes (42 sampled frames) must pass Visual QC');
  assert.equal(qc.scenes.length, 7, 'QC report must cover all 7 scenes');
  assert.ok(qc.scenes.every((s) => s.framesChecked === 6 && s.minDrawOps >= 12), 'Every scene must pass 6-keyframe visual inspection');
}

// 18. Story Packs: Node-safe Pack Creation & Strict Pack Filtering
{
  const createdPack = saveStoryPack({
    name: 'Western Test Pack',
    theme: 'western',
    assetIds: ['horse', 'field_shotgun'],
    strictMode: true,
  });
  assert.equal(createdPack.name, 'Western Test Pack');
  assert.deepEqual(createdPack.assetIds, ['horse', 'field_shotgun']);
  assert.ok(Array.isArray(getStoryPacks()), 'getStoryPacks must return an array safely in Node');
  const fullCat = getAssetCatalog();
  const filteredCat = getCatalogForPack(createdPack.id, fullCat);
  assert.deepEqual(filteredCat, fullCat, 'When localStorage is unavailable in Node, getCatalogForPack falls back safely to fullCatalog');
}

// 19. Viral MIT ZzFX Synthesis & 2.5D Metaphor Pack Consistency
{
  const presetIds = Object.keys(ZZFX_VIRAL_PRESETS);
  for (const id of ['viral_pop', 'viral_ding', 'viral_whoosh', 'viral_bass_drop', 'viral_riser']) {
    assert.ok(presetIds.includes(id), `ZZFX_VIRAL_PRESETS must include ${id}`);
    const samples = synthesizeZzfxSamples(id, 44100, 1.0);
    assert.ok(samples instanceof Float32Array && samples.length > 500, `${id} must synthesize non-empty PCM samples`);
    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
      const a = Math.abs(samples[i]);
      if (a > peak) peak = a;
      assert.ok(a <= 1.0 && Number.isFinite(a), `${id} samples must stay bounded [-1, 1]`);
    }
    assert.ok(peak > 0.05, `${id} must produce audible non-silent waveform`);
  }
  assert.equal(resolveMusicStyleForAnimation({ sceneTheme: 'western' }), 'dark_pulse');

  const metaHero = {
    id: 'custom_viral_hero',
    isCustom: true,
    name: 'Viral 2.5D Hero',
    assetRole: 'character',
    category: 'Characters',
    actions: ['idle', 'walk', 'attack'],
    drawCode: 'ctx.fillStyle="#fbbf24";ctx.fillRect(-10,-60,20,60);ctx.beginPath();ctx.arc(0,-68,10,0,Math.PI*2);ctx.fill();'.repeat(2),
  };
  const metaRival = {
    id: 'custom_viral_rival',
    isCustom: true,
    name: 'Viral 2.5D Rival',
    assetRole: 'character',
    category: 'Characters',
    actions: ['idle', 'walk'],
    drawCode: 'ctx.fillStyle="#64748b";ctx.fillRect(-10,-60,20,60);ctx.beginPath();ctx.arc(0,-68,10,0,Math.PI*2);ctx.fill();'.repeat(2),
  };
  const metaCatalog = [...getAssetCatalog(), metaHero, metaRival];
  for (const layoutId of ['split_tb', 'incline_climb']) {
    const mState = {
      ...createInitialSceneState(),
      orientation: '9:16',
      storyLayout: layoutId,
      duration: 15,
      enabledAssetIds: [metaHero.id, metaRival.id],
    };
    const mCtx = createMockCtx();
    renderAt(mCtx, 540, 960, 7.5, mState, false, null, metaCatalog);
    assert.equal(mCtx.getSaveDepth(), 0, `${layoutId} renderAt with custom 2.5D pack chars must balance saveDepth === 0`);
  }

  const bellScriptPrompt = `TITLE: NEVER RING THE BELL AT MIDNIGHT
DURATION: 30 SECONDS
ORIENTATION: 9:16
FPS: 60
SCENE 1 — THE CURSED COUNTER (0–3s)
Inside a dark candlelit shop at midnight, a dusty brass service bell sits alone on a counter.
SCENE 2 — THE TEMPTATION (3–8s)
A young traveler steps closer inside the quiet shop.
SCENE 3 — THE FATAL RING (8–14s)
The traveler presses the bell once as candle flames snap out.
SCENE 4 — THE SHADOW EMERGES (14–21s)
Glowing eyes open in the doorway behind the counter.
SCENE 5 — THE ESCAPE & LOOP (21–30s)
The traveler bolts out into the rainy alley.`;
  const bellParsed = parseDirectStoryJsonPrompt(bellScriptPrompt, createInitialSceneState());
  assert.ok(bellParsed, 'Midnight bell screenplay must parse directly');
  assert.equal(bellParsed.title, 'NEVER RING THE BELL AT MIDNIGHT');
  assert.equal(bellParsed.duration, 30);
  assert.equal(bellParsed.orientation, '9:16');
  assert.equal(bellParsed.fps, 60);
  assert.equal(bellParsed.scenes.length, 5);
  assert.equal(bellParsed.scenes[0].bgTheme, 'market', 'Candlelit shop scene must preserve bgTheme=market');
  assert.equal(bellParsed.scenes[4].bgTheme, 'city', 'Rainy alley escape scene must preserve bgTheme=city');

  const cowboyBp = buildEquipmentBlueprintLocally('lone cowboy gunslinger', { assetRole: 'character' });
  assert.ok(cowboyBp.drawCode.includes('cutout_vector'), 'Generated cowboy character must use Multi-Angle cutout_vector format');
  assert.ok(/\bviewAngle\b/.test(cowboyBp.drawCode), 'Generated cowboy must support 4-angle viewAngle rotation');
  assert.ok(extractActionsFromDrawCode(cowboyBp.drawCode).length >= 3, 'Generated cowboy must declare multiple actions');

  // 20. Visual Style Presets (A1.1, A1.2, A2.1, A2.2, B5, B9, Story Pack 2.5D)
  const wbProp = buildStoryProposalLocally('Create a whiteboard explainer on daily consistency', createInitialSceneState());
  assert.equal(wbProp.visualStyle, 'b9_whiteboard', 'Whiteboard cue must auto-select b9_whiteboard');
  const wbScript = buildScriptFromProposalLocally(wbProp);
  assert.equal(wbScript.visualStyle, 'b9_whiteboard', 'Script must carry proposal visualStyle');

  const styleIds = [
    'auto',
    'story_pack_25d',
    'a1_bw_white',
    'a1_bw_black',
    'a2_minimal_tech',
    'a2_colorful_story',
    'b5_explainer',
    'b9_whiteboard',
  ];
  for (const vs of styleIds) {
    const vsState = {
      ...createInitialSceneState(),
      visualStyle: vs,
      orientation: '9:16',
      duration: 15,
      storyTitle: `Style Test ${vs}`,
      captions: [{ start: 0, end: 5, text: 'Discipline beats temporary hype every day.' }],
      sceneShots: [
        { scene: 1, start: 0, end: 7.5, camera: 'wide_establishing', action: 'Setup', captionText: 'Discipline beats temporary hype every day.' },
        { scene: 2, start: 7.5, end: 15, camera: 'hero_closeup', action: 'Payoff', captionText: 'Stay consistent and claim the win.' },
      ],
    };
    const vCtx = createMockCtx();
    renderAt(vCtx, 540, 960, 4.0, vsState, false, null, getAssetCatalog());
    assert.equal(vCtx.getSaveDepth(), 0, `Visual style ${vs} must render cleanly with saveDepth === 0`);
  }

  // 21. Interactive Viral Dioramas (`underwater_chains`, `tunnel_gold`), Code Engine `storyStageCode`, Diorama ZzFX & Copy Prompt
  for (const fxId of ['chain_snap', 'water_splash', 'pickaxe_hit', 'car_screech', 'door_slam', 'bell_ding']) {
    const pcm = synthesizeZzfxSamples(fxId, 44100, 1.0);
    assert.ok(pcm instanceof Float32Array && pcm.length > 400, `${fxId} ZzFX must synthesize cleanly`);
  }

  const uwCfg = detectMetaphorConfigFromPrompt('Quitting vs Giving 120% chained underwater one more kick');
  assert.equal(uwCfg?.storyLayout, 'diorama');
  assert.equal(uwCfg?.metaphorTheme, 'underwater_chains');
  const tgCfg = detectMetaphorConfigFromPrompt('Tunnel digging gold with pickaxe while holding boulders');
  assert.equal(tgCfg?.storyLayout, 'diorama');
  assert.equal(tgCfg?.metaphorTheme, 'tunnel_gold');

  for (const dTheme of ['underwater_chains', 'tunnel_gold']) {
    for (const sampleT of [2.0, 9.5, 13.8]) {
      const dState = {
        ...createInitialSceneState(),
        storyLayout: 'diorama',
        metaphorTheme: dTheme,
        duration: 15,
        orientation: '9:16',
        endingQuote: 'Two are better than one.',
      };
      const dCtx = createMockCtx();
      renderAt(dCtx, 540, 960, sampleT, dState, false, null, getAssetCatalog());
      assert.equal(dCtx.getSaveDepth(), 0, `${dTheme} @ ${sampleT}s must balance saveDepth === 0`);
    }
  }

  const codeStageState = {
    ...createInitialSceneState(),
    duration: 15,
    orientation: '9:16',
    endingQuote: 'Discipline wins.',
    storyStageCode: `
      ctx.save();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(width * 0.5, groundY - 40 - progress * 80, 18 * scale, 0, Math.PI * 2);
      ctx.fill();
      renderCustomActor(0, { x: width * 0.5, y: groundY, groundY, scale, action: 'walk', facing: 1 });
      drawBubble(width * 0.5, groundY - 120, 'KEEP GOING!', scale);
      ctx.restore();
    `,
  };
  const stageCtx = createMockCtx();
  renderAt(stageCtx, 540, 960, 13.5, codeStageState, false, null, getAssetCatalog());
  assert.equal(stageCtx.getSaveDepth(), 0, 'Code Engine storyStageCode must render cleanly with saveDepth === 0');

  const extPrompt = buildExternalStoryScriptPrompt({
    activePackName: 'Western Pack',
    visualStyle: 'a2_colorful_story',
    duration: 45,
    orientation: '9:16',
  });
  assert.ok(extPrompt.includes('STYLE: a2_colorful_story') && extPrompt.includes('ENDING_QUOTE:'));
  const richParsed = parseDirectStoryJsonPrompt(`TITLE: CHAIN BREAK
DURATION: 30 SECONDS
ORIENTATION: 9:16
FPS: 60
STYLE: a1_bw_black
ENDING_QUOTE: Never stop kicking.
SCENE 1 — DEEP WATER (0–15s)
Two chained swimmers kick upward as [SFX: chain_snap, water_splash] ripples appear.
SCENE 2 — BREAKTHROUGH (15–30s)
One swimmer breaks the chain and reaches golden sunlight [SFX: viral_ding].`, createInitialSceneState());
  assert.equal(richParsed?.visualStyle, 'a1_bw_black');
  assert.equal(richParsed?.endingQuote, 'Never stop kicking.');
  assert.ok(richParsed?.scenes[0]?.sfxEvents?.some((e) => e.type === 'chain_snap'));

  // 22. Separated VISUAL:/VOICE: Screenplay Parsing & Smart Script-Driven Duration Auto-Sizing
  const bramGolemPrompt = `TITLE: Why Did the Iron Golem Kneel by the Dying Campfire?
DURATION: 12 SECONDS
ORIENTATION: 9:16
FPS: 60
STYLE: auto
ENDING_QUOTE: Even iron breaks if you never warm the spark that keeps you going.
SCENE 1 — THE RAIN-SOAKED CLEARING (0–4s)
In a Moonlit Woodland Clearing Background under Cinematic Rain, Bram — Heavy Armored Golem stands motionless as rain hisses against a nearly dead Campfire and a Wooden Bow Rack gleams nearby. Bram's heavy iron fingers twitch toward the last ember while thunder rumbles low. [SFX: viral_riser, water_splash]
SCENE 2 — THE CRACK IN THE ARMOR (4–8s)
A glowing fissure splits across Bram — Heavy Armored Golem's chestplate as Bram drops to one knee beside the sputtering Campfire, knocking a single arrow loose from the Wooden Bow Rack. "Still standing?" Bram rumbles deeply as a bright spark flares inside the crack. [SFX: chain_snap, viral_bass_drop]
SCENE 3 — THE REIGNITED FLAME (8–12s)
Bram — Heavy Armored Golem cups massive armored hands around the Campfire, shielding it from Cinematic Rain as golden fire surges upward and lights up the Moonlit Woodland Clearing Background. "Then don't go out." Bram rises tall as a final ember pops toward the lens. [SFX: viral_whoosh, viral_ding]`;
  const bramParsed = parseDirectStoryJsonPrompt(bramGolemPrompt, createInitialSceneState());
  assert.ok(bramParsed && bramParsed.duration >= 30, `Long 3-scene Golem script must auto-expand above 12s (got ${bramParsed?.duration}s)`);
  assert.ok(!/Moonlit Woodland Clearing Background/i.test(bramParsed.narrationScript), 'Internal Background label must not leak into spoken narration');

  const splitVisVoicePrompt = `TITLE: Quiet Spark
DURATION: AUTO
ORIENTATION: 9:16
FPS: 60
SCENE 1 — RAINY NIGHT
VISUAL: Heavy Armored Golem stands in Moonlit Woodland Clearing Background under Cinematic Rain [SFX: water_splash]
VOICE: Even steel remembers the warmth of a single ember.
SCENE 2 — SILENT SPARK
VISUAL: He shields the campfire flame cleanly with both iron hands [SFX: viral_ding]
VOICE: NONE`;
  const splitParsed = parseDirectStoryJsonPrompt(splitVisVoicePrompt, createInitialSceneState());
  assert.ok(splitParsed && splitParsed.duration >= 15, 'DURATION: AUTO must select >= 15s cleanly');
  assert.ok(splitParsed.scenes[0].visualCue.includes('Moonlit Woodland Clearing Background'), 'VISUAL must retain full visual props');
  assert.equal(splitParsed.scenes[0].captionText, 'Even steel remembers the warmth of a single ember.');
  assert.equal(splitParsed.scenes[1].captionText, '', 'VOICE: NONE must produce empty spoken line');

  // 23. Auto-Selecting Production Controls (Voice, Music, Captions, Title, Bubbles, AI Diorama, Visual-Only)
  assert.ok(extPrompt.includes('VOICEOVER:') && extPrompt.includes('AI_DIORAMA:') && extPrompt.includes('VISUAL_ONLY:'));
  assert.equal(bramParsed.autoSettings?.enableSpeechBubbles, true, 'Quoted dialogue must auto-enable Bubbles');
  const autoFlagsPrompt = `TITLE: Silent Hustle
DURATION: AUTO
ORIENTATION: 9:16
FPS: 60
STYLE: a1_bw_black
VOICEOVER: OFF
MUSIC: ON
CAPTIONS: ON
CAPTION_STYLE: bold
TITLE_CARD: ON
BUBBLES: ON
AI_DIORAMA: ON
VISUAL_ONLY: ON
SCENE 1 — THE GRIND
VISUAL: Runner pushing forward under black void spotlight [SFX: viral_whoosh]
VOICE: Nobody claps until you finish. "Keep going!"
SCENE 2 — THE WIN
VISUAL: Golden spotlight breaks open above the summit [SFX: viral_ding]
VOICE: Silence wins louder than noise.`;
  const autoFlagsParsed = parseDirectStoryJsonPrompt(autoFlagsPrompt, createInitialSceneState());
  assert.equal(autoFlagsParsed?.autoSettings?.enableVoiceover, false);
  assert.equal(autoFlagsParsed?.autoSettings?.enableMusic, true);
  assert.equal(autoFlagsParsed?.autoSettings?.enableCaptions, true);
  assert.equal(autoFlagsParsed?.autoSettings?.captionStyle, 'bold');
  assert.equal(autoFlagsParsed?.autoSettings?.enableTitleOverlay, true);
  assert.equal(autoFlagsParsed?.autoSettings?.enableSpeechBubbles, true);
  assert.equal(autoFlagsParsed?.autoSettings?.enableAiStage, true);
  assert.equal(autoFlagsParsed?.autoSettings?.visualOnly, true);
  assert.ok(!/VOICEOVER:|AI_DIORAMA:|CAPTION_STYLE:/i.test(autoFlagsParsed?.narrationScript || ''), 'Control flags must never leak into narration');

  // 24. Single-line collapsed VISUAL:/VOICE: parsing & strict asset anti-leakage (Frog Dark Forest story)
  const frogSingleLine = [
    'TITLE: The Tiny Frog That Outsmarted Every Predator in the Dark Forest',
    'DURATION: 45 SECONDS',
    'ORIENTATION: 9:16',
    'FPS: 60',
    'VOICEOVER: ON',
    'BUBBLES: OFF',
    'SCENE 1 — THE MIDNIGHT TRAP (0–7s) VISUAL: Moonlit Woodland Clearing Background [background] drenched in Cinematic Rain [overlay]. green spotted frog [character] trembles on a wet stone beside Campfire [equipment] [SFX: viral_bass_drop]. VOICE: Everyone laughed at the smallest frog in the forest.',
    'SCENE 2 — THE FALSE CONFIDENCE (7–15s) VISUAL: Peacock [character] fans feathers wide while Wild Horse [character] stomps through muddy puddles [SFX: hoofbeats]. VOICE: The loud creatures rushed forward blindly.',
  ].join(' ');
  const frogParsed = parseDirectStoryJsonPrompt(frogSingleLine, createInitialSceneState());
  assert.ok(frogParsed && frogParsed.scenes.length === 2);
  assert.equal(frogParsed.scenes[0].captionText, 'Everyone laughed at the smallest frog in the forest.');
  assert.ok(!/VISUAL:|Moonlit Woodland|\[background\]/i.test(frogParsed.narrationScript), 'VISUAL direction must NEVER leak into voiceover even on single-line paste');

  const frogCatalog = [
    ...getAssetCatalog(),
    { id: 'c_boat', isCustom: true, name: 'Wooden Boat', assetRole: 'equipment', tags: ['wooden', 'water', 'boat'], drawCode: 'ctx.fillStyle="#78350f";ctx.fillRect(-10,-10,20,20);'.repeat(8) },
    { id: 'c_sword', isCustom: true, name: 'Glowing Runic Sword', assetRole: 'equipment', tags: ['glowing', 'runic', 'sword'], drawCode: 'ctx.fillStyle="#38bdf8";ctx.fillRect(-2,-20,4,20);'.repeat(8) },
    { id: 'c_stone', isCustom: true, name: 'Colossal Geometric Starlight Stone', assetRole: 'equipment', tags: ['stone', 'glowing'], drawCode: 'ctx.fillStyle="#94a3b8";ctx.fillRect(-10,-10,20,20);'.repeat(8) },
    { id: 'c_west_horse', isCustom: true, name: 'Western Riding Horse', assetRole: 'equipment', gripType: 'mount', category: 'Mounts', tags: ['western', 'riding', 'horse'], drawCode: 'ctx.fillStyle="#1e293b";ctx.fillRect(-10,-10,20,20);'.repeat(8) },
  ];
  const frogSynth = await synthesizeStoryAssets(frogParsed, { assetCatalog: frogCatalog, persistToLibrary: false });
  assert.ok(!frogSynth.matchedAssetIds.includes('c_boat'), 'Wooden Boat must NOT leak into forest frog story');
  assert.ok(!frogSynth.matchedAssetIds.includes('c_sword'), 'Glowing Runic Sword must NOT leak into forest frog story');
  assert.ok(!frogSynth.matchedAssetIds.includes('c_stone'), 'Starlight Stone must NOT leak into wet stone mention');
  assert.ok(!frogSynth.matchedAssetIds.includes('c_west_horse'), 'Western Riding Horse must NOT leak into non-western Wild Horse story');

  // 25. Dragon-Only Campfire Story: exact opp_dragon identity & zero stray Forest Ranger hero
  const dragonScript = `TITLE: Why a Dragon's Fire Only Ignites When Everything Else Goes Cold
DURATION: 30 SECONDS
ORIENTATION: 9:16
FPS: 60
AI_DIORAMA: ON
SCENE 1 — THE RAIN IN THE CLEARING (0–8s)
VISUAL: Against a Moonlit Woodland Clearing Background with Cinematic Rain, a Lantern sways beside a dying Campfire as a dark dragon silhouette steps forward. [SFX: viral_riser, water_splash]
VOICE: Everyone fears a dragon's fire until they see what guards the last spark.
SCENE 2 — CLOSE-RANGE FIRE BURST (8–30s)
VISUAL: The dragon unleashes a bright blast of crimson flame over the Campfire and Lantern. [SFX: explosion, viral_ding]
VOICE: Control the fire inside you before it runs wild.`;
  const dragonParsed = parseDirectStoryJsonPrompt(dragonScript, createInitialSceneState());
  const dragonManifest = await planProductionFromScript(dragonParsed, {
    duration: 30,
    assetCatalog: getAssetCatalog(),
    executeGeneration: true,
    allowAiSynthesis: false,
  });
  const dragonPatch = manifestToScenePatch(dragonManifest);
  assert.equal(dragonPatch.heroVisible, false, 'Dragon-only story must NOT spawn stray Forest Ranger hero');
  assert.ok(
    dragonManifest.requirementManifest.some((r) => r.continuityRef === 'opp_dragon' && /dragon/i.test(r.description)),
    'Dragon-only story must resolve opp_dragon with Dragon identity, not generic Adversary knight'
  );
  const dRenderCtx = createMockCtx();
  renderAt(dRenderCtx, 540, 960, 12.0, { ...createInitialSceneState(), ...dragonPatch }, false, null, getAssetCatalog());
  assert.equal(dRenderCtx.getSaveDepth(), 0, 'Dragon-only renderAt must balance saveDepth === 0');
}

{
  // 26. 2.5D Edutainment Cutout Style, 1080x1920 metrics, Blueprint X-Ray & 5-Bullets preset
  assert.ok(VISUAL_STYLES.includes('edutainment_cutout'), 'VISUAL_STYLES must include edutainment_cutout');
  const portraitMetrics = getStageMetrics('9:16');
  assert.equal(portraitMetrics.width, 1080, '9:16 portrait stage must default to 1080 width');
  assert.equal(portraitMetrics.height, 1920, '9:16 portrait stage must default to 1920 height');

  const presetPatch = buildCowboyFiveBulletsPreset(getAssetCatalog());
  const edState = applyScenePatch(createInitialSceneState(), presetPatch);
  assert.equal(edState.visualStyle, 'edutainment_cutout');
  assert.equal(edState.voiceCues.length, 15, 'Preset must include 15 decoupled complete-sentence voiceCues');
  assert.equal(edState.sceneShots.length, 18, 'Preset must include 18 rapid visual cuts');
  assert.ok(
    edState.sceneShots.some((s) => s.camera === 'blueprint_xray' && s.blueprintSpec?.kind === 'pin_balloon'),
    'Preset must include pin-on-balloon blueprint X-ray beat'
  );
  for (const sampleT of [1.0, 3.5, 6.2, 19.0, 43.0, 69.5, 75.0]) {
    const eCtx = createMockCtx();
    renderAt(eCtx, 1080, 1920, sampleT, edState, false, null, getAssetCatalog());
    assert.equal(eCtx.getSaveDepth(), 0, `Edutainment renderAt(${sampleT}) must balance saveDepth === 0`);
  }
}

{
  // 27. Cutout Edit Router tools, Cutout Asset Prompt Builder, and Unstarred Cleanup
  const cat = getAssetCatalog();
  const baseState = applyScenePatch(createInitialSceneState(), buildCowboyFiveBulletsPreset(cat));
  const bpEdit = resolveStructuredEditIntent('make scene 2 a blueprint xray pin on a balloon cutaway', baseState, cat);
  assert.ok(bpEdit && bpEdit.tool === 'blueprint_cutaway', 'Edit router must recognize blueprint cutaway command');
  assert.equal(bpEdit.patch.sceneShots[1].camera, 'blueprint_xray');
  assert.equal(bpEdit.patch.sceneShots[1].blueprintSpec?.kind, 'pin_balloon');

  const styleEdit = resolveStructuredEditIntent('switch style to edutainment cutout', baseState, cat);
  assert.ok(styleEdit && styleEdit.tool === 'switch_style' && styleEdit.patch.visualStyle === 'edutainment_cutout');

  const exprEdit = resolveStructuredEditIntent('set sheriff expression to half_lid smug', baseState, cat);
  assert.ok(exprEdit && exprEdit.tool === 'puppet_expression');

  const charPrompt = buildAssetChatPrompt({ role: 'character', assetName: 'Western Sheriff Bean Puppet' });
  assert.ok(/Bean-Character|Cutout|#1c1917/i.test(charPrompt), 'Character copy prompt must target Lit 3D Cutout Bean-Character puppet');
  assert.ok(!/2\.5D/i.test(charPrompt), 'Character copy prompt must not mention deprecated 2.5D labels');
  const eqPrompt = buildAssetChatPrompt({ role: 'equipment', assetName: 'Six-Shooter Revolver' });
  assert.ok(!/2\.5D/i.test(eqPrompt) && /flipX/i.test(eqPrompt), 'Equipment prompt must enforce flipX without 2.5D labels');
  const bgPrompt = buildAssetChatPrompt({ role: 'background', assetName: 'Blueprint Wheel Cutaway' });
  assert.ok(!/2\.5D/i.test(bgPrompt) && /#1d4ed8/i.test(bgPrompt), 'Background prompt must reference Blueprint cutaway cleanly');
  const ovPrompt = buildAssetChatPrompt({ role: 'overlay', assetName: 'Comic Impact Flash' });
  assert.ok(!/2\.5D/i.test(ovPrompt) && /1440/.test(ovPrompt), 'Overlay prompt must enforce Shorts safe zone without 2.5D labels');
  assert.ok(/flipX|mirror|right/i.test(eqPrompt), 'Equipment copy prompt must enforce flipX orientation safety');

  // Ensure pruneUnstarredAssets works safely in Node mode without throwing
  const pruneResult = pruneUnstarredAssets({ removeAllIfNoneStarred: false });
  assert.ok(Array.isArray(pruneResult), 'pruneUnstarredAssets must return updated asset catalog array');
}

{
  // 28. Starred Asset Auto-Restyle -> Cutout Style + Biome Cutout Perspective + Wheel/Gears Blueprint X-Ray + Non-Western Story Role
  const legacyArtisan = {
    id: 'test_legacy_artisan',
    name: 'Gronk the Prehistoric Artisan',
    assetRole: 'character',
    category: 'Characters',
    subCategory: 'Historical',
    anchor: 'groundWorld',
    supportedActions: ['Idle', 'Walk', 'Craft', 'Laugh'],
    drawCode: `// @actions: Idle, Walk, Craft, Laugh\nctx.fillStyle = '#c26d38'; ctx.fillRect(-10, -40, 20, 40);`,
  };
  const legacyWorkshopBg = {
    id: 'test_legacy_workshop_bg',
    name: 'Workshop Environment Background',
    assetRole: 'background',
    category: 'Backgrounds',
    subCategory: 'Workshops',
    anchor: 'groundWorld',
    supportedActions: ['Static', 'Pan'],
    drawCode: `const g = ctx.createLinearGradient(0, 0, 0, height); g.addColorStop(0, '#78350f'); ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);`,
  };
  const restyled = upgradeStarredAssetsToCutoutStyle({
    catalog: [legacyArtisan, legacyWorkshopBg],
    assetIds: [legacyArtisan.id, legacyWorkshopBg.id],
  });
  assert.equal(restyled.upgradedCount, 2, 'Both starred legacy assets must upgrade to Cutout 2.5D format');
  for (const upgradedAsset of restyled.catalog) {
    assert.ok(/@format:\s*cutout_25d/i.test(upgradedAsset.drawCode), 'Upgraded asset must declare cutout_25d format');
    assert.ok(upgradedAsset.legacyDrawCode, 'Original drawCode must be preserved under legacyDrawCode');
    const compiled = compileCustomDrawCode(upgradedAsset.drawCode);
    assert.equal(typeof compiled.fn, 'function', `Restyled asset "${upgradedAsset.name}" must compile cleanly`);
  }

  // Verify non-Western story renders cleanly in Cutout mode across Workshop/Market/Blueprint shots
  const wheelState = applyScenePatch(createInitialSceneState(), {
    storyTitle: "The First Wheel Wasn't for Wagons?",
    sceneTheme: 'workshop',
    visualStyle: 'edutainment_cutout',
    duration: 24,
    fps: 60,
    captionStyle: 'bold',
    captions: [{ start: 0, end: 12, text: 'Five thousand years ago Gronk spun clay on the very first potter wheel.' }],
    sceneShots: [
      { scene: 1, start: 0, end: 8, camera: 'wide_establishing', bgTheme: 'workshop', action: 'walk', captionText: 'Five thousand years ago Gronk spun clay on a wheel.' },
      { scene: 2, start: 8, end: 16, camera: 'blueprint_xray', bgTheme: 'workshop', blueprintSpec: { kind: 'wheel_axle', title: 'X-RAY: ROTATING AXLE & TORQUE' }, captionText: 'An axle reduces sliding friction into smooth rotation!' },
      { scene: 3, start: 16, end: 24, camera: 'victory_wide', bgTheme: 'market', action: 'celebrate', captionText: 'That pottery wheel changed civilization forever.' },
    ],
  });
  for (const sampleT of [2.0, 11.5, 20.0]) {
    const wCtx = createMockCtx();
    renderAt(wCtx, 1080, 1920, sampleT, wheelState, false, null, getAssetCatalog());
    assert.equal(wCtx.getSaveDepth(), 0, `Wheel Cutout renderAt(${sampleT}) must balance saveDepth === 0`);
  }

  // Verify Cutout defaults across initial state, external prompt builder, and screenplay parser
  const initSt = createInitialSceneState();
  assert.equal(initSt.duration, 45.0, 'Default Studio duration must be 45s Shorts pacing');
  assert.equal(initSt.fps, 30, 'Default Studio FPS must be 30');
  assert.equal(initSt.visualStyle, 'edutainment_cutout');
  assert.equal(initSt.captionStyle, 'bold');

  const extPrompt = buildExternalStoryScriptPrompt({});
  assert.ok(extPrompt.includes('STYLE: edutainment_cutout') && extPrompt.includes('blueprint_xray') && extPrompt.includes('FPS: 60'));

  const parsedCutout = parseDirectStoryJsonPrompt([
    'TITLE: The Wheel Twist',
    'SCENE 1 — HOOK (0-5s)',
    'VISUAL: Artisan potter spins clay.',
    'VOICE: Everyone thinks the wheel started on a cart.',
    'SCENE 2 — REVEAL (5-12s) [CAMERA: blueprint_xray]',
    'VISUAL: Rotating wheel_axle diagram on blueprint grid.',
    'VOICE: The axle converts heavy friction into smooth rotation.',
  ].join('\n'));
  assert.equal(parsedCutout?.visualStyle, 'edutainment_cutout');
  assert.equal(parsedCutout?.fps, 60);
  assert.equal(parsedCutout?.scenes[1]?.camera, 'blueprint_xray');
  assert.equal(parsedCutout?.scenes[1]?.blueprintSpec?.kind, 'wheel_axle');
}

{
  // 29. Lit 3D World Pipeline: computeShotCamera, Node-safe ThreeStageRenderer, & Per-Shot Locking / Config Hash
  const camHero = computeShotCamera({
    shotObj: { camera: 'hero_closeup', panTarget: 'hero' },
    prog: 0.5,
    W: 1080,
    H: 1920,
    groundY: 1280,
    scale: 2.0,
    helperScreenX: 380,
    focalTargetX: 720,
  });
  assert.ok(camHero.z >= 1.62 && camHero.px <= 450, 'computeShotCamera hero_closeup must zoom in and focus hero');

  const camWide = computeShotCamera({
    shotObj: { camera: 'wide_establishing' },
    prog: 0.5,
    W: 1080,
    H: 1920,
    groundY: 1280,
    scale: 2.0,
  });
  assert.ok(camWide.z < camHero.z, 'wide_establishing must be wider than hero_closeup');

  // Ensure renderThreeStageFrame safely returns null in Node.js without throwing
  const glRes = renderThreeStageFrame({ width: 1080, height: 1920, t: 1.0, sceneTheme: 'western', mood: 'sunset_isolation' });
  assert.equal(glRes, null, 'renderThreeStageFrame must return null safely in headless Node mode');

  // Verify Per-Shot Locking & Incremental Config Hashing
  const sampleShots = [
    { scene: 1, shotId: 'shot_1_a', locked: true, start: 0, end: 8, camera: 'wide_establishing', action: 'Walk', visualCue: 'Western street', captionText: 'Line 1' },
    { scene: 2, shotId: 'shot_2_a', locked: true, start: 8, end: 16, camera: 'hero_closeup', action: 'Aim', visualCue: 'Close up', captionText: 'Line 2' },
  ];
  const initialSynced = syncShotLocksAndHashes(sampleShots, { visualStyle: 'edutainment_cutout', sceneTheme: 'western', mood: 'sunset_isolation' });
  assert.equal(initialSynced[0].locked, true);
  assert.equal(initialSynced[1].locked, true);
  assert.ok(initialSynced[0].configHash && initialSynced[0].configHash.length === 8);

  // Editing only Scene 2 must preserve Scene 1's lock/hash and invalidate ONLY Scene 2
  const editedShots = [
    initialSynced[0],
    { ...initialSynced[1], camera: 'blueprint_xray' },
  ];
  const reSynced = syncShotLocksAndHashes(editedShots, { visualStyle: 'edutainment_cutout', sceneTheme: 'western', mood: 'sunset_isolation' });
  assert.equal(reSynced[0].locked, true, 'Unchanged locked Scene 1 must stay locked');
  assert.equal(reSynced[0].configHash, initialSynced[0].configHash, 'Unchanged locked Scene 1 hash must stay identical');
  assert.equal(reSynced[1].locked, false, 'Edited Scene 2 lock must invalidate when camera changes');
  assert.notEqual(reSynced[1].configHash, initialSynced[1].configHash, 'Edited Scene 2 hash must update cleanly');
}

{
  // 30. Storyboard Linter, Commercial-Safe CC0 SFX Cue Extraction & Spring/Whisper Motion Curves
  const lintInput = {
    orientation: '9:16',
    duration: 12,
    captionY: 1620, // invalid (> 1440 Shorts safe-zone bound)
    voiceCues: [
      { start: 0.1, end: 0.9, text: 'The sheriff took a loaded six-shooter to the biggest duel in Texas.' },
      { start: 1.0, end: 2.0, text: 'And he loaded five.' },
    ],
    sceneShots: [
      {
        scene: 1,
        start: 0,
        end: 7.5,
        camera: 'hero_closeup',
        action: 'Aim',
        visualCue: 'Sheriff draws revolver and shoots five bottles on fence',
        captionText: 'Sheriff draws revolver',
        actors: [{ instanceId: 'a1', assetId: '__hero__', role: 'hero', rotationDeg: 180 }],
      },
    ],
  };
  const { state: linted, report } = validateAndPatchStoryboard(lintInput);
  assert.ok(report.patchedCount >= 3, 'Linter must auto-patch short voiceCues, >3s face cadence, flipX, and captionY');
  assert.ok(linted.captionY < 1440, `captionY must stay inside 1080x1920 safe zone (<1440), got ${linted.captionY}`);
  assert.ok(linted.voiceCues[0].end - linted.voiceCues[0].start >= 3.5, 'Word-count linter must prevent clipped speech cues');
  assert.equal(linted.sceneShots[0].actors[0].flipX, true, '180-deg prop rotation must be converted to flipX');
  assert.equal(linted.sceneShots[0].actors[0].rotationDeg, 0, 'Upside-down 180-deg rotation must be cleared');
  assert.ok(Array.isArray(linted.sceneShots[0].facialKeyframes) && linted.sceneShots[0].facialKeyframes.length >= 2, 'Long shot must inject <=3s facial expression keyframes');

  assert.equal(normalizeSfxTag('revolver_shot'), 'gunshot');
  assert.equal(normalizeSfxTag('viral_pop'), 'pop');
  const sfxCues = extractStoryboardSfxCues(linted);
  assert.ok(sfxCues.some((c) => c.tag === 'gunshot'), 'SFX extractor must detect gunshot from shot visualCue');
  assert.ok(sfxCues.some((c) => c.tag === 'glass_shatter'), 'SFX extractor must detect glass_shatter from bottles');

  assert.ok(easeOutBack(0.7) > 1.0, 'easeOutBack must overshoot smoothly > 1.0 before settling');
  assert.ok(anticipationCurve(0.08) < 0, 'anticipationCurve must wind back cleanly during anticipation phase');
  assert.ok(hatSpringOffset(0.08).dy > 0 && Math.abs(hatSpringOffset(0.08).tiltRad) > 0, 'hatSpringOffset must animate hat bounce');
  assert.ok(expShakeDecay(0.01) > expShakeDecay(0.5), 'camera shake must decay exponentially');
  assert.ok(impactFlashIntensity(0.01) > 0.5 && impactFlashIntensity(0.2) === 0, '1-frame impact flash must trigger cleanly at 0..45ms');
  const wHit = findActiveWhisperWord([{ word: 'five', start: 1.2, end: 1.6 }], 1.4);
  assert.equal(wHit?.word, 'five');
  assert.ok((wHit?.jawOpen ?? 0) > 0.8);
}

{
  // 32. Multi-Angle Face Kit Puppet, Equipment Slot Binding, 5-Frame Snap/WhipPan, Everyday 3D Themes & Manhole Preset
  assert.ok(
    ['front', 'three_quarter', 'side', 'back'].every((v) => PUPPET_VIEW_ANGLES.includes(v)),
    'All 4 puppet viewing angles must be supported'
  );
  assert.ok(PUPPET_OUTFITS.includes('engineer_vest') && PUPPET_HATS.includes('hard_hat'));

  const slotResolved = resolveEquipmentPuppetSlot({
    name: 'Engineer Safety Vest & Hard Hat with Wrench',
    assetRole: 'equipment',
    subCategory: 'Gear',
    tags: ['engineer_vest', 'hard_hat', 'wrench'],
    drawCode: 'ctx.fillRect(0,0,10,10);',
  });
  assert.equal(slotResolved.outfit, 'engineer_vest');
  assert.equal(slotResolved.hat, 'hard_hat');
  assert.equal(slotResolved.equipment, 'wrench');

  assert.ok(snapExpo(5 / 60) >= 0.70 && snapExpo(5 / 60) <= 0.78, '5-frame snapExpo must hit ~72% in first 5 frames');
  assert.equal(snapExpo(0.16), 1.0, 'snapExpo must settle dead-still at 1.0 after move');
  assert.ok(Math.abs(headSnapBounce(0.02)) > 0 && headSnapBounce(0.25) === 0, 'headSnapBounce must fire on switch and settle to 0');
  assert.equal(whipPanStepAtTime(0).speedPxPerFrame, 49, '5-frame whip-pan starts at ~49 px/frame');
  assert.equal(whipPanStepAtTime(6 / 60).offsetPx, 0, '5-frame whip-pan locks cleanly after frame 5');

  const manholePatch = buildManholeRoundTrapPreset(getAssetCatalog());
  const manholeState = applyScenePatch(createInitialSceneState(), manholePatch);
  const manholeWords = manholeState.ttsText.trim().split(/\s+/).filter(Boolean).length;
  assert.ok(manholeState.duration >= 45 && manholeState.duration <= 65, 'Manhole preset must target 45-65s Shorts window');
  assert.ok(manholeWords >= 115 && manholeWords <= 160, `Manhole preset words (${manholeWords}) must fall in 115-160 target`);
  assert.equal(manholeState.sceneTheme, 'city_street');
  assert.equal(manholeState.endingQuote, '', 'Act 4 twist cuts smoothly without a dry ending comparison card');
  const seenAngles = new Set();
  for (const sh of manholeState.sceneShots) {
    for (const act of sh.actors || []) {
      if (act.puppetConfig?.viewAngle) seenAngles.add(act.puppetConfig.viewAngle);
    }
  }
  assert.equal(seenAngles.size, 4, 'Manhole preset must exercise all 4 viewAngles (front/three_quarter/side/back)');

  for (const sampleT of [1.0, 5.0, 11.0, 24.0, 31.0, 38.0, 50.0]) {
    const mCtx = createMockCtx();
    renderAt(mCtx, 1080, 1920, sampleT, manholeState, false, null, getAssetCatalog());
    assert.equal(mCtx.getSaveDepth(), 0, `Manhole renderAt(${sampleT}) must balance saveDepth === 0`);
  }

  for (const everydayTheme of ['city_street', 'elevator_lobby', 'airplane_cabin', 'office_courtroom']) {
    const tState = applyScenePatch(createInitialSceneState(), {
      storyTitle: `Everyday ${everydayTheme} Test`,
      sceneTheme: everydayTheme,
      visualStyle: 'edutainment_cutout',
      duration: 12,
      sceneShots: [
        { scene: 1, start: 0, end: 6, bgTheme: everydayTheme, camera: 'wide_establishing', action: 'Walk', captionText: 'Test everyday set' },
        { scene: 2, start: 6, end: 12, bgTheme: everydayTheme, camera: 'hero_closeup', action: 'Talk', captionText: 'Loop back' },
      ],
    });
    const tCtx = createMockCtx();
    renderAt(tCtx, 1080, 1920, 3.0, tState, false, null, getAssetCatalog());
    assert.equal(tCtx.getSaveDepth(), 0, `Everyday set "${everydayTheme}" must render cleanly`);
  }

  // Regex action extraction for forged characters using `/walk|run/.test(_act)` without manual tag headers
  const forgedActs = extractActionsFromDrawCode(`
    const _act = String(action || 'idle').toLowerCase();
    const _isWalk = /walk|run|march/.test(_act);
    const _isAttack = /attack|slash|sword|fight/.test(_act);
    const _isLaugh = /laugh|taunt|cheer/.test(_act);
  `);
  assert.ok(
    forgedActs.includes('Walk') && forgedActs.includes('Attack') && forgedActs.includes('Laugh'),
    `extractActionsFromDrawCode must detect regex .test(_act) actions (got ${forgedActs.join(', ')})`
  );

  // Verify Sandbox Multi-Angle Puppet Rig (`hideDummy: false`) renders cleanly in Node without ReferenceError
  for (const ang of ['front', 'three_quarter', 'side', 'back']) {
    const sbCtx = createMockCtx();
    const sbRes = renderSandboxDummy(sbCtx, 640, 480, 1.2, {
      hideDummy: false,
      viewAngle: ang,
      outfit: 'captain_coat',
      hat: 'crown',
      beard: 'full',
      skinId: 'default',
    });
    assert.equal(sbRes.runtimeError, '', `renderSandboxDummy(hideDummy:false, ${ang}) must have zero runtime errors`);
    assert.equal(sbCtx.getSaveDepth(), 0, `renderSandboxDummy(${ang}) must balance saveDepth === 0`);
  }

  // Verify injected math helpers (`lerp`, `clamp`), 4-angle propagation, surgical Auto-Fix, and prompt cleanup
  const angleSeen = [];
  const customLerpCode = `
// @format: cutout_vector
// @actions: Idle, Slash
const act = String(action || 'idle').toLowerCase();
const angle = String(viewAngle || state?.viewAngle || 'front').toLowerCase();
state.__capturedAngle = angle;
const armPos = lerp(0, 24 * scale, act === 'slash' ? 1 : 0.2);
const safeW = clamp(armPos, 0, 50);
ctx.save();
ctx.fillRect(-safeW * 0.5, -40 * scale, safeW + 4, 40 * scale);
ctx.restore();
`;
  const customCharAsset = {
    id: 'test_multiangle_lerp_char',
    name: 'Test MultiAngle Char',
    assetRole: 'character',
    drawCode: customLerpCode,
  };
  for (const ang of ['front', 'three_quarter', 'side', 'back']) {
    const cCtx = createMockCtx();
    const res = renderSandboxDummy(cCtx, 640, 480, 1.0, {
      hideDummy: true,
      action: 'slash',
      viewAngle: ang,
      previewAsset: customCharAsset,
    });
    assert.equal(res.runtimeError, '', `Custom Slash+lerp+viewAngle=${ang} must execute with zero runtime error`);
    assert.equal(cCtx.getSaveDepth(), 0);
    angleSeen.push(ang);
  }
  assert.deepEqual(angleSeen, ['front', 'three_quarter', 'side', 'back']);

  // Also test surgical autoFixDrawCodeError on `lerp is not defined` without mutating surrounding lines
  const brokenSlashCode = `// @format: cutout_vector\n// @actions: Idle, Slash\nconst markerKeepMe = 42;\nconst xArm = lerp(0, 10, 0.5);\nctx.fillRect(0, -10, xArm, 10);`;
  const fixedRes = autoFixDrawCodeError(brokenSlashCode, 'ReferenceError: lerp is not defined');
  assert.equal(fixedRes.fixed, true, 'autoFixDrawCodeError must surgically fix missing lerp');
  assert.equal(fixedRes.remainingError, '', 'Patched code must compile cleanly');
  assert.ok(fixedRes.code.includes('const markerKeepMe = 42;'), 'Surgical auto-fix must preserve surrounding code unchanged');
  assert.ok(fixedRes.code.includes('const lerp ='), 'Surgical auto-fix must inject missing lerp helper');

  // Verify Copy AI Prompt exposes 4 viewing angles, omits legacy hardcoded superhero actions & old sample code dumps
  const legacyCharSample = {
    id: 'legacy_25d_sample',
    name: 'Legacy Sample Guy',
    assetRole: 'character',
    drawCode: `// @format: cutout_25d\n// @actions: Idle, Walk, Run\nctx.fillStyle = '#1c1917';\n${'ctx.fillRect(0,0,10,10);\n'.repeat(25)}`,
  };
  const chatPrompt = buildAssetChatPrompt({
    role: 'character',
    assetName: 'Roman Engineer',
    catalog: [legacyCharSample],
    starredIds: ['legacy_25d_sample'],
  });
  assert.ok(chatPrompt.includes("'front'") && chatPrompt.includes("'three_quarter'") && chatPrompt.includes("'side'") && chatPrompt.includes("'back'"), 'Copy AI Prompt must instruct all 4 viewAngles cleanly');
  assert.ok(chatPrompt.includes('lerp(a, b, p)'), 'Copy AI Prompt must document injected lerp math helper');
  assert.ok(!chatPrompt.includes('Fly, Punch, Kick, Heat_Vision'), 'Copy AI Prompt must NOT include hardcoded superhero action template');
  assert.ok(!chatPrompt.includes('ctx.fillRect(0,0,10,10)'), 'Copy AI Prompt must NOT inject outdated cutout_25d/pre-angle sample code');
}

// 31. Unified Puppet Skeleton, 29-Action Library, Socket-Fit Equipment, Smart Dummy On, Character Composer & Story Auto-Dressing
{
  assert.ok(PUPPET_ACTION_LIBRARY.length === 29, `Expected all 29 canonical skeleton actions, got ${PUPPET_ACTION_LIBRARY.length}`);
  for (const actName of PUPPET_ACTION_LIBRARY) {
    for (const ang of PUPPET_VIEW_ANGLES) {
      const skel = evaluatePuppetSkeleton(actName, 0.85, ang, actName === 'Shoot' ? 0.8 : 0);
      assert.ok(Number.isFinite(skel.bones.pelvis.y) && Number.isFinite(skel.localSockets.primaryGrip.x), `Skeleton failed for ${actName} @ ${ang}`);
      assert.ok(skel.localSockets.headWorld && skel.localSockets.torsoWorld && skel.localSockets.hipWorld && skel.localSockets.groundWorld, 'All standardized sockets must exist');
      const dCtx = createMockCtx();
      const anchors = drawBeanPuppet(dCtx, { x: 200, groundY: 400, anchorGround: true, s: 1.0, action: actName, viewAngle: ang, t: 0.85 });
      assert.equal(dCtx.getSaveDepth(), 0, `drawBeanPuppet saveDepth must balance for ${actName} @ ${ang}`);
      assert.ok(anchors.hipWorld && anchors.torsoWorld && anchors.headWorld && anchors.primaryGrip && anchors.supportGrip && anchors.groundWorld, `drawBeanPuppet must return all 6 sockets for ${actName}`);
    }
  }

  // Smart Dummy On Preview with Custom Cowboy Hat (`headWorld`) & Dual-Anchor Revolver + Holster (`hipWorld` <-> `primaryGrip`)
  const cowboyHatAsset = {
    id: 'test_custom_cowboy_hat',
    name: 'Cutout Cowboy Hat',
    assetRole: 'equipment',
    anchor: 'headWorld',
    gripType: 'headwear',
    drawCode: `// @format: cutout_vector\n// @actions: Idle, Walk\nctx.fillStyle = '#92400e';\nctx.strokeStyle = '#1c1917';\nctx.lineWidth = 4 * scale;\nctx.beginPath();\nctx.ellipse(0, -34 * scale, (viewAngle === 'side' ? 54 : 68) * scale, 10 * scale, 0, 0, Math.PI * 2);\nctx.fill(); ctx.stroke();`,
  };
  let holsterDrawnCount = 0;
  let weaponDrawnState = [];
  const revolverHolsterAsset = {
    id: 'test_custom_revolver_holster',
    name: 'Revolver + Holster',
    assetRole: 'equipment',
    anchor: 'hipWorld',
    secondaryAnchor: 'primaryGrip',
    gripType: 'single_hand',
    tags: ['revolver', 'holster', 'western'],
    drawCode: `// @format: cutout_vector\n// @actions: Idle, Walk, Aim, Shoot\nctx.save();\nctx.fillStyle = '#78350f';\nctx.fillRect((anchors.hipLocal?.x || 0) - 8, (anchors.hipLocal?.y || 0) - 6, 16, 22);\nconst drawn = Boolean(state.isWeaponDrawn || /aim|shoot/.test(String(action || '')));
ctx.fillStyle = drawn ? '#facc15' : '#475569';
ctx.fillRect((drawn ? (anchors.gripLocal?.x || 0) : (anchors.hipLocal?.x || 0)), (drawn ? (anchors.gripLocal?.y || 0) : (anchors.hipLocal?.y || 0)) - 3, 22, 6);
ctx.restore();`,
  };

  for (const act of ['idle', 'shoot']) {
    for (const ang of ['front', 'side']) {
      const sCtx = createMockCtx();
      const res = renderSandboxDummy(sCtx, 640, 480, 0.5, {
        hideDummy: false,
        action: act,
        viewAngle: ang,
        recoilPulse: act === 'shoot' ? 0.9 : 0,
        previewAsset: revolverHolsterAsset,
      });
      assert.equal(res.runtimeError, '', `Revolver+Holster Dummy On failed (${act}/${ang}): ${res.runtimeError}`);
      assert.equal(sCtx.getSaveDepth(), 0);
      holsterDrawnCount++;
      weaponDrawnState.push(`${act}:${ang}`);

      const hCtx = createMockCtx();
      const hRes = renderSandboxDummy(hCtx, 640, 480, 0.5, {
        hideDummy: false,
        action: act,
        viewAngle: ang,
        previewAsset: cowboyHatAsset,
      });
      assert.equal(hRes.runtimeError, '', `Cowboy Hat Dummy On failed (${act}/${ang}): ${hRes.runtimeError}`);
      assert.equal(hCtx.getSaveDepth(), 0);
    }
  }
  assert.equal(holsterDrawnCount, 4);
  assert.deepEqual(weaponDrawnState, ['idle:front', 'idle:side', 'shoot:front', 'shoot:side']);

  // Composed Character Puppet ("Save as New Character" binding Hat + Outfit + Hip Revolver Holster) renders cleanly in Stage & Sandbox
  const composedChar = {
    id: 'composed_cowboy_hero',
    name: 'Composed Western Sheriff',
    isCustom: true,
    assetRole: 'character',
    category: 'Characters',
    subCategory: 'Composed',
    anchor: 'groundWorld',
    gripType: 'companion',
    supportedActions: PUPPET_ACTION_LIBRARY,
    drawCode: `// @format: cutout_vector\n// @actions: ${PUPPET_ACTION_LIBRARY.join(', ')}\n// Composed Modular Character`,
    puppetConfig: {
      role: 'custom',
      outfit: 'cowboy_vest',
      hat: 'none',
      hair: 'short',
      beard: 'sheriff_stash',
      eyeStyle: 'squint',
      browStyle: 'furrowed',
      customHeadAssetId: cowboyHatAsset.id,
      customHipAssetId: revolverHolsterAsset.id,
      viewAngle: 'three_quarter',
    },
  };
  const extendedCatalog = [...getAssetCatalog(), cowboyHatAsset, revolverHolsterAsset, composedChar];
  const compSandboxCtx = createMockCtx();
  const compSb = renderSandboxDummy(compSandboxCtx, 640, 480, 1.0, {
    hideDummy: true,
    action: 'point',
    viewAngle: 'three_quarter',
    catalog: extendedCatalog,
    previewAsset: composedChar,
  });
  assert.equal(compSb.runtimeError, '', 'Composed Character asset must preview cleanly in Sandbox');
  assert.equal(compSandboxCtx.getSaveDepth(), 0);

  const compStageState = applyScenePatch(createInitialSceneState(), {
    storyTitle: 'Western Duel Test',
    visualStyle: 'edutainment_cutout',
    enabledAssetIds: [composedChar.id],
    duration: 12,
    sceneShots: [
      {
        scene: 1,
        start: 0,
        end: 12,
        bgTheme: 'western',
        camera: 'wide_establishing',
        action: 'Point',
        captionText: 'Sheriff points toward the saloon.',
        actors: [{ id: 'hero_1', assetId: composedChar.id, role: 'character', action: 'Point', viewAngle: 'three_quarter' }],
      },
    ],
  });
  const stageCtx = createMockCtx();
  renderAt(stageCtx, 1080, 1920, 4.0, compStageState, false, null, extendedCatalog);
  assert.equal(stageCtx.getSaveDepth(), 0, 'Stage renderAt must render composed character cleanly');

  // Verify Prompt Updates Across All 4 Section Tabs + Auto-Dressing Integration
  const charP = buildAssetChatPrompt({ role: 'character', assetName: 'Sheriff' });
  const equipP = buildAssetChatPrompt({ role: 'equipment', assetName: 'Revolver + Holster', anchor: 'hipWorld' });
  const bgP = buildAssetChatPrompt({ role: 'background', assetName: 'Saloon Street' });
  const ovP = buildAssetChatPrompt({ role: 'overlay', assetName: 'Stress Gauge Callout' });
  assert.ok(charP.includes('hipWorld') && charP.includes('headWorld') && charP.includes('Point'), 'Character prompt must list standardized sockets & gestures');
  assert.ok(equipP.includes('hipWorld') && equipP.includes('primaryGrip') && equipP.includes('anchors.hipLocal') && equipP.includes('flipX'), 'Equipment prompt must instruct socket fitting + dual-anchor holster + flipX');
  assert.ok(bgP.includes('Three.js 3D') && bgP.includes('#1d4ed8'), 'Background prompt must explain Lit 3D & Blueprint compatibility');
  assert.ok(ovP.includes('Thought Bubbles') && ovP.includes('y < 1440'), 'Overlay prompt must cover infographic callouts & safe bounds');

  const equipOnlyCatalog = [...getAssetCatalog(), cowboyHatAsset, revolverHolsterAsset];
  const dressedBase = autoDressPuppetForSceneText('The sheriff checks his cowboy hat and revolver holster outside the saloon.', equipOnlyCatalog);
  assert.equal(dressedBase.outfit, 'sheriff_coat', 'Story auto-dressing must infer sheriff_coat outfit');
  assert.equal(dressedBase.hat, 'cowboy', 'Story auto-dressing must pick cowboy hat');
  assert.equal(dressedBase.customHeadAssetId, cowboyHatAsset.id, 'Story auto-dressing must equip saved custom Cowboy Hat from Library');
  assert.equal(dressedBase.customHipAssetId, revolverHolsterAsset.id, 'Story auto-dressing must equip saved custom Revolver + Holster from Library');

  const dressedComposed = autoDressPuppetForSceneText('The sheriff enters the saloon.', extendedCatalog);
  assert.equal(dressedComposed.outfit, 'cowboy_vest', 'Story auto-dressing must auto-pick matching saved Composed Character outfit');
  assert.equal(dressedComposed.customHeadAssetId, cowboyHatAsset.id, 'Composed character custom hat socket preserved');
  assert.equal(dressedComposed.customHipAssetId, revolverHolsterAsset.id, 'Composed character custom hip holster socket preserved');

  // Verify zero paper-sticker squashing on non-yaw equipment (Front view) + Ricks toothy 'grin' mouth across 4 angles
  const lanternAsset = {
    id: 'test_lantern_prop',
    name: 'Frontier Lantern',
    assetRole: 'equipment',
    anchor: 'handWorld',
    drawCode: `ctx.fillStyle = '#f59e0b'; ctx.fillRect(-10, -14, 20, 28);`,
  };
  const lCtx = createMockCtx();
  const lScaleCalls = [];
  const origScale = lCtx.scale.bind(lCtx);
  lCtx.scale = (sx, sy) => {
    lScaleCalls.push([sx, sy]);
    return origScale(sx, sy);
  };
  renderCustomAssetAtAnchor(lCtx, lanternAsset, { handWorld: { x: 200, y: 200 } }, { scale: 1.5, viewAngle: 'front', action: 'idle' });
  assert.ok(
    lScaleCalls.some(([sx, sy]) => Math.abs(sx) === Math.abs(sy) && Math.abs(sx) >= 1.49),
    `Equipment must render un-squashed horizontally on front view (scales: ${JSON.stringify(lScaleCalls)})`
  );
  for (const ang of PUPPET_VIEW_ANGLES) {
    const gCtx = createMockCtx();
    drawBeanPuppet(gCtx, { x: 300, groundY: 500, s: 1.0, action: 'idle', mouthStyle: 'grin', viewAngle: ang });
    assert.equal(gCtx.getSaveDepth(), 0, `drawBeanPuppet grin mouth failed saveDepth at viewAngle=${ang}`);
  }

  // Verify dynamic story-aware Edit & Forge chips (zero hardcoded 16:9 Wide or baked demos)
  const emptyEdit = buildDynamicEditChips(createInitialSceneState());
  assert.ok(!emptyEdit.some((c) => /16:9/i.test(c.label)), 'Shorts Edit chips must never suggest 16:9 Wide');
  const cowboyEdit = buildDynamicEditChips({ storyTitle: 'The Last Gunslinger', ttsText: 'A sheriff faces outlaws in a dusty frontier saloon.', sceneShots: [{ title: 'Saloon Standoff' }], duration: 45, cameraZoom: 1 });
  assert.ok(cowboyEdit.some((c) => /Saloon/i.test(c.label)), 'Edit chips must adapt to active Cowboy story');
  const warshipForge = buildDynamicForgeChips({ storyTitle: 'Why Warships Were Painted Like Zebras', ttsText: 'Navy sailors spotted torpedo ships across the ocean.', sceneShots: [{ title: 'Ocean Patrol' }] }, 'equipment');
  assert.ok(warshipForge.some((c) => /Naval|Officer/i.test(c.label)), 'Forge chips must adapt to active Warship story');
  const emptyForge = buildDynamicForgeChips(createInitialSceneState(), 'equipment');
  assert.ok(!emptyForge.some((c) => /Potter|Six-Shooter|Slatted Barrel/i.test(c.label)), 'Empty Forge must not hardcode stale demo assets');

  // Verify reference-grade Cutout helpers + storyStageCode helper injection
  const refCtx = createMockCtx();
  drawRealisticCloud(refCtx, 300, 320, 1.0, 1.2, 0.5);
  drawWaterTower(refCtx, 360, 920, 0.85);
  drawDetailedBottle(refCtx, 420, 1140, '#15803d', '#fef3c7', -1);
  drawDetailedBottle(refCtx, 540, 1140, '#b45309', '#fef3c7', 0.45);
  drawBulletTracer(refCtx, 280, 1120, 540, 1080, 0.5);
  drawComicBurst(refCtx, 420, 1240, 'BANG!', 1.0, 0.8);
  assert.equal(refCtx.getSaveDepth(), 0, 'Reference-grade Cutout helpers must balance saveDepth');

  const dioramaState = applyScenePatch(createInitialSceneState(), {
    storyTitle: 'Diorama Helper Test',
    duration: 12,
    orientation: '9:16',
    storyStageCode: `
      drawTownBackdrop(0, true);
      drawWaterTower(320, 900, 0.85);
      drawBeanPuppet(ctx, { x: 520, y: 1180, s: 2.4, role: 'sheriff', mouthStyle: 'grin', t });
      drawDetailedBottle(ctx, 760, 1140, '#15803d', '#fef3c7', clamp(t / 4, -1, 0.8));
      drawBulletTracer(ctx, 560, 1120, 760, 1080, 0.5);
      drawComicBurst(ctx, 760, 1020, 'BANG!', 0.9, easeOut(0.7));
    `,
  });
  const dCtx = createMockCtx();
  renderAt(dCtx, 1080, 1920, 1.2, dioramaState, false, null, getAssetCatalog());
  assert.equal(dCtx.getSaveDepth(), 0, 'storyStageCode must execute Studio Cutout helpers cleanly');

  // Verify all 6 Ricks Cutout reference-code starter assets render cleanly in Sandbox
  const ricksIds = [
    'ricks_cutout_sheriff',
    'ricks_cutout_outlaw',
    'ricks_cutout_revolver',
    'ricks_cutout_bottle',
    'ricks_cutout_frontier_town',
    'ricks_cutout_bang_fx',
  ];
  const fullCatalog = getAssetCatalog();
  for (const rId of ricksIds) {
    const rAsset = fullCatalog.find((a) => a.id === rId);
    assert.ok(rAsset, `Missing Ricks Cutout starter asset: ${rId}`);
    const rCtx = createMockCtx();
    const rRes = renderSandboxDummy(rCtx, 640, 480, 0.8, {
      hideDummy: true,
      action: rAsset.supportedActions?.[0]?.toLowerCase() || 'idle',
      catalog: fullCatalog,
      previewAsset: rAsset,
    });
    assert.equal(rRes.runtimeError, '', `Ricks Cutout asset ${rId} failed in Sandbox: ${rRes.runtimeError}`);
    assert.equal(rCtx.getSaveDepth(), 0, `Ricks Cutout asset ${rId} saveDepth mismatch`);
  }

  // Verify Ricks Clips upgrades: 1-3 word uppercase kinetic captions, Move-Hold camera, micro-SFX on annotations/reveals, & new 3D biomes
  const capCtx = createMockCtx();
  const ricksState = applyScenePatch(createInitialSceneState(), {
    storyTitle: 'Why Warships Were Painted Like Zebras',
    duration: 12,
    orientation: '9:16',
    captionEnabled: true,
    captionStyle: 'bold',
    visualStyle: 'edutainment_cutout',
    voiceCues: [{ start: 0, end: 4, text: 'Navies painted giant warships like zebras until submarines panicked.' }],
    sceneShots: [
      {
        scene: 1,
        start: 0,
        end: 6,
        bgTheme: 'ocean_ship',
        camera: 'wide_establishing',
        captionText: 'Navies painted warships until submarines panicked.',
        inWorldAnnotations: [{ kind: 'badge', text: '!' }],
        actors: [{ id: 'hero_1', role: 'character', action: 'Point' }],
      },
      {
        scene: 2,
        start: 6,
        end: 12,
        bgTheme: 'military_camp',
        camera: 'blueprint_xray',
        captionText: 'The optical trick broke rangefinders.',
      },
    ],
  });
  renderAt(capCtx, 1080, 1920, 1.5, ricksState, false, null, fullCatalog);
  assert.equal(capCtx.getSaveDepth(), 0, 'Ricks Clips kinetic captions & new biomes must render cleanly');
  const sfxList = extractStoryboardSfxCues(ricksState);
  assert.ok(sfxList.some((c) => c.tag === 'pop') && sfxList.some((c) => c.tag === 'viral_ding'), 'Micro-SFX must trigger on annotations and reveals');
  const camEarly = computeShotCamera({ shotObj: ricksState.sceneShots[0], prog: 0.4 });
  const camHold = computeShotCamera({ shotObj: ricksState.sceneShots[0], prog: 0.85 });
  const camHoldEnd = computeShotCamera({ shotObj: ricksState.sceneShots[0], prog: 0.99 });
  assert.equal(camHold.z, camHoldEnd.z, 'Move-Hold camera must hold zoom steady on punchline settle');
  assert.notEqual(camEarly.z, camHold.z, 'Move-Hold camera must animate smoothly before punchline hold');

  // Phase 1 tests: NARRATION_WPS = 3.5 budgeting & warnings[] lint
  assert.equal(NARRATION_WPS, 3.5);
  assert.equal(estimateMinVoiceDurationSec('one two three four five six seven'), Number((7 / 3.5 + 0.25).toFixed(3)));
  assert.equal(estimateMinVoiceDurationSec('hi'), 0.8);
  const lintBad = validateAndPatchStoryboard({
    duration: 20,
    voiceCues: [
      { start: 0, end: 5, text: 'Hey guys welcome back today we will look at one two three four five six seven eight nine ten eleven' },
      { start: 5.2, end: 10, text: 'Completely unrelated ending without shared words.' },
    ],
    sceneShots: [{ scene: 1, start: 0, end: 20, captionText: 'Test' }],
  });
  assert.ok(lintBad.report.warnings.some((w) => /14 words|greeting/i.test(w)), 'Lint must warn on >14 word hook or greeting');
  assert.ok(lintBad.report.warnings.some((w) => /Luckily/i.test(w)), 'Lint must warn when Luckily/Unluckily pair is missing');
  assert.ok(lintBad.report.warnings.some((w) => /content word/i.test(w)), 'Lint must warn when last line shares no content word with hook');
  assert.ok(lintBad.report.warnings.some((w) => /wps/i.test(w)), 'Lint must warn when measured wps is outside 3.0-4.0');

  // Phase 2 tests: resolveShotDofParams & SceneShot.dof configHash invalidation
  const wideDof = resolveShotDofParams('wide_establishing', null, 11.4, 1920);
  const closeDof = resolveShotDofParams('hero_closeup', null, 4.8, 1920);
  const closeHalfDof = resolveShotDofParams('hero_closeup', 14, 4.8, 960);
  assert.equal(wideDof.dofPx, 0, 'Wide shots must default to 0 DOF');
  assert.equal(wideDof.maxblur, 0);
  assert.ok(closeDof.dofPx >= 10 && closeDof.dofPx <= 16, 'Closeup DOF must default to 10-16px equivalent');
  assert.equal(closeDof.focusDist, 4.8);
  assert.ok(closeHalfDof.maxblur > 0, 'Explicit DOF must scale cleanly');
  const hDof0 = computeShotConfigHash({ scene: 1, start: 0, end: 3, camera: 'hero_closeup', dof: 0 });
  const hDof12 = computeShotConfigHash({ scene: 1, start: 0, end: 3, camera: 'hero_closeup', dof: 12 });
  assert.notEqual(hDof0, hDof12, 'computeShotConfigHash must invalidate when shot.dof changes');

  // Phase 3 tests: deterministic blinks (0.5-2.3s interval, 0.13s duration) & camera creep (monotonic, capped, fps-independent)
  const bA = computeDeterministicBlink('hero_1', 0);
  const bB = computeDeterministicBlink('opponent_2', 0);
  assert.ok(bA.interval >= 0.5 && bA.interval <= 2.3, 'Blink interval must be 0.5-2.3s');
  assert.ok(bB.interval >= 0.5 && bB.interval <= 2.3, 'Blink interval must be 0.5-2.3s');
  assert.notEqual(bA.interval, bB.interval, 'Different actor IDs should hash-seed distinct blink intervals');
  let blinkTicks = 0;
  for (let ms = 0; ms < Math.round(bA.interval * 1000); ms += 10) {
    if (computeDeterministicBlink('hero_1', ms / 1000).isBlinking) blinkTicks++;
  }
  assert.ok(blinkTicks >= 11 && blinkTicks <= 15, `Blink duration must be ~0.13s (got ${blinkTicks * 10}ms)`);

  const c0 = computeCameraCreepZoom(0, false, 0);
  const c1 = computeCameraCreepZoom(1.0, false, 0);
  const c2 = computeCameraCreepZoom(2.0, false, 0);
  const cCap = computeCameraCreepZoom(10.0, true, 0.4);
  assert.equal(c0, 1.0);
  assert.ok(c1 > c0 && c2 > c1, 'Camera creep must be monotonic');
  assert.equal(Number(c1.toFixed(4)), 1.06, 'Hold creep must be 6%/s');
  assert.equal(Number(cCap.toFixed(4)), 1.2, 'Camera creep must cap at +20% (1.20x)');
  // FPS independence: 30fps frame 30 (t=1.0s) == 60fps frame 60 (t=1.0s)
  const cam30 = computeShotCamera({ shotObj: { scene: 1, start: 0, end: 4, camera: 'hero_closeup' }, localShotTime: 30 / 30 });
  const cam60 = computeShotCamera({ shotObj: { scene: 1, start: 0, end: 4, camera: 'hero_closeup' }, localShotTime: 60 / 60 });
  assert.equal(cam30.z, cam60.z, 'Camera creep must be FPS-independent');

  // Phase 4 tests: default 30fps, frozen/black/white frame QA, audio dBFS QA, and creep configHash
  assert.equal(createInitialSceneState().fps, 30, 'Default sceneState.fps must be 30');
  const hHoldA = computeShotConfigHash({ scene: 1, start: 0, end: 3, camera: 'hero_closeup', holdStill: false });
  const hHoldB = computeShotConfigHash({ scene: 1, start: 0, end: 3, camera: 'hero_closeup', holdStill: true });
  assert.notEqual(hHoldA, hHoldB, 'computeShotConfigHash must include camera creep / holdStill params');

  const mkLuma = (v) => new Float32Array(32 * 56).fill(v);
  const qaSeq = [
    { t: 0.0, luma: mkLuma(0.01) }, // black
    { t: 0.03, luma: mkLuma(0.99) }, // white
    ...Array.from({ length: 13 }, (_, idx) => ({ t: Number((0.1 + idx / 30).toFixed(2)), luma: mkLuma(0.42) })), // 13 frozen frames @ 30fps
  ];
  const qaRes30 = analyzeExportFrameLumaSeq(qaSeq, 30);
  assert.deepEqual(qaRes30.blackTimestamps, [0]);
  assert.deepEqual(qaRes30.whiteTimestamps, [0.03]);
  assert.equal(qaRes30.frozenRanges.length, 1, '13 identical frames @ 30fps must flag frozen run');
  const qaRes60 = analyzeExportFrameLumaSeq(qaSeq, 60);
  assert.equal(qaRes60.frozenRanges.length, 0, '13 identical frames @ 60fps (< 24 threshold) must not flag frozen run');

  const hotBuf = { numberOfChannels: 1, getChannelData: () => new Float32Array([0.95, -0.95, 0.5, -0.5]) };
  const safeBuf = { numberOfChannels: 1, getChannelData: () => new Float32Array([0.5, -0.5, 0.25, -0.25]) };
  const hotLvl = analyzeMixedAudioLevels(hotBuf);
  const safeLvl = analyzeMixedAudioLevels(safeBuf);
  assert.ok(hotLvl.peakClipping && hotLvl.peakDbfs > -1, 'Hot audio peak > -1 dBFS must flag clipping');
  assert.ok(!safeLvl.peakClipping && safeLvl.rmsDbfs < safeLvl.peakDbfs, 'Safe audio must pass without clipping');
}

// Phase 0 Diagnostics: state.__renderDiag records exact 2D fallback reasons
{
  const diagStateA = createInitialSceneState({
    use3DStage: true,
    visualStyle: 'edutainment_cutout',
    biome: 'western',
    duration: 4,
    sceneShots: [
      { scene: 1, start: 0, end: 2, camera: 'wide', action: 'Idle' },
      { scene: 2, start: 2, end: 4, camera: 'wide', action: 'Walk' },
    ],
  });
  renderAt(createMockCtx(), 540, 960, 1.0, diagStateA, false, null, []);
  assert.equal(diagStateA.__renderDiag?.mode, '2D');
  assert.ok(diagStateA.__renderDiag?.reason, 'Node fallback must record a non-empty reason');

  const diagStateB = createInitialSceneState({
    use3DStage: false,
    visualStyle: 'edutainment_cutout',
    biome: 'western',
    duration: 4,
    sceneShots: [
      { scene: 1, start: 0, end: 2, camera: 'wide', action: 'Idle' },
      { scene: 2, start: 2, end: 4, camera: 'wide', action: 'Walk' },
    ],
  });
  diagStateB.use3DStage = false;
  renderAt(createMockCtx(), 540, 960, 1.0, diagStateB, false, null, []);
  assert.deepEqual(diagStateB.__renderDiag, { mode: '2D', reason: 'use3DStage false', preset: '', modelCount: 0 });
}

// Phase 1 Closed-Vocabulary Asset Selection: 1831 Broughton Bridge collapse
{
  const bridgeCatalog = [
    {
      id: 'prop_suspension_bridge',
      name: 'Broughton Suspension Bridge',
      assetRole: 'background',
      genre: 'historical',
      tags: ['bridge', 'suspension', 'river', '1831', 'span'],
      description: 'Iron chain suspension bridge over a river',
      supportedActions: ['Idle'],
    },
    {
      id: 'char_marching_soldiers',
      name: 'Marching Regiment Soldiers',
      assetRole: 'character',
      genre: 'historical',
      tags: ['soldier', 'marching', 'infantry', 'troop', 'cadence'],
      description: 'Soldiers marching in step across a bridge',
      supportedActions: ['Idle', 'Walk', 'March'],
    },
    {
      id: 'char_superman_unrelated',
      name: 'Neon Superhero',
      assetRole: 'character',
      genre: 'superhero',
      tags: ['superhero', 'cape', 'fly', 'laser'],
      description: 'Flying superhero in neon suit',
      supportedActions: ['Idle', 'Fly'],
    },
    {
      id: 'prop_space_drone',
      name: 'Cyber Space Drone',
      assetRole: 'equipment',
      genre: 'scifi',
      tags: ['drone', 'laser', 'hover', 'sci-fi'],
      description: 'Sci-fi hovering drone',
      supportedActions: ['Idle'],
    },
  ];
  const reqs = [
    { canonicalKey: 'bg_bridge', assetRole: 'background', label: 'Suspension Bridge', promptHint: '1831 Broughton Bridge over river' },
    { canonicalKey: 'char_soldiers', assetRole: 'character', label: 'Marching Soldiers', promptHint: 'soldiers marching in cadence' },
    { canonicalKey: 'eq_unrelated', assetRole: 'equipment', label: 'Acoustic Resonance Gauge', promptHint: 'vibration meter' },
  ];

  let sawCompactLines = false;
  const sel = await selectAssetsForStory({
    requirements: reqs,
    catalog: bridgeCatalog,
    starredIds: ['char_marching_soldiers'],
    storyContext: '1831 Broughton Bridge collapse as soldiers marched in step over the river',
    llmFn: async ({ catalogLines }) => {
      sawCompactLines = catalogLines.some((l) => l.startsWith('char_marching_soldiers|character|Marching Regiment Soldiers|'));
      return {
        bg_bridge: { assetId: 'prop_suspension_bridge', confidence: 0.94 },
        char_soldiers: { assetId: 'char_marching_soldiers', confidence: 0.91 },
        eq_unrelated: { assetId: 'prop_space_drone', confidence: 0.45 }, // < 0.6 must become null
      };
    },
  });
  assert.ok(sawCompactLines, 'selectAssetsForStory must pass compact id|role|name|tags lines to LLM');
  assert.equal(sel.bg_bridge.assetId, 'prop_suspension_bridge');
  assert.equal(sel.char_soldiers.assetId, 'char_marching_soldiers');
  assert.equal(sel.eq_unrelated.assetId, null, 'Confidence < 0.6 must be rejected as null');

  // Offline fallback (no llmFn) must also pick bridge/soldier and never pick unrelated scifi/superhero assets
  const offlineSel = await selectAssetsForStory({
    requirements: reqs,
    catalog: bridgeCatalog,
    starredIds: ['char_marching_soldiers'],
    storyContext: '1831 Broughton Bridge collapse as soldiers marched in step over the river',
  });
  assert.equal(offlineSel.bg_bridge.assetId, 'prop_suspension_bridge');
  assert.equal(offlineSel.char_soldiers.assetId, 'char_marching_soldiers');
  assert.equal(offlineSel.eq_unrelated.assetId, null, 'Irrelevant asset must never be chosen');

  // End-to-end planProductionFromScript with Broughton Bridge story & mock llmFn
  const bridgeScript = {
    title: '1831 Broughton Bridge Collapse',
    biome: 'city',
    duration: 24,
    scenes: [
      { scene: 1, start: 0, end: 8, camera: 'wide', visualCue: 'Marching soldiers step onto the suspension bridge over the river', narration: 'In 1831, soldiers marched onto the Broughton Bridge.' },
      { scene: 2, start: 8, end: 16, camera: 'medium', visualCue: 'The soldiers keep marching in unison as the bridge sways', narration: 'Their synchronized steps matched the bridge frequency.' },
      { scene: 3, start: 16, end: 24, camera: 'wide', visualCue: 'The suspension bridge collapses into the river', narration: 'Minutes later the bridge snapped, creating the break-step rule.' },
    ],
  };
  const bridgeManifest = await planProductionFromScript(bridgeScript, {
    duration: 24,
    assetCatalog: bridgeCatalog,
    executeGeneration: false,
    llmFn: async () => ({
      char_soldiers: { assetId: 'char_marching_soldiers', confidence: 0.92 },
      bg_bridge: { assetId: 'prop_suspension_bridge', confidence: 0.90 },
    }),
  });
  const pickedIds = Object.values(bridgeManifest.resourcePlan?.assignments || {})
    .map((a) => a?.assetId)
    .filter(Boolean);
  assert.ok(!pickedIds.includes('char_superman_unrelated'), 'Irrelevant superhero asset must never be chosen');
  assert.ok(!pickedIds.includes('prop_space_drone'), 'Irrelevant scifi drone must never be chosen');
}

// Phase 2 Data-Driven 3D Sets: _manifest.json, setBuilder, sight-line culler, and setSpec validation
{
  const fs = await import('node:fs');
  const path = await import('node:path');
  const manifestPath = path.resolve(process.cwd(), 'public/models/_manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.ok(Array.isArray(manifest) && manifest.length >= 80, `Expected >= 80 CC0 GLB models, got ${manifest?.length}`);
  assert.ok(
    manifest.every((m) => m.licence === 'CC0-1.0' && m.id && m.file && m.category && m.genre && Array.isArray(m.footprintM) && typeof m.heightM === 'number'),
    'Every model manifest entry must record CC0-1.0 licence, category, genre, footprintM, heightM'
  );
  assert.ok(
    manifest.filter((m) => m.file.includes('/models/car/')).every((m) => m.category === 'vehicle' && m.tags.includes('vehicle')),
    'Car Kit parts must be tagged vehicle'
  );
  setModelManifest(manifest);

  const presetsPath = path.resolve(process.cwd(), 'public/models/setPresets.json');
  const presets = JSON.parse(fs.readFileSync(presetsPath, 'utf8'));
  const requiredPresetIds = ['town_day', 'town_golden', 'home_interior', 'office', 'school_hall', 'countryside_river_bridge', 'castle_courtyard', 'workshop_lab'];
  const manifestIds = new Set(manifest.map((m) => m.id));
  for (const pid of requiredPresetIds) {
    assert.ok(presets[pid], `Missing required setPreset "${pid}"`);
    for (const pl of [...(presets[pid].structures || []), ...(presets[pid].props || [])]) {
      assert.ok(manifestIds.has(pl.kit), `setPresets.json["${pid}"] kit "${pl.kit}" must exist in _manifest.json`);
    }
  }
  for (const biome of ['western', 'city', 'castle', 'forest']) {
    const spec = getBiomeSetSpec(biome, 'day');
    for (const pl of [...spec.structures, ...spec.props]) {
      assert.ok(manifestIds.has(pl.kit), `Biome preset "${biome}" kit "${pl.kit}" must exist in _manifest.json`);
    }
  }

  const built = buildSet(getBiomeSetSpec('castle', 'golden'), { manifest });
  assert.ok(built.group instanceof THREE.Group && built.group.children.length >= 4, 'buildSet must return populated THREE.Group');

  // Sight-line culler test: prop at [0, 1.6, 5] is on ray from [0,2,10] -> [0,1.4,0]; prop at [6, 0, -2] is clear
  const cullGroup = new THREE.Group();
  const blockingProp = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  blockingProp.position.set(0, 1.6, 5);
  const sideProp = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  sideProp.position.set(6, 0, -2);
  cullGroup.add(blockingProp, sideProp);
  const culledCount = cullSightLineObstructions(cullGroup, [0, 2, 10], [0, 1.4, 0], 2.0);
  assert.equal(culledCount, 1, 'Sight-line culler must hide prop within 2m of camera ray');
  assert.equal(blockingProp.visible, false);
  assert.equal(sideProp.visible, true);

  // Unknown setSpec kit ID -> nearest by tag + warning
  const lintSpec = validateAndPatchStoryboard(
    {
      duration: 4,
      sceneShots: [
        {
          scene: 1,
          start: 0,
          end: 4,
          camera: 'wide_establishing',
          action: 'Idle',
          setSpec: {
            ground: '#78716c',
            skyPreset: 'day',
            fogColor: 'horizon',
            structures: [{ kit: 'unknown_bridge_crossing_xyz', pos: [0, 0, -4], rotY: 0, scale: 1 }],
            props: [],
          },
        },
      ],
    },
    { modelManifest: manifest, strictWordPacing: false }
  );
  const repairedKit = lintSpec.state.sceneShots[0].setSpec.structures[0].kit;
  assert.ok(manifestIds.has(repairedKit), 'Repaired kit ID must exist in _manifest.json');
  assert.ok(repairedKit.includes('bridge'), `Nearest kit for bridge query should be a bridge piece, got ${repairedKit}`);
  assert.ok(
    lintSpec.report.warnings.some((w) => w.includes('unknown_bridge_crossing_xyz')),
    'validateAndPatchStoryboard must emit warning for unknown setSpec kit ID'
  );
}

// Phase 3 Cutout Prop Generation & Closed Puppet Config (No LLM Draw Code)
{
  const fs = await import('node:fs');
  const path = await import('node:path');
  const manifest = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'public/models/_manifest.json'), 'utf8'));

  let capturedReq = null;
  const forgedCutout = await forgeCutoutAsset('Victorian Brass Compass', {
    openAiApiKey: 'test-key-123',
    catalog: [{ id: 'starred_ref', imageDataUrl: 'data:image/png;base64,REFDATA' }],
    starredIds: ['starred_ref'],
    fetchFn: async (url, init) => {
      capturedReq = { url, body: JSON.parse(init.body) };
      return {
        ok: true,
        json: async () => ({ imageDataUrl: 'data:image/png;base64,CUTOUTPNG' }),
      };
    },
  });
  assert.ok(forgedCutout && forgedCutout.assetType === 'imageCutout');
  assert.equal(forgedCutout.imageDataUrl, 'data:image/png;base64,CUTOUTPNG');
  assert.equal(capturedReq.body.background, 'transparent');
  assert.equal(capturedReq.body.output_format, 'png');
  assert.equal(capturedReq.body.reference_image_data_url, 'data:image/png;base64,REFDATA');
  assert.ok(capturedReq.body.prompt.includes('flat cartoon cutout, bold #1c1917 outline'));

  // Offline / no-API-key fallback: missing prop -> nearest CC0 kit prop (no drawCode), character -> closed puppetConfig (no drawCode)
  const execRes = await executeResourcePlan(
    {
      visualItems: [
        {
          canonicalKey: 'eq_brass_bridge_plaque',
          disposition: 'GENERATE',
          assetName: 'Stone Bridge Signpost',
          assetRole: 'equipment',
          requirement: { canonicalKey: 'eq_brass_bridge_plaque', assetRole: 'equipment', label: 'Bridge', promptHint: 'stone bridge arch' },
        },
        {
          canonicalKey: 'char_colonel',
          disposition: 'GENERATE',
          assetName: 'Colonel Inspector',
          assetRole: 'character',
          requirement: { canonicalKey: 'char_colonel', assetRole: 'character', label: 'Colonel', promptHint: 'stern colonel with mustache and top hat' },
        },
      ],
    },
    {},
    { catalog: [], starredSet: new Set(), visualMatches: {} },
    { allowAiSynthesis: false, modelManifest: manifest }
  );
  const propRes = execRes.resolvedByKey.eq_brass_bridge_plaque;
  assert.equal(propRes.disposition, 'KIT_FALLBACK');
  assert.ok(propRes.kitId && manifest.some((m) => m.id === propRes.kitId), 'Offline missing prop must fall back to nearest _manifest.json kit prop');
  const charRes = execRes.resolvedByKey.char_colonel;
  assert.equal(charRes.disposition, 'GENERATE');
  assert.ok(charRes.puppetConfig && charRes.puppetConfig.hat && charRes.puppetConfig.outfit, 'Generated character must emit closed puppetConfig');
  assert.ok(execRes.generatedBlueprints.every((bp) => !bp.drawCode), 'Phase 3 must emit zero LLM/fallback drawCode');
}

// Step 2 Closed-Vocabulary Director: Broughton Bridge selects countryside_river_bridge, never forest
{
  const fs = await import('node:fs');
  const path = await import('node:path');
  const manifest = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'public/models/_manifest.json'), 'utf8'));
  const presets = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'public/models/setPresets.json'), 'utf8'));
  setModelManifest(manifest);
  setSetPresets(presets);

  const bridgePrompt = '1831 Broughton Bridge collapse as soldiers marched in step over the river';
  const chosenPreset = selectPresetForStory(bridgePrompt, presets);
  assert.equal(chosenPreset, 'countryside_river_bridge', 'Broughton Bridge story must select countryside_river_bridge');
  assert.notEqual(chosenPreset, 'forest');

  const proposal = buildStoryProposalLocally(bridgePrompt, {});
  assert.notEqual(proposal.sceneTheme, 'forest', 'Broughton Bridge proposal must not default to forest');
  const scriptOut = buildScriptFromProposalLocally({ ...proposal, duration: 30 });
  assert.ok(scriptOut.scenes.length >= 2);
  assert.ok(
    scriptOut.scenes.some((sc) => sc.setPreset === 'countryside_river_bridge'),
    'Broughton Bridge fallback scenes must assign countryside_river_bridge setPreset'
  );
  const bridgeSet = getSetPresetById('countryside_river_bridge');
  assert.ok(
    bridgeSet.structures.some((st) => st.kit.includes('bridge')),
    'countryside_river_bridge preset must include bridge assets'
  );

  // When nothing matches, fallback must pick a preset via assetSelector (never default blindly to forest)
  const genericProposal = buildStoryProposalLocally('An unexplained anomaly in 1994', {});
  assert.notEqual(genericProposal.sceneTheme, 'forest', 'Unmatched prompt must not default to forest');
}

// Step 3 Story Package Export & Schema Validation
{
  const pkgState = createInitialSceneState({
    storyTitle: '1831 Broughton Bridge Collapse',
    duration: 12,
    facts: [{ claim: '60 soldiers marched in step across the bridge in 1831.', source: 'Historical record' }],
    analogy: 'Like pushing a playground swing in rhythm until it flips over.',
    sceneShots: [
      {
        scene: 1,
        start: 0,
        end: 6,
        camera: 'hero_closeup',
        setPreset: 'countryside_river_bridge',
        props: ['nature_bridge_stone'],
        captionText: 'Sixty soldiers marched',
        actors: [{ id: 'hero_1', assetId: 'char_soldier' }],
        sfxEvents: [{ type: 'footsteps_dirt', at: 0.3 }],
      },
      {
        scene: 2,
        start: 6,
        end: 12,
        camera: 'impact_closeup',
        setPreset: 'countryside_river_bridge',
        props: ['nature_bridge_stone'],
        captionText: 'The bridge snapped',
        actors: [{ id: 'hero_1', assetId: 'char_soldier' }],
        sfxEvents: [{ type: 'wood_clatter', at: 1.98 }],
      },
    ],
  });
  pkgState.wordTimings = [
    { word: 'Sixty', start: 0.0, end: 0.3 },
    { word: 'soldiers', start: 0.32, end: 0.75 },
    { word: 'marched', start: 0.78, end: 1.2 },
    { word: 'The', start: 1.3, end: 1.5 },
    { word: 'bridge', start: 1.52, end: 1.95 },
    { word: 'snapped', start: 1.98, end: 2.5 },
  ];

  const pkg = buildStoryPackage(pkgState);
  assert.equal(pkg.slug, '1831-broughton-bridge-collapse');
  assert.equal(pkg.words.length, 6);
  assert.equal(pkg.story.beats.length, 2);
  assert.equal(pkg.story.beats[0].start, 0.0, 'Beat 1 start must come from words.json boundary');
  assert.equal(pkg.story.beats[0].end, 1.2, 'Beat 1 end must come from words.json boundary');
  assert.equal(pkg.story.beats[1].start, 1.3, 'Beat 2 start must come from words.json boundary');
  assert.equal(pkg.story.beats[1].end, 2.5, 'Beat 2 end must come from words.json boundary');
  assert.ok(SHOT_TYPES.includes(pkg.story.beats[0].shotType));
  assert.ok(SHOT_TYPES.includes(pkg.story.beats[1].shotType));
  assert.equal(pkg.story.beats[1].impact, true);

  const validRes = validateStoryPackage(pkg.story);
  assert.equal(validRes.valid, true, `Valid story package failed: ${validRes.errors.join(', ')}`);

  const badStory = {
    ...pkg.story,
    beats: [{ ...pkg.story.beats[0], shotType: 'invalid_cam_type', end: -1 }],
  };
  const invalidRes = validateStoryPackage(badStory);
  assert.equal(invalidRes.valid, false);
  assert.ok(invalidRes.errors.length >= 2, 'Schema validation must report shotType and end < start errors');
}

// Step B (Reqs 3, 4, 7): Per-story reset clears lantern/hero/bg IDs and UNRESOLVED at 0.0
{
  const firstStoryState = createInitialSceneState({
    storyTitle: 'First Lantern Story',
    hasLantern: true,
    hasHorse: true,
    hasDog: true,
    hasBackpack: true,
    hasDroppedGear: true,
    heroOverrideAssetId: 'hero_story_1',
    backdropImageUrl: 'https://example.com/bg1.png',
    enabledAssetIds: ['lantern_1', 'bg_story_1'],
    sceneAssetBindings: { 1: ['lantern_1', 'bg_story_1'] },
  });
  const secondStoryState = applyScenePatch(
    firstStoryState,
    buildStoryResetPatch({ storyTitle: 'Second Bridge Story', enabledAssetIds: ['char_soldier'] })
  );
  assert.equal(secondStoryState.hasLantern, false, 'Second story must clear hasLantern');
  assert.equal(secondStoryState.hasHorse, false, 'Second story must clear hasHorse');
  assert.equal(secondStoryState.hasDog, false, 'Second story must clear hasDog');
  assert.ok(!secondStoryState.heroOverrideAssetId, 'Second story must clear heroOverrideAssetId');
  assert.ok(!secondStoryState.backdropImageUrl, 'Second story must clear backdropImageUrl');
  assert.deepEqual(secondStoryState.enabledAssetIds, ['char_soldier'], 'Second story must keep only new plan assets');

  // Unmatched prop with 0 tag overlap must be UNRESOLVED (never KIT_FALLBACK at 0.0)
  const zeroOverlapExec = await executeResourcePlan(
    {
      visualItems: [
        {
          canonicalKey: 'eq_quantum_flux_capacitor',
          disposition: 'GENERATE',
          assetName: 'Quantum Flux Capacitor',
          assetRole: 'equipment',
          requirement: { canonicalKey: 'eq_quantum_flux_capacitor', assetRole: 'equipment', label: 'Quantum Flux', promptHint: 'quantum flux capacitor' },
        },
      ],
    },
    {},
    { catalog: [], starredSet: new Set(), visualMatches: {} },
    { allowAiSynthesis: false, modelManifest: [{ id: 'nature_tree_oak', tags: ['nature', 'tree', 'oak'] }] }
  );
  assert.equal(zeroOverlapExec.resolvedByKey.eq_quantum_flux_capacitor.disposition, 'UNRESOLVED');
}

// Step C: Choreography RAG & Automated Think -> Plan -> Create -> Inspect -> Fix Loop
{
  const ragBlock = formatChoreographyRagForPrompt('pirate ship hot shot furnace cutaway barrel powder ironclad', 4);
  assert.ok(ragBlock.includes('Cutaway') || ragBlock.includes('Ironclad'), 'Choreography RAG must retrieve relevant naval/cutaway patterns');

  const { manifest: loopManifest, loopReport } = await runThinkPlanCreateFixLoop(
    {
      title: 'Crazy Cannonballs Pirates Fired',
      narrationScript: 'Pirates loaded garbage and red-hot iron balls into deck cannons.',
      duration: 12,
      scenes: [
        {
          scene: 1,
          start: 0,
          end: 6,
          camera: 'blueprint_xray',
          visualCue: 'Inside the cannon barrel cutaway with wet plug and powder sack',
          captionText: 'Hot shot needed a wet plug to protect the powder.',
          blueprintSpec: { kind: 'revolver_five', title: 'Wrong Revolver' },
        },
        {
          scene: 2,
          start: 6,
          end: 12,
          camera: 'wide_establishing',
          visualCue: 'Pirates on ship deck',
          captionText: 'Then ironclad plates bounced the flaming rounds.',
        },
      ],
    },
    { assetCatalog: [], executeGeneration: false }
  );
  assert.equal(loopReport.passed, true);
  assert.ok(loopReport.fixesApplied.length > 0, 'Think-Plan-Create-Fix loop must detect and repair missing setPreset / static zoom / wrong blueprint');
  assert.ok(loopManifest.sceneShots.every((s) => Boolean(s.setPreset)), 'Every scene must have setPreset after loop');
  assert.notEqual(loopManifest.sceneShots[0].blueprintSpec?.kind, 'revolver_five', 'Non-gun story must not keep revolver_five blueprint');
}

// 3D .glb Model Resolver (`modelResolver.js`): Zero-Key CC0 Core, Poly Pizza Priority/Credits, & Inverted-Hull Outlines
{
  assert.equal(normalizeModelQuery('Wooden Barrel!'), 'wooden_barrel');

  const needs = extractStoryboardModelNeeds({
    title: 'Pirates Fired Brick Furnace Cannonballs',
    narrationScript: 'On a wooden ship deck near a stone castle fort, pirates rolled a barrel.',
    neededAssets: [{ assetRole: 'equipment', name: 'Cannon' }],
    sceneShots: [{ scene: 1, setSpec: { props: [{ kit: 'wooden_crate' }] } }],
  });
  assert.ok(needs.packs.includes('pirate_kit') && needs.packs.includes('castle_kit'), 'Must infer Kenney CC0 packs');
  assert.ok(needs.textures.includes('wood') && needs.textures.includes('brick'), 'Must infer Poly Haven texture queries');
  assert.ok(needs.keywords.includes('Cannon') && needs.keywords.includes('wooden crate'), 'Must extract prop keywords');
  assert.equal(isMechanicalPropKeyword('bent rifle barrel'), true);
  assert.equal(isMechanicalPropKeyword('manhole cover'), true);
  const mechNeeds = extractStoryboardModelNeeds({
    title: 'Hot Shot Furnace & Airplane Window',
    narrationScript: 'A foaming beer mug beside a manhole cover and bent rifle barrel.',
  });
  assert.ok(mechNeeds.keywords.includes('furnace') && mechNeeds.keywords.includes('mug') && mechNeeds.keywords.includes('manhole cover'));

  const ranked = prioritizeModelCandidates([
    { Title: 'Crate BY', Licence: 'CC-BY 4.0', 'Tri Count': 120 },
    { Title: 'Crate CC0 High', Licence: 'CC0 1.0', 'Tri Count': 900 },
    { Title: 'Crate CC0 Low', Licence: 'CC0 1.0', 'Tri Count': 180 },
  ]);
  assert.equal(ranked[0].Title, 'Crate CC0 Low', 'Must prioritize CC0 models and lower tri count');

  assert.equal(
    formatCreditsAttributionLine({ title: 'Crate', author: 'Alice', license: 'CC0 1.0', sourceUrl: 'https://poly.pizza/m/1' }),
    null,
    'CC0 models must not generate CC-BY attribution lines'
  );
  assert.equal(
    formatCreditsAttributionLine({ title: 'Crate', author: 'Alice', license: 'CC-BY 4.0', sourceUrl: 'https://poly.pizza/m/1' }),
    '"Crate" by Alice (CC-BY 4.0) - https://poly.pizza/m/1',
    'CC-BY models must format credits.txt attribution line'
  );

  // Auto-normalize scale, ground anchor (y = 0), shadows, and #1c1917 Inverted-Hull outline
  const testGroup = new THREE.Group();
  const boxMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2, 4, 2),
    new THREE.MeshStandardMaterial({ color: 0xffffff })
  );
  boxMesh.position.set(3, 5, -2);
  testGroup.add(boxMesh);

  normalizeResolvedModel(testGroup, { targetHeightM: 2.0, outlineScale: 1.04 });
  testGroup.updateMatrixWorld(true);
  const normBox = new THREE.Box3().setFromObject(testGroup);
  assert.ok(Math.abs(normBox.min.y) < 0.05, `Ground anchor must sit at y = 0 (got min.y=${normBox.min.y})`);
  assert.equal(boxMesh.castShadow, true);
  assert.equal(boxMesh.receiveShadow, true);
  const hullChild = boxMesh.children.find((c) => c.userData?.isOutline);
  assert.ok(hullChild, 'Must attach Inverted-Hull comic outline child');
  assert.equal(hullChild.material.side, THREE.BackSide);
  assert.equal(hullChild.material.color.getHex(), COMIC_OUTLINE_HEX);
  assert.equal(hullChild.castShadow, false);
  // Idempotency check
  applyInvertedHullOutline(testGroup);
  assert.equal(boxMesh.children.filter((c) => c.userData?.isOutline).length, 1, 'Outline must be idempotent');

  // Node-safe resolver call
  const nodeRes = await resolveStoryboardModels({ title: 'Castle Bridge', narrationScript: 'Stone bridge' });
  assert.ok(Array.isArray(nodeRes.queries) && typeof nodeRes.items === 'object');
}

// Phase 1 Regression Tests: GLB texture URL guard, Toon material preservation, zero-score findNearestKitId
{
  assert.equal(isConfirmedMissingExternalTextureUrl('Textures/colormap.png'), true);
  assert.equal(isConfirmedMissingExternalTextureUrl('/models/town/Textures/colormap.png'), true);
  assert.equal(isConfirmedMissingExternalTextureUrl('data:image/png;base64,AAAA'), false, 'Embedded data URI must be preserved');
  assert.equal(isConfirmedMissingExternalTextureUrl('blob:http://localhost:5173/123'), false, 'Blob URI must be preserved');
  assert.equal(isConfirmedMissingExternalTextureUrl('/api/models/file/sculta/cannon.glb'), false);

  assert.equal(selectTextureRoleForName('oak_barrel_plank'), 'wood');
  assert.equal(selectTextureRoleForName('red_brick_furnace'), 'brick');
  assert.equal(selectTextureRoleForName('castle_cobble_ground'), 'cobblestone');
  assert.equal(selectTextureRoleForName('glass_window'), null);
  assert.equal(await registerResolvedTextures({ wood: { urlPath: '/api/models/file/textures/wood.jpg' } }), 0, 'Node-safe registerResolvedTextures must return 0 without DOM');

  const texDummy = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  const meshWithValidMap = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: texDummy })
  );
  applyMutedToonMaterials(meshWithValidMap);
  assert.equal(meshWithValidMap.material.map, texDummy, 'Valid embedded texture map must be preserved on MeshToonMaterial');

  const noMatch = findNearestKitId('quantum_flux_capacitor_xyz', [
    { id: 'survival_rock_a', tags: ['rock', 'stone'] },
    { id: 'pirate_cannon', tags: ['pirate', 'cannon'] },
  ]);
  assert.equal(noMatch, null, 'findNearestKitId must return null on zero token overlap instead of manifest[0]');
}

// 16 Video Style Skills (`styleBibles.js`), Stage Style Switcher State, & Multi-Character Auto-Casting
{
  assert.equal(STYLE_BIBLE_LIST.length, 16, 'Must register all 16 All-Skills Video Style Bibles');
  for (const bible of STYLE_BIBLE_LIST) {
    assert.ok(Array.isArray(bible.references) && bible.references.length >= 2, `${bible.id} must have canonical YouTube reference links`);
    assert.ok(bible.directorRules && bible.directorRules.length > 20, `${bible.id} must define directorRules`);
  }

  const s3d = applyScenePatch(createInitialSceneState(), { styleSkillId: 'video-fern-3d-noir-documentary' });
  const s2d = applyScenePatch(createInitialSceneState(), { styleSkillId: 'video-all-answers-science-paradox' });
  assert.equal(s3d.use3DStage, true, '3D Noir skill must enable Three.js 3D stage');
  assert.equal(s2d.use3DStage, false, '2D Blueprint skill must render in 2D blueprint mode');
  assert.notEqual(
    computeShotConfigHash({ scene: 1, start: 0, end: 4 }, s3d),
    computeShotConfigHash({ scene: 1, start: 0, end: 4 }, s2d),
    'Shot cache hash must invalidate when styleSkillId changes'
  );

  // Render test for 2D style (CGP Grey) and 3D style fallback
  const st2dCtx = createMockCtx();
  renderAt(st2dCtx, 540, 960, 1.0, applyScenePatch(s2d, { duration: 4, sceneShots: [{ scene: 1, start: 0, end: 4, camera: 'wide_establishing', action: 'Point' }] }), false, null, []);
  assert.equal(st2dCtx.getSaveDepth(), 0, '2D style skill renderAt must balance save/restore');
  assert.ok(getStyleBible('video-rick-clips-3d-stickman').use3D, 'Default Rick Clips skill must use 3D');

  // Multi-character enforcement: wide ocean pirate scene with 1 actor gets a supporting companion
  const { manifest: multiCastManifest } = await runThinkPlanCreateFixLoop(
    {
      title: 'Pirate Crew Ghost Encounter',
      narrationScript: 'The pirate captain and crew spotted a mysterious abandoned ship on dark ocean waves.',
      duration: 8,
      scenes: [
        {
          scene: 1,
          start: 0,
          end: 8,
          camera: 'wide_establishing',
          setPreset: 'pirate_ship_deck',
          visualCue: 'Pirate captain and crew on wooden deck in ocean mist',
          captionText: 'The crew froze as the ghost ship appeared.',
          actors: [{ id: 'hero_1', role: 'character', action: 'Point' }],
        },
      ],
    },
    { assetCatalog: [], executeGeneration: false }
  );
  assert.ok(
    multiCastManifest.sceneShots[0].actors.length >= 2,
    'runThinkPlanCreateFixLoop must add supporting companion actor so wide/crew scenes never stay stuck with 1 character'
  );
}

// 17. Empty asset save validation in saveCustomAsset (2D & 3D)
{
  assert.throws(
    () => saveCustomAsset({ name: '   ', drawCode: 'ctx.fillRect(0,0,10,10);' }),
    /Asset name is required/i,
    'saveCustomAsset must reject empty asset names'
  );
  assert.throws(
    () => saveCustomAsset({ name: 'Empty 2D Prop', assetRole: 'equipment', drawCode: '   ' }),
    /empty/i,
    'saveCustomAsset must reject empty 2D assets'
  );
  assert.throws(
    () => saveCustomAsset({ name: 'Empty 3D Prop', assetDimension: '3d', format: 'threejs_3d', drawCode3D: '' }),
    /empty 3D asset/i,
    'saveCustomAsset must reject empty 3D assets without drawCode3D or .GLB'
  );
}

console.log('ALL STUDIO ENGINE TESTS PASSED');
