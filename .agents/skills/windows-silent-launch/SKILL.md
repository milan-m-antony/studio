---
name: windows-silent-launch
description: Rules and diagnostics for running Studio (Vite, Ollama/llama-server.exe, FastAPI Edge-TTS, FFmpeg) cleanly in the background on Windows without popping or flashing console/PowerShell windows.
---

# Windows Silent Background Execution Skill

Use this skill whenever editing `start_studio.bat`, `stop_studio.bat`, `frontend/vite.config.ts`, or `backend/main.py` subprocess calls.

## 1. Root Causes of Windows Console Popups

1. **`detached: true` in Node `child_process.spawn` (`frontend/vite.config.ts`)**:
   - On Windows, passing `detached: true` can still cause `ollama.exe` to spawn its child `llama-server.exe` in a new visible console window.
   - **Rule:** Always prefer Ollama's tray binary (`%LOCALAPPDATA%\Programs\Ollama\ollama app.exe`) when present, prefer `backend\.venv\Scripts\pythonw.exe` over `python.exe`, and spawn with `detached: false, windowsHide: true, stdio: 'ignore', shell: false` + `child.unref()` and `>= 25s` failure cooldowns (`ollamaLastFailedAt`, `ttsLastFailedAt`).
2. **Python `subprocess.run` without `CREATE_NO_WINDOW` (`backend/main.py`)**:
   - Calling `subprocess.run(["ffmpeg", ...])` on Windows opens a visible console window for every TTS audio line unless `creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)` is passed when `os.name == "nt"`.
3. **Batch File Console Windows (`start_studio.bat` / `stop_studio.bat`)**:
   - `start_studio.bat` uses hidden `WScript.Shell.Run(..., 0, False)` by default to launch `pythonw.exe` Uvicorn (port `8000`) and Vite (port `5173`) with zero visible windows; pass `start_studio.bat --console` only when foreground debug logs are needed, and use `stop_studio.bat` to terminate ports `5173` and `8000`.
