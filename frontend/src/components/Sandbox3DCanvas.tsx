import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { StudioAsset } from '../procedural/assets/assetRegistry.js';
import type { MoodId } from '../procedural/state/moods.js';
import {
  buildThreeAssetFrom2D,
  exportThreeObjectToGlb,
  exportThreeObjectToGltfJson,
  updateThreeAssetPose,
  type ThreeRigHandles,
} from '../procedural/engine/threeBuilder.js';

export type Scene3DPreset = 'clean' | 'grid' | 'mood';

export interface Sandbox3DHandle {
  exportGlb: () => Promise<void>;
  exportGltf: () => Promise<void>;
  resetCamera: () => void;
}

interface Props {
  previewAsset: StudioAsset;
  action: string;
  recoilPulse?: number;
  autoSpin?: boolean;
  showMarkings?: boolean;
  scaleMultiplier?: number;
  scenePreset?: Scene3DPreset;
  mood?: MoodId;
  custom3dActive?: boolean;
  onRenderTiming?: (ms: number) => void;
  onError?: (err: string) => void;
}

type SceneLightConfig = {
  bg: number;
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiInt: number;
  keyColor: number;
  keyInt: number;
  rimColor: number;
  rimInt: number;
  fillColor: number;
  fillInt: number;
  groundColor: number;
  ringColor: number;
};

const CLEAN_AND_GRID_PRESETS: Record<'clean' | 'grid', SceneLightConfig> = {
  clean: {
    bg: 0x0b0e17,
    fogColor: 0x0b0e17,
    fogDensity: 0,
    hemiSky: 0xffffff,
    hemiGround: 0x1e293b,
    hemiInt: 1.15,
    keyColor: 0xfffbeb,
    keyInt: 1.95,
    rimColor: 0x93c5fd,
    rimInt: 1.1,
    fillColor: 0xe2e8f0,
    fillInt: 0.55,
    groundColor: 0x0b0e17,
    ringColor: 0xf5ce4e,
  },
  grid: {
    bg: 0x0b0e17,
    fogColor: 0x0b0e17,
    fogDensity: 0.035,
    hemiSky: 0xe2e8f0,
    hemiGround: 0x0f172a,
    hemiInt: 1.05,
    keyColor: 0xfffbeb,
    keyInt: 1.9,
    rimColor: 0x60a5fa,
    rimInt: 1.15,
    fillColor: 0x94a3b8,
    fillInt: 0.45,
    groundColor: 0x131722,
    ringColor: 0xf5ce4e,
  },
};

const MOOD_3D_CONFIGS: Record<MoodId, SceneLightConfig> = {
  forest_calm: {
    bg: 0x091614,
    fogColor: 0x0c1e1b,
    fogDensity: 0.055,
    hemiSky: 0xa7f3d0,
    hemiGround: 0x052e16,
    hemiInt: 1.05,
    keyColor: 0xd1fae5,
    keyInt: 1.8,
    rimColor: 0x34d399,
    rimInt: 1.35,
    fillColor: 0x60a5fa,
    fillInt: 0.6,
    groundColor: 0x0d211d,
    ringColor: 0x34d399,
  },
  horror: {
    bg: 0x1e1326,
    fogColor: 0x261429,
    fogDensity: 0.055,
    hemiSky: 0xfdba74,
    hemiGround: 0x31102f,
    hemiInt: 1.1,
    keyColor: 0xfb923c,
    keyInt: 2.25,
    rimColor: 0xf43f5e,
    rimInt: 1.45,
    fillColor: 0xa855f7,
    fillInt: 0.65,
    groundColor: 0x24162b,
    ringColor: 0xfb923c,
  },
  fantasy: {
    bg: 0x070919,
    fogColor: 0x090b20,
    fogDensity: 0.05,
    hemiSky: 0x38bdf8,
    hemiGround: 0x2e1065,
    hemiInt: 1.05,
    keyColor: 0x22d3ee,
    keyInt: 2.0,
    rimColor: 0xe879f9,
    rimInt: 1.8,
    fillColor: 0x818cf8,
    fillInt: 0.75,
    groundColor: 0x0d1025,
    ringColor: 0x22d3ee,
  },
  candlelit_room: {
    bg: 0x1a120b,
    fogColor: 0x23170d,
    fogDensity: 0.05,
    hemiSky: 0xfde68a,
    hemiGround: 0x29180c,
    hemiInt: 1.05,
    keyColor: 0xf59e0b,
    keyInt: 2.2,
    rimColor: 0xfbbf24,
    rimInt: 1.3,
    fillColor: 0xd97706,
    fillInt: 0.55,
    groundColor: 0x21160d,
    ringColor: 0xf59e0b,
  },
  rainy_streetlamp: {
    bg: 0x0a1322,
    fogColor: 0x0e1a2e,
    fogDensity: 0.055,
    hemiSky: 0x93c5fd,
    hemiGround: 0x0f172a,
    hemiInt: 1.0,
    keyColor: 0xfde047,
    keyInt: 2.0,
    rimColor: 0x38bdf8,
    rimInt: 1.4,
    fillColor: 0x64748b,
    fillInt: 0.55,
    groundColor: 0x111827,
    ringColor: 0x38bdf8,
  },
  sunset_isolation: {
    bg: 0x241123,
    fogColor: 0x2c1428,
    fogDensity: 0.055,
    hemiSky: 0xfdba74,
    hemiGround: 0x31102f,
    hemiInt: 1.08,
    keyColor: 0xfb923c,
    keyInt: 2.25,
    rimColor: 0xf43f5e,
    rimInt: 1.45,
    fillColor: 0xa855f7,
    fillInt: 0.6,
    groundColor: 0x24162b,
    ringColor: 0xfb923c,
  },
};

