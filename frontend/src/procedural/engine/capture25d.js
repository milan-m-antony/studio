import { compileCustomDrawCode } from '../assets/assetRegistry.js';
import { getMoodPreset } from '../state/moods.js';
import {
  drawBackpack,
  drawDogCompanion,
  drawDroppedGear,
  drawExplorerScarf,
  drawHorse,
  drawLantern,
  drawLongbow,
  drawRangerHat,
  drawShotgun,
} from './assets.js';
import {
  drawBeastCreature,
  drawHelperStickMan,
  drawSpectralGhost,
} from './characters.js';

function normalizeColorString(c, fallback = '#94a3b8') {
  if (!c) return fallback;
  if (typeof c === 'string') return c;
  if (typeof c === 'object' && Array.isArray(c.stops)) {
    const stops = c.stops;
    return stops[Math.floor(stops.length / 2)] || stops[0] || fallback;
  }
  return fallback;
}

export function cssColorToHexInt(css, fallback = 0x94a3b8) {
  const s = String(css || '').trim().toLowerCase();
  if (!s) return fallback;
  if (s.startsWith('#')) {
    let hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    } else if (hex.length >= 6) {
      hex = hex.slice(0, 6);
    }
    const parsed = parseInt(hex, 16);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  const m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (m) {
    const r = Math.min(255, Math.max(0, Number(m[1]) || 0));
    const g = Math.min(255, Math.max(0, Number(m[2]) || 0));
    const b = Math.min(255, Math.max(0, Number(m[3]) || 0));
    return ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
  }
  return fallback;
}

