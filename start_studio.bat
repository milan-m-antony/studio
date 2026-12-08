@echo off
setlocal
title Studio - Local 2D Procedural Animation Engine
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
    if exist "C:\Program Files\nodejs\node.exe" (
        set "PATH=C:\Program Files\nodejs;%PATH%"
    ) else if exist "C:\Program Files (x86)\nodejs\node.exe" (
        set "PATH=C:\Program Files (x86)\nodejs;%PATH%"
    ) else if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" (
        set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
    )
)

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js was not found. Please install Node.js LTS and retry.
    pause
    exit /b 1
)

if not exist "frontend\node_modules" (
    echo [INFO] Installing frontend dependencies...
    pushd frontend
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        popd
        pause
        exit /b 1
    )
    popd
)

echo [0/2] Clearing any previous Studio listeners on ports 8000 and 5173...
for /f "tokens=5" %%a in ('netstat -aon 2^>nul ^| findstr ":8000 " ^| findstr "LISTENING"') do taskkill /PID %%a /F >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon 2^>nul ^| findstr ":5173 " ^| findstr "LISTENING"') do taskkill /PID %%a /F >nul 2>&1

REM Optional foreground debug mode: start_studio.bat --console
if /I "%~1"=="--console" goto :FOREGROUND_MODE

REM Silent background mode (zero visible PowerShell/CMD windows!)
set "VBS_BG=%TEMP%\studio_hidden_launch.vbs"
if exist "backend\.venv\Scripts\pythonw.exe" (
    echo [1/2] Starting Edge-TTS backend silently in background ^(port 8000^)...
    (
        echo Set WshShell = CreateObject("WScript.Shell"^)
        echo WshShell.CurrentDirectory = "%~dp0"
        echo WshShell.Run """%~dp0backend\.venv\Scripts\pythonw.exe"" -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000", 0, False
    ) > "%VBS_BG%"
    wscript //nologo "%VBS_BG%"
) else if exist "backend\.venv\Scripts\python.exe" (
    echo [1/2] Starting Edge-TTS backend silently in background ^(port 8000^)...
    (
        echo Set WshShell = CreateObject("WScript.Shell"^)
        echo WshShell.CurrentDirectory = "%~dp0"
        echo WshShell.Run """%~dp0backend\.venv\Scripts\python.exe"" -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000", 0, False
    ) > "%VBS_BG%"
    wscript //nologo "%VBS_BG%"
) else (
    echo [1/2] Running in standalone browser mode ^(optional backend\.venv not configured^).
)

echo [2/2] Starting Studio Vite server silently in background ^(port 5173^)...
(
    echo Set WshShell = CreateObject("WScript.Shell"^)
    echo WshShell.CurrentDirectory = "%~dp0frontend"
    echo WshShell.Run "cmd /c npm.cmd run dev -- --open", 0, False
) > "%VBS_BG%"
wscript //nologo "%VBS_BG%"
del "%VBS_BG%" >nul 2>&1

echo Studio is running in the background at http://localhost:5173
echo Run stop_studio.bat whenever you want to stop Studio background services.
timeout /t 2 >nul
endlocal
exit /b 0

:FOREGROUND_MODE
if exist "backend\.venv\Scripts\pythonw.exe" (
    echo [1/2] Starting optional Edge-TTS backend silently on http://127.0.0.1:8000 ...
    start "" /B "backend\.venv\Scripts\pythonw.exe" -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
) else if exist "backend\.venv\Scripts\python.exe" (
    echo [1/2] Starting optional Edge-TTS backend on http://127.0.0.1:8000 ...
    start "" /B "backend\.venv\Scripts\python.exe" -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
)
echo [2/2] Starting Studio on http://localhost:5173 ...
pushd frontend
call npm.cmd run dev -- --open
popd
for /f "tokens=5" %%a in ('netstat -aon 2^>nul ^| findstr ":8000 " ^| findstr "LISTENING"') do taskkill /PID %%a /F >nul 2>&1
endlocal
