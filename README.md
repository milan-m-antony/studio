<div align="center">

# 🎬 Studio

**2D Cartoon in a Lit 3D World Studio · CC0 GLB `setPresets` + Post-Processing (`Ink / DOF / Bloom`) · Kokoro-82M + Faster-Whisper Word Sync · Auto CC0 Foley (`-3 dBFS` WAV) · `1080×1920` WebCodecs `.MP4` Export**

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
| **🌍 Lit 3D Sets & Post-Processing (`threeStageRenderer.js`, `setBuilder.js`)** | Data-driven CC0 Kenney GLB `setPresets` (`town_day`, `town_golden`, `home_interior`, `office`, `school_hall`, `countryside_river_bridge`, `castle_courtyard`, `workshop_lab`) with `MeshToonMaterial`, `PCFSoftShadowMap`, `THREE.Fog`, `EffectComposer` (`Ink` + `BokehPass` DOF + `UnrealBloomPass`), and continuous gliding `THREE.PerspectiveCamera` (`computeShotCamera`). |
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
    │   │   ├── assets/         # 16-category catalog, 10-asset sets, Starred RAG, compiler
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

## 🧩 4-Role Asset Forge & AI Copy Prompts
In **Forge** and **Asset Lab**, every generated/copied prompt adapts cleanly to our **Lit 3D World + `CanvasTexture` Bean Puppet + `#1d4ed8` Blue Blueprint** architecture:
- **Equipment** (`primaryGrip` / `groundWorld`): Bold `#1c1917` cel-outlined weapons/props drawn right-facing (`+X`) so `flipX` mirrors left cleanly (never `180°` upside down), wired for `recoilPulse`.
- **Character** (`CanvasTexture` in Lit 3D): Transparent canvas with ground origin `(0, 0)`, Bean-Character proportions, `<= 3s` blinking/facial acting keyframes, `squashStretch`, and Faster-Whisper `jawOpen` speech sync.
- **Background** (`background`): `#1d4ed8` Blue Blueprint X-Ray schematic cutaways or bespoke perspective backdrops rendered with zoom/shake overshoot bounds.
- **Overlay / FX** (`overlay`): Transparent screen-space comic FX & 1-frame impact flashes keeping the `1080×1920` Shorts caption safe zone (`y < 1440`) unobstructed.

---

## 🧪 Verification & Production Build

On Windows PowerShell, use `npm.cmd` inside `frontend/`:

```bash
cd frontend
npm.cmd test
npm.cmd run build
```
