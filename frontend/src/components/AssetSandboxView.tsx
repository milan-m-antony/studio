import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Crosshair,
  Download,
  EyeOff,
  Flame,
  FolderPlus,
  Footprints,
  ImagePlus,
  Loader2,
  Maximize2,
  Palette,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  ScanSearch,
  Send,
  Sparkles,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { Sandbox3DCanvas, type Sandbox3DHandle, type Scene3DPreset } from './Sandbox3DCanvas';
import {
  analyzeUploadedImageForForge,
  appendDatasetRecord,
  detectAssetMetadataWithAI,
  discoverOllamaModels,
  forgeEquipmentWithAI,
  forgeImageToVectorCodeWithAI,
  prepareUploadedImageForVision,
  surgicalPatchAssetErrorWithAI,
  type UploadedImageDetection,
  type UploadedImageInfo,
} from '../procedural/director/ollamaDirector.js';
import {
  buildAssetChatPrompt,
  selectAndAnalyzeStarredReferences,
} from '../procedural/director/assetPromptBuilder.js';
import type { StudioSettings } from '../types';
import {
  autoFixDrawCodeError,
  CHARACTER_SKINS,
  compileCustomDrawCode,
  createCustomFolder,
  extractActionsFromDrawCode,
  getFolderStructure,
  PUPPET_ACTION_GROUPS,
  PUPPET_ACTION_LIBRARY,
  PUPPET_BEARD_PRESETS,
  PUPPET_BROW_PRESETS,
  PUPPET_EYE_PRESETS,
  PUPPET_HAIR_STYLES,
  PUPPET_HATS,
  PUPPET_OUTFITS,
  PUPPET_VIEW_ANGLES,
  sanitizeCustomDrawCode,
  type AnchorPointName,
  type AssetRole,
  type GripType,
  type StudioAsset,
} from '../procedural/assets/assetRegistry.js';
import { ProceduralSfxEngine } from '../procedural/engine/sfx.js';
import { renderSandboxDummy } from '../procedural/engine/timeline.js';
import { MOOD_PRESETS, type MoodId } from '../procedural/state/moods.js';
import { LatticeLoader } from './LatticeLoader';
import { WarmTooltip } from './WarmTooltip';

interface Props {
  initialAsset?: StudioAsset | null;
  catalog?: StudioAsset[];
  activeSkinId: string;
  settings?: StudioSettings;
  onChangeSkin: (skinId: string) => void;
  onSaveAsset: (assetInput: Partial<StudioAsset> & { name: string; drawCode: string }) => StudioAsset;
  onEnableInScene: (assetId: string) => void;
  onFoldersUpdated?: () => void;
}

const ROLE_TEMPLATES: Record<
  AssetRole,
  {
    label: string;
    category: string;
    subCategory: string;
    anchor: AnchorPointName;
    gripType: GripType;
    scopeHint: string;
  }
> = {
  equipment: {
    label: 'Equipment',
    category: 'Props',
    subCategory: 'World Props',
    anchor: 'groundWorld',
    gripType: 'ground_prop',
    scopeHint: 'Vars: ctx, scale, t, anchors, recoilPulse, state (flipX-safe)',
  },
  character: {
    label: 'Character',
    category: 'Characters',
    subCategory: 'Heroes',
    anchor: 'groundWorld',
    gripType: 'companion',
    scopeHint: 'Vars: ctx, scale, t, groundY, action (transparent CanvasTexture, origin 0,0 = feet)',
  },
  background: {
    label: 'Background',
    category: 'Backgrounds',
    subCategory: 'Forests',
    anchor: 'groundWorld',
    gripType: 'ground_prop',
    scopeHint: 'Vars: ctx, width, height, groundY, camX, t, scale, action (#1d4ed8 Blueprint / Set)',
  },
  overlay: {
    label: 'Overlay / FX',
    category: 'Effects',
    subCategory: 'Weather',
    anchor: 'groundWorld',
    gripType: 'ground_prop',
    scopeHint: 'Vars: ctx, width, height, groundY, t, scale, action (keep y < 1440 safe)',
  },
};

function findRoleSeedAsset(role: AssetRole, catalog: StudioAsset[]): StudioAsset | null {
  if (!Array.isArray(catalog) || catalog.length === 0) return null;
  if (role === 'equipment') {
    return (
      catalog.find((a) => a.id === 'prop_wooden_ladder' || /wooden ladder/i.test(a.name)) ||
      catalog.find((a) => (a.assetRole || 'equipment') === 'equipment') ||
      null
    );
  }
  if (role === 'character') {
    return (
      catalog.find((a) => a.assetRole === 'character' && a.drawCode) ||
      catalog.find((a) => a.assetRole === 'character') ||
      null
    );
  }
  if (role === 'background') {
    return (
      catalog.find((a) => a.id === 'bg_forest' || /forest night/i.test(a.name)) ||
      catalog.find((a) => a.assetRole === 'background') ||
      null
    );
  }
  return (
    catalog.find((a) => a.id === 'fx_rain' || /cinematic rain/i.test(a.name)) ||
    catalog.find((a) => a.assetRole === 'overlay') ||
    null
  );
}

