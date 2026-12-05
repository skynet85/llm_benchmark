@echo off
setlocal EnableExtensions
title Python kod ellenorzese futtatassal
cd /d "%~dp0"

rem   verify-python.bat <exportált-json>
rem
rem   Kinyeri a modellek Python válaszait az exportált JSON-ból, lefuttatja őket
rem   egy ideiglenes mappában, és megnézi, mit csinálnak VALÓJÁBAN — nem csak
rem   azt, hogy szerepel-e bennük a "try:" szó.
rem
rem   FIGYELEM: ez a modell által generált kódot futtatja le. Ha van Docker,
rem   konténerben fut: hálózat nélkül, csak olvasható fájlrendszerrel, memória-,
rem   CPU- és folyamatkorláttal. Docker nélkül csak kifejezett megerősítés után
rem   fut helyben — homokozó nélkül, a te jogosultságaiddal.

set "JSONFILE=%~1"

if "%JSONFILE%"=="" (
    rem Nincs megadva fájl: a legfrissebb exportot keressük meg.
    for /f "delims=" %%f in ('dir /b /o-d "%~dp0lmstudio-benchmark_*.json" 2^>nul') do (
        set "JSONFILE=%~dp0%%f"
        goto :found
    )
    for /f "delims=" %%f in ('dir /b /o-d "%USERPROFILE%\Downloads\lmstudio-benchmark_*.json" 2^>nul') do (
        set "JSONFILE=%USERPROFILE%\Downloads\%%f"
        goto :found
    )
    rem A parancssori futtato (npm run bench) kimenete is ugyanilyen formatumu.
    for /f "delims=" %%f in ('dir /b /o-d "%~dp0benchmark-out\run-*.json" 2^>nul') do (
        set "JSONFILE=%~dp0benchmark-out\%%f"
        goto :found
    )
    echo.
    echo   [X] Nem találtam exportált JSON-t.
    echo       A dashboardon: Exportalas - "JSON - nyers adat", majd
    echo       hasznald igy:  verify-python.bat "eleresi\ut\a.json"
    echo.
    pause
    exit /b 1
)

:found
echo.
echo   Ellenorzendo export: %JSONFILE%
echo.

where docker >nul 2>&1
if errorlevel 1 goto :nodocker
docker info >nul 2>&1
if errorlevel 1 goto :nodocker

for %%I in ("%JSONFILE%") do (
    set "JSONDIR=%%~dpI"
    set "JSONNAME=%%~nxI"
)
rem A zaro "" a Docker parancssori ertelmezojeben elnyelne az idezojelet.
set "JSONDIR=%JSONDIR:~0,-1%"

echo   Futtatas: Docker-kontenerben, halozat nelkul, csak olvashato
echo   fajlrendszerrel (python:3.12-alpine). Az elso futtatas letolti
echo   a kepet, ez eltarthat egy percig.
echo.
pause

docker run --rm --network none --read-only --tmpfs /tmp:rw,size=64m ^
  --memory 256m --cpus 1 --pids-limit 64 --cap-drop ALL ^
  --security-opt no-new-privileges -e VERIFY_SANDBOX=docker ^
  -v "%~dp0verify-python.py:/app/verify-python.py:ro" ^
  -v "%JSONDIR%:/data:ro" ^
  python:3.12-alpine python -I /app/verify-python.py "/data/%JSONNAME%"
set "RC=%ERRORLEVEL%"
goto :report

:nodocker
where python >nul 2>&1
if errorlevel 1 (
    echo.
    echo   [X] A "python" parancs nem talalhato a PATH-on.
    echo       Ehhez az ellenorzeshez telepitett Python kell - hiszen a modell
    echo       Python kodjat futtatjuk le.
    echo.
    pause
    exit /b 1
)

echo   [!] A Docker nem erheto el, ezert a modell kodja HOMOKOZO NELKUL,
echo       a te jogosultsagaiddal futna: elerheti a halozatot, es barmelyik
echo       fajlodat irhatja vagy torolheti. Csak megbizhato valasszal tedd,
echo       vagy inditsd el a Docker Desktopot, es futtasd ujra.
echo.
set "CONFIRM="
set /p "CONFIRM=  Ha igy is futtatod, ird be: IGEN  > "
if /i not "%CONFIRM%"=="IGEN" (
    echo.
    echo   Megszakitva - semmi nem futott le.
    echo.
    pause
    exit /b 1
)

python "%~dp0verify-python.py" "%JSONFILE%"
set "RC=%ERRORLEVEL%"

:report

echo.
if "%RC%"=="0" (
    echo   [OK] Minden ellenorzes atment.
) else (
    echo   [!] Volt bukott ellenorzes - a reszletek fentebb.
)
echo.
pause
exit /b %RC%
