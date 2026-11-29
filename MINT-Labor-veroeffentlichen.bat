@echo off
rem MINT-Labor als eigenstaendige App (PWA) online stellen: .../mint-labor/
rem XNTS selbst bleibt unveraendert; es werden nur die unten genannten Dateien hochgeladen.
cd /d "%~dp0"
set DATEIEN=public/mint-labor scripts/build-mint-labor.mjs vite.config.ts package.json PROJEKTKONTEXT.md MINT-Labor-Test/LIESMICH.md MINT-Labor-veroeffentlichen.bat
echo ===== MINT-Labor als eigene App veroeffentlichen =====
echo.
where git >nul 2>nul || (echo Git fehlt - bitte von https://git-scm.com/download/win installieren. & start https://git-scm.com/download/win & goto fehler)
where node >nul 2>nul || (echo Node.js fehlt - bitte von https://nodejs.org installieren ^(LTS^), dann neu starten. & start https://nodejs.org & goto fehler)
set "PNPM=pnpm"
where pnpm >nul 2>nul || set "PNPM=npx -y pnpm@10"
echo [1/5] MINT-Labor-App aus MINT-Labor-Test\index.html erzeugen ...
node scripts/build-mint-labor.mjs || goto fehler
echo [2/5] Pakete installieren ...
call %PNPM% install || goto fehler
echo [3/5] Website-Build pruefen (Solo) ...
call %PNPM% run build:solo || goto fehler
if not exist dist\mint-labor\index.html (echo dist\mint-labor fehlt nach dem Build. & goto fehler)
echo [4/5] Online-Stand holen und Commit erstellen ...
git pull --ff-only origin main || goto fehler
git add -- %DATEIEN% || goto fehler
git commit -m "MINT-Labor: iPad-/Touch-Bedienung (scrollbare Seite, Zoom, grosse Tippflaechen)" -- %DATEIEN% || goto fehler
echo [5/5] Hochladen (evtl. GitHub-Anmeldung) ...
git push origin main || goto fehler
echo.
echo ===== Hochgeladen. In ca. 2-5 Minuten ist die Labor-App online: =====
echo https://seyhmus97.github.io/C-Users-Seyhoo-Documents-Codex-2026-11-09-ma-outputs-notizen-app-/mint-labor/
start https://github.com/seyhmus97/C-Users-Seyhoo-Documents-Codex-2026-11-09-ma-outputs-notizen-app-/actions
pause
exit /b 0
:fehler
echo.
echo ===== ABGEBROCHEN. Vor Schritt 5 wurde nichts hochgeladen. Bitte den Text oben an Claude schicken. =====
pause
exit /b 1
