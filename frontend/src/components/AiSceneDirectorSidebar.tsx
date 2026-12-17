import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Clapperboard,
  Clock,
  Code2,
  Copy,
  Film,
  Hammer,
  ImagePlus,
  MessageSquarePlus,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Undo2,
  Upload,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import {
  buildDynamicEditChips,
  buildDynamicForgeChips,
} from '../procedural/director/editRouter.js';
import {
  analyzeUploadedImageForForge,
  buildExternalStoryScriptPrompt,
  prepareUploadedImageForVision,
  type UploadedImageDetection,
  type UploadedImageInfo,
} from '../procedural/director/ollamaDirector.js';
import { buildAssetChatPrompt } from '../procedural/director/assetPromptBuilder.js';
import { compileCustomDrawCode } from '../procedural/assets/assetRegistry.js';
import type { ProceduralSfxEngine } from '../procedural/engine/sfx.js';
import type {
  EquipmentBlueprint,
  ForgeAssetRole,
  StoryIdeaItem,
  StoryProposal,
  StoryScriptPlan,
} from '../procedural/director/fallbackParser.js';
import {
  computeNarrationWeightedTimings,
  parseSceneJson,
  serializeSceneJson,
  type CaptionStyleId,
  type ProceduralSceneState,
  type VisualStyleId,
} from '../procedural/state/sceneState.js';
import { DEFAULT_STYLE_SKILL_ID, getStyleBible, inferBestStyleForScript, STYLE_BIBLE_LIST } from '../procedural/state/styleBibles.js';
import { StyleSkillPicker } from './StyleSkillPicker';
import type { StudioSettings } from '../types';
import { LatticeLoader } from './LatticeLoader';
import { ThoughtLine, type ThoughtStep } from './ThoughtLine';
import { WarmTooltip } from './WarmTooltip';

export type DirectorMode = 'story' | 'edit' | 'forge';

export interface StoryAutomationOptions {
  enableVoiceover: boolean;
  voiceId: string;
  fpsMode: 'auto' | 24 | 30 | 60;
  enableMusic: boolean;
  enableCaptions: boolean;
  captionStyle: CaptionStyleId;
  enableTitleOverlay: boolean;
  enableSpeechBubbles: boolean;
  visualStyle: VisualStyleId;
  styleSkillId?: string;
  enableAiStage?: boolean;
  autoExportMp4: boolean;
}

export interface DirectorChatEntry {
  id: string;
  role: 'user' | 'assistant';
  mode: DirectorMode;
  text: string;
  source?: 'ollama' | 'fallback' | 'system' | 'gemini' | 'groq' | 'openrouter' | 'openai_compat' | 'cloud';
  model?: string;
  retryPrompt?: string;
  errorMessage?: string;
  thoughtSec?: number;
  thoughts?: ThoughtStep[];
  diff?: Partial<ProceduralSceneState>;
  storyIdeas?: StoryIdeaItem[];
  storyProposal?: StoryProposal;
  storyScript?: StoryScriptPlan;
  forgedEquipment?: EquipmentBlueprint;
  generatedStoryAssets?: EquipmentBlueprint[];
  selectionReport?: Array<{
    requiredAsset: string;
    disposition?: string;
    matchedAssetName?: string;
    selectedAssetId?: string | null;
    score?: number;
    status?: string;
  }>;
}

interface Props {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mode: DirectorMode;
  onChangeMode: (mode: DirectorMode) => void;
  sceneState: ProceduralSceneState;
  messages: DirectorChatEntry[];
  busy: boolean;
  storyGenerating: boolean;
  isExporting?: boolean;
  exportProgress?: { pct: number; frame: number; totalFrames: number; stage: string } | null;
  canUndo: boolean;
  selectedModel: string;
  availableModels: string[];
  probingOllama: boolean;
  settings: StudioSettings;
  ttsInfo: { voice: string; duration: number } | null;
  sfxEngine?: ProceduralSfxEngine | null;
  onSelectModel: (modelId: string) => void;
  onProbeOllama: () => Promise<void>;
  onSendPrompt: (
    prompt: string,
    mode: DirectorMode,
    options?: {
      forgeRole?: ForgeAssetRole;
      attachedImage?: UploadedImageInfo | null;
      imageDetection?: UploadedImageDetection | null;
    }
  ) => Promise<void>;
  onApproveStoryProposal: (proposal: StoryProposal) => Promise<void>;
  onRewriteScriptDuration?: (scriptPlan: StoryScriptPlan, targetDuration: number) => Promise<void>;
  onGenerateCompleteVideo: (
    scriptPlan: StoryScriptPlan,
    automation: StoryAutomationOptions
  ) => Promise<void>;
  onOpenSandboxWithForge: (blueprint: EquipmentBlueprint) => void;
  onSaveAndEquipForge: (blueprint: EquipmentBlueprint) => void;
  onUndo: () => void;
  onNewChat: () => void;
  onPatchScene?: (patch: Partial<ProceduralSceneState>) => void;
  onLoadSceneState: (next: ProceduralSceneState, autoExport?: boolean) => void;
  onLoadFiveBulletsDemo?: () => void;
  onLoadManholeTrapDemo?: () => void;
}

const MODE_META: Array<{
  id: DirectorMode;
  label: string;
  shortLabel: string;
  icon: typeof Clapperboard;
  tip: string;
  placeholder: string;
  chips: Array<{ label: string; prompt: string }>;
}> = [
  {
    id: 'story',
    label: 'Story Studio',
    shortLabel: 'Story',
    icon: Clapperboard,
    tip: 'Pitch any Strange-But-True, history, or engineering topic → 4-Act Lit 3D Cutout YouTube Short @ 60 FPS',
    placeholder: 'Pitch a YouTube Short idea or paste a script...',
    chips: [],
  },
  {
    id: 'edit',
    label: 'Edit Video',
    shortLabel: 'Edit',
    icon: SlidersHorizontal,
    tip: 'Edit active YouTube Short camera cuts, Puppet acting, #1d4ed8 Blueprint X-Rays, mood & gear',
    placeholder: 'Describe an edit for your active Short...',
    chips: [],
  },
  {
    id: 'forge',
    label: 'Forge Gear',
    shortLabel: 'Forge',
    icon: Hammer,
    tip: 'Forge 4-angle Bean Puppets, Lit 3D sets, #1d4ed8 Blueprint overlays & flipX-safe props',
    placeholder: 'Describe a Gear, Character, Backdrop, or FX asset to forge...',
    chips: [],
  },
];

function ForgedMiniPreview({ blueprint }: { blueprint: EquipmentBlueprint }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const compiled = compileCustomDrawCode(blueprint.drawCode);
    const drawFn = compiled.fn;
    if (!drawFn) return;

    let raf = 0;
    const t0 = performance.now();
    const renderLoop = (now: number) => {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#0B0E17';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.strokeRect(0.5, 0.5, canvas.width - 1, canvas.height - 1);

        const sec = (now - t0) / 1000;
        const isSceneLayer =
          blueprint.assetRole === 'background' || blueprint.assetRole === 'overlay';
        ctx.save();
        if (!isSceneLayer) {
          const isGround = blueprint.anchor === 'groundWorld';
          ctx.translate(canvas.width * 0.5, canvas.height * (isGround ? 0.84 : 0.56));
        }
        try {
          drawFn(ctx, {
            scale: isSceneLayer ? 0.55 : 1.05,
            t: sec,
            width: canvas.width,
            height: canvas.height,
            groundY: canvas.height * 0.78,
            camX: 0,
            anchors: {},
            state: {},
            recoilPulse: 0,
          });
        } catch {
          // isolate runtime preview error
        }
        ctx.restore();
      }
      raf = requestAnimationFrame(renderLoop);
    };
    raf = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(raf);
  }, [blueprint.drawCode]);

  return (
    <canvas
      ref={canvasRef}
      width={120}
      height={76}
      className="rounded-xl border border-white/10 bg-[#0B0E17] shrink-0"
    />
  );
}

function estimateRenderSeconds(
  durationSec: number,
  fps: number,
  autoExportMp4: boolean,
  enableVoiceover: boolean,
  enableMusic: boolean
): number {
  const aiPrepSec = durationSec >= 60 ? 18 : durationSec >= 30 ? 13 : 7;
  const audioSec =
    (enableVoiceover ? Math.max(3.0, durationSec * 0.16) : 0) +
    (enableMusic ? Math.max(1.5, durationSec * 0.05) : 0);
  if (!autoExportMp4) {
    return Math.max(6, Math.round(aiPrepSec + audioSec));
  }
  const frames = durationSec * fps;
  const encodeSec = frames * 0.014;
  return Math.max(10, Math.round(aiPrepSec + audioSec + encodeSec));
}

