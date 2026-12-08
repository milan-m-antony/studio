/**
 * ForgeCenterPreview — clean Forge Sandbox components for the center Stage:
 *  • ForgeCenterCanvas: 100% pure <canvas> viewport (zero overlay controls)
 *  • ForgeTopBar: rendered OUTSIDE above the canvas (asset name, Dummy toggle, Save, Lab, Close)
 *  • ForgeBottomBar: rendered OUTSIDE below the canvas (Idle, Ride, Run, Slash, Fire, custom actions)
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Flame, Footprints, Save, Swords, User, Wrench, X } from 'lucide-react';
import {
  extractActionsFromDrawCode,
  type StudioAsset,
} from '../procedural/assets/assetRegistry.js';
import { ProceduralSfxEngine } from '../procedural/engine/sfx.js';
import { renderSandboxDummy } from '../procedural/engine/timeline.js';
import { WarmTooltip } from './WarmTooltip';

export function useForgeAssetMeta(asset: StudioAsset | null, showDummy: boolean) {
  return useMemo(() => {
    if (!asset) {
      return {
        isLayer: false,
        isMelee: false,
        isFirearm: false,
        actionButtons: [] as Array<readonly [string, string]>,
      };
    }
    const labelText = `${asset.name || ''} ${(asset.tags || []).join(' ')} ${asset.subCategory || ''}`.toLowerCase();
    const isLayer = asset.assetRole === 'background' || asset.assetRole === 'overlay';
    const isMelee =
      !isLayer &&
      asset.assetRole !== 'character' &&
      /\b(sword|blade|katana|dagger|axe|spear|saber|knife|scythe|hammer|mace|staff|wand)\b/.test(labelText);
    const isFirearm =
      !isLayer &&
      !isMelee &&
      asset.assetRole !== 'character' &&
      (asset.gripType === 'two_hand_rifle' ||
        /\b(gun|rifle|pistol|shotgun|blaster|carbine|smg|sniper|revolver|cannon|firearm|bow|crossbow)\b/.test(labelText));

    const codeActions =
      Array.isArray(asset.supportedActions) && asset.supportedActions.length > 0
        ? asset.supportedActions
        : extractActionsFromDrawCode(asset.drawCode || '');
    const dummyBase: Array<readonly [string, string]> =
      !isLayer && asset.assetRole !== 'character' && showDummy
        ? ([
            ['idle', 'Idle'],
            ['walk', 'Walk'],
            ['aim', 'Aim'],
          ] as const)
        : !isLayer && asset.assetRole !== 'character' && isMelee
        ? ([['slash', 'Swing / Slash']] as const)
        : [];
    const baseIds = new Set(dummyBase.map(([id]) => id));
    const extra = codeActions
      .filter((a) => !baseIds.has(a.toLowerCase()) && a.toLowerCase() !== 'fire')
      .map((a) => [a.toLowerCase(), a] as const);

    return {
      isLayer,
      isMelee,
      isFirearm,
      actionButtons: [...dummyBase, ...extra],
    };
  }, [asset, showDummy]);
}

export function ForgeCenterCanvas({
  asset,
  width,
  height,
  action,
  showDummy,
  recoilTick,
}: {
  asset: StudioAsset;
  width: number;
  height: number;
  action: string;
  showDummy: boolean;
  recoilTick: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recoilRef = useRef(0);

  useEffect(() => {
    if (recoilTick > 0) {
      recoilRef.current = 1.0;
    }
  }, [recoilTick]);

  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

    const frame = (now: number) => {
      const sec = (now - t0) / 1000;
      if (recoilRef.current > 0) {
        recoilRef.current = Math.max(0, recoilRef.current - 0.06);
      }
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d', { alpha: false });
      if (canvas && ctx) {
        const cw = Math.max(120, Math.round(width * dpr));
        const ch = Math.max(120, Math.round(height * dpr));
        if (canvas.width !== cw || canvas.height !== ch) {
          canvas.width = cw;
          canvas.height = ch;
        }
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderSandboxDummy(ctx, width, height, sec, {
          mood: 'forest_calm',
          bgMode: 'studio',
          action,
          recoilPulse: recoilRef.current,
          skinId: 'default',
          showAnchors: false,
          showHorseRig: false,
          hideDummy: !showDummy,
          previewAsset: asset,
        });
        ctx.restore();
      }
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [asset, width, height, action, showDummy]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 z-30 block h-full w-full rounded-[inherit]"
    />
  );
}

export function ForgeTopBar({
  asset,
  isLayer,
  showDummy,
  onToggleDummy,
  onSaveToLibrary,
  onOpenFullSandbox,
  onClose,
}: {
  asset: StudioAsset;
  isLayer: boolean;
  showDummy: boolean;
  onToggleDummy: () => void;
  onSaveToLibrary?: (asset: StudioAsset) => void;
  onOpenFullSandbox?: (asset: StudioAsset) => void;
  onClose: () => void;
}) {
  const [savedNotice, setSavedNotice] = useState(false);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/70 dark:border-white/10 bg-zinc-50/90 dark:bg-[#11131C]/90 px-3.5 py-2 shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <span className="rounded-full border border-[#F5CE4E]/45 bg-[#F5CE4E]/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-[#F5CE4E]">
          Forge Sandbox
        </span>
        <span className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          {asset.name}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {!isLayer && (
          <WarmTooltip content={showDummy ? 'Hide stick-figure rig' : 'Show stick-figure rig'} side="bottom">
            <button
              type="button"
              onClick={onToggleDummy}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-semibold ${
                showDummy
                  ? 'border-sky-400 bg-sky-500/20 text-sky-700 dark:text-sky-200'
                  : 'border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] text-zinc-600 dark:text-zinc-300'
              }`}
            >
              <User className="h-3 w-3" />
              {showDummy ? 'Dummy On' : 'Dummy Off'}
            </button>
          </WarmTooltip>
        )}
        {onSaveToLibrary && (
          <button
            type="button"
            onClick={() => {
              onSaveToLibrary(asset);
              setSavedNotice(true);
              setTimeout(() => setSavedNotice(false), 1800);
            }}
            className="inline-flex items-center gap-1 rounded-full bg-[#F5CE4E] px-3 py-1 text-[10.5px] font-bold text-[#0A0B0E] hover:brightness-95"
          >
            <Save className="h-3 w-3" />
            {savedNotice ? 'Saved!' : 'Save'}
          </button>
        )}
        {onOpenFullSandbox && (
          <WarmTooltip content="Open in full Asset Lab editor" side="bottom">
            <button
              type="button"
              onClick={() => onOpenFullSandbox(asset)}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E]"
            >
              <Wrench className="h-3.5 w-3.5" />
            </button>
          </WarmTooltip>
        )}
        <WarmTooltip content="Close Forge Preview" side="bottom">
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] text-zinc-700 dark:text-zinc-200 hover:border-rose-400 hover:text-rose-400"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </WarmTooltip>
      </div>
    </div>
  );
}

export function ForgeBottomBar({
  action,
  onSelectAction,
  actionButtons,
  isFirearm,
  onFire,
  hasAsset = false,
  assetName = '',
  assetRole = '',
  assetAnchor = '',
  showDummy = false,
  onToggleDummy,
  onOpenLab,
  onSaveAsset,
  compactChrome = false,
}: {
  action: string;
  onSelectAction: (next: string) => void;
  actionButtons: Array<readonly [string, string]>;
  isFirearm: boolean;
  onFire: () => void;
  hasAsset?: boolean;
  assetName?: string;
  assetRole?: string;
  assetAnchor?: string;
  showDummy?: boolean;
  onToggleDummy?: () => void;
  onOpenLab?: () => void;
  onSaveAsset?: () => void;
  compactChrome?: boolean;
}) {
  const sfxRef = useRef<ProceduralSfxEngine | null>(null);
  if (!sfxRef.current) sfxRef.current = new ProceduralSfxEngine();
  const visibleActions = hasAsset ? actionButtons : ([] as Array<readonly [string, string]>);

  return (
    <div
      className={`border-t border-zinc-200/80 dark:border-white/10 px-4 bg-white dark:bg-[#181B24] shrink-0 ${
        compactChrome ? 'py-1.5 space-y-1.5' : 'py-2.5 space-y-2'
      }`}
    >
      {/* Row 1: Pose / Action Triggers + Forge Asset Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {!hasAsset ? (
            <span className="rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] px-3 py-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Actions appear per asset after forging
            </span>
          ) : visibleActions.length === 0 && !isFirearm ? (
            <span className="rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] px-3 py-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Static Asset (No Actions)
            </span>
          ) : (
            visibleActions.map(([id, label]) => (
            <button
              key={id}
              type="button"
              disabled={!hasAsset}
              onClick={() => onSelectAction(id)}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all disabled:opacity-40 ${
                hasAsset && action === id
                  ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                  : 'border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-700 dark:text-zinc-300 hover:border-[#F5CE4E]/50'
              }`}
            >
              {id === 'slash' ? <Swords className="h-3 w-3" /> : <Footprints className="h-3 w-3" />}
              {label}
            </button>
          ))
          )}
          {hasAsset && isFirearm && (
            <button
              type="button"
              onClick={() => {
                sfxRef.current?.playToolShot('forest_calm');
                onFire();
              }}
              className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3.5 py-1 text-xs font-bold text-white hover:bg-rose-500"
            >
              <Flame className="h-3 w-3" />
              Fire / Recoil
            </button>
          )}
        </div>

        <div className="rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] px-3 py-1 font-mono text-[11px] font-semibold text-zinc-800 dark:text-[#F5CE4E]">
          {hasAsset
            ? `${assetName || 'Forged Asset'} · ${assetRole || 'equipment'} (${assetAnchor || 'primaryGrip'})`
            : 'Forge Sandbox · Ready'}
        </div>
      </div>

      {/* Row 2: Rig Dummy Toggle, Asset Lab & Save */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-1.5">
          {onToggleDummy && (
            <button
              type="button"
              disabled={!hasAsset}
              onClick={onToggleDummy}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                showDummy
                  ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                  : 'border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-600 dark:text-zinc-300 hover:border-zinc-400'
              }`}
            >
              {showDummy ? 'Character Rig: On' : 'Character Rig: Off'}
            </button>
          )}
          {hasAsset && onOpenLab && (
            <button
              type="button"
              onClick={onOpenLab}
              className="rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] px-2.5 py-1 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 hover:border-zinc-400"
            >
              Open in Sandbox Lab
            </button>
          )}
        </div>

        {hasAsset && onSaveAsset ? (
          <button
            type="button"
            onClick={onSaveAsset}
            className="rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-500"
          >
            Save &amp; Equip to Library
          </button>
        ) : (
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Describe gear, character, backdrop, or FX on the left to preview &amp; test poses here.
          </span>
        )}
      </div>
    </div>
  );
}
