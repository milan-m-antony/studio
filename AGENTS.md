# Studio — Workspace Agent Contract

This document defines mandatory project rules for all agents working in `c:\projects\Studio`.

## 1. Project Map

- `frontend/` — React + TypeScript + Vite web application (`vite.config.ts`, port `5173`).
  - `frontend/src/procedural/` — Core HTML5 Canvas 2.5D animation & asset system:
    - `assets/assetRegistry.js` (+ `assetRegistry.d.ts`) — Built-in & custom asset catalog across `16` separated `ASSET_CATEGORIES`, `10`-asset folder set partitioning (`partitionCategoryIntoSets`), built-in overrides, `sanitizeCustomDrawCode`, `compileCustomDrawCode`, `extractActionsFromDrawCode`, `getRagReferenceAssetIds`, `saveCustomAsset`.
    - `director/ollamaDirector.js` (+ `ollamaDirector.d.ts`) — Hybrid Cloud/Ollama AI directing with automatic cross-engine failover, live runtime telemetry (`getAiRuntimeStatus`, `subscribeAiRuntimeStatus`), Pass 1/Pass 2 Vision asset synthesis, Starred Library Few-Shot RAG (`selectLibraryReferenceExamples`), AI metadata detection (`detectAssetMetadataWithAI`), multi-stage validation (`validateBlueprintSandbox`), and `appendDatasetRecord`.
    - `engine/assets.js`, `engine/characters.js`, `engine/environment.js`, `engine/fx.js`, `engine/audioMixer.js`, `engine/timeline.js` (+ `.d.ts`) — Procedural rigs, central VFX, automated CC0 music & foley mixer, `renderCustomAssetAtAnchor`, `renderCustomSceneLayer`, and deterministic frame evaluation `renderAt(t, ...)`.
    - `export/mp4Exporter.js` (+ `mp4Exporter.d.ts`) — WebCodecs H.264/AAC `.MP4` export.
- `backend/` — FastAPI Edge-TTS & image helper service (`backend/main.py`, port `8000`, health check `GET /api/health` → `{"status":"ok","tts_ready":true}`).
- `dataset/studio_finetune.jsonl` — Verified asset/story training pairs appended by the Vite dev middleware (`POST /__studio_dataset/append` or `POST /api/dataset/append` in `frontend/vite.config.ts`).

## 2. Windows CLI Rule

- On Windows PowerShell, `npm` resolves to `npm.ps1` which is blocked by execution policy.
- **Always use `npm.cmd`** inside `c:\projects\Studio\frontend`:
  - `npm.cmd test`
  - `npm.cmd run build`

## 3. TypeScript Declaration Sync Rule

- Whenever public `.js` exports or signatures change (especially in `assetRegistry.js`, `ollamaDirector.js`, `timeline.js`, `mp4Exporter.js`, or `assets.js`), update the corresponding `.d.ts` declarations (`assetRegistry.d.ts`, `ollamaDirector.d.ts`, `timeline.d.ts`, `mp4Exporter.d.ts`).
- Always verify type compatibility before finishing by running `npm.cmd run build` (`tsc -b && vite build`) inside `frontend/`.

## 4. No-Ollama Default

- Never assume local Ollama is installed or running on the user's machine.
- AI workflows must prioritize configured Cloud / OpenAI-compatible APIs (`options.cloudAi`, Gemini, OpenAI, OpenRouter, Groq) and clean offline `<canvas>` pixel-analysis / deterministic procedural fallbacks whenever local Ollama is offline or lacks vision weights.

## 5. Node vs. Browser Environment Guard

- `npm.cmd test` executes `node tests/engine.test.mjs` directly in Node.js **without** `document` or `window`.
- Any browser DOM or offscreen `<canvas>` logic (pixel sampling, color extraction, Stage 2 frame-diff canvas snapshots, Stage 3 Vision `toDataURL` snapshots) **must** be guarded with `typeof document !== 'undefined'` (and/or `typeof Image !== 'undefined'`) with a clean Node-safe fallback so engine tests and SSR/Node checks never throw `ReferenceError: document is not defined`.

## 6. Contextual Workspace Customizations

- Coding standards: `.agents/rules/studio-code-standards.md`
- Workflows & runbooks:
  - `.agents/skills/create-25d-asset/SKILL.md`
  - `.agents/skills/studio-verify-and-build/SKILL.md`
