import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import {
  Film,
  FolderOpen,
  Maximize2,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Sliders,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { api } from '../api';
import {
  extractActionsFromDrawCode,
  PUPPET_ACTION_LIBRARY,
  PUPPET_BEARD_PRESETS,
  PUPPET_BROW_PRESETS,
  PUPPET_EYE_PRESETS,
  PUPPET_HAIR_STYLES,
  PUPPET_HATS,
  PUPPET_OUTFITS,
  PUPPET_VIEW_ANGLES,
  type StudioAsset,
} from '../procedural/assets/assetRegistry.js';
import { validateAndPatchStoryboard } from '../procedural/director/validateStoryboard.js';
import { resolveStoryboardSfx } from '../procedural/engine/sfxResolver.js';
import {
  pickBestVoiceForStory,
  type EquipmentBlueprint,
  type ForgeAssetRole,
  type StoryProposal,
  type StoryScriptPlan,
} from '../procedural/director/fallbackParser.js';
import {
  analyzeUploadedImageForForge,
  appendDatasetRecord,
  buildScriptWithAI,
  directSceneWithAI,
  discoverOllamaModels,
  forgeEquipmentWithAI,
  forgeImageToVectorCodeWithAI,
  parseDirectStoryJsonPrompt,
  proposeStoryWithAI,
  synthesizeStoryAssets,
  type UploadedImageDetection,
  type UploadedImageInfo,
} from '../procedural/director/ollamaDirector.js';
import {
  applyIncrementalManifestEdit,
  runThinkPlanCreateFixLoop,
  type ProductionManifest,
} from '../procedural/director/productionPlanner.js';
import { generateRefinedBackdrop } from '../procedural/director/imageSynth';
import { OPEN_CC0_AUDIO_PROFILES, renderMixedSceneAudio } from '../procedural/engine/audioMixer.js';
import { ProceduralSfxEngine } from '../procedural/engine/sfx.js';
import {
  buildCowboyFiveBulletsPreset,
  buildManholeRoundTrapPreset,
} from '../procedural/director/edutainmentPresets.js';
import { exportTheatreState } from '../procedural/engine/theatreBridge.js';
import { getStageMetrics, preloadHybridSceneAssets, renderAt } from '../procedural/engine/timeline.js';
import { getBiomeSetSpec, loadModelManifest, loadSetPresets, preloadSetModels } from '../procedural/engine/setBuilder.js';
import {
  checkWebCodecsSupport,
  exportProceduralMp4,
  type ExportProgress,
  type ExportQaReport,
  type TtsAudioSegment,
} from '../procedural/export/mp4Exporter.js';
import {
  applyScenePatch,
  buildStoryResetPatch,
  computeNarrationWeightedTimings,
  diffSceneState,
  getBeatAtTime,
  getBeatsForTemplate,
  rebalanceShotsWithTtsDurations,
  toggleAssetPatch,
  validateSceneContinuity,
  type MusicStyleId,
  type ProceduralSceneState,
} from '../procedural/state/sceneState.js';
import { normalizeModelQuery, resolveStoryboardModels } from '../procedural/engine/modelResolver.js';
import { registerResolvedModelTemplates, registerResolvedTextures } from '../procedural/engine/setBuilder.js';
import { tokenizeNormalized } from '../procedural/director/assetSelector.js';
import type { StudioSettings } from '../types';
import { DEFAULT_STYLE_SKILL_ID, getStyleBible } from '../procedural/state/styleBibles.js';
import {
  AiSceneDirectorSidebar,
  type DirectorChatEntry,
  type DirectorMode,
  type StoryAutomationOptions,
} from './AiSceneDirectorSidebar';
import { SceneAssetsFolderPanel } from './SceneAssetsFolderPanel';
import {
  ForgeBottomBar,
  ForgeCenterCanvas,
  ForgeTopBar,
  useForgeAssetMeta,
} from './ForgeCenterPreview';
import {
  RefineFramePreview,
  type RefineRealtimeState,
  type RefineStage,
} from './RefineFramePreview';
import {
  SlideCommitExport,
  type CompletedMp4Result,
} from './SlideCommitExport';
import { WarmTooltip } from './WarmTooltip';

interface Props {
  sceneState: ProceduralSceneState;
  assetCatalog: StudioAsset[];
  settings: StudioSettings;
  canUndo: boolean;
  aiMode?: DirectorMode;
  onAiModeChange?: (mode: DirectorMode) => void;
  messages?: DirectorChatEntry[];
  onMessagesChange?: Dispatch<SetStateAction<DirectorChatEntry[]>>;
  exportTriggerTick?: number;
  editModeTriggerTick?: number;
  editingVideoTitle?: string | null;
  onStageSizeModeChange?: (mode: StageSizeMode) => void;
  onVideoExported?: (item: {
    title: string;
    filename: string;
    orientation: '9:16' | '16:9';
    fps?: 24 | 30 | 60;
    mood: string;
    duration: number;
    sizeBytes: number;
    blob: Blob;
    sceneState: ProceduralSceneState;
    qaReport?: ExportQaReport;
  }) => void;
  onPatchScene: (
    patch: Partial<ProceduralSceneState> | Record<string, unknown>,
    recordUndo?: boolean
  ) => void;
  onUpdateSettings: (next: StudioSettings) => void;
  onUndo: () => void;
  onReset: () => void;
  onOpenLibrary: () => void;
  onOpenSandbox: (asset?: StudioAsset | null) => void;
  onSaveCustomAsset?: (
    assetInput: Partial<StudioAsset> & { name: string; drawCode: string }
  ) => StudioAsset;
  onStatusUpdate?: (info: {
    scene: 1 | 2;
    orientation: '9:16' | '16:9';
    mood: string;
    isExporting: boolean;
    exportPct: number;
  }) => void;
}

type StageSizeMode = 'm' | 'l' | 'xl';

function getStageGridClass(mode: StageSizeMode, leftCol: boolean, rightCol: boolean): string {
  if (leftCol && rightCol) return 'lg:grid-cols-[48px_minmax(0,1fr)_48px]';
  if (leftCol && !rightCol) {
    return mode === 'l'
      ? 'lg:grid-cols-[48px_minmax(0,1fr)_285px] xl:grid-cols-[48px_minmax(0,1fr)_305px]'
      : 'lg:grid-cols-[48px_minmax(0,1fr)_330px] xl:grid-cols-[48px_minmax(0,1fr)_360px]';
  }
  if (!leftCol && rightCol) {
    return mode === 'l'
      ? 'lg:grid-cols-[285px_minmax(0,1fr)_48px] xl:grid-cols-[305px_minmax(0,1fr)_48px]'
      : 'lg:grid-cols-[330px_minmax(0,1fr)_48px] xl:grid-cols-[360px_minmax(0,1fr)_48px]';
  }
  if (mode === 'l') {
    return 'lg:grid-cols-[265px_minmax(0,1fr)_265px] xl:grid-cols-[295px_minmax(0,1fr)_290px]';
  }
  return 'lg:grid-cols-[315px_minmax(0,1fr)_315px] xl:grid-cols-[360px_minmax(0,1fr)_350px] 2xl:grid-cols-[395px_minmax(0,1fr)_385px]';
}

export function ProceduralStage({
  sceneState,
  assetCatalog,
  settings,
  canUndo,
  aiMode: controlledAiMode,
  onAiModeChange,
  messages: controlledMessages,
  onMessagesChange,
  exportTriggerTick = 0,
  editModeTriggerTick = 0,
  editingVideoTitle = null,
  onStageSizeModeChange,
  onVideoExported,
  onPatchScene,
  onUpdateSettings,
  onUndo,
  onReset,
  onOpenLibrary,
  onOpenSandbox,
  onSaveCustomAsset,
  onStatusUpdate,
}: Props) {
  const [localAiMode, setLocalAiMode] = useState<DirectorMode>('story');
  const [localMessages, setLocalMessages] = useState<DirectorChatEntry[]>([]);
  const aiMode = controlledAiMode ?? localAiMode;
  const setAiMode = useCallback(
    (next: DirectorMode) => {
      if (onAiModeChange) onAiModeChange(next);
      else setLocalAiMode(next);
    },
    [onAiModeChange]
  );
  const messages = controlledMessages ?? localMessages;
  const setMessages: Dispatch<SetStateAction<DirectorChatEntry[]>> = onMessagesChange ?? setLocalMessages;
  const [directorBusy, setDirectorBusy] = useState(false);
  const [storyGenerating, setStoryGenerating] = useState(false);
  const [probingOllama, setProbingOllama] = useState(false);
  const cloudChoiceValue = useMemo(() => {
    const c = settings.providers.cloud_ai;
    if (!c?.api_key?.trim()) return '';
    const prov = c.provider || 'gemini';
    const mdl =
      c.model?.trim() ||
      (prov === 'gemini'
        ? 'gemini-2.5-flash'
        : prov === 'groq'
        ? 'llama-3.3-70b-versatile'
        : prov === 'openrouter'
        ? 'qwen/qwen-2.5-coder-32b-instruct:free'
        : 'gpt-4o-mini');
    return `cloud:${prov}:${mdl}`;
  }, [settings.providers.cloud_ai]);

  const [selectedModel, setSelectedModel] = useState(
    () =>
      settings.providers.preferred_model ||
      cloudChoiceValue ||
      settings.providers.ollama.discovered_models?.[0] ||
      ''
  );
  const prevCloudChoiceRef = useRef(cloudChoiceValue);

  useEffect(() => {
    if (settings.providers.preferred_model) return;
    if (cloudChoiceValue && cloudChoiceValue !== prevCloudChoiceRef.current) {
      setSelectedModel(cloudChoiceValue);
    } else if (!cloudChoiceValue && selectedModel.startsWith('cloud:')) {
      setSelectedModel(settings.providers.ollama.discovered_models?.[0] || '');
    }
    prevCloudChoiceRef.current = cloudChoiceValue;
  }, [cloudChoiceValue, selectedModel, settings.providers.ollama.discovered_models, settings.providers.preferred_model]);

  const handleSelectModelPersist = useCallback(
    (nextModel: string) => {
      setSelectedModel(nextModel);
      onUpdateSettings?.({
        ...settings,
        providers: {
          ...settings.providers,
          preferred_model: nextModel,
        },
      });
    },
    [onUpdateSettings, settings]
  );

  // Sidebar collapse & Stage size states
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [stageSizeMode, setStageSizeMode] = useState<StageSizeMode>('m');

  useEffect(() => {
    onStageSizeModeChange?.(stageSizeMode);
  }, [stageSizeMode, onStageSizeModeChange]);

  useEffect(() => {
    if (editModeTriggerTick > 0) {
      setAiMode('edit');
      setLeftCollapsed(false);
    }
  }, [editModeTriggerTick]);

  // Playback & View states
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [cinemaModal, setCinemaModal] = useState(false);
  const [minimalPlayerMode, setMinimalPlayerMode] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [displaySize, setDisplaySize] = useState<{ w: number; h: number }>({ w: 200, h: 356 });

  // TTS state
  const [ttsInfo, setTtsInfo] = useState<{ voice: string; duration: number } | null>(null);
  const [ttsAudioBuffer, setTtsAudioBuffer] = useState<AudioBuffer | null>(null);
  const ttsAudioBufferRef = useRef<AudioBuffer | null>(null);
  const rawVoiceBufferRef = useRef<AudioBuffer | null>(null);
  const ttsSegmentsRef = useRef<TtsAudioSegment[] | null>(null);
  const ttsEngineRef = useRef<'kokoro-82m' | 'none'>('none');
  const decodeBase64Wav = useCallback(async (audioCtx: AudioContext, b64: string) => {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return await audioCtx.decodeAudioData(bytes.buffer.slice(0));
  }, []);
  useEffect(() => {
    ttsAudioBufferRef.current = ttsAudioBuffer;
  }, [ttsAudioBuffer]);

  // MP4 Export state
  const [webCodecsNote, setWebCodecsNote] = useState('');
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [lastExportResult, setLastExportResult] = useState<CompletedMp4Result | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sfxRef = useRef<ProceduralSfxEngine | null>(null);
  const timeRef = useRef(0);
  const lastRafTsRef = useRef<number | null>(null);
  const ttsCtxRef = useRef<AudioContext | null>(null);
  const ttsGainRef = useRef<GainNode | null>(null);
  const ttsSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const lastSpokenCueRef = useRef<number>(-1);
  const exportAbortRef = useRef<AbortController | null>(null);
  const latestManifestRef = useRef<ProductionManifest | null>(null);
  const generationSessionIdRef = useRef(0);
  const proposalSessionIdRef = useRef(0);

  // Refine Frame realtime progression + ChatGPT / reference backdrop state
  const [referenceImageUrl, setReferenceImageUrl] = useState('');
  const [refineOverlayOpen, setRefineOverlayOpen] = useState(false);
  const [generatingImage, setGeneratingImage] = useState(false);
  const [pipelinePhase, setPipelinePhase] = useState<RefineRealtimeState | null>(null);
  const [directorStage, setDirectorStage] = useState<RefineStage>('thinking');
  const [forgedPreviewAsset, setForgedPreviewAsset] = useState<StudioAsset | null>(null);
  const [forgeAction, setForgeAction] = useState<string>('idle');
  const [forgeShowDummy, setForgeShowDummy] = useState(false);
  const [forgeRecoilTick, setForgeRecoilTick] = useState(0);
  const [renderDiag, setRenderDiag] = useState<{ mode: '3D' | '2D'; reason: string; preset?: string; modelCount?: number }>({
    mode: '3D',
    reason: '',
    preset: '',
    modelCount: 0,
  });
  const [threeDiag, setThreeDiag] = useState<Record<string, unknown> | null>(null);
  const [kokoroOfflineBanner, setKokoroOfflineBanner] = useState<string>('');
  const forgeMeta = useForgeAssetMeta(forgedPreviewAsset, forgeShowDummy);
  const showForgeSandbox = Boolean(
    aiMode === 'forge' &&
      forgedPreviewAsset &&
      !directorBusy &&
      !isExporting &&
      !pipelinePhase?.active
  );
  const refineAbortRef = useRef<AbortController | null>(null);

  const isBlankStage = useMemo(() => {
    const shots = Array.isArray(sceneState.sceneShots) ? sceneState.sceneShots : [];
    const enabledCount = Array.isArray(sceneState.enabledAssetIds) ? sceneState.enabledAssetIds.length : 0;
    return (
      !String(sceneState.storyTitle || '').trim() &&
      enabledCount === 0 &&
      !sceneState.hasHorse &&
      !sceneState.hasDog &&
      !sceneState.hasLantern &&
      !sceneState.hasBackpack &&
      !sceneState.hasDroppedGear &&
      shots.length === 0 &&
      (!Array.isArray(sceneState.captions) || sceneState.captions.length === 0) &&
      (!sceneState.creatureType || sceneState.creatureType === 'auto') &&
      !sceneState.twoFriendsMode
    );
  }, [sceneState]);

  if (!sfxRef.current) {
    sfxRef.current = new ProceduralSfxEngine();
  }

  const metrics = useMemo(() => getStageMetrics(sceneState.orientation), [sceneState.orientation]);

  const drawAllCanvases = useCallback(
    (seconds: number, allowAudio: boolean) => {
      const mainCanvas = canvasRef.current;
      const mainCtx = mainCanvas?.getContext('2d', { alpha: false });
      if (mainCanvas && mainCtx) {
        try {
          renderAt(
            mainCtx,
            mainCanvas.width,
            mainCanvas.height,
            seconds,
            sceneState,
            allowAudio,
            allowAudio && !ttsAudioBufferRef.current ? sfxRef.current : null,
            assetCatalog
          );
          const nextDiag = (sceneState as unknown as {
            __renderDiag?: { mode: '3D' | '2D'; reason: string; preset?: string; modelCount?: number };
            __threeDiag?: Record<string, unknown> | null;
          }).__renderDiag;
          if (
            nextDiag &&
            (nextDiag.mode !== renderDiag.mode ||
              nextDiag.reason !== renderDiag.reason ||
              nextDiag.preset !== renderDiag.preset ||
              nextDiag.modelCount !== renderDiag.modelCount)
          ) {
            setRenderDiag(nextDiag);
          }
          const nextThreeDiag = (sceneState as unknown as {
            __threeDiag?: {
              shotActors?: number;
              resolvedShotTheme?: string;
              three?: { sceneTheme?: string; mood?: string; envVisible?: number; actors?: number; useComposer?: boolean; glError?: number } | null;
            } | null;
          }).__threeDiag;
          const sigOf = (d: typeof nextThreeDiag | Record<string, unknown> | null | undefined) => {
            const x = d as typeof nextThreeDiag;
            return x
              ? `${x.shotActors ?? 0}|${x.resolvedShotTheme || ''}|${x.three?.sceneTheme || ''}|${x.three?.mood || ''}|${x.three?.envVisible ?? 0}|${x.three?.actors ?? 0}|${x.three?.useComposer ?? ''}|${x.three?.glError ?? 0}`
              : '';
          };
          if (nextThreeDiag && sigOf(nextThreeDiag) !== sigOf(threeDiag)) {
            setThreeDiag(nextThreeDiag);
          }
        } catch (err) {
          console.error('[ProceduralStage] renderAt error:', err);
        }
      }

      if (cinemaModal && modalCanvasRef.current) {
        const mCanvas = modalCanvasRef.current;
        if (mCanvas.width !== metrics.width || mCanvas.height !== metrics.height) {
          mCanvas.width = metrics.width;
          mCanvas.height = metrics.height;
        }
        const mCtx = mCanvas.getContext('2d', { alpha: false });
        if (mCtx) {
          try {
            renderAt(mCtx, mCanvas.width, mCanvas.height, seconds, sceneState, false, null, assetCatalog);
          } catch (err) {
            console.error('[ProceduralStage] modal renderAt error:', err);
          }
        }
      }
    },
    [sceneState, assetCatalog, cinemaModal, metrics.width, metrics.height]
  );

  // Expose deterministic time-scrubbing hook for browser inspection & frame-accurate QA
  useEffect(() => {
    const win = window as unknown as { renderAtTime?: (seconds: number) => void };
    win.renderAtTime = (seconds: number) => {
      const clamped = Math.max(0, Math.min(sceneState.duration, Number(seconds) || 0));
      timeRef.current = clamped;
      setCurrentTime(clamped);
      drawAllCanvases(clamped, false);
    };
    return () => {
      delete win.renderAtTime;
    };
  }, [sceneState.duration, drawAllCanvases]);

  // Measure center viewport edge-to-edge (zero outer dead padding; M/L/XL expand room via sidebar widths & chrome density)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const computeSize = () => {
      const boxW = Math.max(140, el.clientWidth);
      const boxH = Math.max(140, el.clientHeight);
      const aspect = metrics.width / metrics.height;

      let fitW = boxW;
      let fitH = fitW / aspect;
      if (fitH > boxH) {
        fitH = boxH;
        fitW = fitH * aspect;
      }

      const nextW = Math.max(120, Math.floor(fitW));
      const nextH = Math.max(120, Math.floor(fitH));

      setDisplaySize((prev) =>
        Math.abs(prev.w - nextW) >= 2 || Math.abs(prev.h - nextH) >= 2
          ? { w: nextW, h: nextH }
          : prev
      );
    };

    computeSize();
    const ro = new ResizeObserver(computeSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [metrics.width, metrics.height, stageSizeMode, leftCollapsed, rightCollapsed, minimalPlayerMode]);

  useEffect(() => {
    let cancelled = false;
    checkWebCodecsSupport(metrics.width, metrics.height, sceneState.fps).then((res) => {
      if (!cancelled) setWebCodecsNote(res.supported ? '' : res.reason);
    });
    return () => {
      cancelled = true;
    };
  }, [metrics.width, metrics.height, sceneState.fps]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas && (canvas.width !== metrics.width || canvas.height !== metrics.height)) {
      canvas.width = metrics.width;
      canvas.height = metrics.height;
    }
    drawAllCanvases(timeRef.current, false);
  }, [metrics.width, metrics.height, drawAllCanvases]);

  // Redraw stage cleanly as soon as any generated/reference backdrop decodes
  useEffect(() => {
    const url = sceneState.backdropImageUrl;
    if (!url) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) drawAllCanvases(timeRef.current, false);
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [sceneState.backdropImageUrl, drawAllCanvases]);

  // Preload & decode uploaded backdrop image layers & depth maps cleanly for live viewport
  useEffect(() => {
    if (!Array.isArray(sceneState.imageLayers) || sceneState.imageLayers.length === 0) return;
    let cancelled = false;
    void preloadHybridSceneAssets(sceneState).then(() => {
      if (!cancelled) drawAllCanvases(timeRef.current, false);
    });
    return () => {
      cancelled = true;
    };
  }, [sceneState.imageLayers, drawAllCanvases]);

  // Preload CC0 GLB 3D set models before preview so renderAt(t) stays synchronous
  useEffect(() => {
    let cancelled = false;
    const specs = [
      (sceneState as any).setSpec || getBiomeSetSpec(sceneState.sceneTheme || 'western', sceneState.mood || 'day'),
      ...(Array.isArray(sceneState.sceneShots) ? sceneState.sceneShots.map((s: any) => s?.setSpec).filter(Boolean) : []),
    ];
    void Promise.all([loadModelManifest(), loadSetPresets()])
      .then(() => preloadSetModels(specs))
      .then((n) => {
        if (!cancelled && n > 0) drawAllCanvases(timeRef.current, false);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sceneState.sceneTheme, sceneState.mood, sceneState.sceneShots, drawAllCanvases]);

  // Transition AI Director state cleanly from Thinking -> Halftone Dot Matrix in real time
  useEffect(() => {
    if (!directorBusy) {
      setDirectorStage('thinking');
      return;
    }
    setDirectorStage('thinking');
    const timer = window.setTimeout(() => {
      setDirectorStage('dot_matrix');
    }, 650);
    return () => window.clearTimeout(timer);
  }, [directorBusy]);

  const sleepWithAbort = (ms: number, signal: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        reject(new DOMException('Cancelled', 'AbortError'));
        return;
      }
      const tid = window.setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        window.clearTimeout(tid);
        reject(new DOMException('Cancelled', 'AbortError'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });

  const handleStopRealtime = useCallback(() => {
    if (isExporting && exportAbortRef.current) {
      exportAbortRef.current.abort();
    }
    if (refineAbortRef.current) {
      refineAbortRef.current.abort();
      refineAbortRef.current = null;
    }
    setPipelinePhase(null);
    setGeneratingImage(false);
    setStoryGenerating(false);
    setDirectorBusy(false);
  }, [isExporting]);

  const handleReplayRefineStages = useCallback(async () => {
    refineAbortRef.current?.abort();
    const ac = new AbortController();
    refineAbortRef.current = ac;
    try {
      setPipelinePhase({
        active: true,
        stage: 'thinking',
        headline: 'Thinking',
        subtext: 'Preparing progressive visual synthesis passes — hang tight.',
        progressPct: 14,
        canStop: true,
      });
      await sleepWithAbort(420, ac.signal);

      setPipelinePhase({
        active: true,
        stage: 'dot_matrix',
        headline: 'Thinking',
        subtext: 'Generating a more detailed image — hang tight.',
        progressPct: 42,
        canStop: true,
      });
      await sleepWithAbort(620, ac.signal);

      setPipelinePhase({
        active: true,
        stage: 'coarse_blur',
        headline: 'Coarse Spatial Pass',
        subtext: 'Resolving lighting gradient, horizon silhouette & depth layers...',
        progressPct: 72,
        canStop: true,
      });
      await sleepWithAbort(520, ac.signal);

      setPipelinePhase({
        active: true,
        stage: 'detail_refine',
        headline: 'Detail Refine',
        subtext: 'Sharpening atmospheric edges & syncing with stage viewport...',
        progressPct: 92,
        canStop: true,
      });
      await sleepWithAbort(420, ac.signal);

      setPipelinePhase({
        active: true,
        stage: 'complete',
        headline: 'Refined',
        subtext: 'Stage preview crisp and synchronized.',
        progressPct: 100,
      });
      await sleepWithAbort(260, ac.signal);
    } catch {
      // Aborted by user
    } finally {
      if (refineAbortRef.current === ac) refineAbortRef.current = null;
      setPipelinePhase(null);
    }
  }, []);

  const handleAttachReference = useCallback(
    async (dataUrl: string) => {
      setReferenceImageUrl(dataUrl);
      onPatchScene({ backdropImageUrl: dataUrl }, true);
      await handleReplayRefineStages();
    },
    [onPatchScene, handleReplayRefineStages]
  );

  const handleGenerateRefineImage = useCallback(
    async (promptText: string) => {
      if (generatingImage) return;
      refineAbortRef.current?.abort();
      const ac = new AbortController();
      refineAbortRef.current = ac;
      setGeneratingImage(true);

      const openAiKey = settings.providers.openai?.api_key?.trim() || '';
      const openAiModel = settings.providers.openai?.image_model || 'gpt-image-1';
      const usedModelLabel = openAiKey ? `ChatGPT ${openAiModel}` : 'Studio Procedural Synth';

      try {
        setPipelinePhase({
          active: true,
          stage: 'thinking',
          headline: 'Thinking',
          subtext: `Interpreting prompt for ${usedModelLabel} — hang tight.`,
          progressPct: 15,
          canStop: true,
        });
        await sleepWithAbort(280, ac.signal);

        setPipelinePhase({
          active: true,
          stage: 'dot_matrix',
          headline: 'Thinking',
          subtext: openAiKey
            ? `Generating a more detailed image via ${openAiModel} — hang tight.`
            : 'Generating a more detailed atmospheric frame — hang tight.',
          progressPct: 45,
          canStop: true,
        });

        const result = await generateRefinedBackdrop({
          prompt: promptText,
          sceneState,
          referenceImageDataUrl: referenceImageUrl || undefined,
          openAiKey,
          openAiModel,
        });

        if (ac.signal.aborted) return;

        if (result.dataUrl) {
          onPatchScene({ backdropImageUrl: result.dataUrl }, true);
        }

        setPipelinePhase({
          active: true,
          stage: 'coarse_blur',
          headline: 'Coarse Spatial Pass',
          subtext: 'Blending generated visual onto fixed stage frame...',
          progressPct: 76,
          canStop: true,
        });
        await sleepWithAbort(380, ac.signal);

        setPipelinePhase({
          active: true,
          stage: 'detail_refine',
          headline: 'Detail Refine',
          subtext: 'Final sharpness pass & realtime parallax alignment...',
          progressPct: 94,
          canStop: true,
        });
        await sleepWithAbort(340, ac.signal);
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          setMessages((prev) => [
            ...prev,
            {
              id: `img-err-${Date.now()}`,
              role: 'assistant',
              mode: 'story',
              source: 'system',
              text: `Image generation failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
            },
          ]);
        }
      } finally {
        if (refineAbortRef.current === ac) refineAbortRef.current = null;
        setPipelinePhase(null);
        setGeneratingImage(false);
      }
    },
    [
      generatingImage,
      settings.providers.openai?.api_key,
      settings.providers.openai?.image_model,
      sceneState,
      referenceImageUrl,
      onPatchScene,
      setMessages,
    ]
  );

  const effectiveRefineRealtime: RefineRealtimeState = useMemo(() => {
    // Never cover the live Stage preview during background MP4 export; show a non-blocking corner pill instead.
    if (pipelinePhase && pipelinePhase.active) {
      return pipelinePhase;
    }
    if (directorBusy) {
      return {
        active: true,
        stage: directorStage,
        headline: 'Thinking',
        subtext:
          aiMode === 'story'
            ? 'Generating a more detailed story script — hang tight.'
            : aiMode === 'forge'
            ? 'Designing procedural asset geometry — hang tight.'
            : 'Applying choreography & shot edits — hang tight.',
        canStop: true,
      };
    }
    return {
      active: false,
      stage: isBlankStage
        ? sceneState.backdropImageUrl || referenceImageUrl
          ? 'complete'
          : 'idle'
        : 'complete',
      headline: 'Refine Frame',
      subtext: 'Synced cleanly with realtime viewport.',
    };
  }, [
    isExporting,
    exportProgress,
    pipelinePhase,
    directorBusy,
    directorStage,
    aiMode,
    isBlankStage,
    sceneState.backdropImageUrl,
    referenceImageUrl,
  ]);

  const ttsPlayTokenRef = useRef<number>(0);

  const stopTtsPlayback = useCallback(() => {
    ttsPlayTokenRef.current += 1;
    if (ttsSourceRef.current) {
      try {
        ttsSourceRef.current.stop();
        ttsSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      ttsSourceRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    lastSpokenCueRef.current = -1;
  }, []);

  const speakCueFallback = useCallback((text: string, voiceId: string, slotDurSec = 3.2) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices();
      const enVoices = voices.filter((v) => /en/i.test(v.lang));
      const isFemale = voiceId.toLowerCase().includes('aria') || voiceId.toLowerCase().includes('ava') || voiceId.toLowerCase().includes('sonia');
      const isUk = voiceId.includes('en-GB');
      const maleRx = /\b(andrew|brian|christopher|eric|steffan|guy|david|mark|ravi|prabhat|george|ryan|daniel|alex|arthur|thomas|oliver|william|james|male)\b/i;
      const femaleRx = /\b(zira|heera|hazel|susan|aria|jenny|sara|emma|ava|sonia|libby|neerja|natasha|catherine|female)\b|^google us english$/i;
      const matched =
        (isFemale
          ? enVoices.find((v) => femaleRx.test(v.name))
          : enVoices.find((v) => isUk && /google uk english male/i.test(v.name)) ||
            enVoices.find((v) => /google uk english male/i.test(v.name)) ||
            enVoices.find((v) => maleRx.test(v.name) && !femaleRx.test(v.name)) ||
            enVoices.find((v) => !femaleRx.test(v.name))) ||
        enVoices[0] ||
        voices[0];
      if (matched) utter.voice = matched;
      const words = text.trim().split(/\s+/).length;
      const fittedRate = Math.max(1.0, Math.min(1.36, (words / 2.35) / Math.max(1.2, slotDurSec - 0.2)));
      utter.pitch = isFemale ? 1.1 : 0.78;
      utter.rate = fittedRate;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore browser speech errors
    }
  }, []);

  const startTtsPlaybackAt = useCallback(
    (offsetSec: number) => {
      stopTtsPlayback();
      const buf = ttsAudioBufferRef.current;
      if (!buf || sfxMuted || offsetSec >= buf.duration) return;
      const token = ttsPlayTokenRef.current;
      isPlayingRef.current = true;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!ttsCtxRef.current) ttsCtxRef.current = new AudioCtx();
        const actx = ttsCtxRef.current;
        if (!ttsGainRef.current) {
          ttsGainRef.current = actx.createGain();
          ttsGainRef.current.connect(actx.destination);
        }
        ttsGainRef.current.gain.value = sfxMuted ? 0 : 1;
        const launch = () => {
          if (!isPlayingRef.current || ttsPlayTokenRef.current !== token) return;
          const activeBuf = ttsAudioBufferRef.current;
          if (!activeBuf || offsetSec >= activeBuf.duration) return;
          const src = actx.createBufferSource();
          src.buffer = activeBuf;
          src.connect(ttsGainRef.current || actx.destination);
          src.onended = () => {
            if (ttsSourceRef.current === src) {
              ttsSourceRef.current = null;
            }
          };
          src.start(0, Math.max(0, offsetSec));
          ttsSourceRef.current = src;
        };
        if (actx.state === 'suspended') {
          void actx.resume().then(launch).catch(() => {});
        } else {
          launch();
        }
      } catch {
        // ignore
      }
    },
    [sfxMuted, stopTtsPlayback]
  );

  useEffect(() => {
    if (ttsGainRef.current) {
      ttsGainRef.current.gain.value = sfxMuted ? 0 : 1;
    }
    if (sfxMuted) {
      stopTtsPlayback();
    } else if (isPlayingRef.current && !ttsSourceRef.current && ttsAudioBufferRef.current) {
      startTtsPlaybackAt(timeRef.current);
    }
  }, [sfxMuted, stopTtsPlayback, startTtsPlaybackAt]);

  useEffect(() => {
    return () => {
      stopTtsPlayback();
      exportAbortRef.current?.abort();
    };
  }, [stopTtsPlayback]);

  useEffect(() => {
    return () => {
      if (lastExportResult) URL.revokeObjectURL(lastExportResult.url);
    };
  }, [lastExportResult]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    if (!isPlaying) {
      lastRafTsRef.current = null;
      stopTtsPlayback();
      return;
    }

    let rafId = 0;
    const step = (ts: number) => {
      if (lastRafTsRef.current === null) lastRafTsRef.current = ts;
      const dt = Math.min(0.1, Math.max(0, (ts - lastRafTsRef.current) / 1000));
      lastRafTsRef.current = ts;

      let nextT = timeRef.current + dt * sceneState.speedMultiplier;
      const dur = sceneState.duration;

      if (nextT >= dur) {
        if (loopEnabled) {
          nextT = 0;
          sfxRef.current?.resetAtTime(0);
          startTtsPlaybackAt(0);
        } else {
          nextT = dur;
          isPlayingRef.current = false;
          stopTtsPlayback();
          setIsPlaying(false);
        }
      }

      timeRef.current = nextT;
      setCurrentTime(nextT);
      drawAllCanvases(nextT, true);

      // Preview uses Kokoro-82M exclusively (no Edge-TTS / Web Speech fallback)

      if (nextT < dur || loopEnabled) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, loopEnabled, sfxMuted, ttsInfo, sceneState.speedMultiplier, sceneState.duration, sceneState.ttsText, sceneState.captions, sceneState.voiceCues, sceneState.ttsVoice, drawAllCanvases, startTtsPlaybackAt, stopTtsPlayback, speakCueFallback]);

  const seekTo = useCallback(
    (seconds: number, resumePlay = false) => {
      const clamped = Math.max(0, Math.min(sceneState.duration, seconds));
      isPlayingRef.current = false;
      setIsPlaying(false);
      stopTtsPlayback();
      timeRef.current = clamped;
      setCurrentTime(clamped);
      sfxRef.current?.resetAtTime(clamped);
      drawAllCanvases(clamped, false);
      if (resumePlay) {
        sfxRef.current?.unlock();
        isPlayingRef.current = true;
        setIsPlaying(true);
        startTtsPlaybackAt(clamped);
      }
    },
    [sceneState.duration, drawAllCanvases, startTtsPlaybackAt, stopTtsPlayback]
  );

  const lastReportedStatusKeyRef = useRef('');
  useEffect(() => {
    if (!onStatusUpdate) return;
    const beat = getBeatAtTime(currentTime);
    const exportPct = exportProgress?.pct ?? 0;
    const nextKey = `${beat.scene}|${sceneState.orientation}|${sceneState.mood}|${isExporting ? 1 : 0}|${exportPct}`;
    if (lastReportedStatusKeyRef.current === nextKey) return;
    lastReportedStatusKeyRef.current = nextKey;
    onStatusUpdate({
      scene: beat.scene,
      orientation: sceneState.orientation,
      mood: sceneState.mood,
      isExporting,
      exportPct,
    });
  }, [currentTime, sceneState.orientation, sceneState.mood, isExporting, exportProgress?.pct, onStatusUpdate]);

  const togglePlay = () => {
    if (isExporting) return;
    sfxRef.current?.unlock();
    if (isPlaying) {
      isPlayingRef.current = false;
      setIsPlaying(false);
      stopTtsPlayback();
    } else if (timeRef.current >= sceneState.duration - 0.02) {
      seekTo(0, true);
    } else {
      sfxRef.current?.resetAtTime(timeRef.current);
      isPlayingRef.current = true;
      setIsPlaying(true);
      if (ttsAudioBufferRef.current) {
        startTtsPlaybackAt(timeRef.current);
      } else if (sceneState.ttsText?.trim()) {
        // Synthesize Kokoro preview audio on demand if user pressed Play before buffer existed
        const kokoroVoice =
          sceneState.ttsVoice === 'am_adam' || sceneState.ttsVoice === 'bm_george'
            ? sceneState.ttsVoice
            : 'am_michael';
        void api
          .synthesizeKokoroBundle({
            text: sceneState.ttsText,
            voice: kokoroVoice,
            speed: settings.render_defaults.tts_speed ?? 1.15,
          })
          .then(async (bundle) => {
            if (!isPlayingRef.current) return;
            const AudioCtx =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!AudioCtx) return;
            if (!ttsCtxRef.current) ttsCtxRef.current = new AudioCtx();
            const buf = await decodeBase64Wav(ttsCtxRef.current, bundle.wavBase64);
            ttsAudioBufferRef.current = buf;
            setTtsAudioBuffer(buf);
            if (isPlayingRef.current) startTtsPlaybackAt(timeRef.current);
          })
          .catch(() => {});
      }
    }
  };

  const handleExportMp4 = useCallback(
    async (
      overrideOrientation?: '9:16' | '16:9',
      autoDownload = false,
      overrideState?: ProceduralSceneState,
      overrideAudioBuffer?: AudioBuffer | null
    ) => {
      if (isExporting) return;
      const exportStateBase = overrideState || sceneState;
      const savedTheatre = exportStateBase.cinemaKeyframesEnabled ? exportTheatreState() : null;
      const baseState = savedTheatre ? { ...exportStateBase, theatreState: savedTheatre } : exportStateBase;
      const exportOrientation = overrideOrientation || baseState.orientation;
      const exportState =
        exportOrientation !== baseState.orientation
          ? { ...baseState, orientation: exportOrientation }
          : baseState;
      const exportMetrics = getStageMetrics(exportOrientation);

      // Keep the live Stage preview playing/visible while rendering in background to Gallery
      setExportError('');
      setLastExportResult((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return null;
      });
      setIsExporting(true);
      setExportProgress({
        frame: 0,
        totalFrames: exportState.duration * exportState.fps,
        pct: 0,
        width: exportMetrics.width,
        height: exportMetrics.height,
        stage: `Initializing WebCodecs (${exportOrientation})...`,
      });

      const abortController = new AbortController();
      exportAbortRef.current = abortController;

      try {
        const preMixed = ttsEngineRef.current === 'kokoro-82m' && !overrideAudioBuffer ? ttsAudioBufferRef.current : null;
        let rawVoiceForExport = overrideAudioBuffer ?? (ttsEngineRef.current === 'kokoro-82m' ? rawVoiceBufferRef.current : null);
        let segsForExport = ttsEngineRef.current === 'kokoro-82m' && !overrideAudioBuffer ? ttsSegmentsRef.current : null;
        let finalExportState = validateAndPatchStoryboard(exportState, { strictWordPacing: true }).state;
        const cueSourceList =
          Array.isArray(finalExportState.voiceCues) && finalExportState.voiceCues.length > 0
            ? finalExportState.voiceCues
            : null;
        const hasSpokenScript = Boolean(cueSourceList?.length || finalExportState.ttsText?.trim());
        // Strict Commercial-Safe Final Export: use local Apache-2.0 Kokoro-82M + Faster-Whisper (NO edge-tts or speechSynthesis)
        if (!preMixed && !rawVoiceForExport && (!segsForExport || segsForExport.length === 0) && hasSpokenScript) {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!AudioCtx) {
            throw new Error('Web Audio API is required for Kokoro-82M voiceover decoding.');
          }
          if (!ttsCtxRef.current) ttsCtxRef.current = new AudioCtx();
          setExportProgress((prev) =>
            prev ? { ...prev, pct: 4, stage: 'Synthesizing Kokoro-82M Voiceover + Faster-Whisper word sync...' } : prev
          );
          const kokoroPreset =
            finalExportState.ttsVoice === 'am_adam' || finalExportState.ttsVoice === 'bm_george'
              ? finalExportState.ttsVoice
              : finalExportState.ttsVoice === 'en-GB-RyanNeural'
              ? 'bm_george'
              : finalExportState.ttsVoice === 'en-US-GuyNeural'
              ? 'am_adam'
              : 'am_michael';
          const bundle = await api.synthesizeKokoroBundle({
            text: finalExportState.ttsText || '',
            voice: kokoroPreset,
            speed: settings.render_defaults.tts_speed ?? 1.15,
            cues: cueSourceList ? cueSourceList.map((vc) => ({ start: vc.start, end: vc.end, text: vc.text, voice: kokoroPreset })) : undefined,
          });
          rawVoiceForExport = await decodeBase64Wav(ttsCtxRef.current, bundle.wavBase64);
          if (Array.isArray(bundle.cueTimings) && bundle.cueTimings.length > 0) {
            segsForExport = await Promise.all(
              bundle.cueTimings.map(async (ct) => {
                const buf = await decodeBase64Wav(ttsCtxRef.current!, ct.wavBase64);
                return { buffer: buf, start: ct.start, end: ct.end, trimStart: 0, trimDur: buf.duration };
              })
            );
            finalExportState = {
              ...finalExportState,
              ttsVoice: bundle.voice,
              wordTimings: bundle.wordTimings || [],
              voiceCues: bundle.cueTimings.map((ct) => ({
                start: ct.start,
                end: ct.end,
                text: ct.text,
                speaker: 'narrator' as const,
              })),
            };
          } else {
            finalExportState = {
              ...finalExportState,
              ttsVoice: bundle.voice,
              wordTimings: bundle.wordTimings || [],
            };
          }
          finalExportState = validateAndPatchStoryboard(finalExportState, { strictWordPacing: true }).state;
          ttsEngineRef.current = 'kokoro-82m';
          rawVoiceBufferRef.current = rawVoiceForExport;
          ttsSegmentsRef.current = segsForExport;
        }

        const result = await exportProceduralMp4({
          state: finalExportState,
          ttsAudioBuffer: rawVoiceForExport,
          ttsSegments: segsForExport,
          preMixedAudioBuffer: preMixed,
          assetCatalog,
          onProgress: (prog) => setExportProgress(prog),
          signal: abortController.signal,
        });

        const url = URL.createObjectURL(result.blob);
        setLastExportResult({
          url,
          filename: result.filename,
          hasAudio: result.hasAudio,
          sizeBytes: result.blob.size,
          width: result.width,
          height: result.height,
          orientation: exportOrientation,
          qaReport: result.qaReport,
        });

        onVideoExported?.({
          title: exportState.storyTitle || result.filename,
          filename: result.filename,
          orientation: exportOrientation,
          fps: exportState.fps,
          mood: exportState.mood,
          duration: exportState.duration,
          sizeBytes: result.blob.size,
          blob: result.blob,
          sceneState: exportState,
          qaReport: result.qaReport,
        });

        if (autoDownload) {
          const link = document.createElement('a');
          link.href = url;
          link.download = result.filename;
          link.click();
        }

        if (!sfxMuted) {
          sfxRef.current?.playLiftChime(exportState.mood);
        }

        if (
          exportState.storyTitle ||
          (Array.isArray(exportState.sceneShots) && exportState.sceneShots.length > 0) ||
          exportState.ttsText?.trim()
        ) {
          void appendDatasetRecord({
            kind: 'story_export',
            prompt: exportState.storyTitle || exportState.ttsText?.slice(0, 180) || 'Story Export',
            blueprint: {
              orientation: exportOrientation,
              mood: exportState.mood,
              storyTemplate: exportState.storyTemplate,
              sceneTheme: exportState.sceneTheme,
              duration: exportState.duration,
              fps: exportState.fps,
              enabledAssetIds: exportState.enabledAssetIds,
              customAssetActions: exportState.customAssetActions || {},
            },
            output: {
              storyTitle: exportState.storyTitle,
              narrationScript: exportState.ttsText,
              sceneShots: exportState.sceneShots || [],
              captions: exportState.captions || [],
            },
          });
        }

        setExportProgress((prev) =>
          prev
            ? {
                ...prev,
                pct: 100,
                stage: result.reusedLockedShots
                  ? `Exported MP4 (${result.reusedLockedShots} locked shot${result.reusedLockedShots > 1 ? 's' : ''} cached)!`
                  : result.hasAudio
                  ? 'Exported MP4 with Kokoro-82M + Whisper & CC0 SFX!'
                  : 'Exported MP4 complete!',
              }
            : null
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setExportError('Export cancelled.');
        } else {
          setExportError(err instanceof Error ? err.message : 'MP4 export failed.');
        }
        setExportProgress(null);
      } finally {
        exportAbortRef.current = null;
        setIsExporting(false);
      }
    },
    [assetCatalog, isExporting, onVideoExported, sceneState, sfxMuted, stopTtsPlayback]
  );

  useEffect(() => {
    if (exportTriggerTick > 0) void handleExportMp4();
  }, [exportTriggerTick, handleExportMp4]);

  const handleSelectSizeMode = (sz: StageSizeMode) => {
    setStageSizeMode(sz);
    if (sz === 'xl') {
      setLeftCollapsed(true);
      setRightCollapsed(true);
    } else {
      setLeftCollapsed(false);
      setRightCollapsed(false);
    }
  };

  const handleProbeOllama = useCallback(async () => {
    setProbingOllama(true);
    const baseUrl = settings.providers.ollama.base_url || 'http://localhost:11434';
    const res = await discoverOllamaModels(baseUrl, 28000);
    setProbingOllama(false);
    if (res.online) {
      setSelectedModel((prev) => {
        if (prev && prev.startsWith('cloud:') && cloudChoiceValue) return prev;
        if (prev && res.models.includes(prev)) return prev;
        return cloudChoiceValue || res.models[0] || '';
      });
      onUpdateSettings({
        ...settings,
        providers: {
          ...settings.providers,
          ollama: {
            base_url: baseUrl,
            enabled: true,
            discovered_models: res.models,
            daemon_running: true,
          },
        },
      });
    } else {
      setSelectedModel((prev) => (prev && prev.startsWith('cloud:') && cloudChoiceValue ? prev : cloudChoiceValue || ''));
      onUpdateSettings({
        ...settings,
        providers: {
          ...settings.providers,
          ollama: {
            base_url: baseUrl,
            enabled: true,
            discovered_models: [],
            daemon_running: false,
          },
        },
      });
    }
  }, [cloudChoiceValue, onUpdateSettings, settings]);

  useEffect(() => {
    void handleProbeOllama();
    // Auto-detect actually installed local Ollama models on initial Studio mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSendPrompt = async (
    promptText: string,
    activeMode: DirectorMode,
    promptOpts?: {
      forgeRole?: ForgeAssetRole;
      attachedImage?: UploadedImageInfo | null;
      imageDetection?: UploadedImageDetection | null;
    }
  ) => {
    const userMsg: DirectorChatEntry = {
      id: `u-${Date.now()}`,
      role: 'user',
      mode: activeMode,
      text: promptText,
    };
    setMessages((prev) => [...prev, userMsg]);
    setDirectorBusy(true);

    const ollamaBaseUrl = settings.providers.ollama.base_url || 'http://localhost:11434';
    const installedModels = settings.providers.ollama.discovered_models || [];
    const activeModelName =
      installedModels.includes(selectedModel) ? selectedModel : installedModels[0] || '';
    const hasVisionOllama = /(llava|vision|gemma3|qwen2\.?5vl|minicpm-v|moondream|pixtral|granite.*vision)/i.test(
      activeModelName
    );
    const hasConfiguredCloud = Boolean(
      settings.providers.cloud_ai?.enabled && settings.providers.cloud_ai?.api_key?.trim()
    );
    const fullCloudCfg = hasConfiguredCloud
      ? {
          provider: settings.providers.cloud_ai!.provider || 'gemini',
          apiKey: settings.providers.cloud_ai!.api_key!.trim(),
          model: settings.providers.cloud_ai!.model,
          baseUrl: settings.providers.cloud_ai!.base_url,
        }
      : undefined;
    const routingMode = settings.providers.routing_mode || 'auto_hybrid';
    const isForgeImageUpload = Boolean(activeMode === 'forge' && promptOpts?.attachedImage?.dataUrl);
    const isTinyOllama = /\b(0\.5b|1b|1\.5b|2b|3b)\b/i.test(activeModelName);
    const useCloudSelection =
      hasConfiguredCloud &&
      (activeMode === 'story' ||
        routingMode === 'gemini_priority' ||
        (routingMode === 'auto_hybrid' && (activeMode === 'forge' || activeMode === 'edit' || isTinyOllama)) ||
        selectedModel.startsWith('cloud:') ||
        !selectedModel ||
        (isForgeImageUpload && !hasVisionOllama));
    const cloudAiCfg = useCloudSelection ? fullCloudCfg : undefined;

    try {
      if (activeMode === 'story') {
        const directScript = parseDirectStoryJsonPrompt(promptText, sceneState);
        if (directScript) {
          sfxRef.current?.playAiComplete(false);
          const autoCfg = directScript.autoSettings;
          const autoSummary = autoCfg
            ? ` · Auto-selected: ${[
                autoCfg.visualOnly ? 'Visual-Only' : autoCfg.enableVoiceover === false ? 'Voice OFF' : 'Voice ON',
                autoCfg.enableMusic === false ? 'Music OFF' : 'Music ON',
                autoCfg.enableCaptions === false ? 'Captions OFF' : `Captions${autoCfg.captionStyle ? ` (${autoCfg.captionStyle})` : ''}`,
                autoCfg.enableSpeechBubbles ? 'Bubbles ON' : '',
                autoCfg.enableTitleOverlay ? 'Title ON' : '',
                autoCfg.enableAiStage !== false ? 'AI Diorama' : '',
              ]
                .filter(Boolean)
                .join(' · ')}`
            : '';
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              mode: 'story',
              text: `Imported script "${directScript.title}" (${directScript.scenes.length} scenes · ${directScript.duration}s · ${directScript.fps} FPS${autoSummary}). Review scenes below and click Generate & Render Video.`,
              source: 'system',
              thoughts: directScript.thoughts,
              thoughtSec: directScript.thoughtSec,
              storyScript: directScript,
            },
          ]);
          return;
        }
        const proposalSessionId = ++proposalSessionIdRef.current;
        const proposal = await proposeStoryWithAI(promptText, sceneState, {
          baseUrl: ollamaBaseUrl,
          model: activeModelName,
          forceLocal: false,
          assetCatalog,
          cloudAi: cloudAiCfg,
          styleSkillId: sceneState.styleSkillId || DEFAULT_STYLE_SKILL_ID,
        });
        if (proposalSessionId !== proposalSessionIdRef.current) return;
        const hasIdeas = Array.isArray(proposal.storyIdeas) && proposal.storyIdeas.length > 0;
        const isError = Boolean(proposal.error);
        sfxRef.current?.playAiComplete(isError);
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            mode: 'story',
            text: proposal.reply,
            source: proposal.source,
            model: proposal.model || activeModelName,
            errorMessage: isError ? proposal.error : undefined,
            retryPrompt: isError ? promptText : undefined,
            thoughts: proposal.thoughts,
            thoughtSec: proposal.thoughtSec,
            storyIdeas: hasIdeas ? proposal.storyIdeas : undefined,
            storyProposal: !isError && !hasIdeas ? proposal : undefined,
          },
        ]);
        return;
      }

      if (activeMode === 'forge') {
        const attachedImg = promptOpts?.attachedImage;
        if (attachedImg?.dataUrl) {
          const det =
            promptOpts?.imageDetection ||
            (await analyzeUploadedImageForForge(attachedImg, {
              userPrompt: promptText,
              baseUrl: ollamaBaseUrl,
              model: activeModelName,
              cloudAi: cloudAiCfg,
            }));
          const forgedFromImg = await forgeImageToVectorCodeWithAI(attachedImg, det, promptText, {
            baseUrl: ollamaBaseUrl,
            model: activeModelName,
            assetRole: promptOpts?.forgeRole || det?.assetRole,
            cloudAi: cloudAiCfg,
          });
          if (!forgedFromImg.error && forgedFromImg.drawCode) {
            const codeActs = extractActionsFromDrawCode(forgedFromImg.drawCode);
            const rawActs =
              forgedFromImg.source === 'fallback'
                ? [...(forgedFromImg.supportedActions || []), ...codeActs]
                : [...(forgedFromImg.supportedActions || []), ...codeActs, ...(det?.tailoredActions || [])];
            const dynamicActions = Array.from(new Set(rawActs)).filter(Boolean);
            setForgedPreviewAsset({
              id: `forge_preview_${Date.now()}`,
              name: forgedFromImg.name,
              assetRole: forgedFromImg.assetRole || 'character',
              category: forgedFromImg.category,
              subCategory: forgedFromImg.subCategory || 'Vision Cutout',
              tags: forgedFromImg.tags || [],
              gripType: forgedFromImg.gripType || 'ground_prop',
              anchor: forgedFromImg.anchor || 'groundWorld',
              supportedActions: dynamicActions,
              moods: ['forest_calm', 'horror', 'fantasy'],
              description: forgedFromImg.description || '',
              transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
              isCustom: true,
              drawCode: forgedFromImg.drawCode,
            });
            setForgeAction(dynamicActions[0]?.toLowerCase() || 'idle');
          }
          sfxRef.current?.playAiComplete(Boolean(forgedFromImg.error || !forgedFromImg.drawCode));
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              mode: 'forge',
              text: forgedFromImg.error
                ? forgedFromImg.error
                : `Synthesized Cutout Vector code for "${forgedFromImg.name}" (${det.subjectCategory} · ${forgedFromImg.assetRole}). Test actions in Sandbox or Save & Equip.`,
              source: forgedFromImg.error ? 'system' : forgedFromImg.source,
              model: forgedFromImg.model || activeModelName,
              thoughts: forgedFromImg.thoughts,
              thoughtSec: forgedFromImg.thoughtSec,
              forgedEquipment: !forgedFromImg.error && forgedFromImg.drawCode ? forgedFromImg : undefined,
            },
          ]);
          return;
        }

        const isModifyPrompt = /(modify|change|tweak|adjust|make\s*it|color|bigger|smaller|glow|update|fix|brighter|darker|scale|realistic|relastic|detailed|more\s*detail|details|anatomy|improve|better|enhance|add|refine|polish|upgrade|edit)/i.test(
          promptText
        );
        const lastForged = isModifyPrompt
          ? [...messages]
              .reverse()
              .find((m) => m.mode === 'forge' && m.forgedEquipment)?.forgedEquipment || null
          : null;
        const forged = await forgeEquipmentWithAI(promptText, {
          baseUrl: ollamaBaseUrl,
          model: activeModelName,
          forceLocal: false,
          assetRole: promptOpts?.forgeRole,
          previousBlueprint: lastForged,
          cloudAi: cloudAiCfg,
        });
        if (!forged.error && forged.drawCode) {
          const dynamicActions = Array.from(
            new Set([
              ...(forged.supportedActions || []),
              ...extractActionsFromDrawCode(forged.drawCode),
            ])
          ).filter(Boolean);
          setForgedPreviewAsset({
            id: `forge_preview_${Date.now()}`,
            name: forged.name,
            assetRole: forged.assetRole || 'equipment',
            category: forged.category,
            subCategory: forged.subCategory || 'AI Forged',
            tags: forged.tags || [],
            gripType: forged.gripType || 'single_hand',
            anchor: forged.anchor || 'primaryGrip',
            supportedActions: dynamicActions,
            moods: ['forest_calm', 'horror', 'fantasy'],
            description: forged.description || '',
            transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
            isCustom: true,
            drawCode: forged.drawCode,
          });
          setForgeAction(dynamicActions[0]?.toLowerCase() || 'idle');
        }
        sfxRef.current?.playAiComplete(Boolean(forged.error || forged.compileError));
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            mode: 'forge',
            text: forged.error
              ? forged.error
              : forged.compileError
              ? `Forge error: ${forged.compileError}`
              : `Designed "${forged.name}" (${forged.assetRole}) for ${forged.anchor}. Test alignment in Sandbox or Save & Equip directly.`,
            source: forged.error ? 'system' : forged.source,
            model: forged.model || activeModelName,
            thoughts: forged.thoughts,
            thoughtSec: forged.thoughtSec,
            forgedEquipment: !forged.error && forged.drawCode ? forged : undefined,
          },
        ]);
        return;
      }

      // Mode 2: Edit Video
      const isBgRegenEdit =
        /\b(regen(?:erate)?|regerate|new|change|replace|update|remake)\b.*\b(bg|background|backdrop|scenery|world)\b|\b(bg|background)\b.*\b(regen(?:erate)?|regerate|new|change|replace)\b/i.test(
          promptText
        );
      if (isBgRegenEdit && onSaveCustomAsset) {
        const bgThemeHint = `${sceneState.storyTitle || ''} ${sceneState.sceneTheme} ${sceneState.mood} ${promptText}`;
        const forgedBg = await forgeEquipmentWithAI(bgThemeHint, {
          assetRole: 'background',
          baseUrl: ollamaBaseUrl,
          model: activeModelName,
          cloudAi: fullCloudCfg || cloudAiCfg,
          timeoutMs: 38000,
        });
        if (forgedBg?.drawCode && !forgedBg.compileError) {
          const savedBg = onSaveCustomAsset({
            isCustom: true,
            name: forgedBg.name || `${sceneState.sceneTheme} Backdrop`,
            assetRole: 'background',
            category: 'Backgrounds',
            subCategory: 'AI Edited',
            tags: forgedBg.tags || [sceneState.sceneTheme, 'background'],
            gripType: 'background_layer',
            anchor: 'groundWorld',
            supportedActions: forgedBg.supportedActions || ['Static', 'Pan'],
            description: forgedBg.description || `Regenerated Cutout / Blueprint background for "${promptText}".`,
            transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
            drawCode: forgedBg.drawCode,
          });
          const bgIds = new Set(
            assetCatalog.filter((a) => a.assetRole === 'background').map((a) => a.id)
          );
          const nextEnabled = [
            ...sceneState.enabledAssetIds.filter((id) => !bgIds.has(id)),
            savedBg.id,
          ];
          onPatchScene({ enabledAssetIds: nextEnabled, backdropImageUrl: '' }, true);
          seekTo(0, true);
          sfxRef.current?.playAiComplete(false);
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              mode: 'edit',
              text: `Regenerated background "${savedBg.name}" and applied it live to Stage.`,
              source: forgedBg.source,
              model: forgedBg.model || activeModelName,
              thoughts: forgedBg.thoughts,
              thoughtSec: forgedBg.thoughtSec,
            },
          ]);
          return;
        }
      }

      const durMatch = promptText.match(/\b(?:(\d+)\s*min(?:ute)?s?|(\d+)\s*s(?:ec(?:onds?)?)?)\b/i);
      const parsedEditDur = durMatch
        ? durMatch[1]
          ? Number(durMatch[1]) * 60
          : Number(durMatch[2])
        : 0;
      const isStoryDurationEdit =
        parsedEditDur >= 12 &&
        parsedEditDur <= 300 &&
        /\b(story|short|duration|longer|expand|modify|rewrite|minute|sec)\b/i.test(promptText);
      if (isStoryDurationEdit) {
        const latestScriptMsg = [...messages].reverse().find((m) => Boolean(m.storyScript));
        if (latestScriptMsg?.storyScript) {
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              mode: 'edit',
              text: `Expanding "${latestScriptMsg.storyScript!.title}" to ${parsedEditDur}s and re-rendering scenes & audio...`,
              source: 'system',
            },
          ]);
          void handleGenerateCompleteVideo(
            { ...latestScriptMsg.storyScript, duration: parsedEditDur },
            {
              enableVoiceover: settings.render_defaults.voiceover_enabled ?? true,
              enableMusic: sceneState.musicEnabled ?? true,
              enableCaptions: sceneState.captionEnabled ?? true,
              captionStyle: sceneState.captionStyle || 'bottom',
              enableTitleOverlay: sceneState.titleOverlayEnabled ?? false,
              enableSpeechBubbles: (sceneState.speechBubbles?.length || 0) > 0,
              visualStyle: sceneState.visualStyle || 'auto',
              autoExportMp4: false,
              fpsMode: 'auto',
              voiceId: sceneState.ttsVoice || 'auto',
            }
          );
          return;
        }
      }

      if (
        latestManifestRef.current &&
        (/\b(scene\s*#?\d+|opening|first\s+scene|final\s+scene|ending|last\s+scene|rescue\s+scene|climax)\b/i.test(promptText) ||
          /\b(replace|futuristic|civilian|civilians|suspense|suspenseful|camera|angle|dramatic)\b/i.test(promptText)) &&
        /\b(rain|snow|dark|eclipse|sun|bright|night|clear|fly|punch|kick|heat\s+vision|laser|city|metropolis|cosmic|space|forest|workshop|cyber|arena|ocean|market|suspense|suspenseful|civilian|civilians|camera|angle|dramatic|futuristic|\d+\s*s(?:ec(?:onds?)?)?)\b/i.test(promptText)
      ) {
        const inc = applyIncrementalManifestEdit(latestManifestRef.current, promptText);
        if (inc.modifiedSceneNumbers.length > 0) {
          latestManifestRef.current = inc.manifest;
          onPatchScene(inc.patch, true);
          const firstTarget = inc.manifest.sceneShots.find((s) => s.scene === inc.modifiedSceneNumbers[0]);
          if (firstTarget) seekTo(firstTarget.start + 0.1, true);
          sfxRef.current?.playAiComplete(false);
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              mode: 'edit',
              text: `Incrementally updated Scene ${inc.modifiedSceneNumbers.join(', ')} (preserved unaffected scenes and assets).`,
              source: 'system',
            },
          ]);
          return;
        }
      }

      const res = await directSceneWithAI(promptText, sceneState, {
        baseUrl: ollamaBaseUrl,
        model: activeModelName,
        forceLocal: false,
        history: messages
          .filter((m) => m.mode === 'edit')
          .slice(-6)
          .map((m) => ({ role: m.role, text: m.text })),
        assetCatalog,
        cloudAi: cloudAiCfg,
      });

      if (res.action === 'reset') {
        onReset();
        seekTo(0, false);
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            mode: 'edit',
            text: res.reply,
            source: 'system',
            thoughts: res.thoughts,
            thoughtSec: res.thoughtSec,
          },
        ]);
        return;
      }

      if (res.action === 'undo') {
        onUndo();
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            mode: 'edit',
            text: res.reply,
            source: 'system',
            thoughts: res.thoughts,
            thoughtSec: res.thoughtSec,
          },
        ]);
        return;
      }

      if (res.action === 'export') {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            mode: 'edit',
            text: res.reply,
            source: 'system',
            thoughts: res.thoughts,
            thoughtSec: res.thoughtSec,
          },
        ]);
        void handleExportMp4();
        return;
      }

      if (res.action === 'noop') {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            mode: 'edit',
            text: res.reply,
            source: res.source === 'ollama' ? 'ollama' : 'system',
            model: res.model || activeModelName,
            thoughts: res.thoughts,
            thoughtSec: res.thoughtSec,
          },
        ]);
        return;
      }

      const prevSnap = sceneState;
      const nextSnap = applyScenePatch(prevSnap, res.patch);
      const diff = diffSceneState(prevSnap, nextSnap);
      const continuityWarnings = validateSceneContinuity(nextSnap);
      onPatchScene(res.patch, true);

      // Keep production manifest synced with Edit-mode changes so subsequent edits & exports match live Stage
      if (latestManifestRef.current) {
        latestManifestRef.current = {
          ...latestManifestRef.current,
          duration: nextSnap.duration,
          mood: nextSnap.mood,
          sceneTheme: nextSnap.sceneTheme,
          enabledAssetIds: nextSnap.enabledAssetIds,
          sceneShots: Array.isArray(nextSnap.sceneShots) && nextSnap.sceneShots.length > 0
            ? nextSnap.sceneShots
            : latestManifestRef.current.sceneShots,
        };
      }

      // Immediately preview modified entrances, mood, theme, or camera/speed edits live on stage
      if (
        diff.animalEntrance ||
        diff.heroEntrance ||
        diff.creatureType ||
        diff.mood ||
        diff.sceneTheme ||
        diff.orientation ||
        diff.duration ||
        diff.enabledAssetIds ||
        diff.captionStyle
      ) {
        seekTo(res.patch.sceneShotEdit ? timeRef.current : 0, true);
      } else if (res.patch.sceneShotEdit && Array.isArray(nextSnap.sceneShots)) {
        const targetShot = nextSnap.sceneShots.find(
          (s) => s.scene === Number(res.patch.sceneShotEdit?.scene || 1)
        );
        if (targetShot) seekTo(targetShot.start + 0.1, true);
      } else {
        seekTo(timeRef.current, true);
      }

      sfxRef.current?.playAiComplete(false);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          mode: 'edit',
          text:
            continuityWarnings.length > 0
              ? `${res.reply} ⚠️ Continuity check: ${continuityWarnings.join(' ')}`
              : res.reply,
          source: res.source,
          model: res.model,
          thoughts: res.thoughts,
          thoughtSec: res.thoughtSec,
          diff,
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Director request failed unexpectedly';
      sfxRef.current?.playAiComplete(true);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          mode: activeMode,
          text: `Director error: ${msg}`,
          source: 'system',
        },
      ]);
    } finally {
      setDirectorBusy(false);
    }
  };

  const handleApproveStoryProposal = async (proposal: StoryProposal) => {
    const proposalSessionId = ++proposalSessionIdRef.current;
    ++generationSessionIdRef.current;
    setDirectorBusy(true);
    try {
      const ollamaBaseUrl = settings.providers.ollama.base_url || 'http://localhost:11434';
      const installedModels = settings.providers.ollama.discovered_models || [];
      const activeModelName =
        installedModels.includes(selectedModel) ? selectedModel : installedModels[0] || '';
      // Story/script generation always routes to Cloud AI (Gemini) when configured
      const useCloudSelection = Boolean(
        settings.providers.cloud_ai?.enabled && settings.providers.cloud_ai?.api_key?.trim()
      );
      const cloudAiCfg = useCloudSelection
        ? {
            provider: settings.providers.cloud_ai!.provider || 'gemini',
            apiKey: settings.providers.cloud_ai!.api_key!.trim(),
            model: settings.providers.cloud_ai!.model,
            baseUrl: settings.providers.cloud_ai!.base_url,
          }
        : undefined;
      const scriptPlan = await buildScriptWithAI(
        { ...proposal, styleSkillId: sceneState.styleSkillId || (proposal as { styleSkillId?: string }).styleSkillId || DEFAULT_STYLE_SKILL_ID },
        {
          baseUrl: ollamaBaseUrl,
          model: activeModelName,
          forceLocal: false,
          cloudAi: cloudAiCfg,
          styleSkillId: sceneState.styleSkillId || DEFAULT_STYLE_SKILL_ID,
        }
      );
      if (proposalSessionId !== proposalSessionIdRef.current) return;

      sfxRef.current?.playAiComplete(Boolean(scriptPlan.error));
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          mode: 'story',
          text: scriptPlan.error
            ? scriptPlan.error
            : `Script & captions built for "${scriptPlan.title}". Review or edit lines below, configure voice/captions, and approve video generation.`,
          source: scriptPlan.source,
          model: scriptPlan.model || activeModelName,
          errorMessage: scriptPlan.error || undefined,
          retryPrompt: scriptPlan.error ? (proposal.prompt || proposal.title) : undefined,
          thoughts: scriptPlan.thoughts,
          thoughtSec: scriptPlan.thoughtSec,
          storyScript: scriptPlan.error ? undefined : scriptPlan,
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build script';
      sfxRef.current?.playAiComplete(true);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          mode: 'story',
          text: `Script error: ${msg}`,
          source: 'system',
        },
      ]);
    } finally {
      setDirectorBusy(false);
    }
  };

  const handleGenerateCompleteVideo = async (
    rawScriptPlan: StoryScriptPlan,
    automation: StoryAutomationOptions
  ) => {
    const genSessionId = ++generationSessionIdRef.current;
    latestManifestRef.current = null;
    let scriptPlan = rawScriptPlan;
    // Stop any previous playback / speech synthesis and clear stale mixed buffer before new generation
    stopTtsPlayback();
    ttsAudioBufferRef.current = null;
    setTtsAudioBuffer(null);
    setTtsInfo(null);
    // Unlock Web Audio synchronously under user click gesture so voiceover + music play automatically when ready
    try {
      sfxRef.current?.unlock();
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        if (!ttsCtxRef.current) ttsCtxRef.current = new AudioCtx();
        if (ttsCtxRef.current.state === 'suspended') void ttsCtxRef.current.resume();
      }
    } catch {
      // ignore audio unlock errors
    }
    setStoryGenerating(true);
    refineAbortRef.current?.abort();
    const ac = new AbortController();
    refineAbortRef.current = ac;
    setPipelinePhase({
      active: true,
      stage: 'thinking',
      headline: 'Thinking',
      subtext: `Preparing "${scriptPlan.title}" story timeline & scene shots — hang tight.`,
      progressPct: 12,
      canStop: true,
    });
    try {
      // Auto-expand ONLY when a prompt has < 2 scenes (never overwrite an approved/imported multi-scene script!)
      const targetDur = Number(scriptPlan.duration) || 12;
      const hasExistingMultiScene = Array.isArray(scriptPlan.scenes) && scriptPlan.scenes.length >= 2;
      const rawWords = String(scriptPlan.narrationScript || '').trim().split(/\s+/).filter(Boolean).length;
      const sceneWords = Array.isArray(scriptPlan.scenes)
        ? scriptPlan.scenes.map((s) => String(s?.captionText || '')).join(' ').trim().split(/\s+/).filter(Boolean).length
        : 0;
      if (!hasExistingMultiScene && targetDur >= 30 && Math.max(rawWords, sceneWords) < Math.round(targetDur * 1.35)) {
        try {
          setPipelinePhase({
            active: true,
            stage: 'thinking',
            headline: 'Expanding Script',
            subtext: `Expanding narration & scenes to fill ${targetDur}s smoothly...`,
            progressPct: 8,
            canStop: true,
          });
          const ollamaBaseUrl = settings.providers.ollama.base_url || 'http://localhost:11434';
          const installedModels = settings.providers.ollama.discovered_models || [];
          const activeModelName =
            installedModels.includes(selectedModel) ? selectedModel : installedModels[0] || '';
          const useCloudSelection = Boolean(
            settings.providers.cloud_ai?.enabled && settings.providers.cloud_ai?.api_key?.trim()
          );
          const cloudAiCfg = useCloudSelection
            ? {
                provider: settings.providers.cloud_ai!.provider || 'gemini',
                apiKey: settings.providers.cloud_ai!.api_key!.trim(),
                model: settings.providers.cloud_ai!.model,
                baseUrl: settings.providers.cloud_ai!.base_url,
              }
            : undefined;
          const expanded = await buildScriptWithAI(
            {
              title: scriptPlan.title,
              synopsis: scriptPlan.narrationScript || scriptPlan.title,
              template: scriptPlan.template,
              mood: scriptPlan.mood,
              sceneTheme: scriptPlan.sceneTheme,
              fps: scriptPlan.fps,
              orientation: scriptPlan.orientation,
              duration: targetDur,
              suggestedAssetIds: scriptPlan.assetIds,
              reply: '',
              source: scriptPlan.source,
            },
            {
              baseUrl: ollamaBaseUrl,
              model: activeModelName,
              forceLocal: false,
              cloudAi: cloudAiCfg,
            }
          );
          if (ac.signal.aborted) return;
          if (expanded && !expanded.error && Array.isArray(expanded.scenes) && expanded.scenes.length >= (scriptPlan.scenes?.length || 0)) {
            scriptPlan = {
              ...scriptPlan,
              ...expanded,
              duration: targetDur,
              fps: scriptPlan.fps,
              orientation: scriptPlan.orientation,
            };
          }
        } catch {
          // Keep original script if expansion fails
        }
      }

      // Preserve 1-to-1 per-scene captions when scriptPlan.scenes already defines >= 2 scenes;
      // only split narrationScript by sentences when scenes lack per-scene captions.
      const cleanScriptText =
        scriptPlan.narrationScript &&
        !/^(full[\s_-]*voiceover|voiceover|narration|script)\.?$/i.test(scriptPlan.narrationScript.trim())
          ? scriptPlan.narrationScript.trim()
          : '';
      const hasPerSceneCaptions =
        Array.isArray(scriptPlan.scenes) &&
        scriptPlan.scenes.filter((s) => String(s?.captionText || '').trim().length > 0).length >= 2;
      const sentences = cleanScriptText
        ? cleanScriptText
            .split(/\n+|(?<=[.!?])\s+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      const hasMultiSceneCaptions = Array.isArray(scriptPlan.captions) && scriptPlan.captions.length >= 2;
      const liveCaptions = hasPerSceneCaptions
        ? computeNarrationWeightedTimings(
            scriptPlan.scenes.map((s) => ({ text: String(s.captionText || '').trim() })),
            scriptPlan.duration,
            0.08
          ).map((c) => ({ start: c.start, end: c.end, text: c.text }))
        : sentences.length >= (hasMultiSceneCaptions ? 2 : 1)
        ? computeNarrationWeightedTimings(
            sentences.map((text) => ({ text })),
            scriptPlan.duration,
            0.08
          ).map((c) => ({ start: c.start, end: c.end, text: c.text }))
        : hasMultiSceneCaptions
        ? computeNarrationWeightedTimings(
            scriptPlan.captions.map((c) => ({ text: c.text })),
            scriptPlan.duration,
            0.08
          ).map((c) => ({ start: c.start, end: c.end, text: c.text }))
        : [];
      const spokenNarration =
        hasPerSceneCaptions
          ? liveCaptions.map((c) => c.text).filter(Boolean).join(' ') || cleanScriptText
          : cleanScriptText && sentences.length >= 2
          ? cleanScriptText
          : liveCaptions.map((c) => c.text).filter(Boolean).join(' ') || cleanScriptText;

      const resolvedVoice =
        automation.voiceId === 'auto'
          ? pickBestVoiceForStory(scriptPlan)
          : automation.voiceId;

      const fullStoryText = `${scriptPlan.title} ${spokenNarration}`;
      const isTwoFriends =
        /\b(two|2)\s+(friends|adventurers|explorers|travelers|companions|partners|rangers)\b|\bduo\b/i.test(
          fullStoryText
        );

      const resolvedFps =
        automation.fpsMode && automation.fpsMode !== 'auto'
          ? automation.fpsMode
          : scriptPlan.fps === 24
          ? 24
          : scriptPlan.fps === 30
          ? 30
          : 60;

      const scaledShotsBase =
        Array.isArray(scriptPlan.scenes) && scriptPlan.scenes.length > 0
          ? computeNarrationWeightedTimings(
              scriptPlan.scenes.map((s, idx) => ({
                ...s,
                scene: idx + 1,
                captionText: liveCaptions[idx]?.text || s.captionText,
              })),
              scriptPlan.duration,
              0.08
            )
          : undefined;

      if (ac.signal.aborted || genSessionId !== generationSessionIdRef.current) return;

      setPipelinePhase({
        active: true,
        stage: 'dot_matrix',
        headline: 'Synthesizing Scene Assets',
        subtext: 'Forging visual props & matching story actors — hang tight.',
        progressPct: 34,
        canStop: true,
      });

      // Per-Story AI Asset Synthesizer: match exact library assets + forge missing models/BG/FX
      const synthCloudCfg =
        settings.providers.cloud_ai?.enabled && settings.providers.cloud_ai?.api_key?.trim()
          ? {
              provider: settings.providers.cloud_ai.provider || 'gemini',
              apiKey: settings.providers.cloud_ai.api_key.trim(),
              model: settings.providers.cloud_ai.model,
              baseUrl: settings.providers.cloud_ai.base_url,
            }
          : undefined;
      const synthCatalog = assetCatalog.filter((a) => a.assetRole !== 'background' && a.gripType !== 'companion');
      const synth = await synthesizeStoryAssets(
        {
          title: scriptPlan.title,
          narrationScript: spokenNarration,
          scenes: scaledShotsBase || scriptPlan.scenes || [],
          assetIds: scriptPlan.assetIds,
          neededAssets: scriptPlan.neededAssets,
          mood: scriptPlan.mood,
          sceneTheme: scriptPlan.sceneTheme,
        },
        {
          assetCatalog: synthCatalog,
          persistToLibrary: false,
          packAssetIds: [],
          baseUrl: settings.providers.ollama.base_url || 'http://localhost:11434',
          model: selectedModel,
          cloudAi: synthCloudCfg,
        }
      );
      if (ac.signal.aborted || genSessionId !== generationSessionIdRef.current) return;

      const generatedStoryAssets: EquipmentBlueprint[] = synth.generatedBlueprints;
      const combinedAssetIds = new Set<string>(synth.matchedAssetIds);
      const savedGeneratedMeta: Array<{ id: string; assetRole: string }> = [];
      const newlySavedStudioAssets: StudioAsset[] = [];
      if (onSaveCustomAsset) {
        // Apply scene-adaptive action upgrades (e.g. Walk/Run/Fly/Roar/Celebrate) to matched Library assets
        if (Array.isArray(synth.adaptedAssets) && synth.adaptedAssets.length > 0) {
          for (const adapted of synth.adaptedAssets) {
            if (!adapted.drawCode) continue;
            try {
              onSaveCustomAsset({
                ...adapted,
                drawCode: adapted.drawCode,
                isCustom: true,
              });
            } catch {
              // ignore if asset cannot be updated
            }
          }
        }
        const existingNames = new Set(assetCatalog.map((a) => a.name.toLowerCase()));
        for (const bp of generatedStoryAssets) {
          if (existingNames.has(bp.name.toLowerCase())) {
            const existing = assetCatalog.find((a) => a.name.toLowerCase() === bp.name.toLowerCase());
            if (existing) {
              combinedAssetIds.add(existing.id);
              savedGeneratedMeta.push({ id: existing.id, assetRole: existing.assetRole || 'equipment' });
            }
            continue;
          }
          const saved = onSaveCustomAsset({
            isCustom: true,
            name: bp.name,
            assetRole: bp.assetRole || 'equipment',
            category: bp.category,
            subCategory: bp.subCategory || 'Story Synthesized',
            tags: bp.tags,
            gripType: bp.gripType,
            anchor: bp.anchor,
            supportedActions: bp.supportedActions,
            description: bp.description,
            transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
            drawCode: bp.drawCode,
          });
          existingNames.add(saved.name.toLowerCase());
          combinedAssetIds.add(saved.id);
          savedGeneratedMeta.push({ id: saved.id, assetRole: saved.assetRole || 'equipment' });
          newlySavedStudioAssets.push(saved);
        }
      }

      // Run automated Think -> Plan -> Create -> Inspect -> Fix loop
      const expandedCatalog = [...synthCatalog, ...newlySavedStudioAssets];
      const { manifest: productionManifest } = await runThinkPlanCreateFixLoop(
        {
          title: scriptPlan.title,
          narrationScript: spokenNarration,
          duration: scriptPlan.duration,
          fps: resolvedFps,
          orientation: scriptPlan.orientation,
          mood: scriptPlan.mood,
          sceneTheme: scriptPlan.sceneTheme,
          setPreset: (scriptPlan as { setPreset?: string }).setPreset,
          template: scriptPlan.template,
          musicStyle: scriptPlan.musicStyle,
          scenes: scaledShotsBase || scriptPlan.scenes || [],
        },
        {
          duration: scriptPlan.duration,
          assetCatalog: expandedCatalog,
          executeGeneration: true,
          allowAiSynthesis: false,
          packAssetIds: [],
          baseUrl: settings.providers.ollama.base_url || 'http://localhost:11434',
          model: selectedModel,
          cloudAi: synthCloudCfg,
          onSaveCustomAsset: onSaveCustomAsset
            ? (assetInput) => {
                const created = onSaveCustomAsset(assetInput);
                combinedAssetIds.add(created.id);
                return created;
              }
            : undefined,
        }
      );
      latestManifestRef.current = productionManifest;
      for (const id of productionManifest.enabledAssetIds || []) {
        combinedAssetIds.add(id);
      }

      // Resolve & cache free CC0 3D .glb props & Poly Haven textures via backend modelResolver
      try {
        const modelRes = await resolveStoryboardModels(
          {
            title: scriptPlan.title,
            sceneTheme: scriptPlan.sceneTheme,
            narrationScript: spokenNarration,
            neededAssets: scriptPlan.neededAssets,
            sceneShots: productionManifest.sceneShots || scaledShotsBase || scriptPlan.scenes || [],
          },
          { cloudAi: synthCloudCfg, includeSvg: true }
        );
        if (modelRes?.resolvedTextures && Object.keys(modelRes.resolvedTextures).length > 0) {
          await registerResolvedTextures(modelRes.resolvedTextures);
        }
        if (modelRes?.items && Object.keys(modelRes.items).length > 0) {
          await registerResolvedModelTemplates(modelRes.items);
          const resolvedEntries = Object.entries(modelRes.items);
          for (const sh of productionManifest.sceneShots || []) {
            if (!sh) continue;
            const shTokens = new Set(
              tokenizeNormalized(`${sh.visualCue || ''} ${sh.action || ''} ${sh.captionText || ''}`)
            );
            const matchingKits = resolvedEntries
              .filter(([kw]) => {
                const kwTokens = tokenizeNormalized(String(kw));
                return kwTokens.length > 0 && kwTokens.some((tok) => shTokens.has(tok));
              })
              .map(([kw, meta]) => meta?.id || normalizeModelQuery(kw))
              .filter(Boolean);
            if (matchingKits.length > 0) {
              if (!sh.setSpec || typeof sh.setSpec !== 'object') {
                sh.setSpec = getBiomeSetSpec(sh.bgTheme || scriptPlan.sceneTheme || 'city', scriptPlan.mood || 'day');
              }
              const existingProps = Array.isArray(sh.setSpec.props) ? sh.setSpec.props : [];
              matchingKits.slice(0, 3).forEach((kitId, idx) => {
                if (!existingProps.some((p: { kit?: string }) => p?.kit === kitId)) {
                  existingProps.push({ kit: kitId, pos: [(idx - 1) * 2.2, 0, -3.4], rotY: idx * 0.4, scale: 1 });
                }
              });
              sh.setSpec.props = existingProps;
            }
          }
        }
      } catch {
        // Offline/fallback continues cleanly with local manifest GLBs
      }
      const catalogById = new Map(expandedCatalog.map((a) => [a.id, a]));
      const explicitHeroId = (sceneState as unknown as { heroOverrideAssetId?: string }).heroOverrideAssetId;
      const explicitUserIds = new Set<string>([
        ...(Array.isArray(sceneState.enabledAssetIds) ? sceneState.enabledAssetIds : []),
        ...(explicitHeroId ? [explicitHeroId] : []),
      ]);
      const isCutoutTarget =
        (automation.visualStyle && automation.visualStyle !== 'auto'
          ? automation.visualStyle
          : scriptPlan.visualStyle || 'edutainment_cutout') === 'edutainment_cutout';
      // Keep auto-assembled Cutout stories purely in the Lit 3D + Bean Puppet style while preserving explicit user picks
      for (const id of Array.from(combinedAssetIds)) {
        const assetItem = catalogById.get(id);
        if (!assetItem) continue;
        if (
          assetItem.assetRole === 'background' ||
          /\b(shadow spirit|midnight peaks|forest_ranger|shadow_beast|spectral_ghost)\b/i.test(`${id} ${assetItem.name || ''}`)
        ) {
          combinedAssetIds.delete(id);
        } else if (
          isCutoutTarget &&
          assetItem.assetRole === 'character' &&
          !assetItem.puppetConfig &&
          !explicitUserIds.has(id)
        ) {
          combinedAssetIds.delete(id);
        }
      }
      const manifestShotMap = new Map(
        (productionManifest.sceneShots || []).map((s) => [s.scene, s])
      );

      // All-Skills 3D/2D engine drives Stage directly without legacy 2D storyStageCode overrides
      const resolvedStageCode = '';
      const resolvedStageSfx: Array<{ tPct: number; type: string; intensity: number }> = [];
      const resolvedEndingQuote = scriptPlan.endingQuote || '';

      const bindingMap = new Map(
        (synth.sceneAssetBindings || []).map((b) => [b.scene, b])
      );
      const scaledShots = scaledShotsBase
        ? scaledShotsBase.map((s) => {
            const b = bindingMap.get(s.scene);
            const mShot = manifestShotMap.get(s.scene);
            const stageMappedSfx =
              resolvedStageSfx.length > 0 && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start
                ? resolvedStageSfx
                    .filter((ev) => {
                      const absT = ev.tPct * (scriptPlan.duration || 12);
                      return absT >= s.start && absT <= s.end;
                    })
                    .map((ev) => ({
                      tPct: Number(
                        Math.max(0, Math.min(0.95, (ev.tPct * (scriptPlan.duration || 12) - s.start) / Math.max(0.25, s.end - s.start))).toFixed(2)
                      ),
                      type: ev.type,
                      intensity: ev.intensity,
                    }))
                : [];
            const roleMatchedGenerated = savedGeneratedMeta
              .filter(
                (item) =>
                  item.assetRole === 'background' ||
                  item.assetRole === 'overlay' ||
                  s.camera === 'action_tracking' ||
                  s.camera === 'impact_closeup'
              )
              .map((item) => item.id);
            const mergedIds = Array.from(
              new Set([
                ...(b?.activeAssetIds || []),
                ...(mShot?.activeAssetIds || []),
                ...roleMatchedGenerated,
              ])
            );
            const mergedShotSfx = [...(mShot?.sfxEvents || []), ...stageMappedSfx];
            return {
              ...s,
              ...(mShot
                ? {
                    bgTheme: mShot.bgTheme || s.bgTheme,
                    bgAssetId: mShot.bgAssetId,
                    speaker: mShot.speaker || s.speaker,
                    voice: mShot.voice || s.voice,
                    actors: mShot.actors,
                    interactions: mShot.interactions,
                    fxEvents: mShot.fxEvents,
                    sfxEvents: mergedShotSfx,
                    environmentState: mShot.environmentState,
                    cameraPath: mShot.cameraPath,
                    transitionIn: mShot.transitionIn,
                    setPreset: mShot.setPreset || (s as { setPreset?: string }).setPreset,
                    setSpec: mShot.setSpec || (s as typeof mShot).setSpec,
                    zoomStart: mShot.zoomStart ?? (s as { zoomStart?: number }).zoomStart,
                    zoomEnd: mShot.zoomEnd ?? (s as { zoomEnd?: number }).zoomEnd,
                  }
                : mergedShotSfx.length > 0
                ? { sfxEvents: mergedShotSfx }
                : {}),
              activeAssetIds: mergedIds,
              focalEntity: mShot?.focalEntity || b?.focalEntity || 'auto',
            };
          })
        : productionManifest.sceneShots;

      if (ac.signal.aborted) return;

      setPipelinePhase({
        active: true,
        stage: 'coarse_blur',
        headline: 'Refining Scene Backdrop',
        subtext:
          settings.providers.openai?.auto_backdrop && settings.providers.openai?.api_key?.trim()
            ? `Generating ChatGPT atmospheric backdrop (${settings.providers.openai?.image_model || 'gpt-image-1'})...`
            : 'Compositing layered parallax lighting, fog & camera shots...',
        progressPct: 58,
        canStop: true,
      });

      // Reserve custom backdrops strictly for explicit user action; keep 3D world active by default
      const storyBackdropUrl = '';

      if (ac.signal.aborted) return;

      const resolvedStageTheme =
        scriptPlan.sceneTheme && scriptPlan.sceneTheme !== 'forest'
          ? scriptPlan.sceneTheme
          : /\b(cowboy|western|outlaw|outlaws|saloon|frontier|dusty\s+trail|horseback)\b/i.test(fullStoryText)
          ? 'western'
          : /\b(garage|workshop|workbench|mechanic|repair|shed|build.*bike)\b/i.test(fullStoryText)
          ? 'workshop'
          : /\b(market|bazaar|marketplace|stall|vendor|shopkeeper|spice\s+market|town\s+square)\b/i.test(fullStoryText)
          ? 'market'
          : /\b(arena|colosseum|gladiator|boxing|ring|tournament)\b/i.test(fullStoryText)
          ? 'arena'
          : /\b(cyber|neon|hologram|skyline)\b/i.test(fullStoryText)
          ? 'cyber'
          : /\b(space|galaxy|cosmos|nebula|planet|orbit|astronaut)\b/i.test(fullStoryText)
          ? 'cosmic'
          : scriptPlan.sceneTheme || 'forest';

      const resolvedSkillId =
        automation.styleSkillId ||
        (scriptPlan as { styleSkillId?: string }).styleSkillId ||
        sceneState.styleSkillId ||
        DEFAULT_STYLE_SKILL_ID;
      const resolvedBible = getStyleBible(resolvedSkillId);
      const patch: Partial<ProceduralSceneState> = buildStoryResetPatch({
        storyTitle: scriptPlan.title,
        storyTemplate: scriptPlan.template,
        sceneTheme: resolvedStageTheme,
        storyLayout: 'standard',
        styleSkillId: resolvedBible.id,
        use3DStage: resolvedBible.use3D,
        visualStyle:
          automation.visualStyle && automation.visualStyle !== 'auto'
            ? automation.visualStyle
            : scriptPlan.visualStyle || 'edutainment_cutout',
        storyStageCode: resolvedStageCode,
        endingQuote: resolvedEndingQuote,
        chiaroscuroMode: false,
        leftLabel: '',
        rightLabel: '',
        metaphorTheme: 'auto',
        musicStyle: scriptPlan.musicStyle || 'auto',
        speechBubbles: automation.enableSpeechBubbles ? (scriptPlan.speechBubbles || []) : [],
        timelapseCounter: scriptPlan.timelapseCounter,
        skinId: 'default',
        fps: resolvedFps,
        mood: scriptPlan.mood,
        orientation: scriptPlan.orientation,
        duration: scriptPlan.duration,
        hasHorse: combinedAssetIds.has('horse'),
        hasDog: combinedAssetIds.has('dog_companion'),
        hasLantern: combinedAssetIds.has('lantern'),
        hasBackpack: combinedAssetIds.has('backpack'),
        hasDroppedGear: combinedAssetIds.has('dropped_gear'),
        heroVisible:
          !Array.isArray(scaledShots) ||
          scaledShots.length === 0 ||
          scaledShots.every((sh) => !Array.isArray(sh.actors) || sh.actors.length === 0) ||
          scaledShots.some((sh) =>
            Array.isArray(sh.actors) && sh.actors.some((a) => a.assetId === '__hero__' || a.instanceId === 'hero_1' || a.role === 'hero')
          ),
        creatureType: 'auto',
        weaponMode: 'auto',
        enabledAssetIds: Array.from(combinedAssetIds),
        customAssetActions: {},
        backdropImageUrl: storyBackdropUrl,
        twoFriendsMode: isTwoFriends,
        sceneShots: scaledShots,
        captionEnabled: automation.enableCaptions,
        captionStyle: automation.captionStyle,
        titleOverlayEnabled: automation.enableTitleOverlay,
        speechBubblesEnabled: automation.enableSpeechBubbles,
        musicEnabled: automation.enableMusic,
        captions: liveCaptions,
        voiceCues:
          Array.isArray(scriptPlan.voiceCues) && scriptPlan.voiceCues.length > 0
            ? scriptPlan.voiceCues
            : liveCaptions.map((c) => ({ start: c.start, end: c.end, text: c.text, speaker: 'narrator' as const })),
        ttsText: spokenNarration,
        ttsVoice: resolvedVoice,
        ...(storyBackdropUrl ? { backdropImageUrl: storyBackdropUrl } : {}),
      });
      onPatchScene(patch, true);

      setPipelinePhase({
        active: true,
        stage: 'detail_refine',
        headline: 'Detail Refine · Audio Sync',
        subtext: `Synchronizing ${resolvedVoice.replace('en-US-', '').replace('en-GB-', '')} voiceover, SFX & ambient score...`,
        progressPct: 82,
        canStop: true,
      });

      let wordTimings: Array<{ word: string; start: number; end: number }> = [];
      let rawVoiceBuffer: AudioBuffer | null = null;
      let ttsSegments: Array<{
        buffer: AudioBuffer;
        start: number;
        end: number;
        trimStart?: number;
        trimDur?: number;
      }> | null = null;
      let effectiveShots = scaledShots;
      let effectiveDuration = scriptPlan.duration;
      let effectiveBubbles = scriptPlan.speechBubbles || [];
      let ttsStatus = 'Captions + Procedural SFX active';
      ttsEngineRef.current = 'none';
      if (automation.enableVoiceover && spokenNarration.trim()) {
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            if (!ttsCtxRef.current) ttsCtxRef.current = new AudioCtx();
            const shotsForTts = (scaledShots || []).filter((s) => String(s.captionText || '').trim().length > 0);
            const kokoroVoice =
              resolvedVoice === 'am_adam' || resolvedVoice === 'bm_george'
                ? resolvedVoice
                : resolvedVoice === 'en-GB-RyanNeural'
                ? 'bm_george'
                : resolvedVoice === 'en-US-GuyNeural'
                ? 'am_adam'
                : 'am_michael';
            const kokoroBundle = await api.synthesizeKokoroBundle({
              text: spokenNarration,
              voice: kokoroVoice,
              speed: settings.render_defaults.tts_speed ?? 1.15,
              cues: shotsForTts.length > 0 ? shotsForTts.map((s) => ({ text: s.captionText, voice: kokoroVoice })) : undefined,
            });
            rawVoiceBuffer = await decodeBase64Wav(ttsCtxRef.current, kokoroBundle.wavBase64);
            wordTimings = Array.isArray(kokoroBundle.wordTimings) ? kokoroBundle.wordTimings : [];
            ttsEngineRef.current = 'kokoro-82m';
            if (Array.isArray(kokoroBundle.cueTimings) && kokoroBundle.cueTimings.length > 0 && scaledShots && shotsForTts.length >= 2) {
              const segResults = await Promise.all(
                shotsForTts.map(async (sh, sIdx) => {
                  const ct = kokoroBundle.cueTimings[sIdx];
                  const buf = ct?.wavBase64
                    ? await decodeBase64Wav(ttsCtxRef.current!, ct.wavBase64)
                    : rawVoiceBuffer!;
                  const ctWords = Array.isArray(ct?.words) && ct.words.length > 0 ? ct.words : null;
                  const whisperCueEnd = ctWords ? Number(ctWords[ctWords.length - 1]?.end || 0) - Number(ct?.start || 0) : 0;
                  const durSec = whisperCueEnd > 0.15
                    ? Number((whisperCueEnd + 0.25).toFixed(3))
                    : Math.max(0.25, ct?.duration || buf.duration);
                  return { scene: sh.scene, buffer: buf, trimStart: 0, trimDur: durSec, voice: ct?.voice || kokoroBundle.voice };
                })
              );
              const segByScene = new Map(segResults.map((r) => [r.scene, r]));
              const durationsPerShot = scaledShots.map((s) => {
                const hit = segByScene.get(s.scene);
                return hit ? hit.trimDur : 1.2;
              });
              const packedRaw = rebalanceShotsWithTtsDurations(scaledShots, durationsPerShot, scriptPlan.duration, 0, 0.35);
              const packedEnd = Number((packedRaw[packedRaw.length - 1]?.end || scriptPlan.duration).toFixed(2));
              const expandedForTts =
                packedEnd > scriptPlan.duration + 0.6 ? Math.min(300, Math.ceil(packedEnd + 0.35)) : scriptPlan.duration;
              const rebalanced = packedRaw.map((sh, idx) =>
                idx === packedRaw.length - 1 ? { ...sh, end: expandedForTts } : sh
              );
              effectiveShots = rebalanced;
              const rebalancedCaptions = rebalanced.filter((s) => s.captionText).map((s) => ({ start: s.start, end: s.end, text: s.captionText }));
              const rebalancedVoiceCues = rebalanced.filter((s) => s.captionText).map((s) => {
                const hit = segByScene.get(s.scene);
                return {
                  start: s.start,
                  end: hit ? Number(Math.min(s.end, s.start + hit.trimDur).toFixed(2)) : s.end,
                  text: s.captionText,
                  speaker: s.speaker || 'narrator',
                };
              });
              effectiveDuration = Math.max(4, expandedForTts);
              const lintedSync = validateAndPatchStoryboard(
                { ...patch, duration: effectiveDuration, sceneShots: rebalanced, captions: rebalancedCaptions, voiceCues: rebalancedVoiceCues, wordTimings },
                { strictWordPacing: true }
              ).state;
              Object.assign(patch, {
                duration: lintedSync.duration,
                sceneShots: lintedSync.sceneShots,
                captions: lintedSync.captions,
                voiceCues: lintedSync.voiceCues,
                wordTimings,
                captionY: lintedSync.captionY,
                ttsVoice: kokoroBundle.voice,
              });
              onPatchScene(patch, false);
              ttsSegments = rebalanced
                .map((shot) => {
                  const hit = segByScene.get(shot.scene);
                  return hit ? { buffer: hit.buffer, start: shot.start, end: shot.end, trimStart: 0, trimDur: hit.trimDur } : null;
                })
                .filter((item): item is { buffer: AudioBuffer; start: number; end: number; trimStart: number; trimDur: number } => item !== null);
            } else {
              const lintedSingle = validateAndPatchStoryboard({ ...patch, wordTimings }, { strictWordPacing: true }).state;
              Object.assign(patch, { ...lintedSingle, wordTimings, ttsVoice: kokoroBundle.voice });
              onPatchScene(patch, false);
            }
            setKokoroOfflineBanner('');
            setTtsInfo({ voice: kokoroBundle.voice, duration: Number((kokoroBundle.duration || rawVoiceBuffer.duration).toFixed(1)) });
            ttsStatus = `Kokoro-82M + Whisper Sync (${kokoroBundle.voice})`;
          }
        } catch (ttsErr) {
          ttsEngineRef.current = 'none';
          ttsSegments = null;
          setTtsInfo(null);
          const errDetail = ttsErr instanceof Error ? ttsErr.message : 'Backend unreachable';
          setKokoroOfflineBanner(`Kokoro-82M voiceover offline (${errDetail}) — start backend on port 8000 for audio & word captions.`);
          ttsStatus = 'Voiceover Offline (Kokoro-82M backend required)';
        }
      } else {
        stopTtsPlayback();
        setTtsInfo(null);
      }

      if (ac.signal.aborted || genSessionId !== generationSessionIdRef.current) return;

      let finalAudioBuffer: AudioBuffer | null = rawVoiceBuffer;
      if (automation.enableMusic || rawVoiceBuffer || (ttsSegments && ttsSegments.length > 0)) {
        try {
          const previewSfxBundle = await resolveStoryboardSfx({ ...patch, sceneShots: effectiveShots || [], mood: scriptPlan.mood, musicStyle: scriptPlan.musicStyle });
          const mixed = await renderMixedSceneAudio({
            duration: effectiveDuration,
            mood: scriptPlan.mood,
            sceneTheme: scriptPlan.sceneTheme,
            storyLayout: scriptPlan.storyLayout,
            metaphorTheme: scriptPlan.metaphorTheme,
            musicStyle: scriptPlan.musicStyle,
            includeMusic: automation.enableMusic,
            includeSfx: true,
            ttsAudioBuffer: rawVoiceBuffer,
            ttsSegments,
            voiceCues: patch.voiceCues || [],
            sfxCues: previewSfxBundle?.cues || [],
            resolvedSfxBuffers: previewSfxBundle?.resolvedBuffers || null,
            musicTrackBuffer: previewSfxBundle?.musicTrackBuffer || null,
            sceneShots: effectiveShots || [],
            speechBubbles: effectiveBubbles,
            timelapseCounter: scriptPlan.timelapseCounter || null,
            enabledAssetIds: Array.from(combinedAssetIds),
          });
          if (ac.signal.aborted || genSessionId !== generationSessionIdRef.current) return;
          rawVoiceBufferRef.current = rawVoiceBuffer;
          ttsSegmentsRef.current = ttsSegments;
          finalAudioBuffer = mixed || rawVoiceBuffer;
          setTtsAudioBuffer(finalAudioBuffer);
          ttsAudioBufferRef.current = finalAudioBuffer;
          if (automation.enableMusic) {
            ttsStatus = `${ttsStatus} + Ducked Music (-18 dB) + CC0 SFX`;
          }
        } catch {
          rawVoiceBufferRef.current = rawVoiceBuffer;
          ttsSegmentsRef.current = ttsSegments;
          setTtsAudioBuffer(rawVoiceBuffer);
          ttsAudioBufferRef.current = rawVoiceBuffer;
        }
      } else {
        rawVoiceBufferRef.current = null;
        ttsSegmentsRef.current = null;
        setTtsAudioBuffer(null);
        ttsAudioBufferRef.current = null;
      }

      if (ac.signal.aborted) return;

      setPipelinePhase({
        active: true,
        stage: 'complete',
        headline: 'Refined',
        subtext: 'Scene synchronized — press Play to preview.',
        progressPct: 100,
      });

      sfxRef.current?.unlock();
      sfxRef.current?.playAiComplete(false);
      // Park cleanly at 0.00s so voiceover never plays in the background while video is paused
      seekTo(0, false);

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          mode: 'story',
          text: `Generated "${scriptPlan.title}" (${effectiveDuration}s · ${resolvedFps} FPS · ${scriptPlan.orientation} · Voice: ${resolvedVoice.replace('en-US-', '').replace('en-GB-', '').replace('Neural', '').replace('Multilingual', '')}). ${ttsStatus}.`,
          source: 'system',
          generatedStoryAssets: generatedStoryAssets.length > 0 ? generatedStoryAssets : undefined,
          selectionReport: productionManifest?.selectionReport,
        },
      ]);

      if (automation.autoExportMp4) {
        const exportSnapshot = applyScenePatch(sceneState, patch);
        setTimeout(() => {
          void handleExportMp4(exportSnapshot.orientation, false, exportSnapshot, finalAudioBuffer);
        }, 1200);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Video generation failed unexpectedly';
      sfxRef.current?.playAiComplete(true);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          mode: 'story',
          text: `Video generation error: ${msg}`,
          source: 'system',
        },
      ]);
    } finally {
      if (refineAbortRef.current === ac) refineAbortRef.current = null;
      setPipelinePhase(null);
      setStoryGenerating(false);
    }
  };

  const handleOpenSandboxWithForge = (blueprint: EquipmentBlueprint) => {
    const dynamicActions = Array.from(
      new Set([
        ...(blueprint.supportedActions || []),
        ...extractActionsFromDrawCode(blueprint.drawCode || ''),
      ])
    ).filter(Boolean);
    onOpenSandbox({
      id: '',
      name: blueprint.name,
      assetRole: blueprint.assetRole || 'equipment',
      category: blueprint.category,
      subCategory: blueprint.subCategory,
      tags: blueprint.tags,
      gripType: blueprint.gripType,
      anchor: blueprint.anchor,
      supportedActions: dynamicActions,
      moods: ['forest_calm', 'horror', 'fantasy'],
      description: blueprint.description,
      transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
      isCustom: true,
      drawCode: blueprint.drawCode,
    });
  };

  const handleSaveAndEquipForge = (blueprint: EquipmentBlueprint) => {
    if (onSaveCustomAsset) {
      const dynamicActions = Array.from(
        new Set([
          ...(blueprint.supportedActions || []),
          ...extractActionsFromDrawCode(blueprint.drawCode || ''),
        ])
      ).filter(Boolean);
      const saved = onSaveCustomAsset({
        isCustom: true,
        name: blueprint.name,
        assetRole: blueprint.assetRole || 'equipment',
        category: blueprint.category,
        subCategory: blueprint.subCategory,
        tags: blueprint.tags,
        gripType: blueprint.gripType,
        anchor: blueprint.anchor,
        supportedActions: dynamicActions,
        description: blueprint.description,
        transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
        drawCode: blueprint.drawCode,
      });
      if (!blueprint.compileError && blueprint.drawCode?.trim()) {
        void appendDatasetRecord({
          kind: 'forge_asset',
          prompt: blueprint.description || blueprint.name,
          blueprint: blueprint.detectedBlueprint || {
            name: blueprint.name,
            assetRole: blueprint.assetRole,
            category: blueprint.category,
            tailoredActions: dynamicActions,
          },
          output: {
            name: saved.name,
            assetRole: saved.assetRole,
            category: saved.category,
            anchor: saved.anchor,
            gripType: saved.gripType,
            supportedActions: saved.supportedActions,
            drawCode: saved.drawCode,
          },
        });
      }
      sfxRef.current?.playSaveChime();
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          mode: 'forge',
          text: `Saved & equipped "${saved.name}" (${saved.assetRole}) onto Stage and into ${saved.category}.`,
          source: 'system',
        },
      ]);
    } else {
      handleOpenSandboxWithForge(blueprint);
    }
  };

  const timelineBeats = useMemo(() => {
    const shots = Array.isArray(sceneState.sceneShots) ? sceneState.sceneShots : [];
    if (shots.length >= 2) {
      return shots.map((s) => ({
        id: `shot-${s.scene}`,
        label: s.action || `Scene ${s.scene}`,
        time: Number(s.start || 0),
        endTime: Number(s.end || sceneState.duration),
        scene: s.scene,
      }));
    }
    return getBeatsForTemplate(sceneState.storyTemplate, sceneState.duration).map((b) => ({
      ...b,
      endTime: sceneState.duration,
    }));
  }, [sceneState.sceneShots, sceneState.storyTemplate, sceneState.duration]);

  const activeBeat = useMemo(() => {
    if (Array.isArray(sceneState.sceneShots) && sceneState.sceneShots.length >= 2) {
      let current = timelineBeats[0];
      for (const b of timelineBeats) {
        if (currentTime >= b.time - 0.001) current = b;
      }
      return current || getBeatAtTime(currentTime, sceneState.storyTemplate, sceneState.duration);
    }
    return getBeatAtTime(currentTime, sceneState.storyTemplate, sceneState.duration);
  }, [sceneState.sceneShots, timelineBeats, currentTime, sceneState.storyTemplate, sceneState.duration]);
  const currentFrame = Math.min(
    sceneState.duration * sceneState.fps - 1,
    Math.floor(currentTime * sceneState.fps)
  );
  const isPortrait = sceneState.orientation === '9:16';
  const compactChrome = stageSizeMode === 'l' || stageSizeMode === 'xl';

  return (
    <div
      className={
        minimalPlayerMode
          ? 'grid grid-cols-1 gap-3 flex-1 min-h-0 h-full justify-items-center transition-all duration-200'
          : `grid grid-cols-1 ${getStageGridClass(
              stageSizeMode,
              leftCollapsed,
              rightCollapsed
            )} gap-3 flex-1 min-h-0 h-full transition-all duration-200`
      }
    >
      {/* LEFT SIDEBAR: Collapsible 3-Mode AI Studio (Story / Edit / Forge) */}
      {!minimalPlayerMode && (
      <AiSceneDirectorSidebar
        collapsed={leftCollapsed}
        onToggleCollapse={() => setLeftCollapsed((v) => !v)}
        mode={aiMode}
        onChangeMode={setAiMode}
        sceneState={sceneState}
        messages={messages}
        busy={directorBusy}
        storyGenerating={storyGenerating}
        isExporting={isExporting}
        exportProgress={exportProgress}
        canUndo={canUndo}
        selectedModel={selectedModel}
        availableModels={[
          ...(cloudChoiceValue ? [cloudChoiceValue] : []),
          ...(settings.providers.ollama.discovered_models || []),
        ]}
        probingOllama={probingOllama}
        settings={settings}
        ttsInfo={ttsInfo}
        sfxEngine={sfxRef.current}
        onSelectModel={handleSelectModelPersist}
        onLoadManholeTrapDemo={() => {
          const preset = buildManholeRoundTrapPreset(assetCatalog);
          stopTtsPlayback();
          rawVoiceBufferRef.current = null;
          ttsSegmentsRef.current = null;
          ttsEngineRef.current = 'none';
          setTtsAudioBuffer(null);
          ttsAudioBufferRef.current = null;
          setTtsInfo(null);
          onPatchScene(preset, true);
          seekTo(0, false);
        }}
        onLoadFiveBulletsDemo={() => {
          const preset = buildCowboyFiveBulletsPreset(assetCatalog);
          stopTtsPlayback();
          rawVoiceBufferRef.current = null;
          ttsSegmentsRef.current = null;
          ttsEngineRef.current = 'none';
          setTtsAudioBuffer(null);
          ttsAudioBufferRef.current = null;
          setTtsInfo(null);
          onPatchScene(preset, true);
          seekTo(0, false);
        }}
        onProbeOllama={handleProbeOllama}
        onSendPrompt={handleSendPrompt}
        onApproveStoryProposal={handleApproveStoryProposal}
        onRewriteScriptDuration={(script, nextDur) =>
          handleApproveStoryProposal({
            title: script.title,
            synopsis: script.narrationScript || script.title,
            template: script.template,
            mood: script.mood,
            sceneTheme: script.sceneTheme,
            fps: script.fps,
            orientation: script.orientation,
            duration: nextDur,
            suggestedAssetIds: script.assetIds,
            reply: '',
            source: script.source,
          })
        }
        onGenerateCompleteVideo={handleGenerateCompleteVideo}
        onOpenSandboxWithForge={handleOpenSandboxWithForge}
        onSaveAndEquipForge={handleSaveAndEquipForge}
        onUndo={onUndo}
        onPatchScene={(patch) => onPatchScene(patch, false)}
        onNewChat={() => {
          onReset();
          seekTo(0, false);
          setMessages([]);
          try {
            window.localStorage.removeItem('studio_ai_chat_history_v1');
          } catch {
            // ignore
          }
        }}
        onLoadSceneState={(loaded, autoExport = false) => {
          onPatchScene(loaded, true);
          seekTo(0, false);
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              mode: aiMode,
              text: autoExport
                ? `Loaded "${loaded.storyTitle || 'Showcase'}" and started .MP4 export to Gallery.`
                : 'Loaded sceneState JSON.',
              source: 'system',
            },
          ]);
          if (autoExport) {
            void handleExportMp4(loaded.orientation, false, loaded);
          }
        }}
      />
      )}

      {/* CENTER STAGE: Top Orientation Bar + Edge-to-Edge Previewer + Bottom Mood & Timeline */}
      <div
        className={`flex flex-col rounded-[26px] border border-zinc-200/80 dark:border-white/15 bg-white/80 dark:bg-[#141722]/75 backdrop-blur-xl overflow-hidden shadow-sm min-h-0 ${
          minimalPlayerMode
            ? 'w-full max-w-[460px] h-full self-center'
            : sceneState.orientation === '16:9' && stageSizeMode === 'm'
            ? 'self-center w-full max-h-full'
            : ''
        }`}
      >
        {!minimalPlayerMode && (
        <div
          className={`grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-zinc-200/70 dark:border-white/10 px-4 bg-white/70 dark:bg-black/20 shrink-0 min-h-[48px] ${
            compactChrome ? 'py-2.5' : 'py-3'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100 min-w-0 justify-self-start">
            <Play className="h-3.5 w-3.5 text-amber-500 fill-amber-500 dark:text-[#F5CE4E] dark:fill-[#F5CE4E] shrink-0" />
            {sceneState.storyTitle && (
              <span className="hidden sm:inline truncate max-w-[130px] text-zinc-700 dark:text-zinc-200">
                {sceneState.storyTitle}
              </span>
            )}
            <span className="hidden xl:inline rounded-full bg-zinc-200/70 dark:bg-white/10 px-2 py-0.5 text-[9.5px] font-semibold text-zinc-600 dark:text-zinc-300">
              {aiMode === 'forge' ? 'Forge Studio' : editingVideoTitle ? 'Editing Gallery' : 'AI Director'}
            </span>
          </div>

          {/* Center Aspect Ratio */}
          <div className="justify-self-center flex flex-wrap items-center justify-center gap-1.5">
            <div className="inline-flex items-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] p-0.5 text-[10.5px] font-bold shadow-sm">
              {(
                [
                  ['9:16', 'Portrait 9:16 (1080×1920)'],
                  ['16:9', 'Landscape 16:9 (1920×1080)'],
                ] as const
              ).map(([ori, label]) => {
                const active = sceneState.orientation === ori;
                return (
                  <button
                    key={ori}
                    type="button"
                    disabled={isExporting}
                    onClick={() => {
                      sfxRef.current?.playWheelToggle(ori === '9:16');
                      onPatchScene({ orientation: ori });
                    }}
                    title={label}
                    className={`rounded-full px-3 py-0.5 transition-colors disabled:opacity-50 ${
                      active
                        ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                        : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    {ori === '9:16' ? 'Portrait 9:16' : 'Landscape 16:9'}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 justify-self-end">
            {/* Stage Size Switcher */}
            <div className="hidden lg:inline-flex items-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] p-0.5 text-[10px] font-mono font-bold">
              {(
                [
                  ['m', 'Medium view: full sidebars + full-bleed center stage'],
                  ['l', 'Large view: slimmer sidebars for larger stage preview'],
                  ['xl', 'Theater view: collapses sidebars to 48px rails for max screen size'],
                ] as const
              ).map(([sz, tip]) => (
                <WarmTooltip key={sz} content={tip} side="bottom">
                  <button
                    type="button"
                    onClick={() => handleSelectSizeMode(sz)}
                    className={`rounded-full px-2 py-0.5 uppercase transition-colors ${
                      stageSizeMode === sz
                        ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                        : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    {sz}
                  </button>
                </WarmTooltip>
              ))}
            </div>

            <WarmTooltip content="Open Fullscreen Lightbox Viewer (or double-click canvas)" side="bottom">
              <button
                type="button"
                onClick={() => setCinemaModal(true)}
                aria-label="Fullscreen Lightbox Viewer"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </WarmTooltip>
          </div>
        </div>
        )}

        {/* Outside Top Bar for Forge Sandbox (never overlaps previewer) */}
        {showForgeSandbox && forgedPreviewAsset && (
          <ForgeTopBar
            asset={forgedPreviewAsset}
            isLayer={forgeMeta.isLayer}
            showDummy={forgeShowDummy}
            onToggleDummy={() => setForgeShowDummy((v) => !v)}
            onSaveToLibrary={
              onSaveCustomAsset
                ? (a) => {
                    const dynamicActions =
                      a.supportedActions && a.supportedActions.length > 0
                        ? a.supportedActions
                        : extractActionsFromDrawCode(a.drawCode || '');
                    const saved = onSaveCustomAsset({
                      ...a,
                      supportedActions: dynamicActions,
                      drawCode: a.drawCode || '',
                    });
                    onPatchScene(
                      { enabledAssetIds: Array.from(new Set([...sceneState.enabledAssetIds, saved.id])) },
                      true
                    );
                    sfxRef.current?.playSaveChime();
                    if (saved.drawCode?.trim()) {
                      void appendDatasetRecord({
                        kind: 'forge_asset',
                        prompt: saved.description || saved.name,
                        blueprint: {
                          name: saved.name,
                          assetRole: saved.assetRole,
                          category: saved.category,
                          tailoredActions: saved.supportedActions,
                        },
                        output: {
                          name: saved.name,
                          assetRole: saved.assetRole,
                          category: saved.category,
                          anchor: saved.anchor,
                          gripType: saved.gripType,
                          supportedActions: saved.supportedActions,
                          drawCode: saved.drawCode,
                        },
                      });
                    }
                  }
                : undefined
            }
            onOpenFullSandbox={(a) => onOpenSandbox(a)}
            onClose={() => setForgedPreviewAsset(null)}
          />
        )}

        {/* Full-Bleed Uncropped Canvas Viewport (no outer dark letterbox gaps on M/L) */}
        {kokoroOfflineBanner && (
          <div className="mx-3 mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-red-400/40 bg-red-500/15 px-3 py-1.5 text-[11px] font-medium text-red-200">
            <span>{kokoroOfflineBanner}</span>
            <button
              type="button"
              onClick={() => setKokoroOfflineBanner('')}
              className="shrink-0 rounded-full border border-red-300/30 px-2 py-0.5 text-[10px] hover:bg-red-500/20"
            >
              Dismiss
            </button>
          </div>
        )}

        <div
          ref={viewportRef}
          className={`min-h-0 overflow-hidden p-0 flex items-center justify-center bg-transparent ${
            !showForgeSandbox && sceneState.orientation === '16:9' && stageSizeMode === 'm'
              ? 'w-full aspect-video shrink'
              : 'flex-1'
          }`}
        >
          <div
            style={{ width: `${displaySize.w}px`, height: `${displaySize.h}px` }}
            className="group relative overflow-hidden rounded-2xl bg-black shadow-2xl shrink-0 transition-[width,height] duration-200 ease-out"
          >
            <canvas
              ref={canvasRef}
              width={metrics.width}
              height={metrics.height}
              data-diag={JSON.stringify({ diag: renderDiag, three: threeDiag })}
              onDoubleClick={() => setCinemaModal(true)}
              className="block h-full w-full cursor-pointer"
            />

            <RefineFramePreview
              width={displaySize.w}
              height={displaySize.h}
              orientation={sceneState.orientation}
              isBlankStage={isBlankStage}
              realtime={effectiveRefineRealtime}
              backdropImageUrl={sceneState.backdropImageUrl}
              referenceImageUrl={referenceImageUrl}
              hasOpenAiKey={Boolean(settings.providers.openai?.api_key?.trim())}
              openAiModel={settings.providers.openai?.image_model || 'gpt-image-1'}
              generatingImage={generatingImage}
              onStopRealtime={handleStopRealtime}
              onReplayStages={() => void handleReplayRefineStages()}
              onAttachReference={(url) => void handleAttachReference(url)}
              onGenerateImage={(p) => void handleGenerateRefineImage(p)}
              onApplyBackdrop={(url) => onPatchScene({ backdropImageUrl: url }, true)}
              overlayMode={refineOverlayOpen}
              onCloseOverlay={() => setRefineOverlayOpen(false)}
            />

            {showForgeSandbox && forgedPreviewAsset && (
              <ForgeCenterCanvas
                asset={forgedPreviewAsset}
                width={displaySize.w}
                height={displaySize.h}
                action={forgeAction}
                showDummy={forgeShowDummy}
                recoilTick={forgeRecoilTick}
              />
            )}

            <div className="pointer-events-none absolute right-2.5 top-2.5 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
              <WarmTooltip content="Expand in Lightbox" side="left">
                <button
                  type="button"
                  onClick={() => setCinemaModal(true)}
                  aria-label="Open Lightbox Preview"
                  className="pointer-events-auto flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white hover:bg-black/90"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
              </WarmTooltip>
            </div>

            {isExporting && exportProgress && (
              <div className="pointer-events-auto absolute left-2.5 bottom-2.5 z-20 flex items-center gap-2 rounded-full border border-amber-400/40 bg-black/80 px-3 py-1 text-[10.5px] font-semibold text-amber-200 shadow-lg backdrop-blur">
                <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
                <span>Rendering to Gallery · {Math.round(exportProgress.pct || 0)}%</span>
                <button
                  type="button"
                  onClick={() => exportAbortRef.current?.abort()}
                  className="ml-1 rounded-full border border-white/15 px-1.5 py-0.5 text-[9.5px] text-zinc-200 hover:bg-white/10"
                >
                  Stop
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Outside Bottom Action Bar for Forge Mode (always shown in Forge mode so card matches Story/Edit height, Forge-only controls) */}
        {(aiMode === 'forge' || showForgeSandbox) && (
          <ForgeBottomBar
            action={forgeAction}
            onSelectAction={(next) => {
              sfxRef.current?.playActionTick();
              setForgeAction(next);
            }}
            actionButtons={forgeMeta.actionButtons}
            isFirearm={forgeMeta.isFirearm}
            onFire={() => {
              setForgeAction('fire');
              setForgeRecoilTick((n) => n + 1);
            }}
            hasAsset={Boolean(showForgeSandbox && forgedPreviewAsset)}
            assetName={forgedPreviewAsset?.name || ''}
            assetRole={forgedPreviewAsset?.assetRole || ''}
            assetAnchor={forgedPreviewAsset?.anchor || ''}
            showDummy={forgeShowDummy}
            onToggleDummy={() => setForgeShowDummy((v) => !v)}
            onOpenLab={
              forgedPreviewAsset
                ? () => onOpenSandbox(forgedPreviewAsset)
                : undefined
            }
            onSaveAsset={
              forgedPreviewAsset && onSaveCustomAsset
                ? () => {
                    const dynamicActions =
                      forgedPreviewAsset.supportedActions && forgedPreviewAsset.supportedActions.length > 0
                        ? forgedPreviewAsset.supportedActions
                        : extractActionsFromDrawCode(forgedPreviewAsset.drawCode || '');
                    const saved = onSaveCustomAsset({
                      ...forgedPreviewAsset,
                      supportedActions: dynamicActions,
                      drawCode: forgedPreviewAsset.drawCode || '',
                    });
                    onPatchScene(
                      { enabledAssetIds: Array.from(new Set([...sceneState.enabledAssetIds, saved.id])) },
                      true
                    );
                    sfxRef.current?.playSaveChime();
                    if (saved.drawCode?.trim()) {
                      void appendDatasetRecord({
                        kind: 'forge_asset',
                        prompt: saved.description || saved.name,
                        blueprint: {
                          name: saved.name,
                          assetRole: saved.assetRole,
                          category: saved.category,
                          tailoredActions: saved.supportedActions,
                        },
                        output: {
                          name: saved.name,
                          assetRole: saved.assetRole,
                          category: saved.category,
                          anchor: saved.anchor,
                          gripType: saved.gripType,
                          supportedActions: saved.supportedActions,
                          drawCode: saved.drawCode,
                        },
                      });
                    }
                  }
                : undefined
            }
            compactChrome={compactChrome}
          />
        )}

        {/* Timeline & Transport Controls (minimal Play button in Clean Shorts Player; full controls otherwise) */}
        {aiMode !== 'forge' && minimalPlayerMode && (
          <div className="flex items-center justify-center gap-3 py-2.5 bg-transparent shrink-0">
            <button
              type="button"
              onClick={togglePlay}
              disabled={isExporting}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-gradient-to-br from-amber-500 to-amber-700 px-6 py-2 text-sm font-extrabold text-white shadow-lg hover:brightness-105 disabled:opacity-45"
            >
              {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
              {isPlaying ? 'Pause' : currentTime >= sceneState.duration - 0.1 ? '↻ Replay' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMinimalPlayerMode(false);
                setLeftCollapsed(false);
                setRightCollapsed(false);
                requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
              }}
              className="rounded-full border border-zinc-300 dark:border-white/15 bg-white/80 dark:bg-white/10 px-3 py-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E]"
            >
              Studio Editor
            </button>
          </div>
        )}
        {aiMode !== 'forge' && !minimalPlayerMode && (
        <div
          className={`border-t border-zinc-200/80 dark:border-white/10 px-4 bg-white dark:bg-[#181B24] shrink-0 ${
            compactChrome ? 'py-1.5 space-y-1.5' : 'py-2.5 space-y-2'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <WarmTooltip content={isPlaying ? 'Pause animation playback' : 'Play 12s narrative'} shortcut="Space" side="top">
                <button
                  type="button"
                  onClick={togglePlay}
                  disabled={isExporting}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] px-3.5 py-1.5 text-xs font-semibold text-white dark:text-[#0A0B0E] hover:opacity-90 disabled:opacity-45"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
              </WarmTooltip>
              <WarmTooltip content="Restart playback from 0.00s" side="top">
                <button
                  type="button"
                  onClick={() => {
                    if (!isExporting) {
                      sfxRef.current?.unlock();
                      seekTo(0, true);
                    }
                  }}
                  disabled={isExporting}
                  aria-label="Restart from 0.00s"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-700 dark:text-zinc-200 hover:border-zinc-400"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </WarmTooltip>
              <WarmTooltip content={loopEnabled ? 'Disable continuous loop' : 'Loop 12s playback continuously'} side="top">
                <button
                  type="button"
                  onClick={() => setLoopEnabled((v) => !v)}
                  aria-label="Toggle Loop"
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                    loopEnabled
                      ? 'border-[#0A0B0E] bg-[#0A0B0E] text-white dark:border-[#F5CE4E] dark:bg-[#F5CE4E]/20 dark:text-[#F5CE4E]'
                      : 'border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  <Repeat className="h-3.5 w-3.5" />
                </button>
              </WarmTooltip>
              <WarmTooltip content={sfxMuted ? 'Unmute Audio' : 'Mute Audio'} side="top">
                <button
                  type="button"
                  onClick={() => {
                    const nextMuted = !sfxMuted;
                    setSfxMuted(nextMuted);
                    sfxRef.current?.setMuted(nextMuted);
                    if (nextMuted) stopTtsPlayback();
                  }}
                  aria-label={sfxMuted ? 'Unmute Audio' : 'Mute Audio'}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-700 dark:text-zinc-200 hover:border-zinc-400"
                >
                  {sfxMuted ? <VolumeX className="h-3.5 w-3.5 text-red-400" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
              </WarmTooltip>
            </div>

            {/* Story Mood Pills Centered at Bottom of Video Previewer */}
            <div className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] p-0.5">
              {(['forest_calm', 'horror', 'fantasy'] as const).map((mId) => {
                const active = sceneState.mood === mId;
                const moodTip: Record<'forest_calm' | 'horror' | 'fantasy', string> = {
                  forest_calm: 'Warm twilight forest ambiance & golden fireflies',
                  horror: 'Cold mist, crimson danger tone & tense chimes',
                  fantasy: 'Violet aurora palette & arcane shimmer accents',
                };
                return (
                  <WarmTooltip key={mId} content={moodTip[mId]} side="top">
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => onPatchScene({ mood: mId })}
                      className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold transition-all ${
                        active
                          ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E] shadow-sm'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      {mId}
                    </button>
                  </WarmTooltip>
                );
              })}
            </div>

            <WarmTooltip content={`Current timecode and frame @ ${sceneState.fps} FPS`} side="top">
              <div className="rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] px-3 py-1 font-mono text-[11px] font-semibold text-zinc-800 dark:text-[#F5CE4E]">
                {currentTime.toFixed(2)}s / {sceneState.duration.toFixed(1)}s &bull; F{String(currentFrame).padStart(3, '0')}
              </div>
            </WarmTooltip>
          </div>

          <div className="space-y-1">
            <input
              type="range"
              min={0}
              max={sceneState.duration}
              step={0.01}
              value={currentTime}
              disabled={isExporting}
              onChange={(e) => seekTo(parseFloat(e.target.value), false)}
              aria-label="Timeline scrubber"
              className="w-full h-1.5 accent-[#F5CE4E] cursor-pointer"
            />
            <div className="flex flex-wrap items-center justify-between gap-1 pb-0.5">
              {timelineBeats.map((beat) => {
                const isAct = activeBeat.id === beat.id && currentTime < sceneState.duration - 0.05;
                return (
                  <WarmTooltip key={beat.id} content={`Jump to Scene ${beat.scene} — ${beat.label} (${beat.time.toFixed(1)}s)`} side="top">
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => seekTo(beat.time, false)}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                        isAct
                          ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                          : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10'
                      }`}
                    >
                      {beat.time.toFixed(1)}s S{beat.scene} {beat.label}
                    </button>
                  </WarmTooltip>
                );
              })}
              <WarmTooltip content={`Video End (${sceneState.duration.toFixed(1)}s)`} side="top">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => seekTo(sceneState.duration, false)}
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold transition-colors whitespace-nowrap ${
                    currentTime >= sceneState.duration - 0.05
                      ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                      : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10'
                  }`}
                >
                  {sceneState.duration.toFixed(1)}s End
                </button>
              </WarmTooltip>
            </div>
          </div>
        </div>
        )}
      </div>

      {/* RIGHT PANEL: Collapsible Scene Inspector (Collapsed 52px Rail vs Full Inspector) */}
      {!minimalPlayerMode && (rightCollapsed ? (
        <div className="flex flex-col items-center justify-between rounded-[26px] border border-zinc-200/80 dark:border-white/15 bg-white/80 dark:bg-[#141722]/75 backdrop-blur-xl py-3 px-1.5 shadow-sm min-h-0">
          <div className="flex flex-col items-center gap-2">
            <WarmTooltip content="Expand Scene Inspector Panel" side="left">
              <button
                type="button"
                onClick={() => setRightCollapsed(false)}
                aria-label="Expand Scene Inspector"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E] shadow-sm hover:scale-105 transition-transform"
              >
                <PanelRightOpen className="h-4 w-4" />
              </button>
            </WarmTooltip>

            <div className="my-1 h-px w-6 bg-zinc-200 dark:bg-white/10" />

            <WarmTooltip content="Expand Inspector to browse Scene Assets Folder" side="left">
              <button
                type="button"
                onClick={() => setRightCollapsed(false)}
                aria-label="Open Scene Assets"
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-amber-600 dark:text-[#F5CE4E] hover:border-[#F5CE4E]"
              >
                <FolderOpen className="h-4 w-4" />
              </button>
            </WarmTooltip>

            <WarmTooltip content="Expand Inspector for Slide Commit .MP4 Export" side="left">
              <button
                type="button"
                onClick={() => setRightCollapsed(false)}
                aria-label="Open Export Inspector"
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-emerald-500 hover:border-emerald-400"
              >
                <Film className="h-4 w-4" />
              </button>
            </WarmTooltip>
          </div>

          <WarmTooltip content="Scene Inspector minimized to maximize stage canvas" side="left">
            <span
              style={{ writingMode: 'vertical-rl' }}
              className="font-mono text-[10px] font-bold tracking-widest uppercase text-zinc-400 dark:text-zinc-500"
            >
              INSPECTOR
            </span>
          </WarmTooltip>
        </div>
      ) : (
        <div className="flex flex-col rounded-[26px] border border-zinc-200/80 dark:border-white/15 bg-white/80 dark:bg-[#141722]/75 backdrop-blur-xl overflow-hidden shadow-sm min-h-0">
          <div className="flex items-center justify-between border-b border-zinc-200/70 dark:border-white/10 px-3.5 py-2 bg-white/70 dark:bg-black/20 shrink-0">
            <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100">
              <Sliders className="h-3.5 w-3.5 text-amber-500 dark:text-[#F5CE4E]" />
              Scene Inspector
            </div>
            <div className="flex items-center gap-1.5">
              <WarmTooltip content="Export resolution at active aspect ratio" side="left">
                <span className="font-mono text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                  {metrics.width}&times;{metrics.height}
                </span>
              </WarmTooltip>
              <WarmTooltip content="Minimize Scene Inspector to enlarge canvas" side="left">
                <button
                  type="button"
                  onClick={() => setRightCollapsed(true)}
                  aria-label="Minimize Scene Inspector"
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
                >
                  <PanelRightClose className="h-3.5 w-3.5" />
                </button>
              </WarmTooltip>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-0">
            {/* Inline React Bits Folder -> Sub-Categories -> Scroll Wheel (Right Panel Only) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Scene Assets ({sceneState.enabledAssetIds.length}/{assetCatalog.length})
                </span>
                <div className="flex items-center gap-2">
                  <WarmTooltip content="Browse Folder-Card Asset Library" side="top">
                    <button
                      type="button"
                      onClick={onOpenLibrary}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-[#F5CE4E] hover:underline"
                    >
                      <FolderOpen className="h-3 w-3" />
                      Library
                    </button>
                  </WarmTooltip>
                  <WarmTooltip content="Open Asset Lab & Code Paste-In" side="top">
                    <button
                      type="button"
                      onClick={() => onOpenSandbox(null)}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      <Wrench className="h-3 w-3" />
                      Sandbox
                    </button>
                  </WarmTooltip>
                </div>
              </div>

              <SceneAssetsFolderPanel
                catalog={assetCatalog}
                enabledIds={sceneState.enabledAssetIds}
                disabled={isExporting}
                sfxEngine={sfxRef.current}
                onToggleAsset={(id) => onPatchScene(toggleAssetPatch(sceneState, id))}
              />
            </div>

            {(() => {
              const activeStatefulAssets = sceneState.enabledAssetIds
                .map((id) => assetCatalog.find((a) => a.id === id))
                .filter((a): a is StudioAsset => Boolean(a && (a.supportedActions?.length || (a.drawCode && extractActionsFromDrawCode(a.drawCode).length))));
              if (activeStatefulAssets.length === 0) return null;
              return (
                <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-2.5 space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Active Asset Actions / States
                  </div>
                  <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-zinc-200/70 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.03] px-2 py-1 text-[10.5px]">
                    <span className="font-semibold text-zinc-700 dark:text-zinc-200">Hero & Talk</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => onPatchScene({ heroVisible: sceneState.heroVisible === false })}
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition-colors ${
                          sceneState.heroVisible !== false
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/20 text-rose-600 dark:text-rose-300'
                        }`}
                      >
                        {sceneState.heroVisible !== false ? 'Hero: Shown' : 'Hero: Hidden'}
                      </button>
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => onPatchScene({ speechBubblesEnabled: sceneState.speechBubblesEnabled === false })}
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition-colors ${
                          sceneState.speechBubblesEnabled !== false
                            ? 'bg-amber-500/20 text-amber-700 dark:text-[#F5CE4E]'
                            : 'bg-zinc-200/60 dark:bg-white/10 text-zinc-500'
                        }`}
                      >
                        {sceneState.speechBubblesEnabled !== false ? 'Talk: On' : 'Talk: Off'}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {activeStatefulAssets.map((a) => {
                      const opts =
                        a.supportedActions && a.supportedActions.length > 0
                          ? a.supportedActions
                          : extractActionsFromDrawCode(a.drawCode || '');
                      const currentVal = sceneState.customAssetActions?.[a.id] || '';
                      return (
                        <div key={a.id} className="flex items-center justify-between gap-2 text-[10.5px]">
                          <span className="truncate font-semibold text-zinc-700 dark:text-zinc-200">
                            {a.name}
                          </span>
                          <select
                            disabled={isExporting}
                            value={currentVal}
                            onChange={(e) => {
                              sfxRef.current?.playActionTick();
                              onPatchScene(
                                {
                                  customAssetActions: {
                                    ...(sceneState.customAssetActions || {}),
                                    [a.id]: e.target.value,
                                  },
                                },
                                false
                              );
                            }}
                            className="max-w-[120px] rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2 py-0.5 text-[10px] font-mono text-zinc-800 dark:text-zinc-100"
                          >
                            <option value="">Auto (Scene)</option>
                            {opts.map((act) => (
                              <option key={act} value={act.toLowerCase()}>
                                {act}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Copyright-Free Music Profile */}
            <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                <span>CC0 Music Profile</span>
              </div>
              <select
                aria-label="Copyright-Free Music Profile"
                disabled={isExporting}
                value={sceneState.musicStyle || 'auto'}
                onChange={(e) => {
                  sfxRef.current?.playActionTick();
                  onPatchScene({ musicStyle: e.target.value as MusicStyleId }, false);
                }}
                className="w-full rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2 py-1 text-[10px] font-semibold text-zinc-800 dark:text-zinc-100"
              >
                <option value="auto">Music: Auto (Animation)</option>
                {Object.values(OPEN_CC0_AUDIO_PROFILES).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label.replace(' (CC0)', '')}
                  </option>
                ))}
              </select>
            </div>

            {/* Multi-Angle Puppet Controls (4 Viewing Angles + Modular Wardrobe) */}
            {(() => {
              const shots = Array.isArray(sceneState.sceneShots) ? sceneState.sceneShots : [];
              const activeShotIdx = Math.max(
                0,
                shots.findIndex((sh) => currentTime >= Number(sh.start || 0) && currentTime <= Number(sh.end || 0))
              );
              const activeShot = shots[activeShotIdx] || null;
              const primaryActor =
                Array.isArray(activeShot?.actors) && activeShot.actors.length > 0 ? activeShot.actors[0] : null;
              const activePuppetCfg = (
                (primaryActor?.puppetConfig as Record<string, string> | undefined) ||
                (activeShot?.puppetConfig as Record<string, string> | undefined) ||
                {}
              );
              const curAngle = String(activePuppetCfg.viewAngle || 'front');
              const curOutfit = String(activePuppetCfg.outfit || 'default');
              const curHat = String(activePuppetCfg.hat || 'none');
              const curHair = String(activePuppetCfg.hair || 'short');
              const curBeard = String(activePuppetCfg.beard || 'none');
              const curEye = String(activePuppetCfg.eyeStyle || 'normal');
              const curBrow = String(activePuppetCfg.browStyle || 'neutral');
              const curAction = String(activePuppetCfg.action || activeShot?.action || 'Idle');
              const curEquip = String(activePuppetCfg.equipment || '');
              const curCustomHead = String(activePuppetCfg.customHeadAssetId || '');
              const curCustomTorso = String(activePuppetCfg.customTorsoAssetId || '');
              const curCustomHip = String(activePuppetCfg.customHipAssetId || '');
              const curCustomHand = String(activePuppetCfg.customHandAssetId || '');

              const customHeadOpts = assetCatalog.filter((a) => (a.assetRole || 'equipment') === 'equipment' && a.anchor === 'headWorld' && Boolean(a.drawCode));
              const customTorsoOpts = assetCatalog.filter((a) => (a.assetRole || 'equipment') === 'equipment' && a.anchor === 'torsoWorld' && Boolean(a.drawCode));
              const customHipOpts = assetCatalog.filter((a) => (a.assetRole || 'equipment') === 'equipment' && a.anchor === 'hipWorld' && Boolean(a.drawCode));
              const customHandOpts = assetCatalog.filter(
                (a) => (a.assetRole || 'equipment') === 'equipment' && (a.anchor === 'primaryGrip' || a.anchor === 'supportGrip' || a.anchor === 'handWorld') && Boolean(a.drawCode)
              );

              const updateActivePuppetField = (field: string, value: string, extra?: Record<string, string>) => {
                sfxRef.current?.playActionTick();
                const baseShots =
                  shots.length > 0
                    ? shots.map((sh) => ({ ...sh }))
                    : [
                        {
                          scene: 1,
                          shotId: 'shot_1_0',
                          start: 0,
                          end: sceneState.duration || 45,
                          camera: 'wide_establishing' as const,
                          action: 'Puppet Pose',
                          visualCue: '',
                          captionText: sceneState.captions?.[0]?.text || '',
                        },
                      ];
                const idx = Math.min(baseShots.length - 1, Math.max(0, activeShotIdx));
                const target = { ...baseShots[idx] };
                const patchObj = { [field]: value, ...(extra || {}) };
                target.puppetConfig = { ...(target.puppetConfig || {}), ...patchObj };
                if (field === 'action') {
                  target.action = value;
                }
                if (Array.isArray(target.actors) && target.actors.length > 0) {
                  target.actors = target.actors.map((act, ai) =>
                    ai === 0
                      ? {
                          ...act,
                          ...(field === 'action' ? { action: value } : {}),
                          puppetConfig: {
                            ...((act as { puppetConfig?: Record<string, unknown> }).puppetConfig || {}),
                            ...patchObj,
                          },
                        }
                      : act
                  );
                }
                baseShots[idx] = target;
                onPatchScene({ sceneShots: baseShots }, false);
              };

              const ANGLE_LABELS: Record<string, string> = {
                front: 'Front',
                three_quarter: '3/4',
                side: 'Side',
                back: 'Back',
              };

              return (
                <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    <span>Composer · 4 Angles &amp; Sockets</span>
                    <span className="font-mono text-amber-600 dark:text-[#F5CE4E]">
                      {activeShot ? `S${activeShot.scene}` : 'Stage'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {PUPPET_VIEW_ANGLES.map((ang) => (
                      <button
                        key={ang}
                        type="button"
                        disabled={isExporting}
                        onClick={() => updateActivePuppetField('viewAngle', ang)}
                        className={`rounded-lg border py-1 text-[10px] font-bold transition-colors ${
                          curAngle === ang
                            ? 'border-[#F5CE4E] bg-[#F5CE4E] text-[#0A0B0E]'
                            : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E]/50'
                        }`}
                      >
                        {ANGLE_LABELS[ang] || ang}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Puppet Eyes"
                      disabled={isExporting}
                      value={curEye}
                      onChange={(e) => updateActivePuppetField('eyeStyle', e.target.value)}
                      className="rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2 py-1 text-[10px] font-semibold text-zinc-800 dark:text-zinc-100"
                    >
                      {PUPPET_EYE_PRESETS.map((ey) => (
                        <option key={ey} value={ey}>
                          Eyes: {ey.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Puppet Brows"
                      disabled={isExporting}
                      value={curBrow}
                      onChange={(e) => updateActivePuppetField('browStyle', e.target.value)}
                      className="rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2 py-1 text-[10px] font-semibold text-zinc-800 dark:text-zinc-100"
                    >
                      {PUPPET_BROW_PRESETS.map((br) => (
                        <option key={br} value={br}>
                          Brows: {br}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Puppet Hair"
                      disabled={isExporting}
                      value={curHair}
                      onChange={(e) => updateActivePuppetField('hair', e.target.value)}
                      className="rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2 py-1 text-[10px] font-semibold text-zinc-800 dark:text-zinc-100"
                    >
                      {PUPPET_HAIR_STYLES.map((hr) => (
                        <option key={hr} value={hr}>
                          Hair: {hr}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Puppet Beard"
                      disabled={isExporting}
                      value={curBeard}
                      onChange={(e) => updateActivePuppetField('beard', e.target.value)}
                      className="rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2 py-1 text-[10px] font-semibold text-zinc-800 dark:text-zinc-100"
                    >
                      {PUPPET_BEARD_PRESETS.map((b) => (
                        <option key={b} value={b}>
                          Beard: {b.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Puppet Outfit"
                      disabled={isExporting}
                      value={curCustomTorso ? `asset:${curCustomTorso}` : curOutfit}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v.startsWith('asset:')) {
                          updateActivePuppetField('customTorsoAssetId', v.slice(6), { outfit: 'default' });
                        } else {
                          updateActivePuppetField('outfit', v, { customTorsoAssetId: '' });
                        }
                      }}
                      className="rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2 py-1 text-[10px] font-semibold text-zinc-800 dark:text-zinc-100"
                    >
                      {PUPPET_OUTFITS.map((o) => (
                        <option key={o} value={o}>
                          Outfit: {o.replace(/_/g, ' ')}
                        </option>
                      ))}
                      {customTorsoOpts.map((eq) => (
                        <option key={eq.id} value={`asset:${eq.id}`}>
                          [Lib] {eq.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Puppet Hat"
                      disabled={isExporting}
                      value={curCustomHead ? `asset:${curCustomHead}` : curHat}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v.startsWith('asset:')) {
                          updateActivePuppetField('customHeadAssetId', v.slice(6), { hat: 'none' });
                        } else {
                          updateActivePuppetField('hat', v, { customHeadAssetId: '' });
                        }
                      }}
                      className="rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2 py-1 text-[10px] font-semibold text-zinc-800 dark:text-zinc-100"
                    >
                      {PUPPET_HATS.map((h) => (
                        <option key={h} value={h}>
                          Hat: {h.replace(/_/g, ' ')}
                        </option>
                      ))}
                      {customHeadOpts.map((eq) => (
                        <option key={eq.id} value={`asset:${eq.id}`}>
                          [Lib] {eq.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Puppet Hip Socket"
                      disabled={isExporting}
                      value={curCustomHip}
                      onChange={(e) => updateActivePuppetField('customHipAssetId', e.target.value)}
                      className="rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2 py-1 text-[10px] font-semibold text-zinc-800 dark:text-zinc-100"
                    >
                      <option value="">Hip: none</option>
                      {customHipOpts.map((eq) => (
                        <option key={eq.id} value={eq.id}>
                          Hip: {eq.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Puppet Hand Equipment"
                      disabled={isExporting}
                      value={curCustomHand ? `asset:${curCustomHand}` : curEquip}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v.startsWith('asset:')) {
                          updateActivePuppetField('customHandAssetId', v.slice(6), { equipment: '' });
                        } else {
                          updateActivePuppetField('equipment', v, { customHandAssetId: '' });
                        }
                      }}
                      className="rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2 py-1 text-[10px] font-semibold text-zinc-800 dark:text-zinc-100"
                    >
                      <option value="">Gear: none</option>
                      {['wrench', 'blueprint_roll', 'gavel', 'tape_measure', 'crowbar', 'clipboard', 'mic', 'wheel', 'mallet', 'scroll'].map((eq) => (
                        <option key={eq} value={eq}>
                          Gear: {eq.replace(/_/g, ' ')}
                        </option>
                      ))}
                      {customHandOpts.map((eq) => (
                        <option key={eq.id} value={`asset:${eq.id}`}>
                          [Lib] {eq.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Puppet Skeleton Action"
                      disabled={isExporting}
                      value={PUPPET_ACTION_LIBRARY.find((a) => a.toLowerCase() === curAction.toLowerCase()) || 'Idle'}
                      onChange={(e) => updateActivePuppetField('action', e.target.value)}
                      className="flex-1 min-w-0 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2 py-1 text-[10px] font-semibold text-zinc-800 dark:text-zinc-100"
                    >
                      {PUPPET_ACTION_LIBRARY.map((actOpt) => (
                        <option key={actOpt} value={actOpt}>
                          Action: {actOpt}
                        </option>
                      ))}
                    </select>
                    {onSaveCustomAsset && (
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => {
                          const charName = `Composed ${curOutfit.replace(/_/g, ' ')} Character`;
                          const saved = onSaveCustomAsset({
                            isCustom: true,
                            assetRole: 'character',
                            name: charName,
                            description: `Saved Stage Character Composer preset (${curOutfit}, ${curHat}, ${curHair}, ${curBeard})`,
                            category: 'Characters',
                            subCategory: 'Composed',
                            tags: ['character', 'composed', 'cutout', curOutfit, curHat].filter(Boolean),
                            gripType: 'companion',
                            anchor: 'groundWorld',
                            supportedActions: PUPPET_ACTION_LIBRARY,
                            drawCode: `// @format: cutout_vector\n// @actions: ${PUPPET_ACTION_LIBRARY.join(', ')}\n// Composed Modular Character Puppet`,
                            puppetConfig: {
                              ...activePuppetCfg,
                              outfit: curOutfit,
                              hat: curHat,
                              hair: curHair,
                              beard: curBeard,
                              eyeStyle: curEye,
                              browStyle: curBrow,
                              equipment: curEquip,
                              customHeadAssetId: curCustomHead,
                              customTorsoAssetId: curCustomTorso,
                              customHipAssetId: curCustomHip,
                              customHandAssetId: curCustomHand,
                              viewAngle: curAngle,
                            },
                          });
                          sfxRef.current?.playAiComplete(false);
                          const enabledNext = Array.from(new Set([...(sceneState.enabledAssetIds || []), saved.id]));
                          onPatchScene({ enabledAssetIds: enabledNext }, true);
                        }}
                        className="shrink-0 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[10px] font-bold text-white"
                      >
                        Save Character
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Camera Zoom + Speed Multiplier */}
            <div className="grid grid-cols-2 gap-2">
              <WarmTooltip content="Camera focal zoom (0.85x wide to 1.35x close-up)" side="top" className="block w-full">
                <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-2 space-y-1">
                  <div className="flex items-center justify-between text-[10.5px] font-semibold">
                    <span className="text-zinc-600 dark:text-zinc-300">Zoom</span>
                    <span className="font-mono text-amber-600 dark:text-[#F5CE4E]">
                      {sceneState.cameraZoom.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.85}
                    max={1.35}
                    step={0.05}
                    value={sceneState.cameraZoom}
                    onChange={(e) => onPatchScene({ cameraZoom: parseFloat(e.target.value) }, false)}
                    className="w-full accent-[#F5CE4E] cursor-pointer"
                  />
                </div>
              </WarmTooltip>

              <WarmTooltip content="Adjust playback speed (0.70x slow-mo to 1.40x fast)" side="top" className="block w-full">
                <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-2 space-y-1">
                  <div className="flex items-center justify-between text-[10.5px] font-semibold">
                    <span className="text-zinc-600 dark:text-zinc-300">Speed</span>
                    <span className="font-mono text-amber-600 dark:text-[#F5CE4E]">
                      {sceneState.speedMultiplier.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.7}
                    max={1.4}
                    step={0.05}
                    value={sceneState.speedMultiplier}
                    onChange={(e) => onPatchScene({ speedMultiplier: parseFloat(e.target.value) }, false)}
                    className="w-full accent-[#F5CE4E] cursor-pointer"
                  />
                </div>
              </WarmTooltip>
            </div>
          </div>

          {/* Slide Commit MP4 Export Footer */}
          <div className="border-t border-zinc-200/80 dark:border-white/10 p-3 bg-white dark:bg-[#181B24] shrink-0 space-y-2">
            <SlideCommitExport
              isExporting={isExporting}
              progress={exportProgress}
              exportedFile={lastExportResult}
              disabledReason={webCodecsNote}
              errorMessage={exportError}
              sfxEngine={sfxRef.current}
              onCommitExport={() => void handleExportMp4()}
              onExportOrientation={(ori) => void handleExportMp4(ori, true)}
              onCancelExport={() => exportAbortRef.current?.abort()}
              onResetDone={() => {
                setLastExportResult((prev) => {
                  if (prev) URL.revokeObjectURL(prev.url);
                  return null;
                });
                setExportProgress(null);
                setExportError('');
              }}
            />
          </div>
        </div>
      ))}

      {/* Fullscreen Cinema Lightbox Modal */}
      {cinemaModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-black/92 backdrop-blur-md p-4 sm:p-8 gap-4"
            onClick={() => setCinemaModal(false)}
          >
            <div className="absolute right-6 top-6 z-10">
              <WarmTooltip content="Close Lightbox Viewer" shortcut="Esc" side="left">
                <button
                  type="button"
                  onClick={() => setCinemaModal(false)}
                  aria-label="Close Lightbox"
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors"
                >
                  <X className="h-5 w-5" />
                </button>
              </WarmTooltip>
            </div>

            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex flex-col items-center gap-3 max-h-[92vh] max-w-[94vw]"
            >
              <canvas
                ref={modalCanvasRef}
                width={metrics.width}
                height={metrics.height}
                onClick={togglePlay}
                style={{
                  aspectRatio: isPortrait ? '9 / 16' : '16 / 9',
                }}
                className="max-h-[78vh] max-w-[90vw] w-auto h-auto rounded-2xl border border-white/20 bg-black object-contain shadow-2xl cursor-pointer"
              />

              <div className="flex flex-wrap items-center gap-3 rounded-full border border-white/15 bg-[#121520]/90 px-4 py-2 backdrop-blur-xl">
                <WarmTooltip content={isPlaying ? 'Pause' : 'Play'} side="top">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#F5CE4E] px-3.5 py-1 text-xs font-bold text-[#0A0B0E]"
                  >
                    {isPlaying ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                    {isPlaying ? 'Pause' : 'Play'}
                  </button>
                </WarmTooltip>
                <WarmTooltip content="Restart from 0.00s" side="top">
                  <button
                    type="button"
                    onClick={() => {
                      sfxRef.current?.unlock();
                      seekTo(0, true);
                    }}
                    aria-label="Restart"
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </WarmTooltip>
                <input
                  type="range"
                  min={0}
                  max={sceneState.duration}
                  step={0.01}
                  value={currentTime}
                  onChange={(e) => seekTo(parseFloat(e.target.value), false)}
                  className="w-48 sm:w-72 accent-[#F5CE4E] cursor-pointer"
                />
                <span className="font-mono text-xs font-semibold text-[#F5CE4E]">
                  {currentTime.toFixed(2)}s / {sceneState.duration.toFixed(1)}s
                </span>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
