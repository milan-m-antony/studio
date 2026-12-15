---
name: story-production-pipeline
description: End-to-end debugging and extension runbook for Studio's 4-Act Edutainment Shorts pipeline (Story -> Decoupled Script -> Production Planner -> Creative Memory -> Audio Licence -> Timeline -> 1080x1920 MP4 Export).
---

# Studio — 4-Act Edutainment Shorts Pipeline Runbook

Use this workflow when extending or debugging Studio's Story-to-Video execution in `frontend/src/procedural/`:

## 1. Pipeline Stages & Contracts
1. **Story Concept & 4-Act Edutainment Script (`ollamaDirector.js`):**
   - `proposeStoryWithAI` & `buildScriptWithAI` structure concepts into 4 tight Edutainment beats: **Curiosity Hook -> Comedic Skit & Reaction -> `#1d4ed8` Blueprint "Aha!" Reveal -> Twist Finale** (targeting `'edutainment_cutout'` by default when no custom Story Pack is locked).
   - **Decoupled Audio vs. Visuals:** `voiceCues[]` hold complete, unclipped sentences (`~2.4 words/sec`) while `visualCuts[]` / `sceneShots[]` switch rapid visual framing every `1.5s–4s`.
   - `edutainmentPresets.js` provides deterministic verification presets such as `buildCowboyFiveBulletsPreset()`.
2. **Edit Router (`editRouter.js`):**
   - `resolveStructuredEditIntent` handles deterministic in-place edits without full regeneration: `replace_asset`, `remove_asset`, `add_asset`, `set_duration`, `switch_style`, `blueprint_cutaway`, and `puppet_expression`.
3. **Production Planner & Asset Matching (`productionPlanner.js` + `assetRegistry.js`):**
   - `planProductionFromScript` builds the scene-level requirement manifest, matches ★ Starred & Story Pack assets, tracks continuity IDs, and converts manifests via `manifestToScenePatch()`.
4. **Lit 3D Stage & Deterministic Compositing (`threeStageRenderer.js` + `timeline.js` + `characters.js` + `environment.js`):**
   - Native **`1080×1920` (9:16) @ 60fps** canvas with `renderAt(ctx, W, H, t, state)`, `computeShotCamera`, and `window.renderAtTime(seconds)`.
   - Renders Lit 3D procedural biome sets (`western`, `medieval`, `workshop`, `market`, `city`, `forest`) with `HemisphereLight`, `PCFSoftShadowMap`, `THREE.Fog`, and `THREE.PerspectiveCamera` + ground-anchored 2D `CanvasTexture` Bean Puppets (`alphaTest: 0.4`, `castShadow: true`) composited synchronously (`preserveDrawingBuffer: true`) beneath razor-sharp screen-space `#1d4ed8` Blueprint X-Ray beats, whip-pan transitions (`~0.16s`), and borderless `2–4` word karaoke captions (`H * 0.775`), with Node-safe 2D perspective fallback.
5. **Voice, SFX & Incremental Locked-Shot MP4 Export (`ProceduralStage.tsx` + `audioMixer.js` + `mp4Exporter.js`):**
   - Edge-TTS (`backend/main.py`) + Web Speech male-priority narrator synced to `voiceCues[]`, mixed with CC0 SFX/music into WebCodecs `.MP4`, reusing encoded chunks for `locked` shots (`shotId` + `configHash`) cleanly.

## 2. Verification Command
Always run inside `c:\projects\Studio\frontend`:
```powershell
npm.cmd test; if ($LASTEXITCODE -eq 0) { npm.cmd run build }
```
