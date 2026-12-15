import type { ProceduralSceneState } from '../state/sceneState.js';
import type { StudioAsset } from '../assets/assetRegistry.js';

export function buildCowboyFiveBulletsPreset(
  assetCatalog?: StudioAsset[] | null
): Partial<ProceduralSceneState>;
