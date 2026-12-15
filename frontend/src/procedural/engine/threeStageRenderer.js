/**
 * Lit 3D Stage Renderer for Studio ("2D Cartoon in a Lit 3D World").
 * Renders procedural Three.js 3D biome sets (sky HemisphereLight, PCFSoftShadowMap
 * DirectionalLight, THREE.Fog, 3D clouds, buildings, fences, terrain) with a real
 * THREE.PerspectiveCamera driven by computeShotCamera and ground-anchored 2D actor
 * CanvasTexture planes (`alphaTest: 0.4`, `castShadow: true`).
 * Safely no-ops (`false`) in Node.js or environments without WebGL.
 */
import * as THREE from 'three';

let sharedStageCache = null;

function canUseWebGL() {
  return typeof document !== 'undefined' && typeof window !== 'undefined';
}

function makeMat(color, roughness = 0.78, metalness = 0.08, emissive = 0x000000, emissiveIntensity = 0) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
}

function addBoxMesh(group, w, h, d, x, y, z, color, opts = {}) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = makeMat(color, opts.roughness ?? 0.76, opts.metalness ?? 0.06, opts.emissive ?? 0, opts.emissiveIntensity ?? 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts.castShadow !== false;
  mesh.receiveShadow = opts.receiveShadow !== false;
  group.add(mesh);
  return mesh;
}

function addCylinderMesh(group, rTop, rBot, h, segs, x, y, z, color, opts = {}) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  const mat = makeMat(color, opts.roughness ?? 0.78, opts.metalness ?? 0.06);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts.castShadow !== false;
  mesh.receiveShadow = opts.receiveShadow !== false;
  group.add(mesh);
  return mesh;
}

function buildWoodFence(group, xStart, xEnd, zPos, posts = 4) {
  const span = xEnd - xStart;
  for (let i = 0; i < posts; i++) {
    const px = xStart + (posts > 1 ? (i / (posts - 1)) * span : 0);
    addBoxMesh(group, 0.16, 1.05, 0.16, px, 0.525, zPos, 0x78350f);
  }
  const midX = (xStart + xEnd) * 0.5;
  addBoxMesh(group, Math.abs(span) + 0.2, 0.1, 0.08, midX, 0.85, zPos, 0x92400e);
  addBoxMesh(group, Math.abs(span) + 0.2, 0.1, 0.08, midX, 0.45, zPos, 0x92400e);
}

function buildSculptedCloud3D(group, x, y, z, scale = 1, tint = 0xfef3c7) {
  const cloud = new THREE.Group();
  cloud.position.set(x, y, z);
  const mat = new THREE.MeshLambertMaterial({ color: tint });
  [
    [0, 0, 0, 1.35],
    [-1.15, -0.22, 0.1, 0.95],
    [1.2, -0.18, -0.1, 1.05],
    [0.45, 0.42, 0, 0.85],
  ].forEach(([cx, cy, cz, r]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r * scale, 14, 12), mat);
    puff.position.set(cx * scale, cy * scale, cz * scale);
    puff.scale.y = 0.68;
    cloud.add(puff);
  });
  group.add(cloud);
  return cloud;
}

