/**
 * Central procedural 2D VFX engine for Studio:
 * - Jagged branching ground/wall impact cracks & debris shards
 * - Directional crimson blood / spark hit splatters
 * - Multi-lobed billowing dust plumes (jump takeoff, landing, sprint stops)
 * - Tapered glowing slash / punch / kick crescent arcs
 * - Vertical/parabolic jump motion wake trails
 *
 * Every function is deterministic (seeded by `t`/index), NaN-proof, and preserves ctx save/restore balance.
 */

function safeNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, safeNum(v, 0)));
}

function seededRand(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Procedural branching fracture cracks + angular debris shards on ground or wall impacts.
 */
export function drawImpactCracks(ctx, x, y, scale = 1, intensity = 1, seed = 1, options = {}) {
  const a = clamp01(intensity);
  if (!ctx || a <= 0.04) return;
  const s = Math.max(0.25, safeNum(scale, 1));
  const cx = safeNum(x, 0);
  const cy = safeNum(y, 0);
  const branches = Math.max(4, Math.min(9, Math.round(5 + a * 4)));
  const isWall = Boolean(options.isWall);
  const crackColor = options.crackColor || 'rgba(15, 23, 42, 0.88)';
  const rimColor = options.rimColor || 'rgba(226, 232, 240, 0.34)';

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = a;

  for (let i = 0; i < branches; i++) {
    const baseAng = isWall
      ? (i / branches) * Math.PI * 2 + (seededRand(seed + i * 3.1) - 0.5) * 0.45
      : -Math.PI * 0.08 - (i / Math.max(1, branches - 1)) * Math.PI * 0.84 + (seededRand(seed + i * 3.1) - 0.5) * 0.25;
    let px = cx;
    let py = cy;
    let ang = baseAng;
    let segLen = (10 + seededRand(seed + i * 7.7) * 14) * s * (0.55 + a * 0.65);
    const steps = 3 + (i % 2);

    const pts = [{ x: px, y: py }];
    for (let j = 0; j < steps; j++) {
      ang += (seededRand(seed + i * 19 + j * 5.3) - 0.5) * 0.72;
      px += Math.cos(ang) * segLen;
      py += Math.sin(ang) * (isWall ? segLen : segLen * 0.38);
      pts.push({ x: px, y: py });
      segLen *= 0.72;
    }

    // Pale outer fracture rim
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = Math.max(1, 2.8 * s * a);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y + 0.8 * s);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y + 0.8 * s);
    ctx.stroke();

    // Deep dark jagged crack core
    ctx.strokeStyle = crackColor;
    ctx.lineWidth = Math.max(0.8, 1.7 * s * a);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
    ctx.stroke();

    // Secondary hairline fork at midpoint
    if (pts.length >= 3) {
      const mid = pts[1];
      const forkAng = ang + (i % 2 === 0 ? 0.65 : -0.65);
      const forkLen = 7 * s * a;
      ctx.lineWidth = Math.max(0.6, 1.0 * s * a);
      ctx.beginPath();
      ctx.moveTo(mid.x, mid.y);
      ctx.lineTo(mid.x + Math.cos(forkAng) * forkLen, mid.y + Math.sin(forkAng) * (isWall ? forkLen : forkLen * 0.42));
      ctx.stroke();
    }
  }

  // Angular flying stone/debris shards
  const shardCount = 5;
  ctx.fillStyle = options.shardColor || '#475569';
  for (let i = 0; i < shardCount; i++) {
    const r = seededRand(seed + i * 11.3);
    const sx = cx + (r - 0.5) * 34 * s * (0.4 + a);
    const sy = cy - (3 + seededRand(seed + i * 2.9) * 16 * a) * s;
    const sz = (1.8 + r * 2.4) * s;
    ctx.beginPath();
    ctx.moveTo(sx, sy - sz);
    ctx.lineTo(sx + sz * 0.9, sy + sz * 0.4);
    ctx.lineTo(sx - sz * 0.7, sy + sz * 0.7);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Directional liquid/blood splatter droplets + streaks (or energy sparks when `isBlood` is false).
 */
export function drawHitSplatter(ctx, x, y, dir = 1, scale = 1, intensity = 1, t = 0, isBlood = true) {
  const a = clamp01(intensity);
  if (!ctx || a <= 0.05) return;
  const s = Math.max(0.25, safeNum(scale, 1));
  const cx = safeNum(x, 0);
  const cy = safeNum(y, 0);
  const d = dir < 0 ? -1 : 1;
  const drops = 12;

  ctx.save();
  ctx.globalAlpha = Math.min(0.95, a * 0.95);
  for (let i = 0; i < drops; i++) {
    const r1 = seededRand(i * 4.7 + 1.3);
    const r2 = seededRand(i * 9.1 + 2.7);
    const spreadAng = (-0.95 + r1 * 1.9) * 0.75;
    const dist = (6 + r2 * 26 * a) * s;
    const grav = 8 * a * a * s * (0.4 + r1 * 0.8);
    const dx = cx + d * Math.cos(spreadAng) * dist;
    const dy = cy + Math.sin(spreadAng) * dist * 0.75 + grav;
    const radius = Math.max(0.8, (1.4 + (1 - r2) * 2.8) * s * (0.5 + a * 0.5));

    ctx.fillStyle = isBlood
      ? i % 3 === 0
        ? '#7f1d1d'
        : '#dc2626'
      : i % 2 === 0
      ? '#fef08a'
      : '#fb923c';

    // Elongated teardrop streak along travel vector
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(Math.atan2(dy - cy, dx - cx));
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * (1.35 + a * 0.65), radius * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Fine mist spray arc
  ctx.strokeStyle = isBlood ? 'rgba(220, 38, 38, 0.45)' : 'rgba(253, 224, 71, 0.55)';
  ctx.lineWidth = Math.max(1, 1.6 * s);
  for (let i = 0; i < 4; i++) {
    const ang = (-0.6 + i * 0.4 + Math.sin(t * 9 + i) * 0.08);
    const rIn = 5 * s;
    const rOut = (14 + a * 18) * s;
    ctx.beginPath();
    ctx.moveTo(cx + d * Math.cos(ang) * rIn, cy + Math.sin(ang) * rIn);
    ctx.lineTo(cx + d * Math.cos(ang) * rOut, cy + Math.sin(ang) * rOut);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Multi-lobed billowing dust plume for jump takeoffs, landings, and sprint stops.
 */
export function drawDustPlume(ctx, x, groundY, dir = 1, scale = 1, intensity = 1, t = 0, tint = 'rgba(203, 213, 225, 0.55)') {
  const a = clamp01(intensity);
  if (!ctx || a <= 0.04) return;
  const s = Math.max(0.25, safeNum(scale, 1));
  const cx = safeNum(x, 0);
  const gy = safeNum(groundY, 0);
  const d = dir < 0 ? -1 : 1;

  ctx.save();
  ctx.fillStyle = tint;
  const puffs = 6;
  for (let i = 0; i < puffs; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const spread = (0.35 + (i / puffs) * 0.85) * a;
    const px = cx + side * spread * 18 * s - d * spread * 6 * s;
    const py = gy - (2 + spread * 11 + Math.sin(t * 6 + i) * 1.2) * s;
    const rx = Math.max(1.5, (4.5 + spread * 7.5) * s);
    const ry = Math.max(1.2, (3.2 + spread * 4.8) * s);
    ctx.globalAlpha = Math.max(0.05, a * (0.48 - i * 0.05));
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, side * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Tapered glowing crescent slash / punch / kick motion smear arc.
 */
export function drawSlashArc(ctx, x, y, dir = 1, scale = 1, progress = 0.5, color = '#fde047', glowCtx = null) {
  const p = clamp01(progress);
  const env = Math.sin(p * Math.PI);
  if (!ctx || env <= 0.06) return;
  const s = Math.max(0.25, safeNum(scale, 1));
  const cx = safeNum(x, 0);
  const cy = safeNum(y, 0);
  const d = dir < 0 ? -1 : 1;
  const rad = (24 + env * 10) * s;

  const paintArc = (target, alphaMul, outerW, innerW) => {
    target.save();
    target.translate(cx, cy);
    target.scale(d, 1);
    target.globalAlpha = Math.min(0.95, env * alphaMul);
    target.lineCap = 'round';
    target.strokeStyle = color;
    target.lineWidth = Math.max(1, outerW * s * env);
    target.beginPath();
    target.arc(0, 0, rad, -0.95, 0.72);
    target.stroke();

    target.strokeStyle = '#ffffff';
    target.lineWidth = Math.max(0.8, innerW * s * env);
    target.beginPath();
    target.arc(2 * s, 0, rad * 0.96, -0.78, 0.58);
    target.stroke();
    target.restore();
  };

  paintArc(ctx, 0.85, 5.2, 2.0);
  if (glowCtx) {
    paintArc(glowCtx, 0.7, 9.0, 3.2);
  }
}

/**
 * Parabolic jump/leap air-wake speed lines.
 */
export function drawJumpMotionTrail(ctx, x, y, scale = 1, intensity = 1, color = 'rgba(226, 232, 240, 0.5)') {
  const a = clamp01(intensity);
  if (!ctx || a <= 0.05) return;
  const s = Math.max(0.25, safeNum(scale, 1));
  const cx = safeNum(x, 0);
  const cy = safeNum(y, 0);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.globalAlpha = a * 0.65;
  for (let i = -1; i <= 1; i++) {
    const lx = cx + i * 7.5 * s;
    const len = (14 + (1 - Math.abs(i)) * 10) * s * a;
    ctx.lineWidth = Math.max(0.8, (1.6 - Math.abs(i) * 0.3) * s);
    ctx.beginPath();
    ctx.moveTo(lx, cy + 2 * s);
    ctx.lineTo(lx, cy + 2 * s + len);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * High-impact anime shockwave rings, radial impact spikes, and central bloom flash.
 */
export function drawImpactBurstFX(ctx, glowCtx, x, y, groundY, scale = 1, intensity = 1, t = 0, color = '#fde047') {
  const a = clamp01(intensity);
  if (!ctx || a <= 0.08) return;
  const s = Math.max(0.25, safeNum(scale, 1));
  const cx = safeNum(x, 0);
  const cy = safeNum(y, 0);
  const gy = safeNum(groundY, cy + 40 * s);

  ctx.save();
  // 1. Expanding ground shockwave ring
  ctx.globalAlpha = Math.min(0.85, a * 0.78);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, 2.2 * s * a);
  ctx.beginPath();
  ctx.ellipse(cx, gy, Math.max(4, (18 + a * 44) * s), Math.max(2, (5 + a * 11) * s), 0, 0, Math.PI * 2);
  ctx.stroke();

  // 2. Crisp core shockwave ring at strike point
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1, 2.4 * s * a);
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(3, (10 + a * 26) * s), 0, Math.PI * 2);
  ctx.stroke();

  // 3. Tapered radial anime impact spikes
  const spikes = 12;
  ctx.fillStyle = color;
  for (let i = 0; i < spikes; i++) {
    const ang = (i / spikes) * Math.PI * 2 + Math.sin(t * 14 + i) * 0.08;
    const rIn = (12 + (i % 2) * 5) * s;
    const rOut = (28 + a * 34 + (i % 3) * 8) * s;
    const perp = ang + Math.PI * 0.5;
    const hw = (1.6 + a * 1.4) * s;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * rOut, cy + Math.sin(ang) * rOut);
    ctx.lineTo(cx + Math.cos(ang) * rIn + Math.cos(perp) * hw, cy + Math.sin(ang) * rIn + Math.sin(perp) * hw);
    ctx.lineTo(cx + Math.cos(ang) * rIn - Math.cos(perp) * hw, cy + Math.sin(ang) * rIn - Math.sin(perp) * hw);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  if (glowCtx) {
    glowCtx.save();
    const gRad = Math.max(8, (28 + a * 32) * s);
    const g = glowCtx.createRadialGradient(cx, cy, 2 * s, cx, cy, gRad);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    g.addColorStop(0.4, 'rgba(253, 224, 71, 0.45)');
    g.addColorStop(1, 'rgba(253, 224, 71, 0)');
    glowCtx.fillStyle = g;
    glowCtx.beginPath();
    glowCtx.arc(cx, cy, gRad, 0, Math.PI * 2);
    glowCtx.fill();
    glowCtx.restore();
  }
}

/**
 * Kinetic dash / sprint / strike speed-ghost silhouette + horizontal wake streaks.
 */
export function drawDashAfterimage(ctx, x, groundY, dir = 1, scale = 1, intensity = 0.7, color = '#38bdf8') {
  const a = clamp01(intensity);
  if (!ctx || a <= 0.1) return;
  const s = Math.max(0.25, safeNum(scale, 1));
  const cx = safeNum(x, 0);
  const gy = safeNum(groundY, 0);
  const d = dir < 0 ? -1 : 1;

  ctx.save();
  ctx.globalAlpha = a * 0.28;
  ctx.fillStyle = color;
  for (let g = 1; g <= 2; g++) {
    const gx = cx - d * g * 14 * s;
    ctx.globalAlpha = a * (0.26 - g * 0.08);
    ctx.beginPath();
    ctx.ellipse(gx, gy - 44 * s, 9 * s, 26 * s, d * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const sy = gy - (18 + i * 16) * s;
    const len = (18 + (i % 2) * 14) * s * a;
    ctx.globalAlpha = a * 0.45;
    ctx.lineWidth = Math.max(0.8, 1.5 * s);
    ctx.beginPath();
    ctx.moveTo(cx - d * 10 * s, sy);
    ctx.lineTo(cx - d * (10 * s + len), sy);
    ctx.stroke();
  }
  ctx.restore();
}

