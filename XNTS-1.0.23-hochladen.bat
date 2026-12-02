@echo off
rem XNTS 1.0.23 hochladen: ruhigere, leicht staerker geglaettete Handschrift, Glaetten durch Halten auf dem iPad,
rem fluessigerer Radierer, schoenerer Laser, genaues Tape, Kopfleiste im iPad-Hochformat.
rem Bricht vor dem Hochladen ab, wenn Tests oder Build fehlschlagen.
cd /d "%~dp0"
set DATEIEN=src/NoteCanvas.tsx src/style.css package.json PROJEKTKONTEXT.md XNTS-1.0.23-hochladen.bat
echo ===== XNTS 1.0.23 veroeffentlichen =====
echo.
where git >nul 2>nul || (echo Git fehlt. & goto fehler)
where node >nul 2>nul || (echo Node.js fehlt. & goto fehler)
set "PNPM=pnpm"
where pnpm >nul 2>nul || set "PNPM=npx -y pnpm@10"
echo [1/5] Pakete installieren ...
call %PNPM% install || goto fehler
echo [2/5] Tests ...
call %PNPM% test || goto fehler
echo [3/5] Solo-Fassung bauen (TypeScript + Vite) ...
call %PNPM% run build:solo || goto fehler
echo [4/5] Online-Stand holen und Commit erstellen ...
git pull --ff-only origin main || goto fehler
git add -- %DATEIEN% || goto fehler
git commit -m "XNTS 1.0.23: ruhigere Handschrift, Glaetten durch Halten auf dem iPad, fluessiger Radierer und Laser, genaues Tape" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01BAx2A5ATM8MPgfMiaKeZYL" -- %DATEIEN% || goto fehler
echo [5/5] Hochladen ...
git push origin main || goto fehler
echo HOCHGELADEN > hochladen.log
echo.
echo ===== Hochgeladen. Die Website ist in ca. 2-5 Minuten aktuell. =====
pause
exit /b 0
:fehler
echo FEHLER > hochladen.log
echo.
echo ===== ABGEBROCHEN. Vor Schritt 5 wurde nichts hochgeladen. Bitte den Text oben an Claude schicken. =====
pause
exit /b 1
