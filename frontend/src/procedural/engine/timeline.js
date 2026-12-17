import {
  compileCustomDrawCode,
  extractActionsFromDrawCode,
  getAssetCatalog,
  getSkinPreset,
  resolveEquipmentPuppetSlot,
} from '../assets/assetRegistry.js';
import { getMoodPreset } from '../state/moods.js';
import { getStyleBible } from '../state/styleBibles.js';
import { getSetPresetById } from './setBuilder.js';
import {
  clampNumber,
  getActiveShotAtTime,
  getEffectiveLightSourceAtTime,
  getInterpolatedEmotionAtTime,
  MAX_SCENE_DURATION,
  VISUAL_STYLE_META,
} from '../state/sceneState.js';
import {
  drawArrowProjectile,
  drawBackpack,
  drawDogCompanion,
  drawDroppedGear,
  drawExplorerScarf,
  drawHorse,
  drawLantern,
  drawLongbow,
  drawRangerHat,
  drawShotgun,
  renderCustomAssetAtAnchor,
  renderCustomSceneLayer,
} from './assets.js';
import {
  drawBeanPuppet,
  drawBeastCreature,
  drawDetailedRevolver,
  drawFallenStickMan,
  drawHelperStickMan,
  drawSpectralGhost,
} from './characters.js';
import {
  drawDashAfterimage,
  drawDustPlume,
  drawHitSplatter,
  drawImpactBurstFX,
  drawImpactCracks,
  drawJumpMotionTrail,
  drawSlashArc,
} from './fx.js';
import {
  drawBlueprintXRayScene,
  drawBulletTracer,
  drawComicBurst,
  drawCutoutPerspectiveBackdrop,
  drawDetailedBottle,
  drawEnvironmentBackdrop,
  drawEnvironmentForeground,
  drawEnvironmentStateOverlay,
  drawInWorldAnnotations,
  drawLightweightCarActor,
  drawLightweightCrowdActor,
  drawProgressiveBike,
  drawRealisticCloud,
  drawWaterTower,
  easeInOutCubic,
  lerp,
  smoothstep,
} from './environment.js';
import {
  anticipationCurve,
  drawKineticSpeedLines,
  easeOutBack,
  expShakeDecay,
  findActiveWhisperWord,
  hatSpringOffset,
  headSnapBounce,
  impactFlashIntensity,
  interpolate,
  isWordSpeakingAtTime,
  noise1D,
  snapExpo,
  spring,
  springOvershoot,
  squashStretch,
  whipPanStepAtTime,
} from './motionHelpers.js';
import { renderThreeStageFrame } from './threeStageRenderer.js';
import {
  drawComicSpeechBubble,
  drawEndingQuoteCard,
  drawVolumetricSpotlightCone,
  renderMetaphorStoryLayout,
} from './metaphorLayouts.js';
import { getTheatreValuesAtTime } from './theatreBridge.js';
import { enforceBiomeWeather, evaluateScenePhysicsAt } from './physicsSolver.js';

let cachedGlowCanvas = null;
let cachedGlowCtx = null;

function getGlowBuffer(W, H) {
  if (typeof document === 'undefined') return { glowCanvas: null, glowCtx: null };
  const iw = Math.max(2, Math.round(W));
  const ih = Math.max(2, Math.round(H));
  if (!cachedGlowCanvas) {
    cachedGlowCanvas = document.createElement('canvas');
    cachedGlowCanvas.width = iw;
    cachedGlowCanvas.height = ih;
    cachedGlowCtx = cachedGlowCanvas.getContext('2d');
  } else if (cachedGlowCanvas.width !== iw || cachedGlowCanvas.height !== ih) {
    cachedGlowCanvas.width = iw;
    cachedGlowCanvas.height = ih;
  }
  if (cachedGlowCtx) {
    cachedGlowCtx.setTransform(1, 0, 0, 1, 0, 0);
    cachedGlowCtx.clearRect(0, 0, iw, ih);
  }
  return { glowCanvas: cachedGlowCanvas, glowCtx: cachedGlowCtx };
}

const backdropImageCache = new Map();
const depthGridCache = new Map();
const DEPTH_GRID_W = 48;
const DEPTH_GRID_H = 32;

function getLoadedBackdropImage(url) {
  if (!url || typeof url !== 'string' || typeof Image === 'undefined') return null;
  let entry = backdropImageCache.get(url);
  if (!entry) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    entry = { img, ready: false, error: false, promise: null };
    entry.promise = new Promise((resolve) => {
      img.onload = () => {
        entry.ready = img.naturalWidth > 0 && img.naturalHeight > 0;
        resolve(entry.ready ? img : null);
      };
      img.onerror = () => {
        entry.error = true;
        resolve(null);
      };
    });
    img.src = url;
    backdropImageCache.set(url, entry);
  }
  if (entry.ready && !entry.error && entry.img.naturalWidth > 0) {
    return entry.img;
  }
  return null;
}

function getDepthGridForImage(depthUrl) {
  if (!depthUrl || typeof depthUrl !== 'string' || typeof document === 'undefined') return null;
  if (depthGridCache.has(depthUrl)) return depthGridCache.get(depthUrl);
  const depthImg = getLoadedBackdropImage(depthUrl);
  if (!depthImg) return null;
  try {
    const c = document.createElement('canvas');
    c.width = DEPTH_GRID_W;
    c.height = DEPTH_GRID_H;
    const gctx = c.getContext('2d');
    if (!gctx) return null;
    gctx.drawImage(depthImg, 0, 0, DEPTH_GRID_W, DEPTH_GRID_H);
    const data = gctx.getImageData(0, 0, DEPTH_GRID_W, DEPTH_GRID_H).data;
    const grid = new Float32Array(DEPTH_GRID_W * DEPTH_GRID_H);
    for (let i = 0; i < DEPTH_GRID_W * DEPTH_GRID_H; i++) {
      grid[i] = data[i * 4] / 255;
    }
    depthGridCache.set(depthUrl, grid);
    return grid;
  } catch {
    return null;
  }
}

/**
 * Preloads and decodes all backdrop and multi-layer 2.5D PNG/JPG + depth-map images
 * before headless .MP4 frame encoding begins so frame 0+ never render unloaded layers.
 */
export async function preloadHybridSceneAssets(state) {
  if (!state || typeof Image === 'undefined') return;
  const urls = new Set();
  if (typeof state.backdropImageUrl === 'string' && state.backdropImageUrl.trim()) {
    urls.add(state.backdropImageUrl.trim());
  }
  if (Array.isArray(state.imageLayers)) {
    for (const layer of state.imageLayers) {
      if (layer?.imageUrl) urls.add(String(layer.imageUrl).trim());
      if (layer?.depthMapUrl) urls.add(String(layer.depthMapUrl).trim());
    }
  }
  if (urls.size === 0) return;

  await Promise.all(
    Array.from(urls).map(async (url) => {
      const img = getLoadedBackdropImage(url);
      const entry = backdropImageCache.get(url);
      if (entry?.promise) await entry.promise;
      if (entry?.img && typeof entry.img.decode === 'function') {
        try {
          await entry.img.decode();
        } catch {
          // Safe fallback to onload readiness
        }
      }
      if (entry?.img) {
        const gCache = globalThis.__studioImgCache || (globalThis.__studioImgCache = new Map());
        gCache.set(url, entry.img);
      } else if (img) {
        const gCache = globalThis.__studioImgCache || (globalThis.__studioImgCache = new Map());
        gCache.set(url, img);
      }
    })
  );

  if (Array.isArray(state.imageLayers)) {
    for (const layer of state.imageLayers) {
      if (layer?.depthMapUrl) getDepthGridForImage(layer.depthMapUrl);
    }
  }
}

function drawHybridImageLayersPass(ctx, layers, zFilter, metrics, t, panOffsetX, panOffsetY, camX, zoomDelta) {
  if (!Array.isArray(layers) || layers.length === 0) return;
  const { width: W, height: H, scale } = metrics;

  for (const layer of layers) {
    if (!layer || layer.zOrder !== zFilter) continue;
    const img = getLoadedBackdropImage(layer.imageUrl);
    if (!img) continue;

    const iw = img.naturalWidth || W;
    const ih = img.naturalHeight || H;
    const baseFit =
      zFilter === 'background'
        ? Math.max((W * 1.12) / iw, (H * 1.12) / ih)
        : Math.min((W * 0.58) / iw, (H * 0.58) / ih);
    const layerScale = baseFit * clampNumber(layer.scale, 0.2, 3.0, 1.0);
    const drawW = iw * layerScale;
    const drawH = ih * layerScale;

    const pDepth = clampNumber(layer.parallaxDepth, 0.2, 1.5, 0.4);
    const parallaxX = -panOffsetX * pDepth - camX * 0.08 * pDepth;
    const parallaxY = -panOffsetY * pDepth;

    let animX = 0;
    let animY = 0;
    let animRot = 0;
    let animScaleMul = 1;
    if (layer.motion === 'breathe') {
      animY = Math.sin(t * 1.6) * 3.5 * scale;
      animScaleMul = 1 + Math.sin(t * 1.6) * 0.014;
    } else if (layer.motion === 'drift') {
      animX = Math.sin(t * 0.75) * 14 * scale + (noise1D(t * 0.4, 3) - 0.5) * 8 * scale;
      animY = Math.cos(t * 0.6) * 3 * scale;
    } else if (layer.motion === 'gallopBounce') {
      animY = -Math.abs(Math.sin(t * 6.4)) * 9 * scale;
      animRot = Math.sin(t * 6.4 - 0.4) * 0.045;
      animX = Math.sin(t * 1.2) * 6 * scale;
    }

    const cx = W * 0.5 + (Number(layer.offsetX) || 0) * W + parallaxX + animX;
    const cy = H * 0.5 + (Number(layer.offsetY) || 0) * H + parallaxY + animY;
    const finalW = drawW * animScaleMul;
    const finalH = drawH * animScaleMul;

    const depthGrid = layer.depthMapUrl ? getDepthGridForImage(layer.depthMapUrl) : null;
    const disp = clampNumber(layer.depthDisplacement, 0, 40, 18);

    ctx.save();
    ctx.globalAlpha = clampNumber(layer.opacity, 0.05, 1.0, 1.0);
    ctx.translate(cx, cy);
    if (Math.abs(animRot) > 0.0005) ctx.rotate(animRot);

    if (depthGrid && disp > 0.5) {
      // Smooth 2.5D strip displacement along Y rows driven by horizontal parallax + zoom tilt
      const tiltX = (Math.sin(t * 0.65) * 0.35 + clampNumber(panOffsetX / Math.max(1, W), -0.5, 0.5, 0) + zoomDelta * 0.3) * disp * scale;
      const tiltY = (Math.cos(t * 0.55) * 0.18 + clampNumber(panOffsetY / Math.max(1, H), -0.5, 0.5, 0)) * disp * 0.5 * scale;
      const sliceH = finalH / DEPTH_GRID_H;
      const srcSliceH = ih / DEPTH_GRID_H;
      for (let row = 0; row < DEPTH_GRID_H; row++) {
        // Average center band depth for crisp horizontal strip warp without tearing
        let rowDepth = 0;
        for (let col = 0; col < DEPTH_GRID_W; col++) {
          rowDepth += depthGrid[row * DEPTH_GRID_W + col];
        }
        rowDepth /= DEPTH_GRID_W;
        const shiftX = (rowDepth - 0.5) * tiltX;
        const shiftY = (rowDepth - 0.5) * tiltY;
        const dx = -finalW * 0.5 + shiftX;
        const dy = -finalH * 0.5 + row * sliceH + shiftY;
        ctx.drawImage(
          img,
          0,
          row * srcSliceH,
          iw,
          srcSliceH + 0.5,
          dx,
          dy,
          finalW,
          sliceH + 0.8
        );
      }
    } else {
      ctx.drawImage(img, -finalW * 0.5, -finalH * 0.5, finalW, finalH);
    }
    ctx.restore();
  }
}

