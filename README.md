# Studio

A procedural 2.5D HTML5 Canvas animation studio with a 3-mode **Hybrid AI Director** (**Story Studio**, **Edit**, and **Forge** powered by Gemini + local Ollama with automatic cross-engine failover), interactive **Action & 2.5D/3D Sandbox**, **16-Category Folder Asset Library** (auto-split into `10`-asset sets with **Starred RAG** reference pinning), **CC0 Music & Foley Auto-Mixer**, browser **WebCodecs `.MP4`** export, and **Edge-TTS / Web Speech** narration.

---

## Features

- **Procedural 2.5D Canvas Engine (`frontend/src/procedural/engine/`)**
  - Layered parallax environments (`forest_calm`, `horror`, `fantasy`, `workshop`, `market`, `arena`, `cyber`, `cosmic`, `mountain`) with volumetric moonbeams, central VFX (`fx.js`), and radial-halo particles.
  - Multi-template choreography (`rescue`, `chase`, `standoff`, `discovery`) + custom character spotlighting across `12s`–`300s` timelines (with automatic short-script expansion for `30s+` videos).
  - Automated CC0 music & acoustic foley mixer (`audioMixer.js`, `sfx.js`) with optional custom `.mp3`/`.wav` CC0 track auto-matching in **Settings → Engine**.

- **3-Mode Hybrid AI Studio (`frontend/src/components/AiSceneDirectorSidebar.tsx`)**
  - **Hybrid Routing & Live Telemetry**: Persisted `Auto Hybrid` / `Gemini Priority` / `Ollama Priority` modes with automatic failover, a live header status pill (`Gemini` / `Ollama` with hover breakdown), and an **Engine Monitor & Run History** panel in Settings.
  - **Story Studio**: Pitch a story concept (`12s`–`300s`), auto-expand short scripts to match target duration, toggle voiceover/music/captions/title/bubbles, and generate & render the full scene.
  - **Edit**: Modify mood, orientation (`9:16` / `16:9`), duration/story length, regenerate 2.5D backgrounds, camera zoom/speed, and assets with immediate live Stage re-rendering.
  - **Forge**: Generate and iteratively refine custom `<canvas>` assets across **Equipment**, **Character**, **Background**, and **Overlay / FX** guided by **Starred Library RAG** references.

- **16-Category Asset Library & Action Sandbox (`AssetLibraryView.tsx`, `AssetSandboxView.tsx`)**
  - `16` separated categories (`Characters`, `NPCs`, `Animals`, `Companions`, `Mounts`, `Vehicles`, `Weapons`, `Tools`, `Costumes`, `Packs & Gear`, `Lighting`, `Props`, `Backgrounds`, `Worlds`, `Effects`, `Overlays`) auto-partitioned into `10`-asset sets (`#1`, `#2`, ...), with Starred RAG reference pinning.
  - Sandbox **Detect from Code** (AI + heuristic metadata extraction), **Copy AI Format** templates, **Approve & Save / Discard** draft workflow, and in-place editing of both custom and built-in assets.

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
