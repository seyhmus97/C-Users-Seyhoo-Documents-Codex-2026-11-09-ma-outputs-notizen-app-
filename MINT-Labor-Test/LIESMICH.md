# MINT-Labor – Testversion

Eigenständige Test-App für das geplante MINT-Menü (Fach → Werkzeug) mit dem neuen Physik-Rechenkern.
Sie ist **komplett getrennt** von der XNTS-App: Die App lädt weder diesen Ordner noch `src/physik`.

## Installieren (Windows)
`MINT-Labor-installieren.bat` doppelklicken. Das legt auf dem Desktop die Verknüpfung „MINT-Labor (Test)“ an und öffnet die Test-App als eigenes Fenster (Microsoft Edge im App-Modus, ohne Adressleiste). Danach kann man sie über Rechtsklick auf das Taskleisten-Symbol → „An Taskleiste anheften“ fest ablegen. Zum Entfernen die Verknüpfung löschen.

## Als eigene App (iPad, iPhone, Android, PC)
`node scripts/build-mint-labor.mjs` erzeugt aus `index.html` die installierbare Fassung in `public/mint-labor/` (eigenes Symbol, offline). `MINT-Labor-veroeffentlichen.bat` stellt sie online unter
https://seyhmus97.github.io/C-Users-Seyhoo-Documents-Codex-2026-11-09-ma-outputs-notizen-app-/mint-labor/
Auf dem iPad in **Safari** öffnen › Teilen › „Zum Home-Bildschirm“.

## Ohne Installation öffnen
`index.html` doppelklicken (läuft im Browser, auch offline – nur die Schrift kommt online von Google Fonts).

## Inhalt
- **Physik → Fehlerrechner & Gnuplot**: Messgeräte-Unsicherheit (Kontron 4121, Keithley 130A, Benning MM 5-2, MA 2H, ALMEMO 3290-8, EKM 265, Sartorius CPA6202P), Messreihe/gewichteter Mittelwert, Fehlerfortpflanzung (partielle Ableitungen oder Naturmethode, Gauß oder Größtfehler), Ausgleichsgerade mit Transformation, Residuen und Gnuplot-Skript.
- **Physik → Versuchs-Rechner**: X1, M2, O1, S1, S2, W3, A1, E1 mit Konstanten aus den Praktikumsunterlagen.
- **Mathematik → Funktionsplotter** (Kurzfassung) · 3D-Geometrie und 3D-Simulationen: noch nicht enthalten.
- „In Notiz übernehmen“ zeigt in der Vorschau-Notiz, welcher Text später in XNTS eingefügt würde.

## Neu bauen (nach Änderungen an `app.ts` oder `src/physik`)
```
npx esbuild MINT-Labor-Test/app.ts --bundle --format=iife --minify --outfile=MINT-Labor-Test/labor.js
```
und den Inhalt von `labor.js` in `index.template.html` an der Stelle `/*__APP__*/` einsetzen (ergibt `index.html`).

## Prüfung
`pnpm test` prüft den Rechenkern mit Zahlen aus Musterbericht, Umdruck FR und den X1-Excel-Folien (tests/physik.test.ts).