function drawHybridCampfire(ctx, glowCtx, W, H, scale, t, camp) {
  if (!camp || !camp.enabled) return;
  const fx = clampNumber(camp.xPct, 0.05, 0.95, 0.52) * W;
  const fy = clampNumber(camp.yPct, 0.15, 0.95, 0.74) * H;
  const cs = scale * clampNumber(camp.scale, 0.4, 2.5, 1.0);
  const intensity = clampNumber(camp.intensity, 0.2, 2.0, 1.0);
  const flick = 1 + (noise1D(t * 8.5, 11) - 0.5) * 0.18 + Math.sin(t * 14.3) * 0.05;

  // Warm ambient & bloom glow on both ctx and glowCtx so nearby image layers are lit
  for (const targetCtx of glowCtx ? [ctx, glowCtx] : [ctx]) {
    const isGlowPass = targetCtx === glowCtx;
    targetCtx.save();
    targetCtx.globalCompositeOperation = 'screen';
    const r = (isGlowPass ? 165 : 135) * cs * flick;
    const g = targetCtx.createRadialGradient(fx, fy - 18 * cs, 4 * cs, fx, fy - 16 * cs, r);
    g.addColorStop(0, `rgba(254, 240, 138, ${(0.55 * intensity).toFixed(3)})`);
    g.addColorStop(0.35, `rgba(249, 115, 22, ${(0.32 * intensity).toFixed(3)})`);
    g.addColorStop(1, 'rgba(249, 115, 22, 0)');
    targetCtx.fillStyle = g;
    targetCtx.beginPath();
    targetCtx.arc(fx, fy - 16 * cs, r, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.restore();
  }

  ctx.save();
  // Charred crossed firewood logs + stones
  ctx.fillStyle = '#1c1917';
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 1.4 * cs;
  for (const ang of [-0.36, 0.34]) {
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.roundRect(-22 * cs, -4 * cs, 44 * cs, 7 * cs, 3 * cs);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = '#44403c';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.ellipse(fx + i * 9 * cs, fy + 4 * cs, 5.2 * cs, 3.2 * cs, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Animated multi-layered flame tongues + bright core on glowCtx
  const drawFlames = (targetCtx, passMul) => {
    const layers = [
      { col: 'rgba(234, 88, 12, 0.88)', w: 17, h: 42 },
      { col: 'rgba(251, 146, 60, 0.92)', w: 12, h: 32 },
      { col: 'rgba(254, 249, 195, 0.96)', w: 6.5, h: 19 },
    ];
    for (let li = 0; li < layers.length; li++) {
      const fl = layers[li];
      const sway = (noise1D(t * 6.5 + li * 4, li + 1) - 0.5) * 11 * cs;
      const fh = fl.h * cs * flick * passMul;
      const fw = fl.w * cs * passMul;
      targetCtx.fillStyle = fl.col;
      targetCtx.beginPath();
      targetCtx.moveTo(fx - fw, fy - 2 * cs);
      targetCtx.quadraticCurveTo(fx - fw * 0.7, fy - fh * 0.55, fx + sway, fy - fh);
      targetCtx.quadraticCurveTo(fx + fw * 0.7, fy - fh * 0.55, fx + fw, fy - 2 * cs);
      targetCtx.closePath();
      targetCtx.fill();
    }
  };
  drawFlames(ctx, 1);
  if (glowCtx) {
    glowCtx.save();
    drawFlames(glowCtx, 1.08);
    glowCtx.restore();
  }

  // Soft rising smoke wisps
  for (let i = 0; i < 6; i++) {
    const prog = (t * 0.34 + i / 6) % 1;
    const sx = fx + Math.sin(t * 1.4 + i * 2.1) * (8 + prog * 18) * cs;
    const sy = fy - (28 + prog * 95) * cs;
    ctx.fillStyle = `rgba(148, 163, 184, ${((1 - prog) * 0.14).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, (5 + prog * 14) * cs, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rising glowing ember sparks on both ctx and glowCtx
  for (let i = 0; i < 16; i++) {
    const prog = (t * 0.55 + i * 0.21) % 1;
    const ex = fx + Math.sin(t * 3.1 + i * 1.7) * (10 + prog * 26) * cs + (i % 3 - 1) * 7 * cs;
    const ey = fy - (12 + prog * 115) * cs;
    const alpha = Math.sin(prog * Math.PI) * 0.92;
    const er = (1.1 + (1 - prog) * 1.6) * cs;
    ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#fb923c';
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();
    if (glowCtx) {
      glowCtx.save();
      glowCtx.fillStyle = '#fb923c';
      glowCtx.globalAlpha = alpha * 0.9;
      glowCtx.beginPath();
      glowCtx.arc(ex, ey, er * 1.8, 0, Math.PI * 2);
      glowCtx.fill();
      glowCtx.restore();
    }
  }
  ctx.restore();
}

function drawHybridEnvironmentalFx(ctx, glowCtx, metrics, t, hybridFx, activeLightSource) {
  if (!hybridFx || typeof hybridFx !== 'object') return;
  const { width: W, height: H, scale, groundY } = metrics;

  if (hybridFx.sunbeams) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 4; i++) {
      const topX = W * (0.14 + i * 0.22) + Math.sin(t * 0.4 + i) * 16 * scale;
      const beamW = (42 + (i % 2) * 28) * scale;
      const beamGrad = ctx.createLinearGradient(topX, 0, topX + W * 0.16, groundY);
      beamGrad.addColorStop(0, 'rgba(253, 230, 138, 0.22)');
      beamGrad.addColorStop(0.65, 'rgba(251, 191, 36, 0.08)');
      beamGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(topX - beamW * 0.5, -20);
      ctx.lineTo(topX + beamW * 0.5, -20);
      ctx.lineTo(topX + W * 0.24 + beamW, H * 0.92);
      ctx.lineTo(topX + W * 0.12 - beamW * 0.6, H * 0.92);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  if (hybridFx.mist) {
    ctx.save();
    for (let i = 0; i < 5; i++) {
      const mx = ((t * (12 + i * 3) + i * 190) % (W + 260)) - 130;
      const my = groundY - 8 * scale + (i % 3) * 12 * scale;
      const mw = (190 + (i % 2) * 90) * scale;
      const mistG = ctx.createRadialGradient(mx, my, 4, mx, my, mw * 0.5);
      mistG.addColorStop(0, 'rgba(226, 232, 240, 0.16)');
      mistG.addColorStop(1, 'rgba(226, 232, 240, 0)');
      ctx.fillStyle = mistG;
      ctx.beginPath();
      ctx.ellipse(mx, my, mw * 0.5, 28 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawHybridCampfire(ctx, glowCtx, W, H, scale, t, hybridFx.campfire);

  if (hybridFx.dustMotes) {
    drawAmbientParticles(ctx, W, H, scale, t, 'dust', 1.15, activeLightSource);
  }
  if (hybridFx.rainStreaks) {
    drawAmbientParticles(ctx, W, H, scale, t, 'rain', 1.15, activeLightSource);
  }
}

function drawCoverBackdropImage(ctx, img, W, H, opacity = 0.72, camX = 0) {
  const iw = img.naturalWidth || W;
  const ih = img.naturalHeight || H;
  const scaleCover = Math.max((W * 1.16) / iw, (H * 1.16) / ih);
  const drawW = iw * scaleCover;
  const drawH = ih * scaleCover;
  const parallaxShift = clampNumber(-camX * 0.08, -W * 0.06, W * 0.06, 0);
  const dx = (W - drawW) * 0.5 + parallaxShift;
  const dy = (H - drawH) * 0.5;
  ctx.save();
  ctx.globalAlpha = clampNumber(opacity, 0.05, 1.0, 0.72);
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.fillStyle = 'rgba(5, 7, 13, 0.34)';
  ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);
  ctx.restore();
}

export function getStageMetrics(orientation, canvasWidth = null, canvasHeight = null) {
  const isPortrait = orientation !== '16:9';
  const defaultW = isPortrait ? 1080 : 1920;
  const defaultH = isPortrait ? 1920 : 1080;
  const width = Number.isFinite(canvasWidth) && canvasWidth > 0 ? canvasWidth : defaultW;
  const height = Number.isFinite(canvasHeight) && canvasHeight > 0 ? canvasHeight : defaultH;
  const scale = isPortrait ? width / 540 : (height / 540) * 0.92;
  const groundY = isPortrait ? height * 0.72 : height * 0.74;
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

function drawMotivatedLightSource(ctx, W, H, t, lightSource) {
  if (!lightSource || !lightSource.enabled) return;
  const flickerMul = lightSource.flicker
    ? 1 + Math.sin(t * 11.3) * 0.045 + Math.cos(t * 17.7) * 0.025
    : 1;
  const lx = clampNumber(lightSource.xPct, 0, 1, 0.72) * W;
  const ly = clampNumber(lightSource.yPct, 0, 1, 0.38) * H;
  const baseRadius = Math.max(W, H) * clampNumber(lightSource.radius, 0.1, 1.2, 0.42) * flickerMul;
  const intensity = clampNumber(lightSource.intensity, 0, 1.5, 0.78);
  const hex = String(lightSource.color || '#fbbf24').trim();

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const grad = ctx.createRadialGradient(lx, ly, 2, lx, ly, baseRadius);
  grad.addColorStop(0, hex);
  grad.addColorStop(0.35, hex);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.globalAlpha = Math.min(0.42, 0.24 * intensity);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(lx, ly, baseRadius, 0, Math.PI * 2);
  ctx.fill();

  // Subtle warm inner core (never washes out characters)
  const coreRadius = baseRadius * 0.2;
  const core = ctx.createRadialGradient(lx, ly, 1, lx, ly, coreRadius);
  core.addColorStop(0, '#fffbeb');
  core.addColorStop(1, 'rgba(255, 251, 235, 0)');
  ctx.globalAlpha = Math.min(0.28, 0.14 * intensity * flickerMul);
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(lx, ly, coreRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAmbientParticles(ctx, W, H, scale, t, mode, density = 1.0, lightSource = null) {
  if (!mode || mode === 'none' || mode === 'preset') return;
  const count = Math.max(8, Math.round(36 * clampNumber(density, 0.2, 2.5, 1.0)));
  ctx.save();
  if (mode === 'rain') {
    const rainCount = Math.round(count * 1.4);
    ctx.lineCap = 'round';
    for (let i = 0; i < rainCount; i++) {
      const depth = i % 3 === 0 ? 1.0 : i % 3 === 1 ? 0.65 : 0.4;
      const speedY = 460 + depth * 220;
      const speedX = 110 + depth * 55;
      const rx = ((i * 83.7 - t * speedX) % (W + 60) + (W + 60)) % (W + 60) - 30;
      const ry = ((i * 59.3 + t * speedY) % (H + 40)) - 20;
      const len = (10 + depth * 12) * scale;
      ctx.strokeStyle = `rgba(186, 230, 253, ${(0.14 + depth * 0.2).toFixed(2)})`;
      ctx.lineWidth = Math.max(0.7, (0.7 + depth * 0.55) * scale);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - len * 0.24, ry + len);
      ctx.stroke();
    }
  } else if (mode === 'embers') {
    for (let i = 0; i < count; i++) {
      const ex = ((i * 89.7 + Math.sin(t * 1.4 + i) * 22 * scale) % (W + 20) + W + 20) % (W + 20) - 10;
      const ey = H - ((i * 53.9 + t * (28 + (i % 5) * 9)) % (H + 20));
      const pulse = 0.45 + 0.55 * Math.sin(t * 4.2 + i * 1.9);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(253, 224, 71, 0.85)' : 'rgba(251, 146, 60, 0.78)';
      ctx.globalAlpha = pulse * 0.82;
      ctx.beginPath();
      ctx.arc(ex, ey, (1.2 + (i % 3) * 0.65) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mode === 'dust') {
    const lx = lightSource?.enabled ? lightSource.xPct * W : W * 0.5;
    const ly = lightSource?.enabled ? lightSource.yPct * H : H * 0.45;
    for (let i = 0; i < count; i++) {
      const dx = ((i * 97.3 + t * (6 + (i % 4) * 3) + Math.sin(t * 0.8 + i) * 14) % (W + 20) + W + 20) % (W + 20) - 10;
      const dy = ((i * 61.1 + Math.cos(t * 0.65 + i * 1.3) * 18) % (H + 20) + H + 20) % (H + 20) - 10;
      const dist = Math.hypot(dx - lx, dy - ly);
      const nearLight = lightSource?.enabled ? Math.max(0.18, 1 - dist / (Math.max(W, H) * 0.48)) : 0.48;
      const shimmer = 0.55 + 0.45 * Math.sin(t * 2.1 + i * 2.3);
      ctx.fillStyle = lightSource?.enabled ? (lightSource.color || '#fde68a') : 'rgba(226, 232, 240, 0.75)';
      ctx.globalAlpha = nearLight * shimmer * 0.65;
      ctx.beginPath();
      ctx.arc(dx, dy, (1.0 + (i % 3) * 0.55) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawDynamicVignette(ctx, W, H, strength = 0.55) {
  const s = clampNumber(strength, 0, 1.0, 0.55);
  if (s <= 0.01) return;
  ctx.save();
  const rInner = Math.min(W, H) * 0.28;
  const rOuter = Math.hypot(W, H) * 0.56;
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.48, rInner, W * 0.5, H * 0.5, rOuter);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(0.65, `rgba(2, 4, 10, ${(s * 0.35).toFixed(3)})`);
  vig.addColorStop(1, `rgba(2, 4, 10, ${(s * 0.88).toFixed(3)})`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function drawLetterboxBars(ctx, W, H, enabled, amount = 0.11, isPortrait = false) {
  if (!enabled) return;
  const safeAmt = clampNumber(amount, 0.04, isPortrait ? 0.12 : 0.18, 0.11);
  const barH = Math.round(H * safeAmt);
  if (barH <= 0) return;
  ctx.save();
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, barH);
  ctx.fillRect(0, H - barH, W, barH);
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
  return lines.slice(0, 4);
}

function resolveCustomAssetAction(asset, shotText, shotAction, defaultAction, mood = '') {
  if (!asset) return defaultAction;
  const cachedActs = Array.isArray(asset.supportedActions) && asset.supportedActions.length > 0
    ? asset.supportedActions
    : extractActionsFromDrawCode(asset.drawCode || '');
  const actions = cachedActs.map((a) => String(a || '').trim()).filter((a) => a && !/^none$/i.test(a));
  if (actions.length === 0) return defaultAction;

  const lowerMap = new Map(actions.map((a) => [a.toLowerCase(), a]));
  const hay = `${shotText || ''} ${shotAction || ''} ${mood || ''}`.toLowerCase();

  // Direct substring match against supported action names
  for (const [low, orig] of lowerMap.entries()) {
    if (low.length >= 3 && hay.includes(low)) return orig.toLowerCase();
  }

  const pick = (patterns) => {
    for (const pat of patterns) {
      const found = actions.find((a) => pat.test(a.toLowerCase()));
      if (found) return found.toLowerCase();
    }
    return null;
  };

  const role = asset.assetRole || 'equipment';
  if (role === 'background') {
    if (/\b(storm|thunder|lightning|tempest)\b/.test(hay)) {
      const m = pick([/storm/, /night/, /pan/]);
      if (m) return m;
    }
    if (/\b(night|midnight|dark|horror|moon)\b/.test(hay)) {
      const m = pick([/night/, /storm/, /pan/]);
      if (m) return m;
    }
    if (/\b(sunset|dusk|orange|gold)\b/.test(hay)) {
      const m = pick([/sunset/, /dawn/, /pan/]);
      if (m) return m;
    }
    if (/\b(pan|travel|walk|run|chase)\b/.test(hay)) {
      const m = pick([/pan/, /day/, /dawn/]);
      if (m) return m;
    }
    return (pick([/pan/, /day/, /night/, /static/]) || actions[0]).toLowerCase();
  }

  if (role === 'overlay') {
    if (/\b(storm|heavy|clash|impact|burst|intense|rage)\b/.test(hay)) {
      return (pick([/heavy/, /storm/, /burst/, /medium/]) || actions[0]).toLowerCase();
    }
    if (/\b(calm|quiet|gentle|soft|light|whisper)\b/.test(hay)) {
      return (pick([/light/, /soft/, /medium/]) || actions[0]).toLowerCase();
    }
    return (pick([/medium/, /heavy/, /light/]) || actions[0]).toLowerCase();
  }

  if (/\b(run|sprint|gallop|scamper|chase|dash|rush|flee|race)\b/.test(hay)) {
    const m = pick([/gallop/, /scamper/, /run/, /hop/, /fly/, /trot/, /walk/]);
    if (m) return m;
  }
  if (/\b(jump|leap|hop|pounce|bound|bounce)\b/.test(hay)) {
    const m = pick([/hop/, /jump/, /rear/, /fly/, /run/]);
    if (m) return m;
  }
  if (/\b(attack|strike|slash|fire|shoot|roar|bite|clash|impact|alarm|beam)\b/.test(hay)) {
    const m = pick([/attack/, /fire/, /slash/, /roar/, /beam/, /alarm/, /glow/, /pulse/]);
    if (m) return m;
  }
  if (/\b(sniff|eat|chew|graze|search|inspect|examine|sense|uncover)\b/.test(hay)) {
    const m = pick([/sniff/, /graze/, /chew/, /whisker/, /glow/, /scan/, /peck/]);
    if (m) return m;
  }
  if (/\b(celebrate|victory|happy|wag|cheer|wave|dance|croak|pulse|glow)\b/.test(hay)) {
    const m = pick([/wag/, /wave/, /croak/, /glow/, /pulse/, /celebrat/, /rear/]);
    if (m) return m;
  }
  if (/\b(walk|travel|approach|roam|stalk|march)\b/.test(hay)) {
    const m = pick([/walk/, /trot/, /glide/, /swim/, /cruise/, /scamper/]);
    if (m) return m;
  }
  if (/\b(sit|rest|crouch|hide|wait|perch)\b/.test(hay)) {
    const m = pick([/sit/, /crouch/, /perch/, /hover/, /idle/]);
    if (m) return m;
  }

  // Prefer dynamic movement over flat idle if defaultAction implies motion
  if (defaultAction && lowerMap.has(defaultAction.toLowerCase())) {
    return defaultAction.toLowerCase();
  }
  return (pick([/walk/, /trot/, /hover/, /glow/, /idle/]) || actions[0]).toLowerCase();
}

function evaluateActorPath(actor, shotProg, W, H, groundY) {
  const path = Array.isArray(actor?.path) && actor.path.length > 0 ? actor.path : null;
  if (!path) {
    const x = clampNumber(Number(actor?.xPct ?? 0.5) * W, -W * 0.2, W * 1.2, W * 0.5);
    const y = Number.isFinite(Number(actor?.yPct)) ? Number(actor.yPct) * H : groundY;
    return { x, y };
  }
  const sorted = path.slice().sort((a, b) => (a.tPct ?? a.tFrac ?? 0) - (b.tPct ?? b.tFrac ?? 0));
  if (shotProg <= (sorted[0].tPct ?? sorted[0].tFrac ?? 0)) {
    return {
      x: Number(sorted[0].xPct ?? 0.5) * W,
      y: Number.isFinite(Number(sorted[0].yPct)) ? Number(sorted[0].yPct) * H : groundY,
    };
  }
  const last = sorted[sorted.length - 1];
  if (shotProg >= (last.tPct ?? last.tFrac ?? 1)) {
    return {
      x: Number(last.xPct ?? 0.5) * W,
      y: Number.isFinite(Number(last.yPct)) ? Number(last.yPct) * H : groundY,
    };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    const t0 = Number(a.tPct ?? a.tFrac ?? 0);
    const t1 = Number(b.tPct ?? b.tFrac ?? 1);
    if (shotProg >= t0 && shotProg <= t1) {
      const u = t1 > t0 ? smoothstep(t0, t1, shotProg) : 0;
      return {
        x: lerp(Number(a.xPct ?? 0.5) * W, Number(b.xPct ?? 0.5) * W, u),
        y: lerp(
          Number.isFinite(Number(a.yPct)) ? Number(a.yPct) * H : groundY,
          Number.isFinite(Number(b.yPct)) ? Number(b.yPct) * H : groundY,
          u
        ),
      };
    }
  }
  return { x: W * 0.5, y: groundY };
}

function evaluateActorAction(actor, asset, shotProg, _shotText, defaultAction, mood) {
  const seq = Array.isArray(actor?.actionSequence) && actor.actionSequence.length > 0 ? actor.actionSequence : null;
  let desiredAction = actor?.action || defaultAction;
  let actionProgress = shotProg;
  if (seq) {
    let activeStep = seq[0];
    for (const step of seq) {
      const s0 = Number(step.startPct ?? step.startFrac ?? 0);
      const s1 = Number(step.endPct ?? step.endFrac ?? 1);
      if (shotProg >= s0 - 1e-6) {
        activeStep = step;
        if (shotProg <= s1 + 1e-6) break;
      }
    }
    desiredAction = String(activeStep?.action || desiredAction || defaultAction).trim();
    const s0 = Number(activeStep?.startPct ?? activeStep?.startFrac ?? 0);
    const s1 = Math.max(s0 + 0.01, Number(activeStep?.endPct ?? activeStep?.endFrac ?? 1));
    actionProgress = Math.max(0, Math.min(1, (shotProg - s0) / (s1 - s0)));
  }
  const resolved = asset
    ? resolveCustomAssetAction(asset, desiredAction, desiredAction, defaultAction, mood)
    : desiredAction.toLowerCase();
  return { action: resolved, actionProgress };
}

function renderSceneInteractionsAndFx(ctx, glowCtx, metrics, activeShot, shotProg, t, actorPosMap) {
  const { width: W, height: H, groundY, scale } = metrics;
  const shotDur = Math.max(0.4, Number(activeShot?.end ?? 2) - Number(activeShot?.start ?? 0));
  const interactions = Array.isArray(activeShot?.interactions) ? activeShot.interactions : [];
  for (const ev of interactions) {
    const s0 = ev.startPct != null ? Number(ev.startPct) : (ev.offsetSec != null ? Number(ev.offsetSec) / shotDur : 0);
    const s1 = ev.endPct != null ? Number(ev.endPct) : (ev.durationSec != null ? s0 + Number(ev.durationSec) / shotDur : 1);
    if (shotProg < s0 || shotProg > s1) continue;
    const localP = s1 > s0 ? Math.max(0, Math.min(1, (shotProg - s0) / (s1 - s0))) : 0.5;
    const src = actorPosMap.get(ev.sourceId || ev.sourceActorId);
    const dst = actorPosMap.get(ev.targetId || ev.targetActorId);
    const sx = src ? src.x : W * 0.35;
    const sy = src ? src.y - 44 * scale * (src.scale || 1) : groundY - 46 * scale;
    const tx = dst ? dst.x : W * 0.72;
    const ty = dst ? dst.y - 40 * scale * (dst.scale || 1) : groundY - 44 * scale;

    if (ev.type === 'beam' || ev.type === 'heat_vision' || ev.type === 'drain') {
      const beamCol = ev.color || (ev.type === 'drain' ? '#a855f7' : '#ef4444');
      const eyeY = sy - 14 * scale;
      const pulse = 1 + Math.sin(t * 28) * 0.25;
      for (const targetCtx of glowCtx ? [ctx, glowCtx] : [ctx]) {
        targetCtx.save();
        targetCtx.lineCap = 'round';
        targetCtx.strokeStyle = beamCol;
        targetCtx.globalAlpha = 0.42;
        targetCtx.lineWidth = 8.5 * scale * pulse;
        targetCtx.beginPath();
        targetCtx.moveTo(sx, eyeY);
        targetCtx.lineTo(tx, ty);
        targetCtx.stroke();
        targetCtx.strokeStyle = '#fef08a';
        targetCtx.globalAlpha = 0.92;
        targetCtx.lineWidth = 2.8 * scale;
        targetCtx.beginPath();
        targetCtx.moveTo(sx, eyeY);
        targetCtx.lineTo(tx, ty);
        targetCtx.stroke();
        targetCtx.restore();
      }
      drawHitSplatter(ctx, tx, ty, tx >= sx ? 1 : -1, scale * 0.9, 0.85, t, false);
    } else if (ev.type === 'strike' || ev.type === 'punch_impact' || ev.type === 'kick_impact' || ev.type === 'collide') {
      const dir = tx >= sx ? 1 : -1;
      drawSlashArc(ctx, (sx + tx) * 0.5, (sy + ty) * 0.5, dir, scale * 0.95, localP, ev.color || '#fde047', glowCtx);
      if (localP > 0.35) {
        drawHitSplatter(ctx, tx, ty, dir, scale * 0.85, ev.intensity ?? 0.9, t, false);
        drawImpactCracks(ctx, tx, Math.min(groundY, ty + 32 * scale), scale * 0.8, 0.7, Math.floor(t * 10));
      }
    }
  }

  const fxEvents = Array.isArray(activeShot?.fxEvents) ? activeShot.fxEvents : [];
  for (const fx of fxEvents) {
    const s0 = fx.startPct != null ? Number(fx.startPct) : (fx.offsetSec != null ? Number(fx.offsetSec) / shotDur : 0);
    const s1 = fx.endPct != null ? Number(fx.endPct) : (fx.durationSec != null ? s0 + Number(fx.durationSec) / shotDur : 1);
    if (shotProg < s0 || shotProg > s1) continue;
    const localP = s1 > s0 ? Math.max(0, Math.min(1, (shotProg - s0) / (s1 - s0))) : 0.5;
    const targetActor = (fx.targetId || fx.targetActorId) ? actorPosMap.get(fx.targetId || fx.targetActorId) : null;
    const fxX = targetActor ? targetActor.x : clampNumber(Number(fx.xPct ?? fx.targetX ?? 0.5) * W, 0, W, W * 0.5);
    const fxY = targetActor
      ? targetActor.y - 38 * scale * (targetActor.scale || 1)
      : clampNumber(Number(fx.yPct ?? fx.targetY ?? 0.5) * H, 0, H, groundY - 40 * scale);
    const kind = fx.fxType || fx.type;

    if (kind === 'explosion_flash' || kind === 'explosion' || kind === 'shockwave' || kind === 'sun_return') {
      const rad = (24 + localP * 115) * scale * (fx.intensity ?? 1);
      const alpha = Math.max(0, (1 - localP * 0.72) * 0.88);
      for (const targetCtx of glowCtx ? [ctx, glowCtx] : [ctx]) {
        targetCtx.save();
        const grad = targetCtx.createRadialGradient(fxX, fxY, 2 * scale, fxX, fxY, rad);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.35, fx.color || '#fde047');
        grad.addColorStop(0.75, 'rgba(249, 115, 22, 0.45)');
        grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
        targetCtx.globalAlpha = alpha;
        targetCtx.fillStyle = grad;
        targetCtx.beginPath();
        targetCtx.arc(fxX, fxY, rad, 0, Math.PI * 2);
        targetCtx.fill();
        targetCtx.restore();
      }
    } else if (kind === 'energy_charge') {
      const rad = (48 * (1 - localP * 0.45)) * scale;
      ctx.save();
      ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 14);
      ctx.strokeStyle = fx.color || '#38bdf8';
      ctx.lineWidth = 2.4 * scale;
      ctx.beginPath();
      ctx.arc(fxX, fxY, Math.max(4, rad), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (kind === 'impact_sparks' || kind === 'sparks' || kind === 'dust_burst') {
      drawDustPlume(ctx, fxX, groundY, 1, scale, fx.intensity ?? 0.85, t);
      drawHitSplatter(ctx, fxX, fxY, 1, scale * 0.85, fx.intensity ?? 0.85, t, false);
    } else if (kind === 'falling_debris' || kind === 'collapsing_buildings') {
      drawDustPlume(ctx, fxX, groundY, 1, scale * 1.15, fx.intensity ?? 0.9, t);
      ctx.save();
      ctx.fillStyle = 'rgba(71, 85, 105, 0.9)';
      for (let d = 0; d < 8; d++) {
        const dx = fxX + ((d - 3.5) * 16 + Math.sin(t * 3 + d) * 6) * scale;
        const dy = ((localP * groundY * 0.85 + d * 28 * scale) % Math.max(40, groundY));
        ctx.fillRect(dx, dy, (4 + (d % 3) * 2) * scale, (3 + (d % 2) * 2) * scale);
      }
      ctx.restore();
    } else if (kind === 'rescue_lift') {
      const heroPt = actorPosMap.get('hero_1');
      const rx = heroPt ? heroPt.x : fxX;
      const ry = heroPt ? heroPt.y - 36 * scale : fxY;
      for (const targetCtx of glowCtx ? [ctx, glowCtx] : [ctx]) {
        targetCtx.save();
        const rg = targetCtx.createRadialGradient(rx, ry, 4 * scale, rx, ry, 48 * scale);
        rg.addColorStop(0, 'rgba(254, 249, 195, 0.65)');
        rg.addColorStop(1, 'rgba(250, 204, 21, 0)');
        targetCtx.fillStyle = rg;
        targetCtx.beginPath();
        targetCtx.arc(rx, ry, 48 * scale, 0, Math.PI * 2);
        targetCtx.fill();
        targetCtx.restore();
      }
    } else if (kind === 'heat_beam') {
      const hx = clampNumber(Number(fx.targetX ?? 0.7) * W, 0, W, W * 0.7);
      const hy = clampNumber(Number(fx.targetY ?? 0.54) * H, 0, H, groundY - 40 * scale);
      const heroPt = actorPosMap.get('hero_1');
      if (heroPt) {
        drawHitSplatter(ctx, hx, hy, 1, scale * 0.85, 0.85, t, false);
      }
    }
  }
}

function renderSceneTransition(ctx, W, H, activeShot, t) {
  const trans = activeShot?.transitionIn;
  if (!trans || !trans.type || trans.type === 'cut') return;
  const dur = clampNumber(trans.durationSec, 0.08, 1.2, 0.25);
  const age = Math.max(0, t - Number(activeShot?.start ?? 0));
  if (age >= dur) return;
  const p = clampNumber(age / dur, 0, 1, 1);

  ctx.save();
  if (trans.type === 'fade' || trans.type === 'fade_black' || trans.type === 'crossfade') {
    ctx.fillStyle = '#05060b';
    ctx.globalAlpha = (1 - p) * 0.85;
    ctx.fillRect(0, 0, W, H);
  } else if (trans.type === 'wipe') {
    ctx.fillStyle = '#05060b';
    ctx.fillRect(W * p, 0, W * (1 - p), H);
  } else if (trans.type === 'impact' || trans.type === 'flash') {
    ctx.fillStyle = '#fef08a';
    ctx.globalAlpha = (1 - p) * 0.55;
    ctx.fillRect(0, 0, W, H);
  } else if (trans.type === 'whip' || trans.type === 'whip_pan') {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    const barW = W * 0.35 * (1 - p);
    ctx.fillRect(0, 0, barW, H);
    ctx.fillRect(W - barW, 0, barW, H);
  }
  ctx.restore();
}

function drawCaptionsOverlay(ctx, W, H, isPortrait, scale, t, state) {
  const rawCues =
    Array.isArray(state.voiceCues) && state.voiceCues.length > 0
      ? state.voiceCues
      : state.captions;
  if (!state.captionEnabled || !Array.isArray(rawCues) || rawCues.length === 0) {
    return;
  }
  const activeIdx = rawCues.findIndex((c) => t >= c.start && t <= c.end);
  const activeCue = activeIdx >= 0 ? rawCues[activeIdx] : null;
  if (!activeCue || !activeCue.text) return;

  const style = state.captionStyle || 'bottom';
  const cueDur = Math.max(0.25, activeCue.end - activeCue.start);
  const cueProg = clampNumber((t - activeCue.start) / cueDur, 0, 1, 0);
  // Frame-0 instant hook readability: first cue starts crisp at alpha=1, subsequent cues pop quickly over 6%
  const fadeIn = activeIdx === 0 ? 1.0 : smoothstep(0, 0.06, cueProg);
  const fadeOut = 1 - smoothstep(0.92, 1.0, cueProg);
  const fade = Math.max(0, Math.min(1, fadeIn * fadeOut));

  // Split cue into punchy 2-4 word karaoke chunks matching reference Edutainment Shorts pacing
  const allWords = String(activeCue.text || '').trim().split(/\s+/).filter(Boolean);
  if (allWords.length === 0) return;
  const wordsPerChunk = isPortrait ? 3 : 5;
  const chunkCount = Math.max(1, Math.ceil(allWords.length / wordsPerChunk));
  const chunkIdx = Math.min(chunkCount - 1, Math.floor(cueProg * chunkCount));
  const chunkWords = allWords.slice(chunkIdx * wordsPerChunk, (chunkIdx + 1) * wordsPerChunk);
  const chunkLocalProg = clampNumber(cueProg * chunkCount - chunkIdx, 0, 0.999, 0);
  const whisperWord = findActiveWhisperWord(state.wordTimings, t);
  let activeWordLocalIdx = Math.min(chunkWords.length - 1, Math.floor(chunkLocalProg * chunkWords.length));
  if (whisperWord) {
    const cleanW = whisperWord.word.replace(/[^\w']/g, '').toLowerCase();
    const matchedChunkIdx = chunkWords.findIndex(
      (w) => String(w || '').replace(/[^\w']/g, '').toLowerCase() === cleanW
    );
    if (matchedChunkIdx >= 0) {
      activeWordLocalIdx = matchedChunkIdx;
    }
  }

  // Subtle Remotion spring entrance per chunk so each new phrase has tactile snap
  const springIn = spring(chunkLocalProg * 0.45, { stiffness: 360, damping: 16 });
  const popScale = 0.94 + springIn * 0.06;

  ctx.save();
  ctx.globalAlpha = fade;
  const baseFont = isPortrait ? 19.5 : 21;
  const fontSize = Math.round(baseFont * scale * (style === 'bold' ? 1.12 : 1.04) * popScale);
  ctx.font = `800 ${fontSize}px Inter, system-ui, sans-serif`;
  ctx.textBaseline = 'middle';

  // Keep centered 1-3 bold words strictly inside YouTube Shorts safe zone (above bottom 380px, left of right 180px)
  const safeRightX = isPortrait ? W - 184 : W - 40;
  const maxBoxW = isPortrait ? Math.min(W * 0.64, (safeRightX - W * 0.5) * 2) : W * 0.84;
  const chunkText = chunkWords
    .join(' ')
    .replace(/([.!?,;:])([A-Za-z0-9])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  const lines = wrapCaptionLines(ctx, chunkText, maxBoxW - 28 * scale);
  if (lines.length === 0) {
    ctx.restore();
    return;
  }

  const isBorderlessCutoutCaption =
    style === 'bold' || state.visualStyle === 'edutainment_cutout' || state.visualStyle === 'auto';
  const transformedLines = isBorderlessCutoutCaption ? lines.map((ln) => ln.toUpperCase()) : lines;
  const lineH = fontSize * 1.26;
  const textBlockH = transformedLines.length * lineH;
  const padX = 18 * scale;
  const padY = 9 * scale;

  let longestLineW = 0;
  for (const ln of transformedLines) {
    const w = typeof ctx.measureText === 'function' ? ctx.measureText(ln).width : ln.length * fontSize * 0.64;
    if (w > longestLineW) longestLineW = w;
  }
  const boxW = Math.min(maxBoxW, longestLineW + padX * 2);
  const boxH = textBlockH + padY * 2;
  const safeZoneMaxY = isPortrait ? Math.min(1380, H - 390) : H * 0.86;
  const rawCenterY =
    Number.isFinite(Number(state.captionY)) && Number(state.captionY) > 0
      ? Number(state.captionY)
      : style === 'center'
      ? H * 0.48
      : isPortrait
      ? H * 0.69
      : H * 0.86;
  const centerY = Math.min(safeZoneMaxY - boxH * 0.5, rawCenterY);
  const centerX = isPortrait ? Math.min(safeRightX - boxW * 0.5, W * 0.5) : W * 0.5;

  if (!isBorderlessCutoutCaption) {
    const bx = centerX - boxW / 2;
    const by = centerY - boxH / 2;
    ctx.fillStyle = 'rgba(6, 9, 16, 0.80)';
    ctx.strokeStyle = 'rgba(245, 206, 78, 0.32)';
    ctx.lineWidth = Math.max(1, 1.2 * scale);
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(bx, by, boxW, boxH, 12 * scale);
    } else {
      ctx.rect(bx, by, boxW, boxH);
    }
    ctx.fill();
    ctx.stroke();
  }

  // Render line word-by-word so the active spoken word pops in Studio Gold (#F5CE4E)
  const spaceW = Math.max(
    fontSize * 0.44,
    (typeof ctx.measureText === 'function' ? ctx.measureText(' ').width : fontSize * 0.34) * 1.25
  );
  let globalWordCursor = 0;
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, 5.2 * scale);
  const vsMeta = VISUAL_STYLE_META[state.visualStyle || 'auto'] || VISUAL_STYLE_META.auto;
  const isLightBoard = Boolean(vsMeta.lightBg);
  ctx.strokeStyle = isLightBoard ? 'rgba(255, 255, 255, 0.92)' : 'rgba(5, 7, 12, 0.94)';
  ctx.textAlign = 'left';

  for (let li = 0; li < transformedLines.length; li++) {
    const ly = centerY - textBlockH / 2 + lineH * (li + 0.5);
    const lineWords = transformedLines[li].split(/\s+/).filter(Boolean);
    const lineWidths = lineWords.map((w) =>
      typeof ctx.measureText === 'function' ? ctx.measureText(w).width : w.length * fontSize * 0.64
    );
    const totalLineW =
      lineWidths.reduce((acc, w) => acc + w, 0) + spaceW * Math.max(0, lineWords.length - 1);
    let cursorX = centerX - totalLineW / 2;

    for (let wi = 0; wi < lineWords.length; wi++) {
      const word = lineWords[wi];
      const wWidth = lineWidths[wi];
      const isActiveWord = globalWordCursor === activeWordLocalIdx;
      const isPastWord = globalWordCursor < activeWordLocalIdx;
      const wordPop = isActiveWord ? 1.12 : 1.0;
      ctx.save();
      ctx.translate(cursorX + wWidth * 0.5, ly);
      ctx.scale(wordPop, wordPop);
      if (isBorderlessCutoutCaption || style === 'bold') {
        ctx.lineWidth = Math.max(4, 6.8 * scale);
        if (typeof ctx.strokeText === 'function') {
          ctx.strokeText(word, -wWidth * 0.5, 0);
        }
      }
      if (isLightBoard) {
        ctx.fillStyle = isActiveWord ? vsMeta.accent : isPastWord ? '#0f172a' : '#334155';
      } else {
        ctx.fillStyle = isActiveWord ? '#facc15' : isPastWord ? '#ffffff' : 'rgba(241, 245, 249, 0.92)';
      }
      ctx.fillText(word, -wWidth * 0.5, 0);
      ctx.restore();
      cursorX += wWidth + spaceW;
      globalWordCursor++;
    }
  }
  ctx.restore();
}

/**
 * Renders style-locked backdrops (A1.1, A1.2, A2.1, A2.2, B5, B9) with strict figure-ground separation.
 */
function drawVisualStyleStageBackdrop(ctx, metrics, t, camX, visualStyle, shotText = '') {
  const { width: W, height: H, scale, groundY } = metrics;
  ctx.save();

  if (visualStyle === 'a1_bw_white') {
    // A1.1 Classic Ink: crisp white studio paper + perspective radial lines & bold obsidian pillars
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#f8fafc');
    bgGrad.addColorStop(0.75, '#eef2f6');
    bgGrad.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);

    // Vanishing-point perspective rays for classic viral Shorts depth
    const vpX = W * 0.5 - ((camX * 0.08) % (40 * scale));
    const vpY = groundY - 48 * scale;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.lineWidth = Math.max(0.8, 1.1 * scale);
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(vpX, vpY);
      ctx.lineTo(vpX + Math.cos(ang) * Math.max(W, H) * 1.1, vpY + Math.sin(ang) * Math.max(W, H) * 1.1);
      ctx.stroke();
    }

    // Monochrome obsidian monoliths framing the character
    const pillars = [
      { rx: 0.16, w: 34, h: 210 },
      { rx: 0.78, w: 26, h: 155 },
      { rx: 0.89, w: 40, h: 235 },
    ];
    for (const p of pillars) {
      const px = W * p.rx - ((camX * 0.25) % (W * 0.5));
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px - (p.w * scale) / 2, groundY - p.h * scale, p.w * scale, p.h * scale);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px - (p.w * 0.62) * scale, groundY - p.h * scale - 6 * scale, p.w * 1.24 * scale, 8 * scale);
      ctx.fillRect(px - (p.w * 0.62) * scale, groundY - 7 * scale, p.w * 1.24 * scale, 7 * scale);
    }
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    ctx.beginPath();
    ctx.moveTo(-W * 0.35, groundY);
    ctx.lineTo(W * 1.35, groundY);
    ctx.stroke();
  } else if (visualStyle === 'a1_bw_black') {
    // A1.2 White on Black: obsidian stage + dramatic overhead spotlight cone
    ctx.fillStyle = '#030509';
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);
    const beam = ctx.createRadialGradient(W * 0.5, groundY - 40 * scale, 10 * scale, W * 0.5, groundY - 40 * scale, Math.max(W, H) * 0.56);
    beam.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    beam.addColorStop(0.55, 'rgba(148, 163, 184, 0.05)');
    beam.addColorStop(1, 'rgba(3, 5, 9, 0)');
    ctx.fillStyle = beam;
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = Math.max(1.2, 1.5 * scale);
    ctx.beginPath();
    ctx.moveTo(-W * 0.35, groundY);
    ctx.lineTo(W * 1.35, groundY);
    ctx.stroke();
  } else if (visualStyle === 'a2_minimal_tech') {
    // A2.1 Minimal Tech: bright studio space + architectural grid + glowing cyan glass cards
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);
    const gridStep = 34 * scale;
    const shiftX = (camX * 0.2) % gridStep;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = Math.max(0.8, scale);
    for (let x = -shiftX; x < W * 1.2; x += gridStep) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, groundY);
      ctx.stroke();
    }
    for (let y = 0; y < groundY; y += gridStep) {
      ctx.beginPath();
      ctx.moveTo(-W * 0.2, y);
      ctx.lineTo(W * 1.2, y);
      ctx.stroke();
    }
    // Floating glassmorphism tech UI panels
    for (let i = 0; i < 3; i++) {
      const px = W * (0.14 + i * 0.34) - ((camX * 0.16) % (W * 0.3));
      const py = H * (0.24 + (i % 2) * 0.12) + Math.sin(t * 1.6 + i) * 5 * scale;
      const pw = 88 * scale;
      const ph = 52 * scale;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.strokeStyle = i === 1 ? 'rgba(6, 182, 212, 0.72)' : 'rgba(148, 163, 184, 0.48)';
      ctx.lineWidth = Math.max(1.2, 1.5 * scale);
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(px, py, pw, ph, 8 * scale);
      else ctx.rect(px, py, pw, ph);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = i === 1 ? 'rgba(6, 182, 212, 0.28)' : 'rgba(148, 163, 184, 0.22)';
      ctx.fillRect(px + 10 * scale, py + 12 * scale, pw * 0.55, 5 * scale);
      ctx.fillRect(px + 10 * scale, py + 24 * scale, pw * 0.72, 4 * scale);
    }
    // Clean split architectural platform floor
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-W * 0.35, groundY, W * 1.7, H * 0.7);
    ctx.strokeStyle = '#06b6d4';
    ctx.lineWidth = Math.max(1.8, 2.2 * scale);
    ctx.beginPath();
    ctx.moveTo(-W * 0.35, groundY);
    ctx.lineTo(W * 1.35, groundY);
    ctx.stroke();
  } else if (visualStyle === 'a2_colorful_story') {
    // A2.2 Colorful Story: golden twilight horizon sky + sculpted slate terrain with sharp character contrast
    const sky = ctx.createLinearGradient(0, 0, 0, groundY);
    sky.addColorStop(0, '#1e293b');
    sky.addColorStop(0.55, '#475569');
    sky.addColorStop(1, '#d97706');
    ctx.fillStyle = sky;
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);

    // Distant twilight ridge + foreground darker cliff silhouette
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(-W * 0.2, groundY);
    ctx.lineTo(W * 0.18, groundY - 96 * scale);
    ctx.lineTo(W * 0.48, groundY - 54 * scale);
    ctx.lineTo(W * 0.82, groundY - 118 * scale);
    ctx.lineTo(W * 1.25, groundY);
    ctx.closePath();
    ctx.fill();

    const gGrad = ctx.createLinearGradient(0, groundY, 0, H);
    gGrad.addColorStop(0, '#0f172a');
    gGrad.addColorStop(1, '#020617');
    ctx.fillStyle = gGrad;
    ctx.fillRect(-W * 0.35, groundY, W * 1.7, H * 0.75);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = Math.max(1.4, 1.8 * scale);
    ctx.beginPath();
    ctx.moveTo(-W * 0.35, groundY);
    ctx.lineTo(W * 1.35, groundY);
    ctx.stroke();
  } else if (visualStyle === 'b9_whiteboard') {
    // B9 Whiteboard Sketch: pure white matte canvas + faint dot grid & hand-sketched floor rule
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    const dotStep = 28 * scale;
    for (let x = 20 * scale; x < W; x += dotStep) {
      for (let y = 24 * scale; y < groundY; y += dotStep) {
        ctx.fillRect(x, y, Math.max(1, 1.4 * scale), Math.max(1, 1.4 * scale));
      }
    }
    // Sketchy subtle frame border & hand-drawn horizon line
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = Math.max(1.8, 2.2 * scale);
    ctx.beginPath();
    ctx.moveTo(18 * scale, groundY);
    ctx.quadraticCurveTo(W * 0.5, groundY + Math.sin(t * 0.4) * 1.2 * scale, W - 18 * scale, groundY - 1 * scale);
    ctx.stroke();
    if (/\b(shop|bell|clock|money|idea|book|goal|star)\b/.test(shotText)) {
      // Minimal hand-drawn chalk accent icon in upper backdrop space
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
      ctx.lineWidth = Math.max(1.4, 1.8 * scale);
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.28, 26 * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    // B5 Character Explainer: deep slate studio with warm center stage halo
    const studioBg = ctx.createLinearGradient(0, 0, 0, H);
    studioBg.addColorStop(0, '#090d16');
    studioBg.addColorStop(0.65, '#111827');
    studioBg.addColorStop(1, '#1e293b');
    ctx.fillStyle = studioBg;
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);
    const halo = ctx.createRadialGradient(W * 0.5, groundY - 60 * scale, 12 * scale, W * 0.5, groundY - 60 * scale, W * 0.52);
    halo.addColorStop(0, 'rgba(245, 206, 78, 0.16)');
    halo.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(245, 206, 78, 0.42)';
    ctx.lineWidth = Math.max(1.4, 1.8 * scale);
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(W, groundY);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Renders recognizable bottom-right explainer presenter badge in B5 Character Explainer style.
 */
function drawExplainerCornerAvatar(ctx, W, H, isPortrait, scale, t, isTalking, palette) {
  const r = (isPortrait ? 26 : 30) * scale;
  const cx = W - r - (isPortrait ? 18 : 26) * scale;
  const cy = H * (isPortrait ? 0.67 : 0.78);
  const bob = Math.sin(t * (isTalking ? 8.5 : 2.5)) * 2.2 * scale;
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = palette?.accent || '#f5ce4e';
  ctx.lineWidth = Math.max(1.8, 2.4 * scale);
  ctx.beginPath();
  ctx.arc(cx, cy + bob, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Crisp stylized host head + headphones + expressive talking mouth
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(cx, cy + bob + 2 * scale, r * 0.46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(cx, cy + bob - 1 * scale, r * 0.48, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(cx - 4 * scale, cy + bob + 1 * scale, 1.6 * scale, 0, Math.PI * 2);
  ctx.arc(cx + 4 * scale, cy + bob + 1 * scale, 1.6 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  const mouthOpen = isTalking ? 1.8 + Math.abs(Math.sin(t * 14)) * 2.6 : 1.0;
  ctx.ellipse(cx, cy + bob + 6.5 * scale, 3.2 * scale, mouthOpen * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Computes deterministic framing (`z`, `px`, `py`) for a shot timestamp so both 2D stage
 * transforms and Three.js `PerspectiveCamera` stay synchronized.
 */
function smootherstep01(edge0, edge1, x) {
  const span = Math.max(0.0001, edge1 - edge0);
  const u = Math.max(0, Math.min(1, (x - edge0) / span));
  return u * u * u * (u * (u * 6 - 15) + 10);
}

/**
 * FPS-independent camera creep: +6%/s on holds, +18%/s for 0.4s on punch/emphasis words,
 * capped at +20% (1.20x) per shot. Pure function of elapsed time.
 */
export function computeCameraCreepZoom(localShotTime = 0, isEmphasis = false, emphasisElapsedSec = 0) {
  const lt = Math.max(0, Number(localShotTime) || 0);
  const baseCreep = 0.06 * lt;
  const punchCreep =
    isEmphasis && emphasisElapsedSec >= 0
      ? 0.18 * Math.min(0.4, Math.max(0, Number(emphasisElapsedSec) || 0))
      : 0;
  return 1 + Math.min(0.2, baseCreep + punchCreep);
}

export function computeShotCamera({
  shotObj,
  prog = 0,
  localShotTime = null,
  wordTimings = null,
  t = 0,
  W = 1080,
  H = 1920,
  groundY = 1280,
  scale = 2.0,
  zoom = 1.0,
  helperScreenX = 360,
  focalTargetX = 720,
  heroScaleMul = 1.0,
  compScale = 2.0,
  hasDiscreteShots = true,
  activeShot = null,
} = {}) {
  const cam = shotObj?.camera || 'wide_establishing';
  const focalHint = shotObj?.focalEntity || 'auto';
  const isTensionHold = Boolean(shotObj?.holdStill || shotObj?.tensionHold);
  const shotStart = Number(shotObj?.start ?? 0);
  const shotEnd = Number(shotObj?.end ?? shotStart + 3);
  const shotSpan = Math.max(0.5, shotEnd - shotStart);
  const lt = Number.isFinite(Number(localShotTime)) && localShotTime !== null
    ? Math.max(0, Number(localShotTime))
    : Math.max(0, prog) * shotSpan;
  const glideDur = Math.max(0.6, Math.min(1.3, shotSpan * 0.38));
  const camDriftP = isTensionHold ? 0 : smootherstep01(0, glideDur, lt);

  // Detect emphasis/punch word boost (18%/s for 0.4s) deterministically from wordTimings or shot text
  let isEmphasis = false;
  let emphasisElapsed = 0;
  if (Array.isArray(wordTimings) && wordTimings.length > 0) {
    const absT = Number(t) || (shotStart + lt);
    const punchWord = wordTimings.find(
      (w) =>
        w &&
        Number.isFinite(Number(w.start)) &&
        absT >= Number(w.start) &&
        absT <= Number(w.start) + 0.4 &&
        /\b(never|zero|every|always|trap|explode|bang|pop|snap|boom|dead|only|wrong)\b/i.test(String(w.word || ''))
    );
    if (punchWord) {
      isEmphasis = true;
      emphasisElapsed = absT - Number(punchWord.start);
    }
  } else if (shotObj?.emphasisAt !== undefined && lt >= Number(shotObj.emphasisAt)) {
    isEmphasis = true;
    emphasisElapsed = lt - Number(shotObj.emphasisAt);
  }
  const creepMul = isTensionHold ? 1 : computeCameraCreepZoom(lt, isEmphasis, emphasisElapsed);
  let z = zoom;
  let px = W * 0.5;
  let py = groundY - 50 * scale;

  switch (cam) {
    case 'wide_isolation':
      z = hasDiscreteShots ? lerp(0.94, 1.03, easeInOutCubic(camDriftP)) : 0.95;
      px = W * 0.5 + (isTensionHold ? 0 : (camDriftP - 0.5) * 26);
      py = groundY - 56 * scale;
      break;
    case 'wide_establishing':
      z = hasDiscreteShots
        ? activeShot?.scene === 1
          ? lerp(1.16, 1.04, easeInOutCubic(camDriftP))
          : lerp(1.02, 1.14, easeInOutCubic(camDriftP))
        : 1.02;
      px = clampNumber(lerp(W * 0.5, lerp(helperScreenX, focalTargetX, 0.5), 0.45), W * 0.2, W * 0.8, W * 0.5);
      py = groundY - 46 * scale;
      break;
    case 'hero_closeup':
      z = hasDiscreteShots ? lerp(1.52, 1.72, smoothstep(0, 1, camDriftP)) : 1.56;
      px = clampNumber(helperScreenX + 6 * scale, W * 0.18, W * 0.82, W * 0.45);
      py = groundY - 58 * heroScaleMul * scale;
      break;
    case 'opponent_closeup': {
      z = hasDiscreteShots ? lerp(1.48, 1.68, smoothstep(0, 1, camDriftP)) : 1.52;
      px = clampNumber(focalTargetX - 4 * scale, W * 0.18, W * 0.82, W * 0.58);
      const oppHeightOffset = focalHint === 'prop' ? 26 : focalHint === 'companion' ? 38 : 52;
      py = groundY - oppHeightOffset * compScale;
      break;
    }
    case 'action_tracking':
      z = hasDiscreteShots ? lerp(1.22, 1.38, easeInOutCubic(camDriftP)) : 1.24;
      px = clampNumber(lerp(helperScreenX, focalTargetX, 0.44), W * 0.2, W * 0.8, W * 0.5);
      py = groundY - 48 * scale;
      break;
    case 'impact_closeup':
      z = hasDiscreteShots ? lerp(1.46, 1.64, smoothstep(0, 0.45, camDriftP)) : 1.48;
      px = clampNumber(lerp(helperScreenX, focalTargetX, 0.56), W * 0.2, W * 0.8, W * 0.5);
      py = groundY - 46 * scale;
      break;
    case 'blueprint_xray':
    case 'split_compare':
      z = lerp(1.0, 1.05, easeInOutCubic(camDriftP));
      px = W * 0.5;
      py = H * 0.5;
      break;
    case 'victory_wide':
    default:
      z = hasDiscreteShots && cam === 'victory_wide' ? lerp(1.09, 1.01, easeInOutCubic(camDriftP)) : lerp(1.0, 1.06, camDriftP);
      px = clampNumber(lerp(W * 0.5, lerp(helperScreenX, focalTargetX, 0.45), 0.3), W * 0.2, W * 0.8, W * 0.5);
      py = groundY - 50 * scale;
      break;
  }

  if (Number.isFinite(shotObj?.zoomStart) || Number.isFinite(shotObj?.zoomEnd)) {
    const zs = Number.isFinite(shotObj?.zoomStart) ? shotObj.zoomStart : z;
    const ze = Number.isFinite(shotObj?.zoomEnd) ? shotObj.zoomEnd : zs;
    z = lerp(zs, ze, easeInOutCubic(prog));
  }
  if (cam === 'hero_closeup' || cam === 'opponent_closeup' || cam === 'impact_closeup') {
    z = Math.max(1.62, z);
  }
  const panTgt = shotObj?.panTarget || 'auto';
  if (panTgt === 'hero') {
    px = clampNumber(helperScreenX, W * 0.12, W * 0.88, px);
  } else if (panTgt === 'opponent') {
    px = clampNumber(focalTargetX, W * 0.12, W * 0.88, px);
  } else if (panTgt === 'center' || panTgt === 'wide_isolation') {
    px = W * 0.5;
  } else if (panTgt === 'custom') {
    px = clampNumber(W * (0.5 + (Number(shotObj?.panX) || 0)), W * 0.12, W * 0.88, W * 0.5);
    py = clampNumber(groundY - 50 * scale + H * (Number(shotObj?.panY) || 0), Math.max(H * 0.25, groundY - 110 * scale), groundY - 18 * scale, py);
  }
  if (shotObj?.cameraPath && typeof shotObj.cameraPath === 'object') {
    const cp = shotObj.cameraPath;
    const sx = clampNumber(Number(cp.startXPct ?? 0.5) * W, W * 0.1, W * 0.9, px);
    const ex = clampNumber(Number(cp.endXPct ?? cp.startXPct ?? 0.5) * W, W * 0.1, W * 0.9, sx);
    const sy = clampNumber(Number(cp.startYPct ?? 0.5) * H, H * 0.1, H * 0.9, py);
    const ey = clampNumber(Number(cp.endYPct ?? cp.startYPct ?? 0.5) * H, H * 0.1, H * 0.9, sy);
    px = lerp(sx, ex, easeInOutCubic(prog));
    py = lerp(sy, ey, easeInOutCubic(prog));
  }
  py = clampNumber(py, Math.max(H * 0.25, groundY - 110 * scale), groundY - 18 * scale, groundY - 50 * scale);
  return { z: z * creepMul, px, py };
}

/**
 * Pure deterministic renderer driven strictly by exact timestamp `seconds`.
 * Supports multi-template choreography (`rescue`, `chase`, `standoff`, `discovery`),
 * smooth `cameraZoom`, Lit 3D Three.js Stage + 2D Vector Puppets, and deterministic burned-in timed captions.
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

  const duration = clampNumber(state.duration, 4.0, MAX_SCENE_DURATION, 12.0);
  const t = clampNumber(seconds, 0, duration, 0);
  // Normalized 0..12s choreography timeline so templates scale cleanly across any duration
  const u = (t / duration) * 12.0;

  const theatreVals = state.cinemaKeyframesEnabled ? getTheatreValuesAtTime(t, state) : null;
  const activeEmotion = theatreVals?.emotion
    ? {
        eyebrowTilt: theatreVals.emotion.eyebrowTilt,
        headDroop: theatreVals.emotion.headDroop,
        shoulderSlump: theatreVals.emotion.shoulderSlump,
        breathingPace: theatreVals.emotion.breathingPace,
      }
    : getInterpolatedEmotionAtTime(state, t, 0.4);
  const baseLightSource = getEffectiveLightSourceAtTime(state, t);
  const activeLightSource = theatreVals?.lighting
    ? {
        ...baseLightSource,
        enabled: theatreVals.lighting.enabled,
        xPct: theatreVals.lighting.xPct,
        yPct: theatreVals.lighting.yPct,
        color: theatreVals.lighting.color,
        radius: theatreVals.lighting.radius,
        intensity: theatreVals.lighting.intensity,
        flicker: theatreVals.lighting.flicker,
      }
    : baseLightSource;
  const activeVisualStyle =
    state.visualStyle && VISUAL_STYLE_META[state.visualStyle] ? state.visualStyle : 'auto';
  const styleMeta = VISUAL_STYLE_META[activeVisualStyle] || VISUAL_STYLE_META.auto;
  const isLightBoardStyle = Boolean(styleMeta.lightBg);
  const autoDramaticMood =
    state.mood === 'candlelit_room' ||
    state.mood === 'rainy_streetlamp' ||
    state.mood === 'sunset_isolation' ||
    state.mood === 'horror';
  const effectiveRimLightEnabled = isLightBoardStyle
    ? false
    : Boolean(
        activeVisualStyle === 'a2_colorful_story' ||
          activeVisualStyle === 'a1_bw_black' ||
          activeVisualStyle === 'story_pack_25d' ||
          (theatreVals?.lighting ? theatreVals.lighting.rimLight : (state.rimLightEnabled || autoDramaticMood || activeLightSource.enabled))
      );
  const effectiveRimLightColor =
    activeVisualStyle === 'a1_bw_black'
      ? '#ffffff'
      : activeVisualStyle === 'a2_colorful_story'
      ? '#f5ce4e'
      : state.rimLightColor || activeLightSource.color || '#fde68a';
  const effectiveVignetteStrength = isLightBoardStyle
    ? 0
    : activeVisualStyle === 'a1_bw_black'
    ? 0.72
    : theatreVals?.lighting
    ? theatreVals.lighting.vignette
    : (state.vignetteStrength ?? 0.55);
  const effectiveSilhouetteMode = theatreVals?.emotion
    ? theatreVals.emotion.silhouetteMode
    : Boolean(state.silhouetteMode);
  const effectiveAccentColor = theatreVals?.emotion
    ? theatreVals.emotion.accentColor
    : (state.accentColor || '#ef4444');
  const effectiveLetterboxEnabled = theatreVals?.camera
    ? theatreVals.camera.letterbox
    : typeof state.letterboxEnabled === 'boolean' && state.letterboxEnabled
    ? true
    : state.orientation === '16:9' && (autoDramaticMood || Boolean(state.silhouetteMode));
  const assetState = {
    ...state,
    silhouetteMode: effectiveSilhouetteMode,
    accentColor: effectiveAccentColor,
    emotion: activeEmotion,
    lightSource: activeLightSource,
  };

  const metrics = getStageMetrics(state.orientation, canvasWidth, canvasHeight);
  const { width: W, height: H, isPortrait, scale, groundY } = metrics;
  const { glowCanvas, glowCtx } =
    !isLightBoardStyle && state.bloomEnabled !== false ? getGlowBuffer(W, H) : { glowCanvas: null, glowCtx: null };
  const palette = getMoodPreset(state.mood);
  const catalog = Array.isArray(assetCatalog) ? assetCatalog : getAssetCatalog();
  const enabledSet = new Set(state.enabledAssetIds || []);

  const template = state.storyTemplate || 'rescue';
  const zoom = clampNumber(state.cameraZoom, 0.85, 1.35, 1.0);

  const shotsList = Array.isArray(state.sceneShots) ? state.sceneShots : [];
  const imageLayers = Array.isArray(state.imageLayers) ? state.imageLayers : [];
  const hybridFx = state.hybridFx || null;
  const hasHybridContent =
    imageLayers.length > 0 ||
    Boolean(
      hybridFx &&
        (hybridFx.campfire?.enabled ||
          hybridFx.sunbeams ||
          hybridFx.mist ||
          hybridFx.dustMotes ||
          hybridFx.rainStreaks)
    );
  const backdropUrl = String(state.backdropImageUrl || '').trim();
  const hasMetaphorLayout = Boolean(state.storyLayout && state.storyLayout !== 'standard');
  const isBlankStage =
    !hasMetaphorLayout &&
    !String(state.storyTitle || '').trim() &&
    enabledSet.size === 0 &&
    !state.hasHorse &&
    !state.hasDog &&
    !state.hasLantern &&
    !state.hasBackpack &&
    !state.hasDroppedGear &&
    shotsList.length === 0 &&
    (!Array.isArray(state.captions) || state.captions.length === 0) &&
    (!state.creatureType || state.creatureType === 'auto') &&
    !state.twoFriendsMode;

  if (isBlankStage && !hasHybridContent) {
    // Pure obsidian base — no hardcoded preview template; Refine Frame owns the stage viewport cleanly
    ctx.fillStyle = '#05060b';
    ctx.fillRect(0, 0, W, H);
    const soloBackdropImg = getLoadedBackdropImage(backdropUrl);
    if (soloBackdropImg) {
      drawCoverBackdropImage(ctx, soloBackdropImg, W, H, state.backdropOpacity ?? 0.92, 0);
    }
    return;
  }

  if (isBlankStage && hasHybridContent) {
    // Standalone Image-to-2.5D Hybrid Scene Mode (render uploaded PNG/JPG layers + live environmental FX without template actors)
    const pDepth = clampNumber(state.parallaxDepth, 0, 1.5, 0.35);
    const swayX = Math.sin(t * 0.55) * W * 0.025 * pDepth;
    const swayY = Math.cos(t * 0.42) * H * 0.015 * pDepth;
    ctx.fillStyle = '#05060b';
    ctx.fillRect(0, 0, W, H);
    const soloBackdropImg = getLoadedBackdropImage(backdropUrl);
    if (soloBackdropImg) {
      drawCoverBackdropImage(ctx, soloBackdropImg, W, H, state.backdropOpacity ?? 0.92, 0);
    }
    ctx.save();
    if (Math.abs(zoom - 1.0) > 0.005) {
      ctx.translate(W * 0.5, H * 0.5);
      ctx.scale(zoom, zoom);
      ctx.translate(-W * 0.5, -H * 0.5);
    }
    drawHybridImageLayersPass(ctx, imageLayers, 'background', metrics, t, swayX, swayY, 0, zoom - 1);
    drawHybridImageLayersPass(ctx, imageLayers, 'midground', metrics, t, swayX, swayY, 0, zoom - 1);
    drawHybridEnvironmentalFx(ctx, glowCtx, metrics, t, hybridFx, activeLightSource);
    drawHybridImageLayersPass(ctx, imageLayers, 'foreground', metrics, t, swayX, swayY, 0, zoom - 1);
    ctx.restore();
    if (glowCanvas && glowCtx && state.bloomEnabled !== false) {
      const bloomAlpha = clampNumber(state.bloomIntensity, 0, 1.5, 0.65) * 0.68;
      if (bloomAlpha > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = Math.min(0.9, bloomAlpha);
        if ('filter' in ctx) ctx.filter = 'blur(10px)';
        ctx.drawImage(glowCanvas, 0, 0, W, H);
        ctx.restore();
      }
    }
    drawDynamicVignette(ctx, W, H, effectiveVignetteStrength);
    drawLetterboxBars(ctx, W, H, effectiveLetterboxEnabled, state.letterboxAmount ?? 0.09, isPortrait);
    return;
  }

  const activeShot = getActiveShotAtTime(state, t);
  const hasDiscreteShots = shotsList.length >= 2 && Boolean(activeShot);
  const shotIndex = activeShot ? Math.max(0, shotsList.findIndex((s) => s === activeShot)) : 0;
  const prevShot = hasDiscreteShots && shotIndex > 0 ? shotsList[shotIndex - 1] : null;
  const shotSpan = activeShot ? Math.max(0.25, (activeShot.end ?? duration) - (activeShot.start ?? 0)) : duration;
  const shotProg = activeShot ? clampNumber((t - (activeShot.start ?? 0)) / shotSpan, 0, 1, 0) : u / 12.0;

  // Per-scene asset visibility window: when discrete shots carry `activeAssetIds`, only show assets bound to this scene
  const hasPerSceneBindings = hasDiscreteShots && Array.isArray(activeShot?.activeAssetIds);
  const sceneEnabledSet = hasPerSceneBindings
    ? new Set(activeShot.activeAssetIds)
    : enabledSet;

  const hasHorse = hasPerSceneBindings ? sceneEnabledSet.has('horse') : Boolean(state.hasHorse || sceneEnabledSet.has('horse'));
  const hasDog = hasPerSceneBindings ? sceneEnabledSet.has('dog_companion') : Boolean(state.hasDog || sceneEnabledSet.has('dog_companion'));
  const hasLantern = hasPerSceneBindings ? sceneEnabledSet.has('lantern') : Boolean(state.hasLantern || sceneEnabledSet.has('lantern'));
  const hasBackpack = hasPerSceneBindings ? sceneEnabledSet.has('backpack') : Boolean(state.hasBackpack || sceneEnabledSet.has('backpack'));
  const hasDroppedGear = hasPerSceneBindings ? sceneEnabledSet.has('dropped_gear') : Boolean(state.hasDroppedGear || sceneEnabledSet.has('dropped_gear'));
  const hasShotgun = sceneEnabledSet.has('field_shotgun');
  const hasLongbow = sceneEnabledSet.has('longbow');
  const hasHat = sceneEnabledSet.has('ranger_hat');
  const hasScarf = sceneEnabledSet.has('explorer_scarf');

  const shotText = `${activeShot?.action || ''} ${activeShot?.visualCue || ''} ${activeShot?.captionText || ''}`.toLowerCase();
  const storyContext = [
    state.storyTitle || '',
    state.ttsText || '',
    ...shotsList.map((s) => `${s.action || ''} ${s.visualCue || ''} ${s.captionText || ''}`),
  ]
    .join(' ')
    .toLowerCase();

  const customBgs = [];
  const customChars = [];
  const customOpponentCharsRaw = [];
  let heroOverrideChar = null;
  const isWorkshopScene =
    state.sceneTheme === 'workshop' ||
    activeShot?.bgTheme === 'workshop' ||
    /\b(garage|workshop|workbench|mechanic|repair|shed|build.*bike|assemble.*bike)\b/.test(storyContext);
  const isWorkshopWorking =
    isWorkshopScene &&
    /\b(build|work|wrench|weld|assemble|repair|craft|grind|fix|tune|polish|hammer)\b/.test(shotText);
  const workshopExteriorAlpha =
    isWorkshopScene && (!hasDiscreteShots ? smoothstep(0.0, 0.3, 1 - u / 3.5) : shotIndex === 0 ? 1 - smoothstep(0.15, 0.72, shotProg) : 0);
  const workshopZoomBoost =
    isWorkshopScene && hasDiscreteShots && shotIndex === 0
      ? lerp(0.88, 1.18, easeInOutCubic(smoothstep(0.0, 0.82, shotProg)))
      : 1.0;

  let customMountAsset = null;
  const customStageProps = [];
  const customEquip = [];
  const customOverlays = [];
  for (const asset of catalog) {
    if ((!asset.isCustom && !asset.drawCode) || !sceneEnabledSet.has(asset.id)) continue;
    const role = asset.assetRole || 'equipment';
    const assetLabel = `${asset.name || ''} ${(asset.tags || []).join(' ')} ${asset.subCategory || ''}`.toLowerCase();
    const isMountCandidate =
      !customMountAsset &&
      asset.id !== 'horse' &&
      (asset.gripType === 'mount' ||
        (/\b(donkey|horse|mule|pony|camel|elephant|bike|bicycle|motorcycle|car|vehicle|sleigh|wagon|boat)\b/.test(assetLabel) &&
          role !== 'background' &&
          role !== 'overlay'));
    if (isMountCandidate) {
      customMountAsset = asset;
    } else if (role === 'background') customBgs.push(asset);
    else if (role === 'character') {
      const charText = assetLabel;
      const isHeroOverride =
        !heroOverrideChar &&
        (asset.heroOverride === true ||
          asset.gripType === 'hero_override' ||
          /\/\/\s*@role\s*:\s*hero\b/i.test(String(asset.drawCode || '')) ||
          (asset.subCategory === 'Heroes' && asset.id !== 'forest_ranger'));
      const isOppChar =
        !isHeroOverride &&
        (asset.gripType === 'opponent' ||
          /\b(monster|beast|dragon|wyvern|drake|ghost|demon|villain|enemy|rival|boss|giant|creature)\b/.test(charText));
      if (isHeroOverride) heroOverrideChar = asset;
      else if (isOppChar) customOpponentCharsRaw.push(asset);
      else customChars.push(asset);
    } else if (role === 'overlay') customOverlays.push(asset);
    else if (
      asset.gripType === 'ground_prop' ||
      asset.subCategory === 'Structures' ||
      asset.subCategory === 'Ground Props'
    ) {
      customStageProps.push(asset);
    } else {
      customEquip.push(asset);
    }
  }
  // Never render duplicate stacked dragons/bosses on the same opponent coordinate; keep the highest-detail opponent
  const customOpponentChars = customOpponentCharsRaw
    .slice()
    .sort((a, b) => String(b.drawCode || '').length - String(a.drawCode || '').length)
    .slice(0, 1);

  const styleBible = getStyleBible(state.styleSkillId);
  const resolvedVisualStyle =
    activeVisualStyle === 'auto'
      ? 'edutainment_cutout'
      : activeVisualStyle;
  const isEdutainmentCutout = resolvedVisualStyle === 'edutainment_cutout';
  const isBlueprintCutawayShot = Boolean(
    hasDiscreteShots &&
      (!styleBible.use3D ||
        (activeShot?.blueprintSpec &&
          typeof activeShot.blueprintSpec === 'object' &&
          activeShot.blueprintSpec.kind &&
          activeShot.blueprintSpec.kind !== 'gears_lever')) &&
      (activeShot?.camera === 'blueprint_xray' ||
        (activeShot?.blueprintSpec && typeof activeShot.blueprintSpec === 'object'))
  );

  // Spotlight custom characters in stories instead of falling back to the hardcoded Forest Ranger rig
  const explicitlyWantsBuiltInRanger = (state.enabledAssetIds || []).includes('forest_ranger');
  if (
    !heroOverrideChar &&
    customChars.length > 0 &&
    !explicitlyWantsBuiltInRanger
  ) {
    heroOverrideChar = customChars.shift();
  }

  // Legacy 2D Code Engine Story Stage is bypassed whenever the All-Skills Cutout / 3D engine is active
  if (!isEdutainmentCutout && typeof state.storyStageCode === 'string' && state.storyStageCode.trim().length > 40) {
    const compiledStage = compileCustomDrawCode(state.storyStageCode);
    if (compiledStage?.fn && !compiledStage.error) {
      const stageActorPool = [
        heroOverrideChar,
        ...customChars,
        ...customOpponentChars,
        customMountAsset,
      ].filter(Boolean);
      const renderCustomActor = (idxOrId, actorOpts = {}) => {
        const picked =
          typeof idxOrId === 'number'
            ? stageActorPool[Math.max(0, Math.min(stageActorPool.length - 1, idxOrId))]
            : stageActorPool.find((a) => a.id === idxOrId) || stageActorPool[0];
        if (!picked) {
          return drawHelperStickMan(ctx, {
            t,
            helperScreenX: actorOpts.x ?? W * 0.5,
            groundY: actorOpts.groundY ?? H * 0.72,
            scale: (actorOpts.scale ?? scale) * (isPortrait ? 1.08 : 1.05),
            facing: actorOpts.facing ?? 1,
            palette,
            customColor: actorOpts.color || '#ffffff',
            isWalking: actorOpts.action === 'walk',
            isRunning: actorOpts.action === 'run',
            celebrateT: actorOpts.action === 'celebrate' ? 0.9 : 0,
            combatPunch: actorOpts.action === 'attack' || actorOpts.action === 'punch' ? 0.85 : 0,
          });
        }
        const ax = actorOpts.x ?? W * 0.5;
        const ay = actorOpts.groundY ?? H * 0.72;
        const aFacing = actorOpts.facing ?? 1;
        ctx.save();
        ctx.translate(ax, ay);
        if (aFacing < 0) ctx.scale(-1, 1);
        renderCustomSceneLayer(ctx, picked, {
          x: 0,
          y: 0,
          groundY: 0,
          width: W,
          height: H,
          camX: 0,
          t,
          scale: (actorOpts.scale ?? scale) * 1.15,
          state: assetState,
          palette,
          action: actorOpts.action || 'idle',
          recoilPulse: actorOpts.recoilPulse || 0,
          glowCtx,
        });
        ctx.restore();
      };
      try {
        ctx.save();
        const stageClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
        const stageEaseOut = (p) => 1 - Math.pow(1 - stageClamp(p, 0, 1), 3);
        const stageEaseInOut = (p) => {
          const u = stageClamp(p, 0, 1);
          return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        };
        const drawTownBackdrop = (camShift = 0, showChurch = true) =>
          drawCutoutPerspectiveBackdrop(
            ctx,
            metrics,
            t,
            camShift,
            state.mood,
            activeShot?.bgTheme || state.bgTheme || 'western',
            { showChurch }
          );
        const drawBlueprintCutaway = (lt, loadedCount = 5, hammerDrops = false) =>
          drawBlueprintXRayScene(ctx, metrics, t, Number(lt) || 0, activeShot?.blueprintSpec || {
            title: loadedCount === 6 ? 'ALL 6 LOADED — HAMMER ON ROUND' : 'MECHANICAL CROSS-SECTION',
            loadedCount,
            hammerDrops,
          });
        compiledStage.fn(ctx, {
          width: W,
          height: H,
          groundY: H * 0.72,
          camX: 0,
          t,
          duration,
          progress: clampNumber(t / Math.max(1, duration), 0, 1, 0),
          scale: scale * (isPortrait ? 1.08 : 1.05),
          state: assetState,
          palette,
          activeShot,
          glowCtx,
          clamp: stageClamp,
          lerp,
          easeOut: stageEaseOut,
          easeInOut: stageEaseInOut,
          drawBeanPuppet,
          drawCartoonCharacter: drawBeanPuppet,
          drawCutoutPerspectiveBackdrop,
          drawTownBackdrop,
          drawBlueprintXRayScene,
          drawBlueprintCutaway,
          drawDetailedRevolver,
          drawDetailedBottle,
          drawBulletTracer,
          drawComicBurst,
          drawRealisticCloud,
          drawWaterTower,
          renderCustomActor,
          drawBubble: (bx, by, txt, sc) => drawComicSpeechBubble(ctx, bx, by, txt, sc ?? scale, W * 0.72, 'down'),
          drawRimLight: () => {},
        });
        ctx.restore();

        drawCaptionsOverlay(ctx, W, H, isPortrait, scale, t, state);
        if (allowAudio && sfxEngine) {
          sfxEngine.syncPlayback(t, state, true);
        }
        return;
      } catch {
        ctx.restore();
      }
    }
  }

  if (!isEdutainmentCutout && hasMetaphorLayout) {
    renderMetaphorStoryLayout({
      ctx,
      metrics,
      t,
      duration,
      state,
      palette,
      activeShot,
      drawCaptionsOverlay,
      sceneAssets: {
        customBgs,
        heroOverrideChar,
        customChars,
        customOpponentChars,
        customStageProps,
        customEquip,
        customOverlays,
        hasHorse,
        hasDog,
        hasLantern,
        hasBackpack,
        hasShotgun,
        hasLongbow,
        hasHat,
        hasScarf,
      },
      assetState,
      shotText,
      glowCtx,
      resolveCustomAssetAction,
    });
    if (allowAudio && sfxEngine) {
      sfxEngine.syncPlayback(t, state, true);
    }
    return;
  }

  const isMeleeClashScene =
    hasDiscreteShots &&
    /\b(collide|blade|sword|axe|clash|strike|steel|duel|punch|kick|melee|hand-to-hand)\b/.test(shotText);

  const hasRangedBowCue =
    hasDiscreteShots &&
    /\b(crossbow|longbow|bowstring|bow|bolt|arrow)\b/.test(shotText);
  const weaponMode = state.weaponMode || 'auto';
  const useLongbow =
    weaponMode === 'unarmed' || isMeleeClashScene
      ? false
      : weaponMode === 'longbow'
      ? true
      : weaponMode === 'shotgun'
      ? false
      : hasLongbow || hasRangedBowCue;
  const effectiveShotgun =
    weaponMode === 'unarmed' || isMeleeClashScene
      ? false
      : weaponMode === 'shotgun'
      ? true
      : weaponMode === 'longbow'
      ? false
      : hasShotgun;

  const creatureType = state.creatureType || 'auto';
  const isBeastStory =
    creatureType === 'beast' ||
    (creatureType === 'auto' && !hasPerSceneBindings && /\b(beast|monster|dragon|demon|predator)\b/.test(storyContext));
  const isGhostStory =
    creatureType === 'ghost' ||
    (creatureType === 'auto' && !hasPerSceneBindings && /\b(ghost|phantom|specter|wraith)\b/.test(storyContext));

  const animalEntMode = state.animalEntrance || 'auto';
  const animalJumpDur = hasDiscreteShots ? Math.min(3.6, Math.max(1.8, shotSpan * 0.72)) : 3.2;
  const animalJumpingIn = (animalEntMode === 'jump_in' || animalEntMode === 'ambush_leap') && t <= animalJumpDur;
  const animalJumpProg = animalJumpingIn ? clampNumber(t / animalJumpDur, 0, 1, 0) : 1;
  const animalJumpArcY =
    animalEntMode === 'jump_in' || animalEntMode === 'ambush_leap'
      ? Math.sin(animalJumpProg * Math.PI) * (animalEntMode === 'ambush_leap' ? 76 : 62) * scale * (animalJumpProg < 1 ? 1 : 0)
      : 0;
  const animalJumpDustT =
    (animalEntMode === 'jump_in' || animalEntMode === 'ambush_leap') && t >= animalJumpDur - 0.12 && t <= animalJumpDur + 0.55
      ? clampNumber((t - (animalJumpDur - 0.12)) / 0.65, 0, 1, 0)
      : 0;

  const heroEntMode = state.heroEntrance || 'auto';
  const heroJumpArcY =
    heroEntMode === 'jump_in' && t <= animalJumpDur
      ? Math.sin(clampNumber(t / animalJumpDur, 0, 1, 0) * Math.PI) * 54 * scale
      : 0;

  const fallenWorldX = isPortrait ? W * 0.76 : W * 0.70;
  const startWorldX = isPortrait ? W * 0.22 : W * 0.22;
  const maxCamX =
    template === 'chase'
      ? isPortrait
        ? W * 0.36
        : W * 0.24
      : isPortrait
      ? W * 0.20
      : W * 0.11;
  const camX =
    template === 'chase'
      ? smoothstep(0.0, 9.6, u) * maxCamX
      : hasDiscreteShots
      ? easeInOutCubic(smoothstep(0.0, duration * 0.55, t)) * maxCamX
      : easeInOutCubic(smoothstep(0.0, 5.6, u)) * maxCamX;
  // Continuous speed-matched background parallax scroll across all scenes (no sudden jumps on cuts)
  let bgCamX = camX + t * (isPortrait ? 32 : 28) * scale;
  if (hasDiscreteShots && shotsList.length > 0) {
    const getShotScrollSpeed = (sh, shIdx) => {
      // Viral Frame-1 Hook: keep Shot 0 background calm & atmospheric (no frantic scrolling) unless explicit tracking chase
      if (shIdx === 0 && sh?.camera !== 'action_tracking') {
        return 4 * scale;
      }
      const txt = `${sh?.action || ''} ${sh?.visualCue || ''}`.toLowerCase();
      if (/\b(run|sprint|dash|gallop|chase|rush|ride|riding)\b/.test(txt) || sh?.camera === 'action_tracking') {
        return (isPortrait ? 72 : 64) * scale;
      }
      if (/\b(walk|trot|travel|march|advance)\b/.test(txt) || sh?.camera === 'wide_establishing') {
        return (isPortrait ? 36 : 32) * scale;
      }
      return 5 * scale;
    };
    let accScroll = 0;
    for (let sIdx = 0; sIdx < shotsList.length; sIdx++) {
      const sh = shotsList[sIdx];
      const s0 = Number(sh.start ?? 0);
      const s1 = Number(sh.end ?? s0 + 4);
      if (t >= s1) {
        accScroll += Math.max(0, s1 - s0) * getShotScrollSpeed(sh, sIdx);
      } else if (t > s0) {
        accScroll += (t - s0) * getShotScrollSpeed(sh, sIdx);
        break;
      } else {
        break;
      }
    }
    bgCamX = camX + accScroll;
  }

  const isArenaCombat = state.sceneTheme === 'arena';

  // Target figure / beast / relic positioning
  let targetWorldX = fallenWorldX;
  let oppIsTranslating = false;
  if (template === 'chase') {
    const runnerEsc = lerp(W * 0.48, W * 0.84, easeInOutCubic(smoothstep(0.0, 8.8, u)));
    targetWorldX = runnerEsc;
    oppIsTranslating = u < 8.8;
  } else if (isArenaCombat || isBeastStory || isGhostStory || customOpponentChars.length > 0) {
    const enterEnd = hasDiscreteShots ? duration * 0.45 : 2.8;
    const oppAdvance = animalEntMode === 'jump_in' || animalEntMode === 'ambush_leap'
      ? easeOutBack(animalJumpProg, 1.5)
      : anticipationCurve(smoothstep(0.0, enterEnd, t), 0.14, 0.08);
    oppIsTranslating = oppAdvance > 0.01 && oppAdvance < 0.99;
    const oppKnockback = hasDiscreteShots
      ? (activeShot?.camera === 'impact_closeup' || (activeShot?.camera === 'victory_wide' && /\b(dragon|beast)\b/.test(storyContext))
        ? easeOutBack(smoothstep(0.15, 0.75, shotProg), 1.45) * 32 * scale
        : 0)
      : easeOutBack(smoothstep(8.4, 9.6, u), 1.4) * 32 * scale;
    const oppStartX = animalEntMode === 'jump_in' || animalEntMode === 'ambush_leap' ? W * 1.12 : W * 0.88;
    targetWorldX = oppStartX + (W * (isPortrait ? 0.72 : 0.62) - oppStartX) * oppAdvance + oppKnockback;
  }
  const targetScreenX = targetWorldX - camX;

  // Hero world motion (anticipation + easeOutBack overshoot landing, zero flat lerp)
  const stopGap = isArenaCombat || isMeleeClashScene
    ? 34 * scale
    : isBeastStory || isGhostStory || useLongbow || template === 'standoff'
    ? (isPortrait ? 128 : 168) * scale
    : template === 'chase'
    ? 54 * scale
    : 46 * scale;
  const targetHelperX = targetWorldX - stopGap;
  const horseStopX = targetWorldX - (template === 'standoff' || useLongbow ? 165 * scale : 105 * scale);

  let helperWorldX;
  let heroIsTranslating = false;
  if (template === 'chase') {
    const chaseProg = easeOutBack(smoothstep(0.0, 8.6, u), 1.25);
    helperWorldX = startWorldX + (targetHelperX - startWorldX) * chaseProg;
    heroIsTranslating = chaseProg > 0.01 && chaseProg < 0.99;
  } else if (isArenaCombat) {
    const heroAdvance = anticipationCurve(smoothstep(0.0, 2.8, u), 0.14, 0.1);
    const clashDash = Math.sin(Math.max(0, u - 2.8) * 1.4) * smoothstep(2.8, 3.4, u) * (1 - smoothstep(9.2, 10.2, u)) * 8 * scale;
    helperWorldX = startWorldX + (W * 0.48 - startWorldX) * heroAdvance + clashDash;
    heroIsTranslating = heroAdvance > 0.01 && heroAdvance < 0.99;
  } else if (hasDiscreteShots) {
    const shot0Cam = shotsList[0]?.camera || 'hero_closeup';
    const holdShot0Hook = shot0Cam === 'hero_closeup' || shot0Cam === 'opponent_closeup' || shot0Cam === 'impact_closeup';
    const marchStart = holdShot0Hook ? Number(shotsList[0]?.end || 3.0) : 0;
    const marchEnd = Math.max(marchStart + 2.2, Math.min(duration * 0.42, marchStart + 4.5));
    const marchProg = anticipationCurve(smoothstep(marchStart, marchEnd, t), 0.12, 0.08);
    const trackDash = activeShot?.camera === 'action_tracking' ? Math.sin(shotProg * Math.PI) * 18 * scale : 0;
    const meleeLunge = isMeleeClashScene ? Math.sin(smoothstep(0.08, 0.72, shotProg) * Math.PI) * 12 * scale : 0;
    helperWorldX = startWorldX + (targetHelperX - startWorldX) * marchProg + trackDash + meleeLunge;
    heroIsTranslating =
      (marchProg > 0.01 && marchProg < 0.99) ||
      activeShot?.camera === 'action_tracking' ||
      (isMeleeClashScene && shotProg > 0.08 && shotProg < 0.72);
  } else if (hasHorse) {
    const rideProg = easeOutBack(smoothstep(0.0, 4.7, u), 1.3);
    const dismountApproach = anticipationCurve(smoothstep(5.0, 6.1, u), 0.15, 0.1);
    helperWorldX =
      startWorldX +
      (horseStopX - startWorldX) * rideProg +
      dismountApproach * (targetHelperX - horseStopX);
    heroIsTranslating = dismountApproach > 0.01 && dismountApproach < 0.99;
  } else {
    const walkProg = easeOutBack(smoothstep(0.0, 5.9, u), 1.25);
    helperWorldX = startWorldX + (targetHelperX - startWorldX) * walkProg;
    heroIsTranslating = walkProg > 0.01 && walkProg < 0.99;
  }
  const helperScreenX = helperWorldX - camX;

  const heroScaleMul = clampNumber(state.heroScale, 0.75, 1.45, 1.0);
  const compScale = scale * clampNumber(state.companionScale, 0.75, 1.45, 1.0);
  const dogWorldXPreview =
    animalEntMode === 'jump_in' || animalEntMode === 'ambush_leap'
      ? lerp(W * 1.08, Math.min(W * 0.66, targetHelperX + 52 * scale), easeInOutCubic(animalJumpProg))
      : lerp(startWorldX + 48 * scale, targetWorldX - 72 * scale, easeInOutCubic(smoothstep(0.0, template === 'chase' ? 7.8 : 3.6, u))) +
        easeInOutCubic(smoothstep(3.6, 5.8, u)) * 12 * scale;
  const dogScreenXPreview = dogWorldXPreview - camX;
  const companionScreenXPreview =
    customChars.length > 0
      ? helperScreenX - 46 * scale
      : hasDog
      ? dogScreenXPreview
      : targetScreenX;

  const evalShotCam = (shotObj, prog) => {
    const focalHint = shotObj?.focalEntity || 'auto';
    const firstActiveActor =
      Array.isArray(shotObj?.actors) && shotObj.actors.length > 0
        ? shotObj.actors.find((a) => a.role === 'opponent' || a.role === 'character') || shotObj.actors[0]
        : null;
    const activeActorScreenX =
      firstActiveActor && state.heroVisible === false
        ? evaluateActorPath(firstActiveActor, prog, W, H, groundY).x
        : targetScreenX;
    const focalTargetX =
      focalHint === 'hero'
        ? helperScreenX
        : focalHint === 'companion'
        ? companionScreenXPreview
        : focalHint === 'prop'
        ? activeActorScreenX
        : customOpponentChars.length > 0 || isBeastStory || isGhostStory || isArenaCombat
        ? activeActorScreenX
        : hasDog && !hasDroppedGear && template !== 'rescue'
        ? dogScreenXPreview
        : activeActorScreenX;
    return computeShotCamera({
      shotObj,
      prog,
      localShotTime: Math.max(0, t - Number(shotObj?.start ?? 0)),
      wordTimings: state.wordTimings || null,
      t,
      W,
      H,
      groundY,
      scale,
      zoom,
      helperScreenX,
      focalTargetX,
      heroScaleMul,
      compScale,
      hasDiscreteShots,
      activeShot,
    });
  };

  // Discrete Multi-Shot Cinematic Camera Framing: hard cut on shot change, smooth glides & deterministic impact kick
  let shotZoom = zoom;
  let pivotX = W * 0.5;
  let pivotY = groundY - 52 * scale;
  let shakeX = 0;
  let shakeY = 0;
  let impactFlashAlpha = 0;
  const shotCam = activeShot?.camera || '';
  const isCloseupShot = shotCam === 'hero_closeup' || shotCam === 'opponent_closeup';

  if (Math.abs(zoom - 1.0) <= 0.01) {
    const currCam = evalShotCam(activeShot, shotProg);
    shotZoom = currCam.z;
    pivotX = currCam.px;
    pivotY = currCam.py;

    const quakeEnv = clampNumber(activeShot?.environmentState?.quakeIntensity, 0, 1.5, 0);
    const hasImpactCue =
      quakeEnv > 0.05 ||
      shotCam === 'impact_closeup' ||
      /\b(impact|clash|hit|strike|burst|boom|explode|shockwave|collide|earthquake|quake|collaps|gunshot|shoot|shot|bang)\b/.test(shotText);
    if (hasImpactCue) {
      const impactTriggerT = hasDiscreteShots ? Number(activeShot?.start ?? 0) + Math.min(0.25, shotSpan * 0.14) : 7.8;
      const dtSinceImpact = t - impactTriggerT;
      // Deterministic impact kick: sign flips every 1/30s and decays over 0.23s
      const kickEnv =
        quakeEnv > 0.05
          ? quakeEnv
          : dtSinceImpact >= 0 && dtSinceImpact <= 0.23
          ? (1 - dtSinceImpact / 0.23) * (shotCam === 'impact_closeup' ? 1.0 : 0.72)
          : 0;
      const sign30 = Math.floor(Math.max(0, dtSinceImpact) * 30) % 2 === 0 ? 1 : -1;
      const shakeScale = clampNumber(state.cameraShake, 0, 2.0, 1.0);
      shakeX = sign30 * 5.2 * scale * kickEnv * shakeScale;
      shakeY = -sign30 * 3.4 * scale * kickEnv * shakeScale;
      impactFlashAlpha = impactFlashIntensity(dtSinceImpact, 0.05);
    }
  }

  if (theatreVals?.camera) {
    shotZoom = clampNumber(shotZoom * theatreVals.camera.zoom, 0.55, 2.5, shotZoom);
    pivotX = clampNumber(pivotX + theatreVals.camera.panX * W, W * 0.08, W * 0.92, pivotX);
    pivotY = clampNumber(pivotY + theatreVals.camera.panY * H, H * 0.08, H * 0.92, pivotY);
  }

  // Zero handheld noise for crisp cutout camera stability
  const breathX = 0;
  const breathY = 0;

  // 2.5D Layer Parallax offsets derived from camera pivot relative to stage center
  const parallaxDepth = clampNumber(
    theatreVals?.camera?.parallaxDepth ?? state.parallaxDepth,
    0,
    1.5,
    0.35
  );
  const panOffsetX = (pivotX - W * 0.5) * parallaxDepth;
  const panOffsetY = (pivotY - (groundY - 50 * scale)) * parallaxDepth;

  // Paint full canvas edge-to-edge before camera transform so shakes/zooms never expose unrendered black frame borders
  ctx.fillStyle =
    activeVisualStyle === 'a1_bw_white'
      ? '#f8fafc'
      : activeVisualStyle === 'b9_whiteboard'
      ? '#ffffff'
      : activeVisualStyle === 'a2_minimal_tech'
      ? '#f1f5f9'
      : activeVisualStyle === 'a1_bw_black'
      ? '#030509'
      : palette.skyTop || '#07080d';
  ctx.fillRect(0, 0, W, H);

  const localShotTime = hasDiscreteShots ? Math.max(0, t - Number(activeShot?.start ?? 0)) : t;
  const camTiltRad =
    Number.isFinite(Number(activeShot?.camTilt))
      ? Number(activeShot.camTilt)
      : shotCam === 'impact_closeup'
      ? 0.0785
      : shotCam === 'action_tracking'
      ? 0.016
      : 0;
  const effShotZoom = shotZoom * workshopZoomBoost;

  ctx.save();
  ctx.translate(shakeX + breathX, shakeY + breathY);
  if (Math.abs(effShotZoom - 1.0) > 0.005 || Math.abs(camTiltRad) > 0.001) {
    ctx.translate(pivotX, pivotY);
    if (Math.abs(camTiltRad) > 0.001) ctx.rotate(camTiltRad);
    ctx.scale(effShotZoom, effShotZoom);
    ctx.translate(-pivotX, -pivotY);
  }
  if (glowCtx) {
    glowCtx.save();
    glowCtx.translate(shakeX + breathX, shakeY + breathY);
    if (Math.abs(effShotZoom - 1.0) > 0.005 || Math.abs(camTiltRad) > 0.001) {
      glowCtx.translate(pivotX, pivotY);
      if (Math.abs(camTiltRad) > 0.001) glowCtx.rotate(camTiltRad);
      glowCtx.scale(effShotZoom, effShotZoom);
      glowCtx.translate(-pivotX, -pivotY);
    }
  }

  // Pass 1: Far Background (lagging 2.5D parallax)
  const resolvedShotTheme =
    activeShot?.bgTheme ||
    (isWorkshopScene && !/\b(outside|road|highway|forest|mountain|cyber)\b/.test(shotText)
      ? 'workshop'
      : /\b(pirate|galleon|vessel|ship|ocean|sea|sail|deck|cannon|navy|frigate)\b/.test(shotText)
      ? 'ocean_ship'
      : /\b(manhole|sidewalk|crosswalk|pavement|avenue|curb|traffic|city\s*street)\b/.test(shotText)
      ? 'city_street'
      : /\b(elevator|lift|lobby|floor\s+button|close\s+door)\b/.test(shotText)
      ? 'elevator_lobby'
      : /\b(airplane|airline|aircraft|cabin|cockpit|seatbelt|fuselage|aisle)\b/.test(shotText)
      ? 'airplane_cabin'
      : /\b(courtroom|court|judge|gavel|boardroom|office|cubicle)\b/.test(shotText)
      ? 'office_courtroom'
      : /\b(arena|ring|box|fight|duel|clash|colosseum)\b/.test(shotText)
      ? 'arena'
      : /\b(market|bazaar|stall|vendor|shop|town\s+square)\b/.test(shotText)
      ? 'market'
      : /\b(city|cyber|neon|street|building|alley|tower|urban)\b/.test(shotText)
      ? 'cyber'
      : /\b(space|star|cosmos|galaxy|void|magic|portal|dream|sky)\b/.test(shotText)
      ? 'cosmic'
      : /\b(mountain|cliff|summit|peak|ridge|volcano|snow|hill)\b/.test(shotText)
      ? 'mountain'
      : state.sceneTheme || 'forest');
  const explicitBgId = typeof activeShot?.bgAssetId === 'string' ? activeShot.bgAssetId.trim() : '';
  const explicitBgAsset =
    explicitBgId && explicitBgId !== '__builtin__'
      ? catalog.find((a) => a.id === explicitBgId && a.assetRole === 'background' && a.drawCode) || null
      : null;
  const activeBgList =
    explicitBgId === '__builtin__'
      ? []
      : explicitBgAsset
      ? [explicitBgAsset]
      : explicitBgId || isEdutainmentCutout
      ? []
      : customBgs;
  const usesCustomBgLayer = activeBgList.length > 0;

  ctx.save();
  if (!usesCustomBgLayer) {
    ctx.translate(-panOffsetX * 0.65, -panOffsetY * 0.5);
  }

  const isCustomStyleStage =
    activeVisualStyle === 'a1_bw_white' ||
    activeVisualStyle === 'a1_bw_black' ||
    activeVisualStyle === 'a2_minimal_tech' ||
    activeVisualStyle === 'a2_colorful_story' ||
    activeVisualStyle === 'b5_explainer' ||
    activeVisualStyle === 'b9_whiteboard';

  if (isBlueprintCutawayShot) {
    drawBlueprintXRayScene(ctx, metrics, t, localShotTime, activeShot?.blueprintSpec || null);
  } else if (isCustomStyleStage && !(activeVisualStyle === 'a2_colorful_story' && usesCustomBgLayer)) {
    drawVisualStyleStageBackdrop(ctx, metrics, t, bgCamX, activeVisualStyle, shotText);
  } else if (usesCustomBgLayer) {
    ctx.fillStyle = palette.skyTop || '#07080d';
    ctx.fillRect(-W * 0.4, -H * 0.4, W * 1.8, H * 1.8);
    const fallbackFloor = ctx.createLinearGradient(0, groundY, 0, H * 1.4);
    fallbackFloor.addColorStop(0, palette.groundTop || '#262330');
    fallbackFloor.addColorStop(1, '#0b0d14');
    ctx.fillStyle = fallbackFloor;
    ctx.fillRect(-W * 0.4, groundY, W * 1.8, H * 0.85);
    // Apply 1.08x overscan centered on stage so custom 0..W x 0..H backgrounds always fill edge-to-edge under pan/shake/tilt
    ctx.save();
    ctx.translate(W * 0.5, H * 0.5);
    ctx.scale(1.08, 1.08);
    ctx.translate(-W * 0.5, -H * 0.5);
    for (const bgAsset of activeBgList) {
      const customBgAct = state.customAssetActions?.[bgAsset.id];
      const resolvedBgAct =
        customBgAct ||
        resolveCustomAssetAction(bgAsset, shotText, activeShot?.action || '', 'pan', state.mood);
      renderCustomSceneLayer(ctx, bgAsset, {
        width: W,
        height: H,
        groundY,
        camX: bgCamX,
        t,
        scale,
        state: assetState,
        palette,
        action: resolvedBgAct,
        glowCtx,
      });
    }
    ctx.restore();
    if (activeShot?.environmentState) {
      drawEnvironmentStateOverlay(ctx, metrics, t, activeShot.environmentState);
    }
  } else if (isEdutainmentCutout) {
    if (!styleBible.use3D) {
      // Authentic 2D Skill Style Canvas Rendering (All Answers, CGP Grey, Vox, MinutePhysics, Paint Comic, aimkid, Shadow Puppet, Ghibli)
      const rm = styleBible.renderMode;
      const g = ctx.createLinearGradient(0, 0, 0, H);
      const topHexStr = `#${Number(styleBible.skyTopHex).toString(16).padStart(6, '0')}`;
      const botHexStr = `#${Number(styleBible.skyHorizonHex).toString(16).padStart(6, '0')}`;
      g.addColorStop(0, topHexStr);
      g.addColorStop(1, botHexStr);
      ctx.fillStyle = g;
      ctx.fillRect(-W * 0.25, -H * 0.25, W * 1.5, H * 1.5);

      if (rm === 'blueprint_2d') {
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        const step = 48 * scale;
        for (let gx = 0; gx <= W; gx += step) {
          ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
        }
        for (let gy = 0; gy <= H; gy += step) {
          ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
        }
      } else if (rm === 'vox_2d' || rm === 'paint_comic_2d') {
        ctx.fillStyle = rm === 'vox_2d' ? '#fff200' : '#ef4444';
        ctx.fillRect(W * 0.08, H * 0.08, W * 0.84, 8 * scale);
        if (state.storyTitle) {
          ctx.fillStyle = '#0f172a';
          ctx.font = `800 ${Math.round(22 * scale)}px Georgia, serif`;
          ctx.textAlign = 'center';
          ctx.fillText(String(state.storyTitle).toUpperCase().slice(0, 36), W * 0.5, H * 0.065);
        }
      } else if (rm === 'shadow_puppet_25d') {
        const rg = ctx.createRadialGradient(W * 0.5, H * 0.45, 20, W * 0.5, H * 0.45, Math.max(W, H) * 0.7);
        rg.addColorStop(0, 'rgba(245, 158, 11, 0.36)');
        rg.addColorStop(1, 'rgba(12, 8, 4, 0.85)');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, W, H);
      } else if (rm === 'rubber_hose_2d') {
        ctx.fillStyle = '#ffe047';
        ctx.beginPath();
        ctx.ellipse(W * 0.5, groundY + H * 0.48, W * 0.85, H * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090d16';
        ctx.lineWidth = 5 * scale;
        ctx.stroke();
      }
      ctx.fillStyle = styleBible.groundHex || '#94a3b8';
      ctx.fillRect(-W * 0.25, groundY, W * 1.5, H - groundY + H * 0.25);
      ctx.strokeStyle = styleBible.inkHex || '#1c1917';
      ctx.lineWidth = 2.5 * scale;
      ctx.beginPath();
      ctx.moveTo(-W * 0.2, groundY);
      ctx.lineTo(W * 1.2, groundY);
      ctx.stroke();
    } else if (usesCustomBgLayer || Boolean(getLoadedBackdropImage(backdropUrl)) || state.use3DStage === false || typeof document === 'undefined') {
      // 2D fallback perspective backdrop draws ONLY if Lit 3D WebGL stage is unavailable (e.g. Node tests)
      drawCutoutPerspectiveBackdrop(ctx, metrics, t, bgCamX, state.mood, resolvedShotTheme, {
        showChurch: shotCam !== 'impact_closeup',
        scrollSpeed: /\b(gallop|ride|charge|chase)\b/.test(shotText) ? 260 : 0,
      });
    }
    if (activeShot?.environmentState) {
      drawEnvironmentStateOverlay(ctx, metrics, t, activeShot.environmentState);
    }
  } else {
    const isTimeLapseCue = /\b(day|night|morning|moon|sun|days|hours|time|grind|progress|build|work)\b/.test(shotText);
    drawEnvironmentBackdrop(ctx, metrics, t, bgCamX, palette, state.mood, resolvedShotTheme, {
      exteriorAlpha: workshopExteriorAlpha,
      timelapseSpeed: isTimeLapseCue ? 0.58 : 0.2,
      environmentState: activeShot?.environmentState || null,
    });
  }
  drawHybridImageLayersPass(ctx, imageLayers, 'background', metrics, t, panOffsetX, panOffsetY, bgCamX, shotZoom - 1);
  ctx.restore();

  const customBackdropImg = getLoadedBackdropImage(backdropUrl);
  if (customBackdropImg) {
    drawCoverBackdropImage(
      ctx,
      customBackdropImg,
      W,
      H,
      state.backdropOpacity ?? 0.72,
      bgCamX
    );
  }
  drawHybridImageLayersPass(ctx, imageLayers, 'midground', metrics, t, panOffsetX, panOffsetY, bgCamX, shotZoom - 1);

  if (isCloseupShot) {
    ctx.save();
    ctx.fillStyle = 'rgba(4, 6, 12, 0.28)';
    ctx.fillRect(-W * 0.35, -H * 0.35, W * 1.7, H * 1.7);
    ctx.restore();
  }

  // Render world/ground props behind characters at dedicated non-overlapping stage positions
  customStageProps.forEach((propAsset, pIdx) => {
    const pText = `${propAsset.name || ''} ${(propAsset.tags || []).join(' ')} ${propAsset.subCategory || ''}`.toLowerCase();
    const isStructure =
      propAsset.subCategory === 'Structures' ||
      /\b(door|gate|portal|pillar|ruin|arch|cabin|shrine|statue|tree|ladder)\b/.test(pText);
    const propX = isStructure
      ? Math.max(48 * scale, startWorldX - camX * 0.85 + pIdx * 64 * scale)
      : targetScreenX + (56 + pIdx * 48) * scale;
    const propAnchors = {
      groundWorld: { x: propX, y: groundY },
      primaryGrip: { x: propX, y: groundY - 24 * scale },
      supportGrip: { x: propX, y: groundY - 24 * scale },
      torsoWorld: { x: propX, y: groundY - 28 * scale },
      headWorld: { x: propX, y: groundY - 48 * scale },
    };
    const propAction =
      state.customAssetActions?.[propAsset.id] ||
      resolveCustomAssetAction(
        propAsset,
        shotText,
        activeShot?.action || '',
        /\b(open|enter|door|gate|portal)\b/.test(shotText) ? 'open' : 'glowing',
        state.mood
      );
    renderCustomAssetAtAnchor(ctx, propAsset, propAnchors, {
      t,
      scale,
      state: assetState,
      palette,
      recoilPulse: 0,
      action: propAction,
      width: W,
      height: H,
      groundY,
      camX,
      glowCtx,
    });
  });

  if (hasDroppedGear && (hasPerSceneBindings || template === 'rescue')) {
    drawDroppedGear(ctx, targetScreenX, groundY, scale);
  }
  const isContinuityDisarmed = activeShot?.continuity?.opponentWeaponState === 'disarmed_dropped';
  if (activeShot) {
    const localShotSec = Math.max(0, t - Number(activeShot.start ?? 0));
    const phys = evaluateScenePhysicsAt(activeShot, localShotSec, W, H, groundY, scale);
    for (const wBody of phys.droppedWeapons) {
      ctx.save();
      ctx.translate(wBody.x, wBody.y);
      ctx.rotate(wBody.angleRad);
      ctx.fillStyle = '#334155';
      ctx.fillRect(-wBody.w * 0.5, -wBody.h * 0.5, wBody.w, wBody.h * 0.65);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-wBody.w * 0.5, 0, wBody.w * 0.35, wBody.h * 0.75);
      ctx.restore();
    }
    for (const dBody of phys.debrisBodies) {
      ctx.save();
      ctx.translate(dBody.x, dBody.y);
      ctx.rotate(dBody.angleRad);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-dBody.w * 0.5, -dBody.h * 0.5, dBody.w, dBody.h);
      ctx.fillStyle = '#334155';
      ctx.fillRect(-dBody.w * 0.3, -dBody.h * 0.3, dBody.w * 0.5, dBody.h * 0.4);
      ctx.restore();
    }
    if (isContinuityDisarmed && phys.droppedWeapons.length === 0) {
      drawDroppedGear(ctx, targetScreenX + 18 * scale, groundY, scale * 0.9);
    }
  } else if (isContinuityDisarmed) {
    drawDroppedGear(ctx, targetScreenX + 18 * scale, groundY, scale * 0.9);
  }

  let horseAnchors = null;
  const hasAnyMount = !isBlueprintCutawayShot && (hasHorse || Boolean(customMountAsset));
  const rideProgMount =
    template === 'chase'
      ? easeInOutCubic(smoothstep(0.0, 8.4, u))
      : hasDiscreteShots
      ? easeInOutCubic(smoothstep(0.0, Math.min(duration * 0.45, 5.2), t))
      : easeInOutCubic(smoothstep(0.0, 4.7, u));
  const mountWorldX = lerp(startWorldX, horseStopX, rideProgMount);
  // Pre-compute mountBlend early so beside-mount offset separates donkey/horse from walking hero
  let earlyMountBlend = 0;
  if (hasAnyMount) {
    if (hasDiscreteShots) {
      if (/\b(mount|get on|climb on|hop on)\b/.test(shotText)) {
        earlyMountBlend = easeInOutCubic(smoothstep(0.14, 0.72, shotProg));
      } else if (/\b(dismount|get off|step off|jump off|climb off|alight)\b/.test(shotText)) {
        earlyMountBlend = 1 - easeInOutCubic(smoothstep(0.14, 0.72, shotProg));
      } else if (/\b(ride|riding|gallop|trot|saddle|donkey|horse|bike|drive|sleigh)\b/.test(shotText) || shotIndex === 0) {
        earlyMountBlend = 1;
      }
    } else {
      earlyMountBlend = template === 'chase' ? (u < 8.4 ? 1 : 0) : u < 4.7 ? 1 : 1 - easeInOutCubic(smoothstep(4.7, 5.2, u));
    }
  }
  const hasActiveSetSpec = Boolean(
    activeShot?.setSpec || state.setSpec || activeShot?.setPreset || state.setPreset
  );
  const useThreeWorld = Boolean(
    styleBible.use3D &&
      isEdutainmentCutout &&
      !isBlueprintCutawayShot &&
      !isCustomStyleStage &&
      (!customBackdropImg || hasActiveSetSpec) &&
      state.use3DStage !== false &&
      typeof document !== 'undefined'
  );
  let diagReason = '';
  if (!useThreeWorld) {
    diagReason = !styleBible.use3D
      ? styleBible.shortLabel
      : state.use3DStage === false
      ? 'use3DStage false'
      : customBackdropImg
      ? 'customBackdropImg'
      : usesCustomBgLayer
      ? 'custom bg layer active'
      : isCustomStyleStage
      ? 'isCustomStyleStage'
      : isBlueprintCutawayShot
      ? 'blueprint shot'
      : !isEdutainmentCutout
      ? `style=${resolvedVisualStyle}`
      : 'no document';
  }
  const threeStageActors = [];
  const besideOffset = lerp(42 * scale, 0, Math.min(1, earlyMountBlend * 1.4));
  if (!isBlueprintCutawayShot && hasHorse) {
    const galloping = template === 'chase' ? u < 8.4 : hasDiscreteShots ? shotCam === 'wide_establishing' || shotCam === 'action_tracking' : u < 4.7;
    const hX = mountWorldX - camX + besideOffset;
    const hSp = t * (template === 'chase' ? 13 : 9.5);
    const hSt = u > 10.2 ? (t - 10.2) * 2 : t * 0.4;
    if (useThreeWorld) {
      threeStageActors.push({
        screenX: hX,
        elevPx: 0,
        z3d: 0.05,
        scaleMul: 1.28,
        drawIntoCanvas: (c2d, cw, ch) => {
          drawHorse(c2d, cw * 0.5, ch - 18, hSp, galloping, hSt, (ch / 220) * 0.95, palette);
        },
      });
      horseAnchors = { saddleWorld: { x: hX - 2 * scale, y: groundY - 46 * scale } };
    } else {
      horseAnchors = drawHorse(
        ctx,
        hX,
        groundY,
        hSp,
        galloping,
        hSt,
        scale * 1.24,
        palette
      );
    }
  } else if (!isBlueprintCutawayShot && customMountAsset) {
    const mountScreenX = mountWorldX - camX + besideOffset;
    const mountNameLow = `${customMountAsset.name || ''} ${(customMountAsset.tags || []).join(' ')}`.toLowerCase();
    const isLargeMount = /\b(horse|camel|elephant|sleigh|car|wagon)\b/.test(mountNameLow);
    const mountScaleMul = isLargeMount ? 1.36 : 1.24;
    const isMountStopped = /\b(stop|stops|stopped|halt|halts|wait|waits|stand|stands)\b/.test(shotText) && !/\b(gallop|ride|rides|riding|trot|charge)\b/.test(shotText);
    const isMountMoving = isMountStopped
      ? false
      : hasDiscreteShots
      ? shotCam === 'wide_establishing' || shotCam === 'action_tracking' || /\b(ride|rides|riding|gallop|trot|run|drive|glide)\b/.test(shotText)
      : u < 4.7;
    const mountAction = resolveCustomAssetAction(
      customMountAsset,
      shotText,
      activeShot?.action || '',
      isMountMoving ? 'gallop' : 'idle',
      state.mood
    );
    const gallopBob = isMountMoving ? Math.sin(t * 10.5) * 2.4 * scale : Math.sin(t * 2.4) * 0.6 * scale;
    if (useThreeWorld) {
      threeStageActors.push({
        screenX: mountScreenX,
        elevPx: 0,
        z3d: 0.05,
        scaleMul: mountScaleMul,
        drawIntoCanvas: (c2d, cw, ch) => {
          renderCustomSceneLayer(c2d, customMountAsset, {
            x: cw * 0.5,
            y: ch - 18,
            groundY: ch - 18,
            width: cw,
            height: ch,
            camX: 0,
            t,
            scale: (ch / 220) * 0.92,
            yawDeg: 90,
            state: assetState,
            palette,
            action: mountAction,
            glowCtx: null,
          });
        },
      });
    } else {
      renderCustomSceneLayer(ctx, customMountAsset, {
        x: mountScreenX,
        y: groundY,
        groundY,
        width: W,
        height: H,
        camX,
        t,
        scale: scale * mountScaleMul,
        yawDeg: 90,
        state: assetState,
        palette,
        action: mountAction,
        glowCtx,
      });
    }
    const saddleH = (isLargeMount ? 46 : 38) * scale;
    horseAnchors = {
      saddleWorld: { x: mountScreenX - 2 * scale, y: groundY - saddleH + gallopBob },
      bridleWorld: { x: mountScreenX + 24 * scale, y: groundY - (saddleH + 8 * scale) + gallopBob },
    };
  }

  if (hasDog) {
    const dogAdvance = easeInOutCubic(smoothstep(0.0, template === 'chase' ? 7.8 : 3.6, u));
    const dogApproach = easeInOutCubic(smoothstep(3.6, 5.8, u));
    const isRescueLayout = template === 'rescue' || compPose === 'fallen' || customChars.length > 0;
    const dogDefaultX = isRescueLayout
      ? helperWorldX - 46 * scale
      : lerp(startWorldX + 48 * scale, targetWorldX - 72 * scale, dogAdvance) + dogApproach * 12 * scale;
    const dogWorldX =
      animalEntMode === 'jump_in' || animalEntMode === 'ambush_leap'
        ? lerp(W * 1.08, Math.min(W * 0.66, targetHelperX + 52 * scale), easeInOutCubic(animalJumpProg))
        : dogDefaultX;
    const dogJumpOffset = !isBeastStory && !isGhostStory ? animalJumpArcY : 0;
    drawDogCompanion(
      ctx,
      dogWorldX - camX,
      groundY - dogJumpOffset,
      t * (template === 'chase' ? 14 : 11),
      template === 'chase' ? u < 8.2 : u < 3.6,
      u >= 3.6 && u < 5.9 && template === 'rescue',
      u >= 9.6,
      scale,
      palette
    );
  }

  // Progressive Bike / Workshop Project stand when building in garage (and no custom mount already drawn)
  if (isWorkshopScene && !customMountAsset && !hasHorse) {
    const buildProg = smoothstep(0.04, 0.85, t / Math.max(1, duration));
    drawProgressiveBike(ctx, targetScreenX - 24 * scale, groundY, scale * 1.15, t, buildProg, isWorkshopWorking);
  }

  const compPose = state.companionPose || 'auto';
  const compColor = state.companionColor || '';
  const impactShotIdx = shotsList.findIndex((s) => s.camera === 'impact_closeup');
  const victoryShotIdx = shotsList.findIndex((s) => s.camera === 'victory_wide');

  const beastHitFlash = hasDiscreteShots
    ? shotCam === 'impact_closeup'
      ? smoothstep(0.05, 0.2, shotProg) * (1 - smoothstep(0.2, 0.45, shotProg))
      : 0
    : template === 'standoff'
    ? smoothstep(8.1, 8.35, u) * (1 - smoothstep(8.35, 8.85, u))
    : 0;
  const beastDefeatT = hasDiscreteShots
    ? shotCam === 'impact_closeup'
      ? smoothstep(0.32, 0.96, shotProg)
      : victoryShotIdx >= 0 && shotIndex >= victoryShotIdx
      ? 1.0
      : impactShotIdx >= 0 && shotIndex > impactShotIdx
      ? 1.0
      : 0
    : smoothstep(9.2, 10.6, u);

  const activeSpeechBubbleEntry = Array.isArray(state.speechBubbles)
    ? state.speechBubbles.find((b) => t >= Number(b?.start ?? 0) && t <= Number(b?.end ?? 0))
    : null;
  const activeDialogueBubble =
    state.speechBubblesEnabled === false
      ? ''
      : (typeof activeShot?.speechBubble === 'string' && activeShot.speechBubble.trim()) ||
        (typeof activeSpeechBubbleEntry?.text === 'string' && activeSpeechBubbleEntry.text.trim()) ||
        '';
  const rawSpeaker = String(activeShot?.speaker || activeSpeechBubbleEntry?.speaker || '').toLowerCase();
  const activeSpeaker =
    activeDialogueBubble &&
    (rawSpeaker === 'hero' || rawSpeaker === 'opponent' || rawSpeaker === 'companion')
      ? rawSpeaker
      : '';

  const hasShotActors = Array.isArray(activeShot?.actors) && activeShot.actors.length > 0;
  const hasExplicitShotCast =
    hasShotActors &&
    (Boolean(activeShot?.puppetConfig) ||
      activeShot.actors.some(
        (a) => Boolean(a.puppetConfig) || (a.assetId && a.assetId !== '__hero__')
      ) ||
      !heroOverrideChar);
  const actorPosMap = new Map();
  const renderedCustomActorIds = new Set();
  let heroActorSpec = null;
  if (isBlueprintCutawayShot) {
    // Blueprint X-Ray cutaways render clean vector schematics without stage actors obstructing the diagram
  } else if (hasShotActors) {
    activeShot.actors.forEach((actor, aIdx) => {
      const { x, y } = evaluateActorPath(actor, shotProg, W, H, groundY);
      const actorScale = clampNumber(actor.scale, 0.25, 4.0, 1.0);
      let facing = actor.facing === 'left' ? 'left' : 'right';
      if (Array.isArray(actor.path) && actor.path.length >= 2) {
        const pAhead = evaluateActorPath(actor, Math.min(1, shotProg + 0.05), W, H, groundY);
        const pBehind = evaluateActorPath(actor, Math.max(0, shotProg - 0.05), W, H, groundY);
        const dx = pAhead.x - pBehind.x;
        if (Math.abs(dx) > 2) {
          facing = dx < 0 ? 'left' : 'right';
        }
      }
      const actorKey = actor.instanceId || actor.id || actor.assetId;
      actorPosMap.set(actorKey, { x, y, scale: actorScale, facing });

      if (actor.assetId === '__crowd__') {
        const { action } = evaluateActorAction(actor, null, shotProg, shotText, 'panic', state.mood);
        if (useThreeWorld) {
          threeStageActors.push({
            screenX: x,
            elevPx: Math.max(0, groundY - y),
            z3d: facing === 'left' ? -0.45 : 0.05,
            scaleMul: actorScale * 0.9,
            drawIntoCanvas: (c2d, cw, ch) => {
              drawLightweightCrowdActor(c2d, cw * 0.5, ch - 18, (ch / 180) * 1.0, t, action, facing, aIdx + 1);
            },
          });
          return;
        }
        drawLightweightCrowdActor(ctx, x, y, scale * actorScale, t, action, facing, aIdx + 1);
        return;
      }
      if (actor.assetId === '__car__') {
        const { action } = evaluateActorAction(actor, null, shotProg, shotText, 'drive', state.mood);
        drawLightweightCarActor(ctx, x, y, scale * actorScale, t, action, facing);
        return;
      }

      const actorAsset = catalog.find((a) => a.id === actor.assetId);
      // Let the primary hero / mount stage pipeline render __hero__, heroOverrideChar, or customMountAsset once
      const isPrimaryHeroSlot =
        actor.assetId === '__hero__' ||
        actor.id === 'hero_1' ||
        (heroOverrideChar && actorAsset && actorAsset.id === heroOverrideChar.id);
      const isPrimaryMountSlot = Boolean(customMountAsset && actorAsset && actorAsset.id === customMountAsset.id);
      if (isPrimaryHeroSlot) {
        if (!heroActorSpec) heroActorSpec = actor;
        return;
      }
      if (isPrimaryMountSlot) {
        renderedCustomActorIds.add(customMountAsset.id);
        return;
      }

      const puppetMeta =
        actor.puppetConfig && typeof actor.puppetConfig === 'object' ? actor.puppetConfig : null;
      if (isEdutainmentCutout && (!actorAsset?.drawCode || puppetMeta)) {
        const inferRole =
          puppetMeta?.role ||
          (/jack|outlaw|villain|rival/i.test(actor.label || actor.id || '')
            ? 'jack'
            : /engineer|inspector/i.test(actor.label || '')
            ? 'engineer'
            : /driver|trucker|worker/i.test(actor.label || '')
            ? 'driver'
            : /mayor|boss|ceo/i.test(actor.label || '')
            ? 'mayor'
            : /barber/i.test(actor.label || '')
            ? 'barber'
            : /undertaker/i.test(actor.label || '')
            ? 'undertaker'
            : /woman|girl|crowd|civilian/i.test(actor.label || '')
            ? 'woman'
            : /scientist/i.test(actor.label || '')
            ? 'scientist'
            : actor.role === 'opponent'
            ? 'jack'
            : 'sheriff');
        const pupS = scale * actorScale * 1.08;
        const isOppLeft = facing === 'left';
        const shotLocalActorT = Math.max(0, t - Number(activeShot?.start ?? 0));
        const poseSnapU = snapExpo(shotLocalActorT, 5 / 60);
        const actorFacialKfs = Array.isArray(activeShot?.facialKeyframes) ? activeShot.facialKeyframes : null;
        let actorFacial = null;
        let actorFacialStartT = 0;
        if (actorFacialKfs && actorFacialKfs.length > 0) {
          for (const kf of actorFacialKfs) {
            const kt = Number(kf?.tLocal ?? 0);
            if (shotLocalActorT >= kt) {
              actorFacial = kf;
              actorFacialStartT = kt;
            }
          }
        }
        const actorHeadBounce = headSnapBounce(shotLocalActorT - actorFacialStartT, 7.5);
        const puppetCfg = {
          x,
          groundY: y,
          anchorGround: true,
          s: pupS,
          role: inferRole,
          outfit: puppetMeta?.outfit || '',
          hat: puppetMeta?.hat || '',
          hair: puppetMeta?.hair || '',
          hairColor: puppetMeta?.hairColor || '#292524',
          beard: puppetMeta?.beard || '',
          eyeColor: puppetMeta?.eyeColor || '#1c1917',
          equipment: puppetMeta?.equipment || null,
          action: puppetMeta?.action || actor?.action || activeShot?.action || 'idle',
          characterMode: styleBible.characterMode || 'bean_puppet',
          catalog: assetCatalog || getAssetCatalog(),
          customHeadAssetId: puppetMeta?.customHeadAssetId || '',
          customTorsoAssetId: puppetMeta?.customTorsoAssetId || '',
          customHipAssetId: puppetMeta?.customHipAssetId || '',
          customHandAssetId: puppetMeta?.customHandAssetId || '',
          viewAngle: puppetMeta?.viewAngle || (isOppLeft ? 'three_quarter' : 'front'),
          headBounce: puppetMeta?.headBounce ?? actorHeadBounce,
          t,
          facing: isOppLeft ? -1 : 1,
          eyeStyle:
            puppetMeta?.eyeStyle ||
            actorFacial?.eyeStyle ||
            (/\b(smug|squint)\b/.test(shotText) ? 'squint' : /\b(laugh|happy)\b/.test(shotText) ? 'happy' : /\b(shock|panic|gasp)\b/.test(shotText) ? 'shock' : /\b(cry|tears)\b/.test(shotText) ? 'cry' : /\b(aim|shoot)\b/.test(shotText) ? 'aim' : 'normal'),
          browStyle:
            puppetMeta?.browStyle ||
            actorFacial?.browStyle ||
            (/\b(smug)\b/.test(shotText) ? 'smug' : /\b(laugh)\b/.test(shotText) ? 'laugh' : /\b(shock|gasp|surprise)\b/.test(shotText) ? 'raised' : /\b(angry|duel|shoot|frown)\b/.test(shotText) ? 'furrowed' : 'neutral'),
          mouthStyle:
            puppetMeta?.mouthStyle ||
            actorFacial?.mouthStyle ||
            (/\b(laugh|funny)\b/.test(shotText) ? 'laugh' : /\b(scream|pain|hurt)\b/.test(shotText) ? 'scream' : /\b(smug|smirk)\b/.test(shotText) ? 'smirk' : /\b(kiss)\b/.test(shotText) ? 'kiss' : /\b(shock|gasp)\b/.test(shotText) ? 'open_o' : activeSpeaker && activeShot?.speaker === actor.role ? 'talk' : 'flat'),
          lookX: puppetMeta?.lookX ?? actorFacial?.lookX ?? (isOppLeft ? -3 : 3),
          lookY: puppetMeta?.lookY ?? 0,
          rUpperAng:
            puppetMeta?.rUpperAng !== undefined
              ? lerp(isOppLeft ? 1.55 : -0.6, puppetMeta.rUpperAng, poseSnapU)
              : undefined,
          rForeAng: puppetMeta?.rForeAng,
          lUpperAng: puppetMeta?.lUpperAng,
          lForeAng: puppetMeta?.lForeAng,
          gun: Boolean(puppetMeta?.gun || /\b(gun|revolver|shoot|duel|draw|holster|aim)\b/.test(shotText)),
          gunAngle: puppetMeta?.gunAngle ?? (isOppLeft ? 0.04 : -1.45),
          gunFlipX: puppetMeta?.gunFlipX ?? isOppLeft,
          gunCock: puppetMeta?.gunCock ?? (/\b(cock|aim|smug)\b/.test(shotText) ? 1 : 0),
          muzzleFlash: puppetMeta?.muzzleFlash ?? (/\b(fire|shoot|bang|blast)\b/.test(shotText) ? Math.max(0, Math.sin(t * 24)) : 0),
          gunRecoil: puppetMeta?.gunRecoil ?? (/\b(fire|shoot|bang|blast)\b/.test(shotText) ? Math.max(0, Math.sin(t * 24)) * 0.6 : 0),
          tears: Boolean(puppetMeta?.tears || /\b(cry|tears)\b/.test(shotText)),
          sweat: Boolean(puppetMeta?.sweat || /\b(sweat|nervous|shock)\b/.test(shotText)),
          hopY: puppetMeta?.hopY ?? (/\b(hop|laugh|celebrate)\b/.test(shotText) ? Math.abs(Math.sin(t * 10)) * -14 : 0),
          bandagedFoot: Boolean(puppetMeta?.bandagedFoot || /\b(bandage|foot|boot)\b/.test(shotText)),
          walkT: puppetMeta?.walkT ?? (/\b(walk|march|step|run)\b/.test(shotText) ? t : -1),
          goldSparkle: Boolean(puppetMeta?.goldSparkle),
          seated: Boolean(puppetMeta?.seated),
          rHandProp: puppetMeta?.rHandProp || null,
          lHandProp: puppetMeta?.lHandProp || null,
          isTalking: Boolean(activeSpeaker && activeShot?.speaker === actor.role),
        };
        if (useThreeWorld) {
          threeStageActors.push({
            screenX: x,
            elevPx: Math.max(0, groundY - y),
            z3d: isOppLeft ? -0.35 : 0.2,
            scaleMul: actorScale,
            drawIntoCanvas: (c2d, cw, ch) => {
              drawBeanPuppet(c2d, { ...puppetCfg, x: cw * 0.5, groundY: ch - 18, anchorGround: true, s: (ch / 340) * 1.05 });
            },
          });
          actorPosMap.set(actorKey, { x, y, scale: actorScale, facing });
          return;
        }
        const puppetAnchors = drawBeanPuppet(ctx, puppetCfg);
        actorPosMap.set(actorKey, { x, y, scale: actorScale, facing, anchors: puppetAnchors });
        return;
      }
      if (actorAsset?.puppetConfig && typeof actorAsset.puppetConfig === 'object') {
        renderedCustomActorIds.add(actorAsset.id);
        const evalRes = evaluateActorAction(
          actor,
          actorAsset,
          shotProg,
          shotText,
          activeShot?.action || 'idle',
          state.mood
        );
        const manualAct = state.customAssetActions?.[actorAsset.id];
        const actToUse = manualAct || evalRes.action;
        const puppetCfg = {
          ...(actorAsset.puppetConfig || {}),
          ...(puppetMeta || {}),
          x,
          groundY: y,
          anchorGround: true,
          s: scale * actorScale * 0.85,
          t,
          action: actToUse,
          characterMode: styleBible.characterMode || 'bean_puppet',
          viewAngle: actor.viewAngle || puppetMeta?.viewAngle || actorAsset.puppetConfig.viewAngle || (facing === 'left' ? 'side' : 'three_quarter'),
          facing: facing === 'left' ? -1 : 1,
          catalog: assetCatalog || getAssetCatalog(),
          isTalking: Boolean(activeSpeaker && activeShot?.speaker === actor.role),
        };
        if (useThreeWorld) {
          threeStageActors.push({
            screenX: x,
            elevPx: Math.max(0, groundY - y),
            z3d: facing === 'left' ? -0.32 : 0.22,
            scaleMul: actorScale,
            drawIntoCanvas: (c2d, cw, ch) => {
              drawBeanPuppet(c2d, { ...puppetCfg, x: cw * 0.5, groundY: ch - 18, anchorGround: true, s: (ch / 340) * 1.05 });
            },
          });
          actorPosMap.set(actorKey, { x, y, scale: actorScale, facing });
          return;
        }
        const compAnchors = drawBeanPuppet(ctx, puppetCfg);
        actorPosMap.set(actorKey, { x, y, scale: actorScale, facing, anchors: compAnchors });
        return;
      }
      if (actorAsset?.drawCode) {
        renderedCustomActorIds.add(actorAsset.id);
        const evalRes = evaluateActorAction(
          actor,
          actorAsset,
          shotProg,
          shotText,
          activeShot?.action || 'idle',
          state.mood
        );
        const manualAct = state.customAssetActions?.[actorAsset.id];
        const actToUse = manualAct || evalRes.action;
        const isJump = /\b(jump|leap|hop|fly)\b/.test(actToUse);
        const isHit = /\b(hurt|hit|knock|impact)\b/.test(actToUse);
        const actorSquash = squashStretch(isJump ? 0.3 : 0, isHit ? 0.45 : 0, 0.14);
        const customH = /\bcutout_25d\b/.test(String(actorAsset.drawCode || '')) ? 1.15 : 1.75;
        const isCutoutActor = /\bcutout_25d\b/.test(String(actorAsset.drawCode || ''));
        if (useThreeWorld) {
          threeStageActors.push({
            screenX: x,
            elevPx: Math.max(0, groundY - y),
            z3d: facing === 'left' ? -0.32 : 0.22,
            scaleMul: actorScale,
            drawIntoCanvas: (c2d, cw, ch) => {
              renderCustomSceneLayer(c2d, actorAsset, {
                x: cw * 0.5,
                y: ch - 18,
                groundY: ch - 18,
                width: cw,
                height: ch,
                camX: 0,
                t,
                scale: (ch / 220) * (isCutoutActor ? 0.66 : 0.96),
                state: { ...assetState, viewAngle: actor.viewAngle || puppetMeta?.viewAngle || (facing === 'left' ? 'side' : 'three_quarter') },
                palette,
                action: actToUse,
                actionProgress: evalRes.actionProgress,
                squashY: actorSquash.scaleY,
                leanRad: /\b(run|sprint|dash|fly)\b/.test(actToUse) ? (facing === 'left' ? -0.1 : 0.1) : 0,
                viewAngle: actor.viewAngle || puppetMeta?.viewAngle || (facing === 'left' ? 'side' : 'three_quarter'),
                yawDeg: facing === 'left' ? -90 : 90,
                glowCtx: null,
              });
            },
          });
        } else {
          renderCustomSceneLayer(ctx, actorAsset, {
            x,
            y,
            groundY: y,
            width: W,
            height: H,
            camX,
            t,
            scale: scale * actorScale * customH,
            state: { ...assetState, viewAngle: actor.viewAngle || puppetMeta?.viewAngle || (facing === 'left' ? 'side' : 'three_quarter') },
            palette,
            action: actToUse,
            actionProgress: evalRes.actionProgress,
            squashY: actorSquash.scaleY,
            leanRad: /\b(run|sprint|dash|fly)\b/.test(actToUse) ? (facing === 'left' ? -0.1 : 0.1) : 0,
            viewAngle: actor.viewAngle || puppetMeta?.viewAngle || (facing === 'left' ? 'side' : 'three_quarter'),
            yawDeg: facing === 'left' ? -90 : 90,
            glowCtx,
          });
        }
      }
    });
  }

  let fallenAnchors = { graspHandWorld: { x: targetScreenX - 18 * compScale, y: groundY - 22 * compScale } };
  const unrenderedOpponents = hasExplicitShotCast ? [] : customOpponentChars.filter((opp) => !renderedCustomActorIds.has(opp.id));
  if (unrenderedOpponents.length > 0 && !isGhostStory && !isBeastStory) {
    unrenderedOpponents.forEach((oppChar, idx) => {
      const oppLabel = `${oppChar.name || ''} ${(oppChar.tags || []).join(' ')}`.toLowerCase();
      const isDragonOpp = /\b(dragon|wyvern|drake)\b/.test(oppLabel);
      const isFlyCue = /\b(fly|soar|hover|glide|sky|wing|ridge)\b/.test(shotText);
      const isRoarFireCue =
        isDragonOpp &&
        (/\b(roar|fire|flame|breath|woke|awake|burn|blazing)\b/.test(shotText) || shotCam === 'opponent_closeup');
      const oppFlyLift = isDragonOpp
        ? isFlyCue
          ? (36 + Math.sin(t * 3.4) * 12) * scale
          : shotCam === 'action_tracking'
          ? (16 + Math.sin(t * 4.2) * 8) * scale
          : 0
        : 0;
      const oppDefaultAct = isFlyCue
        ? 'fly'
        : isRoarFireCue
        ? 'attack'
        : oppIsTranslating
        ? (shotCam === 'action_tracking' ? 'run' : 'walk')
        : shotCam === 'impact_closeup'
        ? 'crouch'
        : shotCam === 'opponent_closeup' || shotCam === 'action_tracking'
        ? 'attack'
        : 'idle';
      const oppAct = oppIsTranslating
        ? resolveCustomAssetAction(oppChar, '', oppDefaultAct, oppDefaultAct, state.mood)
        : state.customAssetActions?.[oppChar.id] ||
          resolveCustomAssetAction(oppChar, shotText, activeShot?.action || '', oppDefaultAct, state.mood);
      const oppSquash = squashStretch(animalJumpArcY > 1 || oppFlyLift > 4 ? 0.35 : 0, beastHitFlash * 0.85, 0.14);
      const oppGroundY = groundY - animalJumpArcY - oppFlyLift;
      const oppX = targetScreenX + idx * 28 * scale;
      renderCustomSceneLayer(ctx, oppChar, {
        x: oppX,
        y: oppGroundY,
        groundY: oppGroundY,
        width: W,
        height: H,
        camX,
        t,
        scale: compScale * 1.15,
        state: assetState,
        palette,
        action: oppAct,
        recoilPulse: beastHitFlash,
        squashY: oppSquash.scaleY,
        glowCtx,
      });

      // Volumetric Dragon Flame Breath during roar / fire / opponent closeup scenes
      if (isRoarFireCue && !beastDefeatT && oppX > helperScreenX + 24 * scale) {
        const breathWave = 0.55 + 0.45 * Math.sin(t * 9.5);
        const mouthX = oppX - 24 * scale;
        const mouthY = oppGroundY - 52 * scale;
        const plumeLen = Math.min(oppX - helperScreenX - 36 * scale, 145 * scale) * (0.75 + 0.25 * breathWave);
        if (plumeLen > 12 * scale) {
          ctx.save();
          const bGrad = ctx.createLinearGradient(mouthX, mouthY, mouthX - plumeLen, mouthY + 12 * scale);
          bGrad.addColorStop(0, 'rgba(254, 240, 138, 0.92)');
          bGrad.addColorStop(0.45, 'rgba(249, 115, 22, 0.72)');
          bGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = bGrad;
          ctx.beginPath();
          ctx.moveTo(mouthX, mouthY - 3 * scale);
          ctx.quadraticCurveTo(mouthX - plumeLen * 0.5, mouthY - (10 + breathWave * 8) * scale, mouthX - plumeLen, mouthY + 18 * scale);
          ctx.quadraticCurveTo(mouthX - plumeLen * 0.5, mouthY + (14 + breathWave * 6) * scale, mouthX, mouthY + 4 * scale);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      if (idx === 0) {
        fallenAnchors = {
          graspHandWorld: { x: oppX - 18 * compScale, y: oppGroundY - 34 * compScale },
        };
      }
    });
  } else if (isGhostStory) {
    const ghostAnchors = drawSpectralGhost(ctx, {
      x: targetScreenX,
      groundY,
      scale: compScale,
      t,
      facing: -1,
      hitFlashT: beastHitFlash,
      defeatT: beastDefeatT,
    });
    fallenAnchors = { graspHandWorld: ghostAnchors.torsoWorld };
  } else if (isBeastStory) {
    const beastAnchors = drawBeastCreature(ctx, {
      x: targetScreenX,
      groundY: groundY - animalJumpArcY,
      scale: compScale * 1.08,
      t,
      facing: -1,
      snarlT: shotCam === 'opponent_closeup' || animalJumpingIn ? 0.95 : 0.55,
      lungeT: animalJumpingIn
        ? Math.sin(animalJumpProg * Math.PI) * 0.6
        : shotCam === 'opponent_closeup'
        ? smoothstep(0.2, 0.85, shotProg) * 0.55
        : shotCam === 'action_tracking'
        ? Math.max(0, Math.sin(t * 4)) * 0.35
        : 0,
      hitFlashT: beastHitFlash,
      defeatT: beastDefeatT,
      palette,
    });
    if (animalJumpDustT > 0.02) {
      ctx.save();
      ctx.globalAlpha = 1 - animalJumpDustT;
      ctx.strokeStyle = '#f5ce4e';
      ctx.lineWidth = 2 * scale;
      ctx.beginPath();
      ctx.ellipse(targetScreenX, groundY, (16 + animalJumpDustT * 34) * scale, (5 + animalJumpDustT * 7) * scale, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    fallenAnchors = { graspHandWorld: beastAnchors.torsoWorld };
  } else if (template === 'discovery' && !isEdutainmentCutout && !useThreeWorld) {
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
        emotion: activeEmotion,
        silhouetteMode: effectiveSilhouetteMode,
        accentColor: effectiveAccentColor,
        rimLightEnabled: effectiveRimLightEnabled,
        rimLightColor: effectiveRimLightColor,
        lightSource: activeLightSource,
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
  } else if (isArenaCombat && !hasShotgun) {
    // Dynamic Arena Fighter 2 (Opponent) advancing, punching/kicking, dodging, and getting knocked back
    const isFighting = u >= 2.6 && u < 9.2;
    const isDefeated = u >= 9.6;
    const oppPunch = isFighting ? Math.max(0, Math.sin(t * 7.2 + 1.6)) : 0;
    const oppKick = isFighting ? Math.max(0, Math.sin(t * 4.1 + 2.8)) * 0.85 : 0;
    const oppLeap = isFighting ? Math.max(0, Math.sin(t * 3.8)) * 7 * scale : 0;
    const oppAnchors = drawHelperStickMan(ctx, {
      t: t * 1.15 - 0.5,
      helperScreenX: targetScreenX,
      groundY: groundY - oppLeap,
      scale: compScale,
      isRiding: false,
      isWalking: u < 2.6,
      crouchT: isDefeated ? 0.65 : isFighting ? 0.15 : 0,
      braceBack: 0,
      rescueBlend: 0,
      celebrateT: 0,
      horseAnchors: null,
      fallenGraspHandWorld: { x: helperScreenX, y: groundY - 30 * scale },
      hasBackpack: false,
      hasTwoHandTool: false,
      aimT: 0,
      recoilT: isFighting ? Math.max(0, Math.sin(t * 7.2)) * 0.7 : 0,
      facing: -1,
      guardT: isFighting ? 0.85 : 0.3,
      combatPunch: oppPunch,
      combatKick: oppKick,
      skinId: state.skinId,
      customColor: compColor || '#fb7185',
      palette,
      emotion: activeEmotion,
      silhouetteMode: effectiveSilhouetteMode,
      accentColor: effectiveAccentColor,
      rimLightEnabled: effectiveRimLightEnabled,
      rimLightColor: effectiveRimLightColor,
      lightSource: activeLightSource,
      isTalking: activeSpeaker === 'opponent',
    });
    fallenAnchors = { graspHandWorld: oppAnchors.handWorld };
  } else if (!hasShotActors && template === 'rescue') {
    const liftVal = compPose === 'fallen' ? 0 : compPose === 'kneeling' ? 0.55 : 0.2;
    fallenAnchors = drawFallenStickMan(
      ctx,
      targetScreenX,
      groundY,
      compScale,
      {
        liftT: liftVal,
        graspT: 0,
        noticeT: smoothstep(3.0, 4.2, u),
        t,
        isTalking: activeSpeaker === 'opponent',
      },
      palette,
      state.skinId,
      compColor
    );
  } else if (
    customChars.length === 0 &&
    customOpponentChars.length === 0 &&
    !(hasDiscreteShots && shotIndex === 0 && shotCam !== 'opponent_closeup') &&
    (!hasDiscreteShots || template === 'rescue' || compPose === 'fallen' || compPose === 'kneeling')
  ) {
    const baseLiftT = easeInOutCubic(smoothstep(7.8, 10.2, u));
    const liftT = compPose === 'standing' ? 1 : compPose === 'kneeling' ? 0.55 : compPose === 'fallen' ? 0 : baseLiftT;
    const graspT = smoothstep(6.7, 7.6, u);
    const noticeT = smoothstep(3.9, 5.0, u);
    fallenAnchors = drawFallenStickMan(
      ctx,
      targetScreenX,
      groundY,
      compScale,
      { liftT, graspT, noticeT, t, isTalking: activeSpeaker === 'companion' },
      palette,
      state.skinId,
      compColor
    );
  }

  // Smooth mount / dismount continuity across scenes (donkey, horse, vehicle)
  const mountBlend = horseAnchors ? earlyMountBlend : 0;
  const isRiding = mountBlend > 0.65;
  const isHeroFighting = isArenaCombat && (hasDiscreteShots ? shotCam === 'action_tracking' || shotCam === 'impact_closeup' : u >= 2.6 && u < 9.8);

  // ─── Per-shot choreography (discrete multi-scene stories) ─────────────────
  // Combines shotCam + activeShot.action + activeShot.visualCue + active entities.
  // shotAction: 'walk'|'run'|'idle'|'crouch'|'point'|'examine'|'guard'|'celebrate'|'gesture'|'look'|'attack'
  let shotAction = 'idle';
  let shotCrouchT = 0;
  let shotGuardT = 0;
  let shotCelebrateT = 0;
  let shotGestureT = 0; // drives arm-raise / point / look / think
  let shotGestureKind = 'none';
  let shotJumpArcY = 0;
  let shotJumpT = 0;
  let shotAttackBurst = 0;
  let shotKickBurst = 0;
  let shotWorkBurst = 0;
  if (hasDiscreteShots) {
    switch (shotCam) {
      case 'wide_establishing':
        if (isWorkshopScene && !/\b(walk|run|ride)\b/.test(shotText)) {
          shotAction = isWorkshopWorking ? 'crouch' : 'look';
          shotCrouchT = isWorkshopWorking ? 0.45 : 0.1;
          shotGestureKind = isWorkshopWorking ? 'reach' : 'look';
          shotGestureT = 0.75;
        } else if (heroIsTranslating || shotProg < 0.72) {
          shotAction = 'walk';
        } else {
          shotAction = 'look';
          shotGestureKind = 'look';
          shotGestureT = smoothstep(0.72, 0.92, shotProg) * 0.85;
          shotCrouchT = smoothstep(0.75, 0.94, shotProg) * 0.14;
        }
        break;
      case 'hero_closeup':
        shotAction = 'idle';
        shotGestureKind = shotProg < 0.55 ? 'think' : 'point';
        shotGestureT = 0.55 + Math.sin(shotProg * Math.PI * 2.4) * 0.3;
        shotCrouchT = 0.08 * Math.sin(shotProg * Math.PI);
        break;
      case 'opponent_closeup':
        shotAction = 'idle';
        shotGuardT = smoothstep(0.1, 0.5, shotProg) * 0.85;
        shotCrouchT = 0.12;
        break;
      case 'action_tracking':
        shotAction = isWorkshopWorking ? 'crouch' : isArenaCombat ? 'guard' : 'run';
        shotGuardT = isArenaCombat ? 0.9 : 0;
        shotCrouchT = isWorkshopWorking ? 0.48 : isHeroFighting ? 0.14 : 0;
        if (isWorkshopWorking) {
          shotGestureKind = 'reach';
          shotGestureT = 0.7 + Math.sin(t * 9.5) * 0.25;
        }
        break;
      case 'impact_closeup':
        shotAction = 'crouch';
        shotCrouchT = smoothstep(0.0, 0.3, shotProg) * (1 - smoothstep(0.5, 0.9, shotProg)) * 0.72;
        shotGuardT = 0.55;
        break;
      case 'victory_wide':
        shotAction = 'celebrate';
        shotCelebrateT = smoothstep(0.1, 0.65, shotProg);
        shotGestureKind = 'wave';
        shotGestureT = smoothstep(0.5, 0.9, shotProg) * 0.65;
        break;
      default:
        shotAction = shotProg < 0.35 ? 'walk' : 'examine';
        shotCrouchT = smoothstep(0.35, 0.6, shotProg) * 0.42;
        shotGestureKind = 'point';
        shotGestureT = smoothstep(0.5, 0.82, shotProg) * 0.78;
        break;
    }

    // Semantic choreography overrides driven by scene action & visualCue
    const isSprintCue = /\b(sprint|dash|rush|charge|flee|chase|gallop|race|escape|pursue)\b/.test(shotText);
    const isWalkCue = /\b(walk|travel|approach|patrol|roam|stalk|enter|march|step|trail|venture|weave)\b/.test(shotText);
    const isJumpCue = /\b(jump|leap|bound|vault|pounce)\b/.test(shotText);
    const isDodgeCue = /\b(dodge|evade|roll|sidestep|swerve)\b/.test(shotText);
    const isCrouchCue = /\b(crouch|kneel|duck|hide|stumble|fall|drop|crawl)\b/.test(shotText);
    const isWorkCue = /\b(work|build|repair|weld|hammer|craft|forge|fix|tune|assemble)\b/.test(shotText);
    const isSitSlumpCue = /\b(sit|slump|exhaust|collapse|rest|cry|despair)\b/.test(shotText);
    const isLaughTauntCue = /\b(laugh|mock|taunt|smirk|tease|chuckle)\b/.test(shotText);
    const isShoutCue = /\b(shout|yell|warn|command|accuse|argue|scream)\b/.test(shotText);
    const isInspectCue = /\b(inspect|examine|search|uncover|reach|lift|pickup|rescue|pull|help|spot|sense)\b/.test(shotText);
    const isGuardCue = /\b(guard|block|brace|defend|parry|lock eyes|staredown|square off|coil|ready)\b/.test(shotText);
    const isKickCue = /\b(kick|roundhouse|stomp|boot)\b/.test(shotText);
    const isAttackCue = /\b(aim|draw|nock|fire|shoot|shot|blast|strike|slash|swing|attack|clash|burst|punch|collide|discharge|slam)\b/.test(shotText);
    const isCelebrateCue = /\b(celebrate|victory|cheer|wave|triumph|pose|salute|victorious|champion|aloft)\b/.test(shotText);
    const isLookCue = /\b(look|scan|watch|think|survey|horizon|notice|stare)\b/.test(shotText);

    if (isCelebrateCue && shotCam !== 'impact_closeup') {
      shotAction = 'celebrate';
      shotCelebrateT = Math.max(shotCelebrateT, smoothstep(0.08, 0.6, shotProg));
      shotGestureKind = 'wave';
      shotGestureT = smoothstep(0.35, 0.85, shotProg) * 0.75;
    } else if (isKickCue) {
      shotAction = 'attack';
      shotGuardT = Math.max(shotGuardT, 0.55);
      shotKickBurst = smoothstep(0.15, 0.45, shotProg) * (1 - smoothstep(0.65, 0.92, shotProg));
    } else if (isAttackCue) {
      shotAction = 'attack';
      shotGuardT = Math.max(shotGuardT, 0.65);
      shotAttackBurst = smoothstep(0.15, 0.45, shotProg) * (1 - smoothstep(0.6, 0.92, shotProg));
    } else if (isJumpCue) {
      shotAction = 'jump';
      // 3-Stage Jump Biomechanics: 0..0.18 anticipation crouch, 0.18..0.78 airborne arc, 0.78..1.0 landing squash
      if (shotProg < 0.18) {
        shotCrouchT = Math.max(shotCrouchT, (shotProg / 0.18) * 0.52);
      } else if (shotProg < 0.78) {
        const airP = (shotProg - 0.18) / 0.6;
        shotJumpT = Math.sin(airP * Math.PI);
        shotJumpArcY = shotJumpT * 34 * scale;
      } else {
        const landP = (shotProg - 0.78) / 0.22;
        shotCrouchT = Math.max(shotCrouchT, (1 - landP) * 0.48);
      }
      shotGestureKind = 'reach';
      shotGestureT = Math.max(shotGestureT, 0.65);
    } else if (isDodgeCue) {
      shotAction = 'crouch';
      shotCrouchT = Math.max(shotCrouchT, Math.sin(shotProg * Math.PI) * 0.75);
      shotGuardT = Math.max(shotGuardT, 0.45);
    } else if (isWorkCue) {
      shotAction = 'crouch';
      shotCrouchT = Math.max(shotCrouchT, 0.36);
      shotGestureKind = 'reach';
      shotGestureT = Math.max(shotGestureT, 0.65 + Math.sin(t * 10) * 0.28);
      shotWorkBurst = Math.max(0, Math.sin(t * 11.5));
    } else if (isSitSlumpCue) {
      shotAction = 'crouch';
      shotCrouchT = Math.max(shotCrouchT, 0.78);
    } else if (isLaughTauntCue || isShoutCue) {
      shotAction = 'idle';
      shotGestureKind = 'point';
      shotGestureT = Math.max(shotGestureT, 0.75 + Math.sin(t * 7.5) * 0.2);
    } else if (isSprintCue) {
      shotAction = 'run';
    } else if (isCrouchCue) {
      shotAction = 'crouch';
      shotCrouchT = Math.max(shotCrouchT, smoothstep(0.1, 0.45, shotProg) * 0.65);
    } else if (isInspectCue) {
      shotAction = 'examine';
      shotCrouchT = Math.max(shotCrouchT, smoothstep(0.2, 0.55, shotProg) * 0.44);
      shotGestureKind = /\b(reach|pull|help|lift|beckon|call)\b/.test(shotText) ? 'reach' : 'point';
      shotGestureT = Math.max(shotGestureT, smoothstep(0.3, 0.8, shotProg) * 0.85);
    } else if (isGuardCue) {
      shotAction = 'guard';
      shotGuardT = Math.max(shotGuardT, smoothstep(0.1, 0.45, shotProg) * 0.85);
    } else if (isWalkCue && shotCam !== 'hero_closeup' && shotCam !== 'opponent_closeup') {
      shotAction = 'walk';
    } else if (isLookCue) {
      shotAction = 'look';
      shotGestureKind = 'look';
      shotGestureT = Math.max(shotGestureT, smoothstep(0.2, 0.6, shotProg) * 0.8);
    }

    if (isJumpCue) {
      const jumpWindow = smoothstep(0.14, 0.84, shotProg);
      shotJumpArcY = Math.sin(jumpWindow * Math.PI) * 56 * scale;
      const preDip = shotProg < 0.16 ? smoothstep(0.0, 0.12, shotProg) * (1 - smoothstep(0.12, 0.16, shotProg)) * 0.42 : 0;
      const landDip = shotProg > 0.82 ? smoothstep(0.82, 0.88, shotProg) * (1 - smoothstep(0.88, 0.98, shotProg)) * 0.48 : 0;
      shotCrouchT = Math.max(shotCrouchT, preDip, landDip);
    }
  }

  const isViralHookShot0 = hasDiscreteShots && shotIndex === 0 && (shotCam === 'hero_closeup' || shotCam === 'opponent_closeup');
  const isWalking = !hasHorse && !isViralHookShot0 && (
    hasDiscreteShots
      ? shotAction === 'walk' || shotAction === 'run' || heroIsTranslating
      : template === 'chase' ? u < 8.6 : isArenaCombat ? u < 2.6 : u < 5.9 || heroIsTranslating
  );
  // Run uses faster walk cycle (passed via t multiplier below)
  const isRunning = !isViralHookShot0 && ((hasDiscreteShots && shotAction === 'run') || (template === 'chase' && u < 8.6));

  const heroCombatPunch = isHeroFighting
    ? Math.max(0, Math.sin(t * 7.2))
    : shotAttackBurst > 0.05 && !effectiveShotgun && !useLongbow
    ? shotAttackBurst * 0.85
    : 0;
  const heroCombatKick = isHeroFighting
    ? Math.max(0, Math.sin(t * 4.1)) * 0.9
    : shotKickBurst > 0.05
    ? shotKickBurst * 0.95
    : 0;
  const heroLeap = isHeroFighting && !heroOverrideChar ? Math.max(0, Math.sin(t * 3.8 + 1.1)) * 9 * scale : 0;

  const rescueLiftProg = template === 'rescue' ? easeInOutCubic(smoothstep(7.8, 10.2, u)) : 0;
  const rescueCrouchAssist = template === 'rescue' ? smoothstep(6.0, 6.7, u) * (1 - rescueLiftProg) * 0.36 : 0;
  const crouchT = Math.max(
    rescueCrouchAssist,
    hasDiscreteShots
      ? shotCrouchT
      : template === 'rescue'
      ? smoothstep(6.0, 7.1, u) * (1 - smoothstep(8.2, 10.1, u))
      : template === 'discovery'
      ? smoothstep(6.0, 7.4, u) * (1 - smoothstep(8.4, 9.8, u))
      : isHeroFighting
      ? 0.12
      : 0
  );

  const braceBack =
    !hasDiscreteShots && template === 'rescue'
      ? smoothstep(7.8, 9.6, u) * (1 - smoothstep(9.8, 10.6, u)) * 9 * scale
      : 0;
  const rescueBlend =
    !hasDiscreteShots && template === 'rescue'
      ? smoothstep(6.2, 7.2, u) * (1 - smoothstep(10.1, 10.8, u))
      : 0;

  const celebrateT = hasDiscreteShots
    ? shotCelebrateT
    : smoothstep(10.0, 10.9, u);

  // guardT: merged from discrete-shot and legacy
  const guardT = hasDiscreteShots
    ? (shotGuardT > 0 ? shotGuardT : (isHeroFighting ? 0.9 : 0))
    : (isHeroFighting ? 0.9 : 0);

  const bowDrawT = useLongbow
    ? hasDiscreteShots
      ? shotCam === 'hero_closeup' || /\b(draw|aim|lock|steady|pull|tension)\b/.test(shotText)
        ? smoothstep(0.15, 0.88, shotProg) * 0.85
        : shotCam === 'action_tracking' || shotAction === 'attack'
        ? smoothstep(0.05, 0.52, shotProg) * (shotProg < 0.62 ? 1.0 : 1.0 - smoothstep(0.62, 0.82, shotProg))
        : shotCam === 'impact_closeup'
        ? 0.15
        : 0.25
      : smoothstep(5.0, 7.8, u) * (1 - smoothstep(8.15, 8.6, u))
    : 0;

  const arrowFlyT = useLongbow
    ? hasDiscreteShots
      ? ((shotCam === 'action_tracking' || shotAction === 'attack') && shotProg >= 0.38)
        ? smoothstep(0.38, 0.92, shotProg) * 1.15
        : shotCam === 'impact_closeup'
        ? 1.0 + smoothstep(0.0, 0.38, shotProg) * 0.25
        : 0
      : u >= 8.05 && u <= 9.2
      ? smoothstep(8.05, 8.65, u) * 1.24
      : 0
    : 0;

  const aimT = hasDiscreteShots
    ? shotAction === 'attack'
      ? Math.max(0.85, shotAttackBurst)
      : shotCam === 'hero_closeup' || shotCam === 'action_tracking' || shotCam === 'impact_closeup'
      ? useLongbow || hasShotgun || template === 'standoff'
        ? 0.92
        : shotGestureT > 0 ? shotGestureT : 0.25
      : shotGestureT > 0 ? shotGestureT * 0.5 : 0
    : template === 'standoff' && !isArenaCombat
    ? smoothstep(5.2, 6.4, u) * (1 - smoothstep(10.0, 10.8, u))
    : effectiveShotgun || useLongbow
    ? 0.85
    : 0;

  const recoilT = hasDiscreteShots
    ? (shotCam === 'impact_closeup' && (effectiveShotgun || template === 'standoff'))
      ? smoothstep(0.05, 0.22, shotProg) * (1 - smoothstep(0.22, 0.58, shotProg))
      : shotAttackBurst > 0.1
      ? shotAttackBurst * 0.72
      : isHeroFighting
      ? Math.max(0, Math.sin(t * 7.2 + 1.6)) * 0.55
      : 0
    : template === 'standoff' && !isArenaCombat
    ? smoothstep(8.15, 8.3, u) * (1 - smoothstep(8.35, 8.9, u))
    : isHeroFighting
    ? Math.max(0, Math.sin(t * 7.2 + 1.6)) * 0.55
    : 0;

  // t multiplier: run = 1.85×, chase = 1.25×, normal = 1.0×
  const tMult = isRunning ? 1.85 : (template === 'chase' || isArenaCombat ? 1.25 : 1.0);
  const heroGroundY = groundY - heroLeap - heroJumpArcY - shotJumpArcY;
  const heroS = scale * heroScaleMul;
  const heroAirVel = (heroJumpArcY + shotJumpArcY + heroLeap) > 1.5 ? 0.45 : 0;
  const heroSquash = squashStretch(heroAirVel, Math.max(recoilT * 0.7, heroCombatPunch * 0.45), 0.14);
  const heroLeanRad = isRunning ? 0.08 : isWalking ? 0.035 : heroCombatPunch > 0.2 ? 0.06 * heroCombatPunch : 0;

  // Billowing dust plumes on sprint, jump takeoff/landing, and heavy strikes + airborne motion wake
  const isJumpLandingDust = hasDiscreteShots && shotAction === 'jump' && (shotProg < 0.2 || shotProg > 0.76);
  if ((isWalking || isRunning || isJumpLandingDust || heroCombatPunch > 0.65) && heroGroundY >= groundY - 5 * scale) {
    const dustIntensity = isJumpLandingDust ? 0.88 : isRunning ? 0.62 : heroCombatPunch > 0.65 ? 0.75 : 0.34;
    drawDustPlume(ctx, helperScreenX - 6 * scale, groundY, 1, scale, dustIntensity, t);
  }
  if (heroAirVel > 0.2 && heroGroundY < groundY - 8 * scale) {
    drawJumpMotionTrail(ctx, helperScreenX, heroGroundY - 24 * scale, scale, 0.75);
  }
  if (isRunning || shotAttackBurst > 0.35 || shotKickBurst > 0.35) {
    drawDashAfterimage(ctx, helperScreenX, heroGroundY, 1, scale, isRunning ? 0.85 : 0.65, palette.charGlow || '#38bdf8');
  }

  const shotHasCustomNonHeroChar =
    hasDiscreteShots &&
    Array.isArray(activeShot?.actors) &&
    activeShot.actors.some((a) => a.assetId && a.assetId !== '__hero__' && a.assetId !== '__crowd__' && a.assetId !== '__car__' && (a.role === 'character' || a.role === 'opponent'));
  const shotHasHeroActor =
    !hasDiscreteShots ||
    !Array.isArray(activeShot?.actors) ||
    activeShot.actors.length === 0 ||
    activeShot.actors.some((a) => a.assetId === '__hero__' || a.id === 'hero_1' || a.isHero) ||
    (!shotHasCustomNonHeroChar && activeShot.actors.every((a) => a.role === 'prop'));
  const heroVisible = !isBlueprintCutawayShot && state.heroVisible !== false && shotHasHeroActor;
  const mountHasBuiltInRider = Boolean(
    customMountAsset &&
      /\b(riding|rider|cowboy|jockey|knight)\b/i.test(
        `${customMountAsset.name || ''} ${(customMountAsset.tags || []).join(' ')}`
      )
  );
  const alignedHeroScreenX =
    isRiding && mountBlend > 0.15 && horseAnchors?.saddleWorld
      ? lerp(helperScreenX, horseAnchors.saddleWorld.x, mountBlend)
      : helperScreenX;
  const hideHeroOnBuiltInRiderMount = mountHasBuiltInRider && isRiding && mountBlend > 0.6;
  const helperAnchors = !heroVisible || hideHeroOnBuiltInRiderMount
    ? {
        primaryGrip: { x: alignedHeroScreenX + 16 * heroS, y: heroGroundY - 46 * heroS },
        supportGrip: { x: alignedHeroScreenX + 8 * heroS, y: heroGroundY - 44 * heroS },
        handWorld: { x: alignedHeroScreenX + 14 * heroS, y: heroGroundY - 44 * heroS },
        lanternHandWorld: { x: alignedHeroScreenX - 10 * heroS, y: heroGroundY - 42 * heroS },
        headWorld: { x: alignedHeroScreenX, y: heroGroundY - 78 * heroS },
        torsoWorld: { x: alignedHeroScreenX, y: heroGroundY - 52 * heroS },
        groundWorld: { x: alignedHeroScreenX, y: heroGroundY },
      }
    : heroOverrideChar
    ? (() => {
        const defaultHeroAct = isRunning ? 'run' : isWalking ? 'walk' : hasDiscreteShots ? shotAction : 'idle';
        const seqEval = heroActorSpec
          ? evaluateActorAction(heroActorSpec, heroOverrideChar, shotProg, shotText, defaultHeroAct, state.mood)
          : null;
        const resolvedHeroAct = state.customAssetActions?.[heroOverrideChar.id]
          ? state.customAssetActions[heroOverrideChar.id]
          : seqEval && Array.isArray(heroActorSpec?.actionSequence) && heroActorSpec.actionSequence.length > 1
          ? seqEval.action
          : heroIsTranslating || isRunning || isWalking
          ? resolveCustomAssetAction(heroOverrideChar, '', defaultHeroAct, defaultHeroAct, state.mood)
          : resolveCustomAssetAction(heroOverrideChar, shotText, activeShot?.action || '', defaultHeroAct, state.mood);
        const heroDrawX =
          hasDiscreteShots && unrenderedOpponents.length === 0 && !isBeastStory && !isGhostStory && template !== 'rescue'
            ? lerp(alignedHeroScreenX, W * 0.48, 0.45)
            : alignedHeroScreenX;
        const flyElev =
          heroActorSpec && Array.isArray(heroActorSpec.path) && heroActorSpec.path.some((pt) => Number.isFinite(Number(pt?.yPct)))
            ? Math.max(0, groundY - evaluateActorPath(heroActorSpec, shotProg, W, H, groundY).y)
            : 0;
        const effectiveHeroY = heroGroundY - flyElev;
        actorPosMap.set('hero_1', { x: heroDrawX, y: effectiveHeroY, scale: heroScaleMul, facing: 'right' });
        renderedCustomActorIds.add(heroOverrideChar.id);
        const isHeroCutout = /\bcutout_25d\b/.test(String(heroOverrideChar.drawCode || ''));
        if (heroOverrideChar.puppetConfig && typeof heroOverrideChar.puppetConfig === 'object') {
          const heroCompCfg = {
            ...(heroOverrideChar.puppetConfig || {}),
            ...(heroActorSpec?.puppetConfig || {}),
            x: heroDrawX,
            groundY: effectiveHeroY,
            anchorGround: true,
            s: heroS * 1.08,
            t,
            action: resolvedHeroAct,
            characterMode: styleBible.characterMode || 'bean_puppet',
            viewAngle: heroActorSpec?.viewAngle || heroOverrideChar.puppetConfig.viewAngle || state.viewAngle || 'three_quarter',
            facing: heroActorSpec?.facing === 'left' ? -1 : 1,
            catalog: assetCatalog || getAssetCatalog(),
            gunRecoil: recoilT,
            muzzleFlash: recoilT > 0.35 ? recoilT : 0,
            isTalking: isWordSpeakingAtTime(state.wordTimings, t, activeSpeaker === 'hero' || state.captionEnabled),
          };
          if (useThreeWorld) {
            threeStageActors.push({
              screenX: heroDrawX,
              elevPx: Math.max(0, groundY - effectiveHeroY),
              z3d: 0.25,
              scaleMul: heroScaleMul,
              drawIntoCanvas: (c2d, cw, ch) => {
                drawBeanPuppet(c2d, { ...heroCompCfg, x: cw * 0.5, groundY: ch - 18, anchorGround: true, s: (ch / 340) * 1.05 });
              },
            });
            return {
              primaryGrip: { x: heroDrawX + 16 * heroS, y: effectiveHeroY - 46 * heroS },
              supportGrip: { x: heroDrawX + 8 * heroS, y: effectiveHeroY - 44 * heroS },
              handWorld: { x: heroDrawX + 14 * heroS, y: effectiveHeroY - 44 * heroS },
              lanternHandWorld: { x: heroDrawX - 10 * heroS, y: effectiveHeroY - 42 * heroS },
              hipWorld: { x: heroDrawX - 12 * heroS, y: effectiveHeroY - 38 * heroS },
              headWorld: { x: heroDrawX, y: effectiveHeroY - 78 * heroS },
              torsoWorld: { x: heroDrawX, y: effectiveHeroY - 52 * heroS },
              groundWorld: { x: heroDrawX, y: effectiveHeroY },
            };
          }
          return drawBeanPuppet(ctx, heroCompCfg);
        }
        if (useThreeWorld) {
          threeStageActors.push({
            screenX: heroDrawX,
            elevPx: Math.max(0, groundY - effectiveHeroY),
            z3d: 0.25,
            scaleMul: heroScaleMul,
            drawIntoCanvas: (c2d, cw, ch) => {
              renderCustomSceneLayer(c2d, heroOverrideChar, {
                x: cw * 0.5,
                y: ch - 18,
                groundY: ch - 18,
                width: cw,
                height: ch,
                camX: 0,
                t,
                scale: (ch / 220) * (isHeroCutout ? 0.66 : 0.96),
                state: { ...assetState, viewAngle: heroActorSpec?.viewAngle || heroActorSpec?.puppetConfig?.viewAngle || state.viewAngle || 'three_quarter' },
                palette,
                action: resolvedHeroAct,
                actionProgress: seqEval ? seqEval.actionProgress : shotProg,
                recoilPulse: recoilT,
                squashY: heroSquash.scaleY,
                leanRad: heroLeanRad,
                viewAngle: heroActorSpec?.viewAngle || heroActorSpec?.puppetConfig?.viewAngle || state.viewAngle || 'three_quarter',
                glowCtx: null,
              });
            },
          });
        } else {
          renderCustomSceneLayer(ctx, heroOverrideChar, {
            x: heroDrawX,
            y: effectiveHeroY,
            groundY: effectiveHeroY,
            width: W,
            height: H,
            camX,
            t,
            scale: heroS * 1.15,
            state: { ...assetState, viewAngle: heroActorSpec?.viewAngle || heroActorSpec?.puppetConfig?.viewAngle || state.viewAngle || 'three_quarter' },
            palette,
            action: resolvedHeroAct,
            actionProgress: seqEval ? seqEval.actionProgress : shotProg,
            recoilPulse: recoilT,
            squashY: heroSquash.scaleY,
            leanRad: heroLeanRad,
            viewAngle: heroActorSpec?.viewAngle || heroActorSpec?.puppetConfig?.viewAngle || state.viewAngle || 'three_quarter',
            glowCtx,
          });
        }
        return {
          primaryGrip: { x: heroDrawX + 16 * heroS, y: effectiveHeroY - 46 * heroS },
          supportGrip: { x: heroDrawX + 8 * heroS, y: effectiveHeroY - 44 * heroS },
          handWorld: { x: heroDrawX + 14 * heroS, y: effectiveHeroY - 44 * heroS },
          lanternHandWorld: { x: heroDrawX - 10 * heroS, y: effectiveHeroY - 42 * heroS },
          headWorld: { x: heroDrawX, y: effectiveHeroY - 78 * heroS },
          torsoWorld: { x: heroDrawX, y: effectiveHeroY - 52 * heroS },
          groundWorld: { x: heroDrawX, y: effectiveHeroY },
        };
      })()
    : (() => {
        const seqEval = heroActorSpec
          ? evaluateActorAction(heroActorSpec, null, shotProg, shotText, activeShot?.action || 'idle', state.mood)
          : null;
        const seqAct = seqEval ? seqEval.action : '';
        const flyElev =
          heroActorSpec && Array.isArray(heroActorSpec.path) && heroActorSpec.path.some((pt) => Number.isFinite(Number(pt?.yPct)))
            ? Math.max(0, groundY - evaluateActorPath(heroActorSpec, shotProg, W, H, groundY).y)
            : 0;
        const effectiveHeroY = heroGroundY - flyElev;
        actorPosMap.set('hero_1', { x: alignedHeroScreenX, y: effectiveHeroY, scale: heroScaleMul, facing: 'right' });
        if (isEdutainmentCutout && (!heroActorSpec?.assetId || heroActorSpec.assetId === '__hero__')) {
          const hp =
            (heroActorSpec?.puppetConfig && typeof heroActorSpec.puppetConfig === 'object' ? heroActorSpec.puppetConfig : null) ||
            (activeShot?.puppetConfig && typeof activeShot.puppetConfig === 'object' ? activeShot.puppetConfig : null);
          const inferredHeroRole =
            /\b(pirate|captain|buccaneer|galleon|corsair)\b/.test(storyContext)
              ? 'pirate'
              : /\b(sailor|quartermaster|deckhand|navy)\b/.test(storyContext)
              ? 'sailor'
              : /\b(manhole|city\s+engineer|engineer|safety\s+inspector)\b/.test(storyContext)
              ? 'engineer'
              : /\b(truck\s+driver|driver)\b/.test(storyContext)
              ? 'driver'
              : /\b(mayor|politician|judge|courtroom)\b/.test(storyContext)
              ? 'mayor'
              : /\b(cowboy|sheriff|gunslinger|western)\b/.test(storyContext)
              ? 'sheriff'
              : /\b(artisan|potter|clay|mesopotamia|wheel|ancient|bronze|blacksmith|caveman|gronk)\b/.test(storyContext)
              ? 'artisan'
              : /\b(scientist|inventor|physics|gravity|experiment|lab)\b/.test(storyContext)
              ? 'scientist'
              : /\b(king|emperor|pharaoh|queen|ruler)\b/.test(storyContext)
              ? 'king'
              : /\b(knight|warrior|sword|medieval|castle)\b/.test(storyContext)
              ? 'knight'
              : /\b(astronaut|space|cosmos|moon|orbit)\b/.test(storyContext)
              ? 'astronaut'
              : /\b(ranger|forest|park|hiker|trail)\b/.test(storyContext)
              ? 'ranger'
              : 'inventor';
          const heroRole = hp?.role || inferredHeroRole;
          const storyMentionsGun = /\b(gun|revolver|six-shooter|rifle|pistol|duel|shootout)\b/.test(storyContext);
          const defaultStoryProp =
            /\b(manhole|blueprint|diagonal|engineering)\b/.test(storyContext)
              ? 'blueprint_roll'
              : /\b(wheel|axle|potter)\b/.test(storyContext)
              ? 'wheel'
              : /\b(hammer|mallet|craft|forge)\b/.test(storyContext)
              ? 'mallet'
              : /\b(scroll|law|history|ancient)\b/.test(storyContext)
              ? 'scroll'
              : null;
          const activeWordInfo = findActiveWhisperWord(state.wordTimings, t);
          const shotLocalT = Math.max(0, t - Number(activeShot?.start ?? 0));
          const facialKfs = Array.isArray(activeShot?.facialKeyframes) ? activeShot.facialKeyframes : null;
          let activeFacial = null;
          let facialChangeStartT = 0;
          if (facialKfs && facialKfs.length > 0) {
            for (const kf of facialKfs) {
              const kt = Number(kf?.tLocal ?? 0);
              if (shotLocalT >= kt) {
                activeFacial = kf;
                facialChangeStartT = kt;
              }
            }
          }
          const heroHeadBounce = headSnapBounce(shotLocalT - facialChangeStartT, 7.5);
          const poseSnapHero = snapExpo(shotLocalT, 5 / 60);
          let wardrobeFromEquip = {};
          for (const eqAsset of customEquip) {
            wardrobeFromEquip = resolveEquipmentPuppetSlot(eqAsset, wardrobeFromEquip);
          }
          const hatSpring = hatSpringOffset(
            hasDiscreteShots ? shotLocalT : recoilT > 0.1 ? 0.08 : -1,
            1.0
          );
          const drawSnap = /\b(draw|aim|shoot|gun|revolver|fire)\b/.test(shotText)
            ? anticipationCurve(smoothstep(0.04, 0.42, shotProg), 0.18, 0.14)
            : 0;
          const heroPuppetCfg = {
            ...wardrobeFromEquip,
            x: alignedHeroScreenX,
            groundY: effectiveHeroY,
            anchorGround: true,
            s: heroS * 1.08,
            role: hp?.role || wardrobeFromEquip.role || heroRole,
            outfit: hp?.outfit || wardrobeFromEquip.outfit || '',
            hat: hp?.hat || wardrobeFromEquip.hat || '',
            hair: hp?.hair || wardrobeFromEquip.hair || '',
            hairColor: hp?.hairColor || wardrobeFromEquip.hairColor || '#292524',
            beard: hp?.beard || wardrobeFromEquip.beard || '',
            eyeColor: hp?.eyeColor || wardrobeFromEquip.eyeColor || '#1c1917',
            equipment: hp?.equipment || wardrobeFromEquip.equipment || null,
            action: seqAct || activeShot?.action || (isRunning ? 'run' : isWalking ? 'walk' : 'idle'),
            catalog: assetCatalog || getAssetCatalog(),
            customHeadAssetId: hp?.customHeadAssetId || wardrobeFromEquip.customHeadAssetId || '',
            customTorsoAssetId: hp?.customTorsoAssetId || wardrobeFromEquip.customTorsoAssetId || '',
            customHipAssetId: hp?.customHipAssetId || wardrobeFromEquip.customHipAssetId || '',
            customHandAssetId: hp?.customHandAssetId || wardrobeFromEquip.customHandAssetId || '',
            viewAngle: hp?.viewAngle || wardrobeFromEquip.viewAngle || heroActorSpec?.viewAngle || 'front',
            headBounce: hp?.headBounce ?? heroHeadBounce,
            t: t * tMult,
            facing: heroActorSpec?.facing === 'left' ? -1 : 1,
            eyeStyle:
              hp?.eyeStyle ||
              activeFacial?.eyeStyle ||
              (/\b(smug|squint)\b/.test(shotText) ? 'squint' : /\b(aim|shoot)\b/.test(shotText) ? 'aim' : /\b(shock|gasp)\b/.test(shotText) ? 'shock' : /\b(happy|smile)\b/.test(shotText) ? 'happy' : 'normal'),
            browStyle:
              hp?.browStyle ||
              activeFacial?.browStyle ||
              (/\b(smug)\b/.test(shotText) ? 'smug' : /\b(shock|gasp)\b/.test(shotText) ? 'raised' : /\b(duel|shoot|serious|angry)\b/.test(shotText) ? 'furrowed' : 'neutral'),
            mouthStyle:
              hp?.mouthStyle ||
              activeFacial?.mouthStyle ||
              (/\b(smug|smirk)\b/.test(shotText) ? 'smirk' : /\b(laugh)\b/.test(shotText) ? 'laugh' : /\b(shock|gasp)\b/.test(shotText) ? 'open_o' : activeSpeaker === 'hero' || activeWordInfo ? 'talk' : 'flat'),
            lookX: hp?.lookX ?? activeFacial?.lookX ?? Math.sin(t * 1.8) * 3,
            lookY: hp?.lookY ?? 0,
            rUpperAng:
              hp?.rUpperAng !== undefined
                ? lerp(-0.5, hp.rUpperAng, poseSnapHero)
                : (drawSnap ? -1.1 - drawSnap * 0.45 : undefined),
            rForeAng: hp?.rForeAng ?? (drawSnap ? -0.45 + drawSnap * 0.35 : undefined),
            gun: Boolean(hp?.gun ?? (effectiveShotgun || storyMentionsGun)),
            gunAngle: hp?.gunAngle ?? (aimT > 0.3 ? -0.02 + (drawSnap - 1) * 0.14 : -1.45),
            gunFlipX: Boolean(hp?.gunFlipX),
            gunCock: hp?.gunCock ?? (/\b(cock|smug|aim)\b/.test(shotText) ? 1 : 0),
            muzzleFlash: hp?.muzzleFlash ?? (recoilT > 0.35 ? recoilT : 0),
            gunRecoil: hp?.gunRecoil ?? recoilT,
            hatLift: (hp?.hatLift ?? 0) + hatSpring.dy,
            hatTilt: hatSpring.tiltRad,
            squashX: heroSquash.scaleX,
            squashY: heroSquash.scaleY,
            jawOpen: activeWordInfo ? activeWordInfo.jawOpen : null,
            sweat: Boolean(hp?.sweat || /\b(sweat|nervous)\b/.test(shotText)),
            hopY: hp?.hopY ?? 0,
            walkT: hp?.walkT ?? (isWalking || isRunning || seqAct === 'walk' || seqAct === 'run' ? t : -1),
            seated: Boolean(hp?.seated || (isRiding && mountBlend > 0.5)),
            rHandProp: hp?.rHandProp || (!hp?.gun && !storyMentionsGun ? defaultStoryProp : null),
            lHandProp: hp?.lHandProp || null,
            customBodyColor: state.heroColor || null,
            characterMode: styleBible.characterMode || 'bean_puppet',
            isTalking: isWordSpeakingAtTime(state.wordTimings, t, activeSpeaker === 'hero' || state.captionEnabled),
          };
          if (useThreeWorld) {
            threeStageActors.push({
              screenX: alignedHeroScreenX,
              elevPx: Math.max(0, groundY - effectiveHeroY),
              z3d: 0.25,
              scaleMul: heroScaleMul,
              drawIntoCanvas: (c2d, cw, ch) => {
                drawBeanPuppet(c2d, { ...heroPuppetCfg, x: cw * 0.5, groundY: ch - 18, anchorGround: true, s: (ch / 340) * 1.05 });
              },
            });
            return {
              primaryGrip: { x: alignedHeroScreenX + 16 * heroS, y: effectiveHeroY - 46 * heroS },
              supportGrip: { x: alignedHeroScreenX + 8 * heroS, y: effectiveHeroY - 44 * heroS },
              handWorld: { x: alignedHeroScreenX + 14 * heroS, y: effectiveHeroY - 44 * heroS },
              lanternHandWorld: { x: alignedHeroScreenX - 10 * heroS, y: effectiveHeroY - 42 * heroS },
              headWorld: { x: alignedHeroScreenX, y: effectiveHeroY - 78 * heroS },
              torsoWorld: { x: alignedHeroScreenX, y: effectiveHeroY - 52 * heroS },
              groundWorld: { x: alignedHeroScreenX, y: effectiveHeroY },
            };
          }
          return drawBeanPuppet(ctx, heroPuppetCfg);
        }
        return drawHelperStickMan(ctx, {
          t: t * tMult,
          helperScreenX: alignedHeroScreenX,
          groundY: effectiveHeroY,
          scale: heroS,
          isRiding,
          mountBlend,
          isWalking: isWalking || seqAct === 'walk',
          isRunning: isRunning || seqAct === 'run' || seqAct === 'fly',
          crouchT,
          braceBack,
          rescueBlend,
          celebrateT: Math.max(celebrateT, seqAct === 'celebrate' ? 0.9 : 0),
          horseAnchors,
          fallenGraspHandWorld: fallenAnchors.graspHandWorld,
          hasBackpack,
          hasTwoHandTool:
            (effectiveShotgun || useLongbow || (template === 'standoff' && !isArenaCombat)) &&
            !isRiding &&
            (!hasDiscreteShots ||
              shotCam === 'action_tracking' ||
              shotCam === 'impact_closeup' ||
              (shotCam === 'hero_closeup' && (useLongbow || effectiveShotgun))),
          aimT,
          recoilT,
          facing: 1,
          guardT: Math.max(guardT, seqAct === 'guard' ? 0.9 : 0),
          gestureKind: seqAct === 'heat_vision' ? 'point' : shotGestureKind,
          gestureT: seqAct === 'heat_vision' ? 0.9 : shotGestureT,
          combatPunch: Math.max(heroCombatPunch, seqAct === 'punch' ? 0.9 : 0),
          combatKick: Math.max(heroCombatKick, seqAct === 'kick' ? 0.9 : 0),
          hooded: !hasHat,
          skinId: state.skinId,
          customColor:
            state.heroColor ||
            (activeVisualStyle === 'a1_bw_white' || activeVisualStyle === 'b9_whiteboard'
              ? '#0f172a'
              : activeVisualStyle === 'a1_bw_black' || activeVisualStyle === 'b5_explainer'
              ? '#ffffff'
              : activeVisualStyle === 'a2_minimal_tech'
              ? '#0f172a'
              : activeVisualStyle === 'a2_colorful_story'
              ? '#facc15'
              : ''),
          palette,
          emotion: activeEmotion,
          silhouetteMode: effectiveSilhouetteMode || activeVisualStyle === 'a1_bw_white' || activeVisualStyle === 'b9_whiteboard',
          minimalChiaroscuro: activeVisualStyle === 'a1_bw_black' || activeVisualStyle === 'b5_explainer',
          accentColor: styleMeta.accent || effectiveAccentColor,
          rimLightEnabled: effectiveRimLightEnabled,
          rimLightColor: effectiveRimLightColor,
          lightSource: activeLightSource,
          isTalking: activeSpeaker === 'hero',
          jumpT: shotJumpT,
        });
      })();

  if (hasScarf) {
    drawExplorerScarf(ctx, helperAnchors.torsoWorld, scale, t, palette);
  }
  if (hasHat) {
    drawRangerHat(ctx, helperAnchors.headWorld, scale);
  }
  const primaryHandOccupied = heroVisible && !hideHeroOnBuiltInRiderMount && (effectiveShotgun || useLongbow) && !isRiding && rescueBlend < 0.25;
  const isVictoryHold = hasDiscreteShots && shotCam === 'victory_wide';
  const customBowEquip = customEquip.find((a) => /\b(crossbow|bow|longbow)\b/i.test(`${a.name || ''} ${(a.tags || []).join(' ')}`));
  if (heroVisible && !hideHeroOnBuiltInRiderMount && !isEdutainmentCutout && effectiveShotgun && !useLongbow && !isRiding && rescueBlend < 0.25 && !isVictoryHold) {
    helperAnchors.muzzlePoint = drawShotgun(
      ctx,
      helperAnchors.primaryGrip,
      helperAnchors.supportGrip,
      scale,
      recoilT
    );
  } else if (heroVisible && !hideHeroOnBuiltInRiderMount && (!isEdutainmentCutout || customBowEquip) && useLongbow && !isRiding && rescueBlend < 0.25 && !isVictoryHold) {
    const bowTip = customBowEquip
      ? { x: helperAnchors.supportGrip.x + 12 * scale, y: helperAnchors.supportGrip.y - 2 * scale }
      : drawLongbow(
          ctx,
          helperAnchors.supportGrip,
          helperAnchors.primaryGrip,
          scale,
          bowDrawT,
          1,
          arrowFlyT === 0
        );
    helperAnchors.muzzlePoint = bowTip;
    if (arrowFlyT > 0) {
      drawArrowProjectile(
        ctx,
        bowTip,
        { x: targetScreenX, y: fallenAnchors.graspHandWorld.y - 6 * scale },
        arrowFlyT,
        scale
      );
    }
  }
  const hasActiveGripWeapon = customEquip.some(
    (asset) =>
      asset.anchor === 'primaryGrip' ||
      asset.anchor === 'supportGrip' ||
      asset.anchor === 'handWorld' ||
      asset.gripType === 'two_hand_rifle' ||
      asset.gripType === 'single_hand'
  );
  if (hasLantern && !primaryHandOccupied && !hasActiveGripWeapon) {
    drawLantern(ctx, helperAnchors.lanternHandWorld, Math.sin(u * 5) * 0.14, scale, palette);
  }

  const fullAnchors = {
    ...helperAnchors,
    ...(horseAnchors || {}),
  };
  const renderedNames = new Set(
    [
      heroOverrideChar?.name,
      ...Array.from(renderedCustomActorIds)
        .map((id) => catalog.find((a) => a.id === id)?.name)
        .filter(Boolean),
    ]
      .filter(Boolean)
      .map((n) => String(n).trim().toLowerCase())
  );
  const unrenderedChars = hasExplicitShotCast ? [] : customChars.filter((c) => {
    if (renderedCustomActorIds.has(c.id)) return false;
    const normName = String(c.name || '').trim().toLowerCase();
    if (normName && renderedNames.has(normName)) return false;
    if (normName) renderedNames.add(normName);
    return true;
  });
  if (!isBlueprintCutawayShot) unrenderedChars.forEach((charAsset, idx) => {
    const defaultCharAct = hasDiscreteShots ? shotAction : isWalking ? 'walk' : 'idle';
    const resolvedCharAct =
      state.customAssetActions?.[charAsset.id] ||
      resolveCustomAssetAction(charAsset, shotText, activeShot?.action || '', defaultCharAct, state.mood);
    const charX = clampNumber(helperScreenX + (46 + idx * 42) * scale, W * 0.14, W * 0.86, W * 0.5);
    renderCustomSceneLayer(ctx, charAsset, {
      x: charX,
      y: groundY - animalJumpArcY * 0.5,
      groundY: groundY - animalJumpArcY * 0.5,
      width: W,
      height: H,
      camX,
      t,
      scale: compScale * 1.15,
      state: assetState,
      palette,
      action: resolvedCharAct,
      recoilPulse: recoilT,
      glowCtx,
    });
  });
  const heroHasBuiltinWeapon = Boolean(
    heroOverrideChar &&
      /\b(sword|blade|shield|axe|spear|bow|staff|gun|knight|warrior)\b/i.test(
        `${heroOverrideChar.name || ''} ${(heroOverrideChar.tags || []).join(' ')} ${heroOverrideChar.drawCode || ''}`
      )
  );
  let groundPropIdx = 0;
  if (!isBlueprintCutawayShot) for (const asset of customEquip) {
    const isGripWeapon =
      asset.anchor === 'primaryGrip' ||
      asset.anchor === 'supportGrip' ||
      asset.gripType === 'two_hand_rifle';
    if ((primaryHandOccupied || heroHasBuiltinWeapon) && isGripWeapon && !customBowEquip) continue;
    const defaultEqAct = hasDiscreteShots ? shotAction : isWalking ? 'walk' : aimT > 0.4 ? 'aim' : 'idle';
    const resolvedEqAct =
      state.customAssetActions?.[asset.id] ||
      resolveCustomAssetAction(asset, shotText, activeShot?.action || '', defaultEqAct, state.mood);
    let itemAnchors = fullAnchors;
    if (asset.anchor === 'groundWorld' || !heroVisible) {
      const groundSlots = [0.22, 0.78, 0.34, 0.66, 0.16, 0.84];
      let propX = W * groundSlots[groundPropIdx % groundSlots.length];
      if (Math.abs(propX - targetScreenX) < 72 * scale) {
        propX = propX < W * 0.5 ? Math.max(W * 0.14, targetScreenX - 88 * scale) : Math.min(W * 0.86, targetScreenX + 88 * scale);
      }
      propX = clampNumber(propX, W * 0.12, W * 0.88, W * 0.5);
      itemAnchors = {
        ...fullAnchors,
        groundWorld: { x: propX, y: groundY },
        primaryGrip: { x: propX, y: groundY },
        supportGrip: { x: propX, y: groundY },
        handWorld: { x: propX, y: groundY },
        headWorld: { x: propX, y: groundY - 40 * scale },
        torsoWorld: { x: propX, y: groundY - 20 * scale },
      };
      groundPropIdx++;
    }
    renderCustomAssetAtAnchor(ctx, asset, itemAnchors, {
      t,
      scale,
      state: assetState,
      palette,
      recoilPulse: recoilT,
      action: resolvedEqAct,
      width: W,
      height: H,
      groundY,
      camX,
      glowCtx,
    });
  }
  if (shotWorkBurst > 0.45 && helperAnchors?.primaryGrip) {
    drawHitSplatter(ctx, helperAnchors.primaryGrip.x, helperAnchors.primaryGrip.y, 1, scale * 0.65, shotWorkBurst, t, false);
  }

  // Combat clash / ranged impact / landing shockwave, branching cracks, slash arcs & splatter FX
  const isRescuePeacefulBeat =
    (template === 'rescue' && !/\b(dragon|beast|monster|fight|sword|slash|punch|kick|shoot|blast)\b/.test(shotText)) ||
    /\b(pull\s*up|steady\s*grip|rescue|help\s*up|stand\s*together)\b/.test(shotText);
  const hasRangedImpactBurst = arrowFlyT >= 0.82 || (shotAttackBurst > 0.45 && (customOpponentChars.length > 0 || isBeastStory));
  const hasWallOrGroundCrash = !isRescuePeacefulBeat && /\b(crack|smash|slam|shatter|wall|break|crash)\b/.test(shotText) && shotProg > 0.25;
  if (
    !isRescuePeacefulBeat &&
    ((isArenaCombat && u >= 2.8 && u <= 9.6) ||
      (isMeleeClashScene && shotProg >= 0.12 && shotProg <= 0.88) ||
      hasRangedImpactBurst ||
      hasWallOrGroundCrash)
  ) {
    const clashPulse = Math.max(0, Math.sin(t * 7.2));
    const burst = hasRangedImpactBurst
      ? Math.max(shotAttackBurst, arrowFlyT >= 0.82 ? 0.88 : 0.65)
      : isMeleeClashScene || hasWallOrGroundCrash
      ? Math.max(shotAttackBurst, clashPulse * 0.65, hasWallOrGroundCrash ? 0.72 : 0)
      : u >= 7.8
      ? smoothstep(7.8, 8.2, u) * (1 - smoothstep(8.7, 9.6, u))
      : clashPulse * 0.45;
    if (burst > 0.08) {
      const clashX = hasRangedImpactBurst ? targetScreenX - 10 * scale : lerp(helperScreenX, targetScreenX, 0.5);
      const clashY = hasRangedImpactBurst ? fallenAnchors.graspHandWorld.y - 6 * scale : groundY - 44 * scale;
      const isBloodHit =
        /\b(blood|bleed|wound|cut|bite|claw|scratch|hit|strike|punch|kick|stab|slash|injur)\b/.test(shotText) ||
        state.mood === 'horror';
      drawSlashArc(ctx, helperScreenX + 14 * scale, clashY, 1, scale, (t * 2.4) % 1, '#fde047', glowCtx);
      drawHitSplatter(ctx, clashX, clashY, 1, scale, burst, t, isBloodHit);
      if (burst > 0.35) {
        drawImpactBurstFX(ctx, glowCtx, clashX, clashY, groundY, scale, burst, t, '#fde047');
      }
      if (burst > 0.42 || hasWallOrGroundCrash) {
        const crackIsWall = /\b(wall|pillar|door|building|gate)\b/.test(shotText);
        drawImpactCracks(
          ctx,
          clashX,
          crackIsWall ? clashY : groundY,
          scale,
          Math.min(1, burst),
          Math.floor(activeShot?.scene || 1) * 7 + 3,
          { isWall: crackIsWall }
        );
      }
    }
  }

  // Beat alert symbol — only for legacy 12s single-template stories, never for multi-scene discrete shots
  const alertWindow = !hasDiscreteShots && (template === 'standoff' ? u >= 3.4 && u <= 4.8 : u >= 3.8 && u <= 5.2);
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

  // Pass 3: Foreground & Overlays (leading 2.5D parallax)
  ctx.save();
  ctx.translate(panOffsetX * 0.35, panOffsetY * 0.25);
  if (!usesCustomBgLayer && !isBlueprintCutawayShot && !isEdutainmentCutout) {
    drawEnvironmentForeground(ctx, metrics, t, bgCamX, palette, state.mood, resolvedShotTheme);
  }
  const rawParticleMode =
    activeShot?.ambientParticleMode && activeShot.ambientParticleMode !== 'preset'
      ? activeShot.ambientParticleMode
      : state.ambientParticleMode && state.ambientParticleMode !== 'preset'
      ? state.ambientParticleMode
      : palette.particleMode;
  const isDryOrDesertTheme =
    resolvedShotTheme === 'western' ||
    resolvedShotTheme === 'arena' ||
    resolvedShotTheme === 'market' ||
    resolvedShotTheme === 'workshop' ||
    state.sceneTheme === 'western' ||
    /\b(cowboy|western|desert|saloon|outlaw|gunslinger|frontier|mesa|canyon)\b/.test(storyContext);
  const scriptMentionsRain = /\b(rain|storm|downpour|thunder|monsoon)\b/.test(storyContext);
  const isWesternOrDesert =
    resolvedShotTheme === 'western' ||
    state.sceneTheme === 'western' ||
    /\b(cowboy|western|desert|saloon|outlaw|gunslinger|frontier|mesa|canyon)\b/.test(storyContext);
  const effectiveParticleMode = enforceBiomeWeather(
    isWesternOrDesert ? 'western' : resolvedShotTheme,
    rawParticleMode,
    storyContext
  );
  const effectiveHybridFx =
    isDryOrDesertTheme && !scriptMentionsRain && hybridFx?.rainStreaks
      ? { ...hybridFx, rainStreaks: false }
      : hybridFx;
  if (!isBlueprintCutawayShot) {
    drawMotivatedLightSource(ctx, W, H, t, activeLightSource);
    if (glowCtx && activeLightSource.enabled) {
      drawMotivatedLightSource(glowCtx, W, H, t, activeLightSource);
    }
    drawAmbientParticles(
      ctx,
      W,
      H,
      scale,
      t + 3.8,
      effectiveParticleMode,
      state.ambientParticleDensity ?? 1.0,
      activeLightSource
    );
    drawHybridEnvironmentalFx(ctx, glowCtx, metrics, t + 2.4, effectiveHybridFx, activeLightSource);
    drawHybridImageLayersPass(ctx, imageLayers, 'foreground', metrics, t, panOffsetX, panOffsetY, bgCamX, shotZoom - 1);
    for (const ovAsset of customOverlays) {
      if (isDryOrDesertTheme && !scriptMentionsRain && /\brain\b/i.test(`${ovAsset.id} ${ovAsset.name || ''}`)) {
        continue;
      }
      const resolvedOvAct =
        state.customAssetActions?.[ovAsset.id] ||
        resolveCustomAssetAction(ovAsset, shotText, activeShot?.action || '', 'medium', state.mood);
      renderCustomSceneLayer(ctx, ovAsset, {
        width: W,
        height: H,
        groundY,
        camX,
        t,
        scale,
        state: assetState,
        palette,
        action: resolvedOvAct,
        glowCtx,
      });
    }
  }
  ctx.restore();
  if (glowCtx) {
    glowCtx.restore();
  }
  ctx.restore();

  // Synchronous Lit 3D WebGL Compositing ("2D Cartoon in Lit 3D World") + seamless 2D fallback
  const whipCutAge = hasDiscreteShots && shotIndex > 0 ? Math.max(0, t - Number(activeShot?.start ?? 0)) : 99;
  const whipStep = whipPanStepAtTime(whipCutAge, shotIndex % 2 === 0 ? 1 : -1, W / 1080);
  const whipOffsetNorm = whipStep.offsetPx / Math.max(1, W);
  const isTensionHoldShot = Boolean(activeShot?.holdStill || activeShot?.tensionHold);
  const orbitDriftX = isTensionHoldShot ? 0 : Math.sin(t * 0.42) * 0.16;
  const orbitDriftY = isTensionHoldShot ? 0 : Math.cos(t * 0.34) * 0.08;

  let rendered3dCanvas = false;
  let renderedModelCount = 0;
  let threeDiagSummary = null;
  if (useThreeWorld) {
    let glCanvas = null;
    try {
      const glbProps = (enabledCustomAssets || [])
        .filter((a) => a && (a.format === 'glb' || a.modelUrl || a.glbDataUrl))
        .map((a, idx) => ({
          modelUrl: a.modelUrl,
          glbDataUrl: a.glbDataUrl,
          x3d: idx === 0 ? -1.4 : 1.4,
          y3d: 0,
          z3d: -0.9 - idx * 0.45,
          scaleMul: Number(a.transform?.scale) || 1.0,
          rotY: ((Number(a.transform?.rotationDeg) || 0) * Math.PI) / 180,
        }));
      glCanvas = renderThreeStageFrame({
        width: W,
        height: H,
        t,
        sceneTheme: resolvedShotTheme,
        mood: state.mood,
        styleSkillId: styleBible.id,
        glbProps,
        cameraParams: {
          shotZoom,
          pivotX,
          pivotY,
          shakeX,
          shakeY,
          camTiltRad,
          shotCam,
          shotIndex,
          dof: activeShot?.dof,
          whipPanOffset: whipOffsetNorm,
          orbitDriftX,
          orbitDriftY,
          setSpec:
            activeShot?.setSpec ||
            state.setSpec ||
            (activeShot?.setPreset || state.setPreset
              ? getSetPresetById(activeShot?.setPreset || state.setPreset, activeShot?.props || null)
              : null),
        },
        actors: threeStageActors,
      });
      if (!glCanvas && !diagReason) {
        diagReason = 'renderThreeStageFrame returned null';
      }
    } catch (err) {
      glCanvas = null;
      diagReason = `exception: ${err instanceof Error ? err.message : String(err || 'three error')}`;
    }
    if (glCanvas) {
      rendered3dCanvas = true;
      renderedModelCount = Number(glCanvas.__modelCount || 0);
      threeDiagSummary = glCanvas.__threeDiag || null;
      ctx.drawImage(glCanvas, 0, 0, W, H);
    } else {
      ctx.save();
      ctx.translate(shakeX + breathX + whipStep.offsetPx, shakeY + breathY);
      if (Math.abs(effShotZoom - 1.0) > 0.005 || Math.abs(camTiltRad) > 0.001) {
        ctx.translate(pivotX, pivotY);
        if (Math.abs(camTiltRad) > 0.001) ctx.rotate(camTiltRad);
        ctx.scale(effShotZoom, effShotZoom);
        ctx.translate(-pivotX, -pivotY);
      }
      drawCutoutPerspectiveBackdrop(ctx, metrics, t, bgCamX, state.mood, resolvedShotTheme, {
        showChurch: shotCam !== 'impact_closeup',
        scrollSpeed: /\b(gallop|ride|charge|chase)\b/.test(shotText) ? 260 : 0,
      });
      // Pass 3 & 4 (2D Fallback): Atmospheric horizon haze + Depth-of-field background separation veil
      const hazeG = ctx.createLinearGradient(0, groundY - 220 * scale, 0, groundY + 60 * scale);
      hazeG.addColorStop(0, 'rgba(254, 243, 199, 0)');
      hazeG.addColorStop(0.65, 'rgba(254, 243, 199, 0.14)');
      hazeG.addColorStop(1, 'rgba(15, 23, 42, 0.08)');
      ctx.fillStyle = hazeG;
      ctx.fillRect(-W * 0.2, groundY - 220 * scale, W * 1.4, 280 * scale);
      for (const act of threeStageActors) {
        const sRatio = scale * 0.53;
        ctx.save();
        ctx.translate(act.screenX - 256 * sRatio, groundY - (act.elevPx || 0) - 622 * sRatio);
        ctx.scale(sRatio, sRatio);
        act.drawIntoCanvas(ctx, 512, 640);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  if (state && typeof state === 'object') {
    const activePreset = activeShot?.setPreset || state.setPreset || '';
    const threeReason = rendered3dCanvas
      ? renderedModelCount === 0
        ? (!activePreset && !activeShot?.setSpec && !state.setSpec ? 'preset missing' : 'kit not loaded')
        : ''
      : diagReason || '2D fallback';
    state.__renderDiag = rendered3dCanvas
      ? { mode: '3D', reason: threeReason, preset: activePreset, modelCount: renderedModelCount }
      : { mode: '2D', reason: threeReason, preset: activePreset, modelCount: 0 };
    state.__threeDiag = {
      shotActors: Array.isArray(activeShot?.actors) ? activeShot.actors.length : 0,
      resolvedShotTheme,
      three: threeDiagSummary,
    };
  }

  // Pass 3 & 4 (Screen-Space Composite): Atmospheric Horizon Haze & Depth-of-Field Background Separation
  if (!isBlueprintCutawayShot && !isLightBoardStyle) {
    ctx.save();
    const horizonHaze = ctx.createLinearGradient(0, H * 0.25, 0, groundY + 40 * scale);
    horizonHaze.addColorStop(0, 'rgba(148, 163, 184, 0.06)');
    horizonHaze.addColorStop(0.55, 'rgba(254, 243, 199, 0.11)');
    horizonHaze.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = horizonHaze;
    ctx.fillRect(0, H * 0.25, W, groundY + 40 * scale - H * 0.25);
    ctx.restore();
  }

  // Pass 5 & 6: Warm Bloom & Screen-Blend Glow Pass
  if (glowCanvas && glowCtx && state.bloomEnabled !== false) {
    const bloomAlpha = clampNumber(state.bloomIntensity, 0, 1.5, 0.65) * 0.68;
    if (bloomAlpha > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.min(0.9, bloomAlpha);
      if ('filter' in ctx) {
        ctx.filter = 'blur(10px)';
      }
      ctx.drawImage(glowCanvas, 0, 0, W, H);
      ctx.restore();
    }
  }

  // Pass 7: Scene Interactions, FX & In-World Projected Annotations (Thought Bubbles, Dimensions, Stress Arrows, Badges)
  if (hasDiscreteShots && activeShot) {
    renderSceneInteractionsAndFx(ctx, glowCtx, metrics, activeShot, shotProg, t, actorPosMap);
    drawInWorldAnnotations(ctx, metrics, activeShot, t, localShotTime);
  }

  // Pass 8: Floating Dust / Steam Particles over world depth
  if (!isBlueprintCutawayShot && !isLightBoardStyle) {
    ctx.save();
    const isStreetSteam = resolvedShotTheme === 'city_street';
    for (let pi = 0; pi < 18; pi++) {
      const seed = (pi * 37.3 + 11.1) % 1;
      const px = ((seed * W + t * (14 + (pi % 4) * 5)) % (W + 40)) - 20;
      const py = isStreetSteam
        ? groundY - ((t * 32 + pi * 42) % (H * 0.45))
        : H * 0.18 + ((pi * 83 + Math.sin(t * 0.8 + pi) * 18) % (H * 0.56));
      const pr = isStreetSteam ? (5 + (pi % 4) * 3) * scale * 0.45 : (1.5 + (pi % 3) * 0.8) * scale * 0.5;
      ctx.fillStyle = isStreetSteam ? 'rgba(226, 232, 240, 0.14)' : 'rgba(254, 243, 199, 0.28)';
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Kinetic Edge Speed Lines strictly on heavy combat impacts (outer edge vignette only)
  if (heroCombatPunch > 0.8 || shotAttackBurst > 0.72) {
    const speedIntensity = Math.max(heroCombatPunch, shotAttackBurst) * 0.22;
    drawKineticSpeedLines(ctx, W, H, t, speedIntensity, palette.accent || '#f5ce4e');
  }

  // Remotion-Style Diagonal Scene-Cut Light Sweep between discrete scenes
  renderSceneTransition(ctx, W, H, activeShot, t);
  if (hasDiscreteShots && shotIndex > 0 && activeShot) {
    const cutAge = Math.max(0, t - (activeShot.start ?? 0));
    if (cutAge < 0.28) {
      const sweepX = interpolate(cutAge, [0, 0.28], [-W * 0.25, W * 1.25]);
      const sweepAlpha = interpolate(cutAge, [0, 0.08, 0.28], [0.24, 0.28, 0]);
      if (sweepAlpha > 0.005) {
        ctx.save();
        const barW = W * 0.24;
        const sweepGrad = ctx.createLinearGradient(sweepX - barW, 0, sweepX + barW, H * 0.35);
        sweepGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        sweepGrad.addColorStop(0.5, `rgba(245, 206, 78, ${sweepAlpha.toFixed(3)})`);
        sweepGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = sweepGrad;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }
  }

  // Direct Two-Character Comic Speech Bubble over active speaker
  if (state.speechBubblesEnabled !== false && activeDialogueBubble && activeSpeaker !== 'narrator') {
    const cutAge = activeShot ? Math.max(0, t - (activeShot.start ?? 0)) : t;
    const popS = cutAge < 0.02 ? 1 : springOvershoot(Math.min(1, cutAge / 0.28), 0.12);
    const speakerWorldX =
      activeSpeaker === 'opponent'
        ? targetScreenX
        : activeSpeaker === 'companion'
        ? helperScreenX - 36 * scale
        : helperAnchors?.headWorld?.x ?? helperScreenX;
    const speakerWorldY =
      activeSpeaker === 'opponent'
        ? (fallenAnchors?.graspHandWorld?.y ?? groundY - 40 * scale) - 42 * scale
        : (helperAnchors?.headWorld?.y ?? groundY - 64 * scale) - 36 * scale;
    const bubbleScreenX = clampNumber(
      (speakerWorldX - pivotX) * shotZoom + pivotX + shakeX + breathX,
      W * 0.22,
      W * 0.78,
      W * 0.5
    );
    const bubbleScreenY = clampNumber(
      (speakerWorldY - pivotY) * shotZoom + pivotY + shakeY + breathY,
      44 * scale,
      H * 0.52,
      H * 0.24
    );
    ctx.save();
    ctx.translate(bubbleScreenX, bubbleScreenY);
    ctx.scale(popS, popS);
    drawComicSpeechBubble(ctx, 0, 0, activeDialogueBubble, scale, W * (isPortrait ? 0.66 : 0.44), 'down');
    ctx.restore();
  }

  // Pass 9: Subtle Warm/Cool Color Grade + Vignette
  if (!isBlueprintCutawayShot && !isLightBoardStyle) {
    ctx.save();
    const gradeGrad = ctx.createLinearGradient(0, 0, 0, H);
    gradeGrad.addColorStop(0, 'rgba(14, 165, 233, 0.04)');
    gradeGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
    gradeGrad.addColorStop(1, 'rgba(245, 158, 11, 0.05)');
    ctx.fillStyle = gradeGrad;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  drawDynamicVignette(ctx, W, H, effectiveVignetteStrength);
  drawLetterboxBars(ctx, W, H, effectiveLetterboxEnabled, state.letterboxAmount ?? 0.09, isPortrait);

  // 1-frame white/amber additive impact flash on hits/gunshots/explosions
  if (!isBlueprintCutawayShot && impactFlashAlpha > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const flashGrad = ctx.createRadialGradient(W * 0.5, H * 0.52, 0, W * 0.5, H * 0.52, Math.max(W, H) * 0.72);
    flashGrad.addColorStop(0, `rgba(255, 252, 235, ${(impactFlashAlpha * 0.68).toFixed(3)})`);
    flashGrad.addColorStop(0.55, `rgba(251, 191, 36, ${(impactFlashAlpha * 0.34).toFixed(3)})`);
    flashGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = flashGrad;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // Subtle 5-frame decelerating whip-pan motion blur streaks on discrete scene cuts
  if (hasDiscreteShots && shotIndex > 0 && whipStep.blurAlpha > 0.01) {
    const pCut = whipStep.blurAlpha;
    ctx.save();
    ctx.fillStyle = `rgba(15, 23, 42, ${(pCut * 0.16).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = `rgba(255, 248, 225, ${(pCut * 0.28).toFixed(3)})`;
    for (let si = 0; si < 7; si++) {
      const sy = (H * (0.12 + si * 0.13)) % H;
      const sh = (10 + (si % 3) * 8) * scale;
      ctx.fillRect(0, sy, W, sh);
    }
    ctx.restore();
  }

  if (activeVisualStyle === 'b5_explainer') {
    drawExplainerCornerAvatar(ctx, W, H, isPortrait, scale, t, Boolean(state.ttsText), palette);
  }

  // Intentional cinematic ending fade-out veil during final 0.8s (while keeping captions crisp)
  if (!isLightBoardStyle && hasDiscreteShots && duration >= 10 && t >= duration - 0.85) {
    const endFade = smoothstep(duration - 0.85, duration, t) * 0.72;
    if (endFade > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(4, 6, 12, ${endFade.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  // Opening Hook Title Card: sharp at Frame 0 with Remotion spring-pop & golden accent bar wipe
  if (state.titleOverlayEnabled && state.storyTitle && t <= Math.min(2.8, duration * 0.30)) {
    const titleOut = 1 - smoothstep(Math.min(2.0, duration * 0.22), Math.min(2.8, duration * 0.30), t);
    const titleSpring = t < 0.01 ? 1 : 0.94 + spring(t, { stiffness: 280, damping: 18 }) * 0.06;
    const titleSlideY = (1 - titleOut) * -10 * scale;
    if (titleOut > 0.02) {
      ctx.save();
      ctx.globalAlpha = titleOut;
      const tFont = Math.round((isPortrait ? 20 : 22) * scale * titleSpring);
      ctx.font = `800 ${tFont}px Inter, system-ui, sans-serif`;
      const maxTitleW = W * 0.84;
      const tLines = wrapCaptionLines(ctx, state.storyTitle.toUpperCase(), maxTitleW - 28 * scale).slice(0, 2);
      const tLineH = tFont * 1.24;
      const tBlockH = tLines.length * tLineH;
      let maxLineW = 0;
      for (const ln of tLines) {
        const lw = typeof ctx.measureText === 'function' ? ctx.measureText(ln).width : ln.length * tFont * 0.56;
        if (lw > maxLineW) maxLineW = lw;
      }
      const cardW = Math.min(maxTitleW, maxLineW + 34 * scale);
      const cardH = tBlockH + 18 * scale;
      const cardY = H * (isPortrait ? 0.16 : 0.18) + titleSlideY;
      ctx.fillStyle = 'rgba(7, 10, 18, 0.80)';
      ctx.strokeStyle = 'rgba(245, 206, 78, 0.78)';
      ctx.lineWidth = Math.max(1.5, 2 * scale);
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(W / 2 - cardW / 2, cardY - cardH / 2, cardW, cardH, 12 * scale);
      } else {
        ctx.rect(W / 2 - cardW / 2, cardY - cardH / 2, cardW, cardH);
      }
      ctx.fill();
      ctx.stroke();

      // Animated top accent bar wipe
      const barSpan = interpolate(t, [0, 0.36], [cardW * 0.35, cardW - 24 * scale]);
      ctx.fillStyle = '#F5CE4E';
      ctx.fillRect(W / 2 - barSpan / 2, cardY - cardH / 2 + 2.5 * scale, barSpan, 2.2 * scale);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(2.5, 4 * scale);
      ctx.strokeStyle = 'rgba(4, 6, 12, 0.92)';
      ctx.fillStyle = '#F5CE4E';
      for (let i = 0; i < tLines.length; i++) {
        const ly = cardY - tBlockH / 2 + tLineH * (i + 0.5);
        if (typeof ctx.strokeText === 'function') {
          ctx.strokeText(tLines[i], W / 2, ly);
        }
        ctx.fillText(tLines[i], W / 2, ly);
      }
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
    viewAngle = 'front',
    outfit = 'default',
    hat = 'none',
    hair = 'short',
    hairColor = '#292524',
    beard = 'none',
    eyeStyle = 'normal',
    eyeColor = '#1c1917',
    browStyle = 'neutral',
    mouthStyle = 'flat',
    equipment = '',
    customHeadAssetId = '',
    customTorsoAssetId = '',
    customHipAssetId = '',
    customHandAssetId = '',
    catalog = null,
    previewAsset = null,
    emotion = null,
    silhouetteMode = false,
    accentColor = '#ef4444',
    lightSource = null,
    rimLightEnabled = false,
    rimLightColor = '#fde68a',
    yawDeg = null,
  } = opts || {};

  const viewAngleToYaw = { front: 0, three_quarter: 45, side: 90, back: 180 };
  const resolvedDefaultYaw = viewAngleToYaw[String(viewAngle || 'front').toLowerCase()] ?? 0;
  const normYawDeg = Number.isFinite(Number(yawDeg)) && yawDeg !== null
    ? ((Number(yawDeg) % 360) + 360) % 360
    : resolvedDefaultYaw;
  const yawRad = (normYawDeg * Math.PI) / 180;
  const cosYaw = Math.cos(yawRad);
  const sinYaw = Math.sin(yawRad);

  const sandboxState = {
    emotion: emotion || { eyebrowTilt: 0, headDroop: 0, shoulderSlump: 0, breathingPace: 1.0 },
    lightSource: lightSource || { enabled: false, xPct: 0.72, yPct: 0.38, color: '#fbbf24', radius: 0.42, intensity: 0.78, flicker: true },
    silhouetteMode: Boolean(silhouetteMode),
    accentColor,
    rimLightEnabled: Boolean(rimLightEnabled),
    rimLightColor,
    yawDeg: normYawDeg,
    yawRad,
    cosYaw,
    sinYaw,
    viewAngle,
    outfit,
    hat,
    hair,
    beard,
  };

  const metrics = {
    width,
    height,
    isPortrait: false,
    scale: Math.min(width / 460, height / 320) * 1.15,
    groundY: height * 0.84,
  };
  const palette = getMoodPreset(mood);
  const { scale, groundY } = metrics;

  const isMoving = action === 'walk' || action === 'trot';
  const camX = isMoving ? seconds * (action === 'trot' ? 90 : 48) : 0;
  const previewRole = previewAsset?.assetRole || 'equipment';
  let runtimeError = '';
  const { glowCanvas, glowCtx } = getGlowBuffer(width, height);

  const kind = previewAsset?.builtInKind || '';
  if (kind.startsWith('bg_')) {
    const themeName = kind.replace(/^bg_/, '');
    const bgPalette =
      themeName === 'arena'
        ? getMoodPreset('horror')
        : themeName === 'cyber' || themeName === 'cosmic'
        ? getMoodPreset('fantasy')
        : palette;
    drawEnvironmentBackdrop(ctx, metrics, seconds, camX, bgPalette, bgPalette.id || mood, themeName);
  } else if (previewAsset && previewRole === 'background' && previewAsset.drawCode) {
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
      state: sandboxState,
      action,
      recoilPulse,
      glowCtx,
    });
    if (bgRes.error) runtimeError = bgRes.error;
  } else if (bgMode === 'mood') {
    drawEnvironmentBackdrop(ctx, metrics, seconds, camX, palette, mood);
  } else {
    drawSandboxCleanBackdrop(ctx, width, height, groundY, bgMode);
  }

  let horseAnchors = null;
  let anchors = null;

  const isCharacterPreview =
    previewRole === 'character' &&
    Boolean(previewAsset && (previewAsset.builtInKind || previewAsset.drawCode || previewAsset.puppetConfig));

  if (!hideDummy && !isCharacterPreview) {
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
    const skinObj = getSkinPreset(skinId);
    if (showHorseRig) {
      const twoHand = previewAsset?.gripType === 'two_hand_rifle';
      anchors = drawHelperStickMan(ctx, {
        t: seconds * (action === 'trot' ? 1.45 : 1.0),
        helperScreenX: width * 0.46,
        groundY,
        scale,
        isRiding: true,
        isWalking: false,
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
        emotion: sandboxState.emotion,
        silhouetteMode: sandboxState.silhouetteMode,
        accentColor: sandboxState.accentColor,
        rimLightEnabled: sandboxState.rimLightEnabled,
        rimLightColor: sandboxState.rimLightColor,
        lightSource: sandboxState.lightSource,
        facing: sinYaw < -0.02 ? -1 : 1,
      });
    } else {
      const eb = Number(sandboxState.emotion?.eyebrowTilt || 0);
      const isEquipPreviewWithDummy = previewRole === 'equipment' && Boolean(previewAsset);
      anchors = drawBeanPuppet(ctx, {
        x: isEquipPreviewWithDummy ? width * 0.5 : width * 0.46,
        groundY,
        anchorGround: true,
        s: scale * 0.7,
        role: 'engineer',
        outfit: outfit || 'default',
        hat: hasHat ? (hat && hat !== 'none' ? hat : 'hard_hat') : (hat || 'none'),
        hair: hair || 'short',
        hairColor: hairColor || '#292524',
        beard: beard || 'none',
        eyeColor: eyeColor || '#1c1917',
        equipment: equipment || null,
        catalog: catalog || getAssetCatalog(),
        customHeadAssetId,
        customTorsoAssetId,
        customHipAssetId,
        customHandAssetId,
        action,
        viewAngle: viewAngle || 'front',
        t: seconds,
        facing: sinYaw < -0.02 ? -1 : 1,
        walkT: isMoving ? seconds : -1,
        gunRecoil: recoilPulse,
        muzzleFlash: recoilPulse > 0.3 ? recoilPulse : 0,
        eyeStyle: eyeStyle && eyeStyle !== 'normal' ? eyeStyle : isAim ? 'aim' : eb > 0.3 ? 'shock' : eb < -0.3 ? 'squint' : 'normal',
        browStyle: browStyle && browStyle !== 'neutral' ? browStyle : eb > 0.25 ? 'raised' : eb < -0.25 ? 'furrowed' : 'neutral',
        mouthStyle: mouthStyle && mouthStyle !== 'flat' ? mouthStyle : action === 'celebrate' || action === 'laugh' ? 'laugh' : isAim ? 'smirk' : 'flat',
        customBodyColor: skinId !== 'default' ? skinObj?.primary : null,
      });
    }

    if (hasScarf) {
      drawExplorerScarf(ctx, anchors.torsoWorld, scale, seconds, palette);
    }
    if (hasHat && showHorseRig) {
      drawRangerHat(ctx, anchors.headWorld, scale);
    }
  }

  if (previewAsset) {
    if (previewAsset.builtInKind === 'dog') {
      drawDogCompanion(
        ctx,
        width * 0.5,
        groundY,
        seconds * 7.5,
        action === 'walk' || action === 'trot',
        false,
        false,
        scale * 1.35,
        palette
      );
    } else if (previewAsset.builtInKind === 'horse' && hideDummy) {
      drawHorse(
        ctx,
        width * 0.5,
        groundY,
        seconds * (action === 'trot' ? 12 : 6),
        action === 'trot',
        seconds * 0.7,
        scale * 1.15,
        palette
      );
    } else if (previewAsset.builtInKind === 'dropped_gear') {
      drawDroppedGear(ctx, width * 0.5, groundY, scale * 1.45);
    } else if (previewAsset.builtInKind === 'ranger') {
      const rAnchors = drawHelperStickMan(ctx, {
        t: seconds,
        helperScreenX: width * 0.5,
        groundY,
        scale: scale * 1.15,
        isRiding: false,
        isWalking: action === 'walk' || action === 'trot',
        crouchT: 0,
        braceBack: 0,
        rescueBlend: 0,
        celebrateT: action === 'celebrate' ? 0.85 : 0,
        horseAnchors: null,
        fallenGraspHandWorld: { x: width * 0.65, y: groundY - 20 * scale },
        hasBackpack: true,
        hasTwoHandTool: action === 'aim' || action === 'fire',
        aimT: action === 'aim' || action === 'fire' ? 0.9 : 0,
        recoilT: recoilPulse,
        skinId,
        hooded: true,
        palette,
      });
      drawExplorerScarf(ctx, rAnchors.torsoWorld, scale * 1.15, seconds, palette);
    } else if (previewAsset.builtInKind === 'beast') {
      drawMonsterBeast(ctx, width * 0.5, groundY, scale * 1.25, seconds, {
        isWalking: action === 'walk' || action === 'trot',
        isAttacking: action === 'attack' || action === 'aim' || action === 'fire',
        hitFlashT: recoilPulse,
        facing: 1,
        palette,
      });
    } else if (previewAsset.builtInKind === 'ghost') {
      drawSpectralGhost(ctx, width * 0.5, groundY, scale * 1.25, seconds, {
        hitFlashT: recoilPulse,
        defeatT: 0,
        palette,
      });
    } else if (previewAsset.builtInKind === 'fx_fireflies') {
      ctx.save();
      for (let i = 0; i < 24; i++) {
        const fx = ((i * 83 + seconds * (isMoving ? 34 : 16)) % (width + 20)) - 10;
        const fy = height * 0.16 + ((i * 57) % (height * 0.65)) + Math.sin(seconds * 2.1 + i) * 10 * scale;
        const glow = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(seconds * 3.4 + i * 1.7));
        ctx.fillStyle = `rgba(245, 206, 78, ${(glow * 0.85).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(fx, fy, (1.8 + glow * 2.0) * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (previewAsset.builtInKind === 'fx_rain') {
      ctx.save();
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.55)';
      ctx.lineWidth = 1.4 * scale;
      for (let i = 0; i < 42; i++) {
        const rx = ((i * 71 + seconds * 130) % (width + 30)) - 15;
        const ry = ((i * 43 + seconds * 340) % height);
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 5 * scale, ry + 15 * scale);
        ctx.stroke();
      }
      ctx.restore();
    } else if (previewRole === 'character' && previewAsset?.puppetConfig && typeof previewAsset.puppetConfig === 'object') {
      const charX = width * 0.5;
      const compResAnchors = drawBeanPuppet(ctx, {
        ...(previewAsset.puppetConfig || {}),
        x: charX,
        groundY,
        anchorGround: true,
        s: scale * 0.7,
        t: seconds,
        action,
        viewAngle: sandboxState.viewAngle || previewAsset.puppetConfig.viewAngle || 'front',
        facing: sinYaw < -0.02 ? -1 : 1,
        gunRecoil: recoilPulse,
        muzzleFlash: recoilPulse > 0.3 ? recoilPulse : 0,
        catalog: catalog || getAssetCatalog(),
      });
      anchors = anchors || compResAnchors;
    } else if (previewRole === 'character' && previewAsset.drawCode) {
      const charX = width * 0.5;
      if (showAnchors) {
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 206, 78, 0.35)';
        ctx.lineWidth = Math.max(1, 1.3 * scale);
        ctx.beginPath();
        ctx.ellipse(charX, groundY + 2 * scale, 22 * scale, 6 * scale, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const charRes = renderCustomSceneLayer(ctx, previewAsset, {
        x: charX,
        y: groundY,
        groundY,
        width,
        height,
        camX,
        t: seconds,
        scale,
        palette,
        state: sandboxState,
        action,
        viewAngle: sandboxState.viewAngle,
        recoilPulse,
        glowCtx,
        yawDeg: normYawDeg,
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
        state: sandboxState,
        action,
        recoilPulse,
        glowCtx,
      });
      if (ovRes.error) runtimeError = ovRes.error;
    } else if (previewRole === 'equipment') {
      const equipScale = anchors ? scale : scale * 2.15;
      const equipAnchors = anchors
        ? { ...anchors, ...(horseAnchors || {}) }
        : {
            primaryGrip: { x: width * 0.5, y: height * 0.52 },
            supportGrip: { x: width * 0.44, y: height * 0.52 },
            handWorld: { x: width * 0.5, y: height * 0.52 },
            lanternHandWorld: { x: width * 0.5, y: height * 0.52 },
            headWorld: { x: width * 0.5, y: height * 0.48 },
            torsoWorld: { x: width * 0.5, y: height * 0.52 },
            groundWorld: { x: width * 0.5, y: groundY },
            muzzlePoint: { x: width * 0.5 + 24 * equipScale, y: height * 0.52 },
          };
      if (previewAsset.isCustom || previewAsset.drawCode) {
        const res = renderCustomAssetAtAnchor(
          ctx,
          previewAsset,
          equipAnchors,
          { t: seconds, scale: equipScale, palette, recoilPulse, action, viewAngle: sandboxState.viewAngle, width, height, groundY, camX, state: sandboxState, glowCtx, yawDeg: normYawDeg }
        );
        runtimeError = res.error || '';
      } else if (previewAsset.builtInKind === 'shotgun') {
        equipAnchors.muzzlePoint = drawShotgun(
          ctx,
          equipAnchors.primaryGrip,
          equipAnchors.supportGrip,
          equipScale,
          recoilPulse
        );
      } else if (previewAsset.builtInKind === 'longbow') {
        equipAnchors.muzzlePoint = drawLongbow(
          ctx,
          equipAnchors.supportGrip,
          equipAnchors.primaryGrip,
          equipScale,
          Math.max(0.25, recoilPulse > 0.1 ? 0.95 : 0.65),
          1,
          true
        );
      } else if (previewAsset.builtInKind === 'lantern') {
        drawLantern(ctx, equipAnchors.handWorld, Math.sin(seconds * 4) * 0.16, equipScale, palette);
      } else if (previewAsset.builtInKind === 'ranger_hat') {
        drawRangerHat(ctx, equipAnchors.headWorld, equipScale);
      } else if (previewAsset.builtInKind === 'explorer_scarf') {
        drawExplorerScarf(ctx, equipAnchors.torsoWorld, equipScale, seconds, palette);
      } else if (previewAsset.builtInKind === 'backpack') {
        drawBackpack(ctx, equipAnchors.torsoWorld.x, equipAnchors.torsoWorld.y, equipScale, 1);
      }
    }
  }

  if (bgMode === 'mood' && previewRole !== 'background') {
    drawEnvironmentForeground(ctx, metrics, seconds, camX, palette, mood);
  }

  if (sandboxState.lightSource?.enabled) {
    drawMotivatedLightSource(glowCtx || ctx, width, height, seconds, sandboxState.lightSource);
  }

  if (glowCanvas && glowCtx) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.48;
    if ('filter' in ctx) {
      ctx.filter = 'blur(10px)';
    }
    ctx.drawImage(glowCanvas, 0, 0, width, height);
    ctx.restore();
  }

  if (showAnchors && anchors) {
    drawAnchorGizmos(ctx, { ...anchors, ...(horseAnchors || {}) }, scale);
  }

  return { runtimeError };
}
