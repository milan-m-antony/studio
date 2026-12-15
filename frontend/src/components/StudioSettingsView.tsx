import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  Film,
  Music,
  RefreshCw,
  Sliders,
  Sparkles,
  Square,
  Subtitles,
  Trash2,
  Type,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import { api } from '../api';
import {
  clearCustomAssets,
  exportCustomAssetsJson,
  importCustomAssetsJson,
  type StudioAsset,
} from '../procedural/assets/assetRegistry.js';
import {
  clearAiRuntimeHistory,
  discoverOllamaModels,
  getAiRuntimeStatus,
  subscribeAiRuntimeStatus,
  type AiRuntimeStatus,
} from '../procedural/director/ollamaDirector.js';
import {
  deleteCustomAudioTrack,
  getCustomAudioBank,
  saveCustomAudioTrack,
  type CustomCc0AudioTrack,
} from '../procedural/engine/audioMixer.js';
import type { CaptionPosition, StudioSettings } from '../types';
import { HoldButton } from './HoldButton';
import { WarmTooltip } from './WarmTooltip';

interface Props {
  section?: 'video' | 'engine';
  onChangeSection?: (section: 'video' | 'engine') => void;
  settings: StudioSettings;
  onUpdateSettings: (next: StudioSettings) => void;
  onCatalogUpdated: (nextCatalog: StudioAsset[]) => void;
}

const DEFAULT_VOICE_OPTIONS = [
  { id: 'en-US-AndrewMultilingualNeural', label: 'Andrew (Warm Storyteller)' },
  { id: 'en-GB-RyanNeural', label: 'Ryan (British Thriller)' },
  { id: 'en-US-GuyNeural', label: 'Guy (Action / Urgent)' },
  { id: 'en-US-ChristopherNeural', label: 'Christopher (Deep Narrator)' },
  { id: 'en-US-AriaNeural', label: 'Aria (Bright / Expressive)' },
];

const SAMPLE_LINES: Record<string, string> = {
  auto: 'Night settles over the pine valley as the rider lifts his lantern.',
  'en-US-AndrewMultilingualNeural': 'I found tracks near the old bridge. Keep the lantern low and follow me.',
  'en-GB-RyanNeural': 'Mind the mist along the ridge, there is something moving in the trees.',
  'en-US-GuyNeural': 'Hold steady! Wait until the trail clears before we cross.',
  'en-US-ChristopherNeural': 'A long time ago, travelers knew never to wander past the border stones.',
  'en-US-AriaNeural': 'Look over there—a faint blue light is glowing beneath the roots!',
};

