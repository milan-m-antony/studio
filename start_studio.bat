@echo off
setlocal
title Studio - Local 2D Procedural Animation Engine
cd /d "%~dp0"

echo ============================================================
echo   Studio  ^|  Local 2D Procedural Animation Engine
echo ============================================================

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

if exist "backend\.venv\Scripts\python.exe" (
    echo [1/2] Starting optional Edge-TTS backend on http://127.0.0.1:8000 ...
    start "Studio TTS Backend" /MIN cmd /c "cd /d ""%~dp0"" && backend\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000"
) else (
    echo [1/2] Running in standalone browser mode ^(optional backend\.venv not configured^).
)

echo [2/2] Starting Studio on http://localhost:5173 ...
echo       Close this window or press Ctrl+C to stop Studio.
echo.
pushd frontend
call npm run dev -- --open
if errorlevel 1 (
    echo.
    echo [ERROR] Studio frontend exited with an error.
    popd
    pause
    exit /b 1
)
popd

for /f "tokens=5" %%a in ('netstat -aon 2^>nul ^| findstr ":8000 " ^| findstr "LISTENING"') do taskkill /PID %%a /F >nul 2>&1
endlocal