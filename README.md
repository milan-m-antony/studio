<div align="center">

# 🎬 Studio

**16-Style All-Skills 3D & 2D Shorts Studio · CC0 GLB `setPresets` + Three.js Post-Processing (`Ink / DOF / Bloom`) · Kokoro-82M + Faster-Whisper Word Sync (`3.5 WPS`) · Auto CC0 Foley (`-3 dBFS` WAV) · `1080×1920` WebCodecs `.MP4` Export**

![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Kokoro--82M-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![WebCodecs](https://img.shields.io/badge/Export-H.264%20.MP4-F5CE4E?style=for-the-badge)

</div>

---

## ✨ Overview

**Studio** is a browser-first **"2D Cartoon in a Lit 3D World"** Edutainment Shorts engine (`1080×1920` 9:16 & `1920×1080` 16:9). Pitch a story or paste a script and Studio runs a **Think → Plan → Create → Inspect → Fix** loop over **CC0 Kenney GLB `setPresets`** (`setBuilder.js` with `MeshToonMaterial`, `HemisphereLight`, `PCFSoftShadowMap`, `THREE.Fog`, and `EffectComposer` Ink/DOF/Bloom post-processing), mounts crisp **Multi-Angle Modular Bean-Character 2D Vector Puppets** (`THREE.CanvasTexture`, `front`/`three_quarter`/`side`/`back` angles, `alphaTest: 0.4`, `castShadow: true`) inside a gliding `THREE.PerspectiveCamera`, composites screen-space **In-World Dimension/Thought Callouts & Blueprint X-Ray** cutaways + Faster-Whisper 1–3 word safe-zone captions on top, and exports `.MP4` via **WebCodecs** with **in-browser frame/audio QA**.

---

## 🚀 Core Capabilities

| Area | Highlights |
| :--- | :--- |
| **🎨 16-Style All-Skills Picker (`styleBibles.js`, `StyleSkillPicker.tsx`)** | Portal-rendered hover-preview selector with real YouTube reference thumbnails grouped into **8 Three.js 3D styles** (Rick Clips, Zack D. PBR, Fern Noir, 3D Cutaway, Three D Series, Blocky 3D, Claymation, Zelva 2.5D) and **8 2D Vector/Canvas styles** (All Answers Blueprint, CGP Grey Essay, Vox Editorial, MinutePhysics Doodle, Paint Comic, Aimkid Rubber-Hose, Shadow Puppet, Ghibli Cooking ASMR). |
| **🛠️ Unified 2D / 3D Sandbox (`AssetSandboxView.tsx`, `ThreeSandboxView.tsx`)** | Flip seamlessly between **2D Cutout Sandbox** (29 skeleton actions, modular wardrobe & socket composer) and **3D Three.js Sandbox** (`Parts & Rig` `.GLB` transform/material/mesh inspector, surgical **`Edit (Patch)`**, Photo-to-3D, auto-detected 3D actions, `Auto Fix`, `Save Copy`, and persistent `.GLB` storage via `/api/library/assets/save` + IndexedDB fallback) with automatic `Detect from Code` metadata and live 3D WebGL hover previews in Library (`AssetHoverPreview.tsx`). |
| **🌍 Lit 3D Sets & Post-Processing (`threeStageRenderer.js`, `setBuilder.js`)** | Data-driven CC0 Kenney GLB `setPresets` (`town_day`, `town_golden`, `home_interior`, `office`, `school_hall`, `countryside_river_bridge`, `castle_courtyard`, `workshop_lab`, `pirate_ship_deck`) with `MeshToonMaterial`, `PCFSoftShadowMap`, `THREE.Fog`, `EffectComposer` (`Ink` + `BokehPass` DOF + `UnrealBloomPass`), and continuous gliding `THREE.PerspectiveCamera` (`computeShotCamera`). |
| **🎭 Multi-Angle Bean Puppets (`characters.js`, `CanvasTexture`)** | Head-unit proportioned **Bean-Character Puppets** (`drawBeanPuppet`) with `front`/`three_quarter`/`side`/`back` angles, 5-frame snappy easing + dead-still holds, deterministic blinks, `flipX`-safe socketed equipment (`headWorld`, `torsoWorld`, `hipWorld`, `primaryGrip`), and Faster-Whisper jaw sync. |
| **🎙️ Kokoro-82M + Faster-Whisper & Auto CC0 SFX** | Local **Kokoro-82M** (Apache-2.0: `am_michael`, `am_adam`, `bm_george`) narration + **Faster-Whisper** exact word-level caption & jaw sync, mixed (`0 dB` speech / `-18 dB` ducked music) with auto-cached Kenney/Wikimedia CC0 `-3 dBFS` `48 kHz` WAV Foley in `assets/sfx/` (`sfxResolver.js`). |
| **✅ Automated Storyboard Linter & `.MP4` Export** | `validateStoryboard.js` auto-patches speech cue word pacing, `<=3s` facial beats, `flipX` weapon orientation, and Shorts caption safe-zone (`y < 1440`), feeding WebCodecs `.MP4` export with per-shot `shotId`/`locked`/`configHash` incremental caching. |

---

## 🏗️ Architecture

```mermaid
flowchart LR
  User["Creator Prompt / Script / Preset"] --> Director["Hybrid AI Director & 4-Act Planner"]
  Director -->|"Starred Cutout RAG + Per-Shot Locks"| Registry["Starred Asset Library & sceneState"]
  Registry --> Three["Lit 3D Three.js Stage + 2D CanvasTexture Actors"]
  Three -->|"preserveDrawingBuffer Synchronous Composite"| Overlay["Screen-Space Blueprint X-Ray & Bold Captions"]
  Overlay --> Export["WebCodecs .MP4 Exporter (Locked-Shot Cache + Audio Mix)"]
```

---

## 📁 Project Structure

```text
Studio/
├── .agents/                    # Workspace coding standards & verification skills
├── AGENTS.md                   # Mandatory agent workspace contract
├── README.md
├── start_studio.bat            # Windows launcher for backend + frontend
├── assets/
│   ├── sfx/                    # Auto-cached -3 dBFS 48kHz CC0 Foley WAVs + _manifest.json
│   └── music/                  # Optional local YouTube Audio Library tracks (-18 dB ducked)
├── backend/
│   ├── audio_service.py        # Kokoro-82M + Faster-Whisper + Kenney/Wikimedia CC0 SFX pipeline
│   ├── main.py                 # FastAPI TTS/SFX & health check server (port 8000)
│   └── requirements.txt        # Python dependencies (kokoro-onnx, faster-whisper, soundfile)
├── dataset/
│   └── studio_finetune.jsonl   # Verified asset & story training pairs
└── frontend/
    ├── src/
    │   ├── components/         # Stage, AI Studio, Library, Sandbox, Gallery, Settings
    │   ├── procedural/
    │   │   ├── assets/         # 16-category catalog, 10-asset sets, Starred RAG, compiler, IndexedDB GLB cache (`glbIdbStore.ts`)
    │   │   ├── director/       # Hybrid Gemini/Ollama director, Vision Pass 1/2, telemetry
    │   │   ├── engine/         # Timeline, characters, environment, fx, audioMixer, sfx, 3D
    │   │   ├── export/         # WebCodecs H.264/AAC .MP4 exporter
    │   │   └── state/          # Scene state, shot pacing, mood presets
    │   ├── App.tsx
    │   ├── api.ts
    │   └── types.ts
    ├── tests/
    │   └── engine.test.mjs     # Deterministic Node engine test suite
    └── package.json
```

---

## ⚡ Getting Started

- **Prerequisites:** `Node.js 18+`, `Python 3.10+`, and **`FFmpeg`** (required for Kokoro-82M WAV silence trimming & `-3 dBFS / 48 kHz` CC0 SFX normalization).

### 1. Run the Frontend
```bash
cd frontend
npm install
npm run dev
```

### 2. Run the Commercial-Safe Audio Backend (Kokoro-82M + Faster-Whisper + CC0 SFX)
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

> **Windows Quick Launch:** Run `start_studio.bat` from the repository root to start the backend (`:8000`) and Vite (`:5173`) silently without popping console windows. Run `stop_studio.bat` to stop them cleanly.

---

## 🧩 Unified 2D / 3D Sandbox & Automatic Asset Detection
In **Sandbox** (`2D Cutout` ↔ `3D Three.js`), **Detect from Code** automatically classifies assets, extracts actions (`// @actions: ...`), and assigns metadata (`category`, `subCategory`, `tags`, `anchor`) without manual role switching:
- **2D Cutout Sandbox**: Rig & Customize multi-angle Bean-Character puppets (`front`, `three_quarter`, `side`, `back`), modular wardrobe sockets (`headWorld`, `torsoWorld`, `hipWorld`, `primaryGrip`), and `#1d4ed8` Blueprint / FX cutouts.
- **3D Three.js Sandbox**: Left-side interactive WebGL viewport (`ISO / FRONT / SIDE / TOP`, PBR/Toon finishes, outline, spin, zoom, live 3D actions) + right-side `New Asset`, `Copy AI Prompt` (guided by saved 3D references), `Library Sample` browser, `AI Forge & Photo-to-3D`, surgical **`Edit (Patch)`** (JSON `.GLB` material/transform/visibility patches & Three.js code search-replace), **`Parts & Rig`** inspector, `Auto Fix`, `.GLB/.GLTF/.OBJ/.PNG` export, **Save 3D Asset in Folder Library** (with empty-asset validation), and **Save Copy** (duplicates as a new asset variant).
- **Persistent `.GLB` Storage**: Binary `.GLB` models persist to disk via `POST /api/library/assets/save` (`GET /api/library/files/{asset_id}/{filename}`) with automatic browser IndexedDB (`glbIdbStore.ts`) fallback when the backend is offline or a `.GLB` exceeds `localStorage` limits.
- **2D / 3D Library (`AssetLibraryView.tsx`, `AssetHoverPreview.tsx`)**: Filter by `All`, `2D`, or `3D`, with live animated 2D canvas and offscreen Three.js WebGL 3D hover previews.

---

## 🧪 Verification & Production Build

On Windows PowerShell, use `npm.cmd` inside `frontend/`:

```bash
cd frontend
npm.cmd test
npm.cmd run build
```
