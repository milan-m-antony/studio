import {
  extractActionsFromDrawCode,
  getAssetCatalog,
  getRagReferenceAssetIds,
  PUPPET_ACTION_LIBRARY,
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

  const isModernCutoutRef = (asset) => {
    const code = String(asset?.drawCode || '');
    if (!code) return false;
    if (/@format:\s*(?:cutout_25d|layered_25d)\b/i.test(code)) return false;
    if ((asset.assetRole || 'equipment') === 'character' && !/\bviewAngle\b/.test(code)) return false;
    return true;
  };

  const starredMatches = validCandidates.filter((a) => starredSet.has(a.id));
  const usedStarred = starredMatches.length > 0;
  const pool = starredMatches;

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
      const includeCode = isModernCutoutRef(asset);
      const codeSnippet = includeCode
        ? String(asset.drawCode || '').trim().slice(0, charLimit)
        : '';
      return {
        ...analysis,
        isStarred,
        codeSnippet,
      };
    }),
  };
}

function formatReferenceSection(refSummary, role) {
  if (!refSummary.usedStarred || !refSummary.references || refSummary.references.length === 0) {
    return [
      'STYLE & ARCHITECTURE SPEC:',
      `- Build strictly in Studio's Multi-Angle Face Kit Cutout Vector + Lit 3D style for "${role}" (bold #1c1917 outlines, rounded cel capsules, 4 viewing angles cleanly supported).`,
    ].join('\n');
  }

  const headerLabel = `LEARNED FROM YOUR STARRED REFERENCE ASSETS (${refSummary.starredCount} starred total, prioritizing "${role}"):`;

  const summaries = refSummary.references.map((r, i) => {
    const actText = r.actions.length > 0 ? r.actions.join(', ') : 'dynamic code-defined';
    const techText = r.techniques.length > 0 ? r.techniques.join(', ') : 'Canvas 2D vector primitives';
    return `${i + 1}. [STARRED] "${r.name}" (${r.role} | anchor: ${r.anchor} | ${r.lineCount} lines)
   - Actions implemented: ${actText}
   - Vector & Rigging Techniques: ${techText}`;
  });

  const codeBlocks = refSummary.references
    .filter((r) => Boolean(r.codeSnippet))
    .map(
      (r) =>
        `// Starred Cutout Reference: ${r.name} (${r.role})\n${r.codeSnippet}`
    );

  return [
    headerLabel,
    ...summaries,
    ...(codeBlocks.length > 0
      ? [
          '',
          'STUDY THE MULTI-ANGLE LAYER ORDER, PALETTE, AND CLEAN CUTOUT LINEWORK OF THESE STARRED REFERENCES:',
          ...codeBlocks,
        ]
      : [
          '',
          '- Note: Follow the Multi-Angle Face Kit Cutout Vector + 4 Viewing Angles (`viewAngle`) contract above rather than legacy pre-angle sample code.',
        ]),
  ].join('\n');
}

const ROLE_PLACEHOLDERS = {
  character:
    '[DESCRIBE THE CHARACTER PUPPET — e.g. "Expressive Roman Engineer Pill-Body Bean Puppet with brass compass, bronze apron, wide eyes, squinting glare, and spring-bouncing helmet"]',
  equipment:
    '[DESCRIBE THE EQUIPMENT / WEAPON / PROP — e.g. "Revolver six-shooter with bold #1c1917 ink outlines, brass cylinder, flipX-safe barrel & muzzle recoil spark" or "Ancient wooden potter wheel"]',
  background:
    '[DESCRIBE THE BACKGROUND OR BLUEPRINT CUTAWAY — e.g. "#1d4ed8 Blue Blueprint X-Ray cutaway with 60px white grid and rotating wheel-axle cross-section" or "Lit sunlit Roman workshop courtyard"]',
  overlay:
    '[DESCRIBE THE OVERLAY / FX — e.g. "Cartoon BANG! starburst + 1-frame amber impact flash" or "Drifting sunlit dust motes and speed lines leaving bottom caption safe-zone y < 1440 clear"]',
};