export function colorLuminance(hexInt) {
  const r = (hexInt >> 16) & 0xff;
  const g = (hexInt >> 8) & 0xff;
  const b = hexInt & 0xff;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function isSkinToneHex(hexInt) {
  const r = (hexInt >> 16) & 0xff;
  const g = (hexInt >> 8) & 0xff;
  const b = hexInt & 0xff;
  return r > 125 && g > 80 && r >= g && g >= b - 10 && r - b >= 18;
}

/**
 * Executes a compiled 2.5D drawCode script inside an instrumented Canvas2D context
 * to capture every drawn geometry shape, color, gradient, and depth order without DOM pixels.
 */
export function capture25DModel(asset, action = 'idle', tSec = 0.25) {
  const empty = {
    primitives: [],
    minX: -20,
    maxX: 20,
    minY: -75,
    maxY: 0,
    centerX: 0,
    height: 75,
    width: 40,
  };
  if (!asset || (!asset.drawCode && !asset.builtInKind)) return empty;
  const compiled = asset.drawCode ? compileCustomDrawCode(asset.drawCode) : { fn: null };
  if (asset.drawCode && !compiled.fn && !asset.builtInKind) return empty;

  const primitives = [];
  let mat = [1, 0, 0, 1, 0, 0];
  const matStack = [];
  let fillStyle = '#e2e8f0';
  let strokeStyle = '#0f172a';
  let lineWidth = 1.5;
  let globalAlpha = 1;
  const styleStack = [];

  let pathPts = [];
  let pathSubKind = 'polygon';
  let lastPt = { x: 0, y: 0 };

  const tx = (x, y) => ({
    x: mat[0] * x + mat[2] * y + mat[4],
    y: mat[1] * x + mat[3] * y + mat[5],
  });

  const makeGrad = () => {
    const stops = [];
    return {
      stops,
      addColorStop(_o, c) {
        if (typeof c === 'string') stops.push(c);
      },
    };
  };

  const pushPrimitive = (pts, kind, fCol, sCol) => {
    if (pts.length < 2) return;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of pts) {
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    if (!Number.isFinite(minX)) return;
    const w = Math.max(0.5, maxX - minX);
    const h = Math.max(0.5, maxY - minY);
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    if (globalAlpha < 0.08) return;
    if (typeof fillStyle === 'string' && /rgba\([^)]*,\s*0(?:\.\d+)?\s*\)$/i.test(fillStyle)) {
      const m = fillStyle.match(/rgba\([^)]*,\s*([\d.]+)\s*\)$/i);
      if (m && Number(m[1]) < 0.35) return;
    }
    if (w > 180 && h > 180) return;

    primitives.push({
      order: primitives.length,
      kind,
      fillColor: fCol,
      strokeColor: sCol,
      alpha: globalAlpha,
      strokeWidth: lineWidth,
      isStroke: kind === 'stroke',
      points: pts,
      minX,
      maxX,
      minY,
      maxY,
      cx,
      cy,
      w,
      h,
      radius: Math.max(w, h) * 0.5,
    });
  };

  const recCtx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(v) {
      fillStyle = v;
    },
    get strokeStyle() {
      return strokeStyle;
    },
    set strokeStyle(v) {
      strokeStyle = v;
    },
    get lineWidth() {
      return lineWidth;
    },
    set lineWidth(v) {
      lineWidth = Number(v) || 1;
    },
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(v) {
      globalAlpha = Number.isFinite(Number(v)) ? Number(v) : 1;
    },
    lineCap: 'round',
    lineJoin: 'round',
    shadowColor: 'transparent',
    shadowBlur: 0,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {
      matStack.push([...mat]);
      styleStack.push({ fill: fillStyle, stroke: strokeStyle, lw: lineWidth, ga: globalAlpha });
    },
    restore() {
      mat = matStack.pop() || [1, 0, 0, 1, 0, 0];
      const st = styleStack.pop();
      if (st) {
        fillStyle = st.fill;
        strokeStyle = st.stroke;
        lineWidth = st.lw;
        globalAlpha = st.ga;
      }
    },
    translate(x, y) {
      mat[4] += mat[0] * x + mat[2] * y;
      mat[5] += mat[1] * x + mat[3] * y;
    },
    rotate(a) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      const [m0, m1, m2, m3] = mat;
      mat[0] = m0 * c + m2 * s;
      mat[1] = m1 * c + m3 * s;
      mat[2] = m0 * -s + m2 * c;
      mat[3] = m1 * -s + m3 * c;
    },
    scale(sx, sy) {
      mat[0] *= sx;
      mat[1] *= sx;
      mat[2] *= sy;
      mat[3] *= sy;
    },
    transform(a, b, c, d, e, f) {
      const [m0, m1, m2, m3, m4, m5] = mat;
      mat = [
        m0 * a + m2 * b,
        m1 * a + m3 * b,
        m0 * c + m2 * d,
        m1 * c + m3 * d,
        m0 * e + m2 * f + m4,
        m1 * e + m3 * f + m5,
      ];
    },
    setTransform(a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) {
      mat = [a, b, c, d, e, f];
    },
    resetTransform() {
      mat = [1, 0, 0, 1, 0, 0];
    },
    beginPath() {
      pathPts = [];
      pathSubKind = 'polygon';
    },
    closePath() {},
    moveTo(x, y) {
      const p = tx(x, y);
      lastPt = p;
      pathPts.push(p);
    },
    lineTo(x, y) {
      const p = tx(x, y);
      lastPt = p;
      pathPts.push(p);
    },
    quadraticCurveTo(cpx, cpy, x, y) {
      const p0 = lastPt;
      const pc = tx(cpx, cpy);
      const p1 = tx(x, y);
      for (const u of [0.35, 0.7, 1.0]) {
        const iu = 1 - u;
        pathPts.push({
          x: iu * iu * p0.x + 2 * iu * u * pc.x + u * u * p1.x,
          y: iu * iu * p0.y + 2 * iu * u * pc.y + u * u * p1.y,
        });
      }
      lastPt = p1;
    },
    bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) {
      const p0 = lastPt;
      const p1 = tx(cp1x, cp1y);
      const p2 = tx(cp2x, cp2y);
      const p3 = tx(x, y);
      for (const u of [0.25, 0.5, 0.75, 1.0]) {
        const iu = 1 - u;
        pathPts.push({
          x: iu ** 3 * p0.x + 3 * iu ** 2 * u * p1.x + 3 * iu * u ** 2 * p2.x + u ** 3 * p3.x,
          y: iu ** 3 * p0.y + 3 * iu ** 2 * u * p1.y + 3 * iu * u ** 2 * p2.y + u ** 3 * p3.y,
        });
      }
      lastPt = p3;
    },
    arc(x, y, r, startAng = 0, endAng = Math.PI * 2) {
      pathSubKind = 'circle';
      const steps = 12;
      for (let i = 0; i <= steps; i++) {
        const a = startAng + ((endAng - startAng) * i) / steps;
        const p = tx(x + Math.cos(a) * r, y + Math.sin(a) * r);
        pathPts.push(p);
        lastPt = p;
      }
    },
    arcTo(_x1, _y1, x2, y2) {
      const p = tx(x2, y2);
      pathPts.push(p);
      lastPt = p;
    },
    ellipse(x, y, rx, ry, rot = 0, startAng = 0, endAng = Math.PI * 2) {
      pathSubKind = 'ellipse';
      const steps = 12;
      const cr = Math.cos(rot);
      const sr = Math.sin(rot);
      for (let i = 0; i <= steps; i++) {
        const a = startAng + ((endAng - startAng) * i) / steps;
        const lx = Math.cos(a) * rx;
        const ly = Math.sin(a) * ry;
        const p = tx(x + lx * cr - ly * sr, y + lx * sr + ly * cr);
        pathPts.push(p);
        lastPt = p;
      }
    },
    rect(x, y, w, h) {
      pathSubKind = 'rect';
      pathPts.push(tx(x, y), tx(x + w, y), tx(x + w, y + h), tx(x, y + h));
      lastPt = tx(x, y);
    },
    roundRect(x, y, w, h) {
      pathSubKind = 'rect';
      pathPts.push(tx(x, y), tx(x + w, y), tx(x + w, y + h), tx(x, y + h));
      lastPt = tx(x, y);
    },
    fill() {
      const fCol = normalizeColorString(fillStyle, '#94a3b8');
      const sCol = normalizeColorString(strokeStyle, '#0f172a');
      pushPrimitive([...pathPts], pathSubKind, fCol, sCol);
    },
    stroke() {
      if (lineWidth >= 2.2 && pathPts.length >= 2) {
        const sCol = normalizeColorString(strokeStyle, '#334155');
        pushPrimitive([...pathPts], 'stroke', sCol, sCol);
      }
    },
    fillRect(x, y, w, h) {
      const fCol = normalizeColorString(fillStyle, '#94a3b8');
      const sCol = normalizeColorString(strokeStyle, '#0f172a');
      pushPrimitive([tx(x, y), tx(x + w, y), tx(x + w, y + h), tx(x, y + h)], 'rect', fCol, sCol);
    },
    strokeRect() {},
    clearRect() {},
    fillText() {},
    strokeText() {},
    measureText(txt) {
      return { width: String(txt || '').length * 7 };
    },
    clip() {},
    setLineDash() {},
    getLineDash() {
      return [];
    },
    createRadialGradient() {
      return makeGrad();
    },
    createLinearGradient() {
      return makeGrad();
    },
    createConicGradient() {
      return makeGrad();
    },
    createPattern() {
      return null;
    },
    drawImage() {},
  };

  const actLower = String(action || 'idle').toLowerCase();
  const stateObj = {
    action: actLower,
    state: actLower,
    stateName: actLower,
    animAction: actLower,
    pose: actLower,
    scale: 1,
    t: tSec,
    progress: (tSec * 0.45) % 1,
  };
  try {
    if (compiled.fn) {
      compiled.fn(recCtx, {
        scale: 1,
        t: tSec,
        width: 480,
        height: 360,
        groundY: 280,
        camX: 0,
        x: 0,
        y: 0,
        action: actLower,
        recoilPulse: 0,
        anchors: {},
        state: stateObj,
        spring: (v) => v,
        tween: (a, b, p) => a + (b - a) * p,
        noise1D: (v) => 0.5 + 0.25 * Math.sin(v),
        glowCtx: null,
        drawRimLight: () => {},
        helpers: {
          scale: 1,
          t: tSec,
          progress: (tSec * 0.45) % 1,
          width: 480,
          height: 360,
          groundY: 280,
          camX: 0,
          x: 0,
          y: 0,
          action: actLower,
          recoilPulse: 0,
          anchors: {},
          spring: (v) => v,
          tween: (a, b, p) => a + (b - a) * p,
          noise1D: (v) => 0.5 + 0.25 * Math.sin(v),
          glowCtx: null,
          drawRimLight: () => {},
        },
      });
    } else if (asset.builtInKind) {
      const pal = getMoodPreset('forest_calm');
      const bk = asset.builtInKind;
      if (bk === 'dog') {
        drawDogCompanion(recCtx, 0, 0, tSec * 7.5, actLower === 'walk' || actLower === 'trot', false, false, 1.35, pal);
      } else if (bk === 'horse') {
        drawHorse(recCtx, 0, 0, tSec * (actLower === 'trot' ? 12 : 6), actLower === 'trot', tSec * 0.7, 1.15, pal);
      } else if (bk === 'ranger') {
        const rAnc = drawHelperStickMan(recCtx, {
          t: tSec,
          helperScreenX: 0,
          groundY: 0,
          scale: 1.15,
          isRiding: false,
          isWalking: actLower === 'walk' || actLower === 'trot' || actLower === 'run',
          crouchT: actLower === 'crouch' ? 1 : 0,
          braceBack: 0,
          rescueBlend: 0,
          celebrateT: actLower === 'celebrate' ? 0.85 : 0,
          horseAnchors: null,
          fallenGraspHandWorld: { x: 25, y: -20 },
          hasBackpack: true,
          hasTwoHandTool: actLower === 'aim' || actLower === 'fire',
          aimT: actLower === 'aim' || actLower === 'fire' ? 0.9 : 0,
          recoilT: 0,
          skinId: 'default',
          hooded: true,
          palette: pal,
        });
        drawExplorerScarf(recCtx, rAnc.torsoWorld, 1.15, tSec, pal);
      } else if (bk === 'beast') {
        drawBeastCreature(recCtx, {
          x: 0,
          groundY: 0,
          scale: 1.25,
          t: tSec,
          facing: 1,
          snarlT: 0.5,
          lungeT: actLower === 'attack' || actLower === 'roar' || actLower === 'aim' ? 0.85 : 0,
          hitFlashT: 0,
          defeatT: 0,
          palette: pal,
        });
      } else if (bk === 'ghost') {
        drawSpectralGhost(recCtx, {
          x: 0,
          groundY: 0,
          scale: 1.25,
          t: tSec,
          facing: 1,
          hitFlashT: 0,
          defeatT: 0,
        });
      } else if (bk === 'dropped_gear') {
        drawDroppedGear(recCtx, -44, 0, 1.45);
      } else if (bk === 'shotgun') {
        drawShotgun(recCtx, { x: -12, y: -32 }, { x: 14, y: -34 }, 1.4, 0);
      } else if (bk === 'longbow') {
        drawLongbow(recCtx, { x: -6, y: -34 }, { x: 10, y: -34 }, 1.35, actLower === 'draw' ? 0.95 : 0.65, 1, true);
      } else if (bk === 'lantern') {
        drawLantern(recCtx, { x: 0, y: -44 }, 0, 1.5, pal);
      } else if (bk === 'ranger_hat') {
        drawRangerHat(recCtx, { x: 0, y: -26 }, 1.6);
      } else if (bk === 'explorer_scarf') {
        drawExplorerScarf(recCtx, { x: 0, y: -30 }, 1.5, tSec, pal);
      } else if (bk === 'backpack') {
        drawBackpack(recCtx, { x: 0, y: -20 }, { x: 0, y: -44 }, 1.5, -1);
      }
    }
  } catch {
    return empty;
  }

  const bodyPrims = primitives.filter((p) => {
    const hex = cssColorToHexInt(p.fillColor);
    const lum = colorLuminance(hex);
    if (p.minY >= -8 && p.maxY <= 10 && p.h <= 14 && (p.alpha < 0.72 || lum < 30)) {
      return false;
    }
    if (p.alpha < 0.25 && p.w > 60) {
      return false;
    }
    return true;
  });
  if (bodyPrims.length === 0) return empty;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of bodyPrims) {
    if (p.minX < minX) minX = p.minX;
    if (p.maxX > maxX) maxX = p.maxX;
    if (p.minY < minY) minY = p.minY;
    if (p.maxY > maxY) maxY = p.maxY;
  }
  return {
    primitives: bodyPrims,
    minX,
    maxX,
    minY,
    maxY,
    centerX: (minX + maxX) * 0.5,
    height: Math.max(12, maxY - minY),
    width: Math.max(8, maxX - minX),
  };
}

