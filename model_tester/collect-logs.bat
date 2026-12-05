@echo off
setlocal EnableExtensions
title Collect diagnostics - LM Studio Benchmark Dashboard
cd /d "%~dp0"

rem Writes everything needed to diagnose a failed run into one text file
rem next to this script: diagnostics-<timestamp>.txt

set "TS=unknown"
for /f "delims=" %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss" 2^>nul') do set "TS=%%i"
set "OUT=%~dp0diagnostics-%TS%.txt"

echo.
echo   Collecting diagnostics...
echo.

> "%OUT%" echo === LM Studio Benchmark Dashboard - diagnostics ===
>> "%OUT%" echo Generated: %TS%
>> "%OUT%" echo.

>> "%OUT%" echo --- [1] Docker ---
docker version >> "%OUT%" 2>&1
>> "%OUT%" echo.
>> "%OUT%" echo --- [2] Compose services ---
docker compose ps >> "%OUT%" 2>&1
>> "%OUT%" echo.
>> "%OUT%" echo --- [3] Container list ---
docker ps -a --filter "name=lm-benchmark-dashboard" >> "%OUT%" 2>&1
>> "%OUT%" echo.
>> "%OUT%" echo --- [4] Container log, last 200 lines ---
docker compose logs --tail 200 >> "%OUT%" 2>&1
>> "%OUT%" echo.

>> "%OUT%" echo --- [5] Dashboard reachable? ---
curl -s -o nul -w "http://localhost:8080/ -> HTTP %%{http_code} in %%{time_total}s\n" -m 5 http://localhost:8080/ >> "%OUT%" 2>&1
>> "%OUT%" echo.

>> "%OUT%" echo --- [6] LM Studio: OpenAI-compatible model list ---
curl -s -m 10 http://localhost:1234/v1/models >> "%OUT%" 2>&1
>> "%OUT%" echo.
>> "%OUT%" echo.
>> "%OUT%" echo --- [7] LM Studio: native API, loaded instances ---
curl -s -m 10 http://localhost:1234/api/v1/models >> "%OUT%" 2>&1
>> "%OUT%" echo.
>> "%OUT%" echo.

>> "%OUT%" echo --- [8] Proxy path through the container ---
curl -s -o nul -w "/lmstudio/v1/models -> HTTP %%{http_code}\n" -m 10 http://localhost:8080/lmstudio/v1/models >> "%OUT%" 2>&1
>> "%OUT%" echo.

>> "%OUT%" echo --- [9] Ports 1234 / 8080 ---
netstat -ano | findstr ":1234 :8080" >> "%OUT%" 2>&1
>> "%OUT%" echo.

>> "%OUT%" echo --- [10] Still to add by hand ---
>> "%OUT%" echo * Browser console: press F12 on the dashboard, Console tab, copy any red lines here.
>> "%OUT%" echo * Failed tests: press "Export JSON" on the dashboard - it contains the exact
>> "%OUT%" echo   error message of every failed request.

echo   Done.
echo.
echo   File: %OUT%
echo.
echo   Two things it cannot capture on its own - please add them:
echo     1. Browser console output  ^(F12 -^> Console^)
echo     2. The dashboard's "Export JSON" file, if a run actually started
echo.
pause
endlocal
