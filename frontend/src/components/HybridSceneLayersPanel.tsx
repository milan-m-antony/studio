import React, { useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Flame, ImagePlus, Layers, Sparkles, Sun, Trash2 } from 'lucide-react';
import type {
  HybridFxState,
  HybridImageLayer,
  HybridLayerMotion,
  HybridLayerZOrder,
  ProceduralSceneState,
} from '../procedural/state/sceneState';
import { DEFAULT_HYBRID_FX } from '../procedural/state/sceneState';

interface HybridSceneLayersPanelProps {
  sceneState: ProceduralSceneState;
  disabled?: boolean;
  onPatchScene: (patch: Partial<ProceduralSceneState>, recordHistory?: boolean) => void;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export const HybridSceneLayersPanel: React.FC<HybridSceneLayersPanelProps> = ({
  sceneState,
  disabled = false,
  onPatchScene,
}) => {
  const layers: HybridImageLayer[] = Array.isArray(sceneState.imageLayers) ? sceneState.imageLayers : [];
  const fx: HybridFxState = {
    ...DEFAULT_HYBRID_FX,
    ...(sceneState.hybridFx || {}),
    campfire: {
      ...DEFAULT_HYBRID_FX.campfire,
      ...(sceneState.hybridFx?.campfire || {}),
    },
  };

  const hasActiveHybrid =
    layers.length > 0 ||
    fx.campfire.enabled ||
    fx.sunbeams ||
    fx.mist ||
    fx.dustMotes ||
    fx.rainStreaks;

  const [open, setOpen] = useState(hasActiveHybrid);
  const [depthUploadTargetId, setDepthUploadTargetId] = useState<string | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const depthInputRef = useRef<HTMLInputElement | null>(null);

  const patchFx = (partial: Partial<HybridFxState>) => {
    onPatchScene(
      {
        hybridFx: {
          ...fx,
          ...partial,
          campfire: partial.campfire ? { ...fx.campfire, ...partial.campfire } : fx.campfire,
        },
      },
      true
    );
  };

  const updateLayer = (id: string, patch: Partial<HybridImageLayer>, recordHistory = false) => {
    onPatchScene(
      {
        imageLayers: layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      },
      recordHistory
    );
  };

  const removeLayer = (id: string) => {
    onPatchScene(
      {
        imageLayers: layers.filter((l) => l.id !== id),
      },
      true
    );
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 48) || `Layer ${layers.length + 1}`;
    const isBgDefault = layers.length === 0;
    const newLayer: HybridImageLayer = {
      id: `img_${Date.now().toString(36)}`,
      name: cleanName,
      imageUrl: dataUrl,
      zOrder: isBgDefault ? 'background' : 'midground',
      parallaxDepth: isBgDefault ? 0.35 : 0.9,
      scale: 1.0,
      offsetX: 0,
      offsetY: 0,
      opacity: 1.0,
      motion: 'none',
      depthDisplacement: 18,
    };
    onPatchScene({ imageLayers: [...layers, newLayer] }, true);
    setOpen(true);
  };

