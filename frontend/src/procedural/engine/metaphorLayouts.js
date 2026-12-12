import { clampNumber, VISUAL_STYLE_META } from '../state/sceneState.js';
import {
  drawBackpack,
  drawDogCompanion,
  drawExplorerScarf,
  drawLantern,
  drawLongbow,
  drawRangerHat,
  drawShotgun,
  renderCustomAssetAtAnchor,
  renderCustomSceneLayer,
} from './assets.js';
import { drawHelperStickMan } from './characters.js';
import { easeInOutCubic, lerp, seededRandom, smoothstep } from './environment.js';

/**
 * Renders either an equipped custom/library character asset (`charAsset`) OR falls back to
 * the expressive chiaroscuro stickman rig, then attaches equipped weapons/gear/hat/scarf/lantern.
 */
function drawStageActor({
  ctx,
  charOptsBase,
  x,
  groundY,
  facing = 1,
  customColor = '#ffffff',
  metaphorPose = 'auto',
  celebrateT = 0,
  combatPunch = 0,
  crouchT = 0,
  scaleMul = 1.0,
  charAsset = null,
  actionHint = 'walk',
  shotText = '',
  state = {},
  palette = {},
  glowCtx = null,
  resolveCustomAssetAction = null,
  customEquip = [],
  builtInGear = null,
  attachGear = false,
}) {
  const s = (charOptsBase?.scale || 1) * scaleMul;
  const t = charOptsBase?.t || 0;
  let anchors = null;

  if (charAsset && typeof renderCustomSceneLayer === 'function') {
    const resolvedAct =
      state.customAssetActions?.[charAsset.id] ||
      (typeof resolveCustomAssetAction === 'function'
        ? resolveCustomAssetAction(charAsset, shotText, actionHint || '', 'walk', state.mood)
        : String(actionHint || 'idle').toLowerCase());
    ctx.save();
    ctx.translate(x, groundY);
    if (facing < 0) ctx.scale(-1, 1);
    renderCustomSceneLayer(ctx, charAsset, {
      x: 0,
      y: 0,
      groundY: 0,
      width: charOptsBase.width || 720,
      height: charOptsBase.height || 1280,
      camX: 0,
      t,
      scale: s * 1.15,
      state,
      palette,
      action: resolvedAct,
      recoilPulse: 0,
      glowCtx,
    });
    ctx.restore();
    const dir = facing < 0 ? -1 : 1;
    anchors = {
      primaryGrip: { x: x + 16 * dir * s, y: groundY - 46 * s },
      supportGrip: { x: x + 8 * dir * s, y: groundY - 44 * s },
      handWorld: { x: x + 14 * dir * s, y: groundY - 44 * s },
      lanternHandWorld: { x: x - 10 * dir * s, y: groundY - 42 * s },
      headWorld: { x, y: groundY - 78 * s },
      torsoWorld: { x, y: groundY - 52 * s },
      groundWorld: { x, y: groundY },
    };
  } else {
    anchors = drawHelperStickMan(ctx, {
      ...charOptsBase,
      helperScreenX: x,
      groundY,
      customColor,
      facing,
      metaphorPose,
      celebrateT,
      combatPunch,
      crouchT,
      hasBackpack: Boolean(attachGear && builtInGear?.hasBackpack),
      scale: s,
    });
  }

  if (attachGear && anchors) {
    if (builtInGear?.hasScarf) drawExplorerScarf(ctx, anchors.torsoWorld, s, t, palette);
    if (builtInGear?.hasHat) drawRangerHat(ctx, anchors.headWorld, s);
    if (builtInGear?.hasBackpack && charAsset) drawBackpack(ctx, anchors.torsoWorld, s, palette);
    const hasGripCustom = (customEquip || []).some(
      (a) => a.anchor === 'primaryGrip' || a.anchor === 'supportGrip' || a.gripType === 'two_hand_rifle'
    );
    if (builtInGear?.hasShotgun) {
      drawShotgun(ctx, anchors.primaryGrip, anchors.supportGrip, s, 0);
    } else if (builtInGear?.hasLongbow) {
      drawLongbow(ctx, anchors.supportGrip, anchors.primaryGrip, s, 0.45, facing >= 0 ? 1 : -1, true);
    } else if (builtInGear?.hasLantern && !hasGripCustom) {
      drawLantern(ctx, anchors.lanternHandWorld, Math.sin(t * 5) * 0.14, s, palette);
    }
    for (const eq of customEquip || []) {
      const resolvedEqAct =
        state.customAssetActions?.[eq.id] ||
        (typeof resolveCustomAssetAction === 'function'
          ? resolveCustomAssetAction(eq, shotText, actionHint || '', 'idle', state.mood)
          : 'idle');
      renderCustomAssetAtAnchor(ctx, eq, anchors, {
        t,
        scale: s,
        state,
        palette,
        recoilPulse: 0,
        action: resolvedEqAct,
        width: charOptsBase.width || 720,
        height: charOptsBase.height || 1280,
        groundY,
        camX: 0,
        glowCtx,
      });
    }
  }
  return anchors;
}

function drawWrappedLines(ctx, text, maxW) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    const w = typeof ctx.measureText === 'function' ? ctx.measureText(test).width : test.length * 7;
    if (w <= maxW) line = test;
    else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines.slice(0, 3);
}

/**
 * Overhead Volumetric Spotlight Cone using additive `'lighter'` blend + subtle dust motes.
 */
export function drawVolumetricSpotlightCone(ctx, topX, topY, botX, botY, spreadW, colorRgb = '255,255,255', alpha = 0.22, t = 0, scale = 1) {
  ctx.save();
  try {
    ctx.globalCompositeOperation = 'lighter';
  } catch {
    // Node mock fallback
  }
  const beam = ctx.createLinearGradient(topX, topY, botX, botY);
  beam.addColorStop(0, `rgba(${colorRgb}, ${Math.min(0.45, alpha * 1.4).toFixed(3)})`);
  beam.addColorStop(0.55, `rgba(${colorRgb}, ${(alpha * 0.55).toFixed(3)})`);
  beam.addColorStop(1, `rgba(${colorRgb}, 0)`);
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(topX - spreadW * 0.14, topY);
  ctx.lineTo(topX + spreadW * 0.14, topY);
  ctx.lineTo(botX + spreadW * 0.62, botY);
  ctx.lineTo(botX - spreadW * 0.62, botY);
  ctx.closePath();
  ctx.fill();

  // Floor spotlight pool
  const floorPool = ctx.createRadialGradient(botX, botY, 2 * scale, botX, botY, spreadW * 0.6);
  floorPool.addColorStop(0, `rgba(${colorRgb}, ${(alpha * 0.9).toFixed(3)})`);
  floorPool.addColorStop(1, `rgba(${colorRgb}, 0)`);
  ctx.fillStyle = floorPool;
  ctx.beginPath();
  ctx.ellipse(botX, botY, spreadW * 0.6, 11 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Floating subtle dust motes caught inside spotlight beam
  for (let i = 0; i < 8; i++) {
    const fy = lerp(topY + 30 * scale, botY - 12 * scale, ((seededRandom(i * 19 + 3) + t * 0.05) % 1));
    const beamRatio = clampNumber((fy - topY) / Math.max(1, botY - topY), 0, 1, 0.5);
    const fx = lerp(topX, botX, beamRatio) + Math.sin(t * 1.3 + i * 2.1) * spreadW * 0.34 * beamRatio;
    ctx.fillStyle = `rgba(${colorRgb}, ${(0.25 + 0.3 * Math.sin(t * 2 + i)).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(fx, fy, (1.1 + (i % 2) * 0.6) * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Renders optional closing centered lesson / quote overlay (`viral2` end frame style).
 */
export function drawEndingQuoteCard(ctx, W, H, scale, quoteText, alpha = 1) {
  const clean = String(quoteText || '').trim();
  if (!clean || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const fSize = Math.round(12.5 * scale);
  ctx.font = `800 ${fSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const maxW = W * 0.84;
  const lines = drawWrappedLines(ctx, clean.toUpperCase(), maxW - 24 * scale);
  const lineH = fSize * 1.38;
  const blockH = lines.length * lineH;
  const cardW = maxW;
  const cardH = blockH + 26 * scale;
  const cy = H * 0.23;

  ctx.fillStyle = 'rgba(4, 6, 14, 0.72)';
  ctx.strokeStyle = 'rgba(245, 206, 78, 0.45)';
  ctx.lineWidth = Math.max(1.2, 1.5 * scale);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(W * 0.5 - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 10 * scale);
  else ctx.rect(W * 0.5 - cardW * 0.5, cy - cardH * 0.5, cardW, cardH);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], W * 0.5, cy - blockH * 0.5 + lineH * (i + 0.5));
  }
  ctx.restore();
}