function buildBiomeEnvironmentGroup(themeKey, moodKey) {
  const envGroup = new THREE.Group();
  const clouds = [];
  const isNight = moodKey === 'horror' || moodKey === 'rainy_streetlamp' || themeKey === 'cosmic';
  const isCastle = /\b(medieval|castle|knight|fortress)\b/.test(themeKey);
  const isWorkshop = themeKey === 'workshop' || themeKey === 'market';
  const isCity = themeKey === 'city' || themeKey === 'cyber' || themeKey === 'arena';
  const isForest = themeKey === 'forest' || themeKey === 'mountain';

  // Ground plane receiving PCFSoftShadowMap directional shadows
  const groundColor = isNight
    ? 0x1e293b
    : isCastle
    ? 0x78716c
    : isCity
    ? 0x334155
    : isForest
    ? 0x4d7c0f
    : isWorkshop
    ? 0xd6b374
    : 0xdfc080;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 140),
    makeMat(groundColor, 0.92, 0.02)
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  envGroup.add(ground);

  // Perspective ground tracks / cobble stripes
  if (isCastle) {
    for (let z = 4; z >= -26; z -= 3.2) {
      addBoxMesh(envGroup, 6.4, 0.02, 0.18, 0, 0.01, z, 0x57534e, { castShadow: false });
    }
  } else if (isCity) {
    addBoxMesh(envGroup, 6.2, 0.02, 60, 0, 0.01, -18, 0x1e293b, { castShadow: false });
    for (let z = 4; z >= -36; z -= 3.5) {
      addBoxMesh(envGroup, 0.18, 0.03, 1.5, 0, 0.02, z, 0xfacc15, { castShadow: false });
    }
  } else {
    // Dirt road wheel ruts converging into distance
    addBoxMesh(envGroup, 0.24, 0.02, 56, -1.05, 0.01, -18, 0xb48a5a, { castShadow: false });
    addBoxMesh(envGroup, 0.24, 0.02, 56, 1.05, 0.01, -18, 0xb48a5a, { castShadow: false });
  }

  if (isCastle) {
    // 3D Medieval Castle Courtyard + Battlements + Arched Keep
    [-5.4, 5.4].forEach((xSide) => {
      addBoxMesh(envGroup, 2.2, 5.2, 26, xSide, 2.6, -8, 0x78716c);
      for (let z = 2; z >= -18; z -= 3.0) {
        addBoxMesh(envGroup, 0.9, 1.1, 1.1, xSide + (xSide < 0 ? 0.5 : -0.5), 5.7, z, 0x57534e);
      }
      addBoxMesh(envGroup, 1.1, 0.45, 2.2, xSide < 0 ? -3.4 : 3.4, 0.22, -4, 0x78350f);
    });
    addBoxMesh(envGroup, 12, 6.2, 3, 0, 3.1, -22, 0x57534e);
    addCylinderMesh(envGroup, 1.35, 1.45, 8.2, 12, -4.6, 4.1, -21.5, 0x78716c);
    addCylinderMesh(envGroup, 1.35, 1.45, 8.2, 12, 4.6, 4.1, -21.5, 0x78716c);
    addBoxMesh(envGroup, 2.6, 3.6, 0.5, 0, 1.8, -20.3, 0x292524);
  } else if (isForest) {
    // Forest Clearing Pine Trees + Wooden Cabin + Boulders
    const treeSpots = [
      [-5.2, -3.5, 1.15],
      [5.4, -4.5, 1.25],
      [-6.2, -11, 1.4],
      [6.0, -12, 1.35],
      [-3.8, -19, 1.2],
      [4.2, -20, 1.3],
    ];
    treeSpots.forEach(([tx, tz, sc]) => {
      addCylinderMesh(envGroup, 0.26 * sc, 0.34 * sc, 2.2 * sc, 8, tx, 1.1 * sc, tz, 0x78350f);
      addCylinderMesh(envGroup, 0.1, 1.45 * sc, 2.8 * sc, 10, tx, 3.0 * sc, tz, 0x166534);
      addCylinderMesh(envGroup, 0.05, 1.1 * sc, 2.3 * sc, 10, tx, 4.4 * sc, tz, 0x15803d);
    });
    addBoxMesh(envGroup, 4.4, 3.4, 4.0, 0, 1.7, -23, 0x78350f);
    addCylinderMesh(envGroup, 0.1, 3.6, 1.8, 4, 0, 4.2, -23, 0x451a03, { ry: Math.PI / 4 });
  } else if (isCity) {
    // 3D Urban / Cyber Street Skyscrapers & Streetlamps
    [
      [-6.5, -5, 4.2, 10, 5.5, 0x475569],
      [6.5, -5, 4.2, 11, 5.5, 0x334155],
      [-6.8, -14, 4.5, 13, 6.0, 0x64748b],
      [6.8, -14, 4.5, 12, 6.0, 0x475569],
    ].forEach(([bx, bz, bw, bh, bd, col]) => {
      addBoxMesh(envGroup, bw, bh, bd, bx, bh * 0.5, bz, col);
      addBoxMesh(envGroup, bw * 0.65, bh * 0.65, 0.12, bx + (bx < 0 ? bw * 0.51 : -bw * 0.51), bh * 0.55, bz, 0xfef08a, {
        emissive: 0xfacc15,
        emissiveIntensity: 0.42,
      });
    });
    addBoxMesh(envGroup, 4.6, 12.5, 4.6, 0, 6.25, -26, 0x334155);
  } else {
    // Default Western / Workshop / Market 3D Perspective Street Set
    const leftWall = isWorkshop ? 0xb47844 : 0x8d99ae;
    const rightWall = isWorkshop ? 0x92603a : 0xa47148;
    const leftRoof = isWorkshop ? 0x78350f : 0x5c4033;
    const rightRoof = isWorkshop ? 0x451a03 : 0x7f4f24;

    // Saloon / Craft Buildings + Raised Timber Boardwalks + Porch Pillars
    [
      { x: -6.4, wall: leftWall, roof: leftRoof, porchX: -4.1 },
      { x: 6.4, wall: rightWall, roof: rightRoof, porchX: 4.1 },
    ].forEach(({ x, wall, roof, porchX }) => {
      [-5.5, -14.5].forEach((zPos, bIdx) => {
        addBoxMesh(envGroup, 4.6, 5.2, 6.8, x, 2.6, zPos, wall);
        addBoxMesh(envGroup, 5.4, 0.85, 7.2, x, 5.55, zPos, roof);
        // Raised boardwalk
        addBoxMesh(envGroup, 1.8, 0.36, 7.4, porchX, 0.18, zPos, 0x9c6b3e);
        // Porch awning + posts
        addBoxMesh(envGroup, 1.9, 0.18, 7.0, porchX, 3.25, zPos, roof);
        [-2.8, 0, 2.8].forEach((dz) => {
          addBoxMesh(envGroup, 0.16, 3.0, 0.16, porchX + (x < 0 ? 0.72 : -0.72), 1.68, zPos + dz, 0x451a03);
        });
        // Warm glowing windows
        addBoxMesh(envGroup, 0.12, 1.35, 1.6, x + (x < 0 ? 2.34 : -2.34), 2.3, zPos - (bIdx === 0 ? 1.1 : -1.0), 0xfde047, {
          emissive: 0xf59e0b,
          emissiveIntensity: 0.45,
        });
      });
    });

    // Foreground & Midground Wooden Hitching Fences + Barrels
    buildWoodFence(envGroup, -4.4, -2.5, -1.6, 3);
    buildWoodFence(envGroup, 2.5, 4.4, -1.6, 3);
    addCylinderMesh(envGroup, 0.42, 0.38, 1.05, 12, -3.5, 0.525, -3.1, 0x78350f);
    addCylinderMesh(envGroup, 0.42, 0.38, 1.05, 12, 3.55, 0.525, -3.2, 0x78350f);

    if (isWorkshop) {
      // Distant Stepped Temple / Pottery Kiln Landmark
      addBoxMesh(envGroup, 5.6, 2.2, 3.8, 0, 1.1, -24, 0xd6b374);
      addBoxMesh(envGroup, 3.8, 1.8, 3.0, 0, 3.1, -24, 0xc49e5c);
      addBoxMesh(envGroup, 2.2, 1.5, 2.2, 0, 4.7, -24, 0xb45309);
    } else {
      // 3D White Frontier Church at Street Vanishing Center
      addBoxMesh(envGroup, 3.8, 4.0, 4.6, 0, 2.0, -24, 0xf5f5f4);
      addCylinderMesh(envGroup, 0.05, 2.7, 1.9, 4, 0, 4.9, -24, 0x57534e, { ry: Math.PI / 4 });
      addBoxMesh(envGroup, 1.35, 2.2, 1.35, 0, 5.6, -22.8, 0xe7e5e4);
      addCylinderMesh(envGroup, 0.03, 1.15, 2.1, 4, 0, 7.75, -22.8, 0x57534e, { ry: Math.PI / 4 });
      addBoxMesh(envGroup, 0.14, 0.95, 0.14, 0, 9.1, -22.8, 0x292524);
      addBoxMesh(envGroup, 0.65, 0.14, 0.14, 0, 9.25, -22.8, 0x292524);
      addBoxMesh(envGroup, 1.1, 1.9, 0.12, 0, 0.95, -21.68, 0x78350f);
    }

    // Distant Stepped Canyon Mesas
    addCylinderMesh(envGroup, 4.8, 6.8, 9.5, 7, -14, 4.75, -36, isNight ? 0x334155 : 0xc97a4b);
    addCylinderMesh(envGroup, 5.2, 7.6, 11.2, 7, 15, 5.6, -38, isNight ? 0x1e293b : 0xbc6d41);
  }

  const cloudTint = isNight ? 0x64748b : 0xfef3c7;
  clouds.push(buildSculptedCloud3D(envGroup, -8, 11.5, -28, 1.5, cloudTint));
  clouds.push(buildSculptedCloud3D(envGroup, 7.5, 13.0, -32, 1.85, cloudTint));
  clouds.push(buildSculptedCloud3D(envGroup, 0.5, 10.2, -35, 1.3, cloudTint));

  return { envGroup, clouds };
}

