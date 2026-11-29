import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Code2,
  Crosshair,
  EyeOff,
  Flame,
  FolderPlus,
  Footprints,
  Palette,
  Plus,
  Save,
  Sparkles,
  User,
  Wrench,
} from 'lucide-react';
import {
  CHARACTER_SKINS,
  compileCustomDrawCode,
  createCustomFolder,
  getFolderStructure,
  type AnchorPointName,
  type AssetRole,
  type GripType,
  type StudioAsset,
} from '../procedural/assets/assetRegistry.js';
import { ProceduralSfxEngine } from '../procedural/engine/sfx.js';
import { renderSandboxDummy } from '../procedural/engine/timeline.js';
import { MOOD_PRESETS, type MoodId } from '../procedural/state/moods.js';
import { WarmTooltip } from './WarmTooltip';

interface Props {
  initialAsset?: StudioAsset | null;
  catalog?: StudioAsset[];
  activeSkinId: string;
  onChangeSkin: (skinId: string) => void;
  onSaveAsset: (assetInput: Partial<StudioAsset> & { name: string; drawCode: string }) => StudioAsset;
  onEnableInScene: (assetId: string) => void;
  onFoldersUpdated?: () => void;
}

const DEFAULT_SANDBOX_CODE = `// Raw <canvas> code drawn relative to selected Anchor (0, 0).
// Available: ctx, scale, t, anchors, state
ctx.fillStyle = '#334155';
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5;
ctx.beginPath();
ctx.roundRect(-8, -3, 36, 6, 2);
ctx.fill();
ctx.stroke();

ctx.fillStyle = '#f5ce4e';
ctx.beginPath();
ctx.arc(28, 0, 3, 0, Math.PI * 2);
ctx.fill();`;

const BLANK_NEW_ASSET_CODE = `// New Custom Asset (<canvas> drawing relative to selected anchor 0, 0)
// Variables in scope: ctx, scale, t, anchors, state
ctx.fillStyle = '#38bdf8';
ctx.strokeStyle = '#0f172a';
ctx.lineWidth = 1.5 * scale;
ctx.beginPath();
ctx.roundRect(-4 * scale, -4 * scale, 26 * scale, 8 * scale, 3 * scale);
ctx.fill();
ctx.stroke();`;

const ROLE_TEMPLATES: Record<
  AssetRole,
  {
    label: string;
    category: string;
    subCategory: string;
    anchor: AnchorPointName;
    gripType: GripType;
    scopeHint: string;
    code: string;
  }
