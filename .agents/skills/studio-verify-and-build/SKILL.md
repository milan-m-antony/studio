---
name: studio-verify-and-build
description: >-
  Standard verification, build, and service healthcheck workflow for Studio
  on Windows. Use after any code change in frontend/ or backend/, before reporting
  work as done, or when diagnosing test/TypeScript/Vite build failures.
---

# Studio Verify and Build Workflow

Follow this checklist in order whenever verifying changes in `c:\projects\Studio`.

## 1. Frontend Tests & Production Build (Windows)

On Windows PowerShell, **always invoke `npm.cmd`** (`npm` resolves to `npm.ps1`, which is blocked by execution policy).

Run both tests and production build from `c:\projects\Studio\frontend`:

```powershell
cd c:\projects\Studio\frontend
npm.cmd test
$testExit = $LASTEXITCODE
npm.cmd run build
$buildExit = $LASTEXITCODE
exit ($testExit -bor $buildExit)
```

### Pass Criteria
- `npm.cmd test` (`node tests/engine.test.mjs`) outputs `ALL STUDIO ENGINE TESTS PASSED` with exit code `0`.
- `npm.cmd run build` (`tsc -b && vite build`) finishes with zero TypeScript (`tsc -b`) or Vite bundler errors and exit code `0`.
- If `.d.ts` type errors occur after editing `.js` files under `frontend/src/procedural/`, sync the matching `.d.ts` declarations before re-running.

## 2. Automated Strict `renderAt` & Custom-Asset Smoke Check

After any edit to `frontend/src/procedural/engine/` or `frontend/src/procedural/assets/`, run a strict Node `renderAt` check (with a custom opponent asset, strict `NaN`/negative-radius checks, and `save`/`restore` balance checks) before finishing:

```powershell
cd c:\projects\Studio\frontend
node -e "import('./src/procedural/engine/timeline.js').then(({ renderAt }) => { const chk = (n, ...v) => { for (const x of v) if (typeof x === 'number' && !Number.isFinite(x)) throw new Error(n + ' NaN'); }; const grad = { addColorStop: (o) => chk('stop', o) }; let saves = 0; const ctx = new Proxy({}, { get: (t, k) => k === 'save' ? () => { saves++; } : k === 'restore' ? () => { saves--; if (saves < 0) throw new Error('restore underflow'); } : k === 'createRadialGradient' ? (a,b,r0,c,d,r1) => { chk('rad', a,b,r0,c,d,r1); if (r0 < 0 || r1 < 0) throw new Error('neg grad r'); return grad; } : k === 'createLinearGradient' ? (...a) => { chk('lin', ...a); return grad; } : k === 'arc' ? (x,y,r) => { chk('arc', x,y,r); if (r < 0) throw new Error('neg arc r'); } : k === 'ellipse' ? (x,y,rx,ry) => { chk('ell', x,y,rx,ry); if (rx < 0 || ry < 0) throw new Error('neg ell r'); } : k === 'measureText' ? () => ({ width: 40 }) : (...a) => chk(String(k), ...a) }); const opp = { id: 'c_opp', isCustom: true, name: 'Dragon', assetRole: 'character', anchor: 'groundWorld', supportedActions: ['Idle','Walk','Attack'], drawCode: 'ctx.fillRect(-10,-40,20,40);' }; const state = { mood: 'horror', orientation: 'portrait', template: 'standoff', selectedCustomAssetIds: ['c_opp'], shots: [{ start: 0, end: 8, camera: 'wide_establishing', text: 'walk', action: 'walk' }, { start: 8, end: 16, camera: 'opponent_closeup', text: 'look', action: 'look' }, { start: 16, end: 24, camera: 'action_tracking', text: 'run', action: 'run' }, { start: 24, end: 30, camera: 'victory_wide', text: 'celebrate', action: 'celebrate' }] }; for (const sec of [0.5, 9.17, 17.74, 25.0]) { saves = 0; renderAt(ctx, 540, 960, sec, state, false, null, [opp]); if (saves !== 0) throw new Error('unbalanced saves at ' + sec); } console.log('STRICT RENDERAT SMOKE PASSED'); })"
```

- Put any longer ad-hoc Node smoke scripts in the conversation scratch directory rather than inside `c:\projects\Studio`.
- If a temporary `verify_*.mjs` file is created in the workspace, delete it as soon as the check passes.
- Remember `npm.cmd test` runs in pure Node.js without `document`/`window` — ensure any new helper imported by engine/director tests guards DOM calls with `typeof document !== 'undefined'`.

## 3. Backend Checks (When `backend/` Is Modified)

1. Syntax check & unit import in `c:\projects\Studio\backend`:
   ```powershell
   python -m py_compile c:\projects\Studio\backend\main.py
   ```
2. Verify local FastAPI Edge-TTS health when running:
   - `GET http://127.0.0.1:8000/api/health` returns HTTP `200` with `{"status": "ok", "tts_ready": true}`.
