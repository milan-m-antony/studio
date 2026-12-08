---
name: create-25d-asset
description: >-
  End-to-end Universal Category-Aware & Two-Pass Vision 2.5D Asset creation,
  validation, and dataset curation workflow across Forge and Sandbox. Use when
  working on image-to-2.5D synthesis, custom asset compilation, RAG example
  retrieval, multi-stage self-repair, or saving assets to the Library and dataset.
---

# Universal 2.5D Asset Creation Workflow

Use this workflow when building or modifying any part of the Forge, Sandbox, Vision Detection, or Asset Library pipeline in `c:\projects\Studio`.

## Stage Pipeline

### 1. Pass 1 — Visual Detection & Adaptive Blueprint
- Implemented in `analyzeUploadedImageForForge` (`frontend/src/procedural/director/ollamaDirector.js`).
- Prepare uploaded PNG/JPG/WebP cleanly (`prepareUploadedImageForVision` scales down to `<= 1024px`).
- Without assuming local Ollama is installed, extract:
  - `subjectCategory` (`human | animal | environment | weather_fx | prop | fantasy_scifi`)
  - `subjectName` & target `assetRole` (`equipment | character | background | overlay`)
  - `palette` (`base`, `shadow`, `highlight`, `outline`, `emissiveGlow`) via Vision model or offline `<canvas>` pixel sampler (`typeof document !== 'undefined'` guarded)
  - Hierarchical `parts` with pivots and `depthSide` (`far | mid | near`)
  - `tailoredActions`: 4–6 actions invented for the specific subject and anatomy.

### 2. Pass 2 — Library Few-Shot RAG & Code Synthesis
- Retrieve top 1–2 closest high-detail working examples via `selectLibraryReferenceExamples(subjectCategory, roleHint, subjectQuery)` in `ollamaDirector.js` (drawing from `getAssetCatalog()` + curated procedural archetypes).
- Inject references, Pass 1 Blueprint JSON, and any `previousBlueprint.drawCode` refinement context into `forgeImageToVectorCodeWithAI` or `forgeEquipmentWithAI`.
- Enforce the Canvas 2.5D rig contract (see `.agents/rules/studio-code-standards.md`), including lowercase action matching and one-shot vs. cyclic animation physics.

### 3. Pre-Compile Auto-Sanitizer
- All AI-generated and user-pasted code must pass through `sanitizeCustomDrawCode` inside `compileCustomDrawCode` (`frontend/src/procedural/assets/assetRegistry.js`):
  - Strips markdown code fences and leading explanation prose.
  - Normalizes smart quotes and unicode dashes.
  - Converts `module.exports` to `export default`, repairs missing statement separators before `export default` / `function draw`, lowercases action string comparisons, and balances truncated brackets.
  - Reports line-numbered errors via `formatCompileErrorWithLine` (`AssetSandboxView.tsx` surfaces these with an inline **Auto-Fix** pill).

### 4. Multi-Stage Verification & Self-Critique Loop
- **Stage 1 (Syntax & Runtime):** Execute compiled `draw` across all exported/expected actions at timestamps `t = 0.0, 0.7, 1.4`, checking for `NaN`, bounds explosions, and runtime exceptions (`validateBlueprintSandbox`).
- **Stage 2 (Motion & Detail Audit):** Verify `>= 8` primitives (`>= 5` minimal/prop) and `>= 2` colors; compare coordinate fingerprints and (when `typeof document !== 'undefined'`) offscreen `140x140` `<canvas>` pixel buffers between `t = 0.0` and `t = 0.7` to reject frozen/static actions. Auto-retry up to 2 AI repair passes on failure.
- **Stage 3 (Vision Comparison Critique):** When a Vision model and `document` are available in image-to-2.5D mode, render a `320x320` snapshot and compare `[referenceImage, snapshotUrl]` to correct missing anatomical parts, mismatched palette colors, or poor proportions before accepting the candidate.

### 5. Library Persistence & Finetuning Dataset Capture
- Save validated assets through `saveCustomAsset` (`assetRegistry.js`), which compiles/sanitizes `drawCode`, auto-creates category folders (`createCustomFolder`), extracts dynamic `supportedActions`, and refreshes `assetCatalog`.
- On confirmed user saves (**Save & Equip** in Forge or **Save as Asset in Folder Library** in Sandbox) and **Export .MP4**, log verified `(prompt/blueprint -> output)` JSONL records via `appendDatasetRecord` → `POST /__studio_dataset/append` → `c:\projects\Studio\dataset\studio_finetune.jsonl`.
