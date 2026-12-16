import type { StudioAsset } from '../assets/assetRegistry.js';
import type { ProceduralSceneState, SceneShot } from '../state/sceneState.js';
import type { StoryScriptPlan, EquipmentBlueprint } from './ollamaDirector.js';

export interface ProductionManifest {
  version: number;
  title: string;
  narrationScript: string;
  duration: number;
  fps: number;
  orientation: '9:16' | '16:9';
  mood: ProceduralSceneState['mood'];
  sceneTheme: ProceduralSceneState['sceneTheme'];
  template: string;
  analysis: Record<string, any>;
  resourcePlan: {
    visualItems: Array<Record<string, any>>;
    audioItems: Array<Record<string, any>>;
    stats: {
      reused: number;
      builtin: number;
      toGenerate: number;
      blockedAudio: number;
    };
  };
  requirementManifest: Array<Record<string, any>>;
  generatedBlueprints: EquipmentBlueprint[];
  resolvedByKey: Record<string, any>;
  enabledAssetIds: string[];
  sceneShots: SceneShot[];
  audioTimeline: {
    musicAssetId: string | null;
    musicStyle: string;
    voiceAssignments: Array<{ scene: number; speaker: string; edgeVoice: string }>;
    sfxCount: number;
  };
  validationReport: {
    passed: boolean;
    checks: Array<{ name: string; passed: boolean }>;
    warnings: string[];
    repairs: string[];
    licenceManifest: {
      verifiedAllApproved: boolean;
      attributions: string[];
      records: Array<Record<string, any>>;
    };
    summary: {
      totalRequirements: number;
      availableAssets: number;
      missingAssets: number;
      generatedAssets: number;
      proceduralElements: number;
      blockedRequirements: number;
      scenesReady: number;
      totalScenes: number;
      allScenesReady: boolean;
    };
  };
  licenceManifest: {
    verifiedAllApproved: boolean;
    attributions: string[];
    records: Array<Record<string, any>>;
  };
  selectionReport?: Array<{
    requiredAsset: string;
    category: string;
    selectedAssetId: string | null;
    selectionReason: string;
    starred: boolean;
    supportedActions: string[];
    compatibility: boolean;
    missingCapabilities: string[];
    fallbackDecision: string;
    status: string;
  }>;
  actionMappingNotes?: Array<{
    actorId: string;
    requestedAction: string;
    mappedFallback: string;
  }>;
}

export function inspectRenderedFramesQuality(
  manifest: ProductionManifest | null | undefined,
  catalog?: StudioAsset[],
  renderFn?: (...args: any[]) => unknown,
  createCtxFn?: () => any
): {
  passed: boolean;
  scenes: Array<{
    scene: number;
    passed: boolean;
    framesChecked: number;
    minDrawOps: number;
    hasCaption: boolean;
    actorCount: number;
  }>;
  repairedScenes: number[];
};

export function analyzeScript(
  scriptPlan: Partial<StoryScriptPlan> | string,
  options?: { duration?: number }
): Record<string, any>;

export function inspectAvailableResources(
  analysis: Record<string, any>,
  options?: {
    assetCatalog?: StudioAsset[];
    starredIds?: string[];
    audioLibrary?: Array<Record<string, any>>;
    cloudAi?: Record<string, any> | null;
    llmFn?: ((payload: Record<string, any>) => Promise<any> | any) | null;
  }
): Promise<Record<string, any>>;

export function createResourcePlan(
  analysis: Record<string, any>,
  inspection: Record<string, any>,
  options?: Record<string, any>
): ProductionManifest['resourcePlan'];

export function buildClosedPuppetConfig(item: Record<string, any>): Record<string, string>;

export function forgeCutoutAsset(
  prompt: string,
  options?: Record<string, any>
): Promise<{
  assetType: 'imageCutout';
  imageDataUrl: string;
  name: string;
  assetRole: string;
  tags: string[];
} | null>;

export function executeResourcePlan(
  resourcePlan: ProductionManifest['resourcePlan'],
  analysis: Record<string, any>,
  inspection: Record<string, any>,
  options?: Record<string, any>
): Promise<{ resolvedByKey: Record<string, any>; generatedBlueprints: EquipmentBlueprint[] }>;

export function buildSceneBindings(
  analysis: Record<string, any>,
  execution: { resolvedByKey: Record<string, any>; generatedBlueprints: EquipmentBlueprint[] }
): { sceneShots: SceneShot[]; enabledAssetIds: string[] };

export function validateProductionManifest(
  manifest: Partial<ProductionManifest>
): ProductionManifest['validationReport'];

export function planProductionFromScript(
  scriptPlan: Partial<StoryScriptPlan> | string,
  options?: {
    duration?: number;
    assetCatalog?: StudioAsset[];
    starredIds?: string[];
    packAssetIds?: string[];
    executeGeneration?: boolean;
    allowAiSynthesis?: boolean;
    baseUrl?: string;
    model?: string;
    cloudAi?: Record<string, any>;
    onSaveCustomAsset?: (asset: Partial<StudioAsset> & { name: string; drawCode: string }) => StudioAsset;
    timeoutMs?: number;
  }
): Promise<ProductionManifest>;

export function manifestToScenePatch(
  manifest: ProductionManifest
): Partial<ProceduralSceneState>;

export function applyIncrementalManifestEdit(
  currentManifest: ProductionManifest,
  editPrompt: string,
  options?: Record<string, any>
): {
  manifest: ProductionManifest;
  modifiedSceneNumbers: number[];
  patch: Partial<ProceduralSceneState>;
};

export function runThinkPlanCreateFixLoop(
  scriptPlan: Partial<StoryScriptPlan> | Record<string, any>,
  options?: Parameters<typeof planProductionFromScript>[1] & { maxPasses?: number; renderFn?: any; createCtxFn?: any }
): Promise<{
  manifest: ProductionManifest;
  loopReport: {
    iterations: number;
    issuesFound: string[];
    fixesApplied: string[];
    passed: boolean;
  };
}>;
