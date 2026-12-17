@echo off
setlocal

:: Resolve project root (parent folder of \run)
for %%I in ("%~dp0..") do set "ROOT_DIR=%%~fI"
cd /d "%ROOT_DIR%"

title GitUni Local Runner

echo ============================================================
echo   GitUni - Starting Local Development Environment
echo ============================================================
echo Project Root : %ROOT_DIR%
echo Web ^& API    : http://localhost:3000
echo Worker       : @gituni/worker (analysis job processor)
echo ============================================================
echo.

:: Verify Node.js and npm are available
where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js was not found in PATH. Please install Node.js 22+ and try again.
    pause
    exit /b 1
)

where npm.cmd >nul 2>&1
if errorlevel 1 (
    echo [ERROR] npm was not found in PATH. Please install Node.js / npm and try again.
    pause
    exit /b 1
)

:: Check environment files
if not exist "%ROOT_DIR%\.env.local" (
    echo [ERROR] Missing root .env.local file at "%ROOT_DIR%\.env.local".
    echo Please create .env.local from .env.example before running.
    pause
    exit /b 1
)

if not exist "%ROOT_DIR%\apps\web\.env.local" (
    echo [INFO] Copying .env.local to apps\web\.env.local...
    copy /y "%ROOT_DIR%\.env.local" "%ROOT_DIR%\apps\web\.env.local" >nul
)

:: Install dependencies or repair broken @gituni workspace links if needed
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

:: Warn if port 3000 is already in use
netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul 2>&1
if not errorlevel 1 (
    echo [WARNING] Port 3000 is already in use!
    echo GitHub OAuth callbacks expect http://localhost:3000.
    echo Close the other process on port 3000 if login/repo connect redirects fail.
    echo.
)

:: Start the background analysis worker in its own terminal window
echo [1/3] Launching GitUni Background Worker in a new window...
start "GitUni Worker" /D "%ROOT_DIR%" cmd /k "title GitUni Worker && echo Starting GitUni analysis worker... && npm.cmd run worker:start"

:: Small delay so the worker initializes cleanly before Next.js logs start
timeout /t 2 /nobreak >nul

:: Wait in the background until localhost:3000 is ready, then open it in Chrome
echo [2/3] Will open http://localhost:3000 in Chrome once the server is ready...
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "$url='http://localhost:3000'; $ready=$false; for ($i=0; $i -lt 60; $i++) { try { $c=New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1',3000); $c.Close(); $ready=$true; break } catch { Start-Sleep -Seconds 1 } }; if ($ready) { Start-Sleep -Seconds 1; $paths=@((Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),(Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Google\Chrome\Application\chrome.exe'),(Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')); $chrome=$paths | Where-Object { Test-Path $_ } | Select-Object -First 1; if ($chrome) { Start-Process $chrome $url } else { Start-Process $url } }"

:: Start the Next.js Web + API server in this window on port 3000
echo [3/3] Starting GitUni Web ^& API Server on http://localhost:3000 ...
echo Press Ctrl+C in this window to stop the web server (and close the Worker window to stop the worker).
echo.
title GitUni Web ^& API Server (http://localhost:3000)
call npm.cmd --workspace=@gituni/web run dev -- -p 3000

echo.
echo [INFO] Web server stopped.
pause
endlocal
