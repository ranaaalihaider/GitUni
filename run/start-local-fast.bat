@echo off
setlocal

:: Production-mode local runner (much faster than "next dev": pre-compiled pages, no on-demand compile).
:: First run (or after code changes) does a build, which takes a minute or two.

for %%I in ("%~dp0..") do set "ROOT_DIR=%%~fI"
cd /d "%ROOT_DIR%"
title GitUni Local Runner (production mode)

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js was not found in PATH.
    pause
    exit /b 1
)

if not exist "%ROOT_DIR%\.env.local" (
    echo [ERROR] Missing root .env.local file.
    pause
    exit /b 1
)
if not exist "%ROOT_DIR%\apps\web\.env.local" copy /y "%ROOT_DIR%\.env.local" "%ROOT_DIR%\apps\web\.env.local" >nul

if not exist "%ROOT_DIR%\node_modules\@gituni\contracts\package.json" (
    echo [INFO] Installing dependencies / repairing @gituni workspace links...
    if exist "%ROOT_DIR%\node_modules\@gituni" rmdir /s /q "%ROOT_DIR%\node_modules\@gituni"
    call npm.cmd install --prefer-offline
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
)

echo [1/4] Building web app (production)...
call npm.cmd run build
if errorlevel 1 (
    echo [ERROR] Build failed.
    pause
    exit /b 1
)

echo [2/4] Launching GitUni Background Worker in a new window...
start "GitUni Worker" /D "%ROOT_DIR%" cmd /k "title GitUni Worker && npm.cmd run worker:start"

echo [3/4] Will open http://localhost:3000 in Chrome once the server is ready...
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "$url='http://localhost:3000'; $ready=$false; for ($i=0; $i -lt 60; $i++) { try { $c=New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1',3000); $c.Close(); $ready=$true; break } catch { Start-Sleep -Seconds 1 } }; if ($ready) { Start-Sleep -Seconds 1; $paths=@((Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),(Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Google\Chrome\Application\chrome.exe'),(Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')); $chrome=$paths | Where-Object { Test-Path $_ } | Select-Object -First 1; if ($chrome) { Start-Process $chrome $url } else { Start-Process $url } }"

echo [4/4] Starting GitUni Web ^& API Server (production) on http://localhost:3000 ...
call npm.cmd --workspace=@gituni/web run start -- -p 3000

echo.
echo [INFO] Web server stopped.
pause
endlocal
