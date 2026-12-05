@echo off
setlocal EnableExtensions
title Stop - LM Studio Benchmark Dashboard
cd /d "%~dp0"

rem   stop.bat            -> stop and remove the dashboard container
rem   stop.bat all        -> the above, and unload every model from LM Studio
rem   stop.bat clean      -> the above, and delete the built image as well
rem                          (the next start.bat will rebuild from scratch)

set "MODE=%~1"
if not defined MODE set "MODE=container"

set "CONTAINER=lm-benchmark-dashboard"

echo.
echo   Stop - LM Studio Benchmark Dashboard
echo   ====================================
echo.

rem ---------------------------------------------------------------- Docker --
docker version >nul 2>&1
if errorlevel 1 (
    echo   [X] Docker is not responding.
    echo       If Docker Desktop is closed, the container is not running either
    echo       - there is nothing to stop.
    echo.
    pause
    exit /b 1
)

set "COMPOSE=docker compose"
docker compose version >nul 2>&1
if errorlevel 1 set "COMPOSE=docker-compose"

rem -------------------------------------------------------------- Is it up? --
set "RUNNING="
for /f "delims=" %%i in ('docker ps -q --filter "name=%CONTAINER%" 2^>nul') do set "RUNNING=%%i"

if defined RUNNING (
    echo   [1/2] Stopping the container...
) else (
    echo   [1/2] The container is not running - cleaning up anything left over.
)

if /i "%MODE%"=="clean" (
    %COMPOSE% down --rmi local --volumes --remove-orphans
) else (
    %COMPOSE% down --remove-orphans
)

if errorlevel 1 (
    echo.
    echo   [X] "%COMPOSE% down" reported an error.
    echo       Try it by hand, or force it with:
    echo         docker rm -f %CONTAINER%
    echo.
    pause
    exit /b 1
)

rem --------------------------------------------------------------- Verify ---
set "STILL="
for /f "delims=" %%i in ('docker ps -q --filter "name=%CONTAINER%" 2^>nul') do set "STILL=%%i"

if defined STILL (
    echo.
    echo   [X] The container is somehow still up. Forcing it:
    docker rm -f %CONTAINER%
    echo.
) else (
    echo   [2/2] Stopped.
)

rem -------------------------------------------------- Optional: free VRAM ---
if /i "%MODE%"=="all" goto :unload
if /i "%MODE%"=="clean" goto :unload
goto :summary

:unload
where powershell >nul 2>&1
if errorlevel 1 (
    echo.
    echo   [!] PowerShell not found on PATH - skipping the model unload.
    goto :summary
)
echo.
echo   Unloading models from LM Studio to free the GPU...
echo.
if not defined LMSTUDIO_PORT set "LMSTUDIO_PORT=1234"
if not defined LMSTUDIO_HOST set "LMSTUDIO_HOST=localhost"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0unload-models.ps1" ^
    -Port %LMSTUDIO_PORT% -ServerHost "%LMSTUDIO_HOST%"

:summary
echo.
echo   ---------------------------------------------------------------
if /i "%MODE%"=="clean" (
    echo    Container and image removed. The next start.bat rebuilds it,
    echo    which takes a few minutes.
) else (
    echo    Container stopped. The image stays cached, so the next
    echo    start.bat comes up in seconds.
)
echo    LM Studio itself was not touched - it keeps running.
echo   ---------------------------------------------------------------
echo.
pause
endlocal
