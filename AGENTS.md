# Studio — Workspace Agent Contract

This document defines mandatory project rules for all agents working in `c:\projects\Studio`.

## 1. Project Map

- `frontend/` — React + TypeScript + Vite web application (`vite.config.ts`, port `5173`).
  - `frontend/src/procedural/` — Core **16-Style All-Skills** HTML5 Canvas + Lit Three.js 3D engine (`1080×1920` 9:16 & `1920×1080` 16:9):
    - `state/styleBibles.js` (+ `.d.ts`) — Single source of truth for all 16 installed `.agents/skills/video-*` production styles (8 Three.js `3D` + 8 `2D` styles), palettes, `use3D`, `posterizeFps`, canonical references, and director rules.
    - `components/StyleSkillPicker.tsx` — Portal-rendered grouped `3D`/`2D` style picker inside the AI Director sidebar with live SVG visual hover previews.
    - `assets/assetRegistry.js` (+ `.d.ts`) — Asset catalog across `16` separated `ASSET_CATEGORIES`, `10`-asset folder sets (`partitionCategoryIntoSets`), `inspectAssetCapabilities`, `sanitizeCustomDrawCode`, `compileCustomDrawCode`, `extractActionsFromDrawCode`, `getRagReferenceAssetIds`, `saveCustomAsset`.
    - `director/ollamaDirector.js` (+ `.d.ts`) — Hybrid Cloud/Ollama AI directing targeting Lit 3D Cutout / Bean-Character puppets + `#1d4ed8` Blueprint X-Ray cutaways with automatic cross-engine failover, Pass 1/Pass 2 Vision synthesis, strict ★ Starred RAG (`retrieveCategorizedReferences`, `selectLibraryReferenceExamples`), structured screenplay parsing (`parseDirectStoryJsonPrompt`), and `appendDatasetRecord`.
    - `director/editRouter.js` (+ `.d.ts`) — Deterministic tool-calling Edit router (`resolveStructuredEditIntent`: `replace_asset`, `remove_asset`, `add_asset`, `set_duration`, `switch_style`, `blueprint_cutaway`, `puppet_expression`).
    - `director/edutainmentPresets.js` (+ `.d.ts`) — 4-act Strange-But-True Edutainment Shorts presets (e.g., `buildCowboyFiveBulletsPreset`) with decoupled `voiceCues[]` + rapid `visualCuts[]`.
    - `director/productionPlanner.js` (+ `.d.ts`) — Automated Script-to-Production Planner (`planProductionFromScript`, `applyIncrementalManifestEdit`, `manifestToScenePatch`, `inspectRenderedFramesQuality`) for scene-level perspective backgrounds, multi-actor `actionSequence[]`, capability validation, VFX/SFX, and licence checks.
    - `director/validateStoryboard.js` (+ `.d.ts`) — Automated storyboard linter & QA (`validateAndPatchStoryboard`): voiceCue word-count duration padding, `<=3s` facial acting cadence injection, `flipX` enforcement on directional weapons/props (never `180°` inverted), and Shorts caption safe-zone clamping (`y < 1440` on `1080×1920`).
    - `director/creativeMemory.js` (+ `.d.ts`) — Hybrid Local RAG & feedback index (`retrieveCreativeMemory`, `recordCreativeFeedback`, `recordStoryMemory`, `recordChoreographyMemory`).
    - `director/assetPromptBuilder.js` (+ `.d.ts`) — Role-specific & ★ Starred-reference-aware external AI prompt builder (`buildAssetChatPrompt`, `analyzeAssetCodeFeatures`) tailored for Cutout Vector Puppets (`#1c1917` outlines, `flipX`-safe props), 1-point perspective scenes, and `#1d4ed8` Blueprint X-Ray cutaways.
    - `engine/sfxResolver.js` (+ `.d.ts`) — Commercial-safe automatic CC0 Foley & music resolver: fetches/unzips Kenney.nl CC0 packs (`Impact`, `RPG`, `Interface`) + strict `CC0`/`Public Domain` Wikimedia Commons API audio (`commons.wikimedia.org/w/api.php`), normalizes through `ffmpeg` (`-3 dBFS`, `48 kHz WAV`, silence-trimmed) into `assets/sfx/`, and loads `assets/music/` YouTube Audio Library tracks.
    - `engine/audioLibrary.js` (+ `.d.ts`) — Approved/Attribution/Review/Blocked audio licence policy guard (`validateAudioLicence`, `matchApprovedAudioAssets`, `buildProductionLicenceManifest`, `resolveVoiceProfileForCharacter`).
    - `engine/physicsSolver.js` (+ `.d.ts`) — Deterministic headless `matter-js` 60 Hz rigid-body physics (`evaluateScenePhysicsAt`) & biome weather rules (`enforceBiomeWeather`).
    - `engine/motionHelpers.js`, `engine/assets.js`, `engine/characters.js`, `engine/environment.js`, `engine/fx.js`, `engine/audioMixer.js`, `engine/timeline.js`, `engine/threeStageRenderer.js` (+ `.d.ts`) — Lit 3D Three.js Stage (`HemisphereLight`, `PCFSoftShadowMap` `DirectionalLight`, `THREE.Fog`, 3D procedural Western/Castle/Workshop/City/Forest sets, `THREE.PerspectiveCamera` driven by `computeShotCamera`, `CanvasTexture` 2D Bean-Character vector puppets with `alphaTest: 0.4`, `castShadow: true`), spring/anticipation/overshoot curves, 1-frame additive impact flashes + exponential shake decay, `#1d4ed8` screen-space Blueprint X-Ray cutaways, Faster-Whisper `wordTimings[]` caption/mouth sync (`y < 1440`), `0 dB` Kokoro speech / `-18 dB` ducked music / CC0 Foley mixer, and deterministic frame evaluation `renderAt(t, ...)` (`window.renderAtTime`).
    - `export/mp4Exporter.js` (+ `mp4Exporter.d.ts`) — Commercial-safe WebCodecs H.264/AAC `.MP4` export (`preserveDrawingBuffer: true` synchronous WebGL compositing, Kokoro-82M + Faster-Whisper word sync, CC0 Foley WAV mix, storyboard linting, and per-shot locking `shotId`/`locked`/`configHash` incremental chunk cache).