const ANCHOR_OPTIONS: AnchorPointName[] = [
  'primaryGrip',
  'supportGrip',
  'muzzlePoint',
  'handWorld',
  'headWorld',
  'torsoWorld',
  'hipWorld',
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
  settings,
  onChangeSkin,
  onSaveAsset,
  onEnableInScene,
  onFoldersUpdated,
}: Props) {
  const [action, setAction] = useState<string>('idle');
  const [mood, setMood] = useState<MoodId>('forest_calm');
  const [bgMode, setBgMode] = useState<'studio' | 'checker' | 'mood'>('studio');
  const [showAnchors, setShowAnchors] = useState(false);
  const [hideDummy, setHideDummy] = useState(true);
  const [testHat, setTestHat] = useState(false);
  const [testScarf, setTestScarf] = useState(false);
  const [testBackpack, setTestBackpack] = useState(false);
  const [sandboxViewAngle, setSandboxViewAngle] = useState<'front' | 'three_quarter' | 'side' | 'back'>('front');
  const [sandboxOutfit, setSandboxOutfit] = useState<string>('default');
  const [sandboxHat, setSandboxHat] = useState<string>('none');
  const [sandboxHair, setSandboxHair] = useState<string>('short');
  const [sandboxHairColor, setSandboxHairColor] = useState<string>('#292524');
  const [sandboxBeard, setSandboxBeard] = useState<string>('none');
  const [sandboxEyeStyle, setSandboxEyeStyle] = useState<string>('normal');
  const [sandboxEyeColor, setSandboxEyeColor] = useState<string>('#1c1917');
  const [sandboxBrowStyle, setSandboxBrowStyle] = useState<string>('neutral');
  const [sandboxEquipment, setSandboxEquipment] = useState<string>('');
  const [sandboxCustomHeadId, setSandboxCustomHeadId] = useState<string>('');
  const [sandboxCustomTorsoId, setSandboxCustomTorsoId] = useState<string>('');
  const [sandboxCustomHipId, setSandboxCustomHipId] = useState<string>('');
  const [sandboxCustomHandId, setSandboxCustomHandId] = useState<string>('');
  const [composerMode, setComposerMode] = useState<boolean>(false);
  const [actionGroupTab, setActionGroupTab] = useState<'locomotion' | 'postures' | 'gestures' | 'props'>('locomotion');

  const [editingId, setEditingId] = useState<string>('');
  const [assetRole, setAssetRole] = useState<AssetRole>('equipment');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('Props');
  const [subCategory, setSubCategory] = useState('World Props');
  const [tagsText, setTagsText] = useState('equipment');
  const [anchor, setAnchor] = useState<AnchorPointName>('groundWorld');
  const [gripType, setGripType] = useState<GripType>('ground_prop');
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [scaleMult, setScaleMult] = useState(1.0);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [drawCode, setDrawCode] = useState('');
  const [drawCode3D, setDrawCode3D] = useState('');
  const [isBlankNewAsset, setIsBlankNewAsset] = useState(true);
  const [custom3dActive, setCustom3dActive] = useState(false);
  const [editorCodeMode, setEditorCodeMode] = useState<'2d' | '3d'>('2d');
  const [builtInKind, setBuiltInKind] = useState<string | undefined>(undefined);

  const [folderTick, setFolderTick] = useState(0);
  const [creatingCat, setCreatingCat] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [creatingSub, setCreatingSub] = useState(false);
  const [newSubInput, setNewSubInput] = useState('');
  const [draftFolders, setDraftFolders] = useState<Record<string, string[]>>({});
  const [pendingDraft, setPendingDraft] = useState(false);
  const [detectingMetadata, setDetectingMetadata] = useState(false);
  const draftBackupRef = useRef<{
    name: string;
    description: string;
    assetRole: AssetRole;
    category: string;
    subCategory: string;
    tagsText: string;
    anchor: AnchorPointName;
    gripType: GripType;
  } | null>(null);

  const [saveNotice, setSaveNotice] = useState('');
  const [codeError, setCodeError] = useState('');
  const [sandboxSilhouette, setSandboxSilhouette] = useState(false);
  const [rightPanelTab, setRightPanelTab] = useState<'editor' | 'rig'>('editor');
  const [sandboxWarmLight, setSandboxWarmLight] = useState(false);
  const [sandboxEyebrow, setSandboxEyebrow] = useState(0);
  const [sandboxDroop, setSandboxDroop] = useState(0);
  const [sandboxSlump, setSandboxSlump] = useState(0);
  const [view3D, setView3D] = useState(false);
  const [scene3dPreset, setScene3dPreset] = useState<Scene3DPreset>('clean');
  const [autoSpin3D, setAutoSpin3D] = useState(false);
  const [render3dMs, setRender3dMs] = useState<number | null>(null);
  const [downloadingGlb, setDownloadingGlb] = useState(false);
  const [sandboxModalOpen, setSandboxModalOpen] = useState(false);
  const threeRef = useRef<Sandbox3DHandle | null>(null);
  const modalThreeRef = useRef<Sandbox3DHandle | null>(null);
  const modalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const nativeFsActiveRef = useRef(false);

  // Two-Pass Vision Image-to-Cutout Generator State in Sandbox
  const [visionImage, setVisionImage] = useState<UploadedImageInfo | null>(null);
  const [visionBlueprint, setVisionBlueprint] = useState<UploadedImageDetection | null>(null);
  const [blueprintOpen, setBlueprintOpen] = useState(true);
  const [visionPromptNote, setVisionPromptNote] = useState('');
  const [visionStage, setVisionStage] = useState<'idle' | 'pass1' | 'pass2' | 'edit'>('idle');
  const [visionStatus, setVisionStatus] = useState('');
  const visionFileInputRef = useRef<HTMLInputElement | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 640, h: 400 });
  const recoilRef = useRef(0);

  useEffect(() => {
    const el = canvasBoxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const sync = () => {
      const w = Math.max(240, Math.round(el.clientWidth));
      const h = Math.max(180, Math.round(el.clientHeight));
      setCanvasSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const sfxRef = useRef<ProceduralSfxEngine | null>(null);
  if (!sfxRef.current) sfxRef.current = new ProceduralSfxEngine();

  const folderStruct = useMemo(() => {
    const base = getFolderStructure(catalog.length ? catalog : null);
    const categories = Array.from(new Set([...base.categories, ...Object.keys(draftFolders)]));
    const subCategoriesByCategory: Record<string, string[]> = { ...base.subCategoriesByCategory };
    for (const [dCat, dSubs] of Object.entries(draftFolders)) {
      subCategoriesByCategory[dCat] = Array.from(new Set([...(subCategoriesByCategory[dCat] || []), ...dSubs]));
    }
    return { ...base, categories, subCategoriesByCategory };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, folderTick, draftFolders]);

  const subCategoriesForActiveCat = useMemo(() => {
    const subs = folderStruct.subCategoriesByCategory[category] || [];
    return Array.from(new Set([...subs, subCategory].filter(Boolean)));
  }, [folderStruct, category, subCategory]);

  const loadSeedAssetIntoEditor = (seed: StudioAsset | null, fallbackRole: AssetRole) => {
    const tpl = ROLE_TEMPLATES[fallbackRole];
    let savedTf: { offsetX?: number; offsetY?: number; scale?: number; rotationDeg?: number } | null = null;
    if (seed && typeof window !== 'undefined') {
      try {
        const tfMap = JSON.parse(window.localStorage.getItem('studio_sandbox_transforms_v1') || '{}');
        savedTf = tfMap[seed.id] || tfMap[seed.name] || null;
      } catch {
        savedTf = null;
      }
    }
    if (!seed) {
      setIsBlankNewAsset(true);
      setEditingId('');
      setAssetRole(fallbackRole);
      setHideDummy(true);
      setName('');
      setDescription('');
      setCategory(tpl.category);
      setSubCategory(tpl.subCategory);
      setTagsText(fallbackRole);
      setAnchor(tpl.anchor);
      setGripType(tpl.gripType);
      setOffsetX(0);
      setOffsetY(0);
      setScaleMult(1);
      setRotationDeg(0);
      setBuiltInKind(undefined);
      setDrawCode('');
      setDrawCode3D('');
      setCustom3dActive(false);
      setAction('idle');
      setSaveNotice('');
      return;
    }
    const role: AssetRole = seed.assetRole || fallbackRole;
    setIsBlankNewAsset(false);
    setEditingId(seed.id || '');
    setAssetRole(role);
    setHideDummy(true);
    setName(seed.name || '');
    setDescription(seed.description || '');
    setCategory(seed.category || ROLE_TEMPLATES[role].category);
    setSubCategory(seed.subCategory || ROLE_TEMPLATES[role].subCategory);
    setTagsText((seed.tags || []).join(', '));
    setAnchor((seed.anchor as AnchorPointName) || ROLE_TEMPLATES[role].anchor);
    setGripType((seed.gripType as GripType) || ROLE_TEMPLATES[role].gripType);
    setOffsetX(savedTf?.offsetX ?? seed.transform?.offsetX ?? 0);
    setOffsetY(savedTf?.offsetY ?? seed.transform?.offsetY ?? 0);
    setScaleMult(savedTf?.scale ?? seed.transform?.scale ?? 1);
    setRotationDeg(savedTf?.rotationDeg ?? seed.transform?.rotationDeg ?? 0);
    setBuiltInKind(seed.builtInKind);
    const pc = (seed.puppetConfig && typeof seed.puppetConfig === 'object' ? seed.puppetConfig : null) as Record<string, unknown> | null;
    if (pc) {
      setComposerMode(true);
      setRightPanelTab('rig');
      setHideDummy(false);
      if (typeof pc.outfit === 'string') setSandboxOutfit(pc.outfit);
      if (typeof pc.hat === 'string') setSandboxHat(pc.hat);
      if (typeof pc.hair === 'string') setSandboxHair(pc.hair);
      if (typeof pc.hairColor === 'string') setSandboxHairColor(pc.hairColor);
      if (typeof pc.beard === 'string') setSandboxBeard(pc.beard);
      if (typeof pc.eyeStyle === 'string') setSandboxEyeStyle(pc.eyeStyle);
      if (typeof pc.eyeColor === 'string') setSandboxEyeColor(pc.eyeColor);
      if (typeof pc.browStyle === 'string') setSandboxBrowStyle(pc.browStyle);
      if (typeof pc.equipment === 'string') setSandboxEquipment(pc.equipment);
      if (typeof pc.customHeadAssetId === 'string') setSandboxCustomHeadId(pc.customHeadAssetId);
      if (typeof pc.customTorsoAssetId === 'string') setSandboxCustomTorsoId(pc.customTorsoAssetId);
      if (typeof pc.customHipAssetId === 'string') setSandboxCustomHipId(pc.customHipAssetId);
      if (typeof pc.customHandAssetId === 'string') setSandboxCustomHandId(pc.customHandAssetId);
      if (typeof pc.viewAngle === 'string') setSandboxViewAngle(pc.viewAngle as 'front' | 'three_quarter' | 'side' | 'back');
    } else {
      setComposerMode(false);
    }
    setDrawCode(seed.drawCode && seed.drawCode.trim() ? seed.drawCode : '');
    const seed3d = typeof seed.drawCode3D === 'string' ? seed.drawCode3D : '';
    setDrawCode3D(seed3d);
    setCustom3dActive(Boolean(seed3d.trim()));
    const seedActs = seed.supportedActions?.length
      ? seed.supportedActions
      : extractActionsFromDrawCode(seed.drawCode || '');
    setAction(seedActs[0] ? seedActs[0].toLowerCase() : 'idle');
    setSaveNotice('');
  };

  useEffect(() => {
    if (initialAsset) {
      loadSeedAssetIntoEditor(initialAsset, initialAsset.assetRole || 'equipment');
      return;
    }
    if (typeof window !== 'undefined') {
      try {
        const rawDraft = window.localStorage.getItem('studio_sandbox_draft_v1');
        if (rawDraft) {
          const d = JSON.parse(rawDraft);
          if (d && typeof d === 'object' && (d.drawCode || d.drawCode3D || d.builtInKind)) {
            setEditingId(d.editingId || '');
            setAssetRole(d.assetRole || 'equipment');
            setName(d.name || '');
            setCategory(d.category || ROLE_TEMPLATES[d.assetRole as AssetRole || 'equipment'].category);
            setSubCategory(d.subCategory || ROLE_TEMPLATES[d.assetRole as AssetRole || 'equipment'].subCategory);
            setTagsText(d.tagsText || '');
            setAnchor(d.anchor || 'primaryGrip');
            setGripType(d.gripType || 'single_hand');
            setOffsetX(Number(d.offsetX) || 0);
            setOffsetY(Number(d.offsetY) || 0);
            setScaleMult(Number(d.scaleMult) > 0 ? Number(d.scaleMult) : 1);
            setRotationDeg(Number(d.rotationDeg) || 0);
            setBuiltInKind(d.builtInKind || undefined);
            setDrawCode(d.drawCode || '');
            const draft3d = typeof d.drawCode3D === 'string' ? d.drawCode3D : '';
            setDrawCode3D(draft3d);
            setCustom3dActive(Boolean(draft3d.trim()));
            return;
          }
        }
      } catch {
        // ignore invalid draft
      }
    }
    const defaultSeed = findRoleSeedAsset('equipment', catalog);
    if (defaultSeed) {
      loadSeedAssetIntoEditor(defaultSeed, 'equipment');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAsset]);

  // Auto-persist Sandbox edits & transform preferences across refreshes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        'studio_sandbox_draft_v1',
        JSON.stringify({
          editingId,
          assetRole,
          name,
          category,
          subCategory,
          tagsText,
          anchor,
          gripType,
          offsetX,
          offsetY,
          scaleMult,
          rotationDeg,
          builtInKind,
          drawCode,
          drawCode3D,
          custom3dActive,
        })
      );
      const tfKey = editingId || name;
      if (tfKey) {
        const tfMap = JSON.parse(window.localStorage.getItem('studio_sandbox_transforms_v1') || '{}');
        tfMap[tfKey] = { offsetX, offsetY, scale: scaleMult, rotationDeg };
        window.localStorage.setItem('studio_sandbox_transforms_v1', JSON.stringify(tfMap));
      }
    } catch {
      // ignore quota errors
    }
  }, [editingId, assetRole, name, category, subCategory, tagsText, anchor, gripType, offsetX, offsetY, scaleMult, rotationDeg, builtInKind, drawCode, drawCode3D, custom3dActive]);

  const handleSelectAssetRole = (nextRole: AssetRole) => {
    if (isBlankNewAsset || (!editingId && !drawCode.trim() && !drawCode3D.trim())) {
      const tpl = ROLE_TEMPLATES[nextRole];
      setIsBlankNewAsset(true);
      setAssetRole(nextRole);
      setEditingId('');
      setBuiltInKind(undefined);
      setHideDummy(true);
      setCategory(tpl.category);
      setSubCategory(tpl.subCategory);
      setTagsText(nextRole);
      setAnchor(tpl.anchor);
      setGripType(tpl.gripType);
      setDrawCode('');
      setDrawCode3D('');
      setCustom3dActive(false);
      setAction('idle');
      setSaveNotice(`Blank ${tpl.label} workspace ready — paste code, upload image, or use AI Forge.`);
      return;
    }
    const seed = findRoleSeedAsset(nextRole, catalog);
    loadSeedAssetIntoEditor(seed, nextRole);
  };

  const handleStartNewAsset = () => {
    const tpl = ROLE_TEMPLATES[assetRole];
    setIsBlankNewAsset(true);
    setEditingId('');
    setBuiltInKind(undefined);
    setHideDummy(true);
    setName('');
    setDescription('');
    setTagsText(assetRole);
    setCategory(tpl.category);
    setSubCategory(tpl.subCategory);
    setAnchor(tpl.anchor);
    setGripType(tpl.gripType);
    setOffsetX(0);
    setOffsetY(0);
    setScaleMult(1.0);
    setRotationDeg(0);
    setCodeError('');
    setAction('idle');
    setDrawCode('');
    setDrawCode3D('');
    setCustom3dActive(false);
    try {
      window.localStorage.removeItem('studio_sandbox_draft_v1');
    } catch {
      // ignore storage errors
    }
    setSaveNotice(`Blank ${tpl.label} workspace ready — paste code, upload image, or use AI Forge.`);
  };

  const handleCreateInlineCat = () => {
    const val = newCatInput.trim();
    if (!val) return;
    if (!draftBackupRef.current) {
      draftBackupRef.current = { name, description, assetRole, category, subCategory, tagsText, anchor, gripType };
    }
    setDraftFolders((prev) => ({
      ...prev,
      [val]: Array.from(new Set([...(prev[val] || []), 'General'])),
    }));
    setCategory(val);
    setSubCategory('General');
    setNewCatInput('');
    setCreatingCat(false);
    setPendingDraft(true);
    setSaveNotice(`Draft category "${val}" ready — click Approve & Save to persist.`);
  };

  const handleCreateInlineSub = () => {
    const val = newSubInput.trim();
    if (!val) return;
    if (!draftBackupRef.current) {
      draftBackupRef.current = { name, description, assetRole, category, subCategory, tagsText, anchor, gripType };
    }
    setDraftFolders((prev) => ({
      ...prev,
      [category]: Array.from(new Set([...(prev[category] || []), val])),
    }));
    setSubCategory(val);
    setNewSubInput('');
    setCreatingSub(false);
    setPendingDraft(true);
    setSaveNotice(`Draft sub-category "${val}" ready — click Approve & Save to persist.`);
  };

  const handleDetectFromCode = async () => {
    const code = String(drawCode || '');
    if (!code.trim() || detectingMetadata) return;
    if (!draftBackupRef.current) {
      draftBackupRef.current = { name, description, assetRole, category, subCategory, tagsText, anchor, gripType };
    }
    setDetectingMetadata(true);
    try {
      const readTag = (tag: string) => {
        const m = code.match(new RegExp(`(?:^|\\n)\\s*(?://|\\*)?\\s*@${tag}(?:\\s*:\\s*|\\s+)([^\\r\\n]+)`, 'i'));
        return m ? m[1].replace(/\*\/\s*$/, '').trim() : '';
      };
      const tagName = readTag('name');
      const tagRole = readTag('role').toLowerCase();
      const tagCat = readTag('category');
      const tagSub = readTag('subCategory');
      const tagAnchor = readTag('anchor');
      const tagGrip = readTag('gripType');
      const tagTags = readTag('tags');
      const tagDescription = readTag('description');

      // Scan non-directive comment lines so // @actions:, // @format:, // [part:...] are NEVER captured as Name
      let commentTitle = '';
      for (const rawLine of code.split(/\r?\n/).slice(0, 20)) {
        const m = rawLine.match(/^\s*\/\/\s*(.+)$/);
        if (!m) continue;
        const txt = m[1].trim();
        if (!txt || /^[@\[=*#\-\d]/.test(txt) || /^variables in scope/i.test(txt)) continue;
        const cleaned = txt
          .replace(/\(.*?\)/g, '')
          .replace(/procedural|canvas|asset|blueprint|overlay\s*\/\s*fx/gi, '')
          .replace(/\s{2,}/g, ' ')
          .trim();
        if (cleaned.length >= 3 && cleaned.length <= 56) {
          commentTitle = cleaned;
          break;
        }
      }

      const lowerAll = code.toLowerCase();
      const keywordSubjectMatch = lowerAll.match(
        /\b(monkey|primate|chimp|gorilla|wolf|deer|stag|panda|bear|frog|toad|owl|eagle|bird|dragon|wyvern|fox|lion|tiger|dog|cat|horse|knight|warrior|ranger|wizard|mage|ghost|golem|sword|katana|axe|hammer|mjolnir|bow|rifle|shotgun|staff|wand|motorcycle|motorbike|bicycle|scooter|car|boat|ship|lantern|campfire|torch|crown|helmet|hat|scarf|cape|rain|snow|fireflies|embers)\b/i
      );
      const keywordSubject = keywordSubjectMatch
        ? keywordSubjectMatch[1].charAt(0).toUpperCase() + keywordSubjectMatch[1].slice(1).toLowerCase()
        : '';

      const fallbackName = tagName || commentTitle || keywordSubject || name || 'Custom Cutout Asset';
      const lower = `${fallbackName} ${code.slice(0, 1800)}`.toLowerCase();
      const hasLayerBounds = /\bwidth\b/.test(code) && /\bheight\b/.test(code) && !/\/\/\s*\[part:/i.test(code);
      const hasFx = /\b(rain|snow|ember|sparkle|firefly|fog|mist|particle|weather|lightning|overlay)\b/i.test(lower);
      const hasParts = /\/\/\s*\[part:|leg_far|arm_far|torso/i.test(code);

      let nextRole: AssetRole = assetRole;
      if (tagRole === 'equipment' || tagRole === 'character' || tagRole === 'background' || tagRole === 'overlay') {
        nextRole = tagRole;
      } else if (hasLayerBounds) {
        nextRole = hasFx ? 'overlay' : 'background';
      } else if (hasParts) {
        nextRole = 'character';
      }

      let nextCat = tagCat;
      let nextSub = tagSub;
      let nextAnchor: AnchorPointName = (tagAnchor as AnchorPointName) || anchor;
      let nextGrip: GripType = (tagGrip as GripType) || gripType;

      if (!nextCat) {
        if (nextRole === 'overlay') {
          nextCat = 'Effects';
          nextSub = nextSub || (/\b(rain|snow|storm|wind)\b/i.test(lower) ? 'Weather' : 'Atmosphere');
          nextAnchor = 'groundWorld';
          nextGrip = 'ground_prop';
        } else if (nextRole === 'background') {
          nextCat = /\b(world|city|village|dungeon|market)\b/i.test(lower) ? 'Worlds' : 'Backgrounds';
          nextSub = nextSub || 'Environments';
          nextAnchor = 'groundWorld';
          nextGrip = 'ground_prop';
        } else if (nextRole === 'character') {
          if (/\b(monkey|primate|chimp|gorilla|wolf|deer|panda|frog|owl|bird|dog|cat|bear|dragon|animal|tail)\b/i.test(lower)) {
            nextCat = 'Animals';
            nextSub = nextSub || (/\b(monkey|primate|chimp|gorilla)\b/i.test(lower) ? 'Primates' : 'Creatures');
          } else if (/\b(ghost|beast|monster|golem|spirit|npc|villager)\b/i.test(lower)) {
            nextCat = 'NPCs';
            nextSub = nextSub || 'NPCs';
          } else {
            nextCat = 'Characters';
            nextSub = nextSub || 'Heroes';
          }
          nextAnchor = 'groundWorld';
          nextGrip = 'companion';
        } else if (/\b(sword|blade|axe|hammer|mjolnir|dagger|gun|rifle|bow|staff|wand|weapon)\b/i.test(lower)) {
          nextCat = 'Weapons';
          nextSub = nextSub || (/\b(gun|rifle|pistol|shotgun|blaster)\b/i.test(lower) ? 'Firearms' : 'Melee & Magic');
          nextAnchor = tagAnchor ? (tagAnchor as AnchorPointName) : 'primaryGrip';
          nextGrip = /\b(gun|rifle|shotgun)\b/i.test(lower) ? 'two_hand_rifle' : 'single_hand';
        } else if (/\b(bike|motorcycle|2\s*wheeler|scooter|car|boat|ship|vehicle)\b/i.test(lower)) {
          nextCat = 'Vehicles';
          nextSub = nextSub || (/\b(bike|motorcycle|scooter|2\s*wheeler)\b/i.test(lower) ? '2 Wheelers' : 'Vehicles');
          nextAnchor = 'groundWorld';
          nextGrip = 'ground_prop';
        } else if (/\b(hat|crown|helmet|scarf|cape|armor|costume)\b/i.test(lower)) {
          nextCat = 'Costumes';
          nextSub = nextSub || (/\b(hat|crown|helmet)\b/i.test(lower) ? 'Headwear' : 'Outerwear');
          nextAnchor = /\b(hat|crown|helmet)\b/i.test(lower) ? 'headWorld' : 'torsoWorld';
          nextGrip = 'ground_prop';
        } else if (/\b(lantern|lamp|torch|campfire|candle|fire)\b/i.test(lower)) {
          nextCat = 'Lighting';
          nextSub = nextSub || 'Lamps & Fires';
          nextAnchor = /\b(lantern|torch)\b/i.test(lower) ? 'handWorld' : 'groundWorld';
          nextGrip = 'single_hand';
        } else {
          nextCat = 'Props';
          nextSub = nextSub || 'World Props';
          nextAnchor = 'groundWorld';
          nextGrip = 'ground_prop';
        }
      }

      let finalName = fallbackName;
      let finalRole: AssetRole = nextRole;
      let finalCat = nextCat;
      let finalSub = nextSub || 'General';
      let finalAnchor: AnchorPointName = nextAnchor;
      let finalGrip: GripType = nextGrip;
      let finalTags = tagTags
        ? tagTags
        : Array.from(
            new Set([
              finalName.toLowerCase(),
              finalCat.toLowerCase(),
              finalSub.toLowerCase(),
              finalRole,
              ...extractActionsFromDrawCode(code).map((a) => a.toLowerCase()),
            ].filter(Boolean))
          ).join(', ');
      let finalDesc =
        tagDescription ||
        `${finalName} (${finalCat} / ${finalSub}) Cutout vector asset.`;

      // If no explicit @name tag, try AI code inspection for higher accuracy
      if (!tagName) {
        const aiCfg = await getAiCfg();
        const aiMeta = await detectAssetMetadataWithAI(code, aiCfg);
        if (aiMeta?.name && !/^@/.test(aiMeta.name)) {
          finalName = aiMeta.name;
          finalRole = aiMeta.assetRole || finalRole;
          finalCat = aiMeta.category || finalCat;
          finalSub = aiMeta.subCategory || finalSub;
          finalAnchor = (aiMeta.anchor as AnchorPointName) || finalAnchor;
          finalGrip = (aiMeta.gripType as GripType) || finalGrip;
          if (aiMeta.tags?.length) {
            finalTags = Array.from(
              new Set([
                ...aiMeta.tags,
                ...extractActionsFromDrawCode(code).map((a) => a.toLowerCase()),
              ])
            ).join(', ');
          }
          if (aiMeta.description) {
            finalDesc = aiMeta.description;
          }
        }
      }

      if (finalCat && !folderStruct.categories.includes(finalCat)) {
        setDraftFolders((prev) => ({
          ...prev,
          [finalCat]: Array.from(new Set([...(prev[finalCat] || []), finalSub])),
        }));
      } else if (finalCat && finalSub && !(folderStruct.subCategoriesByCategory[finalCat] || []).includes(finalSub)) {
        setDraftFolders((prev) => ({
          ...prev,
          [finalCat]: Array.from(new Set([...(prev[finalCat] || []), finalSub])),
        }));
      }

      setAssetRole(finalRole);
      setName(finalName);
      setDescription(finalDesc);
      setCategory(finalCat);
      setSubCategory(finalSub);
      setAnchor(finalAnchor);
      setGripType(finalGrip);
      setTagsText(finalTags);
      setPendingDraft(true);
      setSaveNotice(`Detected "${finalName}" (${finalCat} / ${finalSub}) — review fields and click Approve & Save or Discard.`);
    } finally {
      setDetectingMetadata(false);
    }
  };

  const handleDiscardDraft = () => {
    const bak = draftBackupRef.current;
    if (bak) {
      setName(bak.name);
      setDescription(bak.description);
      setAssetRole(bak.assetRole);
      setCategory(bak.category);
      setSubCategory(bak.subCategory);
      setTagsText(bak.tagsText);
      setAnchor(bak.anchor);
      setGripType(bak.gripType);
    }
    draftBackupRef.current = null;
    setDraftFolders({});
    setPendingDraft(false);
    setCreatingCat(false);
    setCreatingSub(false);
    setSaveNotice('Discarded unapproved form edits.');
  };

  const compileCheck = useMemo(() => {
    if (builtInKind) return { fn: null, error: '' };
    if (!drawCode.trim()) return { fn: null, error: '' };
    return compileCustomDrawCode(drawCode);
  }, [drawCode, builtInKind]);

  const codeActions = useMemo(() => {
    if (builtInKind && !drawCode3D.trim()) return initialAsset?.supportedActions || [];
    const extracted = extractActionsFromDrawCode(drawCode);
    const extracted3d = drawCode3D.trim() ? extractActionsFromDrawCode(drawCode3D) : [];
    return Array.from(new Set([...extracted, ...extracted3d]));
  }, [drawCode, drawCode3D, builtInKind, initialAsset]);

  const composedPuppetConfig = useMemo(
    () => ({
      role: 'custom',
      outfit: sandboxOutfit,
      hat: sandboxHat,
      hair: sandboxHair,
      hairColor: sandboxHairColor,
      beard: sandboxBeard,
      eyeStyle: sandboxEyeStyle,
      eyeColor: sandboxEyeColor,
      browStyle: sandboxBrowStyle,
      equipment: sandboxEquipment,
      customHeadAssetId: sandboxCustomHeadId,
      customTorsoAssetId: sandboxCustomTorsoId,
      customHipAssetId: sandboxCustomHipId,
      customHandAssetId: sandboxCustomHandId,
      viewAngle: sandboxViewAngle,
    }),
    [
      sandboxOutfit,
      sandboxHat,
      sandboxHair,
      sandboxHairColor,
      sandboxBeard,
      sandboxEyeStyle,
      sandboxEyeColor,
      sandboxBrowStyle,
      sandboxEquipment,
      sandboxCustomHeadId,
      sandboxCustomTorsoId,
      sandboxCustomHipId,
      sandboxCustomHandId,
      sandboxViewAngle,
    ]
  );

  const customHeadEquipOptions = useMemo(
    () => (catalog || []).filter((a) => (a.assetRole || 'equipment') === 'equipment' && a.anchor === 'headWorld' && Boolean(a.drawCode)),
    [catalog]
  );
  const customTorsoEquipOptions = useMemo(
    () => (catalog || []).filter((a) => (a.assetRole || 'equipment') === 'equipment' && a.anchor === 'torsoWorld' && Boolean(a.drawCode)),
    [catalog]
  );
  const customHipEquipOptions = useMemo(
    () => (catalog || []).filter((a) => (a.assetRole || 'equipment') === 'equipment' && a.anchor === 'hipWorld' && Boolean(a.drawCode)),
    [catalog]
  );
  const customHandEquipOptions = useMemo(
    () =>
      (catalog || []).filter(
        (a) =>
          (a.assetRole || 'equipment') === 'equipment' &&
          (a.anchor === 'primaryGrip' || a.anchor === 'supportGrip' || a.anchor === 'handWorld') &&
          Boolean(a.drawCode)
      ),
    [catalog]
  );

  const basePreviewAsset: StudioAsset = useMemo(
    () => ({
      id: editingId || 'sandbox_preview',
      name: name || `New ${ROLE_TEMPLATES[assetRole].label}`,
      assetRole,
      category,
      subCategory,
      tags: tagsText.split(',').map((t) => t.trim()).filter(Boolean),
      gripType,
      anchor,
      supportedActions: composerMode ? PUPPET_ACTION_LIBRARY : codeActions,
      moods: ['forest_calm', 'horror', 'fantasy'],
      description: description.trim(),
      transform: { offsetX, offsetY, scale: scaleMult, rotationDeg },
      isCustom: !builtInKind,
      builtInKind,
      drawCode: builtInKind ? undefined : drawCode,
      ...(assetRole === 'character' && composerMode ? { puppetConfig: composedPuppetConfig } : {}),
    }),
    [editingId, name, description, assetRole, category, subCategory, tagsText, gripType, anchor, codeActions, offsetX, offsetY, scaleMult, rotationDeg, builtInKind, drawCode, composerMode, composedPuppetConfig]
  );

  const previewAsset: StudioAsset = useMemo(
    () => ({
      ...basePreviewAsset,
      drawCode3D: custom3dActive ? drawCode3D : undefined,
    }),
    [basePreviewAsset, custom3dActive, drawCode3D]
  );

  const handleToggle3DMode = (forceNext?: boolean) => {
    const next = typeof forceNext === 'boolean' ? forceNext : !view3D;
    if (next) {
      setRender3dMs(null);
      if (!drawCode3D.trim()) {
        setCustom3dActive(false);
        setCodeError('');
      }
      setView3D(true);
      setEditorCodeMode('3d');
    } else {
      setView3D(false);
      setEditorCodeMode('2d');
    }
  };

  const openSandboxFullscreen = () => {
    setSandboxModalOpen(true);
    try {
      const rootEl = document.documentElement;
      if (rootEl && typeof rootEl.requestFullscreen === 'function' && !document.fullscreenElement) {
        void rootEl
          .requestFullscreen()
          .then(() => {
            nativeFsActiveRef.current = true;
          })
          .catch(() => {
            nativeFsActiveRef.current = false;
          });
      }
    } catch {
      nativeFsActiveRef.current = false;
    }
  };

  const closeSandboxFullscreen = () => {
    setSandboxModalOpen(false);
    nativeFsActiveRef.current = false;
    try {
      if (typeof document !== 'undefined' && document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        void document.exitFullscreen().catch(() => {});
      }
    } catch {
      // ignore
    }
  };

  const [autoFixingError, setAutoFixingError] = useState(false);

  const handleAutoFixCodeError = async () => {
    if (!codeError || !drawCode.trim() || autoFixingError) return;
    setAutoFixingError(true);
    try {
      const localRes = autoFixDrawCodeError(drawCode, codeError);
      if (localRes.fixed && !localRes.remainingError) {
        setDrawCode(localRes.code);
        setCodeError('');
        sfxRef.current?.playActionTick();
        setVisionStatus(
          localRes.notes.length > 0 ? `Auto-fixed: ${localRes.notes.join(', ')}` : 'Auto-fixed error'
        );
        return;
      }
      const candidateCode = localRes.code || drawCode;
      const targetErr = localRes.remainingError || codeError;
      const cfg = await getAiCfg();
      const aiPatch = await surgicalPatchAssetErrorWithAI(candidateCode, targetErr, {
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        cloudAi: cfg.cloudAi,
      });
      if (aiPatch.fixed && aiPatch.code) {
        setDrawCode(aiPatch.code);
        setCodeError('');
        sfxRef.current?.playActionTick();
        setVisionStatus(`AI Auto-Fixed: ${aiPatch.note}`);
      } else {
        if (localRes.code !== drawCode) {
          setDrawCode(localRes.code);
        }
        setVisionStatus(aiPatch.note || 'Could not auto-fix this error automatically.');
      }
    } finally {
      setAutoFixingError(false);
    }
  };

  useEffect(() => {
    if (!sandboxModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSandboxFullscreen();
    };
    const onFsChange = () => {
      if (document.fullscreenElement) {
        nativeFsActiveRef.current = true;
      } else if (nativeFsActiveRef.current) {
        nativeFsActiveRef.current = false;
        setSandboxModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [sandboxModalOpen]);

  useEffect(() => {
    if (view3D) return;
    let raf = 0;
    const t0 = performance.now();

    const frame = (now: number) => {
      const sec = (now - t0) / 1000;
      if (recoilRef.current > 0) {
        recoilRef.current = Math.max(0, recoilRef.current - 0.06);
      }
      const drawOpts = {
        mood,
        bgMode,
        action,
        recoilPulse: recoilRef.current,
        skinId: activeSkinId,
        showAnchors,
        hideDummy,
        hasHat: testHat,
        hasScarf: testScarf,
        hasBackpack: testBackpack,
        viewAngle: sandboxViewAngle,
        outfit: sandboxOutfit,
        hat: sandboxHat,
        hair: sandboxHair,
        hairColor: sandboxHairColor,
        beard: sandboxBeard,
        eyeStyle: sandboxEyeStyle,
        eyeColor: sandboxEyeColor,
        browStyle: sandboxBrowStyle,
        equipment: sandboxEquipment,
        customHeadAssetId: sandboxCustomHeadId,
        customTorsoAssetId: sandboxCustomTorsoId,
        customHipAssetId: sandboxCustomHipId,
        customHandAssetId: sandboxCustomHandId,
        catalog,
        previewAsset,
        silhouetteMode: sandboxSilhouette,
        accentColor: '#ef4444',
        rimLightEnabled: sandboxWarmLight,
        lightSource: {
          enabled: sandboxWarmLight,
          xPct: 0.72,
          yPct: 0.35,
          color: '#fbbf24',
          radius: 0.48,
          intensity: 0.82,
          flicker: true,
        },
        emotion: {
          eyebrowTilt: sandboxEyebrow,
          headDroop: sandboxDroop,
          shoulderSlump: sandboxSlump,
          breathingPace: 1.0,
        },
      };
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d', { alpha: false });
      if (canvas && ctx) {
        const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
        const cw = Math.max(240, Math.round(canvasSize.w * dpr));
        const ch = Math.max(180, Math.round(canvasSize.h * dpr));
        if (canvas.width !== cw || canvas.height !== ch) {
          canvas.width = cw;
          canvas.height = ch;
        }
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const res = renderSandboxDummy(ctx, canvasSize.w, canvasSize.h, sec, drawOpts);
        ctx.restore();
        setCodeError(res.runtimeError || compileCheck.error);
      }

      if (sandboxModalOpen && modalCanvasRef.current) {
        const mCanvas = modalCanvasRef.current;
        const mDpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
        const mw = Math.max(
          320,
          Math.round(mCanvas.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280))
        );
        const mh = Math.max(
          240,
          Math.round(mCanvas.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 720))
        );
        const targetW = Math.round(mw * mDpr);
        const targetH = Math.round(mh * mDpr);
        if (mCanvas.width !== targetW || mCanvas.height !== targetH) {
          mCanvas.width = targetW;
          mCanvas.height = targetH;
        }
        const mCtx = mCanvas.getContext('2d', { alpha: false });
        if (mCtx) {
          mCtx.save();
          mCtx.setTransform(mDpr, 0, 0, mDpr, 0, 0);
          renderSandboxDummy(mCtx, mw, mh, sec, drawOpts);
          mCtx.restore();
        }
      }
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [view3D, sandboxModalOpen, mood, bgMode, action, activeSkinId, showAnchors, hideDummy, testHat, testScarf, testBackpack, sandboxViewAngle, sandboxOutfit, sandboxHat, sandboxHair, sandboxHairColor, sandboxBeard, sandboxEyeStyle, sandboxEyeColor, sandboxBrowStyle, sandboxEquipment, sandboxCustomHeadId, sandboxCustomTorsoId, sandboxCustomHipId, sandboxCustomHandId, catalog, previewAsset, compileCheck.error, canvasSize, sandboxSilhouette, sandboxWarmLight, sandboxEyebrow, sandboxDroop, sandboxSlump]);

  const handleDownloadGlb = async (preferModal = false, format: 'glb' | 'gltf' = 'glb') => {
    const handle = preferModal && modalThreeRef.current ? modalThreeRef.current : threeRef.current;
    if (!handle || downloadingGlb) return;
    setDownloadingGlb(true);
    try {
      if (format === 'gltf') {
        await handle.exportGltf();
        setSaveNotice(`Exported "${name || 'studio-asset'}.gltf" (readable ASCII glTF 2.0 JSON).`);
      } else {
        await handle.exportGlb();
        setSaveNotice(
          `Exported "${name || 'studio-asset'}.glb" binary 3D model (open in Blender, Windows 3D Viewer, or glTF Viewer — opening binary .glb in Notepad shows Chinese symbols; use .GLTF for readable JSON).`
        );
      }
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : `Could not export .${format.toUpperCase()} file.`);
    } finally {
      setDownloadingGlb(false);
    }
  };

  const triggerFire = () => {
    setAction('fire');
    recoilRef.current = 1.0;
    sfxRef.current?.playToolShot(mood);
  };

  const applyManagedTransformToCode = (
    raw: string,
    ox: number,
    oy: number,
    sc: number,
    rot: number
  ) => {
    const stripped = raw
      .replace(/^\/\/\s*@transform:[^\r\n]*[\r\n]+ctx\.save\(\);[^\r\n]*[\r\n]+/, '')
      .replace(/[\r\n]+ctx\.restore\(\);\s*\/\/\s*@end-transform\s*$/, '');
    if (ox === 0 && oy === 0 && Math.abs(sc - 1) < 0.001 && rot === 0) {
      return stripped;
    }
    const radStr = ((rot * Math.PI) / 180).toFixed(4);
    return `// @transform: offsetX=${ox}, offsetY=${oy}, scale=${sc.toFixed(2)}, rotate=${rot}\nctx.save(); ctx.translate(${ox} * scale, ${oy} * scale); ctx.rotate(${radStr}); ctx.scale(${sc.toFixed(2)}, ${sc.toFixed(2)});\n${stripped}\nctx.restore(); // @end-transform`;
  };

  const handleTransformChange = (ox: number, oy: number, sc: number, rot: number) => {
    setOffsetX(ox);
    setOffsetY(oy);
    setScaleMult(sc);
    setRotationDeg(rot);
    if (!builtInKind && drawCode.trim()) {
      setDrawCode((prev) => applyManagedTransformToCode(prev, ox, oy, sc, rot));
    }
  };

  const handleSave = () => {
    setSaveNotice('');
    try {
      if (category.trim()) {
        createCustomFolder(category.trim(), subCategory.trim() || 'General');
      }
      const saved = onSaveAsset({
        id: editingId || undefined,
        isCustom: !builtInKind,
        assetRole,
        name: name.trim(),
        description: description.trim() || `${name.trim()} (${category} / ${subCategory}) custom Cutout vector asset.`,
        category,
        subCategory,
        tags: tagsText
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
        gripType,
        anchor,
        supportedActions: composerMode ? PUPPET_ACTION_LIBRARY : codeActions,
        transform: { offsetX, offsetY, scale: scaleMult, rotationDeg },
        drawCode: builtInKind ? '' : drawCode,
        drawCode3D: drawCode3D.trim() ? drawCode3D : undefined,
        ...(assetRole === 'character' && composerMode ? { puppetConfig: composedPuppetConfig } : {}),
      });
      setEditingId(saved.id);
      setBuiltInKind(saved.builtInKind);
      setDraftFolders({});
      setPendingDraft(false);
      draftBackupRef.current = null;
      onEnableInScene(saved.id);
      setFolderTick((n) => n + 1);
      onFoldersUpdated?.();
      sfxRef.current?.playSaveChime();
      setSaveNotice(`Saved "${saved.name}" into ${saved.category} / ${saved.subCategory} & enabled!`);
      if (!codeError && drawCode.trim()) {
        void appendDatasetRecord({
          kind: 'sandbox_asset',
          prompt: visionPromptNote.trim() || visionBlueprint?.subjectName || saved.name,
          blueprint: visionBlueprint || {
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
    } catch (err) {
      setSaveNotice(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const getAiCfg = async () => {
    const cloudAi =
      settings?.providers?.cloud_ai?.enabled && settings?.providers?.cloud_ai?.api_key?.trim()
        ? {
            provider: settings.providers.cloud_ai.provider || 'gemini',
            apiKey: settings.providers.cloud_ai.api_key.trim(),
            model: settings.providers.cloud_ai.model,
            baseUrl: settings.providers.cloud_ai.base_url,
          }
        : undefined;
    const baseUrl = settings?.providers?.ollama?.base_url || 'http://localhost:11434';
    let model = settings?.providers?.ollama?.discovered_models?.[0] || '';
    if (!cloudAi && !model) {
      const disc = await discoverOllamaModels(baseUrl, 1200).catch(() => ({ online: false, models: [] as string[] }));
      model = disc.models?.[0] || '';
    }
    return { cloudAi, baseUrl, model };
  };

  const applyForgedToEditor = (
    forged: {
      name?: string;
      assetRole?: string;
      category?: string;
      subCategory?: string;
      anchor?: string;
      gripType?: string;
      tags?: string[];
      drawCode?: string;
      supportedActions?: string[];
    },
    det?: UploadedImageDetection | null
  ) => {
    setBuiltInKind(undefined);
    setAssetRole((forged.assetRole as AssetRole) || det?.assetRole || assetRole);
    if (forged.name) setName(forged.name);
    if (forged.category) setCategory(forged.category);
    if (forged.subCategory) setSubCategory(forged.subCategory);
    if (forged.anchor) setAnchor(forged.anchor as AnchorPointName);
    if (forged.gripType) setGripType(forged.gripType as GripType);
    if (forged.tags?.length) setTagsText(forged.tags.join(', '));
    if (forged.drawCode) {
      const cleaned = sanitizeCustomDrawCode(forged.drawCode).code || forged.drawCode;
      setDrawCode(cleaned);
      const extracted = extractActionsFromDrawCode(cleaned);
      const nextActions =
        extracted.length > 0
          ? extracted
          : forged.supportedActions?.length
          ? forged.supportedActions
          : det?.tailoredActions || [];
      if (nextActions.length > 0) {
        setAction(nextActions[0].toLowerCase());
      }
      setVisionStatus(
        `Ready: "${forged.name || name || 'Custom Asset'}" (${det?.subjectCategory || forged.assetRole || assetRole} · ${nextActions.length} actions)`
      );
    }
  };

  const handleSandboxVisionUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    sfxRef.current?.playUploadSnap();
    setVisionStage('pass1');
    setVisionStatus('');
    try {
      const info = await prepareUploadedImageForVision(file, 1024);
      setVisionImage(info);
      const cfg = await getAiCfg();
      const detected = await analyzeUploadedImageForForge(info, {
        userPrompt: visionPromptNote.trim(),
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        cloudAi: cfg.cloudAi,
      });
      setVisionBlueprint(detected);
      setBlueprintOpen(true);
      sfxRef.current?.playPassDetect();
      setVisionStage('pass2');
      const forged = await forgeImageToVectorCodeWithAI(info, detected, visionPromptNote.trim(), {
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        assetRole: detected.assetRole,
        cloudAi: cfg.cloudAi,
      });
      if (forged && forged.drawCode) {
        setEditingId('');
        applyForgedToEditor(forged, detected);
        sfxRef.current?.playAiComplete(false);
      } else {
        sfxRef.current?.playAiComplete(true);
        setVisionStatus(forged?.error || 'Could not synthesize Cutout vector code.');
      }
    } catch (err) {
      sfxRef.current?.playAiComplete(true);
      setVisionStatus(err instanceof Error ? err.message : 'Vision synthesis failed.');
    } finally {
      setVisionStage('idle');
    }
  };

  const handleSandboxAiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const note = visionPromptNote.trim();
    if ((!note && !visionImage) || visionStage !== 'idle') return;
    sfxRef.current?.unlock();
    setVisionStage(visionImage ? 'pass2' : 'edit');
    setVisionStatus('');
    try {
      const cfg = await getAiCfg();
      const hasExistingCode = Boolean(drawCode.trim());
      const prevBp = hasExistingCode
        ? {
            name: name.trim() || visionBlueprint?.subjectName || 'Custom Asset',
            assetRole,
            category,
            subCategory,
            anchor,
            gripType,
            tags: tagsText.split(',').map((t) => t.trim()).filter(Boolean),
            description: visionBlueprint?.description || '',
            reasoning: '',
            drawCode,
            source: 'fallback' as const,
          }
        : null;

      if (visionImage?.dataUrl) {
        const forged = await forgeImageToVectorCodeWithAI(visionImage, visionBlueprint, note, {
          baseUrl: cfg.baseUrl,
          model: cfg.model,
          assetRole: visionBlueprint?.assetRole || assetRole,
          previousBlueprint: prevBp,
          cloudAi: cfg.cloudAi,
        });
        if (forged && forged.drawCode) {
          applyForgedToEditor(forged, visionBlueprint);
          sfxRef.current?.playAiComplete(false);
          if (note) setVisionPromptNote('');
        } else {
          sfxRef.current?.playAiComplete(true);
          setVisionStatus(forged?.error || 'Could not refine Cutout vector code.');
        }
      } else {
        const forged = await forgeEquipmentWithAI(note, {
          baseUrl: cfg.baseUrl,
          model: cfg.model,
          assetRole,
          previousBlueprint: prevBp,
          cloudAi: cfg.cloudAi,
        });
        if (!forged.error && forged.drawCode) {
          applyForgedToEditor(forged, null);
          sfxRef.current?.playAiComplete(false);
          setVisionPromptNote('');
        } else {
          sfxRef.current?.playAiComplete(true);
          setVisionStatus(forged.error || 'Could not apply AI edit.');
        }
      }
    } catch (err) {
      sfxRef.current?.playAiComplete(true);
      setVisionStatus(err instanceof Error ? err.message : 'AI edit failed.');
    } finally {
      setVisionStage('idle');
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1.08fr_1fr] gap-4 flex-1 min-h-0 h-full max-w-[1440px] w-full mx-auto">
      {/* LEFT: Cutout Puppet Action Sandbox */}
      <div className="flex flex-col rounded-[26px] border border-zinc-200/80 dark:border-white/15 bg-white/80 dark:bg-[#141722]/75 backdrop-blur-xl overflow-hidden shadow-sm min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/70 dark:border-white/10 px-4 py-2.5 bg-white/70 dark:bg-black/20 shrink-0">
          <div className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-100">
            <Wrench className="h-4 w-4 text-amber-500 dark:text-[#F5CE4E]" />
            Asset Lab &amp; Action Sandbox
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {!view3D ? (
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
            ) : (
              <div className="inline-flex items-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] p-0.5 text-[10px] font-semibold">
                {(
                  [
                    ['clean', 'No BG (Clean)', 'Model only — hides floor base, grid & fog'],
                    ['grid', 'Grid', '3D studio floor pedestal & calibration grid'],
                    ['mood', 'Mood BG', 'Atmospheric 3D lighting & fog matching mood'],
                  ] as const
                ).map(([preset, lbl, tip]) => (
                  <WarmTooltip key={preset} content={tip} side="bottom">
                    <button
                      type="button"
                      onClick={() => setScene3dPreset(preset)}
                      className={`rounded-full px-2.5 py-0.5 transition-colors ${
                        scene3dPreset === preset
                          ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                          : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      {lbl}
                    </button>
                  </WarmTooltip>
                ))}
              </div>
            )}

            <WarmTooltip
              content={
                view3D
                  ? showAnchors
                    ? 'Hide 3D floor grid, turntable ring & axes gizmo'
                    : 'Show 3D floor grid, turntable ring & axes gizmo'
                  : showAnchors
                  ? 'Hide rig anchor crosshairs'
                  : 'Show rig anchor crosshairs'
              }
              side="bottom"
            >
              <button
                type="button"
                onClick={() => setShowAnchors((v) => !v)}
                aria-label="Show or hide socket anchors"
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                  showAnchors
                    ? 'border-[#F5CE4E] bg-[#F5CE4E]/20 text-amber-800 dark:text-[#F5CE4E]'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-500'
                }`}
              >
                {showAnchors ? <Crosshair className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                {view3D
                  ? showAnchors
                    ? '3D Grid On'
                    : '3D Grid Off'
                  : showAnchors
                  ? 'Sockets On'
                  : 'Sockets Hidden'}
              </button>
            </WarmTooltip>

            {!view3D && assetRole === 'equipment' && (
              <WarmTooltip content={hideDummy ? 'Puppet On: preview equipment fitted onto the Base Modular Puppet sockets across actions & angles' : 'Hide Base Modular Puppet rig'} side="bottom">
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
                  {hideDummy ? 'Puppet Off' : 'Puppet On'}
                </button>
              </WarmTooltip>
            )}

            {!view3D && assetRole === 'character' && (
              <WarmTooltip content="Mix & match Eyes, Hair, Beard, Hat, Outfit & Library Equipment into a new reusable Character" side="bottom">
                <button
                  type="button"
                  onClick={() => {
                    const next = !composerMode;
                    setComposerMode(next);
                    setRightPanelTab(next ? 'rig' : 'editor');
                    if (next) {
                      setIsBlankNewAsset(false);
                      setBuiltInKind(undefined);
                      if (!drawCode.trim()) {
                        setDrawCode(`// @format: cutout_vector\n// @actions: ${PUPPET_ACTION_LIBRARY.join(', ')}\n// Composed Modular Character Puppet — wardrobe & custom equipment bindings stored in puppetConfig`);
                      }
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                    composerMode
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-500'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  {composerMode ? 'Composer Active' : 'Compose Character'}
                </button>
              </WarmTooltip>
            )}

            {assetRole !== 'background' && assetRole !== 'overlay' && (
              <WarmTooltip
                content={
                  view3D
                    ? 'Switch back to Cutout Vector Sandbox'
                    : 'Preview asset as interactive 3D WebGL model (~0.2s)'
                }
                side="bottom"
              >
                <button
                  type="button"
                  onClick={() => handleToggle3DMode()}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold transition-colors ${
                    view3D
                      ? 'border-[#F5CE4E] bg-[#F5CE4E] text-[#0A0B0E]'
                      : 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-[#F5CE4E] hover:bg-amber-500/25'
                  }`}
                >
                  <Box className="h-3 w-3" />
                  {view3D
                    ? `3D Active${render3dMs !== null ? ` (${render3dMs}ms)` : ''}`
                    : '3D Mesh Preview'}
                </button>
              </WarmTooltip>
            )}

            <WarmTooltip content="Open Fullscreen Viewer (or double-click canvas)" side="bottom">
              <button
                type="button"
                onClick={openSandboxFullscreen}
                aria-label="Fullscreen Sandbox Viewer"
                className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E] hover:text-[#F5CE4E] transition-colors"
              >
                <Maximize2 className="h-3 w-3" />
              </button>
            </WarmTooltip>
          </div>
        </div>

        {/* Clean High-Contrast Full-Fit Sandbox Viewport (Default 2D or Real Three.js 3D) */}
        <div className="flex-1 min-h-[260px] overflow-hidden p-3 flex items-stretch justify-stretch bg-zinc-950/35">
          <div
            ref={canvasBoxRef}
            onDoubleClick={() => {
              if (!view3D) openSandboxFullscreen();
            }}
            className="relative h-full w-full overflow-hidden rounded-[20px] border border-zinc-200 dark:border-white/15 bg-[#0d1018] shadow-xl select-none"
          >
            {view3D && assetRole !== 'background' && assetRole !== 'overlay' ? (
              <>
                <Sandbox3DCanvas
                  ref={threeRef}
                  previewAsset={previewAsset}
                  action={action}
                  recoilPulse={recoilRef.current}
                  autoSpin={autoSpin3D}
                  showMarkings={showAnchors}
                  scaleMultiplier={scaleMult}
                  scenePreset={scene3dPreset}
                  mood={mood}
                  custom3dActive={custom3dActive}
                  onRenderTiming={(ms) => setRender3dMs(ms)}
                  onError={(errMsg) => setCodeError(errMsg)}
                />
                <div className="pointer-events-none absolute top-2.5 right-3 flex items-center gap-1.5 rounded-full border border-white/10 bg-black/60 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-semibold text-zinc-200">
                  <RotateCw className={`h-3 w-3 text-[#F5CE4E] ${autoSpin3D ? 'animate-spin' : ''}`} />
                  <span>3D Orbit · Drag to Rotate · Scroll to Zoom</span>
                </div>
              </>
            ) : (
              <canvas
                ref={canvasRef}
                className="block h-full w-full"
              />
            )}
          </div>
        </div>

        {/* Context-Aware Action Controls + Costumes */}
        {(() => {
          const isLayer = assetRole === 'background' || assetRole === 'overlay';
          const equipText = `${name} ${tagsText} ${subCategory}`.toLowerCase();
          const isMelee =
            !isLayer &&
            assetRole === 'equipment' &&
            /\b(sword|blade|katana|dagger|axe|spear|saber|knife|scythe|hammer|mace|staff|wand)\b/.test(equipText);
          const isFirearm =
            !isLayer &&
            !isMelee &&
            assetRole === 'equipment' &&
            (builtInKind === 'shotgun' ||
              builtInKind === 'longbow' ||
              gripType === 'two_hand_rifle' ||
              /\b(gun|rifle|pistol|shotgun|blaster|carbine|smg|sniper|revolver|cannon|firearm|bow|crossbow)\b/.test(equipText));
          const isWeapon = isFirearm;

          const actionButtons: Array<readonly [string, string, string]> = codeActions
            .filter((lbl) => lbl.toLowerCase() !== 'fire')
            .map((lbl) => [lbl.toLowerCase(), lbl, `Asset action: ${lbl}`] as const);

          return (
            <div className="border-t border-zinc-200/80 dark:border-white/10 p-3.5 bg-white dark:bg-[#181B24] space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {actionButtons.length === 0 && !isWeapon ? (
                    <span className="rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] px-3 py-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Static Asset (No Actions)
                    </span>
                  ) : (
                    actionButtons.map(([actId, label, tip]) => (
                    <WarmTooltip key={actId} content={tip} side="top">
                      <button
                        type="button"
                        onClick={() => {
                          sfxRef.current?.playActionTick();
                          setAction(actId);
                          if (actId === 'shoot' || actId === 'fire') {
                            recoilRef.current = 1.0;
                          }
                        }}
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
                    ))
                  )}
                  {isWeapon && (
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
                  )}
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

              {view3D && !isLayer && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10.5px]">
                  <span className="font-bold text-amber-700 dark:text-[#F5CE4E] inline-flex items-center gap-1">
                    <Box className="h-3.5 w-3.5" />
                    3D Studio View
                  </span>
                  {render3dMs !== null && (
                    <span className="rounded-full bg-black/25 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                      Rendered in {render3dMs}ms
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => threeRef.current?.resetCamera()}
                    className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2 py-0.5 font-semibold text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset Cam
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoSpin3D((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold transition-colors ${
                      autoSpin3D
                        ? 'border-[#F5CE4E] bg-[#F5CE4E] text-[#0A0B0E]'
                        : 'border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E]'
                    }`}
                  >
                    <RotateCw className={`h-3 w-3 ${autoSpin3D ? 'animate-spin' : ''}`} />
                    {autoSpin3D ? 'Stop Spin' : 'Auto-Spin'}
                  </button>
                  <WarmTooltip content="Switch back to Cutout Vector preview" side="top">
                    <button
                      type="button"
                      onClick={() => handleToggle3DMode(false)}
                      className="rounded-full border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2.5 py-0.5 font-semibold text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E]"
                    >
                      Back to Cutout
                    </button>
                  </WarmTooltip>
                  <WarmTooltip content="Download binary .GLB 3D model for Blender, Windows 3D Viewer, Unity, or Godot (do not open in Notepad)" side="top">
                    <button
                      type="button"
                      disabled={downloadingGlb}
                      onClick={() => void handleDownloadGlb(false, 'glb')}
                      className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-600 hover:bg-emerald-500 px-3 py-0.5 font-bold text-white shadow-sm disabled:opacity-50"
                    >
                      {downloadingGlb ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                      Download .GLB
                    </button>
                  </WarmTooltip>
                  <WarmTooltip content="Download readable UTF-8 .GLTF JSON 3D file (human-readable text + works in 3D tools)" side="top">
                    <button
                      type="button"
                      disabled={downloadingGlb}
                      onClick={() => void handleDownloadGlb(false, 'gltf')}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-500/45 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300 disabled:opacity-50"
                    >
                      <Download className="h-3 w-3" />
                      .GLTF
                    </button>
                  </WarmTooltip>
                </div>
              )}

              {(!hideDummy || assetRole === 'character') && !isLayer && (
                <div className="space-y-2 pt-1.5 border-t border-zinc-100 dark:border-white/5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] p-0.5 text-[10.5px] font-bold">
                      {PUPPET_VIEW_ANGLES.map((ang) => {
                        const lbl = ang === 'three_quarter' ? '3/4' : ang.charAt(0).toUpperCase() + ang.slice(1);
                        return (
                          <button
                            key={ang}
                            type="button"
                            onClick={() => {
                              sfxRef.current?.playActionTick();
                              setSandboxViewAngle(ang as 'front' | 'three_quarter' | 'side' | 'back');
                            }}
                            className={`rounded-full px-2.5 py-0.5 transition-colors ${
                              sandboxViewAngle === ang
                                ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRightPanelTab((tab) => (tab === 'rig' ? 'editor' : 'rig'));
                        }}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold transition-colors ${
                          rightPanelTab === 'rig'
                            ? 'border-[#F5CE4E] bg-[#F5CE4E] text-[#0A0B0E]'
                            : 'border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E]'
                        }`}
                      >
                        <Palette className="h-3 w-3" />
                        {rightPanelTab === 'rig' ? 'Rig Open (Right)' : 'Rig & Customize'}
                      </button>

                      {assetRole === 'character' && composerMode && (
                        <button
                          type="button"
                          onClick={() => {
                            const charTitle =
                              name.trim() ||
                              `Custom ${sandboxOutfit.replace(/_/g, ' ')} Character`;
                            if (!name.trim()) setName(charTitle);
                            const actionHeader = `// @format: cutout_vector\n// @actions: ${PUPPET_ACTION_LIBRARY.join(', ')}\n// Composed Modular Character Puppet`;
                            const saved = onSaveAsset({
                              isCustom: true,
                              assetRole: 'character',
                              name: charTitle,
                              description:
                                description.trim() ||
                                `Composed Multi-Angle Character (${sandboxOutfit}, ${sandboxHat}, ${sandboxHair}, ${sandboxBeard})`,
                              category: category || 'Characters',
                              subCategory: subCategory || 'Composed',
                              tags: ['character', 'composed', 'cutout', sandboxOutfit, sandboxHat].filter(Boolean),
                              gripType: 'companion',
                              anchor: 'groundWorld',
                              supportedActions: PUPPET_ACTION_LIBRARY,
                              transform: { offsetX: 0, offsetY: 0, scale: scaleMult, rotationDeg: 0 },
                              drawCode: drawCode.trim() || actionHeader,
                              puppetConfig: composedPuppetConfig,
                            });
                            setEditingId(saved.id);
                            onEnableInScene(saved.id);
                            sfxRef.current?.playAiComplete(false);
                            setSaveNotice(`Saved "${saved.name}" as New Character into Library!`);
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-600 hover:bg-emerald-500 px-3 py-0.5 text-[10.5px] font-bold text-white shadow-sm"
                        >
                          <Save className="h-3 w-3" />
                          Save as New Character
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* RIGHT: Asset Builder + Direct Code Paste-In + Folder & Sub-Category Creator */}
      <div className="flex flex-col rounded-[26px] border border-zinc-200/80 dark:border-white/15 bg-white/80 dark:bg-[#141722]/75 backdrop-blur-xl overflow-hidden shadow-sm min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/70 dark:border-white/10 px-4 py-2.5 bg-white/70 dark:bg-black/20 shrink-0">
          <div className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setRightPanelTab('editor')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition-colors ${
                rightPanelTab === 'editor'
                  ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <Code2 className="h-3 w-3" />
              Code &amp; Forge
            </button>
            <button
              type="button"
              onClick={() => {
                setRightPanelTab('rig');
              }}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition-colors ${
                rightPanelTab === 'rig'
                  ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <Palette className="h-3 w-3" />
              Rig &amp; Customize
            </button>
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

            <WarmTooltip
              content={`Copy a role-tailored Cutout + Lit 3D AI chat prompt for ${ROLE_TEMPLATES[assetRole].label}, learning from your Starred references`}
              side="bottom"
            >
              <button
                type="button"
                onClick={() => {
                  const is3dMode = editorCodeMode === '3d' || view3D;
                  const targetPrompt = buildAssetChatPrompt({
                    role: assetRole,
                    assetName: name,
                    description: visionPromptNote.trim() || description.trim(),
                    anchor,
                    gripType,
                    category,
                    subCategory,
                    catalog,
                    is3D: is3dMode,
                  });
                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    void navigator.clipboard.writeText(targetPrompt);
                  }
                  if (is3dMode) {
                    setSaveNotice(`Copied ${ROLE_TEMPLATES[assetRole].label} 3D Three.js AI Prompt — paste into any AI chat!`);
                  } else {
                    const refStats = selectAndAnalyzeStarredReferences(assetRole, { catalog });
                    setSaveNotice(
                      refStats.usedStarred
                        ? `Copied ${ROLE_TEMPLATES[assetRole].label} AI Prompt (${refStats.starredCount} Starred ref${refStats.starredCount === 1 ? '' : 's'} analyzed) — paste into any AI chat!`
                        : `Copied ${ROLE_TEMPLATES[assetRole].label} AI Prompt (${refStats.references.length} Library ref${refStats.references.length === 1 ? '' : 's'} analyzed) — star assets to guide style!`
                    );
                  }
                }}
                className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/15 px-2.5 py-1 text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E]/50 hover:text-[#F5CE4E]"
              >
                <Copy className="h-3 w-3" />
                Copy AI Prompt
              </button>
            </WarmTooltip>

            <WarmTooltip content={`Load ${ROLE_TEMPLATES[assetRole].label} sample from Library`} side="bottom">
              <button
                type="button"
                onClick={() => {
                  const seed = findRoleSeedAsset(assetRole, catalog);
                  loadSeedAssetIntoEditor(seed, assetRole);
                }}
                className="rounded-full border border-zinc-200 dark:border-white/15 px-2.5 py-1 text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-300 hover:border-[#F5CE4E]/50 hover:text-[#F5CE4E]"
              >
                Library Sample
              </button>
            </WarmTooltip>
          </div>
        </div>

        {rightPanelTab === 'rig' && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-0">
            <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
                  Skeleton Actions ({PUPPET_ACTION_LIBRARY.length})
                </span>
                <div className="inline-flex rounded-full border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] p-0.5 text-[10px] font-bold">
                  {(['locomotion', 'postures', 'gestures', 'props'] as const).map((grp) => (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => setActionGroupTab(grp)}
                      className={`rounded-full px-2.5 py-0.5 capitalize ${
                        actionGroupTab === grp
                          ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                          : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      {grp}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PUPPET_ACTION_GROUPS[actionGroupTab].map((actLabel) => {
                  const aid = actLabel.toLowerCase();
                  return (
                    <button
                      key={actLabel}
                      type="button"
                      onClick={() => {
                        sfxRef.current?.playActionTick();
                        setAction(aid);
                        if (aid === 'shoot' || aid === 'throw' || aid === 'slash') {
                          recoilRef.current = 1.0;
                        }
                      }}
                      className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                        action === aid
                          ? 'border-[#F5CE4E] bg-[#F5CE4E] text-[#0A0B0E]'
                          : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] text-zinc-700 dark:text-zinc-300 hover:border-[#F5CE4E]/60'
                      }`}
                    >
                      {actLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-3 space-y-2.5">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
                Modular Wardrobe, Face Kit &amp; Sockets
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                <select
                  aria-label="Sandbox Puppet Eyes"
                  value={sandboxEyeStyle}
                  onChange={(e) => setSandboxEyeStyle(e.target.value)}
                  className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-2.5 py-1.5 font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  {PUPPET_EYE_PRESETS.map((ey) => (
                    <option key={ey} value={ey}>
                      Eyes: {ey.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sandbox Puppet Brows"
                  value={sandboxBrowStyle}
                  onChange={(e) => setSandboxBrowStyle(e.target.value)}
                  className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-2.5 py-1.5 font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  {PUPPET_BROW_PRESETS.map((br) => (
                    <option key={br} value={br}>
                      Brows: {br}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sandbox Puppet Hair"
                  value={sandboxHair}
                  onChange={(e) => setSandboxHair(e.target.value)}
                  className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-2.5 py-1.5 font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  {PUPPET_HAIR_STYLES.map((hr) => (
                    <option key={hr} value={hr}>
                      Hair: {hr}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sandbox Puppet Beard"
                  value={sandboxBeard}
                  onChange={(e) => setSandboxBeard(e.target.value)}
                  className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-2.5 py-1.5 font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  {PUPPET_BEARD_PRESETS.map((b) => (
                    <option key={b} value={b}>
                      Beard: {b.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sandbox Puppet Hat"
                  value={sandboxCustomHeadId ? `asset:${sandboxCustomHeadId}` : sandboxHat}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v.startsWith('asset:')) {
                      setSandboxCustomHeadId(v.slice(6));
                      setSandboxHat('none');
                    } else {
                      setSandboxCustomHeadId('');
                      setSandboxHat(v);
                    }
                  }}
                  className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-2.5 py-1.5 font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  {PUPPET_HATS.map((h) => (
                    <option key={h} value={h}>
                      Hat: {h.replace(/_/g, ' ')}
                    </option>
                  ))}
                  {customHeadEquipOptions.map((eq) => (
                    <option key={eq.id} value={`asset:${eq.id}`}>
                      [Lib] {eq.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sandbox Puppet Outfit"
                  value={sandboxCustomTorsoId ? `asset:${sandboxCustomTorsoId}` : sandboxOutfit}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v.startsWith('asset:')) {
                      setSandboxCustomTorsoId(v.slice(6));
                      setSandboxOutfit('default');
                    } else {
                      setSandboxCustomTorsoId('');
                      setSandboxOutfit(v);
                    }
                  }}
                  className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-2.5 py-1.5 font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  {PUPPET_OUTFITS.map((o) => (
                    <option key={o} value={o}>
                      Outfit: {o.replace(/_/g, ' ')}
                    </option>
                  ))}
                  {customTorsoEquipOptions.map((eq) => (
                    <option key={eq.id} value={`asset:${eq.id}`}>
                      [Lib] {eq.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sandbox Puppet Hip Gear"
                  value={sandboxCustomHipId}
                  onChange={(e) => setSandboxCustomHipId(e.target.value)}
                  className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-2.5 py-1.5 font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  <option value="">Hip Socket: None</option>
                  {customHipEquipOptions.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      Hip: {eq.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sandbox Puppet Held Gear"
                  value={sandboxCustomHandId ? `asset:${sandboxCustomHandId}` : sandboxEquipment}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v.startsWith('asset:')) {
                      setSandboxCustomHandId(v.slice(6));
                      setSandboxEquipment('');
                    } else {
                      setSandboxCustomHandId('');
                      setSandboxEquipment(v);
                    }
                  }}
                  className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-2.5 py-1.5 font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  <option value="">Held: None</option>
                  {['wrench', 'blueprint_roll', 'gavel', 'mic', 'crowbar', 'tape_measure', 'clipboard', 'wheel', 'mallet', 'chalk'].map((eq) => (
                    <option key={eq} value={eq}>
                      Held: {eq.replace(/_/g, ' ')}
                    </option>
                  ))}
                  {customHandEquipOptions.map((eq) => (
                    <option key={eq.id} value={`asset:${eq.id}`}>
                      [Lib] {eq.name}
                    </option>
                  ))}
                </select>

                <div className="flex items-center justify-around rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-2.5 py-1">
                  <label className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-300">
                    Eyes
                    <input
                      type="color"
                      value={sandboxEyeColor}
                      onChange={(e) => setSandboxEyeColor(e.target.value)}
                      className="h-4 w-5 rounded border-0 bg-transparent p-0 cursor-pointer"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-300">
                    Hair
                    <input
                      type="color"
                      value={sandboxHairColor}
                      onChange={(e) => setSandboxHairColor(e.target.value)}
                      className="h-4 w-5 rounded border-0 bg-transparent p-0 cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Palette className="h-3.5 w-3.5 text-zinc-400" />
                  <select
                    value={activeSkinId}
                    onChange={(e) => onChangeSkin(e.target.value)}
                    className="rounded-full border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] px-3 py-1 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                  >
                    {CHARACTER_SKINS.map((sk) => (
                      <option key={sk.id} value={sk.id}>
                        Skin: {sk.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {[
                    ['Hat', testHat, setTestHat],
                    ['Scarf', testScarf, setTestScarf],
                    ['Backpack', testBackpack, setTestBackpack],
                  ].map(([lbl, val, setter]) => (
                    <button
                      key={lbl as string}
                      type="button"
                      onClick={() => (setter as (fn: (v: boolean) => boolean) => void)((v) => !v)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                        val
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                          : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] text-zinc-500'
                      }`}
                    >
                      {lbl as string}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSandboxSilhouette((v) => !v)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      sandboxSilhouette
                        ? 'border-[#F5CE4E] bg-[#F5CE4E]/20 text-[#F5CE4E]'
                        : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] text-zinc-500'
                    }`}
                  >
                    Silhouette
                  </button>
                  <button
                    type="button"
                    onClick={() => setSandboxWarmLight((v) => !v)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      sandboxWarmLight
                        ? 'border-amber-400 bg-amber-500/20 text-amber-400'
                        : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#181B24] text-zinc-500'
                    }`}
                  >
                    Warm Light
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1 text-[10.5px] text-zinc-500 dark:text-zinc-400">
                <label className="flex flex-col gap-0.5">
                  <span>Brow ({sandboxEyebrow.toFixed(2)})</span>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={sandboxEyebrow}
                    onChange={(e) => setSandboxEyebrow(parseFloat(e.target.value))}
                    className="w-full accent-[#F5CE4E]"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span>Head Droop ({Math.round(sandboxDroop * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={sandboxDroop}
                    onChange={(e) => setSandboxDroop(parseFloat(e.target.value))}
                    className="w-full accent-[#F5CE4E]"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span>Slump ({Math.round(sandboxSlump * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={sandboxSlump}
                    onChange={(e) => setSandboxSlump(parseFloat(e.target.value))}
                    className="w-full accent-[#F5CE4E]"
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        <div className={rightPanelTab === 'rig' ? 'hidden' : 'flex-1 overflow-y-auto p-3.5 space-y-2.5 min-h-0'}>
          {/* AI Forge & Vision Studio (Upload + Prompt / Live Edit) */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A]/90 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-800 dark:text-zinc-100">
                <Sparkles className="h-3.5 w-3.5 text-[#F5CE4E]" />
                AI Forge &amp; Vision Studio
              </div>
              <input
                ref={visionFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleSandboxVisionUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={visionStage !== 'idle'}
                onClick={() => visionFileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#181B24] px-2.5 py-1 text-[10.5px] font-semibold text-zinc-700 dark:text-zinc-200 hover:border-[#F5CE4E] hover:text-[#F5CE4E] disabled:opacity-50 transition-colors"
              >
                {visionStage !== 'idle' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <ImagePlus className="h-3 w-3" />
                )}
                {visionImage ? 'Replace Image' : 'Upload PNG/JPG'}
              </button>
            </div>

            <form onSubmit={(e) => void handleSandboxAiSubmit(e)} className="flex items-center gap-1.5">
              <input
                type="text"
                value={visionPromptNote}
                onChange={(e) => setVisionPromptNote(e.target.value)}
                disabled={visionStage !== 'idle'}
                placeholder={
                  drawCode.trim()
                    ? 'Modify current code (e.g. "make panda more real & detailed")...'
                    : 'Describe Cutout vector asset to generate (or upload image)...'
                }
                className="flex-1 min-w-0 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0B0D14] px-2.5 py-1.5 text-[11px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-[#F5CE4E] focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={visionStage !== 'idle' || (!visionPromptNote.trim() && !visionImage)}
                aria-label="Apply AI Edit or Generate"
                className="inline-flex items-center gap-1 rounded-xl bg-[#0A0B0E] dark:bg-[#F5CE4E] px-2.5 py-1.5 text-[11px] font-bold text-white dark:text-[#0A0B0E] hover:opacity-90 disabled:opacity-45 shrink-0"
              >
                <Send className="h-3 w-3" />
                <span>{drawCode.trim() ? 'Apply' : 'Generate'}</span>
              </button>
            </form>

            {visionStage !== 'idle' ? (
              <LatticeLoader
                className="text-amber-700 dark:text-[#F5CE4E]"
                stepIntervalMs={1600}
                steps={
                  visionStage === 'pass1'
                    ? [
                        'Inspecting silhouette & palette',
                        'Detecting category & hierarchy',
                        'Generating recommended actions',
                      ]
                    : visionStage === 'edit'
                    ? [
                        'Reading current asset & request',
                        'Upgrading anatomy, shading & depth',
                        'Compiling updated Cutout rig',
                      ]
                    : [
                        'Rigging Cutout vector anatomy & ink',
                        'Applying gradients & rim lighting',
                        'Wiring tailored actions',
                      ]
                }
              />
            ) : (
              visionStatus && (
                <div className="text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                  {visionStatus}
                </div>
              )
            )}

            {visionBlueprint && (
              <div className="rounded-xl border border-zinc-200/80 dark:border-white/10 bg-white/75 dark:bg-[#0D1018]/90 px-2.5 py-1.5 space-y-1.5 text-[10px]">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setBlueprintOpen((v) => !v)}
                    className="flex items-center gap-1.5 min-w-0 text-left"
                  >
                    {blueprintOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                    )}
                    {visionImage?.dataUrl && (
                      <img
                        src={visionImage.dataUrl}
                        alt={visionBlueprint.subjectName}
                        className="h-6 w-6 rounded-md object-cover border border-white/15 shrink-0"
                      />
                    )}
                    <span className="font-bold text-zinc-900 dark:text-white truncate">
                      {visionBlueprint.subjectName}
                    </span>
                    <span className="font-mono text-[9.5px] text-cyan-600 dark:text-cyan-300 shrink-0">
                      {visionBlueprint.subjectCategory}
                    </span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {Object.values(visionBlueprint.palette).map((hex, i) => (
                      <span
                        key={`${hex}-${i}`}
                        title={hex}
                        className="h-2.5 w-2.5 rounded-full border border-black/25"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setVisionImage(null);
                        setVisionBlueprint(null);
                        setVisionStatus('');
                      }}
                      aria-label="Clear vision blueprint"
                      className="ml-1 text-zinc-400 hover:text-rose-400"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                {blueprintOpen && (
                  <>
                    <div className="text-[9.5px] text-zinc-600 dark:text-zinc-300 truncate">
                      Parts: {visionBlueprint.parts.map((pt) => pt.id).join(', ')}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {visionBlueprint.tailoredActions.map((act) => (
                        <button
                          key={act}
                          type="button"
                          onClick={() => {
                            sfxRef.current?.playActionTick();
                            setAction(act.toLowerCase());
                          }}
                          className={`rounded-md px-1.5 py-0.5 font-mono text-[9.5px] transition-colors ${
                            action === act.toLowerCase()
                              ? 'bg-[#F5CE4E] text-[#0A0B0E] font-bold'
                              : 'bg-zinc-100 dark:bg-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-[#F5CE4E]/30'
                          }`}
                        >
                          {act}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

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
                <button
                  key={r}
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
              ))}
            </div>
          </div>

          {codeError && (
            <div className="flex items-start justify-between gap-2 rounded-2xl border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/15 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span className="font-mono text-[11px] break-words">{codeError}</span>
              </div>
              {drawCode.trim() && (
                <button
                  type="button"
                  disabled={autoFixingError}
                  onClick={() => void handleAutoFixCodeError()}
                  className="shrink-0 inline-flex items-center gap-1 rounded-full bg-red-600/90 hover:bg-red-500 disabled:opacity-60 px-2.5 py-0.5 text-[10px] font-bold text-white"
                >
                  {autoFixingError ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : null}
                  {autoFixingError ? 'Fixing...' : 'Auto-Fix Error'}
                </button>
              )}
            </div>
          )}

          {/* Code Mode Switcher: Cutout Vector vs Editable 3D Three.js */}
          {assetRole !== 'background' && assetRole !== 'overlay' && (
            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
              <div className="inline-flex items-center rounded-full border border-zinc-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#11131A] p-0.5 text-[10.5px] font-bold">
                <button
                  type="button"
                  onClick={() => handleToggle3DMode(false)}
                  className={`rounded-full px-2.5 py-0.5 transition-colors ${
                    editorCodeMode === '2d'
                      ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Cutout Vector Code
                </button>
                <button
                  type="button"
                  onClick={() => handleToggle3DMode(true)}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 transition-colors ${
                    editorCodeMode === '3d'
                      ? 'bg-[#0A0B0E] text-white dark:bg-[#F5CE4E] dark:text-[#0A0B0E]'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <Box className="h-3 w-3" />
                  3D Three.js Code
                  {drawCode3D.trim() && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title="Custom 3D override active" />
                  )}
                </button>
              </div>
            </div>
          )}

          {editorCodeMode === '3d' && assetRole !== 'background' && assetRole !== 'overlay' ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400 px-1">
                <span>
                  {custom3dActive
                    ? drawCode3D.trim()
                      ? 'Standalone 3D Three.js code active (Cutout code stays independent).'
                      : '3D editor cleared — paste Three.js code below or click + New Asset for instructions.'
                    : 'Auto Cutout → 3D active — click + New Asset for 3D AI instructions, or paste custom 3D code.'}
                </span>
              </div>
              <textarea
                rows={7}
                value={drawCode3D}
                onChange={(e) => {
                  setDrawCode3D(e.target.value);
                  setCustom3dActive(true);
                  if (!view3D) setView3D(true);
                }}
                spellCheck={false}
                placeholder="Paste standalone Three.js 3D code using `THREE, root, addBox, addSphere, addCylinder, addCone, addTorus, addCapsule, addPoly` (independent of Cutout)..."
                className="w-full rounded-2xl border border-amber-500/35 bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-amber-200 focus:border-[#F5CE4E] focus:outline-none"
              />
            </div>
          ) : (
            <textarea
              rows={7}
              value={drawCode}
              onChange={(e) => {
                setBuiltInKind(undefined);
                setDrawCode(e.target.value);
              }}
              spellCheck={false}
              placeholder="Paste raw HTML5 <canvas> drawing code using `ctx`..."
              className="w-full rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300 focus:border-[#F5CE4E] focus:outline-none"
            />
          )}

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

          {view3D ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px]">
              <span className="font-semibold text-amber-800 dark:text-[#F5CE4E]">
                3D Mode: Orbit via Viewport · Cutout Offset/Rotate paused
              </span>
              <div className="flex items-center gap-2 min-w-[140px]">
                <span className="font-mono text-[10px] text-zinc-600 dark:text-zinc-300">Scale</span>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={scaleMult}
                  onChange={(e) => handleTransformChange(offsetX, offsetY, Number(e.target.value), rotationDeg)}
                  className="w-24 accent-[#F5CE4E]"
                />
                <span className="font-mono text-[10px] text-[#F5CE4E]">{scaleMult.toFixed(2)}</span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-2.5">
              <div>
                <div className="flex justify-between text-[10px] font-mono">
                  <span>Offset X</span>
                  <span className="text-[#F5CE4E]">{offsetX}</span>
                </div>
                <input type="range" min={-60} max={60} step={1} value={offsetX} onChange={(e) => handleTransformChange(Number(e.target.value), offsetY, scaleMult, rotationDeg)} className="w-full accent-[#F5CE4E]" />
              </div>
              <div>
                <div className="flex justify-between text-[10px] font-mono">
                  <span>Offset Y</span>
                  <span className="text-[#F5CE4E]">{offsetY}</span>
                </div>
                <input type="range" min={-60} max={60} step={1} value={offsetY} onChange={(e) => handleTransformChange(offsetX, Number(e.target.value), scaleMult, rotationDeg)} className="w-full accent-[#F5CE4E]" />
              </div>
              <div>
                <div className="flex justify-between text-[10px] font-mono">
                  <span>Scale</span>
                  <span className="text-[#F5CE4E]">{scaleMult.toFixed(2)}</span>
                </div>
                <input type="range" min={0.3} max={2.5} step={0.05} value={scaleMult} onChange={(e) => handleTransformChange(offsetX, offsetY, Number(e.target.value), rotationDeg)} className="w-full accent-[#F5CE4E]" />
              </div>
              <div>
                <div className="flex justify-between text-[10px] font-mono">
                  <span>Rotate</span>
                  <span className="text-[#F5CE4E]">{rotationDeg}&deg;</span>
                </div>
                <input type="range" min={-180} max={180} step={2} value={rotationDeg} onChange={(e) => handleTransformChange(offsetX, offsetY, scaleMult, Number(e.target.value))} className="w-full accent-[#F5CE4E]" />
              </div>
            </div>
          )}

          {/* Asset Name, Category (+ New Folder), Sub-Category (+ New Sub), Tags */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#11131A] p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Asset Metadata {pendingDraft ? '· Draft Ready for Review' : ''}
              </span>
              <WarmTooltip content="Auto-detect Name, Role, Category, Sub-Category, Anchor & Tags from the Canvas code above" side="top">
                <button
                  type="button"
                  onClick={() => void handleDetectFromCode()}
                  disabled={!drawCode.trim() || detectingMetadata}
                  className="inline-flex items-center gap-1 rounded-full border border-[#F5CE4E]/50 bg-[#F5CE4E]/15 px-2.5 py-1 text-[10.5px] font-bold text-amber-700 dark:text-[#F5CE4E] hover:bg-[#F5CE4E]/25 disabled:opacity-40"
                >
                  {detectingMetadata ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <ScanSearch className="h-3 w-3" />
                  )}
                  {detectingMetadata ? 'Detecting...' : 'Detect from Code'}
                </button>
              </WarmTooltip>
            </div>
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

            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Asset Description (e.g. Slanted atmospheric rain streaks with ground splash ripples)..."
              className="w-full rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#090B10] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:border-[#F5CE4E] focus:outline-none resize-none"
            />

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
          <div className="flex items-center gap-2">
            {pendingDraft && (
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-zinc-300 dark:border-white/15 px-3.5 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:border-red-400 hover:text-red-400"
              >
                <X className="h-3.5 w-3.5" />
                Discard
              </button>
            )}
            <WarmTooltip
              content={
                !name.trim()
                  ? 'Enter an Asset Name above before saving'
                  : `Approve and save custom asset into ${category} → ${subCategory} & enable on stage`
              }
              side="top"
              className="block flex-1"
            >
              <button
                type="button"
                disabled={!name.trim() || (!builtInKind && !drawCode.trim()) || Boolean(codeError)}
                onClick={handleSave}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0A0B0E] dark:bg-[#F5CE4E] px-4 py-2 text-xs font-bold text-white dark:text-[#0A0B0E] hover:opacity-90 disabled:opacity-45 shadow-sm"
              >
                <Save className="h-3.5 w-3.5" />
                {pendingDraft ? 'Approve & Save to Folder Library' : 'Save as Asset in Folder Library'}
              </button>
            </WarmTooltip>
          </div>
        </div>
      </div>

      {/* True Edge-to-Edge Fullscreen Sandbox Viewer (supports BOTH Cutout Vector & 3D WebGL Viewer) */}
      {sandboxModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[9999] h-screen w-screen overflow-hidden bg-[#0b0e17] select-none">
            <div className="relative h-full w-full">
              {view3D && assetRole !== 'background' && assetRole !== 'overlay' ? (
                <>
                  <Sandbox3DCanvas
                    ref={modalThreeRef}
                    previewAsset={previewAsset}
                    action={action}
                    recoilPulse={recoilRef.current}
                    autoSpin={autoSpin3D}
                    showMarkings={showAnchors}
                    scaleMultiplier={scaleMult}
                    scenePreset={scene3dPreset}
                    mood={mood}
                    custom3dActive={custom3dActive}
                    onRenderTiming={(ms) => setRender3dMs(ms)}
                    onError={(errMsg) => setCodeError(errMsg)}
                  />
                  <div className="pointer-events-none absolute top-5 left-5 z-20 flex items-center gap-2 rounded-full border border-white/15 bg-black/60 px-3.5 py-1.5 text-xs font-semibold text-zinc-200 backdrop-blur-md">
                    <Box className="h-3.5 w-3.5 text-[#F5CE4E]" />
                    <span>3D Sandbox · Drag to Orbit 360° · Scroll to Zoom</span>
                  </div>
                </>
              ) : (
                <canvas
                  ref={modalCanvasRef}
                  className="block h-full w-full"
                />
              )}

              <div className="absolute right-5 top-5 z-20 flex items-center gap-2">
                <WarmTooltip content="Exit Fullscreen Sandbox" shortcut="Esc" side="left">
                  <button
                    type="button"
                    onClick={closeSandboxFullscreen}
                    aria-label="Exit Fullscreen Sandbox"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white hover:bg-black/80 transition-colors backdrop-blur-md"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </WarmTooltip>
              </div>

              <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 max-w-[95vw] flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/15 bg-[#121520]/85 px-4 py-2 backdrop-blur-xl shadow-2xl">
                {assetRole !== 'background' && assetRole !== 'overlay' && (
                  <button
                    type="button"
                    onClick={() => handleToggle3DMode()}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                      view3D
                        ? 'bg-[#F5CE4E] text-[#0A0B0E]'
                        : 'border border-amber-500/60 bg-amber-500/20 text-[#F5CE4E]'
                    }`}
                  >
                    <Box className="h-3.5 w-3.5" />
                    {view3D ? `Cutout View (3D: ${render3dMs ?? '--'}ms)` : '3D Mesh Preview'}
                  </button>
                )}

                {view3D && (
                  <>
                    <div className="inline-flex items-center rounded-full border border-white/15 bg-black/40 p-0.5 text-[11px] font-semibold">
                      {(
                        [
                          ['clean', 'No BG (Clean)'],
                          ['grid', 'Grid'],
                          ['mood', 'Mood BG'],
                        ] as const
                      ).map(([preset, lbl]) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setScene3dPreset(preset)}
                          className={`rounded-full px-2.5 py-0.5 transition-colors ${
                            scene3dPreset === preset
                              ? 'bg-[#F5CE4E] text-[#0A0B0E]'
                              : 'text-zinc-300 hover:text-white'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => modalThreeRef.current?.resetCamera()}
                      className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-white hover:bg-white/20"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset Cam
                    </button>
                    <button
                      type="button"
                      onClick={() => setAutoSpin3D((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold border ${
                        autoSpin3D
                          ? 'border-[#F5CE4E] bg-[#F5CE4E]/20 text-[#F5CE4E]'
                          : 'border-white/15 bg-white/10 text-white'
                      }`}
                    >
                      <RotateCw className={`h-3.5 w-3.5 ${autoSpin3D ? 'animate-spin' : ''}`} />
                      {autoSpin3D ? 'Stop Spin' : 'Auto-Spin'}
                    </button>
                    <WarmTooltip content="Binary glTF 2.0 3D model (open in Blender or Windows 3D Viewer, not Notepad)" side="top">
                      <button
                        type="button"
                        disabled={downloadingGlb}
                        onClick={() => void handleDownloadGlb(true, 'glb')}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-600 hover:bg-emerald-500 px-3 py-1 text-xs font-bold text-white disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download .GLB
                      </button>
                    </WarmTooltip>
                    <WarmTooltip content="Readable UTF-8 .GLTF JSON 3D file" side="top">
                      <button
                        type="button"
                        disabled={downloadingGlb}
                        onClick={() => void handleDownloadGlb(true, 'gltf')}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/20 hover:bg-emerald-500/30 px-3 py-1 text-xs font-semibold text-emerald-200 disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        .GLTF
                      </button>
                    </WarmTooltip>
                  </>
                )}

                {codeActions.map((actLbl) => {
                  const id = actLbl.toLowerCase();
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        sfxRef.current?.playActionTick();
                        setAction(id);
                      }}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                        action === id
                          ? 'bg-white text-[#0A0B0E]'
                          : 'bg-white/10 text-zinc-200 hover:bg-white/20'
                      }`}
                    >
                      {actLbl}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
