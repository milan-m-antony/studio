# Studio Code & Lit 3D Cutout Edutainment Standards

All procedural visual assets, Cutout Bean puppets, Lit 3D environments, Blueprint X-Ray cutaways, and runtime files in `c:\projects\Studio` must follow these architectural and artistic rules:

## 1. Visual Silhouette & "2D Cartoon in a Lit 3D World" Aesthetics
- **Target Craftsmanship:** High-contrast **Cutout Vector Puppetry inside Lit Three.js 3D worlds** (OverSimplified / Cyanide & Happiness / Strange-But-True Edutainment Shorts style).
- **Mandatory Bold Ink Contour (`#1c1917`):** Characters, clothing props, midground buildings, fences, and focal props use crisp dark ink strokes (`4px–8px` at `1080×1920` scale) so silhouettes pop cleanly on mobile viewports.
- **Pill-Body / Bean-Character 2D Rig (`drawBeanPuppet`):**
  - Oversized circular/oval heads, capsule/pill torsos, and 2-joint bent stick limbs (`shoulder -> elbow -> wrist`, `hip -> knee -> ankle`).
  - **Live Facial Acting:** Never draw static frozen faces. Puppets animate deterministic blinking (per-actor hash-seeded interval `0.5–2.3s`, duration `0.13s`), pupil tracking (`lookX`, `lookY`), expressive eyebrows (`neutral`, `furrowed`, `raised`, `smug`, `laugh`), mouth shapes (`smile`, `smirk`, `open_o`, `laugh`, `scream`, `chew`, plus `half_lid` eyes), sweat drops, and falling tears.
  - **Directional Prop Grip (`flipX`):** Attach held weapons/tools cleanly to active hand coordinates; always mirror facing with `flipX` rather than rotating directional props upside down `180°`.
- **2D Cartoon in a Lit 3D World (`threeStageRenderer.js` + `timeline.js`):** In `'edutainment_cutout'` mode inside WebGL-capable browsers, Three.js renders lit 3D biome environments (`HemisphereLight`, `PCFSoftShadowMap` `DirectionalLight`, `THREE.Fog`, `PerspectiveCamera` driven by `computeShotCamera`) with 2D vector puppets mounted via offscreen `THREE.CanvasTexture` `PlaneGeometry` (`alphaTest: 0.4`, `castShadow: true`) and synchronous WebGL-to-2D overlay compositing (`preserveDrawingBuffer: true`), with clean automatic fallback to 2D Canvas perspective in Node tests.
- **1-Point Perspective Backdrops (`drawCutoutPerspectiveBackdrop`):** Multiplane 2D perspective fallback for non-WebGL / Node evaluation across `western`, `workshop`, `market`, `city`, `forest`, and `cosmic` biomes.
- **Blueprint / X-Ray Infographic Cutaways (`drawBlueprintXRayScene`):** Science/mechanical reveals composite screen-space over `#1d4ed8` Blueprint Grids (`60px` white grid lines) (`wheel_axle`, `gears_lever`, `pin_balloon`, `revolver_five`, `revolver_six`).
- **Per-Shot Locking & Caching:** Every `SceneShot` carries deterministic `shotId`, `locked`, and `configHash` (`computeShotConfigHash`, `syncShotLocksAndHashes`) so unchanged locked shots replay cached H.264 `EncodedVideoChunk`s in `mp4Exporter.js` without re-rendering WebGL frames.

## 2. Deterministic Engine & Math Purity
- **Canvas Context Stack Discipline:** Every `ctx.save()` **must** have a guaranteed matching `ctx.restore()` before returning. Automated tests assert `saveDepth === 0` after `renderAt(...)`.
- **Order-Independent Deterministic Evaluation:** Frame evaluation (`renderAt(ctx, W, H, t, state)` and `window.renderAtTime(seconds)`) must depend strictly on absolute timestamp `t`, never mutable playback counters or `Math.random()`.
- **Decoupled Timing Model:** Visual cuts (`visualCuts[]` / `sceneShots[]`) advance rapidly every `1.5s–4s`, while narration (`voiceCues[]`) holds complete unclipped sentences (`~2.4 words/sec`), paired with screen-space `2–4` word borderless karaoke captions at `H * 0.775`.

## 3. Starred-Only Asset Library & Runtime Resilience
- **Strict ★ Starred RAG Discipline:** Do not inject legacy built-in fantasy defaults into prompts. Asset RAG (`retrieveCategorizedReferences`) and pruning (`pruneUnstarredAssets`) prioritize ★ Starred Library assets, removing unstarred noise in Studio browser storage while keeping core Node unit test fixtures deterministic.
- **Sanitized Dynamic Compilation:** User/AI asset code must pass `sanitizeCustomDrawCode` and `compileCustomDrawCode` safely with `ctx.save()`/`ctx.restore()` protection.
- **Node Guard:** Any browser DOM / offscreen `<canvas>` check **must** be guarded with `typeof document !== 'undefined'` with a clean Node fallback so `npm.cmd test` stays green.
- **TypeScript Declaration Sync:** Public API additions or signature changes in `.js` files must immediately update sibling `.d.ts` files and pass `npm.cmd run build`.