- `backend/` — Commercial-safe local **FastAPI + Kokoro-82M (Apache-2.0) + Faster-Whisper** & CC0 SFX service (`backend/main.py`, `backend/audio_service.py`, port `8000`, health check `GET /api/health` → `{"status":"ok","tts_ready":true}`).
- `start_studio.bat` & `stop_studio.bat` — Silent background Windows launcher (zero PowerShell/console popups via `pythonw.exe` / hidden `WScript.Shell`) & clean port `5173`/`8000` stopper.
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
  - `.agents/skills/antigravity-credit-optimizer/SKILL.md`
  - `.agents/skills/story-production-pipeline/SKILL.md`
  - `.agents/skills/windows-silent-launch/SKILL.md`

## 7. Antigravity Credit & Context Optimization Rule

- **Locate Before Reading:** Never read whole large files (`timeline.js`, `ollamaDirector.js`, `ProceduralStage.tsx`, `AssetSandboxView.tsx`, `fallbackParser.js`). Locate exact line numbers first with a targeted `node`/`rg` lookup excluding `dist/`, `node_modules/`, and `.venv/`, then read only the `<= 120` lines needed.
- **Batch Parallel Tool Calls & Combined Checks:** Batch independent reads/edits in parallel, and combine verification into a single command (`cd c:\projects\Studio\frontend; npm.cmd test; if ($LASTEXITCODE -eq 0) { npm.cmd run build }`).
- **Lean Subagent Routing:** Use `flash_lite`/`flash` for narrow read-only lookups or browser smoke checks, and reserve main context for edits that require full codebase precision.
