import { compileCustomDrawCode } from '../assets/assetRegistry.js';
import { lerp } from './environment.js';

/**
 * Stateless reusable prop, costume, weapon & companion renderers returning world/canvas anchor points.
 */

export function drawBackpack(ctx, hipWorld, shoulderWorld, scale, side = -1) {
  ctx.save();
  const bx = lerp(hipWorld.x, shoulderWorld.x, 0.55) + side * 9 * scale;
  const by = lerp(hipWorld.y, shoulderWorld.y, 0.55);
  const angle = Math.atan2(shoulderWorld.y - hipWorld.y, shoulderWorld.x - hipWorld.x) + Math.PI / 2;

  ctx.translate(bx, by);
  ctx.rotate(angle);
  ctx.fillStyle = 'rgba(245, 206, 78, 0.92)';
  ctx.strokeStyle = '#0a0b0e';
  ctx.lineWidth = 1.8 * scale;
  ctx.beginPath();
  ctx.roundRect(-7 * scale, -13 * scale, 14 * scale, 24 * scale, 4 * scale);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#fef9c3';
  ctx.lineWidth = 1.4 * scale;
  ctx.beginPath();
  ctx.moveTo(-5 * scale, -4 * scale);
  ctx.lineTo(5 * scale, -4 * scale);
  ctx.stroke();
  ctx.restore();
}

