# Studio Code & 2.5D Asset Standards

Follow these conventions when writing or reviewing code in `frontend/`, `backend/`, and procedural Canvas 2.5D assets.

## 1. Subject-Tailored Actions Rule

- **Never** hardcode a fixed, one-size-fits-all `actions` array (such as forcing `Idle, Walk` on everything).
- Dynamically derive `actions` from each subject's detected identity, anatomy, category, and `assetRole`:
  - **Animals & Quadrupeds:** `Idle`, `Walk`/`Trot`, `Gallop`/`Run`, `Graze`, `RearUp`, `Hop`, `Swim`, `Flap` (matched to species).
  - **Bipeds / Humans / Characters:** `Idle`, `Walk`, `Run`, `Jump`, `Attack`/`Slash`, `Overthink`, `PhoneScroll`, `Wave`.
  - **Vehicles & Mechs:** `Idle`, `Drive`/`Cruising`, `Boost`, `Brake`, `HeadlightsOn`.
  - **Props, Landscapes & FX:** `Idle`, `Active`/`Glowing`, `Open`/`Closed`, `Burst`/`AlarmRinging`, `Dawn`/`Day`/`Night`, `Light`/`Medium`/`Heavy`, `Fade`.

## 2. Canvas 2.5D Rig Contract (`draw(ctx, state, t, helpers)`)

1. **Supported Formats:**
   - Preferred module object: `export default { actions: [...], draw(ctx, state, t, helpers) { ... } }`.
   - Also support bare Studio Sandbox scripts with `// @actions: ...` (note: top-level `ctx`, `state`, `t`, `helpers`, `scale`, `action`, `width`, `height`, `groundY`, `camX`, `anchors` are injected by `compileCustomDrawCode` — never redeclare those scope identifiers with `const`/`let`/`var`).
2. **Action Normalization:**
   - Always normalize action comparisons to lowercase inside `draw`:
     `const act = String((state && state.action) || (helpers && helpers.action) || 'idle').toLowerCase();`
   - Never compare against TitleCase literals like `'Roll'` or `'Jump'` cleanly without normalizing.
3. **Runtime Parameters:**
   - Read scale safely: `const s = (helpers && helpers.scale) || (state && state.scale) || scale || 1;`
   - Read elapsed seconds `t` and bounded `progress` (`0..1`, e.g., `(state && state.progress) ?? ((t * 0.45) % 1)`).
4. **One-Shot vs. Cyclic Physics:**
   - **One-shot acrobatic, impact, or burst actions** (e.g., `Roll`, `Jump`, `Attack`, `Slash`, `Landing`, `Burst`, `Explosion`) must execute **one complete physical cycle** and cleanly resolve rather than spinning endlessly:
     1. **Anticipation** (crouch/coil before impulse)
     2. **Ballistic / rotational arc** (flight/spin/swing Peak)
     3. **Contact squash & stretch** (impact deformation at landing/strike)
     4. **Damped harmonic settle** (`exp(-damping * u) * cos(...)` back to rest stance)
   - **Cyclic actions** (`Idle`, `Walk`, `Run`, `Gallop`, `Fly`, `Swim`, `Flow`, `Hover`) must loop smoothly with continuous periodic motion from `t` and never stall at a static frame.
5. **2.5D Visual Quality & No-Regression Guard:**
   - Grounded subjects place feet/base contact at local `(0, 0)` (drawing upward into negative `y`) with a grounded contact shadow ellipse at `y = 0`.
   - Separate far-side limbs/wings with darker shading than near-side parts for clear 2.5D silhouette readability.
   - Use multi-stop `createLinearGradient` / `createRadialGradient` fills, inked outlines (`#0f172a` or category palette outline), `helpers.drawRimLight` edge highlights, and `helpers.glowCtx` for emissive blooms.
   - Generate rich multi-part geometry (`>= 8` distinct canvas drawing primitives across `>= 2` colors for characters/props; never degenerate blobs or bare stick figures).
   - **No-Regression Rule:** When handling iterative Sandbox **Apply** refinements or Forge `"more detailed"` prompts (`previousBlueprint`), preserve and enrich existing sculpted anatomy, markings, and multi-action branches — never regress a detailed rig into simplified ovals or drop existing actions.

