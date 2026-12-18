# XNTS – Projektkontext

XNTS steht für Xnotes. Die Web- und Installationsversion umfasst persönliche Notizen, PDF-Bearbeitung und ein virtuelles Labor. Lerngruppen und Gruppenchat gehören nicht zu diesem Projekt.

## Arbeitsweise bei Änderungen (verbindlich)

- Jede Änderung an Bedienung, Gestaltung oder Funktionen wird zuerst als **interaktive Vorlage** (anklickbarer Entwurf) erstellt und mit dem Projektinhaber abgestimmt.
- Erst nach ausdrücklicher Erlaubnis wird die Änderung in der App umgesetzt. Kommentare zur Vorlage werden in der Vorlage selbst eingearbeitet.
- Aktuelle Vorlage der Werkzeugleiste: Artefakt „XNTS Werkzeugleiste – Vorlage“ (Zeichenflächen: normale Leiste, Fokusmodus, Zuordnung).
- Vorlage Glas-Design/Neue Notiz/Anker/Zuschneiden (Dez. 2026) ist freigegeben und in 1.0.31 umgesetzt. Ausführliches Wissen, Schutzbereiche und frühere Fehler: Obsidian-Tresor „XNTS-Wissen“.
- Ausnahme: reine Fehlerbehebungen ohne sichtbare Bedienänderung (z. B. Darstellungsfehler) dürfen direkt erfolgen und werden danach gemeldet.

## Veröffentlichung

- Produktseite und Web-App: https://seyhmus97.github.io/C-Users-Seyhoo-Documents-Codex-2026-11-09-ma-outputs-notizen-app-/
- Installationsdateien: https://github.com/seyhmus97/C-Users-Seyhoo-Documents-Codex-2026-11-09-ma-outputs-notizen-app-/releases/latest
- Öffentliches Quellprojekt: https://github.com/seyhmus97/C-Users-Seyhoo-Documents-Codex-2026-11-09-ma-outputs-notizen-app-
- Die Website erkennt Windows x64, Windows ARM64 und Android und verlinkt zum neuesten Release. Für Surface-Geräte mit Snapdragon ist Windows ARM64 vorgesehen.
- Die Windows-Pakete und Android-APK werden per GitHub Actions gebaut. Android verwendet derzeit einen Debug-Build; er ist kein Play-Store-Release. iOS/iPadOS benötigt einen Xcode-Build und Apples Signierung.
- Neue Webveröffentlichung: `.github/workflows/pages.yml` baut mit `pnpm run build:solo`. Der native Release-Workflow baut mit `src-tauri/tauri.solo.conf.json` und `pnpm run native:sync:android:solo`.

## Marke und Website

- Der Produktname lautet **XNTS** (Xnotes); die Wortmarke „XNTS“ und der Zusatz „XNOTES · IDEAS · ART“ bleiben bestehen.
- Das bisherige X im gelben Rahmen wurde durch ein eigenes, handgezeichnetes Notizseiten-Signet ersetzt: gelbes Papier, violette Eselsohr-Ecke und gezeichnete Schreibspur.
- Wortmarke, PWA-Symbole und Installationssymbole verwenden dieselbe neue Gestaltung.
- Die Produktseite zeigt eine künstlerische Produktkampagne und realistische Beispiele der Notizoberfläche. Sie beschreibt nur derzeit verfügbare Funktionen und enthält keine Gruppenchat-Werbung.

## Funktionen

