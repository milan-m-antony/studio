import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpRight,
  Box,
  Cpu,
  Film,
  FolderOpen,
  Moon,
  Plus,
  Settings,
  Sun,
  Video,
  Wrench,
} from 'lucide-react';
import { AssetLibraryView } from './components/AssetLibraryView';
import { AssetSandboxView } from './components/AssetSandboxView';
import { LaserFlow } from './components/LaserFlow';
import {
  ProceduralStage,
} from './components/ProceduralStage';
import type {
  DirectorChatEntry,
  DirectorMode,
} from './components/AiSceneDirectorSidebar';
import { StudioSettingsView } from './components/StudioSettingsView';
import { ThreeSandboxView } from './components/ThreeSandboxView';
import { VideoGalleryView } from './components/VideoGalleryView';
import {
  getAiRuntimeStatus,
  subscribeAiRuntimeStatus,
  type AiRuntimeStatus,
} from './procedural/director/ollamaDirector.js';
import { WarmTooltip, WarmTooltipProvider } from './components/WarmTooltip';
import {
  clearExportedGallery,
  deleteExportedVideo,
  listExportedVideos,
  saveExportedVideo,
  type ExportedVideoRecord,
} from './utils/exportedGallery';
import { exportProceduralMp4 } from './procedural/export/mp4Exporter.js';
import {
  deleteCustomAsset,
  getAssetCatalog,
  saveCustomAsset,
  type StudioAsset,
} from './procedural/assets/assetRegistry.js';
import {
  applyScenePatch,
  createInitialSceneState,
  diffSceneState,
  resetSceneState,
  toggleAssetPatch,
  type ProceduralSceneState,
} from './procedural/state/sceneState.js';
import type { StudioSettings } from './types';

type ThemeMode = 'light' | 'dark';
type StudioTab = 'stage' | 'library' | 'sandbox' | 'settings' | 'gallery';

const SETTINGS_STORAGE_KEY = 'studio_settings_v1';

const INITIAL_SETTINGS: StudioSettings = {
  channel_name: 'Studio',
  providers: {
    routing_mode: 'auto_hybrid',
    preferred_model: '',
    ollama: {
      base_url: 'http://localhost:11434',
      enabled: true,
      discovered_models: [],
    },
  },
  render_defaults: {
    orientation: '9:16',
    fps: 60,
    tts_voice: 'auto',
    caption_enabled: true,
    caption_style: 'bold',
    title_overlay_enabled: false,
    music_enabled: true,
    voiceover_enabled: true,
    auto_ai_mode: true,
  },
  voice_options: [
    { id: 'auto', label: 'Auto Rotate (Andrew / Ryan / Guy)' },
    { id: 'en-US-AndrewNeural', label: 'en-US-AndrewNeural (Warm Narrator)' },
    { id: 'en-GB-RyanNeural', label: 'en-GB-RyanNeural (British Mystery)' },
    { id: 'en-US-GuyNeural', label: 'en-US-GuyNeural (Deep Crisp)' },
    { id: 'en-US-ChristopherNeural', label: 'en-US-ChristopherNeural (Authoritative)' },
    { id: 'en-US-AriaNeural', label: 'en-US-AriaNeural (Dynamic Storyteller)' },
  ],
};

function loadStoredSettings(): StudioSettings {
  if (typeof window === 'undefined') return INITIAL_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return INITIAL_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...INITIAL_SETTINGS,
      ...parsed,
      providers: {
        routing_mode: parsed?.providers?.routing_mode || 'auto_hybrid',
        preferred_model: parsed?.providers?.preferred_model ?? '',
        ...(parsed?.providers || {}),
        ollama: {
          ...INITIAL_SETTINGS.providers.ollama,
          ...(parsed?.providers?.ollama || {}),
        },
        ...(parsed?.providers?.cloud_ai
          ? {
              cloud_ai: {
                provider: 'gemini',
                ...parsed.providers.cloud_ai,
              },
            }
          : {}),
        ...(parsed?.providers?.openai
          ? {
              openai: {
                ...parsed.providers.openai,
              },
            }
          : {}),
      },
      render_defaults: {
        ...INITIAL_SETTINGS.render_defaults,
        ...(parsed?.render_defaults || {}),
        fps: parsed?.render_defaults?.fps || 60,
      },
    };
  } catch {
    return INITIAL_SETTINGS;
  }
}