> = {
  equipment: {
    label: 'Equipment',
    category: 'Weapons & Tools',
    subCategory: 'Custom',
    anchor: 'primaryGrip',
    gripType: 'single_hand',
    scopeHint: 'Vars: ctx, scale, t, anchors, state',
    code: BLANK_NEW_ASSET_CODE,
  },
  character: {
    label: 'Character',
    category: 'Characters & NPCs',
    subCategory: 'Custom NPCs',
    anchor: 'groundWorld',
    gripType: 'companion',
    scopeHint: 'Vars: ctx, scale, t, groundY (origin 0,0 = feet)',
    code: `// Custom Procedural Character (origin 0,0 = ground feet)
const bob = Math.sin(t * 4) * 2 * scale;
ctx.strokeStyle = '#38bdf8';
ctx.lineWidth = 3.2 * scale;
ctx.lineCap = 'round';
// Legs
ctx.beginPath();
ctx.moveTo(-6 * scale, 0);
ctx.lineTo(0, -18 * scale + bob);
ctx.lineTo(6 * scale, 0);
ctx.stroke();
// Torso & Cloak
ctx.fillStyle = '#0ea5e9';
ctx.beginPath();
ctx.moveTo(-8 * scale, -18 * scale + bob);
ctx.lineTo(0, -38 * scale + bob);
ctx.lineTo(8 * scale, -18 * scale + bob);
ctx.closePath();
ctx.fill();
// Head & Visor
ctx.fillStyle = '#f8fafc';
ctx.beginPath();
ctx.arc(0, -45 * scale + bob, 6.5 * scale, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = '#f5ce4e';
ctx.fillRect(0, -47 * scale + bob, 6 * scale, 3 * scale);`,
  },
  background: {
    label: 'Background',
    category: 'Backgrounds & Worlds',
    subCategory: 'Environments',
    anchor: 'groundWorld',
    gripType: 'ground_prop',
    scopeHint: 'Vars: ctx, width, height, groundY, camX, t, scale',
    code: `// Custom Procedural Background Layer
const sky = ctx.createLinearGradient(0, 0, 0, height);
sky.addColorStop(0, '#090d1f');
sky.addColorStop(0.68, '#1e1b4b');
sky.addColorStop(1, '#0f172a');
ctx.fillStyle = sky;
ctx.fillRect(0, 0, width, height);

// Neon Moon & Distant Mountains
ctx.fillStyle = '#fde68a';
ctx.beginPath();
ctx.arc(width * 0.78, height * 0.22, 26 * scale, 0, Math.PI * 2);
ctx.fill();

ctx.fillStyle = '#1e293b';
ctx.beginPath();
ctx.moveTo(0, groundY);
ctx.lineTo(width * 0.25, groundY - 75 * scale);
ctx.lineTo(width * 0.55, groundY - 30 * scale);
ctx.lineTo(width * 0.85, groundY - 90 * scale);
ctx.lineTo(width, groundY);
ctx.closePath();
ctx.fill();

ctx.fillStyle = '#0f172a';
ctx.fillRect(0, groundY, width, height - groundY);`,
  },
  overlay: {
    label: 'Overlay / FX',
    category: 'Effects & Overlays',
    subCategory: 'Weather & FX',
    anchor: 'groundWorld',
    gripType: 'ground_prop',
    scopeHint: 'Vars: ctx, width, height, groundY, t, scale',
    code: `// Custom Full-Screen Overlay / Rain Particles
ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
ctx.lineWidth = 1.2 * scale;
for (let i = 0; i < 36; i++) {
  const rx = ((i * 73 + t * 140) % width);
  const ry = ((i * 41 + t * 320) % height);
  ctx.beginPath();
  ctx.moveTo(rx, ry);
  ctx.lineTo(rx - 4 * scale, ry + 14 * scale);
  ctx.stroke();
}`,
  },
};

const ANCHOR_OPTIONS: AnchorPointName[] = [
  'primaryGrip',
  'supportGrip',
  'muzzlePoint',
  'handWorld',
  'headWorld',
  'torsoWorld',
  'saddleWorld',
  'bridleWorld',
  'groundWorld',
];

const GRIP_OPTIONS: Array<{ id: GripType; label: string }> = [
  { id: 'single_hand', label: 'Single Hand' },
  { id: 'two_hand_rifle', label: 'Two-Hand Rifle / Tool' },
  { id: 'headwear', label: 'Headwear Costume' },
  { id: 'outerwear', label: 'Outerwear / Scarf' },
  { id: 'back_pack', label: 'Back Pack' },
  { id: 'ground_prop', label: 'Ground Prop' },
  { id: 'mount', label: 'Mount' },
  { id: 'companion', label: 'Companion' },
];