/**
 * Crisp rounded Comic Speech Bubble (`"WHY EVEN TRY?"`, `"KEEP KICKING."`).
 */
export function drawComicSpeechBubble(ctx, x, y, text, scale = 1, maxW = 200, pointerDir = 'down') {
  const clean = String(text || '').trim();
  if (!clean) return;
  ctx.save();
  const fontSize = Math.round(11.2 * scale);
  ctx.font = `800 ${fontSize}px ui-monospace, SFMono-Regular, Inter, sans-serif`;
  const lines = drawWrappedLines(ctx, clean.toUpperCase(), maxW - 22 * scale);
  if (!lines.length) {
    ctx.restore();
    return;
  }
  const lineH = fontSize * 1.24;
  let longest = 0;
  for (const ln of lines) {
    const lw = typeof ctx.measureText === 'function' ? ctx.measureText(ln).width : ln.length * fontSize * 0.55;
    if (lw > longest) longest = lw;
  }
  const bw = Math.min(maxW, longest + 22 * scale);
  const bh = lines.length * lineH + 14 * scale;
  const bx = x - bw * 0.5;
  const by = y - bh * 0.5;

  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = Math.max(1.5, 1.8 * scale);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(bx, by, bw, bh, 9 * scale);
  else ctx.rect(bx, by, bw, bh);
  ctx.fill();
  ctx.stroke();

  // Tail triangle
  ctx.beginPath();
  if (pointerDir === 'down') {
    ctx.moveTo(x - 6 * scale, by + bh - 1);
    ctx.lineTo(x + 2 * scale, by + bh + 9 * scale);
    ctx.lineTo(x + 7 * scale, by + bh - 1);
  } else {
    ctx.moveTo(x - 6 * scale, by + 1);
    ctx.lineTo(x, by - 9 * scale);
    ctx.lineTo(x + 6 * scale, by + 1);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#090d16';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], x, by + 7 * scale + lineH * (i + 0.5));
  }
  ctx.restore();
}

