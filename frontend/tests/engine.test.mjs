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
  planProductionFromScript,
  manifestToScenePatch,
  applyIncrementalManifestEdit,
} from '../src/procedural/director/productionPlanner.js';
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

console.log('ALL STUDIO ENGINE TESTS PASSED');
