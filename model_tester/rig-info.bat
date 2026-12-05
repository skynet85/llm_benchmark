@echo off
setlocal EnableExtensions
title LM Studio benchmark - rig survey
cd /d "%~dp0"

rem Writes rig.json with the real CPU / RAM / GPU specification, which the
rem dashboard then shows on the report instead of the browser's rough guess.
rem Run it once; re-run it after a hardware or driver change.

where powershell >nul 2>&1
if errorlevel 1 (
    echo.
    echo   [X] PowerShell was not found on PATH - this script needs it.
    echo.
    pause
    exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0rig-info.ps1"
set "RC=%ERRORLEVEL%"

if not "%RC%"=="0" (
    echo   The survey failed - see the message above.
    echo.
)

pause
exit /b %RC%