- Bibliothek für Fächer, Semester, Ordner und Notizen mit Suche, klaren Direktaktionen, besserem Leerzustand und sichtbarem Verschiebeziel.
- PDFs importieren, markieren und mit eigenen Papierflächen ergänzen. Blanko-, Linien-, Karoraster- und Punktraster-Vorlagen bleiben im Dokumentfluss.
- Stiftwerkzeuge: Füller, Kugelschreiber, Bleistift, Textmarker, Lasso, Radierer, Formen und Text; anpassbare Farben, Stärken und Profile. Handschrift wird leicht geglättet, während die Live-Eingabe direkt am Stift bleibt. Die Live-Glättung arbeitet geschwindigkeitsabhängig (1-Euro-Filter, `filterInk`): langsame Linien werden ruhig, schnelle Schrift bleibt direkt; vorhergesagte Stiftpunkte (`getPredictedEvents`) werden nur angezeigt, nie gespeichert. Punkte (i-Punkt, Komma) haben eine Mindestgröße; kurze Striche werden nicht mehr mit benachbarten Linien verschmolzen (Linienverlängerung erst ab 45 px). Ein Strich, dessen `pointerup` fehlt, wird beim nächsten Aufsetzen übernommen statt überschrieben.
- **Stabilität iPad:** Die Zeichenebenen liegen im Bildlaufinhalt (mit Überstand) statt „sticky“ – die Tinte scrollt dadurch im selben Bild wie Papier und Raster. Während ein Strich entsteht, kommen die fertigen Striche aus einem Zwischenspeicher. Handballen: Kontakte, die während des Schreibens oder bis 0,35 s danach aufsetzen, scrollen und zoomen nicht (keine Erkennung über die Auflagefläche – sonst galt der Daumen als Ballen); liegt beim Aufsetzen des Stifts schon ein Ballen auf, wird dessen frisches Scrollen (< 0,4 s) zurückgenommen und der Bildlauf bis zum Abheben gesperrt. Auf echter Hardware (Apple Pencil, Schutzfolie) zu prüfen.
- Freie Linienwinkel: im Lasso eine Linie antippen und einen Endpunkt ziehen. Das optionale 15°-Raster greift nur bei Aktivierung oder gedrückter Umschalttaste.
- Schaltbilder lassen sich nach einer Lasso-Auswahl oder per Doppelklick prüfen. Die lokale Erkennung richtet Leitungen aus, ergänzt Lötpunkte und zeichnet Dioden, Operationsverstärker (Ausrichtung und Vorzeichen), Kondensatoren, Batterien und Widerstände neu. Bauteilwerte und PDF-Bilder werden nicht gelesen.
- Visueller Rundgang beim ersten Start; acht kurze Anleitungen können jederzeit über Einstellungen › Hilfe oder Bibliothek › ⋯ wieder geöffnet werden.
- Virtuelles Labor mit simulierten Messgeräten und vier geführten Übungen. „In Notiz übernehmen“ fügt nur die Grafik (Oszillogramm) ohne Protokolltext unter vorhandenen Notizen ein. Es steuert keine realen Geräte.
- Kritzelradierer ist standardmäßig aktiv und kann in den Einstellungen abgeschaltet werden. Eine Zickzackbewegung über getroffene Striche oder Textfelder löscht diese in einem rückgängig machbaren Schritt; wie in GoodNotes reichen etwa vier bis fünf schnelle, dichte Hin- und Herzüge (Umkehrpunkte werden auf einem gleichmäßig abgetasteten Pfad gezählt). Weite Schraffuren, Wellenlinien und Buchstaben wie W, N, Z lösen nicht aus.
- Der Funktionsknopf `f(x)` und Textfelder mit `f(x) = ...` zeigen lokale interaktive Graphen. Eine markierte Handschrift kann nach kurzer manueller Formeleingabe einen Graphen darunter erhalten; automatische Handschrift- oder PDF-Texterkennung ist nicht enthalten. Unterstützt werden u. a. `x²`, `√x`, `|x|`, `sin x` und `xsin(x)`. Die Integralansicht ermöglicht zieh- oder eingebbare Grenzen, Flächenfärbung, numerische Ergebnisse und optional eine numerische Stammfunktion. Graphen erscheinen noch nicht im PDF-Export.
- Ausgewählte Vektorstriche werden im Labor als Skizzenvorschau angezeigt. Einfach wirkende RC-Schaltungen können in den bestehenden RC-Tiefpass übernommen werden; Bauteilwerte müssen manuell geprüft werden. Es gibt noch keinen allgemeinen Schaltungslöser und keine Erkennung von Bild-/PDF-Schaltplänen.
- Finger-Pan startet nach etwa 3 px Bewegung; die frühere mehrsekündige Wartezone nach dem Schreiben wurde entfernt. Surface-Pen und Finger müssen gemeinsam auf echter Hardware geprüft werden.
- Die Werkzeugleiste ist einzeilig: links Bibliothek und **Ansicht**, **mittig** Werkzeuge, **Rückgängig/Wiederholen** (immer sichtbar), **Mehr** (⋯-Symbol) und **Fokusmodus** (Symbol), rechts Titel/Speicherstatus und ⚙ Einstellungen. **Ansicht** (Seitenliste, Leistengröße, Zoom) und **Mehr** (Papiervorlage, PDF-Import/-Export, abgesetzt darunter „PDF-Seiten löschen …“) öffnen sich wie die Stift-Leiste als helle, schwebende Karte mittig unter der Werkzeugleiste (gleiche Knöpfe und Trennstriche) und schieben die Notizfläche nicht nach unten. „PDF-Seiten löschen“ steht nicht mehr neben den Einstellungen; während des Löschmodus erscheint in der Leiste nur „Löschmodus beenden“. Die Werkzeugleiste verwendet den einfarbigen Goldton `#C8952C` ohne Verlauf. Die vier kompakten, freigestellten Stiftköpfe folgen der klassischen XNTS-Vorlage und zeigen die ausgewählte Strichfarbe an der Spitze.
- **Platz einfügen:** Zwischen PDF-Seiten liegt kein Papier mehr. Ein Blatt entsteht erst, wenn Platz eingefügt wird – genau in dieser Größe, sofort beschreibbar. „Platz einfügen“ ist kein eigener Knopf mehr, sondern eine Funktion: Zwischen zwei PDF-Seiten wird nur am Griff ⇕ rechts gezogen (Stift, Maus, Finger; nach unten = mehr, nach oben = weniger, Doppelklick = leeren Platz entfernen). Auf Seiten ohne PDF, unter der letzten PDF-Seite und am Notizende („＋ Mehr Platz“) fügt ＋ in Schritten von 200 px ein. Feste Leerseiten gibt es nicht mehr. Notizen im Platz werden dabei nie unter die nächste Seite geschoben.
- **Trennlinien:** Bibliothek und Seitenliste lassen sich an der ganzen Trennlinie in der Breite ziehen (kein sichtbarer Griff; die Linie leuchtet beim Überfahren violett). Die Greifzone liegt über der Zeichenfläche, Ziehen malt nie. Breite der Seitenliste 132–380 px, gespeichert.
- **Seitenliste:** PDF-Seiten heißen „Seite 51“ wie im PDF (PDF-Seitenbeschriftung, sonst Seitennummer in der Datei); eingefügte Blätter zählen nicht mit. Eingefügter Platz erscheint als Unterpunkt „↳ Notizplatz“ unter seiner PDF-Seite. ＋ steht nur dort, wo keine PDF-Seite folgt, und fügt Platz in Schritten von 200 px ein (bewusst keine festen A4-Seiten, weil PDF-Seiten oft kleiner sind); zwischen PDF-Seiten wird am Griff ⇕ gezogen. ✕ entfernt leeren Platz. Die aktuelle Seite ist hervorgehoben; nur dort erscheinen „nach oben“ und „nach unten“. In Notizen mit PDF entfallen die zusätzlichen A4-Markierungen „Seite N“, damit es nur eine Seitenzählung gibt.
- **Bibliothek:** Aktionen eines Ordners oder einer Notiz öffnen sich als Kontextmenü direkt am Eintrag (⋯, Rechtsklick oder Gedrückthalten). Die Kopfzeile nennt Name, Art und Ort des Eintrags; der Eintrag bleibt markiert, solange das Menü offen ist.
- Pinch-Zoom: Während der Geste skaliert die Grafikkarte die Notiz (kein React-Neuaufbau pro Bild), die Tinte wird im selben Bild mitgezeichnet; der Punkt zwischen den Fingern bleibt fest. Beim Loslassen wird der Zoom in einem Schritt übernommen. Zoomen beginnt ab 4 % Abstandsänderung; wachsende Fingerkontakte während des Zoomens gelten nicht als Handballen. Strg+Mausrad/Touchpad wird auf ein Update pro Bild gebündelt.
- Farbfenster: Papierkorb (oder Rechtsklick/Gedrückthalten auf eine Farbe) schaltet den Löschmodus mit × ein; eigene Farben werden gelöscht, Grundfarben ausgeblendet und sind wiederherstellbar.
- Radierer: Beim Ändern der Größe erscheint sofort ein Vorschau-Kreis in echter Größe in der Bildmitte.
- Textmarker: eigene Ebene unter der Handschrift mit Mischmodus – `multiply` auf hellem Papier/PDF (38 %), `screen` auf dunklem Notizpapier im Dunkelmodus (40 %). Schrift, PDF-Text und Textfelder darunter bleiben scharf; überlappende Markerstriche dunkeln nicht auf. Die Striche bleiben beim Scrollen am Dokument und nach erneutem Öffnen an derselben Stelle. PDF-Export ebenso (multiply). Der Stift-Knopf der Werkzeugleiste zeigt bei aktivem Textmarker dessen Symbol.
- **Importieren** (Mehr › Importieren ⌄): „Dokument / PDF importieren“ (PDF, .docx, .pptx, .txt, .md), „Bild aus Galerie einfügen“ (JPG, PNG, WebP, HEIC) und „Foto aufnehmen“ (Kamera). Vor dem Einfügen erscheint die Seitenauswahl: Alle Seiten (Standard), Seitenbereich (z. B. `10-25, 30`) oder einzelne Seiten per Vorschau; dazu die Einfügeposition (Ende, aktuelle Seite, Anfang, nach einer bestimmten Seite). Stimmen die ersten Seiten per Text mit einem schon importierten PDF überein (fortgeschriebenes Skript), sind nur die neuen Seiten vorausgewählt. Nur die gewählten Seiten bekommen Rasterbilder; das Original-PDF wird wie bisher vollständig gespeichert.
- Word/PowerPoint/Text/Markdown werden lokal in ein PDF mit festen Seiten umgewandelt (Systemschriften, Unicode) und danach wie jedes PDF behandelt. Vereinfachte Darstellung: keine eingebetteten Schriften, SmartArt/Diagramme nur als Hinweisrahmen, EMF/WMF-Grafiken entfallen. .doc/.ppt (alt) werden nicht unterstützt. HEIC nur in Browsern mit Decoder (Safari).
- Bilder: als Objekt auf der aktuellen Seite (mit dem Lasso antippen → verschieben, Ecke = proportional skalieren, ✕/Entf = entfernen, Rückgängig möglich) oder als eigene, seitenbreite Seite. Gespeichert in der Notiz als `images` (Block-relativ wie Striche), Bilddaten einmal je Bild unter `img:<id>` in IndexedDB (im Backup enthalten, beim Löschen der Notiz entfernt). Große Fotos werden auf 2400 px Kantenlänge verkleinert.
- **Export** (Als PDF exportieren): dieselbe Seitenauswahl (alle, Bereich, einzelne A4-Seiten mit Vorschau); Exportformat und -logik unverändert, Bilder werden mit exportiert.
- Seitenliste: kein Browser-Kontextmenü; Notizblätter lassen sich per Rechtsklick, Gedrückthalten oder ⋯ löschen (mit Rückfrage, Rückgängig möglich).
- f(x)-Graphen haben ein ✕ (auch Esc); danach bleibt „📈 Graph zeigen“ zum Wiederöffnen.
- A4-Grenzen erscheinen auf allen Schreibflächen als sanfter Schimmer mit feiner auslaufender Linie – auch in Notizen mit PDF (im eingefügten Platz und im freien Bereich), nie über PDF-Seiten; abschaltbar in den Einstellungen. Die Seitenliste ist eine Liste der Seiten.
- Jede Notiz öffnet an der Stelle (Position und Zoom), an der man sie zuletzt verlassen hat; gespeichert pro Gerät (`xnts-view:<Notiz-ID>` im lokalen Speicher, nicht im Backup). Die Bibliothek merkt sich zusätzlich den Bildlauf je Ansicht.
- Responsive Oberfläche, Hell- und Dunkelmodus, PWA-Installation und Offline-Nutzung.

### Version 1.0.42 (18.12.2026, 10:15)

- **„Stärke folgt Zoom“ wieder entfernt.** Der Nutzer will den Stift wie vorher, und der Fehler am g blieb trotzdem. Der Schlüssel `xnts-zoom-width` wird nicht mehr gelesen.
- **Fenster mit GENAU dem Glas der oberen Leiste:**
  - Gilt für Aufklapp-Fenster, Mikrofon-Menü, Lasso-Leiste, Tabellen-Leiste und Kommentarkarten.
  - Gleiche Glasfarbe (`--g-glass-rgb`), gleicher Weichzeichner (`--g-blur`), gleicher Rand, Schatten und Schrift (`--g-ink`). Die `--g-pop-*`-Variablen zeigen in den Fenstern auf die Leistenwerte.
  - Mindest-Deckkraft über dem hellen Papier (`--g-win-alpha-light` ≥ 60 %, `--g-win-alpha-dark` ≥ 82 %), weil dunkles Glas über Weiß sonst grau-trüb wirkt.
  - Der Selektor ist doppelt (`:is(…):is(…)`), damit er die alte Dunkel-Regel `.notiz-workspace[data-theme="dark"] .bg-white\/95` schlägt, die die Lasso-Leiste fast schwarz machte.
  - `--g-pop-alpha` ist wieder ≥ 90 % wie vor 1.0.41.
