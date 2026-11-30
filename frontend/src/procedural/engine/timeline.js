import { getAssetCatalog } from '../assets/assetRegistry.js';
import { getMoodPreset } from '../state/moods.js';
import { clampNumber } from '../state/sceneState.js';
import {
  drawDogCompanion,
  drawDroppedGear,
  drawExplorerScarf,
  drawHorse,
  drawLantern,
  drawRangerHat,
  drawShotgun,
  renderCustomAssetAtAnchor,
  renderCustomSceneLayer,
} from './assets.js';
import { drawFallenStickMan, drawHelperStickMan } from './characters.js';
import {
  drawEnvironmentBackdrop,
  drawEnvironmentForeground,
  easeInOutCubic,
  lerp,
  smoothstep,
} from './environment.js';

export function getStageMetrics(orientation, canvasWidth = null, canvasHeight = null) {
  const isPortrait = orientation !== '16:9';
  const defaultW = isPortrait ? 540 : 960;
  const defaultH = isPortrait ? 960 : 540;
  const width = Number.isFinite(canvasWidth) && canvasWidth > 0 ? canvasWidth : defaultW;
  const height = Number.isFinite(canvasHeight) && canvasHeight > 0 ? canvasHeight : defaultH;
  const scale = isPortrait ? width / 540 : (height / 540) * 0.92;
  const groundY = height * 0.78;
  return {
    width,
    height,
    isPortrait,
    scale,
    groundY,
  };
}

function drawAnchorGizmos(ctx, anchors, scale) {
  const pts = [
    ['primaryGrip', '#22d3ee', anchors.primaryGrip, 16, 12],
    ['supportGrip', '#34d399', anchors.supportGrip, 18, -14],
    ['muzzlePoint', '#f43f5e', anchors.muzzlePoint, 22, 2],
    ['handWorld', '#f5ce4e', anchors.handWorld, -68, 18],
    ['headWorld', '#a78bfa', anchors.headWorld, 16, -16],
    ['saddleWorld', '#fb923c', anchors.saddleWorld, -76, -18],
    ['bridleWorld', '#f472b6', anchors.bridleWorld, 16, -24],
  ];

  ctx.save();
  ctx.font = `600 ${Math.round(9.5 * scale)}px "JetBrains Mono", monospace`;
  for (const [label, col, pt, ox, oy] of pts) {
    if (!pt) continue;
    const lx = pt.x + ox * scale;
    const ly = pt.y + oy * scale;
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.2 * scale;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(lx, ly);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 3.2 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText(label, lx + (ox >= 0 ? 3 : -2) * scale, ly + 3 * scale);
  }
  ctx.restore();
}

