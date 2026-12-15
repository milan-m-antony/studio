---
name: create-25d-asset
description: End-to-end Cutout Vector Puppet, Lit 3D Stage, Blueprint X-Ray, and Starred-RAG asset creation workflow across Forge and Sandbox.
---

# Creating High-Craft Cutout Vector Assets for Studio

Follow this workflow whenever generating, upgrading, validating, or curating custom HTML5 Canvas assets inside **Forge**, **Asset Library**, or **Action Sandbox**:

## 1. Style Target: Lit 3D World + Cutout Vector Puppet
All custom assets belong to one of 4 role architectures (matching `assetPromptBuilder.js`):
1. **`character`** — **Pill-Body / Bean-Character 2D Rigged Puppet** rendered on transparent `<canvas>` for `THREE.CanvasTexture` (`alphaTest: 0.4`, `castShadow: true`) with bold `#1c1917` ink outlines (`4px–8px`), oversized head, capsule torso, 2-joint stick limbs, and live facial acting (`blink`, `lookX`/`lookY`, eyebrows, mouth states, Faster-Whisper `jawOpen`).
2. **`equipment`** — **Hand-Held Cutout Prop / Weapon / Mount** (`#1c1917` ink contours) rendered right-facing at `(0,0)` so `flipX` mirrors left cleanly without `180°` upside-down rotation.
3. **`background`** — **`#1d4ed8` Blue Blueprint X-Ray (`60px` grid)** or custom perspective backdrop with zoom/shake overshoot bounds (standard Western/Castle/Workshop/City/Forest sets render natively as Lit 3D Three.js sets).
4. **`overlay`** — **Screen-Space Cutout FX** (1-frame impact flashes, speed lines, comic starbursts, weather streaks) keeping captions safe (`y < 1440` on `1080×1920`).

## 2. Two-Pass Hybrid AI Synthesis & Self-Repair
1. **Strict ★ Starred RAG Retrieval:** `retrieveCategorizedReferences()` prioritizes ★ Starred assets (`getRagReferenceAssetIds()`) so new code learns directly from user-approved Cutout specimens.
2. **Code Compilation & Sandboxed Evaluation:** Every candidate passes `sanitizeCustomDrawCode()` -> `compileCustomDrawCode()` -> multi-pose headless execution verifying `saveDepth === 0` and clean `draw` output.
3. **Pass 1 / Pass 2 Repair:** Inspect rendered bounding box, ink outline contrast, flipX orientation, and visual framing before saving via `saveCustomAsset()`.
4. **Metadata Headers:** Support JSDoc / `// @name`, `// @description`, `// @tags`, `// @actions`, and `// @anchor` tags so `extractActionsFromDrawCode()` discovers every supported action dynamically from code.
5. **Verification:** Always finish by running `cd c:\projects\Studio\frontend; npm.cmd test; if ($LASTEXITCODE -eq 0) { npm.cmd run build }`.
