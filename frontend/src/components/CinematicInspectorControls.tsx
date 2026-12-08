import React, { useState } from 'react';
import { Camera, ChevronDown, ChevronRight, Sparkles, Sun, User } from 'lucide-react';
import type {
  AmbientParticleMode,
  CharacterEmotionState,
  ProceduralSceneState,
  SceneLightSource,
} from '../procedural/state/sceneState';
import { DEFAULT_EMOTION_STATE, DEFAULT_LIGHT_SOURCE } from '../procedural/state/sceneState';

interface CinematicInspectorControlsProps {
  sceneState: ProceduralSceneState;
  disabled?: boolean;
  onPatchScene: (patch: Partial<ProceduralSceneState>, recordHistory?: boolean) => void;
}

const PARTICLE_OPTIONS: { id: AmbientParticleMode; label: string }[] = [
  { id: 'preset', label: 'Preset' },
  { id: 'none', label: 'None' },
  { id: 'dust', label: 'Dust' },
  { id: 'rain', label: 'Rain' },
  { id: 'embers', label: 'Embers' },
];

const EMOTION_PRESETS: { label: string; emotion: CharacterEmotionState }[] = [
  { label: 'Neutral', emotion: { eyebrowTilt: 0, headDroop: 0, shoulderSlump: 0, breathingPace: 1.0 } },
  { label: 'Grief', emotion: { eyebrowTilt: -0.75, headDroop: 0.72, shoulderSlump: 0.68, breathingPace: 0.65 } },
  { label: 'Determined', emotion: { eyebrowTilt: 0.8, headDroop: 0.08, shoulderSlump: 0.0, breathingPace: 1.25 } },
  { label: 'Lonely', emotion: { eyebrowTilt: -0.45, headDroop: 0.45, shoulderSlump: 0.4, breathingPace: 0.75 } },
];