function getOrCreateSharedStage(W, H) {
  if (!canUseWebGL()) return null;
  if (sharedStageCache && sharedStageCache.W === W && sharedStageCache.H === H) {
    return sharedStageCache;
  }

  try {
    const glCanvas = document.createElement('canvas');
    glCanvas.width = W;
    glCanvas.height = H;
    const renderer = new THREE.WebGLRenderer({
      canvas: glCanvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, W / H, 0.1, 150);

    const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0xb48a5a, 0.95);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff7ed, 1.85);
    dirLight.position.set(10, 18, 12);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 55;
    dirLight.shadow.camera.left = -14;
    dirLight.shadow.camera.right = 14;
    dirLight.shadow.camera.top = 14;
    dirLight.shadow.camera.bottom = -14;
    dirLight.shadow.bias = -0.0012;
    scene.add(dirLight);

    // Pre-allocate 8 ground-anchored 2D Cartoon Plane slots (`alphaTest: 0.4`, `castShadow: true`)
    const actorSlots = Array.from({ length: 8 }, () => {
      const c2d = document.createElement('canvas');
      c2d.width = 512;
      c2d.height = 640;
      const ctx2d = c2d.getContext('2d');
      const texture = new THREE.CanvasTexture(c2d);
      texture.colorSpace = THREE.SRGBColorSpace;
      const geo = new THREE.PlaneGeometry(3.2, 4.0);
      geo.translate(0, 2.0, 0); // Anchor bottom edge strictly at ground y = 0
      const mat = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
      });
      const depthMat = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: texture,
        alphaTest: 0.4,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.customDepthMaterial = depthMat;
      mesh.visible = false;
      scene.add(mesh);
      return { c2d, ctx2d, texture, mesh };
    });

    sharedStageCache = {
      W,
      H,
      glCanvas,
      renderer,
      scene,
      camera,
      hemiLight,
      dirLight,
      actorSlots,
      activeEnvKey: '',
      envGroup: null,
      clouds: [],
    };
    return sharedStageCache;
  } catch {
    return null;
  }
}

