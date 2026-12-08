import React, { useState } from 'react';
import { Copy, Film, Plus, Trash2 } from 'lucide-react';
import type {
  AmbientParticleMode,
  ProceduralSceneState,
  SceneShot,
  ShotCameraAngle,
  ShotPanTarget,
} from '../procedural/state/sceneState';
import {
  DEFAULT_EMOTION_STATE,
  getDefaultShotsForState,
  MAX_SCENE_DURATION,
} from '../procedural/state/sceneState';

interface BeatSequencerPanelProps {
  sceneState: ProceduralSceneState;
  currentTime: number;
  disabled?: boolean;
  onSeek: (timeSec: number) => void;
  onPatchScene: (patch: Partial<ProceduralSceneState>, recordHistory?: boolean) => void;
}

const CAMERA_OPTIONS: { id: ShotCameraAngle; label: string }[] = [
  { id: 'wide_establishing', label: 'Wide Establishing' },
  { id: 'wide_isolation', label: 'Wide Isolation' },
  { id: 'hero_closeup', label: 'Hero Close-Up' },
  { id: 'opponent_closeup', label: 'Subject Close-Up' },
  { id: 'action_tracking', label: 'Action Tracking' },
  { id: 'impact_closeup', label: 'Impact Close-Up' },
  { id: 'victory_wide', label: 'Resolve Wide' },
];

const PAN_OPTIONS: { id: ShotPanTarget; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'hero', label: 'Hero' },
  { id: 'opponent', label: 'Subject' },
  { id: 'center', label: 'Center' },
  { id: 'wide_isolation', label: 'Isolation' },
];

const PARTICLE_OPTIONS: AmbientParticleMode[] = ['preset', 'none', 'dust', 'rain', 'embers'];