function formatCameraBadge(camera?: string): string {
  return String(camera || 'wide_establishing')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export function AiSceneDirectorSidebar({
  collapsed,
  onToggleCollapse,
  mode,
  onChangeMode,
  sceneState,
  messages,
  busy,
  storyGenerating,
  isExporting = false,
  exportProgress = null,
  canUndo,
  selectedModel,
  availableModels,
  probingOllama,
  settings,
  ttsInfo,
  sfxEngine = null,
  onSelectModel,
  onProbeOllama,
  onSendPrompt,
  onApproveStoryProposal,
  onRewriteScriptDuration,
  onGenerateCompleteVideo,
  onOpenSandboxWithForge,
  onSaveAndEquipForge,
  onUndo,
  onNewChat,
  onPatchScene,
  onLoadSceneState,
}: Props) {
  const [input, setInput] = useState('');
  const [showJsonPanel, setShowJsonPanel] = useState(false);
  const [jsonDraft, setJsonDraft] = useState('');
  const [jsonErr, setJsonErr] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [brainstormStyleOpen, setBrainstormStyleOpen] = useState(false);
  const manualStyleLockedRef = useRef(false);
  const [savedForgeIds, setSavedForgeIds] = useState<Record<string, boolean>>({});
  const [selectedStoryAssetKeys, setSelectedStoryAssetKeys] = useState<Record<string, boolean>>({});
  const [savedStoryAssetMsgIds, setSavedStoryAssetMsgIds] = useState<Record<string, boolean>>({});
  const [forgeRole, setForgeRole] = useState<ForgeAssetRole>('equipment');
  const [attachedImage, setAttachedImage] = useState<UploadedImageInfo | null>(null);
  const [imageDetection, setImageDetection] = useState<UploadedImageDetection | null>(null);
  const [detectingImage, setDetectingImage] = useState(false);
  const forgeImageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (mode !== 'forge') {
      setAttachedImage(null);
      setImageDetection(null);
      setDetectingImage(false);
    }
  }, [mode]);

  // Editable overrides for latest proposal duration & script automation
  const [proposalDurations, setProposalDurations] = useState<Record<string, number>>({});
  const [scriptDurations, setScriptDurations] = useState<Record<string, number>>({});
  const [scriptEdits, setScriptEdits] = useState<Record<string, string>>({});
  const [renderedScriptIds, setRenderedScriptIds] = useState<Record<string, boolean>>({});
  const autoAiMode = settings.render_defaults.auto_ai_mode ?? true;

  const [automation, setAutomation] = useState<StoryAutomationOptions>({
    enableVoiceover: settings.render_defaults.voiceover_enabled ?? true,
    voiceId: settings.render_defaults.tts_voice || sceneState.ttsVoice || 'auto',
    fpsMode: 'auto',
    enableMusic: settings.render_defaults.music_enabled ?? true,
    enableCaptions: settings.render_defaults.caption_enabled ?? true,
    captionStyle: settings.render_defaults.caption_style ?? sceneState.captionStyle ?? 'bold',
    enableTitleOverlay: settings.render_defaults.title_overlay_enabled ?? false,
    enableSpeechBubbles: false,
    visualStyle: sceneState.visualStyle || 'edutainment_cutout',
    styleSkillId: sceneState.styleSkillId || DEFAULT_STYLE_SKILL_ID,
    enableAiStage: true,
    autoExportMp4: false,
  });

  useEffect(() => {
    setAutomation((prev) => ({
      ...prev,
      enableVoiceover: settings.render_defaults.voiceover_enabled ?? true,
      voiceId: settings.render_defaults.tts_voice || 'auto',
      enableMusic: settings.render_defaults.music_enabled ?? true,
      enableCaptions: settings.render_defaults.caption_enabled ?? true,
      captionStyle: settings.render_defaults.caption_style ?? 'bold',
      enableTitleOverlay: settings.render_defaults.title_overlay_enabled ?? false,
      visualStyle: sceneState.visualStyle || 'edutainment_cutout',
      styleSkillId: sceneState.styleSkillId || DEFAULT_STYLE_SKILL_ID,
    }));
  }, [
    settings.render_defaults.voiceover_enabled,
    settings.render_defaults.tts_voice,
    settings.render_defaults.music_enabled,
    settings.render_defaults.caption_enabled,
    settings.render_defaults.caption_style,
    settings.render_defaults.title_overlay_enabled,
    sceneState.styleSkillId,
  ]);

  // Auto-select controls (Voice, Music, Captions, Title, Bubbles, AI Diorama, Visual-Only, Visual Style)
  // whenever a structured external script with `autoSettings` is imported or generated.
  const lastAutoAppliedScriptIdRef = useRef<string>('');
  useEffect(() => {
    const latestScriptMsg = [...messages].reverse().find((m) => Boolean(m.storyScript));
    if (!latestScriptMsg?.storyScript) return;
    if (lastAutoAppliedScriptIdRef.current === latestScriptMsg.id) return;
    lastAutoAppliedScriptIdRef.current = latestScriptMsg.id;

    const sc = latestScriptMsg.storyScript;
    const cfg = sc.autoSettings;
    const nextVisualStyle = sc.visualStyle || automation.visualStyle;
    if (!cfg && (!sc.visualStyle || sc.visualStyle === 'auto')) return;

    setAutomation((prev) => ({
      ...prev,
      ...(cfg?.enableVoiceover !== undefined ? { enableVoiceover: cfg.enableVoiceover } : {}),
      ...(cfg?.enableMusic !== undefined ? { enableMusic: cfg.enableMusic } : {}),
      ...(cfg?.enableCaptions !== undefined ? { enableCaptions: cfg.enableCaptions } : {}),
      ...(cfg?.captionStyle ? { captionStyle: cfg.captionStyle } : {}),
      ...(cfg?.enableTitleOverlay !== undefined ? { enableTitleOverlay: cfg.enableTitleOverlay } : {}),
      ...(cfg?.enableSpeechBubbles !== undefined ? { enableSpeechBubbles: cfg.enableSpeechBubbles } : {}),
      ...(cfg?.enableAiStage !== undefined ? { enableAiStage: cfg.enableAiStage } : {}),
      ...(cfg?.autoExportMp4 !== undefined ? { autoExportMp4: cfg.autoExportMp4 } : {}),
      ...(nextVisualStyle ? { visualStyle: nextVisualStyle } : {}),
    }));

    const livePatch: Partial<ProceduralSceneState> = {
      ...(cfg?.enableMusic !== undefined ? { musicEnabled: cfg.enableMusic } : {}),
      ...(cfg?.enableCaptions !== undefined ? { captionEnabled: cfg.enableCaptions } : {}),
      ...(cfg?.captionStyle ? { captionStyle: cfg.captionStyle } : {}),
      ...(cfg?.enableTitleOverlay !== undefined ? { titleOverlayEnabled: cfg.enableTitleOverlay } : {}),
      ...(cfg?.enableSpeechBubbles !== undefined ? { speechBubblesEnabled: cfg.enableSpeechBubbles } : {}),
      ...(nextVisualStyle ? { visualStyle: nextVisualStyle } : {}),
    };
    if (Object.keys(livePatch).length > 0 && onPatchScene) {
      onPatchScene(livePatch);
    }
  }, [messages]);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current && !collapsed) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, busy, collapsed, mode]);

  useEffect(() => {
    if (showJsonPanel) {
      setJsonDraft(serializeSceneJson(sceneState));
      setJsonErr('');
    }
  }, [showJsonPanel, sceneState]);

  const voiceOptions = settings.voice_options || [];
  const activeModeMeta = MODE_META.find((m) => m.id === mode) || MODE_META[0];
  const visibleMessages = messages.filter((m) => m.mode === mode || m.source === 'system');
  const modelChoices = Array.from(new Set(availableModels.filter(Boolean)));

  // Story-aware dynamic quick chips (Zero hardcoded demos)
  const dynamicChips = (() => {
    if (mode === 'story') {
      const chips: Array<{ label: string; prompt: string }> = [
        { label: 'Brainstorm Ideas', prompt: 'Brainstorm 4 viral Lit 3D Cutout YouTube Shorts story ideas' },
      ];
      if (sceneState.storyTitle && sceneState.storyTitle !== 'Untitled Scene' && (sceneState.sceneShots?.length || 0) > 0) {
        const sequelDur = sceneState.duration >= 15 ? sceneState.duration : 45;
        chips.push({
          label: `Sequel (${sequelDur}s)`,
          prompt: `Create a ${sequelDur} second YouTube Short sequel to "${sceneState.storyTitle}" in 9:16`,
        });
      }
      return chips;
    }

    if (mode === 'edit') {
      return buildDynamicEditChips(sceneState);
    }

    const hasRecentForge = visibleMessages.some((m) => Boolean(m.forgedEquipment));
    return buildDynamicForgeChips(sceneState, forgeRole, hasRecentForge);
  })();

  const handleSelectForgeImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    sfxEngine?.playUploadSnap();
    setDetectingImage(true);
    setImageDetection(null);
    try {
      const info = await prepareUploadedImageForVision(file, 1024);
      setAttachedImage(info);
      const cloudAi =
        settings.providers.cloud_ai?.enabled && settings.providers.cloud_ai?.api_key?.trim()
          ? {
              provider: settings.providers.cloud_ai.provider || 'gemini',
              apiKey: settings.providers.cloud_ai.api_key.trim(),
              model: settings.providers.cloud_ai.model,
              baseUrl: settings.providers.cloud_ai.base_url,
            }
          : undefined;
      const detected = await analyzeUploadedImageForForge(info, {
        userPrompt: input.trim(),
        model: selectedModel,
        cloudAi,
      });
      setImageDetection(detected);
      sfxEngine?.playPassDetect();
      if (detected?.assetRole) {
        setForgeRole(detected.assetRole);
      }
    } finally {
      setDetectingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    const useForgeImg = mode === 'forge' ? attachedImage : null;
    const useDet = mode === 'forge' ? imageDetection : null;
    if ((!trimmed && !useForgeImg) || busy || storyGenerating || detectingImage) return;
    setInput('');
    setAttachedImage(null);
    setImageDetection(null);
    const effectivePrompt =
      trimmed ||
      (useDet
        ? `Generate Cutout Vector Code from "${useDet.subjectName || useDet.name}" (${useDet.subjectCategory})`
        : useForgeImg
        ? `Generate Cutout Vector Code from "${useForgeImg.name}"`
        : '');
    if (mode === 'story' && !manualStyleLockedRef.current && effectivePrompt.trim()) {
      const autoBible = inferBestStyleForScript(effectivePrompt);
      const autoFps = autoBible.posterizeFps > 0 ? 30 : 60;
      setAutomation((a) => ({
        ...a,
        visualStyle: 'edutainment_cutout',
        styleSkillId: autoBible.id,
        fpsMode: autoFps,
      }));
      const patchObj: Partial<ProceduralSceneState> = {
        visualStyle: 'edutainment_cutout',
        styleSkillId: autoBible.id,
        use3DStage: autoBible.use3D,
        fps: autoFps,
      };
      if (onPatchScene) {
        onPatchScene(patchObj);
      } else {
        onLoadSceneState({ ...sceneState, ...patchObj });
      }
    }
    await onSendPrompt(effectivePrompt, mode, {
      forgeRole,
      attachedImage: useForgeImg,
      imageDetection: useDet,
    });
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(serializeSceneJson(sceneState));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setJsonErr('Clipboard write failed.');
    }
  };

  const handleApplyJson = () => {
    try {
      const parsed = parseSceneJson(jsonDraft);
      setJsonErr('');
      onLoadSceneState(parsed);
      setShowJsonPanel(false);
    } catch (err) {
      setJsonErr(err instanceof Error ? err.message : 'Invalid JSON');
    }
  };

  // COLLAPSED 52px RAIL VIEW
  if (collapsed) {
    return (
      <div className="flex flex-col items-center justify-between rounded-[26px] border border-zinc-200/80 dark:border-white/15 bg-white/80 dark:bg-[#141722]/75 backdrop-blur-xl py-3 px-1.5 shadow-sm min-h-0">
        <div className="flex flex-col items-center gap-2">
          <WarmTooltip content="Expand AI Director Panel" side="right">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand AI Director"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E] shadow-sm hover:scale-105 transition-transform"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </WarmTooltip>

          <div className="my-1 h-px w-6 bg-zinc-200 dark:bg-white/10" />

          {MODE_META.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <WarmTooltip key={m.id} content={`${m.label}: Click to open`} side="right">
                <button
                  type="button"
                  onClick={() => {
                    onChangeMode(m.id);
                    onToggleCollapse();
                  }}
                  aria-label={m.label}
                  className={`flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
                    active
                      ? 'bg-[#F5CE4E]/20 text-amber-600 dark:text-[#F5CE4E] border border-[#F5CE4E]/45'
                      : 'text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/10 dark:text-zinc-400'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>
              </WarmTooltip>
            );
          })}
        </div>

        <WarmTooltip content="AI Director minimized to maximize stage canvas" side="right">
          <span
            style={{ writingMode: 'vertical-rl' }}
            className="rotate-180 font-mono text-[10px] font-bold tracking-widest uppercase text-zinc-400 dark:text-zinc-500"
          >
            AI STUDIO
          </span>
        </WarmTooltip>
      </div>
    );
  }

  return (
    <div className="flex flex-col rounded-[26px] border border-zinc-200/80 dark:border-white/15 bg-white/80 dark:bg-[#141722]/75 backdrop-blur-xl overflow-hidden shadow-sm min-h-0">
      {/* Top Bar: Collapse Toggle + Model + Utility Buttons */}
      <div className="flex items-center justify-between gap-1.5 border-b border-zinc-200/70 dark:border-white/10 px-3 py-2 bg-white/70 dark:bg-black/20 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <WarmTooltip content="Minimize AI Sidebar to enlarge canvas" side="bottom">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Minimize AI Sidebar"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          </WarmTooltip>
          <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
            AI Studio
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div className="inline-flex items-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] pl-2 pr-1 py-0.5">
            <WarmTooltip content="Switch active AI model (Cloud AI or local Ollama)" side="bottom">
              <select
                value={modelChoices.includes(selectedModel) ? selectedModel : ''}
                onChange={(e) => onSelectModel(e.target.value)}
                aria-label="AI model"
                disabled={modelChoices.length === 0}
                className="bg-transparent font-mono text-[10px] font-semibold text-zinc-800 dark:text-[#F5CE4E] focus:outline-none max-w-[135px] disabled:opacity-60"
              >
                {modelChoices.length === 0 ? (
                  <option value="" className="bg-[#11131A] text-zinc-400">
                    {probingOllama ? 'Detecting...' : 'No model'}
                  </option>
                ) : (
                  modelChoices.map((m) => {
                    let label = m;
                    if (m.startsWith('cloud:')) {
                      const [, prov, ...rest] = m.split(':');
                      const provLabel =
                        prov === 'gemini' ? 'Gemini' : prov === 'groq' ? 'Groq' : prov === 'openrouter' ? 'OpenRouter' : 'Cloud';
                      label = `${provLabel} · ${rest.join(':')}`;
                    }
                    return (
                      <option key={m} value={m} className="bg-[#11131A] text-white">
                        {label}
                      </option>
                    );
                  })
                )}
              </select>
            </WarmTooltip>
            <WarmTooltip content="Refresh Ollama models at localhost:11434" side="bottom">
              <button
                type="button"
                onClick={() => void onProbeOllama()}
                disabled={probingOllama}
                aria-label="Refresh Ollama models"
                className="ml-0.5 flex h-5 w-5 items-center justify-center rounded-full text-zinc-500 hover:text-[#F5CE4E]"
              >
                <RefreshCw className={`h-2.5 w-2.5 ${probingOllama ? 'animate-spin' : ''}`} />
              </button>
            </WarmTooltip>
          </div>

          <WarmTooltip content="Start a fresh New Chat (clears chat history, keeps Gallery & Library)" side="bottom">
            <button
              type="button"
              onClick={onNewChat}
              disabled={busy || storyGenerating}
              aria-label="New Chat"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E] disabled:opacity-40"
            >
              <MessageSquarePlus className="h-3 w-3" />
            </button>
          </WarmTooltip>
          <WarmTooltip content="Undo last scene change" side="bottom">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo || busy}
              aria-label="Undo"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-700 dark:text-zinc-200 hover:border-zinc-400 disabled:opacity-40"
            >
              <Undo2 className="h-3 w-3" />
            </button>
          </WarmTooltip>
          <WarmTooltip content="Inspect / Load raw sceneState JSON" side="bottom">
            <button
              type="button"
              onClick={() => setShowJsonPanel((v) => !v)}
              aria-label="Scene JSON"
              className={`flex h-7 items-center rounded-full border px-2 text-[10px] font-semibold transition-colors ${
                showJsonPanel
                  ? 'border-[#0A0B0E] bg-[#0A0B0E] text-white dark:border-[#F5CE4E] dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                  : 'border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-700 dark:text-zinc-200'
              }`}
            >
              <Code2 className="h-3 w-3" />
            </button>
          </WarmTooltip>
        </div>
      </div>

      {/* 3-Mode Selector Switcher: Story Studio · Edit Video · Forge Gear */}
      <div className="border-b border-zinc-200/70 dark:border-white/10 px-3 py-2 bg-[#F8FAFC]/80 dark:bg-[#0D1018]/80 shrink-0">
        <div className="grid grid-cols-3 gap-1 rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-[#11131A] p-1">
          {MODE_META.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <WarmTooltip key={m.id} content={m.tip} side="bottom" className="flex">
                <button
                  type="button"
                  onClick={() => onChangeMode(m.id)}
                  className={`w-full inline-flex items-center justify-center gap-1 rounded-xl py-1 px-1.5 text-[10.5px] font-bold transition-all ${
                    active
                      ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E] shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span className="truncate">{m.shortLabel}</span>
                </button>
              </WarmTooltip>
            );
          })}
        </div>
      </div>

      {/* Collapsible JSON Utility */}
      {showJsonPanel && (
        <div className="border-b border-zinc-200/70 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0E111A] p-3 space-y-2 shrink-0">
          <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
            <span>Scene JSON Preset</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2.5 py-0.5 text-[10.5px] font-semibold text-zinc-800 dark:text-zinc-200"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleApplyJson}
                className="inline-flex items-center gap-1 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] px-2.5 py-0.5 text-[10.5px] font-semibold text-white dark:text-[#0A0B0E]"
              >
                <Upload className="h-3 w-3" />
                Load
              </button>
            </div>
          </div>
          <textarea
            rows={4}
            value={jsonDraft}
            onChange={(e) => setJsonDraft(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#07080D] p-2 font-mono text-[10.5px] text-emerald-700 dark:text-emerald-300 focus:border-[#F5CE4E] focus:outline-none"
          />
          {jsonErr && <div className="text-[10.5px] font-medium text-red-500">{jsonErr}</div>}
        </div>
      )}

      {/* Mode Thread */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-2.5 py-2 space-y-3 min-h-0">
        {visibleMessages.length === 0 && !busy ? (
          <div className="flex h-full flex-col items-center justify-center text-center py-6 px-3 space-y-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 dark:bg-[#F5CE4E]/15 text-amber-600 dark:text-[#F5CE4E]">
              <activeModeMeta.icon className="h-5 w-5" />
            </div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-100">
              <span>{activeModeMeta.label}</span>
              {mode === 'story' && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                    autoAiMode
                      ? 'bg-[#F5CE4E]/20 text-amber-600 dark:text-[#F5CE4E]'
                      : 'bg-zinc-200 dark:bg-white/10 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  {autoAiMode ? 'Auto AI' : 'Manual Defaults'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed max-w-[240px]">
              {activeModeMeta.tip}
            </p>
          </div>
        ) : (
          visibleMessages.map((msg) => {
            const isUser = msg.role === 'user';
            const diffEntries: Array<[string, unknown]> = msg.diff
              ? Object.entries(msg.diff as Record<string, unknown>)
              : [];
            const editedNarration =
              msg.storyScript
                ? scriptEdits[msg.id] ?? msg.storyScript.narrationScript
                : '';

            return (
              <div
                key={msg.id}
                className={`flex ${isUser ? 'justify-end' : 'w-full'}`}
              >
                <div className={isUser ? 'max-w-[88%] flex items-center gap-1.5' : 'w-full space-y-2 pb-2.5 border-b border-zinc-200/60 dark:border-white/10'}>
                  {!isUser && msg.thoughts && msg.thoughts.length > 0 && (
                    <ThoughtLine
                      isThinking={false}
                      steps={msg.thoughts}
                      durationSec={msg.thoughtSec ?? 0}
                      summary={
                        msg.source === 'gemini'
                          ? `Gemini · ${msg.model || 'settings'}`
                          : msg.source === 'groq'
                          ? `Groq · ${msg.model || 'settings'}`
                          : msg.source === 'openrouter' || msg.source === 'openai_compat'
                          ? `Cloud AI · ${msg.model || 'cloud'}`
                          : msg.source === 'ollama'
                          ? `Ollama · ${msg.model || selectedModel || 'local'}`
                          : msg.source === 'system'
                          ? 'Studio System'
                          : 'Studio Local Engine'
                      }
                    />
                  )}
                  {!isUser && (
                    <div className="inline-flex items-center gap-1 rounded-full border border-zinc-200/80 dark:border-white/10 bg-zinc-100/70 dark:bg-white/[0.04] px-2 py-0.5 text-[9.5px] font-mono text-zinc-600 dark:text-zinc-300">
                      Engine: {msg.source || 'studio'} {msg.model || (msg.source === 'system' ? '' : selectedModel || '')}
                    </div>
                  )}

                  <div
                    className={
                      isUser
                        ? 'rounded-2xl bg-[#0A0B0E] dark:bg-[#F5CE4E] px-3 py-1.5 text-xs font-medium text-white dark:text-[#0A0B0E]'
                        : 'w-full text-xs leading-relaxed text-zinc-800 dark:text-zinc-200 space-y-2'
                    }
                  >
                    <div>{msg.text}</div>
                    {(msg.errorMessage || msg.retryPrompt) && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-red-400/35 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-200">
                        <span className="truncate">{msg.errorMessage || msg.text}</span>
                        {msg.retryPrompt && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onSendPrompt(msg.retryPrompt!, mode)}
                            className="shrink-0 rounded-full border border-red-300/40 bg-red-500/20 px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-red-500/35 disabled:opacity-50"
                          >
                            Retry
                          </button>
                        )}
                      </div>
                    )}

                    {/* MODE 1A BRAINSTORM: CLICKABLE STORY IDEAS */}
                    {msg.storyIdeas && msg.storyIdeas.length > 0 && (
                      <div className="space-y-1.5 pt-1.5 border-t border-zinc-200/60 dark:border-white/10">
                        {msg.storyIdeas.map((idea, idx) => (
                          <button
                            key={`${idea.title}-${idx}`}
                            type="button"
                            disabled={busy}
                            onClick={() => void onSendPrompt(idea.prompt, 'story')}
                            className="w-full text-left rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/50 dark:bg-white/[0.03] hover:border-amber-400/70 dark:hover:border-[#F5CE4E]/60 hover:bg-amber-500/[0.06] px-2.5 py-2 transition disabled:opacity-50"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[11px] text-zinc-900 dark:text-[#F5CE4E] truncate">
                                {idea.title}
                              </span>
                              <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                                {idea.sceneTheme} &bull; {idea.fps} FPS
                              </span>
                            </div>
                            <p className="mt-0.5 text-[10.5px] leading-snug text-zinc-600 dark:text-zinc-300">
                              {idea.synopsis}
                            </p>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* MODE 1A: FULL-WIDTH STORY RESPONSE FIRST -> DURATION & SCRIPT ACTION */}
                    {msg.storyProposal && (
                      <div className="space-y-2 pt-1.5 border-t border-zinc-200/60 dark:border-white/10">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-zinc-900 dark:text-[#F5CE4E] truncate">
                            {msg.storyProposal.title}
                          </span>
                          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                            {msg.storyProposal.sceneTheme || msg.storyProposal.template} &bull; {msg.storyProposal.fps || 60} FPS
                          </span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-zinc-700 dark:text-zinc-200">
                          {msg.storyProposal.synopsis}
                        </p>
                        {msg.storyProposal.suggestedAssetIds.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {msg.storyProposal.suggestedAssetIds.map((id) => (
                              <span
                                key={id}
                                className="rounded-full bg-zinc-200/70 dark:bg-white/10 px-2 py-0.5 font-mono text-[9.5px] text-zinc-700 dark:text-zinc-300"
                              >
                                {id}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="pt-1.5 border-t border-zinc-200/50 dark:border-white/10 space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3 text-[#F5CE4E]" />
                              Duration
                            </span>
                            <span className="font-mono text-[#F5CE4E]">
                              {proposalDurations[msg.id] ?? msg.storyProposal.duration}s selected
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1">
                            {Array.from(
                              new Set([msg.storyProposal.duration, 12, 15, 30, 45, 60, 90, 120, 180, 240, 300])
                            ).map((sec) => {
                              const chosen =
                                (proposalDurations[msg.id] ?? msg.storyProposal!.duration) === sec;
                              const isBest = sec === msg.storyProposal!.duration;
                              return (
                                <button
                                  key={sec}
                                  type="button"
                                  onClick={() =>
                                    setProposalDurations((prev) => ({ ...prev, [msg.id]: sec }))
                                  }
                                  className={`rounded-lg border py-1 font-mono text-[10px] font-bold transition-colors ${
                                    chosen
                                      ? 'border-[#0A0B0E] bg-[#0A0B0E] text-white dark:border-[#F5CE4E] dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E]'
                                  }`}
                                >
                                  {isBest ? `Best ${sec}s` : `${sec}s`}
                                </button>
                              );
                            })}
                          </div>

                          <WarmTooltip content="Generate full narration script & timed captions for the selected duration" side="top" className="block w-full">
                            <button
                              type="button"
                              disabled={busy || storyGenerating}
                              onClick={() =>
                                void onApproveStoryProposal({
                                  ...msg.storyProposal!,
                                  duration: proposalDurations[msg.id] ?? msg.storyProposal!.duration,
                                })
                              }
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] px-3 py-1.5 text-[11px] font-bold text-white dark:text-[#0A0B0E] hover:opacity-90 disabled:opacity-45"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Write Script ({proposalDurations[msg.id] ?? msg.storyProposal.duration}s)
                            </button>
                          </WarmTooltip>
                        </div>
                      </div>
                    )}

                    {/* MODE 1B: FULL-LENGTH SCENE-BY-SCENE SCRIPT -> CREATIVE SELECTION DOCK -> ANIMATED RENDER BUTTON */}
                    {msg.storyScript && (() => {
                      const rawScriptWords = (msg.storyScript!.narrationScript || msg.storyScript!.captions?.map((c) => c.text).join(' ') || '')
                        .trim()
                        .split(/\s+/)
                        .filter(Boolean).length;
                      const sceneCount = Math.max(1, (msg.storyScript!.scenes || msg.storyScript!.captions || []).length);
                      const computedWordDur = rawScriptWords > 0
                        ? Math.max(12, Math.min(300, Math.round(rawScriptWords / 3.5 + sceneCount * 0.25)))
                        : 60;
                      const bestScriptDur = (typeof msg.storyScript!.duration === 'number' && msg.storyScript!.duration > 0)
                        ? msg.storyScript!.duration
                        : computedWordDur;
                      const activeDur = scriptDurations[msg.id] ?? bestScriptDur;
                      const activeFps =
                        automation.fpsMode === 'auto'
                          ? (msg.storyScript!.fps || 60)
                          : automation.fpsMode;
                      const totalFrames = Math.round(activeDur * activeFps);
                      const etaSec = estimateRenderSeconds(
                        activeDur,
                        activeFps,
                        automation.autoExportMp4,
                        automation.enableVoiceover,
                        automation.enableMusic
                      );
                      const sceneList =
                        Array.isArray(msg.storyScript!.scenes) && msg.storyScript!.scenes.length > 0
                          ? msg.storyScript!.scenes
                          : msg.storyScript!.captions.map((c, idx) => ({
                              scene: idx + 1,
                              start: c.start,
                              end: c.end,
                              camera: 'wide_establishing' as const,
                              action: `Scene ${idx + 1}`,
                              visualCue: '',
                              captionText: c.text,
                            }));
                      const currentLines = editedNarration
                        .split(/\n+/)
                        .map((l) => l.trim())
                        .filter(Boolean);
                      const weightedScenePreview = computeNarrationWeightedTimings(
                        sceneList.map((sc, sIdx) => ({
                          ...sc,
                          captionText:
                            currentLines.length === sceneList.length ? currentLines[sIdx] : sc.captionText,
                        })),
                        activeDur,
                        0.08
                      );
                      const isWorking = storyGenerating || isExporting;
                      const btnPct = isExporting
                        ? Math.max(4, Math.min(100, exportProgress?.pct ?? 8))
                        : storyGenerating
                        ? 18
                        : 0;

                      return (
                        <div className="space-y-2.5 pt-1.5 border-t border-emerald-400/25">
                          <div className="flex items-center justify-between text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">
                            <span>Story Script &bull; {sceneList.length} Scenes</span>
                            <span className="font-mono">
                              {activeDur}s &bull; {automation.fpsMode === 'auto' ? `Auto (${activeFps} FPS)` : `${activeFps} FPS`}
                            </span>
                          </div>

                          {/* Out-of-the-Box Full-Length Scene-by-Scene Script Display (No Scrolling Clip) */}
                          <div className="space-y-1.5">
                            {sceneList.map((sc, sIdx) => {
                              const timed = weightedScenePreview[sIdx];
                              const sStart = (timed ? timed.start : 0).toFixed(1);
                              const sEnd = (timed ? timed.end : activeDur).toFixed(1);
                              const sceneLine = timed?.captionText || sc.captionText;
                              return (
                                <div
                                  key={`${msg.id}-sc-${sc.scene}`}
                                  className="py-1 border-b border-zinc-200/40 dark:border-white/5 last:border-b-0 space-y-0.5"
                                >
                                  <div className="flex items-center justify-between gap-2 text-[9.5px] font-mono">
                                    <span className="font-bold text-amber-600 dark:text-[#F5CE4E]">
                                      Scene {sc.scene} &bull; {sc.action}
                                    </span>
                                    <span className="text-zinc-500 dark:text-zinc-400">
                                      {formatCameraBadge(sc.camera)} &bull; {sStart}s–{sEnd}s
                                    </span>
                                  </div>
                                  <textarea
                                    rows={Math.max(2, Math.ceil((sceneLine?.length || 34) / 34))}
                                    value={sceneLine}
                                    onChange={(e) => {
                                      const base =
                                        currentLines.length === sceneList.length
                                          ? [...currentLines]
                                          : sceneList.map((x) => x.captionText);
                                      base[sIdx] = e.target.value;
                                      setScriptEdits((prev) => ({
                                        ...prev,
                                        [msg.id]: base.join('\n'),
                                      }));
                                    }}
                                    className="w-full resize-none bg-transparent text-[11px] leading-snug text-zinc-800 dark:text-zinc-100 focus:outline-none focus:text-white"
                                  />
                                </div>
                              );
                            })}
                          </div>

                          <div className="space-y-2 pt-1.5 border-t border-zinc-200/50 dark:border-white/10">
                            <div className="flex flex-wrap gap-1">
                              {(
                                [
                                  ['enableVoiceover', 'Voice', Volume2, 'Kokoro-82M Apache-2.0 male narration + Faster-Whisper word sync'],
                                  ['enableMusic', 'Music', Music, 'Copyright-free background soundtrack + beat-matched SFX'],
                                  ['enableCaptions', 'Captions', Subtitles, 'Kinetic bold Shorts subtitles synced to narration'],
                                  ['autoExportMp4', 'Auto .MP4', Film, 'Automatically export & save final 9:16 .MP4 to Gallery right after rendering'],
                                ] as const
                              ).map(([key, label, Icon, tip]) => {
                                const active = automation[key];
                                return (
                                  <WarmTooltip key={key} content={tip} side="top">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextVal = !automation[key];
                                        setAutomation((a) => ({ ...a, [key]: nextVal }));
                                        const scenePatchMap: Partial<ProceduralSceneState> =
                                          key === 'enableMusic'
                                            ? { musicEnabled: nextVal }
                                            : key === 'enableCaptions'
                                            ? { captionEnabled: nextVal }
                                            : {};
                                        if (Object.keys(scenePatchMap).length > 0) {
                                          if (onPatchScene) {
                                            onPatchScene(scenePatchMap);
                                          } else {
                                            onLoadSceneState({ ...sceneState, ...scenePatchMap });
                                          }
                                        }
                                      }}
                                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                                        active
                                          ? 'border-[#F5CE4E] bg-[#F5CE4E]/20 text-amber-700 dark:text-[#F5CE4E]'
                                          : 'border-zinc-200 dark:border-white/10 text-zinc-500'
                                      }`}
                                    >
                                      <Icon className="h-2.5 w-2.5" />
                                      <span>{label}</span>
                                    </button>
                                  </WarmTooltip>
                                );
                              })}
                              <WarmTooltip
                                content="Animation + Bold Text + Music/SFX preset with Voiceover OFF (viral Shorts style)"
                                side="top"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    const isVisualOnly = !automation.enableVoiceover && automation.enableMusic;
                                    const nextVisualOnly = !isVisualOnly;
                                    const nextVoice = !nextVisualOnly;
                                    const nextStyle = nextVisualOnly ? 'bold' : automation.captionStyle;
                                    setAutomation((a) => ({
                                      ...a,
                                      enableVoiceover: nextVoice,
                                      enableMusic: true,
                                      enableCaptions: true,
                                      captionStyle: nextStyle,
                                      enableTitleOverlay: false,
                                    }));
                                    const visualPatch: Partial<ProceduralSceneState> = {
                                      musicEnabled: true,
                                      captionEnabled: true,
                                      captionStyle: nextStyle,
                                      titleOverlayEnabled: false,
                                    };
                                    if (onPatchScene) {
                                      onPatchScene(visualPatch);
                                    } else {
                                      onLoadSceneState({ ...sceneState, ...visualPatch });
                                    }
                                  }}
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                                    !automation.enableVoiceover && automation.enableMusic
                                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                                      : 'border-zinc-200 dark:border-white/10 text-zinc-500 hover:border-cyan-400/60'
                                  }`}
                                >
                                  <Sparkles className="h-2.5 w-2.5" />
                                  <span>Visual-Only</span>
                                </button>
                              </WarmTooltip>
                            </div>

                            <div className="grid grid-cols-3 gap-1">
                              <select
                                value={automation.voiceId}
                                disabled={!automation.enableVoiceover}
                                onChange={(e) =>
                                  setAutomation((a) => ({ ...a, voiceId: e.target.value }))
                                }
                                aria-label="Voiceover voice"
                                className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#08090F] px-1.5 py-1 text-[10px] disabled:opacity-45"
                              >
                                <option value="auto">Voice: Auto</option>
                                {voiceOptions
                                  .filter((v) => v.id !== 'auto')
                                  .map((v) => (
                                    <option key={v.id} value={v.id}>
                                      {v.label}
                                    </option>
                                  ))}
                              </select>

                              <select
                                value={automation.captionStyle}
                                disabled={!automation.enableCaptions}
                                onChange={(e) =>
                                  setAutomation((a) => ({
                                    ...a,
                                    captionStyle: e.target.value as CaptionStyleId,
                                  }))
                                }
                                aria-label="Caption style"
                                className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#08090F] px-1.5 py-1 text-[10px] disabled:opacity-45"
                              >
                                <option value="bottom">Bottom Pill</option>
                                <option value="bold">Shorts Bold</option>
                                <option value="center">Center</option>
                              </select>

                              <select
                                value={automation.fpsMode}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setAutomation((a) => ({
                                    ...a,
                                    fpsMode: val === 'auto' ? 'auto' : (Number(val) as 24 | 30 | 60),
                                  }));
                                }}
                                aria-label="Frame Rate"
                                className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#08090F] px-1.5 py-1 text-[10px] font-mono"
                              >
                                <option value="auto">Auto ({msg.storyScript!.fps || 60}fps)</option>
                                <option value={24}>24 FPS</option>
                                <option value={30}>30 FPS</option>
                                <option value={60}>60 FPS</option>
                              </select>
                            </div>

                            <StyleSkillPicker
                              value={automation.styleSkillId || sceneState.styleSkillId || DEFAULT_STYLE_SKILL_ID}
                              onChange={(nextSkillId) => {
                                manualStyleLockedRef.current = true;
                                const bible = getStyleBible(nextSkillId);
                                const nextFps = bible.posterizeFps > 0 ? 30 : 60;
                                setAutomation((a) => ({
                                  ...a,
                                  visualStyle: 'edutainment_cutout',
                                  styleSkillId: bible.id,
                                  fpsMode: nextFps,
                                }));
                                const patchObj: Partial<ProceduralSceneState> = {
                                  visualStyle: 'edutainment_cutout',
                                  styleSkillId: bible.id,
                                  use3DStage: bible.use3D,
                                  fps: nextFps,
                                };
                                if (onPatchScene) {
                                  onPatchScene(patchObj);
                                } else {
                                  onLoadSceneState({ ...sceneState, ...patchObj });
                                }
                              }}
                            />

                            <div className="grid grid-cols-4 gap-1">
                              {Array.from(
                                new Set([bestScriptDur, 12, 15, 30, 45, 60, 90, 120, 180, 240, 300])
                              ).map((sec) => {
                                const chosen = activeDur === sec;
                                const isBest = sec === bestScriptDur;
                                return (
                                  <button
                                    key={sec}
                                    type="button"
                                    onClick={() =>
                                      setScriptDurations((prev) => ({ ...prev, [msg.id]: sec }))
                                    }
                                    className={`rounded-lg border py-1 font-mono text-[10px] font-bold transition-colors ${
                                      chosen
                                        ? 'border-[#0A0B0E] bg-[#0A0B0E] text-white dark:border-[#F5CE4E] dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                                        : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E]'
                                    }`}
                                  >
                                    {isBest ? `Best ${sec}s` : `${sec}s`}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Live Parameter-Aware Estimated Render Time */}
                            <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                              <span>
                                {totalFrames} frames @ {activeFps} FPS ({sceneState.orientation})
                              </span>
                              <span className="font-bold text-amber-600 dark:text-[#F5CE4E]">
                                Render ETA ~{etaSec}s · Video {activeDur}s
                              </span>
                            </div>

                            {activeDur !== msg.storyScript!.duration && (
                              <div className="flex items-center justify-between gap-2 text-[10px] text-amber-600 dark:text-amber-300/90">
                                <span>
                                  Duration changed ({msg.storyScript!.duration}s &rarr; {activeDur}s): re-render keeps these scenes, or rewrite for {activeDur}s.
                                </span>
                                {onRewriteScriptDuration && (
                                  <button
                                    type="button"
                                    disabled={isWorking || busy}
                                    onClick={() => void onRewriteScriptDuration(msg.storyScript!, activeDur)}
                                    className="shrink-0 rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-0.5 font-bold hover:bg-amber-500/25 disabled:opacity-45"
                                  >
                                    Rewrite {activeDur}s
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Icon-Free Animated Progress Generate & Render Button */}
                            <button
                              type="button"
                              disabled={isWorking}
                              onClick={() => {
                                const syncedScenes =
                                  currentLines.length === sceneList.length
                                    ? sceneList.map((sc, sIdx) => ({
                                        ...sc,
                                        captionText: currentLines[sIdx] || sc.captionText,
                                      }))
                                    : sceneList;
                                setRenderedScriptIds((prev) => ({ ...prev, [msg.id]: true }));
                                void onGenerateCompleteVideo(
                                  {
                                    ...msg.storyScript!,
                                    duration: activeDur,
                                    scenes: syncedScenes,
                                    narrationScript: syncedScenes
                                      .map((sc) => sc.captionText)
                                      .filter(Boolean)
                                      .join(' '),
                                  },
                                  automation
                                );
                              }}
                              className={`relative w-full overflow-hidden rounded-full px-4 py-2 text-[11px] font-bold transition-all ${
                                isWorking
                                  ? 'bg-[#101826] text-white border border-emerald-400/50'
                                  : 'bg-emerald-500 text-white hover:bg-emerald-600'
                              }`}
                            >
                              {isWorking && (
                                <span
                                  className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-emerald-600 via-emerald-500 to-amber-400/80 transition-[width] duration-150"
                                  style={{ width: `${btnPct}%` }}
                                />
                              )}
                              <span className="relative z-10">
                                {isExporting
                                  ? `Rendering Video · ${exportProgress?.pct ?? 0}% (${exportProgress?.frame ?? 0}/${exportProgress?.totalFrames ?? totalFrames})`
                                  : storyGenerating
                                  ? 'Synthesizing Scenes & Audio...'
                                  : renderedScriptIds[msg.id]
                                  ? `Re-render Video (${activeDur}s · Keep Scenes)`
                                  : 'Generate & Render Video'}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {/* MODE 3: FULL-WIDTH FORGED ASSET PREVIEW -> SANDBOX / SAVE */}
                    {msg.forgedEquipment && (
                      <div className="space-y-2 pt-1.5 border-t border-cyan-400/25">
                        <div className="flex items-start gap-2.5">
                          <ForgedMiniPreview blueprint={msg.forgedEquipment} />
                          <div className="min-w-0 space-y-1">
                            <div className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                              {msg.forgedEquipment.name}
                            </div>
                            <div className="text-[10px] font-mono text-cyan-600 dark:text-cyan-300">
                              {msg.forgedEquipment.assetRole} &bull; {msg.forgedEquipment.category} &bull; {msg.forgedEquipment.anchor}
                            </div>
                            {msg.forgedEquipment.compileError ? (
                              <div className="text-[10px] font-mono text-rose-400">
                                Error: {msg.forgedEquipment.compileError}
                              </div>
                            ) : (
                              <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400 leading-snug">
                                {msg.forgedEquipment.reasoning}
                              </p>
                            )}
                          </div>
                        </div>

                        {(() => {
                          const detBp = msg.forgedEquipment.detectedBlueprint as
                            | UploadedImageDetection
                            | undefined;
                          const acts = msg.forgedEquipment.supportedActions;
                          if (!detBp && (!acts || acts.length === 0)) return null;
                          return (
                            <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 px-2 py-1.5 space-y-1 text-[9.5px]">
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-cyan-700 dark:text-cyan-300">
                                  Detected Blueprint{detBp?.subjectCategory ? ` · ${detBp.subjectCategory}` : ''}
                                </span>
                                {detBp?.palette && (
                                  <span className="inline-flex items-center gap-0.5">
                                    {Object.values(detBp.palette).map((hex, i) => (
                                      <span
                                        key={`${hex}-${i}`}
                                        title={hex}
                                        className="h-2.5 w-2.5 rounded-full border border-black/25"
                                        style={{ backgroundColor: String(hex) }}
                                      />
                                    ))}
                                  </span>
                                )}
                              </div>
                              {detBp?.parts && detBp.parts.length > 0 && (
                                <div className="text-zinc-600 dark:text-zinc-300 truncate">
                                  Parts: {detBp.parts.map((pt) => pt.id).join(', ')}
                                </div>
                              )}
                              {acts && acts.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {acts.map((act) => (
                                    <span
                                      key={act}
                                      className="rounded-md bg-white/80 dark:bg-white/10 px-1.5 py-0.5 font-mono text-[9px] text-zinc-700 dark:text-zinc-200"
                                    >
                                      {act}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        <div className="grid grid-cols-2 gap-1.5">
                          <WarmTooltip content="Open forged item in Cutout Puppet Sandbox" side="top" className="flex">
                            <button
                              type="button"
                              onClick={() => onOpenSandboxWithForge(msg.forgedEquipment!)}
                              className="w-full inline-flex items-center justify-center gap-1 rounded-full border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] py-1 text-[10.5px] font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[#F5CE4E]"
                            >
                              <Wrench className="h-3 w-3" />
                              Sandbox
                            </button>
                          </WarmTooltip>
                          <WarmTooltip content="Save permanently into Folder Library & equip on Stage" side="top" className="flex">
                            <button
                              type="button"
                              disabled={Boolean(savedForgeIds[msg.id])}
                              onClick={() => {
                                onSaveAndEquipForge(msg.forgedEquipment!);
                                setSavedForgeIds((prev) => ({ ...prev, [msg.id]: true }));
                              }}
                              className="w-full inline-flex items-center justify-center gap-1 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] py-1 text-[10.5px] font-bold text-white dark:text-[#0A0B0E] hover:opacity-90 disabled:opacity-60"
                            >
                              <Check className="h-3 w-3" />
                              {savedForgeIds[msg.id] ? 'Equipped ✓' : 'Save & Equip'}
                            </button>
                          </WarmTooltip>
                        </div>
                      </div>
                    )}

                    {/* Optional Save New Story Assets to Library */}
                    {msg.selectionReport && msg.selectionReport.length > 0 && (
                      <div className="mt-1.5 overflow-x-auto rounded-xl border border-zinc-200/70 dark:border-white/10 bg-white/70 dark:bg-[#0D0F16] p-1.5">
                        <div className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-zinc-500">
                          Asset Selection Report
                        </div>
                        <table className="w-full text-left font-mono text-[9.5px]">
                          <thead>
                            <tr className="border-b border-zinc-200/70 dark:border-white/10 text-zinc-400">
                              <th className="py-0.5 pr-1.5">Requirement</th>
                              <th className="py-0.5 pr-1.5">Disp</th>
                              <th className="py-0.5 pr-1.5">Matched Asset</th>
                              <th className="py-0.5 text-right">Score</th>
                            </tr>
                          </thead>
                          <tbody>
                            {msg.selectionReport.map((row, rIdx) => (
                              <tr key={`${row.requiredAsset}-${rIdx}`} className="border-b border-zinc-100/50 dark:border-white/5 last:border-0">
                                <td className="py-0.5 pr-1.5 truncate max-w-[90px]">{row.requiredAsset}</td>
                                <td className="py-0.5 pr-1.5 text-amber-600 dark:text-[#F5CE4E]">{row.disposition || row.status}</td>
                                <td className="py-0.5 pr-1.5 truncate max-w-[100px]">{row.matchedAssetName || row.selectedAssetId || '—'}</td>
                                <td className="py-0.5 text-right">{Number(row.score || 0).toFixed(1)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {msg.generatedStoryAssets && msg.generatedStoryAssets.length > 0 && (
                      <div className="space-y-1.5 pt-1.5 border-t border-emerald-400/25">
                        <div className="text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400">
                          Optional: Save New Story Assets to Library
                        </div>
                        <div className="space-y-1">
                          {msg.generatedStoryAssets.map((bp, idx) => {
                            const key = `${msg.id}-${idx}`;
                            const checked = selectedStoryAssetKeys[key] ?? true;
                            return (
                              <div
                                key={key}
                                className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200/70 dark:border-white/10 px-2 py-1 text-[10.5px]"
                              >
                                <label className="flex items-center gap-1.5 min-w-0 cursor-pointer flex-1">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) =>
                                      setSelectedStoryAssetKeys((prev) => ({
                                        ...prev,
                                        [key]: e.target.checked,
                                      }))
                                    }
                                    className="accent-[#F5CE4E]"
                                  />
                                  <span className="font-semibold truncate text-zinc-800 dark:text-zinc-100">
                                    {bp.name}
                                  </span>
                                </label>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="font-mono text-[9.5px] text-cyan-600 dark:text-cyan-300">
                                    {bp.assetRole}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onOpenSandboxWithForge(bp)}
                                    title="Preview in Sandbox before saving"
                                    className="inline-flex items-center gap-1 rounded-md border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#11131A] px-1.5 py-0.5 text-[9.5px] font-bold text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
                                  >
                                    <Wrench className="h-2.5 w-2.5" />
                                    Sandbox
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(savedStoryAssetMsgIds[msg.id])}
                          onClick={() => {
                            msg.generatedStoryAssets!.forEach((bp, idx) => {
                              const key = `${msg.id}-${idx}`;
                              if (selectedStoryAssetKeys[key] ?? true) {
                                onSaveAndEquipForge(bp);
                              }
                            });
                            setSavedStoryAssetMsgIds((prev) => ({ ...prev, [msg.id]: true }));
                          }}
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-500 px-3 py-1 text-[10.5px] font-bold text-white hover:bg-emerald-600 disabled:opacity-60"
                        >
                          <Check className="h-3 w-3" />
                          {savedStoryAssetMsgIds[msg.id]
                            ? 'Saved to Library ✓'
                            : 'Save Selected to Library'}
                        </button>
                      </div>
                    )}

                    {/* Mode 2 Editor Diffs */}
                    {!isUser && diffEntries.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {diffEntries.map(([k, v]) => (
                          <span
                            key={k}
                            className="rounded-full border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#11131A] px-2 py-0.5 font-mono text-[9.5px] text-amber-700 dark:text-[#F5CE4E]"
                          >
                            {k}: {Array.isArray(v) ? `${v.length} item(s)` : String(v)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}

        {(busy || storyGenerating) && (
          <div className="flex items-center gap-2 pt-1 pl-0.5">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-100 dark:bg-white/10 text-amber-600 dark:text-[#F5CE4E]">
              <Bot className="h-3.5 w-3.5" />
            </div>
            <LatticeLoader
              className="text-zinc-800 dark:text-zinc-200"
              stepIntervalMs={2400}
              steps={
                storyGenerating
                  ? [
                      'Planning story arc & pacing',
                      'Drafting narration & camera shots',
                      'Composing Lit 3D & Bean Puppet assets',
                      'Syncing captions & audio',
                    ]
                  : mode === 'forge'
                  ? [
                      'Analyzing subject anatomy',
                      'Mapping joints, cel ink & shadow silhouette',
                      'Writing procedural Canvas code',
                      'Compiling & verifying actions',
                    ]
                  : mode === 'edit'
                  ? [
                      'Inspecting active stage state',
                      'Planning visual & camera edits',
                      'Applying stage changes',
                    ]
                  : [
                      'Brainstorming story ideas',
                      'Structuring beat timeline',
                      'Selecting scene casts & moods',
                    ]
              }
            />
          </div>
        )}
      </div>

      {/* Bottom Prompt Bar */}
      <div className="border-t border-zinc-200/80 dark:border-white/10 p-2.5 space-y-2 bg-white/70 dark:bg-[#181B24]/80 shrink-0">
        {ttsInfo && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
            <span className="inline-flex items-center gap-1">
              <Volume2 className="h-3 w-3" />
              TTS Audio Ready ({ttsInfo.duration.toFixed(1)}s)
            </span>
            <span className="font-mono text-[9.5px]">{ttsInfo.voice}</span>
          </div>
        )}

        {brainstormStyleOpen && mode === 'story' && (
          <div className="rounded-2xl border border-[#F5CE4E]/40 bg-[#11131A]/95 p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#F5CE4E]">
                Choose Style for All-Skills Brainstorm &amp; Planning
              </span>
              <button
                type="button"
                onClick={() => setBrainstormStyleOpen(false)}
                className="text-[10px] text-zinc-400 hover:text-white"
              >
                Close
              </button>
            </div>
            <p className="text-[10px] text-zinc-400">
              AI will research real facts, write the script, plan needed 3D/2D assets, match Library items, and verify pacing for your chosen style:
            </p>
            <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto">
              <button
                type="button"
                onClick={() => {
                  manualStyleLockedRef.current = false;
                  setBrainstormStyleOpen(false);
                  void onSendPrompt(
                    'Brainstorm 4 viral YouTube Shorts story ideas. For each: research real surprising facts, outline All-Skills hook/script beats, list needed 3D/2D sets & Library assets, and pick the best style automatically.',
                    'story'
                  );
                }}
                className="rounded-full bg-[#F5CE4E] px-2.5 py-0.5 text-[10px] font-extrabold text-[#0A0B0E]"
              >
                Auto-Pick Best
              </button>
              {STYLE_BIBLE_LIST.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    manualStyleLockedRef.current = true;
                    const nextFps = b.posterizeFps > 0 ? 30 : 60;
                    setAutomation((a) => ({
                      ...a,
                      visualStyle: 'edutainment_cutout',
                      styleSkillId: b.id,
                      fpsMode: nextFps,
                    }));
                    const patchObj: Partial<ProceduralSceneState> = {
                      visualStyle: 'edutainment_cutout',
                      styleSkillId: b.id,
                      use3DStage: b.use3D,
                      fps: nextFps,
                    };
                    if (onPatchScene) onPatchScene(patchObj);
                    else onLoadSceneState({ ...sceneState, ...patchObj });
                    setBrainstormStyleOpen(false);
                    void onSendPrompt(
                      `Brainstorm 4 viral YouTube Shorts story ideas specifically for "${b.name}" (${b.use3D ? '3D Three.js' : '2D Vector'}). For each idea: (1) find real surprising facts, (2) script All-Skills beats, (3) plan 3D/2D sets & Library assets needed, and (4) verify pacing.`,
                      'story'
                    );
                  }}
                  className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
                >
                  {b.use3D ? '3D ' : '2D '}
                  {b.shortLabel}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-1">
          {dynamicChips.map((chip) => (
            <WarmTooltip key={chip.label} content={`Run "${chip.prompt}"`} side="top">
              <button
                type="button"
                disabled={busy || storyGenerating}
                onClick={() => {
                  if (chip.label === 'Brainstorm Ideas') {
                    setBrainstormStyleOpen((v) => !v);
                    return;
                  }
                  void onSendPrompt(chip.prompt, mode, { forgeRole });
                }}
                className="rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] px-2 py-0.5 text-[10px] font-semibold text-zinc-700 dark:text-zinc-300 hover:border-[#F5CE4E] hover:text-[#F5CE4E] transition-colors disabled:opacity-50"
              >
                {chip.label}
              </button>
            </WarmTooltip>
          ))}
        </div>

        {mode === 'forge' && attachedImage && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2 space-y-1.5 text-[10px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={attachedImage.dataUrl}
                  alt={attachedImage.name}
                  className="h-9 w-9 rounded-lg object-cover border border-white/15 shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {imageDetection?.subjectName || imageDetection?.name || attachedImage.name}
                  </div>
                  <div className="text-[9.5px] font-semibold text-amber-700 dark:text-[#F5CE4E] truncate">
                    {detectingImage ? (
                      <LatticeLoader
                        className="text-amber-700 dark:text-[#F5CE4E] [&>span:first-of-type]:text-[10.5px]"
                        stepIntervalMs={1600}
                        steps={[
                          'Inspecting image silhouette & palette',
                          'Detecting anatomy & parts',
                          'Generating recommended actions',
                        ]}
                      />
                    ) : imageDetection ? (
                      `Detected Blueprint: ${imageDetection.subjectCategory} · ${imageDetection.assetRole}`
                    ) : (
                      'Ready for Two-Pass Cutout Synthesis'
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAttachedImage(null);
                  setImageDetection(null);
                }}
                aria-label="Remove attached image"
                className="p-1 text-zinc-400 hover:text-red-400 shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {imageDetection && !detectingImage && (
              <div className="space-y-1 pt-1 border-t border-amber-500/20 text-[9.5px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-600 dark:text-zinc-300 truncate">
                    Parts: {imageDetection.parts.map((pt) => pt.id).join(', ')}
                  </span>
                  <span className="inline-flex items-center gap-0.5 shrink-0">
                    {Object.values(imageDetection.palette).map((hex, i) => (
                      <span
                        key={`${hex}-${i}`}
                        title={hex}
                        className="h-2.5 w-2.5 rounded-full border border-black/25"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {imageDetection.tailoredActions.map((act) => (
                    <span
                      key={act}
                      className="rounded-md bg-white/70 dark:bg-black/30 px-1.5 py-0.5 font-mono text-[9px] text-zinc-800 dark:text-zinc-200"
                    >
                      {act}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="flex gap-1.5">
          {mode === 'story' && (
            <WarmTooltip
              content={
                copiedPrompt
                  ? 'Copied Script Format Prompt! Paste into ChatGPT/Gemini/Claude'
                  : 'Copy Script Prompt for ChatGPT / Gemini / Claude (outputs Studio scene/SFX/style format)'
              }
              side="top"
            >
              <button
                type="button"
                onClick={async () => {
                  const promptStr = buildExternalStoryScriptPrompt({
                    visualStyle: 'edutainment_cutout',
                    styleSkillId: automation.styleSkillId || sceneState.styleSkillId || DEFAULT_STYLE_SKILL_ID,
                    duration: sceneState.duration >= 15 ? sceneState.duration : 45,
                    orientation: sceneState.orientation || '9:16',
                  });
                  try {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      await navigator.clipboard.writeText(promptStr);
                    }
                    setCopiedPrompt(true);
                    window.setTimeout(() => setCopiedPrompt(false), 1800);
                  } catch {
                    setCopiedPrompt(false);
                  }
                }}
                aria-label="Copy External AI Script Prompt"
                className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[10px] font-bold transition-colors shrink-0 ${
                  copiedPrompt
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                    : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#11131A] text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E]'
                }`}
              >
                {copiedPrompt ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>{copiedPrompt ? 'Copied' : 'AI Prompt'}</span>
              </button>
            </WarmTooltip>
          )}
          {mode === 'forge' && (
            <>
              <WarmTooltip
                content={
                  copiedPrompt
                    ? `Copied ${forgeRole} AI Prompt! Paste into ChatGPT/Gemini/Claude`
                    : `Copy ${forgeRole} Cutout + Lit 3D AI Prompt for external AI chat`
                }
                side="top"
              >
                <button
                  type="button"
                  onClick={async () => {
                    const rolePrompt = buildAssetChatPrompt({
                      role: forgeRole,
                      description: input.trim(),
                    });
                    try {
                      if (typeof navigator !== 'undefined' && navigator.clipboard) {
                        await navigator.clipboard.writeText(rolePrompt);
                      }
                      setCopiedPrompt(true);
                      window.setTimeout(() => setCopiedPrompt(false), 1800);
                    } catch {
                      setCopiedPrompt(false);
                    }
                  }}
                  aria-label="Copy Role AI Asset Prompt"
                  className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[10px] font-bold transition-colors shrink-0 ${
                    copiedPrompt
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                      : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#11131A] text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E]'
                  }`}
                >
                  {copiedPrompt ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedPrompt ? 'Copied' : 'AI Prompt'}</span>
                </button>
              </WarmTooltip>
              <input
                ref={forgeImageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleSelectForgeImage(e)}
                className="hidden"
              />
              <WarmTooltip content="Generate Cutout Vector Code from Image (Two-Pass Vision · Forge Only)" side="top">
                <button
                  type="button"
                  disabled={busy || storyGenerating || detectingImage}
                  onClick={() => forgeImageInputRef.current?.click()}
                  aria-label="Generate Cutout Vector Code from Image"
                  className={`inline-flex items-center justify-center rounded-xl border px-2 py-1.5 text-xs transition-colors disabled:opacity-45 ${
                    attachedImage
                      ? 'border-[#F5CE4E] bg-[#F5CE4E]/20 text-amber-700 dark:text-[#F5CE4E]'
                      : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#11131A] text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E] hover:text-[#F5CE4E]'
                  }`}
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                </button>
              </WarmTooltip>
            </>
          )}
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!busy && !storyGenerating && !detectingImage && (input.trim() || (mode === 'forge' && attachedImage))) {
                  void handleSubmit(e as unknown as React.FormEvent);
                }
              }
            }}
            placeholder={
              mode === 'forge' && attachedImage
                ? 'Optional guidance note (or hit Enter to synthesize Cutout code)...'
                : activeModeMeta.placeholder
            }
            className="flex-1 min-w-0 max-h-28 resize-y rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#11131A] px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-[#F5CE4E] focus:outline-none"
          />
          <WarmTooltip content={`Submit to ${activeModeMeta.label}`} shortcut="Enter" side="top">
            <button
              type="submit"
              disabled={
                busy ||
                storyGenerating ||
                detectingImage ||
                (!input.trim() && !(mode === 'forge' && attachedImage))
              }
              aria-label="Send prompt"
              className="inline-flex items-center justify-center rounded-xl bg-[#0A0B0E] dark:bg-[#F5CE4E] px-2.5 py-1.5 text-xs font-semibold text-white dark:text-[#0A0B0E] hover:opacity-90 disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </WarmTooltip>
        </form>
      </div>
    </div>
  );
}