const assistCache = new Map();

/**
 * Checks whether a 2.5D script visibly alters pose/motion for `action` compared to `idle`.
 * Returns `true` when the script omitted or froze that action so Sandbox applies Kinematic Pose Assist.
 */
export function check25DActionNeedsAssist(asset, action) {
  const act = String(action || 'idle').toLowerCase();
  if (!asset || !asset.drawCode || asset.assetRole !== 'character' || act === 'idle' || act === 'none') {
    return false;
  }
  const key = `${asset.id}:${act}:${asset.drawCode.length}:${asset.drawCode.slice(0, 64)}`;
  const cached = assistCache.get(key);
  if (cached !== undefined) return cached;

  const idleA = capture25DModel(asset, 'idle', 0.25);
  const actA = capture25DModel(asset, act, 0.25);
  const actB = capture25DModel(asset, act, 0.75);

  if (idleA.primitives.length === 0 || actA.primitives.length === 0) {
    assistCache.set(key, false);
    return false;
  }

  const countSame = idleA.primitives.length === actA.primitives.length && actA.primitives.length === actB.primitives.length;
  const maxPosDiff = Math.max(
    Math.abs(idleA.minY - actA.minY),
    Math.abs(idleA.maxY - actA.maxY),
    Math.abs(idleA.centerX - actA.centerX),
    Math.abs(actA.minY - actB.minY),
    Math.abs(actA.centerX - actB.centerX),
    ...actA.primitives.slice(0, 12).map((p, i) => {
      const ip = idleA.primitives[i];
      const bp = actB.primitives[i];
      return Math.max(
        ip ? Math.abs(p.cx - ip.cx) + Math.abs(p.cy - ip.cy) : 10,
        bp ? Math.abs(p.cx - bp.cx) + Math.abs(p.cy - bp.cy) : 10
      );
    })
  );

  const needsAssist = countSame && maxPosDiff < 1.35;
  if (assistCache.size > 120) assistCache.clear();
  assistCache.set(key, needsAssist);
  return needsAssist;
}
