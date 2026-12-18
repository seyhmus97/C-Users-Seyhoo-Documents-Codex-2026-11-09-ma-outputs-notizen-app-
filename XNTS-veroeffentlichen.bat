@echo off
rem XNTS 1.0.21 Solo veroeffentlichen: pruefen, bauen, nur die geaenderten Dateien hochladen.
rem Kein --force, keine Gruppenchat-Edition; Update-Ordner und MINT-Test-App bleiben lokal.
cd /d "%~dp0"
set DATEIEN=src/NoteCanvas.tsx src/pdfa.ts tests/pdfa.test.ts public/pdfa/sRGB.icc public/pdfa/NotoSans-Regular.ttf public/pdfa/NotoSans-OFL.txt pnpm-lock.yaml src/tableInk.ts src/TableObject.tsx tests/tableInk.test.ts src/docScan.ts src/ScanDialog.tsx tests/docScan.test.ts src/GeoObject.tsx src/geometry.ts src/imageEdit.ts src/mathInk.ts src/curvePoints.ts src/MultiFunctionPlot.tsx src/mathExpression.ts src/shapeRecognition.ts tests/geometry.test.ts tests/imageEdit.test.ts tests/mathInk.test.ts tests/mathExpression.test.ts tests/shapeRecognition.test.ts src/App.tsx src/inkEngine.ts src/PenExtras.tsx src/scribble.ts tests/scribble.test.ts src/look.ts src/LookPicker.tsx src/PenGlyph.tsx tests/look.test.ts src/Layer.tsx src/NewNoteDialog.tsx src/pageFormat.ts tests/pageFormat.test.ts src/style.css tests/inkEngine.test.ts src/pdfRaster.worker.ts src/PageSelectDialog.tsx src/officeConvert.ts src/zipReader.ts src/pageRange.ts src/imageImport.ts tests/importFormats.test.ts tests/fixtures/beispiel.docx PROJEKTKONTEXT.md package.json src-tauri/Cargo.toml src-tauri/tauri.conf.json android/app/build.gradle .github/workflows/native-builds.yml XNTS-veroeffentlichen.bat XNTS-testen.bat
echo ===== XNTS 1.0.21 Solo veroeffentlichen =====
echo.
where git >nul 2>nul || (echo Git fehlt - bitte von https://git-scm.com/download/win installieren. & start https://git-scm.com/download/win & goto fehler)
where node >nul 2>nul || (echo Node.js fehlt - bitte von https://nodejs.org installieren ^(LTS^), dann neu starten. & start https://nodejs.org & goto fehler)
rem pnpm: vorhandenes pnpm nutzen, sonst ueber npx (wird automatisch geladen, nichts dauerhaft installiert)
set "PNPM=pnpm"
where pnpm >nul 2>nul || set "PNPM=npx -y pnpm@10"
echo pnpm-Aufruf: %PNPM%
echo.
echo [1/6] Vorhandenen Release-Workflow verwenden ...
echo [2/6] Pakete installieren ...
call %PNPM% install || goto fehler
echo [3/6] Tests ...
call %PNPM% test || goto fehler
echo [4/6] Solo-Fassung bauen (TypeScript + Vite) ...
call %PNPM% run build:solo || goto fehler
echo [5/6] Online-Stand holen, versehentlich hochgeladene Datei entfernen, Commit erstellen ...
git pull --ff-only origin main || goto fehler
set "WEG="
if exist .github\native-builds.yml (git rm -q .github/native-builds.yml && set "WEG=.github/native-builds.yml")
git add -- %DATEIEN% || goto fehler
git commit -m "Release XNTS 1.0.42: Fenster mit dem Glas der Leiste, Stift wie vorher" -- %DATEIEN% %WEG% || goto fehler
echo [6/6] Hochladen (evtl. GitHub-Anmeldung) ...
git push origin main || goto fehler
echo.
echo ===== Hochgeladen. GitHub baut jetzt Website, Windows-Installer und Android-APK (ca. 10-25 Minuten). =====
echo Das Release erscheint als "XNTS v" plus Version aus package.json.
start https://github.com/seyhmus97/C-Users-Seyhoo-Documents-Codex-2026-11-09-ma-outputs-notizen-app-/actions
pause
exit /b 0
:fehler
echo.
echo ===== ABGEBROCHEN. Bis Schritt 5 wurde nichts hochgeladen. Bitte den Text oben an Claude schicken. =====
pause
exit /b 1
