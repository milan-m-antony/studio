---
name: story-production-pipeline
description: End-to-end debugging and extension runbook for Studio's Story -> Script -> Production Planner -> Creative Memory -> Audio Licence -> Timeline -> MP4 Export pipeline.
---

# Story-to-Video Production Pipeline Skill

Use this skill when modifying story generation, asset matching, choreography, TTS timing, or incremental edits.

## 1. Pipeline Stages & Contracts

1. **Proposal & Script (`ollamaDirector.js` / `fallbackParser.js`)**:
   - `proposeStoryWithAI` must semantically filter `suggestedAssetIds` against the story title/synopsis/prompt (never pass hallucinated off-genre IDs).
   - `buildScriptFromProposalLocally` must preserve real synopsis sentences in `visualCue` and `captionText` and infer story-accurate `sceneTheme` (`city`, `western`, `ocean`, `cosmic`, `cyber`, `forest`).
2. **Production Planning & Creative Memory (`productionPlanner.js` + `creativeMemory.js`)**:
   - `planProductionFromScript` runs `analyzeScript` → `inspectAvailableResources` → `createResourcePlan` (deduplicated by `canonicalKey`) → `executeResourcePlan` → `buildSceneBindings` → `validateProductionManifest`.
   - Keep `productionPlanner.js` strictly **above** `ollamaDirector.js`, `creativeMemory.js`, `audioLibrary.js`, and `assetRegistry.js` (no circular imports).
   - Incremental edits go through `applyIncrementalManifestEdit(manifest, editPrompt)` so unaffected scenes stay byte-identical.
3. **Asset Slot Matching (`ollamaDirector.js:synthesizeStoryAssets`)**:
   - `getAssetSlotKey` checks `mount` (`gripType === 'mount'`) **before** `'character'` so custom mounts (`Western Riding Horse`) match cleanly and replace built-in `'horse'`.
4. **Stage Execution & Physics (`timeline.js`, `environment.js`, `assets.js`)**:
   - Primary `hero_1` / `__hero__` / `heroOverrideChar` slots always render through the full hero pipeline (`heroGroundY`, squash/stretch, grips, equipment).
   - Locked rider alignment: `alignedHeroScreenX = lerp(helperScreenX, horseAnchors.saddleWorld.x, mountBlend)` when riding.
   - `drawFallenStickMan` renders **only** for explicit `!hasShotActors && template === 'rescue'`.
5. **Voiceover, FPS & Async Session Sync (`ProceduralStage.tsx`)**:
   - Guard all async steps with `generationSessionIdRef` and `proposalSessionIdRef`.
   - `resolvedFps` respects `scriptPlan.fps || 30` when `fpsMode === 'auto'`.
   - `rebalanceShotsWithTtsDurations` uses `maxPostVoiceGapSec = 0.24` so scenes advance crisply after speech finishes without multi-second silent gaps.

## 2. Verification Checklist

Always add or update regression cases in `frontend/tests/engine.test.mjs` and run:
```powershell
cd c:\projects\Studio\frontend; npm.cmd test; if ($LASTEXITCODE -eq 0) { npm.cmd run build }
```