/**
 * Renders the Lit 3D Environment + PerspectiveCamera + 2D CanvasTexture Cartoon Actors,
 * returning the compositable WebGL `<canvas>` (or `null` cleanly if WebGL is unavailable).
 */
export function renderThreeStageFrame({
  width,
  height,
  t = 0,
  sceneTheme = 'western',
  mood = 'sunset_isolation',
  cameraParams = null,
  actors = [],
} = {}) {
  if (!canUseWebGL()) return null;
  const W = Math.max(16, Number(width) || 1080);
  const H = Math.max(16, Number(height) || 1920);
  const st = getOrCreateSharedStage(W, H);
  if (!st) return null;

  const isNight = mood === 'horror' || mood === 'rainy_streetlamp' || sceneTheme === 'cosmic';
  const skyColor = isNight
    ? 0x0f172a
    : sceneTheme === 'forest'
    ? 0x38bdf8
    : sceneTheme === 'city'
    ? 0x60a5fa
    : 0x7dd3fc;
  const fogColor = isNight ? 0x1e293b : sceneTheme === 'forest' ? 0xdcfce7 : 0xfde68a;
  st.scene.background = new THREE.Color(skyColor);
  st.scene.fog = new THREE.Fog(fogColor, 18, 72);
  st.hemiLight.color.setHex(isNight ? 0x64748b : 0xbae6fd);
  st.hemiLight.groundColor.setHex(isNight ? 0x0f172a : 0xb48a5a);
  st.hemiLight.intensity = isNight ? 0.62 : 0.95;
  st.dirLight.color.setHex(isNight ? 0xcbd5e1 : 0xfff7ed);
  st.dirLight.intensity = isNight ? 0.9 : 1.9;

  const envKey = `${sceneTheme}|${mood}`;
  if (st.activeEnvKey !== envKey) {
    if (st.envGroup) {
      st.scene.remove(st.envGroup);
    }
    const built = buildBiomeEnvironmentGroup(sceneTheme, mood);
    st.envGroup = built.envGroup;
    st.clouds = built.clouds;
    st.scene.add(st.envGroup);
    st.activeEnvKey = envKey;
  }

  // Slow 3D cloud parallax drift
  st.clouds.forEach((cloud, idx) => {
    const base = idx === 0 ? -8 : idx === 1 ? 7.5 : 0.5;
    cloud.position.x = ((base + t * (0.28 + idx * 0.08) + 22) % 44) - 22;
  });

  // Drive THREE.PerspectiveCamera cleanly from computeShotCamera values
  const cp = cameraParams || {};
  const zoom = Math.max(0.6, Math.min(2.4, Number(cp.shotZoom) || 1.0));
  const pivotXNorm = ((Number(cp.pivotX) || W * 0.5) - W * 0.5) / W;
  const shakeXWorld = ((Number(cp.shakeX) || 0) / W) * 6;
  const shakeYWorld = ((Number(cp.shakeY) || 0) / H) * 6;
  const camType = String(cp.shotCam || 'wide_establishing');
  const isCloseup = camType === 'hero_closeup' || camType === 'opponent_closeup' || camType === 'impact_closeup';
  const whipOffset = Number(cp.whipPanOffset || 0) * 3.8;

  const targetX = pivotXNorm * 5.2 + shakeXWorld + whipOffset;
  const targetY = isCloseup ? 1.85 : 1.55;
  const distZ = (isCloseup ? 7.8 : 11.4) / zoom;
  // Low-angle / over-the-shoulder perspective framing for dramatic closeups
  const shoulderShift = camType === 'opponent_closeup' ? -0.45 : camType === 'hero_closeup' ? 0.35 : 0;
  const camY = (isCloseup ? 1.28 : 2.35) + shakeYWorld;

  st.camera.position.set(targetX + shoulderShift, camY, distZ);
  st.camera.lookAt(targetX, targetY, 0);
  if (Number.isFinite(Number(cp.camTiltRad)) && Math.abs(cp.camTiltRad) > 0.0005) {
    st.camera.rotateZ(Number(cp.camTiltRad));
  }

  // Render each 2D cartoon actor into its offscreen 512x640 transparent canvas & mount on 3D PlaneGeometry
  for (let i = 0; i < st.actorSlots.length; i++) {
    const slot = st.actorSlots[i];
    const actor = actors[i];
    if (!actor || typeof actor.drawIntoCanvas !== 'function') {
      slot.mesh.visible = false;
      continue;
    }
    slot.ctx2d.clearRect(0, 0, slot.c2d.width, slot.c2d.height);
    slot.ctx2d.save();
    try {
      actor.drawIntoCanvas(slot.ctx2d, slot.c2d.width, slot.c2d.height);
    } finally {
      slot.ctx2d.restore();
    }
    slot.texture.needsUpdate = true;
    const x3d = ((Number(actor.screenX) || W * 0.5) - W * 0.5) / W * 6.5;
    const y3d = Math.max(0, Number(actor.elevPx || 0) / H) * 8.0;
    const z3d = Number.isFinite(Number(actor.z3d)) ? Number(actor.z3d) : (i % 2 === 0 ? 0.15 : -0.35);
    const aScale = Math.max(0.35, Math.min(2.2, Number(actor.scaleMul) || 1.0));
    slot.mesh.position.set(x3d, y3d, z3d);
    slot.mesh.scale.set(aScale, aScale, aScale);
    slot.mesh.visible = true;
  }

  st.renderer.render(st.scene, st.camera);
  return st.glCanvas;
}