- **Offen: diagonaler Strich durch g, a und f** (Fotos 10:09). Vermutung: Beim Schreiben greift „Glätten durch Halten“ (`applySmartHold`). Eine kurze Pause unten am Stamm macht daraus eine Linie, die dann dem Stift folgt. Der Nutzer wurde gebeten, mit Smart Shapes aus zu testen.

### Version 1.0.41 (18.12.2026, morgens: Rückmeldungen vom iPad)

- **Kritzelradierer löschte beim Schreiben:** Ein enges, kleines „m“ direkt neben einem „I“ wurde als „wandernder Zickzack“ (Durchstreichen) erkannt und löschte das „I“. Das zeigte die Aufnahme bei 441 % Zoom.
  - Jetzt braucht der wandernde Zickzack mindestens **6 Züge**; ein m hat 5.
  - Gelöscht wird nur, was zu ≥ 60 % **innerhalb** des Kritzels liegt, nicht nur im Toleranzrand.
  - Die Toleranz ist jetzt ≈ 9 Bildschirmpixel (`max(1,5; 9/Zoom)`) statt mindestens 4 Einheiten, die bei hohem Zoom breiter als ein Buchstabe waren.
  - Neuer Test mit vier m-Varianten.
- **Liquid Glass für alle Fenster:**
  - Aufklapp-Fenster (Strichart, Stift, Farbe …), das Mikrofon-Menü und die Lasso-Leiste haben jetzt eine getönte Fläche (Fenster ab 72 % statt 90 %) mit starkem Weichzeichner (`--g-pop-blur`), Lichtkante und feinem Glanz.
  - „Effekt aus“ und „Transparenz reduzieren“ bleiben deckend.
- **Hinweis Tabelle:** „▦ Als Tabelle“ gibt es seit 1.0.38. Auf dem iPad fehlte der Knopf, weil dort noch eine ältere Version lief.
- **Zugelaufene Bäuche (g, a, δ) bei 428–457 % Zoom:** Der Fleck bleibt nach Schließen und Öffnen, ist also kein Anzeigefehler. Die Ursache: Stark hineingezoomt schreibt man auf dem Papier winzig (≈ 1–2 mm), der 1,1-px-Stift ist dafür zu dick.
  - Neu ist die Option **„Stärke folgt Zoom“** im Stift-Fenster. Sie ist an, Schlüssel `xnts-zoom-width`, wieder ausschaltbar.
  - Ab 150 % Zoom bekommen neue Handschrift-Striche die Stärke × 1,5/Zoom, höchstens herunter auf 35 % der eingestellten Stärke. Sie wirken auf dem Bildschirm also etwa gleich dick.
  - Das Fenster zeigt die wirksame Stärke („jetzt 0,9 px“).
  - Textmarker, Formen und Linien bleiben unverändert, ebenso vorhandene Striche.
- **Offen:** Der Nutzer meldet, dass das Schreiben „nicht flüssig“ läuft, weiß aber nicht genau, wann. Das muss auf dem iPad gemessen werden.

### Version 1.0.40 (18.12.2026, PDF/A-Export) – vom Projektinhaber direkt beauftragt

- **„Als PDF/A (Archiv)“** im Menü „Mehr“ neben „Als PDF exportieren“. Seitenauswahl wie beim normalen PDF.
- **Was drin ist (PDF/A-2b):**
  - sRGB-Ausgabeprofil (`public/pdfa/sRGB.icc`, aus pdfkit).
  - XMP-Metadaten mit `pdfaid:part 2` und `conformance B`, die zum Info-Wörterbuch passen.
  - Dokument-ID, keine Verschlüsselung, keine Skripte.
  - Seiten wie beim normalen PDF als Bild in echter Größe.
  - Alle Textfelder zusätzlich als unsichtbarer, **durchsuchbarer Text**. Die Schrift Noto Sans ist eingebettet (Teilmenge, SIL-OFL-Lizenz in `public/pdfa/NotoSans-OFL.txt`).
- **Neue Pakete:** `pdf-lib` 1.17.1 und `@pdf-lib/fontkit` 1.1.1 (pnpm-lock.yaml ist jetzt mit in der Hochlade-Liste). Neue Dateien `src/pdfa.ts` und `tests/pdfa.test.ts`.
- **Noch nicht so wie im Auftrag:** Die Handschrift steckt noch als Bild in der Seite, nicht als Vektor. `pdfa.ts` kann Vektorpfade schon (`paths`), aber die Umrisse der Striche sind noch nicht angeschlossen. Außerdem ist noch nicht mit veraPDF geprüft, weil es hier keinen Zugriff darauf gibt.

### Version 1.0.39 (18.12.2026, Unendliche Fläche) – vom Projektinhaber direkt beauftragt

- **Neue Notizart „Unendliche Fläche“:** Sie wird unter „Neue Notiz“ → Format gewählt und gilt **nur für neue Notizen**. Bestehende Notizen und alle anderen Formate bleiben exakt 794 breit.
- **Größe:** Die Fläche ist zu Beginn 2400 Einheiten breit, also etwa drei A4-Breiten, und hat keine Seitengrenzen wie bei „Endlos“.
  - Wer nahe am rechten Rand schreibt, bekommt automatisch 1200 Einheiten mehr Platz.
  - Zusätzlich gibt es rechts oben den Knopf „＋ Mehr Platz rechts“.
  - Nach unten wächst die Fläche wie bisher.
- **Speichern:** Format `Flaeche` im Feld `fmt`, die Breite im neuen Feld `infW` der Notiz. Ohne dieses Feld gelten 2400.
- **Technik:** `PAGE_W` ist im Bauteil jetzt `flaeche ? infW : 794`. PDF-Seiten werden weiter mit 794 gezeichnet (`PAGE_W0`). `draw` und `setZoom` hängen jetzt auch von `PAGE_W` ab; ohne das war die Tinte nach dem Laden um ca. 200 px versetzt.
- **Nicht so:** Die Fläche lässt sich nicht nach links oder oben erweitern. Der PDF-Export einer sehr breiten Fläche ist nicht auf dem iPad geprüft.

### Version 1.0.38 (18.12.2026, Tabelle über Lasso, Versionsnummer der Apps) – vom Projektinhaber direkt beauftragt

- **Tabelle aus Handschrift:** Ein gezeichnetes Gitter (waagerechte und senkrechte Linien, auch ein Rechteck in einem Zug) mit dem Lasso umfahren und „▦ Als Tabelle“ tippen.
  - Die Gitterlinien werden zur echten Tabelle, die übrige Handschrift in den Zellen bleibt stehen.
  - Gespeichert wird als Zettel mit dem neuen Feld `tbl` (Breiten, Höhen, Zelltexte). Die Tabelle wandert mit Seiten und Rückgängig mit und kommt mit in PDF und Bild.
- **Bedienen:**
  - Ruhend zeigt die Tabelle nur Linien und Text, und der Stift schreibt frei darüber.
  - Das kleine ▦ links oben öffnet die Bearbeitung: Zellen beschreiben, jede Spalten- oder Zeilengrenze einzeln ziehen (die anderen behalten ihre Größe), mit ＋ an jeder Grenze dort eine Spalte oder Zeile einfügen.
  - Die Leiste darunter hat „Zeile löschen“, „Spalte löschen“, ✥ Verschieben, 🗑 und „Fertig“.
- **Versionsnummer der Apps:** Windows (`src-tauri`) und Android (`build.gradle`) tragen jetzt dieselbe Version wie die Web-App, bisher stand dort 1.0.21. Android `versionCode` 38.
- **Nicht so:** Schrägen oder krummen Strichen wird nicht zur Tabelle. Handschrift in Zellen wird nicht in Text umgewandelt.

### Version 1.0.37 (18.12.2026, Desktop- & Laptop-Modus, Klicken & Tippen, Kommentare) – vom Projektinhaber direkt beauftragt

- **Desktop & Laptop** (Einstellungen → Darstellung → „Leiste und Gerät“, neuer Schlüsselwert `desktop` im bestehenden Schlüssel `xnts-bar-layout`):
  - Alle Leisten bleiben offen: Menü, alle Werkzeuge, Werkzeugoptionen und Zoomknöpfe.
  - Das Menü hat beschriftete Knöpfe mit Symbol: Start, Seiten, Fokus, Ansicht, Einstellungen, Importieren, Bild, Scannen, PDF, Drucken, Kommentar, Kommentare.
  - In schmalen Fenstern bleiben nur die Symbole.
