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
import { type StudioAsset } from '../procedural/assets/assetRegistry.js';
import {
  buildEquipmentBlueprintLocally,
  pickBestVoiceForStory,
  type EquipmentBlueprint,
  type ForgeAssetRole,
  type StoryProposal,
  type StoryScriptPlan,
} from '../procedural/director/fallbackParser.js';
import {
  buildScriptWithAI,
  directSceneWithAI,
  discoverOllamaModels,
  forgeEquipmentWithAI,
  proposeStoryWithAI,
} from '../procedural/director/ollamaDirector.js';
import { renderMixedSceneAudio } from '../procedural/engine/audioMixer.js';
import { ProceduralSfxEngine } from '../procedural/engine/sfx.js';
import { getStageMetrics, renderAt } from '../procedural/engine/timeline.js';
import {
  checkWebCodecsSupport,
  exportProceduralMp4,
  type ExportProgress,
} from '../procedural/export/mp4Exporter.js';
import { MOOD_PRESETS, type MoodId } from '../procedural/state/moods.js';
import {
  applyScenePatch,
  diffSceneState,
  getBeatAtTime,
  getBeatsForTemplate,
  toggleAssetPatch,
  validateSceneContinuity,
  type ProceduralSceneState,
} from '../procedural/state/sceneState.js';
import type { StudioSettings } from '../types';
import {
  AiSceneDirectorSidebar,
  type DirectorChatEntry,
  type DirectorMode,
  type StoryAutomationOptions,
} from './AiSceneDirectorSidebar';
import { SceneAssetsFolderPanel } from './SceneAssetsFolderPanel';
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
    mood: string;
    duration: number;
    sizeBytes: number;
    blob: Blob;
    sceneState: ProceduralSceneState;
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
  const [selectedModel, setSelectedModel] = useState(
    settings.providers.ollama.discovered_models?.[0] || 'qwen3'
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

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [displaySize, setDisplaySize] = useState<{ w: number; h: number }>({ w: 200, h: 356 });

  // TTS state
  const [ttsInfo, setTtsInfo] = useState<{ voice: string; duration: number } | null>(null);
  const [ttsAudioBuffer, setTtsAudioBuffer] = useState<AudioBuffer | null>(null);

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
  const ttsSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const lastSpokenCueRef = useRef<number>(-1);
  const exportAbortRef = useRef<AbortController | null>(null);

  if (!sfxRef.current) {
    sfxRef.current = new ProceduralSfxEngine();
  }

  const metrics = useMemo(() => getStageMetrics(sceneState.orientation), [sceneState.orientation]);

  const drawAllCanvases = useCallback(
    (seconds: number, allowAudio: boolean) => {
      const mainCanvas = canvasRef.current;
      const mainCtx = mainCanvas?.getContext('2d', { alpha: false });
      if (mainCanvas && mainCtx) {
        renderAt(
          mainCtx,
          mainCanvas.width,
          mainCanvas.height,
          seconds,
          sceneState,
          allowAudio,
          allowAudio ? sfxRef.current : null,
          assetCatalog
        );
      }

      if (cinemaModal && modalCanvasRef.current) {
        const mCanvas = modalCanvasRef.current;
        if (mCanvas.width !== metrics.width || mCanvas.height !== metrics.height) {
          mCanvas.width = metrics.width;
          mCanvas.height = metrics.height;
        }
        const mCtx = mCanvas.getContext('2d', { alpha: false });
        if (mCtx) {
          renderAt(mCtx, mCanvas.width, mCanvas.height, seconds, sceneState, false, null, assetCatalog);
        }
      }
    },
    [sceneState, assetCatalog, cinemaModal, metrics.width, metrics.height]
  );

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
  }, [metrics.width, metrics.height, stageSizeMode, leftCollapsed, rightCollapsed]);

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

  const stopTtsPlayback = useCallback(() => {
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

  const speakCueFallback = useCallback((text: string, voiceId: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices();
      const isFemale = voiceId.toLowerCase().includes('aria');
      const isUk = voiceId.includes('en-GB');
      const matched =
        voices.find((v) => isUk && v.lang.startsWith('en-GB')) ||
        voices.find((v) =>
          isFemale
            ? /aria|jenny|zira|samantha|female/i.test(v.name)
            : /david|mark|andrew|ryan|guy|daniel|male/i.test(v.name)
        ) ||
        voices.find((v) => v.lang.startsWith('en'));
      if (matched) utter.voice = matched;
      utter.pitch = isFemale ? 1.1 : voiceId.includes('Christopher') ? 0.88 : 1.0;
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore browser speech errors
    }
  }, []);

  const startTtsPlaybackAt = useCallback(
    (offsetSec: number) => {
      stopTtsPlayback();
      if (!ttsAudioBuffer || sfxMuted || offsetSec >= ttsAudioBuffer.duration) return;
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!ttsCtxRef.current) ttsCtxRef.current = new AudioCtx();
        const actx = ttsCtxRef.current;
        if (actx.state === 'suspended') void actx.resume();
        const src = actx.createBufferSource();
        src.buffer = ttsAudioBuffer;
        src.connect(actx.destination);
        src.start(0, Math.max(0, offsetSec));
        ttsSourceRef.current = src;
      } catch {
        // ignore
      }
    },
    [ttsAudioBuffer, sfxMuted, stopTtsPlayback]
  );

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
          setIsPlaying(false);
        }
      }

      timeRef.current = nextT;
      setCurrentTime(nextT);
      drawAllCanvases(nextT, true);

      // Browser Web Speech fallback narration synced to caption cues when Edge-TTS server is offline
      if (!sfxMuted && !ttsInfo && sceneState.ttsText.trim() && sceneState.captions.length > 0) {
        const cueIdx = sceneState.captions.findIndex(
          (c) => nextT >= c.start && nextT <= c.end
        );
        if (cueIdx !== -1 && cueIdx !== lastSpokenCueRef.current) {
          lastSpokenCueRef.current = cueIdx;
          speakCueFallback(sceneState.captions[cueIdx].text, sceneState.ttsVoice || 'auto');
        }
      }

      if (nextT < dur || loopEnabled) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, loopEnabled, sfxMuted, ttsInfo, sceneState.speedMultiplier, sceneState.duration, sceneState.ttsText, sceneState.captions, sceneState.ttsVoice, drawAllCanvases, startTtsPlaybackAt, stopTtsPlayback, speakCueFallback]);

  const seekTo = useCallback(
    (seconds: number, resumePlay = false) => {
      const clamped = Math.max(0, Math.min(sceneState.duration, seconds));
      setIsPlaying(false);
      stopTtsPlayback();
      timeRef.current = clamped;
      setCurrentTime(clamped);
      sfxRef.current?.resetAtTime(clamped);
      drawAllCanvases(clamped, false);
      if (resumePlay) {
        sfxRef.current?.unlock();
        setIsPlaying(true);
        startTtsPlaybackAt(clamped);
      }
    },
    [sceneState.duration, drawAllCanvases, startTtsPlaybackAt, stopTtsPlayback]
  );

  useEffect(() => {
    if (!onStatusUpdate) return;
    const beat = getBeatAtTime(currentTime);
    onStatusUpdate({
      scene: beat.scene,
      orientation: sceneState.orientation,
      mood: sceneState.mood,
      isExporting,
      exportPct: exportProgress?.pct ?? 0,
    });
  }, [currentTime, sceneState.orientation, sceneState.mood, isExporting, exportProgress?.pct, onStatusUpdate]);

  const togglePlay = () => {
    if (isExporting) return;
    sfxRef.current?.unlock();
    if (isPlaying) {
      setIsPlaying(false);
      stopTtsPlayback();
    } else if (timeRef.current >= sceneState.duration - 0.02) {
      seekTo(0, true);
    } else {
      sfxRef.current?.resetAtTime(timeRef.current);
      setIsPlaying(true);
      startTtsPlaybackAt(timeRef.current);
    }
  };

  const handleExportMp4 = useCallback(
    async (overrideOrientation?: '9:16' | '16:9', autoDownload = false) => {
      if (isExporting) return;
      const exportOrientation = overrideOrientation || sceneState.orientation;
      const exportState =
        exportOrientation !== sceneState.orientation
          ? { ...sceneState, orientation: exportOrientation }
          : sceneState;
      const exportMetrics = getStageMetrics(exportOrientation);

      setIsPlaying(false);
      stopTtsPlayback();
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
        const result = await exportProceduralMp4({
          state: exportState,
          ttsAudioBuffer,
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
        });

        onVideoExported?.({
          title: exportState.storyTitle || result.filename,
          filename: result.filename,
          orientation: exportOrientation,
          mood: exportState.mood,
          duration: exportState.duration,
          sizeBytes: result.blob.size,
          blob: result.blob,
          sceneState: exportState,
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

        setExportProgress((prev) =>
          prev
            ? {
                ...prev,
                pct: 100,
                stage: result.hasAudio
                  ? 'Exported MP4 with Edge-TTS audio!'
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
    [assetCatalog, isExporting, onVideoExported, sceneState, sfxMuted, stopTtsPlayback, ttsAudioBuffer]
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

  const handleProbeOllama = async () => {
    setProbingOllama(true);
    const baseUrl = settings.providers.ollama.base_url || 'http://localhost:11434';
    const res = await discoverOllamaModels(baseUrl, 2500);
    setProbingOllama(false);
    if (res.online && res.models.length > 0) {
      const best = res.models.find((m) => m.includes('qwen3')) || res.models[0];
      setSelectedModel(best);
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
    }
  };

  const handleSendPrompt = async (
    promptText: string,
    activeMode: DirectorMode,
    promptOpts?: { forgeRole?: ForgeAssetRole }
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
    const forceLocal = selectedModel === '__local__';
    const activeModelName = forceLocal ? 'qwen3' : selectedModel;

    try {
      if (activeMode === 'story') {
        const proposal = await proposeStoryWithAI(promptText, sceneState, {
          baseUrl: ollamaBaseUrl,
          model: activeModelName,
          forceLocal,
          assetCatalog,
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            mode: 'story',
            text: proposal.reply,
            source: proposal.source,
            model: activeModelName,
            thoughts: proposal.thoughts,
            thoughtSec: proposal.thoughtSec,
            storyProposal: proposal,
          },
        ]);
        return;
      }

      if (activeMode === 'forge') {
        const lastForged = [...messages]
          .reverse()
          .find((m) => m.mode === 'forge' && m.forgedEquipment)?.forgedEquipment || null;
        const forged = await forgeEquipmentWithAI(promptText, {
          baseUrl: ollamaBaseUrl,
          model: activeModelName,
          forceLocal,
          assetRole: promptOpts?.forgeRole,
          previousBlueprint: lastForged,
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            mode: 'forge',
            text: forged.compileError
              ? `Forge error: ${forged.compileError}`
              : `Designed "${forged.name}" (${forged.assetRole}) for ${forged.anchor}. Test alignment in Sandbox or Save & Equip directly.`,
            source: forged.source,
            model: activeModelName,
            thoughts: forged.thoughts,
            thoughtSec: forged.thoughtSec,
            forgedEquipment: forged.drawCode ? forged : undefined,
          },
        ]);
        return;
      }

      // Mode 2: Edit Video
      const res = await directSceneWithAI(promptText, sceneState, {
        baseUrl: ollamaBaseUrl,
        model: activeModelName,
        forceLocal,
        history: messages
          .filter((m) => m.mode === 'edit')
          .slice(-6)
          .map((m) => ({ role: m.role, text: m.text })),
        assetCatalog,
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

      const prevSnap = sceneState;
      const nextSnap = applyScenePatch(prevSnap, res.patch);
      const diff = diffSceneState(prevSnap, nextSnap);
      const continuityWarnings = validateSceneContinuity(nextSnap);
      onPatchScene(res.patch, true);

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
    } finally {
      setDirectorBusy(false);
    }
  };

  const handleApproveStoryProposal = async (proposal: StoryProposal) => {
    setDirectorBusy(true);
    try {
      const ollamaBaseUrl = settings.providers.ollama.base_url || 'http://localhost:11434';
      const forceLocal = selectedModel === '__local__';
      const scriptPlan = await buildScriptWithAI(proposal, {
        baseUrl: ollamaBaseUrl,
        model: forceLocal ? 'qwen3' : selectedModel,
        forceLocal,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          mode: 'story',
          text: `Script & captions built for "${scriptPlan.title}". Review or edit lines below, configure voice/captions, and approve video generation.`,
          source: scriptPlan.source,
          thoughts: scriptPlan.thoughts,
          thoughtSec: scriptPlan.thoughtSec,
          storyScript: scriptPlan,
        },
      ]);
    } finally {
      setDirectorBusy(false);
    }
  };

  const handleGenerateCompleteVideo = async (
    scriptPlan: StoryScriptPlan,
    automation: StoryAutomationOptions
  ) => {
    setStoryGenerating(true);
    try {
      // Split any edited narration into balanced timed caption cues across duration
      const sentences = scriptPlan.narrationScript
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const segCount = Math.max(1, sentences.length);
      const segDur = scriptPlan.duration / segCount;
      const liveCaptions =
        sentences.length > 0
          ? sentences.map((text, idx) => ({
              start: Number((idx * segDur).toFixed(2)),
              end: Number(((idx + 1) * segDur - 0.1).toFixed(2)),
              text,
            }))
          : scriptPlan.captions;

      const resolvedVoice =
        automation.voiceId === 'auto'
          ? pickBestVoiceForStory(scriptPlan)
          : automation.voiceId;

      const fullStoryText = `${scriptPlan.title} ${scriptPlan.narrationScript}`;
      const isTwoFriends =
        /\b(two|2)\s+(friends|adventurers|explorers|travelers|companions|partners|rangers)\b|\bduo\b|\btogether\b/i.test(
          fullStoryText
        );

      // Synthesize optional story-matched new assets (FX / Companion / Backdrop) user can save to Library
      const generatedStoryAssets: EquipmentBlueprint[] = [];
      if (/\b(snow|rain|storm|ember|enchanted|spark|magic|aura)\b/i.test(fullStoryText)) {
        const fxPrompt = /snow/i.test(fullStoryText)
          ? 'Drifting Snow FX'
          : /rain|storm/i.test(fullStoryText)
          ? 'Storm Rain FX'
          : 'Floating Embers FX';
        const fxBp = buildEquipmentBlueprintLocally(fxPrompt, { assetRole: 'overlay' });
        if (fxBp.drawCode) generatedStoryAssets.push(fxBp);
      }
      if (/\b(drone|bot|spirit|owl|companion|friend)\b/i.test(fullStoryText)) {
        const charPrompt = /drone|bot/i.test(fullStoryText)
          ? 'Hover Scout Drone'
          : 'Forest Spirit Companion';
        const charBp = buildEquipmentBlueprintLocally(charPrompt, { assetRole: 'character' });
        if (charBp.drawCode) generatedStoryAssets.push(charBp);
      }
      if (/\b(cyber|neon|city|peaks|mountains|ruins)\b/i.test(fullStoryText)) {
        const bgPrompt = /cyber|neon|city/i.test(fullStoryText)
          ? 'Neon Skyline Backdrop'
          : 'Midnight Peaks Backdrop';
        const bgBp = buildEquipmentBlueprintLocally(bgPrompt, { assetRole: 'background' });
        if (bgBp.drawCode) generatedStoryAssets.push(bgBp);
      }

      const resolvedFps =
        automation.fpsMode && automation.fpsMode !== 'auto'
          ? automation.fpsMode
          : scriptPlan.fps || settings.render_defaults.fps || 30;

      const patch: Partial<ProceduralSceneState> = {
        storyTitle: scriptPlan.title,
        storyTemplate: scriptPlan.template,
        sceneTheme: scriptPlan.sceneTheme || 'forest',
        fps: resolvedFps,
        mood: scriptPlan.mood,
        orientation: scriptPlan.orientation,
        duration: scriptPlan.duration,
        enabledAssetIds: scriptPlan.assetIds,
        twoFriendsMode: isTwoFriends,
        captionEnabled: automation.enableCaptions,
        captionStyle: automation.captionStyle,
        titleOverlayEnabled: automation.enableTitleOverlay,
        musicEnabled: automation.enableMusic,
        captions: liveCaptions,
        ttsText: scriptPlan.narrationScript,
        ttsVoice: resolvedVoice,
      };
      onPatchScene(patch, true);

      let rawVoiceBuffer: AudioBuffer | null = null;
      let ttsStatus = 'Captions + Procedural SFX active';
      if (automation.enableVoiceover && scriptPlan.narrationScript.trim()) {
        try {
          const { arrayBuffer, voice, duration } = await api.synthesizeTts(
            scriptPlan.narrationScript,
            resolvedVoice
          );
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            if (!ttsCtxRef.current) ttsCtxRef.current = new AudioCtx();
            rawVoiceBuffer = await ttsCtxRef.current.decodeAudioData(arrayBuffer.slice(0));
            setTtsInfo({ voice, duration: duration || rawVoiceBuffer.duration });
            ttsStatus = `Voiceover (${voice})`;
          }
        } catch {
          setTtsInfo(null);
          ttsStatus = 'Voiceover (Browser Speech Fallback)';
        }
      } else {
        stopTtsPlayback();
        setTtsInfo(null);
      }

      if (automation.enableMusic || rawVoiceBuffer) {
        try {
          const mixed = await renderMixedSceneAudio({
            duration: scriptPlan.duration,
            mood: scriptPlan.mood,
            includeMusic: automation.enableMusic,
            includeSfx: true,
            ttsAudioBuffer: rawVoiceBuffer,
          });
          setTtsAudioBuffer(mixed || rawVoiceBuffer);
          if (automation.enableMusic) {
            ttsStatus = `${ttsStatus} + Free Ambient Music`;
          }
        } catch {
          setTtsAudioBuffer(rawVoiceBuffer);
        }
      } else {
        setTtsAudioBuffer(null);
      }

      sfxRef.current?.unlock();
      seekTo(0, true);

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          mode: 'story',
          text: `Generated "${scriptPlan.title}" (${scriptPlan.duration}s · ${scriptPlan.orientation} · Voice: ${resolvedVoice.replace('en-US-', '').replace('en-GB-', '').replace('Neural', '').replace('Multilingual', '')}). ${ttsStatus}.`,
          source: 'system',
          generatedStoryAssets: generatedStoryAssets.length > 0 ? generatedStoryAssets : undefined,
        },
      ]);

      if (automation.autoExportMp4) {
        setTimeout(() => {
          void handleExportMp4();
        }, 250);
      }
    } finally {
      setStoryGenerating(false);
    }
  };

  const handleOpenSandboxWithForge = (blueprint: EquipmentBlueprint) => {
    onOpenSandbox({
      id: '',
      name: blueprint.name,
      assetRole: blueprint.assetRole || 'equipment',
      category: blueprint.category,
      subCategory: blueprint.subCategory,
      tags: blueprint.tags,
      gripType: blueprint.gripType,
      anchor: blueprint.anchor,
      supportedActions: ['Idle', 'Walk', 'Aim', 'Fire'],
      moods: ['forest_calm', 'horror', 'fantasy'],
      description: blueprint.description,
      transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
      isCustom: true,
      drawCode: blueprint.drawCode,
    });
  };

  const handleSaveAndEquipForge = (blueprint: EquipmentBlueprint) => {
    if (onSaveCustomAsset) {
      onSaveCustomAsset({
        isCustom: true,
        name: blueprint.name,
        assetRole: blueprint.assetRole || 'equipment',
        category: blueprint.category,
        subCategory: blueprint.subCategory,
        tags: blueprint.tags,
        gripType: blueprint.gripType,
        anchor: blueprint.anchor,
        description: blueprint.description,
        transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
        drawCode: blueprint.drawCode,
      });
      sfxRef.current?.playWheelToggle(true);
    } else {
      handleOpenSandboxWithForge(blueprint);
    }
  };

  const timelineBeats = useMemo(
    () => getBeatsForTemplate(sceneState.storyTemplate, sceneState.duration),
    [sceneState.storyTemplate, sceneState.duration]
  );
  const activeBeat = getBeatAtTime(currentTime, sceneState.storyTemplate, sceneState.duration);
  const currentFrame = Math.min(
    sceneState.duration * sceneState.fps - 1,
    Math.floor(currentTime * sceneState.fps)
  );
  const isPortrait = sceneState.orientation === '9:16';
  const compactChrome = stageSizeMode === 'l' || stageSizeMode === 'xl';

  return (
    <div
      className={`grid grid-cols-1 ${getStageGridClass(
        stageSizeMode,
        leftCollapsed,
        rightCollapsed
      )} gap-3 flex-1 min-h-0 h-full transition-all duration-200`}
    >
      {/* LEFT SIDEBAR: Collapsible 3-Mode AI Studio (Story / Edit / Forge) */}
      <AiSceneDirectorSidebar
        collapsed={leftCollapsed}
        onToggleCollapse={() => setLeftCollapsed((v) => !v)}
        mode={aiMode}
        onChangeMode={setAiMode}
        sceneState={sceneState}
        messages={messages}
        busy={directorBusy}
        storyGenerating={storyGenerating}
        canUndo={canUndo}
        selectedModel={selectedModel}
        availableModels={settings.providers.ollama.discovered_models || []}
        probingOllama={probingOllama}
        settings={settings}
        ttsInfo={ttsInfo}
        onSelectModel={setSelectedModel}
        onProbeOllama={handleProbeOllama}
        onSendPrompt={handleSendPrompt}
        onApproveStoryProposal={handleApproveStoryProposal}
        onGenerateCompleteVideo={handleGenerateCompleteVideo}
        onOpenSandboxWithForge={handleOpenSandboxWithForge}
        onSaveAndEquipForge={handleSaveAndEquipForge}
        onUndo={onUndo}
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
        onLoadSceneState={(loaded) => {
          onPatchScene(loaded, true);
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              mode: aiMode,
              text: 'Loaded sceneState JSON.',
              source: 'system',
            },
          ]);
        }}
      />

      {/* CENTER STAGE: Top Orientation Bar + Edge-to-Edge Previewer + Bottom Mood & Timeline */}
      <div className="flex flex-col rounded-[26px] border border-zinc-200/80 dark:border-white/15 bg-white/80 dark:bg-[#141722]/75 backdrop-blur-xl overflow-hidden shadow-sm min-h-0">
        <div
          className={`grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-zinc-200/70 dark:border-white/10 px-3 bg-white/70 dark:bg-black/20 shrink-0 ${
            compactChrome ? 'py-1.5' : 'py-2'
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
              {editingVideoTitle ? `Editing Gallery` : 'Live Template'}
            </span>
          </div>

          {/* True Geometric Center Orientation Switcher on Top of Previewer */}
          <div className="justify-self-center inline-flex items-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] p-0.5 text-[10.5px] font-semibold">
            {(['9:16', '16:9'] as const).map((ori) => (
              <WarmTooltip
                key={ori}
                content={ori === '9:16' ? 'Vertical 540×960 Shorts / Reels framing' : 'Widescreen 960×540 Landscape framing'}
                side="bottom"
              >
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => onPatchScene({ orientation: ori })}
                  className={`rounded-full px-2.5 py-0.5 transition-all ${
                    sceneState.orientation === ori
                      ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E] shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {ori === '9:16' ? '9:16 Portrait' : '16:9 Landscape'}
                </button>
              </WarmTooltip>
            ))}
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

            <WarmTooltip content={`Current story beat (${activeBeat.time.toFixed(1)}s)`} side="bottom">
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold border ${
                  activeBeat.scene === 2
                    ? 'border-emerald-300 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-300 dark:border-[#F5CE4E]/35 bg-amber-50 dark:bg-[#F5CE4E]/15 text-amber-800 dark:text-[#F5CE4E]'
                }`}
              >
                S{activeBeat.scene}: {activeBeat.label}
              </span>
            </WarmTooltip>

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

        {/* Full-Bleed Uncropped Canvas Viewport (no outer dark letterbox gaps on M/L) */}
        <div
          ref={viewportRef}
          className="flex-1 min-h-0 overflow-hidden p-0 flex items-center justify-center bg-transparent"
        >
          <div
            style={{ width: `${displaySize.w}px`, height: `${displaySize.h}px` }}
            className="group relative overflow-hidden bg-black shadow-2xl shrink-0 transition-[width,height] duration-200 ease-out"
          >
            <canvas
              ref={canvasRef}
              width={metrics.width}
              height={metrics.height}
              onDoubleClick={() => setCinemaModal(true)}
              className="block h-full w-full cursor-pointer"
            />

            <div className="absolute right-2.5 top-2.5 opacity-0 group-hover:opacity-100 transition-opacity">
              <WarmTooltip content="Expand in Lightbox" side="left">
                <button
                  type="button"
                  onClick={() => setCinemaModal(true)}
                  aria-label="Open Lightbox Preview"
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white hover:bg-black/90"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
              </WarmTooltip>
            </div>
          </div>
        </div>

        {/* Timeline & Transport Controls */}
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
              {(Object.keys(MOOD_PRESETS) as MoodId[]).map((mId) => {
                const active = sceneState.mood === mId;
                const moodTip: Record<MoodId, string> = {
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
            <div className="flex items-center justify-between gap-1 overflow-x-auto pb-0.5">
              {timelineBeats.map((beat) => {
                const isAct = activeBeat.id === beat.id;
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
                      {beat.time.toFixed(1)}s {beat.label}
                    </button>
                  </WarmTooltip>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT PANEL: Collapsible Scene Inspector (Collapsed 52px Rail vs Full Inspector) */}
      {rightCollapsed ? (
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
          <div className="border-t border-zinc-200/80 dark:border-white/10 p-3 bg-white dark:bg-[#181B24] shrink-0">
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
      )}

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