export function drawLantern(ctx, handWorld, swingAngle, scale, palette) {
  ctx.save();
  ctx.translate(handWorld.x, handWorld.y);
  ctx.rotate(swingAngle);

  const grad = ctx.createRadialGradient(0, 12 * scale, 2, 0, 12 * scale, 74 * scale);
  grad.addColorStop(0, palette.lanternGlow);
  grad.addColorStop(0.45, 'rgba(245, 206, 78, 0.16)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 12 * scale, 74 * scale, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.8 * scale;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 6 * scale);
  ctx.stroke();

  ctx.fillStyle = '#fef08a';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.5 * scale;
  ctx.beginPath();
  ctx.roundRect(-5 * scale, 6 * scale, 10 * scale, 13 * scale, 2.5 * scale);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawDroppedGear(ctx, x, groundY, scale) {
  ctx.save();
  const gearX = x + 44 * scale;
  const gearY = groundY;

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2.6 * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(gearX - 18 * scale, gearY + 2 * scale);
  ctx.lineTo(gearX + 18 * scale, gearY - 5 * scale);
  ctx.stroke();

  ctx.fillStyle = '#f5ce4e';
  ctx.strokeStyle = '#0a0b0e';
  ctx.lineWidth = 1.5 * scale;
  ctx.beginPath();
  ctx.roundRect(gearX - 8 * scale, gearY - 10 * scale, 16 * scale, 12 * scale, 3 * scale);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawShotgun(ctx, primaryGrip, supportGrip, scale, recoilFlash = 0) {
  const dx = supportGrip.x - primaryGrip.x;
  const dy = supportGrip.y - primaryGrip.y;
  const angle = Math.atan2(dy, dx);
  const muzzleLen = 38 * scale;
  const muzzleWorld = {
    x: primaryGrip.x + Math.cos(angle) * muzzleLen,
    y: primaryGrip.y + Math.sin(angle) * muzzleLen,
  };

  ctx.save();
  ctx.translate(primaryGrip.x, primaryGrip.y);
  ctx.rotate(angle);
  ctx.lineCap = 'round';

  // Wooden stock
  ctx.fillStyle = '#78350f';
  ctx.strokeStyle = '#0a0b0e';
  ctx.lineWidth = 1.4 * scale;
  ctx.beginPath();
  ctx.moveTo(-14 * scale, 1 * scale);
  ctx.lineTo(2 * scale, -2.5 * scale);
  ctx.lineTo(3 * scale, 3.5 * scale);
  ctx.lineTo(-13 * scale, 6 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Receiver & barrel
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, -3.5 * scale, 14 * scale, 6 * scale);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(12 * scale, -3 * scale, 26 * scale, 3 * scale);

  // Pump forend near supportGrip
  ctx.fillStyle = '#92400e';
  ctx.fillRect(15 * scale, -0.5 * scale, 11 * scale, 4 * scale);

  // Muzzle flash when firing in Sandbox
  if (recoilFlash > 0.05) {
    const fGrad = ctx.createRadialGradient(muzzleLen, -1.5 * scale, 1, muzzleLen + 8 * scale, -1.5 * scale, 24 * scale);
    fGrad.addColorStop(0, `rgba(254, 240, 138, ${recoilFlash})`);
    fGrad.addColorStop(0.5, `rgba(249, 115, 22, ${recoilFlash * 0.8})`);
    fGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.arc(muzzleLen + 6 * scale, -1.5 * scale, 24 * scale * recoilFlash, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  return muzzleWorld;
}

export function drawRangerHat(ctx, headWorld, scale) {
  ctx.save();
  ctx.translate(headWorld.x, headWorld.y - 7 * scale);
  ctx.fillStyle = '#78350f';
  ctx.strokeStyle = '#0a0b0e';
  ctx.lineWidth = 1.6 * scale;

  // Crown
  ctx.beginPath();
  ctx.roundRect(-8 * scale, -11 * scale, 16 * scale, 10 * scale, 3 * scale);
  ctx.fill();
  ctx.stroke();

  // Band
  ctx.fillStyle = '#f5ce4e';
  ctx.fillRect(-8 * scale, -4 * scale, 16 * scale, 2.5 * scale);

  // Wide brim
  ctx.fillStyle = '#92400e';
  ctx.beginPath();
  ctx.ellipse(0, -1 * scale, 16 * scale, 3.2 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawExplorerScarf(ctx, torsoWorld, scale, t, palette) {
  ctx.save();
  const neckX = torsoWorld.x;
  const neckY = torsoWorld.y - 12 * scale;
  const wave = Math.sin(t * 5.2) * 5 * scale;

  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 5 * scale;
  ctx.lineCap = 'round';
  ctx.shadowColor = palette.charGlow;
  ctx.shadowBlur = 4 * scale;

  // Collar ring
  ctx.beginPath();
  ctx.moveTo(neckX - 7 * scale, neckY);
  ctx.lineTo(neckX + 7 * scale, neckY);
  ctx.stroke();

  // Flowing tail
  ctx.lineWidth = 4.2 * scale;
  ctx.beginPath();
  ctx.moveTo(neckX - 4 * scale, neckY + 1 * scale);
  ctx.quadraticCurveTo(neckX - 16 * scale, neckY + 6 * scale + wave, neckX - 24 * scale, neckY + 14 * scale - wave * 0.5);
  ctx.stroke();
  ctx.restore();
}

export function drawHorse(ctx, x, groundY, gallopPhase, isMoving, nodAmount, scale, palette) {
  ctx.save();
  const bob = isMoving ? Math.sin(gallopPhase * 2) * 4 * scale : Math.sin(nodAmount * 2) * 1.2 * scale;
  const bodyX = x;
  const bodyY = groundY - 46 * scale + bob;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = palette.charGlow;
  ctx.shadowBlur = 8 * scale;

  const drawLeg = (hipOx, phaseOffset, color, width) => {
    const swing = isMoving ? Math.sin(gallopPhase + phaseOffset) * 18 * scale : 0;
    const lift = isMoving ? Math.max(0, -Math.cos(gallopPhase + phaseOffset)) * 11 * scale : 0;
    const hipX = bodyX + hipOx * scale;
    const hipY = bodyY + 8 * scale;
    const kneeX = hipX + swing * 0.55;
    const kneeY = lerp(hipY, groundY, 0.52) - lift * 0.7;
    ctx.strokeStyle = color;
    ctx.lineWidth = width * scale;
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(hipX + swing, groundY - lift);
    ctx.stroke();
  };

  drawLeg(-22, Math.PI, palette.horseDark, 4.5);
  drawLeg(20, 0.4, palette.horseDark, 4.2);

  ctx.strokeStyle = palette.horseDark;
  ctx.lineWidth = 5 * scale;
  const tailWave = isMoving ? Math.sin(gallopPhase * 1.5) * 8 * scale : Math.sin(nodAmount * 2) * 3 * scale;
  ctx.beginPath();
  ctx.moveTo(bodyX - 28 * scale, bodyY - 2 * scale);
  ctx.quadraticCurveTo(
    bodyX - 44 * scale,
    bodyY + 6 * scale + tailWave,
    bodyX - 48 * scale,
    bodyY + 22 * scale + tailWave
  );
  ctx.stroke();

  ctx.fillStyle = palette.horseColor;
  ctx.beginPath();
  ctx.ellipse(bodyX, bodyY, 30 * scale, 13 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.roundRect(bodyX - 11 * scale, bodyY - 14 * scale, 22 * scale, 8 * scale, 3 * scale);
  ctx.fill();

  const headBob = isMoving ? Math.cos(gallopPhase) * 3 * scale : Math.sin(nodAmount * 2.5) * 4 * scale;
  const neckTopX = bodyX + 32 * scale;
  const neckTopY = bodyY - 26 * scale + headBob;

  ctx.strokeStyle = palette.horseColor;
  ctx.lineWidth = 12 * scale;
  ctx.beginPath();
  ctx.moveTo(bodyX + 21 * scale, bodyY - 4 * scale);
  ctx.lineTo(neckTopX, neckTopY);
  ctx.stroke();

  ctx.strokeStyle = palette.horseDark;
  ctx.lineWidth = 4 * scale;
  ctx.beginPath();
  ctx.moveTo(bodyX + 16 * scale, bodyY - 9 * scale);
  ctx.lineTo(neckTopX - 5 * scale, neckTopY - 2 * scale);
  ctx.stroke();

  ctx.fillStyle = palette.horseColor;
  ctx.beginPath();
  ctx.moveTo(neckTopX - 4 * scale, neckTopY - 8 * scale);
  ctx.lineTo(neckTopX + 18 * scale, neckTopY + 2 * scale);
  ctx.lineTo(neckTopX + 14 * scale, neckTopY + 10 * scale);
  ctx.lineTo(neckTopX - 5 * scale, neckTopY + 6 * scale);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(neckTopX - 2 * scale, neckTopY - 7 * scale);
  ctx.lineTo(neckTopX + 2 * scale, neckTopY - 17 * scale);
  ctx.lineTo(neckTopX + 6 * scale, neckTopY - 6 * scale);
  ctx.fill();

  drawLeg(-19, 0, palette.horseColor, 4.8);
  drawLeg(23, Math.PI + 0.4, palette.horseColor, 4.5);
  ctx.restore();

  return {
    saddleWorld: { x: bodyX, y: bodyY - 12 * scale },
    bridleWorld: { x: neckTopX + 13 * scale, y: neckTopY + 6 * scale },
  };
}

export function drawDogCompanion(ctx, x, groundY, phase, isMoving, isAlerting, isCelebrating, scale, palette) {
  ctx.save();
  const jump = isCelebrating
    ? Math.abs(Math.sin(phase * 1.4)) * 14 * scale
    : isMoving
    ? Math.abs(Math.sin(phase)) * 4 * scale
    : 0;
  const bodyX = x;
  const bodyY = groundY - 17 * scale - jump;

  ctx.lineCap = 'round';
  ctx.shadowColor = palette.charGlow;
  ctx.shadowBlur = 7 * scale;

  const drawDogLeg = (ox, pOff) => {
    const s = isMoving
      ? Math.sin(phase + pOff) * 7 * scale
      : isCelebrating
      ? Math.sin(phase * 1.4) * 4 * scale
      : 0;
    ctx.strokeStyle = palette.dogColor;
    ctx.lineWidth = 2.8 * scale;
    ctx.beginPath();
    ctx.moveTo(bodyX + ox * scale, bodyY + 3 * scale);
    ctx.lineTo(bodyX + ox * scale + s, groundY - jump * 0.5);
    ctx.stroke();
  };

  drawDogLeg(-9, 0);
  drawDogLeg(-6, Math.PI);
  drawDogLeg(8, Math.PI);
  drawDogLeg(11, 0);

  const wagSpeed = isCelebrating ? phase * 3.5 : phase * 1.4;
  const wag = Math.sin(wagSpeed) * 7 * scale;
  ctx.strokeStyle = palette.dogColor;
  ctx.lineWidth = 2.8 * scale;
  ctx.beginPath();
  ctx.moveTo(bodyX - 12 * scale, bodyY - 2 * scale);
  ctx.quadraticCurveTo(bodyX - 19 * scale, bodyY - 10 * scale + wag, bodyX - 22 * scale, bodyY - 14 * scale + wag);
  ctx.stroke();

  ctx.fillStyle = palette.dogColor;
  ctx.beginPath();
  ctx.ellipse(bodyX, bodyY, 13 * scale, 6.2 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const headX = bodyX + 13 * scale;
  const headY = bodyY - 7 * scale;
  ctx.beginPath();
  ctx.arc(headX, headY, 5.5 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(headX + 2 * scale, headY - 2 * scale, 7 * scale, 4 * scale, 2 * scale);
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(headX - 2 * scale, headY - 2 * scale, 2.2 * scale, 4 * scale, -0.3, 0, Math.PI * 2);
  ctx.fill();

  if (isAlerting) {
    ctx.strokeStyle = '#f5ce4e';
    ctx.lineWidth = 1.8 * scale;
    const pulse = (phase * 0.6) % 1;
    ctx.globalAlpha = 1 - pulse;
    ctx.beginPath();
    ctx.arc(headX + 11 * scale, headY - 3 * scale, (5 + pulse * 10) * scale, -0.7, 0.7);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Safely renders a custom pasted-code asset at its selected anchor with transform offsets
 * inside a strict save/restore + try/catch boundary so errors never crash the stage.
 */
export function renderCustomAssetAtAnchor(ctx, asset, anchors, env) {
  if (!asset || !asset.drawCode) return { error: '' };
  const compiled = compileCustomDrawCode(asset.drawCode);
  if (compiled.error || !compiled.fn) {
    return { error: compiled.error || 'Failed to compile draw code.' };
  }

  const anchorPt = anchors[asset.anchor] || anchors.primaryGrip || { x: 0, y: 0 };
  const tf = asset.transform || { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 };
  const s = (env.scale || 1) * (Number(tf.scale) > 0 ? Number(tf.scale) : 1);
  const rad = ((Number(tf.rotationDeg) || 0) * Math.PI) / 180;

  ctx.save();
  try {
    ctx.translate(anchorPt.x + (Number(tf.offsetX) || 0) * (env.scale || 1), anchorPt.y + (Number(tf.offsetY) || 0) * (env.scale || 1));
    ctx.rotate(rad);
    ctx.scale(s, s);
    compiled.fn(ctx, { ...env, anchors });
    return { error: '' };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Runtime error in custom draw code.' };
  } finally {
    ctx.restore();
  }
}

/**
 * Safely renders full-stage custom Background, Overlay, or Ground-Anchored Character code.
 */
export function renderCustomSceneLayer(ctx, asset, env) {
  if (!asset || !asset.drawCode) return { error: '' };
  const compiled = compileCustomDrawCode(asset.drawCode);
  if (compiled.error || !compiled.fn) {
    return { error: compiled.error || 'Failed to compile draw code.' };
  }

  const role = asset.assetRole || 'equipment';
  const tf = asset.transform || { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 };
  const baseScale = env.scale || 1;
  const s = baseScale * (Number(tf.scale) > 0 ? Number(tf.scale) : 1);
  const rad = ((Number(tf.rotationDeg) || 0) * Math.PI) / 180;

  ctx.save();
  try {
    if (role === 'character') {
      const cx = (env.x ?? (env.width || 640) * 0.5) + (Number(tf.offsetX) || 0) * baseScale;
      const cy = (env.y ?? env.groundY ?? 300) + (Number(tf.offsetY) || 0) * baseScale;
      ctx.translate(cx, cy);
      ctx.rotate(rad);
      compiled.fn(ctx, { ...env, scale: s, x: 0, y: 0 });
    } else {
      compiled.fn(ctx, env);
    }
    return { error: '' };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Runtime error in custom layer code.' };
  } finally {
    ctx.restore();
  }
}