- **iPad/Tablet bleibt kompakt:** „Kompakt“ und „Standard“ bleiben unverändert, und „Kompakt“ ist weiter die Voreinstellung. Neue Funktionen stecken dort in den vorhandenen Gruppen: Kommentar-Werkzeug bei den weiteren Werkzeugen, „💬 Kommentar“ in der Lasso-Leiste.
- **Klicken & Tippen** (nur im Desktop-Modus, nur mit der Maus):
  - Klick auf eine freie Stelle mit Stift oder Lasso setzt eine blinkende Schreibmarke. Wer lostippt, bekommt dort ein Textfeld. Esc entfernt die Marke.
  - Vorhandene Textfelder lassen sich mit der Maus direkt anklicken und bearbeiten.
  - Stift und Finger zeichnen weiter über Textfelder hinweg.
- **Kommentare:** werden als Zettel mit dem neuen Feld `cmt` gespeichert. Sie wandern deshalb mit Seiten, Platz-Einfügen, Rückgängig und dem Speichern mit, und mit der Notiz werden sie gelöscht.
  - **Desktop:** Leiste am rechten Rand mit allen Kommentaren nach Position. Jeder Kommentar hat Antworten, „✓ Erledigt“ und Löschen, und „Erledigte zeigen“ blendet Erledigtes ein. Neuer Kommentar mit Strg+Alt+M, an der Auswahl oder in der Bildmitte.
  - **iPad:** kleine gelbe Sprechblase auf dem Papier. Antippen öffnet den Kommentar daneben.
  - Ein leer gelassener neuer Kommentar verschwindet wieder.
  - Kommentare werden nicht mitgedruckt oder exportiert.
- **Nicht so:** Kommentare haben keine Namen und kein Teilen, weil es keine Anmeldung gibt. Sie sind lokal auf dem Gerät gespeichert und werden nicht synchronisiert.

### Version 1.0.36 (18.12.2026, Scanner, Diktat, Aufnahmen, Papierformate) – vom Projektinhaber direkt beauftragt

- **Dokument scannen** (Import-Menü): Kamera oder mehrere Fotos aus der Galerie, z. B. Ausweis vorne und hinten. Die App findet die Ränder selbst; die vier Ecken lassen sich mit dem Finger nachziehen. Das Bild wird entzerrt (gerade gerückt).
- **Größe wählbar:** Ausweis/Karte (85,6 × 54 mm), Visitenkarte, Reisepass, A6, A5, A4, US Letter oder Frei. Die App schlägt eine passende Größe vor. Eingefügt wird in echter Größe, also wie ein Bild, das sich danach weiter skalieren lässt.
- **Seite frei wählbar** („Auf Seite“). Mehrere Teile kommen untereinander auf dieselbe Seite und sind danach gemeinsam ausgewählt.
- **Bildmodus:**
  - Farbe: Farben und Fotos bleiben erhalten, Schatten werden nur gemildert.
  - Dokument: Schatten verschwinden, das Papier wird weiß.
  - Grau.
- **Weitere Scan-Funktionen:** Drehen, Vorschau in echter Größe und „Als PDF (A4) teilen“.
- **Mikrofon-Knopf mit Auswahl:**
  - **Diktat:** online über die Spracherkennung des Browsers (Apple bzw. Google), Deutsch. Gesprochene Befehle wie „Punkt“, „Komma“, „neue Zeile“ und „neuer Absatz“ werden umgesetzt. Der Text geht ins offene Textfeld oder in ein neues Textfeld in der Bildmitte. Ohne Internet oder ohne Erlaubnis erscheint eine verständliche Meldung.
  - **Audioaufnahme:** wie bisher lokal gespeichert, jetzt zusätzlich der Seite zugeordnet. Die Aufnahme erscheint in der Seitenliste unter ihrer Seite mit ▶ zum Abspielen. Mit der Notiz wird auch die Aufnahme gelöscht.
- **Neue Papierformate:** Karteikarte A7, Karteikarte A6, Karte 5×8″, B5 und US Legal, zusätzlich zu A5, A4, A3, Letter und Endlos.
- **Nicht so:** Der Scan wird nicht in die Cloud geschickt, und es gibt keine Texterkennung (OCR). Das Diktat ist nicht offline und kein eigener Server: Ohne Internet funktioniert es nicht.

### Version 1.0.35 (17.12.2026, Marker, Wurzel, Bildteile, Formel → Graph, Geometrie) – vom Projektinhaber direkt beauftragt

- **Textmarker:** runde Enden und Verbindungen, Antippen = runder Punkt in voller Breite. Der Kritzelradierer reagiert nur noch auf Stifte, nie auf den Marker.
- **Wurzel √:** eigene Erkennung (`recognizeRoot`), Maße relativ zur Zeichenhöhe. Wirkt auch ohne Halten beim Absetzen; die eigenen Eckpunkte bleiben, nur gerade gezogen. Vorher wurde der kleine Abstrich bei langem Überstrich als Zittern entfernt (Γ).
- **Bezeichnungen:** „Kariert“ / „Karo 5 mm“, „Lasso-Auswahl“ – keine Namen anderer Apps in der Oberfläche.
- **Mehrere Bilder/PDF-Ausschnitte:** Lasso wählt alle, Kopieren/Einfügen nimmt alle mit (relative Lage bleibt). **Teil im Bild** (`imageEdit.ts`): einzelne Zeichen umfahren → Löschen, Herauslösen, Kopieren; ganze Zeichen über zusammenhängende Pixel. Jede Änderung legt ein neues Bild `img:<id>` an, das Original bleibt für Rückgängig. Bilder wählt man mit dem Stift durch Antippen; Ziehen über ein nicht gewähltes Bild zeichnet ein Lasso.
- **Formel → Graph:** Lasso › „Als Graph“ liest Handschrift lokal (`mathInk.ts`, Mustervergleich; Korrekturen lernt das Gerät, neuer Schlüssel `xnts-math-samples`). Graph mit Reglern (Buchstaben und Zahlen), Kurve verschieben, Nullstellen/Extrema/Schnittpunkte, Fläche a–b, beschriftetes Gitter. Fenster ziehen jetzt ruckelfrei per CSS, Ereignisse mit `capture`.
- **Geometrie (3D)** (`geometry.ts`, `GeoObject.tsx`): Werkzeug oder Skizze › „Als Geometrie“. Quader, Prisma, Pyramide, Zylinder, Kegel, Kugel: drehen, färben, aufklappen, Schnitt mit wahrer Gestalt, 3 Ansichten. Figuren: Ecken ziehen, Winkel, Seiten, Um-/Inkreis, Höhen, Winkel anlegen (180°), Viereck falten. Gespeichert als Zettel mit Feld `geo` (kein neues Speicherformat), im PDF-Export enthalten.
- **Nicht enthalten:** Sprachsteuerung und KI-Erklärungen (bräuchten einen KI-Dienst/Backend).

### Version 1.0.34 (17.12.2026, Menü oben)

- ☰ öffnet das Menü in der obersten Zeile neben ☰; Werkzeuge und Stiftzeile rutschen zusammen darunter (`data-nav`), beide bleiben sichtbar. Nach 5 s ohne Benutzung schließt sich das Menü von selbst, nie während eines Strichs oder einer Fingergeste. Das Papier wird nicht verdeckt.
- iPad im geteilten Bildschirm: ☰ und Logo rücken neben die drei Fensterpunkte von iPadOS (`data-windowed`, `App.tsx`).

### Version 1.0.33 (17.12.2026, Glas über dem Papier, neue Themen, Kompakt, Stifte, Karo) – vom Projektinhaber ohne Vorlage freigegeben

- **Liquid Glass:** Die Leiste besteht aus drei Glaskapseln (Menü · Werkzeuge mit Rückgängig/Wiederholen direkt neben ⋯, alles mittig · Zoom/Titel/Mikro) mit Lichtrand; dahinter liegt ein Farbverlauf des Themas, der durchschimmert. **Die Leiste verdeckt das Papier nie**: sie liegt im Fluss darüber, ☰ und Optionen öffnen eine eigene Zeile, „Mehr Platz“ ist vom Blatt in die Werkzeuge gewandert.
- **Zwei-Finger-Zoom (normales iPad ruckelte):** Während der Geste wird die fertige Tintenebene von der Grafikkarte mitskaliert (`inkView`, `applyPinch`) statt alle Striche je Bild neu zu zeichnen; Strichumrisse werden gemerkt (`outlineCache`); beim Scrollen wird nur am Rand der Ebene nachgezeichnet (`followScroll`); PDF-Seiten rechnen nicht während der Geste (`pinchBusy`). Aussehen der Schrift pixelgleich geprüft. Safari-Seitenzoom ist im ganzen Arbeitsbereich aus.
- **Kompakt/Standard:** Kompakt = alles in einer Zeile ab 1150 px Breite, also auch auf 11-Zoll-iPads quer (vorher erst ab 1600 px, deshalb auf dem iPad ohne Wirkung). Standard = große Stifte in der zweiten Zeile.
- **Werkzeuge immer offen:** Ab 760 px sind alle Werkzeuge dauerhaft sichtbar; der Ruhezustand ist entfernt. „⋯“ öffnet direkt Papier/Import/Export/Drucken. 
- **Stifte** neu gezeichnet (`PenGlyph.tsx`): breiter, eigene Form je Art, doppelte Kontur (außen hell, innen dunkel). Aussehen Farbe/Keramik/Linie bleibt wählbar.
- **Themen:** neu Perlmutt dunkel, Gold dunkel; iPhone Pro: Burgund, Gletscher, Silber, Schwarz, Cosmic Orange, Tiefblau; MacBook: Himmelblau, Polarstern, Mitternacht, Space Schwarz, Rosé, Zitrus, Indigo. Farben sind eigene Annäherungen. Helles und dunkles Thema werden getrennt gemerkt (`xnts-look`, neu `xnts-look-dark`); `data-tone` am `<html>` = hell/dunkel. Kontrast prüft `tests/look.test.ts`.
- **Karo:** neue Papierart `gridL` (28 px, am Goodnotes-Blatt des Nutzers gemessen: 27,9 px), Standard für neue Notizen. `grid` (19 px, 5 mm) bleibt; vorhandene Notizen werden nicht umgestellt, damit die Handschrift zum Raster passt.
- Lesbarkeit: gewählte Linienart bleibt hell, Strichart-Vorschau, Auswahl in Fenstern, Seitenliste und Einstellungen in Themenfarben.
- Am iPad zu prüfen: Zwei-Finger-Zoom und Scrollen in vollen Notizen und PDFs, Glas-Aussehen in Safari.