function resolve3DSceneConfig(preset: Scene3DPreset, mood: MoodId): SceneLightConfig {
  if (preset === 'mood') return MOOD_3D_CONFIGS[mood] || MOOD_3D_CONFIGS.forest_calm;
  return CLEAN_AND_GRID_PRESETS[preset] || CLEAN_AND_GRID_PRESETS.clean;
}

export const Sandbox3DCanvas = forwardRef<Sandbox3DHandle, Props>(function Sandbox3DCanvas(
  {
    previewAsset,
    action,
    recoilPulse = 0,
    autoSpin = false,
    showMarkings = true,
    scaleMultiplier = 1.0,
    scenePreset = 'clean',
    mood = 'forest_calm',
    custom3dActive = false,
    onRenderTiming,
    onError,
  },
  ref
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rigRef = useRef<ThreeRigHandles | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const markingsGroupRef = useRef<THREE.Group | null>(null);
  const groundRef = useRef<THREE.Mesh | null>(null);
  const lightsRef = useRef<{
    hemi: THREE.HemisphereLight;
    key: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    groundMat: THREE.MeshStandardMaterial;
    ringMat: THREE.MeshBasicMaterial;
  } | null>(null);
  const lastAssetKeyRef = useRef<string>('');
  const actionRef = useRef(action);
  const recoilRef = useRef(recoilPulse);
  const autoSpinRef = useRef(autoSpin);
  const showMarkingsRef = useRef(showMarkings);
  const scaleMultRef = useRef(scaleMultiplier);
  const presetRef = useRef<Scene3DPreset>(scenePreset);
  const moodRef = useRef<MoodId>(mood);
  const onRenderTimingRef = useRef(onRenderTiming);
  const onErrorRef = useRef(onError);

  actionRef.current = action;
  recoilRef.current = recoilPulse;
  autoSpinRef.current = autoSpin;
  showMarkingsRef.current = showMarkings;
  scaleMultRef.current = scaleMultiplier;
  presetRef.current = scenePreset;
  moodRef.current = mood;
  onRenderTimingRef.current = onRenderTiming;
  onErrorRef.current = onError;

  useEffect(() => {
    if (markingsGroupRef.current) {
      markingsGroupRef.current.visible =
        scenePreset === 'grid' || (Boolean(showMarkings) && scenePreset !== 'clean');
    }
  }, [showMarkings, scenePreset]);

  useEffect(() => {
    if (rigRef.current) {
      const clamped = Math.max(0.65, Math.min(1.45, Number(scaleMultiplier) || 1.0));
      rigRef.current.root.scale.setScalar(0.86 + (clamped - 1.0) * 0.35);
    }
  }, [scaleMultiplier]);

  useImperativeHandle(
    ref,
    () => ({
      exportGlb: async () => {
        const rig = rigRef.current;
        if (!rig) throw new Error('3D model is not ready yet.');
        const buffer = await exportThreeObjectToGlb(rig.root);
        const slug = String(previewAsset?.name || 'studio-asset')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'studio-asset';
        const blob = new Blob([new Uint8Array(buffer)], { type: 'model/gltf-binary' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${slug}.glb`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      },
      exportGltf: async () => {
        const rig = rigRef.current;
        if (!rig) throw new Error('3D model is not ready yet.');
        const jsonText = await exportThreeObjectToGltfJson(rig.root);
        const slug = String(previewAsset?.name || 'studio-asset')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'studio-asset';
        const blob = new Blob([jsonText], { type: 'model/gltf+json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${slug}.gltf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      },
      resetCamera: () => {
        if (cameraRef.current && controlsRef.current) {
          cameraRef.current.position.set(2.05, 1.58, 3.35);
          controlsRef.current.target.set(0, 0.96, 0);
          controlsRef.current.update();
        }
      },
    }),
    [previewAsset?.name]
  );

  useEffect(() => {
    const scene = sceneRef.current;
    const lights = lightsRef.current;
    if (!scene || !lights) return;
    const isClean = scenePreset === 'clean';
    const cfg = resolve3DSceneConfig(scenePreset, mood);
    scene.background = isClean ? null : new THREE.Color(cfg.bg);
    scene.fog = isClean ? null : new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);
    if (groundRef.current) groundRef.current.visible = !isClean;
    if (markingsGroupRef.current) {
      markingsGroupRef.current.visible =
        scenePreset === 'grid' || (Boolean(showMarkingsRef.current) && !isClean);
    }
    lights.hemi.color.setHex(cfg.hemiSky);
    lights.hemi.groundColor.setHex(cfg.hemiGround);
    lights.hemi.intensity = cfg.hemiInt;
    lights.key.color.setHex(cfg.keyColor);
    lights.key.intensity = cfg.keyInt;
    lights.rim.color.setHex(cfg.rimColor);
    lights.rim.intensity = cfg.rimInt;
    lights.fill.color.setHex(cfg.fillColor);
    lights.fill.intensity = cfg.fillInt;
    lights.groundMat.color.setHex(cfg.groundColor);
    lights.ringMat.color.setHex(cfg.ringColor);
  }, [scenePreset, mood]);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch (err) {
      onErrorRef.current?.(err instanceof Error ? err.message : 'WebGL 3D context could not initialize.');
      return;
    }

    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const initIsClean = presetRef.current === 'clean';
    const initCfg = resolve3DSceneConfig(presetRef.current, moodRef.current);
    const scene = new THREE.Scene();
    scene.background = initIsClean ? null : new THREE.Color(initCfg.bg);
    scene.fog = initIsClean ? null : new THREE.FogExp2(initCfg.fogColor, initCfg.fogDensity);
    sceneRef.current = scene;

    const w = Math.max(240, container.clientWidth);
    const h = Math.max(180, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    camera.position.set(2.05, 1.58, 3.35);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.96, 0);
    controls.minDistance = 1.2;
    controls.maxDistance = 8.5;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.update();
    controlsRef.current = controls;

    // 3-Point Scene Lighting
    const hemi = new THREE.HemisphereLight(initCfg.hemiSky, initCfg.hemiGround, initCfg.hemiInt);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(initCfg.keyColor, initCfg.keyInt);
    keyLight.position.set(2.8, 4.5, 3.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(initCfg.rimColor, initCfg.rimInt);
    rimLight.position.set(-2.6, 2.8, -3.0);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(initCfg.fillColor, initCfg.fillInt);
    fillLight.position.set(-2.4, 1.5, 2.8);
    scene.add(fillLight);

    // Pedestal Ground Disc & Grid Ring
    const groundGeo = new THREE.CircleGeometry(2.8, 48);
    const groundMat = new THREE.MeshStandardMaterial({ color: initCfg.groundColor, roughness: 0.85, metalness: 0.12 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.visible = presetRef.current !== 'clean';
    scene.add(ground);
    groundRef.current = ground;

    const markingsGroup = new THREE.Group();
    markingsGroup.visible =
      presetRef.current === 'grid' || (Boolean(showMarkingsRef.current) && presetRef.current !== 'clean');

    const ringGeo = new THREE.RingGeometry(1.18, 1.22, 64);
    const ringMat = new THREE.MeshBasicMaterial({ color: initCfg.ringColor, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.004;
    markingsGroup.add(ring);

    const grid = new THREE.GridHelper(6, 16, 0x334155, 0x1e293b);
    grid.position.y = 0.002;
    markingsGroup.add(grid);

    const axes = new THREE.AxesHelper(0.75);
    axes.position.set(0, 0.01, 0);
    markingsGroup.add(axes);

    scene.add(markingsGroup);
    markingsGroupRef.current = markingsGroup;
    lightsRef.current = { hemi, key: keyLight, rim: rimLight, fill: fillLight, groundMat, ringMat };

    const syncSize = () => {
      if (!renderer || !container) return;
      const cw = Math.max(240, container.clientWidth);
      const ch = Math.max(180, container.clientHeight);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      renderer.setSize(cw, ch, false);
    };
    syncSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
    ro?.observe(container);

    let raf = 0;
    const renderT0 = performance.now();
    const animate = (now: number) => {
      const elapsed = (now - renderT0) / 1000;
      if (rigRef.current) {
        updateThreeAssetPose(rigRef.current, actionRef.current, elapsed, recoilRef.current);
      }
      controls.autoRotate = autoSpinRef.current;
      controls.autoRotateSpeed = 2.6;
      controls.update();
      renderer?.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      controls.dispose();
      renderer?.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
        else mesh.material?.dispose();
      });
      sceneRef.current = null;
      lightsRef.current = null;
      rigRef.current = null;
      lastAssetKeyRef.current = '';
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const code3d = custom3dActive ? (previewAsset?.drawCode3D || '') : (previewAsset?.drawCode3D || '');
    const overrideArg = custom3dActive ? code3d : undefined;
    const assetKey = `${previewAsset?.id || ''}:${previewAsset?.name || ''}:${previewAsset?.drawCode?.length || 0}:${custom3dActive ? 'c3d' : 'auto'}:${code3d}:${previewAsset?.builtInKind || ''}`;
    const isSameAsset = lastAssetKeyRef.current === assetKey;
    if (isSameAsset && rigRef.current?.archetype === 'humanoid' && !custom3dActive && !code3d.trim()) {
      return;
    }

    const tStart = performance.now();
    if (rigRef.current) {
      const oldRoot = rigRef.current.root;
      scene.remove(oldRoot);
      oldRoot.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
        else mesh.material?.dispose();
      });
      rigRef.current = null;
    }

    const rig = buildThreeAssetFrom2D(previewAsset, action, overrideArg);
    if (rig.compileError) {
      onErrorRef.current?.(rig.compileError);
    } else {
      onErrorRef.current?.('');
    }
    const clampedScale = Math.max(0.65, Math.min(1.45, Number(scaleMultRef.current) || 1.0));
    rig.root.scale.setScalar(0.86 + (clampedScale - 1.0) * 0.35);
    rig.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    scene.add(rig.root);
    rigRef.current = rig;

    if (!isSameAsset && cameraRef.current && controlsRef.current) {
      if (rig.archetype === 'equipment') {
        controlsRef.current.target.set(0, 0.55, 0);
        cameraRef.current.position.set(1.2, 1.15, 2.2);
      } else {
        controlsRef.current.target.set(0, 0.92, 0);
        cameraRef.current.position.set(1.95, 1.48, 3.25);
      }
      controlsRef.current.update();
    }
    lastAssetKeyRef.current = assetKey;
    const totalMs = Math.max(1, Math.round(performance.now() - tStart));
    onRenderTimingRef.current?.(totalMs);
  }, [previewAsset, action]);

  return (
    <div
      ref={hostRef}
      className="h-full w-full cursor-grab active:cursor-grabbing"
    />
  );
});
