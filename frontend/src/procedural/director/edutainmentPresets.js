/**
 * Lit 3D Cutout Animated Edutainment Shorts — Decoupled VOICE_CUES + Rapid VISUAL_CUTS Presets & Builders.
 * Follows the 4-act viral formula:
 *   1) 0-4s Curiosity Hook
 *   2) Comedic Character Skit & Crowd Reaction
 *   3) #1d4ed8 Blue Blueprint / X-Ray "Aha!" Science Reveal
 *   4) Punchy Twist Ending
 */

import { getAssetCatalog } from '../assets/assetRegistry.js';

function findCustomHorseAssetId(catalog) {
  const list = Array.isArray(catalog) ? catalog : getAssetCatalog();
  const horse = list.find(
    (a) =>
      a &&
      a.isCustom &&
      a.drawCode &&
      (a.gripType === 'mount' ||
        a.category === 'Mounts' ||
        a.subCategory === 'Mounts' ||
        /\b(mustang|western.*horse|black.*horse|riding.*horse|stallion)\b/i.test(
          `${a.name || ''} ${(a.tags || []).join(' ')}`
        ))
  );
  return horse ? horse.id : null;
}

export function buildCowboyFiveBulletsPreset(assetCatalog = null) {
  const customHorseId = findCustomHorseAssetId(assetCatalog);
  const voiceCues = [
    { start: 0.1, end: 5.5, text: 'The sheriff took a six-shooter to the biggest duel in Texas, and only loaded five.', speaker: 'narrator' },
    { start: 5.7, end: 7.5, text: 'On purpose.', speaker: 'narrator' },
    { start: 7.7, end: 13.5, text: 'That morning he shoots at six bottles on a fence. Five explode. The sixth just stands there.', speaker: 'narrator' },
    { start: 13.7, end: 17.0, text: "The barber yells, 'Can't count to six, Sheriff?'", speaker: 'narrator' },
    { start: 17.2, end: 22.8, text: "Six-Gun Jack can. Six shots, six bottles, and he isn't even looking.", speaker: 'narrator' },
    { start: 23.0, end: 29.0, text: "Then he reloads all six and kisses the last one. 'This one's got your name on it.'", speaker: 'narrator' },
    { start: 29.2, end: 36.2, text: "By ten o'clock, the betting board says Jack forty, Sheriff zero. Even the sheriff's own horse bets on Jack.", speaker: 'narrator' },
    { start: 36.4, end: 41.2, text: 'The undertaker measures the sheriff for a coffin, just to save time.', speaker: 'narrator' },
    { start: 41.4, end: 46.6, text: 'At noon, Jack gallops in and leaps off before his horse even stops.', speaker: 'narrator' },
    { start: 46.8, end: 53.4, text: "He lands, his gun's hammer smacks the hitching post, and the gun goes off, still in its holster.", speaker: 'narrator' },
    { start: 53.6, end: 58.2, text: "The bullet with the sheriff's name on it goes straight through Jack's boot.", speaker: 'narrator' },
    { start: 58.4, end: 64.8, text: 'The sheriff jumps, and his own gun falls out and hits the boardwalk hammer first. Nothing. Same knock.', speaker: 'narrator' },
    { start: 65.0, end: 67.2, text: 'So why did only one go off?', speaker: 'narrator' },
    { start: 67.4, end: 73.2, text: 'With all six loaded, the hammer sits on a bullet, like a pin on a balloon. One knock, and it fires.', speaker: 'narrator' },
    { start: 73.3, end: 76.0, text: 'Careful cowboys loaded five. Jack shot himself in the foot.', speaker: 'narrator' },
  ];

  const baseSheriff = (overrides = {}) => ({
    instanceId: 'hero_1',
    assetId: '__hero__',
    role: 'hero',
    label: 'Sheriff',
    xPct: 0.5,
    scale: 1.18,
    facing: 'right',
    puppetConfig: { role: 'sheriff', gun: true, ...overrides },
  });
  const baseJack = (xPct = 0.72, facing = 'left', overrides = {}) => ({
    instanceId: 'opp_1',
    assetId: '__opp__',
    role: 'opponent',
    label: 'Six-Gun Jack',
    xPct,
    scale: 1.18,
    facing,
    puppetConfig: { role: 'jack', gun: true, gunFlipX: facing === 'left', goldSparkle: true, ...overrides },
  });

  const sceneShots = [
    {
      scene: 1,
      start: 0.0,
      end: 2.6,
      camera: 'hero_closeup',
      focalEntity: 'hero',
      zoomStart: 1.04,
      zoomEnd: 1.24,
      bgTheme: 'western',
      action: 'Sheriff Intro Spin',
      visualCue: 'Curiosity hook: sheriff stands in 3D perspective western street spinning six-shooter',
      captionText: voiceCues[0].text,
      actors: [baseSheriff({ eyeStyle: 'half_lid', browStyle: 'furrowed', mouthStyle: 'flat', gunCock: 0 })],
      sfxEvents: [{ tPct: 0.05, type: 'viral_bass_drop', intensity: 0.9 }],
    },
    {
      scene: 2,
      start: 2.6,
      end: 5.5,
      camera: 'blueprint_xray',
      action: 'Blueprint 5-Shot X-Ray',
      visualCue: 'Blue blueprint X-ray cutaway shows five brass bullets and one empty safety chamber under hammer',
      blueprintSpec: { kind: 'revolver_five', loadedCount: 5, title: 'COLT .45 · ONLY 5 LOADED (EMPTY TOP CHAMBER)' },
      sfxEvents: [{ tPct: 0.06, type: 'viral_whoosh', intensity: 0.75 }],
    },
    {
      scene: 3,
      start: 5.5,
      end: 7.7,
      camera: 'hero_closeup',
      focalEntity: 'hero',
      zoomStart: 1.25,
      zoomEnd: 1.48,
      camTilt: -0.04,
      bgTheme: 'western',
      action: 'Smug On Purpose',
      visualCue: 'Smug closeup with squinted eyes and cocked revolver hammer',
      captionText: voiceCues[1].text,
      actors: [baseSheriff({ eyeStyle: 'squint', browStyle: 'smug', mouthStyle: 'smirk', gunCock: 1 })],
      sfxEvents: [{ tPct: 0.12, type: 'viral_pop', intensity: 0.85 }],
    },
    {
      scene: 4,
      start: 7.7,
      end: 11.4,
      camera: 'action_tracking',
      focalEntity: 'hero',
      zoomStart: 1.05,
      zoomEnd: 1.15,
      bgTheme: 'western',
      action: 'Shoot 5 Fence Bottles',
      visualCue: 'Sheriff aims at bottles on wooden fence and fires five shots shattering five bottles',
      captionText: voiceCues[2].text,
      actors: [baseSheriff({ xPct: 0.25, eyeStyle: 'aim', browStyle: 'furrowed', rUpperAng: -0.1, rForeAng: 0.08, gunAngle: -0.02, muzzleFlash: 0.9 })],
      sfxEvents: [
        { tPct: 0.14, type: 'gunfire', intensity: 0.9 },
        { tPct: 0.16, type: 'glass_shatter', intensity: 0.8 },
        { tPct: 0.34, type: 'gunfire', intensity: 0.9 },
        { tPct: 0.54, type: 'glass_shatter', intensity: 0.8 },
        { tPct: 0.74, type: 'gunfire', intensity: 0.9 },
      ],
    },
    {
      scene: 5,
      start: 11.4,
      end: 13.7,
      camera: 'wide_isolation',
      focalEntity: 'hero',
      zoomStart: 1.16,
      zoomEnd: 1.32,
      bgTheme: 'western',
      action: 'Sixth Bottle Fly',
      visualCue: 'Sixth bottle remains standing unharmed as a fly buzzes around it',
      actors: [baseSheriff({ xPct: 0.72, facing: 'left', eyeStyle: 'squint', browStyle: 'raised', gunFlipX: true })],
      sfxEvents: [{ tPct: 0.1, type: 'fly_buzz', durationSec: 0.9, intensity: 0.85 }],
    },
    {
      scene: 6,
      start: 13.7,
      end: 17.2,
      camera: 'wide_establishing',
      bgTheme: 'western',
      action: 'Barber & Crowd Laugh',
      visualCue: 'Barber laughs hysterically with bouncing jaw while townswoman cries laughing',
      captionText: voiceCues[3].text,
      actors: [
        baseSheriff({ xPct: 0.78, facing: 'left', eyeStyle: 'squint', browStyle: 'furrowed', sweat: true, gunFlipX: true }),
        { instanceId: 'opp_barber', assetId: '__opp__', role: 'companion', label: 'Barber', xPct: 0.3, scale: 1.18, facing: 'right', puppetConfig: { role: 'barber', eyeStyle: 'happy', browStyle: 'laugh', mouthStyle: 'laugh', hopY: -10 } },
        { instanceId: 'opp_woman', assetId: '__opp__', role: 'companion', label: 'Woman', xPct: 0.56, scale: 1.05, facing: 'left', puppetConfig: { role: 'woman', eyeStyle: 'cry', browStyle: 'laugh', mouthStyle: 'laugh', tears: true } },
      ],
      sfxEvents: [{ tPct: 0.15, type: 'viral_whoosh', intensity: 0.7 }],
    },
    {
      scene: 7,
      start: 17.2,
      end: 23.0,
      camera: 'opponent_closeup',
      focalEntity: 'opponent',
      zoomStart: 1.05,
      zoomEnd: 1.32,
      bgTheme: 'western',
      action: 'Jack 6 Rapid Shots & Wink',
      visualCue: 'Six-Gun Jack fires six rapid shots facing left then winks with sparkling gold tooth',
      captionText: voiceCues[4].text,
      actors: [
        baseJack(0.68, 'left', { eyeStyle: 'wink', browStyle: 'smug', mouthStyle: 'grin_gold', goldSparkle: true, muzzleFlash: 0.95 }),
      ],
      sfxEvents: [
        { tPct: 0.25, type: 'gunfire', intensity: 0.95 },
        { tPct: 0.28, type: 'glass_shatter', intensity: 0.85 },
        { tPct: 0.45, type: 'gunfire', intensity: 0.95 },
        { tPct: 0.65, type: 'gunfire', intensity: 0.95 },
        { tPct: 0.68, type: 'glass_shatter', intensity: 0.85 },
      ],
    },
    {
      scene: 8,
      start: 23.0,
      end: 29.2,
      camera: 'opponent_closeup',
      focalEntity: 'opponent',
      zoomStart: 1.15,
      zoomEnd: 1.38,
      bgTheme: 'western',
      action: 'Jack Kisses 6th Bullet',
      visualCue: 'Jack kisses the sixth brass bullet labeled SHERIFF with smug wink',
      captionText: voiceCues[5].text,
      actors: [
        baseJack(0.5, 'right', { eyeStyle: 'happy', browStyle: 'smug', mouthStyle: 'kiss', gun: false, lUpperAng: -1.75, lForeAng: -1.1, lHandProp: 'bullet_sheriff' }),
      ],
      sfxEvents: [{ tPct: 0.25, type: 'viral_pop', intensity: 0.9 }],
    },
    {
      scene: 9,
      start: 29.2,
      end: 36.4,
      camera: 'wide_establishing',
      bgTheme: 'western',
      action: 'Betting Board & Horse',
      visualCue: 'Barber chalks JACK 40 vs SHERIFF 0 as the horse nods in agreement',
      captionText: voiceCues[6].text,
      actors: [
        { instanceId: 'opp_barber', assetId: '__opp__', role: 'companion', label: 'Barber', xPct: 0.34, scale: 1.1, facing: 'right', puppetConfig: { role: 'barber', browStyle: 'smug', mouthStyle: 'smirk', lHandProp: 'chalk' } },
      ],
      leftScore: 40,
      rightScore: 0,
      sfxEvents: [{ tPct: 0.1, type: 'viral_whoosh', intensity: 0.7 }],
    },
    {
      scene: 10,
      start: 36.4,
      end: 41.4,
      camera: 'wide_establishing',
      bgTheme: 'western',
      action: 'Undertaker Coffin Measure',
      visualCue: 'Undertaker measures nervous Sheriff for a $5 SOLD coffin',
      captionText: voiceCues[7].text,
      actors: [
        baseSheriff({ xPct: 0.34, eyeStyle: 'squint', browStyle: 'furrowed', gun: false }),
        { instanceId: 'opp_under', assetId: '__opp__', role: 'opponent', label: 'Undertaker', xPct: 0.72, scale: 1.2, facing: 'left', puppetConfig: { role: 'undertaker', browStyle: 'smug', mouthStyle: 'smirk', lookX: -3, lHandProp: 'clipboard' } },
      ],
      sfxEvents: [{ tPct: 0.52, type: 'viral_pop', intensity: 0.85 }],
    },
    {
      scene: 11,
      start: 41.4,
      end: 46.8,
      camera: 'action_tracking',
      focalEntity: 'hero',
      zoomStart: 1.0,
      zoomEnd: 1.22,
      bgTheme: 'western',
      action: 'Jack Gallops & Leaps',
      visualCue: 'Six-Gun Jack gallops into town on his horse and leaps off before it stops',
      captionText: voiceCues[8].text,
      actors: [
        baseJack(0.42, 'right', { role: 'jack', seated: true, browStyle: 'smug', mouthStyle: 'grin_gold', path: [{ tPct: 0, xPct: 0.2 }, { tPct: 0.65, xPct: 0.58 }, { tPct: 1, xPct: 0.48 }] }),
      ],
      activeAssetIds: customHorseId ? [customHorseId] : ['horse'],
      sfxEvents: [{ tPct: 0.05, type: 'hoofbeats', durationSec: 1.6, intensity: 0.95 }],
    },
    {
      scene: 12,
      start: 46.8,
      end: 53.6,
      camera: 'impact_closeup',
      focalEntity: 'opponent',
      zoomStart: 1.08,
      zoomEnd: 1.28,
      camTilt: -0.03,
      bgTheme: 'western',
      action: 'Hitching Post BANG',
      visualCue: 'Jack lands and holster smacks hitching post firing a loud shot while still holstered',
      captionText: voiceCues[9].text,
      actors: [
        baseJack(0.5, 'right', { eyeStyle: 'shock', browStyle: 'raised', mouthStyle: 'open_o', sweat: true, muzzleFlash: 1.0 }),
      ],
      sfxEvents: [{ tPct: 0.18, type: 'gunfire', intensity: 1.15 }],
    },
    {
      scene: 13,
      start: 53.6,
      end: 58.4,
      camera: 'opponent_closeup',
      focalEntity: 'opponent',
      zoomStart: 1.2,
      zoomEnd: 1.4,
      bgTheme: 'western',
      action: 'Bullet Through Boot',
      visualCue: 'Jack hops in shock with tears and sweat after shooting his own boot',
      captionText: voiceCues[10].text,
      actors: [
        baseJack(0.5, 'right', { eyeStyle: 'cry', browStyle: 'furrowed', mouthStyle: 'scream', tears: true, sweat: true, bandagedFoot: true, hopY: -18 }),
      ],
      sfxEvents: [{ tPct: 0.08, type: 'viral_pop', intensity: 0.9 }],
    },
    {
      scene: 14,
      start: 58.4,
      end: 64.8,
      camera: 'hero_closeup',
      focalEntity: 'hero',
      zoomStart: 1.1,
      zoomEnd: 1.26,
      bgTheme: 'western',
      action: 'Sheriff Drops Gun Boardwalk',
      visualCue: 'Startled sheriff drops his revolver hammer-first onto boardwalk and nothing happens',
      captionText: voiceCues[11].text,
      actors: [
        baseSheriff({ xPct: 0.45, eyeStyle: 'shock', browStyle: 'raised', mouthStyle: 'open_o', sweat: true, hatLift: 24, gun: true }),
      ],
      sfxEvents: [{ tPct: 0.25, type: 'clatter', intensity: 0.95 }],
    },
    {
      scene: 15,
      start: 64.8,
      end: 67.4,
      camera: 'wide_isolation',
      zoomStart: 1.05,
      zoomEnd: 1.18,
      bgTheme: 'western',
      action: 'Why Did Only One Fire',
      visualCue: 'Side-by-side mystery pause before the mechanical blueprint reveal',
      captionText: voiceCues[12].text,
      actors: [
        baseSheriff({ xPct: 0.3, eyeStyle: 'squint', browStyle: 'raised', mouthStyle: 'flat' }),
        baseJack(0.7, 'left', { eyeStyle: 'shock', browStyle: 'furrowed', mouthStyle: 'open_o', bandagedFoot: true }),
      ],
      sfxEvents: [{ tPct: 0.1, type: 'viral_riser', intensity: 0.7 }],
    },
    {
      scene: 16,
      start: 67.4,
      end: 72.2,
      camera: 'blueprint_xray',
      action: 'Pin on Balloon Science Reveal',
      visualCue: 'Blue blueprint X-ray shows 6th cartridge under hammer like a pin pressing a red balloon until POP',
      captionText: voiceCues[13].text,
      blueprintSpec: { kind: 'pin_balloon', popped: false, title: 'HAMMER ON PRIMER = PIN ON A BALLOON' },
      sfxEvents: [{ tPct: 0.55, type: 'balloon_pop', intensity: 1.1 }],
    },
    {
      scene: 17,
      start: 72.2,
      end: 74.2,
      camera: 'blueprint_xray',
      action: 'Five Safe Chamber Cutaway',
      visualCue: 'Blue blueprint confirms resting hammer on empty 6th chamber stays 100% safe',
      blueprintSpec: { kind: 'revolver_five', loadedCount: 5, hammerDrops: false, title: 'EMPTY TOP CHAMBER = 100% DROP-SAFE' },
      sfxEvents: [{ tPct: 0.1, type: 'viral_pop', intensity: 0.8 }],
    },
    {
      scene: 18,
      start: 74.2,
      end: 76.0,
      camera: 'victory_wide',
      zoomStart: 1.2,
      zoomEnd: 0.98,
      bgTheme: 'western',
      action: 'Bandaged Foot Finale',
      visualCue: 'Crane pull-back finale: smug Sheriff stands tall while Six-Gun Jack hops away with bandaged foot',
      captionText: voiceCues[14].text,
      actors: [
        baseSheriff({ xPct: 0.28, eyeStyle: 'happy', browStyle: 'smug', mouthStyle: 'smirk', lookX: 3.5 }),
        baseJack(0.72, 'left', { eyeStyle: 'cry', browStyle: 'furrowed', mouthStyle: 'scream', tears: true, sweat: true, bandagedFoot: true, hopY: -20 }),
      ],
      sfxEvents: [{ tPct: 0.2, type: 'viral_ding', intensity: 0.95 }],
    },
  ];

  const horseIds = customHorseId ? [customHorseId] : ['horse'];
  const normalizedShots = sceneShots.map((s) => ({
    ...s,
    activeAssetIds: Array.isArray(s.activeAssetIds)
      ? s.activeAssetIds
      : s.scene === 9 || s.scene === 11
      ? horseIds
      : [],
  }));

  const enabledAssetIds = customHorseId ? [customHorseId] : ['horse'];

  return {
    storyTitle: 'Why Cowboys Only Loaded 5 Bullets',
    storyTemplate: 'standoff',
    sceneTheme: 'western',
    mood: 'western_sunset',
    visualStyle: 'edutainment_cutout',
    orientation: '9:16',
    fps: 60,
    duration: 76.0,
    heroVisible: true,
    hasHorse: !customHorseId,
    enabledAssetIds,
    captionEnabled: true,
    captionStyle: 'bold',
    musicEnabled: true,
    musicStyle: 'auto',
    speechBubblesEnabled: false,
    titleOverlayEnabled: false,
    voiceCues,
    captions: voiceCues.map((v) => ({ start: v.start, end: v.end, text: v.text })),
    ttsText: voiceCues.map((v) => v.text).join(' '),
    ttsVoice: 'en-US-AndrewMultilingualNeural',
    sceneShots: normalizedShots,
  };
}
