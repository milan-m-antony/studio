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

function drawCutoutSculptedCloud(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = 'rgba(226, 214, 198, 0.88)';
  ctx.beginPath();
  ctx.roundRect(-165, -18, 330, 56, 28);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 253, 248, 0.96)';
  [
    [-95, -15, 58],
    [-25, -45, 76],
    [58, -32, 65],
    [118, -10, 48],
  ].forEach(([px, py, pr]) => {
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

function drawCutoutDetailedMesa(ctx, pts, sunCol, shadowCol, syMin, syMax) {
  ctx.fillStyle = sunCol;
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 3;
  ctx.beginPath();
  pts.forEach(([px, py], idx) => ctx[idx === 0 ? 'moveTo' : 'lineTo'](px, py));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = shadowCol;
  ctx.beginPath();
  const midX = (pts[1][0] + pts[2][0]) * 0.5;
  ctx.moveTo(midX, pts[1][1]);
  ctx.lineTo(pts[2][0], pts[2][1]);
  ctx.lineTo(pts[3][0], pts[3][1]);
  ctx.lineTo(midX + 35, pts[0][1]);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(69, 26, 3, 0.25)';
  ctx.lineWidth = 4;
  for (let sy = syMin; sy < syMax; sy += 38) {
    ctx.beginPath();
    ctx.moveTo(-300, sy);
    ctx.lineTo(1500, sy + 6);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 2.5D Cutout / Multiplane 1-point perspective 3D environment:
 * Gradient sky + warm horizon glow + sculpted drifting clouds + atmospheric mountain ridges +
 * directional mesas + converging vanishing-point dirt road/boardwalks + angled side buildings.
 */
export function drawCutoutPerspectiveBackdrop(
  ctx,
  metrics,
  t = 0,
  camX = 0,
  mood = 'western_sunset',
  sceneTheme = 'western',
  extra = null
) {
  const { width: W, height: H, isPortrait } = metrics;
  const uScale = isPortrait ? W / 1080 : H / 1080;
  const showChurch = extra?.showChurch !== false;
  const scrollSpeed = Number(extra?.scrollSpeed) || 0;
  const isNightOrHorror = mood === 'horror' || mood === 'rainy_streetlamp' || mood === 'night';
  const camOffset = camX * 0.4;

  ctx.save();
  // Map all coordinates cleanly into a virtual 1080x1920 perspective stage scaled edge-to-edge
  const vW = isPortrait ? 1080 : Math.round((W / H) * 1920);
  const vH = 1920;
  ctx.scale(W / vW, H / vH);
  const cxShift = (vW - 1080) * 0.5;
  ctx.translate(cxShift, 0);

  if (sceneTheme === 'city_street' || sceneTheme === 'city') {
    const skyUrban = ctx.createLinearGradient(0, -300, 0, 1120);
    skyUrban.addColorStop(0, isNightOrHorror ? '#0f172a' : '#2563eb');
    skyUrban.addColorStop(0.6, isNightOrHorror ? '#1e293b' : '#60a5fa');
    skyUrban.addColorStop(1, isNightOrHorror ? '#334155' : '#dbeafe');
    ctx.fillStyle = skyUrban;
    ctx.fillRect(-900, -700, vW + 1800, vH + 1400);
    // Perspective asphalt avenue & sidewalk curbs with dark toon seams
    ctx.fillStyle = '#334155';
    ctx.fillRect(-900, 1080, vW + 1800, vH + 400);
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-400, 1080);
    ctx.lineTo(290, 1080);
    ctx.lineTo(-10, vH + 200);
    ctx.lineTo(-400, vH + 200);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(1480, 1080);
    ctx.lineTo(790, 1080);
    ctx.lineTo(1090, vH + 200);
    ctx.lineTo(1480, vH + 200);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Side toon-inked city blocks + manhole lid on street
    [
      [-60, 420, 260, 740, '#b45309'],
      [880, 380, 260, 780, '#475569'],
    ].forEach(([bx, by, bw, bh, col]) => {
      ctx.fillStyle = col;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 5;
      ctx.fillRect(bx - camOffset * 0.25, by, bw, bh);
      ctx.strokeRect(bx - camOffset * 0.25, by, bw, bh);
    });
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(540 - camOffset * 0.3, 1340, 115, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (sceneTheme === 'elevator_lobby' || sceneTheme === 'airplane_cabin' || sceneTheme === 'office_courtroom') {
    const isLobby = sceneTheme === 'elevator_lobby';
    const isCabin = sceneTheme === 'airplane_cabin';
    ctx.fillStyle = isLobby ? '#e2e8f0' : isCabin ? '#cbd5e1' : '#92400e';
    ctx.fillRect(-900, -700, vW + 1800, vH + 1400);
    ctx.fillStyle = isLobby ? '#cbd5e1' : isCabin ? '#1e3a8a' : '#78350f';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5;
    ctx.fillRect(-400, 1080, vW + 800, vH + 200);
    ctx.strokeRect(-400, 1080, vW + 800, vH + 200);
    ctx.fillStyle = isLobby ? '#94a3b8' : isCabin ? '#334155' : '#b45309';
    ctx.fillRect(360 - camOffset * 0.2, 620, 360, 460);
    ctx.strokeRect(360 - camOffset * 0.2, 620, 360, 460);
    ctx.restore();
    return;
  }

  // Oversized gradient sky so camera pans/zooms/shakes never expose borders
  const sky = ctx.createLinearGradient(0, -400, 0, 1160);
  if (isNightOrHorror) {
    sky.addColorStop(0, '#0f172a');
    sky.addColorStop(0.45, '#1e293b');
    sky.addColorStop(1, '#475569');
  } else if (sceneTheme === 'forest') {
    sky.addColorStop(0, '#1e3a8a');
    sky.addColorStop(0.4, '#38bdf8');
    sky.addColorStop(0.8, '#bae6fd');
    sky.addColorStop(1, '#dcfce7');
  } else {
    sky.addColorStop(0, '#2563eb');
    sky.addColorStop(0.35, '#60a5fa');
    sky.addColorStop(0.75, '#bae6fd');
    sky.addColorStop(1, '#fde68a');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(-900, -700, vW + 1800, vH + 1400);

  // Horizon sun glow
  const sunG = ctx.createRadialGradient(540 - camOffset * 0.1, 1020, 30, 540 - camOffset * 0.1, 1020, 680);
  sunG.addColorStop(0, isNightOrHorror ? 'rgba(226, 232, 240, 0.55)' : 'rgba(255, 248, 214, 0.85)');
  sunG.addColorStop(0.35, isNightOrHorror ? 'rgba(148, 163, 184, 0.18)' : 'rgba(251, 191, 36, 0.28)');
  sunG.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = sunG;
  ctx.fillRect(-600, 300, vW + 1200, 1000);

  // Realistic sunlit cumulus clouds with slow parallax drift
  const drift = (t * 10) % 1600;
  drawRealisticCloud(ctx, 240 - camOffset * 0.1 + drift * 0.18, 340, 1.05, t, 1.1);
  drawRealisticCloud(ctx, 790 - camOffset * 0.1 + drift * 0.14, 280, 1.25, t, 2.7);
  drawRealisticCloud(ctx, 520 - camOffset * 0.08 + drift * 0.1, 450, 0.85, t, 4.3);

  // Far mountain ridge
  ctx.fillStyle = isNightOrHorror ? 'rgba(30, 41, 59, 0.72)' : 'rgba(148, 128, 145, 0.45)';
  ctx.beginPath();
  ctx.moveTo(-600, 1080);
  ctx.lineTo(120, 740);
  ctx.lineTo(360, 880);
  ctx.lineTo(620, 710);
  ctx.lineTo(890, 860);
  ctx.lineTo(1680, 730);
  ctx.lineTo(1680, 1080);
  ctx.fill();

  // Mesas with directional sun/shadow cliff faces
  drawCutoutDetailedMesa(
    ctx,
    [
      [-120, 1085],
      [60, 800],
      [380, 800],
      [490, 1085],
    ],
    isNightOrHorror ? '#475569' : sceneTheme === 'forest' ? '#3f6212' : '#c97a4b',
    isNightOrHorror ? '#1e293b' : sceneTheme === 'forest' ? '#1a2e05' : '#9a522c',
    760,
    1080
  );
  drawCutoutDetailedMesa(
    ctx,
    [
      [590, 1085],
      [700, 750],
      [1010, 750],
      [1220, 1085],
    ],
    isNightOrHorror ? '#334155' : sceneTheme === 'forest' ? '#365314' : '#bc6d41',
    isNightOrHorror ? '#0f172a' : sceneTheme === 'forest' ? '#1a2e05' : '#8a4623',
    760,
    1080
  );

  // Distant telegraph poles & sagging wires
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 6;
  [180, 900].forEach((px) => {
    const x = px - camOffset * 0.2;
    ctx.beginPath();
    ctx.moveTo(x, 620);
    ctx.lineTo(x, 1080);
    ctx.moveTo(x - 24, 645);
    ctx.lineTo(x + 24, 645);
    ctx.stroke();
  });
  ctx.strokeStyle = 'rgba(41, 24, 13, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-400, 620);
  ctx.quadraticCurveTo(180 - camOffset * 0.2, 680, 900 - camOffset * 0.2, 645);
  ctx.quadraticCurveTo(1200, 670, 1600, 625);
  ctx.stroke();

  // Converging dirt street & wagon ruts
  const dirt = ctx.createLinearGradient(0, 1065, 0, vH + 400);
  if (isNightOrHorror) {
    dirt.addColorStop(0, '#334155');
    dirt.addColorStop(0.5, '#1e293b');
    dirt.addColorStop(1, '#0f172a');
  } else if (sceneTheme === 'forest') {
    dirt.addColorStop(0, '#84cc16');
    dirt.addColorStop(0.4, '#65a30d');
    dirt.addColorStop(1, '#3f6212');
  } else {
    dirt.addColorStop(0, '#edd8a4');
    dirt.addColorStop(0.4, '#dfc080');
    dirt.addColorStop(1, '#c49e5c');
  }
  ctx.fillStyle = dirt;
  ctx.fillRect(-900, 1065, vW + 1800, vH + 400);

  ctx.strokeStyle = 'rgba(138, 102, 52, 0.35)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(500, 1080);
  ctx.lineTo(190, vH + 100);
  ctx.moveTo(580, 1080);
  ctx.lineTo(890, vH + 100);
  ctx.stroke();

  // Desert sagebrush
  [
    [410, 1085],
    [670, 1085],
    [340, 1140],
    [740, 1140],
  ].forEach(([bx, by]) => {
    ctx.fillStyle = '#657d32';
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(bx - camOffset * 0.25, by, 16, 0, Math.PI * 2);
    ctx.arc(bx - 12 - camOffset * 0.25, by + 5, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });

  // Central Horizon Landmark adapted cleanly per biome (Stepped Temple / Mill / Launch Tower / Church)
  if (showChurch) {
    const cx = 540 - camOffset * 0.25;
    if (sceneTheme === 'workshop' || sceneTheme === 'market') {
      // Stepped Ancient Temple / Pottery Ziggurat landmark
      ctx.fillStyle = '#d6b374';
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 4;
      ctx.fillRect(cx - 118, 965, 236, 110);
      ctx.strokeRect(cx - 118, 965, 236, 110);
      ctx.fillStyle = '#c49e5c';
      ctx.fillRect(cx - 82, 875, 164, 90);
      ctx.strokeRect(cx - 82, 875, 164, 90);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(cx - 46, 800, 92, 75);
      ctx.strokeRect(cx - 46, 800, 92, 75);
      ctx.fillStyle = '#292524';
      ctx.beginPath();
      ctx.roundRect(cx - 18, 995, 36, 80, [18, 18, 0, 0]);
      ctx.fill();
    } else if (sceneTheme === 'city' || sceneTheme === 'cyber') {
      // Clock Tower / Glass Observatory Silhouette
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 4;
      ctx.fillRect(cx - 64, 720, 128, 355);
      ctx.strokeRect(cx - 64, 720, 128, 355);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(cx, 815, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#f5f5f4';
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 4;
      ctx.fillRect(cx - 82, 880, 164, 195);
      ctx.strokeRect(cx - 82, 880, 164, 195);
      ctx.strokeStyle = 'rgba(41,37,36,0.18)';
      ctx.lineWidth = 2;
      for (let cy = 900; cy < 1070; cy += 16) {
        ctx.beginPath();
        ctx.moveTo(cx - 80, cy);
        ctx.lineTo(cx + 80, cy);
        ctx.stroke();
      }
      ctx.fillStyle = '#e7e5e4';
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 4;
      ctx.fillRect(cx - 30, 735, 60, 90);
      ctx.strokeRect(cx - 30, 735, 60, 90);
      ctx.fillStyle = '#292524';
      ctx.beginPath();
      ctx.roundRect(cx - 16, 750, 32, 48, [16, 16, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#eab308';
      ctx.beginPath();
      ctx.arc(cx, 780, 10, Math.PI, 0);
      ctx.lineTo(cx + 13, 792);
      ctx.lineTo(cx - 13, 792);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#57534e';
      ctx.beginPath();
      ctx.moveTo(cx - 98, 880);
      ctx.lineTo(cx, 805);
      ctx.lineTo(cx + 98, 880);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 36, 735);
      ctx.lineTo(cx, 650);
      ctx.lineTo(cx + 36, 735);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx, 650);
      ctx.lineTo(cx, 602);
      ctx.moveTo(cx - 18, 620);
      ctx.lineTo(cx + 18, 620);
      ctx.stroke();

      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, 922, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#78350f';
      ctx.fillRect(cx - 24, 990, 48, 85);
      ctx.strokeRect(cx - 24, 990, 48, 85);
      ctx.fillStyle = '#a8a29e';
      ctx.fillRect(cx - 36, 1070, 72, 12);
      ctx.strokeRect(cx - 36, 1070, 72, 12);
    }
  }

  // Perspective Side Buildings (General Store & Saloon) angled to vanishing point
  const drawSideBuilding = (isLeft, wallCol, roofCol, signTxt) => {
    const xOut = isLeft ? -80 : 1080 + 80;
    const xIn = isLeft ? 335 : 745;
    ctx.fillStyle = wallCol;
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(xOut, 650);
    ctx.lineTo(xIn, 925);
    ctx.lineTo(xIn, 1085);
    ctx.lineTo(xOut, 1345);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 2.5;
    for (let k = 0.08; k < 1; k += 0.08) {
      ctx.beginPath();
      ctx.moveTo(xOut, lerp(650, 1345, k));
      ctx.lineTo(xIn, lerp(925, 1085, k));
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = roofCol;
    ctx.beginPath();
    ctx.moveTo(xOut, 490);
    ctx.lineTo(xIn, 865);
    ctx.lineTo(xIn, 938);
    ctx.lineTo(xOut, 675);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.moveTo(xOut, 475);
    ctx.lineTo(xIn, 855);
    ctx.lineTo(xIn, 875);
    ctx.lineTo(xOut, 505);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const bwOut = xOut + (isLeft ? 150 : -150);
    const bwIn = isLeft ? 390 : 690;
    ctx.fillStyle = '#9c6b3e';
    ctx.beginPath();
    ctx.moveTo(xOut, 1345);
    ctx.lineTo(xIn, 1085);
    ctx.lineTo(bwIn, 1095);
    ctx.lineTo(bwOut, 1410);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.45)';
    ctx.lineWidth = 2.5;
    for (let b = 0.1; b < 1; b += 0.1) {
      ctx.beginPath();
      ctx.moveTo(lerp(xOut, xIn, b), lerp(1345, 1085, b));
      ctx.lineTo(lerp(bwOut, bwIn, b), lerp(1410, 1095, b));
      ctx.stroke();
    }

    const wx = isLeft ? 75 : 855;
    ctx.fillStyle = '#451a03';
    ctx.fillRect(wx - 6, 874, 102, 132);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.42)';
    ctx.fillRect(wx, 880, 90, 120);
    ctx.strokeRect(wx, 880, 90, 120);
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(wx + 45, 880);
    ctx.lineTo(wx + 45, 1000);
    ctx.moveTo(wx, 940);
    ctx.lineTo(wx + 90, 940);
    ctx.stroke();

    ctx.strokeStyle = '#3a1605';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(xOut, 710);
    ctx.lineTo(xIn, 940);
    ctx.stroke();
    [0.22, 0.52, 0.82].forEach((k) => {
      const px = lerp(xOut, xIn, k);
      ctx.beginPath();
      ctx.moveTo(px, lerp(720, 945, k));
      ctx.lineTo(px, lerp(1340, 1085, k));
      ctx.stroke();
    });

    // Swaying Porch Oil Lantern
    const lx = isLeft ? 195 : 885;
    const ly = 855;
    const sway = Math.sin(t * 2.4 + lx) * 0.12;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(sway);
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 26);
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.roundRect(-10, 26, 20, 26, 5);
    ctx.fill();
    ctx.stroke();
    const lg = ctx.createRadialGradient(0, 38, 4, 0, 38, 52);
    lg.addColorStop(0, 'rgba(253, 224, 71, 0.45)');
    lg.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(0, 38, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Barrel + Crate
    const bx = isLeft ? 135 : 940;
    const by = 1270;
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(bx, by, 34, 48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(bx - 32, by - 18);
    ctx.lineTo(bx + 32, by - 18);
    ctx.moveTo(bx - 32, by + 18);
    ctx.lineTo(bx + 32, by + 18);
    ctx.stroke();

    const crx = isLeft ? 210 : 845;
    ctx.fillStyle = '#b48a5a';
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 3.5;
    ctx.fillRect(crx - 24, 1255, 48, 48);
    ctx.strokeRect(crx - 24, 1255, 48, 48);
    ctx.beginPath();
    ctx.moveTo(crx - 24, 1255);
    ctx.lineTo(crx + 24, 1303);
    ctx.stroke();

    ctx.save();
    ctx.translate(isLeft ? 150 : 910, 715);
    ctx.rotate(isLeft ? 0.36 : -0.36);
    ctx.fillStyle = '#fef3c7';
    ctx.font = '900 25px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(signTxt, 0, 0);
    ctx.restore();
  };

  const isCityLike = sceneTheme === 'city' || sceneTheme === 'cyber';
  const isWorkshopLike = sceneTheme === 'workshop' || sceneTheme === 'market';
  const isForestLike = sceneTheme === 'forest' || sceneTheme === 'mountain';
  drawSideBuilding(
    true,
    isCityLike ? '#64748b' : isWorkshopLike ? '#b47844' : isForestLike ? '#6b4c35' : '#8d99ae',
    isCityLike ? '#334155' : isWorkshopLike ? '#78350f' : isForestLike ? '#3f6212' : '#5c4033',
    isCityLike ? 'WORKSHOP' : isWorkshopLike ? 'POTTERY STUDIO' : isForestLike ? 'OUTPOST' : 'GENERAL STORE'
  );
  drawSideBuilding(
    false,
    isCityLike ? '#475569' : isWorkshopLike ? '#92603a' : isForestLike ? '#57534e' : '#a47148',
    isCityLike ? '#1e293b' : isWorkshopLike ? '#451a03' : isForestLike ? '#14532d' : '#7f4f24',
    isCityLike ? 'SCIENCE LAB' : isWorkshopLike ? 'CRAFT KILN' : isForestLike ? 'TIMBER MILL' : 'SALOON'
  );

  // Parallax dust motes
  for (let i = 0; i < 48; i++) {
    const x0 = seededRandom(i * 3 + 1) * 1400 - 160;
    const dy = 580 + seededRandom(i * 3 + 2) * 950;
    const dr = 2 + seededRandom(i * 3 + 3) * 4.5;
    const vx = 35 + seededRandom(i * 3 + 4) * 85;
    const da = 0.14 + seededRandom(i * 3 + 5) * 0.36;
    const dx = (((x0 - t * (vx + scrollSpeed)) % 1400) + 1400) % 1400 - 160;
    ctx.fillStyle = `rgba(254, 243, 199, ${da})`;
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
  }

  void uScale;
  ctx.restore();
}

/**
 * Science Reveal Beat: "#1d4ed8 Blue Blueprint / X-Ray Infographic Motion Graphics"
 * Supports 60px white grid + revolving X-ray cutaway chambers, pin-on-balloon analogy,
 * and force-arrow stress reveals.
 */
export function drawBlueprintXRayScene(ctx, metrics, t = 0, localT = 0, spec = null) {
  const { width: W, height: H, isPortrait } = metrics;
  const vW = isPortrait ? 1080 : Math.round((W / H) * 1920);
  const vH = 1920;
  const kind = String(spec?.kind || 'revolver_five');
  const loadedCount = Number.isFinite(Number(spec?.loadedCount)) ? Number(spec.loadedCount) : kind === 'revolver_six' ? 6 : 5;
  const hammerDrops = Boolean(spec?.hammerDrops);
  const popThreshold = 3.25;
  const popped = Boolean(spec?.popped) || (kind === 'pin_balloon' && localT > popThreshold);

  ctx.save();
  ctx.scale(W / vW, H / vH);
  ctx.translate((vW - 1080) * 0.5, 0);

  if (kind === 'pin_balloon') {
    // Cowboy.mp4 visual metaphor cut: #1d4ed8 Blueprint header accent + wooden planks + slatted oak barrel + crimson balloon + silver pin + POP!
    const bgWall = ctx.createLinearGradient(0, -300, 0, vH + 300);
    bgWall.addColorStop(0, '#4f8c8f');
    bgWall.addColorStop(0.68, '#73aba8');
    bgWall.addColorStop(0.7, '#d9b779');
    bgWall.addColorStop(1, '#c49e5c');
    ctx.fillStyle = bgWall;
    ctx.fillRect(-400, -400, vW + 800, vH + 800);
    // Faint blueprint grid & wooden horizontal siding grooves
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    for (let gx = -300; gx < vW + 300; gx += 60) {
      ctx.beginPath();
      ctx.moveTo(gx, -300);
      ctx.lineTo(gx, 1340);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(28, 25, 23, 0.26)';
    ctx.lineWidth = 3;
    for (let wy = -200; wy < 1340; wy += 84) {
      ctx.beginPath();
      ctx.moveTo(-400, wy);
      ctx.lineTo(vW + 400, wy);
      ctx.stroke();
    }
    // Blueprint cutaway pill badge at top
    ctx.fillStyle = 'rgba(29, 78, 216, 0.88)';
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(120, 74, 840, 68, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#eff6ff';
    ctx.font = '800 30px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ANALOGY: 6 LOADED = PIN ON A BALLOON', 540, 118);
    // Slatted oak barrel under balloon
    const brGrad = ctx.createLinearGradient(120, 1280, 960, 1920);
    brGrad.addColorStop(0, '#b45309');
    brGrad.addColorStop(0.5, '#d97706');
    brGrad.addColorStop(1, '#78350f');
    ctx.fillStyle = brGrad;
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(140, 1290, 800, 680, 110);
    ctx.fill();
    ctx.stroke();
    // Vertical barrel staves + iron hoop band
    ctx.strokeStyle = 'rgba(28, 25, 23, 0.55)';
    ctx.lineWidth = 4;
    for (let sx = 220; sx <= 860; sx += 80) {
      ctx.beginPath();
      ctx.moveTo(sx, 1295);
      ctx.lineTo(sx, 1960);
      ctx.stroke();
    }
    ctx.fillStyle = '#475569';
    ctx.fillRect(142, 1465, 796, 36);
    ctx.strokeRect(142, 1465, 796, 36);
    // Barrel top rim
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.ellipse(540, 1300, 390, 62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const pinOffsetY = popped ? 380 : clamp(localT / popThreshold, 0, 1) * 380;
    if (!popped) {
      // Balloon shadow on barrel top + crimson tied balloon
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(540, 1295, 190, 28, 0, 0, Math.PI * 2);
      ctx.fill();

      const balGrad = ctx.createRadialGradient(450, 820, 40, 540, 960, 340);
      balGrad.addColorStop(0, '#f87171');
      balGrad.addColorStop(0.45, '#ef4444');
      balGrad.addColorStop(1, '#991b1b');
      ctx.fillStyle = balGrad;
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(540, 975, 280, 315, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Gloss specular highlight
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.beginPath();
      ctx.ellipse(410, 820, 40, 74, 0.45, 0, Math.PI * 2);
      ctx.fill();
      // Silver pin pressing down from top
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(540, 180 + pinOffsetY);
      ctx.lineTo(540, 650 + pinOffsetY);
      ctx.stroke();
      ctx.fillStyle = '#f5f5f4';
      ctx.beginPath();
      ctx.arc(540, 170 + pinOffsetY, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(540 + Math.cos(a) * 140, 940 + Math.sin(a) * 140);
        ctx.lineTo(540 + Math.cos(a) * 290, 940 + Math.sin(a) * 290);
        ctx.stroke();
      }
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 12;
      ctx.font = '900 132px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText('POP!', 540, 975);
      ctx.fillText('POP!', 540, 975);
    }
    ctx.restore();
    return;
  }

  // Blueprint Grid (#1d4ed8 + 60px white grid)
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(-500, -500, vW + 1000, vH + 1000);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  for (let gx = -300; gx < vW + 300; gx += 60) {
    ctx.beginPath();
    ctx.moveTo(gx, -300);
    ctx.lineTo(gx, vH + 300);
    ctx.stroke();
  }
  for (let gy = -300; gy < vH + 300; gy += 60) {
    ctx.beginPath();
    ctx.moveTo(-300, gy);
    ctx.lineTo(vW + 300, gy);
    ctx.stroke();
  }

  // Header blueprint schematic title
  if (spec?.title) {
    ctx.fillStyle = '#dbeafe';
    ctx.font = '800 32px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(spec.title).toUpperCase(), 64, 150);
  }

  if (kind === 'wheel_axle') {
    // Rotating Potter's Wheel / Axle Torque Blueprint Cutaway
    ctx.save();
    ctx.translate(540, 980);
    ctx.fillStyle = 'rgba(219, 234, 254, 0.22)';
    ctx.strokeStyle = '#eff6ff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 290, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.rotate(t * 1.4);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 282, Math.sin(a) * 282);
      ctx.stroke();
    }
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Glowing rotation & torque vector arrows
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(540, 980, 355, -0.8, 0.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(540, 980, 355, Math.PI - 0.8, Math.PI + 0.8);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (kind === 'gears_lever') {
    // Interlocking Animated Torque Gears Blueprint Cutaway
    [
      [410, 920, 175, 1.1],
      [695, 1110, 128, -1.5],
    ].forEach(([gx, gy, r, spd]) => {
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(t * spd);
      ctx.fillStyle = 'rgba(219, 234, 254, 0.24)';
      ctx.strokeStyle = '#eff6ff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.fillStyle = '#facc15';
        ctx.fillRect(Math.cos(a) * (r - 12) - 16, Math.sin(a) * (r - 12) - 16, 32, 32);
      }
      ctx.restore();
    });
    ctx.restore();
    return;
  }

  // Inset Circular 6-Chamber Rotating Diagram
  const rotAngle = Math.sin(t * 0.8) * 0.08;
  ctx.save();
  ctx.translate(740, 420);
  ctx.rotate(rotAngle);
  ctx.fillStyle = 'rgba(30, 58, 138, 0.72)';
  ctx.strokeStyle = '#93c5fd';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 175, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 3;
    const cx = Math.cos(a) * 108;
    const cy = Math.sin(a) * 108;
    const isLoaded = loadedCount === 6 || i !== 0;
    ctx.fillStyle = isLoaded ? '#facc15' : '#0f172a';
    ctx.strokeStyle = isLoaded ? '#fef08a' : '#93c5fd';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(-14, -225, 28, 72);
  ctx.restore();

  // X-Ray Side Cutaway of Revolver Receiver + Hammer Strike
  ctx.save();
  ctx.translate(450, 1080);
  ctx.scale(2.75, 2.75);
  ctx.fillStyle = 'rgba(219, 234, 254, 0.25)';
  ctx.strokeStyle = '#eff6ff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-120, -90, 320, 165, 16);
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(200, -90, 140, 42);
  ctx.strokeRect(200, -90, 140, 42);

  const rows = loadedCount === 6 ? [-45, 0, 45] : [0, 45];
  rows.forEach((by, idx) => {
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 2.5;
    ctx.fillRect(-35, by - 18, 145, 36);
    ctx.strokeRect(-35, by - 18, 145, 36);
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(110, by, 18, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.stroke();
    if (loadedCount === 6 && idx === 0) {
      ctx.fillStyle = '#1c1917';
      ctx.font = '900 13px sans-serif';
      ctx.fillText('SHERIFF', 10, by + 5);
    }
  });

  if (loadedCount < 6) {
    ctx.strokeStyle = '#93c5fd';
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(-35, -63, 145, 36);
    ctx.setLineDash([]);
  }

  const strike = hammerDrops ? Math.sin(clamp((localT - 0.35) / 0.28, 0, 1) * Math.PI) * 9 : 0;
  ctx.save();
  ctx.translate(-65 + strike, -50);
  ctx.fillStyle = '#ea580c';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-60, -40);
  ctx.lineTo(20, -40);
  ctx.lineTo(30, -4);
  ctx.lineTo(-20, 20);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fed7aa';
  ctx.fillRect(24, -10, 12, 10);
  ctx.restore();

  // Primer/Hammer contact stress ring
  ctx.strokeStyle = loadedCount === 6 ? '#facc15' : '#38bdf8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(-35, -45, 22 + Math.sin(t * 8) * 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/**
 * Draws In-World Engineering / Loophole Explanations right inside the active 3D scene:
 *  - Projected Thought Bubbles (e.g. "AUTO PILOT")
 *  - Dimension Callouts & Stress Arrows (e.g. "60 cm WIDTH", "85 cm DIAGONAL", "+5 cm", "90 deg STRESS")
 *  - Floating Badges ("!", "OK", "NO", "THUD!")
 * Keeps all graphics strictly above bottom 380px & inside Shorts safe zones.
 */
export function drawInWorldAnnotations(ctx, metrics, shotObj, t = 0, localT = 0) {
  const annotations = Array.isArray(shotObj?.annotations) ? shotObj.annotations : [];
  if (annotations.length === 0) return;

  const { width: W, height: H, isPortrait, scale } = metrics;
  const safeMaxY = isPortrait ? H - 390 : H * 0.85;
  const safeMaxX = isPortrait ? W - 188 : W - 64;

  ctx.save();
  for (let i = 0; i < annotations.length; i++) {
    const ann = annotations[i];
    if (!ann || typeof ann !== 'object') continue;
    const popAge = Math.max(0, localT - Number(ann.delaySec || 0));
    if (localT < Number(ann.delaySec || 0)) continue;
    const popScale = popAge < 0.14 ? 0.72 + (popAge / 0.14) * 0.28 : 1.0;

    if (ann.kind === 'manhole_diagram') {
      const cx = clamp(Number(ann.xPct ?? 0.5) * W, 160, safeMaxX - 100);
      const cy = clamp(Number(ann.yPct ?? 0.34) * H, 220, safeMaxY - 120);
      const isSquare = ann.shape !== 'round';
      const tipRot = isSquare ? 0.78 + Math.sin(t * 3.4) * 0.08 : 0;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(popScale, popScale);
      // Translucent schematic plate floating inside world
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.strokeStyle = isSquare ? '#f87171' : '#34d399';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-210, -145, 420, 290, 22);
      ctx.fill();
      ctx.stroke();

      if (isSquare) {
        // 60cm opening vs 85cm diagonal drop trap
        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 4;
        ctx.strokeRect(-110, -85, 220, 200);
        // Diagonal red measurement line
        ctx.strokeStyle = '#ef4444';
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(-110, -85);
        ctx.lineTo(110, 115);
        ctx.stroke();
        ctx.setLineDash([]);
        // Tipping square lid falling along diagonal
        ctx.save();
        ctx.rotate(tipRot);
        ctx.fillStyle = '#64748b';
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 4;
        ctx.fillRect(-75, -75, 150, 150);
        ctx.strokeRect(-75, -75, 150, 150);
        ctx.restore();
      } else {
        // Round cover: constant 60cm diameter in every angle — physically cannot fall in
        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 10, 92, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#64748b';
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 10, 96, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Constant diameter arrow
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-96, 10);
        ctx.lineTo(96, 10);
        ctx.stroke();
      }
      ctx.restore();
    } else if (ann.kind === 'thought_bubble') {
      const tx = clamp(Number(ann.xPct ?? 0.45) * W, 150, safeMaxX - 110);
      const ty = clamp(Number(ann.yPct ?? 0.28) * H, 160, safeMaxY - 80);
      const txt = String(ann.text || 'AUTO PILOT').toUpperCase();
      ctx.save();
      ctx.translate(tx, ty);
      ctx.scale(popScale, popScale);
      const fs = Math.round(14 * scale);
      ctx.font = `800 ${fs}px Inter, system-ui, sans-serif`;
      const tw = typeof ctx.measureText === 'function' ? ctx.measureText(txt).width : txt.length * fs * 0.58;
      const bw = Math.min(W * 0.56, tw + 36);
      const bh = 46 * (scale * 0.55);
      // Thought trail circles
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 3;
      [
        [-bw * 0.18, bh * 0.85, 8],
        [-bw * 0.24, bh * 1.15, 5],
      ].forEach(([cx0, cy0, r0]) => {
        ctx.beginPath();
        ctx.arc(cx0, cy0, r0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, 22);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, 0, 1);
      ctx.restore();
    } else if (ann.kind === 'dimension' || ann.kind === 'stress_arrow') {
      const x1 = clamp(Number(ann.x1Pct ?? 0.28) * W, 60, safeMaxX - 30);
      const y1 = clamp(Number(ann.y1Pct ?? 0.42) * H, 150, safeMaxY - 30);
      const x2 = clamp(Number(ann.x2Pct ?? 0.68) * W, 60, safeMaxX - 30);
      const y2 = clamp(Number(ann.y2Pct ?? 0.42) * H, 150, safeMaxY - 30);
      const col = ann.color || (ann.kind === 'stress_arrow' ? '#ef4444' : '#fde047');
      const ang = Math.atan2(y2 - y1, x2 - x1);

      ctx.save();
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = Math.max(3, 3.2 * scale);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      // Arrowheads
      const headLen = 14 * scale * 0.65;
      [
        [x2, y2, ang],
        ...(ann.kind === 'dimension' ? [[x1, y1, ang + Math.PI]] : []),
      ].forEach(([hx, hy, ha]) => {
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx - headLen * Math.cos(ha - 0.45), hy - headLen * Math.sin(ha - 0.45));
        ctx.lineTo(hx - headLen * Math.cos(ha + 0.45), hy - headLen * Math.sin(ha + 0.45));
        ctx.closePath();
        ctx.fill();
      });

      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5 - 16 * scale * 0.6;
      const lbl = String(ann.label || '').toUpperCase();
      if (lbl) {
        const fs = Math.round(13.5 * scale);
        ctx.font = `900 ${fs}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#090d16';
        if (typeof ctx.strokeText === 'function') ctx.strokeText(lbl, mx, my);
        ctx.fillText(lbl, mx, my);
      }
      ctx.restore();
    } else if (ann.kind === 'badge') {
      const bx = clamp(Number(ann.xPct ?? 0.5) * W, 90, safeMaxX - 50);
      const by = clamp(Number(ann.yPct ?? 0.25) * H, 150, safeMaxY - 40);
      const txt = String(ann.text || '!').toUpperCase();
      const tone = ann.tone || (txt === '✔' || txt === 'SAFE' ? 'ok' : txt === '🚫' || txt === 'THUD!' ? 'danger' : 'warn');
      const fill = tone === 'ok' ? '#16a34a' : tone === 'danger' ? '#dc2626' : '#f59e0b';

      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(popScale, popScale);
      const fs = Math.round(16 * scale);
      ctx.font = `900 ${fs}px Inter, system-ui, sans-serif`;
      const tw = typeof ctx.measureText === 'function' ? ctx.measureText(txt).width : txt.length * fs * 0.65;
      const bw = Math.max(46, tw + 26);
      const bh = 40;
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, 0, 1);
      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * Multi-puff cumulus cloud with sunlit radial highlights and volumetric underbelly shading.
 */
export function drawRealisticCloud(ctx, cx, cy, scale = 1, t = 0, seed = 0) {
  ctx.save();
  const floatY = cy + Math.sin(t * 0.55 + seed) * 6;
  ctx.translate(cx, floatY);
  ctx.scale(scale, scale);

  const puffs = [
    { x: -135, y: 12, r: 56 },
    { x: -82, y: -14, r: 78 },
    { x: -15, y: -36, r: 96 },
    { x: 64, y: -18, r: 82 },
    { x: 126, y: 8, r: 62 },
    { x: 25, y: 16, r: 72 },
    { x: -55, y: 18, r: 66 },
  ];

  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  puffs.forEach((p) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y - 4, p.r + 8, 0, Math.PI * 2);
    ctx.fill();
  });

  const baseGrad = ctx.createLinearGradient(0, -105, 0, 65);
  baseGrad.addColorStop(0, '#ffffff');
  baseGrad.addColorStop(0.58, '#f8fafc');
  baseGrad.addColorStop(1, '#cbd5e1');
  ctx.fillStyle = baseGrad;
  puffs.forEach((p) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  });

  if (typeof ctx.createRadialGradient === 'function') {
    const hiGrad = ctx.createRadialGradient(-20, -65, 10, -10, -35, 120);
    hiGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    hiGrad.addColorStop(0.7, 'rgba(254, 249, 195, 0.55)');
    hiGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = hiGrad;
    [puffs[1], puffs[2], puffs[3]].forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x - 6, p.y - 10, p.r * 0.78, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  const bellyGrad = ctx.createLinearGradient(0, 5, 0, 58);
  bellyGrad.addColorStop(0, 'rgba(148, 163, 184, 0)');
  bellyGrad.addColorStop(1, 'rgba(100, 116, 139, 0.32)');
  ctx.fillStyle = bellyGrad;
  ctx.beginPath();
  ctx.ellipse(0, 26, 175, 28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Timber-braced wooden water tower with iron hoops and conical roof.
 */
export function drawWaterTower(ctx, x, y, s = 1) {
  const INK = '#1c1917';
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  [
    [-38, 12, -52, 130],
    [38, 12, 52, 130],
    [-14, 12, -20, 130],
    [14, 12, 20, 130],
  ].forEach(([x1, y1, x2, y2]) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  });
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-44, 58);
  ctx.lineTo(44, 58);
  ctx.moveTo(-48, 96);
  ctx.lineTo(48, 96);
  ctx.moveTo(-44, 58);
  ctx.lineTo(48, 96);
  ctx.moveTo(44, 58);
  ctx.lineTo(-48, 96);
  ctx.stroke();

  const tankGrad = ctx.createLinearGradient(-56, -75, 56, 15);
  tankGrad.addColorStop(0, '#b45309');
  tankGrad.addColorStop(0.55, '#78350f');
  tankGrad.addColorStop(1, '#451a03');
  ctx.fillStyle = tankGrad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-54, -72, 108, 86, 6);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(28, 25, 23, 0.45)';
  ctx.lineWidth = 2;
  for (let sx = -40; sx <= 40; sx += 16) {
    ctx.beginPath();
    ctx.moveTo(sx, -70);
    ctx.lineTo(sx, 12);
    ctx.stroke();
  }
  ctx.fillStyle = '#334155';
  [-54, -22, 6].forEach((hy) => {
    ctx.fillRect(-56, hy, 112, 7);
    ctx.strokeRect(-56, hy, 112, 7);
  });

  ctx.fillStyle = '#3f3f46';
  ctx.beginPath();
  ctx.moveTo(-64, -72);
  ctx.lineTo(0, -118);
  ctx.lineTo(64, -72);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Detailed cutout glass bottle supporting intact and shattering glass states (`brokenProg` >= 0).
 */
export function drawDetailedBottle(ctx, x, y, col = '#15803d', labelCol = '#fef3c7', brokenProg = -1) {
  const INK = '#1c1917';
  if (brokenProg < 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = col;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(-24, -68);
    ctx.quadraticCurveTo(-24, -88, -10, -96);
    ctx.lineTo(-10, -128);
    ctx.lineTo(10, -128);
    ctx.lineTo(10, -96);
    ctx.quadraticCurveTo(24, -88, 24, -68);
    ctx.lineTo(24, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#b45309';
    ctx.fillRect(-7, -138, 14, 11);
    ctx.strokeRect(-7, -138, 14, 11);
    ctx.fillStyle = labelCol;
    ctx.fillRect(-20, -64, 40, 40);
    ctx.strokeRect(-20, -64, 40, 40);
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(-14, -56, 28, 7);
    ctx.restore();
  } else if (brokenProg < 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = col;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(-24, -14);
    ctx.lineTo(-10, -6);
    ctx.lineTo(4, -16);
    ctx.lineTo(24, -8);
    ctx.lineTo(24, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    for (let i = 0; i < 12; i++) {
      const a = -2.8 + i * 0.5;
      const dist = brokenProg * (160 + (i % 3) * 60);
      const sx = x + Math.cos(a) * dist;
      const sy = y - 65 + Math.sin(a) * dist + brokenProg * brokenProg * 230;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(brokenProg * 11 + i);
      ctx.fillStyle = i % 3 === 0 ? labelCol : col;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-11, -7);
      ctx.lineTo(13, 0);
      ctx.lineTo(-4, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

/**
 * Glowing tracer streak between two points (`prog` in `0..1`).
 */
export function drawBulletTracer(ctx, x1, y1, x2, y2, prog) {
  if (prog < 0 || prog > 1) return;
  const bx = lerp(x1, x2, prog);
  const by = lerp(y1, y2, prog);
  const tail = Math.max(0, prog - 0.35);
  const tx = lerp(x1, x2, tail);
  const ty = lerp(y1, y2, tail);
  const g = ctx.createLinearGradient(tx, ty, bx, by);
  g.addColorStop(0, 'rgba(251, 191, 36, 0)');
  g.addColorStop(1, 'rgba(254, 249, 195, 0.98)');
  ctx.save();
  ctx.strokeStyle = g;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(bx, by);
  ctx.stroke();
  ctx.restore();
}

/**
 * Spiky cutout comic starburst (`BANG!`, `POP!`, `CRACK!`) with pop scale animation.
 */
export function drawComicBurst(ctx, x, y, text = 'BANG!', scale = 1, prog = 1, fill = '#facc15', textCol = '#dc2626') {
  const p = clamp(prog, 0, 1);
  const pop = 1 - Math.pow(1 - p, 3);
  if (pop <= 0.02) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * pop, scale * pop);
  ctx.fillStyle = fill;
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const r = i % 2 === 0 ? 155 : 82;
    const a = (i * Math.PI) / 8;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = textCol;
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(text || 'BANG!'), 0, 4);
  ctx.restore();
}
