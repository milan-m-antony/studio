import { getSkinPreset } from '../assets/assetRegistry.js';
import { drawBackpack, renderCustomAssetAtAnchor } from './assets.js';
import { lerp, smoothstep } from './environment.js';
import { noise1D, secondaryTrailWave, snapExpo, squashStretch, walkStrideWave } from './motionHelpers.js';

/**
 * Layered procedural vector-ink character, creature & spirit rig renderers.
 * Exposes unified world-space anchors:
 * primaryGrip, supportGrip, muzzlePoint, handWorld, lanternHandWorld,
 * headWorld, torsoWorld, groundWorld.
 */

export function drawJointLimb(ctx, x0, y0, x1, y1, x2, y2, width) {
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawLayeredTaperedLimb(ctx, x0, y0, x1, y1, x2, y2, upperW, lowerW, fillStyle, trimStyle) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = trimStyle || '#0a0d14';
  ctx.lineWidth = upperW + 2.2;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.strokeStyle = fillStyle;
  ctx.lineWidth = upperW;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();

  ctx.lineWidth = lowerW;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Subtle joint articulation cap & 2.5D edge rim highlight
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.arc(x1, y1, Math.max(1.2, (upperW + lowerW) * 0.25), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = Math.max(0.8, upperW * 0.18);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.restore();
}

function drawLeatherBoot(ctx, ankleX, ankleY, kneeX, kneeY, facing, scale, inkColor, cuffColor, footPitchRad = 0) {
  const ang = Math.atan2(ankleY - kneeY, ankleX - kneeX) * 0.22 + footPitchRad;
  ctx.save();
  ctx.translate(ankleX, ankleY);
  ctx.rotate(ang);

  // Boot cuff
  ctx.fillStyle = cuffColor || '#5c3a21';
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 1.2 * scale;
  ctx.beginPath();
  ctx.roundRect(-3.6 * scale, -7.5 * scale, 7.2 * scale, 5.5 * scale, 1.8 * scale);
  ctx.fill();
  ctx.stroke();

  // Boot vamp + toe + tread sole
  ctx.fillStyle = '#291d18';
  ctx.beginPath();
  ctx.moveTo(-3.4 * scale, -2.5 * scale);
  ctx.lineTo(3.2 * scale, -2.5 * scale);
  ctx.lineTo(6.8 * scale * facing, 0.2 * scale);
  ctx.lineTo(6.8 * scale * facing, 2.2 * scale);
  ctx.lineTo(-3.8 * scale, 2.2 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-3.8 * scale, 1.2 * scale, (facing > 0 ? 10.6 : -10.6) * scale, 1.2 * scale);
  ctx.restore();
}

function drawLayeredCloakAndTunic(ctx, pose, opts) {
  const { hipX, hipY, shoulderX, shoulderY, headX, headY } = pose;
  const {
    scale,
    facing,
    t,
    cloakColor,
    cloakDark,
    trimColor,
    tunicColor,
    eyeColor,
    hooded,
    isWalking,
    crouchT = 0,
    windPower = 1,
    silhouetteMode = false,
    accentColor = '#ef4444',
    emotion = null,
    rimLightEnabled = false,
    rimLightColor = '#fde68a',
    headPitchRad = 0,
    celebrateT = 0,
    combatPunch = 0,
    guardT = 0,
    gestureKind = 'none',
    isTalking = false,
    isRiding = false,
  } = opts;

  const eyebrowTilt = clampSafe(
    (emotion?.eyebrowTilt ?? 0) + combatPunch * 0.65 + guardT * 0.45 - celebrateT * 0.4 - crouchT * 0.3,
    -1,
    1
  );
  const effCloak = silhouetteMode ? (accentColor || '#ef4444') : cloakColor;
  const effCloakDark = silhouetteMode ? '#0f172a' : cloakDark;
  const effTrim = silhouetteMode ? (accentColor || '#ef4444') : trimColor;
  const effTunic = silhouetteMode ? '#0f172a' : tunicColor;

  const gust = (noise1D(t * 2.1, 7) - 0.5) * 3.4 * scale * windPower;
  const moveBoost = isWalking ? 1.55 : 1.0;
  const wave1 = secondaryTrailWave(t, 4.4 * moveBoost, (3.6 * windPower + (isWalking ? 3.8 : 0)) * scale, 0.45) + gust;
  const wave2 = secondaryTrailWave(t, 3.7 * moveBoost, (2.8 * windPower + (isWalking ? 2.4 : 0)) * scale, 1.1) + gust * 0.65;
  const flare = isRiding ? 6 * scale : 12 * scale + crouchT * 5 * scale + (isWalking ? 7.2 * scale : 0);
  const hemY = hipY + (isRiding ? 12.5 : 21) * scale;

  ctx.save();
  // Back-sweeping layered bell cloak (aligned to spine when lying/leaning so it never sticks up like a cone)
  const dxSpine = shoulderX - hipX;
  const dySpine = shoulderY - hipY;
  const spineLen = Math.max(12 * scale, Math.hypot(dxSpine, dySpine));
  const spineAngle = Math.atan2(dySpine, dxSpine) + Math.PI / 2;
  const useSpineAlign = Math.abs(spineAngle) > 0.14;
  const sHipX = hipX;
  const sHipY = hipY;
  const sShX = useSpineAlign ? hipX : shoulderX;
  const sShY = useSpineAlign ? hipY - spineLen : shoulderY;
  const sHemY = useSpineAlign ? hipY + 9 * scale : hemY;

  ctx.save();
  if (useSpineAlign) {
    ctx.translate(sHipX, sHipY);
    ctx.rotate(spineAngle);
    ctx.translate(-sHipX, -sHipY);
  }

  const cloakGrad = ctx.createLinearGradient(sShX, sShY, sHipX - 8 * scale * facing, sHemY);
  cloakGrad.addColorStop(0, effCloak);
  cloakGrad.addColorStop(1, effCloakDark);

  ctx.fillStyle = cloakGrad;
  ctx.strokeStyle = '#090d16';
  ctx.lineWidth = 1.6 * scale;
  ctx.beginPath();
  ctx.moveTo(sShX - 6 * scale * facing, sShY - 2 * scale);
  ctx.quadraticCurveTo(
    sShX - (13 * scale + flare * 0.45) * facing,
    lerp(sShY, sHemY, 0.55),
    sHipX - (14 * scale + flare) * facing + wave1,
    sHemY - 1.5 * scale
  );
  ctx.quadraticCurveTo(
    sHipX - 2 * scale * facing + wave2 * 0.4,
    sHemY + 4 * scale,
    sHipX + 8.5 * scale * facing,
    sHemY - 2.5 * scale
  );
  ctx.lineTo(sShX + 6.5 * scale * facing, sShY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner cloak fold crease
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.lineWidth = 1.4 * scale;
  ctx.beginPath();
  ctx.moveTo(sShX - 1 * scale * facing, sShY + 3 * scale);
  ctx.quadraticCurveTo(
    sHipX - 4 * scale * facing + wave2 * 0.3,
    lerp(sShY, sHemY, 0.6),
    sHipX - 7 * scale * facing + wave1 * 0.65,
    sHemY - 1 * scale
  );
  ctx.stroke();

  // Gold/amber hem trim band
  ctx.strokeStyle = effTrim;
  ctx.lineWidth = 1.8 * scale;
  ctx.beginPath();
  ctx.moveTo(sHipX - (13.5 * scale + flare) * facing + wave1, sHemY - 2 * scale);
  ctx.quadraticCurveTo(
    sHipX - 2 * scale * facing + wave2 * 0.4,
    sHemY + 3.4 * scale,
    sHipX + 8 * scale * facing,
    sHemY - 2.8 * scale
  );
  ctx.stroke();

  // Structured inner tunic chest & leather belt
  ctx.fillStyle = effTunic;
  ctx.strokeStyle = '#0b0f18';
  ctx.lineWidth = 1.3 * scale;
  ctx.beginPath();
  ctx.roundRect(
    lerp(sHipX, sShX, 0.5) - 6.5 * scale,
    sShY - 1 * scale,
    13 * scale,
    Math.max(14 * scale, sHipY - sShY + 2 * scale),
    3 * scale
  );
  ctx.fill();
  ctx.stroke();

  if (!silhouetteMode) {
    ctx.fillStyle = '#451a03';
    ctx.fillRect(sHipX - 6.5 * scale, sHipY - 3.5 * scale, 13 * scale, 3.2 * scale);
    ctx.fillStyle = effTrim;
    ctx.fillRect(sHipX + 1 * scale * facing - 2 * scale, sHipY - 3.6 * scale, 3.4 * scale, 3.4 * scale);
  }

  // Scarf / collar wrap + fluttering tails behind neck
  ctx.fillStyle = effCloakDark;
  ctx.strokeStyle = effTrim;
  ctx.lineWidth = 1.2 * scale;
  ctx.beginPath();
  ctx.ellipse(sShX, sShY - 1.5 * scale, 9.5 * scale, 4.4 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = effTrim;
  ctx.lineWidth = 3.2 * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sShX - 4 * scale * facing, sShY);
  ctx.quadraticCurveTo(
    sShX - 17 * scale * facing,
    sShY + 5 * scale + wave1 * 0.8,
    sShX - 26 * scale * facing,
    sShY + 11 * scale + wave2
  );
  ctx.stroke();
  ctx.restore();

  // Head + Pointed Hood / Sculpted Face + Expressive Eyes, Brow & Smooth Neck Rotation
  ctx.save();
  ctx.translate(headX, headY);
  ctx.rotate(headPitchRad);
  const lookShift = (gestureKind === 'look' ? Math.sin(t * 2.6) * 0.85 : Math.sin(t * 1.4) * 0.25) * scale * facing;

  if (silhouetteMode) {
    // Minimalist dark-ink silhouette head/hood with single accent hoodie rim + large expressive white eyes & eyebrows
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 1.4 * scale;
    ctx.beginPath();
    ctx.arc(0, 0, 10.2 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (hooded) {
      ctx.fillStyle = effCloak;
      ctx.beginPath();
      ctx.arc(-1.5 * scale * facing, -0.5 * scale, 10.6 * scale, Math.PI * 0.65, Math.PI * 1.85, facing < 0);
      ctx.lineTo(-13 * scale * facing, 6 * scale);
      ctx.closePath();
      ctx.fill();
    }

    const blink = (t % 3.9) > 3.74;
    const eyeX = 4.2 * scale * facing + lookShift;
    const eyeY = -0.6 * scale;
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    if (blink) {
      ctx.lineWidth = 1.7 * scale;
      ctx.beginPath();
      ctx.moveTo(eyeX - 2.6 * scale, eyeY);
      ctx.lineTo(eyeX + 2.8 * scale, eyeY);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(eyeX, eyeY, 2.7 * scale, 3.2 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(eyeX - 4.2 * scale * facing, eyeY + 0.2 * scale, 2.1 * scale, 2.6 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Expressive eyebrow tilt (-1 worried/sad, +1 determined/angry)
    ctx.lineWidth = 1.6 * scale;
    const browDy = eyebrowTilt * 2.0 * scale;
    ctx.beginPath();
    ctx.moveTo(eyeX - 2.8 * scale * facing, eyeY - 4.5 * scale - browDy);
    ctx.lineTo(eyeX + 2.8 * scale * facing, eyeY - 4.5 * scale + browDy);
    ctx.stroke();
    ctx.restore();
  } else if (hooded) {
    // Pointed hood silhouette covering head
    ctx.fillStyle = effCloak;
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.moveTo(10.5 * scale * facing, 6 * scale);
    ctx.quadraticCurveTo(11.5 * scale * facing, -8.5 * scale, 1 * scale * facing, -12.5 * scale);
    ctx.quadraticCurveTo(-10.5 * scale * facing, -14.5 * scale, -15.5 * scale * facing + wave2 * 0.25, -8 * scale);
    ctx.quadraticCurveTo(-12 * scale * facing, 2 * scale, -6 * scale * facing, 8 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hood rim highlight
    ctx.strokeStyle = effTrim;
    ctx.lineWidth = 1.3 * scale;
    ctx.beginPath();
    ctx.moveTo(8.5 * scale * facing, -6.5 * scale);
    ctx.quadraticCurveTo(11 * scale * facing, -0.5 * scale, 9.2 * scale * facing, 5.5 * scale);
    ctx.stroke();

    // Shadowed face cavity inside hood opening
    ctx.fillStyle = '#07090f';
    ctx.beginPath();
    ctx.ellipse(3.8 * scale * facing, 0.3 * scale, 6.2 * scale, 7.6 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Expressive glowing spirit/ranger eye inside hood
    const blink = (t % 3.9) > 3.74;
    ctx.save();
    ctx.shadowColor = eyeColor;
    ctx.shadowBlur = 7 * scale;
    ctx.fillStyle = eyeColor;
    if (blink) {
      ctx.fillRect(3.0 * scale * facing + lookShift, -0.8 * scale, 4.4 * scale, 1.1 * scale);
    } else {
      ctx.beginPath();
      ctx.moveTo(2.8 * scale * facing + lookShift, -2.0 * scale - eyebrowTilt * 0.8 * scale);
      ctx.lineTo(7.8 * scale * facing + lookShift, -0.6 * scale + eyebrowTilt * 0.6 * scale);
      ctx.lineTo(3.2 * scale * facing + lookShift, 1.0 * scale);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  } else {
    // Sculpted face, hair cap, expressive eyes, brow & mouth for non-hooded hero/opponent
    ctx.fillStyle = effTunic;
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.arc(0, 0, 9.8 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hair / helm cap silhouette
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-1.2 * scale * facing, -2.2 * scale, 9.2 * scale, Math.PI * 0.95, Math.PI * 2.08);
    ctx.lineTo(7.5 * scale * facing, -4.2 * scale);
    ctx.lineTo(2.5 * scale * facing, -2.6 * scale);
    ctx.closePath();
    ctx.fill();

    // Contrasting dark eye socket + white sclera + iris + pupil
    const blink = (t % 4.1) > 3.94;
    const eyeX = 4.4 * scale * facing;
    const eyeY = -0.8 * scale;
    if (blink) {
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.moveTo(eyeX - 2.2 * scale, eyeY);
      ctx.lineTo(eyeX + 2.4 * scale, eyeY);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(eyeX, eyeY, 3.2 * scale, 2.4 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(eyeX + 0.4 * scale * facing, eyeY, 2.3 * scale, 1.7 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.arc(eyeX + 1.0 * scale * facing + lookShift, eyeY, 1.05 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.5 * scale;
      const browDy = eyebrowTilt * 1.5 * scale;
      ctx.beginPath();
      ctx.moveTo(eyeX - 2.6 * scale * facing, eyeY - 2.9 * scale - browDy);
      ctx.lineTo(eyeX + 2.8 * scale * facing, eyeY - 2.5 * scale + browDy);
      ctx.stroke();
    }

    // Dynamic expressive mouth (lip-sync talking / effort shout / shocked O / smile / sad / tense)
    const isShockedExpr = gestureKind === 'look' || eyebrowTilt > 0.35;
    const isFierceExpr = combatPunch > 0.3 || guardT > 0.35;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.25 * scale;
    if (isTalking) {
      const mouthOpen = 0.65 + 1.55 * Math.abs(Math.sin(t * 14.2) * Math.cos(t * 6.4));
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(4.4 * scale * facing, 4.0 * scale, 2.0 * scale, mouthOpen * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (isShockedExpr) {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(4.5 * scale * facing, 4.1 * scale, 1.45 * scale, 1.85 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (isFierceExpr) {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(4.4 * scale * facing, 4.1 * scale, 2.1 * scale, 1.35 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(3.2 * scale * facing, 3.4 * scale, 2.2 * scale * facing, 0.55 * scale);
    } else if (celebrateT > 0.25) {
      ctx.beginPath();
      ctx.moveTo(2.4 * scale * facing, 3.5 * scale);
      ctx.quadraticCurveTo(4.6 * scale * facing, 5.6 * scale, 6.6 * scale * facing, 3.2 * scale);
      ctx.stroke();
    } else {
      const curve = (guardT > 0.25 || crouchT > 0.25) ? -1.0 * scale : Math.sin(t * 5.2) * 0.25 * scale;
      ctx.beginPath();
      ctx.moveTo(2.4 * scale * facing, 4.0 * scale);
      ctx.quadraticCurveTo(4.4 * scale * facing, 4.0 * scale + curve, 6.2 * scale * facing, 3.6 * scale);
      ctx.stroke();
    }
  }

  // Optional motivated rim-light highlight along head/shoulder edge
  if (rimLightEnabled) {
    ctx.save();
    ctx.strokeStyle = rimLightColor || '#fde68a';
    ctx.shadowColor = rimLightColor || '#fde68a';
    ctx.shadowBlur = 6 * scale;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.arc(0, 0, 10.3 * scale, facing > 0 ? -0.9 : Math.PI - 0.6, facing > 0 ? 0.65 : Math.PI + 0.9);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  ctx.restore();
}

function drawArticulatedHand(ctx, x, y, dir, scale, mode = 'fist', fill = '#e2e8f0') {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir < 0 ? -1 : 1, 1);
  ctx.fillStyle = fill;
  ctx.strokeStyle = '#090d16';
  ctx.lineWidth = Math.max(0.8, 1.0 * scale);
  if (mode === 'point') {
    ctx.beginPath();
    ctx.arc(0, 0, 2.4 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(1.2 * scale, -0.8 * scale);
    ctx.lineTo(5.8 * scale, -1.2 * scale);
    ctx.lineTo(5.8 * scale, 0.3 * scale);
    ctx.lineTo(1.2 * scale, 0.6 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (mode === 'open') {
    ctx.beginPath();
    ctx.ellipse(0.4 * scale, 0, 2.7 * scale, 2.2 * scale, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.9, 1.25 * scale);
    ctx.strokeStyle = fill;
    for (const [fx, fy] of [[4.2, -2.2], [4.8, -0.4], [4.1, 1.4], [-0.4, -3.4]]) {
      ctx.beginPath();
      ctx.moveTo(1.2 * scale, fy * 0.35 * scale);
      ctx.lineTo(fx * scale, fy * scale);
      ctx.stroke();
    }
  } else {
    // Clenched fist with knuckle edge
    ctx.beginPath();
    ctx.roundRect(-2.6 * scale, -2.3 * scale, 5.4 * scale, 4.6 * scale, 1.8 * scale);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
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
    hooded = true,
    isWalking = false,
    crouchT = 0,
    trimColor = '#f5ce4e',
    cloakColor = '#1e3a34',
    cloakDark = '#0f221e',
    silhouetteMode = false,
    minimalChiaroscuro = false,
    accentColor = '#ef4444',
    emotion = null,
    rimLightEnabled = false,
    rimLightColor = '#fde68a',
    headPitchRad = 0,
    celebrateT = 0,
    combatPunch = 0,
    guardT = 0,
    gestureKind = 'none',
    isTalking = false,
    isRiding = false,
  } = options;

  const dir = facing < 0 ? -1 : 1;

  if (minimalChiaroscuro) {
    const baseFill = color || '#ffffff';
    const isCrowdMuted = /^#(525866|71717a|64748b|475569|3f3f46)$/i.test(baseFill);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Soft chiaroscuro floor shadow ellipse (scales & fades with airborne height)
    const airH = Math.max(0, groundY - Math.max(lFootY, rFootY));
    const shadowScale = Math.max(0.38, 1 - airH / (58 * Math.max(0.4, scale)));
    ctx.fillStyle = `rgba(0, 0, 0, ${(0.55 * shadowScale).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(hipX, groundY + 1.5 * scale, 15 * scale * shadowScale, 4.2 * scale * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    if (!isCrowdMuted) {
      ctx.shadowColor = rimLightEnabled ? (rimLightColor || 'rgba(255,255,255,0.68)') : 'rgba(255,255,255,0.58)';
      ctx.shadowBlur = 14 * scale;
    }

    const farTint = isCrowdMuted ? '#3f4451' : '#cbd5e1';
    const drawCapsuleLimb = (ax, ay, bx, by, cx, cy, w1, w2, strokeClr) => {
      ctx.strokeStyle = strokeClr;
      ctx.lineWidth = w1;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.lineWidth = w2;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    };

    // Far leg & arm
    drawCapsuleLimb(hipX, hipY, lKneeX, lKneeY, lFootX, lFootY, 5.0 * scale, 4.3 * scale, farTint);
    drawCapsuleLimb(shoulderX, shoulderY, lElbowX, lElbowY, lHandX, lHandY, 4.2 * scale, 3.6 * scale, farTint);

    // Sculpted Capsule Torso
    ctx.strokeStyle = baseFill;
    ctx.lineWidth = 7.4 * scale;
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(shoulderX, shoulderY);
    ctx.stroke();

    // Neck + Smooth Luminous Round Head
    ctx.lineWidth = 3.6 * scale;
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY);
    ctx.lineTo(headX, headY + 4 * scale);
    ctx.stroke();

    ctx.fillStyle = baseFill;
    ctx.beginPath();
    ctx.arc(headX, headY, 9.6 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Near leg & near arm
    drawCapsuleLimb(hipX, hipY, rKneeX, rKneeY, rFootX, rFootY, 5.4 * scale, 4.6 * scale, baseFill);
    drawCapsuleLimb(shoulderX, shoulderY, rElbowX, rElbowY, rHandX, rHandY, 4.5 * scale, 3.8 * scale, baseFill);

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
      muzzlePoint: { x: rHandX + 34 * scale * dir, y: rHandY - 2 * scale },
    };
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Directional soft ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.ellipse(hipX - 2 * scale, groundY + 1.5 * scale, 17 * scale, 4.8 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Far-side leg & arm behind torso/cloak
  const handModeNear =
    gestureKind === 'point'
      ? 'point'
      : gestureKind === 'wave' || gestureKind === 'reach' || gestureKind === 'beckon' || isTalking || celebrateT > 0.25
      ? 'open'
      : 'fist';
  const handModeFar = gestureKind === 'wave' || gestureKind === 'reach' || celebrateT > 0.25 ? 'open' : 'fist';
  ctx.save();
  ctx.globalAlpha = 0.88;
  drawLayeredTaperedLimb(ctx, hipX, hipY, lKneeX, lKneeY, lFootX, lFootY, 5.2 * scale, 4.1 * scale, '#1e293b', '#07090f');
  drawLeatherBoot(ctx, lFootX, lFootY, lKneeX, lKneeY, dir, scale * 0.96, '#07090f', '#47301d', options.lFootPitchRad || 0);
  drawLayeredTaperedLimb(ctx, shoulderX, shoulderY, lElbowX, lElbowY, lHandX, lHandY, 4.4 * scale, 3.3 * scale, cloakDark, '#090d16');
  drawArticulatedHand(ctx, lHandX, lHandY, dir, scale * 0.94, handModeFar, '#cbd5e1');
  ctx.restore();

  if (hasBackpack) {
    drawBackpack(ctx, { x: hipX, y: hipY }, { x: shoulderX, y: shoulderY }, scale, backpackSide);
  }

  // Near-side leg + boot
  drawLayeredTaperedLimb(ctx, hipX, hipY, rKneeX, rKneeY, rFootX, rFootY, 5.6 * scale, 4.3 * scale, '#334155', '#07090f');
  drawLeatherBoot(ctx, rFootX, rFootY, rKneeX, rKneeY, dir, scale, '#07090f', '#78350f', options.rFootPitchRad || 0);

  // Layered cloak, tunic, scarf, hood, glowing eyes
  drawLayeredCloakAndTunic(ctx, pose, {
    scale,
    facing: dir,
    t,
    cloakColor: options.cloakOverride || cloakColor,
    cloakDark,
    trimColor,
    tunicColor: color || '#e2e8f0',
    eyeColor: glow || trimColor,
    hooded,
    isWalking,
    crouchT,
    windPower: 1.0,
    silhouetteMode,
    accentColor,
    emotion,
    rimLightEnabled,
    rimLightColor,
    headPitchRad,
    celebrateT,
    combatPunch,
    guardT,
    gestureKind,
    isTalking,
    isRiding,
  });

  // Near-side sleeved arm + cuffed gauntlet hand
  drawLayeredTaperedLimb(ctx, shoulderX, shoulderY, rElbowX, rElbowY, rHandX, rHandY, 4.8 * scale, 3.6 * scale, silhouetteMode ? '#0f172a' : cloakColor, '#090d16');
  ctx.fillStyle = '#92400e';
  ctx.beginPath();
  ctx.arc(lerp(rElbowX, rHandX, 0.72), lerp(rElbowY, rHandY, 0.72), 2.5 * scale, 0, Math.PI * 2);
  ctx.fill();
  drawArticulatedHand(ctx, rHandX, rHandY, dir, scale, handModeNear, '#e2e8f0');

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
    muzzlePoint: { x: rHandX + 34 * scale * dir, y: rHandY - 2 * scale },
  };
}

/**
 * Articulated Snarling Shadow Beast / Monster rig with horned brow, fangs, claws,
 * hit-flash stagger reaction, and particle shatter collapse.
 */
export function drawBeastCreature(ctx, params) {
  const {
    x,
    groundY,
    scale = 1,
    t = 0,
    facing = -1,
    snarlT = 0.5,
    lungeT = 0,
    hitFlashT = 0,
    defeatT = 0,
    palette,
  } = params;

  const dir = facing < 0 ? -1 : 1;
  const defeatAlpha = clampSafe(1 - smoothstep(0.35, 1.0, defeatT), 0, 1);
  if (defeatAlpha <= 0.02) return { headWorld: { x, y: groundY - 20 * scale }, torsoWorld: { x, y: groundY - 16 * scale } };

  const breathe = Math.sin(t * 5.2) * 2.2 * scale * (1 - defeatT);
  const crouchDrop = smoothstep(0, 0.5, defeatT) * 18 * scale;
  const staggerX = -dir * hitFlashT * 10 * scale;
  const lungeX = dir * lungeT * 18 * scale;
  const bodyX = x + staggerX + lungeX;
  const bodyY = groundY - 34 * scale + crouchDrop + breathe;

  ctx.save();
  ctx.globalAlpha = defeatAlpha;

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(bodyX, groundY + 1 * scale, 30 * scale, 6.5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const bodyFill = hitFlashT > 0.35 ? '#fecdd3' : '#18131d';
  const furDark = hitFlashT > 0.35 ? '#fda4af' : '#0b0810';
  const eyeCol = palette?.mood === 'fantasy' ? '#c084fc' : '#f43f5e';

  // Lashed jagged tail
  const tailWave = Math.sin(t * 6.5) * 8 * scale;
  ctx.strokeStyle = furDark;
  ctx.lineWidth = 4.5 * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(bodyX - 20 * scale * dir, bodyY - 2 * scale);
  ctx.quadraticCurveTo(
    bodyX - 38 * scale * dir,
    bodyY - 18 * scale + tailWave,
    bodyX - 46 * scale * dir,
    bodyY - 28 * scale + tailWave
  );
  ctx.stroke();

  // 4-leg articulated beast stride + lunge kinematics
  const strideFreq = lungeT > 0.15 ? 8.5 : 4.2;
  const strideAmp = lungeT > 0.15 ? 11 * scale : 5 * scale;
  const fPhase = t * strideFreq;
  const rearX = bodyX - 15 * scale * dir;
  const frontX = bodyX + 13 * scale * dir;
  const rearStepA = Math.sin(fPhase) * strideAmp;
  const rearStepB = Math.sin(fPhase + Math.PI) * strideAmp;
  const rearLiftA = Math.max(0, -Math.cos(fPhase)) * 5.5 * scale;
  const rearLiftB = Math.max(0, -Math.cos(fPhase + Math.PI)) * 5.5 * scale;
  drawLayeredTaperedLimb(ctx, rearX, bodyY + 6 * scale, rearX - 4 * scale * dir + rearStepB * 0.4, groundY - 12 * scale - rearLiftB * 0.5, rearX + rearStepB, groundY - rearLiftB, 5.6 * scale, 3.8 * scale, furDark, '#050408');
  drawLayeredTaperedLimb(ctx, frontX, bodyY + 4 * scale, frontX + 4 * scale * dir + rearStepA * 0.4, groundY - 13 * scale - rearLiftA * 0.5, frontX + rearStepA, groundY - rearLiftA, 6.0 * scale, 4.0 * scale, furDark, '#050408');
  drawLayeredTaperedLimb(ctx, rearX + 3 * scale * dir, bodyY + 6 * scale, rearX + rearStepA * 0.45, groundY - 12 * scale - rearLiftA * 0.5, rearX + 4 * scale * dir + rearStepA, groundY - rearLiftA, 6.2 * scale, 4.2 * scale, bodyFill, '#050408');
  drawLayeredTaperedLimb(ctx, frontX + 2 * scale * dir, bodyY + 4 * scale, frontX + 6 * scale * dir + rearStepB * 0.45, groundY - 13 * scale - rearLiftB * 0.5, frontX + 6 * scale * dir + rearStepB, groundY - rearLiftB, 6.6 * scale, 4.4 * scale, bodyFill, '#050408');

  // Muscular hunched torso with 2.5D rim highlight & dorsal spikes
  const torsoGrad = ctx.createLinearGradient(bodyX, bodyY - 15 * scale, bodyX, bodyY + 15 * scale);
  torsoGrad.addColorStop(0, hitFlashT > 0.35 ? '#ffe4e6' : '#2e2438');
  torsoGrad.addColorStop(1, bodyFill);
  ctx.fillStyle = torsoGrad;
  ctx.strokeStyle = '#050408';
  ctx.lineWidth = 1.6 * scale;
  ctx.beginPath();
  ctx.ellipse(bodyX, bodyY, 24 * scale, 15 * scale, -0.18 * dir, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  for (let i = -1; i <= 2; i++) {
    const sx = bodyX + i * 7 * scale * dir;
    const sy = bodyY - 12 * scale;
    ctx.fillStyle = '#3b0764';
    ctx.beginPath();
    ctx.moveTo(sx - 3 * scale, sy + 2 * scale);
    ctx.lineTo(sx - 2 * scale * dir, sy - 8 * scale);
    ctx.lineTo(sx + 3 * scale, sy + 2 * scale);
    ctx.closePath();
    ctx.fill();
  }

  // Head + curved horns + snarling jaw & fangs
  const headX = bodyX + 22 * scale * dir;
  const headY = bodyY - 12 * scale + hitFlashT * 4 * scale;
  ctx.fillStyle = bodyFill;
  ctx.beginPath();
  ctx.ellipse(headX, headY, 13 * scale, 10.5 * scale, 0.1 * dir, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Curved horns
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(headX - 4 * scale * dir, headY - 7 * scale);
  ctx.quadraticCurveTo(headX - 14 * scale * dir, headY - 22 * scale, headX - 6 * scale * dir, headY - 27 * scale);
  ctx.quadraticCurveTo(headX - 4 * scale * dir, headY - 16 * scale, headX + 2 * scale * dir, headY - 8 * scale);
  ctx.closePath();
  ctx.fill();

  // Open snarling mouth + sharp white fangs
  const jawOpen = (3.5 + snarlT * 5.5 + Math.max(0, Math.sin(t * 9)) * 2.5) * scale;
  ctx.fillStyle = '#450a0a';
  ctx.beginPath();
  ctx.moveTo(headX + 3 * scale * dir, headY + 1 * scale);
  ctx.lineTo(headX + 16 * scale * dir, headY - 1 * scale);
  ctx.lineTo(headX + 15 * scale * dir, headY + jawOpen);
  ctx.lineTo(headX + 3 * scale * dir, headY + 5 * scale);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  for (let f = 0; f < 3; f++) {
    const fx = headX + (6 + f * 3.5) * scale * dir;
    ctx.beginPath();
    ctx.moveTo(fx - 1.2 * scale, headY + 0.5 * scale);
    ctx.lineTo(fx, headY + 4.2 * scale);
    ctx.lineTo(fx + 1.2 * scale, headY + 0.5 * scale);
    ctx.closePath();
    ctx.fill();
  }

  // Slit predatory glowing eye
  ctx.save();
  ctx.shadowColor = eyeCol;
  ctx.shadowBlur = 10 * scale;
  ctx.fillStyle = eyeCol;
  ctx.beginPath();
  ctx.moveTo(headX + 2 * scale * dir, headY - 4.5 * scale);
  ctx.lineTo(headX + 8.5 * scale * dir, headY - 2.2 * scale);
  ctx.lineTo(headX + 3 * scale * dir, headY - 1 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Shatter embers when defeated
  if (defeatT > 0.08) {
    for (let i = 0; i < 12; i++) {
      const ang = i * (Math.PI * 2 / 12) + defeatT * 1.4;
      const dist = defeatT * 38 * scale;
      ctx.fillStyle = i % 2 === 0 ? '#f43f5e' : '#f5ce4e';
      ctx.globalAlpha = defeatAlpha * 0.9;
      ctx.beginPath();
      ctx.arc(bodyX + Math.cos(ang) * dist, bodyY + Math.sin(ang) * dist - defeatT * 16 * scale, 2.5 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
  return {
    headWorld: { x: headX, y: headY },
    torsoWorld: { x: bodyX, y: bodyY },
    groundWorld: { x: bodyX, y: groundY },
  };
}

/**
 * Spectral Phantom / Ghost spirit enemy rig with misty shroud wisps, hit-flash, and dissolve shatter.
 */
export function drawSpectralGhost(ctx, params) {
  const {
    x,
    groundY,
    scale = 1,
    t = 0,
    facing = -1,
    hitFlashT = 0,
    defeatT = 0,
  } = params;
  const dir = facing < 0 ? -1 : 1;
  const alpha = clampSafe(1 - smoothstep(0.3, 1.0, defeatT), 0, 1);
  if (alpha <= 0.02) return { headWorld: { x, y: groundY - 46 * scale }, torsoWorld: { x, y: groundY - 34 * scale } };

  const hoverY = groundY - (44 + Math.sin(t * 3.1) * 7) * scale - defeatT * 24 * scale;
  const driftX = x - dir * hitFlashT * 8 * scale;

  ctx.save();
  ctx.globalAlpha = alpha * 0.92;

  const aura = ctx.createRadialGradient(driftX, hoverY, 4 * scale, driftX, hoverY, 44 * scale);
  aura.addColorStop(0, hitFlashT > 0.3 ? 'rgba(255,255,255,0.75)' : 'rgba(56, 189, 248, 0.45)');
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(driftX, hoverY, 44 * scale, 0, Math.PI * 2);
  ctx.fill();

  const wisp1 = Math.sin(t * 5.4) * 5 * scale;
  ctx.fillStyle = hitFlashT > 0.3 ? '#ffffff' : '#0f172a';
  ctx.strokeStyle = '#67e8f9';
  ctx.lineWidth = 1.6 * scale;
  ctx.beginPath();
  ctx.moveTo(driftX, hoverY - 22 * scale);
  ctx.bezierCurveTo(driftX + 18 * scale, hoverY - 16 * scale, driftX + 18 * scale, hoverY + 10 * scale, driftX + 12 * scale + wisp1, hoverY + 26 * scale);
  ctx.lineTo(driftX + 3 * scale, hoverY + 17 * scale);
  ctx.lineTo(driftX - 4 * scale + wisp1 * 0.6, hoverY + 28 * scale);
  ctx.lineTo(driftX - 13 * scale, hoverY + 18 * scale);
  ctx.bezierCurveTo(driftX - 18 * scale, hoverY + 8 * scale, driftX - 18 * scale, hoverY - 16 * scale, driftX, hoverY - 22 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing spectral eyes
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(driftX + 3 * scale * dir, hoverY - 7 * scale, 2.4 * scale, 0, Math.PI * 2);
  ctx.arc(driftX - 3 * scale * dir, hoverY - 7 * scale, 1.9 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return {
    headWorld: { x: driftX, y: hoverY - 8 * scale },
    torsoWorld: { x: driftX, y: hoverY + 4 * scale },
    groundWorld: { x: driftX, y: groundY },
  };
}

export function drawFallenStickMan(ctx, fallenScreenX, groundY, scale, anim, palette, skinId = 'default', customColor = '') {
  const { liftT, graspT, noticeT } = anim;
  const skin = getSkinPreset(skinId);
  const color = customColor || (skinId === 'default' ? palette.charSecondary : skin.secondary);

  // 3-Stage Stand-Up Kinematics: 0 = lying propped on ground, 0.5 = kneeling/rising, 1 = standing upright
  const kneeStage = Math.sin(liftT * Math.PI);
  const hipX = lerp(fallenScreenX + 10 * scale, fallenScreenX + 4 * scale, liftT);
  const hipY = lerp(groundY - 4 * scale, groundY - 38 * scale, liftT) + kneeStage * 4 * scale;
  const shoulderX = lerp(fallenScreenX + 34 * scale, fallenScreenX + 4 * scale, liftT) - kneeStage * 4 * scale;
  const shoulderY = lerp(groundY - 8 * scale, groundY - 68 * scale, liftT);
  const headX = lerp(fallenScreenX + 44 * scale, fallenScreenX + 4 * scale, liftT) - kneeStage * 2 * scale;
  const headY = lerp(groundY - 12 * scale, groundY - 82 * scale, liftT);

  const reachFactor = Math.max(noticeT * 0.65, graspT);
  const reachHandX = lerp(fallenScreenX + 16 * scale, fallenScreenX - 20 * scale, reachFactor);
  const reachHandY = lerp(groundY - 6 * scale, groundY - 34 * scale, reachFactor);
  const rHandX = lerp(reachHandX, fallenScreenX - 16 * scale, liftT);
  const rHandY = lerp(reachHandY, groundY - 46 * scale, liftT);

  const anchors = drawStickFigureBase(
    ctx,
    {
      hipX, hipY,
      shoulderX, shoulderY,
      headX, headY,
      lElbowX: lerp(shoulderX + 6 * scale, shoulderX + 10 * scale, liftT),
      lElbowY: lerp(groundY - 2 * scale, shoulderY + 14 * scale, liftT),
      lHandX: lerp(shoulderX + 14 * scale, shoulderX + 14 * scale, liftT),
      lHandY: lerp(groundY - 1 * scale, shoulderY + 27 * scale, liftT),
      rElbowX: lerp(shoulderX, rHandX, 0.5),
      rElbowY: lerp(shoulderY, rHandY, 0.5) + 4 * scale,
      rHandX,
      rHandY,
      lKneeX: lerp(fallenScreenX - 6 * scale, fallenScreenX + 11 * scale, liftT),
      lKneeY: lerp(groundY - 11 * scale, groundY - 19 * scale, liftT),
      lFootX: lerp(fallenScreenX - 22 * scale, fallenScreenX + 13 * scale, liftT),
      lFootY: groundY,
      rKneeX: lerp(fallenScreenX - 3 * scale, fallenScreenX - 6 * scale, liftT),
      rKneeY: lerp(groundY - 5 * scale, groundY - 19 * scale, liftT),
      rFootX: lerp(fallenScreenX - 18 * scale, fallenScreenX - 7 * scale, liftT),
      rFootY: groundY,
    },
    {
      color,
      glow: palette.charGlow,
      cloakColor: '#1e293b',
      cloakDark: '#0f172a',
      trimColor: '#38bdf8',
      hooded: false,
      scale,
      hasBackpack: false,
      groundY,
      t: Number(anim?.t) || 0,
      facing: -1,
      gestureKind: graspT > 0.1 || noticeT > 0.2 ? 'reach' : 'none',
      isTalking: Boolean(anim?.isTalking),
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
    facing = 1,
    combatPunch = 0,
    combatKick = 0,
    guardT = 0,
    gestureKind = 'none',
    gestureT = 0,
    hooded = true,
    palette,
    emotion = null,
    silhouetteMode = false,
    accentColor = '#ef4444',
    rimLightEnabled = false,
    rimLightColor = '#fde68a',
    metaphorPose = 'auto',
    minimalChiaroscuro = false,
    isRunning = false,
    isTalking = false,
    mountBlend = undefined,
    jumpT = 0,
  } = params;

  const effMountBlend = clampSafe(
    typeof mountBlend === 'number' ? mountBlend : isRiding ? 1 : 0,
    0,
    1
  );

  const breathPace = clampSafe(emotion?.breathingPace ?? 1.0, 0.3, 2.5);
  const headDroop = clampSafe(emotion?.headDroop ?? 0, 0, 1);
  const shoulderSlump = clampSafe(emotion?.shoulderSlump ?? 0, 0, 1);

  const dir = facing < 0 ? -1 : 1;

  const skin = getSkinPreset(skinId);
  const color = customColor || (skinId === 'default' ? palette.charPrimary : skin.primary);
  const walkSpeed = isRunning ? 7.8 : 5.4;
  const walkPhase = t * walkSpeed;
  let hipX, hipY, shoulderX, shoulderY, headX, headY;
  let lKneeX, lKneeY, lFootX, lFootY, rKneeX, rKneeY, rFootX, rFootY;
  let lHandX, lHandY, rHandX, rHandY;
  let headPitchRad = 0;

  if (effMountBlend >= 0.99 && horseAnchors) {
    const gallopBounce = Math.sin(t * 10.5) * 1.8 * scale;
    hipX = horseAnchors.saddleWorld.x - 2 * dir * scale;
    hipY = horseAnchors.saddleWorld.y + gallopBounce * 0.4;
    const lean = Math.sin(t * 10.5 - 0.3) * 2.4 * dir * scale;
    shoulderX = hipX + 6 * dir * scale + lean;
    shoulderY = hipY - 28 * scale + gallopBounce * 0.25;
    headX = shoulderX + 2.5 * dir * scale;
    headY = shoulderY - 14 * scale;
    headPitchRad = (0.06 + Math.sin(t * 10.5 - 0.6) * 0.045) * dir;

    lKneeX = hipX + 10 * dir * scale;
    lKneeY = hipY + 12 * scale;
    lFootX = hipX + 4 * dir * scale;
    lFootY = hipY + 24 * scale;
    rKneeX = hipX + 12 * dir * scale;
    rKneeY = hipY + 13 * scale;
    rFootX = hipX + 5 * dir * scale;
    rFootY = hipY + 25 * scale;

    lHandX = shoulderX + 15 * dir * scale;
    lHandY = shoulderY + 11 * scale;
    rHandX = shoulderX + 17 * dir * scale;
    rHandY = shoulderY + 13 * scale;

    if (horseAnchors.bridleWorld) {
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
    }
  } else {
    const idleBreath = !isWalking ? Math.sin(t * 2.4 * breathPace) * 1.4 * scale : 0;
    const strideLen = (isRunning ? 18.5 : 13.8) * scale;
    const liftHeight = (isRunning ? 12.5 : 7.8) * scale;
    const gaitL = isWalking ? computeWalkCycleGait(walkPhase, strideLen, liftHeight) : { x: 0, y: 0, hipLift: 0 };
    const gaitR = isWalking ? computeWalkCycleGait(walkPhase + Math.PI, strideLen, liftHeight) : { x: 0, y: 0, hipLift: 0 };
    const walkBob = isWalking ? (gaitL.hipLift + gaitR.hipLift) * 2.8 * scale : 0;
    const walkLean = isWalking ? (isRunning ? 6.4 : 3.4) * dir * scale : 0;
    const punchSq = squashStretch(0, Math.max(combatPunch, recoilT * 0.65), 0.14);
    const punchLean = combatPunch * 7.2 * dir * scale;
    const recoilLean = recoilT * 4.8 * dir * scale;
    hipX = helperScreenX - braceBack * dir - recoilLean * 0.4 + punchLean * 0.35;
    hipY = groundY - (37.5 * punchSq.scaleY) * scale + crouchT * 11 * scale - walkBob;
    shoulderX = hipX + walkLean + (crouchT * 14 + shoulderSlump * 3.2) * dir * scale - braceBack * 0.3 * dir - recoilLean + punchLean * 0.72;
    shoulderY = hY(hipY, crouchT, scale) - idleBreath * 0.6 + shoulderSlump * 4.0 * scale;
    const headLagBob = isWalking ? Math.sin(walkPhase * 2 - 0.55) * 1.3 * scale : idleBreath;
    headX = shoulderX + (crouchT * 4 + headDroop * 3.6) * dir * scale - recoilLean * 0.3;
    headY = shoulderY - 14 * scale - headLagBob * 0.45 + headDroop * 5.2 * scale;
    headPitchRad =
      (isWalking ? Math.sin(walkPhase * 2 - 0.4) * 0.045 + (isRunning ? 0.1 : 0.03) : Math.sin(t * 2.0) * 0.025) * dir +
      (headDroop * 0.24 + crouchT * 0.12 - celebrateT * 0.18 - recoilT * 0.22 + combatPunch * 0.08) * dir +
      (gestureKind === 'look' ? Math.sin(t * 2.4) * 0.11 * gestureT : 0) +
      (isTalking ? Math.sin(t * 7.5) * 0.065 * dir : 0);

    const stanceBiasL = isWalking ? gaitL.x * dir : aimT > 0.2 || guardT > 0.2 ? -9 * dir * scale : -4 * dir * scale;
    const stanceBiasR = isWalking ? gaitR.x * dir : aimT > 0.2 || guardT > 0.2 ? 10 * dir * scale : 5 * dir * scale;
    const liftL = isWalking ? gaitL.y : 0;
    const liftR = isWalking ? gaitR.y : 0;
    var lFootPitchRad = isWalking ? (gaitL.y > 0.5 ? -0.22 * dir : (gaitL.x / Math.max(1, strideLen)) * 0.14 * dir) : 0;
    var rFootPitchRad = isWalking ? (gaitR.y > 0.5 ? -0.22 * dir : (gaitR.x / Math.max(1, strideLen)) * 0.14 * dir) : 0;

    lFootX = hipX + stanceBiasL;
    lFootY = groundY - liftL - jumpT * 13 * scale;
    rFootX = hipX + stanceBiasR + combatKick * 28 * dir * scale + jumpT * 8 * dir * scale;
    rFootY = groundY - liftR - combatKick * 22 * scale - jumpT * 16 * scale;

    const thighLen = 20.5 * scale;
    const shinLen = 20.0 * scale;
    const ikL = solveTwoBoneIK(hipX, hipY, lFootX, lFootY, thighLen, shinLen, dir);
    lKneeX = ikL.jx;
    lKneeY = ikL.jy;
    const ikR = solveTwoBoneIK(hipX, hipY, rFootX, rFootY, thighLen, shinLen, dir);
    rKneeX = ikR.jx;
    rKneeY = ikR.jy;

    const armSwing = isWalking
      ? Math.sin(walkPhase + Math.PI - 0.45) * (isRunning ? 17.5 : 13.0) * scale
      : Math.sin(t * 2.4 - 0.55) * 1.4 * scale;
    const armLift = isWalking && isRunning ? Math.abs(Math.sin(walkPhase - 0.45)) * 5 * scale : 0;
    const defaultLHandX = shoulderX - 4 * dir * scale + armSwing * dir;
    const defaultLHandY = shoulderY + 23 * scale - armLift;
    const defaultRHandX = shoulderX + 9 * dir * scale - armSwing * dir;
    const defaultRHandY = shoulderY + 21 * scale - armLift;

    if (metaphorPose === 'push_boulder') {
      const strain = Math.sin(t * 5.6);
      const stepLeg = Math.sin(t * 4.4);
      hipX = helperScreenX - 4 * dir * scale;
      hipY = groundY - 30 * scale + Math.abs(strain) * 1.8 * scale;
      shoulderX = hipX + 20 * dir * scale;
      shoulderY = hipY - 19 * scale;
      headX = shoulderX + 5 * dir * scale;
      headY = shoulderY - 9 * scale;

      lFootX = hipX - (15 - stepLeg * 5) * dir * scale;
      lFootY = groundY - Math.max(0, -stepLeg) * 3.5 * scale;
      lKneeX = lerp(hipX, lFootX, 0.5) + 4 * dir * scale;
      lKneeY = lerp(hipY, lFootY, 0.45);

      rFootX = hipX + (6 + stepLeg * 5) * dir * scale;
      rFootY = groundY - Math.max(0, stepLeg) * 3.5 * scale;
      rKneeX = lerp(hipX, rFootX, 0.5) + 8 * dir * scale;
      rKneeY = lerp(hipY, rFootY, 0.48);

      lHandX = shoulderX + 18 * dir * scale;
      lHandY = shoulderY - 4 * scale;
      rHandX = shoulderX + 21 * dir * scale;
      rHandY = shoulderY + 3 * scale;
    } else if (metaphorPose === 'sit_chair') {
      const sway = Math.sin(t * 1.9) * 1.2 * scale;
      hipX = helperScreenX - 2 * dir * scale;
      hipY = groundY - 24 * scale;
      shoulderX = hipX - 3 * dir * scale;
      shoulderY = hipY - 26 * scale + sway * 0.5;
      headX = shoulderX + 2 * dir * scale;
      headY = shoulderY - 13 * scale + sway * 0.6;

      lKneeX = hipX + 13 * dir * scale;
      lKneeY = hipY + 1 * scale;
      lFootX = lKneeX + 3 * dir * scale;
      lFootY = groundY;

      rKneeX = hipX + 15 * dir * scale;
      rKneeY = hipY + 2 * scale;
      rFootX = rKneeX + 4 * dir * scale;
      rFootY = groundY;

      lHandX = shoulderX + 14 * dir * scale;
      lHandY = shoulderY + 14 * scale + sway;
      rHandX = shoulderX + 18 * dir * scale;
      rHandY = shoulderY + 11 * scale + sway * 1.2;
    } else if (metaphorPose === 'slump_sit') {
      const droop = Math.sin(t * 1.6) * 0.9 * scale;
      hipX = helperScreenX;
      hipY = groundY - 7 * scale;
      shoulderX = hipX - 4 * dir * scale;
      shoulderY = hipY - 22 * scale + droop;
      headX = shoulderX + 3 * dir * scale;
      headY = shoulderY - 11 * scale + droop * 1.4;

      lKneeX = hipX + 9 * dir * scale;
      lKneeY = hipY - 11 * scale;
      lFootX = hipX + 15 * dir * scale;
      lFootY = groundY;

      rKneeX = hipX + 12 * dir * scale;
      rKneeY = hipY - 9 * scale;
      rFootX = hipX + 19 * dir * scale;
      rFootY = groundY;

      lHandX = lKneeX + 1 * dir * scale;
      lHandY = lKneeY + 2 * scale;
      rHandX = rKneeX - 1 * dir * scale;
      rHandY = rKneeY + 3 * scale;
    } else if (metaphorPose === 'laugh_point') {
      const chuckle = Math.sin(t * 9.5) * 1.6 * scale;
      hipX = helperScreenX;
      hipY = groundY - 37 * scale;
      shoulderX = hipX - 3 * dir * scale;
      shoulderY = hipY - 29 * scale + chuckle * 0.5;
      headX = shoulderX - 1.5 * dir * scale;
      headY = shoulderY - 13 * scale + chuckle;

      lFootX = hipX - 6 * dir * scale;
      lFootY = groundY;
      lKneeX = hipX - 3 * dir * scale;
      lKneeY = lerp(hipY, groundY, 0.52);

      rFootX = hipX + 7 * dir * scale;
      rFootY = groundY;
      rKneeX = hipX + 4 * dir * scale;
      rKneeY = lerp(hipY, groundY, 0.52);

      lHandX = shoulderX - 5 * dir * scale;
      lHandY = shoulderY + 18 * scale;
      rHandX = shoulderX + 26 * dir * scale;
      rHandY = shoulderY - 2 * scale + Math.sin(t * 8) * 2.2 * scale;
    } else if (metaphorPose === 'kneel_plant') {
      const tend = Math.sin(t * 3.4) * 2.4 * scale;
      hipX = helperScreenX - 3 * dir * scale;
      hipY = groundY - 20 * scale;
      shoulderX = hipX + 11 * dir * scale;
      shoulderY = hipY - 22 * scale;
      headX = shoulderX + 5 * dir * scale;
      headY = shoulderY - 11 * scale + tend * 0.3;

      lKneeX = hipX - 6 * dir * scale;
      lKneeY = groundY - 2 * scale;
      lFootX = hipX - 16 * dir * scale;
      lFootY = groundY;

      rKneeX = hipX + 11 * dir * scale;
      rKneeY = groundY - 14 * scale;
      rFootX = hipX + 12 * dir * scale;
      rFootY = groundY;

      lHandX = shoulderX + 13 * dir * scale;
      lHandY = groundY - 8 * scale + tend;
      rHandX = shoulderX + 16 * dir * scale;
      rHandY = groundY - 6 * scale - tend * 0.4;
    } else if (metaphorPose === 'climb_stair') {
      const climbCycle = (t * 2.4) % (Math.PI * 2);
      const liftPhase = Math.max(0, Math.sin(climbCycle));
      const stepAlt = Math.cos(climbCycle);
      hipX = helperScreenX;
      hipY = groundY - 36 * scale - liftPhase * 4 * scale;
      shoulderX = hipX + 6 * dir * scale;
      shoulderY = hipY - 27 * scale;
      headX = shoulderX + 2 * dir * scale;
      headY = shoulderY - 13 * scale;

      lFootX = hipX - 5 * dir * scale + stepAlt * 6 * dir * scale;
      lFootY = groundY - Math.max(0, -stepAlt) * 12 * scale;
      lKneeX = lerp(hipX, lFootX, 0.5) + 7 * dir * scale;
      lKneeY = lerp(hipY, lFootY, 0.45) - 5 * scale;

      rFootX = hipX + 7 * dir * scale - stepAlt * 6 * dir * scale;
      rFootY = groundY - Math.max(0, stepAlt) * 12 * scale;
      rKneeX = lerp(hipX, rFootX, 0.5) + 9 * dir * scale;
      rKneeY = lerp(hipY, rFootY, 0.45) - 5 * scale;

      lHandX = shoulderX + (6 - stepAlt * 7) * dir * scale;
      lHandY = shoulderY + 14 * scale;
      rHandX = shoulderX + (12 + stepAlt * 7) * dir * scale;
      rHandY = shoulderY + 8 * scale;
    } else if (metaphorPose === 'shoot_hoop') {
      const shotLoop = (t * 0.85) % 1;
      const leap = Math.sin(shotLoop * Math.PI) * 16 * scale;
      hipX = helperScreenX;
      hipY = groundY - 37 * scale - leap;
      shoulderX = hipX + 2 * dir * scale;
      shoulderY = hipY - 29 * scale;
      headX = shoulderX + 1 * dir * scale;
      headY = shoulderY - 14 * scale;

      lFootX = hipX - 5 * dir * scale;
      lFootY = groundY - leap;
      lKneeX = lerp(hipX, lFootX, 0.5) + 3 * dir * scale;
      lKneeY = lerp(hipY, lFootY, 0.5);

      rFootX = hipX + 5 * dir * scale;
      rFootY = groundY - leap;
      rKneeX = lerp(hipX, rFootX, 0.5) + 5 * dir * scale;
      rKneeY = lerp(hipY, rFootY, 0.5);

      const aimRaise = smoothstep(0.15, 0.65, shotLoop);
      lHandX = shoulderX + lerp(8, 12, aimRaise) * dir * scale;
      lHandY = shoulderY - lerp(4, 24, aimRaise) * scale;
      rHandX = shoulderX + lerp(10, 14, aimRaise) * dir * scale;
      rHandY = shoulderY - lerp(2, 26, aimRaise) * scale;
    } else if (combatPunch > 0.05 || guardT > 0.05) {
      const guardLX = shoulderX + 9 * dir * scale;
      const guardLY = shoulderY + 2 * scale;
      const guardRX = shoulderX + 13 * dir * scale;
      const guardRY = shoulderY + 5 * scale;
      lHandX = lerp(defaultLHandX, guardLX, guardT);
      lHandY = lerp(defaultLHandY, guardLY, guardT);
      rHandX = lerp(lerp(defaultRHandX, guardRX, guardT), shoulderX + 30 * dir * scale, combatPunch);
      rHandY = lerp(lerp(defaultRHandY, guardRY, guardT), shoulderY - 2 * scale, combatPunch);
      if (celebrateT > 0.1) {
        rHandX = lerp(rHandX, shoulderX + 14 * dir * scale, celebrateT);
        rHandY = lerp(rHandY, shoulderY - 24 * scale, celebrateT);
      }
    } else if (hasTwoHandTool && rescueBlend < 0.1) {
      const aimLift = Math.max(aimT, 0.15);
      const recoilKick = recoilT * 6 * scale;
      rHandX = lerp(shoulderX + 10 * dir * scale, shoulderX + (11 * scale - recoilKick) * dir, aimLift);
      rHandY = lerp(shoulderY + 14 * scale, shoulderY + 4 * scale - recoilT * 3 * scale, aimLift);
      lHandX = lerp(shoulderX + 24 * dir * scale, shoulderX + (27 * scale - recoilKick) * dir, aimLift);
      lHandY = lerp(shoulderY + 11 * scale, shoulderY + 3 * scale - recoilT * 4 * scale, aimLift);
    } else {
      lHandX = lerp(defaultLHandX, shoulderX - 14 * dir * scale, celebrateT);
      lHandY = lerp(defaultLHandY, shoulderY - 12 * scale, celebrateT);
      rHandX = lerp(defaultRHandX, fallenGraspHandWorld?.x ?? defaultRHandX, rescueBlend);
      rHandY = lerp(defaultRHandY, fallenGraspHandWorld?.y ?? defaultRHandY, rescueBlend);
      if (celebrateT > 0.1 && rescueBlend < 0.1) {
        rHandX = lerp(rHandX, shoulderX + 14 * dir * scale, celebrateT);
        rHandY = lerp(rHandY, shoulderY - 22 * scale, celebrateT);
      } else if (gestureT > 0.05 && rescueBlend < 0.1) {
        const g = Math.max(0, Math.min(1, gestureT));
        if (gestureKind === 'look') {
          const scan = Math.sin(t * 2.5) * 2.4 * scale * g;
          rHandX = lerp(rHandX, headX + 7.5 * dir * scale, g);
          rHandY = lerp(rHandY, headY - 3.5 * scale, g);
          headX += scan * 0.5 * dir;
        } else if (gestureKind === 'point') {
          rHandX = lerp(rHandX, shoulderX + 28 * dir * scale, g);
          rHandY = lerp(rHandY, shoulderY - 1 * scale + Math.sin(t * 4) * 1.4 * scale, g);
          lHandX = lerp(lHandX, shoulderX - 9 * dir * scale, g * 0.6);
        } else if (gestureKind === 'think') {
          rHandX = lerp(rHandX, headX + 4.5 * dir * scale, g);
          rHandY = lerp(rHandY, headY + 5.5 * scale, g);
          headY += Math.sin(t * 2.2) * 1.2 * scale * g;
        } else if (gestureKind === 'reach' || gestureKind === 'beckon') {
          const beck = gestureKind === 'beckon' ? Math.sin(t * 5.2) * 4 * scale : 0;
          rHandX = lerp(rHandX, shoulderX + 24 * dir * scale - beck * dir, g);
          rHandY = lerp(rHandY, shoulderY - 5 * scale + beck * 0.4, g);
          lHandX = lerp(lHandX, shoulderX + 12 * dir * scale, g * 0.55);
          lHandY = lerp(lHandY, shoulderY + 4 * scale, g * 0.55);
        } else if (gestureKind === 'wave') {
          const waveSw = Math.sin(t * 6.8) * 6 * scale;
          rHandX = lerp(rHandX, shoulderX + 16 * dir * scale + waveSw, g);
          rHandY = lerp(rHandY, shoulderY - 21 * scale + Math.cos(t * 6.8) * 2 * scale, g);
          lHandX = lerp(lHandX, shoulderX - 10 * dir * scale, g * 0.6);
        }
      } else if (isTalking && rescueBlend < 0.1) {
        const talkWave = Math.sin(t * 6.4) * 3.8 * scale;
        rHandX = lerp(rHandX, shoulderX + 15 * dir * scale + talkWave * 0.5 * dir, 0.72);
        rHandY = lerp(rHandY, shoulderY + 4 * scale - Math.abs(talkWave), 0.72);
      }
    }

    // Smooth physical mount / dismount arc onto horse/donkey/vehicle saddle
    if (effMountBlend > 0.01 && horseAnchors?.saddleWorld) {
      const hopArc = Math.sin(effMountBlend * Math.PI) * 18 * scale;
      const mHipX = horseAnchors.saddleWorld.x - 2 * dir * scale;
      const mHipY = horseAnchors.saddleWorld.y - hopArc;
      const mShX = mHipX + 6 * dir * scale;
      const mShY = mHipY - 28 * scale;
      const mHeadX = mShX + 2.5 * dir * scale;
      const mHeadY = mShY - 14 * scale;
      hipX = lerp(hipX, mHipX, effMountBlend);
      hipY = lerp(hipY, mHipY, effMountBlend);
      shoulderX = lerp(shoulderX, mShX, effMountBlend);
      shoulderY = lerp(shoulderY, mShY, effMountBlend);
      headX = lerp(headX, mHeadX, effMountBlend);
      headY = lerp(headY, mHeadY, effMountBlend);
      lKneeX = lerp(lKneeX, mHipX + 10 * dir * scale, effMountBlend);
      lKneeY = lerp(lKneeY, mHipY + 12 * scale, effMountBlend);
      lFootX = lerp(lFootX, mHipX + 4 * dir * scale, effMountBlend);
      lFootY = lerp(lFootY, mHipY + 24 * scale, effMountBlend);
      rKneeX = lerp(rKneeX, mHipX + 12 * dir * scale, effMountBlend);
      rKneeY = lerp(rKneeY, mHipY + 13 * scale, effMountBlend);
      rFootX = lerp(rFootX, mHipX + 5 * dir * scale, effMountBlend);
      rFootY = lerp(rFootY, mHipY + 25 * scale, effMountBlend);
      lHandX = lerp(lHandX, mShX + 15 * dir * scale, effMountBlend);
      lHandY = lerp(lHandY, mShY + 11 * scale, effMountBlend);
      rHandX = lerp(rHandX, mShX + 17 * dir * scale, effMountBlend);
      rHandY = lerp(rHandY, mShY + 13 * scale, effMountBlend);
    }
  }

  const armLen = 13.8 * scale;
  const elbowL = solveTwoBoneIK(shoulderX, shoulderY, lHandX, lHandY, armLen, armLen, -dir);
  const elbowR = solveTwoBoneIK(shoulderX, shoulderY, rHandX, rHandY, armLen, armLen, -dir);

  return drawStickFigureBase(
    ctx,
    {
      hipX, hipY,
      shoulderX, shoulderY,
      headX, headY,
      lElbowX: elbowL.jx,
      lElbowY: elbowL.jy,
      lHandX, lHandY,
      rElbowX: elbowR.jx,
      rElbowY: elbowR.jy,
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
      facing: dir,
      hooded,
      isWalking,
      crouchT,
      silhouetteMode,
      minimalChiaroscuro: minimalChiaroscuro || skinId === 'luminescent_minimal',
      accentColor,
      emotion,
      rimLightEnabled,
      rimLightColor,
      headPitchRad,
      celebrateT,
      combatPunch,
      guardT,
      gestureKind,
      isTalking,
      isRiding: effMountBlend > 0.5,
      lFootPitchRad: typeof lFootPitchRad === 'number' ? lFootPitchRad : 0,
      rFootPitchRad: typeof rFootPitchRad === 'number' ? rFootPitchRad : 0,
    }
  );
}

/**
 * Analytical 2-bone inverse kinematics solver keeping limb segments constant length.
 * bendDir (+1 or -1) picks the knee/elbow bend side.
 */
function solveTwoBoneIK(ax, ay, tx, ty, l1, l2, bendDir = 1) {
  const dx = tx - ax;
  const dy = ty - ay;
  const rawDist = Math.hypot(dx, dy);
  const maxReach = Math.max(0.01, (l1 + l2) * 0.995);
  const minReach = Math.max(0.01, Math.abs(l1 - l2) + 0.01);
  const dist = Math.max(minReach, Math.min(maxReach, rawDist));
  const baseAngle = Math.atan2(dy, dx);
  const cosA = clampSafe((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const offsetAngle = Math.acos(cosA);
  // Knee bends forward (+dir) when leg points down (+Y), elbow bends backward (-dir)
  const finalAngle = baseAngle - bendDir * offsetAngle;
  return {
    jx: ax + Math.cos(finalAngle) * l1,
    jy: ay + Math.sin(finalAngle) * l1,
  };
}

/**
 * Asymmetric human walking/running gait cycle:
 * - Stance phase (0..0.54): foot planted on ground sweeping smoothly backward
 * - Swing phase (0.54..1): cycloid arc lifting foot forward with natural knee drive
 */
function computeWalkCycleGait(phase, strideLen, liftH) {
  const norm = (((phase / (Math.PI * 2)) % 1) + 1) % 1;
  if (norm < 0.54) {
    const s = norm / 0.54;
    return {
      x: lerp(strideLen, -strideLen, s),
      y: 0,
      hipLift: Math.sin(s * Math.PI),
    };
  }
  const sw = (norm - 0.54) / 0.46;
  const easeSw = sw < 0.5 ? 2 * sw * sw : 1 - Math.pow(-2 * sw + 2, 2) / 2;
  return {
    x: lerp(-strideLen, strideLen, easeSw),
    y: Math.sin(sw * Math.PI) * liftH,
    hipLift: 0,
  };
}

function hY(hipY, crouchT, scale) {
  return hipY - 30 * scale + crouchT * 7 * scale;
}

function hHipYFallback(v) {
  return v;
}

function clampSafe(v, min, max) {
  return Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
}

/**
 * Showpiece 2.5D Cutout Colt Single-Action Revolver / Pistol prop.
 * Always mirrors via `flipX` when facing left so directional hardware never flips upside down.
 */
export function drawDetailedRevolver(
  ctx,
  x,
  y,
  scale = 1,
  rot = 0,
  {
    steel = '#64748b',
    flipX = false,
    showBullets = false,
    emptyIdx = -1,
    hammerCock = 0,
    muzzleFlash = 0,
  } = {}
) {
  ctx.save();
  ctx.translate(x, y);
  if (flipX) ctx.scale(-1, 1);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  const INK = '#241726';

  // Rosewood Grip + Brass Backstrap + Screw Medallion
  const gGrad = ctx.createLinearGradient(-15, 0, 5, 44);
  gGrad.addColorStop(0, '#9a3412');
  gGrad.addColorStop(0.6, '#7c2d12');
  gGrad.addColorStop(1, '#451a03');
  ctx.fillStyle = gGrad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-11, -2);
  ctx.lineTo(7, -2);
  ctx.quadraticCurveTo(4, 24, -6, 46);
  ctx.lineTo(-28, 39);
  ctx.quadraticCurveTo(-16, 18, -11, -2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(-10, 22, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-11, 2);
  ctx.quadraticCurveTo(-16, 20, -26, 38);
  ctx.stroke();

  // Brass Trigger Guard + Curved Trigger
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(16, 10, 13, 10.5, 0, 0, Math.PI);
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(15, 2);
  ctx.quadraticCurveTo(12, 9, 14, 14);
  ctx.stroke();

  // Hammer Spur
  ctx.save();
  ctx.translate(-2, -16);
  ctx.rotate(-hammerCock * 0.58);
  ctx.fillStyle = steel;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-4, 2);
  ctx.lineTo(-18, -13);
  ctx.lineTo(-9, -17);
  ctx.lineTo(6, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Steel Frame + Fluted 6-Shot Cylinder
  const stGrad = ctx.createLinearGradient(0, -20, 0, 8);
  stGrad.addColorStop(0, '#cbd5e1');
  stGrad.addColorStop(0.35, steel);
  stGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = stGrad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(0, -20, 40, 26, 4);
  ctx.fill();
  ctx.stroke();

  if (showBullets) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(6, -18, 28, 22);
    for (let i = 0; i < 3; i++) {
      if (i === emptyIdx) {
        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 2]);
        ctx.strokeRect(8, -16 + i * 6.8, 24, 5);
        ctx.setLineDash([]);
        continue;
      }
      ctx.fillStyle = '#facc15';
      ctx.fillRect(8, -16 + i * 6.8, 17, 5.2);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(25, -16 + i * 6.8, 6, 5.2);
    }
  } else {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.beginPath();
    ctx.roundRect(7, -16, 22, 5, 2);
    ctx.roundRect(7, -6, 22, 5, 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(7, -18, 22, 1.8);
  }

  // Barrel + Ejector Rod + Front Sight
  ctx.fillStyle = stGrad;
  ctx.fillRect(40, -20, 62, 11.5);
  ctx.strokeRect(40, -20, 62, 11.5);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(41, -18.5, 60, 2.5);
  ctx.fillStyle = '#334155';
  ctx.fillRect(40, -8.5, 45, 6);
  ctx.strokeRect(40, -8.5, 45, 6);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(84, -7.5, 5, 4);

  ctx.fillStyle = steel;
  ctx.beginPath();
  ctx.moveTo(90, -20);
  ctx.quadraticCurveTo(96, -30, 99, -20);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (muzzleFlash > 0.05) {
    const g = ctx.createRadialGradient(108, -14, 2, 116, -14, 42);
    g.addColorStop(0, `rgba(255,255,235,${muzzleFlash})`);
    g.addColorStop(0.5, `rgba(251,191,36,${muzzleFlash * 0.85})`);
    g.addColorStop(1, 'rgba(251,191,36,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(114, -14, 42, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Solves a single deterministic 2-bone IK skeleton across the unified 29-action library
 * and all 4 view angles ('front' | 'three_quarter' | 'side' | 'back'), computing bone joints
 * plus exact sockets (`groundWorld`, `hipWorld`, `torsoWorld`, `headWorld`, `primaryGrip`, `supportGrip`).
 */
export function evaluatePuppetSkeleton(action = 'idle', t = 0, viewAngle = 'front', recoilPulse = 0, opts = {}) {
  const dirSign = Number(opts.facing) < 0 ? -1 : 1;
  const normAngle =
    viewAngle === 'three_quarter' || viewAngle === 'side' || viewAngle === 'back'
      ? viewAngle
      : 'front';
  const isSide = normAngle === 'side';
  const isThreeQ = normAngle === 'three_quarter';
  const torsoCompressX = isSide ? 0.72 : isThreeQ ? 0.88 : 1.0;

  let act = String(action || 'idle')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (act === 'lie_down' || act === 'lie' || act === 'laying' || act === 'lay') act = 'liedown';
  else if (act === 'cross_arms' || act === 'crossed_arms') act = 'crossarms';
  else if (act === 'pick_up' || act === 'grab') act = 'pickup';
  else if (act === 'fire' || act === 'shoot_gun' || act === 'gunfire') act = 'shoot';
  else if (act === 'attack' || act === 'strike' || act === 'swing' || act === 'sword') act = 'slash';
  else if (act === 'trot' || act === 'march' || act === 'approach') act = 'walk';
  else if (act === 'sprint' || act === 'dash' || act === 'charge') act = 'run';
  else if (act === 'duck' || act === 'evade') act = 'dodge';
  else if (act === 'squat') act = 'crouch';
  else if (act === 'cry_tears' || act === 'sob') act = 'cry';

  const tNum = Number.isFinite(Number(t)) ? Number(t) : 0;
  const snap = snapExpo(Number(opts.actionLocalT ?? ((tNum * 1.1) % 2.4)), 5 / 60);
  const rec = Math.max(0, Number(recoilPulse) || 0);

  let pelvisX = 0;
  let pelvisY = 62;
  let torsoTilt = 0;
  let headTilt = 0;
  let hopOffset = 0;
  let bodyAngle = 0;

  let rUpperAng = 1.28;
  let rForeAng = 0.22;
  let lUpperAng = 1.86;
  let lForeAng = -0.22;
  let lHipAng = Math.PI / 2;
  let lKneeAng = 0.08;
  let rHipAng = Math.PI / 2;
  let rKneeAng = 0.08;
  let seatedMode = Boolean(opts.seated);
  let defaultEye = null;
  let defaultBrow = null;
  let defaultMouth = null;
  let defaultTears = false;

  if (act === 'walk') {
    const ph = tNum * 8.4;
    pelvisY = 62 - Math.abs(Math.sin(ph)) * 5.2; // ~5% of head height (104px)
    torsoTilt = 0.06 * dirSign; // ~3.4 degrees lean (1-7 deg)
    rUpperAng = 1.48 - Math.sin(ph) * 0.42;
    rForeAng = -0.35;
    lUpperAng = 1.66 + Math.sin(ph) * 0.42;
    lForeAng = -0.35;
    lHipAng = Math.PI / 2 + Math.sin(ph) * 0.42;
    lKneeAng = Math.max(0.06, Math.sin(ph - 0.8) * 0.48);
    rHipAng = Math.PI / 2 + Math.sin(ph + Math.PI) * 0.42;
    rKneeAng = Math.max(0.06, Math.sin(ph + Math.PI - 0.8) * 0.48);
  } else if (act === 'run') {
    const ph = tNum * 13.5;
    pelvisY = 58 - Math.abs(Math.sin(ph)) * 10;
    torsoTilt = 0.22 * dirSign;
    rUpperAng = 1.25 - Math.sin(ph) * 0.85;
    rForeAng = -0.95;
    lUpperAng = 1.85 + Math.sin(ph) * 0.85;
    lForeAng = -0.95;
    lHipAng = Math.PI / 2 + Math.sin(ph) * 0.65;
    lKneeAng = Math.max(0.12, Math.sin(ph - 0.9) * 0.72);
    rHipAng = Math.PI / 2 + Math.sin(ph + Math.PI) * 0.65;
    rKneeAng = Math.max(0.12, Math.sin(ph + Math.PI - 0.9) * 0.72);
  } else if (act === 'sneak') {
    const ph = tNum * 5.2;
    pelvisY = 74 - Math.abs(Math.sin(ph)) * 3;
    torsoTilt = 0.26 * dirSign;
    headTilt = -0.14 * dirSign;
    rUpperAng = 0.85 - Math.sin(ph) * 0.24;
    rForeAng = -1.05;
    lUpperAng = 2.1 + Math.sin(ph) * 0.24;
    lForeAng = -1.05;
    lHipAng = Math.PI / 2 + 0.35 + Math.sin(ph) * 0.32;
    lKneeAng = 0.55;
    rHipAng = Math.PI / 2 + 0.35 - Math.sin(ph) * 0.32;
    rKneeAng = 0.55;
    defaultEye = 'squint';
  } else if (act === 'jump') {
    const jWave = Math.abs(Math.sin(tNum * 4.4));
    hopOffset = -34 * jWave;
    pelvisY = 58;
    rUpperAng = -0.75 * snap + 1.2 * (1 - snap);
    rForeAng = -0.4;
    lUpperAng = -2.35 * snap + 1.8 * (1 - snap);
    lForeAng = 0.4;
    lHipAng = Math.PI / 2 - 0.38 * jWave;
    lKneeAng = 0.65 * jWave;
    rHipAng = Math.PI / 2 - 0.24 * jWave;
    rKneeAng = 0.55 * jWave;
  } else if (act === 'fall') {
    hopOffset = -22 + Math.sin(tNum * 9) * 4;
    torsoTilt = -0.18 * dirSign;
    const flail = Math.sin(tNum * 15) * 0.45;
    rUpperAng = -0.9 + flail;
    rForeAng = -0.3;
    lUpperAng = -2.2 - flail;
    lForeAng = 0.3;
    lHipAng = Math.PI / 2 - 0.28 + flail * 0.3;
    lKneeAng = 0.45;
    rHipAng = Math.PI / 2 + 0.18 - flail * 0.3;
    rKneeAng = 0.45;
    defaultEye = 'shock';
    defaultMouth = 'open_o';
  } else if (act === 'dodge') {
    pelvisX = -14 * dirSign * snap;
    pelvisY = 74;
    torsoTilt = -0.34 * dirSign * snap;
    rUpperAng = 0.9;
    rForeAng = -0.95;
    lUpperAng = 2.35;
    lForeAng = -0.8;
    lHipAng = Math.PI / 2 + 0.25;
    lKneeAng = 0.48;
    rHipAng = Math.PI / 2 - 0.18;
    rKneeAng = 0.52;
  } else if (act === 'sit') {
    seatedMode = true;
    pelvisY = 82;
    rUpperAng = 1.05;
    rForeAng = -0.55;
    lUpperAng = 2.05;
    lForeAng = 0.55;
  } else if (act === 'crouch') {
    pelvisY = 88;
    torsoTilt = 0.22 * dirSign;
    rUpperAng = 1.05;
    rForeAng = -0.85;
    lUpperAng = 2.15;
    lForeAng = 0.85;
    lHipAng = Math.PI / 2 - 0.55 * dirSign;
    lKneeAng = 1.05 * dirSign;
    rHipAng = Math.PI / 2 - 0.45 * dirSign;
    rKneeAng = 0.98 * dirSign;
  } else if (act === 'kneel') {
    pelvisY = 92;
    torsoTilt = 0.08 * dirSign;
    rUpperAng = 1.2;
    rForeAng = -0.7;
    lUpperAng = 1.95;
    lForeAng = 0.25;
    lHipAng = Math.PI / 2 - 0.48 * dirSign;
    lKneeAng = 1.05 * dirSign;
    rHipAng = Math.PI / 2 + 0.28 * dirSign;
    rKneeAng = 1.25 * dirSign;
  } else if (act === 'liedown') {
    bodyAngle = -Math.PI * 0.46;
    pelvisY = 118;
    rUpperAng = 0.18;
    rForeAng = -0.35;
    lUpperAng = 1.4;
    lForeAng = -0.2;
  } else if (act === 'point') {
    torsoTilt = 0.08 * dirSign;
    rUpperAng = dirSign > 0 ? -0.18 * snap : Math.PI + 0.18 * snap;
    rForeAng = 0.04;
    lUpperAng = 1.95;
    lForeAng = -0.2;
  } else if (act === 'wave') {
    const wv = Math.sin(tNum * 12) * 0.48;
    // Extend arm outward past the head silhouette so the wave is clearly visible
    if (dirSign >= 0) {
      rUpperAng = -Math.PI * 0.72;
      rForeAng = -0.55 + wv;
      lUpperAng = 1.72;
      lForeAng = -0.2;
    } else {
      lUpperAng = -Math.PI * 0.28;
      lForeAng = 0.55 + wv;
      rUpperAng = 1.42;
      rForeAng = 0.2;
    }
    defaultMouth = 'happy';
  } else if (act === 'shrug') {
    torsoTilt = 0;
    headTilt = 0.08;
    rUpperAng = 2.35;
    rForeAng = -1.35;
    lUpperAng = 0.78;
    lForeAng = 1.35;
    defaultBrow = 'raised';
  } else if (act === 'facepalm') {
    torsoTilt = 0.12 * dirSign;
    headTilt = 0.18 * dirSign;
    rUpperAng = -0.88;
    rForeAng = -1.65;
    lUpperAng = 1.9;
    lForeAng = -0.2;
    defaultEye = 'wince';
  } else if (act === 'think') {
    headTilt = -0.1 * dirSign;
    rUpperAng = 0.72;
    rForeAng = -1.95;
    lUpperAng = 1.72;
    lForeAng = 1.05;
    defaultBrow = 'raised';
  } else if (act === 'crossarms') {
    rUpperAng = 1.08;
    rForeAng = 1.32;
    lUpperAng = 2.06;
    lForeAng = -1.32;
    defaultBrow = 'smug';
  } else if (act === 'clap') {
    const clapOpen = Math.abs(Math.sin(tNum * 14)) * 0.32;
    rUpperAng = 0.95 + clapOpen;
    rForeAng = -1.15;
    lUpperAng = 2.19 - clapOpen;
    lForeAng = 1.15;
    defaultMouth = 'laugh';
  } else if (act === 'laugh') {
    const laughPulse = Math.abs(Math.sin(tNum * 14));
    hopOffset = -laughPulse * 12;
    headTilt = -0.14;
    rUpperAng = 1.15 - laughPulse * 0.35;
    rForeAng = -0.55;
    lUpperAng = 1.98 + laughPulse * 0.35;
    lForeAng = 0.55;
    defaultMouth = 'laugh';
    defaultBrow = 'laugh';
  } else if (act === 'shock') {
    hopOffset = -8 * (1 - snap);
    rUpperAng = -0.65;
    rForeAng = -1.15;
    lUpperAng = -2.45;
    lForeAng = 1.15;
    defaultEye = 'shock';
    defaultBrow = 'raised';
    defaultMouth = 'open_o';
  } else if (act === 'cry') {
    const sob = Math.sin(tNum * 10) * 0.08;
    torsoTilt = 0.14 * dirSign;
    headTilt = 0.22 * dirSign + sob;
    rUpperAng = 0.25;
    rForeAng = -1.95;
    lUpperAng = Math.PI - 0.25;
    lForeAng = 1.95;
    defaultEye = 'cry';
    defaultTears = true;
    defaultMouth = 'scream';
  } else if (act === 'hold') {
    rUpperAng = dirSign > 0 ? 0.55 : Math.PI - 0.55;
    rForeAng = dirSign > 0 ? -0.65 : 0.65;
  } else if (act === 'reach') {
    torsoTilt = 0.18 * dirSign;
    rUpperAng = dirSign > 0 ? -0.14 : Math.PI + 0.14;
    rForeAng = 0.02;
    lUpperAng = 1.9;
    lForeAng = -0.25;
  } else if (act === 'pickup') {
    pelvisY = 82;
    torsoTilt = 0.42 * dirSign;
    headTilt = 0.15 * dirSign;
    rUpperAng = dirSign > 0 ? 1.12 : 2.02;
    rForeAng = 0.1;
    lUpperAng = 1.85;
    lForeAng = -0.35;
    lHipAng = Math.PI / 2 - 0.35;
    lKneeAng = 0.72;
    rHipAng = Math.PI / 2 + 0.22;
    rKneeAng = 0.65;
  } else if (act === 'aim') {
    torsoTilt = 0.06 * dirSign;
    rUpperAng = dirSign > 0 ? -0.05 : Math.PI + 0.05;
    rForeAng = 0.0;
    lUpperAng = dirSign > 0 ? 0.22 : Math.PI - 0.22;
    lForeAng = dirSign > 0 ? -0.32 : 0.32;
    defaultEye = 'aim';
    defaultBrow = 'furrowed';
  } else if (act === 'shoot') {
    const kick = rec > 0.05 ? rec : Math.max(0, Math.sin(tNum * 18)) * 0.65;
    torsoTilt = -0.08 * kick * dirSign;
    rUpperAng = dirSign > 0 ? -0.08 - kick * 0.34 : Math.PI + 0.08 + kick * 0.34;
    rForeAng = -kick * 0.14;
    lUpperAng = dirSign > 0 ? 0.22 : Math.PI - 0.22;
    lForeAng = dirSign > 0 ? -0.32 : 0.32;
    defaultEye = 'aim';
    defaultBrow = 'furrowed';
  } else if (act === 'slash') {
    const sw = Math.sin(tNum * 10);
    torsoTilt = (0.14 + sw * 0.1) * dirSign;
    rUpperAng = dirSign > 0 ? -0.95 + sw * 1.15 : Math.PI + 0.95 - sw * 1.15;
    rForeAng = dirSign > 0 ? 0.2 + sw * 0.35 : -0.2 - sw * 0.35;
    lUpperAng = 2.05;
    lForeAng = -0.35;
  } else if (act === 'throw') {
    const ph = (tNum * 2.2) % 1;
    const rel = ph < 0.35 ? -0.85 : smoothstep(0.35, 0.65, ph) * 1.25 - 0.85;
    torsoTilt = rel * 0.22 * dirSign;
    rUpperAng = dirSign > 0 ? -1.45 + rel * 1.35 : Math.PI + 1.45 - rel * 1.35;
    rForeAng = ph < 0.35 ? -0.85 : 0.15;
    lUpperAng = 1.95;
    lForeAng = -0.25;
  } else {
    const breathe = Math.sin(tNum * 2.4) * 1.4;
    pelvisY = 62 + breathe * 0.4;
  }

  const legSpread = isSide ? 10 : isThreeQ ? 17 : 22;
  const solveLeg = (hx, hy, hAng, kAng) => {
    let kx;
    let ky;
    let ax;
    let ay;
    if (seatedMode) {
      kx = hx + 24 * dirSign;
      ky = hy + 20;
      ax = kx - 12 * dirSign;
      ay = ky + 34;
    } else {
      kx = hx + Math.cos(hAng) * 37;
      ky = hy + Math.sin(hAng) * 37;
      ax = kx + Math.cos(hAng + kAng) * 36;
      ay = ky + Math.sin(hAng + kAng) * 36;
    }
    return { hip: { x: hx, y: hy }, knee: { x: kx, y: ky }, ankle: { x: ax, y: ay } };
  };
  const lLeg = solveLeg(-legSpread, pelvisY + 3, lHipAng, lKneeAng);
  const rLeg = solveLeg(legSpread, pelvisY + 3, rHipAng, rKneeAng);

  const torsoCenterY = pelvisY - 46;
  const rShX = -45 * torsoCompressX;
  const rShY = torsoCenterY - 28;
  const lShX = 45 * torsoCompressX;
  const lShY = torsoCenterY - 28;

  const solveArm = (sx, sy, uAng, fAng) => {
    const ex = sx + Math.cos(uAng - rec * 0.35) * 26;
    const ey = sy + Math.sin(uAng - rec * 0.35) * 26;
    const wx = ex + Math.cos(uAng + fAng - rec * 0.35) * 24;
    const wy = ey + Math.sin(uAng + fAng - rec * 0.35) * 24;
    return { shoulder: { x: sx, y: sy }, elbow: { x: ex, y: ey }, wrist: { x: wx, y: wy } };
  };
  const rArm = solveArm(rShX, rShY, rUpperAng, rForeAng);
  const lArm = solveArm(lShX, lShY, lUpperAng, lForeAng);

  const headLocal = { x: pelvisX + Math.sin(torsoTilt) * 20, y: pelvisY - 144 };
  const torsoLocal = { x: pelvisX, y: torsoCenterY + 2 };
  const hipSideOffset = isSide ? 0 : isThreeQ ? -24 * dirSign : -38;
  const hipLocal = { x: pelvisX + hipSideOffset * torsoCompressX, y: pelvisY + 4 };
  const neckLocal = { x: pelvisX, y: torsoCenterY - 38 };

  return {
    action: act,
    viewAngle: normAngle,
    facing: dirSign,
    torsoCompressX,
    pelvisY,
    torsoTilt,
    headTilt,
    hopOffset,
    bodyAngle,
    seated: seatedMode,
    snap,
    angles: { rUpperAng, rForeAng, lUpperAng, lForeAng, lHipAng, lKneeAng, rHipAng, rKneeAng },
    facialOverrides: {
      eyeStyle: defaultEye,
      browStyle: defaultBrow,
      mouthStyle: defaultMouth,
      tears: defaultTears,
    },
    bones: {
      pelvis: { x: pelvisX, y: pelvisY },
      spineTop: { x: pelvisX, y: torsoCenterY - 32 },
      neck: neckLocal,
      head: headLocal,
      lShoulder: lArm.shoulder,
      lElbow: lArm.elbow,
      lWrist: lArm.wrist,
      rShoulder: rArm.shoulder,
      rElbow: rArm.elbow,
      rWrist: rArm.wrist,
      lHip: lLeg.hip,
      lKnee: lLeg.knee,
      lAnkle: lLeg.ankle,
      rHip: rLeg.hip,
      rKnee: rLeg.knee,
      rAnkle: rLeg.ankle,
    },
    localSockets: {
      groundWorld: { x: 0, y: 140 },
      hipWorld: hipLocal,
      torsoWorld: torsoLocal,
      headWorld: headLocal,
      primaryGrip: rArm.wrist,
      supportGrip: lArm.wrist,
    },
  };
}

/**
 * Multi-Angle Modular Bean-Character Puppet ("Face Kit" + 1 Head Unit Proportions).
 * Proportions scale from 1 Head Unit (`H = 108` local px):
 *  - Limb strokes = 0.06 * H (`~6.5px`)
 *  - Hands = solid balls of ink (zero fingers)
 *  - Face Kit = curved bottom crescent chin shadow, two solid black oval eyes
 *    (white sclera ONLY on extreme shock/scream), short clean eyebrows, expressive mouth, zero nose
 *  - Angles (`viewAngle`): 'front' | 'three_quarter' | 'side' | 'back'
 *  - Modular Wardrobe: { role, outfit, hat, hair, beard, equipment, viewAngle }
 */
export function computeDeterministicBlink(actorKey = 'actor', t = 0) {
  const key = String(actorKey || 'actor');
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hash = h >>> 0;
  const interval = 0.5 + (hash % 181) / 100; // 0.50s .. 2.30s
  const phaseOffset = ((hash >>> 8) % 100) / 100 * interval;
  const cyclePos = ((Math.max(0, Number(t) || 0) + phaseOffset) % interval);
  return {
    interval: Number(interval.toFixed(2)),
    isBlinking: cyclePos < 0.13,
  };
}

export function drawBeanPuppet(ctx, cfg = {}) {
  const {
    x = 0,
    y = 0,
    groundY = null,
    anchorGround = true,
    s = 1,
    role = 'sheriff',
    outfit = '',
    hat = '',
    hair = '',
    hairColor = '#292524',
    beard = '',
    eyeColor = '#1c1917',
    equipment = null,
    action = undefined,
    catalog = null,
    customHeadAssetId = '',
    customTorsoAssetId = '',
    customHipAssetId = '',
    customHandAssetId = '',
    customHeadAsset = null,
    customTorsoAsset = null,
    customHipAsset = null,
    customHandAsset = null,
    viewAngle = 'front',
    headBounce = 0,
    t = 0,
    facing = 1,
    eyeStyle = 'normal',
    browStyle = 'neutral',
    mouthStyle = 'flat',
    lookX = 0,
    lookY = 0,
    headTilt = 0,
    rUpperAng = undefined,
    rForeAng = undefined,
    lUpperAng = undefined,
    lForeAng = undefined,
    gun = false,
    gunAngle = 0,
    gunFlipX = false,
    gunCock = 0,
    muzzleFlash = 0,
    gunRecoil = 0,
    gunSpin = 0,
    hatLift = 0,
    tears = false,
    sweat = false,
    hopY = 0,
    bandagedFoot = false,
    walkT = -1,
    goldSparkle = false,
    seated = false,
    rHandProp = null,
    lHandProp = null,
    customBodyColor = null,
    isTalking = false,
    squashX = 1,
    squashY = 1,
    hatTilt = 0,
    jawOpen = null,
    characterMode = 'bean_puppet',
  } = cfg;

  const effCharMode = String(characterMode || 'bean_puppet');
  const isBlockyMode = effCharMode === 'blocky_3d';
  const isClayMode = effCharMode === 'clay_3d';
  const isNoirMannequin = effCharMode === 'mannequin_minimal';
  const isCgpStickman = effCharMode === 'cgp_stickman';
  const isShadowPuppet = effCharMode === 'shadow_puppet';
  const isRubberHose = effCharMode === 'rubber_hose';

  const scaleVal = Math.max(0.15, Number(s) || 1);
  // Boots end around local y = +140 in puppet space; align feet directly onto groundY when anchored
  const baseY = anchorGround ? (Number.isFinite(groundY) ? groundY : y) - 140 * scaleVal : y;
  const dirSign = facing < 0 ? -1 : 1;

  // Head-unit metrics (1 Head Unit H = 108 local px)
  const H = 108;
  const limbStroke = Number((0.06 * H).toFixed(2)); // ~6% of head width
  const inkHandR = Number((0.085 * H).toFixed(2)); // solid ball of ink
  const normAngle =
    viewAngle === 'three_quarter' || viewAngle === 'side' || viewAngle === 'back'
      ? viewAngle
      : 'front';
  const isBackView = normAngle === 'back';
  const isSideView = normAngle === 'side';
  const isThreeQuarter = normAngle === 'three_quarter';
  const faceShiftX = isBackView
    ? 0
    : isSideView
    ? 28 * dirSign
    : isThreeQuarter
    ? 14 * dirSign
    : 0;
  const torsoCompressX = isSideView ? 0.72 : isThreeQuarter ? 0.88 : 1.0;

  // Solve unified 2-bone skeleton across all 29 actions & gestures (preserving manual overrides when provided)
  const inferredAct =
    action ||
    (walkT >= 0
      ? 'walk'
      : seated
      ? 'sit'
      : gun && (muzzleFlash > 0.1 || gunRecoil > 0.15)
      ? 'shoot'
      : gun && gunCock
      ? 'aim'
      : 'idle');
  const skel = evaluatePuppetSkeleton(inferredAct, t, normAngle, gunRecoil, {
    facing: dirSign,
    walkT,
    seated,
  });
  const effRUpperAng = rUpperAng !== undefined ? rUpperAng : skel.angles.rUpperAng;
  const effRForeAng = rForeAng !== undefined ? rForeAng : skel.angles.rForeAng;
  const effLUpperAng = lUpperAng !== undefined ? lUpperAng : skel.angles.lUpperAng;
  const effLForeAng = lForeAng !== undefined ? lForeAng : skel.angles.lForeAng;
  const effSeated = seated || skel.seated;
  const effEyeStyle =
    eyeStyle !== 'normal' ? eyeStyle : skel.facialOverrides.eyeStyle || eyeStyle;
  const effBrowStyle =
    browStyle !== 'neutral' ? browStyle : skel.facialOverrides.browStyle || browStyle;
  const resolvedBaseMouth =
    mouthStyle !== 'flat' ? mouthStyle : skel.facialOverrides.mouthStyle || mouthStyle;
  const effMouth = isTalking && resolvedBaseMouth === 'flat' ? 'talk' : resolvedBaseMouth;
  const effTears = Boolean(tears || skel.facialOverrides.tears);
  const totalHopY = hopY + skel.hopOffset;
  const pelvisOffsetY = skel.pelvisY - 62;
  const totalHeadTilt = headTilt + skel.headTilt;

  const findAsset = (idStr, directObj) => {
    if (directObj && directObj.drawCode) return directObj;
    if (!idStr || !Array.isArray(catalog)) return null;
    return catalog.find((a) => a && a.id === idStr) || null;
  };
  const torsoEquipAsset = findAsset(customTorsoAssetId, customTorsoAsset);
  const hipEquipAsset = findAsset(customHipAssetId, customHipAsset);
  const headEquipAsset = findAsset(customHeadAssetId, customHeadAsset);
  const handEquipAsset = findAsset(customHandAssetId, customHandAsset);

  ctx.save();
  ctx.translate(x, baseY + totalHopY * scaleVal);
  ctx.scale(scaleVal, scaleVal);
  if (Math.abs(skel.bodyAngle) > 0.01) {
    ctx.translate(0, 128);
    ctx.rotate(skel.bodyAngle);
    ctx.translate(0, -128);
  }
  const sx = Math.max(0.75, Math.min(1.28, Number(squashX) || 1));
  const sy = Math.max(0.75, Math.min(1.28, Number(squashY) || 1));
  if (Math.abs(sx - 1) > 0.005 || Math.abs(sy - 1) > 0.005) {
    ctx.translate(0, 140);
    ctx.scale(sx, sy);
    ctx.translate(0, -140);
  }
  const INK = isShadowPuppet ? '#0f0a06' : isClayMode ? '#9a3412' : '#241726';

  if (!effSeated) {
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath();
    ctx.ellipse(0, 142 - totalHopY, 46 * torsoCompressX, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const drawLeg = (hx, hy, walkPhase, legAngles, isBandaged) => {
    let kx;
    let ky;
    let ax;
    let ay;
    if (effSeated) {
      kx = hx + 24 * dirSign;
      ky = hy + 20;
      ax = kx - 12 * dirSign;
      ay = ky + 34;
    } else if (action && action !== 'idle' && action !== 'walk') {
      kx = hx + Math.cos(legAngles.hAng) * 37;
      ky = hy + Math.sin(legAngles.hAng) * 37;
      ax = kx + Math.cos(legAngles.hAng + legAngles.kAng) * 36;
      ay = ky + Math.sin(legAngles.hAng + legAngles.kAng) * 36;
    } else {
      const swing = (walkT >= 0 || skel.action === 'walk') ? Math.sin((walkT >= 0 ? walkT : t) * 9 + walkPhase) * 0.42 : 0;
      const kneeBend = (walkT >= 0 || skel.action === 'walk') ? Math.max(0.08, Math.sin((walkT >= 0 ? walkT : t) * 9 + walkPhase - 0.8) * 0.5) : 0.08;
      kx = hx + Math.cos(Math.PI / 2 + swing) * 37;
      ky = hy + Math.sin(Math.PI / 2 + swing) * 37;
      ax = kx + Math.cos(Math.PI / 2 + swing + kneeBend) * 36;
      ay = ky + Math.sin(Math.PI / 2 + swing + kneeBend) * 36;
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = limbStroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(kx, ky);
    ctx.lineTo(ax, ay);
    ctx.stroke();

    ctx.fillStyle = isBandaged ? '#f5f5f4' : role === 'jack' || role === 'outlaw' ? '#18181b' : '#451a03';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(ax - (dirSign < 0 ? 20 : 12), ay - 8, 32, 17, 6);
    ctx.fill();
    ctx.stroke();
    if (role === 'jack' || role === 'outlaw') {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(ax - 14 * dirSign, ay, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  const legSpread = isSideView ? 10 : isThreeQuarter ? 17 : 22;
  drawLeg(-legSpread, 65 + pelvisOffsetY, 0, { hAng: skel.angles.lHipAng, kAng: skel.angles.lKneeAng }, false);
  drawLeg(legSpread, 65 + pelvisOffsetY, Math.PI, { hAng: skel.angles.rHipAng, kAng: skel.angles.rKneeAng }, bandagedFoot);

  const effOutfit = String(outfit || '').toLowerCase() || (
    role === 'mayor' ? 'tuxedo'
    : role === 'engineer' ? 'engineer_vest'
    : role === 'driver' ? 'worker_overalls'
    : role === 'judge' ? 'suit_tie'
    : role === 'pilot' ? 'captain_coat'
    : role === 'chef' ? 'apron'
    : 'default'
  );
  const effHat = String(hat || '').toLowerCase() || (
    role === 'engineer' ? 'hard_hat'
    : role === 'driver' ? 'cap'
    : role === 'mayor' ? 'top_hat'
    : role === 'king' ? 'crown'
    : ''
  );
  const effHair = String(hair || '').toLowerCase();
  const effBeard = String(beard || '').toLowerCase();

  let bodyCol = customBodyColor || '#d6c7b2';
  const vestCol = '#78350f';
  if (!customBodyColor) {
    if (effOutfit === 'tuxedo') bodyCol = '#0f172a';
    else if (effOutfit === 'dress') bodyCol = '#be185d';
    else if (effOutfit === 'cowboy_vest') bodyCol = '#e7d8c5';
    else if (effOutfit === 'sheriff_coat') bodyCol = '#78350f';
    else if (effOutfit === 'outlaw_duster') bodyCol = '#18181b';
    else if (effOutfit === 'explorer_jacket') bodyCol = '#166534';
    else if (effOutfit === 'knight_armor') bodyCol = '#94a3b8';
    else if (effOutfit === 'royal_robe') bodyCol = '#7e22ce';
    else if (effOutfit === 'engineer_vest') bodyCol = '#ea580c';
    else if (effOutfit === 'lab_coat') bodyCol = '#f8fafc';
    else if (effOutfit === 'suit_tie') bodyCol = '#334155';
    else if (effOutfit === 'worker_overalls') bodyCol = '#1d4ed8';
    else if (effOutfit === 'captain_coat') bodyCol = '#1e3a8a';
    else if (effOutfit === 'apron') bodyCol = '#e2e8f0';
    else if (role === 'jack' || role === 'outlaw') bodyCol = '#18181b';
    else if (role === 'barber') bodyCol = '#f5f5f4';
    else if (role === 'woman' || role === 'civilian') bodyCol = '#581c87';
    else if (role === 'undertaker') bodyCol = '#1c1917';
    else if (role === 'scientist' || role === 'inventor') bodyCol = '#f8fafc';
    else if (role === 'artisan' || role === 'caveman' || role === 'mesopotamian') bodyCol = '#c26d38';
    else if (role === 'king') bodyCol = '#7e22ce';
    else if (role === 'knight') bodyCol = '#94a3b8';
    else if (role === 'astronaut') bodyCol = '#e2e8f0';
    else if (role === 'ranger' || role === 'hero' || role === 'explorer') bodyCol = '#166534';
  }

  ctx.save();
  ctx.translate(0, pelvisOffsetY);
  if (Math.abs(skel.torsoTilt) > 0.005) {
    ctx.translate(0, 62);
    ctx.rotate(skel.torsoTilt);
    ctx.translate(0, -62);
  }
  ctx.scale(torsoCompressX, 1);
  ctx.fillStyle = isShadowPuppet ? '#1c1008' : isNoirMannequin ? '#1e293b' : isCgpStickman ? '#0f172a' : bodyCol;
  ctx.strokeStyle = INK;
  ctx.lineWidth = isClayMode ? 2.5 : 5;
  ctx.beginPath();
  if (isCgpStickman) {
    ctx.roundRect(-9, -35, 18, 108, 9);
  } else if (isBlockyMode) {
    ctx.roundRect(-52, -36, 104, 108, 8);
  } else if (effOutfit === 'dress') {
    ctx.moveTo(-38, -34);
    ctx.quadraticCurveTo(-56, 36, -64, 96);
    ctx.lineTo(64, 96);
    ctx.quadraticCurveTo(56, 36, 38, -34);
    ctx.closePath();
  } else {
    ctx.roundRect(-48, -35, 96, 108, isRubberHose ? 46 : 42);
  }
  ctx.fill();
  // Subtle Ricks-style volumetric rim/side shading inside capsule torso
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(-48, -35, 32, 134);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
  ctx.fillRect(18, -35, 32, 134);
  ctx.restore();
  ctx.stroke();

  // Modular wardrobe torso layer (works across front / 3/4 / side / back!)
  const torsoShift = isBackView ? 0 : isSideView ? 16 * dirSign : isThreeQuarter ? 10 * dirSign : 0;
  if (effOutfit === 'dress') {
    ctx.fillStyle = '#9d174d';
    ctx.fillRect(-44, 10, 88, 12);
    ctx.strokeRect(-44, 10, 88, 12);
    if (!isBackView) {
      ctx.fillStyle = '#fdf2f8';
      ctx.beginPath();
      ctx.ellipse(torsoShift, -24, 22, 10, 0, 0, Math.PI);
      ctx.fill();
      ctx.stroke();
    }
  } else if (effOutfit === 'cowboy_vest' || effOutfit === 'sheriff_coat' || effOutfit === 'outlaw_duster') {
    ctx.fillStyle = effOutfit === 'cowboy_vest' ? '#78350f' : effOutfit === 'sheriff_coat' ? '#451a03' : '#27272a';
    ctx.beginPath();
    ctx.roundRect(-48, -35, 96, 98, 38);
    ctx.fill();
    ctx.stroke();
    if (!isBackView) {
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.moveTo(torsoShift - 18, -35);
      ctx.lineTo(torsoShift + 18, -35);
      ctx.lineTo(torsoShift, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#29180d';
    ctx.fillRect(-48, 38, 96, 12);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(torsoShift - 8, 36, 16, 16);
  } else if (effOutfit === 'knight_armor') {
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-48, 12, 96, 12);
    if (!isBackView) {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(torsoShift, -32);
      ctx.lineTo(torsoShift, 48);
      ctx.stroke();
    }
  } else if (effOutfit === 'royal_robe') {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(-48, 34, 96, 14);
    ctx.strokeRect(-48, 34, 96, 14);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-20, -35, 40, 14);
  } else if (effOutfit === 'tuxedo') {
    if (!isBackView) {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(torsoShift - 18, -35);
      ctx.lineTo(torsoShift + 18, -35);
      ctx.lineTo(torsoShift, 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(torsoShift - 11, -24);
      ctx.lineTo(torsoShift + 11, -15);
      ctx.lineTo(torsoShift + 11, -24);
      ctx.lineTo(torsoShift - 11, -15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(torsoShift - 3, 22, 6, 6);
    } else {
      // Back tuxedo split tail seam
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 72);
      ctx.stroke();
    }
  } else if (effOutfit === 'engineer_vest') {
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-46, 2, 92, 11);
    ctx.fillRect(-46, 30, 92, 11);
    if (!isBackView) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(torsoShift - 5, -34, 10, 106);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(torsoShift + 12, -16, 18, 18);
      ctx.strokeRect(torsoShift + 12, -16, 18, 18);
    }
  } else if (effOutfit === 'lab_coat') {
    ctx.fillStyle = '#0284c7';
    if (!isBackView) {
      ctx.fillRect(torsoShift - 6, -34, 12, 66);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(torsoShift, -28);
      ctx.lineTo(torsoShift, 70);
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(torsoShift + 12, 8, 22, 22);
      ctx.strokeRect(torsoShift + 12, 8, 22, 22);
    } else {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-32, 10, 64, 9);
    }
  } else if (effOutfit === 'suit_tie') {
    if (!isBackView) {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(torsoShift - 16, -35);
      ctx.lineTo(torsoShift + 16, -35);
      ctx.lineTo(torsoShift, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(torsoShift - 6, -30);
      ctx.lineTo(torsoShift + 6, -30);
      ctx.lineTo(torsoShift + 4, 24);
      ctx.lineTo(torsoShift, 34);
      ctx.lineTo(torsoShift - 4, 24);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(0, 72);
      ctx.stroke();
    }
  } else if (effOutfit === 'worker_overalls') {
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(-30, -34, 14, 48);
    ctx.fillRect(16, -34, 14, 48);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(-23, 8, 4.5, 0, Math.PI * 2);
    ctx.arc(23, 8, 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (!isBackView) {
      ctx.fillStyle = '#1e40af';
      ctx.fillRect(torsoShift - 22, 16, 44, 28);
      ctx.strokeRect(torsoShift - 22, 16, 44, 28);
    }
  } else if (effOutfit === 'captain_coat' || effOutfit === 'pirate_coat') {
    const isPirate = effOutfit === 'pirate_coat';
    ctx.fillStyle = isPirate ? '#7f1d1d' : '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-48, -35, 96, 102, 36);
    ctx.fill();
    ctx.stroke();
    // Gold epaulets & sash
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-46, -36, 18, 9);
    ctx.fillRect(28, -36, 18, 9);
    ctx.fillStyle = isPirate ? '#b45309' : '#facc15';
    ctx.fillRect(-46, 36, 92, 11);
    ctx.strokeRect(-46, 36, 92, 11);
    if (!isBackView) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(torsoShift - 12, -34, 24, 32);
      ctx.strokeRect(torsoShift - 12, -34, 24, 32);
      ctx.fillStyle = isPirate ? '#facc15' : '#1e293b';
      ctx.fillRect(torsoShift - 5, 35, 10, 13);
    }
  } else if (effOutfit === 'apron') {
    if (!isBackView) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(torsoShift - 30, -14, 60, 82);
      ctx.strokeRect(torsoShift - 30, -14, 60, 82);
    } else {
      // Apron tie bow at back
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.fillRect(-26, 22, 52, 8);
      ctx.strokeRect(-26, 22, 52, 8);
    }
  } else if (role === 'sheriff' || role === 'ranger' || role === 'hero' || role === 'explorer') {
    ctx.fillStyle = role === 'sheriff' ? vestCol : '#14532d';
    ctx.beginPath();
    ctx.roundRect(-48, -35, 96, 95, 38);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e7d8c5';
    ctx.beginPath();
    ctx.moveTo(-22, -35);
    ctx.lineTo(22, -35);
    ctx.lineTo(0, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (role === 'sheriff') {
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const r = i % 2 === 0 ? 14 : 6;
        const a = (i * Math.PI) / 6;
        ctx[i === 0 ? 'moveTo' : 'lineTo'](22 + Math.cos(a) * r, -6 + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (role === 'artisan' || role === 'caveman' || role === 'mesopotamian') {
    // Draped diagonal leather workshop sash & fur/linen belt
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-42, -24);
    ctx.lineTo(-14, -34);
    ctx.lineTo(44, 34);
    ctx.lineTo(18, 48);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-48, 36, 96, 12);
    ctx.strokeRect(-48, 36, 96, 12);
  } else if (role === 'king') {
    ctx.fillStyle = '#eab308';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.fillRect(-48, 34, 96, 14);
    ctx.strokeRect(-48, 34, 96, 14);
  } else if (role === 'barber') {
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#dc2626';
    for (let sx = -40; sx <= 40; sx += 18) ctx.fillRect(sx, -35, 8, 110);
    ctx.restore();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(-48, -35, 96, 108, 42);
    ctx.stroke();
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.moveTo(-14, -26);
    ctx.lineTo(14, -14);
    ctx.lineTo(14, -26);
    ctx.lineTo(-14, -14);
    ctx.closePath();
    ctx.fill();
  } else if (role === 'jack' || role === 'outlaw') {
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-26, -34);
    ctx.lineTo(26, -34);
    ctx.lineTo(0, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    [
      [-6, -24],
      [8, -22],
      [0, -10],
    ].forEach(([dx, dy]) => {
      ctx.beginPath();
      ctx.arc(dx, dy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (role === 'undertaker') {
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.fillRect(-16, -34, 8, 48);
    ctx.strokeRect(-16, -34, 8, 48);
    ctx.fillRect(8, -34, 8, 48);
    ctx.strokeRect(8, -34, 8, 48);
  } else if (role === 'scientist' || role === 'inventor') {
    // High-contrast Coat / Slate Workshop Vest + Pocket Pen + Collar Tie + Forehead Goggles
    ctx.fillStyle = role === 'inventor' ? '#334155' : '#e2e8f0';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-48, -35, 96, 102, 40);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-22, -35);
    ctx.lineTo(22, -35);
    ctx.lineTo(0, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.moveTo(-7, -34);
    ctx.lineTo(7, -34);
    ctx.lineTo(5, 36);
    ctx.lineTo(-5, 36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-48, 38, 96, 12);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-10, 36, 20, 16);
  } else if (role === 'civilian' || role === 'woman') {
    // Draped scarf collar + apron trim so civilians never render bare
    ctx.fillStyle = '#9333ea';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-34, -34, 68, 22, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-32, 16, 64, 52);
    ctx.strokeRect(-32, 16, 64, 52);
  }

  if (role === 'sheriff' || role === 'jack' || role === 'outlaw' || role === 'ranger') {
    ctx.fillStyle = '#29180d';
    ctx.fillRect(-48, 38, 96, 14);
    ctx.fillStyle = '#d4d4d8';
    ctx.fillRect(-10, 36, 20, 18);
    for (let bx = -42; bx <= 34; bx += 11) {
      if (Math.abs(bx) < 12) continue;
      ctx.fillStyle = '#facc15';
      ctx.fillRect(bx, 40, 5, 10);
    }
    ctx.fillStyle = '#7c2d12';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.fillRect(-46, 52, 18, 38);
    ctx.strokeRect(-46, 52, 18, 38);
  }
  ctx.restore();

  let primaryGripPt = { x: x + 28 * dirSign * scaleVal, y: baseY - 2 * scaleVal };
  let supportGripPt = { x: x - 28 * dirSign * scaleVal, y: baseY - 2 * scaleVal };

  const effEquipRight =
    typeof equipment === 'string' && equipment
      ? equipment
      : equipment && typeof equipment === 'object' && equipment.name
      ? equipment.name
      : rHandProp;

  const drawHeldProp = (wx, wy, propRaw, isPrimarySide) => {
    const p = String(propRaw || '').trim().toLowerCase();
    if (!p) return;
    const mirror = dirSign < 0 || Boolean(gunFlipX);
    ctx.save();
    ctx.translate(wx, wy);
    if (mirror) ctx.scale(-1, 1);

    if (p === 'chalk') {
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.fillRect(-4, -14, 8, 18);
      ctx.strokeRect(-4, -14, 8, 18);
    } else if (p === 'bullet_sheriff') {
      ctx.save();
      ctx.translate(0, -6);
      ctx.rotate(-0.35);
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.fillRect(-16, -8, 28, 16);
      ctx.strokeRect(-16, -8, 28, 16);
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(12, 0, 8, -Math.PI / 2, Math.PI / 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (p === 'clipboard') {
      ctx.fillStyle = '#92400e';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.fillRect(-14, -18, 28, 36);
      ctx.strokeRect(-14, -18, 28, 36);
      ctx.fillStyle = '#fff';
      ctx.fillRect(-10, -12, 20, 24);
    } else if (p === 'wheel') {
      ctx.save();
      ctx.translate(0, -8);
      ctx.rotate(t * 2.2);
      ctx.fillStyle = '#b45309';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#78350f';
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.lineTo(22, 0);
      ctx.moveTo(0, -22);
      ctx.lineTo(0, 22);
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (p === 'mallet' || p === 'gavel') {
      ctx.save();
      ctx.rotate(-0.45);
      ctx.strokeStyle = INK;
      ctx.fillStyle = '#78350f';
      ctx.lineWidth = 3;
      ctx.fillRect(-3, -24, 6, 26);
      ctx.strokeRect(-3, -24, 6, 26);
      ctx.fillStyle = p === 'gavel' ? '#b45309' : '#a8a29e';
      ctx.fillRect(-13, -34, 26, 13);
      ctx.strokeRect(-13, -34, 26, 13);
      ctx.restore();
    } else if (p === 'scroll' || p === 'blueprint_roll') {
      ctx.fillStyle = p === 'blueprint_roll' ? '#1d4ed8' : '#fef3c7';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.roundRect(-18, -12, 36, 24, 6);
      ctx.fill();
      ctx.stroke();
      if (p === 'blueprint_roll') {
        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-10, -4);
        ctx.lineTo(10, -4);
        ctx.moveTo(-10, 4);
        ctx.lineTo(6, 4);
        ctx.stroke();
      }
    } else if (p === 'wrench' || p === 'crowbar') {
      ctx.save();
      ctx.rotate(-0.35);
      ctx.fillStyle = p === 'crowbar' ? '#dc2626' : '#94a3b8';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-5, -34, 10, 36, 4);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -34, 11, 0.4, Math.PI * 1.6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (p === 'tape_measure') {
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-12, -14, 24, 22, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(10, -4, 24, 5);
      ctx.strokeRect(10, -4, 24, 5);
    } else if (p === 'cutlass' || p === 'sword') {
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(4, -4);
      ctx.quadraticCurveTo(28, -22, 46, -40);
      ctx.quadraticCurveTo(34, -10, 8, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-3, -10, 7, 18);
      ctx.strokeRect(-3, -10, 7, 18);
    } else if (p === 'flintlock' || p === 'pistol' || p === 'gun') {
      drawDetailedRevolver(ctx, 0, 0, 0.52, 0, {
        steel: '#475569',
        flipX: false,
        hammerCock: 0.4,
        muzzleFlash: 0,
      });
    } else if (p === 'mic') {
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.fillRect(-3.5, -20, 7, 22);
      ctx.strokeRect(-3.5, -20, 7, 22);
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(0, -24, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (isPrimarySide && typeof equipment === 'function') {
      equipment(ctx, { t, INK, scale: scaleVal });
    }
    ctx.restore();
  };

  const headCenterLocalY = -82 + pelvisOffsetY + Number(headBounce || 0);
  const torsoCenterLocalY = 10 + pelvisOffsetY;
  const hipLocalX = isSideView ? 0 : isThreeQuarter ? -24 * dirSign : -38;
  const hipCenterLocalY = 64 + pelvisOffsetY;

  const drawArm = (sx, sy, uAng, fAng, hasGun, propType, isPrimarySide) => {
    const shX = sx * torsoCompressX;
    const rec = hasGun ? gunRecoil * 0.35 : 0;
    const ex = shX + Math.cos(uAng - rec) * 26;
    const ey = sy + Math.sin(uAng - rec) * 26;
    const wx = ex + Math.cos(uAng + fAng - rec) * 24;
    const wy = ey + Math.sin(uAng + fAng - rec) * 24;
    const worldPt = {
      x: x + wx * scaleVal,
      y: baseY + (wy + totalHopY) * scaleVal,
    };
    if (isPrimarySide) primaryGripPt = worldPt;
    else supportGripPt = worldPt;

    ctx.strokeStyle = INK;
    ctx.lineWidth = limbStroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(shX, sy);
    ctx.lineTo(ex, ey);
    ctx.lineTo(wx, wy);
    ctx.stroke();

    if (hasGun) {
      drawDetailedRevolver(ctx, wx, wy, 0.56, gunAngle + (gunFlipX ? rec : -rec) + gunSpin, {
        steel: role === 'jack' || role === 'outlaw' ? '#cbd5e1' : '#64748b',
        flipX: gunFlipX,
        hammerCock: gunCock,
        muzzleFlash,
      });
    }
    drawHeldProp(wx, wy, propType, isPrimarySide);

    // Hands drawn as simple solid balls of ink (no fingers)
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(wx, wy, inkHandR, 0, Math.PI * 2);
    ctx.fill();
  };
  drawArm(-45, -14 + pelvisOffsetY, effRUpperAng, effRForeAng, gun, effEquipRight, true);
  drawArm(45, -14 + pelvisOffsetY, effLUpperAng, effLForeAng, false, lHandProp, false);

  const localSocketMap = {
    groundWorld: { x: 0, y: 140 },
    hipWorld: { x: hipLocalX, y: hipCenterLocalY },
    torsoWorld: { x: 0, y: torsoCenterLocalY },
    headWorld: { x: 0, y: headCenterLocalY },
    primaryGrip: {
      x: (primaryGripPt.x - x) / scaleVal,
      y: (primaryGripPt.y - (baseY + totalHopY * scaleVal)) / scaleVal,
    },
    supportGrip: {
      x: (supportGripPt.x - x) / scaleVal,
      y: (supportGripPt.y - (baseY + totalHopY * scaleVal)) / scaleVal,
    },
  };

  if (torsoEquipAsset) {
    renderCustomAssetAtAnchor(ctx, torsoEquipAsset, localSocketMap, {
      scale: 0.9,
      t,
      action: skel.action,
      viewAngle: normAngle,
      recoilPulse: gunRecoil,
      state: { viewAngle: normAngle, action: skel.action, facing: dirSign },
    });
  }
  if (hipEquipAsset) {
    renderCustomAssetAtAnchor(ctx, hipEquipAsset, localSocketMap, {
      scale: 0.85,
      t,
      action: skel.action,
      viewAngle: normAngle,
      recoilPulse: gunRecoil,
      state: { viewAngle: normAngle, action: skel.action, facing: dirSign },
    });
  }
  if (handEquipAsset) {
    renderCustomAssetAtAnchor(ctx, handEquipAsset, { ...localSocketMap, handWorld: localSocketMap.primaryGrip }, {
      scale: 0.72,
      t,
      action: skel.action,
      viewAngle: normAngle,
      recoilPulse: gunRecoil,
      state: { viewAngle: normAngle, action: skel.action, facing: dirSign },
    });
  }

  const bobTilt =
    effMouth === 'laugh'
      ? Math.sin(t * 14) * 0.08
      : effMouth === 'scream'
      ? Math.sin(t * 24) * 0.05
      : 0;
  ctx.save();
  ctx.translate(0, headCenterLocalY);
  ctx.rotate(totalHeadTilt + bobTilt);

  // Face Kit Head Base (1 Head Unit H) + style-adaptive silhouette
  let headFill = isShadowPuppet
    ? '#1c1008'
    : isNoirMannequin
    ? '#334155'
    : isBlockyMode
    ? '#fde047'
    : isClayMode
    ? '#ffedd5'
    : '#fafaf9';
  if (!isShadowPuppet && !isNoirMannequin && !isBlockyMode && typeof ctx.createRadialGradient === 'function') {
    const hGrad = ctx.createRadialGradient(-16, -18, 6, 0, 0, 58);
    hGrad.addColorStop(0, isClayMode ? '#fff7ed' : '#ffffff');
    hGrad.addColorStop(0.68, isClayMode ? '#fed7aa' : '#f8fafc');
    hGrad.addColorStop(1, isClayMode ? '#fb923c' : '#e2e8f0');
    headFill = hGrad;
  }
  ctx.fillStyle = headFill;
  ctx.strokeStyle = INK;
  ctx.lineWidth = isClayMode ? 2.5 : 5;
  const drawHeadShape = (inset = 0) => {
    ctx.beginPath();
    if (isBlockyMode) {
      ctx.roundRect(-52 + inset, -48 + inset, 104 - inset * 2, 96 - inset * 2, 14);
    } else {
      ctx.ellipse(0, 0, 56 - inset, 52 - inset, 0, 0, Math.PI * 2);
    }
  };
  drawHeadShape(0);
  ctx.fill();

  ctx.save();
  drawHeadShape(1);
  ctx.clip();
  ctx.fillStyle = isClayMode ? 'rgba(154, 52, 18, 0.14)' : 'rgba(15, 23, 42, 0.14)';
  ctx.beginPath();
  ctx.ellipse(0, 26, 62, 34, 0, 0, Math.PI);
  ctx.fill();
  if (isClayMode) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.beginPath();
    ctx.ellipse(-22, -22, 14, 7, -0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  drawHeadShape(0);
  ctx.stroke();
  if (isCgpStickman && !isBackView) {
    // Iconic CGP Grey round glasses
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(faceShiftX - 19, -6, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(faceShiftX + 19, -6, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(faceShiftX - 6, -6);
    ctx.lineTo(faceShiftX + 6, -6);
    ctx.stroke();
  }

  if (isBackView || isNoirMannequin || isShadowPuppet) {
    // Back-of-head hair / head cap silhouette (no face/eyes/nose)
    ctx.fillStyle = effHair === 'none' ? '#e7e5e4' : (hairColor || '#292524');
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.ellipse(0, -2, 54, 49, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (effHair === 'ponytail' || effHair === 'long') {
      ctx.beginPath();
      ctx.roundRect(-24, 18, 48, 52, 18);
      ctx.fill();
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 2, 34, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
  } else {
    const blinkInfo = computeDeterministicBlink(cfg.id || `${role}_${outfit}_${hat}`, t);
    const isBlinking =
      effEyeStyle === 'closed' ||
      (blinkInfo.isBlinking && effEyeStyle !== 'shock' && effEyeStyle !== 'cry' && effEyeStyle !== 'aim');
    const extremeWideEyes = effEyeStyle === 'shock' || effMouth === 'scream';
    const irisInk = eyeColor || INK;

    const drawEye = (ex, ey, xScale = 1.0) => {
      const isRight = ex > faceShiftX;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.scale(xScale, 1);
      ctx.fillStyle = irisInk;
      ctx.strokeStyle = INK;
      if (isBlinking) {
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(-9, 0);
        ctx.lineTo(9, 0);
        ctx.stroke();
      } else if (extremeWideEyes) {
        ctx.fillStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 0, 12.5, 13.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = irisInk;
        ctx.beginPath();
        ctx.arc(clampSafe(lookX, -4, 4), clampSafe(lookY, -4, 4), 4.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (effEyeStyle === 'half_lid' || effEyeStyle === 'angry') {
        ctx.fillStyle = irisInk;
        ctx.beginPath();
        ctx.ellipse(clampSafe(lookX, -3, 3), 2 + clampSafe(lookY, -2, 2), 6.2, 6.2, 0, 0, Math.PI);
        ctx.fill();
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(-10, effEyeStyle === 'angry' ? (isRight ? 2 : -3) : 0);
        ctx.lineTo(10, effEyeStyle === 'angry' ? (isRight ? -3 : 2) : 0);
        ctx.stroke();
      } else if (effEyeStyle === 'squint' || effEyeStyle === 'wince') {
        ctx.lineWidth = 4.8;
        ctx.beginPath();
        ctx.moveTo(-9, -5);
        ctx.lineTo(5, 0);
        ctx.lineTo(-9, 5);
        ctx.stroke();
      } else if (effEyeStyle === 'aim' && !isRight) {
        ctx.lineWidth = 4.8;
        ctx.beginPath();
        ctx.moveTo(-9, 0);
        ctx.lineTo(7, 0);
        ctx.stroke();
      } else if (effEyeStyle === 'happy' || effEyeStyle === 'cry') {
        ctx.lineWidth = 4.8;
        ctx.beginPath();
        ctx.arc(0, 4, 9, Math.PI, Math.PI * 2);
        ctx.stroke();
        if (effTears) {
          const tf = (t * 45) % 24;
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.ellipse(isRight ? 14 : -14, 10 + tf * 0.4, 6.5, 10.5, isRight ? -0.4 : 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (effEyeStyle === 'wink' && isRight) {
        ctx.lineWidth = 4.8;
        ctx.beginPath();
        ctx.arc(0, 3, 9, Math.PI, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = irisInk;
        ctx.beginPath();
        ctx.ellipse(
          clampSafe(lookX, -4, 4),
          clampSafe(lookY, -3, 3),
          6.0,
          9.2,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }

      if (role !== 'sheriff') {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        let bLift = 0;
        let bTilt = 0;
        if (effBrowStyle === 'raised') {
          bLift = -7;
          bTilt = isRight ? 0.2 : -0.2;
        } else if (effBrowStyle === 'furrowed') {
          bLift = 2;
          bTilt = isRight ? -0.35 : 0.35;
        } else if (effBrowStyle === 'worried') {
          bLift = -2;
          bTilt = isRight ? 0.32 : -0.32;
        } else if (effBrowStyle === 'smug') {
          bLift = isRight ? -6 : 1;
          bTilt = isRight ? 0.2 : -0.15;
        } else if (effBrowStyle === 'laugh') {
          bLift = -5 - Math.abs(Math.sin(t * 14)) * 5;
        }
        ctx.save();
        ctx.translate(0, -15 + bLift);
        ctx.rotate(bTilt);
        ctx.beginPath();
        ctx.moveTo(-9.5, 0);
        ctx.lineTo(9.5, 0);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    };

    if (isSideView) {
      drawEye(faceShiftX - 4 * dirSign, -6, 0.9);
    } else if (isThreeQuarter) {
      const farEyeX = faceShiftX - (dirSign > 0 ? 15 : 18);
      const nearEyeX = faceShiftX + (dirSign > 0 ? 18 : 15);
      drawEye(farEyeX, -6, 0.86);
      drawEye(nearEyeX, -6, 1.0);
    } else {
      drawEye(-19, -6, 1.0);
      drawEye(19, -6, 1.0);
    }

    if (role === 'sheriff') {
      let sbLift = 0;
      let sbTilt = 0;
      if (browStyle === 'raised') {
        sbLift = -8;
        sbTilt = 0.22;
      } else if (browStyle === 'furrowed') {
        sbLift = 3;
        sbTilt = -0.25;
      } else if (browStyle === 'smug') {
        sbLift = -3;
        sbTilt = 0.12;
      }
      ctx.fillStyle = '#e7e5e4';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      [-23, 23].forEach((bx, idx) => {
        ctx.save();
        ctx.translate(faceShiftX + bx * (isSideView ? 0.4 : 1), -21 + sbLift);
        ctx.rotate(idx === 0 ? -sbTilt : sbTilt);
        ctx.fillRect(-15, -6, 30, 12);
        ctx.strokeRect(-15, -6, 30, 12);
        ctx.restore();
      });
      const mTwitch = effMouth === 'smirk' ? Math.sin(t * 8) * 1.5 : 0;
      ctx.beginPath();
      ctx.ellipse(faceShiftX, 14 + mTwitch, 26, 11, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (role === 'barber' || effBeard === 'mustache') {
      const mBounce = effMouth === 'laugh' ? Math.sin(t * 17) * 3 : 0;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(faceShiftX - 24, 8 + mBounce);
      ctx.quadraticCurveTo(faceShiftX - 10, 16 + mBounce, faceShiftX, 9 + mBounce);
      ctx.quadraticCurveTo(faceShiftX + 10, 16 + mBounce, faceShiftX + 24, 8 + mBounce);
      ctx.stroke();
    }

    if (effBeard === 'stubble') {
      ctx.fillStyle = 'rgba(41, 37, 36, 0.25)';
      ctx.beginPath();
      ctx.arc(faceShiftX, 16, 32, 0.15, Math.PI - 0.15);
      ctx.fill();
    } else if (effBeard === 'sheriff_stash') {
      ctx.fillStyle = '#e7e5e4';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(faceShiftX, 14, 26, 11, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (effBeard === 'goatee') {
      ctx.fillStyle = '#292524';
      ctx.beginPath();
      ctx.arc(faceShiftX, 34, 10, 0, Math.PI);
      ctx.fill();
    } else if (effBeard === 'full') {
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(faceShiftX, 14, 34, 0, Math.PI);
      ctx.fill();
      ctx.stroke();
    }

    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    if (effMouth === 'grin_gold') {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(faceShiftX, 14, 22, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(faceShiftX + 7, 15, 9, 10);
      ctx.strokeRect(faceShiftX + 7, 15, 9, 10);
      if (goldSparkle) {
        const sp = 0.8 + Math.sin(t * 14) * 0.3;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(faceShiftX + 12, 18 - 10 * sp);
        ctx.lineTo(faceShiftX + 12, 18 + 10 * sp);
        ctx.moveTo(faceShiftX + 12 - 10 * sp, 18);
        ctx.lineTo(faceShiftX + 12 + 10 * sp, 18);
        ctx.stroke();
      }
    } else if (effMouth === 'laugh') {
      const jaw = 11 + Math.abs(Math.sin(t * 17)) * 15;
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(faceShiftX, 18, 20, jaw, 0, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillRect(faceShiftX - 12, 18, 24, 5);
    } else if (effMouth === 'scream') {
      const quiver = 18 + Math.sin(t * 25) * 4;
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(faceShiftX, 22, 18, quiver, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (effMouth === 'open_o') {
      const gasp = 11 + Math.sin(t * 9) * 3;
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(faceShiftX, 22, 10, gasp, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (effMouth === 'talk' || effMouth === 'chew') {
      const openH =
        Number.isFinite(Number(jawOpen)) && Number(jawOpen) >= 0
          ? 3.2 + Math.max(0, Math.min(1, Number(jawOpen))) * 11.5
          : 4 + Math.abs(Math.sin(t * 13)) * 9;
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(faceShiftX, 20, 11, openH, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (effMouth === 'kiss') {
      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      ctx.ellipse(faceShiftX, 20, 9, 7 + Math.sin(t * 10) * 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (effMouth === 'grin') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(faceShiftX, 14, 19, 0.05, Math.PI - 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(faceShiftX - 6, 15);
      ctx.lineTo(faceShiftX - 6, 30);
      ctx.moveTo(faceShiftX + 6, 15);
      ctx.lineTo(faceShiftX + 6, 30);
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
    } else if (effMouth === 'smirk') {
      ctx.beginPath();
      ctx.arc(faceShiftX, 16, 13, 0.2, Math.PI - 0.2);
      ctx.stroke();
    } else if (role !== 'sheriff') {
      ctx.beginPath();
      ctx.moveTo(faceShiftX - 12, 20);
      ctx.lineTo(faceShiftX + 12, 20);
      ctx.stroke();
    }
  }

  // Modular Hair Layer (renders in all non-back angles cleanly)
  if (!isBackView && effHair && effHair !== 'none') {
    ctx.fillStyle = hairColor || '#292524';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    if (effHair === 'curly') {
      [-32, -16, 0, 16, 32].forEach((cx) => {
        ctx.beginPath();
        ctx.arc(faceShiftX * 0.25 + cx, -44, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
    } else if (effHair === 'long' || effHair === 'ponytail') {
      ctx.beginPath();
      ctx.arc(faceShiftX * 0.2, -32, 54, Math.PI * 0.95, Math.PI * 2.05);
      ctx.fill();
      ctx.stroke();
      if (effHair === 'long') {
        ctx.fillRect(-52, -28, 16, 62);
        ctx.fillRect(36, -28, 16, 62);
      } else {
        ctx.beginPath();
        ctx.ellipse(-44 * dirSign, -20, 14, 30, 0.35 * dirSign, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (effHair === 'mohawk') {
      ctx.beginPath();
      ctx.roundRect(faceShiftX * 0.2 - 11, -76, 22, 34, 8);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(faceShiftX * 0.2 - 18, -40, 24, Math.PI, Math.PI * 2);
      ctx.arc(faceShiftX * 0.2 + 18, -40, 24, Math.PI, Math.PI * 2);
      ctx.fill();
      if (effHair === 'spiky') {
        [-24, -6, 12, 28].forEach((sxTop) => {
          ctx.beginPath();
          ctx.moveTo(sxTop - 8, -46);
          ctx.lineTo(sxTop, -66);
          ctx.lineTo(sxTop + 8, -46);
          ctx.fill();
          ctx.stroke();
        });
      }
    }
  } else if (!isBackView && role === 'barber') {
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.arc(faceShiftX * 0.2 - 18, -40, 24, Math.PI, Math.PI * 2);
    ctx.arc(faceShiftX * 0.2 + 18, -40, 24, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  // Modular Hat Layer (with angle shift across front / 3/4 / side / back)
  ctx.save();
  ctx.translate(faceShiftX * 0.22, -hatLift);
  if (hatTilt) {
    ctx.translate(0, -34);
    ctx.rotate(hatTilt);
    ctx.translate(0, 34);
  }
  if (headEquipAsset) {
    renderCustomAssetAtAnchor(
      ctx,
      headEquipAsset,
      { headWorld: { x: 0, y: 0 }, groundWorld: { x: 0, y: 80 } },
      {
        scale: 0.9,
        t,
        action: skel.action,
        viewAngle: normAngle,
        recoilPulse: gunRecoil,
        state: { viewAngle: normAngle, action: skel.action, facing: dirSign },
      }
    );
  } else if (effHat === 'cowboy' || effHat === 'fedora') {
    const hc = effHat === 'fedora' ? '#334155' : '#92400e';
    const hDark = effHat === 'fedora' ? '#1e293b' : '#451a03';
    ctx.fillStyle = hc;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-42, -34);
    ctx.lineTo(-32, -80);
    ctx.quadraticCurveTo(0, -68, 32, -80);
    ctx.lineTo(42, -34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hDark;
    ctx.fillRect(-40, -44, 80, 10);
    ctx.fillStyle = hc;
    ctx.beginPath();
    ctx.ellipse(0, -34, isSideView ? 62 : 76, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (effHat === 'hood') {
    ctx.fillStyle = '#166534';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, -4, 60, Math.PI * 0.85, Math.PI * 2.15);
    ctx.fill();
    ctx.stroke();
  } else if (effHat === 'helmet') {
    ctx.fillStyle = '#94a3b8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, -24, 54, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (effHat === 'headband') {
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.fillRect(-52, -38, 104, 14);
    ctx.strokeRect(-52, -38, 104, 14);
  } else if (effHat === 'hard_hat') {
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, -28, 52, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(-10, -82, 20, 50);
    ctx.strokeRect(-10, -82, 20, 50);
    // Directional visor brim shifts with viewing angle
    const brimShift = isBackView ? 0 : isSideView ? 22 * dirSign : isThreeQuarter ? 10 * dirSign : 0;
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.ellipse(brimShift, -28, isSideView ? 48 : 64, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (effHat === 'cap') {
    ctx.fillStyle = '#1d4ed8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, -28, 50, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isBackView) {
      const visorX = isSideView ? 38 * dirSign : isThreeQuarter ? 22 * dirSign : 14 * dirSign;
      ctx.fillStyle = '#1e3a8a';
      ctx.beginPath();
      ctx.ellipse(visorX, -28, 36, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-14, -36, 28, 8);
    }
  } else if (effHat === 'pirate_hat' || (effHat === '' && (role === 'pirate' || role === 'captain'))) {
    // Classic Tricorne Captain / Pirate Hat with gold trim & skull emblem
    ctx.fillStyle = '#18181b';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-60, -28);
    ctx.quadraticCurveTo(-48, -82, 0, -90);
    ctx.quadraticCurveTo(48, -82, 60, -28);
    ctx.quadraticCurveTo(0, -18, -60, -28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-52, -32);
    ctx.quadraticCurveTo(0, -22, 52, -32);
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, -56, 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (effHat === 'bandana' || (effHat === '' && role === 'sailor')) {
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -26, 48, Math.PI * 1.06, Math.PI * -0.06);
    ctx.lineTo(48, -28);
    ctx.quadraticCurveTo(0, -36, -48, -28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(46, -28);
    ctx.lineTo(64, -18);
    ctx.lineTo(54, -8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (effHat === 'top_hat' || (effHat === '' && role === 'undertaker')) {
    ctx.fillStyle = '#18181b';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.fillRect(-34, -88, 68, 54);
    ctx.strokeRect(-34, -88, 68, 54);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-34, -44, 68, 8);
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.ellipse(0, -34, 58, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (effHat === 'crown' || (effHat === '' && role === 'king')) {
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-38, -36);
    ctx.lineTo(-42, -78);
    ctx.lineTo(-18, -56);
    ctx.lineTo(0, -84);
    ctx.lineTo(18, -56);
    ctx.lineTo(42, -78);
    ctx.lineTo(38, -36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (effHat !== 'none' && (role === 'sheriff' || role === 'jack' || role === 'outlaw' || role === 'ranger' || role === 'explorer')) {
    const hc = role === 'jack' || role === 'outlaw' ? '#18181b' : role === 'ranger' ? '#14532d' : '#a17c52';
    const hDark = role === 'jack' || role === 'outlaw' ? '#09090b' : role === 'ranger' ? '#052e16' : '#785a3a';
    ctx.fillStyle = hc;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-42, -34);
    ctx.lineTo(-34, -84);
    ctx.quadraticCurveTo(0, -72, 34, -84);
    ctx.lineTo(42, -34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hDark;
    ctx.fillRect(-40, -44, 80, 10);
    if (role === 'jack' || role === 'outlaw') {
      ctx.fillStyle = '#d4d4d8';
      [-24, 0, 24].forEach((cx) => {
        ctx.beginPath();
        ctx.arc(cx, -39, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.fillStyle = hc;
    ctx.beginPath();
    ctx.ellipse(0, -34, isSideView ? 62 : 78, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (effHat !== 'none' && (role === 'artisan' || role === 'caveman' || role === 'mesopotamian')) {
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -18, 56, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-56, -34, 112, 13);
    ctx.strokeRect(-56, -34, 112, 13);
  } else if (role === 'astronaut') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, -2, 68, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (role === 'woman' || role === 'civilian') {
    ctx.fillStyle = '#e9d5a1';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -12, 62, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  if (sweat && !isBackView) {
    const swY = (t * 36) % 24;
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(50, -30 + swY);
    ctx.quadraticCurveTo(60, -12 + swY, 50, -8 + swY);
    ctx.quadraticCurveTo(40, -12 + swY, 50, -30 + swY);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();

  return {
    primaryGrip: primaryGripPt,
    supportGrip: supportGripPt,
    handWorld: primaryGripPt,
    lanternHandWorld: supportGripPt,
    hipWorld: {
      x: x + hipLocalX * scaleVal,
      y: baseY + (hipCenterLocalY + totalHopY) * scaleVal,
    },
    headWorld: { x, y: baseY + (headCenterLocalY + totalHopY) * scaleVal },
    torsoWorld: { x, y: baseY + (torsoCenterLocalY + totalHopY) * scaleVal },
    groundWorld: { x, y: baseY + 140 * scaleVal },
    viewAngle: normAngle,
    skeleton: skel,
  };
}
