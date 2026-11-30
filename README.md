# Studio

A procedural 2D HTML5 Canvas animation studio with a 3-mode AI Director (**Story Studio**, **Edit**, and **Forge**), interactive **Stick-Man Action Sandbox**, **Folder/Subcategory Asset Library**, browser **WebCodecs `.MP4`** export, and **Edge-TTS / Web Speech** narration.

---

## Features

- **Procedural 2D Canvas Engine (`frontend/src/procedural/engine/`)**
  - Layered parallax forest/mood environments (`forest_calm`, `horror`, `fantasy`) with volumetric moonbeams, wind-gust swaying pines/grass, foreground silhouettes, and radial-halo particles.
  - Multi-template choreography (`rescue`, `chase`, `standoff`, `discovery`) scaling cleanly across `12s`, `30s`, `60s`, and `120s` timelines.
  - Articulated stick-figure characters with far/near limb depth dimming, directional ground shadows, overlapping phase-lagged motion, idle breathing, blinking, and customizable hero/companion colors, scale, and poses.
  - Procedural ambient music & foley SFX (`sfx.js`, `audioMixer.js`).

- **3-Mode AI Studio (`frontend/src/components/AiSceneDirectorSidebar.tsx`)**
  - **Story Studio**: Pitch a story concept (with target duration `12s / 30s / 60s / 120s`), review & edit timed narration cues, toggle voiceover/music/captions/title text, and generate the complete animated scene.
  - **Edit**: Modify mood, orientation (`9:16` / `16:9`), camera zoom, playback speed, duration, assets, and hero/companion appearance via natural language or local Ollama models.
  - **Forge**: Generate and iteratively modify custom `<canvas>` assets across **Gear (`equipment`)**, **Character**, **Backdrop (`background`)**, and **FX (`overlay`)** roles with syntax + mock-canvas runtime verification and a self-healing retry loop.

- **Asset Library & Stick-Man Action Sandbox**
  - Interactive folder & category browser with scroll-wheel stage selection (`SceneAssetsFolderPanel.tsx`, `AssetLibraryView.tsx`).
  - Live pose dummy tester (`Idle`, `Walk`, `Trot`, `Aim`, `Fire / Recoil`) with direct `<canvas>` code editor, anchor alignment sliders, and custom folder/asset persistence (`AssetSandboxView.tsx`).

- **Client-Side `.MP4` Export & Voice Narration**
  - Slide-to-commit **WebCodecs** H.264 `.MP4` export (`mp4Exporter.js`, `SlideCommitExport.tsx`) with burned-in captions, title overlay, and mixed audio track.
  - Optional FastAPI **Edge-TTS** backend (`backend/main.py`) with automatic browser **Web Speech API** cue-synced fallback when offline.

---

## Project Structure

```text
Studio/
├── backend/
│   ├── main.py              # FastAPI server for settings & Edge-TTS synthesis
│   └── requirements.txt     # Python dependencies (fastapi, uvicorn, edge-tts)
├── frontend/
│   ├── src/
│   │   ├── components/      # Stage, AI Studio, Sandbox, Library, Settings UI
│   │   ├── procedural/
│   │   │   ├── assets/      # Built-in & custom localStorage asset registry
│   │   │   ├── director/    # Ollama AI & deterministic local parsers
│   │   │   ├── engine/      # Canvas timeline, characters, environment, SFX, audio mixer
│   │   │   ├── export/      # WebCodecs MP4 encoder
│   │   │   └── state/       # Scene state, action beats, mood presets
│   │   ├── App.tsx
│   │   ├── api.ts
│   │   └── types.ts
│   └── package.json
└── start_studio.bat         # Windows launcher for backend + frontend
```

---

## Getting Started

### Prerequisites
- **Node.js** (v18+) & **npm**
- **Python** (3.10+) *(optional, for Edge-TTS voice synthesis)*
- **Ollama** *(optional, for local LLM direction/forging at `http://localhost:11434`)*

### 1. Frontend
```bash
cd frontend
npm install
npm run dev
```

Build for production:
```bash
cd frontend
npm run build
```

### 2. Backend (Optional Edge-TTS Server)
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Or run `start_studio.bat` on Windows to launch the studio stack.
