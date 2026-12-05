@echo off
setlocal EnableExtensions
title LM Studio - unload models
cd /d "%~dp0"

rem   unload-models.bat              -> unloads every model, frees the whole GPU
rem   unload-models.bat qwen3-8b     -> unloads everything except that model
rem
rem   Port override:  set LMSTUDIO_PORT=1235 && unload-models.bat
rem   Auth token:     set LM_API_TOKEN=your-token && unload-models.bat

set "KEEP=%~1"
if not defined LMSTUDIO_PORT set "LMSTUDIO_PORT=1234"
if not defined LMSTUDIO_HOST set "LMSTUDIO_HOST=localhost"

where powershell >nul 2>&1
if errorlevel 1 (
    echo.
    echo   [X] PowerShell was not found on PATH - this script needs it to talk
    echo       to the LM Studio API.
    echo.
    pause
    exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0unload-models.ps1" ^
    -Keep "%KEEP%" -Port %LMSTUDIO_PORT% -ServerHost "%LMSTUDIO_HOST%"
set "RC=%ERRORLEVEL%"

if not "%RC%"=="0" (
    echo   Something went wrong - see the message above.
    echo.
)

pause
exit /b %RC%
