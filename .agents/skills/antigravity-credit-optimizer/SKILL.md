---
name: antigravity-credit-optimizer
description: Rules and techniques for minimizing Antigravity token/credit consumption, tool round-trips, and context bloat while working in c:\projects\Studio.
---

# Antigravity Credit & Context Optimizer

Use this workflow whenever working in Studio so turns stay fast, cheap, and accurate.

## 1. Never Read Whole Large Files

Large files in Studio (`timeline.js` ~3,700 lines, `ollamaDirector.js` ~5,000 lines, `fallbackParser.js` ~3,800 lines, `ProceduralStage.tsx` ~3,500 lines, `AssetSandboxView.tsx` ~3,000 lines) will quickly burn context credits if read end-to-end.

1. Locate target lines first with PowerShell `Select-String` or a fast `node` one-liner (never `rg` which is absent on Windows here, and never walk `dist/`, `node_modules/`, `.venv/`, `.git/`):
   ```powershell
   Select-String -Path "c:\projects\Studio\frontend\src\procedural\engine\timeline.js" -Pattern "TARGET_SYMBOL"
   ```
2. Call `read_file` with tight `StartLine` / `EndLine` windows (`<= 100` lines).
3. Never re-read unchanged sections or read `dist/` minified bundles.

## 2. Batch Parallel Reads, Edits & Single-Command Verification

- Group independent `read_file`, `edit_file`, and `write_file` calls into the **same turn** so you spend 1 model turn instead of 4–5 sequential turns.
- Combine Node tests and TypeScript/Vite build into a single PowerShell check:
  ```powershell
  cd c:\projects\Studio\frontend; npm.cmd test; if ($LASTEXITCODE -eq 0) { npm.cmd run build }
  ```
- During multi-edit iteration, run `npm.cmd test` (~1–2s) first for fast logic checks, and run the full `tsc -b && vite build` once at the end of a milestone.
- Only launch a browser subagent (`Model: "flash"`) when UI/DOM interaction or WebCodecs/Live Stage visual confirmation is actually needed; reuse the existing subagent via `send_message` for follow-ups on the same tab instead of spawning a new browser session.

## 3. Right-Size Subagent Models, Windows Sandbox & Story Packs

- Use `Model: "flash_lite"` or `"flash"` for narrow read-only codebase searches, log inspection, or browser smoke checks.
- Keep `edit_file` `Target` blocks minimal (just enough surrounding lines to be unique).
- On Windows, run `npm.cmd install` (registry access) and `git add/commit/push` (`.git/index.lock` + network) with `BypassSandbox: true` directly rather than burning a failing sandboxed retry turn.
- Scope AI & RAG prompts with **Story Packs** (`getCatalogForPack`) whenever working on a themed story so Ollama/Gemini receive 5–12 relevant Pack assets instead of all 90+ Library items.
- In `backend/main.py` checks, run `python -m py_compile backend\main.py` instead of starting servers unless runtime API behavior needs live testing.