## 3. Code Hygiene & Temporary Files

- Keep `.d.ts` files strictly aligned with `.js` module exports.
- Remove any temporary smoke scripts (e.g., `verify_*.mjs`, scratch canvas dumps) immediately after verification completes so `c:\projects\Studio` stays clean.

## 4. Runtime Safety & Automated Error-Prevention

- **No Temporal Dead Zone (TDZ) Access:** In `timeline.js` (`renderAt`), never reference `const`/`let` variables (such as `isRunning`, `isWalking`, `shotAction`) before their declaration line. Always verify custom opponent & custom hero code paths in Node before finishing.
- **Strict Canvas2D Safety:** Never pass `NaN`, `Infinity`, or negative radii (`r < 0`) to `ctx.arc`, `ctx.ellipse`, `ctx.createRadialGradient`, or `ctx.createLinearGradient`, and keep `ctx.save()` / `ctx.restore()` balanced on every branch.
- **ErrorBoundary & Frame Guards:** Preserve `StudioErrorBoundary` in `frontend/src/main.tsx` and `try / catch` around `renderAt(...)` in `ProceduralStage.tsx` so a single-frame draw or React render error never blanks the viewport.
- **Resilient AI / Ollama Fallback:** Never dead-end on `Model ... returned incomplete story JSON` or local Ollama timeouts in `ollamaDirector.js`; extract structured JSON scripts when present and fall back cleanly to `buildStoryProposalLocally` / `buildEquipmentBlueprintLocally`.

## 5. Central Engine, Rescue Physics, VFX & Continuous TTS Sync

- **Central Procedural VFX (`frontend/src/procedural/engine/fx.js`):** Use `drawImpactCracks`, `drawHitSplatter`, `drawDustPlume`, `drawSlashArc`, and `drawJumpMotionTrail` instead of plain circles or boxes for impacts, wall/ground fractures, splatters, jumping/landing dust, and melee/action trails.
- **Biomechanical Actions & Spine Alignment (`characters.js`):**
  - Align cloaks/tunics to the `(hip -> shoulder)` spine vector whenever `Math.abs(spineAngle) > 0.14` so lying, kneeling, and diving characters never render upright cones.
  - Keep `drawFallenStickMan` and `drawHelperStickMan` rescue kinematics physically grounded (lying flat -> knee-bend -> hand-to-hand clasp -> counterweight pull-up -> standing) and ensure companions/animals (`dog_companion`) never overlap the fallen character.
- **Per-Shot Asset Gating & Multi-Prop Spacing (`timeline.js`):** Respect `activeShot.activeAssetIds` so unneeded side characters/props stay hidden in scenes that do not use them, and spread multiple `groundWorld` props horizontally across the stage.
- **Full-Duration Voiceover Pacing (`ProceduralStage.tsx` + `audioMixer.js`):** Trim Edge-TTS leading/trailing silence (`measureSpeechWindow`) and pass `maxPostVoiceGapSec = null` to `rebalanceShotsWithTtsDurations` so scenes span the full user-selected duration (e.g. `60s`) without shrinking, while avoiding live `ProceduralSfxEngine` double-playback when `ttsAudioBufferRef` is active.
- **Hybrid AI Routing, Starred RAG & Dataset Feedback (`ollamaDirector.js`):** Respect persisted `routing_mode` (`auto_hybrid` | `gemini_priority` | `ollama_priority`) with automatic cross-engine failover, boost Starred Library assets (`getRagReferenceAssetIds()`) in `selectLibraryReferenceExamples`, and log verified forged blueprints via `appendDatasetRecord`.
