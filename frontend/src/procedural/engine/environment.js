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

function drawBackgroundPeople(ctx, metrics, t, camX, mode = 'market') {
  const { width: W, scale, groundY } = metrics;
  const step = Math.max(76, 108 * scale);
  const par = mode === 'arena' ? 0.25 : 0.48;
  const drift = mode === 'arena' ? 0 : t * 14 * scale;
  const shift = ((camX * par + drift) % step + step) % step;
  const colors =
    mode === 'market'
      ? ['#5c374c', '#7c2d12', '#1e3a5f', '#3f6212']
      : mode === 'cyber'
      ? ['#1e1b4b', '#0f172a', '#312e81']
      : ['#1e293b', '#334155', '#475569'];

  ctx.save();
  ctx.globalAlpha = mode === 'arena' ? 0.42 : 0.72;
  for (let x = -W * 0.25 - shift; x <= W * 1.25; x += step) {
    const idx = Math.abs(Math.round((x + camX * par + drift) / step));
    const walkBob = mode === 'arena'
      ? Math.abs(Math.sin(t * 5.4 + idx * 1.3)) * 2.4 * scale
      : Math.abs(Math.sin(t * 4.2 + idx * 1.7)) * 1.8 * scale;
    const armCheer = mode === 'arena' ? Math.sin(t * 6.5 + idx) * 5 * scale : Math.sin(t * 3.4 + idx) * 2.5 * scale;
    const px = x + ((idx * 23) % 36) * scale;
    const py = groundY - (mode === 'arena' ? 22 * scale : 2 * scale);
    const h = (mode === 'arena' ? 24 + (idx % 3) * 3 : 30 + (idx % 3) * 4) * scale;
    ctx.fillStyle = colors[idx % colors.length];
    // Silhouette torso & legs
    ctx.beginPath();
    ctx.roundRect(px - 5 * scale, py - h * 0.65 - walkBob, 10 * scale, h * 0.48, 3 * scale);
    ctx.fill();
    ctx.fillRect(px - 4 * scale, py - h * 0.2 - walkBob * 0.4, 3 * scale, h * 0.2);
    ctx.fillRect(px + 1 * scale, py - h * 0.2 + walkBob * 0.4, 3 * scale, h * 0.2);
    // Head
    ctx.beginPath();
    ctx.arc(px, py - h * 0.82 - walkBob, 4.4 * scale, 0, Math.PI * 2);
    ctx.fill();
    // Expressive arm wave/cheer/carry
    ctx.strokeStyle = colors[idx % colors.length];
    ctx.lineWidth = 2.4 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px + 4 * scale, py - h * 0.56 - walkBob);
    ctx.lineTo(px + 10 * scale, py - h * (mode === 'arena' ? 0.78 : 0.44) - armCheer);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawEnvironmentBackdrop(ctx, metrics, t, camX, palette, mood, sceneTheme = 'forest', extra = null) {
  const { width: W, height: H, groundY, scale, isPortrait } = metrics;

  if (sceneTheme === 'arena') {
    // 1. Stadium Arena Dark Sky + Dramatic Spotlights (overshoot bounds prevent border crops)
    const bg = ctx.createLinearGradient(0, -H * 0.25, 0, groundY);
    bg.addColorStop(0, '#090a12');
    bg.addColorStop(0.65, '#191426');
    bg.addColorStop(1, '#261822');
    ctx.fillStyle = bg;
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);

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

    // Arena ring floor & barrier ropes (full overshoot + 2.5D plank seams)
    const floor = ctx.createLinearGradient(0, groundY, 0, H);
    floor.addColorStop(0, '#3a292d');
    floor.addColorStop(0.35, '#24181c');
    floor.addColorStop(1, '#0e0a0e');
    ctx.fillStyle = floor;
    ctx.fillRect(-W * 0.35, groundY, W * 1.7, H * 0.65);

    ctx.save();
    ctx.strokeStyle = 'rgba(245, 206, 78, 0.14)';
    ctx.lineWidth = 1.2 * scale;
    const plankStep = 64 * scale;
    const plankOff = -((camX * 0.9) % plankStep);
    for (let i = -2; i < Math.ceil(W / plankStep) + 4; i++) {
      const px = i * plankStep + plankOff;
      ctx.beginPath();
      ctx.moveTo(px, groundY);
      ctx.lineTo((px - W * 0.5) * 1.65 + W * 0.5, H);
      ctx.stroke();
    }
    ctx.restore();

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
    drawBackgroundPeople(ctx, metrics, t, camX, 'arena');
    return;
  }

  if (sceneTheme === 'western') {
    const bg = ctx.createLinearGradient(0, -H * 0.25, 0, groundY);
    bg.addColorStop(0, '#1e1b2e');
    bg.addColorStop(0.45, '#9a3412');
    bg.addColorStop(0.82, '#ea580c');
    bg.addColorStop(1, '#fdba74');
    ctx.fillStyle = bg;
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);

    // Warm desert setting sun
    const sunX = W * 0.72 - camX * 0.05;
    const sunY = groundY - 82 * scale;
    const sunG = ctx.createRadialGradient(sunX, sunY, 6 * scale, sunX, sunY, 54 * scale);
    sunG.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
    sunG.addColorStop(0.4, 'rgba(251, 146, 60, 0.55)');
    sunG.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = sunG;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 54 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Distant canyon mesas (0.14x parallax)
    const mesaStep = 140 * scale;
    const mesaOff = -((camX * 0.14) % mesaStep);
    ctx.fillStyle = '#5b2316';
    for (let i = -2; i < Math.ceil(W / mesaStep) + 3; i++) {
      const mx = i * mesaStep + mesaOff;
      const mh = (46 + seededRandom(i + 3) * 44) * scale;
      ctx.beginPath();
      ctx.moveTo(mx, groundY);
      ctx.lineTo(mx + 22 * scale, groundY - mh);
      ctx.lineTo(mx + 92 * scale, groundY - mh);
      ctx.lineTo(mx + 122 * scale, groundY);
      ctx.closePath();
      ctx.fill();
    }

    // Midground wooden frontier buildings / saloon silhouettes (0.36x parallax)
    const townStep = 128 * scale;
    const townOff = -((camX * 0.36) % townStep);
    for (let i = -2; i < Math.ceil(W / townStep) + 3; i++) {
      const tx = i * townStep + townOff;
      const th = (58 + seededRandom(i + 19) * 34) * scale;
      const tw = 74 * scale;
      const isSaloon = Math.abs(i) % 2 === 0;
      // Timber facade + stepped Western false-front parapet
      ctx.fillStyle = '#331b12';
      ctx.fillRect(tx, groundY - th, tw, th);
      ctx.fillStyle = '#472518';
      ctx.fillRect(tx - 5 * scale, groundY - th - 12 * scale, tw + 10 * scale, 12 * scale);
      ctx.fillRect(tx + 8 * scale, groundY - th - 20 * scale, tw - 16 * scale, 8 * scale);
      // Porch overhang & support posts
      ctx.fillStyle = '#24120c';
      ctx.fillRect(tx - 6 * scale, groundY - 26 * scale, tw + 12 * scale, 4 * scale);
      ctx.fillRect(tx + 2 * scale, groundY - 22 * scale, 3 * scale, 22 * scale);
      ctx.fillRect(tx + tw - 5 * scale, groundY - 22 * scale, 3 * scale, 22 * scale);
      // Warm lit windows + saloon swinging doors
      ctx.fillStyle = 'rgba(253, 186, 116, 0.56)';
      ctx.fillRect(tx + 12 * scale, groundY - th + 14 * scale, 15 * scale, 16 * scale);
      ctx.fillRect(tx + tw - 27 * scale, groundY - th + 14 * scale, 15 * scale, 16 * scale);
      if (isSaloon) {
        ctx.fillStyle = '#1e100a';
        ctx.fillRect(tx + tw * 0.5 - 10 * scale, groundY - 22 * scale, 20 * scale, 22 * scale);
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(tx + tw * 0.5 - 9 * scale, groundY - 18 * scale, 8 * scale, 13 * scale);
        ctx.fillRect(tx + tw * 0.5 + 1 * scale, groundY - 18 * scale, 8 * scale, 13 * scale);
      } else {
        // Saguaro cactus between buildings
        const cx = tx + tw + 22 * scale;
        ctx.fillStyle = '#2f3e1e';
        ctx.fillRect(cx - 2.5 * scale, groundY - 28 * scale, 5 * scale, 28 * scale);
        ctx.fillRect(cx - 8 * scale, groundY - 20 * scale, 6 * scale, 3 * scale);
        ctx.fillRect(cx - 8 * scale, groundY - 26 * scale, 3 * scale, 8 * scale);
        ctx.fillRect(cx + 2.5 * scale, groundY - 16 * scale, 6 * scale, 3 * scale);
        ctx.fillRect(cx + 6 * scale, groundY - 23 * scale, 3 * scale, 9 * scale);
      }
    }

    // Dusty frontier ground & wagon tracks
    const gGrad = ctx.createLinearGradient(0, groundY, 0, H * 1.25);
    gGrad.addColorStop(0, '#7c3f1d');
    gGrad.addColorStop(1, '#3b1d0e');
    ctx.fillStyle = gGrad;
    ctx.fillRect(-W * 0.35, groundY, W * 1.7, H * 0.75);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
    ctx.lineWidth = 2 * scale;
    for (const ry of [groundY + 14 * scale, groundY + 26 * scale]) {
      ctx.beginPath();
      ctx.moveTo(-W * 0.2, ry);
      ctx.lineTo(W * 1.2, ry);
      ctx.stroke();
    }
    if (extra?.environmentState && typeof extra.environmentState === 'object') {
      drawEnvironmentStateOverlay(ctx, metrics, t, extra.environmentState);
    }
    return;
  }

  if (sceneTheme === 'cyber') {
    const bg = ctx.createLinearGradient(0, -H * 0.25, 0, groundY);
    bg.addColorStop(0, '#040714');
    bg.addColorStop(0.65, '#120d31');
    bg.addColorStop(1, '#25134d');
    ctx.fillStyle = bg;
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);

    // Distant hazy megastructure towers (0.14x parallax)
    const farStep = 94 * scale;
    const farOff = -((camX * 0.14) % farStep);
    for (let i = -2; i < Math.ceil(W / farStep) + 3; i++) {
      const fx = i * farStep + farOff;
      const fh = (110 + seededRandom(i + 5) * 145) * scale;
      const fw = (56 + seededRandom(i + 9) * 24) * scale;
      ctx.fillStyle = '#090e21';
      ctx.fillRect(fx, groundY - fh, fw, fh);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.18)' : 'rgba(232, 121, 249, 0.18)';
      ctx.fillRect(fx + fw * 0.45, groundY - fh - 16 * scale, 2 * scale, 16 * scale);
    }

    // Midground 2.5D neon skyline with lit window grids & signs (0.34x parallax)
    const bStep = 76 * scale;
    const bOff = -((camX * 0.34) % bStep);
    for (let i = -2; i < Math.ceil(W / bStep) + 3; i++) {
      const bx = i * bStep + bOff;
      const bh = (86 + seededRandom(i + 17) * 124) * scale;
      const bw = 58 * scale;
      const bGrad = ctx.createLinearGradient(bx, groundY - bh, bx + bw, groundY);
      bGrad.addColorStop(0, '#131d38');
      bGrad.addColorStop(1, '#090f22');
      ctx.fillStyle = bGrad;
      ctx.fillRect(bx, groundY - bh, bw, bh);

      // 2.5D side bevel & neon rim
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.fillRect(bx + bw - 8 * scale, groundY - bh, 8 * scale, bh);
      const neonColor = i % 2 === 0 ? '#22d3ee' : '#f472b6';
      ctx.fillStyle = neonColor;
      ctx.globalAlpha = 0.65;
      ctx.fillRect(bx + 8 * scale, groundY - bh + 10 * scale, 18 * scale, 4 * scale);
      ctx.globalAlpha = 0.25;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 3; col++) {
          if (seededRandom(i * 19 + row * 7 + col) > 0.35) {
            ctx.fillRect(
              bx + (9 + col * 14) * scale,
              groundY - bh + (24 + row * 16) * scale,
              7 * scale,
              7 * scale
            );
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    // Wet neon street with perspective reflections
    const stGrad = ctx.createLinearGradient(0, groundY, 0, H);
    stGrad.addColorStop(0, '#0c1224');
    stGrad.addColorStop(1, '#04060e');
    ctx.fillStyle = stGrad;
    ctx.fillRect(-W * 0.2, groundY, W * 1.4, H - groundY + H * 0.2);

    const laneStep = 64 * scale;
    const laneOff = -((camX * 0.85) % laneStep);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
    ctx.lineWidth = 1.5 * scale;
    for (let i = -2; i < Math.ceil(W / laneStep) + 3; i++) {
      const lx = i * laneStep + laneOff;
      ctx.beginPath();
      ctx.moveTo(lx, groundY);
      ctx.lineTo(lx - 44 * scale, H);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(34, 211, 238, 0.7)';
    ctx.lineWidth = 2.2 * scale;
    ctx.beginPath();
    ctx.moveTo(-W * 0.2, groundY);
    ctx.lineTo(W * 1.2, groundY);
    ctx.stroke();
    drawBackgroundPeople(ctx, metrics, t, camX, 'cyber');
    return;
  }

  if (sceneTheme === 'cosmic') {
    const bg = ctx.createLinearGradient(0, -H * 0.25, 0, groundY);
    bg.addColorStop(0, '#050614');
    bg.addColorStop(0.55, '#131130');
    bg.addColorStop(1, '#261742');
    ctx.fillStyle = bg;
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);

    // Nebula dust & starfield
    ctx.save();
    for (let i = 0; i < 52; i++) {
      const sx = seededRandom(i * 4 + 3) * W;
      const sy = seededRandom(i * 4 + 5) * groundY * 0.8;
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t * 2 + i));
      ctx.fillStyle = i % 3 === 0 ? '#f5ce4e' : i % 2 === 0 ? '#a5f3fc' : '#f8fafc';
      ctx.beginPath();
      ctx.arc(sx, sy, (1 + seededRandom(i * 7) * 1.4) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Twin moons
    const m1x = W * 0.72 - camX * 0.04;
    const m1y = H * 0.2;
    const g1 = ctx.createRadialGradient(m1x, m1y, 8 * scale, m1x, m1y, 92 * scale);
    g1.addColorStop(0, 'rgba(165, 243, 252, 0.55)');
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g1;
    ctx.beginPath();
    ctx.arc(m1x, m1y, 92 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(m1x, m1y, 26 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Craggy craters & ancient obelisk ruins silhouette
    const obStep = 110 * scale;
    const obOff = -((camX * 0.25) % obStep);
    ctx.fillStyle = '#0f0c24';
    for (let i = -1; i < Math.ceil(W / obStep) + 2; i++) {
      const ox = i * obStep + obOff;
      const oh = (55 + seededRandom(i + 23) * 85) * scale;
      ctx.beginPath();
      ctx.moveTo(ox - 12 * scale, groundY);
      ctx.lineTo(ox - 6 * scale, groundY - oh);
      ctx.lineTo(ox + 6 * scale, groundY - oh - 8 * scale);
      ctx.lineTo(ox + 14 * scale, groundY);
      ctx.closePath();
      ctx.fill();
    }

    const gGrad = ctx.createLinearGradient(0, groundY, 0, H);
    gGrad.addColorStop(0, '#1e1633');
    gGrad.addColorStop(1, '#090714');
    ctx.fillStyle = gGrad;
    ctx.fillRect(-W * 0.35, groundY, W * 1.7, H * 0.65);
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.52)';
    ctx.lineWidth = 1.8 * scale;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(W, groundY);
    ctx.stroke();
    return;
  }

  if (sceneTheme === 'workshop') {
    // 2.5D Garage / Workshop Interior + Animated Day -> Moon -> Morning Window + Exterior Reveal
    const cycleSpeed = Number(extra?.timelapseSpeed) || 0.22;
    const cycle = (t * cycleSpeed) % 1;
    const isNightWin = cycle >= 0.52 && cycle < 0.88;
    const isSunsetWin = cycle >= 0.35 && cycle < 0.52;

    const wallGrad = ctx.createLinearGradient(0, -H * 0.2, 0, groundY);
    if (isNightWin) {
      wallGrad.addColorStop(0, '#0b101d');
      wallGrad.addColorStop(1, '#191e2e');
    } else if (isSunsetWin) {
      wallGrad.addColorStop(0, '#1c1424');
      wallGrad.addColorStop(1, '#2b1e28');
    } else {
      wallGrad.addColorStop(0, '#18202c');
      wallGrad.addColorStop(1, '#272c38');
    }
    ctx.fillStyle = wallGrad;
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1 * scale;
    const panelStep = 64 * scale;
    const panelOff = -((camX * 0.3) % panelStep);
    for (let i = -2; i < Math.ceil(W / panelStep) + 3; i++) {
      const px = i * panelStep + panelOff;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, groundY);
      ctx.stroke();
    }
    ctx.restore();

    const winW = (isPortrait ? 130 : 175) * scale;
    const winH = (isPortrait ? 92 : 108) * scale;
    const winX = W * 0.24 - camX * 0.25 - winW * 0.5;
    const winY = groundY - winH - (isPortrait ? 105 : 74) * scale;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(winX, winY, winW, winH, 6 * scale);
    ctx.clip();

    const winSky = ctx.createLinearGradient(0, winY, 0, winY + winH);
    if (isNightWin) {
      winSky.addColorStop(0, '#04081a');
      winSky.addColorStop(1, '#1a1b4b');
    } else if (isSunsetWin) {
      winSky.addColorStop(0, '#4c1d95');
      winSky.addColorStop(0.6, '#ea580c');
      winSky.addColorStop(1, '#fbbf24');
    } else {
      winSky.addColorStop(0, '#0284c7');
      winSky.addColorStop(0.7, '#38bdf8');
      winSky.addColorStop(1, '#fde68a');
    }
    ctx.fillStyle = winSky;
    ctx.fillRect(winX, winY, winW, winH);

    if (isNightWin) {
      ctx.fillStyle = '#f8fafc';
      for (let s = 0; s < 14; s++) {
        const sx = winX + seededRandom(s + 11) * winW;
        const sy = winY + seededRandom(s + 29) * winH * 0.72;
        ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(t * 3 + s));
        ctx.beginPath();
        ctx.arc(sx, sy, 1.1 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    const orbProg = isNightWin ? (cycle - 0.52) / 0.36 : ((cycle + 0.12) % 1) / 0.64;
    const orbX = winX + lerp(winW * 0.12, winW * 0.88, Math.max(0, Math.min(1, orbProg)));
    const orbY = winY + winH * 0.72 - Math.sin(Math.max(0, Math.min(1, orbProg)) * Math.PI) * winH * 0.52;
    ctx.fillStyle = isNightWin ? '#e2e8f0' : isSunsetWin ? '#fb923c' : '#fde047';
    ctx.beginPath();
    ctx.arc(orbX, orbY, (isNightWin ? 10 : 12) * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isNightWin ? '#0f172a' : '#1e293b';
    ctx.beginPath();
    ctx.moveTo(winX, winY + winH);
    ctx.lineTo(winX + winW * 0.35, winY + winH * 0.68);
    ctx.lineTo(winX + winW * 0.7, winY + winH * 0.8);
    ctx.lineTo(winX + winW, winY + winH * 0.62);
    ctx.lineTo(winX + winW, winY + winH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4 * scale;
    ctx.strokeRect(winX, winY, winW, winH);
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(winX + winW * 0.5, winY);
    ctx.lineTo(winX + winW * 0.5, winY + winH);
    ctx.moveTo(winX, winY + winH * 0.52);
    ctx.lineTo(winX + winW, winY + winH * 0.52);
    ctx.stroke();

    const wBeam = ctx.createLinearGradient(winX + winW * 0.5, winY + winH, winX + winW * 0.7, groundY);
    wBeam.addColorStop(0, isNightWin ? 'rgba(99, 102, 241, 0.16)' : isSunsetWin ? 'rgba(251, 146, 60, 0.2)' : 'rgba(253, 224, 71, 0.18)');
    wBeam.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = wBeam;
    ctx.beginPath();
    ctx.moveTo(winX, winY + winH);
    ctx.lineTo(winX + winW, winY + winH);
    ctx.lineTo(winX + winW + 55 * scale, groundY);
    ctx.lineTo(winX + 18 * scale, groundY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const benchX = W * 0.72 - camX * 0.35;
    const benchW = 135 * scale;
    const benchH = 42 * scale;
    ctx.save();
    ctx.fillStyle = '#334155';
    ctx.fillRect(benchX - benchW * 0.5, groundY - benchH - 58 * scale, benchW, 44 * scale);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2 * scale;
    for (let tl = 0; tl < 5; tl++) {
      const tx = benchX - benchW * 0.36 + tl * 22 * scale;
      const ty = groundY - benchH - 48 * scale;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx, ty + (14 + (tl % 2) * 6) * scale);
      ctx.stroke();
    }
    ctx.fillStyle = '#78350f';
    ctx.fillRect(benchX - benchW * 0.54, groundY - benchH, benchW * 1.08, 7 * scale);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(benchX - benchW * 0.46, groundY - benchH + 7 * scale, 7 * scale, benchH - 7 * scale);
    ctx.fillRect(benchX + benchW * 0.4, groundY - benchH + 7 * scale, 7 * scale, benchH - 7 * scale);
    ctx.restore();

    const lampX = W * 0.52 - camX * 0.22;
    const lampY = groundY - (isPortrait ? 205 : 178) * scale;
    ctx.save();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(lampX, -H * 0.2);
    ctx.lineTo(lampX, lampY);
    ctx.stroke();
    const lampCone = ctx.createLinearGradient(lampX, lampY, lampX, groundY);
    lampCone.addColorStop(0, 'rgba(251, 191, 36, 0.28)');
    lampCone.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = lampCone;
    ctx.beginPath();
    ctx.moveTo(lampX - 14 * scale, lampY + 6 * scale);
    ctx.lineTo(lampX + 14 * scale, lampY + 6 * scale);
    ctx.lineTo(lampX + 118 * scale, groundY);
    ctx.lineTo(lampX - 118 * scale, groundY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(lampX - 18 * scale, lampY + 7 * scale);
    ctx.lineTo(lampX + 18 * scale, lampY + 7 * scale);
    ctx.lineTo(lampX + 9 * scale, lampY - 4 * scale);
    ctx.lineTo(lampX - 9 * scale, lampY - 4 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(lampX, lampY + 7 * scale, 4.5 * scale, 0, Math.PI);
    ctx.fill();
    ctx.restore();

    const floorGrad = ctx.createLinearGradient(0, groundY, 0, H);
    floorGrad.addColorStop(0, '#272c38');
    floorGrad.addColorStop(1, '#0b0e16');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(-W * 0.35, groundY, W * 1.7, H * 0.65);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.25)';
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(-W * 0.35, groundY);
    ctx.lineTo(W * 1.35, groundY);
    ctx.stroke();

    const extAlpha = clamp(Number(extra?.exteriorAlpha) || 0, 0, 1);
    if (extAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = extAlpha;
      const houseW = W * 0.68;
      const houseH = (isPortrait ? 190 : 175) * scale;
      const hx = W * 0.5 - houseW * 0.5;
      const hy = groundY - houseH;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, hy + H * 0.35);
      ctx.fillRect(-W * 0.35, hy, hx + W * 0.35, houseH);
      ctx.fillRect(hx + houseW, hy, W * 1.35 - (hx + houseW), houseH);
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(hx - 24 * scale, hy + 4 * scale);
      ctx.lineTo(W * 0.5, hy - 54 * scale);
      ctx.lineTo(hx + houseW + 24 * scale, hy + 4 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#f5ce4e';
      ctx.lineWidth = 2 * scale;
      ctx.strokeRect(hx, hy, houseW, houseH);
      ctx.restore();
    }
    return;
  }

  if (sceneTheme === 'market') {
    // 2.5D Bustling Market / Bazaar Street with warm dusk sky, town silhouettes, striped stalls, lanterns & cobblestones
    const skyGrad = ctx.createLinearGradient(0, -H * 0.25, 0, groundY);
    skyGrad.addColorStop(0, '#1e2444');
    skyGrad.addColorStop(0.5, '#59334d');
    skyGrad.addColorStop(1, '#d97736');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);

    // Warm sun/horizon glow
    const sunX = W * 0.72 - camX * 0.04;
    const sunY = groundY - 120 * scale;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 8 * scale, sunX, sunY, 175 * scale);
    sunGlow.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
    sunGlow.addColorStop(0.45, 'rgba(251, 146, 60, 0.25)');
    sunGlow.addColorStop(1, 'rgba(217, 119, 54, 0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);

    // Distant town rooftops silhouette (parallax 0.14)
    const roofStep = Math.max(70, 96 * scale);
    const roofShift = ((camX * 0.14) % roofStep + roofStep) % roofStep;
    ctx.fillStyle = '#2b1e36';
    for (let x = -W * 0.35 - roofShift; x <= W * 1.35; x += roofStep) {
      const idx = Math.round((x + camX * 0.14) / roofStep);
      const bh = (65 + ((Math.abs(idx * 37) % 45))) * scale;
      ctx.fillRect(x, groundY - bh, roofStep * 0.92, bh);
      ctx.beginPath();
      ctx.moveTo(x - 4 * scale, groundY - bh);
      ctx.lineTo(x + roofStep * 0.46, groundY - bh - 22 * scale);
      ctx.lineTo(x + roofStep * 0.96, groundY - bh);
      ctx.closePath();
      ctx.fill();
    }

    // Parallax Market Stalls (striped awnings, wooden posts & crates)
    const stallStep = Math.max(150, 210 * scale);
    const stallShift = ((camX * 0.42) % stallStep + stallStep) % stallStep;
    const awningColors = [
      ['#b91c1c', '#fef3c7'],
      ['#0f766e', '#fde68a'],
      ['#c2410c', '#fffbeb'],
    ];
    for (let x = -W * 0.35 - stallShift; x <= W * 1.35; x += stallStep) {
      const idx = Math.abs(Math.round((x + camX * 0.42) / stallStep));
      const [c1, c2] = awningColors[idx % awningColors.length];
      const sw = 128 * scale;
      const sh = 74 * scale;
      const sx = x + 16 * scale;
      const sy = groundY - sh;

      // Stall back shadow
      ctx.fillStyle = '#1f1624';
      ctx.fillRect(sx + 6 * scale, sy + 12 * scale, sw - 12 * scale, sh - 12 * scale);

      // Wooden posts & counter
      ctx.fillStyle = '#78350f';
      ctx.fillRect(sx + 4 * scale, sy + 10 * scale, 6 * scale, sh - 10 * scale);
      ctx.fillRect(sx + sw - 10 * scale, sy + 10 * scale, 6 * scale, sh - 10 * scale);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(sx, groundY - 26 * scale, sw, 26 * scale);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(sx - 3 * scale, groundY - 29 * scale, sw + 6 * scale, 5 * scale);

      // Striped slanted awning
      const stripes = 6;
      const stripeW = sw / stripes;
      for (let s = 0; s < stripes; s++) {
        ctx.fillStyle = s % 2 === 0 ? c1 : c2;
        ctx.beginPath();
        ctx.moveTo(sx + s * stripeW, sy);
        ctx.lineTo(sx + (s + 1) * stripeW, sy);
        ctx.lineTo(sx + (s + 1) * stripeW - 4 * scale, sy + 20 * scale);
        ctx.lineTo(sx + s * stripeW - 4 * scale, sy + 20 * scale);
        ctx.closePath();
        ctx.fill();
      }

      // Hanging warm stall lantern
      const sway = Math.sin(t * 2.1 + idx) * 2.5 * scale;
      const lx = sx + sw * 0.5 + sway;
      const ly = sy + 27 * scale;
      const lGlow = ctx.createRadialGradient(lx, ly, 2 * scale, lx, ly, 26 * scale);
      lGlow.addColorStop(0, 'rgba(253, 224, 71, 0.85)');
      lGlow.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = lGlow;
      ctx.beginPath();
      ctx.arc(lx, ly, 26 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(lx, ly, 4 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cobblestone market ground
    const floorGrad = ctx.createLinearGradient(0, groundY, 0, H * 1.3);
    floorGrad.addColorStop(0, '#44333d');
    floorGrad.addColorStop(1, '#1e161d');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(-W * 0.35, groundY, W * 1.7, H * 0.65);

    ctx.strokeStyle = 'rgba(251, 191, 36, 0.14)';
    ctx.lineWidth = Math.max(1, 1.4 * scale);
    ctx.beginPath();
    ctx.moveTo(-W * 0.35, groundY);
    ctx.lineTo(W * 1.35, groundY);
    ctx.stroke();

    const cobbleStep = Math.max(24, 34 * scale);
    const cobbleShift = ((camX * 0.9) % cobbleStep + cobbleStep) % cobbleStep;
    ctx.fillStyle = 'rgba(255, 243, 214, 0.08)';
    for (let x = -W * 0.35 - cobbleShift; x <= W * 1.35; x += cobbleStep) {
      ctx.beginPath();
      ctx.ellipse(x, groundY + 12 * scale, 11 * scale, 4 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    drawBackgroundPeople(ctx, metrics, t, camX, 'market');
    return;
  }

  if (sceneTheme === 'mountain') {
    const bg = ctx.createLinearGradient(0, -H * 0.25, 0, groundY);
    bg.addColorStop(0, '#0b1026');
    bg.addColorStop(0.55, '#1e2948');
    bg.addColorStop(1, '#3b2b4a');
    ctx.fillStyle = bg;
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);

    // Horizon warm sunrise / dusk rim glow for crisp 2.5D silhouette separation
    const hGlow = ctx.createLinearGradient(0, groundY - 95 * scale, 0, groundY);
    hGlow.addColorStop(0, 'rgba(251, 146, 60, 0)');
    hGlow.addColorStop(1, 'rgba(251, 146, 60, 0.26)');
    ctx.fillStyle = hGlow;
    ctx.fillRect(-W * 0.35, groundY - 95 * scale, W * 1.7, 95 * scale);

    const drawPeak = (par, baseH, amp, col, seedOff) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-W * 0.35, groundY);
      for (let x = -W * 0.35; x <= W * 1.35; x += 38) {
        const wx = x + camX * par;
        const h = baseH + Math.abs(Math.sin(wx * 0.007 + seedOff)) * amp + Math.cos(wx * 0.017 + seedOff) * (amp * 0.35);
        ctx.lineTo(x, groundY - h);
      }
      ctx.lineTo(W * 1.35, groundY);
      ctx.closePath();
      ctx.fill();
    };
    drawPeak(0.12, H * 0.28, 65 * scale, '#172038', 0.8);
    drawPeak(0.28, H * 0.16, 42 * scale, '#0f172a', 3.4);

    const floor = ctx.createLinearGradient(0, groundY, 0, H);
    floor.addColorStop(0, '#1e293b');
    floor.addColorStop(1, '#090d16');
    ctx.fillStyle = floor;
    ctx.fillRect(-W * 0.35, groundY, W * 1.7, H * 0.65);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(-W * 0.35, groundY);
    ctx.lineTo(W * 1.35, groundY);
    ctx.stroke();
    return;
  }

  // 1. Sky gradient (full viewport + zoom overshoot so zoomed-out frames never leave black borders)
  const skyGrad = ctx.createLinearGradient(0, -H * 0.25, 0, groundY);
  skyGrad.addColorStop(0, palette.skyTop);
  skyGrad.addColorStop(0.55, palette.skyMid);
  skyGrad.addColorStop(1, palette.skyBot);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);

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

  // Soft animated volumetric sun/moon light shafts (breathes & sweeps gently)
  ctx.save();
  const beamSweep = Math.sin(t * 0.48) * W * 0.055;
  const beamPulse = 0.24 + 0.08 * Math.sin(t * 0.85);
  const beamGrad = ctx.createLinearGradient(moonX, moonY, moonX - W * 0.35 + beamSweep, groundY);
  beamGrad.addColorStop(0, palette.moonGlow);
  beamGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.05)');
  beamGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.globalAlpha = beamPulse;
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(moonX - 18 * scale, moonY + 12 * scale);
  ctx.lineTo(moonX + 20 * scale, moonY + 12 * scale);
  ctx.lineTo(moonX - W * 0.12 + beamSweep, groundY);
  ctx.lineTo(moonX - W * 0.48 + beamSweep, groundY);
  ctx.closePath();
  ctx.fill();

  ctx.globalAlpha = beamPulse * 0.55;
  ctx.beginPath();
  ctx.moveTo(moonX - 8 * scale, moonY + 16 * scale);
  ctx.lineTo(moonX + 10 * scale, moonY + 16 * scale);
  ctx.lineTo(moonX + W * 0.08 - beamSweep * 0.6, groundY);
  ctx.lineTo(moonX - W * 0.06 - beamSweep * 0.6, groundY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 3a. Living sky wildlife: flapping night bats in dark/horror woods, soaring birds in calm/fantasy skies
  ctx.save();
  const isNightBats = mood === 'horror' || mood === 'rainy_streetlamp';
  const flyerCount = isNightBats ? 5 : 4;
  for (let i = 0; i < flyerCount; i++) {
    const speed = (isNightBats ? 34 : 22) + (i % 3) * 8;
    const fx = (((W * 1.25 - ((t * speed + i * 165) % (W * 1.4))) + W * 1.4) % (W * 1.4)) - W * 0.2;
    const fy = H * (0.14 + (i % 4) * 0.065) + Math.sin(t * 2.2 + i * 1.9) * 8 * scale;
    const flap = Math.sin(t * (isNightBats ? 12.5 : 6.2) + i * 1.7) * (isNightBats ? 5.5 : 3.8) * scale;
    const wingW = (isNightBats ? 9 : 11) * scale;
    ctx.strokeStyle = isNightBats ? 'rgba(15, 23, 42, 0.85)' : 'rgba(203, 213, 225, 0.55)';
    ctx.lineWidth = (isNightBats ? 2.0 : 1.5) * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fx - wingW, fy - flap);
    ctx.quadraticCurveTo(fx - wingW * 0.45, fy - flap * 0.6 - 2 * scale, fx, fy);
    ctx.quadraticCurveTo(fx + wingW * 0.45, fy - flap * 0.6 - 2 * scale, fx + wingW, fy - flap);
    ctx.stroke();
  }
  ctx.restore();

  // 3b. Drifting 2.5D sky clouds / mist bands
  ctx.save();
  const cloudStep = 190 * scale;
  const cloudOff = -(((camX * 0.08) + t * 12 * scale) % cloudStep);
  ctx.fillStyle = mood === 'horror' ? 'rgba(148, 163, 184, 0.08)' : 'rgba(226, 232, 240, 0.11)';
  for (let i = -2; i < Math.ceil(W / cloudStep) + 3; i++) {
    const cx = i * cloudStep + cloudOff;
    const cy = H * (0.14 + seededRandom(i + 13) * 0.16);
    const cw = (75 + seededRandom(i + 23) * 55) * scale;
    const ch = (14 + seededRandom(i + 31) * 10) * scale;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.35, cy - ch * 0.35, cw * 0.55, ch * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 4. Parallax hills (extended beyond viewport bounds with rim-lit ridges)
  const drawMountainLayer = (parallax, baseH, amp, color, seedOff, rimColor) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-W * 0.35, groundY);
    for (let x = -W * 0.35; x <= W * 1.35; x += 36) {
      const wx = x + camX * parallax;
      const h = baseH + Math.sin(wx * 0.008 + seedOff) * amp + Math.cos(wx * 0.019 + seedOff) * (amp * 0.45);
      ctx.lineTo(x, groundY - h);
    }
    ctx.lineTo(W * 1.35, groundY);
    ctx.closePath();
    ctx.fill();

    if (rimColor) {
      ctx.save();
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      for (let x = -W * 0.35; x <= W * 1.35; x += 36) {
        const wx = x + camX * parallax;
        const h = baseH + Math.sin(wx * 0.008 + seedOff) * amp + Math.cos(wx * 0.019 + seedOff) * (amp * 0.45);
        if (x === -W * 0.35) ctx.moveTo(x, groundY - h);
        else ctx.lineTo(x, groundY - h);
      }
      ctx.stroke();
      ctx.restore();
    }
  };
  drawMountainLayer(0.14, H * 0.25, 36 * scale, palette.mountainFar, 1.2, 'rgba(255, 255, 255, 0.08)');
  drawMountainLayer(0.26, H * 0.17, 28 * scale, palette.mountainNear, 4.7, 'rgba(255, 255, 255, 0.12)');

  // Subtle distant weathered ruin monoliths & shattered arches (depth storytelling)
  ctx.save();
  ctx.fillStyle = palette.treeFar;
  ctx.globalAlpha = 0.48;
  const ruinStep = 230 * scale;
  const ruinOff = -((camX * 0.24) % ruinStep);
  for (let i = -3; i < Math.ceil(W / ruinStep) + 4; i++) {
    const rx = i * ruinStep + ruinOff + 40 * scale;
    const rh = (42 + seededRandom(i + 83) * 44) * scale;
    ctx.fillRect(rx, groundY - rh, 12 * scale, rh);
    ctx.fillRect(rx + 28 * scale, groundY - rh * 0.72, 10 * scale, rh * 0.72);
    ctx.fillRect(rx - 4 * scale, groundY - rh - 5 * scale, 22 * scale, 6 * scale);
  }
  ctx.restore();

  // 5. Parallax trees (pine silhouettes or gnarled horror branches across overshoot margin)
  const drawTreeLayer = (parallax, spacing, heightScale, color, withTrunk) => {
    const step = spacing * scale;
    const offset = -((camX * parallax) % step);
    for (let i = -4; i < Math.ceil(W / step) + 6; i++) {
      const tx = i * step + offset;
      const id = Math.floor((camX * parallax + i * step) / step);
      const h = (85 + seededRandom(id + 11) * 75) * heightScale * scale;
      const w = (30 + seededRandom(id + 29) * 18) * heightScale * scale;

      if (withTrunk) {
        ctx.fillStyle = palette.treeTrunk;
        ctx.beginPath();
        ctx.moveTo(tx - 5.5 * scale, groundY);
        ctx.lineTo(tx - 2.5 * scale, groundY - h * 0.42);
        ctx.lineTo(tx + 2.5 * scale, groundY - h * 0.42);
        ctx.lineTo(tx + 5.5 * scale, groundY);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fillRect(tx - 1.8 * scale, groundY - h * 0.38, 2 * scale, h * 0.36);
      }

      ctx.fillStyle = color;
      if (mood === 'horror') {
        ctx.strokeStyle = color;
        ctx.lineCap = 'round';
        ctx.lineWidth = (withTrunk ? 5.2 : 3.6) * scale;
        ctx.beginPath();
        ctx.moveTo(tx, groundY);
        ctx.quadraticCurveTo(tx + 3 * scale, groundY - h * 0.38, tx - 2 * scale, groundY - h * 0.78);
        ctx.stroke();

        ctx.lineWidth = (withTrunk ? 3.2 : 2.2) * scale;
        ctx.beginPath();
        ctx.moveTo(tx, groundY - h * 0.42);
        ctx.quadraticCurveTo(tx - w * 0.35, groundY - h * 0.56, tx - w * 0.68, groundY - h * 0.72);
        ctx.moveTo(tx - 1 * scale, groundY - h * 0.55);
        ctx.quadraticCurveTo(tx + w * 0.3, groundY - h * 0.66, tx + w * 0.62, groundY - h * 0.82);
        ctx.moveTo(tx - 2 * scale, groundY - h * 0.68);
        ctx.lineTo(tx - w * 0.32, groundY - h * 0.88);
        ctx.stroke();

        // Perched glowing-eyed night owl on select gnarled branches
        if (withTrunk && Math.abs(id) % 3 === 1) {
          const ox = tx - w * 0.44;
          const oy = groundY - h * 0.64;
          const owlTilt = Math.sin(t * 1.4 + id) * 0.12;
          const owlBlink = ((t + id * 0.7) % 4.4) > 4.22;
          ctx.save();
          ctx.translate(ox, oy);
          ctx.rotate(owlTilt);
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.ellipse(0, -4 * scale, 4.2 * scale, 6.0 * scale, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(0, -10.5 * scale, 3.6 * scale, 0, Math.PI * 2);
          ctx.fill();
          if (!owlBlink) {
            ctx.fillStyle = '#fde047';
            ctx.beginPath();
            ctx.arc(-1.4 * scale, -10.8 * scale, 0.9 * scale, 0, Math.PI * 2);
            ctx.arc(1.4 * scale, -10.8 * scale, 0.9 * scale, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      } else {
        const gust = Math.sin(t * 1.15 + id * 0.9) * (2.6 * heightScale * scale);
        for (let tier = 0; tier < 3; tier++) {
          const ty = groundY - h * (0.28 + tier * 0.22);
          const tw = w * (1 - tier * 0.22);
          const th = h * 0.38;
          const tierSway = gust * (0.45 + tier * 0.35);
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(tx + tierSway, ty - th);
          ctx.lineTo(tx - tw + tierSway * 0.25, ty);
          ctx.lineTo(tx + tw + tierSway * 0.25, ty);
          ctx.closePath();
          ctx.fill();

          // 2.5D sunlit/moonlit right-side facet
          ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
          ctx.beginPath();
          ctx.moveTo(tx + tierSway, ty - th);
          ctx.lineTo(tx + tierSway * 0.25, ty);
          ctx.lineTo(tx + tw + tierSway * 0.25, ty);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  };
  drawTreeLayer(0.38, 72, 0.95, palette.treeFar, false);
  drawTreeLayer(0.68, 122, 1.25, palette.treeMid, true);

  // 5b. Glowing 2.5D roadside trail lanterns / rune posts (0.78x parallax)
  ctx.save();
  const postStep = 210 * scale;
  const postOff = -((camX * 0.78) % postStep);
  const lanternHex = mood === 'fantasy' ? '#38bdf8' : mood === 'horror' ? '#fb923c' : '#fbbf24';
  for (let i = -2; i < Math.ceil(W / postStep) + 3; i++) {
    const px = i * postStep + postOff + 65 * scale;
    const postH = 38 * scale;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(px - 2 * scale, groundY - postH, 4 * scale, postH);
    ctx.fillRect(px - 2 * scale, groundY - postH, 10 * scale, 2.5 * scale);

    const lx = px + 7 * scale;
    const ly = groundY - postH + 6 * scale;
    const flicker = 0.8 + 0.2 * Math.sin(t * 4.5 + i * 2.1);
    const lGlow = ctx.createRadialGradient(lx, ly, 1 * scale, lx, ly, 26 * scale);
    lGlow.addColorStop(0, lanternHex);
    lGlow.addColorStop(0.35, mood === 'fantasy' ? 'rgba(56, 189, 248, 0.28)' : 'rgba(251, 191, 36, 0.26)');
    lGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = flicker * 0.75;
    ctx.fillStyle = lGlow;
    ctx.beginPath();
    ctx.arc(lx, ly, 26 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.roundRect(lx - 2.5 * scale, ly - 3.5 * scale, 5 * scale, 7 * scale, 1.5 * scale);
    ctx.fill();
  }
  ctx.restore();

  // 6. Ground-hugging volumetric mist & crisp horizon separation glow (makes characters pop cleanly!)
  const fogGrad = ctx.createLinearGradient(0, groundY - 82 * scale, 0, groundY + 14 * scale);
  fogGrad.addColorStop(0, 'rgba(0,0,0,0)');
  fogGrad.addColorStop(0.55, mood === 'fantasy' ? 'rgba(56, 189, 248, 0.12)' : 'rgba(245, 206, 78, 0.11)');
  fogGrad.addColorStop(1, palette.fogColor);
  ctx.fillStyle = fogGrad;
  ctx.fillRect(-W * 0.35, groundY - 82 * scale, W * 1.7, 96 * scale);

  // Drifting 2.5D mist wisps moving across midground
  ctx.save();
  for (let m = 0; m < 4; m++) {
    const mStep = W * 0.72;
    const mx = ((m * mStep * 0.48 - camX * 0.42 - t * (10 + m * 3) * scale) % (W * 1.4)) - W * 0.2;
    const my = groundY - (14 + (m % 2) * 18) * scale;
    const mw = (88 + (m % 3) * 32) * scale;
    const wispGrad = ctx.createRadialGradient(mx, my, 4 * scale, mx, my, mw);
    wispGrad.addColorStop(0, mood === 'fantasy' ? 'rgba(125, 211, 252, 0.14)' : 'rgba(226, 232, 240, 0.11)');
    wispGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = wispGrad;
    ctx.beginPath();
    ctx.ellipse(mx, my, mw, 16 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 7. Forest floor, 2.5D receding perspective grid lines & path (full viewport + overshoot bleed)
  const groundGrad = ctx.createLinearGradient(0, groundY, 0, H);
  groundGrad.addColorStop(0, palette.groundTop);
  groundGrad.addColorStop(1, palette.groundBot);
  ctx.fillStyle = groundGrad;
  ctx.fillRect(-W * 0.35, groundY, W * 1.7, H * 0.65);

  ctx.fillStyle = palette.pathColor;
  ctx.fillRect(-W * 0.35, groundY - 4 * scale, W * 1.7, 22 * scale);

  // Textured 2.5D trail stepping stones & soil grain
  ctx.save();
  const cobStep = 44 * scale;
  const cobOff = -((camX * 0.96) % cobStep);
  for (let i = -2; i < Math.ceil(W / cobStep) + 4; i++) {
    const cx = i * cobStep + cobOff + seededRandom(i + 19) * 10 * scale;
    const cy = groundY + (2 + seededRandom(i + 37) * 9) * scale;
    const cw = (10 + seededRandom(i + 43) * 10) * scale;
    const ch = (3 + seededRandom(i + 53) * 2.5) * scale;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.lineWidth = 1 * scale;
    ctx.stroke();
  }
  ctx.restore();

  // Subtle 2.5D ground horizon rim & receding perspective streaks
  ctx.save();
  ctx.strokeStyle = mood === 'fantasy' ? 'rgba(56, 189, 248, 0.24)' : 'rgba(245, 206, 78, 0.2)';
  ctx.lineWidth = 1.5 * scale;
  ctx.beginPath();
  ctx.moveTo(-W * 0.35, groundY);
  ctx.lineTo(W * 1.35, groundY);
  ctx.stroke();

  const pStep = 74 * scale;
  const pOff = -((camX * 0.95) % pStep);
  ctx.globalAlpha = 0.22;
  for (let i = -2; i < Math.ceil(W / pStep) + 4; i++) {
    const gx = i * pStep + pOff;
    const flareX = (gx - W * 0.5) * 1.55 + W * 0.5;
    ctx.beginPath();
    ctx.moveTo(gx, groundY);
    ctx.lineTo(flareX, H);
    ctx.stroke();
  }
  ctx.restore();

  // Sculpted trail rocks & stones with 2.5D rim highlight along forest floor
  ctx.save();
  for (let i = -1; i < 16; i++) {
    const step = 96 * scale;
    const rx = i * step - ((camX * 0.82) % step) + seededRandom(i + 61) * 32 * scale;
    const rw = (5 + seededRandom(i + 71) * 7) * scale;
    const rh = rw * 0.55;
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(rx, groundY + 4 * scale, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 0.9 * scale;
    ctx.beginPath();
    ctx.arc(rx, groundY + 4 * scale, rw * 0.75, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  }
  ctx.restore();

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
    ctx.moveTo(gx + 1 * scale, groundY);
    ctx.lineTo(gx + 7 * scale + sway * 0.9, groundY - 6.5 * scale);
    ctx.stroke();
  }
  ctx.restore();

  if (extra?.environmentState && typeof extra.environmentState === 'object') {
    drawEnvironmentStateOverlay(ctx, metrics, t, extra.environmentState);
  }
}

export function drawEnvironmentStateOverlay(ctx, metrics, t, envState) {
  if (!ctx || !envState || typeof envState !== 'object') return;
  const { width: W, height: H, groundY, scale } = metrics;
  ctx.save();
  if (typeof envState.skyTint === 'string' && envState.skyTint.trim()) {
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = envState.skyTint.trim();
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, groundY + H * 0.35);
  }
  if (envState.ambientBrightness !== undefined && envState.ambientBrightness < 0.95) {
    const dim = clamp(1 - Number(envState.ambientBrightness), 0, 0.85);
    ctx.globalAlpha = dim * 0.72;
    ctx.fillStyle = '#03050c';
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);
  }
  if (envState.sunVisible === false) {
    // Eclipse corona silhouette in upper sky
    const sx = W * 0.72;
    const sy = H * 0.2;
    const rg = ctx.createRadialGradient(sx, sy, 10 * scale, sx, sy, 32 * scale);
    rg.addColorStop(0, '#020308');
    rg.addColorStop(0.55, '#020308');
    rg.addColorStop(0.75, 'rgba(148, 163, 184, 0.22)');
    rg.addColorStop(1, 'rgba(2, 3, 8, 0)');
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(sx, sy, 32 * scale, 0, Math.PI * 2);
    ctx.fill();
  } else if (envState.sunVisible === true) {
    const sx = W * 0.72;
    const sy = H * 0.2;
    const pulse = 1 + Math.sin(t * 2.5) * 0.08;
    const rg = ctx.createRadialGradient(sx, sy, 4 * scale, sx, sy, 46 * scale * pulse);
    rg.addColorStop(0, 'rgba(254, 249, 195, 0.98)');
    rg.addColorStop(0.35, 'rgba(253, 224, 71, 0.72)');
    rg.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(sx, sy, 46 * scale * pulse, 0, Math.PI * 2);
    ctx.fill();
  }
  if (envState.weatherMode === 'snow' || envState.weatherMode === 'rain') {
    const count = Math.round(clamp(envState.weatherIntensity ?? 0.6, 0.1, 1.5) * 28);
    ctx.globalAlpha = 0.55;
    if (envState.weatherMode === 'snow') {
      ctx.fillStyle = '#e0f2fe';
      for (let i = 0; i < count; i++) {
        const fx = ((seededRandom(i * 11 + 1) * W * 1.2 + Math.sin(t * 1.4 + i) * 14 * scale) % W + W) % W;
        const fy = (seededRandom(i * 17 + 3) * H + t * 42 * scale) % Math.max(40, groundY);
        ctx.beginPath();
        ctx.arc(fx, fy, 1.8 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = '#93c5fd';
      ctx.lineWidth = 1.2 * scale;
      for (let i = 0; i < count; i++) {
        const rx = (seededRandom(i * 13 + 2) * W + t * 90) % W;
        const ry = (seededRandom(i * 19 + 5) * H + t * 320) % Math.max(40, groundY);
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 4 * scale, ry + 13 * scale);
        ctx.stroke();
      }
    }
  }
  if (Number(envState.quakeIntensity) > 0.05 || Number(envState.debrisIntensity) > 0.05) {
    const qAmt = clamp(envState.quakeIntensity ?? envState.debrisIntensity ?? 0.6, 0, 1.4);
    const dAmt = clamp(envState.debrisIntensity ?? qAmt, 0, 1.4);
    // Ground fissures & shaking/tilting crumbling building blocks
    ctx.globalAlpha = 0.68 * Math.min(1, qAmt + 0.25);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.0 * scale;
    for (let f = 0; f < 4; f++) {
      const fx = W * (0.14 + f * 0.23);
      ctx.beginPath();
      ctx.moveTo(fx, groundY);
      ctx.lineTo(fx - 7 * scale, groundY + 12 * scale);
      ctx.lineTo(fx + 5 * scale, groundY + 24 * scale);
      ctx.stroke();
    }
    // Tilting collapsing building silhouettes on horizon edges
    const shakeOff = Math.sin(t * 28) * 3.5 * scale * qAmt;
    for (let b = 0; b < 3; b++) {
      const bx = b === 0 ? W * 0.08 : b === 1 ? W * 0.82 : W * 0.64;
      const bw = (32 + b * 9) * scale;
      const bh = (68 + (b % 2) * 28) * scale;
      ctx.save();
      ctx.translate(bx + shakeOff, groundY);
      ctx.rotate((b % 2 === 0 ? -1 : 1) * 0.09 * dAmt);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(-bw * 0.5, -bh, bw, bh);
      ctx.restore();
    }
    // Falling concrete debris & rising dust plumes
    const debrisCount = Math.round(14 * dAmt);
    for (let d = 0; d < debrisCount; d++) {
      const dx = (seededRandom(d * 23 + 7) * W * 0.9 + W * 0.05 + Math.sin(t * 2 + d) * 6 * scale);
      const dy = ((seededRandom(d * 29 + 11) * groundY * 0.75 + t * (125 + d * 11) * scale) % Math.max(40, groundY));
      const sz = (2.6 + (d % 4) * 1.4) * scale;
      ctx.fillStyle = d % 2 === 0 ? 'rgba(100, 116, 139, 0.85)' : 'rgba(51, 65, 85, 0.88)';
      ctx.fillRect(dx, dy, sz, sz * 0.8);
    }
    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    for (let c = 0; c < 5; c++) {
      const cx = W * (0.12 + c * 0.19) + Math.sin(t * 1.6 + c) * 8 * scale;
      const cy = groundY - (8 + (c % 2) * 6) * scale;
      ctx.beginPath();
      ctx.arc(cx, cy, (18 + c * 4) * scale * dAmt, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawEnvironmentForeground(ctx, metrics, t, camX, palette, mood, sceneTheme = 'forest') {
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

  // Foreground 2.5D framing silhouettes tailored to active sceneTheme (1.45x parallax)
  ctx.save();
  ctx.fillStyle = 'rgba(5, 7, 12, 0.84)';
  if (sceneTheme === 'market' || sceneTheme === 'workshop') {
    const crateStep = 240 * scale;
    const crateOff = -((camX * 1.45) % crateStep);
    for (let i = -1; i < Math.ceil(W / crateStep) + 2; i++) {
      const fx = i * crateStep + crateOff;
      ctx.fillRect(fx, H - 24 * scale, 34 * scale, 24 * scale);
      ctx.beginPath();
      ctx.ellipse(fx + 44 * scale, H - 6 * scale, 14 * scale, 12 * scale, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }
  } else if (sceneTheme === 'arena') {
    ctx.fillStyle = 'rgba(8, 10, 18, 0.72)';
    ctx.fillRect(0, H - 14 * scale, W, 14 * scale);
  } else if (sceneTheme === 'cyber') {
    const postStep = 190 * scale;
    const postOff = -((camX * 1.45) % postStep);
    ctx.fillStyle = 'rgba(4, 7, 18, 0.85)';
    for (let i = -1; i < Math.ceil(W / postStep) + 2; i++) {
      const fx = i * postStep + postOff;
      ctx.fillRect(fx, H - 32 * scale, 8 * scale, 32 * scale);
    }
  } else {
    const fgStep = 58 * scale;
    const fgOff = -((camX * 1.45) % fgStep);
    for (let i = -2; i < Math.ceil(W / fgStep) + 3; i++) {
      const fx = i * fgStep + fgOff + seededRandom(i + 41) * 18 * scale;
      const bladeH = (22 + seededRandom(i + 73) * 26) * scale;
      const sway = Math.sin(t * 2.2 + i * 1.1) * 5.5 * scale;
      ctx.beginPath();
      ctx.moveTo(fx - 3.5 * scale, H);
      ctx.quadraticCurveTo(fx + sway * 0.5, H - bladeH * 0.55, fx + sway, H - bladeH);
      ctx.quadraticCurveTo(fx + 3.5 * scale + sway * 0.4, H - bladeH * 0.5, fx + 4 * scale, H);
      ctx.closePath();
      ctx.fill();

      if (i % 3 === 0) {
        ctx.beginPath();
        ctx.ellipse(fx + 14 * scale, H - 2 * scale, 16 * scale, 10 * scale, 0, Math.PI, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();

  // Mood-matched vignette (extended full bleed)
  const vig = ctx.createRadialGradient(
    W / 2,
    H / 2,
    Math.min(W, H) * 0.35,
    W / 2,
    H / 2,
    Math.max(W, H) * 0.85
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, palette.vignetteColor);
  ctx.fillStyle = vig;
  ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);
}

/**
 * Progressive motorcycle / Bullet build stand renderer for workshop stories.
 */
export function drawProgressiveBike(ctx, x, groundY, scale, t, buildProgress = 1, isWorking = false) {
  const prog = clamp(buildProgress, 0.1, 1);
  ctx.save();
  ctx.translate(x, groundY);

  // Stand shadow
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.ellipse(0, 1.5 * scale, 42 * scale, 5.5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wheels (present from start)
  for (const wx of [-24 * scale, 24 * scale]) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5.5 * scale;
    ctx.beginPath();
    ctx.arc(wx, -13 * scale, 12 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.arc(wx, -13 * scale, 8 * scale, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Chassis frame & fork
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3.2 * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-24 * scale, -13 * scale);
  ctx.lineTo(-4 * scale, -26 * scale);
  ctx.lineTo(14 * scale, -29 * scale);
  ctx.lineTo(24 * scale, -13 * scale);
  ctx.moveTo(-4 * scale, -26 * scale);
  ctx.lineTo(2 * scale, -14 * scale);
  ctx.lineTo(14 * scale, -29 * scale);
  ctx.stroke();

  // Engine block & exhaust (stage >= 0.35)
  if (prog >= 0.35) {
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.roundRect(-9 * scale, -24 * scale, 17 * scale, 13 * scale, 3 * scale);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.6 * scale;
    ctx.beginPath();
    ctx.moveTo(2 * scale, -14 * scale);
    ctx.lineTo(-28 * scale, -10 * scale);
    ctx.stroke();
  }

  // Fuel tank, seat, handlebars & glowing headlight (stage >= 0.65)
  if (prog >= 0.65) {
    const tankGrad = ctx.createLinearGradient(0, -35 * scale, 18 * scale, -23 * scale);
    tankGrad.addColorStop(0, '#f59e0b');
    tankGrad.addColorStop(1, '#92400e');
    ctx.fillStyle = tankGrad;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.roundRect(-2 * scale, -34 * scale, 18 * scale, 9 * scale, 4 * scale);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-18 * scale, -31 * scale, 15 * scale, 5 * scale, 2 * scale);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    ctx.moveTo(14 * scale, -29 * scale);
    ctx.lineTo(10 * scale, -39 * scale);
    ctx.stroke();
    if (prog >= 0.9) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(21 * scale, -28 * scale, 3.6 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Welding / wrench spark bursts while working
  if (isWorking) {
    for (let i = 0; i < 6; i++) {
      const spProg = ((t * 3.8 + i * 0.17) % 1);
      const ang = -Math.PI * 0.8 + i * 0.45 + Math.sin(t * 7 + i) * 0.2;
      const sx = 2 * scale + Math.cos(ang) * spProg * 22 * scale;
      const sy = -22 * scale + Math.sin(ang) * spProg * 18 * scale;
      ctx.globalAlpha = 1 - spProg;
      ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#fb923c';
      ctx.beginPath();
      ctx.arc(sx, sy, 1.8 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawLightweightCrowdActor(ctx, x, groundY, scale, t, action = 'panic', facing = 'right', seed = 1) {
  ctx.save();
  ctx.translate(x, groundY);
  if (facing === 'left') ctx.scale(-1, 1);
  const isPanic = /panic|run|flee|look/i.test(String(action));
  const bob = isPanic ? Math.abs(Math.sin(t * 7.5 + seed * 1.7)) * 3 * scale : Math.sin(t * 2 + seed) * 1.1 * scale;
  const s = 0.72 * scale;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 1.2 * s, 9 * s, 2.8 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.4 * s;
  // Legs
  const stride = isPanic ? Math.sin(t * 9 + seed) * 6 * s : 2 * s;
  ctx.beginPath();
  ctx.moveTo(-2 * s, -20 * s - bob);
  ctx.lineTo(-3 * s - stride, 0);
  ctx.moveTo(2 * s, -20 * s - bob);
  ctx.lineTo(3 * s + stride, 0);
  ctx.stroke();
  // Torso & head
  ctx.beginPath();
  ctx.roundRect(-5 * s, -42 * s - bob, 10 * s, 22 * s, 4 * s);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -49 * s - bob, 5.2 * s, 0, Math.PI * 2);
  ctx.fill();
  // Raised arms when panicking or looking up at sky
  ctx.beginPath();
  ctx.moveTo(2 * s, -38 * s - bob);
  ctx.lineTo(9 * s, isPanic ? -52 * s - bob : -28 * s - bob);
  ctx.stroke();
  ctx.restore();
}

export function drawLightweightCarActor(ctx, x, groundY, scale, t, action = 'drive', facing = 'right') {
  ctx.save();
  ctx.translate(x, groundY);
  if (facing === 'left') ctx.scale(-1, 1);
  const isCrashed = /crash|wreck|tilt/i.test(String(action));
  if (isCrashed) ctx.rotate(-0.18);
  const s = scale;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 1.5 * s, 26 * s, 4 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.roundRect(-24 * s, -18 * s, 48 * s, 13 * s, 4 * s);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.roundRect(-14 * s, -27 * s, 26 * s, 10 * s, 3 * s);
  ctx.fill();
  ctx.stroke();
  // Headlight beam
  if (!isCrashed) {
    ctx.fillStyle = 'rgba(253, 224, 71, 0.35)';
    ctx.beginPath();
    ctx.moveTo(24 * s, -12 * s);
    ctx.lineTo(54 * s, -18 * s);
    ctx.lineTo(54 * s, -2 * s);
    ctx.closePath();
    ctx.fill();
  } else if (Math.sin(t * 8) > 0) {
    ctx.fillStyle = 'rgba(249, 115, 22, 0.65)';
    ctx.beginPath();
    ctx.arc(14 * s, -19 * s, 4.5 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // Wheels
  ctx.fillStyle = '#090b10';
  for (const wx of [-14 * s, 14 * s]) {
    ctx.beginPath();
    ctx.arc(wx, -4 * s, 5.2 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
