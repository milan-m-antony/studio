---
name: antigravity-credit-optimizer
description: Rules and techniques for minimizing Antigravity token/credit consumption, tool round-trips, and context bloat while working in c:\projects\Studio.
---

# Antigravity Credit & Context Optimizer

Use this workflow whenever working in Studio so turns stay fast, cheap, and accurate.

## 1. Never Read Whole Large Files

Large files in Studio (`timeline.js` ~3,700 lines, `ollamaDirector.js` ~5,000 lines, `fallbackParser.js` ~3,800 lines, `ProceduralStage.tsx` ~3,500 lines, `AssetSandboxView.tsx` ~3,000 lines) will quickly burn context credits if read end-to-end.

1. Locate target lines first with a single fast `node` search (skipping `dist`, `node_modules`, `.venv`, `.git`, `__pycache__`):
   ```powershell
   node -e "const fs=require('fs'),ls=fs.readFileSync('c:/projects/Studio/frontend/src/procedural/engine/timeline.js','utf8').split('\n');ls.forEach((l,i)=>{if(l.includes('TARGET_SYMBOL'))console.log((i+1)+': '+l.trim());});"
   ```
2. Call `read_file` with tight `StartLine` / `EndLine` windows (`<= 120` lines).
3. Never walk `dist/` or `.venv/` during searches — `dist/` contains huge minified bundles that waste tool output tokens.

## 2. Batch Parallel Reads, Edits & Single-Command Verification

- Group independent `read_file`, `edit_file`, and `write_file` calls into the **same turn** so you spend 1 model turn instead of 4–5 sequential turns.
- Combine Node tests and TypeScript/Vite build into a single PowerShell check:
  ```powershell
  cd c:\projects\Studio\frontend; npm.cmd test; if ($LASTEXITCODE -eq 0) { npm.cmd run build }
  ```
- Only launch a browser subagent (`Model: "flash"`) when UI/DOM interaction or WebCodecs/Live Stage visual confirmation is actually needed; verify pure engine, planning, audio, and Canvas logic deterministically in `frontend/tests/engine.test.mjs` (completes in ~1–2s vs 30–60s browser sessions).

## 3. Right-Size Subagent Models & Tool Output

- Use `Model: "flash_lite"` or `"flash"` for narrow read-only codebase searches or log inspection.
- Keep `edit_file` `Target` blocks minimal (just enough surrounding lines to be unique) and never re-read unchanged sections.
- In `backend/main.py` checks, run a quick `python -m py_compile backend\main.py` instead of starting servers unless runtime API behavior needs live testing.