  const handleUploadDepthMap = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !depthUploadTargetId) return;
    const dataUrl = await readFileAsDataUrl(file);
    updateLayer(depthUploadTargetId, { depthMapUrl: dataUrl, depthDisplacement: 20 }, true);
    setDepthUploadTargetId(null);
  };

  const applyCampfireNightPreset = () => {
    onPatchScene(
      {
        hybridFx: {
          campfire: {
            enabled: true,
            xPct: 0.52,
            yPct: 0.74,
            scale: 1.0,
            intensity: 1.15,
          },
          sunbeams: false,
          mist: true,
          dustMotes: true,
          rainStreaks: false,
        },
        vignetteStrength: 0.52,
        bloomEnabled: true,
        bloomIntensity: 0.85,
      },
      true
    );
    setOpen(true);
  };

  const applyGoldenHourMeadowPreset = () => {
    onPatchScene(
      {
        hybridFx: {
          campfire: {
            ...fx.campfire,
            enabled: false,
          },
          sunbeams: true,
          mist: false,
          dustMotes: true,
          rainStreaks: false,
        },
        vignetteStrength: 0.28,
        bloomEnabled: true,
        bloomIntensity: 0.75,
      },
      true
    );
    setOpen(true);
  };

  return (
    <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-2.5 py-2 text-[10.5px] font-bold text-zinc-700 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/5"
      >
        <span className="inline-flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-amber-500 dark:text-[#F5CE4E]" />
          <span>2.5D Image Layers &amp; FX</span>
          {(layers.length > 0 || fx.campfire.enabled || fx.sunbeams || fx.mist || fx.rainStreaks) && (
            <span className="rounded-full bg-[#F5CE4E]/20 px-1.5 py-0.2 font-mono text-[9px] text-amber-700 dark:text-[#F5CE4E]">
              {layers.length} img
            </span>
          )}
        </span>
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </button>

      {open && (
        <div className="px-2.5 pb-2.5 pt-1.5 space-y-2 border-t border-zinc-200/60 dark:border-white/5 text-[10px]">
          <input
            ref={imgInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handleUploadImage(e)}
            className="hidden"
          />
          <input
            ref={depthInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handleUploadDepthMap(e)}
            className="hidden"
          />

          {/* Quick Scene Presets */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={disabled}
              onClick={applyCampfireNightPreset}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[9.5px] font-bold text-amber-700 dark:text-[#F5CE4E] hover:bg-amber-500/25 disabled:opacity-50"
            >
              <Flame className="h-3 w-3 shrink-0" />
              <span className="truncate">+ Campfire Night Scene</span>
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={applyGoldenHourMeadowPreset}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-yellow-400/40 bg-yellow-400/15 px-2 py-1 text-[9.5px] font-bold text-yellow-700 dark:text-yellow-300 hover:bg-yellow-400/25 disabled:opacity-50"
            >
              <Sun className="h-3 w-3 shrink-0" />
              <span className="truncate">+ Golden Hour Meadow</span>
            </button>
          </div>

          {/* Add PNG/JPG Image Layer */}
          <button
            type="button"
            disabled={disabled}
            onClick={() => imgInputRef.current?.click()}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-zinc-300 dark:border-white/20 bg-white/60 dark:bg-black/20 py-1.5 text-[10px] font-bold text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E] disabled:opacity-50"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>Upload PNG / JPG 2.5D Layer</span>
          </button>

          {/* Environmental FX Checkboxes & Campfire Sliders */}
          <div className="space-y-1.5 rounded-xl border border-zinc-200/70 dark:border-white/10 bg-white/60 dark:bg-black/20 p-2">
            <div className="flex items-center gap-1 font-bold text-zinc-600 dark:text-zinc-300">
              <Sparkles className="h-3 w-3 text-[#F5CE4E]" />
              <span>Environmental FX</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {[
                {
                  key: 'campfire',
                  label: 'Campfire',
                  active: fx.campfire.enabled,
                  toggle: () => patchFx({ campfire: { ...fx.campfire, enabled: !fx.campfire.enabled } }),
                },
                {
                  key: 'sunbeams',
                  label: 'Sunbeams',
                  active: fx.sunbeams,
                  toggle: () => patchFx({ sunbeams: !fx.sunbeams }),
                },
                {
                  key: 'mist',
                  label: 'Mist',
                  active: fx.mist,
                  toggle: () => patchFx({ mist: !fx.mist }),
                },
                {
                  key: 'dustMotes',
                  label: 'Dust',
                  active: fx.dustMotes,
                  toggle: () => patchFx({ dustMotes: !fx.dustMotes }),
                },
                {
                  key: 'rainStreaks',
                  label: 'Rain',
                  active: fx.rainStreaks,
                  toggle: () => patchFx({ rainStreaks: !fx.rainStreaks }),
                },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  disabled={disabled}
                  onClick={item.toggle}
                  className={`rounded-full border px-2 py-0.5 text-[9.5px] font-semibold transition-colors ${
                    item.active
                      ? 'border-[#0A0B0E] bg-[#0A0B0E] text-white dark:border-[#F5CE4E] dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {fx.campfire.enabled && (
              <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-zinc-200/50 dark:border-white/10">
                <label className="space-y-0.5">
                  <span className="flex justify-between text-[9px] text-zinc-500">
                    <span>Fire X</span>
                    <span className="font-mono">{Math.round(fx.campfire.xPct * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0.1}
                    max={0.9}
                    step={0.02}
                    disabled={disabled}
                    value={fx.campfire.xPct}
                    onChange={(e) =>
                      onPatchScene(
                        {
                          hybridFx: {
                            ...fx,
                            campfire: { ...fx.campfire, xPct: parseFloat(e.target.value) },
                          },
                        },
                        false
                      )
                    }
                    className="w-full accent-[#F5CE4E]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="flex justify-between text-[9px] text-zinc-500">
                    <span>Fire Y</span>
                    <span className="font-mono">{Math.round(fx.campfire.yPct * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0.25}
                    max={0.92}
                    step={0.02}
                    disabled={disabled}
                    value={fx.campfire.yPct}
                    onChange={(e) =>
                      onPatchScene(
                        {
                          hybridFx: {
                            ...fx,
                            campfire: { ...fx.campfire, yPct: parseFloat(e.target.value) },
                          },
                        },
                        false
                      )
                    }
                    className="w-full accent-[#F5CE4E]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="flex justify-between text-[9px] text-zinc-500">
                    <span>Size</span>
                    <span className="font-mono">{fx.campfire.scale.toFixed(1)}x</span>
                  </span>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.1}
                    disabled={disabled}
                    value={fx.campfire.scale}
                    onChange={(e) =>
                      onPatchScene(
                        {
                          hybridFx: {
                            ...fx,
                            campfire: { ...fx.campfire, scale: parseFloat(e.target.value) },
                          },
                        },
                        false
                      )
                    }
                    className="w-full accent-[#F5CE4E]"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Uploaded Image Layers Stack */}
          {layers.map((layer) => (
            <div
              key={layer.id}
              className="rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/70 dark:bg-black/25 p-2 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-zinc-800 dark:text-zinc-100 truncate">
                  {layer.name}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setDepthUploadTargetId(layer.id);
                      depthInputRef.current?.click();
                    }}
                    className={`rounded-md border px-1.5 py-0.5 text-[9px] font-semibold ${
                      layer.depthMapUrl
                        ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        : 'border-zinc-200 dark:border-white/15 text-zinc-500 hover:text-[#F5CE4E]'
                    }`}
                  >
                    {layer.depthMapUrl ? 'Depth Map ✓' : '+ Depth Map'}
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => removeLayer(layer.id)}
                    aria-label="Remove layer"
                    className="p-0.5 text-zinc-400 hover:text-red-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <select
                  disabled={disabled}
                  value={layer.zOrder}
                  onChange={(e) => updateLayer(layer.id, { zOrder: e.target.value as HybridLayerZOrder }, true)}
                  className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-1.5 py-0.5 text-[9.5px]"
                >
                  <option value="background">BG Layer</option>
                  <option value="midground">Mid Layer</option>
                  <option value="foreground">FG Layer</option>
                </select>
                <select
                  disabled={disabled}
                  value={layer.motion}
                  onChange={(e) => updateLayer(layer.id, { motion: e.target.value as HybridLayerMotion }, true)}
                  className="rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-1.5 py-0.5 text-[9.5px]"
                >
                  <option value="none">Motion: Static</option>
                  <option value="breathe">Motion: Breathe</option>
                  <option value="drift">Motion: Drift</option>
                  <option value="gallopBounce">Motion: Gallop</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="flex justify-between text-[9px] text-zinc-500">
                    <span>Parallax</span>
                    <span className="font-mono">{layer.parallaxDepth.toFixed(2)}x</span>
                  </span>
                  <input
                    type="range"
                    min={0.2}
                    max={1.5}
                    step={0.05}
                    disabled={disabled}
                    value={layer.parallaxDepth}
                    onChange={(e) => updateLayer(layer.id, { parallaxDepth: parseFloat(e.target.value) })}
                    className="w-full accent-[#F5CE4E]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="flex justify-between text-[9px] text-zinc-500">
                    <span>Scale</span>
                    <span className="font-mono">{layer.scale.toFixed(2)}x</span>
                  </span>
                  <input
                    type="range"
                    min={0.2}
                    max={2.2}
                    step={0.05}
                    disabled={disabled}
                    value={layer.scale}
                    onChange={(e) => updateLayer(layer.id, { scale: parseFloat(e.target.value) })}
                    className="w-full accent-[#F5CE4E]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="flex justify-between text-[9px] text-zinc-500">
                    <span>Pos X</span>
                    <span className="font-mono">{Math.round(layer.offsetX * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={-0.6}
                    max={0.6}
                    step={0.02}
                    disabled={disabled}
                    value={layer.offsetX}
                    onChange={(e) => updateLayer(layer.id, { offsetX: parseFloat(e.target.value) })}
                    className="w-full accent-[#F5CE4E]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="flex justify-between text-[9px] text-zinc-500">
                    <span>Pos Y</span>
                    <span className="font-mono">{Math.round(layer.offsetY * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={-0.6}
                    max={0.6}
                    step={0.02}
                    disabled={disabled}
                    value={layer.offsetY}
                    onChange={(e) => updateLayer(layer.id, { offsetY: parseFloat(e.target.value) })}
                    className="w-full accent-[#F5CE4E]"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