export const BeatSequencerPanel: React.FC<BeatSequencerPanelProps> = ({
  sceneState,
  currentTime,
  disabled = false,
  onSeek,
  onPatchScene,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);

  const shots: SceneShot[] =
    Array.isArray(sceneState.sceneShots) && sceneState.sceneShots.length > 0
      ? sceneState.sceneShots
      : getDefaultShotsForState(sceneState);

  const safeIdx = Math.max(0, Math.min(shots.length - 1, selectedIdx));
  const selectedShot = shots[safeIdx];

  const commitShots = (nextShots: SceneShot[]) => {
    let cursor = 0;
    const normalized = nextShots.map((s, idx) => {
      const span = Math.max(0.5, Number((s.end - s.start).toFixed(2)) || 2.0);
      const start = Number(cursor.toFixed(2));
      const end = Number(Math.min(MAX_SCENE_DURATION, cursor + span).toFixed(2));
      cursor = end;
      return { ...s, scene: idx + 1, start, end };
    });
    const nextDuration = Math.max(4.0, Math.min(MAX_SCENE_DURATION, Number(cursor.toFixed(2))));
    onPatchScene({ sceneShots: normalized, duration: nextDuration });
  };

  const updateSelected = (patch: Partial<SceneShot>) => {
    const next = shots.map((s, i) => (i === safeIdx ? { ...s, ...patch } : s));
    onPatchScene({ sceneShots: next });
  };

  const updateSelectedDuration = (newSpan: number) => {
    const span = Math.max(0.5, Math.min(60, newSpan));
    const next = shots.map((s, i) => (i === safeIdx ? { ...s, end: s.start + span } : s));
    commitShots(next);
  };

  const handleAddBeat = (silentPause = false) => {
    const lastEnd = shots[shots.length - 1]?.end ?? sceneState.duration;
    if (lastEnd >= MAX_SCENE_DURATION - 0.5) return;
    const newBeat: SceneShot = {
      scene: shots.length + 1,
      start: lastEnd,
      end: Math.min(MAX_SCENE_DURATION, lastEnd + 3.0),
      camera: silentPause ? 'wide_isolation' : 'hero_closeup',
      action: silentPause ? 'Silent Pause' : 'Reflect',
      visualCue: silentPause ? 'Quiet ambient beat' : 'Emotional pause',
      captionText: '',
      emotion: silentPause ? { eyebrowTilt: -0.4, headDroop: 0.45, shoulderSlump: 0.4, breathingPace: 0.7 } : undefined,
    };
    const next = [...shots, newBeat];
    commitShots(next);
    setSelectedIdx(next.length - 1);
  };

  const handleDuplicateBeat = () => {
    if (!selectedShot) return;
    const span = Math.max(0.5, selectedShot.end - selectedShot.start);
    const clone: SceneShot = {
      ...selectedShot,
      end: selectedShot.start + span,
      emotion: selectedShot.emotion ? { ...selectedShot.emotion } : undefined,
    };
    const next = [...shots.slice(0, safeIdx + 1), clone, ...shots.slice(safeIdx + 1)];
    commitShots(next);
    setSelectedIdx(safeIdx + 1);
  };

  const handleDeleteBeat = () => {
    if (shots.length <= 1) return;
    const next = shots.filter((_, i) => i !== safeIdx);
    commitShots(next);
    setSelectedIdx(Math.max(0, safeIdx - 1));
  };

  return (
    <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] px-2.5 py-1.5 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-zinc-700 dark:text-zinc-200 hover:text-[#F5CE4E]"
        >
          <Film className="h-3.5 w-3.5 text-amber-500 dark:text-[#F5CE4E]" />
          <span>Beat Sequencer ({shots.length} beats)</span>
          <span className="text-[9.5px] font-normal text-zinc-400">
            {expanded ? 'Hide editor' : 'Edit camera & emotion per beat'}
          </span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleAddBeat(false)}
            className="inline-flex items-center gap-0.5 rounded-full border border-zinc-200 dark:border-white/10 px-2 py-0.5 text-[9.5px] font-semibold text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
          >
            <Plus className="h-2.5 w-2.5" /> Beat
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleAddBeat(true)}
            className="inline-flex items-center gap-0.5 rounded-full border border-zinc-200 dark:border-white/10 px-2 py-0.5 text-[9.5px] font-semibold text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
          >
            + Pause
          </button>
        </div>
      </div>

      {/* Proportional beat track */}
      <div className="flex items-stretch gap-1 overflow-x-auto pb-0.5">
        {shots.map((s, idx) => {
          const isPlayingNow = currentTime >= s.start - 0.01 && currentTime < s.end + 0.01;
          const isSelected = idx === safeIdx && expanded;
          const span = Math.max(0.5, s.end - s.start);
          return (
            <button
              key={`${s.scene}-${idx}`}
              type="button"
              disabled={disabled}
              style={{ flexGrow: Math.max(1, Math.round(span * 10)), minWidth: '64px' }}
              onClick={() => {
                setSelectedIdx(idx);
                setExpanded(true);
                onSeek(s.start);
              }}
              className={`rounded-lg px-2 py-1 text-left border transition-all ${
                isSelected
                  ? 'border-[#F5CE4E] bg-[#F5CE4E]/15 text-zinc-900 dark:text-white'
                  : isPlayingNow
                  ? 'border-zinc-900 dark:border-[#F5CE4E]/60 bg-zinc-900/10 dark:bg-white/10 text-zinc-900 dark:text-white'
                  : 'border-zinc-200/80 dark:border-white/10 bg-white/70 dark:bg-black/20 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400'
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-[9.5px] font-bold truncate">
                <span className="truncate">{s.scene}. {s.action}</span>
                <span className="font-mono text-[8.5px] opacity-75">{span.toFixed(1)}s</span>
              </div>
              <div className="text-[8.5px] opacity-70 truncate">{s.camera.replace(/_/g, ' ')}</div>
            </button>
          );
        })}
      </div>

      {/* Expanded Beat Keyframe Editor */}
      {expanded && selectedShot && (
        <div className="pt-1.5 border-t border-zinc-200/70 dark:border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px]">
          <div>
            <label className="block text-[9px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5">Action / Cue</label>
            <input
              type="text"
              disabled={disabled}
              value={selectedShot.action}
              onChange={(e) => updateSelected({ action: e.target.value })}
              className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-2 py-1 text-[10px]"
            />
          </div>

          <div>
            <label className="block text-[9px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5">Camera Angle</label>
            <select
              disabled={disabled}
              value={selectedShot.camera}
              onChange={(e) => updateSelected({ camera: e.target.value as ShotCameraAngle })}
              className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-1.5 py-1 text-[10px]"
            >
              {CAMERA_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[9px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5">
              Push-In Zoom ({(selectedShot.zoomStart ?? 1.0).toFixed(2)} &rarr; {(selectedShot.zoomEnd ?? 1.0).toFixed(2)})
            </label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                step={0.05}
                min={0.6}
                max={2.0}
                disabled={disabled}
                value={selectedShot.zoomStart ?? 1.0}
                onChange={(e) => updateSelected({ zoomStart: parseFloat(e.target.value) || 1.0 })}
                className="w-1/2 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-1.5 py-1 text-[10px] font-mono"
              />
              <input
                type="number"
                step={0.05}
                min={0.6}
                max={2.0}
                disabled={disabled}
                value={selectedShot.zoomEnd ?? 1.0}
                onChange={(e) => updateSelected({ zoomEnd: parseFloat(e.target.value) || 1.0 })}
                className="w-1/2 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-1.5 py-1 text-[10px] font-mono"
              />
            </div>
          </div>

          <div className="flex items-end gap-1">
            <div className="flex-1">
              <label className="block text-[9px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5">Duration (s)</label>
              <input
                type="number"
                step={0.5}
                min={0.5}
                max={60}
                disabled={disabled}
                value={Number((selectedShot.end - selectedShot.start).toFixed(1))}
                onChange={(e) => updateSelectedDuration(parseFloat(e.target.value) || 2.0)}
                className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-1.5 py-1 text-[10px] font-mono"
              />
            </div>
            <button
              type="button"
              disabled={disabled}
              onClick={handleDuplicateBeat}
              title="Duplicate Beat"
              className="rounded-lg border border-zinc-200 dark:border-white/10 p-1.5 text-zinc-500 hover:text-[#F5CE4E]"
            >
              <Copy className="h-3 w-3" />
            </button>
            <button
              type="button"
              disabled={disabled || shots.length <= 1}
              onClick={handleDeleteBeat}
              title="Delete Beat"
              className="rounded-lg border border-zinc-200 dark:border-white/10 p-1.5 text-zinc-500 hover:text-red-400 disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>

          <div>
            <label className="block text-[9px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5">Pan Target</label>
            <select
              disabled={disabled}
              value={selectedShot.panTarget || 'auto'}
              onChange={(e) => updateSelected({ panTarget: e.target.value as ShotPanTarget })}
              className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-1.5 py-1 text-[10px]"
            >
              {PAN_OPTIONS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[9px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5">Particles Shift</label>
            <select
              disabled={disabled}
              value={selectedShot.ambientParticleMode || 'preset'}
              onChange={(e) => updateSelected({ ambientParticleMode: e.target.value as AmbientParticleMode })}
              className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-1.5 py-1 text-[10px]"
            >
              {PARTICLE_OPTIONS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[9px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5">
              Beat Eyebrow ({(selectedShot.emotion?.eyebrowTilt ?? DEFAULT_EMOTION_STATE.eyebrowTilt).toFixed(2)})
            </label>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.05}
              disabled={disabled}
              value={selectedShot.emotion?.eyebrowTilt ?? DEFAULT_EMOTION_STATE.eyebrowTilt}
              onChange={(e) =>
                updateSelected({
                  emotion: { ...(selectedShot.emotion || {}), eyebrowTilt: parseFloat(e.target.value) },
                })
              }
              className="w-full accent-[#F5CE4E]"
            />
          </div>

          <div>
            <label className="block text-[9px] font-semibold text-zinc-500 dark:text-zinc-400 mb-0.5">
              Beat Head Droop ({Math.round((selectedShot.emotion?.headDroop ?? 0) * 100)}%)
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              disabled={disabled}
              value={selectedShot.emotion?.headDroop ?? 0}
              onChange={(e) =>
                updateSelected({
                  emotion: { ...(selectedShot.emotion || {}), headDroop: parseFloat(e.target.value) },
                })
              }
              className="w-full accent-[#F5CE4E]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
