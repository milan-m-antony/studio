import {
  extractActionsFromDrawCode,
  getAssetCatalog,
  getRagReferenceAssetIds,
} from '../assets/assetRegistry.js';

/**
 * Inspects an asset's drawCode & metadata to summarize its vector cutout & Lit 3D techniques,
 * formatting style, depth cues, and supported actions.
 */
export function analyzeAssetCodeFeatures(asset) {
  const code = String(asset?.drawCode || '').trim();
  const lines = code ? code.split(/\r?\n/).length : 0;
  const actions = extractActionsFromDrawCode(code);
  const supported = Array.isArray(asset?.supportedActions) && asset.supportedActions.length > 0
    ? asset.supportedActions
    : actions;

  const isModuleFormat =
    /\bexport\s+default\b/.test(code) || /(?:^|\n)\s*(?:export\s+)?function\s+draw\s*\(/m.test(code);
  const usesGradients = /createLinearGradient|createRadialGradient/.test(code);
  const usesCurves = /bezierCurveTo|quadraticCurveTo/.test(code);
  const usesYaw25d = /\b(yawDeg|yawRad|cosYaw|sinYaw|viewFacing)\b/.test(code);
  const usesGlow = /\b(glowCtx|drawRimLight)\b/.test(code);
  const usesMotionHelpers = /\b(spring|tween|noise1D|actionProgress)\b/.test(code);
  const usesParallax = /\bcamX\b/.test(code);
  const usesClipOrShadow = /\b(clip|shadowBlur|ellipse)\b/.test(code);
  const usesCutoutInk = /#1c1917|#0f172a/.test(code) && /roundRect|lineWidth/.test(code);
  const usesFacialActing = /\b(eyeStyle|blink|brow|mouth|smirk|laugh|tear|sweat)\b/i.test(code);
  const usesFlipMirror = /\bflipX\b|scale\(-1,\s*1\)/.test(code);

  const techniques = [];
  if (usesCutoutInk) techniques.push('bold #1c1917 cartoon ink outlines & clean rounded vector capsules');
  if (usesFacialActing) techniques.push('live facial acting (blinking, brow/mouth expression states)');
  if (usesFlipMirror) techniques.push('flipX horizontal mirroring (orientation-safe directional props)');
  if (usesGradients) techniques.push('layered linear/radial gradients');
  if (usesCurves) techniques.push('bezier/quadratic sculpted contours');
  if (usesYaw25d) techniques.push('directional facing projection (yawDeg/cosYaw/sinYaw)');
  if (usesGlow) techniques.push('emissive bloom & rim-lighting via glowCtx/drawRimLight');
  if (usesMotionHelpers) techniques.push('motion easing / actionProgress phasing');
  if (usesParallax) techniques.push('camera parallax depth (camX)');
  if (usesClipOrShadow && techniques.length < 4) techniques.push('ground shadows & crisp clip silhouettes');

  return {
    id: asset?.id || '',
    name: asset?.name || 'Reference Asset',
    role: asset?.assetRole || 'equipment',
    anchor: asset?.anchor || 'groundWorld',
    gripType: asset?.gripType || '',
    category: asset?.category || '',
    subCategory: asset?.subCategory || '',
    format: isModuleFormat ? 'module_export' : 'cutout_vector',
    actions: Array.from(new Set(supported.map((a) => String(a).trim()).filter(Boolean))),
    lineCount: lines,
    techniques,
  };
}

/**
 * Resolves and analyzes Starred reference assets matching the requested role
 * (falling back cleanly to rich Library samples if no assets are starred yet).
 */
export function selectAndAnalyzeStarredReferences(role = 'character', options = {}) {
  const catalog = Array.isArray(options.catalog) ? options.catalog : getAssetCatalog();
  const starredList = Array.isArray(options.starredIds) ? options.starredIds : getRagReferenceAssetIds();
  const starredSet = new Set(starredList);
  const maxExamples = Math.max(1, Math.min(3, Number(options.maxExamples) || 2));

  const validCandidates = catalog.filter(
    (a) =>
      a &&
      typeof a.drawCode === 'string' &&
      a.drawCode.trim().length >= 220 &&
      !a.drawCode.includes('data:image/')
  );

  const starredMatches = validCandidates.filter((a) => starredSet.has(a.id));
  const usedStarred = starredMatches.length > 0;
  const pool = usedStarred ? starredMatches : validCandidates;

  const scored = pool.map((asset) => {
    const analysis = analyzeAssetCodeFeatures(asset);
    let score = 0;
    if (asset.assetRole === role) score += 200;
    if (starredSet.has(asset.id)) score += 120;
    if (asset.isCustom) score += 25;
    score += analysis.techniques.length * 10;
    score += Math.min(18, analysis.actions.length * 3);
    if (analysis.lineCount >= 40 && analysis.lineCount <= 220) score += 15;
    return { asset, analysis, isStarred: starredSet.has(asset.id), score };
  });

  scored.sort((a, b) => b.score - a.score);

  const picked = [];
  const seen = new Set();
  for (const item of scored) {
    const key = String(item.asset.name || item.asset.id).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(item);
    if (picked.length >= maxExamples) break;
  }

  return {
    usedStarred,
    starredCount: starredMatches.length,
    sameRoleStarredCount: starredMatches.filter((a) => a.assetRole === role).length,
    references: picked.map(({ asset, analysis, isStarred }) => {
      const charLimit = isStarred ? 3200 : 2000;
      const codeSnippet = String(asset.drawCode || '')
        .trim()
        .slice(0, charLimit);
      return {
        ...analysis,
        isStarred,
        codeSnippet,
      };
    }),
  };
}

function formatReferenceSection(refSummary, role) {
  if (!refSummary.references || refSummary.references.length === 0) {
    return [
      'REFERENCE STYLE GUIDE:',
      `- No custom code examples available yet for "${role}". Use crisp Cutout Vector Canvas paths with bold #1c1917 outlines (3.5*scale), cel shading, and spring/overshoot motion for Three.js CanvasTexture mounting.`,
    ].join('\n');
  }

  const headerLabel = refSummary.usedStarred
    ? `LEARNED FROM YOUR STARRED REFERENCE ASSETS (${refSummary.starredCount} starred total, prioritizing "${role}"):`
    : `STUDIO LIBRARY STYLE EXAMPLES (Star your favorite assets in Library to prioritize them here):`;

  const summaries = refSummary.references.map((r, i) => {
    const tag = r.isStarred ? 'STARRED' : 'LIBRARY';
    const actText = r.actions.length > 0 ? r.actions.join(', ') : 'Idle';
    const techText = r.techniques.length > 0 ? r.techniques.join(', ') : 'Canvas 2D vector primitives';
    return `${i + 1}. [${tag}] "${r.name}" (${r.role} | anchor: ${r.anchor} | ${r.lineCount} lines)
   - Actions implemented: ${actText}
   - Vector & Rigging Techniques: ${techText}`;
  });

  const codeBlocks = refSummary.references.map(
    (r) =>
      `// Reference Example: ${r.name} (${r.role}, actions: ${r.actions.join(', ') || 'Idle'})\n${r.codeSnippet}`
  );

  return [
    headerLabel,
    ...summaries,
    '',
    'STUDY THE ANATOMY, LAYER ORDER, COLOR PALETTE, AND ACTION STRUCTURE OF THESE EXAMPLES:',
    ...codeBlocks,
  ].join('\n');
}

const ROLE_PLACEHOLDERS = {
  character:
    '[DESCRIBE THE CHARACTER PUPPET — e.g. "OverSimplified-style Roman Engineer Pill-Body Bean Puppet with brass compass, bronze apron, wide eyes, squinting glare, and spring-bouncing helmet"]',
  equipment:
    '[DESCRIBE THE EQUIPMENT / WEAPON / PROP — e.g. "Revolver six-shooter with bold #1c1917 ink outlines, brass cylinder, flipX-safe barrel & muzzle recoil spark" or "Ancient wooden potter wheel"]',
  background:
    '[DESCRIBE THE BACKGROUND OR BLUEPRINT CUTAWAY — e.g. "#1d4ed8 Blue Blueprint X-Ray cutaway with 60px white grid and rotating wheel-axle cross-section" or "Lit sunlit Roman workshop courtyard"]',
  overlay:
    '[DESCRIBE THE OVERLAY / FX — e.g. "Cartoon BANG! starburst + 1-frame amber impact flash" or "Drifting sunlit dust motes and speed lines leaving bottom caption safe-zone y < 1440 clear"]',
};

const ROLE_ARCHITECTURE_GUIDE = {
  character: (opts) => `HOW STUDIO EXECUTES CHARACTER ASSETS (LIT 3D STAGE + CANVASTEXTURE BEAN PUPPET):
- Execution: Studio executes \`renderCustomSceneLayer(ctx, asset, env)\` onto a transparent offscreen 2D \`<canvas>\` mounted as a \`THREE.CanvasTexture\` billboard inside our lit Three.js 3D world (\`alphaTest: 0.4\`, \`castShadow: true\` under \`DirectionalLight\` \`PCFSoftShadowMap\`).
- Coordinate System: Origin \`(0, 0)\` is GROUND FEET at center. Draw UPWARD into negative Y (boots at \`0\`, pill capsule torso around \`-35..-110 * scale\`, oversized round/oval head centered around \`-125 * scale\`). Keep background 100% transparent so \`alphaTest: 0.4\` casts crisp 3D shadows!
- Aesthetic: **"Pill-Body / Bean-Character 2D Rigged Puppet"** (OverSimplified / Cyanide & Happiness / Edutainment Shorts style):
  * Bold ink outlines (\`strokeStyle = '#1c1917'\`, \`lineWidth = 4 * scale\`, \`lineCap = 'round'\`, \`lineJoin = 'round'\`), clean opaque cel fills (NO soft translucent fringes near edges due to \`alphaTest: 0.4\`).
  * 2-joint articulated stick arms (\`shoulder -> elbow -> wrist\`) & legs (\`hip -> knee -> ankle\`).
  * Live Facial Acting changing every <= 3s via \`t\` and \`action\`: automatic blink (~3s), animated pupils/eyebrows (\`smug\`, \`raised\`, \`furrowed\`, \`laugh\`), jaw/mouth states (\`talk\`, \`laugh\`, \`scream\`, \`open_o\`, \`smirk\`), plus spring overshoot entrances/hat-pops (\`actionProgress\`).
- Orientation Safety: Face RIGHT (\`+X\`) by default; Studio mirrors cleanly via \`flipX\` (\`scale(-1, 1)\`), never upside down!
- Tailored Actions (\`// @actions: ...\`): Declare ONLY actions this puppet genuinely animates cleanly (e.g., \`// @actions: Idle, Walk, Laugh, Shock, Aim, Shoot, Hop\`).${opts.anchor ? `\n- Anchor Hint: ${opts.anchor}` : ''}`,

  equipment: (opts) => `HOW STUDIO EXECUTES EQUIPMENT / WEAPON / PROP ASSETS (CUTOUT VECTOR + 3D STAGE):
- Execution: Studio calls \`renderCustomAssetAtAnchor(ctx, asset, anchors, env)\` in \`assets.js\`.
- Origin & Orientation:
  - \`(0, 0)\` is the selected anchor (\`${opts.anchor || 'primaryGrip'}\`):
    * \`primaryGrip\` / \`supportGrip\`: wrist/hand center. Draw grip at \`(0, 0)\`, barrel/blade pointing RIGHT (\`+X\`). Studio mirrors left via \`flipX\` — NEVER rotate directional weapons 180° upside down!
    * \`headWorld\` / \`torsoWorld\`: outlined Cutout hat/helmet/badge/cape around joint center with optional spring bounce.
    * \`groundWorld\`: ground prop (wooden cart, bottle, anvil, wheel-on-axle, barrel, coffin, chalkboard) resting at \`(0, 0)\` extending UP into negative \`Y\`.
- Visual Craft: Bold \`#1c1917\` ink outlines (\`3.5 * scale\` to \`5 * scale\`), sharp opaque cel fills, clean recoil/muzzle flash or anticipation/overshoot snap driven by \`act\` and \`recoilPulse\`.
- If a static prop has no motion states, declare \`// @actions: none\`.${opts.gripType ? `\n- Grip Type: ${opts.gripType}` : ''}`,

  background: () => `HOW STUDIO EXECUTES CUSTOM BACKGROUNDS & #1d4ed8 BLUEPRINT X-RAY CUTAWAYS:
- Note: Standard Western, Castle, Workshop, City, and Forest sets already render natively as lit Three.js 3D worlds! Use custom background code primarily for bespoke historical locations OR interactive **#1d4ed8 Blue Blueprint X-Ray** cutaways (\`60 * scale\` white schematic grid lines).
- Hyperscale Overshoot Bounds: Draw from \`-width * 0.45\` to \`width * 1.45\` and \`-height * 0.35\` to \`height * 1.35\` so dolly zooms, exponential shake decay, and whip-pan cuts never expose borders!
- Schematic / Perspective Layers: Gradient backdrop, crisp vanishing-point perspective OR \`#1d4ed8\` Blueprint technical diagram + highlight arrows/callouts kept safely above \`y = 1440\` (\`0..1360\` on \`1080×1920\`).
- Declare \`// @actions: Static, Pan\`.`,

  overlay: () => `HOW STUDIO EXECUTES TRANSPARENT CUTOUT / IMPACT FX OVERLAYS:
- Execution: Studio composites overlays cleanly in screen-space AFTER the Lit 3D WebGL stage renders (\`0..width\`, \`0..height\`).
- Strict Transparency & Safe-Zone Rule: NEVER fill an opaque background rectangle! Draw sharp transparent vector effects (1-frame white/amber impact flash radial bursts, comic \`BANG!\` / \`POW!\` starbursts, shatter shards, sweat/tear droplets, weather streaks, or blueprint schematic arrows) keeping the bottom YouTube Shorts caption zone (\`y >= 1440\` on \`1080×1920\`) uncluttered!
- Declare \`// @actions: Light, Burst, Storm, Pulse\`.`,
};

/**
 * Generates a role-specific, Starred-reference-aware external AI prompt
 * tailored for Equipment, Character, Background, Overlay/FX, or 3D Three.js assets.
 */
export function buildAssetChatPrompt({
  role = 'character',
  assetName = '',
  description = '',
  anchor = '',
  gripType = '',
  category = '',
  subCategory = '',
  catalog = null,
  starredIds = null,
  is3D = false,
} = {}) {
  const normalizedRole =
    role === 'character' || role === 'background' || role === 'overlay' ? role : 'equipment';

  if (is3D) {
    const cleanTarget3D =
      String(description || '').trim() ||
      String(assetName || '').trim() ||
      ROLE_PLACEHOLDERS[normalizedRole === 'character' ? 'character' : 'equipment'];
    return [
      `Create a detailed Studio 3D Three.js procedural ${normalizedRole === 'character' ? 'Character' : 'Equipment/Prop'} script.`,
      '',
      `TARGET ASSET:`,
      cleanTarget3D,
      assetName ? `Asset Name: ${assetName}` : '',
      '',
      'STUDIO 3D RUNTIME SCOPE:',
      'Variables & helpers already in scope (DO NOT import or redeclare):',
      'THREE, root (THREE.Group), action (lowercase string), t (seconds), scale,',
      'makeMat(hex, glow=0, roughness=0.45, metalness=0.12),',
      'addBox(x,y,z, w,h,d, hex, glow=0), addSphere(x,y,z, r, hex, glow=0),',
      'addCylinder(x,y,z, rTop,rBot,h, hex, glow=0), addCone(x,y,z, r,h, hex, glow=0),',
      'addTorus(x,y,z, r,tube, hex, glow=0), addCapsule(x,y,z, r,len, hex, glow=0),',
      'addPoly([[x0,y0],...], depth, z, hex, glow=0)',
      '- Floor center is (0, 0, 0), Y+ is UP (~0.8m-1.6m tall). Add all meshes to `root`.',
      '- Declare `// @actions: Idle, ...` and optionally `return (time, act) => { ... };` for 60 FPS live animation.',
      '- Output ONLY raw executable JS (no markdown code fences or prose).',
    ]
      .filter(Boolean)
      .join('\n');
  }

  const refSummary = selectAndAnalyzeStarredReferences(normalizedRole, {
    catalog,
    starredIds,
    maxExamples: 2,
  });

  const targetDesc =
    String(description || '').trim() ||
    (String(assetName || '').trim() ? `Create "${String(assetName).trim()}" in bold Cutout Vector + Lit 3D Studio style.` : ROLE_PLACEHOLDERS[normalizedRole]);

  const roleGuide = ROLE_ARCHITECTURE_GUIDE[normalizedRole]({ anchor, gripType });
  const referenceBlock = formatReferenceSection(refSummary, normalizedRole);

  const suggestedCategory =
    category ||
    (normalizedRole === 'character'
      ? 'Characters'
      : normalizedRole === 'background'
      ? 'Backgrounds'
      : normalizedRole === 'overlay'
      ? 'Effects'
      : 'Props');
  const suggestedAnchor =
    anchor || (normalizedRole === 'equipment' ? 'primaryGrip' : 'groundWorld');

  const metadataBlock = [
    '/**',
    ` * @name ${assetName.trim() || (normalizedRole === 'character' ? 'Hero Character' : normalizedRole === 'background' ? 'Cinematic Backdrop' : normalizedRole === 'overlay' ? 'Atmospheric FX' : 'Custom Gear')}`,
    ` * @description Concise 1-sentence Cutout Vector & Lit 3D motion summary of this ${normalizedRole} asset.`,
    ` * @role ${normalizedRole}`,
    ` * @category ${suggestedCategory}`,
    subCategory ? ` * @subCategory ${subCategory}` : '',
    normalizedRole === 'equipment' ? ` * @anchor ${suggestedAnchor}` : ' * @anchor groundWorld',
    normalizedRole === 'equipment' && gripType ? ` * @gripType ${gripType}` : '',
    normalizedRole === 'background'
      ? ' * @actions Static, Pan'
      : normalizedRole === 'overlay'
      ? ' * @actions Light, Burst, Storm, Pulse'
      : normalizedRole === 'character'
      ? ' * @actions Idle, Walk, Run, Fly, Punch, Kick, Heat_Vision'
      : ' * @actions Idle, Use',
    ` * @tags cutout, vector, ${normalizedRole}, detailed`,
    ' */',
    '// @format: cutout_vector',
  ]
    .filter(Boolean)
    .join('\n');

  const roleTitle =
    normalizedRole === 'character'
      ? 'Character'
      : normalizedRole === 'background'
      ? 'Background / Blueprint'
      : normalizedRole === 'overlay'
      ? 'Overlay / FX'
      : 'Equipment / Prop';

  return [
    `Act as an expert HTML5 Canvas Cutout Vector & Motion Graphics Artist for Studio ("2D Cartoon in a Lit 3D World" / OverSimplified / Animated Edutainment Shorts style).`,
    `Generate production-ready JavaScript Canvas drawing code for a **${roleTitle}** asset with crisp #1c1917 ink outlines, cel shading, and spring/anticipation motion.`,
    '',
    '1. WHAT TO CREATE:',
    targetDesc,
    '',
    '2. ' + roleGuide,
    '',
    '3. ' + referenceBlock,
    '',
    '4. STRICT OUTPUT CONTRACT (SO CODE PASTES DIRECTLY INTO STUDIO SANDBOX WITHOUT ERRORS):',
    '- Output ONLY executable top-level JavaScript statements (NO markdown ``` fences, NO explanations before or after, NO outer function() wrapper).',
    '- Begin with these exact Studio metadata comment headers customized for the asset:',
    metadataBlock,
    '- Do NOT redeclare variables Studio already injects into scope (`const ctx`, `let t`, `const scale`, `const action`, `const width`, `const height`, `const groundY`, `const camX`, `const state`, `const anchors`, `const recoilPulse`, `const helpers`). Use distinct local variable names such as `const act = String(action || "idle").toLowerCase();`.',
    '- Wrap every transform/style block inside balanced `ctx.save();` and `ctx.restore();`.',
    '- Ensure deterministic rendering (compute everything purely from `t`, `camX`, `action`, `scale` — never `Math.random()`).',
  ].join('\n');
}
