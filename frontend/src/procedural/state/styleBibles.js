/**
 * Registry of all 16 Video Style Skills (`All Skills`) installed in `.agents/skills/video-*`.
 * Single source of truth driving Stage Style Selector, Three.js / 2D rendering, character style,
 * captions, lighting/post-processing, SFX/music mood, and AI Director prompt generation.
 */

export const DEFAULT_STYLE_SKILL_ID = 'video-rick-clips-3d-stickman';

export const STYLE_BIBLES = {
  'video-rick-clips-3d-stickman': {
    id: 'video-rick-clips-3d-stickman',
    name: 'Rick Clips (2D in Painted 3D)',
    shortLabel: 'Rick Clips 3D',
    category: '3d_hybrid',
    use3D: true,
    renderMode: 'toon_ink_3d',
    characterMode: 'bean_puppet',
    skyTopHex: 0x3e7fd2,
    skyHorizonHex: 0xb8d0ec,
    groundHex: '#6d7c59',
    inkHex: '#1c1917',
    accentHex: '#f5ce4e',
    bloomStrength: 0.45,
    posterizeFps: 0,
    captionMode: 'shorts_bold',
    musicStyle: 'cinematic_rise',
    references: [
      'https://www.youtube.com/shorts/7xS87iActkU',
      'https://www.youtube.com/shorts/Mz72MuPgnGY',
      'https://www.youtube.com/shorts/eQR3pgMiUF0',
    ],
    directorRules:
      'Hook (0-4s) -> 2-5s deadpan escalating beats -> Luckily/Unluckily pivot -> Blueprint/metaphor explanation -> Ironic payoff. Cast 2-4 expressive 2D Bean Puppets inside a painted ink-outlined 3D world with continuous camera glide, whip-pans, and bold 1-3 word captions.',
  },
  'video-zack-d-3d-explainer': {
    id: 'video-zack-d-3d-explainer',
    name: 'Zack D. Films (3D PBR Physics)',
    shortLabel: 'Zack D. 3D',
    category: '3d_pbr',
    use3D: true,
    renderMode: 'pbr_3d',
    characterMode: 'bean_puppet',
    skyTopHex: 0x1e293b,
    skyHorizonHex: 0x475569,
    groundHex: '#334155',
    inkHex: '#0f172a',
    accentHex: '#38bdf8',
    bloomStrength: 0.38,
    posterizeFps: 0,
    captionMode: 'shorts_bold',
    musicStyle: 'dark_pulse',
    references: [
      'https://www.youtube.com/shorts/BOQ7bYmEjIw',
      'https://www.youtube.com/shorts/55s4jBuVNFA',
      'https://www.youtube.com/shorts/ePPFoLQn_wo',
    ],
    directorRules:
      'Zero-fluff frame-1 hook addressing "you" -> 2-4s physical cause-and-effect beats -> clean studio PBR geometry with uncluttered hero + 2-3 key props -> glowing X-ray center-of-mass/force reveal -> crisp punchline (35-55s).',
  },
  'video-fern-3d-noir-documentary': {
    id: 'video-fern-3d-noir-documentary',
    name: 'Fern (3D Noir Documentary)',
    shortLabel: 'Fern 3D Noir',
    category: '3d_noir',
    use3D: true,
    renderMode: 'noir_3d',
    characterMode: 'mannequin_minimal',
    skyTopHex: 0x05080f,
    skyHorizonHex: 0x111827,
    groundHex: '#181c24',
    inkHex: '#020617',
    accentHex: '#ef4444',
    bloomStrength: 0.65,
    posterizeFps: 0,
    captionMode: 'noir_dossier',
    musicStyle: 'dark_pulse',
    references: [
      'https://www.youtube.com/watch?v=xV82vkJ5Pjw',
      'https://www.youtube.com/watch?v=a4EcjsnM6ro',
      'https://www.youtube.com/watch?v=_SH-lINJoZQ',
    ],
    directorRules:
      'Investigative cold open -> chronological mystery beats -> moody stylized silhouettes in dark architectural diorama sets -> red/amber tactical highlights & monospace dossier tags -> suspenseful unresolved or chilling payoff.',
  },
  'video-engineered-within-3d-cutaway': {
    id: 'video-engineered-within-3d-cutaway',
    name: 'EngineeredWithin (3D Cutaway)',
    shortLabel: '3D Cutaway',
    category: '3d_engineering',
    use3D: true,
    renderMode: 'cutaway_3d',
    characterMode: 'bean_puppet',
    skyTopHex: 0x0f172a,
    skyHorizonHex: 0x1e293b,
    groundHex: '#1e293b',
    inkHex: '#0f172a',
    accentHex: '#f97316',
    bloomStrength: 0.58,
    posterizeFps: 0,
    captionMode: 'tech_callout',
    musicStyle: 'synth_pulse',
    references: [
      'https://www.youtube.com/shorts/vwdqP2WA7QI',
      'https://www.youtube.com/shorts/ZMKY7DHjnvI',
      'https://www.youtube.com/shorts/oxcE3Id2pts',
    ],
    directorRules:
      'Cold open on familiar machine -> Input -> Energy Conversion -> Internal Mechanism (translucent X-ray shell + glowing copper/steel parts + steam/spark pulses) -> Final Output.',
  },
  'video-three-d-series-civil-physics': {
    id: 'video-three-d-series-civil-physics',
    name: 'Three D Series (Civil Physics)',
    shortLabel: 'Civil Physics 3D',
    category: '3d_engineering',
    use3D: true,
    renderMode: 'physics_3d',
    characterMode: 'bean_puppet',
    skyTopHex: 0x1d4ed8,
    skyHorizonHex: 0x93c5fd,
    groundHex: '#52525b',
    inkHex: '#18181b',
    accentHex: '#00f0ff',
    bloomStrength: 0.52,
    posterizeFps: 0,
    captionMode: 'tech_callout',
    musicStyle: 'epic_drive',
    references: [
      'https://www.youtube.com/shorts/ZqzT6CfwVq4',
      'https://www.youtube.com/shorts/MM2DzKk_hoQ',
      'https://www.youtube.com/shorts/mx2jWELyuaI',
    ],
    directorRules:
      'Hook -> Naive First Design -> Visible Structural Failure Mode -> Iterative Physics Upgrade -> Optimized System with cyan #00F0FF flow & crimson #FF3B30 stress vectors.',
  },
  'video-pixelatepast-blocky-storytime': {
    id: 'video-pixelatepast-blocky-storytime',
    name: 'PixelatePast (Blocky 3D)',
    shortLabel: 'Blocky 3D',
    category: '3d_blocky',
    use3D: true,
    renderMode: 'voxel_3d',
    characterMode: 'blocky_3d',
    skyTopHex: 0x2563eb,
    skyHorizonHex: 0x93c5fd,
    groundHex: '#4d7c0f',
    inkHex: '#090d16',
    accentHex: '#f59e0b',
    bloomStrength: 0.32,
    posterizeFps: 0,
    captionMode: 'shorts_bold',
    musicStyle: 'epic_drive',
    references: [
      'https://www.youtube.com/shorts/3PxOkfXCuKs',
      'https://www.youtube.com/shorts/UCxyQyPFwgE',
      'https://www.youtube.com/shorts/nZkoFTS4JTw',
    ],
    directorRules:
      'Fast blocky 3D storytime with multiple faction-colored blocky characters, modular low-poly town/ship sets, dramatic sprint/reaction poses, and bold action cuts.',
  },
  'video-guldies-claymation-stopmotion': {
    id: 'video-guldies-claymation-stopmotion',
    name: 'Guldies (Stop-Motion Clay)',
    shortLabel: 'Claymation 3D',
    category: '3d_clay',
    use3D: true,
    renderMode: 'clay_3d',
    characterMode: 'clay_puppet',
    skyTopHex: 0x6e83b7,
    skyHorizonHex: 0xe0b49b,
    groundHex: '#9ac5ba',
    inkHex: '#451a03',
    accentHex: '#d97e6a',
    bloomStrength: 0.28,
    posterizeFps: 12,
    captionMode: 'clay_soft',
    musicStyle: 'minimal_piano',
    references: [
      'https://www.youtube.com/watch?v=tZqIQmdSa1E',
      'https://www.youtube.com/watch?v=-5Wv3ih-0LM',
      'https://www.youtube.com/watch?v=Yg0BMSPkWp4',
    ],
    directorRules:
      '12fps quantized stop-motion timing with pastel plasticine palettes (#B97D95, #9AC5BA, #D97E6A), exaggerated squash-and-stretch bounces, clay blobs, and tactile ASMR foley.',
  },
  'video-zelva-25d-parallax-story': {
    id: 'video-zelva-25d-parallax-story',
    name: 'ZelvaStudio (2.5D Ink-Wash)',
    shortLabel: 'Zelva 2.5D',
    category: '3d_parallax',
    use3D: true,
    renderMode: 'parallax_ink_3d',
    characterMode: 'bean_puppet',
    skyTopHex: 0x2b3a4a,
    skyHorizonHex: 0xd6b38c,
    groundHex: '#5c4938',
    inkHex: '#1c140d',
    accentHex: '#c2410c',
    bloomStrength: 0.42,
    posterizeFps: 0,
    captionMode: 'shorts_bold',
    musicStyle: 'cinematic_rise',
    references: [
      'https://www.youtube.com/shorts/bWVInx31YCc',
      'https://www.youtube.com/shorts/VgjOg5IciqE',
      'https://www.youtube.com/shorts/u3DRph6VJGo',
    ],
    directorRules:
      'Instant high-stakes true-story hook -> rapid 1.5-2.5s visual cuts -> multi-plane Z-depth ink-wash caricature staging in warm sepia/teal lighting -> dramatic payoff.',
  },
  'video-all-answers-science-paradox': {
    id: 'video-all-answers-science-paradox',
    name: 'All Answers (Blueprint Paradox)',
    shortLabel: 'All Answers',
    category: '2d_blueprint',
    use3D: false,
    renderMode: 'blueprint_2d',
    characterMode: 'monoline_icon',
    skyTopHex: 0x080b1e,
    skyHorizonHex: 0x17244b,
    groundHex: '#080b1e',
    inkHex: '#e2e8f0',
    accentHex: '#eda355',
    bloomStrength: 0,
    posterizeFps: 0,
    captionMode: 'blueprint_mono',
    musicStyle: 'synth_pulse',
    references: [
      'https://www.youtube.com/watch?v=iuJF3pib56U',
      'https://www.youtube.com/shorts/xAFDEoCjark',
      'https://www.youtube.com/shorts/SNTF4ooQAn4',
    ],
    directorRules:
      'Impossible-sounding paradox hook on Frame 0 -> setup constraints -> "intuitive trap" live failure -> step-by-step visual proof with tabular-nums counters, #EDA355 amber insight, #E5555B red trap, and #5EEAD4 mint proof.',
  },
  'video-cgp-grey-stickman-essay': {
    id: 'video-cgp-grey-stickman-essay',
    name: 'CGP Grey (Stickman Essay)',
    shortLabel: 'CGP Grey',
    category: '2d_essay',
    use3D: false,
    renderMode: 'essay_2d',
    characterMode: 'stick_figure_cgp',
    skyTopHex: 0xb4b4b4,
    skyHorizonHex: 0xb8b8b8,
    groundHex: '#94a3b8',
    inkHex: '#0f172a',
    accentHex: '#dc2626',
    bloomStrength: 0,
    posterizeFps: 0,
    captionMode: 'editorial_pill',
    musicStyle: 'none',
    references: [
      'https://www.youtube.com/watch?v=m4O0Z6B08Ow',
      'https://www.youtube.com/watch?v=HSRmfNDk87s',
      'https://www.youtube.com/watch?v=58SrtQNt4YE',
    ],
    directorRules:
      'Direct curiosity premise -> why weird system exists -> Option 1 / Option 2 escalation -> rapid 1-3s snap-cuts with crisp stick-figure hosts (glasses), pull-down slide headers, bar charts, and dry irony.',
  },
  'video-vox-editorial-explainer': {
    id: 'video-vox-editorial-explainer',
    name: 'Vox (Editorial Mixed-Media)',
    shortLabel: 'Vox Editorial',
    category: '2d_editorial',
    use3D: false,
    renderMode: 'vox_2d',
    characterMode: 'bean_puppet',
    skyTopHex: 0xf6f2e9,
    skyHorizonHex: 0xe7e1d3,
    groundHex: '#d6cfc2',
    inkHex: '#1c1917',
    accentHex: '#fff200',
    bloomStrength: 0,
    posterizeFps: 12,
    captionMode: 'vox_highlight',
    musicStyle: 'minimal_piano',
    references: [
      'https://www.youtube.com/watch?v=uK_1UiwTANw',
      'https://www.youtube.com/watch?v=OPInvKC5zRc',
      'https://www.youtube.com/watch?v=r0750q5e-Us',
    ],
    directorRules:
      'Journalistic cold open -> thesis -> evidence-stacking acts on warm newsprint #F6F2E9 canvas with yellow #FFF200 highlighter swipes, archival collage cutouts, animated charts/maps, and closing synthesis.',
  },
  'video-minutephysics-whiteboard-doodle': {
    id: 'video-minutephysics-whiteboard-doodle',
    name: 'MinutePhysics (Whiteboard)',
    shortLabel: 'MinutePhysics',
    category: '2d_whiteboard',
    use3D: false,
    renderMode: 'whiteboard_2d',
    characterMode: 'stick_figure_cgp',
    skyTopHex: 0xf5f4ef,
    skyHorizonHex: 0xefefe9,
    groundHex: '#efefe9',
    inkHex: '#1c1c1c',
    accentHex: '#2563eb',
    bloomStrength: 0,
    posterizeFps: 0,
    captionMode: 'whiteboard_ink',
    musicStyle: 'minimal_piano',
    references: [
      'https://www.youtube.com/watch?v=tmNXKqeUtJM',
      'https://www.youtube.com/watch?v=xgFKxFX3IwY',
      'https://www.youtube.com/watch?v=5qYRfCnIITk',
    ],
    directorRules:
      'Generous clean paper whitespace (#F5F4EF) -> chunky felt-tip black marker doodles (#1C1C1C) with sparse Sharpie Blue #2563EB, Orange #EA580C, Green #16A34A, Red #DC2626 diagrams -> clear physics explanation.',
  },
  'video-paint-explainer-comic-listicle': {
    id: 'video-paint-explainer-comic-listicle',
    name: 'Paint Explainer (Meme Comic)',
    shortLabel: 'Paint Comic',
    category: '2d_comic',
    use3D: false,
    renderMode: 'paint_comic_2d',
    characterMode: 'meme_comic',
    skyTopHex: 0xffffff,
    skyHorizonHex: 0xf8fafc,
    groundHex: '#e2e8f0',
    inkHex: '#000000',
    accentHex: '#ef4444',
    bloomStrength: 0,
    posterizeFps: 0,
    captionMode: 'comic_banner',
    musicStyle: 'upbeat_bounce',
    references: [
      'https://www.youtube.com/watch?v=4cjR90xjd3o',
      'https://www.youtube.com/watch?v=G_Nhqv2A-vk',
      'https://www.youtube.com/watch?v=JEmJ2JF3UQo',
    ],
    directorRules:
      'Stark white canvas + persistent top banner title + thin stick bodies topped with oversized expressive MS-Paint / meme heads (smug, horrified, scheming) and rapid punchy visual gags.',
  },
  'video-aimkid-rubber-hose-cartoon': {
    id: 'video-aimkid-rubber-hose-cartoon',
    name: 'aimkid (Rubber-Hose 2D)',
    shortLabel: 'aimkid Cartoon',
    category: '2d_cartoon',
    use3D: false,
    renderMode: 'rubber_hose_2d',
    characterMode: 'rubber_hose',
    skyTopHex: 0x3a1f6e,
    skyHorizonHex: 0x7ce8ff,
    groundHex: '#ffe047',
    inkHex: '#090d16',
    accentHex: '#ff6bce',
    bloomStrength: 0.35,
    posterizeFps: 15,
    captionMode: 'shorts_bold',
    musicStyle: 'upbeat_bounce',
    references: [
      'https://www.youtube.com/watch?v=u3k294XXgR8',
      'https://www.youtube.com/watch?v=pIbGTG9NCg4',
      'https://www.youtube.com/watch?v=hsKV_jdd5PM',
    ],
    directorRules:
      'Beat-locked kinetic physical comedy (1.5-3s gags) -> pop-candy neon-pastel palette swaps (#FFE047, #EF3E4A, #FF6BCE, #7CE8FF, #3A1F6E) -> hyper-elastic squash/stretch rubber-hose characters & curved fisheye backgrounds.',
  },
  'video-mythic-shadow-puppet-theater': {
    id: 'video-mythic-shadow-puppet-theater',
    name: 'Maya Effects (Shadow Puppet)',
    shortLabel: 'Shadow Puppet',
    category: '2.5d_theater',
    use3D: false,
    renderMode: 'shadow_puppet_25d',
    characterMode: 'shadow_puppet',
    skyTopHex: 0x18120b,
    skyHorizonHex: 0xd6a65c,
    groundHex: '#261a0e',
    inkHex: '#0c0804',
    accentHex: '#f59e0b',
    bloomStrength: 0.5,
    posterizeFps: 0,
    captionMode: 'mythic_gold',
    musicStyle: 'epic_drive',
    references: [
      'https://www.youtube.com/shorts/3nSA6cCnwqY',
      'https://www.youtube.com/shorts/1SX68MS6bHc',
      'https://www.youtube.com/shorts/0u2_fzJv3j4',
    ],
    directorRules:
      'Backlit oil-lamp parchment theater (#18120B to #D6A65C glow) -> articulated shadow-puppets with visible brass-pin joints & hanging control rods -> flickering diya embers & mythic storytelling payoff.',
  },
  'video-ghibli-anime-cooking-asmr': {
    id: 'video-ghibli-anime-cooking-asmr',
    name: 'Desi Ghibli (Warm Anime ASMR)',
    shortLabel: 'Ghibli ASMR',
    category: '2d_anime',
    use3D: false,
    renderMode: 'ghibli_2d',
    characterMode: 'bean_puppet',
    skyTopHex: 0x2e5b6b,
    skyHorizonHex: 0xf6a93b,
    groundHex: '#4a3525',
    inkHex: '#2c1e16',
    accentHex: '#ffd875',
    bloomStrength: 0.45,
    posterizeFps: 0,
    captionMode: 'clay_soft',
    musicStyle: 'minimal_piano',
    references: [
      'https://www.youtube.com/watch?v=lujyaZ5Gqhg',
      'https://www.youtube.com/watch?v=l6FCkbk5wug',
      'https://www.youtube.com/watch?v=VVaBZSUobu4',
    ],
    directorRules:
      'Cool misty exterior blues (#2E5B6B) contrasting with glowing amber kerosene lantern & warm kitchen flames (#F6A93B, #E05328) -> calm tactile steps, rising steam wisps, and cozy sensory atmosphere.',
  },
};

