import assert from 'node:assert/strict';
import {
  createInitialSceneState,
  computeNarrationWeightedTimings,
  rebalanceShotsWithTtsDurations,
} from '../src/procedural/state/sceneState.js';
import {
  buildStoryProposalLocally,
  buildScriptFromProposalLocally,
} from '../src/procedural/director/fallbackParser.js';
import {
  proposeStoryWithAI,
  buildScriptWithAI,
  parseDirectStoryJsonPrompt,
  synthesizeStoryAssets,
  selectLibraryReferenceExamples,
} from '../src/procedural/director/ollamaDirector.js';
import { getAssetCatalog } from '../src/procedural/assets/assetRegistry.js';
import { renderAt } from '../src/procedural/engine/timeline.js';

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

// Regression: AI director catch fallbacks & multi-template custom opponent renderAt
{
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('Mock Gemini/Ollama failure', { status: 500 });
  try {
    const propFallback = await proposeStoryWithAI(
      'Dark shadowy figures grasp at solitary runner who breaks free into blinding forward beam.',
      { mood: 'horror', orientation: '9:16' },
      { assetCatalog: catalog, timeoutMs: 2500, cloudAi: { provider: 'gemini', apiKey: 'test-key' } }
    );
    assert.ok(propFallback.title && propFallback.title.length > 0, 'proposeStoryWithAI fallback must return non-empty title');
    assert.ok(propFallback.synopsis && propFallback.synopsis.length > 0, 'proposeStoryWithAI fallback must return non-empty synopsis');

    const scriptFallback = await buildScriptWithAI(propFallback, {
      timeoutMs: 2500,
      cloudAi: { provider: 'gemini', apiKey: 'test-key' },
    });
    assert.ok(Array.isArray(scriptFallback.scenes) && scriptFallback.scenes.length >= 3, 'buildScriptWithAI fallback must return scenes');
  } finally {
    globalThis.fetch = origFetch;
  }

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

console.log('ALL STUDIO ENGINE TESTS PASSED');
