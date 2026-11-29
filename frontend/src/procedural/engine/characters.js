import { getSkinPreset } from '../assets/assetRegistry.js';
import { drawBackpack } from './assets.js';
import { lerp } from './environment.js';

/**
 * Shared bone/joint stroke helpers and stateless character renderers
 * exposing unified world-space anchors:
 * primaryGrip, supportGrip, muzzlePoint, handWorld, headWorld, torsoWorld, groundWorld.
 */

export function drawJointLimb(ctx, x0, y0, x1, y1, x2, y2, width) {
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

export function drawStickFigureBase(ctx, pose, options) {
  const {
    hipX, hipY,
    shoulderX, shoulderY,
    headX, headY,
    lElbowX, lElbowY, lHandX, lHandY,
    rElbowX, rElbowY, rHandX, rHandY,
    lKneeX, lKneeY, lFootX, lFootY,
    rKneeX, rKneeY, rFootX, rFootY,
  } = pose;

  const {
    color,
    glow,
    scale = 1,
    hasBackpack = false,
    backpackSide = -1,
    groundY = Math.max(lFootY, rFootY),
    t = 0,
    facing = 1,
  } = options;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Directional soft ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(hipX - 2 * scale, groundY + 1.5 * scale, 15 * scale, 4.2 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowColor = glow;
  ctx.shadowBlur = 12 * scale;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  // Far-side limbs (left leg & left arm) drawn behind torso with subtle depth dimming
  ctx.save();
  ctx.globalAlpha = 0.82;
  drawJointLimb(ctx, hipX, hipY, lKneeX, lKneeY, lFootX, lFootY, 4.0 * scale);
  drawJointLimb(ctx, shoulderX, shoulderY, lElbowX, lElbowY, lHandX, lHandY, 3.4 * scale);
  ctx.restore();

  if (hasBackpack) {
    drawBackpack(ctx, { x: hipX, y: hipY }, { x: shoulderX, y: shoulderY }, scale, backpackSide);
  }

  // Core torso
  ctx.lineWidth = 5 * scale;
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(shoulderX, shoulderY);
  ctx.stroke();

  // Near-side leg
  drawJointLimb(ctx, hipX, hipY, rKneeX, rKneeY, rFootX, rFootY, 4.2 * scale);

  // Head + subtle rim highlight + periodic blinking eye glint
  ctx.beginPath();
  ctx.arc(headX, headY, 9.5 * scale, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1.1 * scale;
  ctx.beginPath();
  ctx.arc(headX, headY, 8.6 * scale, -Math.PI * 0.85, -Math.PI * 0.18);
  ctx.stroke();

  const blink = (t % 3.8) > 3.66;
  ctx.fillStyle = 'rgba(10, 11, 14, 0.72)';
  if (blink) {
    ctx.fillRect(headX + facing * 3.2 * scale, headY - 1.5 * scale, 3.2 * scale, 1.0 * scale);
  } else {
    ctx.beginPath();
    ctx.arc(headX + facing * 4.5 * scale, headY - 1.2 * scale, 1.45 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Near-side arm
  drawJointLimb(ctx, shoulderX, shoulderY, rElbowX, rElbowY, rHandX, rHandY, 3.6 * scale);
  ctx.restore();

  const torsoWorld = {
    x: lerp(hipX, shoulderX, 0.55),
    y: lerp(hipY, shoulderY, 0.55),
  };

  return {
    primaryGrip: { x: rHandX, y: rHandY },
    supportGrip: { x: lHandX, y: lHandY },
    handWorld: { x: lHandX, y: lHandY },
    lanternHandWorld: { x: lHandX, y: lHandY },
    headWorld: { x: headX, y: headY },
    torsoWorld,
    groundWorld: { x: hipX, y: groundY },
    muzzlePoint: { x: rHandX + 34 * scale, y: rHandY - 2 * scale },
  };
}

export function drawFallenStickMan(ctx, fallenScreenX, groundY, scale, anim, palette, skinId = 'default', customColor = '') {
  const { liftT, graspT, noticeT } = anim;
  const skin = getSkinPreset(skinId);
  const color = customColor || (skinId === 'default' ? palette.charSecondary : skin.secondary);

  const hipX = lerp(fallenScreenX + 12 * scale, fallenScreenX + 4 * scale, liftT);
  const hipY = lerp(groundY - 5 * scale, groundY - 38 * scale, liftT);
  const shoulderX = lerp(fallenScreenX + 34 * scale, fallenScreenX + 4 * scale, liftT);
  const shoulderY = lerp(groundY - 11 * scale, groundY - 68 * scale, liftT);
  const headX = lerp(fallenScreenX + 45 * scale, fallenScreenX + 4 * scale, liftT);
  const headY = lerp(groundY - 17 * scale, groundY - 82 * scale, liftT);

  const reachHandX = lerp(fallenScreenX + 20 * scale, fallenScreenX - 20 * scale, Math.max(noticeT * 0.5, graspT));
  const reachHandY = lerp(groundY - 4 * scale, groundY - 34 * scale, Math.max(noticeT * 0.4, graspT));
  const rHandX = lerp(reachHandX, fallenScreenX - 18 * scale, liftT);
  const rHandY = lerp(reachHandY, groundY - 46 * scale, liftT);

  const anchors = drawStickFigureBase(
    ctx,
    {
      hipX, hipY,
      shoulderX, shoulderY,
      headX, headY,
      lElbowX: lerp(shoulderX + 8 * scale, shoulderX + 10 * scale, liftT),
      lElbowY: lerp(groundY - 3 * scale, shoulderY + 14 * scale, liftT),
      lHandX: lerp(shoulderX + 16 * scale, shoulderX + 14 * scale, liftT),
      lHandY: lerp(groundY - 2 * scale, shoulderY + 27 * scale, liftT),
      rElbowX: lerp(shoulderX, rHandX, 0.5),
      rElbowY: lerp(shoulderY, rHandY, 0.5) + 4 * scale,
      rHandX,
      rHandY,
      lKneeX: lerp(fallenScreenX - 8 * scale, fallenScreenX + 11 * scale, liftT),
      lKneeY: lerp(groundY - 12 * scale, groundY - 19 * scale, liftT),
      lFootX: lerp(fallenScreenX - 24 * scale, fallenScreenX + 13 * scale, liftT),
      lFootY: groundY,
      rKneeX: lerp(fallenScreenX - 4 * scale, fallenScreenX - 6 * scale, liftT),
      rKneeY: lerp(groundY - 6 * scale, groundY - 19 * scale, liftT),
      rFootX: lerp(fallenScreenX - 20 * scale, fallenScreenX - 7 * scale, liftT),
      rFootY: groundY,
    },
    {
      color,
      glow: palette.charGlow,
      scale,
      hasBackpack: false,
      groundY,
    }
  );

  return {
    graspHandWorld: anchors.primaryGrip,
  };
}

export function drawHelperStickMan(ctx, params) {
  const {
    t,
    helperScreenX,
    groundY,
    scale,
    isRiding,
    isWalking,
    crouchT,
    braceBack,
    rescueBlend,
    celebrateT,
    horseAnchors,
    fallenGraspHandWorld,
    hasBackpack,
    hasTwoHandTool = false,
    aimT = 0,
    recoilT = 0,
    skinId = 'default',
    customColor = '',
    palette,
  } = params;

  const skin = getSkinPreset(skinId);
  const color = customColor || (skinId === 'default' ? palette.charPrimary : skin.primary);
  const walkPhase = t * 9.5;
  let hipX, hipY, shoulderX, shoulderY, headX, headY;
  let lKneeX, lKneeY, lFootX, lFootY, rKneeX, rKneeY, rFootX, rFootY;
  let lHandX, lHandY, rHandX, rHandY;

  if (isRiding && horseAnchors) {
    hipX = horseAnchors.saddleWorld.x - 2 * scale;
    hipY = horseAnchors.saddleWorld.y;
    const lean = Math.sin(t * 11) * 2 * scale;
    shoulderX = hipX + 6 * scale + lean;
    shoulderY = hipY - 28 * scale;
    headX = shoulderX + 2 * scale;
    headY = shoulderY - 14 * scale;

    lKneeX = hipX + 10 * scale;
    lKneeY = hipY + 12 * scale;
    lFootX = hipX + 4 * scale;
    lFootY = hipY + 24 * scale;
    rKneeX = hipX + 12 * scale;
    rKneeY = hipY + 13 * scale;
    rFootX = hipX + 5 * scale;
    rFootY = hipY + 25 * scale;

    lHandX = shoulderX + 15 * scale;
    lHandY = shoulderY + 11 * scale;
    rHandX = shoulderX + 17 * scale;
    rHandY = shoulderY + 13 * scale;

    ctx.save();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(horseAnchors.bridleWorld.x, horseAnchors.bridleWorld.y);
    ctx.quadraticCurveTo(
      lerp(horseAnchors.bridleWorld.x, rHandX, 0.5),
      horseAnchors.bridleWorld.y + 10 * scale,
      rHandX,
      rHandY
    );
    ctx.stroke();
    ctx.restore();
  } else {
    const idleBreath = !isWalking ? Math.sin(t * 2.4) * 1.4 * scale : 0;
    const walkBob = isWalking ? Math.abs(Math.sin(walkPhase)) * 3.4 * scale : 0;
    const recoilLean = recoilT * 4.5 * scale;
    hipX = helperScreenX - braceBack - recoilLean * 0.4;
    hipY = groundY - 38 * scale + crouchT * 12 * scale - walkBob;
    shoulderX = hipX + crouchT * 14 * scale - braceBack * 0.3 - recoilLean;
    shoulderY = hY(hipY, crouchT, scale) - idleBreath * 0.6;
    // Head lags slightly behind torso bob for overlapping action (-0.5 rad)
    const headLagBob = isWalking ? Math.abs(Math.sin(walkPhase - 0.5)) * 2.2 * scale : idleBreath;
    headX = shoulderX + crouchT * 4 * scale - recoilLean * 0.3;
    headY = shoulderY - 14 * scale - headLagBob * 0.35;

    const stride = isWalking ? Math.sin(walkPhase) * 14 * scale : aimT > 0.2 ? -6 * scale : 0;
    const strideOpp = isWalking ? Math.sin(walkPhase + Math.PI) * 14 * scale : aimT > 0.2 ? 8 * scale : 0;
    const liftL = isWalking ? Math.max(0, -Math.cos(walkPhase)) * 6 * scale : 0;
    const liftR = isWalking ? Math.max(0, -Math.cos(walkPhase + Math.PI)) * 6 * scale : 0;

    lKneeX = hipX + stride * 0.55 + crouchT * 8 * scale;
    lKneeY = lerp(hHipYFallback(hipY), groundY, 0.52) - liftL * 0.5;
    lFootX = hipX + stride - 5 * scale;
    lFootY = groundY - liftL;

    rKneeX = hipX + strideOpp * 0.55 + crouchT * 10 * scale;
    rKneeY = lerp(hipY, groundY, 0.52) - liftR * 0.5;
    rFootX = hipX + strideOpp + 6 * scale;
    rFootY = groundY - liftR;

    // Overlapping arm swing (-0.55 rad phase lag)
    const armSwing = isWalking ? Math.sin(walkPhase + Math.PI - 0.55) * 13.5 * scale : Math.sin(t * 2.4 - 0.55) * 1.4 * scale;
    const defaultLHandX = shoulderX - 6 * scale + armSwing;
    const defaultLHandY = shoulderY + 25 * scale;
    const defaultRHandX = shoulderX + 12 * scale - armSwing;
    const defaultRHandY = shoulderY + 23 * scale;

    if (hasTwoHandTool && rescueBlend < 0.1) {
      const aimLift = Math.max(aimT, 0.15);
      const recoilKick = recoilT * 6 * scale;
      rHandX = lerp(shoulderX + 10 * scale, shoulderX + 11 * scale - recoilKick, aimLift);
      rHandY = lerp(shoulderY + 14 * scale, shoulderY + 4 * scale - recoilT * 3 * scale, aimLift);
      lHandX = lerp(shoulderX + 24 * scale, shoulderX + 27 * scale - recoilKick, aimLift);
      lHandY = lerp(shoulderY + 11 * scale, shoulderY + 3 * scale - recoilT * 4 * scale, aimLift);
    } else {
      lHandX = lerp(defaultLHandX, shoulderX - 14 * scale, celebrateT);
      lHandY = lerp(defaultLHandY, shoulderY - 6 * scale, celebrateT);
      rHandX = lerp(defaultRHandX, fallenGraspHandWorld.x, rescueBlend);
      rHandY = lerp(defaultRHandY, fallenGraspHandWorld.y, rescueBlend);
    }
  }

  return drawStickFigureBase(
    ctx,
    {
      hipX, hipY,
      shoulderX, shoulderY,
      headX, headY,
      lElbowX: lerp(shoulderX, lHandX, 0.5) - 3 * scale,
      lElbowY: lerp(shoulderY, lHandY, 0.5) + 3 * scale,
      lHandX, lHandY,
      rElbowX: lerp(shoulderX, rHandX, 0.5) + 3 * scale,
      rElbowY: lerp(shoulderY, rHandY, 0.5) + 3 * scale,
      rHandX, rHandY,
      lKneeX, lKneeY, lFootX, lFootY,
      rKneeX, rKneeY, rFootX, rFootY,
    },
    {
      color,
      glow: palette.charGlow,
      scale,
      hasBackpack,
      backpackSide: -1,
      groundY,
      t,
      facing: 1,
    }
  );
}

function hY(hipY, crouchT, scale) {
  return hipY - 30 * scale + crouchT * 7 * scale;
}

function hHipYFallback(v) {
  return v;
}