### Version 1.0.32 (17.12.2026, Leiste mittig, Fenster immer vorn, Glas-Regler – freigegebene Vorlage vom 17.12.)

- **Fenster immer vorn:** Einstellungen/Darstellung, „…“-Menüs, Stift-, Farb-, Linienart-, Import- und Seitenfenster liegen in einer gemeinsamen obersten Ebene direkt unter `<body>` (`src/Layer.tsx`, `#xnts-layer`). Feste Reihenfolge: Inhalt < Leiste < Menü/Fenster < Dialog < Hinweis. Ordner, Notizen und Handschrift verdecken keine Fenster mehr.
- **Fenster-Farben aus einem Satz** je Thema (`--g-pop-*`); in Graphit sind Fenster dunkel. Nicht gewählte Optionen (Notiz/Zeichnen, Strichstärken) sind lesbar.
- **Ruhezustand** der Leiste greift nicht, solange ein Fenster offen ist.
- **Leiste mittig:** links Menü, in der Bildschirmmitte die Werkzeuge (auch ausgeklappt), rechts Rückgängig/Wiederholen, Zoom, Titel, Mikrofon (Raster `1fr auto 1fr`). Reicht der Platz nicht, weicht die Gruppe aus, nichts überlappt. Kompakt zeigt die Optionen erst ab 1600 px in der Zeile, sonst mittig in der zweiten Zeile.
- **Stifte und Farben:** größere, ganz sichtbare Stifte mit heller (Graphit) bzw. dunkler Kontur, gewählter Stift steht höher mit Akzentmarke; Farbkreise mit Rand, gewählte mit Akzentring; „+“ als klarer Knopf.
- **Glas:** getönte Grundfläche + Weichzeichner; Einstellungen › Darstellung › Glas mit „Deckkraft der Leisten“ (55–100 %) und „Liquid-Glass-Effekt“ (aus–stark), gespeichert unter `xnts-glass-alpha`/`xnts-glass-fx`. Fenster mit Text bleiben ≥ 90 % deckend; ohne Weichzeichner, Effekt „aus“ oder „Transparenz reduzieren“ deckend.

### Version 1.0.31 (Dezember 2026, Glas-Design, Neue Notiz, Anker, Zuschneiden, DIN-Linien – freigegebene Vorlage vom 16./17.12.)

- **Glas-Design statt Ocker/Gelb:** Themen Klar · Graphit (dunkel, folgt dem Hell/Dunkel-Schalter) · Perlmutt · Gold und eine Akzentfarbe (Auto oder 7 Farben) unter Einstellungen › Darstellung bzw. Startseite › Zahnrad. Gilt für Start, Bibliothek und Notiz (`src/look.ts`, `src/LookPicker.tsx`, `<html data-look>` + `--g-accent`; CSS-Block „XNTS Glas-Design“ am Ende von `src/style.css`). Eigene Speicherschlüssel `xnts-look`, `xnts-accent`, `xnts-bar-layout`. **Das Papier bleibt in jedem Thema hell und unverändert.**
- **Leiste in einer Zeile (Kompakt, Standard wählbar):** ☰ (Start/Bibliothek, Seiten, Fokus, Ansicht, Einstellungen klappen in der Zeile auf) · 6 Hauptwerkzeuge · ⋯ (Notizzettel, Labor, Funktion, Laser; nochmal ⋯ = Mehr-Menü) · in Kompakt ab 1280 px die Werkzeug-Optionen direkt daneben · Rückgängig/Wiederholen · Zoom-Chip (antippen: − / + / Seitenbreite) · Titel mit Speicherpunkt · Mikro. Feste Höhe 52 px ohne Umbruch. Optionen in der zweiten Zeile liegen ÜBER dem Papierbereich – das Papier rutscht nach unten, nichts verdeckt es.
- **Ruhezustand:** Beim Schreiben schrumpft die Leiste auf aktives Werkzeug, Rückgängig, Zoom, Titel (nur `data-idle` am DOM, kein React-Neuzeichnen, Höhe bleibt gleich). Antippen/Überfahren klappt sie wieder auf.
- **Stift:** ein Knopf „Punkt + Modus + Wert“ öffnet Stärke (3 Schnellwahlen, Regler 0,2–20 px), Druck/Härte und Notiz|Zeichnen. Farbfenster mit Reitern Raster (12 × 10 wie iPadOS) | Spektrum | Regler (RGB/Hex) + „Meine Farben“ mit ＋.
- **Linienarten nach DIN ISO 128:** Strichpunkt (Mittellinie), Strich-Zweipunkt, Strichpunkt-Pfeil, Freihandlinie (Welle, nur Anzeige – gespeichert bleiben 2 Endpunkte, Winkel weiter änderbar). Linienwerkzeug › „DIN“ mit Vorgaben (Art + Breite). Strichpunkt/Zweipunkt auch als Stift-Strichart (gilt für Formen) und im PDF-Export.
- **Lasso:** „▭ In Rechteck“ glättet die Schleife zur Box und wählt alles darin. **Anker** (`anchor` an Strich/Bild): Verankertes bleibt beim Verschieben/Skalieren/Löschen liegen, nimmt keine Stiftereignisse an (Lasso darüber geht), wird beim Kopieren mitgenommen; eingefügte Kopien sind wieder frei. „⚓ Anker lösen“ in der Auswahlleiste. Kopieren nimmt jetzt auch Bilder mit.
- **Bilder/PDF-Ausschnitte:** Eckgriffe proportional, „Seitenverhältnis frei“ schaltet Kantengriffe (eine Richtung) frei, Einrasten auf Seitenbreite. **Zuschneiden** (nicht zerstörend, `crop` 0–1 am Bild): Ecken/Ausschnitt ziehen, Frei/Quadrat/4:3/16:9, Zurücksetzen. Zuschnitt gilt auch im Export. „Kleiner/Größer“-Knöpfe entfernt.
- **Neue Notiz:** Name, eigene Vorlagen (lokal, `xnts-note-templates`, speichern/entfernen), Format A5/A4/A3/US Letter/Endlos, Hoch/Quer, Papier kariert/liniert/Punkte/**Millimeter**/blanko, Vorschau mit mm (`src/NewNoteDialog.tsx`, `src/pageFormat.ts`). Format wird in der Notiz als `fmt` gespeichert; ältere Notizen ohne `fmt` = A4 hoch wie bisher (1123 Einheiten). Breite bleibt immer 794 – das Format ändert nur Seitenhöhe/-umbruch und die echte Größe im PDF.
- **Fehlerbehebungen (Branch xnts-dez):** Bildexport bis ≈ 400 dpi (`maxCanvasScale`), Einfügen an angetippter Stelle bzw. Bildschirmmitte, Kritzelradierer für „Wischen“ (sweep) ohne Schrift-Fehllöschung (Tests).
- Prüfung: Typprüfung ohne neue Fehler, 135 Tests grün, Vorschau im Browser (Kompakt/Standard, Klar/Graphit, 1366/1194/820 px). Auf dem iPad noch zu prüfen: Ruhezustand beim Schreiben, Zuschneiden mit Pencil, Anker mit gestapelten Formeln.

### Version 1.0.30 (Dezember 2026, Formelzeichen, Tabellen, Funktionsfenster, Faltung)

