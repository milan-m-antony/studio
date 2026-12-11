import {
  extractActionsFromDrawCode,
  getAssetCatalog,
  getRagReferenceAssetIds,
} from '../assets/assetRegistry.js';

/**
 * Inspects an asset's drawCode & metadata to summarize its 2.5D techniques,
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

  const techniques = [];
  if (usesGradients) techniques.push('layered linear/radial gradients');
  if (usesCurves) techniques.push('bezier/quadratic sculpted contours');
  if (usesYaw25d) techniques.push('2.5D turntable yaw projection (yawDeg/cosYaw/sinYaw)');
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
    format: isModuleFormat ? 'module_export' : 'layered_25d_body',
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
      `- No custom code examples available yet for "${role}". Use sculpted 2.5D Canvas paths, multi-stop gradients, dark #0f172a ink outlines (1.4*scale), rim lighting, and clean procedural motion.`,
    ].join('\n');
  }

  const headerLabel = refSummary.usedStarred
    ? `LEARNED FROM YOUR STARRED REFERENCE ASSETS (${refSummary.starredCount} starred total, prioritizing "${role}"):`
    : `STUDIO LIBRARY STYLE EXAMPLES (Star your favorite assets in Library to prioritize them here):`;

  const summaries = refSummary.references.map((r, i) => {
    const tag = r.isStarred ? 'STARRED' : 'LIBRARY';
    const actText = r.actions.length > 0 ? r.actions.join(', ') : 'Idle';
    const techText = r.techniques.length > 0 ? r.techniques.join(', ') : 'Canvas 2D primitives';
    return `${i + 1}. [${tag}] "${r.name}" (${r.role} | anchor: ${r.anchor} | ${r.lineCount} lines)
   - Actions implemented: ${actText}
   - 2.5D Techniques detected: ${techText}`;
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
    '[DESCRIBE THE CHARACTER YOU WANT — e.g. "Superman superhero side-profile with muscular navy suit, flowing crimson cape, red boots, S-shield emblem & heat-vision eye beam"]',
  equipment:
    '[DESCRIBE THE EQUIPMENT / WEAPON / PROP — e.g. "Kryptonian energy plasma rifle with glowing cobalt barrel" or "Sci-fi alien energy harvester monolith prop"]',
  background:
    '[DESCRIBE THE BACKGROUND SCENE YOU NEED — e.g. "Metropolis bright morning skyline with glass skyscrapers, suspension bridge, parallax clouds and paved street"]',
  overlay:
    '[DESCRIBE THE OVERLAY / WEATHER / FX YOU NEED — e.g. "Flying solar embers and golden atmospheric glow sparks" or "Heavy rain storm with occasional sky lightning"]',
};

const ROLE_ARCHITECTURE_GUIDE = {
  character: (opts) => `HOW STUDIO EXECUTES CHARACTER ASSETS (2.5D STAGE ENGINE):
- Execution: Studio calls \`renderCustomSceneLayer(ctx, asset, env)\` inside \`timeline.js\`.
- Coordinate System: Origin \`(0, 0)\` is GROUND FEET at center. Draw UPWARD into negative Y (~ \`-72 * scale\` to \`-98 * scale\` tall) so characters fit properly inside frame alongside ground/camera shots.
- Orientation: MUST face **RIGHT (+X)** in 2.5D side-profile (NEVER draw a flat straight-on front stick/T-pose unless reacting to \`yawDeg\`).
- Runtime Scope Injected Automatically:
  \`ctx, scale, t (seconds), action (lowercase string), state, anchors, glowCtx, spring, tween, noise1D, drawRimLight, helpers\`
  - Use \`const act = String(action || state?.action || 'idle').toLowerCase();\`
  - \`state.actionProgress\` / \`helpers.actionProgress\` gives \`0..1\` phase inside sequential choreography steps (great for anticipation -> impact -> recovery in Punch, Kick, Heat_Vision, Fly!).
  - \`helpers.progress\` gives a continuous \`0..1\` loop cycle.
- 2.5D Turntable Awareness:
  - Do NOT reference \`yawDeg/cosYaw/sinYaw\` unless you explicitly project left/front/back shifts from them; when omitted, Studio automatically handles horizontal facing flip & foreshortening cleanly.
- Layered 2.5D Render Order (70-150 lines recommended):
  1. Soft ground contact shadow \`ellipse(0, 1.5*scale, ...)\`
  2. Far-side leg & arm (darker shading for depth separation)
  3. Flowing cape / scarf / tail behind torso using \`bezierCurveTo\` / \`quadraticCurveTo\` + wind wave from \`t\`
  4. Sculpted muscular/armored torso, emblem, belt & multi-layer side-profile head (ear, hair, brow, sclera/iris/pupil eye) with linear/radial gradients and \`#0f172a\` ink outlines (\`1.4 * scale\`)
  5. Near-side arm, knee/boot & shoulder pauldron highlights
  6. Optional \`glowCtx\` emissive layer (eye beams on \`heat_vision\`, aura on \`fly\`, weapon spark on \`punch\`/\`kick\`)
- Tailored Actions: Match what this character actually does cleanly via \`// @actions: ...\`:
  - Superhero (e.g. Superman): \`Idle, Walk, Run, Jump, Fly, Punch, Kick, Heat_Vision, Celebrate\`
  - Warrior/Explorer: \`Idle, Walk, Run, Jump, Attack, Guard, Hurt, Celebrate\`
  - Quadruped/Creature: \`Idle, Walk, Run, Jump, Attack\`
  Make EVERY listed action visibly distinct (e.g. horizontal soaring + billowing cape in \`fly\`, fist lunge in \`punch\`, high leg arc in \`kick\`, twin crimson laser beams from eye coordinates in \`heat_vision\`).${opts.anchor ? `\n- Anchor Hint: ${opts.anchor}` : ''}`,

  equipment: (opts) => `HOW STUDIO EXECUTES EQUIPMENT / WEAPON / PROP ASSETS:
- Execution: Studio calls \`renderCustomAssetAtAnchor(ctx, asset, anchors, env)\` in \`assets.js\`.
- Origin & Orientation:
  - \`(0, 0)\` is the selected anchor (\`${opts.anchor || 'primaryGrip'}\`):
    * \`primaryGrip\` / \`supportGrip\`: character's hand grip. Grip handle near \`(0, 0)\`, barrel/blade pointing RIGHT (\`+X\`). Stay inside clip box \`x: -160..160, y: -180..80\` (before \`scale\`).
    * \`headWorld\` / \`torsoWorld\`: worn helmet/hat/cape/armor offset cleanly around the joint center.
    * \`groundWorld\`: standing world prop/machine/structure sitting on ground \`(0, 0)\` extending UP into negative \`Y\`.
- Runtime Scope Injected Automatically:
  \`ctx, scale, t (seconds), action (lowercase string), recoilPulse (0..1), state, anchors, glowCtx, spring, tween, noise1D, drawRimLight, helpers\`
  - Multiply coordinates, radii, and lineWidths by \`scale\`.
  - Use \`const act = String(action || state?.action || 'idle').toLowerCase();\`.
  - Studio already adds recoil kickback for firearms and slash swing rotation for melee names — add bespoke glowing cores, muzzle flares, blade trails, or rotating parts inside your drawCode for \`act === 'fire'\`, \`'slash'\`, \`'glow'\`, or \`recoilPulse > 0.05\`.
  - If a world prop has no motion states, declare \`// @actions: none\`.
- Visual Craft (45-100 lines): Multi-stop metallic/wood/crystal gradients, \`#0f172a\` ink outlines (\`1.5 * scale\`), rivets/bevels, specular highlights, and \`glowCtx\` emissive pass.${opts.gripType ? `\n- Grip Type: ${opts.gripType}` : ''}`,

  background: () => `HOW STUDIO EXECUTES FULL-STAGE 2.5D BACKGROUND ASSETS:
- Execution: Studio calls \`renderCustomSceneLayer(ctx, asset, env)\` BEFORE characters render, filling the entire stage canvas (works in both 9:16 portrait and 16:9 landscape).
- Stage Geometry & Runtime Scope:
  \`ctx, width, height, groundY, camX, t (seconds), scale, action (lowercase string), state, glowCtx, noise1D, helpers\`
  - Sky & far vistas occupy \`y = 0 .. groundY\` (use \`-width * 0.35\` to \`width * 1.35\` horizontal overshoot so camera shakes & zoom pans never expose empty canvas edges).
  - Ground / street / terrain occupies \`y = groundY .. height * 1.25\`.
- Multi-Depth Parallax & Action Support:
  - Derive camera shift cleanly:
    \`const act = String(action || state?.action || 'pan').toLowerCase();\`
    \`const px = act === 'pan' ? (camX || 0) + t * 24 * scale : (camX || 0);\`
  - Build at least 4 separated depth planes:
    1. Atmospheric sky gradient + celestial glow (sun/moon/nebula using \`radialGradient\` + optional \`glowCtx\`)
    2. Far horizon silhouettes/mountains scrolling slowly (\`px * 0.14\`)
    3. Midground landmarks/buildings/trees/lights (\`px * 0.42\`) with atmospheric perspective haze and lit windows/rim accents
    4. Foreground ground surface below \`groundY\` with depth stripes/pavement reflections/foliage tufts (\`px * 0.85\`)
- Metadata Actions: Declare \`// @actions: Static, Pan\`.`,

  overlay: () => `HOW STUDIO EXECUTES FULL-STAGE OVERLAY / WEATHER / FX ASSETS:
- Execution: Studio calls \`renderCustomSceneLayer(ctx, asset, env)\` AFTER backdrop, props, and characters render, layered transparently over \`(0..width, 0..height)\`.
- Runtime Scope:
  \`ctx, width, height, groundY, camX, t (seconds), scale, action (lowercase string), state, glowCtx, noise1D, helpers\`
- Strict Transparency Rule:
  - NEVER fill an opaque background rectangle over the canvas! Everything behind the overlay must stay clearly visible.
  - Use semi-transparent \`rgba(...)\` gradients, alpha particles, weather streaks, lens flares, shockwave rings, or additive \`glowCtx\` glows.
  - Make animations seamless and deterministic as a function of \`t\` (modulo wrap \`((seed + t * speed) % width + width) % width\`).
  - Support distinct intensity/mood actions via \`// @actions: Light, Heavy, Storm, Pulse\` checking \`const act = String(action || 'light').toLowerCase();\`.`,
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
    (String(assetName || '').trim() ? `Create "${String(assetName).trim()}" in rich 2.5D Studio style.` : ROLE_PLACEHOLDERS[normalizedRole]);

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
    ` * @description Concise 1-sentence 2.5D visual & motion summary of this ${normalizedRole} asset.`,
    ` * @role ${normalizedRole}`,
    ` * @category ${suggestedCategory}`,
    subCategory ? ` * @subCategory ${subCategory}` : '',
    normalizedRole === 'equipment' ? ` * @anchor ${suggestedAnchor}` : ' * @anchor groundWorld',
    normalizedRole === 'equipment' && gripType ? ` * @gripType ${gripType}` : '',
    normalizedRole === 'background'
      ? ' * @actions Static, Pan'
      : normalizedRole === 'overlay'
      ? ' * @actions Light, Storm, Pulse'
      : normalizedRole === 'character'
      ? ' * @actions Idle, Walk, Run, Fly, Punch, Kick, Heat_Vision'
      : ' * @actions Idle, Use',
    ` * @tags 2.5d, ${normalizedRole}, detailed`,
    ' */',
    '// @format: layered_25d',
  ]
    .filter(Boolean)
    .join('\n');

  const roleTitle =
    normalizedRole === 'character'
      ? 'Character'
      : normalizedRole === 'background'
      ? 'Background'
      : normalizedRole === 'overlay'
      ? 'Overlay / FX'
      : 'Equipment / Prop';

  return [
    `Act as an expert HTML5 Canvas 2.5D Vector Artist for Studio.`,
    `Generate production-ready JavaScript Canvas drawing code for a **${roleTitle}** asset.`,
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