export function AssetSandboxView({
  initialAsset = null,
  catalog = [],
  activeSkinId,
  onChangeSkin,
  onSaveAsset,
  onEnableInScene,
  onFoldersUpdated,
}: Props) {
  const [action, setAction] = useState<'idle' | 'walk' | 'trot' | 'aim' | 'fire'>('aim');
  const [mood, setMood] = useState<MoodId>('forest_calm');
  const [bgMode, setBgMode] = useState<'studio' | 'checker' | 'mood'>('studio');
  const [showAnchors, setShowAnchors] = useState(false);
  const [showHorseRig, setShowHorseRig] = useState(false);
  const [hideDummy, setHideDummy] = useState(false);
  const [testHat, setTestHat] = useState(false);
  const [testScarf, setTestScarf] = useState(false);
  const [testBackpack, setTestBackpack] = useState(false);

  const [editingId, setEditingId] = useState<string>('');
  const [assetRole, setAssetRole] = useState<AssetRole>('equipment');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('Weapons & Tools');
  const [subCategory, setSubCategory] = useState('Custom');
  const [tagsText, setTagsText] = useState('custom, tool');
  const [anchor, setAnchor] = useState<AnchorPointName>('primaryGrip');
  const [gripType, setGripType] = useState<GripType>('two_hand_rifle');
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [scaleMult, setScaleMult] = useState(1.0);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [drawCode, setDrawCode] = useState(DEFAULT_SANDBOX_CODE);
  const [builtInKind, setBuiltInKind] = useState<string | undefined>('shotgun');

  const [folderTick, setFolderTick] = useState(0);
  const [creatingCat, setCreatingCat] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [creatingSub, setCreatingSub] = useState(false);
  const [newSubInput, setNewSubInput] = useState('');

  const [saveNotice, setSaveNotice] = useState('');
  const [codeError, setCodeError] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recoilRef = useRef(0);
  const sfxRef = useRef<ProceduralSfxEngine | null>(null);
  if (!sfxRef.current) sfxRef.current = new ProceduralSfxEngine();

  const folderStruct = useMemo(
    () => getFolderStructure(catalog.length ? catalog : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalog, folderTick]
  );

  const subCategoriesForActiveCat = useMemo(() => {
    const subs = folderStruct.subCategoriesByCategory[category] || [];
    return Array.from(new Set([...subs, subCategory].filter(Boolean)));
  }, [folderStruct, category, subCategory]);

  useEffect(() => {
    if (!initialAsset) return;
    const role: AssetRole = initialAsset.assetRole || 'equipment';
    setEditingId(initialAsset.isCustom ? initialAsset.id : '');
    setAssetRole(role);
    setHideDummy(role === 'character');
    setName(initialAsset.name || '');
    setCategory(initialAsset.category || ROLE_TEMPLATES[role].category);
    setSubCategory(initialAsset.subCategory || ROLE_TEMPLATES[role].subCategory);
    setTagsText((initialAsset.tags || []).join(', '));
    setAnchor((initialAsset.anchor as AnchorPointName) || ROLE_TEMPLATES[role].anchor);
    setGripType((initialAsset.gripType as GripType) || ROLE_TEMPLATES[role].gripType);
    setOffsetX(initialAsset.transform?.offsetX ?? 0);
    setOffsetY(initialAsset.transform?.offsetY ?? 0);
    setScaleMult(initialAsset.transform?.scale ?? 1);
    setRotationDeg(initialAsset.transform?.rotationDeg ?? 0);
    setBuiltInKind(initialAsset.builtInKind);
    setDrawCode(
      initialAsset.drawCode && initialAsset.drawCode.trim()
        ? initialAsset.drawCode
        : initialAsset.builtInKind
        ? DEFAULT_SANDBOX_CODE
        : ROLE_TEMPLATES[role].code
    );
    setSaveNotice('');
  }, [initialAsset]);

  const handleSelectAssetRole = (nextRole: AssetRole) => {
    const tpl = ROLE_TEMPLATES[nextRole];
    setAssetRole(nextRole);
    setBuiltInKind(undefined);
    setHideDummy(nextRole === 'character');
    if (!editingId) {
      setCategory(tpl.category);
      setSubCategory(tpl.subCategory);
      setAnchor(tpl.anchor);
      setGripType(tpl.gripType);
      const isStarterCode =
        !drawCode.trim() ||
        drawCode === DEFAULT_SANDBOX_CODE ||
        Object.values(ROLE_TEMPLATES).some((r) => r.code === drawCode);
      if (isStarterCode) {
        setDrawCode(tpl.code);
      }
    }
  };

  const handleStartNewAsset = () => {
    const tpl = ROLE_TEMPLATES[assetRole];
    setEditingId('');
    setBuiltInKind(undefined);
    setName('');
    setTagsText(assetRole);
    setCategory(tpl.category);
    setSubCategory(tpl.subCategory);
    setAnchor(tpl.anchor);
    setGripType(tpl.gripType);
    setOffsetX(0);
    setOffsetY(0);
    setScaleMult(1.0);
    setRotationDeg(0);
    setDrawCode(tpl.code);
    setSaveNotice(`Ready for new ${tpl.label} asset — paste code, name it, and Save!`);
  };

  const handleCreateInlineCat = () => {
    const val = newCatInput.trim();
    if (!val) return;
    createCustomFolder(val, 'Custom');
    setCategory(val);
    setSubCategory('Custom');
    setNewCatInput('');
    setCreatingCat(false);
    setFolderTick((n) => n + 1);
    onFoldersUpdated?.();
  };

  const handleCreateInlineSub = () => {
    const val = newSubInput.trim();
    if (!val) return;
    createCustomFolder(category, val);
    setSubCategory(val);
    setNewSubInput('');
    setCreatingSub(false);
    setFolderTick((n) => n + 1);
    onFoldersUpdated?.();
  };

  const compileCheck = useMemo(() => {
    if (builtInKind) return { fn: null, error: '' };
    if (!drawCode.trim()) return { fn: null, error: '' };
    return compileCustomDrawCode(drawCode);
  }, [drawCode, builtInKind]);

  const previewAsset: StudioAsset = useMemo(
    () => ({
      id: editingId || 'sandbox_preview',
      name: name || `New ${ROLE_TEMPLATES[assetRole].label}`,
      assetRole,
      category,
      subCategory,
      tags: tagsText.split(',').map((t) => t.trim()).filter(Boolean),
      gripType,
      anchor,
      supportedActions: ['Idle', 'Walk', 'Trot', 'Aim', 'Fire'],
      moods: ['forest_calm', 'horror', 'fantasy'],
      description: '',
      transform: { offsetX, offsetY, scale: scaleMult, rotationDeg },
      isCustom: !builtInKind,
      builtInKind,
      drawCode: builtInKind ? undefined : drawCode,
    }),
    [editingId, name, assetRole, category, subCategory, tagsText, gripType, anchor, offsetX, offsetY, scaleMult, rotationDeg, builtInKind, drawCode]
  );

  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();

    const frame = (now: number) => {
      const sec = (now - t0) / 1000;
      if (recoilRef.current > 0) {
        recoilRef.current = Math.max(0, recoilRef.current - 0.06);
      }
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d', { alpha: false });
      if (canvas && ctx) {
        const res = renderSandboxDummy(ctx, canvas.width, canvas.height, sec, {
          mood,
          bgMode,
          action,
          recoilPulse: recoilRef.current,
          skinId: activeSkinId,
          showAnchors,
          showHorseRig,
          hideDummy,
          hasHat: testHat,
          hasScarf: testScarf,
          hasBackpack: testBackpack,
          previewAsset,
        });
        setCodeError(res.runtimeError || compileCheck.error);
      }
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [mood, bgMode, action, activeSkinId, showAnchors, showHorseRig, hideDummy, testHat, testScarf, testBackpack, previewAsset, compileCheck.error]);

  const triggerFire = () => {
    setAction('fire');
    recoilRef.current = 1.0;
    sfxRef.current?.playToolShot(mood);
  };

  const handleSave = () => {
    setSaveNotice('');
    try {
      const saved = onSaveAsset({
        id: editingId || undefined,
        isCustom: true,
        assetRole,
        name: name.trim(),
        category,
        subCategory,
        tags: tagsText
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
        gripType,
        anchor,
        transform: { offsetX, offsetY, scale: scaleMult, rotationDeg },
        drawCode,
      });
      setEditingId(saved.id);
      setBuiltInKind(undefined);
      onEnableInScene(saved.id);
      setFolderTick((n) => n + 1);
      onFoldersUpdated?.();
      setSaveNotice(`Saved "${saved.name}" into ${saved.category} / ${saved.subCategory} & enabled!`);
    } catch (err) {
      setSaveNotice(err instanceof Error ? err.message : 'Save failed');
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1.08fr_1fr] gap-4 flex-1 min-h-0 h-full max-w-[1440px] w-full mx-auto">
      {/* LEFT: Stick-Man Action Sandbox */}
      <div className="flex flex-col rounded-[26px] border border-zinc-200/80 dark:border-white/15 bg-white/80 dark:bg-[#141722]/75 backdrop-blur-xl overflow-hidden shadow-sm min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/70 dark:border-white/10 px-4 py-2.5 bg-white/70 dark:bg-black/20 shrink-0">
          <div className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-100">
            <Wrench className="h-4 w-4 text-amber-500 dark:text-[#F5CE4E]" />
            Asset Lab &amp; Action Sandbox
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] p-0.5 text-[10px] font-semibold">
              {(
                [
                  ['studio', 'No BG (Clean)', 'Clean slate silhouette backdrop for maximum clarity'],
                  ['checker', 'Grid', 'Checkerboard studio calibration grid'],
                  ['mood', 'Mood BG', 'Preview live atmospheric forest mood lighting'],
                ] as const
              ).map(([mode, lbl, tip]) => (
                <WarmTooltip key={mode} content={tip} side="bottom">
                  <button
                    type="button"
                    onClick={() => setBgMode(mode)}
                    className={`rounded-full px-2.5 py-0.5 transition-colors ${
                      bgMode === mode
                        ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                        : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {lbl}
                  </button>
                </WarmTooltip>
              ))}
            </div>

            <WarmTooltip content={showAnchors ? 'Hide rig anchor markings' : 'Show rig anchor crosshairs'} side="bottom">
              <button
                type="button"
                onClick={() => setShowAnchors((v) => !v)}
                aria-label="Show or hide anchor markings"
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                  showAnchors
                    ? 'border-[#F5CE4E] bg-[#F5CE4E]/20 text-amber-800 dark:text-[#F5CE4E]'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-500'
                }`}
              >
                {showAnchors ? <Crosshair className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                {showAnchors ? 'Markings On' : 'Markings Hidden'}
              </button>
            </WarmTooltip>

            <WarmTooltip content="Toggle mount dummy rig (saddleWorld / bridleWorld)" side="bottom">
              <button
                type="button"
                onClick={() => setShowHorseRig((v) => !v)}
                className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                  showHorseRig
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-500'
                }`}
              >
                Horse Rig
              </button>
            </WarmTooltip>

            <WarmTooltip content={hideDummy ? 'Show stick-figure reference dummy' : 'Hide stick-figure dummy (for standalone Characters or BGs)'} side="bottom">
              <button
                type="button"
                onClick={() => setHideDummy((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                  !hideDummy
                    ? 'border-sky-400 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-500'
                }`}
              >
                <User className="h-3 w-3" />
                {hideDummy ? 'Dummy Off' : 'Dummy On'}
              </button>
            </WarmTooltip>
          </div>
        </div>

        {/* Clean High-Contrast Sandbox Canvas */}
        <div className="flex-1 min-h-0 overflow-hidden p-3.5 flex items-center justify-center bg-zinc-950/35">
          <div className="relative h-full max-h-full w-full max-w-[640px] aspect-[16/10] overflow-hidden rounded-[20px] border border-zinc-200 dark:border-white/15 bg-[#0d1018] shadow-xl">
            <canvas
              ref={canvasRef}
              width={640}
              height={400}
              className="block h-full w-full object-contain"
            />
          </div>
        </div>

        {/* Dummy Action Controls + Costumes */}
        <div className="border-t border-zinc-200/80 dark:border-white/10 p-3.5 bg-white dark:bg-[#181B24] space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['idle', 'Idle', 'Standing test pose'],
                  ['walk', 'Walk', 'Walking stride cycle'],
                  ['trot', 'Trot', 'Brisk trotting cycle'],
                  ['aim', 'Aim', 'Two-hand weapon/tool aim stance'],
                ] as const
              ).map(([actId, label, tip]) => (
                <WarmTooltip key={actId} content={tip} side="top">
                  <button
                    type="button"
                    onClick={() => setAction(actId)}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-all ${
                      action === actId
                        ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                        : 'border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <Footprints className="h-3 w-3" />
                    {label}
                  </button>
                </WarmTooltip>
              ))}
              <WarmTooltip content="Trigger muzzle recoil impulse + SFX gunshot sound" side="top">
                <button
                  type="button"
                  onClick={triggerFire}
                  className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-500 shadow-sm"
                >
                  <Flame className="h-3.5 w-3.5" />
                  Fire / Recoil
                </button>
              </WarmTooltip>
            </div>

            {bgMode === 'mood' && (
              <WarmTooltip content="Cycle forest mood lighting preset" side="top">
                <button
                  type="button"
                  onClick={() => {
                    const moods = Object.keys(MOOD_PRESETS) as MoodId[];
                    setMood(moods[(moods.indexOf(mood) + 1) % moods.length]);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[#F5CE4E]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#F5CE4E]" />
                  {mood}
                </button>
              </WarmTooltip>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-zinc-100 dark:border-white/5">
            <WarmTooltip content="Switch stick-figure color palette skin" side="top">
              <div className="flex items-center gap-2">
                <Palette className="h-3.5 w-3.5 text-zinc-400" />
                <select
                  value={activeSkinId}
                  onChange={(e) => onChangeSkin(e.target.value)}
                  className="rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] px-3 py-1 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  {CHARACTER_SKINS.map((sk) => (
                    <option key={sk.id} value={sk.id}>
                      Skin: {sk.label}
                    </option>
                  ))}
                </select>
              </div>
            </WarmTooltip>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {[
                ['Hat', testHat, setTestHat],
                ['Scarf', testScarf, setTestScarf],
                ['Backpack', testBackpack, setTestBackpack],
              ].map(([lbl, val, setter]) => (
                <WarmTooltip key={lbl as string} content={`Toggle ${lbl as string} test costume`} side="top">
                  <button
                    type="button"
                    onClick={() => (setter as (fn: (v: boolean) => boolean) => void)((v) => !v)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      val
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                        : 'border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-500'
                    }`}
                  >
                    {lbl as string}
                  </button>
                </WarmTooltip>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT: Asset Builder + Direct Code Paste-In + Folder & Sub-Category Creator */}
      <div className="flex flex-col rounded-[26px] border border-zinc-200/80 dark:border-white/15 bg-white/80 dark:bg-[#141722]/75 backdrop-blur-xl overflow-hidden shadow-sm min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/70 dark:border-white/10 px-4 py-2.5 bg-white/70 dark:bg-black/20 shrink-0">
          <div className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-100">
            <Code2 className="h-4 w-4 text-amber-500 dark:text-[#F5CE4E]" />
            Asset Code Editor
          </div>
          <div className="flex items-center gap-1.5">
            <WarmTooltip content="Start a blank new custom asset (clears current form)" side="bottom">
              <button
                type="button"
                onClick={handleStartNewAsset}
                className="inline-flex items-center gap-1 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] px-3 py-1 text-[11px] font-bold text-white dark:text-[#0A0B0E] hover:opacity-90 shadow-sm"
              >
                <Plus className="h-3 w-3" />
                New Asset
              </button>
            </WarmTooltip>

            {builtInKind ? (
              <WarmTooltip content="Switch preview to the pasted <canvas> code below" side="bottom">
                <button
                  type="button"
                  onClick={() => setBuiltInKind(undefined)}
                  className="rounded-full border border-[#F5CE4E]/45 bg-[#F5CE4E]/15 px-2.5 py-1 text-[10.5px] font-semibold text-amber-800 dark:text-[#F5CE4E]"
                >
                  Use Pasted Code
                </button>
              </WarmTooltip>
            ) : (
              <WarmTooltip content="Preview built-in Ranger Shotgun alignment" side="bottom">
                <button
                  type="button"
                  onClick={() => setBuiltInKind('shotgun')}
                  className="rounded-full border border-zinc-200 dark:border-white/15 px-2.5 py-1 text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-300"
                >
                  Built-In Sample
                </button>
              </WarmTooltip>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 min-h-0">
          {/* Asset Type (Role) Switcher: Equipment | Character | Background | Overlay */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Asset Type
              </span>
              <span className="font-mono text-[10px] text-zinc-400">
                {ROLE_TEMPLATES[assetRole].scopeHint}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1 rounded-2xl border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] p-1">
              {(['equipment', 'character', 'background', 'overlay'] as const).map((r) => (
                <WarmTooltip
                  key={r}
                  content={`Create or paste a custom ${ROLE_TEMPLATES[r].label} <canvas> script`}
                  side="top"
                  className="flex"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectAssetRole(r)}
                    className={`w-full rounded-xl py-1 text-[11px] font-semibold transition-all ${
                      assetRole === r
                        ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E] shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    {ROLE_TEMPLATES[r].label}
                  </button>
                </WarmTooltip>
              ))}
            </div>
          </div>

          {codeError && (
            <div className="flex items-start gap-2 rounded-2xl border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/15 px-3 py-1.5 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span className="font-mono text-[11px]">{codeError}</span>
            </div>
          )}

          <textarea
            rows={6}
            value={drawCode}
            onChange={(e) => {
              setBuiltInKind(undefined);
              setDrawCode(e.target.value);
            }}
            spellCheck={false}
            placeholder="Paste raw HTML5 <canvas> drawing code using `ctx`..."
            className="w-full rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300 focus:border-[#F5CE4E] focus:outline-none"
          />

          {assetRole === 'equipment' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                  World Anchor
                </label>
                <select
                  value={anchor}
                  onChange={(e) => setAnchor(e.target.value as AnchorPointName)}
                  className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#11131A] px-2.5 py-1.5 text-xs font-mono text-zinc-800 dark:text-zinc-200"
                >
                  {ANCHOR_OPTIONS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                  Grip Type
                </label>
                <select
                  value={gripType}
                  onChange={(e) => setGripType(e.target.value as GripType)}
                  className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#11131A] px-2.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200"
                >
                  {GRIP_OPTIONS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-2.5">
            <div>
              <div className="flex justify-between text-[10px] font-mono">
                <span>Offset X</span>
                <span className="text-[#F5CE4E]">{offsetX}</span>
              </div>
              <input type="range" min={-60} max={60} step={1} value={offsetX} onChange={(e) => setOffsetX(Number(e.target.value))} className="w-full accent-[#F5CE4E]" />
            </div>
            <div>
              <div className="flex justify-between text-[10px] font-mono">
                <span>Offset Y</span>
                <span className="text-[#F5CE4E]">{offsetY}</span>
              </div>
              <input type="range" min={-60} max={60} step={1} value={offsetY} onChange={(e) => setOffsetY(Number(e.target.value))} className="w-full accent-[#F5CE4E]" />
            </div>
            <div>
              <div className="flex justify-between text-[10px] font-mono">
                <span>Scale</span>
                <span className="text-[#F5CE4E]">{scaleMult.toFixed(2)}</span>
              </div>
              <input type="range" min={0.3} max={2.5} step={0.05} value={scaleMult} onChange={(e) => setScaleMult(Number(e.target.value))} className="w-full accent-[#F5CE4E]" />
            </div>
            <div>
              <div className="flex justify-between text-[10px] font-mono">
                <span>Rotate</span>
                <span className="text-[#F5CE4E]">{rotationDeg}&deg;</span>
              </div>
              <input type="range" min={-180} max={180} step={2} value={rotationDeg} onChange={(e) => setRotationDeg(Number(e.target.value))} className="w-full accent-[#F5CE4E]" />
            </div>
          </div>

          {/* Asset Name, Category (+ New Folder), Sub-Category (+ New Sub), Tags */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-2.5 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Asset Name (e.g. Flare Gun)"
                className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#090B10] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:border-[#F5CE4E] focus:outline-none"
              />
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="Tags (comma-separated)"
                className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#090B10] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:border-[#F5CE4E] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {/* Category Selector + New Category Toggle */}
              <div className="space-y-1">
                <div className="flex items-center gap-1">
                  <select
                    value={category}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setCategory(nextCat);
                      const subs = folderStruct.subCategoriesByCategory[nextCat] || [];
                      if (subs.length > 0 && !subs.includes(subCategory)) {
                        setSubCategory(subs[0]);
                      }
                    }}
                    aria-label="Asset Category"
                    className="flex-1 min-w-0 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#090B10] px-2.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200"
                  >
                    {folderStruct.categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <WarmTooltip content="Create a new Category Folder" side="top">
                    <button
                      type="button"
                      onClick={() => setCreatingCat((v) => !v)}
                      aria-label="New Category"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#090B10] text-zinc-600 dark:text-[#F5CE4E] hover:border-[#F5CE4E]"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                    </button>
                  </WarmTooltip>
                </div>
                {creatingCat && (
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={newCatInput}
                      onChange={(e) => setNewCatInput(e.target.value)}
                      placeholder="New Category..."
                      className="flex-1 min-w-0 rounded-lg border border-[#F5CE4E]/50 bg-white dark:bg-[#090B10] px-2 py-1 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={handleCreateInlineCat}
                      className="rounded-lg bg-[#F5CE4E] px-2 py-1 text-[10.5px] font-bold text-[#0A0B0E]"
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>

              {/* Sub-Category Selector + New Sub-Category Toggle */}
              <div className="space-y-1">
                <div className="flex items-center gap-1">
                  <select
                    value={subCategory}
                    onChange={(e) => setSubCategory(e.target.value)}
                    aria-label="Asset Sub-Category"
                    className="flex-1 min-w-0 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#090B10] px-2.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200"
                  >
                    {subCategoriesForActiveCat.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <WarmTooltip content={`Create a new Sub-Category inside ${category}`} side="top">
                    <button
                      type="button"
                      onClick={() => setCreatingSub((v) => !v)}
                      aria-label="New Sub-Category"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#090B10] text-zinc-600 dark:text-emerald-400 hover:border-emerald-400"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </WarmTooltip>
                </div>
                {creatingSub && (
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={newSubInput}
                      onChange={(e) => setNewSubInput(e.target.value)}
                      placeholder="New Sub-Category..."
                      className="flex-1 min-w-0 rounded-lg border border-emerald-400/50 bg-white dark:bg-[#090B10] px-2 py-1 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={handleCreateInlineSub}
                      className="rounded-lg bg-emerald-500 px-2 py-1 text-[10.5px] font-bold text-white"
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>
            </div>

            {saveNotice && (
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-300">
                <Check className="h-3.5 w-3.5" />
                <span>{saveNotice}</span>
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-zinc-200/80 dark:border-white/10 p-3 bg-white dark:bg-[#181B24] shrink-0">
          <WarmTooltip
            content={
              !name.trim()
                ? 'Enter an Asset Name above before saving'
                : `Save custom asset into ${category} → ${subCategory} & enable on stage`
            }
            side="top"
            className="block w-full"
          >
            <button
              type="button"
              disabled={!name.trim() || !drawCode.trim() || Boolean(codeError)}
              onClick={handleSave}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] px-4 py-2 text-xs font-bold text-white dark:text-[#0A0B0E] hover:opacity-90 disabled:opacity-45 shadow-sm"
            >
              <Save className="h-3.5 w-3.5" />
              Save as Asset in Folder Library
            </button>
          </WarmTooltip>
        </div>
      </div>
    </div>
  );
}