- **√ und Σ per Halten:** Strich am Ende ca. 0,45 s ruhig halten → Wurzel (mit/ohne Haken) bzw. Summenzeichen werden zur perfekten Form (`recognizeFormula`/`formulaPts` in `src/shapeRecognition.ts`, kurzes violettes Aufleuchten). Ohne Abheben weiterziehen skaliert vom Anker aus (√: linker Startpunkt, Σ: obere linke Ecke); gespeichert beim Anheben als ein Undo-Schritt. Buchstaben/Ziffern (l, 1, V, Z, N, M, 2, L, ✓, W …) werden nicht ersetzt (Tests).
- **Gerade Linien und Tabellen:** Automatisches Begradigen ab 45 px wie früher, aber nicht für Buchstaben (`looksLikeLetter`: kurz und frei in der Schrift, oder Querstrich des t). Striche, die eine gerade Linie berühren (Tabellen, Rahmen), werden immer begradigt. Gerade Linien (automatisch und per Halten) rasten nahe 0°/45°/90° (± 5°) exakt ein; ihre Enden rasten im Abstand von 10 Bildschirm-px an Ecken, auf Linien und auf die Länge paralleler Linien ein (`snapLineAngle`/`snapLineEnds` in `src/lineGeometry.ts`, Tests in `tests/lineGeometry.test.ts`). Fluchtende Linien werden nur noch verbunden, wenn beide schon gerade sind.
- **Radierer:** genau ein Kreis (1 px, leicht gefüllt) unter der Stiftspitze, Durchmesser = Radierbereich mit Zoom. Behoben: der Größen-Vorschaukreis erschien bei jedem Werkzeugwechsel und blieb als zweiter Kreis stehen; direkt nach einem Größenwechsel wurde noch die alte Größe gezeichnet.
- **Kariert wie Goodnotes:** 19 px (≈ 5 mm), Linien #D0D1D2, 1 px, alle gleich, bündig ab dem Rand (auch rechts), auch im PDF-Export. Dunkelmodus unverändert.
- **Farbwähler:** „Eigene Farbe mischen“ ist ein eigener Spektrum-Wähler (Sättigung/Helligkeit + Farbton). Vorschau live, Loslassen schließt nicht; übernommen wird per Vorschaufeld, „Fertig“ oder Tippen außerhalb.
- **Funktionsfenster:** liegt über der Zeichenebene, Zeigerereignisse bleiben darin (der Stift zeichnet dort nicht). Am Kopf verschieben, Ecke unten rechts = Größe (`plotDx/plotDy/plotW/plotH` am Textfeld, skaliert mit dem Zoom). Im Plot: ziehen = verschieben, zwei Finger oder ＋/− = zoomen (nur der Plot), Kurve antippen = Punkt (x | f(x)), Doppeltippen = zurücksetzen. Formel in der Legende antippen = bearbeiten, Farbpunkt = Kurve ein-/ausblenden. Der iPad-Touch-Handler der Seite ignoriert Gesten im Fenster.
- **Faltung f ∗ g:** Knopf „f∗g“ im Funktionsfenster; zwei vorhandene oder eigene Funktionen, Bereich für τ einstellbar. (f∗g)(t) numerisch (Trapezregel, `convolve` in `src/mathExpression.ts`). Anzeige „Nur Ergebnis“ oder „Alle Kurven“ (f(τ), g(τ), g(t−τ), schraffierte Produktfläche, Ergebnis mit Markierung), optional zwei Plots übereinander; t-Regler.
- Auf dem iPad zu prüfen: Halten bei normalem Schreibtempo (√), Grenzen 45/60/100 px für die eigene Schriftgröße, Fenstergesten mit Apple Pencil.

### Version 1.0.29 (Dezember 2026, Bilder skalieren, Bild-Export, Zoom, Weiß/Schwarz-Tinte)

Abgestimmt mit der Vorlage „XNTS – Vorlage: Bilder skalieren, Bild-Export, Zoom, Weiß/Schwarz-Tinte“ (9. Dez.).

- **Tinte in echter Farbe:** Weiß schreibt weiß, Schwarz schreibt schwarz (die frühere stille Umfärbung `displayInk` – Weiß auf hellem Papier dunkel, dunkle Farben im Dunkelmodus hell – ist entfernt). In der Stift-Leiste gibt es den Schalter **Notiz | Zeichnen** (`xnts-ink-mode`, Standard Notiz). Jeder Strich und jedes Textfeld merkt sich den Modus (`art: true` = Zeichnen); Umschalten ändert nichts an Vorhandenem, alte Striche gelten als Notiz. Notiz-Tinte mit Kontrast < 1,6 zum Papier (`src/inkContrast.ts`, WCAG-Kontrast) bekommt einen feinen Umriss (grau auf hellem, hell auf dunklem Papier; Canvas-Schatten ohne Versatz, Textfelder per `text-shadow`) – auf dem Bildschirm, im PDF- und im Bild-Export. Zeichnungen bekommen nie einen Umriss: Weiß auf Weiß bleibt dort unsichtbar. Tests: `tests/inkContrast.test.ts`.
- **Bilder mit dem Lasso:** Umfahren wählt Bilder jetzt aus (Mitte oder ≥ 3 Ecken im Lasso). Nur Bilder umfahren → das oberste Bild mit eigenen Griffen; zusammen mit Strichen/Texten → Teil der Auswahl und wird mit deren Griffen gemeinsam verschoben und skaliert (beim Drehen wandert nur die Bildmitte, das Bild selbst bleibt waagerecht). Ein ausgewähltes Bild hat Griffe an allen vier Ecken (44 px Trefferfläche; die gegenüberliegende Ecke bleibt stehen), ✕ sitzt oben mittig. Lasso-Leiste bei Bildauswahl: „− Kleiner“, „＋ Größer“, „Seitenbreite“; „Löschen“ entfernt auch das Bild.
- **Zoom 25–800 %** (vorher 40–400 %); Ansicht › Zoom hat zusätzlich die Schnellwahl 50/200/400/600/800 %. PDF-Raster bleibt bei 3× gedeckelt (Speicher iPad).
- **Als Bild exportieren** (Mehr und Einstellungen, neben „Als PDF exportieren“): gleiche Seitenauswahl wie beim PDF-Export, dazu Format (PNG/JPG), Schärfe (1×/2×/3×) und Hintergrund (mit Papier/PDF oder nur Mitschrift transparent, dann immer PNG). Jede Seite wird ein eigenes Bild. Nach dem Erzeugen erscheint „Bilder teilen“: ein frischer Fingertipp öffnet das Teilen-Menü des Geräts mit allen Bildern einzeln (WhatsApp, Fotos sichern, AirDrop; `shareImages` in `src/saveFile.ts`, native App über Capacitor Share `files`). Der Zwischenschritt ist nötig, weil Safari das Teilen nach längerem Rechnen ohne neue Geste ablehnt. Nur wo Teilen nicht geht (PC-Browser), kommen mehrere Bilder als ZIP (`src/zipWriter.ts`, ohne Kompression; Test `tests/zipWriter.test.ts`). Lasso-Leiste: „Als Bild teilen“ macht dasselbe mit der Auswahl (Striche, Texte, Bilder) als PNG mit durchsichtigem Hintergrund.
- Auf echter Hardware zu prüfen: Umriss-Stärke bei 100–800 % Zoom und Zeichengeschwindigkeit bei vielen Umriss-Strichen (Canvas-Schatten), Eckgriffe mit Finger und Apple Pencil, Bild-Export bei 3× und langen Seiten auf dem iPad.

### Version 1.0.28 (Dezember 2026, Schreibgefühl wie GoodNotes)

