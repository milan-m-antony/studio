import { compileCustomDrawCode } from '../assets/assetRegistry.js';

const cutoutImageCache = new Map();
function getCachedCutoutImage(dataUrl) {
  const url = String(dataUrl || '').trim();
  if (!url || typeof Image === 'undefined') return null;
  if (cutoutImageCache.has(url)) {
    const entry = cutoutImageCache.get(url);
    return entry?.complete && entry?.naturalWidth > 0 ? entry : null;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  cutoutImageCache.set(url, img);
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function drawCutoutImageBillboard(ctx, img, w, h, anchorYFactor = 0.5) {
  if (!ctx || !img) return;
  const aspect = img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
  const drawH = h;
  const drawW = drawH * aspect;
  ctx.drawImage(img, -drawW * 0.5, -drawH * anchorYFactor, drawW, drawH);
}
import { lerp } from './environment.js';
import { drawRimLight, noise1D, spring, tween } from './motionHelpers.js';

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

  // Pump forend near supportGrip (animated pump slide on recoil)
  const slideShift = Math.sin(Math.min(1, recoilFlash) * Math.PI) * 5 * scale;
  ctx.fillStyle = '#92400e';
  ctx.fillRect(15 * scale - slideShift, -0.5 * scale, 11 * scale, 4 * scale);

  // Muzzle flash & directional forest light cone bloom when firing
  if (recoilFlash > 0.05) {
    const cone = ctx.createLinearGradient(muzzleLen, -1.5 * scale, muzzleLen + 96 * scale, -1.5 * scale);
    cone.addColorStop(0, `rgba(254, 240, 138, ${recoilFlash * 0.65})`);
    cone.addColorStop(0.5, `rgba(249, 115, 22, ${recoilFlash * 0.25})`);
    cone.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(muzzleLen, -2 * scale);
    ctx.lineTo(muzzleLen + 96 * scale, -24 * scale);
    ctx.lineTo(muzzleLen + 96 * scale, 20 * scale);
    ctx.closePath();
    ctx.fill();

    const fGrad = ctx.createRadialGradient(muzzleLen, -1.5 * scale, 1, muzzleLen + 8 * scale, -1.5 * scale, 26 * scale);
    fGrad.addColorStop(0, `rgba(254, 240, 138, ${recoilFlash})`);
    fGrad.addColorStop(0.5, `rgba(249, 115, 22, ${recoilFlash * 0.8})`);
    fGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.arc(muzzleLen + 6 * scale, -1.5 * scale, 26 * scale * recoilFlash, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  return muzzleWorld;
}

/**
 * Interactive Recurve Longbow: limb flex proportional to drawT, taut bowstring,
 * nocked arrow, and forward tip anchor.
 */
export function drawLongbow(ctx, supportGrip, primaryGrip, scale, drawT = 0.6, facing = 1, nockVisible = true) {
  const dir = facing < 0 ? -1 : 1;
  const bowX = supportGrip.x;
  const bowY = supportGrip.y;
  const pullDist = Math.max(2, Math.min(18, 3 + drawT * 15)) * scale;
  const flex = drawT * 5.5 * scale;
  const stringX = bowX - pullDist * dir;
  const stringY = lerp(bowY, primaryGrip.y, 0.35);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Taut bowstring
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.2 * scale;
  ctx.beginPath();
  ctx.moveTo(bowX - (2 + flex * 0.4) * dir, bowY - 22 * scale);
  ctx.lineTo(stringX, stringY);
  ctx.lineTo(bowX - (2 + flex * 0.4) * dir, bowY + 22 * scale);
  ctx.stroke();

  // Recurve wooden limbs + gold grip wrap
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 3.2 * scale;
  ctx.beginPath();
  ctx.moveTo(bowX - (2 + flex * 0.4) * dir, bowY - 22 * scale);
  ctx.quadraticCurveTo(bowX + 9 * scale * dir, bowY - 11 * scale, bowX + 4 * scale * dir, bowY);
  ctx.quadraticCurveTo(bowX + 9 * scale * dir, bowY + 11 * scale, bowX - (2 + flex * 0.4) * dir, bowY + 22 * scale);
  ctx.stroke();

  ctx.strokeStyle = '#f5ce4e';
  ctx.lineWidth = 3.8 * scale;
  ctx.beginPath();
  ctx.moveTo(bowX + 4 * scale * dir, bowY - 4 * scale);
  ctx.lineTo(bowX + 4 * scale * dir, bowY + 4 * scale);
  ctx.stroke();

  // Nocked arrow pulled back
  if (nockVisible) {
    const tipX = stringX + 34 * scale * dir;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(stringX, stringY);
    ctx.lineTo(tipX, bowY);
    ctx.stroke();

    // Steel broadhead tip
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(tipX + 5 * scale * dir, bowY);
    ctx.lineTo(tipX - 2 * scale * dir, bowY - 2.6 * scale);
    ctx.lineTo(tipX - 2 * scale * dir, bowY + 2.6 * scale);
    ctx.closePath();
    ctx.fill();

    // Amber fletching feathers
    ctx.strokeStyle = '#f5ce4e';
    ctx.lineWidth = 1.3 * scale;
    ctx.beginPath();
    ctx.moveTo(stringX, stringY);
    ctx.lineTo(stringX - 4 * scale * dir, stringY - 2.4 * scale);
    ctx.moveTo(stringX, stringY);
    ctx.lineTo(stringX - 4 * scale * dir, stringY + 2.4 * scale);
    ctx.stroke();
  }

  ctx.restore();
  return { x: bowX + 18 * scale * dir, y: bowY };
}

/**
 * In-flight arrow projectile with wind-streak motion trail and glowing impact burst.
 */
export function drawArrowProjectile(ctx, startPt, endPt, progress, scale) {
  if (progress <= 0 || progress >= 1.25) return;
  const clamped = Math.min(1, progress);
  const ax = lerp(startPt.x, endPt.x, clamped);
  const ay = lerp(startPt.y, endPt.y, clamped) - Math.sin(clamped * Math.PI) * 10 * scale;
  const ang = Math.atan2(endPt.y - startPt.y, endPt.x - startPt.x);

  ctx.save();
  if (progress < 1.0) {
    ctx.translate(ax, ay);
    ctx.rotate(ang);

    // Motion wind trail
    const trail = ctx.createLinearGradient(-46 * scale, 0, 0, 0);
    trail.addColorStop(0, 'rgba(245, 206, 78, 0)');
    trail.addColorStop(1, 'rgba(245, 206, 78, 0.85)');
    ctx.strokeStyle = trail;
    ctx.lineWidth = 2.6 * scale;
    ctx.beginPath();
    ctx.moveTo(-46 * scale, 0);
    ctx.lineTo(0, 0);
    ctx.stroke();

    // Arrow shaft + glowing broadhead
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.8 * scale;
    ctx.beginPath();
    ctx.moveTo(-18 * scale, 0);
    ctx.lineTo(6 * scale, 0);
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(10 * scale, 0);
    ctx.lineTo(3 * scale, -2.8 * scale);
    ctx.lineTo(3 * scale, 2.8 * scale);
    ctx.closePath();
    ctx.fill();
  } else {
    // Impact spark burst
    const burst = 1 - (progress - 1.0) / 0.25;
    ctx.globalAlpha = Math.max(0, burst);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.2 * scale;
    ctx.beginPath();
    ctx.arc(endPt.x, endPt.y, (8 + (1 - burst) * 24) * scale, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const a = i * (Math.PI * 2 / 7);
      ctx.beginPath();
      ctx.moveTo(endPt.x + Math.cos(a) * 5 * scale, endPt.y + Math.sin(a) * 5 * scale);
      ctx.lineTo(endPt.x + Math.cos(a) * (16 + (1 - burst) * 18) * scale, endPt.y + Math.sin(a) * (16 + (1 - burst) * 18) * scale);
      ctx.stroke();
    }
  }
  ctx.restore();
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

  // Ground shadow under horse
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(bodyX, groundY + 1.5 * scale, 34 * scale, 6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const drawLeg = (hipOx, phaseOffset, color, width) => {
    const swing = isMoving ? Math.sin(gallopPhase + phaseOffset) * 18 * scale : 0;
    const lift = isMoving ? Math.max(0, -Math.cos(gallopPhase + phaseOffset)) * 11 * scale : 0;
    const hipX = bodyX + hipOx * scale;
    const hipY = bodyY + 8 * scale;
    const kneeX = hipX + swing * 0.55;
    const kneeY = lerp(hipY, groundY, 0.52) - lift * 0.7;
    const hoofX = hipX + swing;
    const hoofY = groundY - lift;
    ctx.strokeStyle = color;
    ctx.lineWidth = width * scale;
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(hoofX, hoofY - 2.2 * scale);
    ctx.stroke();

    // Sculpted hoof
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(hoofX - 2.6 * scale, hoofY - 3.2 * scale, 6.2 * scale, 3.4 * scale, 1 * scale);
    ctx.fill();
  };

  drawLeg(-22, Math.PI, palette.horseDark, 4.5);
  drawLeg(20, 0.4, palette.horseDark, 4.2);

  // Flowing multi-strand tail
  ctx.strokeStyle = palette.horseDark;
  ctx.lineWidth = 5.4 * scale;
  const tailWave = isMoving ? Math.sin(gallopPhase * 1.5) * 8 * scale : Math.sin(nodAmount * 2) * 3 * scale;
  ctx.beginPath();
  ctx.moveTo(bodyX - 28 * scale, bodyY - 2 * scale);
  ctx.quadraticCurveTo(
    bodyX - 44 * scale,
    bodyY + 6 * scale + tailWave,
    bodyX - 49 * scale,
    bodyY + 23 * scale + tailWave
  );
  ctx.stroke();

  // Barrel chest & haunches
  ctx.fillStyle = palette.horseColor;
  ctx.beginPath();
  ctx.ellipse(bodyX, bodyY, 30 * scale, 13.5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Patterned saddle blanket + gold trim + leather saddle
  ctx.fillStyle = '#7c2d12';
  ctx.strokeStyle = '#f5ce4e';
  ctx.lineWidth = 1.2 * scale;
  ctx.beginPath();
  ctx.roundRect(bodyX - 14 * scale, bodyY - 14 * scale, 26 * scale, 13 * scale, 3 * scale);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.roundRect(bodyX - 10 * scale, bodyY - 15 * scale, 18 * scale, 6 * scale, 2.5 * scale);
  ctx.fill();

  const headBob = isMoving ? Math.cos(gallopPhase) * 3 * scale : Math.sin(nodAmount * 2.5) * 4 * scale;
  const neckTopX = bodyX + 32 * scale;
  const neckTopY = bodyY - 26 * scale + headBob;

  // Arched sculpted neck
  ctx.strokeStyle = palette.horseColor;
  ctx.lineWidth = 12.5 * scale;
  ctx.beginPath();
  ctx.moveTo(bodyX + 21 * scale, bodyY - 4 * scale);
  ctx.quadraticCurveTo(bodyX + 24 * scale, bodyY - 18 * scale, neckTopX, neckTopY);
  ctx.stroke();

  // Layered wind-blown mane locks
  ctx.strokeStyle = palette.horseDark;
  ctx.lineWidth = 4.5 * scale;
  const maneWave = isMoving ? Math.sin(gallopPhase * 1.6) * 4 * scale : Math.sin(nodAmount * 2) * 1.5 * scale;
  ctx.beginPath();
  ctx.moveTo(bodyX + 16 * scale, bodyY - 9 * scale);
  ctx.quadraticCurveTo(bodyX + 17 * scale - maneWave * 0.5, bodyY - 20 * scale, neckTopX - 5 * scale - maneWave, neckTopY - 2 * scale);
  ctx.stroke();

  // Sculpted head + bridle strap + eye
  ctx.fillStyle = palette.horseColor;
  ctx.beginPath();
  ctx.moveTo(neckTopX - 4 * scale, neckTopY - 8 * scale);
  ctx.lineTo(neckTopX + 19 * scale, neckTopY + 2 * scale);
  ctx.lineTo(neckTopX + 15 * scale, neckTopY + 10 * scale);
  ctx.lineTo(neckTopX - 5 * scale, neckTopY + 6 * scale);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.3 * scale;
  ctx.beginPath();
  ctx.moveTo(neckTopX + 11 * scale, neckTopY - 1 * scale);
  ctx.lineTo(neckTopX + 13 * scale, neckTopY + 9 * scale);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(neckTopX + 7 * scale, neckTopY - 1 * scale, 1.5 * scale, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = palette.horseColor;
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
  const bodyY = groundY - 18 * scale - jump;

  ctx.lineCap = 'round';
  ctx.shadowColor = palette.charGlow;
  ctx.shadowBlur = 7 * scale;

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(bodyX, groundY + 1 * scale, 15 * scale, 3.6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const drawDogLeg = (ox, pOff) => {
    const s = isMoving
      ? Math.sin(phase + pOff) * 7 * scale
      : isCelebrating
      ? Math.sin(phase * 1.4) * 4 * scale
      : 0;
    ctx.strokeStyle = palette.dogColor;
    ctx.lineWidth = 3.0 * scale;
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
  ctx.lineWidth = 3.4 * scale;
  ctx.beginPath();
  ctx.moveTo(bodyX - 12 * scale, bodyY - 2 * scale);
  ctx.quadraticCurveTo(bodyX - 20 * scale, bodyY - 10 * scale + wag, bodyX - 23 * scale, bodyY - 15 * scale + wag);
  ctx.stroke();

  ctx.fillStyle = palette.dogColor;
  ctx.beginPath();
  ctx.ellipse(bodyX, bodyY, 14 * scale, 6.6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wolf-hound chest ruff & collar
  ctx.fillStyle = '#92400e';
  ctx.fillRect(bodyX + 7 * scale, bodyY - 6 * scale, 3 * scale, 7 * scale);
  ctx.fillStyle = '#f5ce4e';
  ctx.fillRect(bodyX + 8.5 * scale, bodyY - 4 * scale, 2 * scale, 2 * scale);

  const headX = bodyX + 13 * scale;
  const headY = bodyY - 7.5 * scale;
  ctx.fillStyle = palette.dogColor;
  ctx.beginPath();
  ctx.arc(headX, headY, 5.8 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(headX + 2 * scale, headY - 2 * scale, 7.5 * scale, 4 * scale, 2 * scale);
  ctx.fill();

  // Perked wolf-hound ears
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(headX - 3.5 * scale, headY - 3 * scale);
  ctx.lineTo(headX - 1 * scale, headY - 10.5 * scale);
  ctx.lineTo(headX + 1.5 * scale, headY - 4 * scale);
  ctx.closePath();
  ctx.fill();

  // Glowing companion eye
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(headX + 2.5 * scale, headY - 1.4 * scale, 1.1 * scale, 0, Math.PI * 2);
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

const ANGLE_TO_YAW_DEG = {
  front: 0,
  three_quarter: 45,
  side: 90,
  back: 180,
};

/**
 * Computes normalized 2.5D 360-degree turntable azimuth projection (`0°` Front, `90°` Side-Right, `180°` Back, `270°` Side-Left)
 * and resolves semantic `viewAngle` (`front | three_quarter | side | back`).
 */
export function resolveYawProjection(safeEnv) {
  const rawViewAngle = String(
    safeEnv?.viewAngle || safeEnv?.state?.viewAngle || safeEnv?.helpers?.viewAngle || ''
  )
    .trim()
    .toLowerCase();
  const explicitYaw = safeEnv?.yawDeg ?? safeEnv?.state?.yawDeg;
  const numYaw = Number.isFinite(Number(explicitYaw))
    ? Number(explicitYaw)
    : ANGLE_TO_YAW_DEG[rawViewAngle] ?? 90;
  const yawDeg = ((numYaw % 360) + 360) % 360;
  const yawRad = (yawDeg * Math.PI) / 180;
  const cosYaw = Math.cos(yawRad);
  const sinYaw = Math.sin(yawRad);
  const absCos = Math.abs(cosYaw);
  const viewFacing =
    absCos >= 0.85
      ? (cosYaw >= 0 ? 'front' : 'back')
      : absCos >= 0.25
      ? 'three_quarter'
      : 'side';
  const viewAngle = ANGLE_TO_YAW_DEG[rawViewAngle] !== undefined ? rawViewAngle : viewFacing;
  return { yawDeg, yawRad, cosYaw, sinYaw, viewFacing, viewAngle };
}

/**
 * Safely renders a custom pasted-code asset at its selected anchor with transform offsets
 * inside a strict save/restore + try/catch boundary so errors never crash the stage.
 */
function withSaveGuard(targetCtx, fn) {
  let depth = 0;
  const guarded = new Proxy(targetCtx, {
    get(target, prop) {
      if (prop === 'save') {
        return () => {
          depth++;
          return target.save();
        };
      }
      if (prop === 'restore') {
        return () => {
          if (depth > 0) {
            depth--;
            return target.restore();
          }
          return undefined;
        };
      }
      const val = target[prop];
      return typeof val === 'function' ? val.bind(target) : val;
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
  try {
    fn(guarded);
  } finally {
    while (depth > 0) {
      depth--;
      targetCtx.restore();
    }
  }
}

export function renderCustomAssetAtAnchor(ctx, asset, anchors, env) {
  if (!ctx || !asset) return { error: '' };
  if (asset.assetType === 'imageCutout' || asset.imageDataUrl) {
    const safeAnchors = anchors && typeof anchors === 'object' ? anchors : {};
    const safeEnv = env && typeof env === 'object' ? env : {};
    const pt = safeAnchors[asset.anchor || 'primaryGrip'] || safeAnchors.groundWorld || { x: 0, y: 0, angle: 0 };
    const img = getCachedCutoutImage(asset.imageDataUrl);
    if (img) {
      const s = Number(safeEnv.scale) > 0 ? Number(safeEnv.scale) : 1;
      const tfScale = Number(asset.transform?.scale) > 0 ? Number(asset.transform.scale) : 1;
      ctx.save();
      ctx.translate(pt.x + (Number(asset.transform?.offsetX) || 0) * s, pt.y + (Number(asset.transform?.offsetY) || 0) * s);
      if (pt.angle) ctx.rotate(pt.angle);
      drawCutoutImageBillboard(ctx, img, 90 * s * tfScale, 90 * s * tfScale, 0.5);
      ctx.restore();
    }
    return { error: '' };
  }
  if (!asset.drawCode) return { error: '' };
  const compiled = compileCustomDrawCode(asset.drawCode);
  if (compiled.error || !compiled.fn) {
    return { error: compiled.error || 'Failed to compile draw code.' };
  }

  const safeAnchors = anchors && typeof anchors === 'object' ? anchors : {};
  const safeEnv = env && typeof env === 'object' ? env : {};
  const actionStr = String(safeEnv.action || 'idle').toLowerCase();
  const labelText = `${asset.name || ''} ${(asset.tags || []).join(' ')} ${asset.subCategory || ''}`.toLowerCase();
  const isDrawnAction = /\b(aim|shoot|fire|draw|slash|swing|attack|hold|point|throw)\b/.test(actionStr);
  const isHolsteredWeapon =
    asset.secondaryAnchor === 'primaryGrip' ||
    (asset.anchor === 'hipWorld' &&
      /\b(holster|scabbard|sheath)\b/.test(labelText) &&
      /\b(gun|revolver|pistol|sword|blade|dagger|katana)\b/.test(labelText));
  const resolvedAnchorKey =
    isHolsteredWeapon && isDrawnAction && safeAnchors.primaryGrip
      ? 'primaryGrip'
      : asset.anchor || 'primaryGrip';

  const rawAnchor =
    safeAnchors[resolvedAnchorKey] ||
    safeAnchors[asset.anchor] ||
    safeAnchors.primaryGrip ||
    safeAnchors.groundWorld ||
    { x: 0, y: 0 };
  const anchorPt = {
    x: Number.isFinite(Number(rawAnchor?.x)) ? Number(rawAnchor.x) : 0,
    y: Number.isFinite(Number(rawAnchor?.y)) ? Number(rawAnchor.y) : 0,
  };
  const hasBakedTransform = String(asset.drawCode || '').includes('// @transform:');
  const tf = hasBakedTransform
    ? { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 }
    : asset.transform || { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 };
  const envScale = Number.isFinite(Number(safeEnv.scale)) && Number(safeEnv.scale) > 0 ? Number(safeEnv.scale) : 1;
  const tfScale = Number.isFinite(Number(tf.scale)) && Number(tf.scale) > 0 ? Number(tf.scale) : 1;
  const s = Math.max(0.05, Math.min(20, envScale * tfScale));
  const rad = ((Number.isFinite(Number(tf.rotationDeg)) ? Number(tf.rotationDeg) : 0) * Math.PI) / 180;

  const isMeleeAsset = /\b(sword|blade|katana|dagger|axe|spear|saber|knife|scythe|hammer|mace|staff|wand)\b/.test(labelText);
  const isFirearmAsset =
    !isMeleeAsset &&
    (asset.builtInKind === 'shotgun' ||
      asset.gripType === 'two_hand_rifle' ||
      /\b(gun|rifle|pistol|shotgun|blaster|carbine|smg|sniper|revolver|cannon|turret|firearm)\b/.test(labelText));
  const recoil = isFirearmAsset ? Math.max(0, Number(safeEnv.recoilPulse) || 0) : 0;
  const isSlashing =
    isMeleeAsset &&
    (actionStr === 'slash' ||
      actionStr === 'swing' ||
      actionStr === 'attack' ||
      Number(safeEnv.recoilPulse) > 0.05);
  const slashAngle = isSlashing ? Math.sin((Number(safeEnv.t) || 0) * 10) * 0.72 : 0;

  const yaw = resolveYawProjection(safeEnv);
  const isYawAware = /\b(yawDeg|yawRad|cosYaw|sinYaw|viewFacing|viewAngle)\b/.test(String(asset.drawCode || ''));

  ctx.save();
  try {
    const offX = Number.isFinite(Number(tf.offsetX)) ? Number(tf.offsetX) : 0;
    const offY = Number.isFinite(Number(tf.offsetY)) ? Number(tf.offsetY) : 0;
    const eqFlipX =
      !isYawAware && (yaw.sinYaw < -0.02 || Number(safeEnv.facing) < 0 || Number(safeEnv.state?.facing) < 0)
        ? -1
        : 1;
    // Keep 100% crisp horizontal proportions (never paper-squash equipment to thin strips)
    const eqSquashX = 1;
    const worldOriginX = anchorPt.x + offX * envScale - recoil * 8 * envScale * eqFlipX;
    const worldOriginY = anchorPt.y + offY * envScale - recoil * 2 * envScale;
    ctx.translate(worldOriginX, worldOriginY);
    ctx.rotate((rad - recoil * 0.14 + slashAngle) * eqFlipX);
    ctx.scale(eqFlipX * eqSquashX * s, s);
    if ((asset.assetRole || 'equipment') === 'equipment') {
      ctx.beginPath();
      ctx.rect(-280, -280, 560, 480);
      ctx.clip();
    }
    const toLocalPt = (pt) => {
      if (!pt || !Number.isFinite(Number(pt.x)) || !Number.isFinite(Number(pt.y))) return { x: 0, y: 0 };
      const denomX = (eqFlipX * eqSquashX * s) || 1;
      const denomY = s || 1;
      return {
        x: (Number(pt.x) - worldOriginX) / denomX,
        y: (Number(pt.y) - worldOriginY) / denomY,
      };
    };
    const enrichedAnchors = {
      ...safeAnchors,
      activeSocket: resolvedAnchorKey,
      isWeaponDrawn: isDrawnAction,
      hipLocal: toLocalPt(safeAnchors.hipWorld || safeAnchors.torsoWorld),
      gripLocal: toLocalPt(safeAnchors.primaryGrip || safeAnchors.handWorld),
      supportGripLocal: toLocalPt(safeAnchors.supportGrip),
      headLocal: toLocalPt(safeAnchors.headWorld),
      torsoLocal: toLocalPt(safeAnchors.torsoWorld),
      groundLocal: toLocalPt(safeAnchors.groundWorld),
    };
    const recoilNum = Number(safeEnv.recoilPulse) || 0;
    const tNum = Number.isFinite(Number(safeEnv.t)) ? Number(safeEnv.t) : 0;
    const progressNum = (tNum * 0.45) % 1;
    const wNum = Number(safeEnv.width) || 640;
    const hNum = Number(safeEnv.height) || 360;
    const gYNum = Number(safeEnv.groundY) || 280;
    const camXNum = Number(safeEnv.camX) || 0;
    const stateObj = {
      ...(safeEnv.state && typeof safeEnv.state === 'object' ? safeEnv.state : {}),
      action: actionStr,
      state: actionStr,
      stateName: actionStr,
      animAction: actionStr,
      pose: actionStr,
      isWeaponDrawn: isDrawnAction,
      activeSocket: resolvedAnchorKey,
      scale: envScale,
      t: tNum,
      progress: progressNum,
      intensity: actionStr === 'heavy' ? 1.0 : actionStr === 'medium' ? 0.65 : actionStr === 'light' ? 0.35 : 0.7,
      ...yaw,
    };
    const helpersObj = {
      scale: envScale,
      t: tNum,
      progress: progressNum,
      width: wNum,
      height: hNum,
      groundY: gYNum,
      camX: camXNum,
      x: 0,
      y: 0,
      action: actionStr,
      recoilPulse: recoilNum,
      anchors: enrichedAnchors,
      palette: safeEnv.palette,
      spring,
      tween,
      noise1D,
      glowCtx: safeEnv.glowCtx || null,
      drawRimLight,
      ...yaw,
    };
    withSaveGuard(ctx, (guardedCtx) => {
      compiled.fn(guardedCtx, {
        ...safeEnv,
        action: actionStr,
        viewAngle: yaw.viewAngle,
        scale: envScale,
        t: tNum,
        width: wNum,
        height: hNum,
        groundY: gYNum,
        camX: camXNum,
        anchors: enrichedAnchors,
        state: stateObj,
        helpers: helpersObj,
        spring,
        tween,
        noise1D,
        glowCtx: safeEnv.glowCtx || null,
        drawRimLight,
      });
    });

    // Automatic muzzle flash burst ONLY for firearms when recoilPulse fires
    if (isFirearmAsset && recoil > 0.18) {
      const flashAlpha = Math.min(1, (recoil - 0.18) * 1.35);
      const mx = 26;
      const my = -2;
      ctx.save();
      ctx.globalAlpha = flashAlpha;
      const grad = ctx.createRadialGradient(mx, my, 1, mx, my, 18 * recoil);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, '#fde047');
      grad.addColorStop(0.7, 'rgba(249, 115, 22, 0.7)');
      grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(mx, my, 18 * recoil, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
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
  if (!ctx || !asset) return { error: '' };
  if (asset.assetType === 'imageCutout' || asset.imageDataUrl) {
    const safeEnv = env && typeof env === 'object' ? env : {};
    const img = getCachedCutoutImage(asset.imageDataUrl);
    if (img) {
      const s = Number(safeEnv.scale) > 0 ? Number(safeEnv.scale) : 1;
      const tfScale = Number(asset.transform?.scale) > 0 ? Number(asset.transform.scale) : 1;
      const x = Number.isFinite(Number(safeEnv.x)) ? Number(safeEnv.x) : 0;
      const y = Number.isFinite(Number(safeEnv.groundY)) ? Number(safeEnv.groundY) : Number(safeEnv.y) || 0;
      ctx.save();
      ctx.translate(x + (Number(asset.transform?.offsetX) || 0) * s, y + (Number(asset.transform?.offsetY) || 0) * s);
      if (safeEnv.flipX) ctx.scale(-1, 1);
      drawCutoutImageBillboard(ctx, img, 150 * s * tfScale, 150 * s * tfScale, 1.0);
      ctx.restore();
    }
    return { error: '' };
  }
  if (!asset.drawCode) return { error: '' };
  const compiled = compileCustomDrawCode(asset.drawCode);
  if (compiled.error || !compiled.fn) {
    return { error: compiled.error || 'Failed to compile draw code.' };
  }

  const safeEnv = env && typeof env === 'object' ? env : {};
  const role = asset.assetRole || 'equipment';
  const hasBakedTransform = String(asset.drawCode || '').includes('// @transform:');
  const tf = hasBakedTransform
    ? { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 }
    : asset.transform || { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 };
  const baseScale = Number.isFinite(Number(safeEnv.scale)) && Number(safeEnv.scale) > 0 ? Number(safeEnv.scale) : 1;
  const tfScale = Number.isFinite(Number(tf.scale)) && Number(tf.scale) > 0 ? Number(tf.scale) : 1;
  const s = Math.max(0.05, Math.min(20, baseScale * tfScale));
  const rad = ((Number.isFinite(Number(tf.rotationDeg)) ? Number(tf.rotationDeg) : 0) * Math.PI) / 180;
  const actionStr = String(safeEnv.action || 'idle').toLowerCase();
  const tNum = Number.isFinite(Number(safeEnv.t)) ? Number(safeEnv.t) : 0;
  const progressNum = (tNum * 0.45) % 1;
  const actionProgressNum = Number.isFinite(Number(safeEnv.actionProgress))
    ? Math.max(0, Math.min(1, Number(safeEnv.actionProgress)))
    : progressNum;
  const wNum = Number(safeEnv.width) || 640;
  const hNum = Number(safeEnv.height) || 360;
  const gYNum = Number(safeEnv.groundY) || 280;
  const camXNum = Number(safeEnv.camX) || 0;
  const layerScale = role === 'character' ? s : baseScale;
  const yaw = resolveYawProjection(safeEnv);
  const isYawAware = /\b(yawDeg|yawRad|cosYaw|sinYaw|viewFacing|viewAngle)\b/.test(String(asset.drawCode || ''));
  const stateObj = {
    ...(safeEnv.state && typeof safeEnv.state === 'object' ? safeEnv.state : {}),
    action: actionStr,
    state: actionStr,
    stateName: actionStr,
    animAction: actionStr,
    pose: actionStr,
    scale: layerScale,
    t: tNum,
    progress: progressNum,
    actionProgress: actionProgressNum,
    intensity: actionStr === 'heavy' ? 1.0 : actionStr === 'medium' ? 0.65 : actionStr === 'light' ? 0.35 : 0.7,
    ...yaw,
  };
  const normalizedEnv = {
    ...safeEnv,
    action: actionStr,
    viewAngle: yaw.viewAngle,
    scale: baseScale,
    t: tNum,
    width: wNum,
    height: hNum,
    groundY: gYNum,
    camX: camXNum,
    anchors: safeEnv.anchors || {},
    state: stateObj,
    spring,
    tween,
    noise1D,
    glowCtx: safeEnv.glowCtx || null,
    drawRimLight,
    ...yaw,
  };

  ctx.save();
  try {
    if (role === 'character') {
      const offX = Number.isFinite(Number(tf.offsetX)) ? Number(tf.offsetX) : 0;
      const offY = Number.isFinite(Number(tf.offsetY)) ? Number(tf.offsetY) : 0;
      const cx = (Number.isFinite(Number(normalizedEnv.x)) ? Number(normalizedEnv.x) : normalizedEnv.width * 0.5) + offX * baseScale;
      const cy = (Number.isFinite(Number(normalizedEnv.y)) ? Number(normalizedEnv.y) : normalizedEnv.groundY) + offY * baseScale;
      const sqY = Number.isFinite(Number(safeEnv.squashY)) ? Math.max(0.78, Math.min(1.25, Number(safeEnv.squashY))) : 1;
      const leanRad = Number.isFinite(Number(safeEnv.leanRad)) ? Math.max(-0.26, Math.min(0.26, Number(safeEnv.leanRad))) : 0;
      const isRunAct = /\b(run|sprint|dash|gallop|charge)\b/.test(actionStr);
      const isWalkAct = /\b(walk|trot|march|patrol|advance)\b/.test(actionStr);
      const isJumpAct = /\b(jump|leap|hop|bound)\b/.test(actionStr);
      const isCrouchAct = /\b(crouch|duck|kneel|hide|sneak)\b/.test(actionStr);
      const procBobY = isRunAct
        ? -Math.abs(Math.sin(tNum * 9.0)) * 5.2 * baseScale
        : isWalkAct
        ? -Math.abs(Math.sin(tNum * 5.4)) * 2.8 * baseScale
        : isJumpAct
        ? -Math.abs(Math.sin(tNum * 4.8)) * 10 * baseScale
        : 0;
      const procLean = isRunAct ? 0.08 : isWalkAct ? 0.025 : isCrouchAct ? 0.09 : 0;
      const procSqY = isCrouchAct ? 0.88 : 1;
      ctx.translate(cx, cy + procBobY);
      ctx.rotate(rad + leanRad + procLean);
      if (Math.abs(sqY * procSqY - 1) > 0.004) {
        ctx.scale(1 / (sqY * procSqY), sqY * procSqY);
      }
      if (!isYawAware) {
        const flipX =
          yaw.viewAngle === 'back' || yaw.sinYaw < -0.02 || Number(safeEnv.facing) < 0 || Number(safeEnv.state?.facing) < 0
            ? -1
            : 1;
        const turnScaleX =
          yaw.viewAngle === 'three_quarter' ? 0.9 : yaw.viewAngle === 'side' ? 0.78 : 1.0;
        if (flipX * turnScaleX !== 1) {
          ctx.scale(flipX * turnScaleX, 1);
        }
        if (yaw.viewAngle === 'back' && 'filter' in ctx) {
          ctx.filter = 'brightness(0.76)';
        }
      }
      withSaveGuard(ctx, (guardedCtx) => {
        compiled.fn(guardedCtx, {
          ...normalizedEnv,
          action: actionStr,
          viewAngle: yaw.viewAngle,
          scale: s,
          x: 0,
          y: 0,
          helpers: {
            scale: s,
            t: tNum,
            progress: progressNum,
            actionProgress: actionProgressNum,
            width: wNum,
            height: hNum,
            groundY: gYNum,
            camX: camXNum,
            x: 0,
            y: 0,
            action: actionStr,
            viewAngle: yaw.viewAngle,
            recoilPulse: Number(normalizedEnv.recoilPulse) || 0,
            anchors: normalizedEnv.anchors,
            palette: normalizedEnv.palette,
            spring,
            tween,
            noise1D,
            glowCtx: normalizedEnv.glowCtx,
            drawRimLight,
            ...yaw,
          },
        });
      });
    } else {
      compiled.fn(ctx, {
        ...normalizedEnv,
        helpers: {
          scale: normalizedEnv.scale,
          t: tNum,
          progress: progressNum,
          width: wNum,
          height: hNum,
          groundY: gYNum,
          camX: camXNum,
          x: Number(normalizedEnv.x) || 0,
          y: Number(normalizedEnv.y) || 0,
          action: actionStr,
          recoilPulse: Number(normalizedEnv.recoilPulse) || 0,
          anchors: normalizedEnv.anchors,
          palette: normalizedEnv.palette,
          spring,
          tween,
          noise1D,
          glowCtx: normalizedEnv.glowCtx,
          drawRimLight,
          ...yaw,
        },
      });
    }
    return { error: '' };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Runtime error in custom layer code.' };
  } finally {
    ctx.restore();
  }
}
