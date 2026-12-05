@echo off
setlocal EnableExtensions
title LM Studio - Local Benchmark Dashboard
cd /d "%~dp0"

rem Optional first argument: the port to publish on. Default 8080.
set "PORT=8080"
if not "%~1"=="" set "PORT=%~1"

echo.
echo   LM Studio - Local Benchmark Dashboard
echo   =====================================
echo.

rem ---------------------------------------------------------------- Docker --
docker version >nul 2>&1
if errorlevel 1 (
    echo   [X] Docker is not responding.
    echo       Start Docker Desktop, wait until the whale icon stops animating,
    echo       then run this file again.
    echo.
    pause
    exit /b 1
)

set "COMPOSE=docker compose"
docker compose version >nul 2>&1
if errorlevel 1 (
    set "COMPOSE=docker-compose"
    docker-compose version >nul 2>&1
    if errorlevel 1 (
        echo   [X] Neither "docker compose" nor "docker-compose" was found.
        echo       Install Docker Desktop 4.x or newer.
        echo.
        pause
        exit /b 1
    )
)

rem ------------------------------------------------------------- LM Studio --
curl -s -o nul -m 3 "http://localhost:1234/v1/models"
if errorlevel 1 (
    echo   [!] LM Studio is not answering on port 1234 yet.
    echo       Open LM Studio - Developer - Local Server and press Start.
    echo       The dashboard will still open; you can start the server anytime.
    echo.
) else (
    echo   [OK] LM Studio is answering on port 1234.
    echo.
)

rem ------------------------------------------------------- rig.json exists --
rem Docker would create a *directory* in place of a missing bind-mount source,
rem so make sure the file is there. rig-info.bat fills it with the real specs.
if not exist "%~dp0rig.json" (
    echo {"placeholder":true}> "%~dp0rig.json"
    echo   [i] No rig.json yet - run rig-info.bat to put your real hardware
    echo       specification on the report.
    echo.
)

rem --------------------------------------------------------------- Startup --
echo   [1/3] Building and starting the container...
echo         First run downloads the base images - it takes a few minutes.
echo.
%COMPOSE% up -d --build
if errorlevel 1 (
    echo.
    echo   [X] The container failed to start. Full log:
    echo.
    %COMPOSE% logs --tail 40
    echo.
    pause
    exit /b 1
)

echo.
echo   [2/3] Waiting for the web server...
for /l %%i in (1,1,40) do (
    curl -s -o nul -m 2 "http://localhost:%PORT%/" && goto :ready
    timeout /t 1 /nobreak >nul
)

echo   [X] The dashboard did not come up in time.
echo       Check the log with:  %COMPOSE% logs
echo.
pause
exit /b 1

:ready
echo   [3/3] Ready - opening the browser.
start "" "http://localhost:%PORT%/"

echo.
echo   ---------------------------------------------------------------
echo    Dashboard : http://localhost:%PORT%/
echo    LM Studio : proxied through the container, CORS not required
echo    Stop it   : run stop.bat  ^(or: %COMPOSE% down^)
echo    Logs      : %COMPOSE% logs -f
echo   ---------------------------------------------------------------
echo.
echo   You can close this window - the container keeps running.
echo.
pause
endlocal