- **Schreibgefühl wie GoodNotes (7. Dez.):** Neue Verschönerung `beautifyInk` ersetzt `smoothStroke` + `smoothInk` beim Schreiben: (1) Aufsetz- und Abhebehaken des Apple Pencil werden abgeschnitten (`trimPenHooks`, nur scharfe Knicke ≤ 4,5 px; Schlaufen, Kommas, Punkte bleiben), (2) gleichmäßige Neuabtastung nach Strichlänge (schnelle Züge = weit liegende Punkte wurden vorher kaum geglättet → lange Striche wackelten), (3) zwei Reichweiten: fein für Buchstaben, weit für Zittern/Wackeln – weit nur dort, wo der Unterschied im Mittel pendelt (Unruhe) statt beständig nach innen zeigt (Form). Ecken und Enden bleiben exakt; der live wachsende Strich verändert schon Gezeichnetes nicht. Eingabe: der feste Tiefpass `stabilize` ist raus (hinkte hinterher, beim Absetzen sprang das Ende = Haken), stattdessen der 1-Euro-Filter `filterInk(…, responsive)`; beim Absetzen wird nur noch ein Rest ≤ 3 px ergänzt; vorhergesagte Stiftpunkte werden nicht mehr angezeigt (zeichneten in Bögen falsche Ausläufer). Darstellung: Kugelschreiber/Füller als EIN gefüllter Umriss mit gleitender Breite (`inkOutline`) statt vieler Segmente mit runden Kappen (Knubbel). Die Stiftvorschau in den Einstellungen nutzt dieselbe Verschönerung.
- **Kritzelradierer weniger empfindlich (7. Dez.):** erst ab vier Zügen (drei Umkehrpunkte, zusätzlich robust über die Lage entlang der Hauptrichtung gezählt); innere Züge müssen fast die volle Breite laufen; ein Knäuel muss netto ≥ 2,5-mal in dieselbe Richtung kreisen. Ein Ziel wird nur gelöscht, wenn es mindestens zweimal durchgestrichen wird (fast ganz darunter: einmal). Behebt: beim Schreiben von d/b verschwanden mehrere Buchstaben (Test in `tests/scribble.test.ts`).
- **Nach Bildschirmaufnahme GoodNotes ↔ XNTS (7. Dez.):** Strichenden laufen jetzt schmal an und aus (Füller deutlich bis 28 %, Kugelschreiber leicht bis 55 %, über ≈ 4 bzw. 2,2 Strichbreiten, höchstens 30 % des Strichs) statt mit dicken runden Enden – das war der sichtbarste Unterschied zu GoodNotes. In der Aufnahme verschwanden „un“ (Ableitung) und „m“ (bequem) direkt nach dem Schreiben: der alte Kritzelradierer hielt Schreibschrift mit Auf-und-ab-Bögen für Kritzel; mit der neuen Erkennung nicht mehr (Test für un, m, nun, ii, uuu bei 100–400 % Zoom).
- **Seitenliste:** Das Menü „Seitenaktionen“ (☰) schwebt jetzt fest über allem und wird in der schmalen Seitenliste nicht mehr abgeschnitten („SEIT…“).

### Version 1.0.27 (Dezember 2026, Übernehmen aus dem Browser, PDF-Passwort)

- **Lerngruppen entfernt:** Gruppennotiz, Mitschrieb-Ebene, Chat- und Anruf-Prototyp sowie die Umschaltung zwischen zwei Ausgaben (`features.ts`, `VITE_XNTS_EDITION`) sind aus dem Projekt genommen. Es gibt nur noch eine Ausgabe; die Skriptnamen `build:solo` usw. bleiben aus Kompatibilität (Workflows) bestehen.
- **Hineinziehen:** PDF, Word (.docx), PowerPoint (.pptx), Text/Markdown und Bilder lassen sich aus dem Browser, dem Explorer oder (iPad) per Split View direkt auf die Notiz ziehen. Beim Ziehen erscheint „Hier ablegen“. Bilder landen an der Ablagestelle, Dokumente öffnen die gewohnte Seitenauswahl. Links (z. B. zu einer PDF) werden geladen, wenn die Website das erlaubt (CORS); sonst kommt der Hinweis, die Datei zuerst herunterzuladen.
- **Einfügen (Strg/Cmd+V):** Bilder oder Dateien aus der System-Zwischenablage (z. B. „Bild kopieren“ im Browser) werden eingefügt. „Kopieren“ in XNTS schreibt einen Platzhalter in die System-Zwischenablage, damit danach wieder die eigene Auswahl eingefügt wird. In Textfeldern bleibt Einfügen normal.
- Windows-App (Tauri): `dragDropEnabled: false`, damit das Ablegen im Fenster ankommt (auf echter Hardware zu prüfen).
- **Passwortgeschützte PDFs:** Beim Import fragt ein Fenster einmal nach dem Passwort (bei falschem Passwort erneut). XNTS speichert es auf diesem Gerät neben der PDF (`pdfpw:<docId>` in IndexedDB, auch im Backup) und öffnet die PDF danach ohne Nachfrage; beim Löschen der Notiz wird es mit entfernt. Die gespeicherte Originaldatei bleibt technisch verschlüsselt (pdf.js kann nicht entschlüsselt speichern); Exporte und Drucke aus XNTS haben kein Passwort.

### Version 1.0.26 (Dezember 2026, Seite hier teilen)

- **Seite hier teilen:** Seitenoptionen (⋯ an einer PDF-Seite) › „✂ Seite hier teilen“. Eine Schnittlinie erscheint – vorgeschlagen am breitesten weißen Streifen nahe der Seitenmitte (z. B. zwischen zwei Folien eines Handouts). Linie ziehen, auf die Stelle tippen oder mit ↑/↓ verschieben; „Hier teilen“ (Enter) bestätigt, „Abbrechen“ (Esc) bricht ab.
- Die Seite wird zu zwei Blöcken „Seite 5 · oben“ und „Seite 5 · unten“ (Datenfeld `crop: { top, full }` am Block; Hälften lassen sich weiter teilen → „Mitte“). Striche, Texte, Bilder und Notizzettel unterhalb der Linie wandern mit der unteren Hälfte; der Platz, der vorher unter der Seite lag, bleibt unter der unteren Hälfte. Zwischen den Hälften wird gleich 200 px Platz eingefügt, am Griff ⇕ anpassbar.
- „⇲ Teilung aufheben“ (Seitenoptionen einer Hälfte) fügt beide wieder zusammen, solange der Platz dazwischen leer ist. Alles ist rückgängig zu machen und wird mit der Notiz gespeichert.
- Export und Druck: jede Hälfte ist eine eigene Seite im Originalmaßstab (nur so hoch wie ihr Ausschnitt), der eingefügte Platz dazwischen wird wie gewohnt als Papier gedruckt. „PDF-Ausschnitt kopieren“ beachtet die Teilung.
- Logik in `src/pageSplit.ts`, Tests in `tests/pageSplit.test.ts`.

### Version 1.0.25 (Dezember 2026, Formen, Lasso und schnelle Schrift)

- **Linie halten = glätten:** Kurze Haken am Anfang und Ende einer Linie (Aufsetzen/Abheben des Apple Pencil) werden vor der Erkennung abgeschnitten (`stripEndHooks`); solche Linien werden jetzt wieder gerade. Hält man den Stift ruhig und iPadOS bricht den Kontakt ab (`pointercancel`), reichen schon 0,12 s Ruhe als „Halten“.
- **Formerkennung:** Vierecke und Fünfecke wurden früher zu Kreisen. Jetzt werden zuerst die scharfen Ecken gezählt (`closedCornerCount`): 3 → Dreieck, 4 → Rechteck, 5 → Fünfeck (neu), keine → Kreis/Ellipse. Die Erkennung liegt in `src/shapeRecognition.ts` und ist mit Tests abgesichert (auch schief, verzerrt, mit leicht runden Ecken).
- **Radierer:** Der Radierkreis bleibt nach dem Abheben des Stifts nicht mehr an der alten Stelle stehen. Der Größenregler zeigt den echten Durchmesser (z. B. „84 px“).
- **Lasso-Leiste:** Farbpunkte färben die Auswahl um (Striche, Formen, Textfelder; Tape behält seine Farbe). „Füllen“/„Leeren“ für geschlossene Formen, auch frei gezeichnete Schleifen. „Dünner“/„Dicker“ ändern Strichstärke und Schriftgröße. Die Leiste bricht auf schmalen Bildschirmen um.
- **PDF-Ausschnitt kopieren:** Liegt die Lasso-Schleife über einer PDF-Seite, erscheint „PDF-Ausschnitt kopieren“. Der Bereich wird in 3-facher Auflösung als PNG gerendert (weißes Papier wird durchsichtig) und zusammen mit ausgewählten Strichen und Texten in die Zwischenablage gelegt (`sharedClip.images`, bleibt nach Neustart erhalten). „Einfügen“ setzt ihn als Bild ein. Eingefügte Bilder lassen sich über die Farbpunkte einfärben (`ImageItem.tint`, CSS-Maske; auch in Export und Druck), „Originalfarbe“ setzt zurück.
- **Schnelle Handschrift:** Live-Stabilisierung (`stabilize(…, pxPerUnit)`) und Nachglättung (`smoothInk`) wirken jetzt nach Abstand in Bildschirm-px statt je Punkt. Bei schneller Schrift (Punkte 4–12 px auseinander) wurden Schlaufen bisher bis 6 px gestaucht und das Ende bekam beim Absetzen einen Haken; jetzt bleibt die Abweichung ≤ 0,7 px. Langsame Schrift (1 px Punktabstand) bleibt exakt wie bisher (Test in `tests/inkEngine.test.ts`).
- `npm run check` führt Tests, Solo-Build und vollen Build aus.

### Version 1.0.24 (Dezember 2026, Schrift stabil)