function drawSafeHeaderLabel(ctx, text, x, y, scale, color = '#f8fafc', fontSizePx = 15) {
  if (!text) return;
  ctx.save();
  const fs = Math.round(fontSizePx * scale);
  ctx.font = `800 ${fs}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(2.5, 3.6 * scale);
  ctx.strokeStyle = 'rgba(4, 6, 12, 0.9)';
  if (typeof ctx.strokeText === 'function') ctx.strokeText(text.toUpperCase(), x, y);
  ctx.fillStyle = color;
  ctx.fillText(text.toUpperCase(), x, y);
  ctx.restore();
}

function drawMinimalCampfire(ctx, x, y, intensity, t, scale) {
  const s = scale * Math.max(0.35, intensity);
  ctx.save();
  // Crossed wood logs
  ctx.fillStyle = '#78350f';
  ctx.strokeStyle = '#090d16';
  ctx.lineWidth = 1.2 * scale;
  for (const ang of [-0.28, 0.28]) {
    ctx.save();
    ctx.translate(x, y - 3 * scale);
    ctx.rotate(ang);
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(-14 * scale, -3 * scale, 28 * scale, 6 * scale, 2 * scale);
    else ctx.rect(-14 * scale, -3 * scale, 28 * scale, 6 * scale);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Animated Flame Tongues (selective vibrant orange/gold accent!)
  const flicker = Math.sin(t * 14) * 3 * s;
  const fGrad = ctx.createLinearGradient(x, y - 48 * s, x, y);
  fGrad.addColorStop(0, '#fef08a');
  fGrad.addColorStop(0.45, '#f97316');
  fGrad.addColorStop(1, 'rgba(220, 38, 38, 0.85)');
  ctx.fillStyle = fGrad;
  ctx.beginPath();
  ctx.moveTo(x - 16 * s, y - 2 * scale);
  ctx.quadraticCurveTo(x - 20 * s + flicker * 0.4, y - 26 * s, x + flicker * 0.6, y - 48 * s);
  ctx.quadraticCurveTo(x + 20 * s - flicker * 0.4, y - 26 * s, x + 16 * s, y - 2 * scale);
  ctx.closePath();
  ctx.fill();

  // Inner bright core
  ctx.fillStyle = 'rgba(254, 249, 195, 0.9)';
  ctx.beginPath();
  ctx.moveTo(x - 7 * s, y - 3 * scale);
  ctx.quadraticCurveTo(x - 8 * s, y - 18 * s, x - flicker * 0.3, y - 28 * s);
  ctx.quadraticCurveTo(x + 8 * s, y - 18 * s, x + 7 * s, y - 3 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawTreeWithRoots(ctx, x, surfaceY, heightMul, rootDepthMul, t, scale, tiltRad = 0, glowRoots = false) {
  ctx.save();
  // Underground roots (drawn below surfaceY)
  const branchCount = glowRoots ? 9 : 4;
  ctx.strokeStyle = glowRoots ? '#f8fafc' : '#525866';
  ctx.lineCap = 'round';
  for (let i = 0; i < branchCount; i++) {
    const spread = ((i / Math.max(1, branchCount - 1)) - 0.5) * (glowRoots ? 96 : 38) * scale;
    const depth = (24 + seededRandom(i * 11 + 2) * (glowRoots ? 88 : 22)) * rootDepthMul * scale;
    ctx.lineWidth = (glowRoots ? 2.4 : 1.5) * scale;
    ctx.beginPath();
    ctx.moveTo(x, surfaceY + 2 * scale);
    ctx.quadraticCurveTo(x + spread * 0.45, surfaceY + depth * 0.45, x + spread, surfaceY + depth);
    ctx.stroke();
    if (glowRoots) {
      ctx.lineWidth = 1.1 * scale;
      ctx.beginPath();
      ctx.moveTo(x + spread * 0.55, surfaceY + depth * 0.55);
      ctx.lineTo(x + spread * 1.18, surfaceY + depth * 0.92);
      ctx.stroke();
    }
  }

  // Above-ground trunk & canopy
  ctx.translate(x, surfaceY);
  ctx.rotate(tiltRad);
  const trunkH = 74 * heightMul * scale;
  ctx.strokeStyle = glowRoots ? '#f8fafc' : '#64748b';
  ctx.lineWidth = Math.max(3, 7 * heightMul * scale);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -trunkH);
  ctx.stroke();

  const sway = Math.sin(t * 2.2) * 2 * scale;
  ctx.fillStyle = glowRoots ? 'rgba(248, 250, 252, 0.88)' : 'rgba(100, 116, 139, 0.72)';
  for (const [cx, cy, cr] of [
    [0, -trunkH - 12 * heightMul * scale, 26 * heightMul * scale],
    [-16 * heightMul * scale, -trunkH + 2 * scale, 18 * heightMul * scale],
    [16 * heightMul * scale, -trunkH + 2 * scale, 18 * heightMul * scale],
  ]) {
    ctx.beginPath();
    ctx.arc(cx + sway * 0.4, cy, Math.max(5 * scale, cr), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Master renderer for all 5 `@SimplyAnimatedVisuals` Chiaroscuro Spatial Metaphor Layouts.
 */
export function renderMetaphorStoryLayout({
  ctx,
  metrics,
  t,
  duration,
  state,
  palette,
  activeShot,
  drawCaptionsOverlay,
  sceneAssets = null,
  assetState = null,
  shotText = '',
  glowCtx = null,
  resolveCustomAssetAction = null,
}) {
  const { width: W, height: H, isPortrait, scale } = metrics;
  const normT = clampNumber(t / Math.max(1, duration), 0, 1, 0);
  const grindEnv = smoothstep(0.22, 0.36, normT) * (1 - smoothstep(0.68, 0.86, normT));
  const payoffT = smoothstep(0.64, 0.94, normT);

  const sa = sceneAssets || {};
  const customBgs = Array.isArray(sa.customBgs) ? sa.customBgs : [];
  const customChars = Array.isArray(sa.customChars) ? sa.customChars : [];
  const customOpponentChars = Array.isArray(sa.customOpponentChars) ? sa.customOpponentChars : [];
  const customEquip = Array.isArray(sa.customEquip) ? sa.customEquip : [];
  const customStageProps = Array.isArray(sa.customStageProps) ? sa.customStageProps : [];
  const customOverlays = Array.isArray(sa.customOverlays) ? sa.customOverlays : [];
  const builtInGear = {
    hasDog: Boolean(sa.hasDog),
    hasHorse: Boolean(sa.hasHorse),
    hasLantern: Boolean(sa.hasLantern),
    hasBackpack: Boolean(sa.hasBackpack),
    hasShotgun: Boolean(sa.hasShotgun),
    hasLongbow: Boolean(sa.hasLongbow),
    hasHat: Boolean(sa.hasHat),
    hasScarf: Boolean(sa.hasScarf),
  };
  const heroCharAsset = sa.heroOverrideChar || customChars[0] || null;
  const oppCharAsset = customOpponentChars[0] || (sa.heroOverrideChar ? customChars[0] : customChars[1]) || null;
  const companionChars = customChars.filter((c) => c && c !== heroCharAsset && c !== oppCharAsset);
  const effectiveAssetState = assetState || state;

  // Subtle 2-3% Grind micro-zoom + 2.5s portrait pattern-interrupt beat pulse + Payoff settle
  const beatPulse = isPortrait ? Math.sin(Math.PI * ((t % 2.6) / 2.6)) * 0.014 : 0;
  const microZoom = 1.0 + grindEnv * 0.028 + payoffT * 0.012 + beatPulse;
  const userZoom = clampNumber(state.cameraZoom, 0.85, 1.35, 1.0);
  const totalZoom = Number.isFinite(activeShot?.zoomStart)
    ? lerp(activeShot.zoomStart, activeShot.zoomEnd ?? activeShot.zoomStart, smoothstep(0, 1, clampNumber((t - (activeShot.start || 0)) / Math.max(0.25, (activeShot.end || duration) - (activeShot.start || 0)), 0, 1, 0))) * (1 + grindEnv * 0.02 + beatPulse * 0.5)
    : userZoom * microZoom;

  const layout = state.storyLayout || 'split_lr';
  const theme =
    state.metaphorTheme && state.metaphorTheme !== 'auto'
      ? state.metaphorTheme
      : layout === 'incline_climb'
      ? 'boulder'
      : layout === 'cutaway_roots'
      ? 'trees_roots'
      : layout === 'split_tb'
      ? 'rope_pull'
      : layout === 'interior_comic'
      ? 'classroom'
      : 'campfire';

  // Safe header placement (~13% from top in 9:16 portrait)
  const headerY = H * (isPortrait ? 0.13 : 0.11);
  const leftText = state.leftLabel || (layout === 'split_tb' ? 'BOSS' : theme === 'trees_roots' ? 'EGO' : 'INTENSITY');
  const rightText = state.rightLabel || (layout === 'split_tb' ? 'LEADER' : theme === 'trees_roots' ? 'CONFIDENCE' : 'CONSISTENCY');

  const styleMeta = VISUAL_STYLE_META[state.visualStyle || 'auto'] || VISUAL_STYLE_META.auto;
  const isLightStyle = Boolean(styleMeta.lightBg);

  // Canvas base fill (light paper/whiteboard/tech vs chiaroscuro dark slate)
  if (isLightStyle) {
    ctx.fillStyle = state.visualStyle === 'b9_whiteboard' ? '#ffffff' : state.visualStyle === 'a2_minimal_tech' ? '#f1f5f9' : '#f8fafc';
    ctx.fillRect(0, 0, W, H);
    if (state.visualStyle === 'a2_minimal_tech') {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = Math.max(0.8, scale);
      const step = 36 * scale;
      for (let gx = 0; gx < W; gx += step) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 0; gy < H; gy += step) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }
    }
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#05060b');
    bg.addColorStop(0.55, '#0b0e17');
    bg.addColorStop(1, '#141824');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
  }

  if (customBgs.length > 0 && typeof renderCustomSceneLayer === 'function') {
    ctx.save();
    for (const bgAsset of customBgs) {
      const resolvedBgAct =
        state.customAssetActions?.[bgAsset.id] ||
        (typeof resolveCustomAssetAction === 'function'
          ? resolveCustomAssetAction(bgAsset, shotText, activeShot?.action || '', 'pan', state.mood)
          : 'pan');
      renderCustomSceneLayer(ctx, bgAsset, {
        width: W,
        height: H,
        groundY: H * 0.68,
        camX: 0,
        t,
        scale,
        state: effectiveAssetState,
        palette,
        action: resolvedBgAct,
        glowCtx,
      });
    }
    // Chiaroscuro scrim so split lines & volumetric cones keep crisp contrast
    ctx.fillStyle = state.chiaroscuroMode !== false ? 'rgba(5, 6, 12, 0.56)' : 'rgba(5, 6, 12, 0.22)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  ctx.save();
  if (Math.abs(totalZoom - 1.0) > 0.002) {
    ctx.translate(W * 0.5, H * 0.48);
    ctx.scale(totalZoom, totalZoom);
    ctx.translate(-W * 0.5, -H * 0.48);
  }

  const charOptsBase = {
    t,
    width: W,
    height: H,
    scale: scale * (isPortrait ? 1.12 : 1.15),
    skinId: heroCharAsset ? state.skinId || 'default' : 'luminescent_minimal',
    minimalChiaroscuro: !heroCharAsset && !isLightStyle,
    palette,
    hooded: false,
    rimLightEnabled: !isLightStyle,
    rimLightColor: styleMeta.accent || '#ffffff',
  };
  const sharedActorEnv = {
    shotText,
    state: effectiveAssetState,
    palette,
    glowCtx,
    resolveCustomAssetAction,
    customEquip,
    builtInGear,
  };
  let stageGroundY = H * 0.68;
  let stageHeroX = W * 0.72;

  if (layout === 'diorama' && theme === 'underwater_chains') {
    const waterTopY = H * 0.24;
    const seaFloorY = H * 0.86;
    stageGroundY = seaFloorY;
    const waterGrad = ctx.createLinearGradient(0, waterTopY, 0, H);
    waterGrad.addColorStop(0, '#0c4a6e');
    waterGrad.addColorStop(0.55, '#082f49');
    waterGrad.addColorStop(0.85, '#06192b');
    waterGrad.addColorStop(1, '#1c1208');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, waterTopY, W, H - waterTopY);
    ctx.fillStyle = '#291c0d';
    ctx.fillRect(0, seaFloorY, W, H - seaFloorY);

    // Light shafts penetrating water
    drawVolumetricSpotlightCone(ctx, W * 0.34, waterTopY, W * 0.26, seaFloorY, W * 0.22, '56,189,248', 0.14, t, scale);
    drawVolumetricSpotlightCone(ctx, W * 0.72, waterTopY, W * 0.74, seaFloorY, W * 0.26, '125,211,252', 0.18 + payoffT * 0.12, t + 1, scale);

    // Animated water surface wave
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.75)';
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    for (let wx = 0; wx <= W; wx += 18 * scale) {
      const wy = waterTopY + Math.sin(wx * 0.03 + t * 4.2) * 3.5 * scale;
      if (wx === 0) ctx.moveTo(wx, wy);
      else ctx.lineTo(wx, wy);
    }
    ctx.stroke();

    // Sea floor weeds
    ctx.strokeStyle = '#15803d';
    ctx.lineWidth = 2.6 * scale;
    for (let sIdx = 0; sIdx < 6; sIdx++) {
      const sx = W * (0.12 + sIdx * 0.15);
      const sw = Math.sin(t * 2.1 + sIdx) * 8 * scale;
      ctx.beginPath();
      ctx.moveTo(sx, seaFloorY);
      ctx.quadraticCurveTo(sx + sw, seaFloorY - 26 * scale, sx + sw * 1.4, seaFloorY - 48 * scale);
      ctx.stroke();
    }

    // Left (Quitting) vs Right (Giving 120% -> chain snap -> breakthrough)
    const snapTimeFrac = 0.62;
    const isSnapped = normT >= snapTimeFrac;
    const leftX = W * 0.27;
    const rightX = W * 0.73;
    const leftY = normT < 0.4 ? lerp(seaFloorY - 48 * scale, seaFloorY - 68 * scale, normT / 0.4) : lerp(seaFloorY - 68 * scale, seaFloorY - 6 * scale, smoothstep(0.4, 0.75, normT));
    const rightY = !isSnapped
      ? lerp(seaFloorY - 46 * scale, waterTopY + 54 * scale, smoothstep(0.0, snapTimeFrac, normT))
      : lerp(waterTopY + 54 * scale, waterTopY - 8 * scale, easeInOutCubic(smoothstep(snapTimeFrac, snapTimeFrac + 0.14, normT)));
    stageHeroX = rightX;

    // Iron weights + articulated chain links
    const drawChainToWeight = (ax, ay, floorY, snapped) => {
      const ballR = 14 * scale;
      const bx = ax;
      const by = floorY - ballR;
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.arc(bx, by, ballR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const endY = snapped ? lerp(ay + 8 * scale, by - 14 * scale, smoothstep(snapTimeFrac, snapTimeFrac + 0.16, normT)) : ay + 6 * scale;
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.2 * scale;
      const links = 7;
      for (let k = 0; k < links; k++) {
        const f0 = k / links;
        const f1 = (k + 0.72) / links;
        const y0 = lerp(by - ballR, endY, f0);
        const y1 = lerp(by - ballR, endY, f1);
        ctx.beginPath();
        ctx.ellipse(bx + Math.sin(k * 1.4) * 2 * scale, (y0 + y1) * 0.5, 3 * scale, Math.max(4 * scale, Math.abs(y1 - y0) * 0.55), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    };
    drawChainToWeight(leftX, leftY, seaFloorY, false);
    drawChainToWeight(rightX, rightY, seaFloorY, isSnapped);

    // Rising breath bubbles
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.72)';
    ctx.lineWidth = 1.2 * scale;
    for (let b = 0; b < 8; b++) {
      const bProg = (t * 0.45 + b * 0.17) % 1;
      const side = b % 2 === 0 ? leftX : rightX;
      const bby = lerp(b % 2 === 0 ? leftY - 40 * scale : rightY - 40 * scale, waterTopY + 4 * scale, bProg);
      if (bby > waterTopY) {
        ctx.beginPath();
        ctx.arc(side + Math.sin(t * 5 + b) * 7 * scale, bby, (2.2 + (b % 3)) * scale, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Chain snap spark + surface breach sun halo
    if (isSnapped && normT < snapTimeFrac + 0.14) {
      const spR = (12 + (normT - snapTimeFrac) * 180) * scale;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.2 * scale;
      for (let sp = 0; sp < 8; sp++) {
        const a = (sp / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(rightX + Math.cos(a) * spR * 0.4, waterTopY + 56 * scale + Math.sin(a) * spR * 0.4);
        ctx.lineTo(rightX + Math.cos(a) * spR, waterTopY + 56 * scale + Math.sin(a) * spR);
        ctx.stroke();
      }
    }
    if (isSnapped) {
      const haloA = smoothstep(snapTimeFrac + 0.08, 0.88, normT);
      const sunHalo = ctx.createRadialGradient(rightX, waterTopY - 26 * scale, 8 * scale, rightX, waterTopY - 26 * scale, 96 * scale);
      sunHalo.addColorStop(0, `rgba(253, 224, 71, ${(0.85 * haloA).toFixed(3)})`);
      sunHalo.addColorStop(0.55, `rgba(251, 191, 36, ${(0.25 * haloA).toFixed(3)})`);
      sunHalo.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = sunHalo;
      ctx.beginPath();
      ctx.arc(rightX, waterTopY - 26 * scale, 96 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    drawStageActor({
      ctx,
      charOptsBase,
      ...sharedActorEnv,
      charAsset: oppCharAsset,
      x: leftX,
      groundY: leftY + 18 * scale,
      customColor: normT > 0.45 ? '#64748b' : '#facc15',
      facing: 1,
      metaphorPose: normT > 0.55 ? 'slump_sit' : 'auto',
      actionHint: normT > 0.55 ? 'idle' : 'walk',
    });
    drawStageActor({
      ctx,
      charOptsBase: { ...charOptsBase, rimLightColor: isSnapped ? '#fef08a' : '#7dd3fc' },
      ...sharedActorEnv,
      charAsset: heroCharAsset,
      x: rightX,
      groundY: rightY + 18 * scale,
      customColor: isSnapped ? '#fde047' : '#f8fafc',
      facing: -1,
      metaphorPose: isSnapped ? 'auto' : 'climb_stair',
      celebrateT: isSnapped ? 1.0 : 0,
      actionHint: isSnapped ? 'jump' : 'walk',
      attachGear: true,
    });

    drawSafeHeaderLabel(ctx, state.leftLabel || 'QUITTING', leftX, H * 0.14, scale, '#94a3b8', isPortrait ? 13 : 16);
    drawSafeHeaderLabel(ctx, state.rightLabel || 'GIVING 120%', rightX, H * 0.14, scale, '#F5CE4E', isPortrait ? 13 : 16);
  } else if (layout === 'diorama' && theme === 'tunnel_gold') {
    const surfaceY = H * 0.36;
    const caveFloorY = H * 0.72;
    stageGroundY = surfaceY;
    stageHeroX = W * 0.56;

    // Twilight sunset sky + dark silhouetted mountains
    const twSky = ctx.createLinearGradient(0, 0, 0, surfaceY);
    twSky.addColorStop(0, '#1e1b4b');
    twSky.addColorStop(0.55, '#6b2149');
    twSky.addColorStop(1, '#d97706');
    ctx.fillStyle = twSky;
    ctx.fillRect(0, 0, W, surfaceY);
    const sunGrad = ctx.createRadialGradient(W * 0.18, surfaceY - 12 * scale, 6 * scale, W * 0.18, surfaceY - 12 * scale, 66 * scale);
    sunGrad.addColorStop(0, '#fef08a');
    sunGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(W * 0.18, surfaceY - 12 * scale, 66 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Underground earth strata + excavated shaft + tunnel
    const soilGrad = ctx.createLinearGradient(0, surfaceY, 0, H);
    soilGrad.addColorStop(0, '#451a03');
    soilGrad.addColorStop(1, '#1c0b02');
    ctx.fillStyle = soilGrad;
    ctx.fillRect(0, surfaceY, W, H - surfaceY);
    // Upper sloped hillside on right holding boulders
    ctx.fillStyle = '#57280a';
    ctx.beginPath();
    ctx.moveTo(W * 0.44, surfaceY);
    ctx.lineTo(W, surfaceY - 82 * scale);
    ctx.lineTo(W, surfaceY);
    ctx.closePath();
    ctx.fill();

    // Vertical shaft + horizontal underground chamber
    const shaftX = W * 0.34;
    const shaftW = 48 * scale;
    ctx.fillStyle = '#090604';
    ctx.fillRect(shaftX, surfaceY - 2 * scale, shaftW, caveFloorY - surfaceY + 4 * scale);
    ctx.beginPath();
    ctx.roundRect(shaftX, surfaceY + 52 * scale, W * 0.44, caveFloorY - (surfaceY + 52 * scale), 18 * scale);
    ctx.fill();

    // Wooden ladder inside vertical shaft
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 2.4 * scale;
    const ladX1 = shaftX + 8 * scale;
    const ladX2 = shaftX + 26 * scale;
    ctx.beginPath();
    ctx.moveTo(ladX1, surfaceY);
    ctx.lineTo(ladX1, caveFloorY);
    ctx.moveTo(ladX2, surfaceY);
    ctx.lineTo(ladX2, caveFloorY);
    for (let ry = surfaceY + 12 * scale; ry < caveFloorY; ry += 16 * scale) {
      ctx.moveTo(ladX1, ry);
      ctx.lineTo(ladX2, ry);
    }
    ctx.stroke();

    // Labeled rolling boulders on slope (`ILLNESS`, `DEBT`, `LONELINESS`, `FAILURE`)
    const rockWords = ['ILLNESS', 'DEBT', 'LONELINESS', 'FAILURE'];
    const escapeProg = smoothstep(0.76, 0.92, normT);
    const beamDropped = escapeProg > 0.15;
    rockWords.forEach((lbl, rIdx) => {
      const rockAppearsAt = rIdx * 0.12;
      if (normT < rockAppearsAt && rIdx > 0) return;
      const baseRx = W * (0.49 + rIdx * 0.12);
      const baseRy = surfaceY - (6 + rIdx * 24) * scale;
      const rx = beamDropped ? lerp(baseRx, shaftX + shaftW * 0.5, Math.min(1, escapeProg * 1.15)) : baseRx;
      const ry = beamDropped ? lerp(baseRy, caveFloorY - (12 + rIdx * 24) * scale, Math.pow(escapeProg, 1.3)) : baseRy;
      const rr = (15 + (rIdx % 2) * 3) * scale;
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.arc(rx, ry, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawSafeHeaderLabel(ctx, lbl, rx, ry, scale * 0.65, '#f8fafc', 8);
    });

    // Bracing timber beam held until couple reunites
    if (!beamDropped) {
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 4.2 * scale;
      ctx.beginPath();
      ctx.moveTo(W * 0.25, surfaceY - 38 * scale);
      ctx.lineTo(W * 0.45, surfaceY - 12 * scale);
      ctx.stroke();
    }

    // Glowing gold nugget strike at right end of cave
    const strikeGold = normT >= 0.62;
    const goldTaken = normT >= 0.66;
    const goldX = goldTaken
      ? normT < 0.78
        ? lerp(W * 0.71, ladX1 + 8 * scale, (normT - 0.66) / 0.12)
        : W * 0.28
      : W * 0.71;
    const goldY = goldTaken
      ? normT < 0.78
        ? caveFloorY - 26 * scale
        : lerp(caveFloorY - 26 * scale, surfaceY - 26 * scale, smoothstep(0.7, 0.82, normT))
      : caveFloorY - 20 * scale;
    const gGlow = ctx.createRadialGradient(goldX, goldY, 2 * scale, goldX, goldY, (strikeGold ? 46 : 26) * scale);
    gGlow.addColorStop(0, 'rgba(253, 224, 71, 0.92)');
    gGlow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = gGlow;
    ctx.beginPath();
    ctx.arc(goldX, goldY, (strikeGold ? 46 : 26) * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(goldX, goldY, 7.5 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Underground miner hero -> climbs ladder -> embraces partner
    const minerX = !goldTaken ? W * 0.56 : normT < 0.78 ? lerp(W * 0.56, ladX1 + 8 * scale, (normT - 0.66) / 0.12) : W * 0.30;
    const minerY = normT < 0.70 ? caveFloorY : lerp(caveFloorY, surfaceY, smoothstep(0.7, 0.82, normT));
    drawStageActor({
      ctx,
      charOptsBase,
      ...sharedActorEnv,
      charAsset: oppCharAsset,
      x: W * 0.22,
      groundY: surfaceY,
      customColor: '#f8fafc',
      facing: 1,
      metaphorPose: beamDropped ? 'auto' : 'push_boulder',
      celebrateT: beamDropped ? 0.9 : 0,
      actionHint: beamDropped ? 'idle' : 'guard',
    });
    drawStageActor({
      ctx,
      charOptsBase,
      ...sharedActorEnv,
      charAsset: heroCharAsset,
      x: minerX,
      groundY: minerY,
      customColor: '#ffffff',
      facing: !goldTaken ? 1 : -1,
      combatPunch: !strikeGold ? Math.max(0, Math.sin(t * 8.2)) : 0,
      celebrateT: beamDropped ? 1.0 : 0,
      actionHint: !strikeGold ? 'attack' : normT < 0.82 ? 'walk' : 'idle',
      attachGear: true,
    });
    if (beamDropped) {
      for (let h = 0; h < 3; h++) {
        const hy = surfaceY - (64 + h * 11 + Math.sin(t * 4 + h) * 4) * scale;
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(W * (0.24 + h * 0.025), hy, 3.2 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    drawSafeHeaderLabel(ctx, state.leftLabel || 'PARTNER', W * 0.20, surfaceY - 76 * scale, scale * 0.75, '#f8fafc', 9);
    drawSafeHeaderLabel(ctx, state.rightLabel || 'DIGGER', minerX, minerY - 76 * scale, scale * 0.75, '#fde047', 9);
  } else if (layout === 'split_lr') {
    const gY = H * 0.68;
    // Left vs Right volumetric overhead spotlights
    drawVolumetricSpotlightCone(ctx, W * 0.25, 0, W * 0.25, gY, W * 0.36, theme === 'campfire' ? '249,115,22' : '203,213,225', 0.22 - payoffT * 0.09, t, scale);
    drawVolumetricSpotlightCone(ctx, W * 0.75, 0, W * 0.75, gY, W * 0.38, '255,255,255', 0.20 + payoffT * 0.14, t + 1.3, scale);

    // Center crisp vertical comparison divider
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = Math.max(1.2, 1.6 * scale);
    ctx.beginPath();
    ctx.moveTo(W * 0.5, headerY - 18 * scale);
    ctx.lineTo(W * 0.5, H * 0.78);
    ctx.stroke();

    // Ground shelf / cliffs
    if (theme === 'fishing') {
      ctx.fillStyle = '#181c26';
      ctx.fillRect(0, gY - 22 * scale, W * 0.34, H - gY + 22 * scale);
      ctx.fillRect(W * 0.66, gY - 22 * scale, W * 0.34, H - gY + 22 * scale);
      // Dark shimmering river chasm in middle
      const waterGrad = ctx.createLinearGradient(0, gY + 12 * scale, 0, H);
      waterGrad.addColorStop(0, '#0a1628');
      waterGrad.addColorStop(1, '#03060c');
      ctx.fillStyle = waterGrad;
      ctx.fillRect(W * 0.34, gY + 14 * scale, W * 0.32, H - gY);

      // Left actor diving/jabbing aggressively (Working Hard)
      drawStageActor({
        ctx,
        charOptsBase,
        ...sharedActorEnv,
        charAsset: oppCharAsset,
        x: W * 0.24,
        groundY: gY - 22 * scale,
        customColor: '#94a3b8',
        facing: 1,
        combatPunch: Math.max(0, Math.sin(t * 7.5)),
        crouchT: 0.25,
        actionHint: 'attack',
      });

      // Right actor relaxed in chair with fishing rod (Working Smart) + Payoff catch
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2 * scale;
      ctx.beginPath();
      ctx.moveTo(W * 0.73, gY - 22 * scale);
      ctx.lineTo(W * 0.73, gY - 46 * scale);
      ctx.moveTo(W * 0.73, gY - 36 * scale);
      ctx.lineTo(W * 0.81, gY - 36 * scale);
      ctx.lineTo(W * 0.81, gY - 22 * scale);
      ctx.stroke();

      stageGroundY = gY - 22 * scale;
      stageHeroX = W * 0.77;
      drawStageActor({
        ctx,
        charOptsBase,
        ...sharedActorEnv,
        charAsset: heroCharAsset,
        x: stageHeroX,
        groundY: stageGroundY,
        customColor: '#ffffff',
        facing: -1,
        metaphorPose: 'sit_chair',
        actionHint: 'idle',
        attachGear: true,
      });
      // Fishing rod arc + glowing fish catch rising on Payoff
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.moveTo(W * 0.70, gY - 44 * scale);
      ctx.quadraticCurveTo(W * 0.56, gY - 62 * scale, W * 0.52, gY - 22 * scale);
      ctx.stroke();
      ctx.beginPath();
      ctx.lineWidth = 1 * scale;
      ctx.moveTo(W * 0.52, gY - 22 * scale);
      const fishY = lerp(gY + 24 * scale, gY - 12 * scale, payoffT);
      ctx.lineTo(W * 0.52, fishY);
      ctx.stroke();
      if (payoffT > 0.15) {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.ellipse(W * 0.52, fishY, 7 * scale, 4 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (theme === 'basketball') {
      ctx.fillStyle = '#0f131d';
      ctx.fillRect(0, gY, W, H - gY);
      for (const sideX of [W * 0.25, W * 0.75]) {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2 * scale;
        ctx.strokeRect(sideX - 24 * scale, gY - 118 * scale, 48 * scale, 32 * scale);
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 2.4 * scale;
        ctx.beginPath();
        ctx.moveTo(sideX - 10 * scale, gY - 94 * scale);
        ctx.lineTo(sideX + 10 * scale, gY - 94 * scale);
        ctx.stroke();
      }
      drawSafeHeaderLabel(ctx, `${Math.round(lerp(4, 5, normT))}`, W * 0.25, gY - 72 * scale, scale, '#94a3b8', 18);
      drawSafeHeaderLabel(ctx, `${Math.round(lerp(2, 12, payoffT))}`, W * 0.75, gY - 72 * scale, scale, '#F5CE4E', 18);
      stageGroundY = gY;
      stageHeroX = W * 0.72;
      drawStageActor({ ctx, charOptsBase, ...sharedActorEnv, charAsset: oppCharAsset, x: W * 0.22, groundY: gY, customColor: '#71717a', facing: 1, metaphorPose: payoffT > 0.5 ? 'slump_sit' : 'shoot_hoop', actionHint: payoffT > 0.5 ? 'idle' : 'walk' });
      drawStageActor({ ctx, charOptsBase, ...sharedActorEnv, charAsset: heroCharAsset, x: stageHeroX, groundY: gY, customColor: '#ffffff', facing: 1, metaphorPose: 'shoot_hoop', actionHint: 'attack', attachGear: true });
    } else {
      // Campfire Intensity vs Consistency (default split_lr)
      ctx.fillStyle = '#0e121b';
      ctx.fillRect(0, gY, W, H - gY);
      const leftIntensity = Math.max(0.18, lerp(1.35, 0.2, smoothstep(0.35, 0.9, normT)));
      const rightIntensity = lerp(0.75, 1.08, payoffT);
      drawMinimalCampfire(ctx, W * 0.26, gY, leftIntensity, t, scale);
      drawMinimalCampfire(ctx, W * 0.74, gY, rightIntensity, t * 0.85, scale);

      stageGroundY = gY;
      stageHeroX = W * 0.84;
      drawStageActor({
        ctx,
        charOptsBase,
        ...sharedActorEnv,
        charAsset: oppCharAsset,
        x: W * 0.14,
        groundY: gY,
        customColor: '#94a3b8',
        facing: 1,
        metaphorPose: payoffT > 0.55 ? 'slump_sit' : 'laugh_point',
        actionHint: 'idle',
      });
      drawStageActor({
        ctx,
        charOptsBase,
        ...sharedActorEnv,
        charAsset: heroCharAsset,
        x: stageHeroX,
        groundY: gY,
        customColor: '#ffffff',
        facing: -1,
        metaphorPose: 'sit_chair',
        actionHint: payoffT > 0.7 ? 'guard' : 'idle',
        attachGear: true,
      });
    }

    drawSafeHeaderLabel(ctx, leftText, W * 0.25, headerY, scale, '#cbd5e1', isPortrait ? 13 : 16);
    drawSafeHeaderLabel(ctx, rightText, W * 0.75, headerY, scale, '#F5CE4E', isPortrait ? 13 : 16);
  } else if (layout === 'split_tb') {
    const topGroundY = H * 0.43;
    const botGroundY = H * 0.83;
    stageGroundY = botGroundY;

    // Top vs Bottom Volumetric Lights
    drawVolumetricSpotlightCone(ctx, W * 0.5, H * 0.04, W * 0.48, topGroundY, W * 0.75, '148,163,184', 0.16, t, scale);
    drawVolumetricSpotlightCone(ctx, W * 0.5, H * 0.52, W * 0.55, botGroundY, W * 0.78, '255,255,255', 0.22 + payoffT * 0.1, t + 1, scale);

    ctx.fillStyle = '#0d111a';
    ctx.fillRect(0, topGroundY, W, 16 * scale);
    ctx.fillRect(0, botGroundY, W, H - botGroundY);

    // Center Horizontal Divider + Glowing (VS) Badge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(W * 0.08, H * 0.50);
    ctx.lineTo(W * 0.92, H * 0.50);
    ctx.stroke();
    ctx.fillStyle = '#0b0e17';
    ctx.strokeStyle = '#F5CE4E';
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.50, 17 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawSafeHeaderLabel(ctx, 'VS', W * 0.5, H * 0.50, scale, '#F5CE4E', 11);

    // Top Half: Boss / Rival riding boulder while 3 grey workers pull slowly
    const topCrawl = lerp(0, 16 * scale, normT);
    const bxTop = W * 0.24 + topCrawl;
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(bxTop, topGroundY - 22 * scale, 28 * scale, 22 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawStageActor({ ctx, charOptsBase, ...sharedActorEnv, charAsset: oppCharAsset, x: bxTop, groundY: topGroundY - 40 * scale, customColor: '#94a3b8', facing: 1, metaphorPose: 'laugh_point', scaleMul: 0.82, actionHint: 'idle' });
    // Rope + 3 struggling workers
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.8 * scale;
    ctx.beginPath();
    ctx.moveTo(bxTop + 26 * scale, topGroundY - 14 * scale);
    ctx.lineTo(W * 0.78 + topCrawl, topGroundY - 24 * scale);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const topWorkerAsset = companionChars[i % Math.max(1, companionChars.length)] || oppCharAsset || null;
      drawStageActor({
        ctx,
        charOptsBase,
        ...sharedActorEnv,
        charAsset: topWorkerAsset,
        x: W * (0.50 + i * 0.13) + topCrawl,
        groundY: topGroundY,
        customColor: '#71717a',
        facing: 1,
        metaphorPose: 'push_boulder',
        scaleMul: 0.82,
        actionHint: 'walk',
      });
    }

    // Bottom Half: Luminous Hero / Leader pulling up front side-by-side with team -> racing forward!
    const botProgress = lerp(0, W * 0.24, payoffT * 0.8 + normT * 0.2);
    const bxBot = W * 0.20 + botProgress;
    stageHeroX = W * 0.74 + botProgress;
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(bxBot, botGroundY - 22 * scale, 28 * scale, 22 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(bxBot + 26 * scale, botGroundY - 14 * scale);
    ctx.lineTo(W * 0.78 + botProgress, botGroundY - 24 * scale);
    ctx.stroke();
    for (let i = 0; i < 2; i++) {
      const botTeammateAsset = companionChars[i] || heroCharAsset || null;
      drawStageActor({
        ctx,
        charOptsBase,
        ...sharedActorEnv,
        charAsset: botTeammateAsset,
        x: W * (0.46 + i * 0.12) + botProgress,
        groundY: botGroundY,
        customColor: '#cbd5e1',
        facing: 1,
        metaphorPose: 'push_boulder',
        scaleMul: 0.84,
        actionHint: 'walk',
      });
    }
    drawStageActor({ ctx, charOptsBase, ...sharedActorEnv, charAsset: heroCharAsset, x: stageHeroX, groundY: botGroundY, customColor: '#ffffff', facing: 1, metaphorPose: 'push_boulder', scaleMul: 0.90, actionHint: 'walk', attachGear: true });

    drawSafeHeaderLabel(ctx, leftText, W * 0.18, H * 0.11, scale, '#94a3b8', 13);
    drawSafeHeaderLabel(ctx, rightText, W * 0.20, H * 0.56, scale, '#F5CE4E', 13);
  } else if (layout === 'incline_climb') {
    const startX = W * 0.05;
    const startY = H * 0.74;
    const endX = W * 0.96;
    const endY = H * 0.30;

    // Overhead volumetric summit light
    drawVolumetricSpotlightCone(ctx, W * 0.72, 0, W * 0.58, H * 0.58, W * 0.65, '255,255,255', 0.22 + payoffT * 0.12, t, scale);

    if (theme === 'stairs') {
      const steps = 6;
      const stepW = (endX - startX) / steps;
      const stepH = (startY - endY) / steps;
      for (let i = 0; i < steps; i++) {
        const sx = startX + i * stepW;
        const sy = startY - i * stepH;
        const isLast = i === steps - 1;
        ctx.fillStyle = isLast ? 'rgba(245, 206, 78, 0.26)' : '#141925';
        ctx.strokeStyle = isLast ? '#F5CE4E' : 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1.6 * scale;
        ctx.fillRect(sx, sy - stepH, stepW + 2, H - (sy - stepH));
        ctx.strokeRect(sx, sy - stepH, stepW + 2, H - (sy - stepH));
        drawSafeHeaderLabel(ctx, isLast ? 'SUCCESS' : 'FAIL', sx + stepW * 0.5, sy - stepH + 13 * scale, scale, isLast ? '#F5CE4E' : '#94a3b8', 9);
      }
      const climbFrac = lerp(0.14, 0.90, normT);
      const heroX = lerp(startX, endX, climbFrac);
      const heroStepY = lerp(startY, endY, climbFrac);
      stageHeroX = heroX;
      stageGroundY = heroStepY;
      drawStageActor({ ctx, charOptsBase, ...sharedActorEnv, charAsset: heroCharAsset, x: heroX, groundY: heroStepY, customColor: '#ffffff', facing: 1, metaphorPose: 'climb_stair', actionHint: 'walk', attachGear: true });
    } else {
      // Dark angled 28-deg ramp + seated grey doubters + hero pushing giant stone boulder
      ctx.fillStyle = '#121622';
      ctx.beginPath();
      ctx.moveTo(0, startY + 25 * scale);
      ctx.lineTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2 * scale;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      // Doubters / Rival along lower slope
      for (let d = 0; d < 3; d++) {
        const df = 0.14 + d * 0.11;
        const slopeActorAsset = d === 2 ? oppCharAsset : companionChars[d] || oppCharAsset || null;
        drawStageActor({
          ctx,
          charOptsBase,
          ...sharedActorEnv,
          charAsset: slopeActorAsset,
          x: lerp(startX, endX, df),
          groundY: lerp(startY, endY, df),
          customColor: '#525866',
          facing: 1,
          metaphorPose: d === 2 ? 'laugh_point' : 'slump_sit',
          scaleMul: 0.84,
          actionHint: 'idle',
        });
      }

      const pushFrac = lerp(0.40, 0.80, easeInOutCubic(normT));
      const heroX = lerp(startX, endX, pushFrac);
      const heroY = lerp(startY, endY, pushFrac);
      stageHeroX = heroX;
      stageGroundY = heroY;
      const slopeAng = Math.atan2(endY - startY, endX - startX);

      ctx.save();
      ctx.translate(heroX, heroY);
      ctx.rotate(slopeAng * 0.72);
      drawStageActor({ ctx, charOptsBase, ...sharedActorEnv, charAsset: heroCharAsset, x: 0, groundY: 0, customColor: '#ffffff', facing: 1, metaphorPose: 'push_boulder', actionHint: 'walk', attachGear: true });

      // Massive textured stone boulder rotating uphill
      const bx = 38 * scale;
      const by = -28 * scale;
      const br = 28 * scale;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(normT * Math.PI * 2.5);
      const rockGrad = ctx.createRadialGradient(-8 * scale, -8 * scale, 4 * scale, 0, 0, br);
      rockGrad.addColorStop(0, '#94a3b8');
      rockGrad.addColorStop(0.6, '#475569');
      rockGrad.addColorStop(1, '#1e293b');
      ctx.fillStyle = rockGrad;
      ctx.beginPath();
      ctx.arc(0, 0, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
    }
    if (state.storyTitle) {
      drawSafeHeaderLabel(ctx, state.storyTitle, W * 0.5, headerY, scale, '#f8fafc', isPortrait ? 14 : 17);
    }
  } else if (layout === 'cutaway_roots') {
    const surfaceY = H * 0.49;
    stageGroundY = surfaceY;
    stageHeroX = W * 0.63;
    drawVolumetricSpotlightCone(ctx, W * 0.74, 0, W * 0.74, surfaceY, W * 0.42, '255,255,255', 0.20 + payoffT * 0.16, t, scale);

    // Underground subterranean earth box
    const soil = ctx.createLinearGradient(0, surfaceY, 0, H);
    soil.addColorStop(0, '#0f1420');
    soil.addColorStop(1, '#04060b');
    ctx.fillStyle = soil;
    ctx.fillRect(0, surfaceY, W, H - surfaceY);
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(0, surfaceY);
    ctx.lineTo(W, surfaceY);
    ctx.stroke();

    // Left: EGO tall tree with weak shallow roots tilting in Payoff
    const egoTilt = payoffT * 0.24 + Math.sin(t * 4) * 0.04 * payoffT;
    drawTreeWithRoots(ctx, W * 0.27, surfaceY, 1.05, 0.35, t, scale, egoTilt, false);
    drawStageActor({ ctx, charOptsBase, ...sharedActorEnv, charAsset: oppCharAsset, x: W * 0.17, groundY: surfaceY, customColor: '#71717a', facing: 1, metaphorPose: 'laugh_point', scaleMul: 0.84, actionHint: 'idle' });

    // Right: CONFIDENCE small sprout + MASSIVE glowing white root network below ground
    const sproutGrowth = lerp(0.32, 0.92, payoffT);
    const rootDepth = lerp(0.7, 1.28, smoothstep(0.15, 0.85, normT));
    drawTreeWithRoots(ctx, W * 0.73, surfaceY, sproutGrowth, rootDepth, t, scale, 0, true);
    drawStageActor({ ctx, charOptsBase, ...sharedActorEnv, charAsset: heroCharAsset, x: stageHeroX, groundY: surfaceY, customColor: '#ffffff', facing: 1, metaphorPose: payoffT > 0.75 ? 'auto' : 'kneel_plant', celebrateT: payoffT > 0.75 ? 1 : 0, scaleMul: 0.86, actionHint: payoffT > 0.75 ? 'attack' : 'idle', attachGear: true });

    drawSafeHeaderLabel(ctx, leftText, W * 0.27, headerY, scale, '#94a3b8', isPortrait ? 13 : 16);
    drawSafeHeaderLabel(ctx, rightText, W * 0.73, headerY, scale, '#F5CE4E', isPortrait ? 13 : 16);
  } else {
    // 'interior_comic' (Classroom bullies + red "F" grade -> Doctor Payoff OR Dual Court Scoreboard)
    const floorY = H * 0.66;
    stageGroundY = floorY;
    stageHeroX = W * 0.68;
    // Bright backlit window or chalkboard glow
    ctx.fillStyle = '#0e1422';
    ctx.fillRect(W * 0.62, H * 0.22, W * 0.28, H * 0.26);
    const winBeam = ctx.createLinearGradient(W * 0.76, H * 0.22, W * 0.56, floorY);
    winBeam.addColorStop(0, 'rgba(226, 232, 240, 0.28)');
    winBeam.addColorStop(1, 'rgba(226, 232, 240, 0)');
    ctx.fillStyle = winBeam;
    ctx.beginPath();
    ctx.moveTo(W * 0.62, H * 0.22);
    ctx.lineTo(W * 0.90, H * 0.22);
    ctx.lineTo(W * 0.88, floorY);
    ctx.lineTo(W * 0.42, floorY);
    ctx.closePath();
    ctx.fill();

    // Chalkboard
    ctx.fillStyle = '#11221e';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2 * scale;
    ctx.fillRect(W * 0.08, H * 0.26, W * 0.36, H * 0.18);
    ctx.strokeRect(W * 0.08, H * 0.26, W * 0.36, H * 0.18);

    // Perspective room floor
    ctx.fillStyle = '#141925';
    ctx.fillRect(0, floorY, W, H - floorY);

    // Desks + seated laughing bullies
    ctx.fillStyle = '#334155';
    ctx.fillRect(W * 0.18, floorY - 24 * scale, 42 * scale, 4 * scale);
    ctx.fillRect(W * 0.58, floorY - 24 * scale, 42 * scale, 4 * scale);
    drawStageActor({ ctx, charOptsBase, ...sharedActorEnv, charAsset: oppCharAsset, x: W * 0.25, groundY: floorY, customColor: '#71717a', facing: 1, metaphorPose: 'laugh_point', scaleMul: 0.88, actionHint: 'idle' });

    // Hero actor holding red "F" grade (setup/grind) -> Doctor gold aura (payoff)
    drawStageActor({
      ctx,
      charOptsBase: { ...charOptsBase, rimLightColor: payoffT > 0.65 ? '#F5CE4E' : '#ffffff' },
      ...sharedActorEnv,
      charAsset: heroCharAsset,
      x: stageHeroX,
      groundY: floorY,
      customColor: '#ffffff',
      facing: -1,
      metaphorPose: payoffT > 0.65 ? 'auto' : 'slump_sit',
      celebrateT: payoffT > 0.72 ? 0.9 : 0,
      actionHint: payoffT > 0.65 ? 'guard' : 'idle',
      attachGear: true,
    });

    if (payoffT < 0.72) {
      // Selective crimson "F" paper
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(W * 0.60, floorY - 40 * scale, 13 * scale, 17 * scale);
      drawSafeHeaderLabel(ctx, 'F', W * 0.60 + 6.5 * scale, floorY - 31 * scale, scale, '#ef4444', 11);
    }

    // Scoreboard / Title header
    if (activeShot?.leftScore !== undefined || activeShot?.rightScore !== undefined) {
      drawSafeHeaderLabel(ctx, `${activeShot?.leftScore ?? 0}  |  ${activeShot?.rightScore ?? 0}`, W * 0.5, headerY, scale, '#F5CE4E', 16);
    } else if (state.storyTitle) {
      drawSafeHeaderLabel(ctx, state.storyTitle, W * 0.5, headerY, scale, '#F5CE4E', isPortrait ? 14 : 17);
    }
  }

  // Render equipped stage props, dog companion, & extra characters along active stage plane
  if (customStageProps.length > 0 && typeof renderCustomAssetAtAnchor === 'function') {
    customStageProps.forEach((propAsset, pIdx) => {
      const px = clampNumber(W * (0.34 + pIdx * 0.24), W * 0.14, W * 0.86, W * 0.5);
      const propAnchors = {
        groundWorld: { x: px, y: stageGroundY },
        primaryGrip: { x: px, y: stageGroundY - 24 * scale },
        supportGrip: { x: px, y: stageGroundY - 24 * scale },
        torsoWorld: { x: px, y: stageGroundY - 28 * scale },
        headWorld: { x: px, y: stageGroundY - 48 * scale },
      };
      const resolvedPropAct =
        state.customAssetActions?.[propAsset.id] ||
        (typeof resolveCustomAssetAction === 'function'
          ? resolveCustomAssetAction(propAsset, shotText, activeShot?.action || '', 'idle', state.mood)
          : 'idle');
      renderCustomAssetAtAnchor(ctx, propAsset, propAnchors, {
        t,
        scale,
        state: effectiveAssetState,
        palette,
        recoilPulse: 0,
        action: resolvedPropAct,
        width: W,
        height: H,
        groundY: stageGroundY,
        camX: 0,
        glowCtx,
      });
    });
  }
  if (builtInGear.hasDog) {
    drawDogCompanion(ctx, clampNumber(stageHeroX - 42 * scale, W * 0.1, W * 0.9, stageHeroX), stageGroundY, charOptsBase.scale, t, false, false, palette, 0);
  }
  companionChars.forEach((compAsset, idx) => {
    const compX = clampNumber(stageHeroX + (idx % 2 === 0 ? -44 : 44) * scale * (1 + Math.floor(idx / 2)), W * 0.12, W * 0.88, W * 0.5);
    drawStageActor({
      ctx,
      charOptsBase,
      ...sharedActorEnv,
      charAsset: compAsset,
      x: compX,
      groundY: stageGroundY,
      facing: compX <= stageHeroX ? 1 : -1,
      scaleMul: 0.92,
      actionHint: 'walk',
    });
  });

  // Render equipped overlay FX (`fx_fireflies`, `fx_rain`, custom overlays)
  if (customOverlays.length > 0 && typeof renderCustomSceneLayer === 'function') {
    for (const ovAsset of customOverlays) {
      const resolvedOvAct =
        state.customAssetActions?.[ovAsset.id] ||
        (typeof resolveCustomAssetAction === 'function'
          ? resolveCustomAssetAction(ovAsset, shotText, activeShot?.action || '', 'medium', state.mood)
          : 'medium');
      renderCustomSceneLayer(ctx, ovAsset, {
        width: W,
        height: H,
        groundY: stageGroundY,
        camX: 0,
        t,
        scale,
        state: effectiveAssetState,
        palette,
        action: resolvedOvAct,
        glowCtx,
      });
    }
  }

  // Time-Lapse Counter HUD (e.g., DAY 1 -> DAY 365)
  if (state.timelapseCounter?.enabled) {
    const tc = state.timelapseCounter;
    const curVal = Math.round(lerp(tc.startVal ?? 1, tc.endVal ?? 365, smoothstep(0.12, 0.88, normT)));
    drawSafeHeaderLabel(ctx, `${tc.prefix || ''}${curVal}${tc.unit || ''}`, W * 0.5, H * (isPortrait ? 0.19 : 0.18), scale, '#F5CE4E', 12);
  }

  // Comic Speech Bubbles (`state.speechBubbles` + `activeShot.speechBubble`)
  const bubbleCue =
    state.speechBubblesEnabled === false
      ? null
      : (Array.isArray(state.speechBubbles) && state.speechBubbles.find((b) => t >= b.start && t <= b.end)) ||
        (activeShot?.speechBubble ? { text: activeShot.speechBubble, speaker: 'crowd' } : null);
  if (state.speechBubblesEnabled !== false && bubbleCue?.text) {
    const bx = bubbleCue.xPct ? W * bubbleCue.xPct : bubbleCue.speaker === 'hero' ? W * 0.66 : W * 0.42;
    const by = bubbleCue.yPct ? H * bubbleCue.yPct : H * 0.34;
    drawComicSpeechBubble(ctx, bx, by, bubbleCue.text, scale, W * 0.72, 'down');
  }

  ctx.restore();

  // Soft Chiaroscuro Outer Vignette (`rgba(0,0,0,0.65)`)
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.48, Math.min(W, H) * 0.28, W * 0.5, H * 0.48, Math.max(W, H) * 0.78);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(0, 0, 0, 0.65)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  if (state.watermarkText) {
    drawSafeHeaderLabel(ctx, state.watermarkText, W * 0.5, H * (isPortrait ? 0.68 : 0.84), scale, 'rgba(255,255,255,0.36)', 9);
  }

  if (state.endingQuote && payoffT > 0.35) {
    drawEndingQuoteCard(ctx, W, H, scale, state.endingQuote, smoothstep(0.35, 0.7, payoffT));
  }

  // Captions kept cleanly inside Shorts Safe Zone (above bottom 22% UI buttons)
  drawCaptionsOverlay(ctx, W, H, isPortrait, scale, t, state);
}
