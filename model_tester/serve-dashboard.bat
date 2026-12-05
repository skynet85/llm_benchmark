@echo off
setlocal EnableExtensions EnableDelayedExpansion
title LM Studio benchmark - publikus dashboard
cd /d "%~dp0"

rem Serves a folder containing index.html + runs.json over HTTP.
rem
rem Why this exists: browsers refuse to let a file:// page read a sibling file,
rem so double-clicking index.html shows an empty dashboard. Uploaded to any web
rem host it works with no server of your own - this is only for looking at it
rem locally before you publish it.
rem
rem   serve-dashboard.bat                  :: serves .\dashboard on port 8090
rem   serve-dashboard.bat kimenet          :: serves .\kimenet
rem   serve-dashboard.bat dashboard 9000   :: ...on a different port

set "FOLDER=%~1"
if "%FOLDER%"=="" set "FOLDER=dashboard"
set "PORT=%~2"
if "%PORT%"=="" set "PORT=8090"

if not exist "%FOLDER%\" (
    echo.
    echo   [X] Nincs ilyen mappa: %FOLDER%
    echo.
    echo   A publikus dashboard ket fajlbol all. Az alkalmazasban a Tortenet fulon
    echo   nyomd meg a "Publikus dashboard" gombot - a bongeszo letolti az
    echo   index.html-t es a runs.json-t. Tedd oket egy mappaba, majd:
    echo.
    echo       serve-dashboard.bat "%FOLDER%"
    echo.
    pause
    exit /b 1
)

if not exist "%FOLDER%\index.html" (
    echo.
    echo   [X] Hianyzik: %FOLDER%\index.html
    echo.
    pause
    exit /b 1
)
if not exist "%FOLDER%\runs.json" (
    echo.
    echo   [!] Hianyzik: %FOLDER%\runs.json
    echo       Az oldal betoltodik, de ures lesz - a ket fajlnak egyutt kell lennie.
    echo.
)

rem Python first: it ships with a static file server and is the likeliest to be
rem present. Node is the fallback. Neither is required to *publish* the files.
set "CMD="
where python >nul 2>&1 && set "CMD=python -m http.server %PORT% --bind 127.0.0.1"
if "!CMD!"=="" (
    where py >nul 2>&1 && set "CMD=py -m http.server %PORT% --bind 127.0.0.1"
)
if "!CMD!"=="" (
    where npx >nul 2>&1 && set "CMD=npx --yes serve --listen %PORT% ."
)

if "!CMD!"=="" (
    echo.
    echo   [X] Nem talaltam sem Pythont, sem Node-ot a PATH-on.
    echo.
    echo   Ez csak a helyi megtekinteshez kell. A ket fajlt igy is feltoltheted
    echo   barmelyik statikus tarhelyre ^(GitHub Pages, Netlify, sajat szerver^),
    echo   ott szerver nelkul is mukodik.
    echo.
    pause
    exit /b 1
)

echo.
echo   Kiszolgalt mappa : %CD%\%FOLDER%
echo   Cim              : http://127.0.0.1:%PORT%/
echo.
echo   A leallitashoz nyomj Ctrl+C-t ebben az ablakban.
echo.

start "" "http://127.0.0.1:%PORT%/"
pushd "%FOLDER%"
!CMD!
popd

endlocal
exit /b 0
