@echo off
rem XNTS 1.0.22 hochladen: Startbildschirm, neue Werkzeuge (Tape, Laser, Notizzettel, Audio), Stiftablage,
rem Seitenoptionen, Drucken 1:1, Papier weiss im Dunkelmodus und die Korrekturen der letzten Tage.
rem Bricht vor dem Hochladen ab, wenn Tests oder Build fehlschlagen.
cd /d "%~dp0"
set DATEIEN=src/App.tsx src/NoteCanvas.tsx src/PenGlyph.tsx src/StudySpace.tsx src/style.css src/scribble.ts tests/scribble.test.ts vite.config.ts package.json PROJEKTKONTEXT.md XNTS-1.0.22-hochladen.bat
echo ===== XNTS 1.0.22 veroeffentlichen =====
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
git commit -m "XNTS 1.0.22: Startbildschirm, Tape, Laser, Notizzettel, Audio, Stiftablage, Seitenoptionen, Drucken 1:1" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01BAx2A5ATM8MPgfMiaKeZYL" -- %DATEIEN% || goto fehler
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
