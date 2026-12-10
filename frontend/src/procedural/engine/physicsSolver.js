import Matter from 'matter-js';

const STEP_DT_MS = 1000 / 60;
const MAX_CACHE_ENTRIES = 24;
const simCache = new Map();

/**
 * Deterministic biome & weather constraint engine.
 * Prevents physically/contextually invalid weather (e.g. rain in a desert/western scene)
 * unless the script explicitly requests rain/storm/downpour.
 */
export function enforceBiomeWeather(sceneTheme, requestedWeather, storyText = '') {
  const theme = String(sceneTheme || 'forest').toLowerCase();
  const req = String(requestedWeather || 'clear').toLowerCase();
  const txt = String(storyText || '').toLowerCase();
  const explicitRain = /\b(rain|raining|storm|downpour|thunder|monsoon|drizzle)\b/.test(txt);
  const explicitSnow = /\b(snow|snowing|blizzard|frost|winter)\b/.test(txt);

  if (explicitSnow) return 'snow';
  if (explicitRain) return 'rain';

  const dryThemes = new Set(['western', 'desert', 'arena', 'market', 'workshop']);
  if (dryThemes.has(theme)) {
    if (req === 'rain' || req === 'storm') {
      return theme === 'western' || theme === 'desert' ? 'dust' : 'clear';
    }
    if (theme === 'western' && req === 'clear') return 'dust';
  }
  return req || 'clear';
}

function createHashKey(shot, W, H, groundY) {
  const act = String(shot?.action || '');
  const cue = String(shot?.visualCue || '').slice(0, 80);
  const quake = Number(shot?.environmentState?.quakeIntensity || 0).toFixed(2);
  const debris = Number(shot?.environmentState?.debrisIntensity || 0).toFixed(2);
  const disarmed = shot?.continuity?.opponentWeaponState === 'disarmed_dropped' ? '1' : '0';
  const hasGun = Array.isArray(shot?.sfxEvents) && shot.sfxEvents.some((s) => s.type === 'gunfire' || s.type === 'weapon_drop') ? '1' : '0';
  const dur = Number(((shot?.end ?? 6) - (shot?.start ?? 0)).toFixed(2));
  return `${shot?.scene || 1}|${W}x${H}|${Math.round(groundY)}|${dur}|${act}|${quake}|${debris}|${disarmed}|${hasGun}|${cue}`;
}

function seededNorm(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Pre-simulates a scene's rigid-body events (dropped weapons, falling earthquake/impact debris)
 * using headless Matter.js at fixed 60 Hz steps and samples exact frame states deterministically.
 */
function simulateSceneBodies(shot, W, H, groundY, scale) {
  const dur = Math.max(0.5, Math.min(20, (shot?.end ?? 6) - (shot?.start ?? 0)));
  const totalFrames = Math.ceil(dur * 60);

  const engine = Matter.Engine.create({
    gravity: { x: 0, y: 1.35 * scale },
  });
  const world = engine.world;

  // Static ground floor & side bounds
  const floor = Matter.Bodies.rectangle(W * 0.5, groundY + 24, W * 2.2, 48, {
    isStatic: true,
    restitution: 0.38,
    friction: 0.72,
  });
  Matter.World.add(world, floor);

  const tracked = [];
  const hasDisarm =
    shot?.continuity?.opponentWeaponState === 'disarmed_dropped' ||
    /\b(disarm|drops?\s+(?:his|her|their)?\s*weapon|weapon\s+flies)\b/i.test(`${shot?.visualCue || ''} ${shot?.captionText || ''}`);

  if (hasDisarm) {
    const startX = W * 0.62;
    const startY = groundY - 46 * scale;
    const weaponBody = Matter.Bodies.rectangle(startX, startY, 16 * scale, 6 * scale, {
      restitution: 0.45,
      friction: 0.65,
      frictionAir: 0.015,
      density: 0.002,
    });
    Matter.Body.setVelocity(weaponBody, { x: 2.6 * scale, y: -5.4 * scale });
    Matter.Body.setAngularVelocity(weaponBody, 0.24);
    Matter.World.add(world, weaponBody);
    tracked.push({ kind: 'weapon', body: weaponBody, w: 16 * scale, h: 6 * scale, spawnFrame: Math.floor(totalFrames * 0.25) });
  }

  const debrisIntensity = Number(shot?.environmentState?.debrisIntensity || 0);
  const quakeIntensity = Number(shot?.environmentState?.quakeIntensity || 0);
  const hasCollapse =
    debrisIntensity > 0.2 ||
    quakeIntensity > 0.35 ||
    (Array.isArray(shot?.fxEvents) && shot.fxEvents.some((f) => (f.fxType || f.type) === 'falling_debris'));

  if (hasCollapse) {
    const count = Math.min(10, Math.max(4, Math.round(4 + Math.max(debrisIntensity, quakeIntensity) * 6)));
    for (let i = 0; i < count; i++) {
      const r1 = seededNorm(i + (shot?.scene || 1) * 13);
      const r2 = seededNorm(i * 3 + 7);
      const dx = W * (0.15 + r1 * 0.7);
      const dy = groundY - H * (0.35 + r2 * 0.35);
      const bw = (7 + r1 * 10) * scale;
      const bh = (6 + r2 * 8) * scale;
      const rock = Matter.Bodies.rectangle(dx, dy, bw, bh, {
        restitution: 0.28,
        friction: 0.8,
        frictionAir: 0.01,
      });
      Matter.Body.setVelocity(rock, { x: (r1 - 0.5) * 2.2 * scale, y: (r2 * 1.5) * scale });
      Matter.Body.setAngularVelocity(rock, (r1 - 0.5) * 0.16);
      Matter.World.add(world, rock);
      tracked.push({
        kind: 'debris',
        body: rock,
        w: bw,
        h: bh,
        spawnFrame: Math.floor((r2 * 0.35) * totalFrames),
      });
    }
  }

  const frames = new Array(totalFrames + 1);
  for (let f = 0; f <= totalFrames; f++) {
    frames[f] = tracked.map((item) => ({
      kind: item.kind,
      x: item.body.position.x,
      y: item.body.position.y,
      angleRad: item.body.angle,
      w: item.w,
      h: item.h,
      active: f >= item.spawnFrame,
    }));
    Matter.Engine.update(engine, STEP_DT_MS);
  }

  return { totalFrames, frames };
}

/**
 * Deterministically evaluates Matter.js rigid-body physics for `shot` at `localTimeSec`.
 */
export function evaluateScenePhysicsAt(shot, localTimeSec, W, H, groundY, scale = 1) {
  if (!shot) return { droppedWeapons: [], debrisBodies: [] };
  const key = createHashKey(shot, W, H, groundY);
  let sim = simCache.get(key);
  if (!sim) {
    sim = simulateSceneBodies(shot, W, H, groundY, scale);
    if (simCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = simCache.keys().next().value;
      if (oldestKey) simCache.delete(oldestKey);
    }
    simCache.set(key, sim);
  }

  const frameIdx = Math.max(0, Math.min(sim.totalFrames, Math.floor(Math.max(0, localTimeSec) * 60)));
  const snap = sim.frames[frameIdx] || [];
  return {
    droppedWeapons: snap.filter((b) => b.kind === 'weapon' && b.active),
    debrisBodies: snap.filter((b) => b.kind === 'debris' && b.active),
  };
}