const ROLE_ARCHITECTURE_GUIDE = {
  character: (opts) => `HOW STUDIO EXECUTES CHARACTER ASSETS (LIT 3D STAGE + UNIFIED PUPPET SOCKETS):
- Execution: Studio executes \`renderCustomSceneLayer(ctx, asset, env)\` onto a transparent offscreen 2D \`<canvas>\` mounted as a \`THREE.CanvasTexture\` billboard inside our lit Three.js 3D world (\`alphaTest: 0.4\`, \`castShadow: true\` under \`DirectionalLight\` \`PCFSoftShadowMap\`).
- Coordinate System & Unified Sockets: Origin \`(0, 0)\` is GROUND FEET (\`groundWorld\`) at center. Draw UPWARD into negative Y matching Studio's standardized socket heights at \`scale = 1\`:
  * \`groundWorld\`: \`(0, 0)\` feet center
  * \`hipWorld\`: \`(±18 * scale, -38 * scale)\` waist/hip belt holster & scabbard socket
  * \`torsoWorld\`: \`(0, -60 * scale)\` chest/shoulders center for outfits, dresses, coats & armor
  * \`headWorld\`: \`(0, -82 * scale)\` head center for hats & hair
  * \`primaryGrip\` / \`supportGrip\`: wrist ink-ball centers
  Keep canvas background 100% transparent so \`alphaTest: 0.4\` casts crisp 3D shadows!
- **"Face Kit" & Head-Unit Proportions (\`H = 108 * scale\`):**
  * Circular/oval clean head (\`#fafaf9\`) with a curved **bottom crescent chin shadow** (\`rgba(15,23,42,0.14)\` clipped inside bottom of head) for 3D volume.
  * **Eyes:** Two **solid black ovals** (\`#1c1917\`) — open to white sclera ONLY on extreme \`shock\`/\`scream\`. **NO nose**! Short clean eyebrows (\`0.04*H\`), small expressive mouth, and automatic blinking every ~3s via \`t\`.
  * **Limbs & Hands:** 2-joint stick arms & legs with \`lineWidth = 0.06 * H\`, \`lineCap = 'round'\`, and hands drawn as **simple solid balls of ink** (\`#1c1917\` filled circles — NO fingers!).
- **MANDATORY 4 Viewing Angles (\`viewAngle\`):** Studio Sandbox & Stage pass \`viewAngle\` directly in scope AND in \`state.viewAngle\` / \`helpers.viewAngle\`. ALWAYS read \`const angle = String(typeof viewAngle !== 'undefined' ? viewAngle : state?.viewAngle || helpers?.viewAngle || 'front').toLowerCase();\` and draw distinct geometry for ALL 4 values:
  * \`'front'\`: Symmetric chest/shoulders & hip stance (\`-w..+w\`), BOTH solid black oval eyes centered symmetrically, symmetric mouth, brows, and front hat brim.
  * \`'three_quarter'\`: Asymmetric 3/4 chest/far-limb depth shading, BOTH eyes & mouth shifted forward (\`+0.11 * H\`), angled hat brim & shoulder overlap.
  * \`'side'\`: True side profile capsule, ONE visible eye + brow & mouth near the front edge (\`+0.26 * H\`), front/back leg stride plane.
  * \`'back'\`: **ZERO face/eyes/brows/nose/mouth drawn!** Fill full back-of-head hair/hat/crown/hood/cape & back outfit seam outlines over head and torso!
- **Unified Action & Gesture Compatibility:** Use 5-frame snappy exponential easing + crisp holds; bold \`#1c1917\` ink outlines (\`4 * scale\`); face RIGHT (\`+X\`) by default on \`three_quarter\`/\`side\` so Studio mirrors cleanly via \`flipX\`. Standard Studio gestures include: ${PUPPET_ACTION_LIBRARY.slice(0, 18).join(', ')}, Hold, Aim, Shoot, Slash, Throw.
- Tailored Dynamic Actions (\`// @actions: ...\`): ALWAYS declare line-2 header \`// @actions: ...\` listing ONLY the exact tailored actions implemented via \`act\` in your code — NEVER copy unrelated hardcoded templates.${opts.anchor ? `\n- Anchor Hint: ${opts.anchor}` : ''}`,

  equipment: (opts) => `HOW STUDIO EXECUTES SOCKET-FITTED EQUIPMENT ASSETS (CUTOUT VECTOR + 3D STAGE):
- Execution: Studio calls \`renderCustomAssetAtAnchor(ctx, asset, anchors, env)\` in \`assets.js\` directly attached to the active character's solved 2-bone IK skeleton sockets!
- Standardized Anchor Compatibility (selected anchor: \`${opts.anchor || 'primaryGrip'}\`):
  * \`headWorld\`: Hats, helmets, crowns, masks & hair pieces — origin \`(0, 0)\` is head center; crown extends up into negative \`Y\` (\`-30..-85 * scale\`). Adapt hat brim/visor width & silhouette cleanly when \`angle === 'side'\`, \`'three_quarter'\`, \`'front'\`, or \`'back'\`!
  * \`torsoWorld\`: Dresses, coats, vests & armor — origin \`(0, 0)\` is chest center; collar around \`-42 * scale\`, hem/skirt downward \`+40..+86 * scale\`, adapting chest/collar asymmetry for \`angle === 'front' | 'three_quarter' | 'side' | 'back'\` (hide front buttons/lapels on \`'back'\`, add back seam!).
  * \`hipWorld\` (+ optional dual-anchor \`primaryGrip\`): Belts, holsters & scabbards — origin \`(0, 0)\` is waist/hip socket! For dual-anchor holstered weapons (like a **Revolver + Holster** or **Sword + Scabbard**), draw the leather holster/scabbard ALWAYS at \`(0, 0)\` (\`anchors.hipLocal\` or \`hipWorld\`), check \`const drawn = Boolean(state?.isWeaponDrawn || /aim|shoot|fire|draw|slash|attack|hold/.test(act));\`, and draw the gun/blade seated inside the holster when \`!drawn\` OR drawn/aiming at \`(anchors?.gripLocal?.x || 0, anchors?.gripLocal?.y || 0)\` when \`drawn\`!
  * \`primaryGrip\` / \`supportGrip\`: Wrist ink-ball socket — draw grip at \`(0, 0)\`, barrel/blade pointing RIGHT (\`+X\`). Studio mirrors left via \`flipX\` — NEVER rotate directional weapons 180° upside down!
  * \`groundWorld\`: Ground prop (wooden cart, bottle, anvil, wheel-on-axle, barrel, coffin) resting at \`(0, 0)\` extending UP into negative \`Y\`.
- **4-Angle & Visual Craft:** Read \`const angle = String(typeof viewAngle !== 'undefined' ? viewAngle : state?.viewAngle || 'front').toLowerCase();\`, match Base Puppet \`#1c1917\` ink outlines (\`3.5 * scale\` to \`5 * scale\`), sharp opaque cel fills, and animate crisp \`Idle\`, \`Walk\`, \`Aim\`, \`Shoot\` / action reactions driven by \`act\` and \`recoilPulse\`.
- If a static prop has no motion states, declare \`// @actions: none\`.${opts.gripType ? `\n- Grip Type: ${opts.gripType}` : ''}`,

  background: () => `HOW STUDIO EXECUTES LIT 3D / TOON-INKED BACKGROUNDS & #1d4ed8 BLUEPRINT X-RAY CUTAWAYS:
- Lit 3D & Stage Compatibility: Built-in sets (\`city_street\`, \`elevator_lobby\`, \`airplane_cabin\`, \`office_courtroom\`, \`western\`, \`workshop\`) already render natively as lit Three.js 3D worlds with \`PCFSoftShadowMap\`! Build custom background code for bespoke historical locations OR interactive **#1d4ed8 Blue Blueprint X-Ray** cutaways (\`60 * scale\` white schematic grid lines).
- Hyperscale Overshoot Bounds & Depth Layers: Draw 4 distinct parallax depth layers across \`-width * 0.45\` to \`width * 1.45\` and \`-height * 0.35\` to \`height * 1.35\` (sky + atmospheric haze gradient, distant parallax horizon ridges driven by \`camX\`, mid-ground toon-inked \`#1c1917\` architecture with directional lit/shadow faces, and foreground ground plane anchored cleanly at \`groundY\`) so dolly zooms, 5-frame whip-pans, and impact shake never expose borders.
- Keep schematic diagrams, force arrows, and callout badges cleanly inside the upper safe zone \`y < 1440\` on \`1080×1920\`.
- Declare \`// @actions: ...\` for animated camera states if any.`,

  overlay: () => `HOW STUDIO EXECUTES SCREEN-SPACE & IN-WORLD INFOGRAPHIC OVERLAYS / FX:
- Execution: Studio composites overlays cleanly in screen-space AFTER the Lit 3D WebGL stage renders (\`0..width\`, \`0..height\`).
- Strict Transparency & Shorts Safe-Zone (\`y < 1440\`): NEVER fill an opaque background rectangle! Draw razor-sharp screen-space vector FX and in-world infographic callouts:
  * **Thought Bubbles & Speech Callouts:** Bold \`#1c1917\` rounded cartoon thought clouds with trailing bubble dots.
  * **Engineering Measurements & Gauges:** Dimension arrows (\`+5 cm\`, \`90° STRESS\`), load meters/pressure gauges, animated dotted force lines, and blueprint crosshairs.
  * **Comic Impact Badges & Weather:** Bold starburst badges (\`!\`, \`✔\`, \`🚫\`, \`THUD!\`, \`BANG!\`), 1-frame amber impact flashes, shatter shards, dust bursts, and sweat/tear drops — always leaving \`y >= 1440\` clear for Shorts captions.
- Declare \`// @actions: ...\` for active pulse/burst/storm states.`,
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
      '- Include header metadata (`// @name:`, `// @category:`, `// @tags:`, `// @description:`, `// @actions: Idle, ...`) and organize into separate builder functions returning named THREE.Group partitions (`part.name`, `part.userData.partition`) attached to `root`.',
      '- Floor center is (0, 0, 0), Y+ is UP (~0.8m-1.6m tall), visible bottom flush at y=0, readable from ISO/Front/Side/Top angles.',
      '- Use THREE.MeshStandardMaterial with roughness/metalness so Studio procedural Wood/Stone/Steel/Gold PBR textures & comic outlines apply cleanly.',
      '- Declare `// @actions: Idle, ...` and optionally `return (time, act) => { ... };` (keep hidden projectiles `visible = false` in Idle).',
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
    ' * @actions Idle // Replace with ONLY comma-separated actions implemented below (omit if static)',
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
    `Act as an expert HTML5 Canvas Cutout Vector & Motion Graphics Artist for Studio ("2D Cartoon in a Lit 3D World" Animated Edutainment Shorts style).`,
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
    '- Begin with these exact Studio metadata comment headers customized for the asset (and ONLY declare actions you actually animate inside the code):',
    metadataBlock,
    '- Scope Variables Already Injected (DO NOT redeclare with `const`/`let`/`var`): `ctx`, `t`, `scale`, `action`, `viewAngle` (`\'front\'|\'three_quarter\'|\'side\'|\'back\'`), `width`, `height`, `groundY`, `camX`, `state`, `anchors`, `recoilPulse`, `helpers`, plus math helpers `lerp(a, b, p)`, `clamp(v, lo, hi)`, `smoothstep(e0, e1, x)`, `easeOut(p)`, `easeInOut(p)`. Use distinct local names like `const act = String(action || "idle").toLowerCase();` and `const angle = String(viewAngle || state?.viewAngle || "front").toLowerCase();`.',
    '- Wrap every transform/style block inside balanced `ctx.save();` and `ctx.restore();`.',
    '- Ensure deterministic rendering (compute everything purely from `t`, `camX`, `action`, `viewAngle`, `scale` — never `Math.random()`).',
  ].join('\n');
}
