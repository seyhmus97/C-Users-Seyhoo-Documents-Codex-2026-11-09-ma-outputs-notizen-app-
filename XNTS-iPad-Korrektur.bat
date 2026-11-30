@echo off
rem XNTS iPad-Korrektur hochladen: Finger-Scrollen/Zoomen und Apple-Pencil-Striche (Scribble).
rem Laedt nur src/NoteCanvas.tsx und diese Datei hoch.
cd /d "%~dp0"
set DATEIEN=src/NoteCanvas.tsx src/App.tsx src/saveFile.ts XNTS-iPad-Korrektur.bat
echo ===== XNTS iPad-Korrektur veroeffentlichen =====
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
git commit -m "Letzte Position je Notiz zuverlaessig merken, Ordner oeffnet letzte Notiz, iPad-Export ueber Teilen-Menue" -- %DATEIEN% || goto fehler
echo [5/5] Hochladen ...
git push origin main || goto fehler
echo.
echo ===== Hochgeladen. Die Website ist in ca. 2-5 Minuten aktuell. =====
pause
exit /b 0
:fehler
echo.
echo ===== ABGEBROCHEN. Vor Schritt 5 wurde nichts hochgeladen. Bitte den Text oben an Claude schicken. =====
pause
exit /b 1