- Beim Schreiben verschwand Schrift: schmal nachgezogene Buchstaben (d, h, n, r …) galten als Kritzel und löschten den Strich mitsamt berührter Nachbarschrift. Ein Knäuel muss jetzt wirklich kreisen; drei kurze Züge zählen nur, wenn sie waagerecht voll hin und her laufen und das Ziel mehrfach durchstreichen. Echtes Kritzeln löscht weiter wie bisher.
- Handschrift deutlich ruhiger: Glättung über ein Stück Strichlänge (wie GoodNotes) plus feine Nachglättung; der entstehende Strich wird schon live genauso geglättet angezeigt, wie er gespeichert wird – nichts springt beim Absetzen. Stärke weiter über „Strichglättung“ in den Einstellungen.

### Version 1.0.23 (Dezember 2026, Feinschliff iPad)

- Handschrift: ruhige Live-Glättung wie in früheren Versionen, minimal stärker; nach dem Absetzen wird der Strich zusätzlich leicht geglättet.
- Glätten durch Halten greift auch, wenn das iPad den Stiftkontakt beim Stillhalten abbricht.
- Radierer zeichnet nur den betroffenen Bereich neu (flüssiger); Laser ohne Verzögerung mit weichem Leuchten; Tape als genaues Rechteck für einzelne Buchstaben.
- Kopfleiste passt im iPad-Hochformat in eine Zeile; Seitenmenü öffnet an der richtigen Stelle.

### Version 1.0.22 (Dezember 2026, aus der freigegebenen Design-Vorlage)

- **Startbildschirm** wie in GoodNotes: Begrüßung, „Weitermachen“, Ordner- und Notizbuch-Kacheln mit Pfad, Suche, ⋯-Menü je Kachel (Umbenennen, Verschieben, Farbe, Löschen). Die bisherige Bibliothek bleibt als „Klassische Bibliothek“ (Einstellungen bzw. ⋯-Menü). Das Haus-Symbol im Editor führt zurück zum Start.
- **Kopfleiste:** Seitenansicht-Symbol, Zoom (− / % / +, Tippen auf % = Fensterbreite), Fokusmodus, Werkzeuge (neu: Notizzettel, Laserpointer), Mikrofon, Zahnrad. Rückgängig/Wiederholen sitzen links neben dem Papier und wandern mit der Seitenansicht mit; darunter am unteren Rand „Mehr Platz einfügen“ (antippen, auf der Seite nach unten ziehen).
- **Stiftablage:** nur die Spitzen in der eigenen Farbe jedes Stifts; Aussehen „Farbe / Keramik / Linie“ in den Einstellungen. ＋ = eigener Stift, Stifte verwalten, Farbplätze. Feineinstellung (Feld „2,5 px ⌄“): Strichstärke 0,2–20 px und Stärke je Stift (Druckstärke, beim Bleistift Härte 6H–6B, beim Marker Deckkraft). Beim Marker gibt es keine Strichart.
- **Tape:** deckt in der Hintergrundfarbe ab (auf PDF-Seiten die häufigste Farbe rund um den Stift), Arten gerade / Drehung / freihand, drei Breiten; darauf kann man weiterschreiben, Radierer und Rückgängig wirken normal.
- **Laserpointer:** Pointer oder Strich, Spurlänge kurz/mittel/lang (begrenzt nach Länge und Zeit), eigene Ebene, ein Neuzeichnen pro Bildschirmbild; wird nie gespeichert.
- **Notizzettel:** antippen setzt einen Zettel (4 Farben), verschieben, einklappen, löschen, Rückgängig; wird mit der Notiz gespeichert und gedruckt.
- **Audioaufnahme:** Mikrofon in der Kopfleiste (Laufzeit wird angezeigt); Aufnahmen lokal in IndexedDB (`audio:<id>`), Liste mit Abspielen/Löschen, im Backup enthalten.
- **Papier immer weiß** (Standard, abschaltbar): im Dunkelmodus bleiben Notizblätter hell.
- **Seiten:** ⋯ an jeder Seite öffnet ein Fenster (verschieben, duplizieren, entfernen mit Rückfrage, Rückgängig). ☰ in der Seitenansicht: neue Seite, Platz einfügen, Papiervorlage.
- **A4-Grenzen** sehen aus wie das Ende eines Blatts und werden je Papierabschnitt gezählt. **Drucken/Export 1:1:** Papier wird genau dort in A4-Seiten getrennt, jede PDF-Seite bleibt eine eigene Seite in ihrer Originalgröße; nichts wird verkleinert. Drucken am PC über den Druckdialog, auf iPad über Teilen → Drucken.
- Pfeilspitzen haben eine feste, zur Strichbreite passende Größe; Stift- und Radierer-Einstellungen bleiben erhalten; Kritzelradierer braucht weniger Züge; der PDF-Lückengriff braucht auf dem iPad kurzes Halten; Updates werden automatisch übernommen.

## MINT-/Physiklabor (Testversion, getrennt von der App)

- `src/physik/` enthält den Rechenkern fürs HHN-Physikpraktikum: Rundung und Konsistenz nach Musterbericht, Geräte-Toleranzen (Kontron 4121, Keithley 130A, Benning MM 5-2, MA 2H, ALMEMO 3290-8, EKM 265, Sartorius CPA6202P), Statistik, gewichteter Mittelwert, Fehlerfortpflanzung, gewichtete Ausgleichsrechnung (Fehler wie gnuplot), Gnuplot-Skripte und Versuchs-Rechner X1, M2, O1, S1, S2, W3, A1, E1. Die XNTS-App lädt diese Dateien noch nicht.
- `MINT-Labor-Test/index.html` ist eine eigenständige Test-App mit dem geplanten zweistufigen MINT-Menü (Mathematik, Physik, Elektrotechnik) und verschiebbaren Fenstern.
- **Eigenständige MINT-Labor-App (PWA):** `node scripts/build-mint-labor.mjs` (bzw. `pnpm mint-labor`) erzeugt daraus `public/mint-labor/` mit eigenem Manifest, Symbol (Erlenmeyerkolben), Service Worker (offline) und iPad-Anpassungen. Online unter `…/mint-labor/` der XNTS-Website, installierbar auf iPad/iPhone über Safari › Teilen › „Zum Home-Bildschirm“. XNTS lädt sie weiterhin nicht; der XNTS-Service-Worker ignoriert den Ordner (`globIgnores`, `navigateFallbackDenylist`). Veröffentlichen: `MINT-Labor-veroeffentlichen.bat`.
- `tests/physik.test.ts` rechnet Musterbericht, FR-Beispiele und X1-Folien nach (`pnpm test`: 75 Tests).
- Offen: Freigabe der Test-App, danach Übernahme in die App; 3D-Modelle brauchen Three.js.

## Lerngruppen

Lerngruppen, Gruppenchat und gemeinsame Notizen sind seit 1.0.27 nicht mehr Teil dieses öffentlichen Projekts (Code, Website und Installationsdateien enthalten sie nicht). Eine Ausgabe mit Lerngruppen wird ausschließlich lokal gepflegt und nicht veröffentlicht.

## Speicherung und Datenschutz

- Notizstruktur, Striche, Texte, PDFs und weitere Notizdaten werden lokal in IndexedDB gespeichert; Einstellungen liegen in `localStorage`.
- Webdaten gehören zu Browser und Website-Origin. Installierte Apps verwenden den privaten Speicher ihrer WebView.
- Es gibt kein Konto, kein automatisches Cloud-Backup und keine geräteübergreifende Synchronisierung. Für den Gerätewechsel dient der Backup-Export und -Import.
- Vor Neuinstallation oder Deinstallation sollte ein Backup exportiert werden.

## Lokaler Start und Builds

Voraussetzungen: Node.js 22 oder neuer und pnpm.

```powershell
pnpm install
pnpm dev
pnpm run build:solo
pnpm run desktop:build:solo
pnpm run native:sync:android:solo
```

## Tests und bekannte Grenzen

- `pnpm test` führt über 100 Node-Tests (inkl. `tests/importFormats.test.ts`: Seitenbereich, Duplikat-Erkennung, Dateitypen, ZIP-Leser, Markdown) für Stiftprofile, Kritzelradierer, Druck, Glättung, Leitungsgeometrie, Schaltsymbole, Formelschreibweisen, numerische Integrale, Formerkennung (`tests/shapeRecognition.test.ts`), Seitenteilung (`tests/pageSplit.test.ts`) und den Physik-Rechenkern aus.
- TypeScript-Prüfung sowie Produktions-Builds waren erfolgreich. Ein interaktiver Browserlauf konnte in dieser Umgebung nicht geöffnet werden; die Funktionen im Browser und die Eingabe mit Surface Pen bleiben am echten Gerät zu prüfen.
- Die Stift-Diagnose zeigt Zeigergerät und Druck lokal an; Werte werden nicht gesendet. Tasten und Druck auf echter Surface-Pen-Hardware müssen noch am Gerät geprüft werden.
- Für Android ist die APK installierbar, aber nicht signiert als Play-Store-Release. Für iOS fehlen weiterhin Mac-Build und Apple-Signierung.