function drawSandboxCleanBackdrop(ctx, width, height, groundY, mode) {
  if (mode === 'checker') {
    const tile = 16;
    for (let y = 0; y < height; y += tile) {
      for (let x = 0; x < width; x += tile) {
        const even = ((x / tile + y / tile) & 1) === 0;
        ctx.fillStyle = even ? '#181c28' : '#12151f';
        ctx.fillRect(x, y, tile, tile);
      }
    }
  } else {
    const grad = ctx.createRadialGradient(
      width * 0.48,
      height * 0.45,
      24,
      width * 0.5,
      height * 0.5,
      width * 0.72
    );
    grad.addColorStop(0, '#1f2536');
    grad.addColorStop(1, '#0d1018');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fillRect(0, groundY, width, height - groundY);
  ctx.strokeStyle = 'rgba(245, 206, 78, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.lineTo(width, groundY);
  ctx.stroke();
}

function drawDiscoveryRelic(ctx, x, groundY, scale, t, palette) {
  const pulse = 0.72 + 0.28 * Math.sin(t * 4.5);
  const floatY = groundY - (18 + Math.sin(t * 2.8) * 4.2) * scale;
  ctx.save();

  // Soft ground light pool cast by the crystal relic
  const groundPool = ctx.createRadialGradient(x, groundY, 2 * scale, x, groundY, 46 * scale);
  groundPool.addColorStop(0, 'rgba(245, 206, 78, 0.34)');
  groundPool.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = groundPool;
  ctx.beginPath();
  ctx.ellipse(x, groundY + 1 * scale, 46 * scale, 10 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const glow = ctx.createRadialGradient(x, floatY, 2 * scale, x, floatY, 48 * scale);
  glow.addColorStop(0, palette?.lanternGlow || 'rgba(245, 206, 78, 0.85)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, floatY, 48 * scale * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Matte stone pedestal with bevel
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(x - 16 * scale, groundY - 6 * scale, 32 * scale, 6 * scale);
  ctx.fillStyle = '#334155';
  ctx.fillRect(x - 13 * scale, groundY - 10 * scale, 26 * scale, 4 * scale);

  // Floating crystal relic with specular facet glint
  ctx.fillStyle = '#f5ce4e';
  ctx.strokeStyle = '#fffbeb';
  ctx.lineWidth = 1.5 * scale;
  ctx.beginPath();
  ctx.moveTo(x, floatY - 15 * scale);
  ctx.lineTo(x + 9.5 * scale, floatY);
  ctx.lineTo(x, floatY + 12.5 * scale);
  ctx.lineTo(x - 9.5 * scale, floatY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.moveTo(x, floatY - 14 * scale);
  ctx.lineTo(x + 4 * scale, floatY - 1 * scale);
  ctx.lineTo(x, floatY + 2 * scale);
  ctx.lineTo(x - 4 * scale, floatY - 1 * scale);
  ctx.closePath();
  ctx.fill();

  // Orbiting arcane rune sparks
  for (let i = 0; i < 3; i++) {
    const ang = t * 2.1 + i * ((Math.PI * 2) / 3);
    const rx = x + Math.cos(ang) * 16 * scale;
    const ry = floatY + Math.sin(ang) * 6 * scale;
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(rx, ry, 1.8 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function wrapCaptionLines(ctx, text, maxWidth) {
  const words = String(text || '').trim().split(/\s+/);
  if (!words.length || !words[0]) return [];
  const lines = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    const m = typeof ctx.measureText === 'function' ? ctx.measureText(test).width : test.length * 8;
    if (m <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines.slice(0, 3);
}

function drawCaptionsOverlay(ctx, W, H, isPortrait, scale, t, state) {
  if (!state.captionEnabled || !Array.isArray(state.captions) || state.captions.length === 0) {
    return;
  }
  const activeCue = state.captions.find((c) => t >= c.start && t <= c.end);
  if (!activeCue || !activeCue.text) return;

  const style = state.captionStyle || 'bottom';
  const cueDur = Math.max(0.25, activeCue.end - activeCue.start);
  const cueProg = clampNumber((t - activeCue.start) / cueDur, 0, 1, 0);
  const fade = smoothstep(0, 0.14, cueProg) * (1 - smoothstep(0.86, 1.0, cueProg));

  ctx.save();
  ctx.globalAlpha = fade;
  const fontSize = Math.round((isPortrait ? 20 : 21) * scale * (style === 'bold' ? 1.15 : 1.0));
  ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const maxBoxW = W * (isPortrait ? 0.84 : 0.76);
  const lines = wrapCaptionLines(ctx, activeCue.text, maxBoxW - 28 * scale);
  if (lines.length === 0) {
    ctx.restore();
    return;
  }

  const lineH = fontSize * 1.28;
  const textBlockH = lines.length * lineH;
  const padX = 18 * scale;
  const padY = 10 * scale;

  let longestLineW = 0;
  for (const ln of lines) {
    const w = typeof ctx.measureText === 'function' ? ctx.measureText(ln).width : ln.length * fontSize * 0.55;
    if (w > longestLineW) longestLineW = w;
  }
  const boxW = Math.min(maxBoxW, longestLineW + padX * 2);
  const boxH = textBlockH + padY * 2;
  const centerY =
    style === 'center' ? H * 0.50 : style === 'bold' ? H * 0.82 : H * 0.89;

  if (style === 'bold') {
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, 5 * scale);
    ctx.strokeStyle = 'rgba(7, 8, 13, 0.92)';
    for (let i = 0; i < lines.length; i++) {
      const ly = centerY - textBlockH / 2 + lineH * (i + 0.5);
      if (typeof ctx.strokeText === 'function') {
        ctx.strokeText(lines[i], W / 2, ly);
      }
      ctx.fillStyle = i === lines.length - 1 ? '#F5CE4E' : '#FFFFFF';
      ctx.fillText(lines[i], W / 2, ly);
    }
  } else {
    const bx = W / 2 - boxW / 2;
    const by = centerY - boxH / 2;
    ctx.fillStyle = 'rgba(8, 11, 18, 0.82)';
    ctx.strokeStyle = 'rgba(245, 206, 78, 0.35)';
    ctx.lineWidth = 1.4 * scale;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(bx, by, boxW, boxH, 14 * scale);
    } else {
      ctx.rect(bx, by, boxW, boxH);
    }
    ctx.fill();
    ctx.stroke();

    // Subtle progress accent along bottom edge
    ctx.fillStyle = '#F5CE4E';
    ctx.fillRect(bx + 12 * scale, by + boxH - 2.5 * scale, Math.max(0, (boxW - 24 * scale) * cueProg), 2 * scale);

    ctx.fillStyle = '#F8FAFC';
    for (let i = 0; i < lines.length; i++) {
      const ly = by + padY + lineH * (i + 0.5);
      ctx.fillText(lines[i], W / 2, ly);
    }
  }
  ctx.restore();
}

/**
 * Pure deterministic renderer driven strictly by exact timestamp `seconds`.
 * Supports multi-template choreography (`rescue`, `chase`, `standoff`, `discovery`),
 * smooth `cameraZoom`, and deterministic burned-in timed captions.
 */
export function renderAt(
  ctx,
  canvasWidth,
  canvasHeight,
  seconds,
  state,
  allowAudio = false,
  sfxEngine = null,
  assetCatalog = null
) {
  if (!ctx || !state) return;

  const duration = clampNumber(state.duration, 4.0, 180.0, 12.0);
  const t = clampNumber(seconds, 0, duration, 0);
  // Normalized 0..12s choreography timeline so templates scale cleanly across any duration
  const u = (t / duration) * 12.0;

  const metrics = getStageMetrics(state.orientation, canvasWidth, canvasHeight);
  const { width: W, height: H, isPortrait, scale, groundY } = metrics;
  const palette = getMoodPreset(state.mood);
  const catalog = Array.isArray(assetCatalog) ? assetCatalog : getAssetCatalog();
  const enabledSet = new Set(state.enabledAssetIds || []);

  const template = state.storyTemplate || 'rescue';
  const zoom = clampNumber(state.cameraZoom, 0.85, 1.35, 1.0);

  const hasHorse = Boolean(state.hasHorse || enabledSet.has('horse'));
  const hasDog = Boolean(state.hasDog || enabledSet.has('dog_companion'));
  const hasLantern = Boolean(state.hasLantern || enabledSet.has('lantern'));
  const hasBackpack = Boolean(state.hasBackpack || enabledSet.has('backpack'));
  const hasDroppedGear = Boolean(state.hasDroppedGear || enabledSet.has('dropped_gear'));
  const hasShotgun = enabledSet.has('field_shotgun');
  const hasHat = enabledSet.has('ranger_hat');
  const hasScarf = enabledSet.has('explorer_scarf');

  const fallenWorldX = isPortrait ? W * 0.80 : W * 0.74;
  const startWorldX = isPortrait ? W * 0.14 : W * 0.08;
  const maxCamX =
    template === 'chase'
      ? isPortrait
        ? W * 0.42
        : W * 0.28
      : isPortrait
      ? W * 0.26
      : W * 0.13;
  const camX =
    template === 'chase'
      ? smoothstep(0.0, 9.6, u) * maxCamX
      : easeInOutCubic(smoothstep(0.0, 5.6, u)) * maxCamX;

  const customBgs = [];
  const customChars = [];
  const customEquip = [];
  const customOverlays = [];
  for (const asset of catalog) {
    if (!asset.isCustom || !enabledSet.has(asset.id)) continue;
    const role = asset.assetRole || 'equipment';
    if (role === 'background') customBgs.push(asset);
    else if (role === 'character') customChars.push(asset);
    else if (role === 'overlay') customOverlays.push(asset);
    else customEquip.push(asset);
  }

  ctx.save();
  if (Math.abs(zoom - 1.0) > 0.005) {
    const pivotX = W * 0.5;
    const pivotY = groundY - 52 * scale;
    ctx.translate(pivotX, pivotY);
    ctx.scale(zoom, zoom);
    ctx.translate(-pivotX, -pivotY);
  }

  if (customBgs.length > 0) {
    ctx.fillStyle = palette.skyTop || '#07080d';
    ctx.fillRect(0, 0, W, H);
    for (const bgAsset of customBgs) {
      renderCustomSceneLayer(ctx, bgAsset, {
        width: W,
        height: H,
        groundY,
        camX,
        t: u,
        scale,
        state,
        palette,
      });
    }
  } else {
    drawEnvironmentBackdrop(ctx, metrics, t, camX, palette, state.mood, state.sceneTheme || 'forest');
  }

  // Target figure / relic positioning per template
  let targetWorldX = fallenWorldX;
  if (template === 'chase') {
    const runnerEsc = lerp(W * 0.46, W * 0.94, easeInOutCubic(smoothstep(0.0, 8.8, u)));
    targetWorldX = runnerEsc;
  }
  const targetScreenX = targetWorldX - camX;

  if (hasDroppedGear && template === 'rescue') {
    drawDroppedGear(ctx, targetScreenX, groundY, scale);
  }

  // Helper world motion per template
  const stopGap = template === 'standoff' ? 128 * scale : template === 'chase' ? 54 * scale : 46 * scale;
  const targetHelperX = targetWorldX - stopGap;
  const horseStopX = targetWorldX - (template === 'standoff' ? 165 * scale : 105 * scale);

  let helperWorldX;
  if (template === 'chase') {
    const chaseProg = easeInOutCubic(smoothstep(0.0, 8.6, u));
    helperWorldX = lerp(startWorldX, targetHelperX, chaseProg);
  } else if (hasHorse) {
    const rideProg = easeInOutCubic(smoothstep(0.0, 4.7, u));
    const dismountApproach = easeInOutCubic(smoothstep(5.0, 6.1, u));
    helperWorldX =
      lerp(startWorldX, horseStopX, rideProg) +
      dismountApproach * (targetHelperX - horseStopX);
  } else {
    helperWorldX = lerp(startWorldX, targetHelperX, easeInOutCubic(smoothstep(0.0, 5.9, u)));
  }
  const helperScreenX = helperWorldX - camX;

  let horseAnchors = null;
  if (hasHorse) {
    const rideProg =
      template === 'chase'
        ? easeInOutCubic(smoothstep(0.0, 8.4, u))
        : easeInOutCubic(smoothstep(0.0, 4.7, u));
    const horseWorldX = lerp(startWorldX, horseStopX, rideProg);
    const galloping = template === 'chase' ? u < 8.4 : u < 4.7;
    horseAnchors = drawHorse(
      ctx,
      horseWorldX - camX,
      groundY,
      t * (template === 'chase' ? 13 : 9.5),
      galloping,
      u > 10.2 ? (t - 10.2) * 2 : t * 0.4,
      scale,
      palette
    );
  }

  if (hasDog) {
    const dogAdvance = easeInOutCubic(smoothstep(0.0, template === 'chase' ? 7.8 : 3.6, u));
    const dogApproach = easeInOutCubic(smoothstep(3.6, 5.8, u));
    const dogWorldX =
      lerp(startWorldX + 48 * scale, targetWorldX - 72 * scale, dogAdvance) + dogApproach * 12 * scale;
    drawDogCompanion(
      ctx,
      dogWorldX - camX,
      groundY,
      t * (template === 'chase' ? 14 : 11),
      template === 'chase' ? u < 8.2 : u < 3.6,
      u >= 3.6 && u < 5.9 && template === 'rescue',
      u >= 9.6,
      scale,
      palette
    );
  }

  // Secondary character or Relic depending on storyTemplate
  const compPose = state.companionPose || 'auto';
  const heroScaleMul = clampNumber(state.heroScale, 0.75, 1.45, 1.0);
  const compScale = scale * clampNumber(state.companionScale, 0.75, 1.45, 1.0);
  const compColor = state.companionColor || '';
  let fallenAnchors = { graspHandWorld: { x: targetScreenX - 18 * compScale, y: groundY - 22 * compScale } };
  if (template === 'discovery') {
    drawDiscoveryRelic(ctx, targetScreenX, groundY, scale, t, palette);
    if (state.twoFriendsMode) {
      // Second friend walks beside the hero, kneels to inspect, and celebrates together
      const friendWalking = u < 5.9;
      const friendCrouch = smoothstep(6.0, 7.4, u) * (1 - smoothstep(8.4, 9.8, u));
      const friendCheer = smoothstep(9.8, 10.9, u);
      const friendJump = friendCheer > 0.1 ? Math.abs(Math.sin(t * 5.5)) * 8 * scale * friendCheer : 0;
      const friendScreenX = helperScreenX - 36 * scale;
      drawHelperStickMan(ctx, {
        t: t * 0.96 - 0.7,
        helperScreenX: friendScreenX,
        groundY: groundY - friendJump,
        scale: compScale,
        isRiding: false,
        isWalking: friendWalking,
        crouchT: friendCrouch,
        braceBack: 0,
        rescueBlend: 0,
        celebrateT: friendCheer,
        horseAnchors: null,
        fallenGraspHandWorld: { x: targetScreenX, y: groundY - 24 * scale },
        hasBackpack: true,
        hasTwoHandTool: false,
        aimT: 0,
        recoilT: 0,
        skinId: state.skinId,
        customColor: compColor || '#38bdf8',
        palette,
      });
    }
  } else if (compPose === 'mounted' && horseAnchors && (template !== 'rescue' || u >= 8.8)) {
    // In Rescue, wait until after the Pull Up beat (u >= 8.8) to lift & mount onto horseback
    const mountT = template === 'rescue' ? easeInOutCubic(smoothstep(8.8, 9.8, u)) : 1;
    const targetSeatX = horseAnchors.saddleWorld.x - 14 * scale;
    const targetSeatY = horseAnchors.saddleWorld.y - 2 * scale;
    const passengerX = lerp(targetScreenX, targetSeatX, mountT);
    const passengerY = lerp(horseAnchors.saddleWorld.y + 12 * scale, targetSeatY, mountT);
    const passengerAnchors = {
      ...horseAnchors,
      saddleWorld: { x: passengerX, y: passengerY },
      bridleWorld: {
        x: passengerX + 16 * scale,
        y: passengerY - 14 * scale,
      },
    };
    const compAnchors = drawHelperStickMan(ctx, {
      t: t * 0.95 - 0.4,
      helperScreenX: passengerX,
      groundY,
      scale: compScale,
      isRiding: true,
      isWalking: false,
      crouchT: 0,
      braceBack: 0,
      rescueBlend: 0,
      celebrateT: 0,
      horseAnchors: passengerAnchors,
      fallenGraspHandWorld: passengerAnchors.saddleWorld,
      hasBackpack: false,
      hasTwoHandTool: false,
      aimT: 0,
      recoilT: 0,
      skinId: state.skinId,
      customColor: compColor || '#38bdf8',
      palette,
    });
    fallenAnchors = { graspHandWorld: compAnchors.handWorld };
  } else if (template === 'standoff' || template === 'chase') {
    const liftVal = compPose === 'fallen' ? 0 : compPose === 'kneeling' ? 0.55 : 1;
    fallenAnchors = drawFallenStickMan(
      ctx,
      targetScreenX,
      groundY,
      compScale,
      {
        liftT: liftVal,
        graspT: 0,
        noticeT: smoothstep(3.0, 4.2, u),
      },
      palette,
      state.skinId,
      compColor
    );
  } else {
    const baseLiftT = easeInOutCubic(smoothstep(7.8, 10.2, u));
    const liftT = compPose === 'standing' ? 1 : compPose === 'kneeling' ? 0.55 : compPose === 'fallen' ? 0 : baseLiftT;
    const graspT = smoothstep(6.7, 7.6, u);
    const noticeT = smoothstep(3.9, 5.0, u);
    fallenAnchors = drawFallenStickMan(
      ctx,
      targetScreenX,
      groundY,
      compScale,
      { liftT, graspT, noticeT },
      palette,
      state.skinId,
      compColor
    );
  }

  const isRiding = hasHorse && (template === 'chase' ? u < 8.4 : u < 5.0);
  const isWalking = !hasHorse && (template === 'chase' ? u < 8.6 : u < 5.9);
  const crouchT =
    template === 'rescue'
      ? smoothstep(6.0, 7.1, u) * (1 - smoothstep(8.2, 10.1, u))
      : template === 'discovery'
      ? smoothstep(6.0, 7.4, u) * (1 - smoothstep(8.4, 9.8, u))
      : 0;
  const braceBack =
    template === 'rescue'
      ? smoothstep(7.8, 9.6, u) * (1 - smoothstep(9.8, 10.6, u)) * 9 * scale
      : 0;
  const rescueBlend =
    template === 'rescue' ? smoothstep(6.2, 7.2, u) * (1 - smoothstep(10.1, 10.8, u)) : 0;
  const celebrateT = smoothstep(10.2, 11.1, u);
  const aimT =
    template === 'standoff'
      ? smoothstep(5.2, 6.4, u) * (1 - smoothstep(10.0, 10.8, u))
      : hasShotgun
      ? 0.85
      : 0;
  const recoilT =
    template === 'standoff'
      ? smoothstep(8.15, 8.3, u) * (1 - smoothstep(8.35, 8.9, u))
      : 0;

  const helperAnchors = drawHelperStickMan(ctx, {
    t: t * (template === 'chase' ? 1.3 : 1.0),
    helperScreenX,
    groundY,
    scale: scale * heroScaleMul,
    isRiding,
    isWalking,
    crouchT,
    braceBack,
    rescueBlend,
    celebrateT,
    horseAnchors,
    fallenGraspHandWorld: fallenAnchors.graspHandWorld,
    hasBackpack,
    hasTwoHandTool: (hasShotgun || template === 'standoff') && !isRiding,
    aimT,
    recoilT,
    skinId: state.skinId,
    customColor: state.heroColor || '',
    palette,
  });

  if (hasScarf) {
    drawExplorerScarf(ctx, helperAnchors.torsoWorld, scale, t, palette);
  }
  if (hasHat) {
    drawRangerHat(ctx, helperAnchors.headWorld, scale);
  }
  if (hasShotgun && !isRiding && rescueBlend < 0.25) {
    helperAnchors.muzzlePoint = drawShotgun(
      ctx,
      helperAnchors.primaryGrip,
      helperAnchors.supportGrip,
      scale,
      recoilT
    );
  }
  if (hasLantern) {
    drawLantern(ctx, helperAnchors.lanternHandWorld, Math.sin(u * 5) * 0.14, scale, palette);
  }

  const fullAnchors = {
    ...helperAnchors,
    ...(horseAnchors || {}),
  };
  for (const charAsset of customChars) {
    renderCustomSceneLayer(ctx, charAsset, {
      x: helperScreenX + 28 * scale,
      y: groundY,
      groundY,
      width: W,
      height: H,
      camX,
      t: u,
      scale,
      state,
      palette,
    });
  }
  for (const asset of customEquip) {
    renderCustomAssetAtAnchor(ctx, asset, fullAnchors, {
      t: u,
      scale,
      state,
      palette,
      recoilPulse: recoilT,
      width: W,
      height: H,
      groundY,
      camX,
    });
  }

  // Combat clash shockwave in Fighting Arena theme
  if (state.sceneTheme === 'arena' && u >= 7.8 && u <= 9.6) {
    const burst = smoothstep(7.8, 8.2, u) * (1 - smoothstep(8.7, 9.6, u));
    if (burst > 0.03) {
      const clashX = lerp(helperScreenX, targetScreenX, 0.5);
      const clashY = groundY - 42 * scale;
      ctx.save();
      ctx.globalAlpha = burst * 0.9;
      ctx.strokeStyle = '#f5ce4e';
      ctx.lineWidth = 2.6 * scale;
      ctx.beginPath();
      ctx.arc(clashX, clashY, (12 + (u - 7.8) * 38) * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Beat alert symbol at mid-story climax/spot
  const alertWindow = template === 'standoff' ? u >= 3.4 && u <= 4.8 : u >= 3.8 && u <= 5.2;
  if (alertWindow) {
    const startW = template === 'standoff' ? 3.4 : 3.8;
    const endW = template === 'standoff' ? 4.8 : 5.2;
    const pop = smoothstep(startW, startW + 0.25, u) * (1 - smoothstep(endW - 0.3, endW, u));
    ctx.save();
    ctx.globalAlpha = pop;
    ctx.fillStyle = template === 'standoff' ? '#fb7185' : '#f5ce4e';
    ctx.font = `700 ${Math.round(20 * scale)}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(
      template === 'discovery' ? '?' : '!',
      helperAnchors.headWorld.x,
      helperAnchors.headWorld.y - 20 * scale
    );
    ctx.restore();
  }

  if (customBgs.length === 0) {
    drawEnvironmentForeground(ctx, metrics, t, camX, palette, state.mood);
  }
  for (const ovAsset of customOverlays) {
    renderCustomSceneLayer(ctx, ovAsset, {
      width: W,
      height: H,
      groundY,
      camX,
      t: u,
      scale,
      state,
      palette,
    });
  }
  ctx.restore();

  // Render sharp opening Title Text Card (when enabled) + burned-in timed captions overlay
  if (state.titleOverlayEnabled && state.storyTitle && t <= Math.min(3.2, duration * 0.35)) {
    const titleFade = smoothstep(0, 0.35, t) * (1 - smoothstep(2.4, 3.1, t));
    if (titleFade > 0.02) {
      ctx.save();
      ctx.globalAlpha = titleFade;
      ctx.font = `800 ${Math.round((isPortrait ? 24 : 26) * scale)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(3, 5 * scale);
      ctx.strokeStyle = 'rgba(7, 8, 13, 0.9)';
      if (typeof ctx.strokeText === 'function') {
        ctx.strokeText(state.storyTitle, W / 2, H * 0.22);
      }
      ctx.fillStyle = '#F5CE4E';
      ctx.fillText(state.storyTitle, W / 2, H * 0.22);
      ctx.restore();
    }
  }

  drawCaptionsOverlay(ctx, W, H, isPortrait, scale, t, state);

  if (allowAudio && sfxEngine) {
    sfxEngine.syncPlayback(t, state, true);
  }
}

/**
 * Live Stick-Man Action Sandbox renderer for testing equipment, poses, costumes,
 * world anchors, and raw pasted <canvas> drawing code with full try/catch isolation.
 */
export function renderSandboxDummy(ctx, width, height, seconds, opts) {
  const {
    mood = 'forest_calm',
    bgMode = 'studio',
    action = 'idle',
    recoilPulse = 0,
    skinId = 'default',
    showAnchors = false,
    showHorseRig = false,
    hideDummy = false,
    hasHat = false,
    hasScarf = false,
    hasBackpack = false,
    previewAsset = null,
  } = opts || {};

  const metrics = {
    width,
    height,
    isPortrait: false,
    scale: Math.min(width / 460, height / 320) * 1.15,
    groundY: height * 0.78,
  };
  const palette = getMoodPreset(mood);
  const { scale, groundY } = metrics;

  const isMoving = action === 'walk' || action === 'trot';
  const camX = isMoving ? seconds * (action === 'trot' ? 90 : 48) : 0;
  const previewRole = previewAsset?.assetRole || 'equipment';
  let runtimeError = '';

  if (previewAsset && previewRole === 'background' && previewAsset.drawCode) {
    ctx.fillStyle = '#0d1018';
    ctx.fillRect(0, 0, width, height);
    const bgRes = renderCustomSceneLayer(ctx, previewAsset, {
      width,
      height,
      groundY,
      camX,
      t: seconds,
      scale,
      palette,
      state: {},
    });
    if (bgRes.error) runtimeError = bgRes.error;
  } else if (bgMode === 'mood') {
    drawEnvironmentBackdrop(ctx, metrics, seconds, camX, palette, mood);
  } else {
    drawSandboxCleanBackdrop(ctx, width, height, groundY, bgMode);
  }

  let horseAnchors = null;
  let anchors = null;

  if (!hideDummy) {
    if (showHorseRig) {
      horseAnchors = drawHorse(
        ctx,
        width * 0.34,
        groundY,
        seconds * (action === 'trot' ? 12 : 6),
        action === 'trot',
        seconds * 0.7,
        scale,
        palette
      );
    }

    const isAim = action === 'aim' || action === 'fire';
    const twoHand = previewAsset?.gripType === 'two_hand_rifle';
    anchors = drawHelperStickMan(ctx, {
      t: seconds * (action === 'trot' ? 1.45 : 1.0),
      helperScreenX: width * 0.46,
      groundY,
      scale,
      isRiding: showHorseRig,
      isWalking: isMoving && !showHorseRig,
      crouchT: 0,
      braceBack: 0,
      rescueBlend: 0,
      celebrateT: 0,
      horseAnchors,
      fallenGraspHandWorld: { x: width * 0.65, y: groundY - 20 * scale },
      hasBackpack,
      hasTwoHandTool: twoHand || isAim,
      aimT: isAim ? 1.0 : 0.25,
      recoilT: recoilPulse,
      skinId,
      palette,
    });

    if (hasScarf) {
      drawExplorerScarf(ctx, anchors.torsoWorld, scale, seconds, palette);
    }
    if (hasHat) {
      drawRangerHat(ctx, anchors.headWorld, scale);
    }
  }

  if (previewAsset) {
    if (previewRole === 'character' && previewAsset.drawCode) {
      const charRes = renderCustomSceneLayer(ctx, previewAsset, {
        x: hideDummy ? width * 0.5 : width * 0.64,
        y: groundY,
        groundY,
        width,
        height,
        camX,
        t: seconds,
        scale,
        palette,
        state: {},
      });
      if (charRes.error) runtimeError = charRes.error;
    } else if (previewRole === 'overlay' && previewAsset.drawCode) {
      const ovRes = renderCustomSceneLayer(ctx, previewAsset, {
        width,
        height,
        groundY,
        camX,
        t: seconds,
        scale,
        palette,
        state: {},
      });
      if (ovRes.error) runtimeError = ovRes.error;
    } else if (previewRole === 'equipment' && anchors) {
      if (previewAsset.isCustom || previewAsset.drawCode) {
        const res = renderCustomAssetAtAnchor(
          ctx,
          previewAsset,
          { ...anchors, ...(horseAnchors || {}) },
          { t: seconds, scale, palette, recoilPulse, width, height, groundY, camX }
        );
        runtimeError = res.error || '';
      } else if (previewAsset.builtInKind === 'shotgun') {
        anchors.muzzlePoint = drawShotgun(
          ctx,
          anchors.primaryGrip,
          anchors.supportGrip,
          scale,
          recoilPulse
        );
      } else if (previewAsset.builtInKind === 'lantern') {
        drawLantern(ctx, anchors.handWorld, Math.sin(seconds * 4) * 0.16, scale, palette);
      } else if (previewAsset.builtInKind === 'ranger_hat') {
        drawRangerHat(ctx, anchors.headWorld, scale);
      } else if (previewAsset.builtInKind === 'explorer_scarf') {
        drawExplorerScarf(ctx, anchors.torsoWorld, scale, seconds, palette);
      }
    }
  }

  if (bgMode === 'mood' && previewRole !== 'background') {
    drawEnvironmentForeground(ctx, metrics, seconds, camX, palette, mood);
  }

  if (showAnchors && anchors) {
    drawAnchorGizmos(ctx, { ...anchors, ...(horseAnchors || {}) }, scale);
  }

  return { runtimeError };
}