const STUDIO_TABS: Array<{ id: StudioTab; label: string; icon: typeof Film }> = [
  { id: 'stage', label: 'Stage', icon: Film },
  { id: 'library', label: 'Library', icon: FolderOpen },
  { id: 'sandbox', label: 'Sandbox', icon: Wrench },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function App() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('studio_theme_mode');
      if (saved === 'light' || saved === 'dark') return saved;
    }
    return 'dark';
  });

  const [tab, setTab] = useState<StudioTab>('stage');
  const [stageSizeMode, setStageSizeMode] = useState<'m' | 'l' | 'xl'>('m');
  const [settingsSection, setSettingsSection] = useState<'video' | 'engine'>('video');
  const hideTopHeader = tab === 'stage' && stageSizeMode === 'xl';
  const hideBottomDock = tab === 'stage' && (stageSizeMode === 'l' || stageSizeMode === 'xl');
  const [settings, setSettings] = useState<StudioSettings>(loadStoredSettings);
  const [aiRuntime, setAiRuntime] = useState<AiRuntimeStatus>(() => getAiRuntimeStatus());
  const [aiNowMs, setAiNowMs] = useState(() => Date.now());
  const [aiHoverRect, setAiHoverRect] = useState<{ top: number; right: number } | null>(null);

  useEffect(() => {
    return subscribeAiRuntimeStatus((next) => {
      setAiRuntime(next);
      setAiNowMs(Date.now());
    });
  }, []);

  useEffect(() => {
    if (aiRuntime.activeCount <= 0) return;
    const id = window.setInterval(() => setAiNowMs(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [aiRuntime.activeCount]);
  const [assetCatalog, setAssetCatalog] = useState<StudioAsset[]>(() => getAssetCatalog());
  const [sandboxSeedAsset, setSandboxSeedAsset] = useState<StudioAsset | null>(null);
  const [threeSandboxAsset, setThreeSandboxAsset] = useState<StudioAsset | null>(null);
  const [sandboxDimension, setSandboxDimension] = useState<'2d' | '3d'>('2d');
  const [galleryVideos, setGalleryVideos] = useState<ExportedVideoRecord[]>([]);
  const [aiMode, setAiMode] = useState<DirectorMode>('story');
  const [aiMessages, setAiMessages] = useState<DirectorChatEntry[]>(() => {
    try {
      const raw = window.localStorage.getItem('studio_ai_chat_history_v1');
      return raw ? (JSON.parse(raw) as DirectorChatEntry[]) : [];
    } catch {
      return [];
    }
  });
  const [editModeTriggerTick, setEditModeTriggerTick] = useState(0);
  const [editingVideoTitle, setEditingVideoTitle] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem('studio_ai_chat_history_v1', JSON.stringify(aiMessages.slice(-40)));
    } catch {
      // ignore storage quota
    }
  }, [aiMessages]);

  useEffect(() => {
    void listExportedVideos()
      .then((items) => setGalleryVideos(items))
      .catch(() => {});
  }, []);

  const [sceneState, setSceneState] = useState<ProceduralSceneState>(() => {
    const d = loadStoredSettings().render_defaults;
    return createInitialSceneState({
      orientation: d.orientation,
      fps: d.fps,
      ttsVoice: d.tts_voice,
      captionEnabled: d.caption_enabled ?? true,
      captionStyle: d.caption_style ?? 'bottom',
      titleOverlayEnabled: d.title_overlay_enabled ?? false,
      musicEnabled: d.music_enabled ?? true,
    });
  });
  const [historyStack, setHistoryStack] = useState<ProceduralSceneState[]>([]);

  const [stageStatus, setStageStatus] = useState<{
    scene: 1 | 2;
    orientation: '9:16' | '16:9';
    mood: string;
    isExporting: boolean;
    exportPct: number;
  }>({
    scene: 1,
    orientation: sceneState.orientation,
    mood: sceneState.mood,
    isExporting: false,
    exportPct: 0,
  });

  const dockRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    window.localStorage.setItem('studio_theme_mode', themeMode);
  }, [themeMode]);

  const handleUpdateSettings = useCallback((next: StudioSettings) => {
    setSettings(next);
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
  }, []);

  const handlePatchScene = useCallback(
    (patch: Partial<ProceduralSceneState> | Record<string, unknown>, recordUndo = true) => {
      setSceneState((prev) => {
        const next = applyScenePatch(prev, patch);
        if (recordUndo && Object.keys(diffSceneState(prev, next)).length > 0) {
          setHistoryStack((stack) => [...stack.slice(-24), prev]);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistoryStack((stack) => {
      if (stack.length === 0) return stack;
      const prev = stack[stack.length - 1];
      setSceneState(prev);
      return stack.slice(0, -1);
    });
  }, []);

  const handleReset = useCallback(() => {
    setSceneState((prev) => {
      const next = resetSceneState();
      setHistoryStack((stack) => [...stack.slice(-24), prev]);
      return next;
    });
  }, []);

  const handleStatusUpdate = useCallback(
    (info: {
      scene: 1 | 2;
      orientation: '9:16' | '16:9';
      mood: string;
      isExporting: boolean;
      exportPct: number;
    }) => {
      setStageStatus((prev) =>
        prev.scene === info.scene &&
        prev.orientation === info.orientation &&
        prev.mood === info.mood &&
        prev.isExporting === info.isExporting &&
        prev.exportPct === info.exportPct
          ? prev
          : info
      );
    },
    []
  );

  const openSandbox = (asset: StudioAsset | null = null) => {
    const is3d = Boolean(
      asset &&
        (asset.assetDimension === '3d' ||
          asset.drawCode3D ||
          asset.glbDataUrl ||
          asset.assetType === 'three3d' ||
          (asset.tags || []).includes('3d_glb'))
    );
    if (is3d && asset) {
      setThreeSandboxAsset(asset);
      setSandboxDimension('3d');
      setTab('sandbox');
      return;
    }
    setSandboxSeedAsset(asset);
    setSandboxDimension('2d');
    setTab('sandbox');
  };

  const dockIconClass = (active: boolean) =>
    `flex h-10 w-10 items-center justify-center rounded-full transition-all shadow-sm ${
      active
        ? 'bg-[#F5CE4E] text-[#0A0B0E] scale-105 ring-2 ring-[#F5CE4E]/40'
        : 'bg-white text-[#0A0B0E] hover:scale-105 hover:bg-zinc-100'
    }`;

  return (
    <WarmTooltipProvider>
    <div className="relative flex h-screen w-screen overflow-hidden bg-[#ECEEF7] dark:bg-[#07080D] p-1.5 sm:p-2.5 select-none transition-colors duration-200">
      <div className="relative z-10 flex h-full w-full flex-col overflow-hidden rounded-[24px] bg-[#EEF0F8] dark:bg-[#080910] text-zinc-900 dark:text-zinc-100 shadow-[0_24px_80px_rgba(15,23,42,0.16)] dark:shadow-[0_28px_90px_rgba(0,0,0,0.72)] transition-colors duration-200 border border-white/75 dark:border-white/15">
        {/* Volumetric WebGL2 LaserFlow Background */}
        <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
          <LaserFlow
            isDark={themeMode === 'dark'}
            surfaceRef={dockRef}
            beamPosition={0.5}
            color="#3847ff"
            intensity={themeMode === 'dark' ? 1.8 : 1.5}
            flare={1.5}
            spread={1.5}
            spill={1}
            fog={0.2}
            dust={1.6}
            beamWidth={1.5}
            streaks={1.5}
            dots={1}
            pulse={1.5}
            speed={1.5}
            seed={3}
            mouseInteraction
            intro
            className="h-full w-full"
          />
        </div>

        {/* Clean 3-Zone Top Header (hidden in XL Theater mode for maximum previewer height) */}
        {!hideTopHeader && (
        <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-zinc-200/60 dark:border-white/10 bg-white/75 dark:bg-[#0D0F17]/65 backdrop-blur-md px-4 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E] shadow-sm">
              <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
                <path d="M5 4l3.5 3.2A7.5 7.5 0 0112 6.5c1.25 0 2.43.25 3.5.7L19 4v7.2a7 7 0 11-14 0V4z" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-zinc-950 dark:text-white truncate">
                Studio
              </div>
              <div className="text-[10.5px] text-zinc-500 dark:text-zinc-400 truncate max-w-[210px]">
                {sceneState.orientation} &bull; {sceneState.mood} &bull; {sceneState.enabledAssetIds.length} assets
              </div>
            </div>
          </div>

          {/* Center Navigation Pills */}
          <nav
            aria-label="Studio workspace"
            className="hidden lg:flex items-center gap-1 rounded-full border border-zinc-200/80 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#181B24] p-1"
          >
            {STUDIO_TABS.map((item, i) => {
              const Icon = item.icon;
              const active = tab === item.id;
              const tabTips: Record<StudioTab, string> = {
                stage: 'Stage: Preview, timeline scrubber, AI Director & MP4 export',
                library: 'Library: Folder-Card asset manager with scene toggles',
                sandbox: 'Unified 2D & Three.js 3D Asset Sandbox',
                settings: 'Settings: Ollama URL, render defaults & asset backup',
                gallery: 'Gallery: View, play, download, or delete exported MP4 videos',
              };
              return (
                <div key={item.id} className="flex items-center">
                  <WarmTooltip content={tabTips[item.id]} side="bottom">
                    <button
                      type="button"
                      onClick={() => {
                        if (item.id === 'settings') setSettingsSection('video');
                        setTab(item.id);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                        active
                          ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E] shadow-sm'
                          : 'text-zinc-600 dark:text-zinc-300 hover:bg-white/70 dark:hover:bg-white/5'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{item.label}</span>
                      {item.id === 'library' && (
                        <span
                          className={`ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[9.5px] font-bold ${
                            active
                              ? 'bg-white/20 text-white dark:bg-black/20 dark:text-[#0A0B0E]'
                              : 'bg-zinc-200 text-zinc-700 dark:bg-white/10 dark:text-zinc-200'
                          }`}
                        >
                          {assetCatalog.length}
                        </span>
                      )}
                    </button>
                  </WarmTooltip>
                  {i < STUDIO_TABS.length - 1 && (
                    <div className="mx-1 h-[2px] w-3 rounded-full bg-zinc-300 dark:bg-white/10" />
                  )}
                </div>
              );
            })}
          </nav>

          {/* Right Controls: Export Status badge (when active) + Theme Switcher */}
          <div className="flex items-center gap-2.5">
            {stageStatus.isExporting && (
              <WarmTooltip content="MP4 encode in progress inside Stage Inspector" side="bottom">
                <div className="hidden md:inline-flex items-center gap-2 rounded-full border border-amber-300/60 dark:border-[#F5CE4E]/40 bg-amber-50 dark:bg-[#F5CE4E]/15 px-3 py-1 font-mono text-[11px] font-semibold text-amber-900 dark:text-[#F5CE4E]">
                  <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                  <span>{stageStatus.exportPct}%</span>
                </div>
              </WarmTooltip>
            )}

            {(() => {
              const cloud = settings.providers?.cloud_ai;
              const cloudActive = Boolean(cloud?.enabled && cloud?.api_key?.trim());
              const configuredProvider = cloudActive
                ? cloud?.provider === 'gemini'
                  ? 'Gemini'
                  : cloud?.provider === 'openai_compat'
                  ? 'OpenAI'
                  : cloud?.provider === 'openrouter'
                  ? 'OpenRouter'
                  : cloud?.provider === 'groq'
                  ? 'Groq'
                  : 'Cloud AI'
                : settings.providers?.ollama?.enabled
                ? 'Ollama'
                : 'Local';

              const isRunning = aiRuntime.activeCount > 0;
              const activeProvider = isRunning && aiRuntime.providerLabel ? aiRuntime.providerLabel : configuredProvider;
              const runningMs = isRunning && aiRuntime.startedAt > 0 ? Math.max(0, aiNowMs - aiRuntime.startedAt) : 0;
              const fmtSec = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
              const hasErr = Boolean(aiRuntime.lastError && !isRunning);

              return (
                <div
                  className="relative"
                  onMouseEnter={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    setAiHoverRect({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) });
                  }}
                  onMouseLeave={() => setAiHoverRect(null)}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setAiHoverRect(null);
                      setSettingsSection('engine');
                      setTab('settings');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all ${
                      isRunning
                        ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shadow-sm'
                        : hasErr
                        ? 'border-amber-400/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        : 'border-zinc-200/80 dark:border-white/10 bg-[#F1F3F7] dark:bg-[#1B1E28] text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E]/50'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isRunning
                          ? 'bg-emerald-400 animate-ping'
                          : hasErr
                          ? 'bg-amber-400'
                          : cloudActive || settings.providers?.ollama?.enabled
                          ? 'bg-emerald-500'
                          : 'bg-zinc-400'
                      }`}
                    />
                    <Cpu className="h-3 w-3 opacity-80" />
                    <span>{activeProvider}</span>
                    {isRunning && (
                      <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-300">
                        {fmtSec(runningMs)}
                      </span>
                    )}
                  </button>

                  {aiHoverRect &&
                    typeof document !== 'undefined' &&
                    createPortal(
                      <div
                        style={{ top: aiHoverRect.top, right: aiHoverRect.right }}
                        className="pointer-events-none fixed w-72 rounded-2xl border border-zinc-200/90 dark:border-white/15 bg-white/95 dark:bg-[#11141D]/95 backdrop-blur-xl p-3 shadow-2xl z-[9999] text-left space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-200/70 dark:border-white/10">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                isRunning ? 'bg-emerald-400 animate-pulse' : hasErr ? 'bg-amber-400' : 'bg-emerald-500'
                              }`}
                            />
                            <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                              AI Engines ({activeProvider})
                            </span>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isRunning
                                ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                                : hasErr
                                ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                                : 'bg-zinc-200/70 dark:bg-white/10 text-zinc-600 dark:text-zinc-300'
                            }`}
                          >
                            {isRunning ? `Running ${fmtSec(runningMs)}` : hasErr ? 'Warning' : 'Online'}
                          </span>
                        </div>

                        {[
                          {
                            key: 'cloud',
                            label:
                              cloud?.provider === 'openai_compat'
                                ? 'OpenAI'
                                : cloud?.provider === 'openrouter'
                                ? 'OpenRouter'
                                : cloud?.provider === 'groq'
                                ? 'Groq'
                                : 'Gemini',
                            enabled: cloudActive,
                            model: aiRuntime.byProvider.cloud.model || cloud?.model || 'gemini-2.5-flash',
                            slot: aiRuntime.byProvider.cloud,
                          },
                          {
                            key: 'ollama',
                            label: 'Ollama',
                            enabled: Boolean(settings.providers?.ollama?.enabled),
                            model:
                              aiRuntime.byProvider.ollama.model ||
                              settings.providers?.ollama?.discovered_models?.[0] ||
                              'local',
                            slot: aiRuntime.byProvider.ollama,
                          },
                        ].map((row) => {
                          const rowRunning = row.slot.activeCount > 0;
                          const rowRunMs =
                            rowRunning && row.slot.startedAt > 0 ? Math.max(0, aiNowMs - row.slot.startedAt) : 0;
                          const rowTotalMs = row.slot.totalDurationMs + rowRunMs;
                          const rowErr = Boolean(row.slot.lastError && !rowRunning);
                          return (
                            <div
                              key={row.key}
                              className={`rounded-xl border p-2 text-[10.5px] space-y-1 ${
                                rowRunning
                                  ? 'border-emerald-400/40 bg-emerald-500/10'
                                  : 'border-zinc-200/70 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.03]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 font-bold text-zinc-900 dark:text-zinc-100">
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      rowRunning
                                        ? 'bg-emerald-400 animate-ping'
                                        : rowErr
                                        ? 'bg-amber-400'
                                        : row.enabled
                                        ? 'bg-emerald-500'
                                        : 'bg-zinc-400'
                                    }`}
                                  />
                                  {row.label}
                                </span>
                                <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400 truncate max-w-[130px]">
                                  {row.model}
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
                                <span>Run / Total</span>
                                <span className="font-mono font-semibold text-amber-600 dark:text-[#F5CE4E]">
                                  {fmtSec(rowRunMs)} / {fmtSec(rowTotalMs)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
                                <span>Prev / Calls</span>
                                <span className="font-mono text-zinc-700 dark:text-zinc-300">
                                  {fmtSec(row.slot.lastDurationMs)} · {row.slot.requestCount}
                                </span>
                              </div>
                            </div>
                          );
                        })}

                        <div className="pt-0.5 text-center text-[10px] text-zinc-400">
                          Click pill to open Engine Monitor in Settings
                        </div>
                      </div>,
                      document.body
                    )}
                </div>
              );
            })()}

            <div
              className="inline-flex items-center rounded-full bg-[#F1F3F7] dark:bg-[#1B1E28] p-1 border border-zinc-200/80 dark:border-white/10"
              role="group"
              aria-label="Theme switcher"
            >
              <WarmTooltip content="Switch to Light theme" side="bottom">
                <button
                  type="button"
                  onClick={() => setThemeMode('light')}
                  aria-label="Light Mode"
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition-all ${
                    themeMode === 'light'
                      ? 'bg-[#0A0B0E] text-white shadow-sm'
                      : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" />
                </button>
              </WarmTooltip>
              <WarmTooltip content="Switch to Dark theme" side="bottom">
                <button
                  type="button"
                  onClick={() => setThemeMode('dark')}
                  aria-label="Dark Mode"
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition-all ${
                    themeMode === 'dark'
                      ? 'bg-[#F5CE4E] text-[#0A0B0E] shadow-sm'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" />
                </button>
              </WarmTooltip>
            </div>
          </div>
        </header>
        )}

        {/* Main Stage / Library / Sandbox / Settings */}
        <main className="relative z-10 flex-1 min-h-0 overflow-hidden select-text flex flex-col px-2 sm:px-3 py-2">
          <div className={`flex-1 min-h-0 flex flex-col w-full mx-auto ${tab === 'stage' ? 'max-w-none' : 'max-w-[1440px]'}`}>
            {tab === 'stage' && (
              <ProceduralStage
                sceneState={sceneState}
                assetCatalog={assetCatalog}
                settings={settings}
                canUndo={historyStack.length > 0}
                aiMode={aiMode}
                onAiModeChange={setAiMode}
                messages={aiMessages}
                onMessagesChange={setAiMessages}
                editModeTriggerTick={editModeTriggerTick}
                editingVideoTitle={editingVideoTitle}
                onStageSizeModeChange={setStageSizeMode}
                onVideoExported={(item) => {
                  void saveExportedVideo(item)
                    .then((saved) => setGalleryVideos((prev) => [saved, ...prev]))
                    .catch(() => {});
                }}
                onPatchScene={handlePatchScene}
                onUpdateSettings={handleUpdateSettings}
                onUndo={handleUndo}
                onReset={handleReset}
                onOpenLibrary={() => setTab('library')}
                onOpenSandbox={(asset = null) => openSandbox(asset)}
                onSaveCustomAsset={(input) => {
                  const saved = saveCustomAsset(input);
                  setAssetCatalog(getAssetCatalog());
                  handlePatchScene({ addAssetIds: [saved.id] }, true);
                  return saved;
                }}
                onStatusUpdate={handleStatusUpdate}
              />
            )}

            {tab === 'library' && (
              <AssetLibraryView
                catalog={assetCatalog}
                enabledAssetIds={sceneState.enabledAssetIds}
                onToggleAsset={(id) => handlePatchScene(toggleAssetPatch(sceneState, id), true)}
                onOpenSandboxForAsset={(asset) => openSandbox(asset)}
                onFoldersChanged={() => setAssetCatalog(getAssetCatalog())}
                onDeleteCustomAsset={(id) => {
                  const nextCat = deleteCustomAsset(id);
                  setAssetCatalog(nextCat);
                  handlePatchScene({ removeAssetIds: [id] }, false);
                }}
              />
            )}

            {tab === 'sandbox' && (
              <div className="flex flex-col gap-2.5 h-full min-h-0">
                <div className="flex items-center justify-center px-1 shrink-0">
                  <div className="inline-flex items-center rounded-full border border-zinc-200 dark:border-white/15 bg-white/80 dark:bg-[#11131A]/90 p-1 shadow-sm">
                    {([
                      ['2d', '2D Cutout Sandbox'],
                      ['3d', '3D Three.js Sandbox'],
                    ] as const).map(([dim, lbl]) => (
                      <button
                        key={dim}
                        type="button"
                        onClick={() => setSandboxDimension(dim)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1 text-xs font-extrabold transition-all ${
                          sandboxDimension === dim
                            ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E] shadow'
                            : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        {dim === '3d' ? <Box className="h-3.5 w-3.5" /> : <Wrench className="h-3.5 w-3.5" />}
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 min-h-0">
                  {sandboxDimension === '2d' ? (
                    <AssetSandboxView
                      initialAsset={sandboxSeedAsset}
                      catalog={assetCatalog}
                      activeSkinId={sceneState.skinId}
                      settings={settings}
                      onChangeSkin={(skinId) => handlePatchScene({ skinId }, true)}
                      onFoldersUpdated={() => setAssetCatalog(getAssetCatalog())}
                      onSaveAsset={(input) => {
                        const saved = saveCustomAsset(input);
                        setAssetCatalog(getAssetCatalog());
                        return saved;
                      }}
                      onEnableInScene={(assetId) =>
                        handlePatchScene({ addAssetIds: [assetId] }, true)
                      }
                      onOpenLibrary={() => setTab('library')}
                    />
                  ) : (
                    <ThreeSandboxView
                      settings={settings}
                      initialAsset={threeSandboxAsset}
                      onBackToStage={() => setTab('stage')}
                      onOpenLibrary={() => setTab('library')}
                      onSaveToLibrary={(item) => {
                        const safeName = item.name.trim() || 'Custom 3D Prop';
                        const drawCode = [
                          `// @name: ${safeName}`,
                          `// @actions: Idle`,
                          `// @anchor: groundWorld`,
                          `const s = (typeof scale === 'number' && scale > 0) ? scale : 1;`,
                          `ctx.save();`,
                          `ctx.fillStyle = '#1e293b';`,
                          `ctx.strokeStyle = '#1c1917';`,
                          `ctx.lineWidth = 4 * s;`,
                          `ctx.beginPath();`,
                          `ctx.roundRect(-24 * s, -32 * s, 48 * s, 32 * s, 6 * s);`,
                          `ctx.fill();`,
                          `ctx.stroke();`,
                          `ctx.fillStyle = '#f5ce4e';`,
                          `ctx.font = \`bold \${Math.round(9 * s)}px sans-serif\`;`,
                          `ctx.textAlign = 'center';`,
                          `ctx.fillText('3D GLB', 0, -12 * s);`,
                          `ctx.restore();`,
                        ].join('\n');
                        const safeGlb =
                          !item.modelUrl && item.glbDataUrl && item.glbDataUrl.length <= 1_400_000
                            ? item.glbDataUrl
                            : undefined;
                        saveCustomAsset({
                          ...(item.id ? { id: item.id } : {}),
                          isCustom: true,
                          name: safeName,
                          assetRole: item.assetRole,
                          assetType: 'three3d',
                          assetDimension: '3d',
                          format: item.format || (item.modelUrl || item.glbDataUrl ? 'glb' : 'threejs_3d'),
                          category: item.category,
                          subCategory: item.subCategory,
                          tags: item.tags,
                          gripType: item.assetRole === 'background' ? 'ground_prop' : 'prop',
                          anchor: 'groundWorld',
                          supportedActions: item.supportedActions?.length ? item.supportedActions : ['Idle'],
                          description: item.description,
                          transform: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
                          drawCode,
                          drawCode3D: item.drawCode3D,
                          ...(item.modelUrl ? { modelUrl: item.modelUrl } : {}),
                          ...(item.thumbnailUrl ? { thumbnailUrl: item.thumbnailUrl } : {}),
                          ...(safeGlb ? { glbDataUrl: safeGlb } : {}),
                          ...(item.previewDataUrl ? { imageDataUrl: item.previewDataUrl } : {}),
                        });
                        setAssetCatalog(getAssetCatalog());
                      }}
                    />
                  )}
                </div>
              </div>
            )}

            {tab === 'settings' && (
              <StudioSettingsView
                section={settingsSection}
                onChangeSection={setSettingsSection}
                settings={settings}
                onUpdateSettings={(next) => {
                  handleUpdateSettings(next);
                  const d = next.render_defaults;
                  handlePatchScene(
                    {
                      orientation: d.orientation,
                      fps: d.fps,
                      ttsVoice: d.tts_voice,
                      captionEnabled: d.caption_enabled ?? true,
                      captionStyle: d.caption_style ?? 'bottom',
                      titleOverlayEnabled: d.title_overlay_enabled ?? false,
                      musicEnabled: d.music_enabled ?? true,
                    },
                    false
                  );
                }}
                onCatalogUpdated={(nextCat) => setAssetCatalog(nextCat)}
              />
            )}

            {/* 3D Sandbox rendered via 2D/3D flip inside Sandbox tab */}

            {tab === 'gallery' && (
              <VideoGalleryView
                videos={galleryVideos}
                onEditVideo={(video) => {
                  if (video.sceneState) {
                    handlePatchScene(video.sceneState, true);
                  } else {
                    handlePatchScene(
                      {
                        storyTitle: video.title,
                        orientation: video.orientation,
                        mood: video.mood,
                        duration: video.duration,
                      },
                      true
                    );
                  }
                  setEditingVideoTitle(video.title);
                  setEditModeTriggerTick((t) => t + 1);
                  setTab('stage');
                }}
                onRenderOrientation={async (video, targetOri) => {
                  const baseState = video.sceneState
                    ? applyScenePatch(video.sceneState, { orientation: targetOri })
                    : createInitialSceneState({
                        storyTitle: video.title,
                        orientation: targetOri,
                        mood: video.mood as ProceduralSceneState['mood'],
                        duration: video.duration,
                      });
                  const result = await exportProceduralMp4({
                    state: baseState,
                    assetCatalog,
                  });
                  const saved = await saveExportedVideo({
                    title: baseState.storyTitle || result.filename,
                    filename: result.filename,
                    orientation: targetOri,
                    fps: baseState.fps,
                    mood: baseState.mood,
                    duration: baseState.duration,
                    sizeBytes: result.blob.size,
                    blob: result.blob,
                    sceneState: baseState,
                  });
                  setGalleryVideos((prev) => [saved, ...prev]);
                  const dlUrl = URL.createObjectURL(result.blob);
                  const a = document.createElement('a');
                  a.href = dlUrl;
                  a.download = result.filename;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);
                }}
                onDeleteVideo={async (id) => {
                  await deleteExportedVideo(id);
                  setGalleryVideos((prev) => prev.filter((v) => v.id !== id));
                }}
                onClearFolder={async () => {
                  await clearExportedGallery();
                  setGalleryVideos([]);
                }}
                onBackToStage={() => setTab('stage')}
              />
            )}
          </div>
        </main>

        {/* Curved Obsidian Bottom Dock: hidden in L and XL modes for taller previewer */}
        {!hideBottomDock && (
        <footer
          ref={dockRef}
          className="relative z-10 h-[68px] shrink-0 flex items-center justify-between"
        >
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-stretch">
            <div className="flex-1 bg-[#0A0B0E] dark:bg-[#10131C] border-t border-black/20 dark:border-white/20" />
            <svg viewBox="0 0 132 68" preserveAspectRatio="none" className="h-full w-[132px] shrink-0">
              <path
                d="M0,0 C24,0 28,38 66,38 C104,38 108,0 132,0 L132,68 L0,68 Z"
                className="fill-[#0A0B0E] dark:fill-[#10131C]"
              />
              <path
                d="M0,0.75 C24,0.75 28,38.75 66,38.75 C104,38.75 108,0.75 132,0.75"
                fill="none"
                stroke={themeMode === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.18)'}
                strokeWidth="1.5"
              />
            </svg>
            <div className="flex-1 bg-[#0A0B0E] dark:bg-[#10131C] border-t border-black/20 dark:border-white/20" />
          </div>

          {/* Left Cluster: Ordered Stage -> Library -> Sandbox -> Settings (matches top header) */}
          <div className="relative z-10 flex items-center gap-2.5 pl-5 sm:pl-7">
            <WarmTooltip content="Animation Stage & Director" side="top">
              <button
                type="button"
                onClick={() => setTab('stage')}
                aria-label="Animation Stage"
                className={dockIconClass(tab === 'stage')}
              >
                <Film className="h-4 w-4" />
              </button>
            </WarmTooltip>
            <WarmTooltip content="Folder-Card Asset Library" side="top">
              <button
                type="button"
                onClick={() => setTab('library')}
                aria-label="Asset Library"
                className={dockIconClass(tab === 'library')}
              >
                <FolderOpen className="h-4 w-4" />
              </button>
            </WarmTooltip>
            <WarmTooltip content="Asset Lab & Cutout Puppet Sandbox" side="top">
              <button
                type="button"
                onClick={() => openSandbox(null)}
                aria-label="Asset Lab & Code Sandbox"
                className={dockIconClass(tab === 'sandbox')}
              >
                <Wrench className="h-4 w-4" />
              </button>
            </WarmTooltip>
            <WarmTooltip content="Engine & Custom Asset Storage Settings" side="top">
              <button
                type="button"
                onClick={() => {
                  setSettingsSection('engine');
                  setTab('settings');
                }}
                aria-label="Settings"
                className={dockIconClass(tab === 'settings' && settingsSection === 'engine')}
              >
                <Settings className="h-4 w-4" />
              </button>
            </WarmTooltip>
            {/* Unified Sandbox handles both 2D & 3D */}
          </div>

          {/* Centered '+' FAB Nestled in Cradle: Open Sandbox to Paste/Create Asset */}
          <WarmTooltip
            content="Create / Paste New Canvas Asset in Sandbox"
            side="top"
            className="absolute left-1/2 -top-4 z-20 -translate-x-1/2 inline-flex"
          >
            <button
              type="button"
              onClick={() => openSandbox(null)}
              aria-label="New Asset in Sandbox"
              className="flex h-[54px] w-[54px] items-center justify-center rounded-full bg-white text-[#0A0B0E] shadow-[0_8px_24px_rgba(0,0,0,0.45)] ring-4 ring-[#0A0B0E] hover:scale-105 active:scale-95 transition-transform"
            >
              <Plus className="h-6 w-6 stroke-[2]" />
            </button>
          </WarmTooltip>

          {/* Right Cluster: Exported Videos Gallery + Cycle Workspace Button */}
          <div className="relative z-10 flex items-center gap-2.5 pr-5 sm:pr-7">
            <div className="inline-flex items-center rounded-full border border-white/10 bg-[#171922] p-1">
              <WarmTooltip
                content={
                  stageStatus.isExporting
                    ? `Encoding MP4 (${stageStatus.exportPct}%) — Open Exported Videos Gallery`
                    : `Open Exported Videos Gallery (${galleryVideos.length} video${galleryVideos.length === 1 ? '' : 's'})`
                }
                side="top"
              >
                <button
                  type="button"
                  onClick={() => setTab('gallery')}
                  className={`flex h-9 items-center gap-2 rounded-full px-3 text-xs font-bold transition-colors ${
                    tab === 'gallery'
                      ? 'bg-[#F5CE4E] text-[#0A0B0E]'
                      : 'bg-white text-[#0A0B0E] hover:bg-zinc-100'
                  }`}
                >
                  <Video className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {stageStatus.isExporting ? `Exporting ${stageStatus.exportPct}%` : 'Gallery'}
                  </span>
                  <span className="rounded-full bg-[#0A0B0E]/10 px-1.5 py-0.5 font-mono text-[10px]">
                    {galleryVideos.length}
                  </span>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      stageStatus.isExporting ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'
                    }`}
                  />
                </button>
              </WarmTooltip>
              <WarmTooltip content="Open Exported Videos Gallery" side="top">
                <button
                  type="button"
                  onClick={() => setTab('gallery')}
                  aria-label="Open Exported Videos Gallery"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-white hover:bg-white/10 transition-colors"
                >
                  <ArrowUpRight className="h-4 w-4" />
                </button>
              </WarmTooltip>
            </div>
          </div>
        </footer>
        )}
      </div>
    </div>
    </WarmTooltipProvider>
  );
}

export default App;