export const STYLE_BIBLE_LIST = Object.values(STYLE_BIBLES);

/**
 * Returns the locked Style Bible entry for any skill ID (accepts legacy aliases cleanly).
 * @param {string} [styleSkillId]
 */
export function getStyleBible(styleSkillId = DEFAULT_STYLE_SKILL_ID) {
  const key = String(styleSkillId || '').trim();
  if (STYLE_BIBLES[key]) return STYLE_BIBLES[key];
  const normalized = key.toLowerCase();
  const byShort = STYLE_BIBLE_LIST.find(
    (b) =>
      b.id === normalized ||
      b.shortLabel.toLowerCase() === normalized ||
      b.renderMode === normalized
  );
  return byShort || STYLE_BIBLES[DEFAULT_STYLE_SKILL_ID];
}

/**
 * Automatically selects the best-fitting Style Bible from the 16 installed All-Skills
 * based on story/script keywords. Falls back to DEFAULT_STYLE_SKILL_ID.
 * @param {string} [text]
 */
export function inferBestStyleForScript(text = '') {
  const s = String(text || '').toLowerCase();
  if (!s.trim()) return STYLE_BIBLES[DEFAULT_STYLE_SKILL_ID];

  const rules = [
    [/\b(cook|cooking|ramen|soup|kitchen|recipe|asmr|monsoon|tea|bakery|noodle|food)\b/, 'video-ghibli-anime-cooking-asmr'],
    [/\b(myth|folklore|legend|ramayana|mahabharata|temple|shadow puppet|folk|ancient god|demon)\b/, 'video-mythic-shadow-puppet-theater'],
    [/\b(paradox|probability|math|riddle|puzzle|monty hall|birthday|infinite|logic)\b/, 'video-all-answers-science-paradox'],
    [/\b(crime|heist|murder|detective|investigation|spy|mystery|secret|missing|dossier|noir)\b/, 'video-fern-3d-noir-documentary'],
    [/\b(engine|gear|turbine|piston|clockwork|reactor|cutaway|inside a|how .* works|mechanism)\b/, 'video-engineered-within-3d-cutaway'],
    [/\b(bridge|dam|tunnel|crane|transformer|substation|civil|grid|electricity|voltage|hydraulic)\b/, 'video-three-d-series-civil-physics'],
    [/\b(human body|what happens if|organ|bone|surgery|venom|poison|bite|parasite|virus|physics)\b/, 'video-zack-d-3d-explainer'],
    [/\b(clay|claymation|stop.?motion|plasticine)\b/, 'video-guldies-claymation-stopmotion'],
    [/\b(roblox|blocky|minecraft|faction|kingdom|guild|server|town war)\b/, 'video-pixelatepast-blocky-storytime'],
    [/\b(whiteboard|doodle|marker|gravity|quantum|atom|relativity|magnet)\b/, 'video-minutephysics-whiteboard-doodle'],
    [/\b(border|country|flag|voting|election|airline|time zone|map|nation|essay)\b/, 'video-cgp-grey-stickman-essay'],
    [/\b(news|economy|housing|media|journalism|policy|market|inflation|chart)\b/, 'video-vox-editorial-explainer'],
    [/\b(tier list|ranking|types of|every .* explained|meme|wojak|listicle|top \d+)\b/, 'video-paint-explainer-comic-listicle'],
    [/\b(rubber.?hose|cartoon|slapstick|dance|musical|retro|arcade)\b/, 'video-aimkid-rubber-hose-cartoon'],
    [/\b(true story|expedition|survivor|shipwreck|historical|ww2|19th century|archive)\b/, 'video-zelva-25d-parallax-story'],
  ];

  for (const [rx, id] of rules) {
    if (rx.test(s) && STYLE_BIBLES[id]) {
      return STYLE_BIBLES[id];
    }
  }
  return STYLE_BIBLES[DEFAULT_STYLE_SKILL_ID];
}