export const StudioSettingsView: React.FC<Props> = ({
  section = 'video',
  onChangeSection,
  settings,
  onUpdateSettings,
  onCatalogUpdated,
}) => {
  const [discovering, setDiscovering] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [testingVoice, setTestingVoice] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const [cc0AudioKind, setCc0AudioKind] = useState<'music' | 'sfx'>('music');
  const [cc0AudioBank, setCc0AudioBank] = useState<CustomCc0AudioTrack[]>(() => getCustomAudioBank());
  const [aiRuntime, setAiRuntime] = useState<AiRuntimeStatus>(() => getAiRuntimeStatus());
  const [aiNowMs, setAiNowMs] = useState(() => Date.now());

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

  const rawVoiceOptions =
    settings.voice_options && settings.voice_options.length > 0
      ? settings.voice_options.filter((v) => v.id !== 'auto')
      : DEFAULT_VOICE_OPTIONS;
  const voiceOptions = rawVoiceOptions.length > 0 ? rawVoiceOptions : DEFAULT_VOICE_OPTIONS;
  const ollamaModels = Array.isArray(settings.providers.ollama.discovered_models)
    ? settings.providers.ollama.discovered_models
    : [];

  const autoAiMode = settings.render_defaults.auto_ai_mode ?? true;
  const captionEnabled = settings.render_defaults.caption_enabled ?? true;
  const captionStyle = settings.render_defaults.caption_style ?? 'bold';
  const titleOverlayEnabled = settings.render_defaults.title_overlay_enabled ?? false;
  const musicEnabled = settings.render_defaults.music_enabled ?? true;
  const voiceoverEnabled = settings.render_defaults.voiceover_enabled ?? true;

  const patchRenderDefaults = (patch: Partial<StudioSettings['render_defaults']>) => {
    onUpdateSettings({
      ...settings,
      render_defaults: {
        ...settings.render_defaults,
        ...patch,
      },
    });
  };

  const stopSamplePlayback = () => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
      } catch {
        // already stopped
      }
      sourceNodeRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setTestingVoice(false);
  };

  const playSampleVoice = async () => {
    if (testingVoice) {
      stopSamplePlayback();
      return;
    }

    const selectedVoiceId = settings.render_defaults.tts_voice || 'auto';
    const voiceForSample =
      selectedVoiceId === 'auto'
        ? voiceOptions[0]?.id || 'en-US-AndrewMultilingualNeural'
        : selectedVoiceId;
    const sampleText =
      SAMPLE_LINES[selectedVoiceId] ||
      SAMPLE_LINES[voiceForSample] ||
      SAMPLE_LINES.auto;

    setTestingVoice(true);
    setStatusMessage(null);

    try {
      const { arrayBuffer } = await api.synthesizeTts(sampleText, voiceForSample);
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume();
      }
      const decoded = await audioCtxRef.current.decodeAudioData(arrayBuffer.slice(0));
      const source = audioCtxRef.current.createBufferSource();
      source.buffer = decoded;
      source.connect(audioCtxRef.current.destination);
      sourceNodeRef.current = source;
      source.onended = () => {
        if (sourceNodeRef.current === source) {
          sourceNodeRef.current = null;
        }
        setTestingVoice(false);
      };
      source.start(0);
      setStatusMessage(`Playing Kokoro-82M sample (${voiceForSample}).`);
      return;
    } catch {
      // Offline / local preview fallback using browser speechSynthesis
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(sampleText);
        const voices = window.speechSynthesis.getVoices();
        const isFemale = voiceForSample.toLowerCase().includes('aria');
        const isUk = voiceForSample.includes('en-GB');
        const matched =
          voices.find((v) => isUk && v.lang.startsWith('en-GB')) ||
          voices.find((v) =>
            isFemale
              ? /aria|jenny|zira|samantha|female/i.test(v.name)
              : /david|mark|andrew|ryan|guy|daniel|male/i.test(v.name)
          ) ||
          voices.find((v) => v.lang.startsWith('en'));
        if (matched) utter.voice = matched;
        utter.pitch = isFemale ? 1.12 : voiceForSample.includes('Christopher') ? 0.88 : 1.0;
        utter.rate = voiceForSample.includes('Christopher') ? 0.94 : 1.0;
        utter.onend = () => setTestingVoice(false);
        utter.onerror = () => setTestingVoice(false);
        window.speechSynthesis.speak(utter);
        setStatusMessage(`Previewing browser voice fallback for ${voiceForSample}.`);
        return;
      } catch {
        // ignore speechSynthesis failure
      }
    }

    setTestingVoice(false);
    setStatusMessage('Voice preview unavailable in this browser environment.');
  };

  const [testingCloud, setTestingCloud] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const handleTestCloudAi = async () => {
    const cloud = settings.providers.cloud_ai;
    const apiKey = cloud?.api_key?.trim() || '';
    if (!apiKey) {
      const msg = 'Paste a Gemini, Groq, or OpenRouter API key first.';
      setCloudStatus({ ok: false, text: msg });
      setStatusMessage(msg);
      return;
    }
    const prov = cloud?.provider || 'gemini';
    const model =
      cloud?.model?.trim() ||
      (prov === 'gemini'
        ? 'gemini-2.5-flash'
        : prov === 'groq'
        ? 'llama-3.3-70b-versatile'
        : prov === 'openrouter'
        ? 'qwen/qwen-2.5-coder-32b-instruct:free'
        : 'gpt-4o-mini');
    setTestingCloud(true);
    setCloudStatus(null);
    setStatusMessage(null);
    onUpdateSettings({
      ...settings,
      providers: {
        ...settings.providers,
        cloud_ai: {
          ...cloud,
          provider: prov,
          model,
          api_key: apiKey,
          enabled: true,
        },
      },
    });
    try {
      if (prov === 'gemini') {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: 'Reply with {"ok":true}' }] }],
              generationConfig: { maxOutputTokens: 32, responseMimeType: 'application/json' },
            }),
          }
        );
        if (!res.ok) {
          const errTxt = await res.text().catch(() => '');
          throw new Error(`HTTP ${res.status}${errTxt ? `: ${errTxt.slice(0, 120)}` : ''}`);
        }
      } else {
        const defaultBase =
          prov === 'groq'
            ? 'https://api.groq.com/openai/v1'
            : prov === 'openrouter'
            ? 'https://openrouter.ai/api/v1'
            : 'https://api.openai.com/v1';
        const base = (cloud?.base_url || defaultBase).replace(/\/+$/, '');
        const res = await fetch(`${base}/models`, {
          headers: { Authorization: `Bearer ${apiKey}` },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      }
      const okMsg = `Saved & Connected: ${prov} (${model}). Ready on Stage!`;
      setCloudStatus({ ok: true, text: okMsg });
      setStatusMessage(okMsg);
    } catch (err) {
      const errMsg = `Saved locally, but test failed: ${err instanceof Error ? err.message : 'Network error'}`;
      setCloudStatus({ ok: false, text: errMsg });
      setStatusMessage(errMsg);
    } finally {
      setTestingCloud(false);
    }
  };

  const handleDiscoverOllama = async () => {
    setDiscovering(true);
    setStatusMessage(null);
    const result = await discoverOllamaModels(settings.providers.ollama.base_url, 28000);
    setDiscovering(false);

    if (result.online) {
      const nextModels = result.models;
      onUpdateSettings({
        ...settings,
        providers: {
          ...settings.providers,
          ollama: {
            ...settings.providers.ollama,
            discovered_models: nextModels,
            daemon_running: true,
          },
        },
      });
      setStatusMessage(
        nextModels.length > 0
          ? `Connected to Ollama (${nextModels.length} model(s): ${nextModels.join(', ')}).`
          : 'Connected to Ollama, but no models are installed yet. Run "ollama pull llama3.2:3b".'
      );
    } else {
      setStatusMessage(
        `Ollama offline at ${settings.providers.ollama.base_url} (${result.error || 'connection refused'}). Make sure Ollama is running and retry.`
      );
    }
  };

  const handleExportAssets = () => {
    const json = exportCustomAssetsJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studio_custom_assets_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage('Exported custom asset library JSON.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const catalog = importCustomAssetsJson(text);
      onCatalogUpdated(catalog);
      setStatusMessage(`Imported custom assets (${catalog.length} total assets).`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to import asset JSON');
    }
    e.target.value = '';
  };

  const handleClearCustom = () => {
    const catalog = clearCustomAssets();
    onCatalogUpdated(catalog);
    setStatusMessage('Cleared custom sandbox assets from localStorage.');
  };

  return (
    <div className="h-full overflow-y-auto pr-1 pb-24">
      <div className="mx-auto max-w-5xl space-y-4">
      {/* Section Header Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-[#161923]/90 px-5 py-3.5 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
            {section === 'video' ? 'Top Settings — Video, Captions & Voice' : 'Bottom Settings — Engine & Storage'}
          </h2>
          <p className="text-[11px] text-zinc-500">
            {section === 'video'
              ? 'Default orientation, FPS, captions, sound narration, sample voices, and Automatic AI control.'
              : 'Local Ollama AI server discovery and custom asset library backup/storage.'}
          </p>
        </div>

        <div className="inline-flex rounded-full border border-zinc-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] p-1">
          <button
            type="button"
            onClick={() => onChangeSection?.('video')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
              section === 'video'
                ? 'bg-[#F5CE4E] text-[#11131A] shadow-sm'
                : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            <span>Video &amp; Voice</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeSection?.('engine')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
              section === 'engine'
                ? 'bg-[#F5CE4E] text-[#11131A] shadow-sm'
                : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            <span>Engine &amp; Storage</span>
          </button>
        </div>
      </div>

      {section === 'video' ? (
        <div className="grid gap-5 md:grid-cols-2">
          {/* Card 1: Video Defaults, Captions & Automatic AI */}
          <div className="rounded-3xl border border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-[#161923]/90 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-amber-500" />
                <h3 className="text-sm font-bold">Video &amp; Caption Defaults</h3>
              </div>
              <WarmTooltip
                content="Changes sync immediately with the live Stage and export pipeline."
                side="top"
              >
                <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-[#F5CE4E]">
                  Live Sync
                </span>
              </WarmTooltip>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  Default Orientation
                </label>
                <select
                  value={settings.render_defaults.orientation}
                  onChange={(e) =>
                    patchRenderDefaults({
                      orientation: e.target.value as '9:16' | '16:9',
                    })
                  }
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] px-3 py-2 text-xs font-semibold"
                >
                  <option value="9:16">9:16 Portrait (Shorts)</option>
                  <option value="16:9">16:9 Landscape</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  Default Export FPS
                </label>
                <select
                  value={settings.render_defaults.fps}
                  onChange={(e) =>
                    patchRenderDefaults({
                      fps: Number(e.target.value) as 24 | 30 | 60,
                    })
                  }
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] px-3 py-2 text-xs font-semibold"
                >
                  <option value={24}>24 FPS (Cinema)</option>
                  <option value={30}>30 FPS (Standard)</option>
                  <option value={60}>60 FPS (Cutout Default)</option>
                </select>
              </div>
            </div>

            {/* Captions & Caption Position Dropdown */}
            <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => patchRenderDefaults({ caption_enabled: !captionEnabled })}
                  className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                    captionEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-500'
                  }`}
                >
                  <Subtitles className="h-4 w-4" />
                  <span>Captions {captionEnabled ? 'ON' : 'OFF'}</span>
                </button>

                <span className="text-[10px] font-semibold text-zinc-500">
                  Shown on Stage &amp; .MP4
                </span>
              </div>

              <div>
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
                  Caption Position
                </label>
                <select
                  value={captionStyle}
                  disabled={!captionEnabled}
                  onChange={(e) =>
                    patchRenderDefaults({
                      caption_style: e.target.value as CaptionPosition,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#161923] px-3 py-2 text-xs font-semibold disabled:opacity-45"
                >
                  <option value="bottom">Bottom Pill (Subtitles)</option>
                  <option value="bold">Shorts Bold (Upper-Bottom)</option>
                  <option value="center">Center Overlay</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-white/10">
                <WarmTooltip content="Show opening story title card on frames 0s–3s" side="top">
                  <button
                    type="button"
                    onClick={() =>
                      patchRenderDefaults({ title_overlay_enabled: !titleOverlayEnabled })
                    }
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      titleOverlayEnabled ? 'text-sky-600 dark:text-sky-400' : 'text-zinc-500'
                    }`}
                  >
                    <Type className="h-3.5 w-3.5" />
                    <span>Title Text {titleOverlayEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                </WarmTooltip>

                <WarmTooltip
                  content="Include procedural royalty-free ambient music & SFX in .MP4"
                  side="top"
                >
                  <button
                    type="button"
                    onClick={() => patchRenderDefaults({ music_enabled: !musicEnabled })}
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      musicEnabled ? 'text-amber-600 dark:text-[#F5CE4E]' : 'text-zinc-500'
                    }`}
                  >
                    <Music className="h-3.5 w-3.5" />
                    <span>Music &amp; SFX {musicEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                </WarmTooltip>
              </div>
            </div>

            {/* Automatic AI Mode */}
            <div className="rounded-2xl border border-amber-400/35 bg-amber-50/60 dark:bg-amber-500/10 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Wand2 className="h-4 w-4 text-amber-500" />
                  <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    Automatic AI Mode
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => patchRenderDefaults({ auto_ai_mode: !autoAiMode })}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                    autoAiMode
                      ? 'bg-[#F5CE4E] text-[#11131A]'
                      : 'border border-zinc-300 dark:border-white/15 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  {autoAiMode ? 'Automatic ON' : 'Manual Pinned'}
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-300">
                {autoAiMode
                  ? 'Story Studio AI automatically selects mood, orientation, narrator voice, music, and captions per prompt.'
                  : 'Story Studio AI strictly follows your pinned Orientation, Voiceover, Captions, and Music defaults above.'}
              </p>
            </div>
          </div>

          {/* Card 2: Sound Narration & Sample Voices */}
          <div className="rounded-3xl border border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-[#161923]/90 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Volume2 className="h-4 w-4 text-amber-500" />
                <h3 className="text-sm font-bold">Sound Narration &amp; Sample Voices</h3>
              </div>
              <button
                type="button"
                onClick={() => patchRenderDefaults({ voiceover_enabled: !voiceoverEnabled })}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  voiceoverEnabled
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-zinc-500/15 text-zinc-500'
                }`}
              >
                {voiceoverEnabled ? 'Narration ON' : 'Narration OFF'}
              </button>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Narrator Voice
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <select
                  value={settings.render_defaults.tts_voice}
                  onChange={(e) => {
                    stopSamplePlayback();
                    patchRenderDefaults({ tts_voice: e.target.value });
                  }}
                  className="flex-1 rounded-xl border border-zinc-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] px-3 py-2 text-xs font-semibold"
                >
                  <option value="auto">Auto (Best Story Match)</option>
                  {voiceOptions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>

                <WarmTooltip content="Listen to a sample line of the selected narrator voice" side="top">
                  <button
                    type="button"
                    onClick={playSampleVoice}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                      testingVoice
                        ? 'bg-rose-500 text-white'
                        : 'bg-[#F5CE4E] text-[#11131A] hover:brightness-95'
                    }`}
                  >
                    {testingVoice ? (
                      <>
                        <Square className="h-3.5 w-3.5 fill-current" />
                        <span>Stop</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>Sample</span>
                      </>
                    )}
                  </button>
                </WarmTooltip>
              </div>

              <div className="mt-3 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                  <span>Kokoro Narration Speed</span>
                  <span className="font-mono text-[#F5CE4E]">
                    {(settings.render_defaults.tts_speed ?? 1.15).toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.85}
                  max={1.45}
                  step={0.05}
                  value={settings.render_defaults.tts_speed ?? 1.15}
                  onChange={(e) =>
                    patchRenderDefaults({ tts_speed: parseFloat(e.target.value) })
                  }
                  aria-label="Kokoro narration speed"
                  className="w-full accent-[#F5CE4E]"
                />
              </div>
            </div>

            {/* Voice Cast Directory */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Available Voices (Click to select)
              </div>
              <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
                {voiceOptions.map((voice) => {
                  const isSelected = settings.render_defaults.tts_voice === voice.id;
                  return (
                    <button
                      key={voice.id}
                      type="button"
                      onClick={() => {
                        stopSamplePlayback();
                        patchRenderDefaults({ tts_voice: voice.id });
                      }}
                      className={`w-full flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors ${
                        isSelected
                          ? 'border-[#F5CE4E] bg-[#F5CE4E]/15 text-zinc-900 dark:text-white'
                          : 'border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] text-zinc-700 dark:text-zinc-300 hover:border-amber-400/50'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold">{voice.label}</div>
                        <div className="text-[10px] font-mono text-zinc-500">{voice.id}</div>
                      </div>
                      <span className="text-[10px] font-bold text-amber-600 dark:text-[#F5CE4E]">
                        {isSelected ? 'Selected' : 'Select'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Bottom Settings: Engine & Storage (NO Default Orientation or Default Export FPS here) */
        <div className="grid gap-4 md:grid-cols-2">
          {/* Live AI Engine Monitor & Run History */}
          <div className="md:col-span-2 rounded-3xl border border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-[#161923]/90 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-emerald-500" />
                <h3 className="text-sm font-bold">Live AI Engine Monitor (Gemini &amp; Ollama)</h3>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={settings.providers.routing_mode || 'auto_hybrid'}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      providers: {
                        ...settings.providers,
                        routing_mode: e.target.value as 'auto_hybrid' | 'gemini_priority' | 'ollama_priority',
                      },
                    })
                  }
                  aria-label="Hybrid AI Routing Mode"
                  className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0D1018] px-2.5 py-1 text-[11px] font-semibold"
                >
                  <option value="auto_hybrid">Auto Hybrid (Ollama Text + Gemini Cutout)</option>
                  <option value="gemini_priority">Gemini Priority (Failover → Ollama)</option>
                  <option value="ollama_priority">Ollama Priority (Failover → Gemini)</option>
                </select>
                <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                  Total: {((aiRuntime.totalDurationMs + (aiRuntime.activeCount > 0 && aiRuntime.startedAt > 0 ? Math.max(0, aiNowMs - aiRuntime.startedAt) : 0)) / 1000).toFixed(1)}s · {aiRuntime.requestCount} calls
                </span>
                {aiRuntime.history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearAiRuntimeHistory()}
                    className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/10 px-2.5 py-1 text-[10.5px] font-semibold text-zinc-500 hover:border-red-400 hover:text-red-400"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear History
                  </button>
                )}
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {[
                {
                  key: 'cloud',
                  label:
                    settings.providers.cloud_ai?.provider === 'openai_compat'
                      ? 'OpenAI'
                      : settings.providers.cloud_ai?.provider === 'openrouter'
                      ? 'OpenRouter'
                      : settings.providers.cloud_ai?.provider === 'groq'
                      ? 'Groq'
                      : 'Gemini',
                  enabled: Boolean(settings.providers.cloud_ai?.enabled && settings.providers.cloud_ai?.api_key?.trim()),
                  model:
                    aiRuntime.byProvider.cloud.model ||
                    settings.providers.cloud_ai?.model ||
                    'gemini-2.5-flash',
                  slot: aiRuntime.byProvider.cloud,
                },
                {
                  key: 'ollama',
                  label: 'Ollama',
                  enabled: Boolean(settings.providers.ollama?.enabled),
                  model:
                    aiRuntime.byProvider.ollama.model ||
                    ollamaModels[0] ||
                    'local',
                  slot: aiRuntime.byProvider.ollama,
                },
              ].map((card) => {
                const isRunning = card.slot.activeCount > 0;
                const runMs = isRunning && card.slot.startedAt > 0 ? Math.max(0, aiNowMs - card.slot.startedAt) : 0;
                const totalMs = card.slot.totalDurationMs + runMs;
                const hasErr = Boolean(card.slot.lastError && !isRunning);
                return (
                  <div
                    key={card.key}
                    className={`rounded-2xl border p-3.5 space-y-2 ${
                      isRunning
                        ? 'border-emerald-400/50 bg-emerald-500/10'
                        : 'border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D1018]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            isRunning
                              ? 'bg-emerald-400 animate-ping'
                              : hasErr
                              ? 'bg-amber-400'
                              : card.enabled
                              ? 'bg-emerald-500'
                              : 'bg-zinc-400'
                          }`}
                        />
                        <Cpu className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                        <span className="text-xs font-bold">{card.label}</span>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isRunning
                            ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                            : hasErr
                            ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                            : card.enabled
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : 'bg-zinc-200/70 dark:bg-white/10 text-zinc-500'
                        }`}
                      >
                        {isRunning ? `Running · ${(runMs / 1000).toFixed(1)}s` : hasErr ? 'Warning' : card.enabled ? 'Online' : 'Standby'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <div className="text-[10px] text-zinc-500">Model</div>
                        <div className="font-mono text-[10.5px] font-semibold truncate">{card.model}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-zinc-500">Current / Last Task</div>
                        <div className="truncate font-medium">{card.slot.taskLabel || 'Idle'}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-zinc-500">Running / Total</div>
                        <div className="font-mono font-bold text-amber-600 dark:text-[#F5CE4E]">
                          {(runMs / 1000).toFixed(1)}s / {(totalMs / 1000).toFixed(1)}s
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-zinc-500">Previous Run / Calls</div>
                        <div className="font-mono font-semibold">
                          {(card.slot.lastDurationMs / 1000).toFixed(1)}s · {card.slot.requestCount}
                        </div>
                      </div>
                    </div>

                    {card.slot.lastError && (
                      <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 text-[10.5px] text-amber-700 dark:text-amber-300 break-words">
                        {card.slot.lastError}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {aiRuntime.history.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Recent AI Runs
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                  {aiRuntime.history.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200/70 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D1018] px-3 py-1.5 text-[11px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`h-2 w-2 rounded-full shrink-0 ${item.ok ? 'bg-emerald-500' : 'bg-amber-400'}`} />
                        <span className="font-bold">{item.providerLabel}</span>
                        <span className="font-mono text-[10px] text-zinc-500 truncate max-w-[140px]">{item.model}</span>
                        <span className="text-zinc-500 truncate">{item.taskLabel}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-mono text-[10.5px]">
                        <span className="font-bold text-amber-600 dark:text-[#F5CE4E]">
                          {(item.durationMs / 1000).toFixed(1)}s
                        </span>
                        <span className="text-zinc-400">
                          {new Date(item.finishedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Card 1: Cloud AI Director (Free Tier: Google Gemini / Groq / OpenRouter) */}
          <div className="rounded-3xl border border-emerald-500/25 bg-white/85 dark:bg-[#161923]/90 p-5 shadow-sm space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-500" />
                <h3 className="text-sm font-bold">Cloud AI Director (Gemini / Groq)</h3>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  settings.providers.cloud_ai?.api_key?.trim()
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                    : 'bg-zinc-200/70 dark:bg-white/10 text-zinc-500'
                }`}
              >
                {settings.providers.cloud_ai?.api_key?.trim()
                  ? `Active (${settings.providers.cloud_ai.provider || 'gemini'})`
                  : 'Recommended · Free Tier'}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Paste a free <span className="font-mono">aistudio.google.com</span> Gemini key (or Groq / OpenRouter) for fast, detailed Canvas2D assets &amp; stories. Falls back to Ollama if blank.
            </p>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
                  Provider
                </label>
                <select
                  value={settings.providers.cloud_ai?.provider || 'gemini'}
                  onChange={(e) => {
                    const prov = e.target.value as 'gemini' | 'groq' | 'openrouter' | 'openai_compat';
                    const defaultModel =
                      prov === 'gemini'
                        ? 'gemini-2.5-flash'
                        : prov === 'groq'
                        ? 'llama-3.3-70b-versatile'
                        : prov === 'openrouter'
                        ? 'qwen/qwen-2.5-coder-32b-instruct:free'
                        : 'gpt-4o-mini';
                    const defaultBase =
                      prov === 'groq'
                        ? 'https://api.groq.com/openai/v1'
                        : prov === 'openrouter'
                        ? 'https://openrouter.ai/api/v1'
                        : '';
                    onUpdateSettings({
                      ...settings,
                      providers: {
                        ...settings.providers,
                        cloud_ai: {
                          ...settings.providers.cloud_ai,
                          provider: prov,
                          model: defaultModel,
                          base_url: defaultBase,
                        },
                      },
                    });
                  }}
                  className="mt-1 w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] px-3 py-2 text-xs font-semibold"
                >
                  <option value="gemini">Google Gemini (Free · Best)</option>
                  <option value="groq">Groq (Free · Fastest)</option>
                  <option value="openrouter">OpenRouter (:free)</option>
                  <option value="openai_compat">Custom OpenAI-Compatible</option>
                </select>
              </div>

              <div>
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
                  Model ID
                </label>
                <input
                  type="text"
                  value={settings.providers.cloud_ai?.model || 'gemini-2.5-flash'}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      providers: {
                        ...settings.providers,
                        cloud_ai: {
                          provider: settings.providers.cloud_ai?.provider || 'gemini',
                          ...settings.providers.cloud_ai,
                          model: e.target.value,
                        },
                      },
                    })
                  }
                  placeholder="gemini-2.5-flash"
                  className="mt-1 w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
                API Key (stored locally in browser)
              </label>
              <input
                type="password"
                value={settings.providers.cloud_ai?.api_key || ''}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    providers: {
                      ...settings.providers,
                      cloud_ai: {
                        provider: settings.providers.cloud_ai?.provider || 'gemini',
                        ...settings.providers.cloud_ai,
                        api_key: e.target.value,
                        enabled: Boolean(e.target.value.trim()),
                      },
                    },
                  })
                }
                placeholder={(settings.providers.cloud_ai?.provider || 'gemini') === 'gemini' ? 'AIza... or AQ....' : 'gsk_... or sk-...'}
                className="mt-1 w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] px-3 py-2 text-xs font-mono"
              />
            </div>

            {settings.providers.cloud_ai?.provider === 'openai_compat' && (
              <div>
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
                  Custom Base URL
                </label>
                <input
                  type="text"
                  value={settings.providers.cloud_ai?.base_url || ''}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      providers: {
                        ...settings.providers,
                        cloud_ai: {
                          provider: 'openai_compat',
                          ...settings.providers.cloud_ai,
                          base_url: e.target.value,
                        },
                      },
                    })
                  }
                  placeholder="https://api.example.com/v1"
                  className="mt-1 w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] px-3 py-2 text-xs font-mono"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleTestCloudAi()}
              disabled={testingCloud}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-60"
            >
              <CheckCircle2 className={`h-3.5 w-3.5 ${testingCloud ? 'animate-pulse' : ''}`} />
              <span>{testingCloud ? 'Testing Connection...' : 'Save & Test Cloud Key'}</span>
            </button>

            {cloudStatus && (
              <div
                className={`rounded-xl border px-3 py-2 text-[11px] font-medium ${
                  cloudStatus.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                }`}
              >
                {cloudStatus.text}
              </div>
            )}
          </div>

          {/* Card 2: Local Ollama Director */}
          <div className="rounded-3xl border border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-[#161923]/90 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-500" />
              <h3 className="text-sm font-bold">Local Ollama Director</h3>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Ollama Base URL
              </label>
              <input
                type="text"
                value={settings.providers.ollama.base_url}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    providers: {
                      ...settings.providers,
                      ollama: { ...settings.providers.ollama, base_url: e.target.value },
                    },
                  })
                }
                className="mt-1.5 w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] px-3 py-2 text-xs font-mono"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Discovered Ollama Models
              </label>
              <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D0F16] p-2.5">
                {ollamaModels.length === 0 ? (
                  <span className="text-[11px] text-zinc-500">
                    No models detected yet — click &quot;Test &amp; Discover Ollama Models&quot;.
                  </span>
                ) : (
                  ollamaModels.map((m) => (
                    <span
                      key={m}
                      className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#161923] px-2 py-1 text-[11px] font-mono text-zinc-700 dark:text-zinc-300"
                    >
                      {m}
                    </span>
                  ))
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleDiscoverOllama}
              disabled={discovering}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#F5CE4E] px-4 py-2.5 text-xs font-bold text-[#11131A] hover:brightness-95"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${discovering ? 'animate-spin' : ''}`} />
              <span>{discovering ? 'Checking Ollama...' : 'Test & Discover Ollama Models'}</span>
            </button>
          </div>

          {/* Card 2b: CC0 Music & SFX Auto-Library */}
          <div className="md:col-span-2 rounded-3xl border border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-[#161923]/90 p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Music className="h-4 w-4 text-emerald-500" />
                <h3 className="text-sm font-bold">CC0 Music &amp; SFX Auto-Library</h3>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={cc0AudioKind}
                  onChange={(e) => setCc0AudioKind(e.target.value === 'sfx' ? 'sfx' : 'music')}
                  aria-label="Audio track type"
                  className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0D1018] px-2.5 py-1 text-xs"
                >
                  <option value="music">Background Music</option>
                  <option value="sfx">Sound Effect (SFX)</option>
                </select>
                <button
                  type="button"
                  onClick={() => audioFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] px-3 py-1 text-xs font-bold text-white dark:text-[#0A0B0E]"
                >
                  <Upload className="h-3 w-3" />
                  Add CC0 Audio (.mp3/.wav)
                </button>
                <input
                  ref={audioFileInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.ogg"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      try {
                        saveCustomAudioTrack({
                          name: file.name,
                          kind: cc0AudioKind,
                          dataUrl: String(reader.result || ''),
                        });
                        setCc0AudioBank(getCustomAudioBank());
                        setStatusMessage(`Added CC0 ${cc0AudioKind} "${file.name}" — Studio will auto-match it to scenes!`);
                      } catch (err) {
                        setStatusMessage(err instanceof Error ? err.message : 'Failed to add audio file.');
                      }
                    };
                    reader.readAsDataURL(file);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>
            <p className="text-xs text-zinc-500 leading-relaxed">
              Studio automatically selects the best matching CC0 music &amp; foley from your uploaded clips (or built-in procedural CC0 profiles) based on your animation&apos;s mood, rain/fire/sword assets, and camera action.
            </p>
            {cc0AudioBank.length > 0 && (
              <div className="grid gap-1.5 sm:grid-cols-2">
                {cc0AudioBank.map((trk) => (
                  <div
                    key={trk.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/70 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#0D1018] px-3 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{trk.name}</div>
                      <div className="text-[10px] font-mono text-zinc-500 truncate">
                        {trk.kind.toUpperCase()} · {trk.tags.join(', ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCc0AudioBank(deleteCustomAudioTrack(trk.id))}
                      aria-label={`Remove ${trk.name}`}
                      className="text-zinc-400 hover:text-red-400 p-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Card 3: Custom Asset Library Storage */}
          <div className="md:col-span-2 rounded-3xl border border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-[#161923]/90 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-amber-500" />
              <h3 className="text-sm font-bold">Custom Asset Library Storage</h3>
            </div>
            <p className="text-xs text-zinc-500 leading-relaxed">
              Assets saved from the Sandbox are persisted in browser localStorage and immediately
              compiled into both live previews and MP4 exports.
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExportAssets}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-zinc-200 dark:border-white/10 px-3 py-2.5 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-white/5"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export JSON</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-zinc-200 dark:border-white/10 px-3 py-2.5 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-white/5"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import JSON</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportFile}
                className="hidden"
              />
            </div>

            <WarmTooltip content="Press and hold for 0.8s to erase all custom sandbox assets" side="top">
              <HoldButton
                onConfirm={handleClearCustom}
                holdMs={850}
                label="Hold to Clear Custom Assets"
                className="w-full justify-center"
              />
            </WarmTooltip>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}
      </div>
    </div>
  );
};