export const CinematicInspectorControls: React.FC<CinematicInspectorControlsProps> = ({
  sceneState,
  disabled = false,
  onPatchScene,
}) => {
  const [openSection, setOpenSection] = useState<'camera' | 'lighting' | 'emotion' | null>('lighting');

  const light: SceneLightSource = {
    ...DEFAULT_LIGHT_SOURCE,
    ...(sceneState.lightSource || {}),
  };
  const emotion: CharacterEmotionState = {
    ...DEFAULT_EMOTION_STATE,
    ...(sceneState.emotion || {}),
  };

  const patchLight = (part: Partial<SceneLightSource>) => {
    onPatchScene({ lightSource: { ...light, ...part } }, false);
  };

  const patchEmotion = (part: Partial<CharacterEmotionState>) => {
    onPatchScene({ emotion: { ...emotion, ...part } }, false);
  };

  const toggle = (key: 'camera' | 'lighting' | 'emotion') => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  return (
    <div className="space-y-1.5">
      {/* 1. Cinema Camera */}
      <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] overflow-hidden">
        <button
          type="button"
          onClick={() => toggle('camera')}
          className="w-full flex items-center justify-between px-2.5 py-2 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/5"
        >
          <span className="inline-flex items-center gap-1.5">
            <Camera className="h-3.5 w-3.5 text-amber-500 dark:text-[#F5CE4E]" />
            Cinema Camera
          </span>
          {openSection === 'camera' ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>

        {openSection === 'camera' && (
          <div className="px-2.5 pb-2.5 pt-1 space-y-2 border-t border-zinc-200/60 dark:border-white/5 text-[10.5px]">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="font-semibold text-zinc-600 dark:text-zinc-300">Letterbox Bars (2.39:1)</span>
              <input
                type="checkbox"
                disabled={disabled}
                checked={Boolean(sceneState.letterboxEnabled)}
                onChange={(e) => onPatchScene({ letterboxEnabled: e.target.checked })}
                className="accent-[#F5CE4E] cursor-pointer"
              />
            </label>

            {sceneState.letterboxEnabled && (
              <div className="space-y-0.5">
                <div className="flex justify-between text-zinc-500 dark:text-zinc-400">
                  <span>Bar Height</span>
                  <span className="font-mono text-[#F5CE4E]">{Math.round((sceneState.letterboxAmount ?? 0.11) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.04}
                  max={0.18}
                  step={0.01}
                  disabled={disabled}
                  value={sceneState.letterboxAmount ?? 0.11}
                  onChange={(e) => onPatchScene({ letterboxAmount: parseFloat(e.target.value) }, false)}
                  className="w-full accent-[#F5CE4E]"
                />
              </div>
            )}

            <div className="space-y-0.5">
              <div className="flex justify-between text-zinc-500 dark:text-zinc-400">
                <span>Handheld Breathing</span>
                <span className="font-mono text-[#F5CE4E]">{Math.round((sceneState.breathingIntensity ?? 0.25) * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                disabled={disabled}
                value={sceneState.breathingIntensity ?? 0.25}
                onChange={(e) => onPatchScene({ breathingIntensity: parseFloat(e.target.value) }, false)}
                className="w-full accent-[#F5CE4E]"
              />
            </div>
          </div>
        )}
      </div>

      {/* 2. Lighting & Atmosphere */}
      <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] overflow-hidden">
        <button
          type="button"
          onClick={() => toggle('lighting')}
          className="w-full flex items-center justify-between px-2.5 py-2 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/5"
        >
          <span className="inline-flex items-center gap-1.5">
            <Sun className="h-3.5 w-3.5 text-amber-500 dark:text-[#F5CE4E]" />
            Lighting &amp; Atmosphere
          </span>
          {openSection === 'lighting' ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>

        {openSection === 'lighting' && (
          <div className="px-2.5 pb-2.5 pt-1 space-y-2 border-t border-zinc-200/60 dark:border-white/5 text-[10.5px]">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="font-semibold text-zinc-600 dark:text-zinc-300">Motivated Light Source</span>
              <input
                type="checkbox"
                disabled={disabled}
                checked={light.enabled}
                onChange={(e) => patchLight({ enabled: e.target.checked })}
                className="accent-[#F5CE4E] cursor-pointer"
              />
            </label>

            {light.enabled && (
              <div className="space-y-1.5 pl-1 border-l-2 border-amber-500/40">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-zinc-500 dark:text-zinc-400">
                      <span>Light X</span>
                      <span className="font-mono">{Math.round(light.xPct * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      disabled={disabled}
                      value={light.xPct}
                      onChange={(e) => patchLight({ xPct: parseFloat(e.target.value) })}
                      className="w-full accent-[#F5CE4E]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-zinc-500 dark:text-zinc-400">
                      <span>Light Y</span>
                      <span className="font-mono">{Math.round(light.yPct * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      disabled={disabled}
                      value={light.yPct}
                      onChange={(e) => patchLight({ yPct: parseFloat(e.target.value) })}
                      className="w-full accent-[#F5CE4E]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                    <span>Color</span>
                    <input
                      type="color"
                      disabled={disabled}
                      value={light.color}
                      onChange={(e) => patchLight({ color: e.target.value })}
                      className="h-5 w-7 rounded border-0 bg-transparent cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center gap-1 text-zinc-600 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={light.flicker}
                      onChange={(e) => patchLight({ flicker: e.target.checked })}
                      className="accent-[#F5CE4E]"
                    />
                    <span>Candle Flicker</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-zinc-500 dark:text-zinc-400">
                      <span>Radius</span>
                      <span className="font-mono">{light.radius.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.12}
                      max={1.0}
                      step={0.04}
                      disabled={disabled}
                      value={light.radius}
                      onChange={(e) => patchLight({ radius: parseFloat(e.target.value) })}
                      className="w-full accent-[#F5CE4E]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-zinc-500 dark:text-zinc-400">
                      <span>Intensity</span>
                      <span className="font-mono">{light.intensity.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.4}
                      step={0.05}
                      disabled={disabled}
                      value={light.intensity}
                      onChange={(e) => patchLight({ intensity: parseFloat(e.target.value) })}
                      className="w-full accent-[#F5CE4E]"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={Boolean(sceneState.rimLightEnabled)}
                  onChange={(e) => onPatchScene({ rimLightEnabled: e.target.checked })}
                  className="accent-[#F5CE4E]"
                />
                <span>Character Rim Light</span>
              </label>
              {sceneState.rimLightEnabled && (
                <input
                  type="color"
                  disabled={disabled}
                  value={sceneState.rimLightColor || '#fde68a'}
                  onChange={(e) => onPatchScene({ rimLightColor: e.target.value }, false)}
                  className="h-5 w-7 rounded border-0 bg-transparent cursor-pointer"
                />
              )}
            </div>

            <div className="space-y-0.5">
              <div className="flex justify-between text-zinc-500 dark:text-zinc-400">
                <span>Vignette Shadow</span>
                <span className="font-mono text-[#F5CE4E]">{Math.round((sceneState.vignetteStrength ?? 0.55) * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                disabled={disabled}
                value={sceneState.vignetteStrength ?? 0.55}
                onChange={(e) => onPatchScene({ vignetteStrength: parseFloat(e.target.value) }, false)}
                className="w-full accent-[#F5CE4E]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
                <Sparkles className="h-3 w-3 text-[#F5CE4E]" />
                <span>Ambient Particles</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {PARTICLE_OPTIONS.map((opt) => {
                  const active = (sceneState.ambientParticleMode || 'preset') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onPatchScene({ ambientParticleMode: opt.id })}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border transition-colors ${
                        active
                          ? 'bg-[#0A0B0E] text-white border-[#0A0B0E] dark:bg-[#F5CE4E] dark:text-[#0A0B0E] dark:border-[#F5CE4E]'
                          : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 3. Silhouette & Emotion Rig */}
      <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] overflow-hidden">
        <button
          type="button"
          onClick={() => toggle('emotion')}
          className="w-full flex items-center justify-between px-2.5 py-2 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/5"
        >
          <span className="inline-flex items-center gap-1.5">
            <User className="h-3.5 w-3.5 text-amber-500 dark:text-[#F5CE4E]" />
            Silhouette &amp; Emotion
          </span>
          {openSection === 'emotion' ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>

        {openSection === 'emotion' && (
          <div className="px-2.5 pb-2.5 pt-1 space-y-2 border-t border-zinc-200/60 dark:border-white/5 text-[10.5px]">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={Boolean(sceneState.silhouetteMode)}
                  onChange={(e) => onPatchScene({ silhouetteMode: e.target.checked })}
                  className="accent-[#F5CE4E]"
                />
                <span>Minimalist Silhouette (#0f172a)</span>
              </label>
              <input
                type="color"
                disabled={disabled}
                title="Single Accent Color"
                value={sceneState.accentColor || '#ef4444'}
                onChange={(e) => onPatchScene({ accentColor: e.target.value }, false)}
                className="h-5 w-7 rounded border-0 bg-transparent cursor-pointer"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {EMOTION_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  disabled={disabled}
                  onClick={() => onPatchScene({ emotion: p.emotion })}
                  className="rounded-full border border-zinc-200 dark:border-white/10 px-2 py-0.5 text-[10px] font-semibold text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <div>
                <div className="flex justify-between text-zinc-500 dark:text-zinc-400">
                  <span>Eyebrow Tilt</span>
                  <span className="font-mono text-[#F5CE4E]">{emotion.eyebrowTilt.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  disabled={disabled}
                  value={emotion.eyebrowTilt}
                  onChange={(e) => patchEmotion({ eyebrowTilt: parseFloat(e.target.value) })}
                  className="w-full accent-[#F5CE4E]"
                />
              </div>
              <div>
                <div className="flex justify-between text-zinc-500 dark:text-zinc-400">
                  <span>Head Droop</span>
                  <span className="font-mono text-[#F5CE4E]">{Math.round(emotion.headDroop * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  disabled={disabled}
                  value={emotion.headDroop}
                  onChange={(e) => patchEmotion({ headDroop: parseFloat(e.target.value) })}
                  className="w-full accent-[#F5CE4E]"
                />
              </div>
              <div>
                <div className="flex justify-between text-zinc-500 dark:text-zinc-400">
                  <span>Shoulder Slump</span>
                  <span className="font-mono text-[#F5CE4E]">{Math.round(emotion.shoulderSlump * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  disabled={disabled}
                  value={emotion.shoulderSlump}
                  onChange={(e) => patchEmotion({ shoulderSlump: parseFloat(e.target.value) })}
                  className="w-full accent-[#F5CE4E]"
                />
              </div>
              <div>
                <div className="flex justify-between text-zinc-500 dark:text-zinc-400">
                  <span>Breathing Pace</span>
                  <span className="font-mono text-[#F5CE4E]">{emotion.breathingPace.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={2.0}
                  step={0.05}
                  disabled={disabled}
                  value={emotion.breathingPace}
                  onChange={(e) => patchEmotion({ breathingPace: parseFloat(e.target.value) })}
                  className="w-full accent-[#F5CE4E]"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
