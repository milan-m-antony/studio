/**
 * Seeded PRNG, NaN-proof math/easing helpers, and proportional parallax forest renderer.
 */

export function clamp(value, min = 0, max = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function lerp(a, b, t) {
  const safeT = clamp(t, 0, 1);
  return a + (b - a) * safeT;
}

export function smoothstep(edge0, edge1, x) {
  const span = edge1 - edge0;
  if (!Number.isFinite(span) || Math.abs(span) < 1e-8) {
    return x >= edge1 ? 1 : 0;
  }
  const t = clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeInOutCubic(t) {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

export function easeOutCubic(t) {
  const u = clamp(t, 0, 1);
  return 1 - Math.pow(1 - u, 3);
}

export function easeOutBack(t) {
  const u = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

export function seededRandom(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export function drawEnvironmentBackdrop(ctx, metrics, t, camX, palette, mood, sceneTheme = 'forest') {
  const { width: W, height: H, groundY, scale, isPortrait } = metrics;

  if (sceneTheme === 'arena') {
    // 1. Stadium Arena Dark Sky + Dramatic Spotlights
    const bg = ctx.createLinearGradient(0, 0, 0, groundY);
    bg.addColorStop(0, '#090a12');
    bg.addColorStop(0.65, '#191426');
    bg.addColorStop(1, '#261822');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Colosseum stadium arch silhouettes
    ctx.fillStyle = '#12101c';
    const colStep = 92 * scale;
    const colOff = -((camX * 0.25) % colStep);
    for (let i = -1; i < Math.ceil(W / colStep) + 2; i++) {
      const cx = i * colStep + colOff;
      ctx.fillRect(cx, groundY - 120 * scale, 18 * scale, 120 * scale);
      ctx.fillRect(cx - 14 * scale, groundY - 128 * scale, 46 * scale, 10 * scale);
    }

    // Twin overhead stadium light beams crossing at ring center
    const beamSweep = Math.sin(t * 0.9) * W * 0.04;
    for (const bx of [W * 0.22, W * 0.78]) {
      const beam = ctx.createLinearGradient(bx, 0, W * 0.5 + beamSweep, groundY);
      beam.addColorStop(0, 'rgba(245, 206, 78, 0.34)');
      beam.addColorStop(1, 'rgba(245, 206, 78, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(bx - 16 * scale, 0);
      ctx.lineTo(bx + 16 * scale, 0);
      ctx.lineTo(W * 0.5 + beamSweep + 75 * scale, groundY);
      ctx.lineTo(W * 0.5 + beamSweep - 75 * scale, groundY);
      ctx.closePath();
      ctx.fill();
    }

    // Arena ring floor & barrier ropes
    const floor = ctx.createLinearGradient(0, groundY, 0, H);
    floor.addColorStop(0, '#332528');
    floor.addColorStop(1, '#120d12');
    ctx.fillStyle = floor;
    ctx.fillRect(0, groundY, W, H - groundY);

    ctx.strokeStyle = 'rgba(245, 206, 78, 0.55)';
    ctx.lineWidth = 2.2 * scale;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(W, groundY);
    ctx.stroke();

    for (const postX of [W * 0.14 - camX * 0.4, W * 0.86 - camX * 0.4]) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(postX - 3 * scale, groundY - 46 * scale, 6 * scale, 46 * scale);
    }
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
    ctx.lineWidth = 1.6 * scale;
    for (const ry of [groundY - 18 * scale, groundY - 34 * scale]) {
      ctx.beginPath();
      ctx.moveTo(0, ry);
      ctx.lineTo(W, ry);
      ctx.stroke();
    }
    return;
  }

  if (sceneTheme === 'cyber') {
    const bg = ctx.createLinearGradient(0, 0, 0, groundY);
    bg.addColorStop(0, '#050816');
    bg.addColorStop(1, '#1b1140');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const bStep = 76 * scale;
    const bOff = -((camX * 0.25) % bStep);
    for (let i = -1; i < Math.ceil(W / bStep) + 2; i++) {
      const bx = i * bStep + bOff;
      const bh = (80 + seededRandom(i + 17) * 110) * scale;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx, groundY - bh, 56 * scale, bh);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(34, 211, 238, 0.55)' : 'rgba(244, 114, 182, 0.55)';
      ctx.fillRect(bx + 10 * scale, groundY - bh + 12 * scale, 14 * scale, 4 * scale);
    }
    ctx.fillStyle = '#090d1a';
    ctx.fillRect(0, groundY, W, H - groundY);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(W, groundY);
    ctx.stroke();
    return;
  }

  // 1. Sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
  skyGrad.addColorStop(0, palette.skyTop);
  skyGrad.addColorStop(0.55, palette.skyMid);
  skyGrad.addColorStop(1, palette.skyBot);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Twinkling stars for horror/fantasy moods
  if (mood !== 'forest_calm') {
    ctx.save();
    for (let i = 0; i < 42; i++) {
      const sx = seededRandom(i * 3 + 1) * W;
      const sy = seededRandom(i * 3 + 2) * groundY * 0.68;
      const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(t * 2.2 + i));
      ctx.globalAlpha = twinkle * 0.78;
      ctx.fillStyle = mood === 'fantasy' ? '#a5f3fc' : '#f8fafc';
      ctx.beginPath();
      ctx.arc(sx, sy, 1 + seededRandom(i * 5) * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 3. Celestial orb / moon
  const moonX = W * 0.76 - camX * 0.04;
  const moonY = H * 0.19;
  const moonGlowGrad = ctx.createRadialGradient(moonX, moonY, 10 * scale, moonX, moonY, 95 * scale);
  moonGlowGrad.addColorStop(0, palette.moonGlow);
  moonGlowGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = moonGlowGrad;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 95 * scale, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = palette.moonColor;
  ctx.beginPath();
  ctx.arc(moonX, moonY, (isPortrait ? 24 : 28) * scale, 0, Math.PI * 2);
  ctx.fill();

  // Soft volumetric moonbeam light shaft
  ctx.save();
  const beamGrad = ctx.createLinearGradient(moonX, moonY, moonX - W * 0.35, groundY);
  beamGrad.addColorStop(0, palette.moonGlow);
  beamGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.04)');
  beamGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(moonX - 16 * scale, moonY + 12 * scale);
  ctx.lineTo(moonX + 18 * scale, moonY + 12 * scale);
  ctx.lineTo(moonX - W * 0.14, groundY);
  ctx.lineTo(moonX - W * 0.48, groundY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 4. Parallax hills
  const drawMountainLayer = (parallax, baseH, amp, color, seedOff) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    for (let x = -40; x <= W + 60; x += 48) {
      const wx = x + camX * parallax;
      const h = baseH + Math.sin(wx * 0.008 + seedOff) * amp + Math.cos(wx * 0.019 + seedOff) * (amp * 0.45);
      ctx.lineTo(x, groundY - h);
    }
    ctx.lineTo(W, groundY);
    ctx.closePath();
    ctx.fill();
  };
  drawMountainLayer(0.1, H * 0.24, 34 * scale, palette.mountainFar, 1.2);
  drawMountainLayer(0.2, H * 0.16, 26 * scale, palette.mountainNear, 4.7);

  // 5. Parallax trees (pine silhouettes or gnarled horror branches)
  const drawTreeLayer = (parallax, spacing, heightScale, color, withTrunk) => {
    const step = spacing * scale;
    const offset = -((camX * parallax) % step);
    for (let i = -1; i < Math.ceil(W / step) + 2; i++) {
      const tx = i * step + offset;
      const id = Math.floor((camX * parallax + i * step) / step);
      const h = (85 + seededRandom(id + 11) * 75) * heightScale * scale;
      const w = (30 + seededRandom(id + 29) * 18) * heightScale * scale;

      if (withTrunk) {
        ctx.fillStyle = palette.treeTrunk;
        ctx.fillRect(tx - 4 * scale, groundY - h * 0.36, 8 * scale, h * 0.36);
      }

      ctx.fillStyle = color;
      if (mood === 'horror') {
        ctx.strokeStyle = color;
        ctx.lineWidth = 4 * scale;
        ctx.beginPath();
        ctx.moveTo(tx, groundY);
        ctx.lineTo(tx, groundY - h * 0.72);
        ctx.moveTo(tx, groundY - h * 0.45);
        ctx.lineTo(tx - w * 0.6, groundY - h * 0.68);
        ctx.moveTo(tx, groundY - h * 0.55);
        ctx.lineTo(tx + w * 0.55, groundY - h * 0.78);
        ctx.stroke();
      } else {
        const gust = Math.sin(t * 1.15 + id * 0.9) * (2.6 * heightScale * scale);
        for (let tier = 0; tier < 3; tier++) {
          const ty = groundY - h * (0.28 + tier * 0.22);
          const tw = w * (1 - tier * 0.22);
          const th = h * 0.38;
          const tierSway = gust * (0.45 + tier * 0.35);
          ctx.beginPath();
          ctx.moveTo(tx + tierSway, ty - th);
          ctx.lineTo(tx - tw + tierSway * 0.25, ty);
          ctx.lineTo(tx + tw + tierSway * 0.25, ty);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  };
  drawTreeLayer(0.32, 74, 0.95, palette.treeFar, false);
  drawTreeLayer(0.58, 128, 1.25, palette.treeMid, true);

  // 6. Ground-hugging mist band
  const fogGrad = ctx.createLinearGradient(0, groundY - 65 * scale, 0, groundY + 12 * scale);
  fogGrad.addColorStop(0, 'rgba(0,0,0,0)');
  fogGrad.addColorStop(1, palette.fogColor);
  ctx.fillStyle = fogGrad;
  ctx.fillRect(0, groundY - 65 * scale, W, 80 * scale);

  // 7. Forest floor & path
  const groundGrad = ctx.createLinearGradient(0, groundY, 0, H);
  groundGrad.addColorStop(0, palette.groundTop);
  groundGrad.addColorStop(1, palette.groundBot);
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, groundY, W, H - groundY);

  ctx.fillStyle = palette.pathColor;
  ctx.fillRect(0, groundY - 4 * scale, W, 18 * scale);

  ctx.save();
  for (let i = 0; i < 24; i++) {
    const step = 58 * scale;
    const gx = i * step - (camX % step) + seededRandom(i) * 14 * scale;
    const sway = Math.sin(t * 1.9 + i * 0.7) * 3.2 * scale;
    ctx.strokeStyle = palette.groundTop;
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(gx, groundY);
    ctx.lineTo(gx - 4 * scale + sway, groundY - 8 * scale);
    ctx.moveTo(gx, groundY);
    ctx.lineTo(gx + 3 * scale + sway * 1.15, groundY - 10 * scale);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawEnvironmentForeground(ctx, metrics, t, camX, palette, mood) {
  const { width: W, height: H, groundY, scale } = metrics;

  // Atmospheric particles (fireflies, embers, or fantasy spores with soft radial halos)
  ctx.save();
  const pCount = mood === 'fantasy' ? 38 : 24;
  for (let i = 0; i < pCount; i++) {
    const rawX =
      ((seededRandom(i * 7 + 1) * W * 1.4 - camX * 1.15 + t * (12 + seededRandom(i) * 18)) %
        (W + 40)) -
      20;
    const px = rawX < 0 ? rawX + W : rawX;
    const py = seededRandom(i * 7 + 2) * (groundY - 20 * scale) + Math.sin(t * 2 + i) * 12 * scale;
    const pulse = 0.25 + 0.75 * Math.abs(Math.sin(t * 2.5 + i * 1.7));
    const r = (mood === 'fantasy' ? 2.6 : 2.0) * scale;

    ctx.globalAlpha = pulse * 0.35;
    const halo = ctx.createRadialGradient(px, py, 0, px, py, r * 4.5);
    halo.addColorStop(0, palette.particleColor);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(px, py, r * 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = pulse * 0.88;
    ctx.fillStyle = palette.particleColor;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Foreground framing silhouette grass blades (1.35x parallax + wind gust sway)
  ctx.save();
  ctx.fillStyle = 'rgba(5, 7, 12, 0.78)';
  const fgStep = 64 * scale;
  const fgOff = -((camX * 1.35) % fgStep);
  for (let i = -1; i < Math.ceil(W / fgStep) + 2; i++) {
    const fx = i * fgStep + fgOff + seededRandom(i + 41) * 18 * scale;
    const bladeH = (18 + seededRandom(i + 73) * 20) * scale;
    const sway = Math.sin(t * 2.2 + i * 1.1) * 5 * scale;
    ctx.beginPath();
    ctx.moveTo(fx - 3 * scale, H);
    ctx.quadraticCurveTo(fx + sway * 0.5, H - bladeH * 0.55, fx + sway, H - bladeH);
    ctx.quadraticCurveTo(fx + 3 * scale + sway * 0.4, H - bladeH * 0.5, fx + 3.5 * scale, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Mood-matched vignette
  const vig = ctx.createRadialGradient(
    W / 2,
    H / 2,
    Math.min(W, H) * 0.35,
    W / 2,
    H / 2,
    Math.max(W, H) * 0.78
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, palette.vignetteColor);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}
