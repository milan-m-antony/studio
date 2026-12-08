<div align="center">

# 🎬 Studio

**Procedural 2.5D HTML5 Canvas Animation Studio · Hybrid Gemini + Ollama AI Director · Client-Side WebCodecs `.MP4` Export**

![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Edge--TTS-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![WebCodecs](https://img.shields.io/badge/Export-H.264%20.MP4-F5CE4E?style=for-the-badge)

</div>

---

## ✨ Overview

**Studio** is a browser-first procedural 2.5D animation and short-film creation suite. Write or pitch a story idea, forge custom articulated Canvas 2.5D characters, props, worlds, and weather FX with AI or code, mix CC0 music and Edge-TTS narration automatically, and export crisp **24 / 30 / 60 FPS `.MP4`** videos directly in the browser via **WebCodecs**.

---

## 🚀 Core Capabilities

| Area | Highlights |
| :--- | :--- |
| **🧠 3-Mode Hybrid AI Director** | **Story Studio**, **Edit**, and **Forge** powered by **Gemini (Cloud)** + **Ollama (Local)** with persisted routing (`Auto Hybrid`, `Gemini Priority`, `Ollama Priority`), automatic cross-engine failover, and live header + Settings runtime telemetry. |
| **🎨 Procedural 2.5D & 3D Engine** | Layered parallax worlds (`forest_calm`, `horror`, `fantasy`, `workshop`, `market`, `arena`, `cyber`, `cosmic`, `mountain`), central VFX (`fx.js`), custom character spotlighting, and `12s`–`300s` timelines with automatic short-script expansion. |
| **🗂️ 16-Category Asset Library** | Cleanly separated categories (`Characters`, `NPCs`, `Animals`, `Companions`, `Mounts`, `Vehicles`, `Weapons`, `Tools`, `Costumes`, `Packs & Gear`, `Lighting`, `Props`, `Backgrounds`, `Worlds`, `Effects`, `Overlays`) auto-partitioned into `10`-asset folder sets with **Starred RAG** reference pinning. |
| **🛠️ Asset Lab & Action Sandbox** | Live action tester (`2D` & `3D Three.js`), **Copy AI Format** 2.5D templates, **Detect from Code** (AI + heuristic metadata extraction), **Approve & Save / Discard** draft workflow, and in-place editing of both custom and built-in assets. |
| **🔊 CC0 Auto-Mixer & `.MP4` Export** | Automatic scene-matched CC0 music profiles (`audioMixer.js`) + acoustic foley (`sfx.js`), optional custom `.mp3`/`.wav` CC0 track auto-matching in Settings, **Edge-TTS** scene-synced voiceover (`backend/main.py`) with Web Speech fallback, and WebCodecs H.264/AAC export (`mp4Exporter.js`). |

---

## 🏗️ Architecture

```mermaid
flowchart LR
  User["Creator Prompt / Code / Image"] --> Director["Hybrid AI Director (Gemini + Ollama)"]
  Director -->|"Starred RAG + Sandbox Validation"| Registry["16-Category Asset Registry (10-Asset Sets)"]
  Director -->|"Shots, Actions & Captions"| Engine["Procedural 2.5D Canvas Engine (renderAt)"]
  Registry --> Engine
  Engine --> Audio["CC0 Audio Mixer + Foley + Edge-TTS"]
  Engine --> Export["WebCodecs H.264/AAC .MP4 Exporter"]
  Audio --> Export
```

---

## 📁 Project Structure

```text
Studio/
├── .agents/                    # Workspace coding standards & verification skills
├── AGENTS.md                   # Mandatory agent workspace contract
├── README.md
├── start_studio.bat            # Windows launcher for backend + frontend
├── backend/
│   ├── main.py                 # FastAPI Edge-TTS & health check server (port 8000)
│   └── requirements.txt        # Python dependencies (fastapi, uvicorn, edge-tts)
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

### Prerequisites
- **Node.js** `v18+` & **npm**
- **Python** `3.10+` *(optional — for Edge-TTS neural voiceovers)*
- **Ollama** *(optional — for local LLM directing at `http://localhost:11434`)*
- **Gemini / OpenAI / Groq / OpenRouter API Key** *(optional — configurable in **Settings → Engine**)*

### 1. Run the Frontend
```bash
cd frontend
npm install
npm run dev
```

### 2. Run the Edge-TTS Backend *(Optional)*
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

> **Windows Quick Launch:** Run `start_studio.bat` from the repository root to start the Studio stack.

---

## 🧪 Verification & Production Build

On Windows PowerShell, use `npm.cmd` inside `frontend/`:

```bash
cd frontend
npm.cmd test
npm.cmd run build
```
