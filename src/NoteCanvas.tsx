// NoteCanvas.tsx v2 – unendliche Leinwand, PDF-Import, Zwischenraum, Teil-Radierer,
// Undo/Redo (Zeichnen, Radieren, Verschieben, Platz), Zoom, dauerhafte Speicherung (IndexedDB)
// npm i react react-dom pdfjs-dist | Tailwind CSS einrichten
import { PenDiagnostic, PenPreview } from "./PenExtras";
import { openTutorial } from "./Tutorial";
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { RasterIn, RasterOut } from "./pdfRaster.worker";
import { saveFile, shareImages } from "./saveFile";
import LabBench, { type LabRecord } from "./LabBench";
import FunctionPlot from "./FunctionPlot";
import MultiFunctionPlot, { curvesFromText, type CurveFlags } from "./MultiFunctionPlot";
import PenGlyph, { type PenDesign } from "./PenGlyph";
import PageSelectDialog, { ImagePlaceDialog, type ImageExportOptions, type PageSelectResult, type PageSelectSuggestion } from "./PageSelectDialog";
import { buildZip } from "./zipWriter";
import { classifyFile, convertToPdf, IMAGE_ACCEPT, IMPORT_ACCEPT } from "./officeConvert";
import { prepareImage } from "./imageImport";
import { formatPageRange, normalizePageText } from "./pageRange";
import { functionExpressionFromText, parseMathExpression } from "./mathExpression";
import { analyzeCircuitStrokes, type CircuitAnalysis } from "./circuitRecognition";
import { junctionPoints, recognizeSymbols, type SymbolInput } from "./circuitSymbols";
import type { PenKind } from "./penTypes";
import { extendCollinearLine, lineAngleDegrees, snapLineAngle, snapLineEnds, snapRadians, snapToAngle, straightLineSpan, type LineSeg } from "./lineGeometry";
import { adjustPressure, beautifyInk, createInkFilter, filterInk, fountainTaper, inkOutline, inkWidth, pencilLook, recognizePolyline, smoothStroke, trimHoldTail, type PolylineOptions } from "./inkEngine";
import { straightenWire, tidyCircuit, type TidyItem } from "./circuitTidy";
import { formulaPts, looksLikeLetter, recognizeFormula, recognizeRoot, recognizeShape, rootPts, simplifyPoints, stripEndHooks, type Shape } from "./shapeRecognition";
import { canMerge, cropOf, mergeBlocks, MIN_PART, partOf, splitBlocks, suggestSplit, type Crop } from "./pageSplit";
import { haloShadow, inkHalo, type InkMode } from "./inkContrast";
import GeoObject from "./GeoObject";
import TableObject, { paintTable } from "./TableObject";
import { guessTable, type TableData } from "./tableInk";
import ScanDialog, { ScanIcon, type ScanResult } from "./ScanDialog";
import { drawGeo, geoBounds, guessGeo, newSolid, type GeoData, type Sketch } from "./geometry";
import { pickPart, polyTouchesRect } from "./imageEdit";
import { layoutFormula, pretty, readFormula, sampleOf, splitEquation, type InkSymbol, type Sample } from "./mathInk";
import { scribbleCovers, scribbleCoversRect, scribbleInfo, shouldAttemptScribbleErase } from "./scribble";
import { exportScale, isFormat, pageHeightUnits, SIZES, takePendingFormat, type PageFormat } from "./pageFormat";
import { useLookState } from "./look";
import LookPicker from "./LookPicker";
import Layer from "./Layer";

type PdfJsModule = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfJsModule> | undefined;
const loadPdfJs = (): Promise<PdfJsModule> => {
  pdfjsPromise ??= import("pdfjs-dist").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    return pdfjs;
  });
  return pdfjsPromise;
};

/* ───────── Typen & Konstanten ───────── */
/** Textmarker-Deckkraft: Ebene auf hellem Papier (multiply) bzw. dunklem Papier (screen). Ein Wert für Bildschirm und PDF-Export. */
const HL_OPACITY_LIGHT = 0.38, HL_OPACITY_DARK = 0.4;
/** Karo-Raster: „grid“ = 5 mm (19 px). „gridL“ = so groß wie das Karo eines Goodnotes-Blatts (am iPad gemessen: 27,9 → 28 px, auf ganzen Pixeln scharf).
 *  Eigene Papierart, damit in vorhandenen Notizen nichts gegen die Handschrift verrutscht. */
const GRID_PX = 19, GRID_L_PX = 28, GRID_INK = (dark: boolean) => (dark ? "#334155" : "#D0D1D2");
/** Größter Maßstab (≤ want) für eine w×h-Zeichenfläche: iPadOS erlaubt höchstens 16,7 Mio. Pixel und 8192 px Kantenlänge. */
const maxCanvasScale = (w: number, h: number, want: number) => Math.max(0.1, Math.min(want, 8192 / Math.max(1, w, h), Math.sqrt(16_000_000 / Math.max(1, w * h))));
const PAGE_W0 = 794, FLAECHE_W0 = 2400, FLAECHE_STEP = 1200, MIN_GAP = 16, SPACE_STEP = 200, TAIL_GROW = 1200, MIN_Z = 0.25, MAX_Z = 8; // 25–800 %: feine Details beim Zeichnen (PDF-Raster bleibt bei 3× gedeckelt, Tinte bleibt scharf)
type Tool = "pen" | "highlighter" | "eraser" | "lasso" | "shape" | "line" | "text" | "tape" | "laser" | "sticky" | "space" | "comment";
type TapeMode = "rechteck" | "gerade" | "drehung" | "freihand";
// Shape, recognizeShape, stripEndHooks: siehe shapeRecognition.ts
type Tpl = "blank" | "lined" | "grid" | "gridL" | "dots" | "mm"; // mm: Millimeterpapier (Vorlage „Neue Notiz“)
type LineStyle = "solid" | "dashed" | "fineDashed" | "dotted" | "arrow" | "dashedArrow" | "dottedArrow" | "dashdot" | "dash2dot" | "dashdotArrow" | "wavy"; // dashdot/dash2dot/wavy: DIN ISO 128 (Mittellinie, Umrisslinie angrenzender Teile, Freihand-/Bruchlinie)
type ThemePreference = "system" | "light" | "dark";
type Pt = { x: number; y: number; p: number };
// y ist RELATIV zum Block → Notizen wandern mit, wenn davor Platz eingefügt wird
type Stroke = { id: string; blockId: string; tool: "pen" | "highlighter"; color: string; size: number; pts: Pt[]; raw?: boolean; penKind?: PenKind; lineStyle?: LineStyle; auto?: boolean; fill?: boolean; tape?: TapeMode; st?: number; art?: true; anchor?: true }; // anchor: verankert – Lasso kann es kopieren, aber nicht verschieben/löschen // art: im Zeichnen-Modus entstanden → echte Farbe ohne Sichtbarkeits-Umriss · raw: Formen (Ecken) nicht glätten · auto: von der Automatik/„Halten“ begradigt, Winkel NICHT von Hand eingestellt → die Schaltbildhilfe darf ihn ausrichten
type PenProfile = { id: string; name: string; kind: PenKind; color: string; size: number; strength?: number }; // strength 0–100 (50 = Standard): Druckstärke, Härte bzw. Deckkraft
type Block = { id: string; kind: "pdf" | "blank"; height: number; gap: number; docId?: string; pageNum?: number; crop?: Crop }; // crop: nur ein Ausschnitt der PDF-Seite (geteilte Seite)
// Textfeld: y ist (wie bei Strichen) RELATIV zur Oberkante des Blocks → wandert beim Platz-Einfügen mit
interface TextField { id: string; blockId: string; art?: true; text: string; x: number; y: number; width: number; height: number; fontSize: number; color: string; role?: "function"; functionExpression?: string; functionCurves?: CurveFlags[]; functionParams?: Record<string, number>; plotHidden?: boolean; plotDx?: number; plotDy?: number; plotW?: number; plotH?: number } // plot*: Funktionsfenster – Versatz und Größe in Seiteneinheiten
/** Eingefügtes Bild: frei verschieb-/skalierbar; x/y relativ zum Block wie Striche. Die Bilddaten liegen einmal in IndexedDB („img:“+assetId). */
type ImageItem = { id: string; blockId: string; assetId: string; x: number; y: number; w: number; h: number; tint?: string; crop?: ImgCrop; anchor?: true; free?: true };
/** Zuschnitt eines Bildes als Anteil des Originals (0–1) – zerstörungsfrei, „Zurücksetzen“ holt das ganze Bild zurück */
type ImgCrop = { x: number; y: number; w: number; h: number }; // tint: Bild einfärben (z. B. kopierter PDF-Ausschnitt)
/** Notizzettel: verschiebbar, einklappbar, eigene Farbe; x/y relativ zum Block wie Striche */
type Sticky = { id: string; blockId: string; x: number; y: number; w: number; text: string; color: string; folded?: boolean; geo?: GeoData; cmt?: CommentData; tbl?: TableData }; // tbl: Tabelle (1.0.38), x/y = linke obere Ecke
/** Kommentar (1.0.37): als Zettel mit Feld „cmt“ gespeichert → wandert mit Seiten, Platz-Einfügen, Rückgängig und Speichern mit. x/y = Markierung. Nur lokal, ohne Konto (keine Namen). */
type CommentData = { at: number; done?: true; replies?: { id: string; text: string; at: number }[] }; // geo: Geometrie-Objekt (Körper/Figur), x/y = Mittelpunkt
/** Audioaufnahme zur Notiz; die Tondaten liegen in IndexedDB („audio:“+id) */
type AudioClip = { id: string; name: string; at: number; dur: number; mime: string; blockId?: string }; // blockId: Seite, auf der man beim Aufnehmen war (Anzeige in der Seitenliste)
type Snap = { strokes: Stroke[]; blocks: Block[]; texts: TextField[]; images: ImageItem[]; stickies?: Sticky[] };
type XF = { px: number; py: number; s: number; rot: number }; // Live-Transformation: Pivot, Skalierung, Winkel
const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const COLORS = ["#1f2937", "#2563eb", "#dc2626", "#16a34a", "#f59e0b", "#9333ea", "#0891b2", "#ffffff"];
const DEFAULT_PENS: PenProfile[] = [
  { id: "ballpoint", name: "Kugelschreiber", kind: "ballpoint", color: "#1f2937", size: 2.5 },
  { id: "fountain", name: "Füller", kind: "fountain", color: "#1e3a8a", size: 3.2 },
  { id: "pencil", name: "Bleistift", kind: "pencil", color: "#475569", size: 2.2 },
  { id: "marker", name: "Textmarker", kind: "marker", color: "#facc15", size: 3.5 },
];
const LINE_STYLES: { id: LineStyle; label: string; title: string }[] = [
  { id: "solid", label: "────", title: "Durchgezogene Linie" },
  { id: "dashed", label: "– – –", title: "Gestrichelte Linie" },
  { id: "dotted", label: "····", title: "Gepunktete Linie" },
  { id: "arrow", label: "────›", title: "Pfeil" },
  { id: "dashedArrow", label: "– – ›", title: "Gestrichelter Pfeil" },
  { id: "dottedArrow", label: "···›", title: "Gepunkteter Pfeil" },
  { id: "dashdot", label: "—·—", title: "Strichpunktlinie (Mittellinie)" },
  { id: "dash2dot", label: "—··—", title: "Strich-Zweipunktlinie" },
  { id: "dashdotArrow", label: "—·›", title: "Strichpunkt-Pfeil" },
  { id: "wavy", label: "∿∿", title: "Freihandlinie (Bruchkante)" },
];
/** Linienarten nach DIN ISO 128 für TM- und Bauteilzeichnungen: Art + Breite (schmal ≈ 0,35 mm, breit ≈ 0,7 mm) */
const DIN_LINES: { id: string; style: LineStyle; size: number; name: string; use: string }[] = [
  { id: "breit", style: "solid", size: 2.6, name: "Volllinie, breit", use: "sichtbare Kanten und Umrisse" },
  { id: "schmal", style: "solid", size: 1.3, name: "Volllinie, schmal", use: "Maß-, Hilfs- und Schraffurlinien" },
  { id: "strich", style: "dashed", size: 1.3, name: "Strichlinie, schmal", use: "verdeckte Kanten" },
  { id: "strichpunkt", style: "dashdot", size: 1.3, name: "Strichpunktlinie, schmal", use: "Mittel- und Symmetrielinien" },
  { id: "zweipunkt", style: "dash2dot", size: 1.3, name: "Strich-Zweipunktlinie, schmal", use: "angrenzende Teile, Grenzstellungen" },
  { id: "freihand", style: "wavy", size: 1.3, name: "Freihandlinie, schmal", use: "Bruchkanten, Teilansichten" },
];
/** Freihandlinie: sanfte Welle zwischen Start und Ende (nur Anzeige – gespeichert bleiben die zwei Endpunkte, der Winkel lässt sich weiter ändern) */
const wavePts = (a: Pt, b: Pt, size: number): Pt[] => {
  const len = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / (len || 1), uy = (b.y - a.y) / (len || 1);
  const amp = Math.max(2.2, size * 1.4), wl = Math.max(18, size * 12), steps = Math.max(8, Math.ceil(len / 3)), out: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * len, w = Math.sin((t / wl) * Math.PI * 2) * amp * Math.min(1, t / (wl / 2), (len - t) / (wl / 2));
    out.push({ x: a.x + ux * t - uy * w, y: a.y + uy * t + ux * w, p: a.p });
  }
  return out;
};
const readPenProfiles = (): PenProfile[] => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem("notizraum-pen-profiles") ?? "null");
    if (Array.isArray(saved) && saved.length && saved.every((p) => p && typeof p.id === "string" && typeof p.name === "string" && ["ballpoint", "fountain", "pencil", "marker"].includes(p.kind) && typeof p.color === "string" && Number.isFinite(p.size))) {
      // Reparatur: Der Textmarker-Platz war bei manchen Installationen als „fountain“ gespeichert → Füller-Symbol und deckende
      // Füller-Striche statt Textmarker. Der Standard-Marker (id „marker“) bzw. ein Stift namens „(Text)marker“ ist immer ein Marker.
      const fixed = (saved as PenProfile[]).map((p) => (p.id === "marker" || /^(text)?marker$/i.test(p.name.trim())) && p.kind !== "marker" ? { ...p, kind: "marker" as const } : p);
      if (fixed.some((p, i) => p !== (saved as PenProfile[])[i])) { try { localStorage.setItem("notizraum-pen-profiles", JSON.stringify(fixed)); } catch { /* gilt dann nur für diese Sitzung */ } }
      return fixed;
    }
  } catch { /* private mode or invalid old settings → defaults */ }
  return DEFAULT_PENS;
};
const hasArrow = (style: LineStyle | undefined) => !!style?.toLowerCase().includes("arrow");
const dashFor = (style: LineStyle | undefined) => style === "dashdot" || style === "dashdotArrow" ? [16, 5, 0.1, 5] : style === "dash2dot" ? [16, 4, 0.1, 4, 0.1, 4] : style === "fineDashed" ? [4, 3.5] : style?.toLowerCase().includes("dotted") ? [1.5, 5] : style?.toLowerCase().includes("dashed") ? [10, 7] : [];
/** Stricharten für die Handschrift (Stift-Kontextleiste) */
const PEN_STROKE_STYLES: { id: LineStyle; title: string }[] = [
  { id: "solid", title: "Durchgezogen" },
  { id: "dashed", title: "Gestrichelt" },
  { id: "fineDashed", title: "Fein gestrichelt" },
  { id: "dotted", title: "Gepunktet" },
  { id: "dashdot", title: "Strichpunkt (DIN)" },
  { id: "dash2dot", title: "Strich-Zweipunkt (DIN)" },
];

/* ───────── Mini-IndexedDB (Key-Value) ───────── */
let _db: Promise<IDBDatabase> | null = null;
const db = () =>
  (_db ??= new Promise((res, rej) => {
    const r = indexedDB.open("notes", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => {
      const d = r.result;
      d.onversionchange = () => { d.close(); _db = null; };
      d.onclose = () => { _db = null; };
      res(d);
    };
    r.onerror = () => { _db = null; rej(r.error); };       // nächster Zugriff versucht es erneut
    r.onblocked = () => { _db = null; rej(new Error("IndexedDB blockiert")); };
  }));
/** Wartet auf das Ende einer Transaktion – auch Abbrüche (z. B. QuotaExceededError bei vollem Speicher) werden zum Fehler. */
const txDone = (t: IDBTransaction) => new Promise<void>((res, rej) => {
  t.oncomplete = () => res();
  t.onerror = () => rej(t.error ?? new Error("IndexedDB-Fehler"));
  t.onabort = () => rej(t.error ?? new Error("IndexedDB-Transaktion abgebrochen"));
});
const isQuotaError = (err: unknown) => err instanceof DOMException && (err.name === "QuotaExceededError" || err.code === 22);
export const kvGet = async <T,>(k: string) => {
  const d = await db();
  return new Promise<T | undefined>((res, rej) => {
    const q = d.transaction("kv").objectStore("kv").get(k);
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
};
export const kvSet = async (k: string, v: unknown) => {
  const d = await db();
  const t = d.transaction("kv", "readwrite"), done = txDone(t);
  t.objectStore("kv").put(v, k);
  return done;
};

export const kvDel = async (k: string) => {
  const d = await db();
  const t = d.transaction("kv", "readwrite"), done = txDone(t);
  t.objectStore("kv").delete(k);
  return done;
};
export const kvAll = async () => {
  const d = await db();
  return new Promise<[string, unknown][]>((res, rej) => {
    const out: [string, unknown][] = [];
    const q = d.transaction("kv").objectStore("kv").openCursor();
    q.onsuccess = () => { const c = q.result; if (c) { out.push([String(c.key), c.value]); c.continue(); } else res(out); };
    q.onerror = () => rej(q.error);
  });
};
export const kvReplaceAll = async (entries: [string, unknown][]) => {
  const d = await db();
  const t = d.transaction("kv", "readwrite"), done = txDone(t), s = t.objectStore("kv");
  try { s.clear(); entries.forEach(([k, v]) => s.put(v, k)); }
  catch (err) { try { t.abort(); } catch { /* Transaktion war schon beendet */ } throw err; } // alte Daten bleiben unangetastet
  return done;
};

/** Die gerade geöffnete Notiz: sofort speichern (z. B. vor einem Backup), ohne die 0,6 s Pause abzuwarten. */
let flushActive: (() => Promise<boolean>) | null = null;
let quotaWarned = false;
export const flushNote = async () => flushActive ? flushActive() : true;

/* ───────── Geometrie ───────── */
// Formen sind normale Striche → Radieren, Lasso, Undo und Export funktionieren automatisch
const shapePts = (kind: Shape, a: { x: number; y: number }, b: { x: number; y: number }, size = 2.5): Pt[] => {
  const P = (x: number, y: number): Pt => ({ x, y, p: 0.5 });
  if (kind === "line") return [P(a.x, a.y), P(b.x, b.y)];
  if (kind === "square" || kind === "circle") { // gleich lange Seiten: Größe = längere Zugrichtung
    const side = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    b = { x: a.x + Math.sign(b.x - a.x || 1) * side, y: a.y + Math.sign(b.y - a.y || 1) * side };
    kind = kind === "square" ? "rect" : "ellipse";
  }
  if (kind === "diamond") { const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2; return [P(cx, a.y), P(b.x, cy), P(cx, b.y), P(a.x, cy), P(cx, a.y)]; }
  if (kind === "pentagon" || kind === "star") {
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, rx = Math.abs(b.x - a.x) / 2, ry = Math.abs(b.y - a.y) / 2, n = kind === "star" ? 10 : 5;
    return Array.from({ length: n + 1 }, (_, i) => { const t = -Math.PI / 2 + (i / n) * 2 * Math.PI, k = kind === "star" && i % 2 ? 0.45 : 1; return P(cx + rx * k * Math.cos(t), cy + ry * k * Math.sin(t)); });
  }
  if (kind === "axes") { // Koordinatenachsen mit Pfeilspitzen, als ein zusammenhängender Strich
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y), h = Math.min(10, (x1 - x0) / 6, (y1 - y0) / 6);
    return [P(x0 - h * 0.6, y0 + h), P(x0, y0), P(x0 + h * 0.6, y0 + h), P(x0, y0), P(x0, y1), P(x1, y1), P(x1 - h, y1 - h * 0.6), P(x1, y1), P(x1 - h, y1 + h * 0.6)];
  }
  if (kind === "rect") return [P(a.x, a.y), P(b.x, a.y), P(b.x, b.y), P(a.x, b.y), P(a.x, a.y)];
  if (kind === "triangle") return [P((a.x + b.x) / 2, a.y), P(b.x, b.y), P(a.x, b.y), P((a.x + b.x) / 2, a.y)];
  if (kind === "ellipse") {
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, rx = Math.abs(b.x - a.x) / 2, ry = Math.abs(b.y - a.y) / 2;
    return Array.from({ length: 65 }, (_, i) => P(cx + rx * Math.cos((i / 64) * 2 * Math.PI), cy + ry * Math.sin((i / 64) * 2 * Math.PI)));
  }
  // Pfeilspitze: feste Größe passend zur Strichbreite – wächst nicht mit der Pfeillänge; nur sehr kurze Pfeile bekommen eine kleinere Spitze
  const ang = Math.atan2(b.y - a.y, b.x - a.x), L = Math.min(Math.min(22, Math.max(10, 7 + size * 2.2)), Math.hypot(b.x - a.x, b.y - a.y) / 3);
  return [P(a.x, a.y), P(b.x, b.y), P(b.x - L * Math.cos(ang - 0.5), b.y - L * Math.sin(ang - 0.5)), P(b.x, b.y), P(b.x - L * Math.cos(ang + 0.5), b.y - L * Math.sin(ang + 0.5))];
};


/** Offener, eckiger Linienzug (Leitung mit Knicken): gerade Segmente, Eckpunkte und Winkel bleiben wie gezeichnet. */
const perfectPolyline = (s: Stroke, options?: PolylineOptions): Stroke | null => {
  if (hasArrow(s.lineStyle)) return null;
  // Standard auch für Halten und „Schaltbild glätten“: höchstens 5 Teilstücke, mindestens 24 Einheiten lang –
  // kleine Zickzack-Schrift (mm, ww, nn) wird so nicht zur Leitung. Der Aufrufer kann das verschärfen.
  const corners = recognizePolyline(s.pts, { maxSegments: 5, minSegment: 24, ...options });
  return corners ? { ...s, pts: corners.map((c) => ({ x: c.x, y: c.y, p: 0.5 })), raw: true } : null;
};
const perfectStroke = (s0: Stroke): Stroke | null => {
  const s = { ...s0, pts: stripEndHooks(s0.pts) };
  const kind = recognizeShape(s.pts);
  if (!kind) return perfectPolyline(s);
  if (kind === "line") { const bent = perfectPolyline(s); if (bent) return bent; } // langer Strich mit deutlichem Knick ist eine Leitung, keine Gerade
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of s.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  if (kind === "ellipse") { const d = Math.max(x1 - x0, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; x0 = cx - d / 2; x1 = cx + d / 2; y0 = cy - d / 2; y1 = cy + d / 2; }
  const geometry = kind === "line" && hasArrow(s.lineStyle) ? "arrow" : kind;
  const a = kind === "line" ? s.pts[0] : { x: x0, y: y0 };
  const b = kind === "line" ? s.pts[s.pts.length - 1] : { x: x1, y: y1 };
  return { ...s, pts: shapePts(geometry, a, b, s.size), raw: true };
};
const straightenCircuitWire = (s: Stroke): Stroke | null => {
  const wire = straightenWire(s.pts); // streng: nur wirklich gerade gemeint (siehe circuitTidy.ts)
  if (!wire) return null;
  return { ...s, pts: shapePts(hasArrow(s.lineStyle) ? "arrow" : "line", wire[0], wire[1], s.size), raw: true };
};
/** Endpunkte eines geraden Strichs (geglättete Linie, Pfeil oder fast gerader Freihandstrich), sonst null. */
const lineEnds = (s: Stroke): { a: Pt; b: Pt } | null => {
  const P = s.pts;
  if (P.length === 2) return { a: P[0], b: P[1] };
  if (s.raw && hasArrow(s.lineStyle) && P.length === 5 && P[1].x === P[3].x && P[1].y === P[3].y) return { a: P[0], b: P[1] };
  if (!s.raw && P.length > 2 && straightLineSpan(P, 14)) return { a: P[0], b: P[P.length - 1] };
  return null;
};
/** Von Hand eingestellte Linie/Pfeil (Endpunktgriff, Formwerkzeug): wird von „Schaltbild glätten“ nicht mehr waagerecht/senkrecht gezwungen.
 *  Automatisch oder per Halten begradigte Linien (auto) zählen nicht dazu – sonst bliebe jede leicht schiefe Leitung schief. */
const isCleanLine = (s: Stroke) => !!s.raw && !s.auto && (s.pts.length === 2 || (hasArrow(s.lineStyle) && s.pts.length === 5));
/** Kleines Winkel-Etikett auf der Zeichenfläche (skaliert gegen den Zoom). */
const angleTag = (ctx: CanvasRenderingContext2D, x: number, y: number, text: string, z: number) => {
  ctx.save(); ctx.setLineDash([]);
  ctx.font = `600 ${12 / z}px Inter, system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const w = ctx.measureText(text).width + 12 / z, h = 20 / z;
  ctx.fillStyle = "#191620"; ctx.beginPath(); ctx.roundRect?.(x - w / 2, y - h / 2, w, h, 4 / z); if (!ctx.roundRect) ctx.rect(x - w / 2, y - h / 2, w, h); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.fillText(text, x, y + 0.5 / z);
  ctx.restore();
};
const IDENT: XF = { px: 0, py: 0, s: 1, rot: 0 };
// Bleistift-Körnung: kleine Rauschkachel in der Tintenfarbe, je Farbe einmal erzeugt
const grainCache = new Map<string, CanvasPattern | null>();
const pencilGrain = (ctx: CanvasRenderingContext2D, ink: string): CanvasPattern | string => {
  let pattern = grainCache.get(ink);
  if (pattern === undefined) {
    pattern = null;
    try {
      const size = 48, tile = document.createElement("canvas"); tile.width = tile.height = size;
      const tctx = tile.getContext("2d")!;
      tctx.fillStyle = ink; tctx.fillRect(0, 0, size, size);
      const img = tctx.getImageData(0, 0, size, size);
      let seed = 1234567;
      for (let i = 3; i < img.data.length; i += 4) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; img.data[i] = 120 + ((seed >> 16) % 136); } // feste Folge → ruhiges, nicht flimmerndes Korn
      tctx.putImageData(img, 0, 0);
      pattern = ctx.createPattern(tile, "repeat");
      pattern?.setTransform?.(new DOMMatrix().scale(0.5)); // feines Korn, wächst beim Zoomen mit
    } catch { pattern = null; }
    if (grainCache.size > 64) grainCache.clear();
    grainCache.set(ink, pattern);
  }
  return pattern ?? ink;
};
const PRESSURE_LERP = 0.2; // Tiefpass: Anteil des neuen Druckwerts pro Punkt
const MIN_DIST = 0.8;      // Punkte näher als 0,8 Bildschirm-px werden verworfen (Zittern, weniger Punkte)
const PALM_MAX = 25;       // Touch-Kontaktfläche (CSS-px), ab der ein Finger als Handballen gilt
const PALM_AREA = 380;     // … oder Kontaktfläche Breite×Höhe (manche Treiber melden flache, breite Ballen)
const PALM_REVERT_MS = 180;// nur eine direkt folgende Stiftberührung nimmt versehentliches Ballen-Scrollen zurück
const PEN_GUARD_MS = 350;  // so lange nach dem Abheben des Stifts gelten neue Fingerkontakte als Handballen (Pause zwischen Buchstaben)
const IOS_PALM_REVERT_MS = 400; // iPad: Ballen landet meist kurz VOR dem Stift – so frisches Ballen-Scrollen wird zurückgenommen
const INK_OVERSCAN_X = 96, INK_OVERSCAN_Y = 360; // Zeichenebene ragt über den sichtbaren Ausschnitt hinaus (CSS-px), siehe draw()
const TOUCH_SLOP = 3;      // Fingerbewegung startet fast sofort das Verschieben
const PINCH_LOCK = 0.04;   // Zwei-Finger-Geste: erst ab 4 % Abstandsänderung zoomen, darunter nur verschieben
const A4_H = 1123;
const MM_PX = 3.8, MM_FINE = "#f8e5dd", MM_MID = "#f0c6b5", MM_MAJOR = "#e6a68e"; // Millimeterpapier         // A4-Höhe bei Seitenbreite 794 px (identisch mit den Seiten des PDF-Exports)
// k > 1: großzügiger, z. B. für den zweiten Finger einer Zoomgeste (Daumen melden oft größere Kontaktflächen)
// iPad/iPhone (Safari/WebKit) melden die Kontaktfläche eines normalen Fingers deutlich größer (oft 40–50 px statt ~10–20 px
// unter Windows). Mit den Windows-Schwellen galt dort JEDER Finger als Handballen – Verschieben und Zoomen gingen gar nicht.
const IS_IOS = typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const PALM_SCALE = IS_IOS ? 3 : 1;
const isPalm = (e: PointerEvent, k = 1): boolean => e.pointerType === "touch" && (Math.max(e.width, e.height) > PALM_MAX * k * PALM_SCALE || e.width * e.height > PALM_AREA * (k * PALM_SCALE) ** 2); // Stift/Maus: immer false
type TouchPt = { x: number; y: number; sx: number; sy: number };
type TouchGesture = {
  mode: "idle" | "pending" | "pan" | "pinch" | "blocked";
  t0: number; scrollLeft: number; scrollTop: number; zoom: number; // Zustand beim Beginn – zum Zurücknehmen, falls es der Handballen war
  pinch?: { d0: number; z0: number; docX: number; docY: number; locked: boolean };
};
// Globale Zwischenablage auf Modul-Ebene (überlebt Notizwechsel); ABSOLUTE Koordinaten, blockId ""
type ClipImage = { assetId: string; x: number; y: number; w: number; h: number; tint?: string; crop?: ImgCrop }; // absolute Koordinaten
const sharedClip: { noteId: string; strokes: Stroke[]; texts: TextField[]; images: ClipImage[] } = { noteId: "", strokes: [], texts: [], images: [] };
let clipWrite: Promise<void> = Promise.resolve();
const clipSize = () => sharedClip.strokes.length + sharedClip.texts.length + sharedClip.images.length;
const persistClip = () => { // Arrays werden nie verändert, nur ersetzt → der Schnappschuss bleibt konsistent
  const snapshot = { noteId: sharedClip.noteId, strokes: sharedClip.strokes, texts: sharedClip.texts, images: sharedClip.images };
  clipWrite = clipWrite.then(() => kvSet("clip", snapshot)).catch(() => {});
};
const textH = (t: TextField) => Math.max(t.height, t.fontSize * 1.5); // tatsächliche Höhe der textarea
const cloneText = (t: TextField): TextField => ({ ...t, id: uid() });
const FULL_CROP: ImgCrop = { x: 0, y: 0, w: 1, h: 1 };
/** Bild in Export/Druck zeichnen – mit Zuschnitt nur den gewählten Ausschnitt */
const drawImg = (ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, im: { x: number; w: number; h: number; crop?: ImgCrop }, y: number) => {
  const c = im.crop;
  if (!c) ctx.drawImage(src, im.x, y, im.w, im.h);
  else ctx.drawImage(src, c.x * sw, c.y * sh, c.w * sw, c.h * sh, im.x, y, im.w, im.h);
};
const cloneStroke = (s: Stroke): Stroke => ({ ...s, id: uid(), pts: s.pts.map((p) => ({ ...p })) });
const bbCache = new WeakMap<Stroke, { x0: number; x1: number; y0: number; y1: number }>();
/** Fertig berechneter Umriss eines Strichs (Kugelschreiber/Füller), ohne Seitenversatz. Schlüssel = Punktliste; `key` deckt alles ab, was die Form ändert. */
const outlineCache = new WeakMap<Pt[], { key: string; outline: Path2D; mid: Path2D; minW: number; w0: number; w1: number }>();
const bbox = (s: Stroke) => {
  let c = bbCache.get(s);
  if (!c) {
    c = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 };
    for (const p of s.pts) { c.x0 = Math.min(c.x0, p.x); c.x1 = Math.max(c.x1, p.x); c.y0 = Math.min(c.y0, p.y); c.y1 = Math.max(c.y1, p.y); }
    bbCache.set(s, c);
  }
  return c;
};
/* ───────── Radierer-Geometrie: exakt die Kurve, die paint() zeichnet ───────── */
// Scratch-Register: curveAt() schreibt hierhin, es entsteht kein Objekt pro Abtastpunkt
let cvX = 0, cvY = 0, cvP = 0;
const halfW = (s: Stroke, p: number): number => (s.tape ? s.size / 2 : s.tool === "highlighter" ? s.size * 2.5 : (s.size * (0.4 + p * 1.2)) / 2);

/** Punkt auf Segment i (1..n-1) der SICHTBAREN Kurve bei Parameter t (0..1). Spiegelt die Geometrie aus paint():
 *  Stift/Marker: Start = Mitte(P[i-1],P[i]) (bei i=1: P[0]), Kontrollpunkt P[i], Ende = Mitte(P[i],P[i+1]); letztes Segment gerade bis P[n-1].
 *  Formen (raw) und Striche unter 3 Punkten: gerade Segmente P[i-1] → P[i]. Breite gehört zu P[i].p. */
const curveAt = (P: Pt[], n: number, raw: boolean, i: number, t: number): void => {
  if (raw || n < 3) {
    const a = P[i - 1], b = P[i];
    cvX = a.x + (b.x - a.x) * t; cvY = a.y + (b.y - a.y) * t; cvP = b.p;
    return;
  }
  const c = P[i], last = i === n - 1;
  const sx = i === 1 ? P[0].x : (P[i - 1].x + c.x) / 2, sy = i === 1 ? P[0].y : (P[i - 1].y + c.y) / 2;
  const ex = last ? c.x : (c.x + P[i + 1].x) / 2, ey = last ? c.y : (c.y + P[i + 1].y) / 2;
  if (last) { cvX = sx + (ex - sx) * t; cvY = sy + (ey - sy) * t; }
  else { const u = 1 - t; cvX = u * u * sx + 2 * u * t * c.x + t * t * ex; cvY = u * u * sy + 2 * u * t * c.y + t * t * ey; }
  cvP = c.p;
};

/** Anzahl Abtastschritte eines Segments (Weg über Anfang, Mitte, Ende der Kurve ≈ Länge) */
const segSteps = (P: Pt[], n: number, raw: boolean, i: number, step: number): number => {
  curveAt(P, n, raw, i, 0); const x0 = cvX, y0 = cvY;
  curveAt(P, n, raw, i, 0.5); const xm = cvX, ym = cvY;
  curveAt(P, n, raw, i, 1);
  const len = Math.sqrt((xm - x0) * (xm - x0) + (ym - y0) * (ym - y0)) + Math.sqrt((cvX - xm) * (cvX - xm) + (cvY - ym) * (cvY - ym));
  return Math.max(1, Math.ceil(len / step));
};

/** Schneidet der Radierkreis (cx,cy in Dokumentkoordinaten, Radius r) die sichtbare Kurve inkl. halber Strichbreite? Ohne Allokation. */
const strokeHit = (s: Stroke, top: number, cx: number, cy: number, r: number, step: number): boolean => {
  const P = s.pts, n = P.length, raw = !!s.raw, ly = cy - top, m = r + (s.tape ? s.size : s.tool === "highlighter" ? s.size * 2.5 : s.size * 0.8);
  if (n === 1) { const dx = P[0].x - cx, dy = P[0].y - ly, rr = r + halfW(s, P[0].p); return dx * dx + dy * dy < rr * rr; }
  for (let i = 1; i < n; i++) {
    const a = P[i - 1], b = P[i], c = i + 1 < n ? P[i + 1] : b; // die Kurve liegt in der Hülle dieser drei Punkte
    if (cx < Math.min(a.x, b.x, c.x) - m || cx > Math.max(a.x, b.x, c.x) + m || ly < Math.min(a.y, b.y, c.y) - m || ly > Math.max(a.y, b.y, c.y) + m) continue;
    const k = segSteps(P, n, raw, i, step);
    for (let j = i === 1 ? 0 : 1; j <= k; j++) {
      curveAt(P, n, raw, i, j / k);
      const dx = cvX - cx, dy = cvY - ly, rr = r + halfW(s, cvP);
      if (dx * dx + dy * dy < rr * rr) return true;
    }
  }
  return false;
};

/** Zerlegt einen getroffenen Strich: Kurve dicht abtasten, Treffer-Abtastpunkte entfallen, die Reste werden als neue Strokes
 *  (eigene id, gleiche Eigenschaften) in `out` abgelegt. Jedes Bruchstück beginnt und endet auf einem echten Kurvenpunkt. */
const cutStroke = (s: Stroke, top: number, cx: number, cy: number, r: number, step: number, out: Stroke[]): void => {
  const P = s.pts, n = P.length, raw = !!s.raw, ly = cy - top;
  if (n === 1) return; // getroffener Einzelpunkt entfällt
  let run: Pt[] = [];
  for (let i = 1; i < n; i++) {
    const k = segSteps(P, n, raw, i, step);
    for (let j = i === 1 ? 0 : 1; j <= k; j++) {
      curveAt(P, n, raw, i, j / k);
      const dx = cvX - cx, dy = cvY - ly, rr = r + halfW(s, cvP);
      if (dx * dx + dy * dy < rr * rr) { if (run.length > 1) out.push({ ...s, fill: undefined, id: uid(), pts: run }); run = []; }
      else run.push({ x: cvX, y: cvY, p: cvP });
    }
  }
  if (run.length > 1) out.push({ ...s, fill: undefined, id: uid(), pts: run });
};

/* ───────── PDF-Rasterbilder (Web Worker) ───────── */
const RASTER_SCALE = 2; // Rasterbreite = PAGE_W0 × 2 px; darüber zeichnet PdfPage zusätzlich scharf per Canvas
/** Geometrie-Objekt auf eine Leinwand zeichnen (PDF-/Bild-Export) – dieselbe Zeichenliste wie auf dem Bildschirm */
const paintGeo = (ctx: CanvasRenderingContext2D, g: GeoData, ox: number, oy: number) => {
  ctx.save(); ctx.translate(ox, oy); ctx.lineCap = ctx.lineJoin = "round";
  for (const q of drawGeo(g)) {
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    if (q.t === "poly" || q.t === "line") {
      ctx.beginPath(); q.p.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      if (q.t === "poly") { ctx.closePath(); if (q.fill) { ctx.globalAlpha = q.op ?? 1; ctx.fillStyle = q.fill; ctx.fill(); } }
      else { if (q.close) ctx.closePath(); if (q.dash) ctx.setLineDash(q.dash); ctx.strokeStyle = q.color; ctx.lineWidth = q.w; ctx.stroke(); }
    } else if (q.t === "circle") {
      ctx.beginPath(); ctx.arc(q.c.x, q.c.y, q.r, 0, 7); if (q.fill) { ctx.globalAlpha = q.r > 5 ? 0.45 : 1; ctx.fillStyle = q.fill; ctx.fill(); ctx.globalAlpha = 1; }
      if (q.dash) ctx.setLineDash(q.dash); ctx.strokeStyle = q.color; ctx.lineWidth = q.w; ctx.stroke();
    } else { ctx.font = `700 ${q.size}px Inter, system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.strokeText(q.s, q.at.x, q.at.y); ctx.fillStyle = q.color; ctx.fillText(q.s, q.at.x, q.at.y); }
  }
  ctx.restore();
};
export const rasterKey = (docId: string, pageNum: number) => `pgimg:${docId}:${pageNum}`;

/** Rendert alle Seiten im Worker zu JPEGs und übergibt sie nacheinander an onPage. true = vollständig fertig.
 *  Fehler oder fehlende Unterstützung → false; die Seiten fallen dann einfach auf den Canvas-Pfad zurück. */
const rasterizeInWorker = (buf: ArrayBuffer, onPage: (pageNum: number, numPages: number, blob: Blob) => Promise<void>, pages?: number[], password?: string): Promise<boolean> =>
  new Promise<boolean>((resolve) => {
    let w: Worker;
    try { w = new Worker(new URL("./pdfRaster.worker.ts", import.meta.url), { type: "module" }); }
    catch { resolve(false); return; }
    let chain: Promise<void> = Promise.resolve(); // Ablage in Reihenfolge
    let ok = true, wd: ReturnType<typeof setTimeout>;
    const finish = () => { clearTimeout(wd); chain.then(() => { w.terminate(); resolve(ok); }); };
    const kick = () => { clearTimeout(wd); wd = setTimeout(() => { ok = false; finish(); }, 90_000); }; // Worker meldet sich 90 s nicht → abbrechen, Seiten werden live gezeichnet
    kick();
    w.onmessage = (e: MessageEvent<RasterOut | undefined>) => {
      const m = e.data;
      if (!m || typeof m !== "object") return; // pdf.js im Worker sendet eigene Nachrichten: ignorieren
      kick();
      if (m.type === "page") chain = chain.then(() => onPage(m.pageNum, m.numPages, m.blob)).catch(() => { ok = false; });
      else if (m.type === "error") { ok = false; if (m.pageNum === undefined) finish(); }
      else if (m.type === "done") finish();
    };
    w.onerror = () => { ok = false; finish(); };
    const msg: RasterIn = { type: "start", data: buf, width: PAGE_W0 * RASTER_SCALE, quality: 0.86, pages, password };
    w.postMessage(msg, [buf]);
  });

/* ───────── PDF-Seite: Rasterbild als Basis, Canvas nur bei hohem Zoom; speicherschonend, flackerfrei ───────── */
type RenderTaskT = ReturnType<PDFPageProxy["render"]>;
/** Solange zwei Finger zoomen, rechnet keine PDF-Seite im Haupt-Thread – sonst stockt die Geste. */
const pinchBusy = { on: false };
const isCancel = (err: unknown): boolean => err instanceof Error && err.name === "RenderingCancelledException";
const MAX_PIXELS = 12_000_000; // Obergrenze pro Seitenbitmap (~48 MB), schützt kleine Tablets

/** height = Höhe der GANZEN Seite; crop: nur der Ausschnitt [top, top + shownH] ist zu sehen (geteilte Seite). */
function PdfPage({ doc, docId, pageNum, height, zoom, getRoot, cropTop = 0, shownH }: { doc: PDFDocumentProxy; docId: string; pageNum: number; height: number; zoom: number; getRoot: () => HTMLElement | null; cropTop?: number; shownH?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const shown = useRef(0); // Skalierung des aktuell angezeigten Canvas-Bitmaps, 0 = leer
  const [visible, setVisible] = useState(false);
  const [rz, setRz] = useState(zoom);
  const [imgUrl, setImgUrl] = useState<string | null>(null);

  useEffect(() => { const t = setTimeout(() => setRz(zoom), 250); return () => clearTimeout(t); }, [zoom]);

  // Sichtbarkeit mit Hysterese: nahe (600 px) → laden/rendern, weit weg (1400 px) → freigeben.
  // root MUSS der Scroll-Container sein, sonst wirkt rootMargin nicht durch dessen Beschnitt.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = getRoot();
    const near = new IntersectionObserver(([e]) => { if (e.isIntersecting) setVisible(true); }, { root, rootMargin: "600px 0px" });
    const far = new IntersectionObserver(([e]) => { if (!e.isIntersecting) setVisible(false); }, { root, rootMargin: "1400px 0px" });
    near.observe(el); far.observe(el);
    return () => { near.disconnect(); far.disconnect(); };
  }, [getRoot]);

  // Canvas-Speicher sofort freigeben, sobald die Seite unsichtbar ist
  useEffect(() => {
    if (visible) return;
    const cv = ref.current;
    if (cv) { cv.width = 0; cv.height = 0; }
    shown.current = 0;
  }, [visible]);
  useEffect(() => {
    const cv = ref.current;
    return () => { if (cv) { cv.width = 0; cv.height = 0; } };
  }, []);

  // Rasterbild aus IndexedDB als Object-URL laden (solange nahe), sonst freigeben.
  // Kommt es erst während des Imports fertig, meldet das Ereignis "pdfraster" die Seite.
  useEffect(() => {
    if (!visible) return;
    const key = rasterKey(docId, pageNum);
    let cancelled = false;
    let url: string | null = null;
    const load = async () => {
      try {
        const b = await kvGet<Blob>(key);
        if (cancelled || !(b instanceof Blob)) return; // kein Rasterbild → Canvas-Pfad
        const next = URL.createObjectURL(b);
        if (url) URL.revokeObjectURL(url);
        url = next; setImgUrl(next);
      } catch { /* IndexedDB nicht lesbar → Canvas-Pfad */ }
    };
    const onRaster = (e: Event) => { if ((e as CustomEvent<string>).detail === key) void load(); };
    window.addEventListener("pdfraster", onRaster);
    void load();
    return () => { cancelled = true; window.removeEventListener("pdfraster", onRaster); if (url) URL.revokeObjectURL(url); setImgUrl(null); };
  }, [visible, docId, pageNum]);

  // Double-Buffering: scharfes Bitmap offscreen rendern, erst nach Abschluss in einem Zug austauschen
  useEffect(() => {
    if (!visible) return;
    const cap = Math.sqrt(MAX_PIXELS / (PAGE_W0 * height));
    const need = Math.min((window.devicePixelRatio || 1) * rz, 3, cap);
    if (imgUrl && need <= RASTER_SCALE * 1.1) { // Rasterbild genügt: kein Rendern im Haupt-Thread, Canvas freigeben
      const cv = ref.current;
      if (cv && shown.current > 0) { cv.width = 0; cv.height = 0; shown.current = 0; }
      return;
    }
    if (shown.current > 0 && Math.abs(need / shown.current - 1) < 0.15) return; // Auflösung passt noch
    let cancelled = false;
    let task: RenderTaskT | undefined;
    const off = document.createElement("canvas");
    (async () => {
      try {
        const page = await doc.getPage(pageNum);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: (PAGE_W0 / base.width) * need });
        off.width = Math.ceil(vp.width); off.height = Math.ceil(vp.height);
        const ctx = off.getContext("2d");
        if (!ctx) return;
        task = page.render({ canvas: off, canvasContext: ctx, viewport: vp } as Parameters<PDFPageProxy["render"]>[0]); // pdfjs-dist 4.x und 5.x
        task.onContinue = (go: () => void) => { const wait = () => { if (cancelled) return; if (pinchBusy.on) setTimeout(wait, 80); else go(); }; wait(); };
        await task.promise;
        if (cancelled) return;
        const cv = ref.current;
        const dst = cv?.getContext("2d");
        if (!cv || !dst) return;
        cv.width = off.width; cv.height = off.height; // leert das alte Bild …
        dst.drawImage(off, 0, 0);                      // … und zeichnet das neue im selben Frame → kein Weiß-Flackern
        shown.current = need;
        page.cleanup();
      } catch (err) {
        if (!isCancel(err)) console.error("PDF-Seite " + pageNum + " konnte nicht gerendert werden:", err);
      } finally {
        off.width = 0; off.height = 0;
      }
    })();
    return () => {
      cancelled = true;
      try { task?.cancel(); } catch { /* Task war bereits beendet */ }
    };
  }, [visible, doc, pageNum, rz, height, imgUrl]);

  // Unten das native, unselektierbare Rasterbild (sofort da, kein Weiß), darüber das scharfe Canvas bei hohem Zoom
  return (
    <div className="relative overflow-hidden" style={{ width: PAGE_W0, height: shownH ?? height }}>
    <div className="absolute left-0" style={{ top: -cropTop, width: PAGE_W0, height }}>
      {imgUrl && (
        <img src={imgUrl} alt="" draggable={false} decoding="async"
          className="absolute inset-0 w-full h-full pointer-events-none select-none"
          style={{ userSelect: "none", WebkitUserSelect: "none" }} />
      )}
      <canvas ref={ref} className="absolute inset-0 block pointer-events-none" style={{ width: PAGE_W0, height }} />
    </div>
    </div>
  );
}

/* ───────── Eigene Farbe mischen: Spektrum (Sättigung/Helligkeit) + Farbton-Regler ───────── */
const hexToHsv = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim()), n = m ? parseInt(m[1], 16) : 0x1f2937;
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: mx ? d / mx : 0, v: mx };
};
const hsvToHex = (h: number, s: number, v: number) => {
  const f = (k: number) => { const c = (k + h / 60) % 6; return v - v * s * Math.max(0, Math.min(c, 4 - c, 1)); };
  return "#" + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
};
/**
 * Eigener Farbwähler: Stift auf dem Spektrum oder dem Farbton-Regler gedrückt halten und bewegen – die Vorschau folgt live,
 * der Wähler bleibt offen (auch nach dem Loslassen, zum Nachjustieren). Übernommen wird erst beim Bestätigen:
 * Vorschaufeld antippen, „Fertig“ oder außerhalb des Farbfensters tippen. (Der native Farbwähler meldete in React schon jede
 * Bewegung als „change“ und ließ sich nicht offen halten.)
 */
function ColorMixer({ initial, onConfirm, onCancel }: { initial: string; onConfirm: (hex: string) => void; onCancel: () => void }) {
  const [hsv, setHsv] = useState(() => hexToHsv(initial));
  const hex = hsvToHex(hsv.h, hsv.s, hsv.v);
  const root = useRef<HTMLDivElement>(null), latest = useRef({ hex, onConfirm }); latest.current = { hex, onConfirm };
  useEffect(() => { // außerhalb des Farbfensters tippen = übernehmen
    const away = (e: PointerEvent) => { const pop = root.current?.closest(".xnts-pop"); if (pop && !pop.contains(e.target as Node)) latest.current.onConfirm(latest.current.hex); };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, []);
  const drag = (apply: (fx: number, fy: number) => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => { e.preventDefault(); e.stopPropagation(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ohne Capture */ } const r = e.currentTarget.getBoundingClientRect(); apply(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)); },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => { if (!e.currentTarget.hasPointerCapture?.(e.pointerId) && !(e.buttons & 1)) return; const r = e.currentTarget.getBoundingClientRect(); apply(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)); },
  });
  return <div ref={root} className="xnts-mixer" onPointerDown={(e) => e.stopPropagation()}>
    <div className="xnts-mixer__sv" style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }} role="slider" aria-label="Sättigung und Helligkeit" aria-valuetext={hex} {...drag((fx, fy) => setHsv((c) => ({ ...c, s: fx, v: 1 - fy })))}>
      <span className="xnts-mixer__knob" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }} />
    </div>
    <div className="xnts-mixer__hue" role="slider" aria-label="Farbton" aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(hsv.h)} {...drag((fx) => setHsv((c) => ({ ...c, h: fx * 360 })))}>
      <span className="xnts-mixer__knob" style={{ left: `${(hsv.h / 360) * 100}%`, top: "50%", background: `hsl(${hsv.h} 100% 50%)` }} />
    </div>
    <div className="xnts-mixer__foot">
      <button type="button" className="xnts-mixer__preview" style={{ background: hex }} onClick={() => onConfirm(hex)} title="Antippen = Farbe übernehmen" aria-label={`Farbe ${hex} übernehmen`} />
      <code>{hex}</code>
      <button type="button" className="xnts-mixer__btn" onClick={onCancel}>Abbrechen</button>
      <button type="button" className="xnts-mixer__btn is-primary" onClick={() => onConfirm(hex)}>Fertig</button>
    </div>
  </div>;
}

/* ───────── Farbraster („Schablone“ wie bei iPadOS): 12 Farbtöne × 9 Helligkeiten + Graureihe – antippen = sofort gewählt ───────── */
const GRID_HUES = [210, 230, 262, 290, 330, 0, 14, 28, 42, 52, 80, 140];
const COLOR_GRID: string[][] = [
  Array.from({ length: 12 }, (_, i) => hsvToHex(0, 0, 1 - i / 11)),
  ...[[0.18, 1], [0.32, 1], [0.48, 1], [0.66, 1], [0.85, 1], [1, 0.95], [1, 0.78], [1, 0.6], [1, 0.42]].map(([sat, val]) => GRID_HUES.map((h) => hsvToHex(h, sat, val))),
];
function ColorGrid({ current, onPick }: { current: string; onPick: (hex: string) => void }) {
  return <div className="xnts-cgrid" role="grid" aria-label="Farbraster">
    {COLOR_GRID.map((row, r) => <div key={r} role="row" className="xnts-cgrid__row">{row.map((c) =>
      <button key={c + r} type="button" role="gridcell" className="xnts-cgrid__cell" aria-label={`Farbe ${c}`} aria-pressed={c === current.toLowerCase()} style={{ background: c }} onClick={() => onPick(c)} />)}</div>)}
  </div>;
}
/** Regler: Rot/Grün/Blau oder Hex-Code genau einstellen, mit „Übernehmen“ */
function ColorSliders({ initial, onConfirm }: { initial: string; onConfirm: (hex: string) => void }) {
  const toRgb = (h: string) => { const n = parseInt((/^#?([0-9a-f]{6})$/i.exec(h.trim())?.[1]) ?? "1f2937", 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const [rgb, setRgb] = useState(() => toRgb(initial));
  const hex = "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");
  const [text, setText] = useState(hex);
  useEffect(() => { setText(hex); }, [hex]);
  return <div className="xnts-csliders">
    {(["Rot", "Grün", "Blau"] as const).map((l, i) => <label key={l} className="xnts-csliders__row">
      <span>{l}</span>
      <input type="range" min={0} max={255} value={rgb[i]} aria-label={l} onChange={(e) => setRgb((c) => c.map((v, j) => (j === i ? +e.target.value : v)))}
        style={{ background: `linear-gradient(90deg, rgb(${rgb.map((v, j) => (j === i ? 0 : v)).join(",")}), rgb(${rgb.map((v, j) => (j === i ? 255 : v)).join(",")}))` }} />
      <b>{rgb[i]}</b>
    </label>)}
    <div className="xnts-mixer__foot">
      <span className="xnts-mixer__preview" style={{ background: hex }} aria-hidden="true" />
      <input className="xnts-csliders__hex" value={text} aria-label="Hex-Code" onChange={(e) => { setText(e.target.value); const m = /^#?([0-9a-f]{6})$/i.exec(e.target.value.trim()); if (m) setRgb(toRgb(m[1])); }} />
      <button type="button" className="xnts-mixer__btn is-primary" onClick={() => onConfirm(hex)}>Übernehmen</button>
    </div>
  </div>;
}

/* ───────── Hauptkomponente ───────── */
/** Schmale eigene Bildlaufleiste für die Notizfläche. Sie reagiert nur auf die Maus: Die native Leiste am rechten Rand
 *  wurde von aufliegenden Handballen „gegriffen“ und ließ die Seite springen (vor allem nahe am rechten Tabletrand). */
function MouseScrollbar({ getEl, contentKey }: { getEl: () => HTMLDivElement | null; contentKey: string }) {
  const [m, setM] = useState({ top: 0, size: 0, show: false });
  useEffect(() => {
    const el = getEl();
    if (!el) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const h = el.clientHeight, sh = el.scrollHeight;
        if (sh <= h + 1) { setM((o) => (o.show ? { top: 0, size: 0, show: false } : o)); return; }
        const size = Math.max(40, (h * h) / sh);
        setM({ top: (el.scrollTop / (sh - h)) * (h - size), size, show: true });
      });
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update); ro.observe(el);
    return () => { cancelAnimationFrame(raf); el.removeEventListener("scroll", update); ro.disconnect(); };
  }, [getEl, contentKey]);
  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.pointerType !== "mouse" || e.button !== 0) return; // Finger, Handballen und Stift greifen die Leiste nicht
    e.preventDefault();
    const el = getEl();
    if (!el) return;
    const t = e.currentTarget, y0 = e.clientY, s0 = el.scrollTop, h = el.clientHeight, sh = el.scrollHeight;
    const ratio = (sh - h) / Math.max(1, h - Math.max(40, (h * h) / sh));
    t.setPointerCapture(e.pointerId);
    const mv = (ev: PointerEvent) => { el.scrollTop = s0 + (ev.clientY - y0) * ratio; };
    const up = () => { t.removeEventListener("pointermove", mv); t.removeEventListener("pointerup", up); t.removeEventListener("pointercancel", up); };
    t.addEventListener("pointermove", mv); t.addEventListener("pointerup", up); t.addEventListener("pointercancel", up);
  };
  if (!m.show) return null;
  return <div className="xnts-scrollbar" aria-hidden="true"><div className="xnts-scrollbar__thumb" style={{ top: m.top, height: m.size }} onPointerDown={startDrag} /></div>;
}

export default function NoteCanvas({ noteId, title, onLibrary, libraryOpen = false, darkMode, theme, onThemeChange, onBackup, onRestore, compact, readOnly, onFocusChange, homeMode }: { noteId: string; title?: string; onLibrary?: (show: boolean) => void; libraryOpen?: boolean; darkMode: boolean; theme: ThemePreference; onThemeChange: (theme: ThemePreference) => void; onBackup: () => void; onRestore: () => void; /** Lernraum: ohne Kunstbanner, damit die Notizfläche mehr Platz bekommt */ compact?: boolean; /** Nur ansehen: scrollen, zoomen, Seiten wechseln – aber nichts verändern */ readOnly?: boolean; /** meldet den Fokusmodus nach außen, damit die Bibliothek mit ausgeblendet wird */ onFocusChange?: (on: boolean) => void; /** Startbildschirm statt Bibliothek: der Knopf links führt zum Start */ homeMode?: boolean; }) {
  const toolbarId = useId();
  const [blocks, setBlocks] = useState<Block[]>([{ id: uid(), kind: "blank", height: 1600, gap: 0 }]);
  // Zuletzt benutzter Stift (Kugel, Füller, Blei, Marker, eigene) samt Größe und Farbe – bleibt beim Notizwechsel und
  // nach dem Neustart erhalten. Früher begann jede Notiz wieder mit Kugelschreiber und 2,5 px.
  const [startPen] = useState(() => { const list = readPenProfiles(); let id = "ballpoint"; try { id = JSON.parse(localStorage.getItem("xnts-active-pen") ?? "null") ?? id; } catch { /* Standard */ } return list.find((p) => p.id === id) ?? list.find((p) => p.id === "ballpoint") ?? list[0] ?? DEFAULT_PENS[0]; }); // nur einmal lesen, nicht bei jedem Zeichnen
  const [tool, setTool] = useState<Tool>(() => { try { const t = JSON.parse(localStorage.getItem("xnts-active-tool") ?? "null"); return t === "eraser" ? "eraser" : startPen.kind === "marker" ? "highlighter" : "pen"; } catch { return "pen"; } });
  const [eraseMode, setEraseMode] = useState<"pixel" | "stroke">("pixel");
  const [shapeKind, setShapeKind] = useState<Shape>("rect");
  // Strichart der Handschrift (durchgezogen, gestrichelt, fein gestrichelt, gepunktet) – bleibt nach dem Neustart erhalten
  const [lineStyle, setLineStyle] = useState<LineStyle>(() => { try { const v = JSON.parse(localStorage.getItem("xnts-pen-line-style") ?? "null"); return [...PEN_STROKE_STYLES, ...LINE_STYLES].some((l) => l.id === v) ? v : "solid"; } catch { return "solid"; } });
  useEffect(() => { try { localStorage.setItem("xnts-pen-line-style", JSON.stringify(lineStyle)); } catch { /* nur für diese Sitzung */ } }, [lineStyle]);
  const [tpl, setTplState] = useState<Tpl>("blank");
  // Seitenformat der Notiz (Neue Notiz: A5/A4/A3/Letter/Endlos, hoch/quer). Fehlt es (alle älteren Notizen), gilt A4 hoch wie bisher.
  const [fmt, setFmt] = useState<PageFormat | undefined>(undefined);
  const fmtRef = useRef(fmt); fmtRef.current = fmt;
  // Unendliche Fläche (1.0.39): eigene Notizart nur für neue Notizen – breiter als 794 und wächst nach rechts (Breite in der Notiz gespeichert: „infW“).
  // Alle anderen Notizen bleiben exakt 794 breit.
  const flaeche = fmt?.size === "Flaeche";
  const [infW, setInfW] = useState(FLAECHE_W0); const infWRef = useRef(infW); infWRef.current = infW;
  const PAGE_W = flaeche ? infW : PAGE_W0;
  const pageH = pageHeightUnits(fmt), endless = fmt?.size === "Endlos" || flaeche;
  const [color, setColor] = useState(() => startPen.color ?? COLORS[0]);
  const [size, setSize] = useState(() => startPen.size ?? 2.5);
  // Schriftgröße für neue Textfelder: eigene Einstellung (nicht mehr an die Stiftgröße gekoppelt), bleibt gespeichert, bis man sie ändert
  const [textSize, setTextSize] = useState(() => { try { const v = Number(localStorage.getItem("xnts-text-size")); return v >= 8 && v <= 96 ? v : 18; } catch { return 18; } });
  useEffect(() => { try { localStorage.setItem("xnts-text-size", String(textSize)); } catch { /* gilt dann nur für diese Sitzung */ } }, [textSize]);
  const [penProfiles, setPenProfiles] = useState<PenProfile[]>(readPenProfiles);
  const [activePenId, setActivePenId] = useState(() => startPen.id);
  useEffect(() => { try { localStorage.setItem("xnts-active-pen", JSON.stringify(activePenId)); } catch { /* nur für diese Sitzung */ } }, [activePenId]);
  // Stift oder Radierer bleibt gewählt; andere Werkzeuge (Lasso, Text, Formen …) starten wie bisher wieder mit dem Stift
  useEffect(() => { if (tool === "pen" || tool === "highlighter" || tool === "eraser") try { localStorage.setItem("xnts-active-tool", JSON.stringify(tool)); } catch { /* nur für diese Sitzung */ } }, [tool]);
  const [customColors, setCustomColors] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem("notizraum-custom-colors") ?? "[]");
      return Array.isArray(saved) ? [...new Set(saved.filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)))].slice(0, 12) : [];
    } catch { return []; }
  });
  // Stärke folgt Zoom (18.12.2026): stark hineingezoomt schreibt man winzig – ein 1,1-px-Stift ließ dann Bäuche von g, a, δ
  // zulaufen. Ist die Option an, wird der Stift ab 150 % Zoom entsprechend dünner (auf dem Bildschirm etwa gleich dick),
  // höchstens auf 35 % der eingestellten Stärke. Gilt nur für neue Handschrift (nicht Textmarker, Formen, Linien).
  const [zoomWidth, setZoomWidth] = useState(() => { try { return localStorage.getItem("xnts-zoom-width") !== "0"; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem("xnts-zoom-width", zoomWidth ? "1" : "0"); } catch { /* nur für diese Sitzung */ } }, [zoomWidth]);
  const zoomedSize = (v: number) => (zoomWidth ? Math.round(v * clamp(1.5 / zoomRef.current, 0.35, 1) * 100) / 100 : v);
  const [pressureSensitivity, setPressureSensitivity] = useState(() => {
    try { const saved = Number(localStorage.getItem("notizraum-pressure-sensitivity")); return Number.isFinite(saved) && saved >= 0.25 && saved <= 2 ? saved : 1; }
    catch { return 1; }
  });
  // Glättung der Handschrift (0 = aus … 1 = stark): beruhigt die Eingabe live und glättet beim Absetzen nach
  const [inkSmoothing, setInkSmoothing] = useState(() => {
    try { const raw = localStorage.getItem("notizraum-ink-smoothing"), saved = Number(raw); return raw !== null && Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.5; }
    catch { return 0.5; }
  });
  const inkSmoothingRef = useRef(inkSmoothing); inkSmoothingRef.current = inkSmoothing;
  // Seitentaste des Stifts (z. B. Surface Pen / Slim Pen 2): Lasso wie in OneNote, Radierer oder ohne Funktion
  const [barrelAction, setBarrelAction] = useState<"lasso" | "eraser" | "none">(() => {
    try { const saved = localStorage.getItem("notizraum-pen-barrel"); return saved === "eraser" || saved === "none" ? saved : "lasso"; }
    catch { return "lasso"; }
  });
  // Gerade gezogene Linien und Leitungen beim Absetzen automatisch begradigen (ohne Lasso, ohne Halten)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [labOpen, setLabOpen] = useState(false);
  const [autoStraighten, setAutoStraighten] = useState(() => { try { return localStorage.getItem("notizraum-auto-straighten") !== "false"; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem("notizraum-auto-straighten", String(autoStraighten)); } catch { /* preference still works for this session */ } }, [autoStraighten]);
  const [smartShapesEnabled, setSmartShapesEnabled] = useState(() => { try { return localStorage.getItem("notizraum-smart-shapes") !== "false"; } catch { return true; } });
  const [circuitAssistEnabled, setCircuitAssistEnabled] = useState(() => { try { return localStorage.getItem("notizraum-circuit-assist") !== "false"; } catch { return true; } });
  const [scribbleEraseEnabled, setScribbleEraseEnabled] = useState(() => { try { return localStorage.getItem("notizraum-scribble-erase") !== "false"; } catch { return true; } });
  const [circuitAnalysis, setCircuitAnalysis] = useState<CircuitAnalysis | null>(null);
  const [functionDialog, setFunctionDialog] = useState(false);
  const [functionRows, setFunctionRows] = useState<{ expr: string; d: boolean; i: boolean }[]>([{ expr: "x^2", d: false, i: false }]);
  const [functionAnchor, setFunctionAnchor] = useState<{ x: number; y: number } | null>(null);
  const [functionMenuOpen, setFunctionMenuOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  // Glas-Leiste: ☰-Menü, weitere Werkzeuge und Zoom klappen in der Zeile auf; Kompakt zeigt die Werkzeug-Optionen direkt in der Zeile
  const { layout: barLayout } = useLookState();
  // Breite der Leiste: entscheidet, was in eine Zeile passt. Die Leiste liegt im Fluss ÜBER dem Papierbereich und verdeckt das Papier nie.
  const workRef = useRef<HTMLDivElement>(null);
  const [barW, setBarW] = useState(() => window.innerWidth);
  useLayoutEffect(() => {
    const work = workRef.current;
    if (!work) return;
    const on = () => { if (work.clientWidth) setBarW(work.clientWidth); };
    on();
    const ro = new ResizeObserver(on); ro.observe(work);
    return () => ro.disconnect();
  }, []);
  const [navOpen0, setNavOpen] = useState(false), [moreOpen, setMoreOpen] = useState(false), [zoomOpen0, setZoomOpen] = useState(false);
  // Kompakt: alles in einer Zeile, sobald es hineinpasst (iPad quer); darunter eine niedrige zweite Zeile
  // ab 1150 px (iPad 11" quer = 1180); unter 1280 px rücken die Knöpfe enger zusammen (data-tight), damit rechts nichts aus dem Bild ragt
  const wideBar = barW >= 1150;
  // Desktop- & Laptop-Modus (Einstellungen → Leiste und Gerät): alle Leisten offen, Zoomknöpfe sichtbar, Werkzeugoptionen immer da
  const desk = barLayout === "desktop";
  // Alle Werkzeuge bleiben immer sichtbar (Wunsch 17.12.); nur in sehr schmalen Fenstern klappt der Rest hinter ⋯
  const navOpen = navOpen0 || desk, zoomOpen = zoomOpen0 || desk;
  const allTools = barW >= 760 || desk, toolsOpen = moreOpen || allTools;
  // ☰-Menü verschwindet nach 5 s ohne Benutzung von selbst. Nie während eines Strichs oder einer Fingergeste und erst 1,5 s nach dem
  // letzten Strich – sonst würde das Papier beim Hochrutschen unter dem Stift springen.
  const navUsed = useRef(0);
  useEffect(() => {
    if (!navOpen) return;
    navUsed.current = performance.now();
    const t = window.setInterval(() => {
      const now = performance.now();
      if (now - navUsed.current < 5000 || cur.current || gestureOn.current || penActive.current || gesture.current.mode === "pinch" || now < penGuardUntil.current + 1500) return;
      setNavOpen(false);
    }, 250);
    return () => window.clearInterval(t);
  }, [navOpen]);
  const functionMenuTriggerRef = useRef<HTMLDivElement>(null);
  const viewMenuTriggerRef = useRef<HTMLDivElement>(null);
  const functionMenuPanelRef = useRef<HTMLDivElement>(null);
  const viewMenuPanelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!functionMenuOpen && !viewMenuOpen) return;
    const closeOutside = (e: PointerEvent) => {
      const target = e.target;
      const inFunction = functionMenuOpen && (functionMenuTriggerRef.current?.contains(target as Node) || functionMenuPanelRef.current?.contains(target as Node));
      const inView = viewMenuOpen && (viewMenuTriggerRef.current?.contains(target as Node) || viewMenuPanelRef.current?.contains(target as Node));
      if (!inFunction && !inView) { setFunctionMenuOpen(false); setViewMenuOpen(false); }
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [functionMenuOpen, viewMenuOpen]);
  // Fokusmodus: Werkzeugleiste und Banner verschwinden, eine kleine schwebende Leiste bleibt → maximale Notizfläche
  const focusKey = compact ? "xnts-study-focus" : "xnts-focus";
  const [focus, setFocus] = useState(() => { try { return localStorage.getItem(focusKey) === "true"; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem(focusKey, String(focus)); } catch { /* gilt dann nur für diese Sitzung */ } }, [focus, focusKey]);
  const [focusMini, setFocusMini] = useState(false);
  const focusCb = useRef(onFocusChange); focusCb.current = onFocusChange;
  useEffect(() => { focusCb.current?.(focus); }, [focus]);
  const canEdit = !readOnly;
  const readOnlyRef = useRef(!!readOnly); readOnlyRef.current = !!readOnly;
  const viewPan = useRef<{ id: number; x: number; y: number } | null>(null); // Nur-ansehen: Stift/Maus ziehen verschiebt die Ansicht
  const [sidebar, setSidebar] = useState(() => !compact && window.matchMedia("(min-width: 1280px)").matches); // Lernraum: Seitenliste erst auf Wunsch
  // Breite der Seitenliste: an der Trennlinie zur Notiz ziehbar (wie die Bibliothek), bleibt gespeichert
  const PAGES_MIN = 132, PAGES_MAX = 380, PAGES_DEFAULT = 176;
  const [pagesWidth, setPagesWidth] = useState(() => { try { const v = Number(localStorage.getItem("xnts-pages-width")); return Number.isFinite(v) && v >= PAGES_MIN && v <= PAGES_MAX ? v : PAGES_DEFAULT; } catch { return PAGES_DEFAULT; } });
  const [pagesDragging, setPagesDragging] = useState(false);
  useEffect(() => { try { localStorage.setItem("xnts-pages-width", String(Math.round(pagesWidth))); } catch { /* nur für diese Sitzung */ } }, [pagesWidth]);
  const startPagesResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault(); e.stopPropagation(); // nie auf der Zeichenfläche malen
    const el = e.currentTarget, x0 = e.clientX, w0 = pagesWidth;
    try { el.setPointerCapture(e.pointerId); } catch { /* Fenster-Listener reichen auch ohne Capture */ }
    setPagesDragging(true);
    const move = (ev: PointerEvent) => { if (ev.pointerId === e.pointerId) setPagesWidth(Math.min(PAGES_MAX, Math.max(PAGES_MIN, w0 + ev.clientX - x0))); };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      setPagesDragging(false); schedule();
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  };
  const [zoom, setZoomState] = useState(() => {
    const desktopSidebars = window.matchMedia("(min-width: 1280px)").matches ? 480 : 0;
    return Math.max(MIN_Z, Math.min(1, (window.innerWidth - desktopSidebars - 16) / PAGE_W));
  });
  const [saved, setSaved] = useState("");
  const [readyN, setReady] = useState(0);

  const scRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const hlLightRef = useRef<HTMLCanvasElement>(null); // Textmarker-Ebene über hellem Papier/PDF (mix-blend-mode: multiply)
  const hlDarkRef = useRef<HTMLCanvasElement>(null);  // Textmarker-Ebene über dunklem Notizpapier im Dunkelmodus (mix-blend-mode: screen)
  const docs = useRef(new Map<string, PDFDocumentProxy>());
  /** Gedruckte Seitenzahlen der PDFs (PDF-Seitenbeschriftungen, z. B. „51“ statt Dateiseite 55); null = PDF hat keine eigenen Beschriftungen */
  const [pageLabels, setPageLabels] = useState<Record<string, (string | null)[] | null>>({});
  const strokes = useRef<Stroke[]>([]);
  const cur = useRef<Stroke | null>(null);
  const lasso = useRef<{ x: number; y: number }[] | null>(null);
  const lastLasso = useRef<{ x: number; y: number }[] | null>(null); // letzte Lasso-Schleife (absolut) – für „PDF-Ausschnitt kopieren“
  const pasteAt = useRef<{ x: number; y: number; t: number } | null>(null); // mit dem Lasso auf freie Stelle getippt → dort einfügen
  const lastPaste = useRef<{ x: number; y: number; n: number } | null>(null); // gleiche Stelle mehrfach → leicht versetzt
  const sel = useRef<Set<string>>(new Set());
  const drag = useRef<{ x: number; y: number } | null>(null);
  const dragOff = useRef({ x: 0, y: 0 });
  const hover = useRef<{ x: number; y: number } | null>(null);
  const shapeA = useRef<{ x: number; y: number } | null>(null);
  const tplRef = useRef<Tpl>("blank"); tplRef.current = tpl;
  const before = useRef<Snap>({ strokes: [], blocks: [], texts: [], images: [] });
  const textFields = useRef<TextField[]>([]);
  const imagesRef = useRef<ImageItem[]>([]);
  const stickiesRef = useRef<Sticky[]>([]);
  const [activeTbl, setActiveTbl] = useState<string | null>(null); const tblBefore = useRef<Snap | null>(null);
  const [activeGeo, setActiveGeo] = useState<string | null>(null); // Geometrie-Objekt, das gerade bearbeitet wird
  const [audioClips, setAudioClips] = useState<AudioClip[]>([]);
  const audioRef = useRef<AudioClip[]>([]); audioRef.current = audioClips;
  const [selImg, setSelImg] = useState<string | null>(null); // ausgewähltes Bild (nur mit dem Lasso)
  // Zuschneiden: Entwurf des Ausschnitts (Anteile 0–1 des ganzen Bildes) und festes Seitenverhältnis (Breite/Höhe) oder frei
  const [cropEdit, setCropEdit] = useState<{ id: string; c: ImgCrop; aspect: number | null } | null>(null);
  useEffect(() => { if (cropEdit && selImg !== cropEdit.id) setCropEdit(null); }, [selImg, cropEdit]);
  const [imgUrls, setImgUrls] = useState<Record<string, string>>({});
  /** Offener Seitenauswahl-Dialog (Import eines Dokuments oder Export der Notiz) */
  const [pageDialog, setPageDialog] = useState<null | {
    mode: "import" | "export"; title: string; subtitle?: string; pageCount: number; pageLabel?: (i: number) => string;
    renderThumb: (i: number, cv: HTMLCanvasElement, width: number) => Promise<void>; insertOptions?: { value: string; label: string }[];
    suggestion?: Promise<PageSelectSuggestion | null>; confirmLabel: (n: number) => string; imageOptions?: boolean; onConfirm: (r: PageSelectResult) => void; onCancel: () => void;
  }>(null);
  const [pendingImages, setPendingImages] = useState<File[] | null>(null);
  // fertig erzeugte Bilder: warten auf den Fingertipp „Teilen“ (WhatsApp, Fotos, AirDrop …)
  const [shareReady, setShareReady] = useState<null | { files: { blob: Blob; name: string }[]; zipName: string }>(null);
  const textBefore = useRef<Snap>({ strokes: [], blocks: [], texts: [], images: [] });
  const creating = useRef(false);
  const focusId = useRef<string | null>(null);
  const xf = useRef<(XF & { mode: "scale" | "rotate"; d0: number; a0: number }) | null>(null);
  const penActive = useRef(false);
  const penGuardUntil = useRef(0);                 // bis wann Fingerkontakte nach dem Schreiben ignoriert werden
  const penPointer = useRef<number | null>(null);  // pointerId des laufenden Zeichenzugs
  const inkFilter = useRef(createInkFilter());     // geschwindigkeitsabhängige Glättung des laufenden Strichs
  const predicted = useRef<Pt[] | null>(null);     // vorhergesagte Stiftpunkte (nur Anzeige, nie gespeichert)
  // Zwischenspeicher der fertigen Striche, solange ein Strich gezeichnet wird: pro Bild wird nur noch der neue Strich gemalt
  const inkCache = useRef<{ canvas: HTMLCanvasElement | null; key: string; strokes: Stroke[] | null; blocks: Block[] | null }>({ canvas: null, key: "", strokes: null, blocks: null });
  const inkOrigin = useRef({ left: 0, top: 0 }); // Lage der Zeichenebene im Bildlaufinhalt
  /** Womit die Zeichenebene zuletzt gezeichnet wurde: Notizpunkt d liegt im Bildlaufinhalt bei (ox + d·z, oy + d·z). Für die Zoomgeste. */
  const inkView = useRef({ left: 0, top: 0, w: 0, h: 0, ox: 0, oy: 0, z: 1, at: 0, ms: 0 });
  // iPad: Fingerkontakte, die als Handballen gelten (Touch-identifier) – sie scrollen und zoomen nie
  const iosBlocked = useRef(new Set<number>());
  const iosFingers = useRef(0);                    // aufliegende Finger/Ballen (ohne Stift)
  const iosFingerStart = useRef<{ t: number; left: number; top: number } | null>(null); // erster Fingerkontakt: Zeit und Bildlaufstand
  const scrollLocked = useRef(false);
  const rejected = useRef(new Set<number>());
  const [clipCount, setClipCount] = useState(clipSize); // löst die UI-Aktualisierung der Action-Bar aus
  const [, bump1] = useState(0);
  const bump = () => bump1((n) => n + 1);
  const past = useRef<Snap[]>([]);
  const future = useRef<Snap[]>([]);
  const touches = useRef(new Map<number, TouchPt>());
  const gesture = useRef<TouchGesture>({ mode: "idle", t0: 0, scrollLeft: 0, scrollTop: 0, zoom: 1 });
  const gestureRaf = useRef(0);
  const restoreScroll = useRef<{ left: number; top: number } | null>(null);
  const [oneFingerScroll, setOneFingerScroll] = useState(() => { try { return localStorage.getItem("xnts-one-finger-scroll") !== "false"; } catch { return true; } });
  const oneFingerRef = useRef(oneFingerScroll); oneFingerRef.current = oneFingerScroll;
  const [pageMarkers, setPageMarkers] = useState(() => { try { return localStorage.getItem("xnts-page-markers") !== "false"; } catch { return true; } });
  // Papier bleibt standardmäßig auch im dunklen Modus weiß (abschaltbar): nur die Bedienoberfläche wird dunkel
  const [paperWhite, setPaperWhite] = useState(() => { try { return localStorage.getItem("xnts-paper-white") !== "false"; } catch { return true; } });
  const paperDark = darkMode && !paperWhite;
  const [pdfDeleteMode, setPdfDeleteMode] = useState(false); // bewusst NICHT gespeichert: beim Öffnen einer Notiz ist Löschen immer aus
  const zoomRef = useRef(zoom);
  const anchor = useRef<{ dx: number; dy: number; cx: number; cy: number } | null>(null);
  // Live-Ansicht während des Pinch-Zooms: Die Notiz wird nur per GPU-Transformation skaliert (kein React-Neuaufbau pro Bild);
  // erst beim Loslassen wird der Zoom übernommen. z = Live-Zoom, x/y = Bildschirmversatz des Dokument-Nullpunkts.
  const liveView = useRef<{ z: number; x: number; y: number; docX: number; docY: number; cx: number; cy: number } | null>(null);
  const zoomLayerRef = useRef<HTMLDivElement>(null);
  // Kontextmenü eines Eintrags in der Seitenliste (Rechtsklick, Gedrückthalten oder ⋯)
  const [sheetMenu, setSheetMenu] = useState<{ id: string; x: number; y: number; confirm: boolean } | null>(null);
  const sheetMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sheetMenu) return;
    const away = (e: PointerEvent) => { if (!sheetMenuRef.current?.contains(e.target as Node)) setSheetMenu(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setSheetMenu(null); };
    window.addEventListener("pointerdown", away, true); window.addEventListener("keydown", key);
    return () => { window.removeEventListener("pointerdown", away, true); window.removeEventListener("keydown", key); };
  }, [sheetMenu]);
  const openSheetMenu = (id: string, x: number, y: number) =>
    setSheetMenu({ id, x: Math.max(8, Math.min(x, window.innerWidth - 276)), y: Math.max(8, Math.min(y, window.innerHeight - 190)), confirm: false });
  const loaded = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const loadWarn = useRef(""); // Hinweis vom Laden (z. B. unlesbare PDF) bleibt sichtbar statt sofort von „Gespeichert“ überschrieben zu werden
  const smartHoldTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const rawBeforeSmartSnap = useRef<Stroke | null>(null);
  const gestureOn = useRef(false);                 // Stift/Maus berührt gerade die Fläche
  const gTool = useRef<Tool>("pen");               // Werkzeug DIESER Geste (Stiftrückseite → Radierer, Seitentaste → Lasso/Radierer)
  const eraserHover = useRef(false);
  // Radieren ohne Ruckeln: nur der betroffene Bereich wird neu gezeichnet (statt der ganzen großen Tinten-Ebene)
  const eraseDirty = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const eraseFast = useRef(false), lastFullKey = useRef(""), lastFullBlocks = useRef<unknown>(null);
  const ringRect = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);               // Radierkreis zeigen, auch wenn das Stift-Werkzeug gewählt ist
  const eraseLast = useRef<{ x: number; y: number } | null>(null);  // letzte Radierposition (schnelle Bewegungen lückenlos radieren)
  const holdAnchor = useRef<{ x: number; y: number } | null>(null); // Bildschirmposition, an der der Stift gerade ruht
  const snapInfo = useRef<{ line: boolean; x: number; y: number; base?: Pt[]; cx?: number; cy?: number; d0?: number; scale?: number; formula?: { kind: "sqrt" | "sigma"; hook: boolean; ax: number; ay: number; root?: { x: number; y: number }[] } } | null>(null); // Form wurde durch Halten geglättet; base/cx/cy/d0: Größe per Stiftabstand zur Formmitte
  const endDrag = useRef<{ id: string; which: 0 | 1; orig: Stroke; fixed: { x: number; y: number }; snapped: boolean } | null>(null);
  const [angleSnap, setAngleSnap] = useState(() => { try { return localStorage.getItem("notizraum-angle-snap") === "true"; } catch { return false; } });
  const angleSnapRef = useRef(angleSnap); angleSnapRef.current = angleSnap;
  /* ───── Werkzeugleiste (Vorlage „XNTS Werkzeugleiste“): Kontextleiste, Farbplätze, eigene Werte für Radierer und Linie ───── */
  const readJson = <T,>(key: string, ok: (v: unknown) => boolean, fallback: T): T => { try { const v: unknown = JSON.parse(localStorage.getItem(key) ?? "null"); return ok(v) ? (v as T) : fallback; } catch { return fallback; } };
  const isHexList = (n: number) => (v: unknown) => Array.isArray(v) && v.length === n && v.every((c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c));
  const isNum = (lo: number, hi: number) => (v: unknown) => typeof v === "number" && v >= lo && v <= hi;
  const [ctxOpen0, setCtxOpen] = useState(true); const ctxOpen = ctxOpen0 || desk;
  const [activeCmt, setActiveCmt] = useState<string | null>(null), [cmtPanel, setCmtPanel] = useState(true), [cmtShowDone, setCmtShowDone] = useState(false);
  const cmtFocus = useRef<string | null>(null), cmtNew = useRef<{ id: string; snap: Snap } | null>(null);
  const [caret, setCaret] = useState<{ x: number; y: number } | null>(null); const caretRef = useRef(caret); caretRef.current = caret;
  const mouseDownAt = useRef<{ x: number; y: number; t: number } | null>(null);
  useEffect(() => { if (activeCmt) document.querySelector(`.xnts-cmts [data-cmt="${activeCmt}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [activeCmt]); // aktives Werkzeug nochmals antippen blendet die Kontextleiste aus/ein
  const [colorSlots, setColorSlots] = useState<string[]>(() => readJson("xnts-color-slots", isHexList(4), ["#1f2937", "#2563eb", "#dc2626", "#16a34a"]));
  const [activeSlot, setActiveSlot] = useState(() => readJson("xnts-color-slot", isNum(0, 3), 0));
  const [focusSlots, setFocusSlots] = useState<string[]>(() => readJson("xnts-focus-color-slots", isHexList(3), ["#1f2937", "#2563eb", "#dc2626"]));
  const [eraserSize, setEraserSize] = useState(() => readJson("xnts-eraser-size", isNum(0.5, 12), 2.5));
  const [lineColor, setLineColor] = useState(() => readJson("xnts-line-color", (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v), "#dc2626"));
  const [lineSize, setLineSize] = useState(() => readJson("xnts-line-size", isNum(0.5, 12), 2.5));
  // Notiz: schlecht sichtbare Tinte bekommt einen Umriss · Zeichnen: echte Farbe ohne Anpassung (Weiß auf Weiß gewollt)
  const [inkMode, setInkMode] = useState<InkMode>(() => readJson<InkMode>("xnts-ink-mode", (v) => v === "note" || v === "art", "note"));
  const artFlag = inkMode === "art" ? { art: true as const } : {};
  const [lineToolStyle, setLineToolStyle] = useState<LineStyle>(() => readJson("xnts-line-style", (v) => LINE_STYLES.some((l) => l.id === v), "arrow" as LineStyle));
  const [shapeFill, setShapeFill] = useState(() => readJson("xnts-shape-fill", (v) => typeof v === "boolean", false));
  // Neue Werkzeuge (Vorlage „Startbildschirm, neue Werkzeuge“): Tape, Laser, Notizzettel – Einstellungen bleiben gespeichert
  const [tapeMode, setTapeMode] = useState<TapeMode>(() => readJson("xnts-tape-mode", (v) => v === "rechteck" || v === "gerade" || v === "drehung" || v === "freihand", "rechteck" as TapeMode));
  const [tapeSize, setTapeSize] = useState(() => readJson("xnts-tape-size", isNum(4, 60), 12));
  const tapeStart = useRef<{ x: number; y: number } | null>(null);
  const [laserMode, setLaserMode] = useState<"punkt" | "strich">(() => readJson("xnts-laser-mode", (v) => v === "punkt" || v === "strich", "punkt" as "punkt" | "strich"));
  const [laserLen, setLaserLen] = useState<"kurz" | "mittel" | "lang">(() => readJson("xnts-laser-len", (v) => v === "kurz" || v === "mittel" || v === "lang", "mittel" as "kurz" | "mittel" | "lang"));
  const [penDesign, setPenDesign] = useState<PenDesign>(() => readJson("xnts-pen-design", (v) => v === "farbe" || v === "keramik" || v === "linie", "farbe" as PenDesign));
  const [stickyColor, setStickyColor] = useState(() => readJson("xnts-sticky-color", (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v), "#ffe97b"));
  useEffect(() => { try {
    localStorage.setItem("xnts-tape-mode", JSON.stringify(tapeMode)); localStorage.setItem("xnts-tape-size", JSON.stringify(tapeSize));
    localStorage.setItem("xnts-laser-mode", JSON.stringify(laserMode)); localStorage.setItem("xnts-laser-len", JSON.stringify(laserLen));
    localStorage.setItem("xnts-pen-design", JSON.stringify(penDesign)); localStorage.setItem("xnts-sticky-color", JSON.stringify(stickyColor));
  } catch { /* nur für diese Sitzung */ } }, [tapeMode, tapeSize, laserMode, laserLen, penDesign, stickyColor]);
  const laserModeRef = useRef(laserMode); laserModeRef.current = laserMode;
  const laserLenRef = useRef(laserLen); laserLenRef.current = laserLen;
  const [colorMenu, setColorMenu] = useState<string | null>(null); // offenes Farbfenster: "slot0".."slot3", "line", "focus0".."focus2"
  const [focusMenu, setFocusMenu] = useState<"lib" | "pen" | "line" | null>(null);
  useEffect(() => { try {
    localStorage.setItem("xnts-color-slots", JSON.stringify(colorSlots)); localStorage.setItem("xnts-color-slot", JSON.stringify(activeSlot));
    localStorage.setItem("xnts-focus-color-slots", JSON.stringify(focusSlots)); localStorage.setItem("xnts-eraser-size", JSON.stringify(eraserSize));
    localStorage.setItem("xnts-line-color", JSON.stringify(lineColor)); localStorage.setItem("xnts-line-size", JSON.stringify(lineSize));
    localStorage.setItem("xnts-line-style", JSON.stringify(lineToolStyle)); localStorage.setItem("xnts-shape-fill", JSON.stringify(shapeFill));
    localStorage.setItem("xnts-ink-mode", JSON.stringify(inkMode));
  } catch { /* Einstellungen gelten dann nur für diese Sitzung */ } }, [colorSlots, activeSlot, focusSlots, eraserSize, lineColor, lineSize, lineToolStyle, shapeFill, inkMode]);
  const [notice, setNotice] = useState("");
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flash = (text: string) => { setNotice(text); clearTimeout(noticeTimer.current); noticeTimer.current = setTimeout(() => setNotice(""), 3800); };
  const raf = useRef(0);
  const activePen = penProfiles.find((p) => p.id === activePenId) ?? penProfiles[0] ?? DEFAULT_PENS[0];
  const updatePenProfiles = (next: PenProfile[]) => { setPenProfiles(next); try { localStorage.setItem("notizraum-pen-profiles", JSON.stringify(next)); } catch { /* profiles still work for this session */ } };
  const choosePen = (p: PenProfile) => { setActivePenId(p.id); setColor(p.color); setSize(p.size); setTool(p.kind === "marker" ? "highlighter" : "pen"); };
  const changePen = (patch: Partial<PenProfile>) => updatePenProfiles(penProfiles.map((p) => p.id === activePen.id ? { ...p, ...patch } : p));
  useEffect(() => { try { localStorage.setItem("notizraum-smart-shapes", String(smartShapesEnabled)); } catch { /* preference still works for this session */ } }, [smartShapesEnabled]);
  useEffect(() => { try { localStorage.setItem("notizraum-ink-smoothing", String(inkSmoothing)); } catch { /* preference still works for this session */ } }, [inkSmoothing]);
  useEffect(() => { try { localStorage.setItem("notizraum-pen-barrel", barrelAction); } catch { /* preference still works for this session */ } }, [barrelAction]);
  useEffect(() => { try { localStorage.setItem("notizraum-angle-snap", String(angleSnap)); } catch { /* preference still works for this session */ } }, [angleSnap]);
  useEffect(() => { try { localStorage.setItem("xnts-one-finger-scroll", String(oneFingerScroll)); } catch { /* preference still works for this session */ } }, [oneFingerScroll]);
  useEffect(() => { try { localStorage.setItem("xnts-page-markers", String(pageMarkers)); } catch { /* preference still works for this session */ } }, [pageMarkers]);
  useEffect(() => { try { localStorage.setItem("xnts-paper-white", String(paperWhite)); } catch { /* nur für diese Sitzung */ } }, [paperWhite]);
  useEffect(() => { try { localStorage.setItem("notizraum-circuit-assist", String(circuitAssistEnabled)); } catch { /* preference still works for this session */ } }, [circuitAssistEnabled]);
  useEffect(() => { try { localStorage.setItem("notizraum-scribble-erase", String(scribbleEraseEnabled)); } catch { /* preference still works for this session */ } }, [scribbleEraseEnabled]);
  useEffect(() => { try { localStorage.setItem("notizraum-custom-colors", JSON.stringify(customColors)); } catch { /* palette still works for this session */ } }, [customColors]);
  // Ausgeblendete Grundfarben (Grundfarben lassen sich aus der Palette entfernen, eigene Farben werden gelöscht)
  const [hiddenColors, setHiddenColors] = useState<string[]>(() => {
    try { const saved: unknown = JSON.parse(localStorage.getItem("xnts-hidden-colors") ?? "[]"); return Array.isArray(saved) ? saved.filter((c): c is string => typeof c === "string") : []; } catch { return []; }
  });
  useEffect(() => { try { localStorage.setItem("xnts-hidden-colors", JSON.stringify(hiddenColors)); } catch { /* nur für diese Sitzung */ } }, [hiddenColors]);
  const [paletteEdit, setPaletteEdit] = useState(false); // Farbfenster im Löschmodus (× an jedem Farbpunkt)
  useEffect(() => { if (!colorMenu) setPaletteEdit(false); }, [colorMenu]);
  const [, setMixOpen] = useState(false); // „Eigene Farbe mischen“ ist aufgeklappt
  const [colorTab, setColorTab] = useState<"raster" | "spektrum" | "regler">("raster"); // Farbfenster: Raster | Spektrum | Regler
  useEffect(() => { setMixOpen(false); }, [colorMenu]);
  useEffect(() => { try { localStorage.setItem("notizraum-pressure-sensitivity", String(pressureSensitivity)); } catch { /* sensitivity still works for this session */ } }, [pressureSensitivity]);
  useEffect(() => {
    if (!penProfiles.some((p) => p.id === activePenId)) setActivePenId(penProfiles[0]?.id ?? "ballpoint");
  }, [penProfiles, activePenId]);
  const addPenProfile = () => {
    const name = window.prompt("Name des neuen Stifts", `Stift ${penProfiles.length + 1}`)?.trim();
    if (!name) return;
    const nextColor = COLORS[(COLORS.indexOf(color) + 1) % COLORS.length];
    const p: PenProfile = { id: uid(), name, kind: activePen.kind === "marker" ? "ballpoint" : activePen.kind, color: nextColor, size };
    updatePenProfiles([...penProfiles, p]); setActivePenId(p.id); setColor(p.color); setTool("pen");
  };
  const FUNCTION_NAMES = "fghpqruvw";
  const addFunctionField = () => {
    const rows = functionRows.map((r) => ({ ...r, expr: r.expr.trim() })).filter((r) => r.expr);
    if (!rows.length) { flash("Bitte mindestens eine Funktion eingeben."); return; }
    for (const [k, r] of rows.entries()) {
      try { parseMathExpression(r.expr, true); }
      catch (error) { flash(`${FUNCTION_NAMES[k]}(x): ` + (error instanceof Error ? error.message : "Diese Funktion kann ich noch nicht lesen.")); return; }
    }
    const expression = rows[0].expr;
    const sc = scRef.current;
    if (!sc) return;
    const r = sc.getBoundingClientRect(), view = toDoc(r.left + r.width / 2, r.top + r.height / 2);
    const d = functionAnchor ?? { x: view.x - 180, y: view.y - 30 };
    const block = blockAt(d.y), top = topsRef.current[block.id] ?? 0;
    const text = rows.map((r, k) => `${FUNCTION_NAMES[k]}(x) = ${r.expr}`).join("\n");
    const field: TextField = { id: uid(), blockId: block.id, text, x: Math.max(24, Math.min(PAGE_W - 384, d.x)), y: Math.max(24, d.y - top), width: 360, height: 34 * rows.length, fontSize: 20, color, role: "function", functionExpression: expression, functionCurves: rows.map((r) => ({ d: r.d, i: r.i })) };
    const beforeFunction = snap();
    textFields.current = [...textFields.current, field];
    pushHist(beforeFunction); bump(); schedule(); markDirty();
    learnInk(); setInkRows([]);
    setFunctionDialog(false); setFunctionAnchor(null); sel.current = new Set(); flash("Graph eingefügt · Regler ziehen, Kurve mit ✥ verschieben");
  };
  /** Gelesene Handschrift je Kurve: Zeichen mit Alternativen; Korrekturen merkt sich das Gerät als eigene Schreibweise. */
  const [inkRows, setInkRows] = useState<{ symbols: InkSymbol[]; fixed: Set<number> }[]>([]);
  const mathSamples = (): Sample[] => { try { const v = JSON.parse(localStorage.getItem("xnts-math-samples") ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
  const readInk = (selected: Stroke[]) => {
    const list = selected.filter((q) => !q.tape).map((q) => absPts(q).map((v) => ({ x: v.x, y: v.y }))), box = (p: { x: number; y: number }[]) => ({ p, y0: Math.min(...p.map((v) => v.y)), y1: Math.max(...p.map((v) => v.y)) });
    const order = list.map(box).sort((a, b) => a.y0 - b.y0), hs = order.map((q) => q.y1 - q.y0).sort((a, b) => a - b), unit = hs[Math.floor(hs.length * 0.7)] || 20, lines: { y1: number; items: Set<{ x: number; y: number }[]> }[] = [];
    for (const q of order) { const l = lines[lines.length - 1]; if (l && q.y0 < l.y1 + unit * 0.75) { l.items.add(q.p); l.y1 = Math.max(l.y1, q.y1); } else lines.push({ y1: q.y1, items: new Set([q.p]) }); } // untereinander geschriebene Formeln = mehrere Kurven
    return lines.slice(0, FUNCTION_NAMES.length).map((l) => readFormula(list.filter((p) => l.items.has(p)), mathSamples()));
  };
  const fixSymbol = (row: number, k: number, label: string) => {
    const next = inkRows.map((q, i) => (i === row ? { symbols: q.symbols.map((x, j) => (j === k ? { ...x, label } : x)), fixed: new Set([...q.fixed, k]) } : q));
    setInkRows(next); setFunctionRows((rs) => rs.map((x, i) => (i === row ? { ...x, expr: pretty(splitEquation(layoutFormula(next[row].symbols)).expr) } : x)));
  };
  const learnInk = () => {
    const add = inkRows.flatMap((q) => [...q.fixed].map((k) => sampleOf(q.symbols[k].label, q.symbols[k].strokes)));
    if (!add.length) return;
    const count = new Map<string, number>(), all = [...add, ...mathSamples()].filter((q) => { const n = (count.get(q.label) ?? 0) + 1; count.set(q.label, n); return n <= 4; }).slice(0, 90);
    try { localStorage.setItem("xnts-math-samples", JSON.stringify(all)); } catch { /* Speicher voll: nur nicht gemerkt */ }
  };
  const openFunctionForSelection = () => {
    const selected = strokes.current.filter((s) => sel.current.has(s.id) && s.tool === "pen");
    setInkRows([]);
    if (selected.length) {
      const read = readInk(selected).filter((q) => q.expr);
      if (read.length) { setInkRows(read.map((q) => ({ symbols: q.symbols, fixed: new Set<number>() }))); setFunctionRows(read.map((q) => ({ expr: q.expr, d: false, i: false }))); }
      let x0 = Infinity, y1 = -Infinity;
      for (const s of selected) {
        const top = topsRef.current[s.blockId] ?? 0;
        for (const p of s.pts) { x0 = Math.min(x0, p.x); y1 = Math.max(y1, p.y + top); }
      }
      setFunctionAnchor(Number.isFinite(x0) && Number.isFinite(y1) ? { x: x0, y: y1 + 20 } : null);
    } else setFunctionAnchor(null);
    setFunctionDialog(true); setFunctionMenuOpen(false);
  };
  const analyzeSelection = () => analyzeCircuitStrokes(strokes.current.filter((s) => sel.current.has(s.id) && s.tool === "pen").map((s) => {
    const top = topsRef.current[s.blockId] ?? 0;
    return { id: s.id, color: s.color, pts: s.pts.map((p) => ({ x: p.x, y: p.y + top })) };
  }));
  const perfectSelected = () => {
    const beforeSelection = snap(); let changed = 0;
    const selected = strokes.current.filter((s) => sel.current.has(s.id) && s.tool === "pen");
    const selectedInput: SymbolInput[] = selected.map((s) => {
      const top = topsRef.current[s.blockId] ?? 0;
      return { id: s.id, pts: s.pts.map((p) => ({ x: p.x, y: p.y + top })) };
    });
    const symbols = circuitAssistEnabled ? recognizeSymbols(selectedInput) : null;
    const foundCount = symbols ? Object.values(symbols.found).reduce((sum, n) => sum + n, 0) : 0;
    const symbolSources = new Map(selected.map((s) => [s.id, s]));
    const removed = foundCount ? symbols!.remove : new Set<string>();
    const generated: Stroke[] = [], leadUpdates = new Map<string, Stroke>();
    // Bauteile werden auf dem Gerät geometrisch erkannt und neu gezeichnet. Jedes
    // Ersatzteil übernimmt Farbe und Stiftart seiner handgezeichneten Vorlage.
    if (foundCount && symbols) {
      for (const lead of symbols.leads) {
        const source = symbolSources.get(lead.id);
        if (!source || removed.has(lead.id)) continue;
        const top = topsRef.current[source.blockId] ?? 0, pts = source.pts.map((p) => ({ ...p }));
        const index = lead.end === 0 ? 0 : pts.length - 1;
        pts[index] = { ...pts[index], x: lead.to.x, y: lead.to.y - top };
        leadUpdates.set(lead.id, { ...source, pts, raw: true, auto: undefined });
        changed++;
      }
      for (const replacement of symbols.add) {
        const source = symbolSources.get(replacement.from);
        if (!source) continue;
        const top = topsRef.current[source.blockId] ?? 0;
        generated.push({ ...source, id: uid(), pts: replacement.pts.map((p) => ({ x: p.x, y: p.y - top, p: 0.5 })), raw: true, auto: undefined, lineStyle: "solid" });
        changed++;
      }
    }
    // 1) Jeden markierten Strich einzeln begradigen: Linie, Leitung mit Knicken, Rechteck, Dreieck, Kreis
    const cleaned = new Map<string, Stroke>(leadUpdates), items: TidyItem[] = [];
    for (const s of strokes.current) {
      if (!sel.current.has(s.id) || s.tool !== "pen" || removed.has(s.id)) continue;
      const top = topsRef.current[s.blockId] ?? 0, abs = (st: Stroke) => st.pts.map((p) => ({ x: p.x, y: p.y + top }));
      if (isCleanLine(s)) { items.push({ id: s.id, kind: "fixed", pts: abs(s) }); continue; } // bewusst eingestellte Winkel bleiben erhalten
      if (s.raw) { // bereits geglättete Formen: nicht erneut umformen, nur aneinander ausrichten
        const first = s.pts[0], last = s.pts[s.pts.length - 1], closed = first.x === last.x && first.y === last.y;
        const shape = s.pts.length === 65 ? "circle" : closed && s.pts.length === 5 ? "rect" : closed || hasArrow(s.lineStyle) ? "fixed" : "poly";
        items.push({ id: s.id, kind: shape, pts: abs(s) });
        continue;
      }
      const shape = recognizeShape(s.pts);
      const clean = perfectStroke(s) ?? (circuitAssistEnabled ? straightenCircuitWire(s) : null);
      if (!clean) continue;
      cleaned.set(s.id, clean); changed++;
      const arrow = hasArrow(clean.lineStyle);
      items.push({ id: s.id, kind: arrow || shape === "triangle" ? "fixed" : shape === "ellipse" ? "circle" : shape === "rect" ? "rect" : clean.pts.length === 2 ? "line" : "poly", pts: abs(clean) });
    }
    // 2) Schaltbildhilfe: fast waagerechte/senkrechte Leitungen ausrichten, auf gemeinsame Fluchten ziehen, Enden andocken
    if (circuitAssistEnabled && items.length) {
      const z = zoomRef.current;
      const tidy = tidyCircuit(items, { axisDegrees: 10, alignDistance: Math.max(6, 9 / z), attachDistance: Math.max(9, 14 / z) });
      for (const s of strokes.current) {
        const pts = tidy.get(s.id); if (!pts) continue;
        const base = cleaned.get(s.id) ?? s, top = topsRef.current[s.blockId] ?? 0;
        if (pts.length !== base.pts.length) continue;
        const shifted = pts.some((p, i) => Math.abs(p.x - base.pts[i].x) > 0.01 || Math.abs(p.y - top - base.pts[i].y) > 0.01);
        if (!shifted) continue;
        cleaned.set(s.id, { ...base, pts: pts.map((p, i) => ({ x: p.x, y: p.y - top, p: base.pts[i].p })), raw: true }); changed++;
      }
    }
    // T-Verbindungen werden als gefüllte Lötpunkte ergänzt. Nur lange, nahezu
    // gerade Striche zählen als Leitungen; kurze Handschrift bleibt unangetastet.
    if (circuitAssistEnabled && selectedInput.length > 1) {
      const wirePaths = selectedInput.filter((s) => !removed.has(s.id) && s.pts.length >= 2).flatMap((s) => {
        const a = s.pts[0], z = s.pts[s.pts.length - 1], direct = Math.hypot(z.x - a.x, z.y - a.y);
        if (direct < 40) return [];
        const deviation = Math.max(...s.pts.map((p) => Math.abs((p.x - a.x) * (z.y - a.y) - (p.y - a.y) * (z.x - a.x)) / direct));
        return deviation <= Math.max(5, direct * 0.12) ? [[a, z]] : [];
      });
      const dotColor = selected[0]?.color ?? color, dotSource = selected[0], junctions = junctionPoints(wirePaths);
      if (dotSource) for (const p of junctions) generated.push({
        ...dotSource, id: uid(), color: dotColor, size: Math.max(5, dotSource.size * 1.8),
        pts: [{ x: p.x, y: p.y - (topsRef.current[dotSource.blockId] ?? 0), p: 0.5 }], raw: true, auto: undefined, lineStyle: "solid",
      });
      changed += junctions.length;
    }
    if (changed) {
      strokes.current = strokes.current.flatMap((s) => removed.has(s.id) ? [] : [cleaned.get(s.id) ?? s]).concat(generated);
      sel.current = new Set([...sel.current].filter((id) => !removed.has(id)).concat(generated.map((s) => s.id)));
      pushHist(beforeSelection); schedule(); markDirty();
      const analysis = analyzeSelection(); setCircuitAnalysis(analysis);
      const recognized = foundCount ? ` · ${foundCount} Bauteile neu gezeichnet` : "";
      flash(`Schaltbild geprüft: ${analysis?.summary ?? `${cleaned.size} Striche`}${recognized} · Rückgängig mit Strg+Z`);
      setSaved("Schaltbild und Grundformen geglättet");
    } else {
      const analysis = analyzeSelection(); setCircuitAnalysis(analysis);
      setSaved(analysis ? "Schaltbild erkannt · keine Glättung nötig" : "Keine passende Form erkannt");
      flash(analysis ? `Schaltbild erkannt: ${analysis.summary}` : "Keine Leitung oder Grundform in der Auswahl erkannt");
    }
  };
  /** Handschrift verschönern wie GoodNotes (beautifyInk): Aufsetz-/Abhebehaken weg, gleichmäßig abgetastet, Zittern und
   *  Wackeln langer Striche geglättet, Buchstabenformen, Ecken und Enden bleiben. Dieselbe Funktion zeigt den entstehenden
   *  Strich an (`live`: das Ende ist noch offen, der Abhebehaken wird erst beim Absetzen entfernt) und speichert ihn. */
  const inkFinish = (pts: Pt[], live = false): Pt[] => {
    const s = inkSmoothingRef.current;
    if (s <= 0 || pts.length < 4) return pts;
    return beautifyInk(pts, clamp(0.15 + s * 1.1, 0, 1), 1 / zoomRef.current, { trimEnd: !live });
  };
  const HOLD_MS = 450;    // Haltezeit bis zum Glätten (Stift bleibt unten)
  const HOLD_UP_MS = 380; // Stift so lange ruhig gehalten und dann abgesetzt – zählt ebenfalls als „Halten“
  const HOLD_CANCEL_MS = 120; // iPadOS hat den ruhenden Stift abgebrochen (pointercancel): schon so kurze Ruhe zählt als „Halten“
  const HOLD_RADIUS = 6;  // Bildschirm-px: so weit darf der Stift beim „Halten“ zittern
  const holdAt = useRef(0); // Zeitpunkt der letzten echten Bewegung (Bezugspunkt fürs Halten)
  const snapPulseUntil = useRef(0); // √/Σ eingerastet: bis dahin leuchtet die Form kurz auf
  const cancelSmartHold = () => { if (smartHoldTimer.current) clearTimeout(smartHoldTimer.current); smartHoldTimer.current = undefined; };
  const armSmartHold = () => {
    if (!smartShapesEnabled) return;
    cancelSmartHold();
    smartHoldTimer.current = setTimeout(applySmartHold, HOLD_MS);
  };
  /**
   * Glätten durch Halten. Läuft nach HOLD_MS ruhigem Halten – und zusätzlich beim Absetzen, wenn der Stift davor
   * ruhig lag: iPadOS bricht einen lange ruhenden Apple-Pencil-Kontakt teils ab (pointercancel), bevor der Timer feuert.
   */
  function applySmartHold() {
    {
      smartHoldTimer.current = undefined;
      const current = cur.current;
      if (!current || current.tool !== "pen" || snapInfo.current) return;
      // Zittern am Strichende (Stift ruht) zählt nicht zur Form
      const steady = { ...current, pts: trimHoldTail(current.pts, (HOLD_RADIUS + 2) / zoomRef.current) };
      if (steady.pts.length < 3) return;
      // Formelzeichen zuerst (√ vor Σ): perfekte Form, danach skaliert sie vom Anker aus mit dem Stift
      const formula = recognizeFormula(steady.pts);
      if (formula) {
        const pts = (formula.kind === "sqrt" ? formula.base : formulaPts(formula.kind, formula.hook, formula.anchor, formula.pen, 8 / zoomRef.current)).map((q) => ({ x: q.x, y: q.y, p: 0.5 }));
        rawBeforeSmartSnap.current = current; cur.current = { ...current, pts, raw: true };
        const anchor = holdAnchor.current ?? { x: 0, y: 0 };
        snapInfo.current = { line: false, x: anchor.x, y: anchor.y, formula: { kind: formula.kind, hook: formula.hook, ax: formula.anchor.x, ay: formula.anchor.y, ...(formula.kind === "sqrt" ? { root: formula.base } : {}) } };
        snapPulseUntil.current = performance.now() + 380; window.setTimeout(schedule, 400); // kurzes Aufleuchten beim Einrasten
        flash(formula.kind === "sqrt" ? "√ erkannt · weiterziehen: nach rechts = längerer Überstrich, nach oben/unten = Höhe" : "Σ erkannt · weiterziehen ändert Breite und Höhe");
        schedule(); return;
      }
      const clean = perfectStroke(steady);
      if (!clean) return;
      const isLine = clean.pts.length === 2 || (hasArrow(clean.lineStyle) && clean.pts.length === 5);
      rawBeforeSmartSnap.current = current; cur.current = isLine ? { ...clean, auto: true } : clean;
      const anchor = holdAnchor.current ?? { x: 0, y: 0 };
      if (isLine) snapInfo.current = { line: true, x: anchor.x, y: anchor.y };
      else { // Form: Größe folgt danach dem Abstand des Stifts zur Formmitte
        let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
        for (const q of clean.pts) { bx0 = Math.min(bx0, q.x); bx1 = Math.max(bx1, q.x); by0 = Math.min(by0, q.y); by1 = Math.max(by1, q.y); }
        const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2, pen = toDoc(anchor.x, anchor.y), top = topsRef.current[clean.blockId] ?? 0;
        const d0 = Math.max(Math.hypot(pen.x - cx, pen.y - top - cy), 8 / zoomRef.current);
        snapInfo.current = { line: false, x: anchor.x, y: anchor.y, base: clean.pts, cx, cy, d0, scale: 1 };
      }
      flash(isLine ? "Linie geglättet · Stift weiterziehen ändert Winkel und Länge" : "Form geglättet · Stift zur Mitte oder nach außen bewegen ändert die Größe");
      schedule();
    }
  }
  /** Der Halte-Timer läuft nur neu an, wenn sich der Stift wirklich wegbewegt – Zittern beim Stillhalten setzt ihn nicht zurück. */
  const noteHoldPosition = (cx: number, cy: number) => {
    const a = holdAnchor.current;
    if (a && Math.hypot(cx - a.x, cy - a.y) <= HOLD_RADIUS) return;
    holdAnchor.current = { x: cx, y: cy }; holdAt.current = performance.now();
    armSmartHold();
  };

  const { tops, total } = useMemo(() => {
    const t: Record<string, number> = {};
    let y = 0;
    for (const b of blocks) { t[b.id] = y; y += b.height + b.gap; }
    return { tops: t, total: y };
  }, [blocks]);
  const topsRef = useRef(tops); topsRef.current = tops;
  const hasPdf = blocks.some((b) => b.kind === "pdf");
  useEffect(() => { if (!hasPdf) setPdfDeleteMode(false); }, [hasPdf]); // letzte PDF-Seite gelöscht → Modus aus
  // A4-Seitengrenzen (alle 1123 px, wie die Seiten des PDF-Exports) – auf allen Schreibflächen, auch in PDF-Notizen
  // (im eingefügten Platz und im freien Bereich), nie über PDF-Seiten. Abschaltbar in den Einstellungen.
  const pageBreaks = useMemo(() => {
    const out: number[] = [];
    // Je Papierabschnitt (Notizblatt bzw. Platz unter einer PDF-Seite) ab dessen Anfang gezählt – genau dort trennt auch der Druck
    for (const b of blocks) {
      const top = tops[b.id];
      const y0 = b.kind === "blank" ? top : top + b.height, y1 = top + b.height + (b.kind === "blank" ? 0 : b.gap);
      if (b.kind === "pdf" && b.gap <= MIN_GAP) continue;
      if (endless) continue; // Endlos-Papier: keine Seitengrenzen
      for (let y = y0 + pageH; y < y1 - 1; y += pageH) out.push(y);
    }
    return out;
  }, [blocks, tops, pageH, endless]);
  const blocksRef = useRef(blocks); blocksRef.current = blocks;
  useEffect(() => { // Seitenbeschriftungen einmal je PDF laden (für die Seitenliste)
    let alive = true;
    for (const id of new Set(blocks.map((b) => b.docId).filter(Boolean) as string[])) {
      const doc = docs.current.get(id);
      if (!doc || id in pageLabels) continue;
      doc.getPageLabels().then((labels: string[] | null) => { if (alive) setPageLabels((m) => ({ ...m, [id]: labels })); }, () => { if (alive) setPageLabels((m) => ({ ...m, [id]: null })); });
    }
    return () => { alive = false; };
  }, [blocks, pageLabels]);
  /** Seitenzahl wie im PDF gedruckt (Beschriftung), sonst die Seitennummer innerhalb der PDF-Datei – nie die Position in der Notiz */
  const pdfPageNo = (b: Block) => pageLabels[b.docId!]?.[b.pageNum! - 1]?.trim() || String(b.pageNum);
  const pdfPageLabel = (b: Block) => { const part = partOf(b); return pdfPageNo(b) + (part ? ` · ${part}` : ""); }; // geteilte Seite: „5 · oben“

  const paperAtY = (y: number): "pdf" | "blank" | "gap" => {
    for (const b of blocksRef.current) {
      const top = topsRef.current[b.id] ?? 0;
      if (y >= top && y < top + b.height) return b.kind;
      if (b.kind === "pdf" && y >= top + b.height && y < top + b.height + b.gap) return "gap";
    }
    return blocksRef.current.at(-1)?.kind ?? "blank";
  };
  /** Papierfarbe unter der Tinte (PDF immer weiß, Notizpapier je nach Dunkelmodus). */
  const paperColor = (paperKind: "pdf" | "blank" | "gap") => (paperKind === "pdf" || !paperDark ? "#ffffff" : "#111827");
  /** Tinte immer in echter Farbe; Notiz-Striche, die auf dem Papier kaum sichtbar wären, bekommen einen feinen Umriss (nur Anzeige/Export). */
  const strokeHalo = (s: Pick<Stroke, "color" | "art">, paperKind: "pdf" | "blank" | "gap") => inkHalo(s.color, paperColor(paperKind), s.art ? "art" : "note");

  const getScroller = useCallback(() => scRef.current, []);
  const offX = () => Math.max(0, ((scRef.current?.clientWidth ?? 0) - PAGE_W * zoomRef.current) / 2);

  /* ───── Speichern / Laden ───── */
  const save = useCallback(async () => {
    try { if ((window as unknown as { restoring?: boolean }).restoring) return true; await kvSet("note:" + noteId, { blocks: blocksRef.current, strokes: strokes.current, texts: textFields.current, images: imagesRef.current, stickies: stickiesRef.current, audio: audioRef.current, tpl: tplRef.current, ...(fmtRef.current ? { fmt: fmtRef.current } : {}), ...(fmtRef.current?.size === "Flaeche" ? { infW: infWRef.current } : {}) }); setSaved(loadWarn.current || "Gespeichert"); return true; }
    catch (err) {
      if (isQuotaError(err)) {
        setSaved("Speicher voll – NICHT gespeichert!");
        if (!quotaWarned) { quotaWarned = true; alert("Der Gerätespeicher ist voll. Diese Notiz konnte nicht gespeichert werden.\n\nBitte erst Platz schaffen (zum Beispiel ein Backup speichern und Dateien löschen)."); }
      } else setSaved("Speichern fehlgeschlagen");
      return false;
    }
  }, [noteId]);
  const markDirty = useCallback(() => { setSaved("Speichert …"); clearTimeout(timer.current); timer.current = setTimeout(save, 600); }, [save]);
  useEffect(() => { if (loaded.current) markDirty(); }, [blocks, tpl, fmt, infW, markDirty]);
  /** Unendliche Fläche: wer nahe am rechten Rand schreibt, bekommt automatisch mehr Platz nach rechts */
  const growRight = (x: number) => { if (fmtRef.current?.size === "Flaeche" && x > infWRef.current - 500) { const w = Math.ceil((x + 500) / FLAECHE_STEP) * FLAECHE_STEP; if (w > infWRef.current) { infWRef.current = w; setInfW(w); } } };
  useEffect(() => {
    let loadNote = "";
    (async () => {
      navigator.storage?.persist?.(); // verhindert, dass iPadOS/Browser die Daten selbständig löscht
      try {
        const st = await kvGet<{ infW?: number; blocks: Block[]; strokes: Stroke[]; texts?: TextField[]; images?: ImageItem[]; stickies?: Sticky[]; audio?: AudioClip[]; tpl?: Tpl; fmt?: PageFormat }>("note:" + noteId);
        if (st?.blocks?.length) {
          let unreadable = 0;
          for (const id of new Set(st.blocks.map((b) => b.docId).filter(Boolean) as string[])) {
            try { // eine unlesbare PDF darf die Notiz nicht blockieren: Striche und andere PDFs bleiben erhalten
              const stored = await kvGet<ArrayBuffer | Blob>("pdf:" + id);
              const bytes = stored instanceof Blob ? await stored.arrayBuffer() : stored?.slice(0);
              if (!bytes) throw new Error("PDF fehlt");
              const pw = await kvGet<string>("pdfpw:" + id).catch(() => undefined); // passwortgeschützte PDF: beim Import einmal eingegeben
              const opened = await openPdf(bytes, "PDF dieser Notiz", typeof pw === "string" ? pw : undefined);
              if (opened.password && opened.password !== pw) void kvSet("pdfpw:" + id, opened.password).catch(() => {});
              docs.current.set(id, opened.doc);
            } catch { unreadable++; }
          }
          if (unreadable) loadNote = unreadable === 1 ? "1 PDF konnte nicht gelesen werden – Notiz ohne diese PDF geladen" : `${unreadable} PDFs konnten nicht gelesen werden – Notiz ohne sie geladen`;
          if (typeof st.infW === "number" && st.infW >= FLAECHE_W0) setInfW(Math.round(st.infW));
          strokes.current = st.strokes; textFields.current = st.texts ?? []; imagesRef.current = Array.isArray(st.images) ? st.images : []; stickiesRef.current = Array.isArray(st.stickies) ? st.stickies : []; setAudioClips(Array.isArray(st.audio) ? st.audio : []); setBlocks(st.blocks); if (st.tpl) setTplState(st.tpl); if (isFormat(st.fmt)) setFmt(st.fmt);
        } else { // ganz neue Notiz: Format und Papier aus „Neue Notiz“ übernehmen
          const pf = takePendingFormat(noteId);
          if (pf) {
            const f: PageFormat = { size: pf.size, orient: pf.orient };
            setFmt(f); setTplState(pf.paper);
            if (f.orient === "quer" && f.size !== "Endlos") setBlocks([{ id: uid(), kind: "blank", height: pageHeightUnits(f) * 2, gap: 0 }]);
          }
        }
        await clipWrite; // laufende Schreibvorgänge zuerst abwarten
        if (clipSize() === 0) { // nur nach einem Neustart aus der DB laden; im Speicher ist sonst alles aktueller
          const c = await kvGet<typeof sharedClip>("clip");
          if (c && Array.isArray(c.strokes) && Array.isArray(c.texts)) { sharedClip.noteId = c.noteId ?? ""; sharedClip.strokes = c.strokes; sharedClip.texts = c.texts; sharedClip.images = Array.isArray(c.images) ? c.images : []; }
        }
        setClipCount(clipSize());
        loaded.current = true; setReady((n) => n + 1); loadWarn.current = loadNote; setSaved(loadNote || "Gespeichert");
      } catch {
        // Lesen nicht möglich: loaded bleibt false, damit nichts Leeres über die gespeicherte Notiz geschrieben wird
        setSaved("Notiz konnte nicht geladen werden – bitte App neu starten");
      }
    })();
    const flush = () => { if (document.visibilityState === "hidden") { clearTimeout(timer.current); if (loaded.current) save(); } };
    const flushNow = () => { clearTimeout(timer.current); if (loaded.current) save(); };
    const myFlush = async () => { clearTimeout(timer.current); return loaded.current ? save() : true; };
    flushActive = myFlush;
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flushNow);    // Fenster schließen (Windows/Tauri), Tab schließen
    window.addEventListener("beforeunload", flushNow);
    return () => {
      document.removeEventListener("visibilitychange", flush); window.removeEventListener("pagehide", flushNow); window.removeEventListener("beforeunload", flushNow);
      if (flushActive === myFlush) flushActive = null;
      clearTimeout(timer.current); if (loaded.current) save();
    };
  }, [save, noteId]);


  /* ───── Leseposition je Notiz: beim Wiederöffnen genau dort weitermachen, wo man aufgehört hat (Position + Zoom) ───── */
  const viewKey = "xnts-view:" + noteId;
  const viewRestored = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!readyN || viewRestored.current === noteId) return;
    const sc = scRef.current;
    if (!sc) return;
    viewRestored.current = noteId;
    let v: { x: number; y: number; z: number } | null = null;
    try { v = JSON.parse(localStorage.getItem(viewKey) ?? "null"); } catch { v = null; }
    if (!v || !Number.isFinite(v.y)) return;
    const z = clamp(Number.isFinite(v.z) ? v.z : zoomRef.current, MIN_Z, MAX_Z), x = Number.isFinite(v.x) ? v.x : 0;
    if (Math.abs(z - zoomRef.current) > 1e-4) { restoreScroll.current = { left: x * z, top: v.y * z }; zoomRef.current = z; setZoomState(z); }
    else { sc.scrollLeft = x * z; sc.scrollTop = v.y * z; schedule(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyN, noteId]);
  useEffect(() => {
    const sc = scRef.current;
    if (!sc) return;
    const noteKey = noteId;
    let t = 0;
    // Position beim Scrollen sofort im Speicher festhalten. Beim Wechsel zu einer anderen Notiz ist der Bildlauf schon die
    // neue (bzw. vom Browser gekürzte) Position – die darf NICHT unter der alten Notiz gespeichert werden (sonst landete man
    // beim Zurückkehren oben statt an der letzten Stelle).
    let last: { x: number; y: number; z: number } | null = null;
    const read = () => { if (viewRestored.current !== noteKey) return; const z = zoomRef.current; last = { x: sc.scrollLeft / z, y: sc.scrollTop / z, z }; };
    const store = () => { if (!last) return; try { localStorage.setItem(viewKey, JSON.stringify(last)); } catch { /* nur Komfort */ } };
    const later = () => { read(); clearTimeout(t); t = window.setTimeout(store, 250); };
    const flush = () => { clearTimeout(t); store(); };
    sc.addEventListener("scroll", later, { passive: true });
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => { flush(); sc.removeEventListener("scroll", later); window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", flush); };
  }, [viewKey]);

  /* ───── Verlauf (Undo/Redo über Snapshots; Striche sind unveränderlich) ───── */
  const snap = (): Snap => ({ strokes: strokes.current, blocks: blocksRef.current, texts: textFields.current, images: imagesRef.current, stickies: stickiesRef.current });
  const pushHist = (b: Snap) => { past.current.push(b); if (past.current.length > 300) past.current.shift(); future.current = []; markDirty(); };
  const apply = (s: Snap) => {
    const cl = blocksRef.current[blocksRef.current.length - 1], sl = s.blocks[s.blocks.length - 1];
    const bs = cl && sl && cl.id === sl.id ? s.blocks.map((b, i, a) => (i === a.length - 1 ? { ...b, height: Math.max(b.height, cl.height) } : b)) : s.blocks;
    strokes.current = s.strokes; textFields.current = s.texts; imagesRef.current = s.images ?? []; stickiesRef.current = s.stickies ?? stickiesRef.current; sel.current = new Set(); setSelImg(null); bump(); setBlocks(bs); markDirty(); schedule();
  };
  const undo = () => { const s = past.current.pop(); if (s) { future.current.push(snap()); apply(s); } };
  const redo = () => { const s = future.current.pop(); if (s) { past.current.push(snap()); apply(s); } };
  // Werte für die Knöpfe in der Hauptleiste (jede Änderung löst über markDirty/bump ohnehin ein Neuzeichnen aus)
  const canUndo = past.current.length > 0, canRedo = future.current.length > 0;

  /* ───── Zoom (Pinch, Strg+Mausrad/Touchpad, Buttons) ───── */
  const setZoom = useCallback((z: number, cx?: number, cy?: number) => {
    const sc = scRef.current!;
    z = clamp(z, MIN_Z, MAX_Z); cx ??= sc.clientWidth / 2; cy ??= sc.clientHeight / 2;
    const old = zoomRef.current, ox = Math.max(0, (sc.clientWidth - PAGE_W * old) / 2);
    anchor.current = { dx: (sc.scrollLeft + cx - ox) / old, dy: (sc.scrollTop + cy) / old, cx, cy };
    zoomRef.current = z; setZoomState(z);
  }, [PAGE_W]);
  useLayoutEffect(() => {
    const a = anchor.current, sc = scRef.current, rs = restoreScroll.current;
    if (rs && sc) { sc.scrollLeft = rs.left; sc.scrollTop = rs.top; restoreScroll.current = null; anchor.current = null; } // Handballen-Geste zurückgenommen
    else if (a && sc) { sc.scrollLeft = a.dx * zoom + offX() - a.cx; sc.scrollTop = a.dy * zoom - a.cy; anchor.current = null; }
    schedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);
  useEffect(() => {
    const sc = scRef.current!;
    // Touchpad-Pinch (Strg+Mausrad) liefert oft mehrere Ereignisse pro Bild: sammeln und höchstens einmal pro Bild zoomen
    let acc = 0, at = { x: 0, y: 0 }, frame = 0;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = sc.getBoundingClientRect();
      acc += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY; at = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0; const d = acc; acc = 0;
        flushSync(() => setZoom(zoomRef.current * Math.exp(-d * 0.01), at.x, at.y)); // Größe und Bildlauf im selben Bild
      });
    };
    sc.addEventListener("wheel", wheel, { passive: false });
    // iPad: Stift-Striche gegen „Scribble“ schützen – siehe Touch-Behandlung für iPad weiter unten
    return () => { sc.removeEventListener("wheel", wheel); cancelAnimationFrame(frame); };
  }, [setZoom]);

  /* ───── Zeichenebene (nur sichtbarer Ausschnitt) ───── */
  // Zero-Allocation: nur Zahlen und Indexschleifen, keine Arrays, Objekte oder Closures pro Aufruf
  const paint = (ctx: CanvasRenderingContext2D, s: Stroke, ox = 0, oy = 0, ink = s.color, taperStart = true, taperEnd = true, hlAlpha?: number) => {
    const top = (topsRef.current[s.blockId] ?? 0) + oy, hl = s.tool === "highlighter";
    const P = s.lineStyle === "wavy" && s.pts.length === 2 ? wavePts(s.pts[0], s.pts[1], s.size) : s.pts, n = P.length;
    const dash = dashFor(s.lineStyle);
    const kind = s.penKind, shaped = !!s.raw || n < 3 || P !== s.pts;
    // Breite je Stiftart: Kugelschreiber fast gleichmäßig, Füller nach Druck und Strichrichtung, Bleistift dünn
    const stF = (s.st ?? 50) / 50; // Stärke des Stifts: 1 = Standard
    const widthAt = (i: number, dx: number, dy: number) => {
      const w = inkWidth(kind, s.size, clamp(adjustPressure(P[i].p, pressureSensitivity) * (0.5 + stF / 2), 0.05, 1), dx, dy, shaped);
      return kind === "fountain" && !shaped ? w * fountainTaper(i, n, taperStart, taperEnd) : w;
    };
    ctx.save();
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = ctx.fillStyle = ink;
    if (s.tape) { // Tape: deckender Streifen in der Hintergrundfarbe, gerade Enden – darauf kann man weiterschreiben
      ctx.lineWidth = s.size; ctx.lineCap = "butt"; ctx.strokeStyle = s.color;
      ctx.beginPath(); ctx.moveTo(P[0].x + ox, top + P[0].y);
      if (n === 1) ctx.lineTo(P[0].x + ox + 0.1, top + P[0].y);
      else if (s.raw) for (let i = 1; i < n; i++) ctx.lineTo(P[i].x + ox, top + P[i].y);
      else { for (let i = 1; i < n - 1; i++) ctx.quadraticCurveTo(P[i].x + ox, top + P[i].y, (P[i].x + P[i + 1].x) / 2 + ox, top + (P[i].y + P[i + 1].y) / 2); ctx.lineTo(P[n - 1].x + ox, top + P[n - 1].y); }
      ctx.stroke(); ctx.restore(); return;
    }
    if (dash.length) ctx.setLineDash(dash);
    // hlAlpha = 1: Zeichnen in die eigene Marker-Ebene (Deckkraft + Mischmodus kommen dort von der Ebene, nicht je Strich)
    if (hl) { ctx.globalAlpha = (hlAlpha ?? HL_OPACITY_LIGHT) * clamp(0.4 + 0.6 * stF, 0.2, 1.6); ctx.lineWidth = s.size * 5; }
    const centerline = () => { // sichtbare Mittellinie als EIN Pfad (identisch zur Radierer-Geometrie curveAt)
      ctx.beginPath(); ctx.moveTo(P[0].x + ox, top + P[0].y);
      if (shaped) { for (let i = 1; i < n; i++) ctx.lineTo(P[i].x + ox, top + P[i].y); }
      else {
        for (let i = 1; i < n - 1; i++) ctx.quadraticCurveTo(P[i].x + ox, top + P[i].y, (P[i].x + P[i + 1].x) / 2 + ox, top + (P[i].y + P[i + 1].y) / 2);
        ctx.lineTo(P[n - 1].x + ox, top + P[n - 1].y);
      }
    };
    if (s.fill && n > 2) { // gefüllte Form (auch frei gezeichnete, per Lasso gefüllte Schleife): zarte Fläche in der Stiftfarbe unter dem Umriss
      ctx.save(); ctx.setLineDash([]); ctx.globalAlpha *= 0.22; ctx.beginPath(); ctx.moveTo(P[0].x + ox, top + P[0].y);
      for (let i = 1; i < n; i++) ctx.lineTo(P[i].x + ox, top + P[i].y);
      ctx.closePath(); ctx.fill(); ctx.restore();
    }
    if (kind === "pencil" && !hl) {
      // Bleistift: ein einziger Pfad mit Körnung. Früher wurde jedes Segment einzeln halbtransparent gezeichnet –
      // die überlappenden runden Enden ergaben die dunkle „Perlenkette“ entlang des Strichs.
      let sum = 0; for (let i = 0; i < n; i++) sum += adjustPressure(P[i].p, pressureSensitivity);
      const look = pencilLook(s.size, sum / n);
      ctx.globalAlpha = clamp(look.alpha * (0.35 + 0.65 * stF), 0.08, 1); ctx.lineWidth = look.width;
      ctx.strokeStyle = ctx.fillStyle = pencilGrain(ctx, ink);
      if (n === 1) { ctx.beginPath(); ctx.arc(P[0].x + ox, top + P[0].y, look.width / 2, 0, 7); ctx.fill(); }
      else { centerline(); ctx.stroke(); }
    } else if (n === 1) {
      // Punkt (i-Punkt, Komma, Dezimalpunkt): nie dünner als ein normaler Strich, auch bei leichtem Antippen
      ctx.beginPath(); ctx.arc(P[0].x + ox, top + P[0].y, (hl ? s.size * 5 : Math.max(widthAt(0, 0, 0), s.size * 0.9)) / 2, 0, 7); ctx.fill();
    } else if (hl) { // Textmarker: ein einziger Pfad, Kurve durch die Mittelpunkte (Kontrollpunkt = Messpunkt)
      // Runde Enden und runde Verbindungen: gleichmäßiges Band, Antippen ergibt einen runden Punkt in voller Breite,
      // Kreisen füllt sauber. Kleines Zittern beim Aufsetzen verschwindet von selbst im runden Ende.
      centerline(); ctx.stroke();
    } else if (dash.length) { // gestrichelt/gepunktet: ein Pfad mit gleichmäßiger Breite, damit das Muster ruhig bleibt
      ctx.lineWidth = inkWidth(kind, s.size, 0.5, 0, 0, true);
      centerline(); ctx.stroke();
    } else if (shaped) { // Formen und sehr kurze Striche: gerade Segmente, Ecken bleiben scharf
      for (let i = 1; i < n; i++) {
        ctx.lineWidth = widthAt(i, 0, 0);
        ctx.beginPath(); ctx.moveTo(P[i - 1].x + ox, top + P[i - 1].y); ctx.lineTo(P[i].x + ox, top + P[i].y); ctx.stroke();
      }
    } else {
      // Kugelschreiber/Füller: EIN gefüllter Umriss mit gleitender Breite (wie GoodNotes). Früher wurde jedes Segment einzeln
      // mit runden Kappen gezeichnet – an jedem Breitenwechsel saß ein kleiner Knubbel, der Strich wirkte unruhig und „billig“.
      const key = `${n}|${P[n - 1].x},${P[n - 1].y}|${kind}|${s.size}|${stF}|${pressureSensitivity}|${taperStart}|${taperEnd}`;
      let c = outlineCache.get(P);
      if (!c || c.key !== key) {
        const W = new Float64Array(n), A = new Float64Array(n);
        for (let i = 1; i < n; i++) A[i] = A[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
        // Ein- und Auslauf wie bei GoodNotes: der Strich setzt schmal an und läuft schmal aus (Füller deutlich, Kugelschreiber
        // leicht) statt mit dicken runden Enden zu beginnen und aufzuhören. Länge in Dokumenteinheiten → unabhängig vom Zoom.
        const fountain = kind === "fountain" && !shaped, ball = !shaped && kind !== "fountain";
        const taperLen = Math.min((fountain ? 4 : 2.2) * s.size + 2, A[n - 1] * 0.3), taperMin = fountain ? 0.28 : 0.55;
        for (let i = 0; i < n; i++) {
          // Richtung über mehrere Punkte (Füller-Feder): einzelne Mini-Segmente springen bei langsamen Zügen
          const da = Math.max(0, i - 3), db = Math.min(n - 1, i + 3);
          W[i] = inkWidth(kind, s.size, clamp(adjustPressure(P[i].p, pressureSensitivity) * (0.5 + stF / 2), 0.05, 1), P[db].x - P[da].x, P[db].y - P[da].y, shaped);
          if ((fountain || ball) && taperLen > 0) {
            const d = Math.min(taperStart ? A[i] : Infinity, taperEnd ? A[n - 1] - A[i] : Infinity) / taperLen;
            if (d < 1) { const e = d * d * (3 - 2 * d); W[i] *= taperMin + (1 - taperMin) * e; }
          }
        }
        // Breite in beide Richtungen beruhigen → keine sprunghaften Breitenwechsel
        for (let i = 1; i < n; i++) W[i] = W[i - 1] + (W[i] - W[i - 1]) * 0.35;
        for (let i = n - 2; i >= 0; i--) W[i] = W[i + 1] + (W[i] - W[i + 1]) * 0.35;
        const { left: Lf, right: Rt } = inkOutline(P, W);
        let minW = Infinity; for (let i = 0; i < n; i++) if (W[i] < minW) minW = W[i];
        const o = new Path2D(), m = new Path2D();
        o.moveTo(Lf[0], Lf[1]);
        for (let i = 1; i < n - 1; i++) o.quadraticCurveTo(Lf[i * 2], Lf[i * 2 + 1], (Lf[i * 2] + Lf[i * 2 + 2]) / 2, (Lf[i * 2 + 1] + Lf[i * 2 + 3]) / 2);
        o.lineTo(Lf[(n - 1) * 2], Lf[(n - 1) * 2 + 1]);
        o.lineTo(Rt[(n - 1) * 2], Rt[(n - 1) * 2 + 1]);
        for (let i = n - 2; i > 0; i--) o.quadraticCurveTo(Rt[i * 2], Rt[i * 2 + 1], (Rt[i * 2] + Rt[i * 2 - 2]) / 2, (Rt[i * 2 + 1] + Rt[i * 2 - 1]) / 2);
        o.lineTo(Rt[0], Rt[1]); o.closePath();
        m.moveTo(P[0].x, P[0].y);
        for (let i = 1; i < n - 1; i++) m.quadraticCurveTo(P[i].x, P[i].y, (P[i].x + P[i + 1].x) / 2, (P[i].y + P[i + 1].y) / 2);
        m.lineTo(P[n - 1].x, P[n - 1].y);
        c = { key, outline: o, mid: m, minW, w0: W[0], w1: W[n - 1] };
        outlineCache.set(P, c);
      }
      ctx.translate(ox, top);
      ctx.fill(c.outline);
      // Mittellinie in der schmalsten Breite darüber: schließt Falten des Umrisses in engen Kurven und an Ecken
      ctx.lineWidth = c.minW; ctx.stroke(c.mid);
      // runde Strichenden in ihrer echten Breite
      ctx.beginPath(); ctx.arc(P[0].x, P[0].y, c.w0 / 2, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(P[n - 1].x, P[n - 1].y, c.w1 / 2, 0, 7); ctx.fill();
    }
    ctx.restore();
  };
  /** Strich zeichnen; mit Umriss (Schatten ohne Versatz, zweimal für eine klare Kontur), wenn er sonst unsichtbar wäre. */
  const paintInk = (ctx: CanvasRenderingContext2D, s: Stroke, ox: number, oy: number, region: "pdf" | "blank" | "gap", taperStart = true, taperEnd = true) => {
    const halo = strokeHalo(s, region);
    if (!halo) { paint(ctx, s, ox, oy, s.color, taperStart, taperEnd); return; }
    const m = ctx.getTransform(), k = Math.hypot(m.a, m.b); // shadowBlur wirkt in Gerätepixeln, unabhängig von Zoom/Skalierung
    ctx.save(); ctx.shadowColor = halo; ctx.shadowOffsetX = ctx.shadowOffsetY = 0; ctx.shadowBlur = clamp(1.3 * k, 1.5, 7);
    paint(ctx, s, ox, oy, s.color, taperStart, taperEnd); paint(ctx, s, ox, oy, s.color, taperStart, taperEnd);
    ctx.restore();
  };
  const paintAdaptive = (ctx: CanvasRenderingContext2D, s: Stroke, ox = 0, oy = 0) => {
    // Textmarker behält seine kräftige Farbe; die Lesbarkeit kommt aus Transparenz + Ebene unter der Schrift.
    if (s.tool === "highlighter" || s.tape) { paint(ctx, s, ox, oy, s.color); return; }
    if (s.pts.length < 2) {
      const top = topsRef.current[s.blockId] ?? 0;
      paintInk(ctx, s, ox, oy, paperAtY(top + oy + (s.pts[0]?.y ?? 0)));
      return;
    }
    const top = topsRef.current[s.blockId] ?? 0;
    let run: Pt[] = [], runStart = 0, runEnd = 0, region: "pdf" | "blank" | "gap" | null = null;
    const flush = () => {
      if (!run.length || !region) return;
      paintInk(ctx, run.length === s.pts.length && runStart === 0 ? s : { ...s, pts: run }, ox, oy, region, runStart === 0, runEnd === s.pts.length - 1); // ganzer Strich auf einer Seite: Original behalten → Umriss aus dem Zwischenspeicher
    };
    for (let i = 0; i < s.pts.length; i++) {
      const p = s.pts[i], nextRegion = paperAtY(top + oy + p.y);
      if (region !== nextRegion) {
        if (run.length) {
          const last = run[run.length - 1];
          flush();
          run = [{ ...last }]; runStart = i - 1; runEnd = i - 1; // keep joins clean without treating the boundary as a stroke end
        }
        region = nextRegion;
      }
      run.push(p); runEnd = i;
    }
    flush();
  };
  const eraseR = () => 6 + eraserSize * 3; // eigene Radierergröße, unabhängig von der Stiftbreite
  const eraserPreviewUntil = useRef(0); // bis wann der Vorschau-Kreis nach einer Größenänderung angezeigt wird
  const previewShown = useRef(false); // steht der Vorschau-Kreis gerade auf der Zeichenebene?
  const draw = useCallback(() => {
    const cv = cvRef.current, sc = scRef.current;
    if (!cv || !sc) return;
    const lv = liveView.current, dpr = window.devicePixelRatio || 1, w = sc.clientWidth, h = sc.clientHeight, z = lv ? lv.z : zoomRef.current;
    // Die Zeichenebenen liegen IM Bildlaufinhalt (nicht mehr „sticky“) und ragen oben/unten/seitlich über den
    // sichtbaren Ausschnitt hinaus. Beim Scrollen (iPad: Systemscrollen mit Schwung auf der Grafikkarte) bewegt sich
    // die Tinte dadurch im selben Bild wie Papier und Raster – früher hinkte sie ein Bild hinterher und „schwamm“.
    const wrap = cv.parentElement as HTMLElement | null, areaW = Math.max(w, wrap?.clientWidth ?? w), areaH = Math.max(h, wrap?.clientHeight ?? h);
    const cw = Math.min(w + 2 * INK_OVERSCAN_X, areaW), ch = Math.min(h + 2 * INK_OVERSCAN_Y, areaH);
    const left = Math.round(clamp(sc.scrollLeft - INK_OVERSCAN_X, 0, areaW - cw)), top0 = Math.round(clamp(sc.scrollTop - INK_OVERSCAN_Y, 0, areaH - ch));
    const place = (c: HTMLCanvasElement) => {
      if (c.width !== Math.round(cw * dpr) || c.height !== Math.round(ch * dpr)) {
        c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr);
        c.style.width = cw + "px"; c.style.height = ch + "px";
      }
      const t = `translate3d(${left}px, ${top0}px, 0)`;
      if (c.style.transform !== t) c.style.transform = t;
    };
    // Bildschirm → Ebene: Ebenen-Pixel (u, v) entspricht der Ausschnitt-Position (u + left − scrollLeft, v + top − scrollTop)
    const shiftX = sc.scrollLeft - left, shiftY = sc.scrollTop - top0;
    const viewKey = `${Math.round(cw * dpr)}x${Math.round(ch * dpr)}|${left},${top0}|${sc.scrollLeft},${sc.scrollTop}|${z}|${offX()}|${paperDark}|${tool}`;
    const fastErase = eraseFast.current && !lv && !cur.current && !xf.current && !drag.current && !sel.current.size && !paperDark && !lasso.current
      && lastFullKey.current === viewKey && lastFullBlocks.current === blocksRef.current && cv.width === Math.round(cw * dpr) && performance.now() >= eraserPreviewUntil.current
      && !previewShown.current; // steht noch ein Vorschau-Kreis auf der Ebene, erst einmal komplett neu zeichnen (sonst blieb er als zweiter Kreis stehen)
    eraseFast.current = false;
    if (fastErase) {
      const r = eraseR(), pad = 3 / z, hv = (tool === "eraser" || eraserHover.current) ? hover.current : null;
      const rects = [eraseDirty.current, ringRect.current, hv ? { x0: hv.x - r, y0: hv.y - r, x1: hv.x + r, y1: hv.y + r } : null].filter(Boolean) as { x0: number; y0: number; x1: number; y1: number }[];
      eraseDirty.current = null;
      if (!rects.length) return;
      const R = { x0: Math.min(...rects.map((q) => q.x0)) - pad, y0: Math.min(...rects.map((q) => q.y0)) - pad, x1: Math.max(...rects.map((q) => q.x1)) + pad, y1: Math.max(...rects.map((q) => q.y1)) + pad };
      const prep = (c: CanvasRenderingContext2D) => {
        c.setTransform(dpr, 0, 0, dpr, 0, 0); c.translate(shiftX, shiftY); c.translate(offX() - sc.scrollLeft, -sc.scrollTop); c.scale(z, z);
        c.save(); c.beginPath(); c.rect(R.x0, R.y0, R.x1 - R.x0, R.y1 - R.y0); c.clip(); c.clearRect(R.x0, R.y0, R.x1 - R.x0, R.y1 - R.y0);
      };
      const ctx = cv.getContext("2d")!, hl = hlLightRef.current?.getContext("2d") ?? null;
      prep(ctx); if (hl) prep(hl);
      const near = (s: Stroke) => {
        const t = topsRef.current[s.blockId];
        if (t === undefined) return false;
        const bb = bbox(s), m = s.tape ? s.size : s.tool === "highlighter" ? s.size * 2.5 : s.size * 2;
        return !(t + bb.y1 + m < R.y0 || t + bb.y0 - m > R.y1 || bb.x1 + m < R.x0 || bb.x0 - m > R.x1);
      };
      const one = (s: Stroke) => { if (!near(s)) return; if (s.tool === "highlighter") { if (hl) paint(hl, s, 0, 0, s.color, true, true, 1); } else paintAdaptive(ctx, s); };
      strokes.current.forEach(one);
      ctx.restore(); hl?.restore();
      if (hv) { ctx.setLineDash([]); ctx.fillStyle = "rgba(100,116,139,.08)"; ctx.strokeStyle = "rgba(100,116,139,.9)"; ctx.lineWidth = 1 / z; ctx.beginPath(); ctx.arc(hv.x, hv.y, r, 0, 7); ctx.fill(); ctx.stroke(); ringRect.current = { x0: hv.x - r - 2 / z, y0: hv.y - r - 2 / z, x1: hv.x + r + 2 / z, y1: hv.y + r + 2 / z }; }
      else ringRect.current = null;
      return;
    }
    eraseDirty.current = null;
    inkOrigin.current = { left, top: top0 };
    inkView.current = { left, top: top0, w: cw, h: ch, ox: lv ? lv.x + sc.scrollLeft : offX(), oy: lv ? lv.y + sc.scrollTop : 0, z, at: performance.now(), ms: inkView.current.ms };
    place(cv);
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.translate(shiftX, shiftY);
    if (lv) ctx.translate(lv.x, lv.y); else ctx.translate(offX() - sc.scrollLeft, -sc.scrollTop);
    ctx.scale(z, z);
    const vt = lv ? -lv.y : sc.scrollTop, v0 = (vt - INK_OVERSCAN_Y) / z - 40, v1 = (vt + h + INK_OVERSCAN_Y) / z + 40;
    // Während ein Strich entsteht, ändern sich nur dessen Punkte: die fertigen Striche kommen dann aus dem Zwischenspeicher
    const cache = inkCache.current, live = cur.current;
    const cacheable = !!live && live.tool !== "highlighter" && !lv && !xf.current && !drag.current;
    const cacheKey = cacheable ? `${cv.width}x${cv.height}|${left},${top0}|${sc.scrollLeft},${sc.scrollTop}|${z}|${offX()}|${paperDark}` : "";
    const fromCache = cacheable && !!cache.canvas && cache.key === cacheKey && cache.strokes === strokes.current && cache.blocks === blocksRef.current;
    if (!cacheable) { cache.key = ""; cache.strokes = null; }
    // Textmarker liegen auf EIGENEN Ebenen-Canvases UNTER der Handschrift-Ebene (z-Index) und werden per CSS-Mischmodus
    // mit Papier, PDF und Textfeldern verrechnet: „multiply“ auf hellem Papier (dunkle Schrift bleibt schwarz),
    // „screen“ auf dunklem Papier im Dunkelmodus (weiße Schrift bleibt weiß). Die Striche werden deckend in die Ebene
    // gezeichnet, die Deckkraft (~38–45 %) trägt die Ebene → überlappende Markerstriche dunkeln sich nicht auf.
    const layers: [HTMLCanvasElement | null, "light" | "dark"][] = [[hlLightRef.current, "light"], [hlDarkRef.current, "dark"]];
    const hlCtx: (CanvasRenderingContext2D | null)[] = fromCache ? [null, null] : layers.map(([lc, region]) => { // aus dem Zwischenspeicher: Marker-Ebenen bleiben unverändert stehen
      if (!lc) return null;
      place(lc);
      const c = lc.getContext("2d")!;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, cw, ch);
      if (region === "dark" && !paperDark) return null; // im Hellmodus ist alles Papier hell → nur die multiply-Ebene
      c.translate(shiftX, shiftY);
      if (lv) c.translate(lv.x, lv.y); else c.translate(offX() - sc.scrollLeft, -sc.scrollTop);
      c.scale(z, z);
      if (paperDark) { // Dunkelmodus: PDF-Seiten bleiben weiß (multiply), Notizpapier ist dunkel (screen) → je Ebene beschneiden
        const clip = new Path2D();
        let any = false;
        for (const b of blocksRef.current) {
          const t = topsRef.current[b.id] ?? 0;
          if (b.kind === "pdf" && region === "light") { clip.rect(-PAGE_W, t, PAGE_W * 3, b.height); any = true; }
          if (region === "dark") {
            if (b.kind === "pdf") { if (b.gap > 0) { clip.rect(-PAGE_W, t + b.height, PAGE_W * 3, b.gap); any = true; } }
            else { clip.rect(-PAGE_W, t, PAGE_W * 3, b.height + b.gap); any = true; }
          }
        }
        if (!any) return null;
        c.clip(clip);
      }
      return c;
    });
    const paintHl = (s: Stroke, ox = 0, oy = 0) => { for (const c of hlCtx) if (c) paint(c, s, ox, oy, s.color, true, true, 1); };
    if (fromCache) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(cache.canvas!, 0, 0); ctx.restore(); }
    else for (const s of strokes.current) {
      const hl = s.tool === "highlighter";
      const top = topsRef.current[s.blockId] ?? 0, bb = bbox(s), isSel = sel.current.has(s.id);
      const oy = isSel ? dragOff.current.y : 0;
      if (isSel && xf.current) { const t = xformStroke(s, xf.current); if (hl) paintHl(t); else paintAdaptive(ctx, t); continue; }
      const bleed = hl ? s.size * 2.5 : 0; // dicke Marker bleiben auch am Anschnittrand sichtbar
      if (top + bb.y1 + oy + bleed < v0 || top + bb.y0 + oy - bleed > v1) continue;
      if (hl) paintHl(s, isSel ? dragOff.current.x : 0, oy); else paintAdaptive(ctx, s, isSel ? dragOff.current.x : 0, oy);
    }
    if (cacheable && !fromCache) { // Stand ohne den laufenden Strich merken (Kopie auf der Grafikkarte)
      const cc = cache.canvas ?? (cache.canvas = document.createElement("canvas"));
      if (cc.width !== cv.width || cc.height !== cv.height) { cc.width = cv.width; cc.height = cv.height; }
      const k = cc.getContext("2d")!;
      k.setTransform(1, 0, 0, 1, 0, 0); k.clearRect(0, 0, cc.width, cc.height); k.drawImage(cv, 0, 0);
      cache.key = cacheKey; cache.strokes = strokes.current; cache.blocks = blocksRef.current;
    }
    if (live) {
      // Vorhergesagte Stiftpunkte (Pointer Events: getPredictedEvents) nur anzeigen – das verkürzt den sichtbaren Abstand
      // zwischen Stiftspitze und Tinte. Gespeichert wird ausschließlich, was der Stift wirklich gezeichnet hat.
      // Live dieselbe Glättung wie beim Speichern; die Stiftspitze (letzter Punkt) bleibt exakt am Stift
      const base = !live.raw && !live.tape && !snapInfo.current ? inkFinish(live.pts, true) : live.pts;
      const pred = predicted.current, withPred = pred && pred.length && live.tool === "pen" && !snapInfo.current ? base.concat(pred) : base;
      const shown = withPred === live.pts ? live : { ...live, pts: withPred };
      if (shown.tool === "highlighter") paintHl(shown);
      else if (performance.now() < snapPulseUntil.current) { ctx.save(); ctx.shadowColor = "rgba(87,56,223,.55)"; ctx.shadowBlur = 14; paintAdaptive(ctx, shown); ctx.restore(); }
      else paintAdaptive(ctx, shown);
    }
    for (const t of textFields.current) if (sel.current.has(t.id)) {
      const r = textRect(liveText(t));
      ctx.save(); ctx.setLineDash([]); ctx.fillStyle = "rgba(37,99,235,.10)"; ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 1.2 / z;
      ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0); ctx.strokeRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
      ctx.restore();
    }
    ctx.save();
    ctx.lineWidth = 1.2 / z; ctx.strokeStyle = "#2563eb";
    if (lasso.current && lasso.current.length > 1) {
      ctx.setLineDash([6 / z, 4 / z]); ctx.beginPath();
      lasso.current.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
    }
    const bb = selBox();
    if (bb) { ctx.setLineDash([6 / z, 4 / z]); ctx.fillStyle = "rgba(37,99,235,.06)"; ctx.fillRect(bb.x0, bb.y0, bb.x1 - bb.x0, bb.y1 - bb.y0); ctx.strokeRect(bb.x0, bb.y0, bb.x1 - bb.x0, bb.y1 - bb.y0); }
    if (bb && tool === "lasso") { // Anfasser: 4 Ecken (Skalieren) + Kreis 22 px über der Mitte (Drehen)
      const hs = 10 / z, hp = handlePts(bb);
      ctx.setLineDash([]); ctx.fillStyle = "#fff"; ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 1.5 / z;
      ctx.beginPath(); ctx.moveTo((bb.x0 + bb.x1) / 2, bb.y0); ctx.lineTo(hp.rot.x, hp.rot.y); ctx.stroke();
      const el = !xf.current && !drag.current ? editableLine() : null;
      if (!el) hp.corners.forEach((c) => { ctx.fillRect(c.x - hs / 2, c.y - hs / 2, hs, hs); ctx.strokeRect(c.x - hs / 2, c.y - hs / 2, hs, hs); }); // bei einer Linie ersetzen die Endpunkte die Eckgriffe
      ctx.beginPath(); ctx.arc(hp.rot.x, hp.rot.y, hs * 0.85, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(hp.rot.x, hp.rot.y, hs * 0.42, -2.4, 1.6); ctx.stroke(); // Drehsymbol ↻
      if (xf.current?.mode === "rotate") {
        let deg = Math.round((-xf.current.rot * 180) / Math.PI) % 360; if (deg > 180) deg -= 360; if (deg <= -180) deg += 360;
        angleTag(ctx, hp.rot.x, hp.rot.y - 20 / z, `${deg > 0 ? "+" : ""}${deg}°`, z);
      }
      if (el) { // Endpunktgriffe: Ziehen ändert Winkel und Länge der Linie
        ctx.save(); ctx.setLineDash([]);
        for (const p of [el.a, el.b]) {
          ctx.beginPath(); ctx.arc(p.x, p.y, 9 / z, 0, 7); ctx.fillStyle = "#fff"; ctx.fill(); ctx.lineWidth = 2.5 / z; ctx.strokeStyle = "#5738df"; ctx.stroke();
          ctx.beginPath(); ctx.arc(p.x, p.y, 3.5 / z, 0, 7); ctx.fillStyle = "#5738df"; ctx.fill();
        }
        const label = `${lineAngleDegrees(el.a, el.b)}°${endDrag.current?.snapped ? " · Raster" : ""}`;
        angleTag(ctx, (el.a.x + el.b.x) / 2, (el.a.y + el.b.y) / 2 - 18 / z, label, z);
        ctx.restore();
      }
    }
    // Genau EIN Radierer-Kreis: unter der Stiftspitze (schwebend oder radierend) – oder, nur direkt nach einer Größenänderung
    // und solange der Stift nicht über der Fläche ist, als Vorschau in der Bildmitte. Radius = echter Radierbereich (Seiten-
    // einheiten, mit dem Zoom skaliert), Linie 1 Bildschirm-px.
    const ringAt = (tool === "eraser" || eraserHover.current) ? hover.current : null;
    const previewOn = !ringAt && tool === "eraser" && performance.now() < eraserPreviewUntil.current;
    const ringC = ringAt ?? (previewOn ? { x: ((lv ? -lv.x : sc.scrollLeft - offX()) + w / 2) / z, y: (vt + h / 2) / z } : null);
    if (ringC) { ctx.setLineDash([]); ctx.fillStyle = "rgba(100,116,139,.08)"; ctx.strokeStyle = "rgba(100,116,139,.9)"; ctx.lineWidth = 1 / z; ctx.beginPath(); ctx.arc(ringC.x, ringC.y, eraseR(), 0, 7); ctx.fill(); ctx.stroke(); }
    previewShown.current = previewOn;
    ringRect.current = (tool === "eraser" || eraserHover.current) && hover.current ? { x0: hover.current.x - eraseR() - 2 / z, y0: hover.current.y - eraseR() - 2 / z, x1: hover.current.x + eraseR() + 2 / z, y1: hover.current.y + eraseR() + 2 / z } : null;
    ctx.restore();
    lastFullKey.current = viewKey; lastFullBlocks.current = blocksRef.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, size, paperDark, pressureSensitivity, eraserSize, PAGE_W]); // PAGE_W: Unendliche Fläche ist breiter (sonst stimmte der Versatz nach dem Laden nicht)
  const schedule = useCallback(() => {
    if (raf.current) return; // Scrollereignisse bündeln, damit der Marker-Canvas nicht zwischen Frames leer bleibt
    raf.current = requestAnimationFrame(() => { raf.current = 0; draw(); });
  }, [draw]);
  useEffect(schedule, [blocks, tool, size, paperDark, schedule]);
  /** Bildlauf: Die Zeichenebene liegt im Inhalt und wandert von selbst mit. Neu zeichnen erst, wenn der Rand der Ebene näher als 180 px kommt. */
  const followScroll = useCallback(() => {
    const sc = scRef.current, iv = inkView.current, wrap = cvRef.current?.parentElement;
    if (sc && wrap && !liveView.current && !cur.current && iv.w > 0 && iv.z === zoomRef.current && iv.oy === 0 && Math.abs(iv.ox - offX()) < 0.01) {
      const l = sc.scrollLeft, t = sc.scrollTop, W = Math.max(sc.clientWidth, wrap.clientWidth), H = Math.max(sc.clientHeight, wrap.clientHeight);
      if (iv.left <= Math.max(0, l - 24) && iv.left + iv.w >= Math.min(W, l + sc.clientWidth + 24) - 1
        && iv.top <= Math.max(0, t - 180) && iv.top + iv.h >= Math.min(H, t + sc.clientHeight + 180) - 1) return;
    }
    schedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedule]);
  // Radierergröße geändert (Punkte oder Schieberegler): Kreis sofort in Echtzeit zeigen, nach 1,2 s wieder ausblenden
  const eraserSizeMounted = useRef(false);
  useEffect(() => {
    if (!eraserSizeMounted.current) { eraserSizeMounted.current = true; return; }
    if (raf.current) { cancelAnimationFrame(raf.current); raf.current = 0; } // ein noch wartendes Bild würde mit der alten Größe zeichnen
    eraserPreviewUntil.current = performance.now() + 1200; schedule();
    const t = window.setTimeout(schedule, 1250);
    return () => window.clearTimeout(t);
    // nur bei echter Größenänderung – früher hing der Effekt auch an `schedule` und zeigte den Kreis bei jedem Werkzeugwechsel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eraserSize]);
  useEffect(() => {
    const sc = scRef.current!, ro = new ResizeObserver(schedule);
    ro.observe(sc); sc.addEventListener("scroll", followScroll, { passive: true });
    return () => { ro.disconnect(); sc.removeEventListener("scroll", followScroll); };
  }, [schedule, followScroll]);

  /* ───── Hilfsfunktionen ───── */
  const absPts = (s: Stroke) => s.pts.map((p) => ({ x: p.x, y: (topsRef.current[s.blockId] ?? 0) + p.y }));
  /** Genau eine gerade Linie ausgewählt (keine Textfelder)? Dann gibt es Endpunktgriffe. */
  const editableLine = () => {
    if (sel.current.size !== 1) return null;
    const s = strokes.current.find((x) => sel.current.has(x.id));
    const ends = s ? lineEnds(s) : null;
    if (!s || !ends) return null;
    const top = topsRef.current[s.blockId] ?? 0, o = dragOff.current;
    return { stroke: s, a: { x: ends.a.x + o.x, y: ends.a.y + top + o.y }, b: { x: ends.b.x + o.x, y: ends.b.y + top + o.y } };
  };
  function selBox() {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;
    for (const s of strokes.current) if (sel.current.has(s.id))
      for (const q of absPts(s)) { const p = xfPt(q); n++; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    for (const t of textFields.current) if (sel.current.has(t.id)) {
      const r = textRect(liveText(t));
      n++; x0 = Math.min(x0, r.x0); y0 = Math.min(y0, r.y0); x1 = Math.max(x1, r.x1); y1 = Math.max(y1, r.y1);
    }
    for (const im0 of imagesRef.current) if (sel.current.has(im0.id)) {
      const im = liveImage(im0), t = topsRef.current[im.blockId] ?? 0;
      n++; x0 = Math.min(x0, im.x); y0 = Math.min(y0, t + im.y); x1 = Math.max(x1, im.x + im.w); y1 = Math.max(y1, t + im.y + im.h);
    }
    return n ? { x0: x0 - 8, y0: y0 - 8, x1: x1 + 8, y1: y1 + 8 } : null;
  }
  function xfPt(p: { x: number; y: number }) { // Live-Transformation (Skalieren/Drehen um Pivot) + Verschiebung
    const t = xf.current, c = t ? Math.cos(t.rot) : 1, n = t ? Math.sin(t.rot) : 0, k = t ? t.s : 1, px = t ? t.px : 0, py = t ? t.py : 0;
    const ax = p.x - px, ay = p.y - py;
    return { x: px + k * (c * ax - n * ay) + dragOff.current.x, y: py + k * (n * ax + c * ay) + dragOff.current.y };
  }
  const blockAt = (y: number) => {
    const bs = blocksRef.current;
    for (const b of bs) if (y < topsRef.current[b.id] + b.height + b.gap) return b;
    return bs[bs.length - 1];
  };
  // Seitenliste: welche Seite gerade auf dem Bildschirm ist (wird hervorgehoben und zeigt ihre Aktionen)
  const [activeBlock, setActiveBlock] = useState<string | null>(null);
  useEffect(() => {
    const sc = scRef.current;
    if (!sc) return;
    let raf = 0;
    const update = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setActiveBlock(blockAt((sc.scrollTop + sc.clientHeight * 0.4) / zoomRef.current)?.id ?? null)); };
    update();
    sc.addEventListener("scroll", update, { passive: true });
    return () => { cancelAnimationFrame(raf); sc.removeEventListener("scroll", update); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocks, zoom]);
  useEffect(() => { document.querySelector(".notiz-page-sidebar .is-active")?.scrollIntoView({ block: "nearest" }); }, [activeBlock]);
  /**
   * Seitenliste „＋“: Schreibplatz direkt unter dieser PDF-Seite – in kleinen Schritten (wie ＋ am Griff), nicht als feste A4-Seite.
   * Viele PDF-Seiten sind kleiner als A4; ein ganzes Blatt wäre fast immer zu viel. Feinjustieren am Griff ⇕ (größer und kleiner).
   */
  const addSpaceUnder = (b: Block) => {
    const s0 = snap(), y = (topsRef.current[b.id] ?? 0) + b.height + Math.max(b.gap, MIN_GAP) - MIN_GAP;
    setBlocks((list) => list.map((x) => (x.id === b.id ? { ...x, gap: Math.max(x.gap, MIN_GAP) + SPACE_STEP } : x)));
    pushHist(s0);
    scRef.current?.scrollTo({ top: Math.max(0, (y - 60) * zoomRef.current), behavior: "smooth" });
    flash(`Platz unter Seite ${pdfPageLabel(b)} eingefügt · nochmal ＋ = mehr · Griff ⇕ ziehen = genau anpassen`);
  };
  /** Alles innerhalb einer Lasso-Schleife auswählen (Striche zu mehr als der Hälfte, Textfelder ganz, Bilder mit Mitte/3 Ecken) */
  const selectInPoly = (poly: { x: number; y: number }[]) => {
    const hitS = strokes.current.filter((s) => { const a = absPts(s); return a.filter((p) => inPoly(p, poly)).length > a.length / 2; }).map((s) => s.id);
    const hitT = textFields.current.filter((t) => { // Textfeld gilt als erfasst, wenn alle 4 Ecken seiner Box im Lasso liegen
      const r = textRect(t);
      return [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }].every((c) => inPoly(c, poly));
    }).map((t) => t.id);
    // Bilder: erfasst, wenn die Mitte oder mindestens drei Ecken im Lasso liegen
    const hitI = imagesRef.current.filter((im) => {
      const t = topsRef.current[im.blockId] ?? 0, cs = [{ x: im.x, y: t + im.y }, { x: im.x + im.w, y: t + im.y }, { x: im.x + im.w, y: t + im.y + im.h }, { x: im.x, y: t + im.y + im.h }];
      return inPoly({ x: im.x + im.w / 2, y: t + im.y + im.h / 2 }, poly) || cs.filter((c) => inPoly(c, poly)).length >= 3;
    }).map((im) => im.id);
    if (!hitS.length && !hitT.length && hitI.length === 1) { // genau ein Bild umfahren: mit eigenen Eckgriffen auswählen
      sel.current = new Set(); setSelImg(hitI[0]);
    } else sel.current = new Set([...hitS, ...hitT, ...hitI]);
  };
  const isAnchoredId = (id: string) => !!(strokes.current.find((x) => x.id === id)?.anchor || imagesRef.current.find((x) => x.id === id)?.anchor);
  const selHasAnchor = () => [...sel.current].some(isAnchoredId);
  const inPoly = (pt: { x: number; y: number }, poly: { x: number; y: number }[]) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
      if (poly[i].y > pt.y !== poly[j].y > pt.y && pt.x < ((poly[j].x - poly[i].x) * (pt.y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) c = !c;
    return c;
  };
  const toDoc = (cx: number, cy: number) => {
    const sc = scRef.current!, r = sc.getBoundingClientRect(), z = zoomRef.current;
    return { x: (cx - r.left + sc.scrollLeft - offX()) / z, y: (cy - r.top + sc.scrollTop) / z };
  };
  const growTail = (absY: number) => {
    const last = blocksRef.current[blocksRef.current.length - 1];
    if (last.kind === "blank" && absY > topsRef.current[last.id] + last.height - 500)
      setBlocks((bs) => bs.map((b) => (b.id === last.id ? { ...b, height: b.height + TAIL_GROW } : b)));
  };
  // Verschieben + Neuzuordnung: Block = der, in dem der MITTELPUNKT der Bounding Box landet
  const moved = (s: Stroke, dx: number, dy: number): Stroke => {
    const top = topsRef.current[s.blockId] ?? 0;
    const abs = s.pts.map((p) => ({ ...p, x: p.x + dx, y: top + p.y + dy }));
    let y0 = 1e9, y1 = -1e9;
    for (const p of abs) { y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const nb = blockAt((y0 + y1) / 2), nt = topsRef.current[nb.id];
    return { ...s, blockId: nb.id, pts: abs.map((p) => ({ ...p, y: p.y - nt })) };
  };
  const movedText = (t: TextField, dx: number, dy: number): TextField => {
    const top = topsRef.current[t.blockId] ?? 0, h = textH(t), absY = top + t.y + dy;
    const nb = blockAt(absY + h / 2), nt = topsRef.current[nb.id];
    return { ...t, blockId: nb.id, x: t.x + dx, y: absY - nt, height: h };
  };
  const textRect = (t: TextField) => { const top = topsRef.current[t.blockId] ?? 0; return { x0: t.x, y0: top + t.y, x1: t.x + t.width, y1: top + t.y + textH(t) }; };
  // Textfelder bleiben beim Drehen waagerecht: Mittelpunkt wandert auf der Kreisbahn, Breite/Höhe/Schrift skalieren
  const xformText = (t: TextField, k: XF, dx = 0, dy = 0): TextField => {
    const top = topsRef.current[t.blockId] ?? 0, h0 = textH(t), c = Math.cos(k.rot), n = Math.sin(k.rot);
    const ax = t.x + t.width / 2 - k.px, ay = top + t.y + h0 / 2 - k.py;
    const cx = k.px + k.s * (c * ax - n * ay) + dx, cy = k.py + k.s * (n * ax + c * ay) + dy;
    const w = t.width * k.s, h = h0 * k.s;
    return { ...t, x: cx - w / 2, y: cy - h / 2 - top, width: w, height: h, fontSize: t.fontSize * k.s };
  };
  const liveText = (t: TextField): TextField =>
    sel.current.has(t.id) && (xf.current || dragOff.current.x || dragOff.current.y) ? xformText(t, xf.current ?? IDENT, dragOff.current.x, dragOff.current.y) : t;
  // Bilder in einer gemischten Lasso-Auswahl: wie Textfelder – Mittelpunkt wandert mit, Größe skaliert, das Bild selbst dreht nicht
  const xformImage = (im: ImageItem, k: XF, dx = 0, dy = 0): ImageItem => {
    const top = topsRef.current[im.blockId] ?? 0, c = Math.cos(k.rot), n = Math.sin(k.rot);
    const ax = im.x + im.w / 2 - k.px, ay = top + im.y + im.h / 2 - k.py;
    const cx = k.px + k.s * (c * ax - n * ay) + dx, cy = k.py + k.s * (n * ax + c * ay) + dy;
    const w = Math.max(16, im.w * k.s), h = (w * im.h) / im.w;
    return { ...im, x: cx - w / 2, y: cy - h / 2 - top, w, h };
  };
  const liveImage = (im: ImageItem): ImageItem =>
    sel.current.has(im.id) && (xf.current || dragOff.current.x || dragOff.current.y) ? xformImage(im, xf.current ?? IDENT, dragOff.current.x, dragOff.current.y) : im;
  const anchoredImage = (im: ImageItem): ImageItem => { // nach dem Verschieben: Block = der, in dem die Bildmitte liegt
    const abs = (topsRef.current[im.blockId] ?? 0) + im.y, b = blockAt(abs + im.h / 2);
    growTail(abs + im.h);
    return { ...im, blockId: b.id, y: abs - (topsRef.current[b.id] ?? 0) };
  };

  const buildShape = (d: { x: number; y: number }, snapAngle = false) => {
    const a = shapeA.current!, b = blockAt(a.y), top = topsRef.current[b.id];
    // Werkzeug „Linie/Pfeil“: eigene Art, Breite und Farbe – unabhängig vom Stift
    const lineTool = gTool.current === "line";
    const base: Shape = lineTool ? "line" : shapeKind, style = lineTool ? lineToolStyle : lineStyle;
    if (snapAngle && (base === "line" || base === "arrow")) d = snapToAngle(a, d, 15);
    const kind = base === "line" && hasArrow(style) ? "arrow" : base;
    const fill = !lineTool && shapeFill && kind !== "line" && kind !== "arrow" && kind !== "axes";
    cur.current = { id: cur.current?.id ?? uid(), blockId: b.id, tool: !lineTool && activePen.kind === "marker" ? "highlighter" : "pen", ...artFlag, color: lineTool ? lineColor : color, size: lineTool ? lineSize : size, penKind: lineTool ? "ballpoint" : activePen.kind, lineStyle: style, pts: shapePts(kind, a, d, lineTool ? lineSize : size).map((p) => ({ ...p, y: p.y - top })), raw: true, ...(fill ? { fill: true } : {}) };
    growTail(d.y);
  };

  /* ───── Lasso-Transformation ───── */
  const handlePts = (bb: { x0: number; y0: number; x1: number; y1: number }) => ({
    corners: [{ x: bb.x0, y: bb.y0 }, { x: bb.x1, y: bb.y0 }, { x: bb.x1, y: bb.y1 }, { x: bb.x0, y: bb.y1 }],
    rot: { x: (bb.x0 + bb.x1) / 2, y: bb.y0 - 22 / zoomRef.current },
  });
  const handleAt = (bb: { x0: number; y0: number; x1: number; y1: number }, d: { x: number; y: number }) => {
    const hp = handlePts(bb), r = 14 / zoomRef.current;
    if (Math.hypot(d.x - hp.rot.x, d.y - hp.rot.y) < r) return { kind: "rotate" as const, i: 0, corners: hp.corners };
    const i = hp.corners.findIndex((c) => Math.hypot(d.x - c.x, d.y - c.y) < r);
    return i >= 0 ? { kind: "scale" as const, i, corners: hp.corners } : null;
  };
  const xformStroke = (s: Stroke, t: XF): Stroke => { // Rotationsmatrix + Skalierung um den Pivot; y bleibt relativ zum alten Block
    const top = topsRef.current[s.blockId] ?? 0, c = Math.cos(t.rot), n = Math.sin(t.rot);
    return { ...s, size: s.size * t.s, pts: s.pts.map((p) => { const ax = p.x - t.px, ay = top + p.y - t.py; return { ...p, x: t.px + t.s * (c * ax - n * ay), y: t.py + t.s * (n * ax + c * ay) - top }; }) };
  };

  /* ───── Textfelder ───── */
  const editText = (id: string, patch: Partial<TextField>) => { textFields.current = textFields.current.map((t) => (t.id === id ? { ...t, ...patch } : t)); bump(); markDirty(); };
  const finishText = () => {
    const cleaned = textFields.current.filter((t) => t.text.trim());
    if (cleaned.length !== textFields.current.length) textFields.current = cleaned;
    const b = textBefore.current;
    if (textFields.current.length !== b.texts.length || textFields.current.some((t, i) => t !== b.texts[i])) pushHist(b);
    bump();
  };
  /** Funktionsfenster am Kopf verschieben („move“) oder an der Ecke unten rechts vergrößern („resize“) – in Seiteneinheiten, also mit dem Zoom skaliert. */
  const plotDefaultW = (tf: TextField) => Math.min(460, Math.max(300, PAGE_W - tf.x - 18));
  /** Element nur per CSS mitziehen (kein Neuaufbau der Notiz je Bewegung – sonst ruckelte das Fenster bei langen PDFs) und am Ende melden. */
  const dragElement = (e: React.PointerEvent, el: HTMLElement, done: (dx: number, dy: number) => void) => {
    // capture = true: die Fenster halten ihre Zeigerereignisse fest (stopPropagation). Ohne „capture“ kam die Bewegung hier nur an,
    // wenn der Stift das Fenster gerade verlassen hatte – es sprang oder blieb hängen.
    const x0 = e.clientX, y0 = e.clientY, id = e.pointerId; let dx = 0, dy = 0, did = false;
    const mv = (ev: PointerEvent) => { if (ev.pointerId !== id) return; dx = ev.clientX - x0; dy = ev.clientY - y0; if (!did && Math.hypot(dx, dy) < 4) return; did = true; el.style.translate = `${dx}px ${dy}px`; };
    const up = (ev: PointerEvent) => { if (ev.pointerId !== id) return; window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); if (did) done(dx / zoomRef.current, dy / zoomRef.current); el.style.translate = ""; };
    window.addEventListener("pointermove", mv, true); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
  };
  const startPlotDrag = (e: React.PointerEvent, tf: TextField, mode: "move" | "resize") => {
    e.stopPropagation(); e.preventDefault();
    const win = (e.currentTarget as Element).closest<HTMLElement>(".xnts-plot-win");
    if (mode === "move" && win) {
      dragElement(e, win, (dx, dy) => { const s0 = snap(); flushSync(() => editText(tf.id, { plotDx: (tf.plotDx ?? 0) + dx, plotDy: (tf.plotDy ?? 0) + dy })); pushHist(s0); });
      return;
    }
    const s0 = snap(), x0 = e.clientX, y0 = e.clientY, base = { dx: tf.plotDx ?? 0, dy: tf.plotDy ?? 0, w: tf.plotW ?? plotDefaultW(tf), h: tf.plotH ?? 230 };
    let did = false;
    const mv = (ev: PointerEvent) => {
      did = true;
      const z = zoomRef.current, dx = (ev.clientX - x0) / z, dy = (ev.clientY - y0) / z;
      const patch = mode === "move" ? { plotDx: base.dx + dx, plotDy: base.dy + dy } : { plotW: clamp(base.w + dx, 260, 1400), plotH: clamp(base.h + dy, 120, 1000) };
      textFields.current = textFields.current.map((t) => (t.id === tf.id ? { ...t, ...patch } : t));
      bump();
    };
    const up = () => {
      window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true);
      if (did) { pushHist(s0); markDirty(); bump(); }
    };
    window.addEventListener("pointermove", mv, true); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
  };
  /** Formel einer Kurve im Funktionsfenster ändern: die passende Zeile „f(x) = …“ des Textfelds ersetzen. */
  const editCurve = (tf: TextField, index: number, expression: string) => {
    try { parseMathExpression(expression, true); } catch (err) { flash((err instanceof Error ? err.message : "Diese Funktion kann ich noch nicht lesen.")); return; }
    let k = -1;
    const lines = tf.text.split("\n").map((line) => {
      const m = line.match(/^(\s*(?:[a-zA-Z]\s*\(\s*x\s*\)|y)\s*=\s*)(.+)$/);
      if (!m) return line;
      k++;
      return k === index ? m[1] + expression : line;
    });
    const before = snap(); editText(tf.id, { text: lines.join("\n"), ...(index === 0 ? { functionExpression: expression } : {}) }); pushHist(before); schedule();
  };
  const startTextDrag = (e: React.PointerEvent, tf: TextField) => {
    e.stopPropagation(); e.preventDefault();
    const s0 = snap(), x0 = e.clientX, y0 = e.clientY;
    let did = false;
    const mv = (ev: PointerEvent) => {
      did = true;
      const z = zoomRef.current;
      textFields.current = textFields.current.map((t) => (t.id === tf.id ? { ...t, x: tf.x + (ev.clientX - x0) / z, y: tf.y + (ev.clientY - y0) / z } : t));
      bump();
    };
    const up = () => {
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up);
      if (!did) return;
      textFields.current = textFields.current.map((t) => (t.id === tf.id ? movedText(t, 0, 0) : t)); // gleiche Mittelpunkt-Regel wie beim Lasso
      pushHist(s0); bump();
    };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };

  /* ───── Radierer: ganzer Strich ODER nur der berührte Teil ───── */
  const erase = (d: { x: number; y: number }) => {
    const r = eraseR(), step = clamp(r / 6, 1, 2.5), list = strokes.current, cnt = list.length;
    // Phase 1: nur prüfen (Indexschleifen, Zahlen, keine Objekte) – der häufige Fall "nichts getroffen" erzeugt keinen Müll
    let any = false;
    for (let k = 0; k < cnt && !any; k++) {
      const s = list[k], top = topsRef.current[s.blockId] ?? 0, bb = bbox(s), m = r + s.size * 3;
      if (d.x < bb.x0 - m || d.x > bb.x1 + m || d.y - top < bb.y0 - m || d.y - top > bb.y1 + m) continue;
      any = strokeHit(s, top, d.x, d.y, r, step);
    }
    if (!any) return;
    // Phase 2 (nur bei Treffer): neue Liste, getroffene Striche entfernen oder in Bruchstücke zerlegen
    const out: Stroke[] = [];
    for (let k = 0; k < cnt; k++) {
      const s = list[k], top = topsRef.current[s.blockId] ?? 0, bb = bbox(s), m = r + s.size * 3;
      if (d.x < bb.x0 - m || d.x > bb.x1 + m || d.y - top < bb.y0 - m || d.y - top > bb.y1 + m || !strokeHit(s, top, d.x, d.y, r, step)) { out.push(s); continue; }
      const dm = s.tape ? s.size : s.tool === "highlighter" ? s.size * 2.5 : s.size * 2, e0 = eraseDirty.current; // dieser Bereich wird neu gezeichnet
      eraseDirty.current = { x0: Math.min(e0?.x0 ?? 1e9, bb.x0 - dm), y0: Math.min(e0?.y0 ?? 1e9, top + bb.y0 - dm), x1: Math.max(e0?.x1 ?? -1e9, bb.x1 + dm), y1: Math.max(e0?.y1 ?? -1e9, top + bb.y1 + dm) };
      if (eraseMode === "pixel") cutStroke(s, top, d.x, d.y, r, step, out);
    }
    strokes.current = out;
  };

  /** Gerade Linien (zwei Punkte) im selben Block – Bezug zum Einrasten von Tabellen- und Rahmenlinien. */
  const straightLinesIn = (blockId: string, exceptId: string): LineSeg[] =>
    strokes.current.filter((o) => o.blockId === blockId && o.id !== exceptId && o.tool === "pen" && o.raw && !o.tape && o.pts.length === 2).map((o) => ({ a: o.pts[0], b: o.pts[1] }));
  const connectLineExtension = (incoming: Stroke): Stroke | null => {
    // Nur schon gerade Linien (automatisch oder per Halten begradigt, Linienwerkzeug) – ein Buchstabe wird so nie mitbegradigt
    if (!smartShapesEnabled || incoming.tool !== "pen" || hasArrow(incoming.lineStyle) || !incoming.raw) return incoming;
    const z = zoomRef.current;
    // Nur fluchtende Linien (≤ 2,5°, ≤ 4 px neben der Achse) verbinden – sonst bleibt der gezeichnete Winkel unverändert.
    // Mindestlänge wie beim automatischen Begradigen (45 px): kurze Handschrift-Striche („1“, „l“, „i“, Bruchstrich)
    // wurden früher mit einem benachbarten Strich verschmolzen und waren dann scheinbar verschwunden.
    const options = { maxGap: 16 / z, alignmentTolerance: 4 / z, minExtension: 6 / z, minLength: 45 / z };
    let match: { stroke: Stroke; extension: NonNullable<ReturnType<typeof extendCollinearLine>> } | null = null;
    for (const existing of strokes.current) {
      if (existing.id === incoming.id || existing.blockId !== incoming.blockId || existing.tool !== "pen" || hasArrow(existing.lineStyle) || !existing.raw) continue; // Freihand-Schrift wird nie mitbegradigt
      if ((existing.lineStyle ?? "solid") !== (incoming.lineStyle ?? "solid")) continue;
      const extension = extendCollinearLine(existing.pts, incoming.pts, options);
      if (extension && (!match || extension.gap < match.extension.gap)) match = { stroke: existing, extension };
    }
    if (!match) return incoming;

    const { stroke: existing, extension } = match;
    const pressure = (point: { x: number; y: number }, fallback: number) => ({ ...point, p: fallback });
    const oldStartPressure = existing.pts[0]?.p ?? 0.5;
    const oldEndPressure = existing.pts[existing.pts.length - 1]?.p ?? 0.5;
    const sameAppearance = existing.color === incoming.color
      && existing.size === incoming.size
      && (existing.penKind ?? "ballpoint") === (incoming.penKind ?? "ballpoint");
    if (sameAppearance) {
      const merged: Stroke = {
        ...existing,
        pts: [pressure(extension.joinedStart, oldStartPressure), pressure(extension.joinedEnd, oldEndPressure)],
        raw: true,
      };
      strokes.current = strokes.current.map((stroke) => stroke.id === existing.id ? merged : stroke);
      flash("Linie verlängert · Rückgängig mit Strg+Z");
      return null;
    }

    const nearPressure = extension.incomingNearAtStart
      ? incoming.pts[0]?.p ?? 0.5
      : incoming.pts[incoming.pts.length - 1]?.p ?? 0.5;
    const outerPressure = extension.incomingNearAtStart
      ? incoming.pts[incoming.pts.length - 1]?.p ?? 0.5
      : incoming.pts[0]?.p ?? 0.5;
    const points = extension.incomingNearAtStart
      ? [pressure(extension.join, nearPressure), pressure(extension.outer, outerPressure)]
      : [pressure(extension.outer, outerPressure), pressure(extension.join, nearPressure)];
    flash("An vorhandene Linie angesetzt · Rückgängig mit Strg+Z");
    return { ...incoming, pts: points, raw: true };
  };

  /* ───── Finger: sofortiges Ein-Finger-Verschieben, zwei Finger verschieben + zoomen, große Ballenkontakte ignorieren ───── */
  const stopGestureFrame = () => { pinchBusy.on = false; cancelAnimationFrame(gestureRaf.current); gestureRaf.current = 0; };
  const clearLiveTransform = () => { const el = zoomLayerRef.current; if (el) { el.style.transform = ""; el.style.willChange = ""; } };
  // Pinch abbrechen, ohne den Zoom zu übernehmen (z. B. Handballen erkannt)
  const dropLiveView = () => { if (!liveView.current) return; liveView.current = null; clearLiveTransform(); schedule(); };
  // Pinch beenden: Live-Zoom in einem einzigen Schritt übernehmen – Größe, Bildlauf und Tinte im selben Bild, ohne Sprung
  const commitLiveView = () => {
    const v = liveView.current, sc = scRef.current;
    if (!v || !sc) return;
    liveView.current = null;
    clearLiveTransform();
    if (Math.abs(v.z - zoomRef.current) > 1e-4) { anchor.current = { dx: v.docX, dy: v.docY, cx: v.cx, cy: v.cy }; zoomRef.current = v.z; flushSync(() => setZoomState(v.z)); }
    else { sc.scrollLeft = v.docX * v.z + offX() - v.cx; sc.scrollTop = v.docY * v.z - v.cy; schedule(); }
  };
  // Scrollen/Zoomen der laufenden Finger-Geste zurücknehmen (wenn sich herausstellt, dass es der Handballen war)
  const revertGesture = () => {
    const g = gesture.current, sc = scRef.current;
    if (!sc || g.mode === "idle") return;
    if (performance.now() - g.t0 > PALM_REVERT_MS) { stopGestureFrame(); commitLiveView(); return; } // zu spät für Ballen: Zoom behalten
    stopGestureFrame(); dropLiveView();
    if (Math.abs(zoomRef.current - g.zoom) > 1e-4) { restoreScroll.current = { left: g.scrollLeft, top: g.scrollTop }; zoomRef.current = g.zoom; setZoomState(g.zoom); }
    else { sc.scrollLeft = g.scrollLeft; sc.scrollTop = g.scrollTop; schedule(); }
  };
  // Alle laufenden Finger verwerfen (Stift setzt auf)
  const endTouches = () => {
    revertGesture();
    touches.current.forEach((_, id) => rejected.current.add(id)); touches.current.clear();
    stopGestureFrame();
    gesture.current = { ...gesture.current, mode: "idle", pinch: undefined };
  };
  const beginPinch = () => {
    const sc = scRef.current!, r = sc.getBoundingClientRect(), [a, b] = [...touches.current.values()], z = zoomRef.current;
    const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
    gesture.current.mode = "pinch"; pinchBusy.on = true;
    gesture.current.pinch = { d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), z0: z, docX: (sc.scrollLeft + cx - offX()) / z, docY: (sc.scrollTop + cy) / z, locked: true };
  };
  // Höchstens einmal pro Bild: Der Dokumentpunkt, der beim Aufsetzen unter der Fingermitte lag, bleibt unter der Fingermitte.
  // Dadurch verschieben und zoomen zwei Finger gleichzeitig, ohne zu springen oder zu zittern.
  const applyPinch = () => {
    gestureRaf.current = 0;
    const g = gesture.current, p = g.pinch, sc = scRef.current;
    if (g.mode !== "pinch" || !p || !sc || touches.current.size < 2) return;
    const [a, b] = [...touches.current.values()], r = sc.getBoundingClientRect(), d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
    if (p.locked && Math.abs(d / p.d0 - 1) > PINCH_LOCK) { p.locked = false; p.d0 = d; p.z0 = liveView.current?.z ?? zoomRef.current; } // ab jetzt zoomen – ohne Sprung
    const zc = zoomRef.current, z = p.locked ? (liveView.current?.z ?? zc) : clamp((p.z0 * d) / p.d0, MIN_Z, MAX_Z);
    if (!liveView.current && Math.abs(z - zc) <= 1e-4) { // nur verschieben: echter Bildlauf, kein Neuaufbau nötig
      sc.scrollLeft = p.docX * z + offX() - cx; sc.scrollTop = p.docY * z - cy; return; // das scroll-Ereignis zeichnet bei Bedarf nach
    }
    // Zoomen: KEIN React-Neuaufbau pro Bild (das war bei großen Notizen/PDFs die Ursache für Ruckeln und Verzögerung).
    // Die Notiz wird per GPU-Transformation skaliert, die Tinte direkt im selben Bild neu gezeichnet; der Punkt unter der
    // Fingermitte bleibt exakt unter der Fingermitte. Übernommen wird der Zoom erst beim Loslassen (commitLiveView).
    const lv = { z, x: cx - p.docX * z, y: cy - p.docY * z, docX: p.docX, docY: p.docY, cx, cy };
    liveView.current = lv;
    const el = zoomLayerRef.current;
    if (el) {
      const k = z / zc, tx = lv.x - offX() + sc.scrollLeft, ty = lv.y + sc.scrollTop;
      el.style.willChange = "transform"; el.style.transformOrigin = "0 0";
      el.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${k})`;
    }
    // Tinte: die fertig gezeichnete Ebene wird von der Grafikkarte mitskaliert (ein paar Millisekunden statt aller Striche je Bild).
    // Neu gezeichnet wird nur, wenn beim Rauszoomen Bereiche sichtbar werden, die die Ebene noch nicht enthält – und höchstens so oft,
    // dass das Zeichnen nie mehr als etwa ein Fünftel der Zeit belegt. Ganz scharf wird die Schrift beim Loslassen.
    cancelAnimationFrame(raf.current); raf.current = 0;
    const iv = inkView.current, now = performance.now(), w = sc.clientWidth, h = sc.clientHeight;
    const lastB = blocksRef.current[blocksRef.current.length - 1];
    const need = { x0: Math.max(0, -lv.x / z), x1: Math.min(PAGE_W, (w - lv.x) / z), y0: Math.max(0, -lv.y / z), y1: Math.min((lastB ? (topsRef.current[lastB.id] ?? 0) + lastB.height : 0) + 400, (h - lv.y) / z) };
    const has = { x0: (iv.left - iv.ox) / iv.z, x1: (iv.left + iv.w - iv.ox) / iv.z, y0: (iv.top - iv.oy) / iv.z, y1: (iv.top + iv.h - iv.oy) / iv.z };
    const missing = need.x0 < has.x0 - 1 || need.x1 > has.x1 + 1 || need.y0 < has.y0 - 1 || need.y1 > has.y1 + 1;
    if (missing && now - iv.at > Math.max(90, iv.ms * 5)) { draw(); inkView.current.ms = performance.now() - now; return; }
    const ik = z / iv.z, ix = lv.x + sc.scrollLeft + ik * (iv.left - iv.ox), iy = lv.y + sc.scrollTop + ik * (iv.top - iv.oy);
    for (const c of [cvRef.current, hlLightRef.current, hlDarkRef.current]) if (c) { c.style.transformOrigin = "0 0"; c.style.transform = `translate3d(${ix}px, ${iy}px, 0) scale(${ik})`; }
  };
  const touchDown = (e: React.PointerEvent) => {
    const now = performance.now(), g = gesture.current, x = e.clientX, y = e.clientY;
    const palm = isPalm(e.nativeEvent, touches.current.size === 1 ? 1.6 : 1) || penActive.current || now < penGuardUntil.current;
    if (palm || g.mode === "blocked" || touches.current.size >= 2) {
      rejected.current.add(e.pointerId);
      // Dritter Kontakt oder Ballen neben einem laufenden Finger: Geste stoppen (und zurücknehmen, falls sie gerade erst begann)
      if (touches.current.size > 0 && g.mode !== "blocked") { revertGesture(); stopGestureFrame(); g.mode = "blocked"; g.pinch = undefined; }
      return;
    }
    touches.current.set(e.pointerId, { x, y, sx: x, sy: y });
    if (touches.current.size === 1) { const sc = scRef.current!; gesture.current = { mode: "pending", t0: now, scrollLeft: sc.scrollLeft, scrollTop: sc.scrollTop, zoom: zoomRef.current }; }
    else beginPinch();
  };
  const touchMove = (e: React.PointerEvent) => {
    if (rejected.current.has(e.pointerId)) return;
    const t = touches.current.get(e.pointerId);
    if (!t) return;
    const g = gesture.current;
    // Während des Zoomens wachsen Fingerkontakte oft (Druck, Daumen) – das ist kein Handballen und darf die Geste nicht abbrechen
    if ((g.mode !== "pinch" && isPalm(e.nativeEvent, touches.current.size > 1 ? 1.6 : 1)) || penActive.current) { // Kontakt wächst zum Ballen oder der Stift schreibt: Geste beenden
      rejected.current.add(e.pointerId); touches.current.delete(e.pointerId);
      revertGesture(); stopGestureFrame();
      g.mode = touches.current.size ? "blocked" : "idle"; g.pinch = undefined;
      return;
    }
    const dx = e.clientX - t.x, dy = e.clientY - t.y;
    t.x = e.clientX; t.y = e.clientY;
    if (g.mode === "pending" && touches.current.size === 1) {
      if (oneFingerRef.current && Math.hypot(t.x - t.sx, t.y - t.sy) > TOUCH_SLOP) {
        g.mode = "pan";
        const sc = scRef.current!; sc.scrollTop -= t.y - t.sy; sc.scrollLeft -= t.x - t.sx; schedule(); // aufgelaufene Strecke nachholen
      }
    } else if (g.mode === "pan") { const sc = scRef.current!; sc.scrollTop -= dy; sc.scrollLeft -= dx; schedule(); }
    else if (g.mode === "pinch" && !gestureRaf.current) gestureRaf.current = requestAnimationFrame(applyPinch);
  };
  const touchUp = (e: React.PointerEvent) => {
    rejected.current.delete(e.pointerId);
    if (!touches.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (touches.current.size === 0) { stopGestureFrame(); commitLiveView(); g.mode = "idle"; g.pinch = undefined; }
    else if (g.mode === "pinch") { stopGestureFrame(); commitLiveView(); g.mode = "blocked"; g.pinch = undefined; } // ein Finger bleibt liegen: nicht plötzlich losscrollen
  };

  /** iPad: Während der Stift schreibt, kann der Bildlauf nicht laufen – auch nicht durch einen Handballen, der VOR dem
   *  Stift aufgelegt wurde (dessen Systemscrollen lässt sich per Touch-Ereignis nicht mehr stoppen und brach Striche ab). */
  const setScrollLock = (on: boolean) => {
    const sc = scRef.current;
    if (!IS_IOS || !sc || scrollLocked.current === on) return;
    scrollLocked.current = on;
    const left = sc.scrollLeft, top = sc.scrollTop;
    sc.style.overflow = on ? "hidden" : "";
    if (sc.scrollLeft !== left) sc.scrollLeft = left; // Position bleibt exakt erhalten
    if (sc.scrollTop !== top) sc.scrollTop = top;
  };
  const releaseScrollLock = () => { if (!penActive.current && iosFingers.current === 0) setScrollLock(false); };
  /* ───── iPad/iPhone: Finger wie in nativen Apps ─────
     Ein Finger: Das System scrollt selbst (mit Schwung und ohne Verzögerung) – XNTS greift nicht ein.
     Zwei Finger: über Touch-Ereignisse verschieben + zoomen (gleiche Rechnung wie oben, GPU-Vorschau, Übernahme beim Loslassen).
     Apple Pencil: Systemscrollen und „Scribble“ für den Stift abschalten, damit jeder Strich ankommt. */
  const iosGesture = useRef({ beginPinch, applyPinch, commitLiveView, stopGestureFrame, releaseScrollLock, setScrollLock });
  iosGesture.current = { beginPinch, applyPinch, commitLiveView, stopGestureFrame, releaseScrollLock, setScrollLock };
  useEffect(() => {
    if (!IS_IOS) return;
    const sc = scRef.current;
    if (!sc) return;
    const stylus = (t: Touch) => (t as Touch & { touchType?: string }).touchType === "stylus";
    const editable = (el: EventTarget | null) => el instanceof HTMLElement && !!el.closest("input, textarea, select, button, a, [contenteditable='true']");
    // Finger = alles außer Stift und als Handballen markierte Kontakte
    const fingers = (list: TouchList) => { const out: Touch[] = []; for (let i = 0; i < list.length; i++) if (!stylus(list[i]) && !iosBlocked.current.has(list[i].identifier)) out.push(list[i]); return out; };
    const contacts = (list: TouchList) => { let n = 0; for (let i = 0; i < list.length; i++) if (!stylus(list[i])) n++; return n; };
    // Bewusst KEINE Erkennung über die Auflagefläche: ein Daumen meldet auf dem iPad eine ähnlich große Fläche wie ein
    // Handballen und konnte dann weder scrollen noch zoomen. Handballen werden über die Stiftzeit erkannt (siehe start).
    const setPts = (f: Touch[]) => {
      touches.current.clear();
      for (const t of f.slice(0, 2)) touches.current.set(t.identifier, { x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY });
    };
    const endPinch = () => {
      const g = gesture.current;
      if (g.mode !== "pinch") return;
      iosGesture.current.stopGestureFrame(); iosGesture.current.commitLiveView();
      g.mode = "idle"; g.pinch = undefined; touches.current.clear();
    };
    const start = (e: TouchEvent) => {
      if (e.target instanceof Element && e.target.closest(".xnts-plot-win")) return; // Funktionsfenster: eigene Gesten (verschieben, zwei Finger = Plot zoomen), nicht die Seite
      for (let i = 0; i < e.changedTouches.length; i++) if (stylus(e.changedTouches[i])) { if (!editable(e.target) && e.cancelable) e.preventDefault(); return; }
      iosFingers.current = contacts(e.touches);
      // Handballen: Kontakte, die aufsetzen, während der Stift schreibt oder kurz danach (Pause zwischen Buchstaben).
      // preventDefault beim Aufsetzen sperrt diesen Kontakt für Scrollen, Zoomen und Systemgesten bis zum Abheben.
      const guard = penActive.current || performance.now() < penGuardUntil.current;
      let palm = false;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (!stylus(t) && guard) { iosBlocked.current.add(t.identifier); palm = true; }
      }
      if (palm) {
        if (e.cancelable) e.preventDefault();
        if (gesture.current.mode === "pinch") endPinch(); // Ballen kommt zu einer Zoomgeste: Zoom übernehmen und stoppen
        return;
      }
      const f = fingers(e.touches);
      if (f.length === 1 && e.touches.length === 1) iosFingerStart.current = { t: performance.now(), left: sc.scrollLeft, top: sc.scrollTop };
      if (f.length >= 2 && !(editable(e.target) && e.target === document.activeElement)) { // auch wenn ein Finger auf einem Knopf oder Textfeld landet
        if (e.cancelable) e.preventDefault();
        if (gesture.current.mode !== "pinch") {
          // Der erste Finger hat oft schon das System-Scrollen (mit Schwung) gestartet. Läuft es weiter, setzt iOS nach dem
          // Loslassen seine alte Scrollposition der ALTEN Zoomstufe durch – die Notiz sprang 1–2 Seiten nach oben (Reinzoomen)
          // bzw. unten (Rauszoomen). Darum System-Scrollen bis zum Abheben aller Finger sperren; XNTS verschiebt selbst.
          iosGesture.current.setScrollLock(true);
          setPts(f); gesture.current = { mode: "pending", t0: performance.now(), scrollLeft: sc.scrollLeft, scrollTop: sc.scrollTop, zoom: zoomRef.current }; iosGesture.current.beginPinch();
        }
      }
    };
    const move = (e: TouchEvent) => {
      for (let i = 0; i < e.touches.length; i++) if (stylus(e.touches[i])) { if (e.cancelable) e.preventDefault(); return; }
      if (penActive.current) { if (e.cancelable) e.preventDefault(); return; }
      if (gesture.current.mode !== "pinch") return;
      if (e.cancelable) e.preventDefault();
      for (const t of fingers(e.touches)) { const p = touches.current.get(t.identifier); if (p) { p.x = t.clientX; p.y = t.clientY; } }
      if (!gestureRaf.current) gestureRaf.current = requestAnimationFrame(() => iosGesture.current.applyPinch());
    };
    const end = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) iosBlocked.current.delete(e.changedTouches[i].identifier);
      iosFingers.current = contacts(e.touches);
      if (fingers(e.touches).length < 2) endPinch();
      iosGesture.current.releaseScrollLock(); // Stift oben und kein Ballen mehr auf dem Glas → Scrollen wieder frei
    };
    const noPageZoom = (e: Event) => e.preventDefault(); // Safari-eigenes Seitenzoomen aus – XNTS zoomt selbst
    sc.addEventListener("touchstart", start, { passive: false });
    sc.addEventListener("touchmove", move, { passive: false });
    sc.addEventListener("touchend", end); sc.addEventListener("touchcancel", end);
    // Auch auf Leiste und Seitenliste: landet dort ein Finger, zoomte Safari sonst die ganze App statt der Notiz
    const work = workRef.current ?? sc;
    work.addEventListener("gesturestart", noPageZoom); work.addEventListener("gesturechange", noPageZoom);
    return () => {
      sc.removeEventListener("touchstart", start); sc.removeEventListener("touchmove", move);
      sc.removeEventListener("touchend", end); sc.removeEventListener("touchcancel", end);
      work.removeEventListener("gesturestart", noPageZoom); work.removeEventListener("gesturechange", noPageZoom);
      pinchBusy.on = false;
    };
  }, []);

  /** Ein Zug, dessen pointerup nie ankam (iPad: Systemgeste, verlorener Capture), wird übernommen statt verworfen. */
  const finishDangling = (e: React.PointerEvent) => {
    if (!gestureOn.current) return;
    onUp({ ...e, type: "pointercancel", pointerId: penPointer.current ?? e.pointerId } as unknown as React.PointerEvent);
  };

  /* ───── Pointer-Events: Stift/Maus zeichnen, Finger navigieren ───── */
  /* ───── Laserpointer: eigene Ebene über der Seite, wird nie gespeichert. Höchstens ein Neuzeichnen pro Bildschirmbild. ───── */
  const laserCv = useRef<HTMLCanvasElement>(null);
  const laserPts = useRef<{ x: number; y: number; t: number }[]>([]);
  const laserDot = useRef<{ x: number; y: number; t: number } | null>(null);
  const laserRaf = useRef(0), laserDown = useRef(false);
  const laserTip = useRef<{ x: number; y: number; t: number } | null>(null);
  const laserFrame = () => {
    laserRaf.current = 0;
    const cv = laserCv.current;
    if (!cv) return;
    const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const c = cv.getContext("2d");
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, r.width, r.height);
    const now = performance.now(), [maxLen, ms] = ({ kurz: [110, 400], mittel: [240, 800], lang: [480, 1500] } as const)[laserLenRef.current];
    let keep = false;
    const tip = laserTip.current && now - laserTip.current.t < 60 ? laserTip.current : null; // vorhergesagte Stiftspitze (nur Anzeige)
    if (laserModeRef.current === "strich") {
      let pts = laserPts.current.filter((p) => now - p.t < ms), len = 0;
      for (let i = pts.length - 1; i > 0; i--) { len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); if (len > maxLen) { pts = pts.slice(i); break; } }
      laserPts.current = pts;
      const P = tip && laserDown.current && pts.length ? [...pts, tip] : pts;
      if (P.length > 1) { // weiche Kurve, zum Ende hin dünner und blasser – leuchtet wie ein echter Laser
        c.lineCap = c.lineJoin = "round";
        const n = P.length;
        const path = (from: number) => { // weiche Kurve durch die Mittelpunkte, ab Anteil „from“ der Spur bis zur Spitze
          const i0 = Math.min(n - 2, Math.floor(from * (n - 1)));
          c.beginPath(); c.moveTo(P[i0].x, P[i0].y);
          for (let i = i0 + 1; i < n - 1; i++) c.quadraticCurveTo(P[i].x, P[i].y, (P[i].x + P[i + 1].x) / 2, (P[i].y + P[i + 1].y) / 2);
          c.lineTo(P[n - 1].x, P[n - 1].y);
        };
        // mehrere durchgehende Lagen: breites Leuchten → roter Strahl → heller Kern; zur Spitze hin kräftiger (keine Perlen an den Stößen)
        const passes: [number, number, number, string, number][] = [[0, 12, 0.16, "#ff2d20", 18], [0.35, 7, 0.3, "#ff3b30", 10], [0, 3.2, 0.85, "#ff3b30", 0], [0.5, 4.2, 0.95, "#ff4b3e", 6], [0.7, 1.6, 1, "#fff4f2", 0]];
        for (const [from, wdt, alpha, ink, blur] of passes) {
          c.save(); c.globalAlpha = alpha; c.lineWidth = wdt; c.strokeStyle = ink;
          if (blur) { c.shadowColor = "rgba(255,40,30,0.85)"; c.shadowBlur = blur; }
          path(from); c.stroke(); c.restore();
        }
        keep = true;
      }
    }
    const d0 = laserDot.current, d = d0 && tip && laserDown.current ? tip : d0, idle = d0 ? now - d0.t : 1e9;
    if (d && idle < 2600) { // Punkt: weißer Kern, roter Leuchtring; verblasst sanft, wenn der Stift ruht
      const fade = idle < 1800 ? 1 : Math.max(0, 1 - (idle - 1800) / 800);
      c.globalAlpha = fade;
      const g = c.createRadialGradient(d.x, d.y, 0, d.x, d.y, 22);
      g.addColorStop(0, "rgba(255,70,50,0.65)"); g.addColorStop(0.45, "rgba(255,40,30,0.28)"); g.addColorStop(1, "rgba(255,40,30,0)");
      c.fillStyle = g; c.beginPath(); c.arc(d.x, d.y, 22, 0, 7); c.fill();
      c.fillStyle = "#ff3b30"; c.beginPath(); c.arc(d.x, d.y, 6.5, 0, 7); c.fill();
      c.fillStyle = "#fff6f4"; c.beginPath(); c.arc(d.x, d.y, 2.6, 0, 7); c.fill();
      c.globalAlpha = 1;
      keep = true;
    }
    if (keep) laserRaf.current = requestAnimationFrame(laserFrame);
  };
  const laserMove = (e: React.PointerEvent, trail: boolean) => {
    const cv = laserCv.current;
    if (!cv) return;
    const r = cv.getBoundingClientRect(), now = performance.now();
    const list = e.nativeEvent.getCoalescedEvents?.(), evs = list && list.length ? list : [e.nativeEvent];
    for (const ev of evs) {
      const p = { x: ev.clientX - r.left, y: ev.clientY - r.top, t: now }, l = laserPts.current[laserPts.current.length - 1];
      laserDot.current = p;
      if (trail && (!l || Math.hypot(p.x - l.x, p.y - l.y) >= 1.5)) laserPts.current.push(p);
    }
    const pe = e.nativeEvent.getPredictedEvents?.(), pv = pe && pe.length ? pe[Math.min(pe.length - 1, 1)] : null; // Laser hinkt nicht hinterher
    laserTip.current = pv ? { x: pv.clientX - r.left, y: pv.clientY - r.top, t: now } : null;
    if (!laserRaf.current) laserRaf.current = requestAnimationFrame(laserFrame);
  };
  useEffect(() => () => cancelAnimationFrame(laserRaf.current), []);

  /** Tape übernimmt die Hintergrundfarbe an der Stelle: auf PDF-Seiten die häufigste Farbe rund um den Stift, sonst das Papier. */
  const sampleBackground = (cx: number, cy: number, docY: number) => {
    const kind = paperAtY(docY), fallback = kind === "pdf" || !paperDark ? "#ffffff" : "#111827";
    if (kind !== "pdf") return fallback;
    const cv = document.elementsFromPoint(cx, cy).find((el): el is HTMLCanvasElement => el instanceof HTMLCanvasElement && !!el.closest("[data-note-paper='pdf']"));
    if (!cv) return fallback;
    try {
      const r = cv.getBoundingClientRect(), sx = cv.width / r.width, sy = cv.height / r.height, ctx = cv.getContext("2d");
      if (!ctx) return fallback;
      const votes = new Map<string, { n: number; l: number }>();
      for (let a = 0; a < 16; a++) for (const rad of [8, 16, 26]) {
        const ang = (a / 16) * Math.PI * 2, x = Math.round((cx - r.left + Math.cos(ang) * rad) * sx), y = Math.round((cy - r.top + Math.sin(ang) * rad) * sy);
        if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) continue;
        const px = ctx.getImageData(x, y, 1, 1).data;
        if (px[3] < 200) continue;
        const hex = "#" + [px[0], px[1], px[2]].map((v) => (v & 0xf8).toString(16).padStart(2, "0")).join(""), v = votes.get(hex);
        votes.set(hex, { n: (v?.n ?? 0) + 1, l: 0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2] });
      }
      let best = "", bn = 0, bl = -1;
      for (const [hex, v] of votes) if (v.n > bn || (v.n === bn && v.l > bl)) { best = hex; bn = v.n; bl = v.l; }
      return best || fallback;
    } catch { return fallback; }
  };

  /* ───── „Mehr Platz einfügen“: an der angetippten Stelle nach unten ziehen – alles darunter rutscht mit ───── */
  const spaceDrag = useRef<{ blockId: string; relY: number; absY: number; y0: number; dy: number } | null>(null);
  const [spacePreview, setSpacePreview] = useState<{ top: number; h: number } | null>(null);
  const insertSpace = (blockId: string, relY: number, dy: number) => {
    const b = blocksRef.current.find((x) => x.id === blockId);
    if (!b) return;
    const s0 = snap(), below = (y: number) => y >= relY;
    strokes.current = strokes.current.map((s) => (s.blockId === blockId && bbox(s).y0 >= relY ? { ...s, pts: s.pts.map((q) => ({ ...q, y: q.y + dy })) } : s));
    textFields.current = textFields.current.map((t) => (t.blockId === blockId && below(t.y) ? { ...t, y: t.y + dy } : t));
    imagesRef.current = imagesRef.current.map((im) => (im.blockId === blockId && below(im.y) ? { ...im, y: im.y + dy } : im));
    stickiesRef.current = stickiesRef.current.map((n) => (n.blockId === blockId && below(n.y) ? { ...n, y: n.y + dy } : n));
    if (b.kind === "blank") setBlocks((list) => list.map((x) => (x.id === blockId ? { ...x, height: x.height + dy } : x)));
    else setGap(blockId, b.gap + dy); // PDF-Seite: der Platz entsteht darunter, die Seite selbst bleibt unverändert
    pushHist(s0); bump(); schedule();
    flash("Platz eingefügt · Rückgängig mit Strg+Z");
  };
  /* ───── Geometrie-Objekte: liegen als Sonderform der Zettel in der Notiz (Speichern, Rückgängig, Seiten verschieben laufen mit) ───── */
  const addGeo = (data: GeoData, at: { x: number; y: number }, s0 = snap()) => {
    const b = blockAt(at.y), id = uid();
    stickiesRef.current = [...stickiesRef.current, { id, blockId: b.id, x: at.x, y: at.y - (topsRef.current[b.id] ?? 0), w: 190, text: "Geometrie", color: "#ffffff", geo: data }];
    growTail(at.y + 200); pushHist(s0); bump(); schedule(); setActiveGeo(id);
  };
  const insertGeo = () => {
    const sc = scRef.current; if (!sc) return;
    const q = sc.getBoundingClientRect(), v = toDoc(q.left + q.width / 2, q.top + q.height * 0.32);
    addGeo(newSolid("quader"), { x: clamp(v.x, 110, PAGE_W - 110), y: v.y });
    flash("Ziehen = drehen · zwei Finger = Größe · Fläche antippen = färben");
  };
  const startGeoMove = (e: React.PointerEvent, n: Sticky) => {
    const el = (e.currentTarget as Element).closest<HTMLElement>(".xnts-geo"); if (!el) return;
    dragElement(e, el, (dx, dy) => { const s0 = snap(), abs = (topsRef.current[n.blockId] ?? 0) + n.y + dy, b = blockAt(abs); flushSync(() => editSticky(n.id, { x: clamp(n.x + dx, 0, PAGE_W), y: abs - (topsRef.current[b.id] ?? 0), blockId: b.id })); pushHist(s0); });
  };
  /** Lasso-Gitter → Tabelle (1.0.38). Gitterlinien werden zur Tabelle, Schrift in den Zellen bleibt als Handschrift stehen. */
  const tableFromSelection = () => {
    const chosen = strokes.current.filter((q) => sel.current.has(q.id) && q.tool === "pen" && !q.tape && !q.anchor && q.pts.length > 1);
    const g = guessTable(chosen.map((q) => ({ id: q.id, pts: absPts(q) })));
    if (!g) { flash("Keine Tabelle erkannt · mindestens zwei waagerechte und eine senkrechte Linie (oder umgekehrt) umfahren"); return; }
    const s0 = snap(), b = blockAt(g.y), id = uid(), drop = new Set(g.used);
    strokes.current = strokes.current.filter((q) => !drop.has(q.id));
    stickiesRef.current = [...stickiesRef.current, { id, blockId: b.id, x: g.x, y: g.y - (topsRef.current[b.id] ?? 0), w: 0, text: "", color: "", tbl: g.table }];
    sel.current = new Set(); pushHist(s0); tblBefore.current = snap(); setActiveTbl(id); bump(); schedule();
    flash(`Tabelle ${g.table.rows.length} × ${g.table.cols.length} · Grenzen ziehen, ＋ fügt ein, Zellen antippen · Rückgängig mit Strg+Z`);
  };
  const setTblActive = (id: string | null) => {
    if (activeTbl && activeTbl !== id) { const b0 = tblBefore.current; tblBefore.current = null; if (b0 && b0.stickies !== stickiesRef.current) pushHist(b0); }
    if (id && id !== activeTbl) tblBefore.current = snap();
    setActiveTbl(id);
  };
  /** Skizze (Lasso-Auswahl) deuten: Dreieck/Viereck → Figur, Kreis → Kugel, Schrägbild → Körper. Ersetzt die Skizze, Rückgängig holt sie zurück. */
  const geoFromSelection = () => {
    const chosen = strokes.current.filter((q) => sel.current.has(q.id) && q.tool === "pen" && !q.tape && !q.anchor && q.pts.length > 1);
    const parts: Sketch[] = chosen.map((q) => {
      const pts = absPts(q), bx = { x0: Math.min(...pts.map((v) => v.x)), y0: Math.min(...pts.map((v) => v.y)), x1: Math.max(...pts.map((v) => v.x)), y1: Math.max(...pts.map((v) => v.y)) }, d = Math.hypot(bx.x1 - bx.x0, bx.y1 - bx.y0);
      const closed = pts.length > 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < Math.max(10, d * 0.2), kind = recognizeShape(pts);
      let corners = simplifyPoints(pts, Math.max(3, d * 0.07)).map((v) => ({ x: v.x, y: v.y }));
      if (closed && corners.length > 3) { // Anfang = Ende; liegt der Start mitten auf einer Seite, zählt er nicht als Ecke
        corners = corners.slice(0, -1);
        const off = (i: number) => { const a = corners[(i - 1 + corners.length) % corners.length], c = corners[(i + 1) % corners.length], v = corners[i], l = Math.hypot(c.x - a.x, c.y - a.y) || 1; return Math.abs((c.x - a.x) * (v.y - a.y) - (c.y - a.y) * (v.x - a.x)) / l; };
        if (corners.length > 3 && off(0) < d * 0.07) corners.shift();
      }
      return { closed, round: closed && pts.length >= 8 && (kind === "ellipse" || kind === "circle" || (!kind && corners.length > 6)), corners, box: bx };
    });
    const g = guessGeo(parts);
    if (!g) { flash("Keine Form erkannt – die ganze Skizze umfahren (Dreieck, Kreis, Würfel, Pyramide, Zylinder …)"); return; }
    const s0 = snap(), ids = new Set(chosen.map((q) => q.id));
    strokes.current = strokes.current.filter((q) => !ids.has(q.id)); sel.current = new Set(); lastLasso.current = null;
    addGeo(g.data, g.center, s0);
    flash(g.data.kind === "figur" ? "Figur erkannt · Ecken ziehen ändert die Winkel" : "Körper erkannt · ziehen = drehen, „Aufklappen“ zeigt das Netz · andere Art im Feld wählen");
  };
  const stickyFocus = useRef<string | null>(null);
  const stickyBefore = useRef<Snap | null>(null);
  const editSticky = (id: string, patch: Partial<Sticky>, hist = false) => {
    if (hist) pushHist(snap());
    stickiesRef.current = stickiesRef.current.map((n) => (n.id === id ? { ...n, ...patch } : n));
    bump(); markDirty();
  };
  const deleteSticky = (id: string) => { const s0 = snap(); stickiesRef.current = stickiesRef.current.filter((n) => n.id !== id); pushHist(s0); bump(); };
  const startStickyDrag = (e: React.PointerEvent, n: Sticky) => {
    e.stopPropagation(); e.preventDefault();
    const s0 = snap(), x0 = e.clientX, y0 = e.clientY;
    let did = false;
    const mv = (ev: PointerEvent) => {
      did = true;
      const z = zoomRef.current;
      stickiesRef.current = stickiesRef.current.map((t) => (t.id === n.id ? { ...t, x: clamp(n.x + (ev.clientX - x0) / z, -40, PAGE_W - 40), y: n.y + (ev.clientY - y0) / z } : t));
      bump();
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); if (did) pushHist(s0); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  };

  /* ───── Audioaufnahme zur Notiz (Mikrofon in der Kopfleiste); Tondaten lokal in IndexedDB ───── */
  const [rec, setRec] = useState<{ start: number } | null>(null);
  const [recNow, setRecNow] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null), recChunks = useRef<Blob[]>([]);
  const [audioOpen, setAudioOpen] = useState(false);
  const [audioUrl, setAudioUrl] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => { if (!rec) return; const t = window.setInterval(() => setRecNow(Date.now()), 500); return () => window.clearInterval(t); }, [rec]);
  useEffect(() => () => { recorder.current?.stop(); }, []);
  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl.url); }, [audioUrl]);
  const fmtDur = (sec: number) => { const s = Math.max(0, Math.round(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const recPage = useRef<string | null>(null);
  /* ───── Diktat: Spracherkennung des Browsers (Safari: Apple, Chrome: Google) schreibt live in ein Textfeld ───── */
  const [micMenu, setMicMenu] = useState(false);
  const [dictating, setDictating] = useState(false);
  const dictation = useRef<{ rec: { stop: () => void; abort: () => void }; tf: string; base: string; done: string; on: boolean } | null>(null);
  const SPOKEN: [RegExp, string][] = [[/\s*neuer absatz\s*/gi, "\n\n"], [/\s*neue zeile\s*/gi, "\n"], [/\s*(?:punkt)\b/gi, "."], [/\s*komma\b/gi, ","], [/\s*fragezeichen\b/gi, "?"], [/\s*ausrufezeichen\b/gi, "!"], [/\s*doppelpunkt\b/gi, ":"], [/\s*semikolon\b/gi, ";"], [/\s*bindestrich\b/gi, "-"]];
  const spoken = (t: string) => { let x = t; for (const [re, v] of SPOKEN) x = x.replace(re, v); return x.replace(/([.!?:]\s+|\n)([a-zäöü])/g, (_, a: string, b: string) => a + b.toUpperCase()); };
  const stopDictation = () => { const d = dictation.current; if (!d) return; d.on = false; try { d.rec.stop(); } catch { /* schon beendet */ } dictation.current = null; setDictating(false); finishText(); flash("Diktat beendet · Text bleibt bearbeitbar"); };
  const startDictation = () => {
    setMicMenu(false);
    type Rec = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void; abort: () => void; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }, Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) { flash("Diktat gibt es in diesem Browser nicht – bitte Safari (iPad/Mac) oder Chrome/Edge verwenden"); return; }
    // Ziel: gerade bearbeitetes Textfeld, sonst ein neues in der Bildmitte
    const act = document.activeElement instanceof HTMLTextAreaElement && document.activeElement.id.startsWith("tf-") ? document.activeElement.id.slice(3) : null;
    let tfId = act && textFields.current.some((t) => t.id === act) ? act : null;
    textBefore.current = snap();
    if (!tfId) {
      const c = viewCenterDoc(), b = blockAt(c.y), id = uid();
      textFields.current = [...textFields.current, { id, blockId: b.id, text: "", x: clamp(c.x - 180, 8, PAGE_W - 368), y: c.y - (topsRef.current[b.id] ?? 0) - 20, width: 360, height: 28, fontSize: textSize, color, ...artFlag }];
      tfId = id; bump();
    }
    const base = textFields.current.find((t) => t.id === tfId)?.text ?? "", rec = new Ctor();
    rec.lang = navigator.language?.startsWith("de") ? navigator.language : "de-DE"; rec.continuous = true; rec.interimResults = true;
    const d = { rec, tf: tfId, base: base && !/\s$/.test(base) ? base + " " : base, done: "", on: true };
    dictation.current = d;
    rec.onresult = (e) => {
      // Immer alle Ergebnisse dieser Sitzung neu zusammensetzen (Safari meldet resultIndex nicht zuverlässig)
      let fin = "", live = "";
      for (let i = 0; i < e.results.length; i++) { const r0 = e.results[i], t = r0[0].transcript.trim(); if (!t) continue; if (r0.isFinal) fin += (fin ? " " : "") + t; else live += (live ? " " : "") + t; }
      const cap = (x: string) => x.replace(/^./, (c) => (d.base.trim() && !/[.!?\n]\s*$/.test(d.base) ? c : c.toUpperCase()));
      d.done = fin ? spoken(cap(fin)) : "";
      const shown = spoken(cap((fin + (fin && live ? " " : "") + live).trim()));
      const text = (d.base + shown).replace(/ +([\n.,!?:;])/g, "$1");
      editText(d.tf, { text, height: Math.max(28, (text.split("\n").length) * textSize * 1.4 + 8) });
    };
    rec.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { flash("Kein Zugriff auf Mikrofon oder Spracherkennung – bitte in den Einstellungen erlauben"); stopDictation(); } else if (e.error === "network") { flash("Diktat braucht Internet (Spracherkennung von Apple bzw. Google)"); stopDictation(); } };
    rec.onend = () => { if (d.on) { d.base = d.base + d.done + (d.done ? " " : ""); d.done = ""; try { rec.start(); } catch { stopDictation(); } } }; // Safari beendet nach Pausen von selbst
    try { rec.start(); setDictating(true); setTool("text"); flash("Diktat läuft · sprich frei, „Punkt“, „Komma“, „neuer Absatz“ · Mikrofon antippen zum Beenden"); }
    catch { dictation.current = null; flash("Diktat konnte nicht starten"); }
  };
  useEffect(() => () => { const d = dictation.current; if (d) { d.on = false; try { d.rec.abort(); } catch { /* egal */ } } }, []);
  const toggleRecording = async () => {
    if (recorder.current) { recorder.current.stop(); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { flash("Audioaufnahme wird auf diesem Gerät bzw. in diesem Browser nicht unterstützt"); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((m) => MediaRecorder.isTypeSupported?.(m)) ?? "";
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), start = Date.now();
      recChunks.current = [];
      mr.ondataavailable = (ev) => { if (ev.data.size) recChunks.current.push(ev.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); recorder.current = null; setRec(null);
        const blob = new Blob(recChunks.current, { type: mr.mimeType || mime || "audio/webm" });
        if (!blob.size) return;
        const clip: AudioClip = { ...(recPage.current ? { blockId: recPage.current } : {}), id: uid(), name: `Aufnahme ${new Date(start).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`, at: start, dur: Math.round((Date.now() - start) / 1000), mime: blob.type };
        try { await kvSet("audio:" + clip.id, blob); audioRef.current = [...audioRef.current, clip]; setAudioClips(audioRef.current); markDirty(); flash("Aufnahme gespeichert · lokal auf diesem Gerät"); }
        catch (err) { flash(isQuotaError(err) ? "Speicher voll – Aufnahme nicht gespeichert" : "Aufnahme konnte nicht gespeichert werden"); }
      };
      recPage.current = activeBlock; mr.start(1000); recorder.current = mr; setRec({ start }); setRecNow(start); setAudioOpen(false);
      flash("Aufnahme läuft · Mikrofon erneut antippen zum Beenden");
    } catch { flash("Kein Zugriff auf das Mikrofon – bitte in den Geräte- bzw. Browsereinstellungen erlauben"); }
  };
  const playClip = async (c: AudioClip) => {
    const v = await kvGet<Blob | ArrayBuffer>("audio:" + c.id);
    if (!v) { flash("Aufnahme nicht gefunden"); return; }
    setAudioUrl({ id: c.id, url: URL.createObjectURL(v instanceof Blob ? v : new Blob([v], { type: c.mime })) });
  };
  const deleteClip = async (c: AudioClip) => {
    if (!window.confirm(`„${c.name}“ löschen? Das lässt sich nicht rückgängig machen.`)) return;
    try { await kvDel("audio:" + c.id); } catch { /* Eintrag fehlt schon */ }
    audioRef.current = audioRef.current.filter((x) => x.id !== c.id); setAudioClips(audioRef.current); markDirty();
    if (audioUrl?.id === c.id) setAudioUrl(null);
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") { if (!IS_IOS) touchDown(e); return; } // iPad: Finger laufen über das System bzw. die Touch-Ereignisse oben
    finishDangling(e); // noch offener Strich (fehlendes pointerup) → erst speichern, nie überschreiben
    if (e.pointerType === "pen") { // Stift setzt auf: laufende Finger-Gesten abbrechen (und zurücknehmen, falls der Ballen kurz vorher gescrollt hat)
      endTouches();
      if (IS_IOS) {
        const fs = iosFingerStart.current, sc = scRef.current;
        if (fs && sc && iosFingers.current > 0 && performance.now() - fs.t < IOS_PALM_REVERT_MS) { sc.scrollLeft = fs.left; sc.scrollTop = fs.top; } // Ballen hat kurz vorher gescrollt
        if (gesture.current.mode === "pinch") { stopGestureFrame(); dropLiveView(); gesture.current = { ...gesture.current, mode: "idle", pinch: undefined }; touches.current.clear(); }
        if (iosFingers.current > 0) setScrollLock(true); // nur nötig, wenn schon ein Ballen/Finger aufliegt (sonst verhindert der Stift-touchstart das Scrollen)
      }
      penActive.current = true;
    }
    predicted.current = null;
    if (e.pointerType === "mouse" && e.button !== 0) return; // nur die linke Maustaste zeichnet
    mouseDownAt.current = e.pointerType === "mouse" ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
    if (caretRef.current) setCaret(null);
    if (activeCmt && !(desk && cmtPanel)) openCmt(null);
    if (tool === "laser") { laserDown.current = true; laserPts.current = []; laserMove(e, true); try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* geht auch ohne */ } return; }
    if (readOnlyRef.current) { // Nur ansehen: nichts zeichnen, Ziehen verschiebt die Ansicht
      viewPan.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ohne Capture geht es auch */ }
      return;
    }
    // Stiftrückseite (Radierer-Ende) und Seitentaste erkennen: Pointer Events melden button 5 / buttons 32 bzw. button 2 / buttons 2
    const penTail = e.pointerType === "pen" && (e.button === 5 || (e.buttons & 32) !== 0);
    const penBarrel = e.pointerType === "pen" && !penTail && (e.button === 2 || (e.buttons & 2) !== 0);
    const useTool: Tool = penTail ? "eraser" : penBarrel && barrelAction !== "none" ? barrelAction : tool;
    gTool.current = useTool; gestureOn.current = true; penPointer.current = e.pointerId; eraserHover.current = useTool === "eraser" && tool !== "eraser";
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const d = toDoc(e.clientX, e.clientY);
    if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur(); // laufende Texteingabe abschließen
    before.current = snap();
    growTail(d.y);
    if (useTool === "sticky") {
      const b = blockAt(d.y), id = uid();
      stickiesRef.current = [...stickiesRef.current, { id, blockId: b.id, x: clamp(d.x - 24, 4, PAGE_W - 196), y: d.y - topsRef.current[b.id] - 14, w: 190, text: "", color: stickyColor }];
      pushHist(before.current); stickyFocus.current = id; gestureOn.current = false; bump(); return;
    }
    if (useTool === "comment") { gestureOn.current = false; addComment(d); return; }
    if (useTool === "space") { const b = blockAt(d.y); spaceDrag.current = { blockId: b.id, relY: d.y - topsRef.current[b.id], absY: d.y, y0: e.clientY, dy: 0 }; setSpacePreview({ top: d.y, h: 0 }); return; }
    if (useTool === "tape") {
      const b = blockAt(d.y);
      tapeStart.current = { x: d.x, y: d.y - topsRef.current[b.id] };
      cur.current = { id: uid(), blockId: b.id, tool: "pen", color: sampleBackground(e.clientX, e.clientY, d.y), size: tapeMode === "rechteck" ? 1 : tapeSize, penKind: "ballpoint", tape: tapeMode, raw: tapeMode !== "freihand" || undefined, pts: [{ x: d.x, y: d.y - topsRef.current[b.id], p: 0.5 }] };
      schedule(); return;
    }
    if (useTool === "pen" || useTool === "highlighter") {
      cancelSmartHold(); rawBeforeSmartSnap.current = null; snapInfo.current = null;
      holdAnchor.current = { x: e.clientX, y: e.clientY }; holdAt.current = performance.now();
      const b = blockAt(d.y);
      const strokeTool = activePen.kind === "marker" ? "highlighter" : useTool;
      cur.current = { id: uid(), blockId: b.id, tool: strokeTool, color, size: strokeTool === "pen" ? zoomedSize(size) : size, penKind: activePen.kind, lineStyle, ...artFlag, ...(activePen.strength !== undefined && activePen.strength !== 50 ? { st: activePen.strength } : {}), pts: [{ x: d.x, y: d.y - topsRef.current[b.id], p: e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5 }] };
      inkFilter.current = createInkFilter(); filterInk(inkFilter.current, d.x, d.y - topsRef.current[b.id], e.timeStamp, inkSmoothingRef.current, zoomRef.current); // Startpunkt exakt
    } else if (useTool === "text") {
      const b = blockAt(d.y), id = uid();
      textBefore.current = snap(); creating.current = true; focusId.current = id;
      textFields.current = [...textFields.current, { id, blockId: b.id, text: "", x: d.x, y: d.y - topsRef.current[b.id], width: Math.max(80, Math.min(260, PAGE_W - d.x - 8)), height: 28, fontSize: textSize, color, ...artFlag }];
      bump();
    } else if (useTool === "shape" || useTool === "line") { shapeA.current = d; buildShape(d); }
    else if (useTool === "eraser") { erase(d); eraseLast.current = d; }
    else {
      let bb = selBox();
      if (bb && selHasAnchor() && d.x > bb.x0 - 24 / zoomRef.current && d.x < bb.x1 + 24 / zoomRef.current && d.y > bb.y0 - 34 / zoomRef.current && d.y < bb.y1 + 24 / zoomRef.current) {
        // Verankertes bleibt liegen: beim Verschieben/Skalieren/Drehen nur den Rest der Auswahl nehmen (Kopieren nimmt weiterhin alles mit)
        const kept = new Set([...sel.current].filter((id) => !isAnchoredId(id)));
        if (!kept.size) { flash("Verankert – bleibt an seinem Platz · zum Verschieben erst „Anker lösen“"); schedule(); return; }
        sel.current = kept; bb = selBox(); bump();
      }
      const el = editableLine();
      const endHit = el ? [el.a, el.b].findIndex((p) => Math.hypot(d.x - p.x, d.y - p.y) < 18 / zoomRef.current) : -1;
      const h0 = bb && endHit < 0 ? handleAt(bb, d) : null;
      const h = h0 && (!el || h0.kind === "rotate") ? h0 : null; // einzelne Linie: nur Drehgriff, Länge/Winkel über die Endpunkte
      if (el && endHit >= 0) { // Endpunkt greifen: der andere Endpunkt bleibt fest
        endDrag.current = { id: el.stroke.id, which: endHit as 0 | 1, orig: el.stroke, fixed: endHit === 0 ? el.b : el.a, snapped: false };
      } else if (bb && h) { // Anfasser gegriffen: Skalieren relativ zur gegenüberliegenden Ecke, Drehen um die Mitte
        const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
        if (h.kind === "rotate") xf.current = { mode: "rotate", px: cx, py: cy, s: 1, rot: 0, d0: 1, a0: Math.atan2(d.y - cy, d.x - cx) };
        else { const o = h.corners[(h.i + 2) % 4], c = h.corners[h.i]; xf.current = { mode: "scale", px: o.x, py: o.y, s: 1, rot: 0, d0: Math.max(1, Math.hypot(c.x - o.x, c.y - o.y)), a0: 0 }; }
      } else if (bb && d.x > bb.x0 && d.x < bb.x1 && d.y > bb.y0 && d.y < bb.y1) drag.current = d;
      else { sel.current = new Set(); lasso.current = [d]; }
    }
    schedule();
  };
  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") { if (!IS_IOS) touchMove(e); return; }
    if (viewPan.current) {
      const v = viewPan.current, sc = scRef.current!;
      if (v.id === e.pointerId) { sc.scrollLeft -= e.clientX - v.x; sc.scrollTop -= e.clientY - v.y; v.x = e.clientX; v.y = e.clientY; }
      return;
    }
    if (tool === "laser") { laserMove(e, laserDown.current); return; } // Laser: auch schwebend (Maus, Apple Pencil) zeigt der Punkt
    // „Gedrückt“ über das eigene Flag statt über buttons & 1: das Radierer-Ende meldet buttons 32, die Seitentaste buttons 2
    const pressed = gestureOn.current && (e.pointerType !== "mouse" || (e.buttons & 1) !== 0);
    if (e.pointerType === "pen") { // auch schwebend: merkt sich, wo die Schreibhand gerade ist (Handballen-Zone)
      if (!pressed && penActive.current) { penActive.current = false; releaseScrollLock(); }
    }
    hover.current = toDoc(e.clientX, e.clientY);
    if (!pressed) {
      const tailNear = e.pointerType === "pen" && (e.buttons & 32) !== 0; // umgedrehter Stift schwebt über der Fläche
      if (tool === "eraser" || tailNear || eraserHover.current) { const was = eraserHover.current; eraserHover.current = tailNear; eraseFast.current = was === tailNear; schedule(); }
      return;
    }
    const activeTool = gTool.current;
    const coalesced = e.nativeEvent.getCoalescedEvents?.();
    const evs = coalesced && coalesced.length ? coalesced : [e.nativeEvent]; // manche WebViews liefern eine leere Liste
    for (const ev of evs) {
      const d = toDoc(ev.clientX, ev.clientY);
      if (spaceDrag.current) { const sd = spaceDrag.current; sd.dy = Math.max(0, (ev.clientY - sd.y0) / zoomRef.current); setSpacePreview({ top: sd.absY, h: sd.dy }); continue; }
      if (cur.current?.tape) { // Tape: gerade = waagerechter Streifen, Drehung = gerader Streifen im gezogenen Winkel, Freihand = folgt der Bahn
        const c = cur.current, q = { x: d.x, y: d.y - (topsRef.current[c.blockId] ?? 0), p: 0.5 }, a = c.pts[0];
        if (c.tape === "rechteck") { // genau aufziehen: von Ecke zu Ecke – deckt z. B. einen einzelnen Buchstaben exakt ab
          const s0 = tapeStart.current ?? a, x0 = Math.min(s0.x, q.x), x1 = Math.max(s0.x, q.x), y0 = Math.min(s0.y, q.y), y1 = Math.max(s0.y, q.y), ym = (y0 + y1) / 2;
          c.pts = [{ x: x0, y: ym, p: 0.5 }, { x: Math.max(x1, x0 + 0.5), y: ym, p: 0.5 }]; c.size = Math.max(1, y1 - y0);
        }
        else if (c.tape === "freihand") { const l = c.pts[c.pts.length - 1]; if (Math.hypot(q.x - l.x, q.y - l.y) >= 1.5 / zoomRef.current) c.pts.push(q); }
        else c.pts = [a, c.tape === "gerade" ? { ...q, y: a.y } : q];
        growTail(d.y); continue;
      }
      if (shapeA.current) buildShape(d, ev.shiftKey || angleSnapRef.current);
      else if (cur.current) {
        const si = snapInfo.current;
        if (si) { // durch Halten geglättet
          const far = Math.hypot(ev.clientX - si.x, ev.clientY - si.y);
          if (si.line) { // Linie: der Endpunkt folgt dem Stift – Winkel und Länge frei wählbar, 15°-Raster nur mit Umschalt/Schalter
            if (far > HOLD_RADIUS) {
              const c = cur.current, a = c.pts[0], free = { x: d.x, y: d.y - topsRef.current[c.blockId] };
              // nahe 0°/45°/90° (± 5°) exakt; Umschalt/Schalter = 15°-Raster wie bisher. Das Ende rastet live an Tabellenlinien ein.
              const b = ev.shiftKey || angleSnapRef.current ? snapToAngle(a, free, 15) : snapLineEnds(a, snapLineAngle(a, free, 5), straightLinesIn(c.blockId, c.id), 10 / zoomRef.current, false).b;
              if (Math.hypot(b.x - a.x, b.y - a.y) >= 6 / zoomRef.current) cur.current = { ...c, pts: shapePts(hasArrow(c.lineStyle) ? "arrow" : "line", a, b, c.size), auto: undefined }; // Winkel jetzt bewusst gewählt
              growTail(d.y);
            }
            continue;
          }
          if (si.formula) { // √ / Σ: Anker bleibt fest, der Stift bestimmt Breite und Höhe
            if (far > HOLD_RADIUS) {
              const c = cur.current, top = topsRef.current[c.blockId] ?? 0, f = si.formula;
              const pts = (f.root ? rootPts(f.root, { x: d.x, y: d.y - top }, 8 / zoomRef.current) : formulaPts(f.kind, f.hook, { x: f.ax, y: f.ay }, { x: d.x, y: d.y - top }, 8 / zoomRef.current)).map((q) => ({ x: q.x, y: q.y, p: 0.5 }));
              cur.current = { ...c, pts };
              growTail(top + Math.max(...pts.map((q) => q.y)));
            }
            continue;
          }
          // Form: solange der Stift unten bleibt, skaliert sie um ihre Mitte – näher zur Mitte = kleiner, weiter weg = größer
          if (far > HOLD_RADIUS && si.base && si.d0 && si.cx !== undefined && si.cy !== undefined) {
            const c = cur.current, top = topsRef.current[c.blockId] ?? 0;
            const k = clamp(Math.hypot(d.x - si.cx, d.y - top - si.cy) / si.d0, 0.15, 8);
            si.scale = k;
            const scaled = si.base.map((q) => ({ ...q, x: si.cx! + (q.x - si.cx!) * k, y: si.cy! + (q.y - si.cy!) * k }));
            cur.current = { ...c, pts: scaled };
            growTail(top + Math.max(...scaled.map((q) => q.y)));
          }
          continue;
        }
        const pts = cur.current.pts, last = pts[pts.length - 1], ly = d.y - topsRef.current[cur.current.blockId], md = MIN_DIST / zoomRef.current;
        // Eingabe nur leicht und tempoabhängig filtern (1-Euro-Filter): Mikrozittern weg, Verzug ≤ ≈ 1–2 px auch bei schneller
        // Schrift. Der frühere feste Tiefpass hinkte hinterher – beim Absetzen sprang das Ende zum Stift („kleine Haken“).
        // Die eigentliche Beruhigung macht inkFinish räumlich über die Strichlänge, ohne Zeitverzug.
        const f = inkSmoothingRef.current > 0 ? filterInk(inkFilter.current, d.x, ly, ev.timeStamp || e.timeStamp, inkSmoothingRef.current, zoomRef.current, true) : { x: d.x, y: ly };
        const ddx = f.x - last.x, ddy = f.y - last.y;
        if (ddx * ddx + ddy * ddy >= md * md) { // Mikro-Zittern überspringen
          const rawP = e.pointerType === "pen" ? (ev.pressure > 0 ? ev.pressure : last.p) : 0.5;
          pts.push({ x: f.x, y: f.y, p: last.p + (rawP - last.p) * PRESSURE_LERP }); // Tiefpass: p = lerp(letzter, neuer, 0,2)
        }
        noteHoldPosition(ev.clientX, ev.clientY);
        growTail(d.y);
      } else if (endDrag.current) {
        const ed = endDrag.current, snapIt = ev.shiftKey || angleSnapRef.current;
        const free = snapIt ? snapToAngle(ed.fixed, d, 15) : d;
        if (Math.hypot(free.x - ed.fixed.x, free.y - ed.fixed.y) >= 6 / zoomRef.current) {
          const top = topsRef.current[ed.orig.blockId] ?? 0, a = ed.which === 0 ? free : ed.fixed, b = ed.which === 0 ? ed.fixed : free;
          const pts = shapePts(hasArrow(ed.orig.lineStyle) ? "arrow" : "line", { x: a.x, y: a.y - top }, { x: b.x, y: b.y - top }, ed.orig.size);
          pts[0] = { ...pts[0], p: ed.orig.pts[0]?.p ?? 0.5 }; pts[1] = { ...pts[1], p: ed.orig.pts[ed.orig.pts.length - 1]?.p ?? 0.5 };
          strokes.current = strokes.current.map((s) => (s.id === ed.id ? { ...ed.orig, pts, raw: true, auto: undefined } : s)); // Winkel von Hand eingestellt
          ed.snapped = snapIt; growTail(d.y);
        }
      } else if (activeTool === "eraser") { // zwischen zwei Ereignissen in kleinen Schritten radieren, damit schnelle Züge nichts überspringen
        const from = eraseLast.current ?? d, dist = Math.hypot(d.x - from.x, d.y - from.y), steps = Math.max(1, Math.ceil(dist / Math.max(2, eraseR() * 0.6)));
        for (let k = 1; k <= steps; k++) erase({ x: from.x + ((d.x - from.x) * k) / steps, y: from.y + ((d.y - from.y) * k) / steps });
        eraseLast.current = d; eraseFast.current = true;
      }
      else if (lasso.current) lasso.current.push(d);
      else if (xf.current) {
        const t = xf.current;
        if (t.mode === "scale") t.s = clamp(Math.hypot(d.x - t.px, d.y - t.py) / t.d0, 0.1, 10);
        else { const r = Math.atan2(d.y - t.py, d.x - t.px) - t.a0; t.rot = ev.shiftKey || angleSnapRef.current ? snapRadians(r, 15) : r; }
      }
      else if (drag.current) { dragOff.current = { x: dragOff.current.x + d.x - drag.current.x, y: dragOff.current.y + d.y - drag.current.y }; drag.current = d; }
    }
    // Keine vorhergesagten Stiftpunkte mehr anzeigen: bei Richtungswechseln (Buchstabenbögen) lag die Vorhersage daneben
    // und zeichnete kurz einen falschen Ausläufer an die Spitze, der im nächsten Bild verschwand – sichtbares Zucken/Haken.
    predicted.current = null;
    if ((xf.current || drag.current) && (textFields.current.some((t) => sel.current.has(t.id)) || imagesRef.current.some((im) => sel.current.has(im.id)))) bump(); // Textfeld-/Bild-Vorschau
    schedule();
  };
  const onUp = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") { if (!IS_IOS) touchUp(e); return; }
    // Stift abgehoben: der Radierkreis gehört nicht mehr an die alte Stelle (iPad ohne Schwebe-Erkennung ließ ihn dort stehen).
    // Schwebt der Stift weiter über dem Glas, setzt die nächste pointermove-Meldung den Kreis wieder.
    if (e.pointerType === "pen" && hover.current) { hover.current = null; schedule(); }
    if (e.pointerType === "pen") { penActive.current = false; penGuardUntil.current = performance.now() + PEN_GUARD_MS; releaseScrollLock(); } // kurz danach gelten neue Fingerkontakte noch als Handballen
    if (viewPan.current) { if (viewPan.current.id === e.pointerId) viewPan.current = null; return; }
    if (laserDown.current || tool === "laser") { laserDown.current = false; return; }
    if (spaceDrag.current) {
      const sd = spaceDrag.current; spaceDrag.current = null; gestureOn.current = false; setSpacePreview(null);
      if (sd.dy >= 8) insertSpace(sd.blockId, sd.relY, Math.round(sd.dy));
      schedule(); return;
    }
    if (cur.current?.tape) {
      const t = cur.current; cur.current = null; gestureOn.current = false;
      const long = t.pts.length > 1 && Math.hypot(t.pts[t.pts.length - 1].x - t.pts[0].x, t.pts[t.pts.length - 1].y - t.pts[0].y) > 2 && (t.tape !== "rechteck" || t.size >= 2);
      if (long) { strokes.current = [...strokes.current, t.tape === "freihand" && t.pts.length > 3 ? { ...t, pts: smoothStroke(t.pts, 0.6, 1 / zoomRef.current) } : t]; pushHist(before.current); }
      bump(); schedule(); return;
    }
    // Ruhig gehalten und dann abgesetzt (oder iPadOS hat den ruhenden Stift abgebrochen): jetzt glätten.
    // iPadOS bricht einen ruhenden Apple Pencil oft schon nach 0,2–0,3 s ab (pointercancel) – also bevor HOLD_UP_MS erreicht ist.
    // Ein Abbruch bei ruhendem Stift heißt praktisch immer „Halten“ (beim normalen Schreiben kommt pointerup), darum reicht dort eine kurze Ruhezeit.
    const restedMs = performance.now() - holdAt.current;
    if (smartHoldTimer.current && cur.current && !snapInfo.current && restedMs >= (e.type === "pointercancel" ? HOLD_CANCEL_MS : HOLD_UP_MS)) applySmartHold();
    cancelSmartHold();
    if (!gestureOn.current) return; // z. B. rechte Maustaste: es lief keine Geste
    const usedTool = gTool.current;
    gestureOn.current = false; eraserHover.current = false; holdAnchor.current = null; eraseLast.current = null;
    penPointer.current = null; predicted.current = null;
    const md = mouseDownAt.current; mouseDownAt.current = null;
    const mouseClick = desk && e.pointerType === "mouse" && !!md && performance.now() - md.t < 400 && Math.hypot(e.clientX - md.x, e.clientY - md.y) < 4;
    if (mouseClick && cur.current && usedTool === "pen" && !cur.current.tape) { // Klicken & Tippen: kein Punkt, sondern Schreibmarke
      const c0 = cur.current; cur.current = null; placeCaret(c0.pts[0].x, c0.pts[0].y + (topsRef.current[c0.blockId] ?? 0)); bump(); schedule(); return;
    }
    if (cur.current) {
      let stroke = cur.current;
      const rawPts = stroke.pts, snappedRaw = snapInfo.current && !snapInfo.current.line ? rawBeforeSmartSnap.current?.pts ?? null : null;
      if (!stroke.raw && !snapInfo.current && stroke.pts.length > 1) {
        // Die Stabilisierung hinkt dem Stift minimal hinterher: beim Absetzen den echten Endpunkt ergänzen …
        const d = toDoc(e.clientX, e.clientY), last = stroke.pts[stroke.pts.length - 1], ly = d.y - (topsRef.current[stroke.blockId] ?? 0);
        const gap = Math.hypot(d.x - last.x, ly - last.y);
        // Nur einen winzigen Rest (≤ 3 px) ergänzen – ein größerer Sprung beim Abheben war der Haken am Wortende.
        if (e.type !== "pointercancel" && gap >= MIN_DIST / zoomRef.current && gap < 3 / zoomRef.current) stroke.pts.push({ x: d.x, y: ly, p: last.p });
        // … und den fertigen Strich nachglätten (Start, Ende und Ecken bleiben erhalten)
        // Dieselbe Glättung wie in der Live-Anzeige (draw) → der Strich springt beim Absetzen nicht
        if (inkSmoothingRef.current > 0) stroke = { ...stroke, pts: inkFinish(stroke.pts) };
      }
      const wasHoldLine = !!snapInfo.current?.line;
      snapInfo.current = null;
      if (stroke.tool === "highlighter" && !stroke.raw && stroke.pts.length > 1) { // nur angetippt: ein runder Punkt statt eines winzigen Strichs
        const q = bbox(stroke); if (Math.hypot(q.x1 - q.x0, q.y1 - q.y0) < 1.5 / zoomRef.current) stroke = { ...stroke, pts: [stroke.pts[0]] };
      }
      const finalStroke = !stroke.raw && hasArrow(stroke.lineStyle) && stroke.pts.length > 1
        ? { ...stroke, pts: shapePts("arrow", stroke.pts[0], stroke.pts[stroke.pts.length - 1], stroke.size), raw: true }
        : stroke;
      // Kritzelradierer: Erkennung auf den ungeglätteten Punkten (Glätten rundet Zickzack-Ecken ab); bei durch Halten
      // geglätteter Form zählt der ursprüngliche Freihandstrich. Trifft das Kritzel nichts, bleibt es ein normaler Strich.
      const scribblePts = (snappedRaw ?? rawPts) as Pt[];
      const scribble = shouldAttemptScribbleErase(scribbleEraseEnabled, usedTool, finalStroke.tool) ? scribbleInfo(scribblePts, 1 / zoomRef.current) : null;
      if (scribble) {
        const top = topsRef.current[finalStroke.blockId] ?? 0;
        const scratch = scribblePts.map((p) => ({ x: p.x, y: p.y + top }));
        const absInfo = { ...scribble, bounds: { x0: scribble.bounds.x0, x1: scribble.bounds.x1, y0: scribble.bounds.y0 + top, y1: scribble.bounds.y1 + top } };
        const tolerance = Math.max(1.5, 9 / zoomRef.current); // ~9 Bildschirmpixel; früher mind. 4 Einheiten – bei 300–440 % Zoom war das breiter als ein Buchstabe und Nachbarn verschwanden
        const hitStrokes = new Set(strokes.current.filter((target) => {
          if (target.id === finalStroke.id || (target.tool !== "pen" && target.tool !== "highlighter")) return false;
          const targetTop = topsRef.current[target.blockId] ?? 0, box = bbox(target), B = absInfo.bounds;
          if (targetTop + box.y1 < B.y0 - tolerance || targetTop + box.y0 > B.y1 + tolerance || box.x1 < B.x0 - tolerance || box.x0 > B.x1 + tolerance) return false;
          return scribbleCovers(scratch, absInfo, target.pts.map((p) => ({ x: p.x, y: p.y + targetTop })), tolerance + target.size / 2);
        }).map((target) => target.id));
        const hitTexts = new Set(textFields.current.filter((target) => scribbleCoversRect(absInfo, textRect(target))).map((target) => target.id));
        if (hitStrokes.size || hitTexts.size) {
          strokes.current = strokes.current.filter((target) => !hitStrokes.has(target.id));
          textFields.current = textFields.current.filter((target) => !hitTexts.has(target.id));
          sel.current = new Set([...sel.current].filter((id) => !hitStrokes.has(id) && !hitTexts.has(id)));
          pushHist(before.current);
          flash(`Durchgekritzelt: ${hitStrokes.size + hitTexts.size} ${hitStrokes.size + hitTexts.size === 1 ? "Element gelöscht" : "Elemente gelöscht"} · Rückgängig mit Strg+Z`);
          cur.current = null; snapInfo.current = null; rawBeforeSmartSnap.current = null;
          bump(); schedule(); return;
        }
      }
      // Automatisch begradigen: nur eindeutig gerade, lange Striche, die nicht wie ein Buchstabe aussehen (l, t, 1, I –
      // zu kurz oder mitten in Handschrift). Start, Ende und Winkel bleiben wie gezeichnet. Der Freihandstrich wird als eigener Undo-Schritt abgelegt.
      let auto: Stroke | null = null;
      if (autoStraighten && smartShapesEnabled && finalStroke.tool === "pen" && !finalStroke.raw && finalStroke.pts.length > 2) {
        const z = zoomRef.current, P = finalStroke.pts;
        const writing = () => strokes.current.filter((o) => o.blockId === finalStroke.blockId && o.id !== finalStroke.id && o.tool === "pen" && !o.raw && !o.tape).map(bbox);
        const root = recognizeRoot(rawPts as Pt[], true); // √ zuerst: sonst würde aus der Wurzel eine Leitung mit Knick
        if (root) auto = { ...finalStroke, pts: root.base.map((q) => ({ ...q, p: 0.5 })), raw: true };
        else if (straightLineSpan(P, 45 / z) && !looksLikeLetter(P, writing(), 1 / z, straightLinesIn(finalStroke.blockId, finalStroke.id))) auto = { ...finalStroke, pts: shapePts("line", P[0], P[P.length - 1]).map((q, i) => ({ ...q, p: i ? P[P.length - 1].p : P[0].p })), raw: true, auto: true };
        else if (!straightLineSpan(P, 45 / z) && !recognizeRoot(rawPts as Pt[])) {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const q of P) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
          // Leitung mit Knicken – automatisch nur bei klarem Schaltbild-Charakter: höchstens 4 lange, waagerechte/senkrechte Stücke.
          // Kleine Zickzack-Schrift (mm, ww, nn), große Z/N und Kurven bleiben unberührt; Halten und „Schaltbild glätten“ sind großzügiger.
          if (Math.hypot(x1 - x0, y1 - y0) >= 90 / z) auto = perfectPolyline(finalStroke, { maxSegments: 4, minSegment: 40 / z, axisDegrees: 14 });
          if (auto) auto = { ...auto, auto: true };
        }
      }
      if (auto) {
        strokes.current = [...strokes.current, finalStroke];
        pushHist(before.current); before.current = snap(); // 1. Rückgängig = zurück zum Freihandstrich
        strokes.current = strokes.current.filter((x) => x.id !== finalStroke.id);
        flash(recognizeRoot(auto.pts) ? "√ erkannt · Strg+Z stellt den Freihandstrich wieder her" : auto.pts.length === 2 ? "Linie begradigt · Strg+Z stellt den Freihandstrich wieder her" : "Leitung begradigt · Strg+Z stellt den Freihandstrich wieder her");
      }
      // Gerade Linie (automatisch oder per Halten): Winkel nahe 0°/45°/90° exakt, Enden an Tabellen-/Rahmenlinien einrasten
      let placed = auto ?? finalStroke;
      if ((auto || wasHoldLine) && placed.tool === "pen" && placed.raw && placed.pts.length === 2) {
        const [p0, p1] = placed.pts, b1 = snapLineAngle(p0, p1, 5);
        const r = snapLineEnds(p0, b1, straightLinesIn(placed.blockId, placed.id), 10 / zoomRef.current, true);
        placed = { ...placed, pts: [{ ...p0, x: r.a.x, y: r.a.y }, { ...p1, x: r.b.x, y: r.b.y }] };
      }
      const connectedStroke = connectLineExtension(placed);
      if (connectedStroke) strokes.current = [...strokes.current, connectedStroke];
      cur.current = null; rawBeforeSmartSnap.current = null;
    }
    shapeA.current = null;
    if (focusId.current) { document.getElementById("tf-" + focusId.current)?.focus(); focusId.current = null; }
    if (endDrag.current) { // Linie im passenden Block verankern; der Undo-Schritt entsteht unten über pushHist
      const ed = endDrag.current, edited = strokes.current.find((s) => s.id === ed.id);
      if (edited && edited !== ed.orig) {
        strokes.current = strokes.current.map((s) => (s.id === ed.id ? moved(s, 0, 0) : s));
        const ends = lineEnds(edited); if (ends) flash(`Winkel ${lineAngleDegrees(ends.a, ends.b)}° gespeichert · Rückgängig mit Strg+Z`);
      }
      endDrag.current = null;
    }
    const tapSpan = lasso.current ? Math.max(...lasso.current.map((p) => Math.hypot(p.x - lasso.current![0].x, p.y - lasso.current![0].y))) : 0;
    if (lasso.current && (lasso.current.length <= 2 || tapSpan < 8 / zoomRef.current)) { // Antippen wählt den obersten Strich direkt aus
      const p = lasso.current[0], r = 10 / zoomRef.current;
      const hit = [...strokes.current].reverse().find((s) => strokeHit(s, topsRef.current[s.blockId] ?? 0, p.x, p.y, r, 1.5));
      sel.current = hit ? new Set([hit.id]) : new Set();
      if (!hit) { // Bild antippen = auswählen; Ziehen darüber zeichnet dagegen eine Lasso-Schleife (Teil im Bild umfahren)
        const ai = [...imagesRef.current].reverse().find((im) => p.x >= im.x && p.x <= im.x + im.w && p.y >= (topsRef.current[im.blockId] ?? 0) + im.y && p.y <= (topsRef.current[im.blockId] ?? 0) + im.y + im.h);
        if (ai) { setSelImg(ai.id); flash(ai.anchor ? "Verankertes Bild · „Anker lösen“ zum Verschieben oder Skalieren" : "Bild ausgewählt · jetzt ziehen = verschieben, Ecken = Größe"); }
      }
      lastLasso.current = null;
      pasteAt.current = hit ? null : { x: p.x, y: p.y, t: Date.now() }; // freie Stelle: „Einfügen“ setzt hier ein
      if (!hit && mouseClick && !selImg) placeCaret(p.x, p.y);
      if (hit && lineEnds(hit)) flash("Linie ausgewählt · Endpunkt ziehen ändert den Winkel");
    } else if (lasso.current && lasso.current.length > 2) {
      const poly = lasso.current;
      lastLasso.current = poly;
      selectInPoly(poly);
      if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur(); // Tastatur gehört jetzt dem Lasso
    }
    if (xf.current) { // Transformation dauerhaft in die Punkte schreiben und über moved() im passenden Block verankern
      const t = xf.current;
      if (t.s !== 1 || t.rot !== 0) {
        const bb = selBox(); if (bb) growTail(bb.y1);
        strokes.current = strokes.current.map((s) => (sel.current.has(s.id) ? moved(xformStroke(s, t), 0, 0) : s));
        textFields.current = textFields.current.map((tf) => (sel.current.has(tf.id) ? movedText(xformText(tf, t), 0, 0) : tf));
        imagesRef.current = imagesRef.current.map((im) => (sel.current.has(im.id) ? anchoredImage(xformImage(im, t)) : im));
      }
      xf.current = null;
    }
    if (drag.current) {
      const { x, y } = dragOff.current;
      if (x || y) {
        const bb = selBox(); if (bb) growTail(bb.y1);
        strokes.current = strokes.current.map((s) => (sel.current.has(s.id) ? moved(s, x, y) : s));
        textFields.current = textFields.current.map((tf) => (sel.current.has(tf.id) ? movedText(tf, x, y) : tf));
        imagesRef.current = imagesRef.current.map((im) => (sel.current.has(im.id) ? anchoredImage({ ...im, x: im.x + x, y: im.y + y }) : im));
      }
      dragOff.current = { x: 0, y: 0 };
    }
    lasso.current = null; drag.current = null;
    if (usedTool === "lasso") setCircuitAnalysis(analyzeSelection());
    if (usedTool === "lasso" && tool !== "lasso" && sel.current.size > 0) { // Seitentaste: Auswahl sofort bearbeitbar (Griffe, Kopieren, Löschen)
      setTool("lasso"); flash("Auswahl mit der Stift-Seitentaste · Lasso ist jetzt aktiv");
    }
    if (strokes.current !== before.current.strokes || (usedTool !== "text" && textFields.current !== before.current.texts) || imagesRef.current !== before.current.images) pushHist(before.current);
    if (flaeche && strokes.current !== before.current.strokes) { let mx = 0; const old = new Set(before.current.strokes); for (const q of strokes.current) if (!old.has(q)) for (const v of q.pts) mx = Math.max(mx, v.x); growRight(mx); }
    bump(); // 1 Geste = 1 Undo-Schritt
    schedule();
  };

  /* ───── Seiten-Management: leere Seite einfügen, Seiten umsortieren ───── */
  // Striche und Textfelder hängen per blockId an ihrem Block und speichern y relativ zu dessen Oberkante.
  // Die absolute Position ergibt sich bei jedem Rendern aus tops[blockId]; ändert sich die Reihenfolge der Blöcke,
  // wandern deshalb alle Elemente von selbst mit – es muss kein einziges Element angefasst werden.
  const pendingScroll = useRef<string | null>(null);
  useLayoutEffect(() => { // nach der Änderung zur betroffenen Seite scrollen
    const id = pendingScroll.current, sc = scRef.current;
    if (!id || !sc || topsRef.current[id] === undefined) return;
    pendingScroll.current = null;
    sc.scrollTo({ top: Math.max(0, topsRef.current[id] * zoomRef.current - 12), behavior: "smooth" });
  }, [blocks]);

  /** Verschiebt den Block fromIndex so, dass er danach an toIndex steht. Der freie Bereich am Ende bleibt fest. */
  const moveBlock = (fromIndex: number, toIndex: number) => {
    const bs = blocksRef.current, last = bs.length - 1;
    if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex) || fromIndex === toIndex) return;
    if (fromIndex < 0 || fromIndex >= last || toIndex < 0 || toIndex >= last) return;
    const s0 = snap();
    const next = bs.slice();
    const [b] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, b);
    pendingScroll.current = b.id;
    setBlocks(next);
    pushHist(s0);
  };

  /** Löscht eine einzelne PDF-Seite samt Strichen und Texten darauf. Nur im Löschmodus erreichbar; Rückgängig stellt alles wieder her. */
  const deletePdfPage = (blockId: string) => {
    const bs = blocksRef.current, b = bs.find((x) => x.id === blockId);
    if (!pdfDeleteMode || !b || b.kind !== "pdf") return;
    const s0 = snap();
    strokes.current = strokes.current.filter((s) => s.blockId !== blockId);
    textFields.current = textFields.current.filter((t) => t.blockId !== blockId);
    imagesRef.current = imagesRef.current.filter((im) => im.blockId !== blockId);
    stickiesRef.current = stickiesRef.current.filter((n) => n.blockId !== blockId);
    sel.current = new Set();
    setBlocks(bs.filter((x) => x.id !== blockId));
    pushHist(s0); bump(); schedule();
    flash(`PDF-Seite ${pdfPageLabel(b)} gelöscht · Rückgängig mit Strg+Z`);
  };
  /** Löscht ein eingefügtes Notizblatt (leere Seite ohne PDF) samt Strichen und Texten darauf; Rückgängig stellt alles wieder her. */
  const deleteNoteSheet = (blockId: string) => {
    const bs = blocksRef.current, i = bs.findIndex((x) => x.id === blockId), b = bs[i];
    if (!b || b.kind !== "blank" || i === bs.length - 1) return; // der freie Bereich am Ende bleibt immer bestehen
    const s0 = snap();
    strokes.current = strokes.current.filter((s) => s.blockId !== blockId);
    textFields.current = textFields.current.filter((t) => t.blockId !== blockId);
    imagesRef.current = imagesRef.current.filter((im) => im.blockId !== blockId);
    stickiesRef.current = stickiesRef.current.filter((n) => n.blockId !== blockId);
    sel.current = new Set();
    setBlocks(bs.filter((x) => x.id !== blockId));
    pushHist(s0); bump(); schedule();
    flash("Notizblatt gelöscht · Rückgängig mit Strg+Z");
  };
  /* ───── Seitenoptionen-Fenster (⋯ an jeder Seite in der Seitenansicht): verschieben, duplizieren, entfernen ───── */
  const [pageDlg, setPageDlg] = useState<{ id: string; confirm: boolean } | null>(null);
  const [pagesMenu, setPagesMenu] = useState(false);
  // Seitenaktionen-Menü schwebt fest über allem: in der schmalen, scrollbaren Seitenliste wurde es sonst abgeschnitten („SEIT…“)
  const [pagesMenuAt, setPagesMenuAt] = useState<{ top: number; left: number } | null>(null);
  const duplicateBlock = (blockId: string) => {
    const bs = blocksRef.current, i = bs.findIndex((x) => x.id === blockId), b = bs[i];
    if (!b || i === bs.length - 1) return;
    const s0 = snap(), id = uid(), copy: Block = { ...b, id };
    strokes.current = [...strokes.current, ...strokes.current.filter((s) => s.blockId === blockId).map((s) => ({ ...s, id: uid(), blockId: id }))];
    textFields.current = [...textFields.current, ...textFields.current.filter((t) => t.blockId === blockId).map((t) => ({ ...t, id: uid(), blockId: id }))];
    imagesRef.current = [...imagesRef.current, ...imagesRef.current.filter((im) => im.blockId === blockId).map((im) => ({ ...im, id: uid(), blockId: id }))];
    stickiesRef.current = [...stickiesRef.current, ...stickiesRef.current.filter((n) => n.blockId === blockId).map((n) => ({ ...n, id: uid(), blockId: id }))];
    const next = bs.slice(); next.splice(i + 1, 0, copy);
    pendingScroll.current = id; setBlocks(next); pushHist(s0); bump(); schedule();
    flash("Seite dupliziert · Rückgängig mit Strg+Z");
  };
  const removeBlock = (blockId: string) => {
    const b = blocksRef.current.find((x) => x.id === blockId);
    if (!b) return;
    if (b.kind === "blank") { deleteNoteSheet(blockId); return; }
    const bs = blocksRef.current, s0 = snap();
    strokes.current = strokes.current.filter((s) => s.blockId !== blockId);
    textFields.current = textFields.current.filter((t) => t.blockId !== blockId);
    imagesRef.current = imagesRef.current.filter((im) => im.blockId !== blockId);
    stickiesRef.current = stickiesRef.current.filter((n) => n.blockId !== blockId);
    sel.current = new Set();
    setBlocks(bs.filter((x) => x.id !== blockId));
    pushHist(s0); bump(); schedule();
    flash(`PDF-Seite ${pdfPageLabel(b)} entfernt · Rückgängig mit Strg+Z`);
  };
  /* ───── „Seite hier teilen“: PDF-Seite in zwei Blöcke schneiden, damit dazwischen Platz eingefügt werden kann ───── */
  const [splitAt, setSplitAt] = useState<{ id: string; y: number } | null>(null); // Teilen-Modus: Block und Schnitt (relativ zum Block)
  const splitDrag = useRef(false);
  /** Anteil dunkler Pixel je Zeile des sichtbaren Ausschnitts (1 Zeile ≈ 2 Einheiten) – für den Schnittvorschlag. */
  const pageRowInk = async (b: Block): Promise<Float32Array | null> => {
    const c = cropOf(b);
    let src: (CanvasImageSource & { width: number; height: number }) | null = null;
    try { const r = await kvGet<Blob>(rasterKey(b.docId!, b.pageNum!)); if (r instanceof Blob) src = await createImageBitmap(r); } catch { /* sonst pdf.js */ }
    if (!src) {
      const doc = docs.current.get(b.docId!);
      if (!doc) return null;
      const page = await doc.getPage(b.pageNum!), base = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 300 / base.width });
      const cv = document.createElement("canvas"); cv.width = vp.width; cv.height = vp.height;
      await page.render({ canvas: cv, canvasContext: cv.getContext("2d")!, viewport: vp } as Parameters<typeof page.render>[0]).promise;
      src = cv;
    }
    const W = 200, H = Math.max(10, Math.round(b.height / 2)), k = src.height / c.full;
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(src, 0, c.top * k, src.width, b.height * k, 0, 0, W, H);
    const d = ctx.getImageData(0, 0, W, H).data, rows = new Float32Array(H);
    for (let y = 0; y < H; y++) { let dark = 0; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (Math.min(d[i], d[i + 1], d[i + 2]) < 225) dark++; } rows[y] = dark / W; }
    cv.width = cv.height = 0;
    if (src instanceof ImageBitmap) src.close(); else if (src instanceof HTMLCanvasElement) { src.width = 0; src.height = 0; }
    return rows;
  };
  /** Teilen-Modus starten: Schnittlinie erscheint – zuerst in der Mitte, dann am weißen Streifen zwischen zwei Folien. */
  const startSplit = (b: Block) => {
    if (b.kind !== "pdf" || b.height < MIN_PART * 2 + 2) return;
    sel.current = new Set(); setSelImg(null);
    setSplitAt({ id: b.id, y: Math.round(b.height / 2) });
    scRef.current?.scrollTo({ top: Math.max(0, ((topsRef.current[b.id] ?? 0) - 40) * zoomRef.current), behavior: "smooth" });
    void pageRowInk(b).then((rows) => {
      if (!rows) return;
      const y = clamp(Math.round(suggestSplit(rows) * b.height), MIN_PART, b.height - MIN_PART);
      setSplitAt((cur) => (cur && cur.id === b.id && !splitDrag.current ? { ...cur, y } : cur));
    }).catch(() => { /* Vorschlag ist nur eine Hilfe */ });
  };
  const moveSplit = (e: React.PointerEvent<HTMLDivElement>, b: Block) => {
    const r = e.currentTarget.getBoundingClientRect(), y = ((e.clientY - r.top) / Math.max(1, r.height)) * b.height;
    setSplitAt({ id: b.id, y: clamp(Math.round(y), MIN_PART, b.height - MIN_PART) });
  };
  /** Mittelpunkt (relativ zum Block) – danach entscheidet sich, ob ein Element zur oberen oder unteren Hälfte gehört. */
  const midOfStroke = (s: Stroke) => { const bb = bbox(s); return (bb.y0 + bb.y1) / 2; };
  const confirmSplit = () => {
    const cur = splitAt;
    setSplitAt(null);
    if (!cur) return;
    const bs = blocksRef.current, b = bs.find((x) => x.id === cur.id);
    const r = b ? splitBlocks(bs, cur.id, cur.y, uid(), MIN_GAP) : null;
    if (!b || !r) { flash("Hier lässt sich die Seite nicht teilen – etwas weiter vom Rand entfernt versuchen"); return; }
    const s0 = snap(), up = r.upper.id, lo = r.lower.id, cut = r.upper.height;
    // Alles unterhalb der Schnittlinie (auch im Platz unter der Seite) wandert mit der unteren Hälfte
    strokes.current = strokes.current.map((s) => (s.blockId === up && midOfStroke(s) >= cut ? { ...s, blockId: lo, pts: s.pts.map((p) => ({ ...p, y: p.y - cut })) } : s));
    textFields.current = textFields.current.map((t) => (t.blockId === up && t.y + textH(t) / 2 >= cut ? { ...t, blockId: lo, y: t.y - cut } : t));
    imagesRef.current = imagesRef.current.map((im) => (im.blockId === up && im.y + im.h / 2 >= cut ? { ...im, blockId: lo, y: im.y - cut } : im));
    stickiesRef.current = stickiesRef.current.map((n) => (n.blockId === up && n.y + 15 >= cut ? { ...n, blockId: lo, y: n.y - cut } : n));
    // gleich etwas Platz zwischen den Hälften – dafür wird geteilt; am Griff ⇕ genau anpassen
    setBlocks(r.blocks.map((x) => (x.id === up ? { ...x, gap: MIN_GAP + SPACE_STEP } : x)));
    pushHist(s0); bump(); schedule();
    flash(`Seite ${pdfPageNo(b)} geteilt · Platz dazwischen eingefügt · Griff ⇕ ziehen = anpassen · Seitenoptionen › Teilung aufheben`);
  };
  /** Teilung aufheben: Block i und i+1 (obere und untere Hälfte) wieder zu einer Seite. Nur wenn der Platz dazwischen leer ist. */
  const mergeSplit = (i: number) => {
    const bs = blocksRef.current, a = bs[i];
    const r = mergeBlocks(bs, i);
    if (!a || !r) return;
    const inGap = (blockId: string, mid: number) => blockId === a.id && mid >= a.height;
    if (strokes.current.some((s) => inGap(s.blockId, midOfStroke(s))) || textFields.current.some((t) => inGap(t.blockId, t.y + textH(t) / 2))
      || imagesRef.current.some((im) => inGap(im.blockId, im.y + im.h / 2)) || stickiesRef.current.some((n) => inGap(n.blockId, n.y + 15))) {
      flash("Zwischen den Hälften steht noch etwas – erst den Platz leeren, dann die Teilung aufheben"); return;
    }
    const s0 = snap(), { upperId, lowerId, offset } = r;
    strokes.current = strokes.current.map((s) => (s.blockId === lowerId ? { ...s, blockId: upperId, pts: s.pts.map((p) => ({ ...p, y: p.y + offset })) } : s));
    textFields.current = textFields.current.map((t) => (t.blockId === lowerId ? { ...t, blockId: upperId, y: t.y + offset } : t));
    imagesRef.current = imagesRef.current.map((im) => (im.blockId === lowerId ? { ...im, blockId: upperId, y: im.y + offset } : im));
    stickiesRef.current = stickiesRef.current.map((n) => (n.blockId === lowerId ? { ...n, blockId: upperId, y: n.y + offset } : n));
    setBlocks(r.blocks); pushHist(s0); bump(); schedule();
    flash(`Teilung von Seite ${pdfPageNo(a)} aufgehoben · Rückgängig mit Strg+Z`);
  };
  useEffect(() => {
    if (!splitAt) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setSplitAt(null); else if (e.key === "Enter") { e.preventDefault(); confirmSplit(); } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const togglePdfDeleteMode = () => {
    const next = !pdfDeleteMode;
    setPdfDeleteMode(next);
    flash(next ? "Löschmodus AN: ✕ an einer PDF-Seite löscht sie" : "Löschmodus AUS: PDF-Seiten sind geschützt");
  };

  /* ───── Zwischenraum ───── */
  const setGap = (id: string, gap: number) => setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, gap: Math.max(MIN_GAP, gap) } : b)));
  /** Grafik aus dem Labor einfügen: NUR das Oszillogramm als normale Striche (Lasso, Radierer, Undo, Export funktionieren).
   *  Der rohe Protokolltext (Datum, Gerätenamen, Messwerte …) wird bewusst NICHT mehr in die Notiz geschrieben. */
  const insertLabRecord = (rec: LabRecord) => {
    if (!rec.scope) { flash("Nichts eingefügt · Übernommen wird nur die Grafik – bitte das Oszilloskop einschalten"); return; }
    const sc = scRef.current!, z = zoomRef.current, s0 = snap();
    const viewTop = sc.scrollTop / z + 24, viewBottom = (sc.scrollTop + sc.clientHeight) / z, b = blockAt(viewTop), top = topsRef.current[b.id] ?? 0;
    const x0 = 40, W = 400, H = 320;
    // Nicht über vorhandene Notizen legen: unter dem untersten Inhalt im sichtbaren Ausschnitt einfügen
    let freeY = viewTop;
    for (const st of strokes.current) { const t = topsRef.current[st.blockId] ?? 0, bb = bbox(st); if (t + bb.y1 >= viewTop && t + bb.y0 <= viewBottom && bb.x0 <= x0 + W && bb.x1 >= x0) freeY = Math.max(freeY, t + bb.y1 + 24); }
    for (const tf of textFields.current) { const r = textRect(tf); if (r.y1 >= viewTop && r.y0 <= viewBottom && r.x0 <= x0 + W && r.x1 >= x0) freeY = Math.max(freeY, r.y1 + 24); }
    const y = freeY - top;
    const newStrokes: Stroke[] = [];
    const dx = W / 10, dy = H / 8, P = (x: number, yy: number): Pt => ({ x, y: yy, p: 0.5 });
    const line = (pts: Pt[], color: string, sz: number, lineStyle: LineStyle = "solid"): Stroke => ({ id: uid(), blockId: b.id, tool: "pen", color, size: sz, penKind: "ballpoint", lineStyle, pts, raw: true });
    for (let i = 1; i < 10; i++) newStrokes.push(line([P(x0 + i * dx, y), P(x0 + i * dx, y + H)], "#cbd5e1", 0.8, i === 5 ? "solid" : "dotted"));
    for (let j = 1; j < 8; j++) newStrokes.push(line([P(x0, y + j * dy), P(x0 + W, y + j * dy)], "#cbd5e1", 0.8, j === 4 ? "solid" : "dotted"));
    newStrokes.push(line([P(x0, y), P(x0 + W, y), P(x0 + W, y + H), P(x0, y + H), P(x0, y)], "#475569", 1.4));
    for (const t of rec.scope.traces) {
      const step = Math.max(1, Math.floor(t.points.length / 600)), pts: Pt[] = [];
      for (let i = 0; i < t.points.length; i += step) pts.push(P(x0 + (i / (t.points.length - 1)) * W, y + H / 2 - clamp(t.points[i], -4, 4) * dy));
      newStrokes.push(line(pts, t.color, 1.8));
    }
    growTail(top + y + H + 200);
    strokes.current = [...strokes.current, ...newStrokes];
    pushHist(s0); bump(); schedule();
    const sc2 = scRef.current; if (sc2 && (top + y + H) * z > sc2.scrollTop + sc2.clientHeight) sc2.scrollTo({ top: (top + y) * z - 40, behavior: "smooth" });
    flash("Grafik eingefügt · Rückgängig mit Strg+Z");
  };
  /** Kleinster erlaubter Platz unter einer PDF-Seite: Notizen im Platz dürfen nicht unter die nächste Seite rutschen. */
  const gapFloor = (b: Block) => {
    let bottom = 0;
    for (const st of strokes.current) if (st.blockId === b.id) bottom = Math.max(bottom, bbox(st).y1);
    for (const t of textFields.current) if (t.blockId === b.id) bottom = Math.max(bottom, t.y + textH(t));
    return bottom > b.height + MIN_GAP / 2 ? Math.max(MIN_GAP, Math.ceil(bottom - b.height + 12)) : MIN_GAP;
  };
  /**
   * „Platz einfügen“ ist eine Funktion des Griffs ⇕ an den PDF-Seitengrenzen (Stift, Maus und Finger), kein eigener Knopf:
   * zwischen zwei PDF-Seiten nur ZIEHEN (größer/kleiner, genau so viel wie nötig) · Doppelklick = Platz entfernen.
   * Wo keine PDF-Seite folgt, fügt Antippen (＋) zusätzlich SPACE_STEP ein.
   */
  const startGapDrag = (e: React.PointerEvent, b: Block, allowTap: boolean) => {
    if (readOnlyRef.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (IS_IOS && e.pointerType === "touch") { startGapDragTouchIOS(e, b, allowTap); return; }
    e.stopPropagation(); e.preventDefault();
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ohne Capture geht es auch */ }
    const id = e.pointerId, y0 = e.clientY, g0 = b.gap, s0 = snap(), floor = gapFloor(b);
    let warned = false, moved = false;
    const mv = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      if (!moved && Math.abs(ev.clientY - y0) < 4) return; // kleines Zittern beim Antippen ist kein Ziehen
      moved = true;
      const want = g0 + (ev.clientY - y0) / zoomRef.current;
      if (want < floor - 1 && floor > MIN_GAP && !warned) { warned = true; flash("Im Platz stehen Notizen – zum weiteren Verkleinern erst radieren oder verschieben"); }
      setGap(b.id, Math.max(floor, want));
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      if (!moved && ev.type === "pointerup") {
        if (allowTap) { // ＋ antippen (keine PDF-Seite darunter): Platz in kleinen Schritten
          setGap(b.id, Math.max(b.gap, MIN_GAP) + SPACE_STEP);
          flash("Platz eingefügt · nochmal ＋ = mehr · Griff ziehen = genau anpassen");
        } else flash("Griff nach unten ziehen = Platz einfügen · nach oben = kleiner");
      }
      setTimeout(() => { if (blocksRef.current !== s0.blocks) pushHist(s0); }, 0);
    };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  };
  /**
   * iPad, Finger auf dem Griff ⇕/＋: Beim normalen Wischen über den Rand fuhr der Finger oft über den Griff und zog
   * ungewollt Platz zwischen den PDF-Seiten auf. Jetzt gilt: Wischen = scrollen (das System übernimmt). Ziehen nur nach
   * kurzem Festhalten (0,35 s) des Griffs; kurzes Antippen von ＋ fügt wie bisher Platz ein. Stift und Maus unverändert.
   */
  const startGapDragTouchIOS = (e: React.PointerEvent, b: Block, allowTap: boolean) => {
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement, id = e.pointerId, x0 = e.clientX, y0 = e.clientY, s0 = snap(), floor = gapFloor(b);
    let armed = false, gY = y0, g0 = b.gap, warned = false;
    const block = (ev: TouchEvent) => { if (ev.cancelable) ev.preventDefault(); }; // während des Ziehens nicht scrollen
    const timer = window.setTimeout(() => {
      armed = true; gY = y0; g0 = blocksRef.current.find((x) => x.id === b.id)?.gap ?? b.gap;
      try { el.setPointerCapture(id); } catch { /* ohne Capture geht es auch */ }
      window.addEventListener("touchmove", block, { passive: false });
      try { navigator.vibrate?.(10); } catch { /* nicht überall vorhanden */ }
      flash("Griff halten und ziehen: nach unten = Platz einfügen, nach oben = kleiner");
    }, 350);
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      window.removeEventListener("touchmove", block);
    };
    const mv = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      if (!armed) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) cleanup(); return; } // Wischen → System scrollt
      const want = g0 + (ev.clientY - gY) / zoomRef.current;
      if (want < floor - 1 && floor > MIN_GAP && !warned) { warned = true; flash("Im Platz stehen Notizen – zum weiteren Verkleinern erst radieren oder verschieben"); }
      setGap(b.id, Math.max(floor, want));
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const tap = !armed && ev.type === "pointerup";
      cleanup();
      if (tap && allowTap) { setGap(b.id, Math.max(b.gap, MIN_GAP) + SPACE_STEP); flash("Platz eingefügt · nochmal ＋ = mehr · Griff festhalten und ziehen = genau anpassen"); }
      else if (tap) flash("Griff kurz festhalten, dann ziehen: nach unten = Platz einfügen · nach oben = kleiner");
      setTimeout(() => { if (blocksRef.current !== s0.blocks) pushHist(s0); }, 0);
    };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  };
  /** ＋ auf leeren Seiten und am Ende der Notiz: die Schreibfläche wird um SPACE_STEP länger (Inhalt darunter rückt mit) */
  const extendBlank = (b: Block) => {
    const s0 = snap();
    setBlocks((list) => list.map((x) => (x.id === b.id ? { ...x, height: x.height + SPACE_STEP } : x)));
    pushHist(s0);
    flash("Mehr Platz eingefügt · nochmal ＋ = noch mehr");
  };
  const resetGap = (b: Block) => {
    const floor = gapFloor(b);
    if (Math.abs(b.gap - floor) < 1) return;
    const s0 = snap();
    setGap(b.id, floor);
    pushHist(s0);
    flash(floor > MIN_GAP ? "Platz auf die Notizen darin verkleinert" : "Platz entfernt · Rückgängig mit Strg+Z");
  };

  /* ───── Import: PDF, Office/Text (→ PDF) und Bilder; Seiten wählbar, Einfügen ohne Überschreiben ───── */
  /** Unterster belegter Punkt eines Blocks (Striche, Texte, Bilder), relativ zum Block */
  const contentBottom = (blockId: string) => {
    let y = 0;
    for (const s of strokes.current) if (s.blockId === blockId) y = Math.max(y, bbox(s).y1);
    for (const t of textFields.current) if (t.blockId === blockId) y = Math.max(y, t.y + t.height);
    for (const im of imagesRef.current) if (im.blockId === blockId) y = Math.max(y, im.y + im.h);
    return y;
  };
  /** Fügt neue Blöcke ein. „end“ hängt hinter alles Geschriebene an: Liegt im freien Bereich am Notizende schon Inhalt,
   *  wird er zu einem normalen Notizblatt (auf seinen Inhalt gekürzt) und dahinter entsteht ein neuer freier Bereich. */
  const insertBlocks = (bs: Block[], nb: Block[], insertAt: string): Block[] => {
    const tail = bs[bs.length - 1], tailUsed = tail && tail.kind === "blank" ? contentBottom(tail.id) : 0;
    const appendEnd = (): Block[] => tail && tail.kind === "blank"
      ? (tailUsed > 0 ? [...bs.slice(0, -1), { ...tail, height: Math.max(SPACE_STEP, Math.ceil(tailUsed + 60)), gap: MIN_GAP }, ...nb, { id: uid(), kind: "blank", height: 1200, gap: 0 }] : [...bs.slice(0, -1), ...nb, tail])
      : [...bs, ...nb];
    if (insertAt === "start") return [...nb, ...bs];
    if (insertAt.startsWith("after:")) {
      const i = bs.findIndex((b) => b.id === insertAt.slice(6));
      if (i >= 0 && i < bs.length - 1) return [...bs.slice(0, i + 1), ...nb, ...bs.slice(i + 1)];
    }
    return appendEnd();
  };
  const insertOptionsFor = (): { value: string; label: string }[] => {
    const bs = blocksRef.current, opts = [{ value: "end", label: "Am Ende der Notiz" }];
    const cur = bs.find((b) => b.id === activeBlock), lastId = bs[bs.length - 1]?.id;
    const nameOf = (b: Block) => b.kind === "pdf" ? `Seite ${pdfPageLabel(b)}` : "Notizblatt";
    if (cur && cur.id !== lastId) opts.push({ value: "after:" + cur.id, label: `Nach der aktuellen Seite (${nameOf(cur)})` });
    if (bs.length > 1) opts.push({ value: "start", label: "Am Anfang der Notiz" });
    bs.forEach((b, i) => { if (b.id !== lastId && b.id !== cur?.id) opts.push({ value: "after:" + b.id, label: `Nach ${nameOf(b)} (Position ${i + 1})` }); });
    return opts;
  };
  const pageText = async (doc: PDFDocumentProxy, n: number) => {
    try { const tc = await (await doc.getPage(n)).getTextContent(); return tc.items.map((it) => ("str" in it ? it.str : "")).join(" "); } catch { return ""; }
  };
  /** Erkennt ein fortgeschriebenes Skript: Stimmen die ersten Seiten mit einem schon importierten PDF überein,
   *  werden nur die neuen Seiten vorgeschlagen (Text-Vergleich, Leerraum und Groß/Klein egal). */
  const detectKnownPages = async (incoming: PDFDocumentProxy): Promise<PageSelectSuggestion | null> => {
    let best = 0;
    for (const id of new Set(blocksRef.current.map((b) => b.docId).filter(Boolean) as string[])) {
      const old = docs.current.get(id);
      if (!old) continue;
      let matched = 0;
      for (let i = 1; i <= Math.min(old.numPages, incoming.numPages, 600); i++) {
        const [a, b] = await Promise.all([pageText(old, i), pageText(incoming, i)]);
        if (normalizePageText(a) !== normalizePageText(b)) break;
        if (normalizePageText(b)) matched = i; // reine Bildseiten zählen nur, wenn danach Text übereinstimmt
      }
      best = Math.max(best, matched);
    }
    if (!best) return null;
    if (best >= incoming.numPages) return { pages: [], note: "Alle Seiten dieser Datei sind bereits in dieser Notiz (gleicher Text). Du kannst trotzdem Seiten auswählen." };
    const pages = Array.from({ length: incoming.numPages - best }, (_, k) => best + k);
    return { pages, note: `Seiten 1–${best} stimmen mit einem bereits importierten Dokument überein. Vorausgewählt sind nur die neuen Seiten ${best + 1}–${incoming.numPages}.` };
  };
  /* ───── Passwortgeschützte PDFs: einmal beim Import eingeben, danach merkt sich XNTS das Passwort auf diesem Gerät ───── */
  const [pwAsk, setPwAsk] = useState<{ name: string; wrong: boolean; resolve: (pw: string | null) => void } | null>(null);
  const askPassword = (name: string, wrong: boolean) => new Promise<string | null>((resolve) => setPwAsk({ name, wrong, resolve }));
  /** Öffnet eine PDF mit pdf.js. Fehlt das Passwort oder stimmt es nicht, fragt ein Fenster danach (Abbrechen → Fehler „PasswordCancel“). */
  const openPdf = async (data: ArrayBuffer, name: string, password?: string): Promise<{ doc: PDFDocumentProxy; password?: string }> => {
    const task = (await loadPdfJs()).getDocument({ data, password });
    let used = password, cancelled = false;
    task.onPassword = (update: (pw: string) => void, reason: number) => { // reason 2 = falsches Passwort
      void askPassword(name, reason === 2 || (reason === 1 && !!password && used === password)).then((pw) => {
        if (pw === null) { cancelled = true; void task.destroy(); return; }
        used = pw; update(pw);
      });
    };
    try { return { doc: await task.promise, password: used }; }
    catch (err) { if (cancelled) { const e = new Error("Passwort-Eingabe abgebrochen"); e.name = "PasswordCancel"; throw e; } throw err; }
  };
  const pdfErrorText = (err: unknown) => {
    const name = err instanceof Error ? err.name : "";
    return name === "PasswordException" ? "Das Passwort für diese PDF stimmt nicht – sie wurde nicht importiert."
      : isQuotaError(err) ? "Der Gerätespeicher ist voll – die Datei konnte nicht importiert werden."
      : err instanceof Error && err.message && !/Invalid PDF|leer/.test(err.message) && /[äöüß]|Datei|Office|Browser|Folie|Präsentation/i.test(err.message) ? err.message
      : "Diese Datei ist keine lesbare PDF und wurde nicht importiert.";
  };
  /** Schritt 1: Datei prüfen (Office/Text vorher in ein PDF umwandeln) und den Seitenauswahl-Dialog öffnen. */
  const importDocument = async (file: File) => {
    const kind = classifyFile(file);
    if (kind === "image") { setPendingImages([file]); return; }
    if (kind === "unsupported") { alert(/\.(doc|ppt|xls|xlsx)$/i.test(file.name) ? "Ältere Office-Formate (.doc, .ppt) und Excel werden nicht unterstützt. Bitte als .docx, .pptx oder PDF speichern." : "Dieses Dateiformat wird nicht unterstützt. Möglich sind PDF, Word (.docx), PowerPoint (.pptx), Text (.txt, .md) und Bilder."); return; }
    let pdfBlob: Blob = file, name = file.name, password: string | undefined;
    setSaved(kind === "pdf" ? "PDF wird geprüft …" : "Datei wird in Seiten umgewandelt …");
    let doc: PDFDocumentProxy;
    try {
      if (kind !== "pdf") { pdfBlob = await convertToPdf(file, (m) => setSaved(m)); name = file.name.replace(/\.[^.]+$/, "") + " (umgewandelt).pdf"; }
      const opened = await openPdf(await pdfBlob.arrayBuffer(), file.name); // zuerst prüfen: kaputte Dateien landen nicht in der Datenbank
      doc = opened.doc; password = opened.password;
      if (!doc.numPages) throw new Error("leer");
    } catch (err) {
      if (err instanceof Error && err.name === "PasswordCancel") { setSaved(""); return; } // Passwort-Fenster abgebrochen
      setSaved("Nicht importiert"); alert(pdfErrorText(err)); return;
    }
    setSaved("");
    let labels: string[] | null = null;
    try { labels = await doc.getPageLabels(); } catch { /* keine Beschriftungen */ }
    const renderThumb = async (i: number, cv: HTMLCanvasElement, width: number) => {
      const page = await doc.getPage(i + 1), base = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: width / base.width });
      cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
      await page.render({ canvas: cv, canvasContext: cv.getContext("2d")!, viewport: vp } as Parameters<PDFPageProxy["render"]>[0]).promise;
      page.cleanup();
    };
    const close = () => setPageDialog(null);
    setPageDialog({
      mode: "import", title: `„${file.name}“ importieren`,
      subtitle: kind === "pdf" ? `${doc.numPages} Seiten` : `${doc.numPages} ${doc.numPages === 1 ? "Seite" : "Seiten"} · automatisch in ein Seitenlayout umgewandelt (vereinfachte Darstellung)`,
      pageCount: doc.numPages, pageLabel: (i) => `Seite ${labels?.[i]?.trim() || i + 1}`, renderThumb, insertOptions: insertOptionsFor(),
      suggestion: detectKnownPages(doc), confirmLabel: (n) => `${n} ${n === 1 ? "Seite" : "Seiten"} importieren`,
      onCancel: () => { close(); void doc.loadingTask.destroy(); setSaved(""); },
      onConfirm: (r) => { close(); void commitPdfImport(doc, pdfBlob, r.pages, r.insertAt, name, password); },
    });
  };
  /** Schritt 2: gewählte Seiten als Blöcke einfügen, Original sichern, Vorschaubilder nur für diese Seiten erzeugen. */
  const commitPdfImport = async (doc: PDFDocumentProxy, blob: Blob, pages: number[], insertAt: string, name: string, password?: string) => {
    const docId = uid();
    try {
      await kvSet("pdf:" + docId, new Blob([blob], { type: "application/pdf" })); // Original als Blob offline sichern
      if (password) await kvSet("pdfpw:" + docId, password); // nur auf diesem Gerät: die PDF öffnet danach ohne erneute Eingabe
    }
    catch (err) { try { await kvDel("pdf:" + docId); await kvDel("pdfpw:" + docId); } catch { /* war nie gespeichert */ } setSaved("Nicht importiert"); alert(pdfErrorText(err)); void doc.loadingTask.destroy(); return; }
    docs.current.set(docId, doc);
    const nb: Block[] = [];
    for (const i of pages) {
      const vp = (await doc.getPage(i + 1)).getViewport({ scale: 1 });
      nb.push({ id: uid(), kind: "pdf", docId, pageNum: i + 1, height: Math.round((vp.height * PAGE_W) / vp.width), gap: MIN_GAP });
    }
    const s0 = snap();
    setBlocks((bs) => insertBlocks(bs, nb, insertAt)); // Seiten sofort sichtbar, ohne auf die Bilder zu warten
    pushHist(s0);
    pendingScroll.current = nb[0]?.id ?? null;
    flash(`${pages.length === doc.numPages ? "Alle " + pages.length : pages.length} ${pages.length === 1 ? "Seite" : "Seiten"} aus „${name}“ eingefügt${pages.length < doc.numPages ? ` (${formatPageRange(pages)})` : ""} · Rückgängig mit Strg+Z`);
    // Hintergrund: Rasterbilder im Web Worker erzeugen, in IndexedDB ablegen und den fertigen Seiten melden
    setSaved("PDF wird aufbereitet …");
    let done = 0;
    const ok = await rasterizeInWorker(await blob.arrayBuffer(), async (n, _total, img) => {
      const key = rasterKey(docId, n);
      await kvSet(key, img);
      window.dispatchEvent(new CustomEvent("pdfraster", { detail: key }));
      setSaved(`PDF wird aufbereitet … ${++done}/${pages.length}`);
    }, pages.map((i) => i + 1), password);
    setSaved(ok ? "PDF aufbereitet" : "PDF importiert (Vorschaubilder unvollständig, Seiten werden live gezeichnet)");
  };
  // Bilder: als Objekt auf der aktuellen Seite (Mitte des Bildschirms bzw. Ablageort) oder als eigene Seite
  const viewCenterDoc = () => {
    const sc = scRef.current, z = zoomRef.current;
    return sc ? { x: PAGE_W / 2, y: (sc.scrollTop + sc.clientHeight / 2) / z } : { x: PAGE_W / 2, y: 200 };
  };
  const insertImages = async (files: File[], asPage: boolean, at?: { x: number; y: number }) => {
    if (!canEdit) return;
    const prepared: { assetId: string; w: number; h: number }[] = [];
    const errors: string[] = [];
    setSaved(files.length > 1 ? `${files.length} Bilder werden vorbereitet …` : "Bild wird vorbereitet …");
    for (const f of files) {
      try {
        const img = await prepareImage(f), assetId = uid();
        await kvSet("img:" + assetId, img.blob);
        prepared.push({ assetId, w: img.w, h: img.h });
      } catch (err) { errors.push(isQuotaError(err) ? "Der Gerätespeicher ist voll – das Bild wurde nicht eingefügt." : err instanceof Error ? err.message : "Bild konnte nicht gelesen werden."); }
    }
    setSaved("");
    if (errors.length) alert([...new Set(errors)].join("\n\n"));
    if (!prepared.length) return;
    const s0 = snap();
    if (asPage) {
      const nb: Block[] = [], items: ImageItem[] = [];
      for (const p of prepared) {
        const h = Math.max(120, Math.round((PAGE_W * p.h) / p.w)), b: Block = { id: uid(), kind: "blank", height: h, gap: MIN_GAP };
        nb.push(b); items.push({ id: uid(), blockId: b.id, assetId: p.assetId, x: 0, y: 0, w: PAGE_W, h });
      }
      imagesRef.current = [...imagesRef.current, ...items];
      const cur = blocksRef.current.find((b) => b.id === activeBlock);
      setBlocks((bs) => insertBlocks(bs, nb, cur && cur.id !== bs[bs.length - 1]?.id ? "after:" + cur.id : "end"));
      pendingScroll.current = nb[0].id;
      flash(prepared.length === 1 ? "Bild als neue Seite eingefügt" : `${prepared.length} Bilder als neue Seiten eingefügt`);
    } else {
      const c = at ?? viewCenterDoc(), items: ImageItem[] = [];
      prepared.forEach((p, k) => {
        const w = Math.min(p.w, PAGE_W * 0.62), h = (w * p.h) / p.w;
        const x = clamp(c.x - w / 2 + k * 24, 0, Math.max(0, PAGE_W - w)), absY = Math.max(0, c.y - (at ? 0 : h / 2) + k * 24), b = blockAt(absY);
        items.push({ id: uid(), blockId: b.id, assetId: p.assetId, x, y: absY - (topsRef.current[b.id] ?? 0), w, h });
        growTail(absY + h);
      });
      imagesRef.current = [...imagesRef.current, ...items];
      setTool("lasso"); setSelImg(items[items.length - 1].id);
      flash("Bild eingefügt · mit dem Lasso verschieben, an der Ecke skalieren, ✕ entfernt es");
    }
    pushHist(s0); bump(); schedule();
  };
  /** Gescannte Teile in echter Größe untereinander, linksbündig auf die gewählte Seite (1 mm = 794/210 Einheiten). Danach gemeinsam ausgewählt. */
  const insertScans = async (items: ScanResult[], pageId: string) => {
    const MM = PAGE_W / 210, b = blocksRef.current.find((x) => x.id === pageId) ?? blocksRef.current[0], s0 = snap(), urls: Record<string, string> = {}, out: ImageItem[] = [];
    try {
      const top = topsRef.current[b.id] ?? 0, vis = b.id === activeBlock ? Math.max(0, viewCenterDoc().y - top - 200) : 0;
      let y = Math.max(10 * MM, Math.min(vis, b.height - 40));
      for (const it of items) {
        const assetId = uid(); await kvSet("img:" + assetId, it.blob); urls[assetId] = URL.createObjectURL(it.blob);
        const w = Math.min(it.wMm * MM, PAGE_W - 20 * MM), h = (w * it.hMm) / it.wMm;
        out.push({ id: uid(), blockId: b.id, assetId, x: 10 * MM, y, w, h }); y += h + 6 * MM; growTail(top + y);
      }
    } catch (err) { flash(isQuotaError(err) ? "Der Gerätespeicher ist voll – Scan nicht eingefügt" : "Scan konnte nicht eingefügt werden"); return; }
    setImgUrls((u) => ({ ...u, ...urls }));
    imagesRef.current = [...imagesRef.current, ...out];
    setScanOpen(false); setTool("lasso");
    if (out.length === 1) setSelImg(out[0].id); else { sel.current = new Set(out.map((q) => q.id)); setSelImg(null); }
    pushHist(s0); bump(); schedule();
    scRef.current?.scrollTo({ top: Math.max(0, ((topsRef.current[b.id] ?? 0) + out[0].y - 60) * zoomRef.current), behavior: "smooth" });
    flash(out.length > 1 ? `${out.length} Teile in echter Größe eingefügt · gemeinsam verschieben oder an den Ecken skalieren` : "Scan in echter Größe eingefügt · verschieben oder an den Ecken skalieren");
  };
  /** Safari ließ nach dem Löschen Reste der Knöpfe stehen, die über den Bildrand hinausragen: die ganze Ebene einmal neu malen lassen. */
  const repaintLayer = () => requestAnimationFrame(() => { const el = zoomLayerRef.current; if (!el || liveView.current) return; el.style.opacity = "0.999"; requestAnimationFrame(() => { el.style.opacity = ""; }); });
  const deleteImage = (id: string) => {
    if (!imagesRef.current.some((im) => im.id === id)) return;
    const s0 = snap();
    imagesRef.current = imagesRef.current.filter((im) => im.id !== id);
    setSelImg(null); pushHist(s0); bump(); repaintLayer();
    flash("Bild entfernt · Rückgängig mit Strg+Z");
  };
  /** Bild mit dem Lasso verschieben („move“) oder an der Ecke proportional skalieren („resize“). */
  /** Ganze (unbeschnittene) Bildfläche eines Bildes in Seiteneinheiten (y relativ zum Block) */
  const fullBox = (im: ImageItem) => {
    const c = im.crop ?? FULL_CROP, w = im.w / c.w, h = im.h / c.h;
    return { x: im.x - c.x * w, y: im.y - c.y * h, w, h };
  };
  const startCrop = () => {
    const im = imagesRef.current.find((x) => x.id === selImg);
    if (!im) return;
    if (im.anchor) { flash("Verankert – zum Zuschneiden erst „Anker lösen“"); return; }
    setCropEdit({ id: im.id, c: im.crop ?? FULL_CROP, aspect: null });
  };
  const setCropAspect = (aspect: number | null) => setCropEdit((ce) => {
    if (!ce) return ce;
    const im = imagesRef.current.find((x) => x.id === ce.id);
    if (!im || !aspect) return { ...ce, aspect };
    const fb = fullBox(im), c = { ...ce.c };
    // Mitte behalten, größtmöglicher Ausschnitt mit diesem Seitenverhältnis innerhalb des aktuellen
    let w = c.w * fb.w, h = c.h * fb.h;
    if (w / h > aspect) w = h * aspect; else h = w / aspect;
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2, nw = w / fb.w, nh = h / fb.h;
    return { ...ce, aspect, c: { x: clamp(cx - nw / 2, 0, 1 - nw), y: clamp(cy - nh / 2, 0, 1 - nh), w: nw, h: nh } };
  });
  const finishCrop = () => {
    const ce = cropEdit, im = ce && imagesRef.current.find((x) => x.id === ce.id);
    setCropEdit(null);
    if (!ce || !im) return;
    const fb = fullBox(im), c = ce.c, full = c.x <= 0.001 && c.y <= 0.001 && c.w >= 0.999 && c.h >= 0.999, s0 = snap();
    imagesRef.current = imagesRef.current.map((x) => (x.id === im.id ? anchoredImage({ ...x, x: fb.x + c.x * fb.w, y: fb.y + c.y * fb.h, w: c.w * fb.w, h: c.h * fb.h, crop: full ? undefined : c }) : x));
    pushHist(s0); bump(); schedule();
    flash(full ? "Ganzes Bild" : "Zugeschnitten · der Rest bleibt erhalten („Zuschneiden“ › Zurücksetzen)");
  };
  /** Zuschnitt-Griff ziehen: k 0–3 Ecken, 4 = Ausschnitt verschieben */
  const startCropDrag = (e: React.PointerEvent, k: 0 | 1 | 2 | 3 | 4) => {
    const ce = cropEdit, im = ce && imagesRef.current.find((x) => x.id === ce.id);
    if (!ce || !im) return;
    e.stopPropagation(); e.preventDefault();
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* ältere WebViews */ }
    const fb = fullBox(im), z = zoomRef.current, x0 = e.clientX, y0 = e.clientY, c0 = ce.c, MIN = 0.04;
    const move = (ev: PointerEvent) => {
      const fx = (ev.clientX - x0) / z / fb.w, fy = (ev.clientY - y0) / z / fb.h;
      let { x, y, w, h } = c0;
      if (k === 4) { x = clamp(c0.x + fx, 0, 1 - c0.w); y = clamp(c0.y + fy, 0, 1 - c0.h); }
      else {
        const left = k === 0 || k === 3, topSide = k === 0 || k === 1;
        let x1 = c0.x + c0.w, y1 = c0.y + c0.h;
        if (left) x = clamp(c0.x + fx, 0, x1 - MIN); else x1 = clamp(x1 + fx, x + MIN, 1);
        if (topSide) y = clamp(c0.y + fy, 0, y1 - MIN); else y1 = clamp(y1 + fy, y + MIN, 1);
        w = x1 - x; h = y1 - y;
        if (ce.aspect) { // festes Seitenverhältnis: Höhe folgt der Breite (an der gegriffenen Ecke)
          let hp = (w * fb.w) / ce.aspect / fb.h;
          if (hp > (topSide ? c0.y + c0.h : 1 - c0.y)) { hp = topSide ? c0.y + c0.h : 1 - c0.y; w = (hp * fb.h * ce.aspect) / fb.w; if (left) x = c0.x + c0.w - w; }
          if (topSide) y = c0.y + c0.h - hp; h = hp;
        }
      }
      setCropEdit((cur) => (cur ? { ...cur, c: { x, y, w, h } } : cur));
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  };
  const toggleImgFree = () => {
    const im = imagesRef.current.find((x) => x.id === selImg);
    if (!im) return;
    const s0 = snap();
    imagesRef.current = imagesRef.current.map((x) => (x.id === im.id ? { ...x, free: x.free ? undefined : true } : x));
    pushHist(s0); bump();
    flash(im.free ? "Seitenverhältnis fest · Ecken skalieren proportional" : "Seitenverhältnis frei · Kantengriffe ziehen in eine Richtung");
  };
  const startImageDrag = (e: React.PointerEvent, im: ImageItem, mode: "move" | "resize", corner: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 = 2) => { // corner: 0 oben links, 1 oben rechts, 2 unten rechts, 3 unten links · 4–7 Kanten oben/rechts/unten/links (nur bei freiem Seitenverhältnis)
    if (!canEdit || tool !== "lasso") return;
    e.stopPropagation(); e.preventDefault();
    setSelImg(im.id);
    if (im.anchor) { flash("Verankert – bleibt an seinem Platz · „Anker lösen“ zum Verschieben oder Skalieren"); return; }
    const s0 = snap(), z = zoomRef.current, x0 = e.clientX, y0 = e.clientY, top0 = topsRef.current[im.blockId] ?? 0;
    let changed = false;
    const target = e.currentTarget as Element;
    try { target.setPointerCapture(e.pointerId); } catch { /* ältere WebViews */ }
    const fitW = PAGE_W - 48, snapR = 10 / z;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) / z, dy = (ev.clientY - y0) / z;
      if (!changed && Math.hypot(dx, dy) * z < 3) return;
      changed = true;
      imagesRef.current = imagesRef.current.map((x) => {
        if (x.id !== im.id) return x;
        if (mode === "move") return { ...x, x: clamp(im.x + dx, 24 - im.w, PAGE_W - 24), y: Math.max(-top0, im.y + dy) };
        if (corner >= 4) { // Kante: nur eine Richtung (Seitenverhältnis frei)
          if (corner === 5 || corner === 7) { let w = clamp(im.w + (corner === 5 ? dx : -dx), 16, PAGE_W * 2); if (Math.abs(w - fitW) < snapR) w = fitW; return { ...x, w, x: corner === 7 ? im.x + im.w - w : im.x }; }
          const h = clamp(im.h + (corner === 6 ? dy : -dy), 16, PAGE_W * 3); return { ...x, h, y: corner === 4 ? im.y + im.h - h : im.y };
        }
        const sx = corner === 1 || corner === 2 ? 1 : -1, sy = corner >= 2 ? 1 : -1;
        let w: number, h: number;
        if (im.free) { w = clamp(im.w + sx * dx, 16, PAGE_W * 2); h = clamp(im.h + sy * dy, 16, PAGE_W * 3); if (Math.abs(w - fitW) < snapR) w = fitW; }
        else {
          w = clamp(im.w + Math.max(sx * dx, (sy * dy * im.w) / im.h), 32, PAGE_W * 2);
          if (Math.abs(w - fitW) < snapR) w = fitW; // rastet auf Seitenbreite ein
          h = (w * im.h) / im.w;
        }
        return { ...x, w, h, x: sx < 0 ? im.x + im.w - w : im.x, y: sy < 0 ? im.y + im.h - h : im.y };
      });
      bump();
    };
    const up = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      if (!changed) return;
      imagesRef.current = imagesRef.current.map((x) => { // Neuzuordnung: Block = der, in dem die Bildmitte liegt
        if (x.id !== im.id) return x;
        const abs = (topsRef.current[x.blockId] ?? 0) + x.y, b = blockAt(abs + x.h / 2);
        growTail(abs + x.h);
        return { ...x, blockId: b.id, y: abs - (topsRef.current[b.id] ?? 0) };
      });
      pushHist(s0); bump();
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  };
  // Bilddaten aus IndexedDB als Object-URLs bereitstellen (einmal je Bild)
  const imageKey = imagesRef.current.map((im) => im.assetId).join(",");
  useEffect(() => {
    let alive = true;
    const missing = [...new Set(imagesRef.current.map((im) => im.assetId))].filter((a) => !(a in imgUrls));
    if (!missing.length) return;
    (async () => {
      const add: Record<string, string> = {};
      for (const a of missing) { try { const b = await kvGet<Blob>("img:" + a); if (b instanceof Blob) add[a] = URL.createObjectURL(b); } catch { /* Bild fehlt */ } }
      if (alive && Object.keys(add).length) setImgUrls((m) => ({ ...m, ...add })); else Object.values(add).forEach((u) => URL.revokeObjectURL(u));
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageKey]);
  const imgUrlsRef = useRef(imgUrls); imgUrlsRef.current = imgUrls;
  useEffect(() => () => { Object.values(imgUrlsRef.current).forEach((u) => URL.revokeObjectURL(u)); }, []);
  useEffect(() => { if (tool !== "lasso") setSelImg(null); }, [tool]);

  /* ───── PDF-Export: Leinwand in A4-Kacheln (794×1123 px, 2× Auflösung) ───── */
  // Export: erst die Seitenauswahl (gleiche Optionen wie beim Import), dann der unveränderte PDF-Export der gewählten A4-Seiten
  const exportPdf = () => {
    const pages = exportPageCount(), renderer = makeExportRenderer();
    const close = () => { setPageDialog(null); renderer.dispose(); };
    setPageDialog({
      mode: "export", title: "Als PDF exportieren", subtitle: `${pages} ${pages === 1 ? "Seite" : "Seiten"} · Papier A4, PDF-Seiten in Originalgröße · 100 %`, pageCount: pages,
      renderThumb: async (i, cv, width) => { const S = width / PAGE_W; cv.width = Math.round(PAGE_W * S); cv.height = Math.round((renderer.pages[i]?.h ?? EXPORT_TH) * S); await renderer.tile(cv, i, S, true); },
      confirmLabel: (n) => `${n} ${n === 1 ? "Seite" : "Seiten"} exportieren`,
      onCancel: close,
      onConfirm: (r) => { close(); void runExport(r.pages, pages); },
    });
  };
  /* ───── Bild-Export: gewählte Seiten als PNG/JPG (mehrere Seiten als ZIP) ───── */
  const exportImages = () => {
    const pages = exportPageCount(), renderer = makeExportRenderer();
    const close = () => { setPageDialog(null); renderer.dispose(); };
    setPageDialog({
      mode: "export", title: "Als Bild exportieren", subtitle: `${pages} ${pages === 1 ? "Seite" : "Seiten"} · ein Bild je Seite`, pageCount: pages, imageOptions: true,
      renderThumb: async (i, cv, width) => { const S = width / PAGE_W; cv.width = Math.round(PAGE_W * S); cv.height = Math.round((renderer.pages[i]?.h ?? EXPORT_TH) * S); await renderer.tile(cv, i, S, true); },
      confirmLabel: (n) => n === 1 ? "Bild erstellen" : `${n} Bilder erstellen`,
      onCancel: close,
      onConfirm: (r) => { close(); void runImageExport(r.pages, r.image ?? { fmt: "png", scale: 6, inkOnly: false }); },
    });
  };
  const canvasBlob = (cv: HTMLCanvasElement, fmt: "png" | "jpg") => new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("Bild konnte nicht erzeugt werden"))), fmt === "jpg" ? "image/jpeg" : "image/png", 0.95));
  const runImageExport = async (sel: number[], o: ImageExportOptions) => {
    setSaved("Erzeuge Bilder …");
    const renderer = makeExportRenderer(), base = (title?.split(" › ").pop() || "Notiz").replace(/[\\/:*?"<>|]/g, "-"), ext = o.fmt === "jpg" ? "jpg" : "png";
    const files: { blob: Blob; name: string }[] = [];
    try {
      for (let k = 0; k < sel.length; k++) {
        const pg = renderer.pages[sel[k]];
        if (!pg) continue;
        const S = maxCanvasScale(PAGE_W, pg.h, o.scale); // so scharf wie möglich, aber unter der Canvas-Grenze von iPadOS
        const cv = document.createElement("canvas"); cv.width = Math.round(PAGE_W * S); cv.height = Math.round(pg.h * S);
        await renderer.tile(cv, sel[k], S, false, o.inkOnly);
        files.push({ blob: await canvasBlob(cv, o.fmt), name: `${base} Seite ${String(sel[k] + 1).padStart(String(renderer.pages.length).length, "0")}.${ext}` });
        cv.width = cv.height = 0;
        if (sel.length > 3) setSaved(`Erzeuge Bilder … ${k + 1}/${sel.length}`);
      }
    } catch (err) { setSaved(isQuotaError(err) ? "Export fehlgeschlagen: Speicher voll" : "Bild-Export fehlgeschlagen – bitte erneut versuchen"); return; }
    finally { renderer.dispose(); }
    if (!files.length) return;
    setSaved("");
    // Teilen erst nach einem frischen Fingertipp: das Erzeugen dauert, danach erlaubt das iPad das Teilen-Menü sonst nicht mehr
    setShareReady({ files, zipName: `${base} (Seiten ${formatPageRange(sel).replace(/–/g, "-")}).zip` });
  };
  /** Lasso-Auswahl (Striche, Texte, Bilder) als PNG mit durchsichtigem Hintergrund teilen/speichern */
  const exportSelectionImage = async () => {
    const imgSel = imagesRef.current.filter((im) => sel.current.has(im.id) || im.id === selImg);
    const bb = sel.current.size ? selBox() : (() => { const im = imgSel[0]; if (!im) return null; const t = topsRef.current[im.blockId] ?? 0; return { x0: im.x - 8, y0: t + im.y - 8, x1: im.x + im.w + 8, y1: t + im.y + im.h + 8 }; })();
    if (!bb) return;
    const w = bb.x1 - bb.x0, h = bb.y1 - bb.y0, S = maxCanvasScale(w, h, 6); // scharf genug zum Heranzoomen
    const cv = document.createElement("canvas"); cv.width = Math.max(1, Math.round(w * S)); cv.height = Math.max(1, Math.round(h * S));
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    setSaved("Bild wird erstellt …");
    try {
      ctx.scale(S, S); ctx.translate(-bb.x0, -bb.y0);
      for (const im of imgSel) {
        const t = (topsRef.current[im.blockId] ?? 0) + im.y, url = imgUrls[im.assetId];
        if (!url) continue;
        const el = new Image(); el.src = url; await el.decode().catch(() => undefined);
        if (im.tint) { const tc = document.createElement("canvas"); tc.width = el.naturalWidth || 1; tc.height = el.naturalHeight || 1; const tx = tc.getContext("2d")!; tx.drawImage(el, 0, 0); tx.globalCompositeOperation = "source-in"; tx.fillStyle = im.tint; tx.fillRect(0, 0, tc.width, tc.height); drawImg(ctx, tc, tc.width, tc.height, im, t); tc.width = tc.height = 0; }
        else drawImg(ctx, el, el.naturalWidth || 1, el.naturalHeight || 1, im, t);
      }
      for (const st of strokes.current) if (sel.current.has(st.id)) { if (st.tool === "highlighter") { ctx.save(); ctx.globalAlpha = HL_OPACITY_LIGHT; paint(ctx, st, 0, 0, st.color, true, true, 1); ctx.restore(); } else if (st.tape) paint(ctx, st, 0, 0, st.color); else paintInk(ctx, st, 0, 0, "pdf"); }
      for (const t of textFields.current) if (sel.current.has(t.id)) {
        const lh = t.fontSize * 1.375; let y = (topsRef.current[t.blockId] ?? 0) + t.y + 2;
        ctx.save(); ctx.fillStyle = t.color; ctx.font = `${t.fontSize}px sans-serif`; ctx.textBaseline = "top";
        const th = strokeHalo(t, "pdf"); if (th) { ctx.shadowColor = th; ctx.shadowBlur = clamp(1.3 * S, 1.5, 7); }
        for (const line of t.text.split("\n")) { ctx.fillText(line, t.x + 2, y); y += lh; }
        ctx.restore();
      }
      const blob = await canvasBlob(cv, "png"), name = `${(title?.split(" › ").pop() || "Notiz")} Ausschnitt.png`;
      setSaved(""); setShareReady({ files: [{ blob, name }], zipName: name });
    } catch { setSaved("Bild konnte nicht erstellt werden"); }
    finally { cv.width = cv.height = 0; }
  };
  /* ───── PDF/A-2b (Archiv, 1.0.40): gleiche Seiten wie „Als PDF“, plus sRGB-Profil, XMP, Dokument-ID und durchsuchbarer Text (Noto Sans eingebettet) ───── */
  const exportPdfA = () => {
    const pages = exportPageCount(), renderer = makeExportRenderer();
    const close = () => { setPageDialog(null); renderer.dispose(); };
    setPageDialog({
      mode: "export", title: "Als PDF/A exportieren (Archiv)", subtitle: `${pages} ${pages === 1 ? "Seite" : "Seiten"} · PDF/A-2b für die Langzeit-Archivierung · Text durchsuchbar`, pageCount: pages,
      renderThumb: async (i, cv, width) => { const S = width / PAGE_W; cv.width = Math.round(PAGE_W * S); cv.height = Math.round((renderer.pages[i]?.h ?? EXPORT_TH) * S); await renderer.tile(cv, i, S, true); },
      confirmLabel: (n) => `${n} ${n === 1 ? "Seite" : "Seiten"} als PDF/A exportieren`,
      onCancel: close,
      onConfirm: (r) => { close(); void runExportA(r.pages, pages); },
    });
  };
  const runExportA = async (sel: number[], total: number) => {
    setSaved("Exportiere PDF/A …");
    const renderer = makeExportRenderer();
    try {
      const [{ buildPdfA }, fk, icc, font] = await Promise.all([
        import("./pdfa"), import("@pdf-lib/fontkit"),
        fetch(import.meta.env.BASE_URL + "pdfa/sRGB.icc").then((x) => x.arrayBuffer()),
        fetch(import.meta.env.BASE_URL + "pdfa/NotoSans-Regular.ttf").then((x) => x.arrayBuffer()),
      ]);
      const S = 2, out: import("./pdfa").PdfAPage[] = [];
      for (let k = 0; k < sel.length; k++) {
        const pg = renderer.pages[sel[k]];
        if (!pg) continue;
        const k0 = exportScale(endless ? undefined : fmtRef.current);
        let outW = PAGE_W * k0, outH = pg.h * k0;
        const pd = pg.pdf && pg.block.docId ? docs.current.get(pg.block.docId) : undefined;
        if (pd) { try { const v = (await pd.getPage(pg.block.pageNum!)).getViewport({ scale: 1 }); outW = v.width / 0.75; outH = (v.height / 0.75) * (pg.block.height / cropOf(pg.block).full); } catch { /* Seitenbreite */ } }
        const cv = document.createElement("canvas"); cv.width = PAGE_W * S; cv.height = Math.round(pg.h * S);
        await renderer.tile(cv, sel[k], S);
        const jpeg = new Uint8Array(await (await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("Bild"))), "image/jpeg", 0.92))).arrayBuffer());
        cv.width = 0; cv.height = 0;
        const u = (outW / PAGE_W) * 0.75; // Notiz-Einheit → Punkt
        const texts = textFields.current.filter((tf) => tf.text.trim()).map((tf) => ({ tf, y: (topsRef.current[tf.blockId] ?? 0) + tf.y }))
          .filter(({ y }) => y >= pg.y0 && y < pg.y0 + pg.h).map(({ tf, y }) => ({ x: tf.x * u, y: (y - pg.y0) * u, size: tf.fontSize * u, text: tf.text, invisible: true }));
        out.push({ wPt: outW * 0.75, hPt: outH * 0.75, jpeg, texts });
        if (sel.length > 3) setSaved(`Erzeuge PDF/A … ${k + 1}/${sel.length}`);
      }
      const base = title?.split(" › ").pop() || "Notiz";
      const bytes = await buildPdfA({ title: base, pages: out, icc: new Uint8Array(icc), font: new Uint8Array(font), fontkit: fk.default ?? fk });
      await saveFile(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), (sel.length < total ? `${base} (Seiten ${formatPageRange(sel).replace(/–/g, "-")})` : base) + " (PDF-A).pdf");
      setSaved("Exportiert (PDF/A)");
    } catch (err) { setSaved(isQuotaError(err) ? "Export fehlgeschlagen: Speicher voll" : "PDF/A-Export fehlgeschlagen – bitte erneut versuchen"); }
    finally { renderer.dispose(); }
  };
  const runExport = async (sel: number[], total: number) => {
    setSaved("Exportiere …");
    try { await exportPdfInner(sel, total); }
    catch (err) { setSaved(isQuotaError(err) ? "Export fehlgeschlagen: Speicher voll" : "Export fehlgeschlagen – bitte erneut versuchen"); }
  };
  const EXPORT_TH = endless ? A4_H : pageH; // Druckseite der Notiz (Format aus „Neue Notiz“; ältere Notizen: A4 hoch)
  /** Zeichnet das Bild einer ganzen PDF-Seite so, dass nur der Ausschnitt des Blocks (geteilte Seite) bei y = t zu sehen ist. */
  const drawPdfPart = (ctx: CanvasRenderingContext2D, img: CanvasImageSource, b: Block, t: number) => {
    const c = cropOf(b);
    if (!b.crop) { ctx.drawImage(img, 0, t, PAGE_W, b.height); return; }
    ctx.save(); ctx.beginPath(); ctx.rect(0, t, PAGE_W, b.height); ctx.clip();
    ctx.drawImage(img, 0, t - c.top, PAGE_W, c.full);
    ctx.restore();
  };
  /**
   * Druckseiten in der Reihenfolge der Notiz: jede PDF-Seite bleibt eine eigene Seite (Originalgröße), Papier wird an den
   * A4-Grenzen getrennt (genau dort, wo die Seitengrenzen angezeigt werden). Nichts wird verkleinert.
   */
  const exportPages = (): { y0: number; h: number; contentH: number; block: Block; pdf: boolean }[] => {
    const bs = blocksRef.current, out: { y0: number; h: number; contentH: number; block: Block; pdf: boolean }[] = [];
    let end = 0; // Ende des Inhalts im freien Bereich am Schluss
    const lastId = bs[bs.length - 1]?.id;
    for (const s of strokes.current) if (s.blockId === lastId) end = Math.max(end, bbox(s).y1 + 20);
    for (const t of textFields.current) if (t.blockId === lastId) end = Math.max(end, t.y + t.height + 20);
    for (const im of imagesRef.current) if (im.blockId === lastId) end = Math.max(end, im.y + im.h);
    for (const n of stickiesRef.current) if (n.blockId === lastId) end = Math.max(end, n.y + (n.geo ? geoBounds(drawGeo(n.geo)).y1 + 20 : n.cmt ? 20 : n.tbl ? n.tbl.rows.reduce((a, b) => a + b, 0) + 30 : 140));
    const paper = (b: Block, y0: number, len: number) => { for (let y = 0; y < len - 1; y += EXPORT_TH) out.push({ y0: y0 + y, h: EXPORT_TH, contentH: Math.min(EXPORT_TH, len - y), block: b, pdf: false }); };
    for (const b of bs) {
      const t = topsRef.current[b.id] ?? 0;
      if (b.kind === "pdf") { out.push({ y0: t, h: b.height, contentH: b.height, block: b, pdf: true }); if (b.gap > MIN_GAP) paper(b, t + b.height, b.gap); }
      else if (b.id !== lastId) paper(b, t, b.height);
      else if (end > 0 || !out.length) paper(b, t, Math.min(b.height, Math.max(end, EXPORT_TH))); // freier Bereich am Ende: nur so weit wie beschrieben
    }
    return out;
  };
  const exportPageCount = () => exportPages().length;
  /** Zeichnet A4-Kachel i in ein Canvas (Maßstab S). Gleiche Reihenfolge wie bisher: Papier/PDF → Bilder → Textmarker → Schrift → Texte. */
  const makeExportRenderer = () => {
    const bs = blocksRef.current, bmp = new Map<string, CanvasImageSource & { width: number; height: number }>(), imgs = new Map<string, ImageBitmap | null>();
    const free = (c: unknown) => { if (c instanceof HTMLCanvasElement) { c.width = 0; c.height = 0; } else if (c instanceof ImageBitmap) c.close(); };
    // PDF-Seiten werden erst für die Kachel gerendert, die sie braucht, und danach wieder freigegeben (spart Speicher bei langen PDFs).
    // Vorschau (thumb): vorhandene Rasterbilder genügen; für das PDF selbst wird wie bisher scharf mit pdf.js gerendert.
    const pages = exportPages();
    const ensureBitmaps = async (y0: number, TH: number, S: number, thumb: boolean) => {
      const needed = bs.filter((b) => b.kind === "pdf" && !(topsRef.current[b.id] + b.height + b.gap < y0 || topsRef.current[b.id] > y0 + TH));
      const tag = (b: Block) => `${b.id}@${thumb ? "t" : S}`;
      if (!thumb) for (const [id, c] of bmp) if (!needed.some((b) => tag(b) === id)) { free(c); bmp.delete(id); }
      for (const b of needed) {
        if (bmp.has(tag(b))) continue;
        if (thumb) {
          try { const r = await kvGet<Blob>(rasterKey(b.docId!, b.pageNum!)); if (r instanceof Blob) { bmp.set(tag(b), await createImageBitmap(r)); continue; } } catch { /* sonst pdf.js */ }
        }
        const doc = docs.current.get(b.docId!);
        if (!doc) continue;
        const page = await doc.getPage(b.pageNum!), base = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: (PAGE_W / base.width) * S });
        const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
        await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp } as Parameters<typeof page.render>[0]).promise;
        bmp.set(tag(b), c);
      }
      return (b: Block) => bmp.get(tag(b));
    };
    const imageOf = async (assetId: string) => {
      if (!imgs.has(assetId)) { try { const b = await kvGet<Blob>("img:" + assetId); imgs.set(assetId, b instanceof Blob ? await createImageBitmap(b) : null); } catch { imgs.set(assetId, null); } }
      return imgs.get(assetId) ?? null;
    };
    const drawTpl = (ctx: CanvasRenderingContext2D, top: number, h: number) => {
      if (tpl === "blank") return;
      if (tpl === "dots") {
        ctx.fillStyle = "#cbd5e1";
        for (let y = top + 12; y <= top + h; y += 24) {
          for (let x = 12; x <= PAGE_W; x += 24) {
            ctx.beginPath(); ctx.arc(x, y, 1.25, 0, Math.PI * 2); ctx.fill();
          }
        }
        return;
      }
      if (tpl === "mm") { // wie auf dem Bildschirm: fein je mm, kräftiger alle 5 und 10 mm
        for (const [step, ink] of [[MM_PX, MM_FINE], [MM_PX * 5, MM_MID], [MM_PX * 10, MM_MAJOR]] as const) {
          ctx.strokeStyle = ink; ctx.lineWidth = step === MM_PX ? 0.5 : 1; ctx.beginPath();
          for (let y = top; y <= top + h; y += step) { ctx.moveTo(0, y + 0.25); ctx.lineTo(PAGE_W, y + 0.25); }
          for (let x = 0; x <= PAGE_W; x += step) { ctx.moveTo(x + 0.25, top); ctx.lineTo(x + 0.25, top + h); }
          ctx.stroke();
        }
        return;
      }
      if (tpl === "grid" || tpl === "gridL") { // wie auf dem Bildschirm: 19- bzw. 28-px-Karos, #D0D1D2, 1 px, auch am rechten Rand
        ctx.strokeStyle = GRID_INK(false); ctx.lineWidth = 1; ctx.beginPath();
        for (let y = top; y <= top + h; y += tpl === "gridL" ? GRID_L_PX : GRID_PX) { ctx.moveTo(0, y + 0.5); ctx.lineTo(PAGE_W, y + 0.5); }
        for (let x = 0; x <= PAGE_W; x += tpl === "gridL" ? GRID_L_PX : GRID_PX) { ctx.moveTo(x + 0.5, top); ctx.lineTo(x + 0.5, top + h); }
        ctx.moveTo(PAGE_W - 0.5, top); ctx.lineTo(PAGE_W - 0.5, top + h);
        ctx.stroke(); return;
      }
      ctx.strokeStyle = "#cbd5e1"; ctx.lineWidth = 1; ctx.beginPath();
      for (let y = top + 23; y <= top + h; y += 24) { ctx.moveTo(0, y + 0.5); ctx.lineTo(PAGE_W, y + 0.5); }
      ctx.stroke();
    };
    const tile = async (cv: HTMLCanvasElement, i: number, S: number, thumb = false, inkOnly = false) => { // inkOnly: nur Mitschrift, ohne Papier/PDF (durchsichtig)
      const pg = pages[i];
      if (!pg) return;
      const y0 = pg.y0, TH = pg.contentH, getBmp = inkOnly ? () => null : await ensureBitmaps(y0, TH, S, thumb); // nur Mitschrift: PDF gar nicht erst rendern
      const ctx = cv.getContext("2d")!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (inkOnly) ctx.clearRect(0, 0, cv.width, cv.height); else { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height); }
      ctx.scale(S, S); ctx.translate(0, -y0);
      ctx.save(); ctx.beginPath(); ctx.rect(-PAGE_W, y0, PAGE_W * 3, TH); ctx.clip(); // nur dieser Abschnitt – die nächste Seite beginnt auf einem neuen Blatt
      if (!inkOnly) for (const b of bs) {
        const t = topsRef.current[b.id];
        if (t + b.height + b.gap < y0 || t > y0 + TH) continue;
        if (b.kind === "pdf") {
          const img = getBmp(b);
          if (img) drawPdfPart(ctx, img, b, t);
          if (b.gap > MIN_GAP) drawTpl(ctx, t + b.height, b.gap); // wie auf dem Bildschirm: Papier nur im eingefügten Platz
        } else drawTpl(ctx, t, b.height);
      }
      for (const im of imagesRef.current) {
        const t = (topsRef.current[im.blockId] ?? 0) + im.y;
        if (t + im.h < y0 || t > y0 + TH) continue;
        const bm = await imageOf(im.assetId);
        if (bm && im.tint) { // eingefärbt: Form des Bildes behalten, Farbe ersetzen
          const tc = document.createElement("canvas"); tc.width = bm.width; tc.height = bm.height;
          const tx = tc.getContext("2d")!; tx.drawImage(bm, 0, 0); tx.globalCompositeOperation = "source-in"; tx.fillStyle = im.tint; tx.fillRect(0, 0, tc.width, tc.height);
          drawImg(ctx, tc, tc.width, tc.height, im, t); tc.width = tc.height = 0;
        } else if (bm) drawImg(ctx, bm, bm.width, bm.height, im, t);
      }
      const onTile = (s: Stroke) => { const st = topsRef.current[s.blockId] ?? 0, bb = bbox(s); return !(st + bb.y1 < y0 - 40 || st + bb.y0 > y0 + TH + 40); };
      // Textmarker wie auf dem Bildschirm: deckend in eine eigene Ebene, dann mit „multiply“ und fester Deckkraft
      // auf die Seite → Schrift darunter bleibt schwarz, überlappende Marker dunkeln nicht auf.
      const hls = strokes.current.filter((s) => s.tool === "highlighter" && onTile(s));
      if (hls.length) {
        const layer = document.createElement("canvas"); layer.width = cv.width; layer.height = cv.height;
        const lc = layer.getContext("2d")!; lc.scale(S, S); lc.translate(0, -y0); lc.beginPath(); lc.rect(-PAGE_W, y0, PAGE_W * 3, TH); lc.clip();
        for (const s of hls) paint(lc, s, 0, 0, s.color, true, true, 1);
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = HL_OPACITY_LIGHT; ctx.globalCompositeOperation = "multiply";
        ctx.drawImage(layer, 0, 0); ctx.restore();
        layer.width = 0; layer.height = 0;
      }
      for (const s of strokes.current) if (s.tool !== "highlighter" && onTile(s)) { if (s.tape) paint(ctx, s, 0, 0, s.color); else paintInk(ctx, s, 0, 0, "pdf"); } // Export immer auf weißem Papier: Notiz-Striche mit Umriss wie am Bildschirm
      textFields.current.forEach((t) => {
        const lh = t.fontSize * 1.375;
        let y = (topsRef.current[t.blockId] ?? 0) + t.y + 2;
        ctx.save(); ctx.fillStyle = t.color; ctx.font = `${t.fontSize}px sans-serif`; ctx.textBaseline = "top";
        const th = strokeHalo(t, "pdf"); if (th) { ctx.shadowColor = th; ctx.shadowBlur = clamp(1.3 * S, 1.5, 7); }
        for (const para of t.text.split("\n")) {
          let line = "";
          for (const w of para.split(" ")) {
            const test = line ? line + " " + w : w;
            if (line && ctx.measureText(test).width > t.width - 4) { ctx.fillText(line, t.x + 2, y); y += lh; line = w; } else line = test;
          }
          ctx.fillText(line, t.x + 2, y); y += lh;
        }
        ctx.restore();
      });
      for (const n of stickiesRef.current) if (n.geo) paintGeo(ctx, n.geo, n.x, (topsRef.current[n.blockId] ?? 0) + n.y);
      for (const n of stickiesRef.current) if (n.tbl) paintTable(ctx, n.tbl, n.x, (topsRef.current[n.blockId] ?? 0) + n.y);
      for (const n of stickiesRef.current) { if (n.geo || n.cmt || n.tbl) continue; // Kommentare werden nicht mitgedruckt // Notizzettel: Fläche mit Rand, Text wie auf dem Zettel
        const t = (topsRef.current[n.blockId] ?? 0) + n.y, lines = n.folded ? [n.text.split("\n")[0] ?? ""] : n.text.split("\n"), h = 30 + (n.folded ? 0 : Math.max(60, lines.length * 26));
        if (t + h < y0 || t > y0 + TH) continue;
        ctx.fillStyle = n.color; ctx.fillRect(n.x, t, n.w, h); ctx.strokeStyle = "#191620"; ctx.lineWidth = 1.5; ctx.strokeRect(n.x, t, n.w, h);
        ctx.fillStyle = "#191620"; ctx.font = "600 20px Caveat, 'Segoe Print', cursive"; ctx.textBaseline = "top";
        lines.forEach((line, k) => ctx.fillText(line, n.x + 10, t + 30 + k * 26, n.w - 16));
      }
      ctx.restore();
    };
    const dispose = () => { for (const c of bmp.values()) free(c); bmp.clear(); for (const c of imgs.values()) c?.close(); imgs.clear(); };
    return { tile, dispose, pages };
  };
  /* ───── PDF-Export: Leinwand in A4-Kacheln (794×1123 px, 2× Auflösung) – nur die gewählten Seiten ───── */
  // 1 px = 1/96 Zoll (jsPDF „px_scaling“): 794 × 1123 px = 210 × 297 mm. PDF-Seiten bekommen ihr eigenes Originalformat.
  const buildPdf = async (sel: number[]) => {
    const { jsPDF } = await import("jspdf");
    const S = 2, renderer = makeExportRenderer();
    let pdf: InstanceType<typeof jsPDF> | null = null;
    try {
      for (let k = 0; k < sel.length; k++) {
        const pg = renderer.pages[sel[k]];
        if (!pg) continue;
        const k0 = exportScale(endless ? undefined : fmtRef.current); // Papierseiten in echter Größe des gewählten Formats (A3 größer, A5 kleiner)
        let outW = PAGE_W * k0, outH = pg.h * k0;
        const doc = pg.pdf && pg.block.docId ? docs.current.get(pg.block.docId) : undefined;
        // Originalformat der PDF-Seite; eine geteilte Seite bekommt nur die Höhe ihres Ausschnitts (gleicher Maßstab)
        if (doc) { try { const v = (await doc.getPage(pg.block.pageNum!)).getViewport({ scale: 1 }); outW = v.width / 0.75; outH = (v.height / 0.75) * (pg.block.height / cropOf(pg.block).full); } catch { /* sonst Seitenbreite */ } }
        const orient = outW > outH ? "l" : "p";
        if (!pdf) pdf = new jsPDF({ unit: "px", format: [outW, outH], orientation: orient, hotfixes: ["px_scaling"] });
        else pdf.addPage([outW, outH], orient);
        const cv = document.createElement("canvas");
        cv.width = PAGE_W * S; cv.height = Math.round(pg.h * S);
        await renderer.tile(cv, sel[k], S);
        pdf.addImage(cv.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, outW, outH);
        cv.width = 0; cv.height = 0; // Kachel sofort freigeben
        if (sel.length > 3) setSaved(`Erzeuge Seiten … ${k + 1}/${sel.length}`);
      }
    } finally { renderer.dispose(); }
    return pdf;
  };
  const exportPdfInner = async (sel: number[], total: number) => {
    const pdf = await buildPdf(sel);
    if (!pdf) return;
    const base = title?.split(" › ").pop() || "Notiz";
    await saveFile(pdf.output("blob"), sel.length < total ? `${base} (Seiten ${formatPageRange(sel).replace(/–/g, "-")}).pdf` : base + ".pdf");
    setSaved("Exportiert");
  };
  /** Drucken: dieselben Seiten wie beim Export in Originalgröße. Am PC über den Druckdialog, auf iPad über „Teilen → Drucken“. */
  const printNote = () => {
    const pages = exportPageCount(), renderer = makeExportRenderer();
    const close = () => { setPageDialog(null); renderer.dispose(); };
    setPageDialog({
      mode: "export", title: "Drucken", subtitle: `${pages} ${pages === 1 ? "Seite" : "Seiten"} · 100 % (1:1) – im Druckdialog „Tatsächliche Größe“ wählen`, pageCount: pages,
      renderThumb: async (i, cv, width) => { const S = width / PAGE_W; cv.width = Math.round(PAGE_W * S); cv.height = Math.round((renderer.pages[i]?.h ?? EXPORT_TH) * S); await renderer.tile(cv, i, S, true); },
      confirmLabel: (n) => `${n} ${n === 1 ? "Seite" : "Seiten"} drucken`,
      onCancel: close,
      onConfirm: (r) => { close(); void (async () => {
        setSaved("Druck wird vorbereitet …");
        try {
          const pdf = await buildPdf(r.pages);
          if (!pdf) return;
          const blob = pdf.output("blob"), base = title?.split(" › ").pop() || "Notiz";
          if (IS_IOS) { await saveFile(blob, base + ".pdf"); setSaved("Zum Drucken: Teilen → Drucken"); return; }
          const url = URL.createObjectURL(blob), frame = document.createElement("iframe");
          frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
          frame.onload = () => {
            try { frame.contentWindow?.focus(); frame.contentWindow?.print(); setSaved("Druckdialog geöffnet"); } catch { void saveFile(blob, base + ".pdf"); }
            window.setTimeout(() => { URL.revokeObjectURL(url); frame.remove(); }, 60000);
          };
          frame.src = url; document.body.appendChild(frame);
        } catch { setSaved("Drucken fehlgeschlagen – bitte als PDF exportieren"); }
      })(); },
    });
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (functionMenuOpen || viewMenuOpen) { setFunctionMenuOpen(false); setViewMenuOpen(false); return; }
        if (!(e.target as HTMLElement)?.closest?.("textarea, input, select")) { setFocus(false); return; }
      }
      if (selImg && (e.key === "Delete" || e.key === "Backspace") && !(e.target as HTMLElement)?.closest?.("textarea, input, select")) { e.preventDefault(); if (imagesRef.current.find((im) => im.id === selImg)?.anchor) flash("Verankert – zum Löschen erst „Anker lösen“"); else deleteImage(selImg); return; }
      const inField = (e.target as HTMLElement)?.closest?.("textarea, input, select");
      if (e.key === "Escape" && caretRef.current) { setCaret(null); return; }
      if (typingInto.current && !inField && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === "Enter")) { const id = typingInto.current, ch = e.key === "Enter" ? "\n" : e.key; e.preventDefault(); textFields.current = textFields.current.map((t) => (t.id === id ? { ...t, text: t.text + ch } : t)); bump(); return; }
      if (caretRef.current && !inField && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1 && !readOnlyRef.current) { e.preventDefault(); typeAtCaret(e.key); return; }
      if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === "m" && !readOnlyRef.current) { e.preventDefault(); commentAtSelection(); return; }
      if (!(e.ctrlKey || e.metaKey)) return;
      if (inField) return; // in Textfeldern gilt das native Undo
      const key = e.key.toLowerCase();
      if (readOnlyRef.current) { if (key === "0") { e.preventDefault(); setZoom(1); } return; }
      if (key === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (key === "y") { e.preventDefault(); redo(); }
      else if (key === "0") { e.preventDefault(); setZoom(1); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  /* ───── Entf, Strg+C, Strg+V für die Lasso-Auswahl (Striche + Textfelder) ───── */
  useEffect(() => { // Auswahl gilt nur im Lasso-Modus
    if (tool !== "lasso") { sel.current = new Set(); bump(); schedule(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool]);
  const deleteSel = () => {
    if (!sel.current.size) {
      if (selImg && imagesRef.current.find((im) => im.id === selImg)?.anchor) { flash("Verankert – zum Löschen erst „Anker lösen“"); return; }
      if (selImg) deleteImage(selImg);
      return;
    }
    const kept = [...sel.current].filter(isAnchoredId), gone = new Set([...sel.current].filter((id) => !isAnchoredId(id)));
    if (!gone.size) { flash("Verankert – zum Löschen erst „Anker lösen“"); return; }
    const b0 = snap();
    strokes.current = strokes.current.filter((x) => !gone.has(x.id));
    textFields.current = textFields.current.filter((t) => !gone.has(t.id));
    imagesRef.current = imagesRef.current.filter((im) => !gone.has(im.id));
    sel.current = new Set(); pushHist(b0); bump(); schedule(); repaintLayer();
    if (kept.length) flash("Gelöscht · Verankertes bleibt erhalten");
  };
  /** Lasso-Schleife zum Rechteck glätten: die umschließende Box wird zur neuen Auswahlform (nimmt alles darin mit) */
  const lassoToRect = () => {
    const bb = lastLasso.current ?? null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of bb ?? []) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    if (!bb) { const b = selBox(); if (!b) return; x0 = b.x0; y0 = b.y0; x1 = b.x1; y1 = b.y1; }
    const rect = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    lastLasso.current = rect; selectInPoly(rect);
    setCircuitAnalysis(analyzeSelection()); bump(); schedule();
    flash("Auswahl als Rechteck · alles darin ist ausgewählt");
  };
  /** Anker setzen/lösen für die Auswahl bzw. das gewählte Bild */
  const selAnchorState = () => {
    const ids = sel.current.size ? [...sel.current] : selImg ? [selImg] : [];
    const items = ids.map((id) => strokes.current.find((x) => x.id === id) ?? imagesRef.current.find((x) => x.id === id)).filter(Boolean) as (Stroke | ImageItem)[];
    return { ids, any: items.some((x) => x.anchor), all: items.length > 0 && items.every((x) => x.anchor), n: items.length };
  };
  const toggleAnchor = () => {
    const st = selAnchorState();
    if (!st.n) { flash("Nur Striche, Formeln und Bilder lassen sich verankern"); return; }
    const on = !st.any, ids = new Set(st.ids), b0 = snap();
    strokes.current = strokes.current.map((x) => (ids.has(x.id) ? { ...x, anchor: on || undefined } : x));
    imagesRef.current = imagesRef.current.map((x) => (ids.has(x.id) ? { ...x, anchor: on || undefined } : x));
    pushHist(b0); bump(); schedule();
    flash(on ? "⚓ Verankert · bleibt liegen – darauf weiter auswählen, löschen, stapeln; Kopieren nimmt es mit" : "Anker gelöst · lässt sich wieder verschieben");
  };
  /** Geschlossene Form (Kreis, Rechteck, frei gezeichnete Schleife …): nur solche lassen sich füllen. */
  const isClosedStroke = (s: Stroke) => {
    if (s.tape || s.pts.length < 3 || s.tool !== "pen") return false;
    const a = s.pts[0], z = s.pts[s.pts.length - 1], bb = bbox(s);
    return Math.hypot(z.x - a.x, z.y - a.y) <= Math.max(12, Math.hypot(bb.x1 - bb.x0, bb.y1 - bb.y0) * 0.2);
  };
  /** Lasso-Auswahl umfärben: Striche, Formen und Textfelder bekommen die gewählte Farbe (Tape behält die Papierfarbe). */
  const recolorSel = (c: string) => {
    if (!sel.current.size) return;
    const b0 = snap();
    strokes.current = strokes.current.map((x) => (sel.current.has(x.id) && !x.tape ? { ...x, color: c } : x));
    textFields.current = textFields.current.map((t) => (sel.current.has(t.id) ? { ...t, color: c } : t));
    imagesRef.current = imagesRef.current.map((im) => (sel.current.has(im.id) ? { ...im, tint: c } : im));
    pushHist(b0); bump(); schedule();
  };
  const selFillable = () => strokes.current.filter((x) => sel.current.has(x.id) && isClosedStroke(x));
  /** Ausgewählte geschlossene Formen füllen bzw. die Füllung entfernen (sind schon alle gefüllt → leeren). */
  const toggleFillSel = () => {
    const targets = selFillable();
    if (!targets.length) { flash("Keine geschlossene Form ausgewählt – nur Kreise, Rechtecke und geschlossene Schleifen lassen sich füllen"); return; }
    const fillAll = targets.some((x) => !x.fill), ids = new Set(targets.map((x) => x.id)), b0 = snap();
    strokes.current = strokes.current.map((x) => (ids.has(x.id) ? { ...x, fill: fillAll || undefined } : x));
    pushHist(b0); bump(); schedule();
    flash(fillAll ? "Form gefüllt · Farbe über die Farbpunkte ändern" : "Füllung entfernt");
  };
  /** Liegt die letzte Lasso-Schleife (auch teilweise) über einer PDF-Seite? */
  const lassoOverPdf = () => {
    const poly = lastLasso.current;
    if (!poly) return false;
    let y0 = Infinity, y1 = -Infinity; for (const p of poly) { y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    return blocksRef.current.some((b) => b.kind === "pdf" && (topsRef.current[b.id] ?? 0) < y1 && (topsRef.current[b.id] ?? 0) + b.height > y0);
  };
  /**
   * Kopiert den PDF-Inhalt innerhalb der letzten Lasso-Schleife als Bild (3-fache Auflösung) in die Zwischenablage –
   * zusammen mit den darin ausgewählten Strichen und Texten. Das weiße Papier wird durchsichtig, die Schrift bleibt in
   * ihrer Farbe; so liegt der Ausschnitt sauber auf jedem Hintergrund und lässt sich später einfärben.
   */
  const copyPdfCut = async () => {
    const poly = lastLasso.current;
    if (!poly || poly.length < 3) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of poly) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    x0 = Math.max(0, Math.floor(x0)); x1 = Math.min(PAGE_W, Math.ceil(x1)); y0 = Math.floor(y0); y1 = Math.ceil(y1);
    const w = x1 - x0, h = y1 - y0;
    if (w < 4 || h < 4) return;
    const S = maxCanvasScale(w, h, 6); // scharf genug, um den Ausschnitt später deutlich größer zu ziehen
    const out = document.createElement("canvas"); out.width = Math.round(w * S); out.height = Math.round(h * S);
    const ctx = out.getContext("2d");
    if (!ctx) return;
    setSaved("Ausschnitt wird kopiert …");
    try {
      ctx.save(); ctx.scale(S, S); ctx.translate(-x0, -y0);
      ctx.beginPath(); poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.clip();
      let drew = false;
      for (const b of blocksRef.current) {
        const top = topsRef.current[b.id] ?? 0;
        if (b.kind !== "pdf" || top >= y1 || top + b.height <= y0) continue;
        const doc = docs.current.get(b.docId!);
        if (!doc) continue;
        const page = await doc.getPage(b.pageNum!), base = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: (PAGE_W / base.width) * S });
        const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
        await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp } as Parameters<typeof page.render>[0]).promise;
        drawPdfPart(ctx, c, b, top);
        c.width = c.height = 0; drew = true;
      }
      ctx.restore();
      if (!drew) { flash("Unter dem Lasso liegt keine PDF-Seite"); return; }
      // Papier durchsichtig machen: Deckkraft = Abstand zu Weiß, Farbe entsprechend zurückgerechnet
      const data = ctx.getImageData(0, 0, out.width, out.height), px = data.data;
      for (let i = 0; i < px.length; i += 4) {
        if (!px[i + 3]) continue;
        const a = 255 - Math.min(px[i], px[i + 1], px[i + 2]);
        if (a < 8) { px[i + 3] = 0; continue; }
        const f = 255 / a;
        px[i] = clamp(Math.round(255 - (255 - px[i]) * f), 0, 255); px[i + 1] = clamp(Math.round(255 - (255 - px[i + 1]) * f), 0, 255); px[i + 2] = clamp(Math.round(255 - (255 - px[i + 2]) * f), 0, 255);
        px[i + 3] = Math.round((a * px[i + 3]) / 255);
      }
      ctx.putImageData(data, 0, 0);
      const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/png"));
      if (!blob) throw new Error("Bild konnte nicht erzeugt werden");
      const assetId = uid();
      await kvSet("img:" + assetId, blob);
      setImgUrls((u) => ({ ...u, [assetId]: URL.createObjectURL(blob) }));
      // ausgewählte Striche/Texte gehören mit dazu (copySel leert vorher die Bilder der Zwischenablage);
      // ohne Auswahl darf nichts Altes aus der Zwischenablage mitkommen
      if (sel.current.size || selImg) copySel(); else { sharedClip.strokes = []; sharedClip.texts = []; sharedClip.images = []; }
      sharedClip.noteId = noteId;
      sharedClip.images = [{ assetId, x: x0, y: y0, w, h }, ...sharedClip.images]; // Bilder auf der Seite, die mit umfahren wurden, liegen obenauf
      persistClip(); setClipCount(clipSize());
      flash("PDF-Ausschnitt kopiert · an anderer Stelle „Einfügen“ tippen");
    } catch (err) {
      flash(isQuotaError(err) ? "Der Gerätespeicher ist voll – Ausschnitt nicht kopiert" : "Ausschnitt konnte nicht kopiert werden");
    } finally { setSaved(""); out.width = out.height = 0; }
  };
  /** Bilder, in denen die letzte Lasso-Schleife nur einen TEIL umfährt (einzelner Buchstabe, Pfeil …) */
  const partTargets = (): ImageItem[] => {
    const poly = lastLasso.current;
    if (!poly || poly.length < 3 || selImg || imagesRef.current.some((im) => sel.current.has(im.id))) return [];
    return imagesRef.current.filter((im) => { const t = (topsRef.current[im.blockId] ?? 0) + im.y; return polyTouchesRect(poly, { x0: im.x, y0: t, x1: im.x + im.w, y1: t + im.h }); });
  };
  const partBusy = useRef(false);
  /** Umfahrenen Teil im Bild löschen, als eigenes Stück herauslösen oder kopieren. Das Original bleibt als eigene Datei für „Rückgängig“ erhalten. */
  const editImagePart = async (mode: "delete" | "lift" | "copy") => {
    const poly = lastLasso.current, targets = partTargets();
    if (!poly || !targets.length || partBusy.current) return;
    partBusy.current = true; setSaved("Bild wird bearbeitet …");
    const s0 = snap(), urls: Record<string, string> = {}, changed = new Map<string, string>(), pieces: ImageItem[] = [];
    try {
      for (const im of targets) {
        const blob = await kvGet<Blob>("img:" + im.assetId);
        if (!(blob instanceof Blob)) continue;
        const bmp = await createImageBitmap(blob), k = maxCanvasScale(bmp.width, bmp.height, 1), W = Math.max(1, Math.round(bmp.width * k)), H = Math.max(1, Math.round(bmp.height * k));
        const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
        const ctx = cv.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(bmp, 0, 0, W, H); bmp.close();
        const fb = fullBox(im), top = topsRef.current[im.blockId] ?? 0, c = im.crop ?? FULL_CROP, data = ctx.getImageData(0, 0, W, H), px = data.data;
        const part = pickPart(px, W, H, poly.map((q) => ({ x: clamp((q.x - fb.x) / fb.w, c.x, c.x + c.w) * W, y: clamp((q.y - top - fb.y) / fb.h, c.y, c.y + c.h) * H })));
        if (part) {
          const pw = part.x1 - part.x0 + 1, ph = part.y1 - part.y0 + 1;
          if (mode !== "delete") {
            const pc = document.createElement("canvas"); pc.width = pw; pc.height = ph;
            const pd = new ImageData(pw, ph); // nur die Pixel des Teils, Rest durchsichtig
            for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) { const i = (part.y0 + y) * W + part.x0 + x; if (part.mask[i]) pd.data.set(px.subarray(i * 4, i * 4 + 4), (y * pw + x) * 4); }
            pc.getContext("2d")!.putImageData(pd, 0, 0);
            const out = await canvasBlob(pc, "png"), id = uid(); pc.width = pc.height = 0;
            await kvSet("img:" + id, out); urls[id] = URL.createObjectURL(out);
            pieces.push({ id: uid(), blockId: im.blockId, assetId: id, x: fb.x + (part.x0 / W) * fb.w, y: fb.y + (part.y0 / H) * fb.h, w: (pw / W) * fb.w, h: (ph / H) * fb.h, ...(im.tint ? { tint: im.tint } : {}) });
          }
          if (mode !== "copy") {
            for (let i = 0; i < part.mask.length; i++) if (part.mask[i]) px[i * 4 + 3] = 0;
            ctx.putImageData(data, 0, 0);
            const out = await canvasBlob(cv, "png"), id = uid();
            await kvSet("img:" + id, out); urls[id] = URL.createObjectURL(out); changed.set(im.id, id);
          }
        }
        cv.width = cv.height = 0;
      }
      if (!changed.size && !pieces.length) { flash("Hier ist nichts im Bild – den Buchstaben oder Pfeil ganz umfahren"); return; }
      await Promise.all(Object.values(urls).map((u) => { const el = new Image(); el.src = u; return el.decode().catch(() => undefined); })); // erst laden, dann tauschen: kein Aufblitzen
      setImgUrls((u) => ({ ...u, ...urls }));
      if (mode === "copy") {
        sharedClip.noteId = noteId; sharedClip.strokes = []; sharedClip.texts = [];
        sharedClip.images = pieces.map((im) => ({ assetId: im.assetId, x: im.x, y: (topsRef.current[im.blockId] ?? 0) + im.y, w: im.w, h: im.h, tint: im.tint }));
        persistClip(); setClipCount(clipSize()); flash("Teil kopiert · freie Stelle antippen, dann „Einfügen“"); return;
      }
      imagesRef.current = [...imagesRef.current.map((im) => (changed.has(im.id) ? { ...im, assetId: changed.get(im.id)! } : im)), ...pieces];
      lastLasso.current = null;
      if (pieces.length === 1 && !sel.current.size) setSelImg(pieces[0].id); else if (pieces.length) sel.current = new Set([...sel.current, ...pieces.map((q) => q.id)]);
      pushHist(s0); bump(); schedule();
      flash(mode === "lift" ? "Teil herausgelöst · jetzt einzeln verschieben, färben oder löschen" : "Im Bild gelöscht · Rückgängig mit Strg+Z");
    } catch (err) { flash(isQuotaError(err) ? "Der Gerätespeicher ist voll – Bild nicht geändert" : "Bild konnte nicht bearbeitet werden"); }
    finally { partBusy.current = false; setSaved(""); }
  };
  /** Ausgewähltes Bild (z. B. eingefügter PDF-Ausschnitt) einfärben; undefined = Originalfarben */
  const tintSelImage = (c: string | undefined) => {
    if (!selImg) return;
    const b0 = snap();
    imagesRef.current = imagesRef.current.map((im) => (im.id === selImg ? { ...im, tint: c } : im));
    pushHist(b0); bump(); schedule();
  };
  /** Ausgewähltes Bild per Knopf skalieren (Mitte bleibt stehen); "fit" = Seitenbreite mit Rand */
  const scaleSelImage = (f: number | "fit") => {
    const im = imagesRef.current.find((x) => x.id === selImg);
    if (!im) return;
    const s0 = snap(), w = f === "fit" ? PAGE_W - 48 : clamp(im.w * f, 32, PAGE_W * 2), h = (w * im.h) / im.w;
    const x = f === "fit" ? 24 : im.x + (im.w - w) / 2, y = im.y + (im.h - h) / 2;
    imagesRef.current = imagesRef.current.map((it) => (it.id === im.id ? anchoredImage({ ...it, x, y, w, h }) : it));
    pushHist(s0); bump(); schedule();
  };
  /** Strichstärke und Schriftgröße der Auswahl ändern (Faktor > 1 = dicker/größer) */
  const resizeSel = (f: number) => {
    if (!sel.current.size) return;
    const b0 = snap();
    strokes.current = strokes.current.map((x) => (sel.current.has(x.id) && !x.tape ? { ...x, size: clamp(x.size * f, 0.3, 40) } : x));
    textFields.current = textFields.current.map((t) => (sel.current.has(t.id) ? { ...t, fontSize: clamp(Math.round(t.fontSize * f), 8, 120) } : t));
    pushHist(b0); bump(); schedule();
  };
  const copySel = () => { // Auswahl mit absoluten Koordinaten in die globale Zwischenablage
    if (!sel.current.size && !selImg) return;
    const only = sel.current.size ? null : selImg; // nur ein Bild gewählt (Eckgriffe) → dieses kopieren
    const top = (id: string) => topsRef.current[id] ?? 0;
    sharedClip.noteId = noteId;
    sharedClip.strokes = strokes.current.filter((x) => sel.current.has(x.id)).map((x) => ({ ...cloneStroke(x), blockId: "", pts: x.pts.map((p) => ({ ...p, y: top(x.blockId) + p.y })) }));
    sharedClip.texts = textFields.current.filter((t) => sel.current.has(t.id)).map((t) => ({ ...cloneText(t), blockId: "", y: top(t.blockId) + t.y }));
    // Bilder der Auswahl (auch verankerte PDF-Ausschnitte) kommen mit – eingefügt sind sie wieder frei beweglich
    sharedClip.images = imagesRef.current.filter((im) => (only ? im.id === only : sel.current.has(im.id))).map((im) => ({ assetId: im.assetId, x: im.x, y: top(im.blockId) + im.y, w: im.w, h: im.h, tint: im.tint, crop: im.crop }));
    persistClip();
    setClipCount(clipSize()); bump();
    const n = clipSize(); flash(`${n} ${n === 1 ? "Element" : "Elemente"} kopiert · freie Stelle antippen, dann „Einfügen“`);
  };
  const pasteClip = () => {
    if (!clipSize()) return;
    let x0 = 1e9, y0 = 1e9;
    sharedClip.strokes.forEach((x) => x.pts.forEach((p) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); }));
    sharedClip.texts.forEach((t) => { x0 = Math.min(x0, t.x); y0 = Math.min(y0, t.y); });
    sharedClip.images.forEach((im) => { x0 = Math.min(x0, im.x); y0 = Math.min(y0, im.y); });
    // Eingefügt wird dort, wo man gerade ist – nicht über dem Original: an der zuletzt mit dem Lasso angetippten freien
    // Stelle (≤ 2 min) bzw. in der Mitte des sichtbaren Bereichs. Mehrfaches Einfügen an derselben Stelle versetzt leicht.
    let x1 = -1e9, y1 = -1e9;
    sharedClip.strokes.forEach((x) => x.pts.forEach((p) => { x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }));
    sharedClip.texts.forEach((t) => { x1 = Math.max(x1, t.x + t.width); y1 = Math.max(y1, t.y + t.height); });
    sharedClip.images.forEach((im) => { x1 = Math.max(x1, im.x + im.w); y1 = Math.max(y1, im.y + im.h); });
    const sc = scRef.current!, z = zoomRef.current, tap = pasteAt.current && Date.now() - pasteAt.current.t < 120_000 ? pasteAt.current : null;
    let cx = tap ? tap.x : (sc.scrollLeft - offX() + sc.clientWidth / 2) / z, cy = tap ? tap.y : (sc.scrollTop + sc.clientHeight / 2) / z;
    const lp = lastPaste.current;
    if (lp && Math.hypot(lp.x - cx, lp.y - cy) < 4) { lp.n++; cx += 24 * lp.n; cy += 24 * lp.n; } else lastPaste.current = { x: cx, y: cy, n: 0 };
    pasteAt.current = null;
    const cw = Math.max(0, x1 - x0), ch = Math.max(0, y1 - y0);
    const dx = clamp(cx - cw / 2, 0, Math.max(0, PAGE_W - cw)) - x0, dy = Math.max(0, cy - ch / 2) - y0;
    const b0 = snap();
    const ps = sharedClip.strokes.map((x) => moved({ ...cloneStroke(x), anchor: undefined }, dx, dy));   // blockId "" → Top 0 → absolut → Mittelpunkt wählt den Block
    const pt = sharedClip.texts.map((t) => movedText(cloneText(t), dx, dy));
    strokes.current = [...strokes.current, ...ps];
    textFields.current = [...textFields.current, ...pt];
    const pi: ImageItem[] = sharedClip.images.map((im) => { // Bild/PDF-Ausschnitt: Block = der, in dem seine Oberkante liegt
      const ax = im.x + dx, ay = Math.max(0, im.y + dy), b = blockAt(ay);
      growTail(ay + im.h);
      return { id: uid(), blockId: b.id, assetId: im.assetId, x: ax, y: ay - (topsRef.current[b.id] ?? 0), w: im.w, h: im.h, tint: im.tint, ...(im.crop ? { crop: im.crop } : {}) };
    });
    const mixed = pi.length + ps.length + pt.length > 1; // mehrere Teile (Ausschnitte, Schrift, Text) zusammen eingefügt → gemeinsam weiter verschiebbar
    if (pi.length) { imagesRef.current = [...imagesRef.current, ...pi]; if (!mixed) setSelImg(pi[pi.length - 1].id); }
    sharedClip.noteId = noteId;
    persistClip(); setClipCount(clipSize());
    setTool("lasso");
    sel.current = new Set([...ps, ...pt, ...(mixed ? pi : [])].map((x) => x.id));
    const bb = selBox(); if (bb) growTail(bb.y1);
    pushHist(b0); bump(); schedule();
  };
  /* ───── Von außen übernehmen: Dateien/Links hineinziehen oder aus der Zwischenablage einfügen (Browser → App) ───── */
  /** Bilder kommen als Objekt an die Stelle (at), Dokumente (PDF, Word, PowerPoint, Text) in die gewohnte Seitenauswahl. */
  const importExternal = (files: File[], at?: { x: number; y: number }) => {
    if (!canEdit || !files.length) return;
    const imgs = files.filter((f) => classifyFile(f) === "image"), docsIn = files.filter((f) => classifyFile(f) !== "image");
    if (imgs.length) void insertImages(imgs, false, at);
    if (docsIn.length) {
      void importDocument(docsIn[0]);
      if (docsIn.length > 1) flash(`Dokumente bitte einzeln übernehmen – zuerst „${docsIn[0].name}“`);
    }
  };
  const EXT_OF_TYPE: Record<string, string> = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic", "text/plain": "txt", "text/markdown": "md",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx" };
  /** Link aus dem Browser (z. B. PDF-Link oder Bild aus einer Webseite) laden. Viele Websites verbieten das (CORS) – dann ein klarer Hinweis. */
  const importFromUrl = async (url: string, at?: { x: number; y: number }) => {
    if (!canEdit) return;
    let blob: Blob, type = "";
    setSaved("Datei wird aus dem Browser geladen …");
    try {
      const res = await fetch(url, { mode: "cors", credentials: "omit" });
      if (!res.ok) throw new Error(String(res.status));
      blob = await res.blob(); type = (blob.type || res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    } catch {
      setSaved("");
      flash("Diese Website erlaubt das direkte Übernehmen nicht – die Datei zuerst herunterladen und dann hier hineinziehen");
      return;
    }
    setSaved("");
    let name = "Aus dem Browser";
    try { if (!url.startsWith("data:")) name = decodeURIComponent(new URL(url).pathname.split("/").pop() || name); } catch { /* Name bleibt */ }
    if (!/\.[a-z0-9]{2,5}$/i.test(name) && EXT_OF_TYPE[type]) name += "." + EXT_OF_TYPE[type];
    const file = new File([blob], name, { type });
    if (classifyFile(file) === "unsupported") { flash("Der Link führt nicht zu einer PDF-, Word-, PowerPoint-, Text- oder Bilddatei"); return; }
    importExternal([file], at);
  };
  /** Erster brauchbarer Link aus einem Ziehen/Einfügen (text/uri-list, sonst Text, der wie eine Adresse aussieht). */
  const linkFrom = (dt: DataTransfer) => {
    const list = dt.getData("text/uri-list").split(/\r?\n/).map((s) => s.trim()).find((s) => s && !s.startsWith("#"));
    const text = list || dt.getData("text/plain").trim();
    return /^(https?:|data:image\/|blob:)/i.test(text) && !/\s/.test(text) ? text : "";
  };
  const [dropHint, setDropHint] = useState(false);
  const dropDepth = useRef(0);
  const isExternalDrag = (e: React.DragEvent) => canEdit && [...e.dataTransfer.types].some((t) => t === "Files" || t === "text/uri-list");
  const onDragEnterExt = (e: React.DragEvent) => { if (!isExternalDrag(e)) return; e.preventDefault(); dropDepth.current++; setDropHint(true); };
  const onDragOverExt = (e: React.DragEvent) => { if (!isExternalDrag(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; };
  const onDragLeaveExt = (e: React.DragEvent) => { if (!isExternalDrag(e)) return; dropDepth.current = Math.max(0, dropDepth.current - 1); if (!dropDepth.current) setDropHint(false); };
  const onDropExt = (e: React.DragEvent) => {
    dropDepth.current = 0; setDropHint(false);
    if (!isExternalDrag(e)) return;
    e.preventDefault();
    const at = toDoc(e.clientX, e.clientY), files = [...e.dataTransfer.files];
    if (files.length) { importExternal(files, at); return; }
    const url = linkFrom(e.dataTransfer);
    if (url) void importFromUrl(url, at);
  };
  // Ctrl/Cmd+V: Bilder oder Dateien aus der Zwischenablage (z. B. „Bild kopieren“ im Browser) haben Vorrang, sonst die eigene Auswahl.
  // „Kopieren“ in XNTS legt einen Text in die System-Zwischenablage – so gewinnt danach wieder die eigene Auswahl.
  const pasteHandled = useRef(false);
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = (e.target as HTMLElement)?.closest?.("textarea, input, select, [contenteditable='true']");
      if (el && !(el instanceof HTMLTextAreaElement && el.readOnly)) return; // in Textfeldern normal einfügen
      if (readOnlyRef.current || !e.clipboardData) return;
      const files = [...e.clipboardData.files].filter((f) => classifyFile(f) !== "unsupported");
      const url = files.length ? "" : linkFrom(e.clipboardData);
      if (!files.length && !(url && /\.(pdf|docx|pptx|png|jpe?g|webp|gif)(\?|#|$)/i.test(url))) return; // nichts von außen → eigene Auswahl
      e.preventDefault(); pasteHandled.current = true;
      if (files.length) importExternal(files); else void importFromUrl(url);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = (e.target as HTMLElement)?.closest?.("textarea, input, select");
      if (el && !(el instanceof HTMLTextAreaElement && el.readOnly)) return; // echte Texteingabe hat Vorrang
      if (readOnlyRef.current) return;
      const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
      if ((e.key === "Delete" || e.key === "Backspace") && sel.current.size) { e.preventDefault(); deleteSel(); }
      else if (mod && key === "c" && sel.current.size) { e.preventDefault(); copySel(); try { void navigator.clipboard?.writeText("XNTS-Auswahl").catch(() => {}); } catch { /* ohne Zugriff */ } }
      else if (mod && key === "v") { // kein preventDefault: das „paste“-Ereignis soll zuerst prüfen, ob von außen etwas kommt
        pasteHandled.current = false;
        window.setTimeout(() => { if (!pasteHandled.current) pasteClip(); }, 0);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const clipFilled = clipCount > 0;
  const parts = tool === "lasso" && !readOnly ? partTargets() : [];
  const inkSelected = tool === "lasso" && strokes.current.some((q) => sel.current.has(q.id) && q.tool === "pen" && !q.tape);
  const showBar = !readOnly && !splitAt && (sel.current.size > 0 || !!selImg || parts.length > 0 || (tool === "lasso" && (clipFilled || lassoOverPdf())));
  // pointerdown feuert sofort (keine 300-ms-Klickverzögerung) und gilt für Finger, Stift und Maus
  const abtn = (label: string, on: () => void, off: boolean) => (
    <button key={label} disabled={off} style={{ touchAction: "manipulation" }}
      onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); if (!off) on(); }}
      className="min-w-[92px] h-12 px-4 rounded-xl bg-slate-900 text-white text-sm font-medium select-none active:bg-slate-600 disabled:opacity-30">{label}</button>
  );

  /* ───── UI ───── */
  const gridPx = tpl === "gridL" ? GRID_L_PX : GRID_PX;
  const tplStyle: React.CSSProperties =
    tpl === "lined" ? { backgroundImage: `linear-gradient(${paperDark ? "#334155" : "#cbd5e1"} 1px, transparent 1px)`, backgroundSize: "100% 24px", backgroundPosition: "0 23px" }
    // Kariert wie Goodnotes: 19 px ≈ 5 mm (bei 100 % auf ganzen Pixeln → scharf), alle Linien gleich hellgrau #D0D1D2, 1 px,
    // bündig ab dem Seitenrand; die letzte Ebene zieht die Linie auch am rechten Rand
    : tpl === "grid" || tpl === "gridL" ? { backgroundImage: `linear-gradient(90deg, transparent calc(100% - 1px), ${GRID_INK(paperDark)} calc(100% - 1px)), linear-gradient(${GRID_INK(paperDark)} 1px, transparent 1px), linear-gradient(90deg, ${GRID_INK(paperDark)} 1px, transparent 1px)`, backgroundSize: `100% 100%, ${gridPx}px ${gridPx}px, ${gridPx}px ${gridPx}px`, backgroundRepeat: "no-repeat, repeat, repeat" }
    : tpl === "dots" ? { backgroundImage: `radial-gradient(circle, ${paperDark ? "#475569" : "#cbd5e1"} 1px, transparent 1.2px)`, backgroundSize: "24px 24px", backgroundPosition: "12px 12px" }
    // Millimeterpapier: 1 mm = 3,8 px (5 mm = 19 px wie das Karo), kräftiger alle 5 und 10 mm
    : tpl === "mm" ? { backgroundImage: [MM_MAJOR, MM_MAJOR, MM_MID, MM_MID, MM_FINE, MM_FINE].map((c, i) => `linear-gradient(${i % 2 ? "90deg, " : ""}${c} 1px, transparent 1px)`).join(", "), backgroundSize: `${MM_PX * 10}px ${MM_PX * 10}px, ${MM_PX * 10}px ${MM_PX * 10}px, ${MM_PX * 5}px ${MM_PX * 5}px, ${MM_PX * 5}px ${MM_PX * 5}px, ${MM_PX}px ${MM_PX}px, ${MM_PX}px ${MM_PX}px` }
    : {};
  const btn = (on: boolean) => `px-2.5 py-1.5 rounded-lg text-sm transition select-none ${on ? "bg-slate-900 text-white" : "hover:bg-slate-200 text-slate-700"}`;
  const palette = [...COLORS.filter((c) => !hiddenColors.includes(c)), ...customColors.filter((c) => !COLORS.includes(c))];
  const removePaletteColor = (c: string) => {
    if (palette.length <= 1) return; // mindestens eine Farbe bleibt stehen
    if (COLORS.includes(c)) setHiddenColors((h) => (h.includes(c) ? h : [...h, c]));
    else setCustomColors((old) => old.filter((x) => x !== c));
  };
  // Obere Leiste zeigt nur, WAS gewählt ist; die Optionen stehen in der Kontextleiste darunter (Vorlage „XNTS Werkzeugleiste“)
  type TopTool = Tool | "lab" | "func" | "geo";
  const TOP_TOOLS: { id: TopTool; label: string }[] = [
    { id: "pen", label: "Stift" }, { id: "eraser", label: "Radierer" }, { id: "lasso", label: "Lasso" }, { id: "shape", label: "Form" },
    { id: "line", label: "Linie/Pfeil" }, { id: "text", label: "Text" }, { id: "sticky", label: "Notizzettel" }, { id: "lab", label: "Labor" }, { id: "func", label: "Funktion f(x)" }, { id: "geo", label: "Geometrie (3D)" }, { id: "comment", label: "Kommentar" },
    { id: "laser", label: "Laserpointer" }, { id: "space", label: "Mehr Platz einfügen" },
  ];
  const MAIN_TOOLS: TopTool[] = ["pen", "eraser", "lasso", "shape", "line", "text"];
  const topActive = (id: TopTool) => id === "pen" ? tool === "pen" || tool === "highlighter" || tool === "tape" : id === "lab" ? labOpen : id === "func" ? functionDialog : id === "geo" ? !!activeGeo : tool === id;
  const toolIcon = (kind: Tool) => {
    const paths: Record<Tool, React.ReactNode> = {
      pen: <><path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z"/><path d="m14.5 7.5 3 3"/></>,
      highlighter: <><path d="m4 16 9-9 5 5-9 9H4z"/><path d="m12 8 4 4M4 21h16"/></>,
      eraser: <><path d="m7 21-4-4a2 2 0 0 1 0-3l9-9a2 2 0 0 1 3 0l6 6a2 2 0 0 1 0 3l-7 7z"/><path d="m7 21 7-7"/></>,
      lasso: <><path d="M9 17c-4 0-6-2-6-5 0-4 4-7 9-7s9 2 9 6-4 7-9 7"/><path d="M9 17c0 2-1 4-3 4-1 0-2-1-2-2s1-2 2-2h3Z"/></>,
      shape: <><rect x="4" y="4" width="8" height="8" rx="1"/><circle cx="17" cy="17" r="4"/><path d="m15 5 5 5"/></>,
      text: <><path d="M4 6V4h16v2M12 4v16M8 20h8"/></>,
      line: <><path d="M4 20 19 5"/><path d="M12 5h7v7"/></>,
      tape: <><rect x="3" y="8" width="18" height="8" rx="1"/><path d="M7 8v8M17 8v8"/></>,
      laser: <><circle cx="12" cy="12" r="2.5"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/></>,
      sticky: <><path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/></>,
      space: <><path d="M4 12h16M12 3v6M9 6l3 3 3-3M12 21v-6M9 18l3-3 3 3"/></>,
      comment: <><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/></>,
    };
    return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[kind]}</svg>;
  };
  const topIcon = (id: TopTool) => id === "lab"
    ? <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 3h6M10 3v6l-5.2 9.1A2 2 0 0 0 6.5 21h11a2 2 0 0 0 1.7-2.9L14 9V3M7.4 15h9.2"/></svg>
    : id === "func" ? <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h16M4 20V4M6 17c3-9 5-9 7-4s4 4 6-6"/></svg>
    : id === "geo" ? <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/></svg>
    : id === "pen" && tool === "highlighter" ? toolIcon("highlighter") // Stift-Platz zeigt beim Textmarker dessen eigenes Symbol (nicht den Stift)
    : toolIcon(id);
  const pickTop = (id: TopTool) => {
    setColorMenu(null); setNavOpen(false);
    if (MAIN_TOOLS.includes(id)) setMoreOpen(false); // Hauptwerkzeug gewählt → „weitere Werkzeuge“ wieder einklappen
    if (id === "lab") { setLabOpen((v) => !v); return; }
    if (id === "func") { openFunctionForSelection(); return; }
    if (id === "geo") { if (activeGeo) setActiveGeo(null); else if (tool === "lasso" && inkSelected) geoFromSelection(); else insertGeo(); return; }
    if (topActive(id)) { setCtxOpen((v) => !v); return; } // gewähltes Werkzeug erneut antippen = Kontextleiste ein/aus
    setCtxOpen(true); pickTool(id);
  };
  const SHAPES: { id: Shape; label: string; d: string }[] = [
    { id: "rect", label: "Rechteck", d: "M3 6h18v12H3z" }, { id: "square", label: "Quadrat", d: "M5 5h14v14H5z" },
    { id: "circle", label: "Kreis", d: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0" }, { id: "ellipse", label: "Ellipse", d: "M2 12a10 6 0 1 0 20 0a10 6 0 1 0-20 0" },
    { id: "triangle", label: "Dreieck", d: "M12 3l9 17H3z" }, { id: "diamond", label: "Raute", d: "M12 2l9 10-9 10-9-10z" },
    { id: "pentagon", label: "Fünfeck", d: "M12 2l9.5 7-3.6 11H6.1L2.5 9z" }, { id: "star", label: "Stern", d: "M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 20.9l1.6-7L2 9.2l7.1-.6z" },
    { id: "axes", label: "Achsen", d: "M4 20h17M4 20V3M18 17l3 3-3 3M1 6l3-3 3 3" },
  ];
  const sizeDot = (v: number, on: boolean, label: string, pick: () => void, hollow = false) => (
    <button key={label} type="button" className="xnts-ctx__size" aria-pressed={on} title={label} aria-label={label} onClick={pick}>
      <span style={{ width: Math.min(22, 3 + v * 2.4), height: Math.min(22, 3 + v * 2.4), background: hollow ? "#fff" : "currentColor", border: hollow ? "2px solid currentColor" : 0 }} />
    </button>
  );
  const lineIcon = (id: LineStyle, ink = "currentColor") => {
    const dash = id.startsWith("dashdot") ? "9 4 0.1 4" : id === "dash2dot" ? "8 3 0.1 3 0.1 3" : id.startsWith("dashed") ? "6 5" : id.startsWith("dotted") ? "0.1 6" : undefined, arrow = id === "arrow" || id.endsWith("Arrow");
    if (id === "wavy") return <svg aria-hidden="true" width="40" height="18" viewBox="0 0 44 20"><path d="M3 10c4-6 7-6 9.5 0s5.5 6 9.5 0 5.5-6 9.5 0 5.5 6 9.5 0" fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round" /></svg>;
    return <svg aria-hidden="true" width="40" height="18" viewBox="0 0 44 20"><line x1="3" y1="10" x2={arrow ? 38 : 41} y2="10" stroke={ink} strokeWidth="2.6" strokeDasharray={dash} strokeLinecap="round" />{arrow && <path d="M33 4l8 6-8 6" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}</svg>;
  };
  // Farbfenster unter einem Farbknopf: Grundfarben, eigene Farben und freie Mischung
  const colorPop = (current: string, pickHex: (hex: string) => void, title: string) => (
    <Layer><div className="xnts-pop xnts-pop--colors" role="dialog" aria-label={title} data-editing={paletteEdit || undefined} onPointerDown={(e) => e.stopPropagation()}>
      <div className="xnts-pop__head">
        <strong>{title}</strong>
        <button type="button" className="xnts-pop__edit" aria-pressed={paletteEdit} title={paletteEdit ? "Fertig" : "Farben entfernen (auch per Rechtsklick oder Gedrückthalten auf eine Farbe)"} onClick={() => setPaletteEdit((v) => !v)}>
          {paletteEdit ? "Fertig" : <svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>}
        </button>
      </div>
      {!paletteEdit && <div className="xnts-pop__tabs" role="tablist" aria-label="Farbe wählen mit">
        {([["raster", "Raster"], ["spektrum", "Spektrum"], ["regler", "Regler"]] as const).map(([id, l]) => <button key={id} type="button" role="tab" aria-selected={colorTab === id} onClick={() => { setColorTab(id); setMixOpen(false); }}>{l}</button>)}
      </div>}
      {!paletteEdit && colorTab === "raster" && <ColorGrid current={current} onPick={(hex) => pickHex(hex)} />}
      {!paletteEdit && colorTab === "spektrum" && <ColorMixer key={current} initial={current} onCancel={() => setColorTab("raster")}
        onConfirm={(hex) => { const v = hex.toLowerCase(); setCustomColors((old) => old.includes(v) ? old : [...old, v].slice(-12)); setHiddenColors((h) => h.filter((x) => x !== v)); pickHex(v); }} />}
      {!paletteEdit && colorTab === "regler" && <ColorSliders key={current} initial={current} onConfirm={(hex) => { const v = hex.toLowerCase(); setCustomColors((old) => old.includes(v) ? old : [...old, v].slice(-12)); pickHex(v); }} />}
      <div className="xnts-pop__subhead"><span>Meine Farben</span>
        {!paletteEdit && <button type="button" className="xnts-pop__plus" title="Aktuelle Farbe zu „Meine Farben“ hinzufügen" aria-label="Aktuelle Farbe zu Meine Farben hinzufügen"
          onClick={() => { const v = current.toLowerCase(); setCustomColors((old) => old.includes(v) ? old : [...old, v].slice(-12)); setHiddenColors((h) => h.filter((x) => x !== v)); }}>＋</button>}
      </div>
      <div className="xnts-pop__swatches">{palette.map((c) => {
        let hold: number | undefined;
        return <span key={c} className="xnts-pop__swatch">
          <button type="button" aria-label={paletteEdit ? `Farbe ${c} entfernen` : `Farbe ${c}`} aria-pressed={!paletteEdit && c === current} style={{ background: c }}
            onClick={() => (paletteEdit ? removePaletteColor(c) : pickHex(c))}
            onContextMenu={(e) => { e.preventDefault(); setPaletteEdit(true); }}
            onPointerDown={(e) => { if (e.pointerType !== "mouse") hold = window.setTimeout(() => setPaletteEdit(true), 500); }}
            onPointerUp={() => window.clearTimeout(hold)} onPointerLeave={() => window.clearTimeout(hold)} onPointerCancel={() => window.clearTimeout(hold)} />
          {paletteEdit && palette.length > 1 && <button type="button" className="xnts-pop__del" aria-label={`Farbe ${c} entfernen`} title="Farbe entfernen" onClick={() => removePaletteColor(c)}>×</button>}
        </span>; })}</div>
      {paletteEdit && hiddenColors.length > 0 && <button type="button" className="xnts-pop__restore" onClick={() => setHiddenColors([])}>Grundfarben wiederherstellen</button>}
    </div></Layer>
  );
  // Vier Farbplätze, unabhängig voneinander: antippen = wählen, gewählten Platz nochmal antippen = Farbe dieses Platzes ändern
  const colorSlotsUi = (
    <div className="xnts-ctx__group" role="group" aria-label="Farbplätze">
      {colorSlots.map((c, i) => { const on = activeSlot === i && color === c, key = `slot${i}`;
        return <div key={i} className="xnts-ctx__slotwrap">
          <button type="button" className="xnts-ctx__slot" aria-pressed={on} aria-label={`Farbplatz ${i + 1}: ${c}`} title={on ? "Nochmal antippen: Farbe dieses Platzes ändern" : "Farbe wählen"} style={{ background: c }}
            onClick={() => { if (on) setColorMenu(colorMenu === key ? null : key); else { setActiveSlot(i); setColor(c); changePen({ color: c }); setColorMenu(null); } }} />
          {colorMenu === key && colorPop(c, (hex) => { setColorSlots((sl) => sl.map((x, j) => (j === i ? hex : x))); setActiveSlot(i); setColor(hex); changePen({ color: hex }); setColorMenu(null); }, `Farbplatz ${i + 1} festlegen`)}
        </div>; })}
    </div>
  );
  const slider = (value: number, set: (v: number) => void, label: string, shown?: (v: number) => string) => (
    <label className="xnts-ctx__slider" title={label}>
      <input type="range" min={0.5} max={12} step={0.5} value={value} onChange={(e) => set(+e.target.value)} aria-label={label} />
      <span>{shown ? shown(value) : `${value.toFixed(1).replace(".", ",")} px`}</span>
    </label>
  );
  const CtxSep = () => <span className="xnts-ctx__sep" aria-hidden="true" />;
  /** Kleine handschriftliche Welle als Vorschau einer Strichart (gleiches Strichmuster wie auf der Notizfläche) */
  const strokeWave = (style: LineStyle, ink: string, marker = false) => (
    <svg className="xnts-ctx__preview" aria-hidden="true" width="58" height="30" viewBox="0 0 58 30">
      <path d="M6 20c8-12 14-12 20-2s12 10 26-6" fill="none" stroke={ink} strokeWidth={marker ? size * 5 : Math.min(Math.max(size, 1.5), 4)} strokeOpacity={marker ? 0.35 : 1}
        strokeLinecap={marker ? "butt" : "round"} strokeLinejoin="round" strokeDasharray={dashFor(style).join(" ") || undefined} />
    </svg>
  );
  const fmtPx = (v: number) => (v < 1 ? v.toFixed(1) : v < 10 ? (Math.round(v * 10) / 10).toString() : Math.round(v).toString()).replace(".", ",");
  const sizeToPos = (v: number) => Math.round((Math.log(clamp(v, 0.2, 20) / 0.2) / Math.log(100)) * 100);
  const posToSize = (pos: number) => Math.round(0.2 * Math.pow(100, pos / 100) * 10) / 10;
  const HARDNESS = ["6H", "4H", "2H", "H", "HB", "B", "2B", "4B", "6B"];
  /** Stiftablage: nur die Spitzen ragen heraus, jede in der eigenen Farbe ihres Stifts; daneben Tape und ＋ */
  const penTray = (
    <div className="xnts-tray" role="group" aria-label="Stifte und Tape">
      {penProfiles.map((p) => { const on = tool !== "tape" && activePen.id === p.id;
        return <button key={p.id} type="button" className="xnts-tray__pen" aria-pressed={on} onClick={() => choosePen(p)} title={`${p.name} · ${fmtPx(p.size)} px`} aria-label={p.name}>
          <PenGlyph kind={p.kind} color={p.id === activePen.id ? color : p.color} design={penDesign} className="xnts-tray__glyph" />
        </button>; })}
      <button type="button" className="xnts-tray__pen" aria-pressed={tool === "tape"} onClick={() => { setColorMenu(null); setTool("tape"); }} title="Tape: deckt in der Hintergrundfarbe ab – darauf weiterschreiben" aria-label="Tape">
        <PenGlyph kind="tape" color="#e7eef8" design={penDesign} className="xnts-tray__glyph" />
      </button>
      <span className="xnts-ctx__slotwrap">
        <button type="button" className="xnts-tray__add" aria-haspopup="menu" aria-expanded={colorMenu === "penadd"} onClick={() => setColorMenu(colorMenu === "penadd" ? null : "penadd")} title="Stift hinzufügen oder verwalten" aria-label="Stift hinzufügen oder verwalten">＋</button>
        {colorMenu === "penadd" && <Layer><div className="xnts-pop xnts-pop--menu" role="menu" aria-label="Stifte">
          <strong>Stifte</strong>
          <button type="button" role="menuitem" className="xnts-pop__row" onClick={() => { setColorMenu(null); addPenProfile(); }}><b>＋ Eigenen Stift hinzufügen</b><small>Kopie des aktuellen Stifts mit eigener Farbe und Größe</small></button>
          <button type="button" role="menuitem" className="xnts-pop__row" onClick={() => { setColorMenu(null); setSettingsOpen(true); }}><b>☰ Meine Stifte verwalten</b><small>Aussehen, Druck, Glättung, Seitentaste</small></button>
          <button type="button" role="menuitem" className="xnts-pop__row" onClick={() => setColorMenu(`slot${activeSlot}`)}><b>◯ Farbplätze</b><small>eigene Farben festlegen</small></button>
        </div></Layer>}
      </span>
    </div>
  );
  const ctxContent = (): React.ReactNode => {
    if (tool === "tape") return <>
      {penTray}
      <CtxSep />
      <div className="xnts-ctx__seg" role="group" aria-label="Tape-Art">
        {([["rechteck", "Rechteck: von Ecke zu Ecke aufziehen – deckt genau ab, z. B. einen einzelnen Buchstaben", "M3 2h12v8H3z"], ["gerade", "Gerade: waagerechte, saubere Streifen", "M1 3h16v6H1z"], ["drehung", "Drehung: gerader Streifen im gezogenen Winkel", "M1 5l16-4v6L1 11z"], ["freihand", "Freihand: folgt der gezeichneten Bahn", "M1 4q4-3 8 0t8 0v5q-4 3-8 0t-8 0z"]] as const).map(([id, tip, d]) =>
          <button key={id} type="button" aria-pressed={tapeMode === id} title={tip} aria-label={tip} onClick={() => setTapeMode(id)}><svg aria-hidden="true" width="20" height="13" viewBox="0 0 18 12"><path d={d} fill="#9fb4d1" stroke="currentColor" strokeWidth="1" /></svg></button>)}
      </div>
      <CtxSep />
      {tapeMode !== "rechteck" ? <div className="xnts-ctx__group" role="group" aria-label="Tape-Breite">
        {([["fein", 6], ["schmal", 10], ["mittel", 16], ["breit", 26]] as const).map(([l, v]) => <button key={l} type="button" className="xnts-ctx__size" aria-pressed={tapeSize === v} title={`Tape ${l} (${v} px)`} aria-label={`Tape ${l}`} onClick={() => setTapeSize(v)}><span style={{ width: 22, height: Math.max(2, Math.round(v / 2.2)), borderRadius: 2, background: "#9fb4d1" }} /></button>)}
      </div> : <span className="xnts-ctx__hint">Von Ecke zu Ecke ziehen</span>}
    </>;
    if (tool === "pen" || tool === "highlighter") {
      const setPenSize = (v: number) => { setSize(v); changePen({ size: v }); };
      const marker = activePen.kind === "marker", strength = activePen.strength ?? 50;
      const strengthTitle = activePen.kind === "pencil" ? "Härte / Deckkraft" : marker ? "Deckkraft" : "Druckstärke";
      return <>
        {penTray}
        <CtxSep />
        {/* Ein Knopf für Stärke + Schreibmodus (freigegebene Vorlage): Punkt in Strichstärke, Modus-Symbol, Wert – öffnet das Fenster */}
        <span className="xnts-ctx__slotwrap">
          <button type="button" className="xnts-ctx__penset" aria-haspopup="dialog" aria-expanded={colorMenu === "fine"} onClick={() => setColorMenu(colorMenu === "fine" ? null : "fine")}
            title="Strichstärke, Druck und Schreibmodus (Notiz/Zeichnen)" aria-label={`Strichstärke ${fmtPx(size)} px${marker ? "" : `, Modus ${inkMode === "art" ? "Zeichnen" : "Notiz"}`} – ändern`}>
            <span className="xnts-ctx__penset-dot" style={{ width: Math.min(16, 3 + size * 2), height: Math.min(16, 3 + size * 2), background: color }} aria-hidden="true" />
            {!marker && <svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{inkMode === "art"
              ? <><path d="M9.5 14.5 4 20" /><path d="M19 3c-4 2-7 5-9.5 9.5l2 2C16 12 19 9 21 5z" /></>
              : <><path d="M4 20h4l10-10-4-4L4 16z" /><path d="M13 7l4 4" /></>}</svg>}
            <span>{fmtPx(size)} px{!marker && <span className="xnts-ctx__penset-mode">{inkMode === "art" ? " · Zeichnen" : " · Notiz"}</span>}</span><span aria-hidden="true">⌄</span>
          </button>
          {colorMenu === "fine" && <Layer><div className="xnts-pop xnts-pop--fine" role="dialog" aria-label="Stärke und Modus">
            <div className="xnts-pop__head"><strong>Strichstärke · {fmtPx(size)} px</strong>{strokeWave(marker ? "solid" : lineStyle, color, marker)}</div>
            <div className="xnts-pop__sizes" role="group" aria-label="Schnellwahl Strichgröße">
              {([["dünn", 1.5], ["mittel", 2.5], ["dick", 4]] as const).map(([l, v]) => sizeDot(v, Math.abs(size - v) < 0.01, `Strichgröße ${l}`, () => setPenSize(v)))}
            </div>
            <input type="range" min={0} max={100} step={1} value={sizeToPos(size)} onChange={(e) => setPenSize(posToSize(+e.target.value))} aria-label="Strichstärke frei einstellen, von 0,2 bis 20 px" aria-valuetext={`${fmtPx(size)} px`} />
            <div className="xnts-pop__ends"><span>sehr fein</span><span>sehr dick</span></div>
            {!marker && <label className="xnts-pop__check" title="Stark hineingezoomt wird die Schrift auf dem Papier winzig. Damit Bäuche (g, a, e) nicht zulaufen, schreibt der Stift dann dünner – auf dem Bildschirm etwa gleich dick.">
              <input type="checkbox" checked={zoomWidth} onChange={(e) => setZoomWidth(e.target.checked)} /> Stärke folgt Zoom{zoomWidth && zoom > 1.5 ? ` · jetzt ${fmtPx(zoomedSize(size))} px` : ""}</label>}
            <strong>{strengthTitle}{activePen.kind === "pencil" ? ` · ${HARDNESS[Math.min(8, Math.floor((strength / 100) * 9))]}` : ""}</strong>
            <input type="range" min={0} max={100} step={1} value={strength} onChange={(e) => changePen({ strength: +e.target.value })} aria-label={`${strengthTitle} von schwach bis stark`} />
            <div className="xnts-pop__ends"><span>schwach</span><span>stark</span></div>
            {!marker && <><strong>Schreibmodus</strong>
            <div className="xnts-ctx__seg xnts-pop__seg" role="group" aria-label="Schreibmodus">
              <button type="button" aria-pressed={inkMode === "note"} onClick={() => { setInkMode("note"); flash("Notiz: schlecht sichtbare Tinte (z. B. Weiß auf Weiß) bekommt einen Umriss"); }}
                title="Notiz: Weiß auf Weiß oder Schwarz auf Dunkel bekommt einen feinen Umriss, damit die Schrift lesbar bleibt">Notiz</button>
              <button type="button" aria-pressed={inkMode === "art"} onClick={() => { setInkMode("art"); flash("Zeichnen: echte Farbe ohne Umriss – Weiß auf Weiß bleibt unsichtbar"); }}
                title="Zeichnen: echte Farbe, keine Anpassung (Weiß auf Weiß ist gewollt)">Zeichnen</button>
            </div></>}
            <small>Jeder Stift merkt sich seine Werte. Gilt für neue Striche.</small>
          </div></Layer>}
        </span>
        {!marker && <><CtxSep />
        <span className="xnts-ctx__slotwrap">
          <button type="button" className="xnts-ctx__stroke" aria-haspopup="true" aria-expanded={colorMenu === "stroke"}
            title={`Strichart: ${PEN_STROKE_STYLES.find((x) => x.id === lineStyle)?.title ?? "Durchgezogen"} – antippen zum Wechseln`}
            aria-label="Strichart der Handschrift wählen" onClick={() => setColorMenu(colorMenu === "stroke" ? null : "stroke")}>
            {strokeWave(lineStyle, color)}<span aria-hidden="true">⌄</span>
          </button>
          {colorMenu === "stroke" && <Layer><div className="xnts-pop xnts-pop--strokes" role="menu" aria-label="Strichart der Handschrift">
            <strong>Strichart</strong>
            {PEN_STROKE_STYLES.map((st) => <button key={st.id} type="button" role="menuitemradio" aria-checked={lineStyle === st.id} className="xnts-pop__row xnts-pop__stroke"
              onClick={() => { setLineStyle(st.id); setColorMenu(null); flash(`Strichart: ${st.title}`); }}>{strokeWave(st.id, "#1f2937")}<b>{st.title}</b></button>)}
          </div></Layer>}
        </span></>}
        <CtxSep />
        {colorSlotsUi}
        <button type="button" className="xnts-ctx__btn xnts-ctx__info" onClick={() => flash(penHint)} title={penHint} aria-label="Hinweis zu Linien und Formen">ⓘ</button>
      </>;
    }
    if (tool === "laser") return <>
      <div className="xnts-ctx__seg" role="group" aria-label="Laser-Art">
        <button type="button" aria-pressed={laserMode === "punkt"} onClick={() => setLaserMode("punkt")} title="Roter Zeigepunkt folgt dem Stift">● Pointer</button>
        <button type="button" aria-pressed={laserMode === "strich"} onClick={() => setLaserMode("strich")} title="Leuchtende Spur, die von hinten verblasst">〰 Strich</button>
      </div>
      {laserMode === "strich" && <><CtxSep />
      <div className="xnts-ctx__seg" role="group" aria-label="Spurlänge">
        {([["kurz", "Kurz", "höchstens ca. 3 cm, verblasst nach 0,4 s"], ["mittel", "Mittel", "höchstens ca. 7 cm, verblasst nach 0,8 s"], ["lang", "Lang", "höchstens ca. 14 cm, verblasst nach 1,5 s"]] as const).map(([id, l, tip]) =>
          <button key={id} type="button" aria-pressed={laserLen === id} title={tip} onClick={() => setLaserLen(id)}>{l}</button>)}
      </div></>}
      <span className="xnts-ctx__hint">Wird nicht gespeichert</span>
    </>;
    if (tool === "sticky") return <>
      <div className="xnts-ctx__group" role="group" aria-label="Zettelfarbe">
        {([["#ffe97b", "Gelb"], ["#ffc4d6", "Rosa"], ["#bfe3ff", "Blau"], ["#c8f0c4", "Grün"]] as const).map(([c, l]) => <button key={c} type="button" className="xnts-ctx__slot" aria-pressed={stickyColor === c} aria-label={`Zettelfarbe ${l}`} title={l} style={{ background: c }} onClick={() => setStickyColor(c)} />)}
      </div>
      <span className="xnts-ctx__hint">Auf die Seite tippen, um einen Notizzettel zu setzen</span>
    </>;
    if (tool === "space") return <span className="xnts-ctx__hint">Auf die Seite tippen und nach unten ziehen – alles darunter rutscht mit</span>;
    if (tool === "eraser") return <>
      <div className="xnts-ctx__seg" role="group" aria-label="Radiermodus">
        <button type="button" aria-pressed={eraseMode === "stroke"} onClick={() => setEraseMode("stroke")} title="Berührte Striche werden komplett gelöscht">Ganzer Strich</button>
        <button type="button" aria-pressed={eraseMode === "pixel"} onClick={() => setEraseMode("pixel")} title="Nur die Stelle unter dem Radierer wird entfernt">Nur Berührtes</button>
      </div>
      <CtxSep />
      <div className="xnts-ctx__group" role="group" aria-label="Radierergröße">
        {([["klein", 1.5], ["mittel", 2.5], ["groß", 5]] as const).map(([l, v]) => sizeDot(v, Math.abs(eraserSize - v) < 0.01, `Radierergröße ${l}`, () => setEraserSize(v), true) /* Vorschau zeigt der Effekt auf eraserSize – hier direkt gezeichnet hätte noch die alte Größe */)}
        {slider(eraserSize, setEraserSize, "Radierergröße frei einstellen", (v) => `${Math.round((6 + v * 3) * 2)} px`) /* echter Durchmesser des Radierkreises (eraseR) */}
      </div>
      <CtxSep />
      <button type="button" role="switch" aria-checked={scribbleEraseEnabled} className="xnts-ctx__switch" onClick={() => setScribbleEraseEnabled(!scribbleEraseEnabled)} title="Wenn an: Mit einem Stift über etwas kritzeln löscht es">
        <span aria-hidden="true" />Kritzelradierer {scribbleEraseEnabled ? "an" : "aus"}
      </button>
    </>;
    if (tool === "lasso") return <>
      <span className="xnts-ctx__hint">Antippen oder umfahren · Endpunkte ziehen ändert den Winkel · ↻ dreht</span>
      <button type="button" className="xnts-ctx__btn" aria-pressed={angleSnap} onClick={() => setAngleSnap(!angleSnap)} title="Winkel beim Ziehen, Drehen und Linienzeichnen auf 15°-Schritte einrasten. Ohne Raster ist jeder Winkel möglich; Umschalttaste rastet vorübergehend ein.">15°-Raster</button>
      {sel.current.size > 0 && <button type="button" className="xnts-ctx__btn" onClick={perfectSelected} title="Auswahl als Schaltbild prüfen und klare Leitungen und Grundformen glätten">Schaltbild erkennen &amp; glätten</button>}
      <button type="button" className="xnts-ctx__btn xnts-ctx__info" onClick={() => flash(lassoHint)} title={lassoHint} aria-label="Hinweis zum Lasso">ⓘ</button>
    </>;
    if (tool === "shape") return <>
      <div className="xnts-ctx__group" role="group" aria-label="Formart">
        {SHAPES.map((f) => <button key={f.id} type="button" className="xnts-ctx__shape" aria-pressed={shapeKind === f.id} title={f.label} aria-label={f.label} onClick={() => setShapeKind(f.id)}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={f.d} /></svg>
        </button>)}
      </div>
      <CtxSep />
      <button type="button" className="xnts-ctx__btn" aria-pressed={shapeFill} onClick={() => setShapeFill(!shapeFill)} title="Formen mit einer zarten Fläche in der gewählten Farbe füllen">Gefüllt</button>
      <CtxSep />
      {colorSlotsUi}
    </>;
    if (tool === "line") return <>
      <div className="xnts-ctx__group" role="group" aria-label="Linien- und Pfeilart">
        {LINE_STYLES.filter((l) => ["solid", "dashed", "dashdot", "arrow"].includes(l.id) || l.id === lineToolStyle).map((l) => <button key={l.id} type="button" className="xnts-ctx__line" aria-pressed={lineToolStyle === l.id} title={l.title} aria-label={l.title} onClick={() => setLineToolStyle(l.id)}>{lineIcon(l.id, lineColor)}</button>)}
        <span className="xnts-ctx__slotwrap">
          <button type="button" className="xnts-ctx__chip" aria-haspopup="dialog" aria-expanded={colorMenu === "din"} onClick={() => setColorMenu(colorMenu === "din" ? null : "din")} title="Alle Linienarten und DIN-ISO-128-Linien für Technische Zeichnungen">DIN <span aria-hidden="true">⌄</span></button>
          {colorMenu === "din" && <Layer><div className="xnts-pop xnts-pop--din" role="dialog" aria-label="Linienarten">
            <strong>Linienart</strong>
            <div className="xnts-pop__lines">{LINE_STYLES.map((l) => <button key={l.id} type="button" aria-pressed={lineToolStyle === l.id} title={l.title} aria-label={l.title} onClick={() => setLineToolStyle(l.id)}>{lineIcon(l.id)}</button>)}</div>
            <strong>DIN ISO 128 · Technisches Zeichnen</strong>
            {DIN_LINES.map((d) => <button key={d.id} type="button" className="xnts-pop__row xnts-pop__din" aria-pressed={lineToolStyle === d.style && Math.abs(lineSize - d.size) < 0.01}
              onClick={() => { setLineToolStyle(d.style); setLineSize(d.size); setColorMenu(null); flash(`${d.name}: ${d.use}`); }}>
              <svg aria-hidden="true" width="58" height="16" viewBox="0 0 58 16">{d.style === "wavy" ? <path d="M3 8c4-5 7-5 9 0s5 5 9 0 5-5 9 0 5 5 9 0 5-5 9 0 4 5 7 0" fill="none" stroke="currentColor" strokeWidth={d.size} strokeLinecap="round" />
                : <line x1="3" y1="8" x2="55" y2="8" stroke="currentColor" strokeWidth={d.size} strokeLinecap="round" strokeDasharray={d.style === "dashed" ? "7 4" : d.style === "dashdot" ? "12 3 0.1 3" : d.style === "dash2dot" ? "10 3 0.1 3 0.1 3" : undefined} />}</svg>
              <b>{d.name}</b><small>{d.use}</small></button>)}
            <small>Gilt auch für Formen (Stift › Strichart) und bleibt beim PDF-Export erhalten.</small>
          </div></Layer>}
        </span>
      </div>
      <CtxSep />
      <div className="xnts-ctx__group" role="group" aria-label="Linienbreite">
        {([["dünn", 1.5], ["mittel", 2.5], ["dick", 4]] as const).map(([l, v]) => sizeDot(v, Math.abs(lineSize - v) < 0.01, `Linienbreite ${l}`, () => setLineSize(v)))}
        {slider(lineSize, setLineSize, "Linienbreite frei einstellen")}
      </div>
      <CtxSep />
      <div className="xnts-ctx__slotwrap">
        <button type="button" className="xnts-ctx__slot" aria-label={`Linienfarbe ${lineColor} – eigene Farbe, unabhängig vom Stift`} title="Linienfarbe (unabhängig vom Stift)" style={{ background: lineColor }} aria-pressed={colorMenu === "line"} onClick={() => setColorMenu(colorMenu === "line" ? null : "line")} />
        {colorMenu === "line" && colorPop(lineColor, (hex) => { setLineColor(hex); setColorMenu(null); }, "Linienfarbe (eigene, unabhängig vom Stift)")}
      </div>
      <button type="button" className="xnts-ctx__btn" aria-pressed={angleSnap} onClick={() => setAngleSnap(!angleSnap)} title="Linien beim Zeichnen auf 15°-Schritte einrasten. Ohne Raster ist jeder Winkel möglich; Umschalttaste rastet vorübergehend ein.">15°-Raster</button>
    </>;
    if (tool === "text") {
      // Neue Größe gilt ab sofort für neue Textfelder – und für das Textfeld, in dem gerade geschrieben wird
      const pickTextSize = (v: number) => {
        setTextSize(v);
        const el = document.activeElement, id = el instanceof HTMLTextAreaElement && el.id.startsWith("tf-") ? el.id.slice(3) : null;
        const tf = id ? textFields.current.find((t) => t.id === id) : null;
        if (tf && tf.fontSize !== v) { pushHist(snap()); textFields.current = textFields.current.map((t) => (t.id === tf.id ? { ...t, fontSize: v } : t)); bump(); }
      };
      return <>
        <span className="xnts-ctx__hint">Auf die Seite tippen, um ein Textfeld zu setzen</span>
        <CtxSep />
        <div className="xnts-ctx__group" role="group" aria-label="Schriftgröße">
          {([["klein", 14], ["mittel", 18], ["groß", 26]] as const).map(([l, v]) => (
            <button key={l} type="button" className="xnts-ctx__size" aria-pressed={textSize === v} title={`Schriftgröße ${l} (${v} px)`} aria-label={`Schriftgröße ${l}`}
              onPointerDown={(e) => e.preventDefault() /* Fokus im Textfeld behalten */} onClick={() => pickTextSize(v)}>
              <span style={{ fontSize: Math.round(v * 0.75), fontWeight: 700, lineHeight: 1 }}>A</span>
            </button>))}
          <label className="xnts-ctx__slider" title="Schriftgröße frei einstellen">
            <input type="range" min={10} max={48} step={1} value={textSize} onChange={(e) => pickTextSize(+e.target.value)} aria-label="Schriftgröße frei einstellen" />
            <span>{textSize} px</span>
          </label>
        </div>
        <CtxSep />
        {colorSlotsUi}
      </>;
    }
    return null;
  };
  const pickTool = (t: Tool) => {
    if (t === "pen") { const p = activePen.kind === "marker" ? penProfiles.find((x) => x.kind !== "marker") : activePen; if (p) choosePen(p); else setTool(t); }
    else if (t === "highlighter") { const p = penProfiles.find((x) => x.kind === "marker"); if (p) choosePen(p); else setTool(t); }
    else setTool(t);
  };
  const focusIcon = <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>;
  const penHint = smartShapesEnabled ? "Lange gerade Linien werden beim Absetzen begradigt (Buchstaben wie l, t bleiben) · Strich-Ende 0,5 s halten = Form, √ oder Σ glätten" : "Automatisches Glätten und Verbinden deaktiviert";
  const lassoHint = "Linie antippen · Endpunkt ziehen = Winkel ändern · ↻ dreht die Auswahl · Bild antippen oder umfahren → an den Ecken größer/kleiner ziehen";
  /* ───── Kommentare (1.0.37): Desktop am Rand mit Antworten und „Erledigt“, auf dem iPad als kleine Markierung ───── */
  const addComment = (at: { x: number; y: number }) => {
    if (readOnlyRef.current) return;
    const b = blockAt(at.y), id = uid(), s0 = snap();
    stickiesRef.current = [...stickiesRef.current, { id, blockId: b.id, x: clamp(at.x, 8, PAGE_W - 8), y: at.y - (topsRef.current[b.id] ?? 0), w: 0, text: "", color: "", cmt: { at: Date.now() } }];
    pushHist(s0); cmtNew.current = { id, snap: s0 }; cmtFocus.current = id; openCmt(id); setCmtPanel(true); bump();
    // erst nach dem Zeiger-Ereignis fokussieren – sonst nimmt das mousedown des Browsers den Fokus gleich wieder weg
    window.setTimeout(() => { (document.querySelector(`[data-cmt="${id}"] textarea`) as HTMLTextAreaElement | null)?.focus(); }, 30);
  };
  /** Kommentar öffnen bzw. schließen; ein leer gebliebener neuer Kommentar verschwindet wieder (ohne eigenen Rückgängig-Schritt). */
  const openCmt = (id: string | null) => {
    setActiveCmt((prev) => {
      if (prev && prev !== id) {
        const n = stickiesRef.current.find((x) => x.id === prev);
        if (n?.cmt && !n.text.trim() && !n.cmt.replies?.length) {
          stickiesRef.current = stickiesRef.current.filter((x) => x.id !== prev);
          if (cmtNew.current?.id === prev && past.current[past.current.length - 1] === cmtNew.current.snap) past.current.pop();
          markDirty(); bump();
        }
        if (cmtNew.current?.id === prev) cmtNew.current = null;
      }
      return id;
    });
  };
  const commentAtSelection = () => {
    const bb = selBox(), sc = scRef.current;
    if (bb) { addComment({ x: Math.min(PAGE_W - 8, bb.x1 + 6), y: bb.y0 }); return; }
    if (selImg) { const im = imagesRef.current.find((x) => x.id === selImg); if (im) { addComment({ x: Math.min(PAGE_W - 8, im.x + im.w + 6), y: (topsRef.current[im.blockId] ?? 0) + im.y }); return; } }
    const z = zoomRef.current; addComment(sc ? { x: PAGE_W - 40, y: (sc.scrollTop + sc.clientHeight / 3) / z } : { x: PAGE_W - 40, y: 40 });
  };
  const goToCmt = (n: Sticky) => {
    const sc = scRef.current; if (!sc) return;
    const y = ((topsRef.current[n.blockId] ?? 0) + n.y) * zoomRef.current;
    if (y < sc.scrollTop + 40 || y > sc.scrollTop + sc.clientHeight - 80) sc.scrollTo({ top: Math.max(0, y - sc.clientHeight / 3), behavior: "smooth" });
    openCmt(n.id);
  };
  const fmtWhen = (t: number) => new Date(t).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const cmtCard = (n: Sticky, where: "pop" | "side") => { const c = n.cmt!; return (
    <div key={n.id} className={"xnts-cmt-card" + (c.done ? " is-done" : "") + (activeCmt === n.id ? " is-active" : "")} data-cmt={n.id}
      onPointerDown={(e) => e.stopPropagation()} onClick={where === "side" && activeCmt !== n.id ? () => goToCmt(n) : undefined}>
      <div className="xnts-cmt-card__head">
        <b>{c.done ? "✓ Erledigt" : "Kommentar"}</b><small>{fmtWhen(c.at)}</small>
        {!readOnly && <button type="button" onClick={(e) => { e.stopPropagation(); editSticky(n.id, { cmt: c.done ? { ...c, done: undefined } : { ...c, done: true } }, true); }} title={c.done ? "Wieder öffnen" : "Als erledigt markieren"} aria-label={c.done ? "Kommentar wieder öffnen" : "Kommentar als erledigt markieren"}>{c.done ? "↺" : "✓"}</button>}
        {!readOnly && <button type="button" className="is-danger" onClick={(e) => { e.stopPropagation(); if (cmtNew.current?.id === n.id) cmtNew.current = null; deleteSticky(n.id); setActiveCmt(null); flash("Kommentar gelöscht · Rückgängig mit Strg+Z"); }} title="Kommentar löschen" aria-label="Kommentar löschen">🗑</button>}
        {where === "pop" && <button type="button" onClick={(e) => { e.stopPropagation(); openCmt(null); }} title="Schließen" aria-label="Kommentar schließen">✕</button>}
      </div>
      <textarea value={n.text} rows={2} placeholder="Kommentar schreiben …" readOnly={readOnly} autoFocus={cmtFocus.current === n.id} aria-label="Kommentartext"
        onFocus={() => { cmtFocus.current = null; stickyBefore.current = snap(); openCmt(n.id); }} onChange={(e) => editSticky(n.id, { text: e.target.value })}
        onBlur={() => { const b0 = stickyBefore.current; stickyBefore.current = null; if (b0 && b0.stickies !== stickiesRef.current && n.text.trim()) pushHist(b0); }}
        onKeyDown={(e) => { if (e.key === "Escape") { e.currentTarget.blur(); openCmt(null); } }} />
      {(c.replies ?? []).map((rp) => <div key={rp.id} className="xnts-cmt-card__reply"><small>Antwort · {fmtWhen(rp.at)}</small><p>{rp.text}</p></div>)}
      {!readOnly && (n.text.trim() || c.replies?.length) ? <form className="xnts-cmt-card__answer" onSubmit={(e) => {
        e.preventDefault(); const inp = e.currentTarget.elements.namedItem("antwort") as HTMLInputElement, t = inp.value.trim(); if (!t) return;
        editSticky(n.id, { cmt: { ...c, replies: [...(c.replies ?? []), { id: uid(), text: t, at: Date.now() }] } }, true); inp.value = "";
      }}><input name="antwort" placeholder="Antworten …" aria-label="Antwort schreiben" autoComplete="off" /><button type="submit" aria-label="Antwort hinzufügen">↵</button></form> : null}
    </div>); };

  /* ───── Klicken & Tippen (Desktop-Modus, Maus): irgendwo aufs Papier klicken, Schreibmarke erscheint, einfach lostippen ───── */
  const placeCaret = (x: number, y: number) => { setCaret({ x, y }); };
  const typeAtCaret = (ch: string) => {
    const c = caretRef.current; if (!c) return;
    const b = blockAt(c.y), id = uid();
    textBefore.current = snap(); creating.current = true; focusId.current = id;
    textFields.current = [...textFields.current, { id, blockId: b.id, text: ch, x: c.x, y: c.y - (topsRef.current[b.id] ?? 0) - textSize * 0.7, width: Math.max(120, Math.min(420, PAGE_W - c.x - 8)), height: 28, fontSize: textSize, color, ...artFlag }];
    setCaret(null); typingInto.current = id; bump();
    window.setTimeout(() => { const el = document.getElementById("tf-" + id) as HTMLTextAreaElement | null; typingInto.current = null; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0);
  };
  /** Tasten, die kommen, bevor das neue Textfeld den Fokus hat (schnelles Tippen), werden angehängt statt verloren zu gehen. */
  const typingInto = useRef<string | null>(null);

  /* ───── Desktop-Modus: Importieren, Scannen, Exportieren, Drucken und Kommentare direkt in der Leiste ───── */
  const dIcon = (d: React.ReactNode) => <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{d}</svg>;
  const cmtCount = stickiesRef.current.filter((n) => n.cmt && !n.cmt.done).length;
  const deskButtons = <>
    <span className="xnts-bar__sep" aria-hidden="true" />
    {canEdit && <label className="xnts-tools__btn xnts-bar__labeled" title="PDF, Word, PowerPoint, Text importieren">{dIcon(<><path d="M12 3v12M7 10l5 5 5-5" /><path d="M5 21h14" /></>)}<span>Importieren</span>
      <input type="file" accept={IMPORT_ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importDocument(f); e.target.value = ""; }} /></label>}
    {canEdit && <label className="xnts-tools__btn xnts-bar__labeled" title="Bilder einfügen (JPG, PNG, WebP, HEIC)">{dIcon(<><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m21 16-5-5-8 8" /></>)}<span>Bild</span>
      <input type="file" accept={IMAGE_ACCEPT} multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) setPendingImages(f); e.target.value = ""; }} /></label>}
    {canEdit && <button type="button" className="xnts-tools__btn xnts-bar__labeled" onClick={() => setScanOpen(true)} title="Dokument scannen: Ausweis, Beleg, Blatt">{dIcon(<><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16" /></>)}<span>Scannen</span></button>}
    <span className="xnts-bar__sep" aria-hidden="true" />
    <button type="button" className="xnts-tools__btn xnts-bar__labeled" onClick={() => exportPdf()} title="Als PDF exportieren">{dIcon(<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M12 18v-6M9 15l3 3 3-3" /></>)}<span>PDF</span></button>
    <button type="button" className="xnts-tools__btn xnts-bar__labeled" onClick={() => printNote()} title="Drucken in Originalgröße (100 %)">{dIcon(<><path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" /><rect x="7" y="14" width="10" height="7" /></>)}<span>Drucken</span></button>
    <span className="xnts-bar__sep" aria-hidden="true" />
    {canEdit && <button type="button" className="xnts-tools__btn xnts-bar__labeled" onClick={commentAtSelection} title="Neuer Kommentar (Strg+Alt+M) – an der Auswahl oder in der Bildmitte">{dIcon(<><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /><path d="M12 9v6M9 12h6" /></>)}<span>Kommentar</span></button>}
    <button type="button" className="xnts-tools__btn xnts-bar__labeled" aria-pressed={cmtPanel} onClick={() => setCmtPanel((v) => !v)} title={cmtPanel ? "Kommentarleiste ausblenden" : "Kommentarleiste anzeigen"}>{dIcon(<><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></>)}<span>Kommentare{cmtCount ? ` ${cmtCount}` : ""}</span></button>
  </>;
  const inlineCtx = barLayout === "kompakt" && wideBar && canEdit && !focus && ctxOpen && !viewMenuOpen && !functionMenuOpen && !!ctxContent();

  return (
    <div ref={workRef} className="notiz-workspace relative h-full flex-1 min-w-0 flex flex-col bg-slate-100 text-slate-800 select-none overscroll-none" data-theme={darkMode ? "dark" : "light"} data-paper={paperDark ? "dark" : "white"}>
      {/* Einheitliche dunkle Ockerleiste; die Kunstcollage sitzt dauerhaft in der Bibliothek. */}
      <div data-layout={barLayout} className={(compact ? "xnts-topbar xnts-topbar--plain" : "xnts-topbar") + (focus ? " xnts-hidden" : "")}>
      {!compact && <div className="xnts-art-banner__lockup xnts-topbar__lockup" aria-hidden="true"><strong>XNTS</strong><span>NOTES · STUDY · ART</span></div>}
      {/* Glas-Leiste (freigegebene Vorlage Dez. 2026): EINE feste Zeile – ☰ · Werkzeuge · ⋯ · (Kompakt: Optionen) · Rückgängig/Wiederholen · Zoom · Titel · Mikro.
          Feste Höhe ohne Umbruch: Werkzeugwechsel usw. ändern nur die Breite, nie die Höhe → das Papier springt beim Schreiben nicht. */}
      <header className="notiz-toolbar xnts-bar" data-layout={barLayout} data-desk={desk || undefined} data-nav={navOpen || undefined} data-tight={barW < 1280 || undefined}>
        <div className="xnts-bar__group xnts-bar__nav">
          {!desk && <button type="button" className="xnts-tools__btn xnts-bar__menu" aria-expanded={navOpen} aria-label="Menü: Start, Seitenansicht, Fokus, Einstellungen" title="Menü" onClick={() => { setNavOpen((v) => !v); setMoreOpen(false); setViewMenuOpen(false); setFunctionMenuOpen(false); }}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>}
          {readOnly && <span className="xnts-chip" title="Du kannst diese Notiz ansehen, scrollen und zoomen. Zum Mitschreiben „Meine privat“ wählen oder einen Admin um das Schreibrecht bitten.">👁 Nur ansehen</span>}
        </div>
        {/* ☰ offen: Das Menü steht oben neben ☰, Werkzeuge und Stiftzeile rutschen darunter (Wunsch 17.12.) – siehe data-nav in style.css */}
          {navOpen && <div className="xnts-bar__menurow" role="group" aria-label="Menü" onPointerDownCapture={() => { navUsed.current = performance.now(); }}>
            {onLibrary && homeMode && <button type="button" className="xnts-tools__btn xnts-bar__labeled" onClick={() => onLibrary(true)} title="Zum Startbildschirm" aria-label="Zum Startbildschirm"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" /></svg><span>Start</span></button>}
            {onLibrary && !homeMode && <button type="button" className="xnts-tools__btn xnts-bar__labeled" aria-pressed={libraryOpen} onClick={() => onLibrary(!libraryOpen)} title={libraryOpen ? "Bibliothek ausblenden" : "Bibliothek anzeigen"} aria-label={libraryOpen ? "Bibliothek ausblenden" : "Bibliothek anzeigen"}><svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h4v16H4zM10 4h4v16h-4zM16.5 4.5l3.5-.9 3 15.6-3.5.9z" /></svg><span>Bibliothek</span></button>}
            <button type="button" className="xnts-tools__btn xnts-bar__labeled" aria-pressed={sidebar} onClick={() => { setSidebar((v) => !v); setFunctionMenuOpen(false); }} title={sidebar ? "Seitenansicht ausblenden" : "Seitenansicht anzeigen"} aria-label="Seitenansicht ein- oder ausblenden">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg><span>Seiten</span>
            </button>
            <button type="button" className="xnts-tools__btn xnts-bar__labeled" onClick={() => { setViewMenuOpen(false); setFunctionMenuOpen(false); setNavOpen(false); setFocus(true); }} title="Fokusmodus – alle Leisten ausblenden (Esc beendet)" aria-label="Fokusmodus">{focusIcon}<span>Fokus</span></button>
            <span ref={viewMenuTriggerRef} className="notiz-toolbar__menu-trigger"><button type="button" className="xnts-tools__btn xnts-bar__labeled" aria-expanded={viewMenuOpen} aria-controls={`${toolbarId}-view`} onClick={() => { setNavOpen(false); setViewMenuOpen((v) => !v); setFunctionMenuOpen(false); }} title="Ansicht: Zoomstufen und Bereiche">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="6" /><path d="m20 20-4.2-4.2" /></svg><span>Ansicht</span></button></span>
            <button type="button" className="xnts-tools__btn xnts-bar__labeled notiz-toolbar__settings" aria-pressed={settingsOpen} onClick={() => { setNavOpen(false); setSettingsOpen(!settingsOpen); }} aria-expanded={settingsOpen} aria-controls="notizraum-settings" title="Einstellungen" aria-label="Einstellungen"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg><span>Einstellungen</span></button>
            {desk && deskButtons}
          </div>}
        {/* Mitte: Werkzeuggruppe sitzt in der Bildschirmmitte (Raster 1fr auto 1fr), wächst beim Ausklappen nach beiden Seiten */}
        <div className="xnts-bar__center">
        {canEdit && <div className="xnts-tools xnts-bar__tools" role="toolbar" aria-label="Werkzeuge">
          {TOP_TOOLS.filter((t) => MAIN_TOOLS.includes(t.id) || (toolsOpen && !MAIN_TOOLS.includes(t.id)) || topActive(t.id)).map((t) => { const label = t.id === "pen" && tool === "highlighter" ? "Textmarker" : t.label; return <button key={t.id} type="button" title={label + (topActive(t.id) && t.id !== "lab" && t.id !== "func" && t.id !== "geo" ? " – nochmal antippen blendet die Optionen ein/aus" : "")} aria-label={label} aria-pressed={topActive(t.id)} data-active={topActive(t.id) || undefined} className={"xnts-tools__btn" + (MAIN_TOOLS.includes(t.id) ? "" : " is-extra")} onClick={() => pickTop(t.id)}>{topIcon(t.id)}</button>; })}
          <span ref={functionMenuTriggerRef} className="notiz-toolbar__menu-trigger">
            <button type="button" className="xnts-tools__btn" onClick={() => { setNavOpen(false); if (!toolsOpen) setMoreOpen(true); else { setFunctionMenuOpen((v) => !v); setViewMenuOpen(false); } }} aria-haspopup="true" aria-expanded={allTools ? functionMenuOpen : moreOpen} aria-controls={`${toolbarId}-function`} aria-pressed={functionMenuOpen}
              title={toolsOpen ? "Mehr: Papier, Importieren, PDF/Bild exportieren, Drucken" : "Mehr Werkzeuge: Notizzettel, Labor, Funktion, Laser"} aria-label="Mehr">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
            </button>
          </span>
          {moreOpen && !allTools && <button type="button" className="xnts-tools__btn xnts-bar__close" onClick={() => { setMoreOpen(false); setFunctionMenuOpen(false); }} aria-label="Weitere Werkzeuge einklappen" title="Einklappen">‹</button>}
        </div>}
        {canEdit && <div className="xnts-bar__group xnts-bar__hist" role="group" aria-label="Rückgängig und Wiederholen">
          <button type="button" className="xnts-tools__btn" onClick={undo} disabled={!canUndo} title="Rückgängig (Strg+Z)" aria-label="Rückgängig">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
          </button>
          <button type="button" className="xnts-tools__btn" onClick={redo} disabled={!canRedo} title="Wiederholen (Strg+Y)" aria-label="Wiederholen">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></svg>
          </button>
        </div>}
        {inlineCtx && <div className="xnts-ctx__inner xnts-bar__ctx" role="toolbar" aria-label="Optionen des Werkzeugs" onPointerDown={(e) => e.stopPropagation()}>{ctxContent()}</div>}
        </div>
        {/* Rechts: Zoom, Titel, Mikrofon. Rückgängig/Wiederholen stehen mittig direkt neben ⋯ (Wunsch 17.12.) */}
        <div className="xnts-bar__right">
        {pdfDeleteMode && <button className={btn(true) + " notiz-toolbar__pdf-delete"} aria-pressed onClick={togglePdfDeleteMode} title="Löschmodus beenden – PDF-Seiten sind dann wieder geschützt">🗑 Beenden</button>}
        <div className="xnts-zoom xnts-bar__zoom" role="group" aria-label="Zoom" data-open={zoomOpen || undefined}>
          {zoomOpen && <button type="button" onClick={() => setZoom(zoomRef.current / 1.25)} aria-label="Verkleinern" title="Verkleinern"><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M3.5 8h9" /></svg></button>}
          <button type="button" className="xnts-zoom__value" aria-expanded={zoomOpen} onClick={() => setZoomOpen((v) => !v)} aria-label={`Zoomstufe ${Math.round(zoom * 100)} Prozent – antippen für Zoom-Knöpfe`} title="Zoom: antippen für − / + / Seitenbreite">{Math.round(zoom * 100)} %</button>
          {zoomOpen && <button type="button" onClick={() => setZoom(zoomRef.current * 1.25)} aria-label="Vergrößern" title="Vergrößern"><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M3.5 8h9M8 3.5v9" /></svg></button>}
          {zoomOpen && <button type="button" className="xnts-zoom__fit" onClick={() => setZoom((scRef.current!.clientWidth - 32) / PAGE_W)} title="Seite auf Fensterbreite einpassen">Seitenbreite</button>}
        </div>
        <span className="notiz-toolbar__status xnts-bar__status" title={saved}>
          {title && <span className="notiz-toolbar__title">{title.split(" › ").pop()}</span>}
          <i className={"xnts-bar__dot" + (/Gespeichert|Exportiert|Druck/.test(saved) ? " is-ok" : /fehl|voll|NICHT|nicht/.test(saved) ? " is-bad" : " is-busy")} aria-hidden="true" />
          <span className="notiz-toolbar__saved xnts-bar__saved">{saved}</span>
        </span>
          {canEdit && <span className={"xnts-ctx__slotwrap xnts-rec" + (dictating ? " is-dictating" : "")}>
            <button type="button" className={"xnts-tools__btn xnts-tools__solo" + (rec ? " is-recording" : "")} aria-pressed={!!rec || dictating} aria-haspopup={!rec && !dictating ? "menu" : undefined} aria-expanded={micMenu}
              onClick={() => { if (rec) void toggleRecording(); else if (dictating) stopDictation(); else { setMicMenu((v) => !v); setAudioOpen(false); } }} title={rec ? "Aufnahme beenden" : dictating ? "Diktat beenden" : "Diktat oder Audioaufnahme"} aria-label={rec ? "Aufnahme beenden" : dictating ? "Diktat beenden" : "Mikrofon: Diktat oder Audioaufnahme"}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
              {rec && <span className="xnts-rec__time"><i aria-hidden="true" />{fmtDur((recNow - rec.start) / 1000)}</span>}
            </button>
            {micMenu && <Layer><div className="xnts-pop xnts-pop--audio xnts-pop--menu xnts-mic-menu" role="menu" aria-label="Mikrofon" onPointerDown={(e) => e.stopPropagation()}>
              <strong>Mikrofon</strong>
              <button type="button" role="menuitem" className="xnts-pop__row" onClick={startDictation}><b>🗣 Diktat</b><small>Gesprochenes wird live zu Text · online (Spracherkennung von Apple bzw. Google)</small></button>
              <button type="button" role="menuitem" className="xnts-pop__row" onClick={() => { setMicMenu(false); void toggleRecording(); }}><b>⏺ Audioaufnahme</b><small>wird mit dieser Notiz lokal gespeichert und mit ihr gelöscht</small></button>
            </div></Layer>}
            {audioClips.length > 0 && !rec && <button type="button" className="xnts-rec__count" aria-expanded={audioOpen} onClick={() => setAudioOpen((v) => !v)} title="Aufnahmen dieser Notiz" aria-label={`${audioClips.length} Aufnahmen anzeigen`}>{audioClips.length}</button>}
            {audioOpen && <Layer><div className="xnts-pop xnts-pop--audio" role="dialog" aria-label="Aufnahmen" onPointerDown={(e) => e.stopPropagation()}>
              <strong>Aufnahmen · lokal gespeichert</strong>
              {audioClips.map((c) => <div key={c.id} className="xnts-audio__row">
                <button type="button" onClick={() => void playClip(c)} aria-label={`${c.name} abspielen`}>▶</button>
                <span><b>{c.name}</b><small>{fmtDur(c.dur)}</small></span>
                <button type="button" className="is-danger" onClick={() => void deleteClip(c)} aria-label={`${c.name} löschen`}>✕</button>
              </div>)}
              {audioUrl && <audio key={audioUrl.id} src={audioUrl.url} controls autoPlay />}
            </div></Layer>}
          </span>}
        </div>
      </header>
      {!focus && (viewMenuOpen || functionMenuOpen || (!inlineCtx && canEdit && ctxOpen && ctxContent())) && <div className="xnts-subbar">
        {!focus && viewMenuOpen && <div className="xnts-ctx xnts-ctx--menu xnts-ctx--row" onPointerDown={(e) => e.stopPropagation()}>
          <div id={`${toolbarId}-view`} ref={viewMenuPanelRef} className="xnts-ctx__inner" role="group" aria-label="Ansicht einstellen">
            <div className="xnts-ctx__group" role="group" aria-label="Bereiche">
              <span className="xnts-ctx__label">Bereiche</span>
              <button type="button" className="xnts-ctx__btn" aria-pressed={sidebar} onClick={() => setSidebar((v) => !v)}>{sidebar ? "Seitenliste ausblenden" : "Seitenliste anzeigen"}</button>
            </div>
            <CtxSep />
            <div className="xnts-ctx__group" role="group" aria-label="Zoom">
              <span className="xnts-ctx__label">Zoom</span>
              <button type="button" className="xnts-ctx__btn xnts-ctx__info" onClick={() => setZoom(zoomRef.current / 1.25)} aria-label="Verkleinern">−</button>
              <button type="button" className="xnts-ctx__btn" onClick={() => setZoom(1)} title="Auf 100 Prozent setzen (Strg+0)">{Math.round(zoom * 100)} %</button>
              <button type="button" className="xnts-ctx__btn xnts-ctx__info" onClick={() => setZoom(zoomRef.current * 1.25)} aria-label="Vergrößern">+</button>
              <label className="xnts-ctx__slider"><input type="range" min={MIN_Z} max={MAX_Z} step={0.05} value={zoom} onChange={(e) => setZoom(+e.target.value)} aria-label="Zoomstufe" /></label>
              <button type="button" className="xnts-ctx__btn" onClick={() => setZoom((scRef.current!.clientWidth - 32) / PAGE_W)} title="Seite auf Fensterbreite einpassen">Breite</button>
            </div>
            <div className="xnts-ctx__group" role="group" aria-label="Zoom-Schnellwahl">
              {[0.5, 2, 4, 6, 8].map((z) => <button key={z} type="button" className="xnts-ctx__btn" aria-pressed={Math.abs(zoom - z) < 0.01} onClick={() => setZoom(z)}>{z * 100} %</button>)}
            </div>
          </div>
        </div>}
        {!focus && functionMenuOpen && <div className="xnts-ctx xnts-ctx--menu xnts-ctx--row" onPointerDown={(e) => e.stopPropagation()}>
          <div id={`${toolbarId}-function`} ref={functionMenuPanelRef} className="xnts-ctx__inner" role="group" aria-label="Mehr">
            {canEdit && <><div className="xnts-ctx__group" role="group" aria-label="Papier">
              <span className="xnts-ctx__label">Papier</span>
              <select className="xnts-ctx__select" value={tpl} onChange={(e) => setTplState(e.target.value as Tpl)} aria-label="Papiervorlage">
                <option value="blank">Blanko</option><option value="lined">Liniert</option><option value="gridL">Kariert</option><option value="grid">Karo 5 mm</option><option value="dots">Punktraster</option><option value="mm">Millimeter</option>
              </select>
            </div>
            <CtxSep /></>}
            <div className="xnts-ctx__group" role="group" aria-label="PDF">
              <span className="xnts-ctx__label">PDF</span>
              {canEdit && <span className="xnts-ctx__slotwrap">
                <button type="button" className="xnts-ctx__btn" aria-haspopup="true" aria-expanded={colorMenu === "import"} onClick={() => setColorMenu(colorMenu === "import" ? null : "import")}>Importieren <span aria-hidden="true">⌄</span></button>
                {colorMenu === "import" && <Layer><div className="xnts-pop xnts-pop--import" role="menu" aria-label="Importieren">
                  <strong>Importieren</strong>
                  <label className="xnts-pop__row" role="menuitem"><b>📄 Dokument / PDF importieren</b><small>PDF, Word (.docx), PowerPoint (.pptx), .txt, .md</small>
                    <input type="file" accept={IMPORT_ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importDocument(f); e.target.value = ""; setColorMenu(null); setFunctionMenuOpen(false); }} /></label>
                  <button type="button" className="xnts-pop__row" role="menuitem" onClick={() => { setColorMenu(null); setFunctionMenuOpen(false); setScanOpen(true); }}><b><ScanIcon /> Dokument scannen</b><small>Ausweis, Beleg, Blatt – zuschneiden, entzerren, echte Größe</small></button>
                  <label className="xnts-pop__row" role="menuitem"><b>🖼 Bild aus Galerie einfügen</b><small>JPG, PNG, WebP, HEIC</small>
                    <input type="file" accept={IMAGE_ACCEPT} multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) setPendingImages(f); e.target.value = ""; setColorMenu(null); setFunctionMenuOpen(false); }} /></label>
                  <label className="xnts-pop__row" role="menuitem"><b>📷 Foto aufnehmen</b><small>Kamera des Geräts (am PC: Dateiauswahl)</small>
                    <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) setPendingImages(f); e.target.value = ""; setColorMenu(null); setFunctionMenuOpen(false); }} /></label>
                </div></Layer>}
              </span>}
              <button type="button" className="xnts-ctx__btn" onClick={() => { setFunctionMenuOpen(false); printNote(); }} title="Drucken in Originalgröße (100 %)">Drucken</button>
              <button type="button" className="xnts-ctx__btn" onClick={() => { setFunctionMenuOpen(false); exportPdf(); }}>Als PDF exportieren</button>
              <button type="button" className="xnts-ctx__btn" onClick={() => { setFunctionMenuOpen(false); exportPdfA(); }} title="PDF/A-2b: Archivformat mit eingebetteter Schrift, durchsuchbar">Als PDF/A (Archiv)</button>
              <button type="button" className="xnts-ctx__btn" onClick={() => { setFunctionMenuOpen(false); exportImages(); }}>Als Bild exportieren</button>
            </div>
            {canEdit && hasPdf && <><CtxSep />
            <div className="xnts-ctx__group" role="group" aria-label="Seiten entfernen">
              <button type="button" className="xnts-ctx__btn xnts-ctx__btn--danger" aria-pressed={pdfDeleteMode} onClick={() => { setFunctionMenuOpen(false); togglePdfDeleteMode(); }}
                title={pdfDeleteMode ? "Löschmodus beenden – PDF-Seiten können dann nicht mehr gelöscht werden" : "Löschmodus einschalten: an jeder PDF-Seite erscheint ein Löschknopf"}>
                {pdfDeleteMode ? "🗑 Löschmodus beenden" : "🗑 PDF-Seiten löschen …"}
              </button>
            </div></>}
          </div>
        </div>}
        {canEdit && !viewMenuOpen && !functionMenuOpen && !inlineCtx && ctxOpen && ctxContent() && <div className="xnts-ctx xnts-ctx--row" role="toolbar" aria-label="Optionen des Werkzeugs" onPointerDown={(e) => e.stopPropagation()}>
          <div className="xnts-ctx__inner">{ctxContent()}</div>
        </div>}
      </div>}
      </div>


      <div className="xnts-stage relative flex flex-1 min-h-0">
        {labOpen && <LabBench onClose={() => setLabOpen(false)} onInsert={insertLabRecord} noteCircuit={circuitAnalysis} />}
        {sidebar && !focus && (
          <aside className={"notiz-page-sidebar shrink-0 overflow-auto bg-white border-r border-slate-200 p-2" + (pagesDragging ? " is-resizing" : "")} style={{ width: pagesWidth }} aria-label="Seiten" onContextMenu={(e) => e.preventDefault() /* kein Browser-Menü („Zurück“, „Drucken“ …) in der Seitenliste */}>
            <div className="notiz-page-sidebar__head"><div className="notiz-page-sidebar__title"><strong>Seiten</strong>
              {canEdit && <span className="xnts-ctx__slotwrap">
                <button type="button" className="notiz-page-sidebar__menu" aria-haspopup="menu" aria-expanded={pagesMenu} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(), w = 260; setPagesMenuAt({ top: r.bottom + 8, left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) }); setPagesMenu((v) => !v); }} title="Seitenaktionen" aria-label="Seitenaktionen">
                  <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16"><path d="M2.5 4h11M2.5 8h11M2.5 12h11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
                </button>
                {pagesMenu && <Layer><div className="xnts-pop xnts-pop--pages xnts-pop--menu" role="menu" aria-label="Seitenaktionen" style={pagesMenuAt ? { position: "fixed", top: pagesMenuAt.top, left: pagesMenuAt.left, right: "auto", transform: "none", zIndex: 60 } : undefined}>
                  <strong>Seiten</strong>
                  <button type="button" role="menuitem" className="xnts-pop__row" onClick={() => { setPagesMenu(false); const last = blocksRef.current[blocksRef.current.length - 1]; if (last) { setBlocks((list) => list.map((x) => (x.id === last.id ? { ...x, height: x.height + pageH } : x))); scRef.current?.scrollTo({ top: (tops[last.id] + last.height) * zoom - 40, behavior: "smooth" }); flash("Neue Seite am Ende angefügt"); } }}><b>＋ Neue Seite</b><small>am Ende</small></button>
                  <button type="button" role="menuitem" className="xnts-pop__row" onClick={() => { setPagesMenu(false); setCtxOpen(true); setTool("space"); }}><b>⇕ Mehr Platz einfügen</b><small>tippen &amp; ziehen</small></button>
                  <label className="xnts-pop__row" role="menuitem"><b>▦ Papiervorlage</b>
                    <select className="xnts-ctx__select" value={tpl} onChange={(e) => { setTplState(e.target.value as Tpl); setPagesMenu(false); }} aria-label="Papiervorlage">
                      <option value="blank">Blanko</option><option value="lined">Liniert</option><option value="gridL">Kariert</option><option value="grid">Karo 5 mm</option><option value="dots">Punktraster</option><option value="mm">Millimeter</option>
                    </select></label>
                </div></Layer>}
              </span>}</div>
              {canEdit && <small>{hasPdf ? "⋯ an jeder Seite: verschieben, duplizieren, entfernen. Zwischen PDF-Seiten: Griff ⇕ ziehen." : "⋯ an jeder Seite: verschieben, duplizieren, entfernen."}</small>}</div>
            {blocks.map((b, i) => {
              const last = i === blocks.length - 1, on = activeBlock === b.id, go = (y: number) => scRef.current!.scrollTo({ top: y * zoom - 12, behavior: "smooth" });
              const label = b.kind === "pdf" ? <>Seite <b>{pdfPageLabel(b)}</b></> : last ? "Freier Bereich" : "Notizblatt";
              return (
                <div key={b.id} className={"notiz-page-sidebar__entry" + (on ? " is-active" : "") + (b.kind === "pdf" ? " is-pdf" : " is-blank") + (sheetMenu?.id === b.id ? " is-menu" : "")}
                  onContextMenu={(e) => { e.preventDefault(); if (canEdit && b.kind === "blank" && !last) openSheetMenu(b.id, e.clientX, e.clientY); }}>
                  <div className="notiz-page-sidebar__row">
                    <button className="notiz-page-sidebar__item" aria-current={on ? "page" : undefined} onClick={() => go(tops[b.id])}
                      title={b.kind === "pdf" ? `PDF-Seite ${pdfPageLabel(b)}` + (pdfPageNo(b) !== String(b.pageNum) ? ` (Datei-Seite ${b.pageNum})` : "") : undefined}>
                      <span className="notiz-page-sidebar__icon" aria-hidden="true">{b.kind === "pdf" ? "📄" : "✎"}</span>{label}
                    </button>
                    {pdfDeleteMode && b.kind === "pdf" && <button className="notiz-page-sidebar__act is-danger" onClick={() => deletePdfPage(b.id)} aria-label={`PDF-Seite ${pdfPageLabel(b)} löschen`} title="Diese PDF-Seite löschen">🗑</button>}
                    {canEdit && !pdfDeleteMode && b.kind === "pdf" && blocks[i + 1]?.kind !== "pdf" && <button className="notiz-page-sidebar__act" onClick={() => addSpaceUnder(b)} aria-label={`Platz unter Seite ${pdfPageLabel(b)} einfügen`} title={`Platz unter Seite ${pdfPageLabel(b)} einfügen – jedes Antippen etwas mehr, am Griff ⇕ genau anpassen`}>＋</button>}
                    {canEdit && !pdfDeleteMode && b.kind === "blank" && <button className="notiz-page-sidebar__act" onClick={() => extendBlank(b)} aria-label="Mehr Platz auf dieser Seite" title="＋ = mehr Platz auf dieser Seite (jedes Antippen etwas mehr)">＋</button>}
                    {canEdit && !pdfDeleteMode && !last && <button className="notiz-page-sidebar__act notiz-page-sidebar__more" aria-haspopup="dialog" aria-expanded={pageDlg?.id === b.id}
                      onClick={() => { setSheetMenu(null); setPageDlg({ id: b.id, confirm: false }); }}
                      aria-label={b.kind === "pdf" ? `Optionen für PDF-Seite ${pdfPageLabel(b)}` : "Optionen für dieses Notizblatt"} title="Seitenoptionen: verschieben, duplizieren, entfernen">⋯</button>}
                  </div>
                  {b.kind === "pdf" && b.gap > MIN_GAP && <div className="notiz-page-sidebar__row notiz-page-sidebar__sub">
                    <button className="notiz-page-sidebar__item" onClick={() => go(tops[b.id] + b.height)} title="Eigener Schreibplatz unter dieser Seite">
                      <span className="notiz-page-sidebar__icon" aria-hidden="true">↳</span>Notizplatz
                    </button>
                    {canEdit && <button className="notiz-page-sidebar__act" onClick={() => resetGap(b)} aria-label={`Notizplatz unter Seite ${pdfPageLabel(b)} entfernen`} title="Leeren Platz entfernen (Notizen darin bleiben erhalten)">✕</button>}
                  </div>}
                  {audioClips.filter((c) => c.blockId === b.id).map((c) => <div key={c.id} className="notiz-page-sidebar__audio">
                    <button type="button" onClick={() => (audioUrl?.id === c.id ? setAudioUrl(null) : void playClip(c))} aria-label={audioUrl?.id === c.id ? `${c.name} schließen` : `${c.name} abspielen`} title="Aufnahme dieser Seite">{audioUrl?.id === c.id ? "■" : "▶"}</button>
                    {audioUrl?.id === c.id && !audioOpen ? <audio key={audioUrl.id} src={audioUrl.url} controls autoPlay /> : <span>🎙 {c.name.replace("Aufnahme ", "")} · {fmtDur(c.dur)}</span>}
                  </div>)}
                  {canEdit && on && !last && !pdfDeleteMode && <div className="notiz-page-sidebar__move">
                    <button disabled={i === 0} onClick={() => moveBlock(i, i - 1)} aria-label="Seite nach oben verschieben" title="Seite nach oben verschieben">▲</button>
                    <button disabled={i >= blocks.length - 2} onClick={() => moveBlock(i, i + 1)} aria-label="Seite nach unten verschieben" title="Seite nach unten verschieben">▼</button>
                  </div>}
                </div>
              );
            })}
          </aside>
        )}
        {sidebar && !focus && <div className={"xnts-col-resizer notiz-page-resizer" + (pagesDragging ? " is-dragging" : "")} role="separator" aria-orientation="vertical" aria-label="Breite der Seitenliste ändern"
          aria-valuemin={PAGES_MIN} aria-valuemax={PAGES_MAX} aria-valuenow={Math.round(pagesWidth)} tabIndex={0}
          title="Ziehen = Breite ändern · Doppelklick = Standardbreite"
          onPointerDown={startPagesResize} onDoubleClick={() => setPagesWidth(PAGES_DEFAULT)}
          onKeyDown={(e) => { if (e.key === "ArrowLeft") setPagesWidth((w) => Math.max(PAGES_MIN, w - 16)); else if (e.key === "ArrowRight") setPagesWidth((w) => Math.min(PAGES_MAX, w + 16)); }} />}
        {sheetMenu && (() => { const b = blocks.find((x) => x.id === sheetMenu.id); if (!b) return null;
          const n = strokes.current.filter((s) => s.blockId === b.id).length + textFields.current.filter((t) => t.blockId === b.id).length;
          return <div ref={sheetMenuRef} className="notiz-entry-menu" role="menu" aria-label="Notizblatt" style={{ left: sheetMenu.x, top: sheetMenu.y }}>
            <div className="notiz-entry-menu__head">
              <span className="notiz-entry-menu__icon" aria-hidden="true">✎</span>
              <span className="min-w-0"><strong>Notizblatt</strong><small>{n ? `${n} Element${n === 1 ? "" : "e"} darauf` : "leer"}</small></span>
            </div>
            {!sheetMenu.confirm ? <>
              <button role="menuitem" onClick={() => { extendBlank(b); setSheetMenu(null); }}><span aria-hidden="true">＋</span> Mehr Platz</button>
              <div className="notiz-entry-menu__sep" role="separator" />
              <button role="menuitem" className="is-danger" onClick={() => { if (n) setSheetMenu({ ...sheetMenu, confirm: true }); else { deleteNoteSheet(b.id); setSheetMenu(null); } }}><span aria-hidden="true">🗑</span> Notizblatt löschen …</button>
            </> : <>
              <p className="notiz-entry-menu__ask">Notizblatt mit allem darauf löschen? Rückgängig mit Strg+Z möglich.</p>
              <button role="menuitem" className="is-danger" autoFocus onClick={() => { deleteNoteSheet(b.id); setSheetMenu(null); }}><span aria-hidden="true">🗑</span> Ja, löschen</button>
              <button role="menuitem" onClick={() => setSheetMenu(null)}><span aria-hidden="true">✕</span> Abbrechen</button>
            </>}
          </div>; })()}
        <div className="relative flex flex-1 min-w-0">
        <canvas ref={laserCv} className="xnts-laser-layer" aria-hidden="true" />
        {focus && <div className={"xnts-focusbar" + (focusMini ? " is-mini" : "") + (focusMenu || colorMenu?.startsWith("focus") ? " has-pop" : "")} role="toolbar" aria-label="Fokus-Leiste">
          {!focusMini && onLibrary && <span className="xnts-focusbar__wrap">
            <button type="button" aria-expanded={focusMenu === "lib"} title="Bibliothek – Ansicht wählen" aria-label="Bibliothek – Ansicht wählen" onClick={() => setFocusMenu(focusMenu === "lib" ? null : "lib")}>
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h4v16H4zM10 4h4v16h-4zM16.5 4.5l3.5-.9 3 15.6-3.5.9z" /></svg>
            </button>
            {focusMenu === "lib" && <Layer className="xnts-layer__box--focus"><div className="xnts-pop" role="menu" aria-label="Bibliothek · Ansicht">
              <strong>Bibliothek · Ansicht</strong>
              {([["tree", "Ordner", "Nach Jahren, Fächern und Themen"], ["list", "Liste", "Kompakt mit Pfad"], ["grid", "Raster", "Kacheln"], ["recent", "Zuletzt", "Zuletzt geöffnete zuerst"]] as const).map(([id, l, h]) =>
                <button key={id} type="button" role="menuitem" className="xnts-pop__row" onClick={() => { setFocusMenu(null); setFocus(false); window.dispatchEvent(new CustomEvent("xnts-open-library", { detail: id })); }}><b>{l}</b><small>{h}</small></button>)}
            </div></Layer>}
          </span>}
          {canEdit && !focusMini && <span className="xnts-focusbar__wrap">
            <button type="button" aria-expanded={focusMenu === "pen"} aria-pressed={tool === "pen" || tool === "highlighter"} title={`Stift wählen: ${activePen.name}`} aria-label={`Stift wählen: ${activePen.name}`} className="xnts-focusbar__pen" onClick={() => { if (tool !== "pen" && tool !== "highlighter") pickTool("pen"); setFocusMenu(focusMenu === "pen" ? null : "pen"); }}>
              <PenGlyph kind={activePen.kind} color={color} className="xnts-focusbar__pen-glyph" />
            </button>
            {focusMenu === "pen" && <Layer className="xnts-layer__box--focus"><div className="xnts-pop" role="menu" aria-label="Meine Stifte">
              <strong>Meine Stifte</strong>
              {penProfiles.map((p) => <button key={p.id} type="button" role="menuitemradio" aria-checked={activePen.id === p.id} className="xnts-pop__row xnts-pop__pen" onClick={() => { choosePen(p); setFocusMenu(null); }}><PenGlyph kind={p.kind} color={p.color} className="xnts-pop__pen-glyph" /><b>{p.name}</b></button>)}
            </div></Layer>}
          </span>}
          {canEdit && !focusMini && (["eraser", "lasso"] as Tool[]).map((t) => <button key={t} type="button" title={t === "eraser" ? "Radierer" : "Lasso"} aria-label={t === "eraser" ? "Radierer" : "Lasso"} aria-pressed={tool === t} onClick={() => { setFocusMenu(null); pickTool(t); }}>{toolIcon(t)}</button>)}
          {canEdit && !focusMini && <span className="xnts-focusbar__wrap">
            <button type="button" aria-expanded={focusMenu === "line"} aria-pressed={tool === "line"} title="Linie/Pfeil" aria-label="Linie/Pfeil" onClick={() => setFocusMenu(focusMenu === "line" ? null : "line")}>{lineIcon(lineToolStyle)}</button>
            {focusMenu === "line" && <Layer className="xnts-layer__box--focus"><div className="xnts-pop" role="menu" aria-label="Linien- und Pfeilart">
              <strong>Linien- und Pfeilart</strong>
              <div className="xnts-pop__lines">{LINE_STYLES.map((l) => <button key={l.id} type="button" aria-pressed={tool === "line" && lineToolStyle === l.id} title={l.title} aria-label={l.title} onClick={() => { setLineToolStyle(l.id); setTool("line"); setFocusMenu(null); }}>{lineIcon(l.id)}</button>)}</div>
            </div></Layer>}
          </span>}
          {canEdit && !focusMini && <i aria-hidden="true" />}
          {canEdit && !focusMini && focusSlots.map((c, i) => { const on = color === c, key = `focus${i}`;
            return <span key={i} className="xnts-focusbar__wrap">
              <button type="button" aria-label={`Farbplatz ${i + 1}: ${c}`} aria-pressed={on} className="xnts-focusbar__swatch" style={{ background: c }} title={on ? "Nochmal antippen: Farbe dieses Platzes ändern" : "Farbe wählen"}
                onClick={() => { if (on) setColorMenu(colorMenu === key ? null : key); else { setColor(c); changePen({ color: c }); setColorMenu(null); } }} />
              {colorMenu === key && colorPop(c, (hex) => { setFocusSlots((sl) => sl.map((x, j) => (j === i ? hex : x))); setColor(hex); changePen({ color: hex }); setColorMenu(null); }, `Farbplatz ${i + 1} festlegen`)}
            </span>; })}
          {canEdit && !focusMini && <i aria-hidden="true" />}
          {canEdit && !focusMini && <button type="button" onClick={undo} title="Rückgängig" aria-label="Rückgängig">↶</button>}
          {canEdit && !focusMini && <button type="button" onClick={redo} title="Wiederholen" aria-label="Wiederholen">↷</button>}
          {!focusMini && <button type="button" onClick={() => setZoom(zoomRef.current / 1.25)} aria-label="Verkleinern">−</button>}
          {!focusMini && <button type="button" onClick={() => setZoom((scRef.current!.clientWidth - 32) / PAGE_W)} title="Auf Breite einpassen" className="xnts-focusbar__zoom">{Math.round(zoom * 100)} %</button>}
          {!focusMini && <button type="button" onClick={() => setZoom(zoomRef.current * 1.25)} aria-label="Vergrößern">+</button>}
          <button type="button" onClick={() => { setFocusMenu(null); setFocusMini(!focusMini); }} title={focusMini ? "Werkzeuge einblenden" : "Fokus-Leiste verkleinern"} aria-label={focusMini ? "Werkzeuge einblenden" : "Fokus-Leiste verkleinern"}>{focusMini ? (canEdit ? toolIcon(tool) : "＋") : "›"}</button>
          <button type="button" className="xnts-focusbar__exit" onClick={() => { setFocusMenu(null); setFocus(false); }} title="Fokus beenden – Leisten wieder zeigen (Esc)">✕ Leisten</button>
        </div>}
        {pdfDeleteMode && <div className="xnts-delete-banner" role="status">
          <span><strong>Löschmodus aktiv:</strong> ✕ an einer PDF-Seite tippen. Rückgängig mit Strg+Z.</span>
          <button type="button" onClick={togglePdfDeleteMode}>Beenden</button>
        </div>}
        <div ref={scRef} className="xnts-canvas-scroll flex-1 min-w-0 overflow-auto relative" style={{ touchAction: IS_IOS ? "pan-x pan-y" : "none", WebkitOverflowScrolling: "touch", cursor: tool === "laser" ? "none" : readOnly ? "grab" : tool === "lasso" ? "crosshair" : tool === "eraser" ? "none" : tool === "text" ? "text" : tool === "sticky" ? "copy" : tool === "space" ? "row-resize" : "default" }}
          onDragEnter={onDragEnterExt} onDragOver={onDragOverExt} onDragLeave={onDragLeaveExt} onDrop={onDropExt}
          onPointerDownCapture={(e) => { const on = (e.target as Element).closest?.<HTMLElement>(".xnts-img"); if (selImg && on?.dataset.img !== selImg && !on?.classList.contains("xnts-img--crop")) setSelImg(null); if (activeGeo && !(e.target as Element).closest?.(".xnts-geo")) setActiveGeo(null); if (activeTbl && !(e.target as Element).closest?.(".xnts-tbl-wrap")) setTblActive(null); }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          onPointerLeave={(e) => { if (e.pointerType !== "touch" && !gestureOn.current && hover.current) { hover.current = null; schedule(); } }}
          onLostPointerCapture={(e) => { if (e.pointerType !== "touch" && gestureOn.current && e.pointerId === penPointer.current) finishDangling(e); }}
          onContextMenu={(e) => e.preventDefault() /* Stift-Seitentaste und „Gedrückt halten“ unter Windows öffnen sonst das Kontextmenü und brechen den Strich ab */}
          onDoubleClick={(e) => {
            if (tool !== "lasso" || readOnly) return;
            if (editableLine()) { flash("Winkel bleibt erhalten · Endpunkte ziehen oder 15°-Raster nutzen"); return; }
            if (sel.current.size === 0) {
              const p = toDoc(e.clientX, e.clientY), rx = PAGE_W * 0.45, ry = PAGE_W * 0.3;
              sel.current = new Set(strokes.current.filter((s) => {
                const bb = bbox(s), top = topsRef.current[s.blockId] ?? 0;
                return bb.x1 >= p.x - rx && bb.x0 <= p.x + rx && top + bb.y1 >= p.y - ry && top + bb.y0 <= p.y + ry;
              }).map((s) => s.id));
              bump();
            }
            if (sel.current.size > 0) {
              const analysis = analyzeSelection(), input = strokes.current.filter((s) => sel.current.has(s.id) && s.tool === "pen").map((s) => {
                const top = topsRef.current[s.blockId] ?? 0;
                return { id: s.id, pts: s.pts.map((p) => ({ x: p.x, y: p.y + top })) };
              });
              const symbols = circuitAssistEnabled ? recognizeSymbols(input) : null;
              const hasSymbols = !!symbols && Object.values(symbols.found).some((n) => n > 0);
              if (analysis?.supportsRc || hasSymbols) perfectSelected(); else openFunctionForSelection();
            } else setSaved("Kein Inhalt in der Nähe erkannt");
          }}>
          {/* Ebenen: Papier/PDF/Textfelder → Textmarker (Mischmodus) → Handschrift. So bleibt jede Schrift unter dem Marker scharf. */}
          {/* Zeichenebenen liegen im Bildlaufinhalt und scrollen dadurch exakt mit dem Papier (siehe draw()). Der Rahmen hat die
              Größe des Inhalts und schneidet die überstehende Ebene ab, damit sie den Bildlaufbereich nicht vergrößert.
              Bewusst ohne z-index/Deckkraft am Rahmen: so bleibt der Mischmodus der Marker-Ebenen wirksam. */}
          <div className="xnts-ink-area absolute top-0 left-0 overflow-hidden pointer-events-none" aria-hidden="true"
            style={{ width: `max(100%, ${PAGE_W * zoom}px)`, height: `max(100%, ${(total + 400) * zoom}px)` }}>
            <canvas ref={hlLightRef} className="xnts-hl-layer absolute top-0 left-0 block" style={{ zIndex: 9, mixBlendMode: "multiply", opacity: HL_OPACITY_LIGHT }} />
            <canvas ref={hlDarkRef} className="xnts-hl-layer absolute top-0 left-0 block" style={{ zIndex: 9, mixBlendMode: "screen", opacity: HL_OPACITY_DARK, display: paperDark ? undefined : "none" }} />
            <canvas ref={cvRef} className="absolute top-0 left-0 z-10 block" />
          </div>
          <div className="xnts-canvas-notice" role="status" aria-live="polite">{notice && <span>{notice}</span>}</div>
          {dropHint && <div className="xnts-drop-hint" aria-hidden="true"><span>Hier ablegen<small>PDF, Word, PowerPoint, Text oder Bild – Bilder landen an dieser Stelle</small></span></div>}
          <div ref={zoomLayerRef} className="relative mx-auto" style={{ width: PAGE_W * zoom, height: (total + 400) * zoom }}>
            <div className="absolute top-0 left-0" style={{ width: PAGE_W, transform: `scale(${zoom})`, transformOrigin: "0 0" }}>
              {blocks.map((b) => (
                <div key={b.id}>
                  <div className={`absolute left-0 bg-white shadow-md${pdfDeleteMode && b.kind === "pdf" ? " xnts-pdf-deletable" : ""}`} data-note-paper={b.kind} style={{ top: tops[b.id], width: PAGE_W, height: b.height, backgroundColor: b.kind === "blank" && paperDark ? "#111827" : "#fff", ...(b.kind === "blank" ? tplStyle : {}) }}>
                    {b.kind === "pdf" && docs.current.get(b.docId!) && <PdfPage doc={docs.current.get(b.docId!)!} docId={b.docId!} pageNum={b.pageNum!} height={cropOf(b).full} cropTop={cropOf(b).top} shownH={b.height} zoom={zoom} getRoot={getScroller} />}
                  </div>
                  {b.kind === "pdf" && b.gap > MIN_GAP && ( // Blatt nur dort, wo wirklich Platz eingefügt wurde – genau so groß wie nötig
                    <div className="absolute left-0 shadow-md xnts-gap-paper" data-note-paper="gap" aria-hidden="true"
                      style={{ top: tops[b.id] + b.height, width: PAGE_W, height: b.gap, backgroundColor: paperDark ? "#111827" : "#fff", ...tplStyle }} />
                  )}
                </div>
              ))}
              {imagesRef.current.map((im0) => { const inGroup = sel.current.has(im0.id), im = liveImage(im0), on = selImg === im.id || inGroup, editable = canEdit && tool === "lasso" && !pdfDeleteMode;
                const url = imgUrls[im.assetId], ce = cropEdit?.id === im.id ? cropEdit : null;
                // Bildinhalt (auch eingefärbt) auf der ganzen Bildfläche; bei Zuschnitt verschoben in einem Rahmen mit overflow: hidden
                const visual = (w: number, h: number, x = 0, y = 0, dim = false) => !url ? <span className="xnts-img__ph">Bild wird geladen …</span>
                  : im.tint ? <div aria-hidden="true" style={{ position: "absolute", left: x, top: y, width: w, height: h, opacity: dim ? 0.35 : 1, backgroundColor: im.tint, WebkitMaskImage: `url(${url})`, maskImage: `url(${url})`, WebkitMaskSize: "100% 100%", maskSize: "100% 100%", WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat" }} />
                  : <img src={url} alt="" draggable={false} style={{ position: "absolute", left: x, top: y, width: w, height: h, maxWidth: "none", opacity: dim ? 0.35 : 1 }} />;
                if (ce) { // Zuschneiden: ganzes Bild blass, Ausschnitt hell mit schwarzen Eckgriffen
                  const fb = fullBox(im0), c = ce.c, cw = c.w * fb.w, chh = c.h * fb.h;
                  return <div key={im.id} className="xnts-img xnts-img--crop" style={{ left: fb.x, top: (tops[im.blockId] ?? 0) + fb.y, width: fb.w, height: fb.h }}>
                    {visual(fb.w, fb.h, 0, 0, true)}
                    <div className="xnts-crop" style={{ left: c.x * fb.w, top: c.y * fb.h, width: cw, height: chh }} onPointerDown={(e) => startCropDrag(e, 4)}>
                      <div className="xnts-crop__clip">{visual(fb.w, fb.h, -c.x * fb.w, -c.y * fb.h)}</div>
                      <i className="xnts-crop__grid" aria-hidden="true" />
                      {([0, 1, 2, 3] as const).map((k) => <span key={k} className={"xnts-crop__handle xnts-crop__handle--" + ["tl", "tr", "br", "bl"][k]} style={{ transform: `scale(${1 / zoom})` }} onPointerDown={(e) => startCropDrag(e, k)} />)}
                    </div>
                  </div>;
                }
                const c = im.crop, fw = c ? im.w / c.w : im.w, fh = c ? im.h / c.h : im.h;
                // Teil einer gemischten Lasso-Auswahl: Ereignisse gehen an die Zeichenfläche (gemeinsam verschieben/skalieren mit den Griffen der Auswahl).
                // Verankert: nimmt keine Stiftereignisse an – so lassen sich Formeln darauf mit dem Lasso auswählen, löschen und stapeln.
                return <div key={im.id} className={"xnts-img" + (on ? " is-selected" : "") + (im.anchor ? " is-anchored" : "")} style={{ left: im.x, top: (tops[im.blockId] ?? 0) + im.y, width: im.w, height: im.h, pointerEvents: editable && !inGroup && !im.anchor ? "auto" : "none", cursor: editable && !im.anchor ? "move" : undefined }}
                  data-img={im.id} onPointerDown={(e) => { if (selImg === im.id || e.pointerType === "touch") startImageDrag(e, im0, "move"); }}>
                  {c ? <div className="xnts-crop__clip">{visual(fw, fh, -c.x * fw, -c.y * fh)}</div> : visual(fw, fh)}
                  {im.anchor && (on || editable) && <span className="xnts-img__pin" style={{ transform: `scale(${1 / zoom})` }} title="Verankert" aria-label="Verankert">⚓</span>}
                  {selImg === im.id && editable && !im.anchor && <>
                    <button type="button" className="xnts-img__del" style={{ transform: `scale(${1 / zoom})` }} title="Bild entfernen (Entf)" aria-label="Bild entfernen" onPointerDown={(e) => e.stopPropagation()} onClick={() => deleteImage(im.id)}>✕</button>
                    {([0, 1, 2, 3] as const).map((k) => ( // Griffe an allen vier Ecken; die gegenüberliegende Ecke bleibt stehen
                      <span key={k} className={"xnts-img__handle xnts-img__handle--" + ["tl", "tr", "br", "bl"][k]} style={{ transform: `scale(${1 / zoom})` }} title={im.free ? "Ziehen: Breite und Höhe frei ändern" : "Ziehen: Größe ändern (Seitenverhältnis bleibt)"} onPointerDown={(e) => startImageDrag(e, im, "resize", k)} />
                    ))}
                    {im.free && ([4, 5, 6, 7] as const).map((k) => <span key={k} className={"xnts-img__edge xnts-img__edge--" + ["n", "e", "s", "w"][k - 4]} style={{ transform: `scale(${1 / zoom})` }} title="Ziehen: nur in diese Richtung" onPointerDown={(e) => startImageDrag(e, im, "resize", k)} />)}
                  </>}
                </div>; })}
              {stickiesRef.current.filter((n) => !n.geo && !n.cmt && !n.tbl && tops[n.blockId] !== undefined).map((n) => (
                <div key={n.id} className={"xnts-sticky" + (n.folded ? " is-folded" : "")} style={{ left: n.x, top: tops[n.blockId] + n.y, width: n.w, background: n.color }} onPointerDown={(e) => e.stopPropagation()}>
                  <div className="xnts-sticky__bar" onPointerDown={(e) => { if (!readOnly) startStickyDrag(e, n); }} title={readOnly ? undefined : "Ziehen: Zettel verschieben"}>
                    <span aria-hidden="true">⋮⋮</span>
                    <button type="button" aria-label={n.folded ? "Zettel aufklappen" : "Zettel einklappen"} onPointerDown={(e) => e.stopPropagation()} onClick={() => editSticky(n.id, { folded: !n.folded }, true)}>{n.folded ? "▸" : "▾"}</button>
                    {!readOnly && <button type="button" aria-label="Zettel löschen" title="Zettel löschen" onPointerDown={(e) => e.stopPropagation()} onClick={() => deleteSticky(n.id)}>✕</button>}
                  </div>
                  {n.folded ? <div className="xnts-sticky__peek">{n.text.split("\n")[0] || "Notizzettel"}</div>
                    : <textarea value={n.text} placeholder="Notiz …" readOnly={readOnly} autoFocus={stickyFocus.current === n.id} aria-label="Text des Notizzettels"
                      onFocus={() => { stickyFocus.current = null; stickyBefore.current = snap(); }} onChange={(e) => editSticky(n.id, { text: e.target.value })}
                      onBlur={() => { const b0 = stickyBefore.current; stickyBefore.current = null; if (b0 && b0.stickies !== stickiesRef.current) pushHist(b0); }} />}
                </div>))}
              {splitAt && (() => { const b = blocks.find((x) => x.id === splitAt.id); if (!b || tops[b.id] === undefined) return null; return (
                <div className="xnts-split" style={{ top: tops[b.id], height: b.height, width: PAGE_W }} role="slider" aria-label={`Schnittlinie auf Seite ${pdfPageLabel(b)}`}
                  aria-valuemin={MIN_PART} aria-valuemax={b.height - MIN_PART} aria-valuenow={splitAt.y} tabIndex={0}
                  onKeyDown={(e) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); const d = (e.key === "ArrowUp" ? -1 : 1) * (e.shiftKey ? 20 : 4); setSplitAt({ id: b.id, y: clamp(splitAt.y + d, MIN_PART, b.height - MIN_PART) }); } }}
                  onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); splitDrag.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ältere Browser */ } moveSplit(e, b); }}
                  onPointerMove={(e) => { if (splitDrag.current) moveSplit(e, b); }}
                  onPointerUp={(e) => { e.stopPropagation(); splitDrag.current = false; }} onPointerCancel={() => { splitDrag.current = false; }}>
                  <div className="xnts-split__shade" style={{ top: splitAt.y }} />
                  <div className="xnts-split__line" style={{ top: splitAt.y, "--split-s": `${1 / zoom}` } as React.CSSProperties}><span>✂ hier teilen</span></div>
                </div>); })()}
              {spacePreview && <div className="xnts-space-preview" style={{ top: spacePreview.top, height: Math.max(2, spacePreview.h) }}><span>＋ {Math.round(spacePreview.h)} px Platz</span></div>}
              {pageMarkers && pageBreaks.map((y) => (
                <div key={"a4-" + y} className="xnts-a4-break" aria-hidden="true" style={{ top: y, "--a4-line": `${Math.max(1, 1.5 / zoom)}px`, "--a4-s": `${1 / Math.min(1, zoom)}` } as React.CSSProperties}>
                  <span>{fmt ? `${(SIZES.find((z) => z.id === fmt.size)?.label ?? fmt.size).replace("DIN ", "")}${fmt.orient === "quer" ? " quer" : ""}` : "A4"} · neue Druckseite</span>
                </div>
              ))}
            </div>
            {stickiesRef.current.filter((n) => n.tbl && tops[n.blockId] !== undefined).map((n) => (
              <div key={n.id} className="absolute xnts-tbl-wrap" style={{ left: n.x * zoom, top: (tops[n.blockId] + n.y) * zoom, zIndex: activeTbl === n.id ? 26 : 3 }}>
                <TableObject data={n.tbl!} zoom={zoom} active={activeTbl === n.id} editable={canEdit && !pdfDeleteMode} onActivate={(on) => setTblActive(on ? n.id : null)}
                  onEdit={(tbl) => editSticky(n.id, { tbl })}
                  onChange={(tbl) => { if (tblBefore.current && tblBefore.current.stickies !== stickiesRef.current) { pushHist(tblBefore.current); } else pushHist(snap()); editSticky(n.id, { tbl }); tblBefore.current = snap(); }}
                  onMoveStart={(e) => { const el = (e.currentTarget as Element).closest<HTMLElement>(".xnts-tbl-wrap"); if (!el) return; dragElement(e, el, (dx, dy) => { const s0 = snap(), abs = (topsRef.current[n.blockId] ?? 0) + n.y + dy, b = blockAt(abs); flushSync(() => editSticky(n.id, { x: clamp(n.x + dx, -20, PAGE_W), y: abs - (topsRef.current[b.id] ?? 0), blockId: b.id })); pushHist(s0); tblBefore.current = snap(); }); }}
                  onDelete={() => { tblBefore.current = null; deleteSticky(n.id); setActiveTbl(null); flash("Tabelle gelöscht · Rückgängig mit Strg+Z"); }} />
              </div>))}
            {stickiesRef.current.filter((n) => n.geo && tops[n.blockId] !== undefined).map((n) => (
              <div key={n.id} className="absolute" style={{ left: n.x * zoom, top: (tops[n.blockId] + n.y) * zoom, width: 0, height: 0, zIndex: activeGeo === n.id ? 26 : undefined }}>
                <GeoObject data={n.geo!} zoom={zoom} active={activeGeo === n.id} editable={canEdit && !pdfDeleteMode} onActivate={(on) => setActiveGeo(on ? n.id : null)}
                  onChange={(geo) => { const s0 = snap(); editSticky(n.id, { geo }); pushHist(s0); }} onMoveStart={(e) => startGeoMove(e, n)}
                  onDelete={() => { deleteSticky(n.id); setActiveGeo(null); flash("Geometrie gelöscht · Rückgängig mit Strg+Z"); }} onCopy={() => addGeo(n.geo!, { x: clamp(n.x + 60, 0, PAGE_W), y: tops[n.blockId] + n.y + 60 })} />
              </div>))}
            {textFields.current.map((tf0) => { const tf = liveText(tf0), expression = functionExpressionFromText(tf.text); return (
              <div key={tf.id} className="absolute" style={{ left: tf.x * zoom, top: ((topsRef.current[tf.blockId] ?? 0) + tf.y) * zoom, width: tf.width * zoom, pointerEvents: (tool === "text" || (desk && tool !== "eraser" && tool !== "laser")) && !readOnly ? "auto" : "none" }}>
                {tool === "text" && <div title="Verschieben" onPointerDown={(e) => startTextDrag(e, tf)} className="absolute -top-4 -left-1 w-6 h-4 rounded-t bg-blue-500/80 cursor-move" />}
                <textarea id={"tf-" + tf.id} value={tf.text} rows={1} spellCheck={false} readOnly={readOnly || (tool !== "text" && !desk) || sel.current.has(tf.id)} tabIndex={tool === "text" || desk ? 0 : -1} onPointerDown={(e) => { if (desk && tool !== "text" && e.pointerType !== "mouse") { e.preventDefault(); return; } e.stopPropagation(); }}
                  onFocus={(e) => { if (sel.current.has(tf.id)) { e.currentTarget.blur(); return; } if (!creating.current) textBefore.current = snap(); creating.current = false; }}
                  onChange={(e) => { const el = e.target; el.style.height = "auto"; editText(tf.id, { text: el.value, height: el.scrollHeight / zoom }); }}
                  onBlur={finishText}
                  className={`w-full bg-transparent outline-none resize-none overflow-hidden border border-dashed rounded-sm leading-snug block ${readOnly || focus ? "border-transparent" : "border-blue-300/70"}`}
                  style={{ color: tf.color, textShadow: haloShadow(strokeHalo(tf, paperAtY((topsRef.current[tf.blockId] ?? 0) + tf.y)), Math.max(1, zoom)), fontSize: tf.fontSize * zoom, height: textH(tf) * zoom }} />
                {(() => { // mehrere Kurven bzw. Ableiten/Integrieren je Kurve → gemeinsamer Graph; ältere Einzelfunktionen behalten ihren bisherigen Graphen
                  const curves = curvesFromText(tf.text, tf.functionCurves), multi = curves.length > 0;
                  if (!multi && !expression) return null;
                  const setHidden = (hidden: boolean) => { const before = snap(); editText(tf.id, { plotHidden: hidden }); pushHist(before); schedule(); };
                  if (tf.plotHidden) return readOnly ? null : <button type="button" className="xnts-function-plot__reopen absolute left-0" style={{ top: (textH(tf) + 6) * zoom, pointerEvents: "auto" }}
                    onPointerDown={(e) => e.stopPropagation()} onClick={() => setHidden(false)} title="Graph wieder anzeigen">📈 Graph zeigen</button>;
                  const close = () => setHidden(true);
                  // Eigenes, frei verschiebbares Fenster über der Zeichenebene (z-index); alle Zeigerereignisse bleiben darin – der Stift zeichnet hier nicht
                  const pw = tf.plotW ?? plotDefaultW(tf), ph = tf.plotH ?? 230, move = canEdit ? (e: React.PointerEvent) => startPlotDrag(e, tf, "move") : undefined;
                  return <div className="absolute xnts-plot-win" style={{ left: (tf.plotDx ?? 0) * zoom, top: (textH(tf) + 8 + (tf.plotDy ?? 0)) * zoom, width: pw * zoom, pointerEvents: "auto", zIndex: 25, touchAction: "none" }}
                    onPointerDown={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                    {multi ? <MultiFunctionPlot curves={curves} params={tf.functionParams} onParams={canEdit ? (functionParams) => { const before = snap(); editText(tf.id, { functionParams }); pushHist(before); } : undefined} onClose={close} width={pw * zoom} height={ph * zoom} onMoveStart={move} onEdit={canEdit ? (i, expr) => editCurve(tf, i, expr) : undefined}
                      onFlags={readOnly ? undefined : (flags) => { const before = snap(); editText(tf.id, { functionCurves: flags }); pushHist(before); schedule(); }} /> : <FunctionPlot expression={expression!} onClose={close} onMoveStart={move} />}
                    {canEdit && <span className="xnts-plot-resize" onPointerDown={(e) => startPlotDrag(e, tf, "resize")} title="Ziehen: Fenstergröße ändern" aria-hidden="true" />}
                  </div>; })()}
              </div>
            ); })}
            {caret && <span className="xnts-caret" aria-hidden="true" style={{ left: caret.x * zoom, top: (caret.y - textSize * 0.7) * zoom, height: textSize * 1.3 * zoom }} />}
            {stickiesRef.current.filter((n) => n.cmt && tops[n.blockId] !== undefined && (!n.cmt.done || cmtShowDone || activeCmt === n.id || !(desk && cmtPanel))).map((n) => (
              <div key={n.id} className={"xnts-cmt" + (n.cmt!.done ? " is-done" : "") + (activeCmt === n.id ? " is-active" : "")} style={{ left: n.x * zoom, top: (tops[n.blockId] + n.y) * zoom }}>
                <button type="button" className="xnts-cmt__pin" onPointerDown={(e) => e.stopPropagation()} onClick={() => openCmt(activeCmt === n.id ? null : n.id)}
                  aria-label={(n.cmt!.done ? "Erledigter Kommentar: " : "Kommentar: ") + (n.text || "leer")} title={n.text || "Kommentar"}>
                  <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>{n.cmt!.replies?.length ? <i>{n.cmt!.replies.length + 1}</i> : null}
                </button>
                {activeCmt === n.id && !(desk && cmtPanel) && <div className={"xnts-cmt__pop" + (n.x * zoom > (PAGE_W * zoom) / 2 ? " is-left" : "")}>{cmtCard(n, "pop")}</div>}
              </div>))}
            {canEdit && !pdfDeleteMode && blocks.map((b, i) => { if (b.kind !== "pdf") return null;
              const between = blocks[i + 1]?.kind === "pdf"; // zwischen zwei PDF-Seiten: nur ziehen; sonst zusätzlich ＋ antippen
              return <button key={"gap-" + b.id} type="button" className={"xnts-gap-grip" + (b.gap > MIN_GAP ? " has-space" : "") + (between ? "" : " is-plus")}
                style={{ top: (tops[b.id] + b.height + Math.max(b.gap, MIN_GAP) - MIN_GAP / 2) * zoom, left: PAGE_W * zoom - 30, touchAction: IS_IOS ? "pan-x pan-y" : undefined }}
                aria-label={between ? `Platz unter PDF-Seite ${pdfPageLabel(b)}: ${Math.round(b.gap)} Pixel – nach unten ziehen = mehr, nach oben = weniger` : `Unter PDF-Seite ${pdfPageLabel(b)} Platz einfügen`}
                title={between ? "Ziehen: nach unten = Platz einfügen, nach oben = kleiner · Doppelklick = Platz entfernen" : "＋ antippen = mehr Platz · Ziehen = genau anpassen · Doppelklick = entfernen"}
                onPointerDown={(e) => startGapDrag(e, b, !between)}
                onDoubleClick={(e) => { e.stopPropagation(); resetGap(b); }}>
                <span aria-hidden="true">{between ? "⇕" : "＋"}</span>{b.gap > MIN_GAP && <small>{Math.round(b.gap)}</small>}
              </button>; })}
            {canEdit && !pdfDeleteMode && blocks.length > 0 && (() => { const lastB = blocks[blocks.length - 1]; return (
              <button type="button" className="xnts-more-space" style={{ top: (tops[lastB.id] + lastB.height) * zoom + 14, left: (PAGE_W * zoom) / 2 }}
                onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); extendBlank(lastB); }}
                title="Am Ende der Notiz mehr Schreibplatz anfügen">＋ Mehr Platz</button>); })()}
            {flaeche && canEdit && !pdfDeleteMode && <button type="button" className="xnts-more-space xnts-more-right" style={{ top: 70, left: PAGE_W * zoom + 18 }}
              onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); const w = infWRef.current + FLAECHE_STEP; infWRef.current = w; setInfW(w); flash("Fläche nach rechts erweitert"); }}
              title="Unendliche Fläche nach rechts erweitern (passiert beim Schreiben am Rand auch von selbst)">＋ Mehr Platz rechts</button>}
            {pdfDeleteMode && blocks.map((b) => b.kind === "pdf" ? (
              <button key={"del-" + b.id} type="button" className="xnts-pdf-delete" style={{ top: tops[b.id] * zoom + 10, right: 10 }}
                aria-label={`PDF-Seite ${pdfPageLabel(b)} löschen`} title={`PDF-Seite ${pdfPageLabel(b)} löschen (Rückgängig mit Strg+Z)`}
                onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); deletePdfPage(b.id); }}>✕ Seite {pdfPageLabel(b)} löschen</button>
            ) : null)}
          </div>
        </div>
        <MouseScrollbar getEl={getScroller} contentKey={`${zoom}:${total}`} />
        </div>
        {desk && cmtPanel && !focus && (() => { const list = stickiesRef.current.filter((n) => n.cmt && tops[n.blockId] !== undefined).sort((a, b) => tops[a.blockId] + a.y - (tops[b.blockId] + b.y)), done = list.filter((n) => n.cmt!.done).length;
          if (!list.length) return null;
          return <aside className="xnts-cmts" aria-label="Kommentare">
            <div className="xnts-cmts__head"><strong>Kommentare</strong><small>lokal gespeichert</small>
              <button type="button" onClick={() => setCmtPanel(false)} aria-label="Kommentarleiste ausblenden" title="Ausblenden">✕</button></div>
            {done > 0 && <label className="xnts-cmts__done"><input type="checkbox" checked={cmtShowDone} onChange={(e) => setCmtShowDone(e.target.checked)} /> Erledigte zeigen ({done})</label>}
            {list.filter((n) => !n.cmt!.done || cmtShowDone || activeCmt === n.id).map((n) => cmtCard(n, "side"))}
          </aside>; })()}
      </div>
      {pageDlg && (() => { const i = blocks.findIndex((x) => x.id === pageDlg.id), b = blocks[i]; if (!b) return null;
        const name = b.kind === "pdf" ? `PDF-Seite ${pdfPageLabel(b)}` : "Notizblatt", lastMovable = blocks.length - 2;
        const n = strokes.current.filter((s) => s.blockId === b.id).length + textFields.current.filter((t) => t.blockId === b.id).length + stickiesRef.current.filter((x) => x.blockId === b.id).length;
        const close = () => setPageDlg(null);
        return <div className="xnts-modal" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div className="xnts-modal__card" role="dialog" aria-modal="true" aria-label={`Seitenoptionen: ${name}`}>
            <div className="xnts-modal__head"><div><small>Seitenoptionen</small><strong>{name}</strong></div><button type="button" onClick={close} aria-label="Schließen">✕</button></div>
            <div className="xnts-modal__body">
              <div className="xnts-modal__preview"><span className={b.kind === "pdf" ? "is-pdf" : ""}><i /><i /><i /><i /></span><small>Position {i + 1} von {blocks.length}{n ? ` · ${n} Element${n === 1 ? "" : "e"}` : ""}</small></div>
              <div className="xnts-modal__actions">
                <div className="xnts-modal__group"><b>⇅ Verschieben</b>
                  <div><button type="button" disabled={i <= 0} onClick={() => { moveBlock(i, i - 1); }}>↑ Nach vorne</button><button type="button" disabled={i >= lastMovable} onClick={() => { moveBlock(i, i + 1); }}>↓ Nach hinten</button></div>
                </div>
                <button type="button" className="xnts-modal__action" onClick={() => { duplicateBlock(b.id); close(); }}><b>⧉ Duplizieren</b><small>Kopie direkt dahinter einfügen</small></button>
                {b.kind === "pdf" && canEdit && <button type="button" className="xnts-modal__action" disabled={b.height < MIN_PART * 2 + 2} onClick={() => { close(); startSplit(b); }}><b>✂ Seite hier teilen</b><small>z. B. zwischen zwei Folien – dazwischen Platz zum Schreiben</small></button>}
                {b.kind === "pdf" && canEdit && (canMerge(blocks, i) || canMerge(blocks, i - 1)) && <button type="button" className="xnts-modal__action" onClick={() => { mergeSplit(canMerge(blocks, i) ? i : i - 1); close(); }}><b>⇲ Teilung aufheben</b><small>beide Hälften wieder zu einer Seite (Platz dazwischen muss leer sein)</small></button>}
                {!pageDlg.confirm ? <button type="button" className="xnts-modal__action is-danger" onClick={() => setPageDlg({ ...pageDlg, confirm: true })}><b>🗑 Entfernen</b><small>mit „Rückgängig“ wiederherstellbar</small></button>
                  : <div className="xnts-modal__confirm" role="alertdialog"><b>{name} wirklich entfernen?</b>
                    <div><button type="button" onClick={() => setPageDlg({ ...pageDlg, confirm: false })}>Abbrechen</button><button type="button" className="is-danger" autoFocus onClick={() => { removeBlock(b.id); close(); }}>Entfernen</button></div></div>}
              </div>
            </div>
          </div>
        </div>; })()}
      {settingsOpen && <div className="notiz-settings-backdrop absolute inset-0 z-40 flex justify-end" onPointerDown={(e) => { if (e.target === e.currentTarget) setSettingsOpen(false); }}>
        <aside id="notizraum-settings" role="dialog" aria-modal="true" aria-labelledby="notizraum-settings-title" className="notiz-settings-panel h-full w-[min(380px,92vw)] overflow-y-auto border-l border-slate-200 bg-white p-5 shadow-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div><span className="text-[10px] font-semibold uppercase tracking-[.14em] text-blue-600">Kontrollzentrum</span><h2 id="notizraum-settings-title" className="mt-1 text-xl font-semibold">Einstellungen</h2></div>
            <button className={btn(false)} aria-label="Einstellungen schließen" onClick={() => setSettingsOpen(false)}>✕</button>
          </div>
          <div className="space-y-5 py-4">
            <section className="notiz-settings-section xnts-settings-look">
              <h3>Darstellung</h3>
              <LookPicker dark={darkMode} onDark={(d) => onThemeChange(d ? "dark" : "light")} />
            </section>
            <section className="notiz-settings-section">
              <h3>App-Design</h3><label htmlFor="app-theme">Erscheinungsbild</label>
              <select id="app-theme" value={theme} onChange={(e) => onThemeChange(e.target.value as ThemePreference)} className="notiz-settings-select">
                <option value="system">Wie auf diesem Gerät</option><option value="light">Hell</option><option value="dark">Dunkel</option>
              </select>
              <p>PDFs und Bilder behalten ihre Originalfarben. Tinte wird immer in ihrer echten Farbe gezeichnet: im Modus „Notiz“ bekommt kaum sichtbare Schrift (z. B. Weiß auf Weiß) einen feinen Umriss, im Modus „Zeichnen“ bleibt sie unverändert.</p>
              {onLibrary && <label className="notiz-check-row"><input type="checkbox" checked={!homeMode} onChange={(e) => window.dispatchEvent(new CustomEvent("xnts-classic-library", { detail: e.target.checked }))} /><span><strong>Klassische Bibliothek</strong><small>Statt des Startbildschirms mit Ordner-Kacheln die bisherige Bibliothek am Rand verwenden.</small></span></label>}
              <label className="notiz-check-row"><input type="checkbox" checked={paperWhite} onChange={(e) => setPaperWhite(e.target.checked)} /><span><strong>Papier immer weiß</strong><small>Auch im dunklen Modus bleibt das Schreibpapier weiß – nur Leisten und Hintergrund werden dunkel.</small></span></label>
              <label htmlFor="pen-design">Aussehen der Stifte</label>
              <select id="pen-design" value={penDesign} onChange={(e) => setPenDesign(e.target.value as PenDesign)} className="notiz-settings-select">
                <option value="farbe">Farbe – ganzer Stift in seiner Farbe</option><option value="keramik">Keramik – hell mit Farbring</option><option value="linie">Linie – feine Umrisse</option>
              </select>
            </section>
            <section className="notiz-settings-section">
              <h3>Zwischenraum</h3><label htmlFor="settings-template">Papierlayout</label>
              <select id="settings-template" disabled={readOnly} value={tpl} onChange={(e) => setTplState(e.target.value as Tpl)} className="notiz-settings-select">
                <option value="blank">Blanko</option><option value="lined">Liniert</option><option value="gridL">Kariert</option><option value="grid">Karo 5 mm</option><option value="dots">Punktraster</option><option value="mm">Millimeter</option>
              </select><p>Gilt für eingefügte Schreibflächen zwischen PDF-Seiten. Das Raster bleibt an der Seite verankert.</p>
              <label className="notiz-check-row"><input type="checkbox" checked={pageMarkers} onChange={(e) => setPageMarkers(e.target.checked)} /><span><strong>A4-Seitengrenzen anzeigen</strong><small>Zeigt wie das Ende eines Blatts, wo eine neue A4-Druckseite beginnt. Genau dort trennt auch der Druck; PDF-Seiten werden einzeln gedruckt.</small></span></label>
            </section>
            <section className="notiz-settings-section">
              <h3>Linien &amp; Formen</h3><label htmlFor="settings-line-style">Linienstil</label>
              <select id="settings-line-style" value={lineStyle} onChange={(e) => setLineStyle(e.target.value as LineStyle)} className="notiz-settings-select">
                {[...PEN_STROKE_STYLES, ...LINE_STYLES.filter((l) => l.id !== "wavy" && !PEN_STROKE_STYLES.some((p) => p.id === l.id))].map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
              </select>
              <label className="notiz-check-row"><input type="checkbox" checked={smartShapesEnabled} onChange={(e) => setSmartShapesEnabled(e.target.checked)} /><span><strong>Smart Shapes</strong><small>Linien, Rechtecke, Dreiecke und Kreise beim Halten (0,5 s) glätten – Start, Ende und Winkel bleiben erhalten. Nur exakt fluchtende Linien (≤ 2,5°) werden automatisch verlängert; ein Hinweis zeigt das an.</small></span></label>
              <label className="notiz-check-row"><input type="checkbox" checked={autoStraighten} disabled={!smartShapesEnabled} onChange={(e) => setAutoStraighten(e.target.checked)} /><span><strong>Linien automatisch begradigen</strong><small>Gerade gezogene Linien und Leitungen mit Knicken werden beim Absetzen sofort begradigt – ohne Lasso und ohne Halten. Winkel, Start und Ende bleiben erhalten. Buchstaben wie l, t, 1 oder I (kurze Striche und Striche mitten in Handschrift) bleiben unverändert. „Rückgängig“ stellt den Freihandstrich wieder her.</small></span></label>
              <label className="notiz-check-row"><input type="checkbox" checked={circuitAssistEnabled} onChange={(e) => setCircuitAssistEnabled(e.target.checked)} /><span><strong>Schaltbild-Hilfe</strong><small>Mit dem Lasso eine Skizze auswählen und „Schaltbild erkennen &amp; glätten“ wählen. Gerade Leitungen, Knoten und einfache Grundformen werden lokal ausgerichtet; Beschriftungen aus PDF-Bildern werden nicht gelesen.</small></span></label>
              <label className="notiz-check-row"><input type="checkbox" checked={angleSnap} onChange={(e) => setAngleSnap(e.target.checked)} /><span><strong>15°-Raster</strong><small>Nur wenn eingeschaltet (oder mit gedrückter Umschalttaste) rasten Linien, Endpunkte und Drehungen in 15°-Schritten ein.</small></span></label>
              <p>Winkel ändern: Lasso wählen, Linie antippen und einen der violetten Endpunkte ziehen. Für eine Skizze mehrere Striche mit dem Lasso umfahren. Gedruckte PDF-Schaltbilder und handschriftliche Bauteilwerte brauchen noch Bild- und Texterkennung.</p>
              <label htmlFor="pressure-sensitivity">Stiftdruckempfindlichkeit · {pressureSensitivity.toFixed(2).replace(".", ",")}</label>
              <input id="pressure-sensitivity" type="range" min="0.25" max="2" step="0.05" value={pressureSensitivity} onChange={(e) => setPressureSensitivity(Number(e.target.value))} aria-label="Stiftdruckempfindlichkeit" />
              <p>Wirkt auf unterstützte druckempfindliche Stifte. Maus und Finger verwenden eine gleichmäßige Stärke.</p>
            </section>
            <section className="notiz-settings-section">
              <h3>Stift &amp; Handschrift</h3>
              <label htmlFor="ink-smoothing">Strichglättung · {inkSmoothing === 0 ? "aus" : `${Math.round(inkSmoothing * 100)} %`}</label>
              <input id="ink-smoothing" type="range" min="0" max="1" step="0.05" value={inkSmoothing} onChange={(e) => setInkSmoothing(Number(e.target.value))} aria-label="Strichglättung" />
              <p>Beruhigt zittrige Striche schon beim Schreiben und glättet sie beim Absetzen nach. Start, Ende und Ecken bleiben erhalten. Gilt für neue Striche.</p>
              <label htmlFor="pen-barrel">Seitentaste des Stifts</label>
              <select id="pen-barrel" value={barrelAction} onChange={(e) => setBarrelAction(e.target.value as "lasso" | "eraser" | "none")} className="notiz-settings-select">
                <option value="lasso">Lasso-Auswahl</option><option value="eraser">Radierer</option><option value="none">Keine Funktion</option>
              </select>
              <p>Die Rückseite des Stifts (Radierer-Ende, z. B. Surface Pen oder Slim Pen 2) radiert immer – unabhängig vom gewählten Werkzeug. Kugelschreiber schreibt gleichmäßig, Füller reagiert auf Druck und Strichrichtung, Bleistift ist körnig und wird mit Druck dunkler. Voraussetzung: Das Gerät meldet Stiftrückseite, Seitentaste und Druck an die App (Windows Ink).</p>
              <label className="notiz-check-row"><input type="checkbox" checked={scribbleEraseEnabled} onChange={(e) => setScribbleEraseEnabled(e.target.checked)} /><span><strong>Kritzelradierer</strong><small>Standardmäßig an: Kritzele mit einem Stift über einen Strich oder ein Textfeld, um es zu löschen. Der Textmarker löscht nie. Hier abschalten, wenn du die Geste nicht möchtest.</small></span></label>
            <PenPreview kind={activePen.kind} size={size} color={color} smoothing={inkSmoothing} sensitivity={pressureSensitivity} />
              <details className="xnts-diag-details"><summary>Stift testen (Diagnose)</summary><PenDiagnostic /></details>
            </section>
            <section className="notiz-settings-section">
              <h3>Handballen &amp; Finger</h3>
              <p>Finger zeichnen nicht. Während der Stift aufliegt, werden Touchkontakte ignoriert; neue Kontakte bis kurz nach dem Abheben (0,35 s) ebenfalls – so scrollt der Handballen zwischen zwei Buchstaben nicht. Große Touchflächen werden als Handballen verworfen.</p>
              <label className="notiz-check-row"><input type="checkbox" checked={oneFingerScroll} onChange={(e) => setOneFingerScroll(e.target.checked)} /><span><strong>Mit einem Finger scrollen</strong><small>Aus: Mit zwei Fingern verschieben und zoomen.</small></span></label>
              <p>Zwei Finger: gleichzeitig verschieben und zoomen. Kleine Abstandsänderungen verschieben nur, damit die Ansicht beim Scrollen nicht ungewollt zoomt.</p>
            </section>
            <section className="notiz-settings-section">
              <h3>Hilfe</h3><button className={btn(false)} onClick={() => { setSettingsOpen(false); openTutorial("overview"); }}>Visuelle Anleitungen ansehen</button>
              <p>Öffne jederzeit kurze Anleitungen zu Bibliothek, Stift, Linien, Gesten sowie Datensicherung.</p>
            </section>
            <section className="notiz-settings-section">
              <h3>Werkzeugleiste</h3>
              {/* „Werkzeugleiste minimieren“ ersetzt durch Darstellung › Leiste (Kompakt/Standard) und den Ruhezustand */}
            </section>
            <section className="notiz-settings-section">
              <h3>Speicherung &amp; Export</h3><p><span className="xnts-status xnts-status--local">lokal gespeichert</span> Notizen und PDFs werden lokal auf diesem Gerät gespeichert (IndexedDB).</p>
              <div className="flex flex-wrap gap-2"><button className={btn(false)} onClick={onBackup}>Backup speichern</button><button className={btn(false)} onClick={onRestore}>Backup laden</button><button className={btn(false)} onClick={exportPdf}>Als PDF exportieren</button><button className={btn(false)} onClick={exportImages}>Als Bild exportieren</button></div>
              <p>Notizen, PDFs und Einstellungen bleiben lokal. Cloud-Backup ist nicht eingerichtet. Für ein anderes Gerät kannst du ein vollständiges Backup exportieren und dort wieder laden.</p>
            </section>
          </div>
        </aside>
      </div>}
      {functionDialog && <div className="notiz-function-backdrop" role="presentation" onPointerDown={(e) => { if (e.target === e.currentTarget) setFunctionDialog(false); }}>
        <form className="notiz-function-dialog" role="dialog" aria-modal="true" aria-labelledby="function-dialog-title" onSubmit={(e) => { e.preventDefault(); addFunctionField(); }} onPointerDown={(e) => e.stopPropagation()}>
          <h2 id="function-dialog-title">Funktion darstellen</h2>
          <span className="notiz-function-dialog__label">Funktionen – pro Kurve ableiten, integrieren oder beides</span>
          <div className="notiz-function-rows">
            {functionRows.map((r, k) => <Fragment key={k}>{inkRows[k] && <div className="xnts-ink-read" role="group" aria-label={`Gelesene Zeichen von ${FUNCTION_NAMES[k]}`}><small>Gelesen – falsches Zeichen antippen und ändern:</small>
              {inkRows[k].symbols.map((q, j) => <select key={j} value={q.label} aria-label={`Zeichen ${j + 1}: ${q.label}`} className={inkRows[k].fixed.has(j) ? "is-fixed" : q.guesses.length > 1 && q.guesses[1].score - q.guesses[0].score < 0.006 ? "is-unsure" : ""} onChange={(e) => fixSymbol(k, j, e.target.value)}>
                {[...new Set([q.label, ...q.guesses.map((g) => g.label), ..."0123456789x+-=().abcdefghiklmnopstuvwyAB/√π", "frac"])].map((l) => <option key={l} value={l}>{l === "frac" ? "Bruchstrich" : l}</option>)}</select>)}</div>}
            <div className="notiz-function-row">
              <label htmlFor={`function-expression-${k}`}>{FUNCTION_NAMES[k]}(x) =</label>
              <input id={`function-expression-${k}`} autoFocus={k === 0} value={r.expr} onChange={(e) => setFunctionRows((rs) => rs.map((x, j) => (j === k ? { ...x, expr: e.target.value } : x)))} placeholder="z. B. 2(x - 3)^2 - 4" />
              <button type="button" aria-pressed={r.d} onClick={() => setFunctionRows((rs) => rs.map((x, j) => (j === k ? { ...x, d: !x.d } : x)))} title="Ableitung zeigen">{FUNCTION_NAMES[k]}′ ableiten</button>
              <button type="button" aria-pressed={r.i} onClick={() => setFunctionRows((rs) => rs.map((x, j) => (j === k ? { ...x, i: !x.i } : x)))} title="Stammfunktion zeigen">∫ integrieren</button>
              {functionRows.length > 1 && <button type="button" className="notiz-function-row__remove" aria-label={`Kurve ${FUNCTION_NAMES[k]} entfernen`} onClick={() => { setFunctionRows((rs) => rs.filter((_, j) => j !== k)); setInkRows((rs) => rs.filter((_, j) => j !== k)); }}>✕</button>}
            </div></Fragment>)}
            {functionRows.length < FUNCTION_NAMES.length && <button type="button" className="notiz-function-rows__add" onClick={() => setFunctionRows((rs) => [...rs, { expr: "", d: false, i: false }])}>＋ Kurve hinzufügen</button>}
          </div>
          <p>{inkRows.length ? "Deine Handschrift wurde auf diesem Gerät gelesen. Korrigierte Zeichen merkt sich XNTS für das nächste Mal." : "Gib den Ausdruck rechts von f(x) = ein oder umfahre eine geschriebene Formel mit dem Lasso."} Erlaubt sind z. B. x², √x, |x|, sin x, 1/x. Buchstaben wie a, b, A werden zu Reglern.</p>
          <div className="notiz-function-dialog__actions"><button type="button" onClick={() => setFunctionDialog(false)}>Abbrechen</button><button type="submit">Graph einfügen</button></div>
        </form>
      </div>}
      {splitAt && (
        <div className="absolute left-1/2 -translate-x-1/2 bottom-6 z-30 flex flex-wrap justify-center items-center gap-2 p-2 rounded-2xl bg-white/95 border border-slate-200 shadow-xl select-none max-w-[calc(100%-24px)]"
          style={{ marginBottom: "env(safe-area-inset-bottom, 0px)", touchAction: "manipulation" }} role="toolbar" aria-label="Seite teilen">
          <span className="px-2 text-sm text-slate-600">Linie ziehen oder auf die Stelle tippen – die untere Hälfte rückt mit ihren Notizen nach unten</span>
          {abtn("✂ Hier teilen", confirmSplit, false)}
          {abtn("Abbrechen", () => setSplitAt(null), false)}
        </div>
      )}
      {showBar && (
        <div className="xnts-actionbar absolute left-1/2 -translate-x-1/2 bottom-6 z-30 flex flex-wrap justify-center items-center gap-2 p-2 rounded-2xl bg-white/95 border border-slate-200 shadow-xl select-none max-w-[calc(100%-24px)]"
          style={{ marginBottom: "env(safe-area-inset-bottom, 0px)", touchAction: "manipulation" }}>
          {cropEdit ? <>
            <span className="px-2 text-sm text-slate-600">Zuschneiden: Ecken ziehen · Ausschnitt verschieben</span>
            {([["Frei", null], ["Quadrat", 1], ["4:3", 4 / 3], ["16:9", 16 / 9]] as const).map(([l, a]) => <span key={l} className={cropEdit.aspect === a ? "xnts-abtn-on" : undefined}>{abtn(l, () => setCropAspect(a), false)}</span>)}
            {abtn("Zurücksetzen", () => setCropEdit((ce) => (ce ? { ...ce, c: FULL_CROP, aspect: null } : ce)), false)}
            {abtn("Abbrechen", () => setCropEdit(null), false)}
            {abtn("✓ Fertig", finishCrop, false)}
          </> : <>
          {tool === "lasso" && lassoOverPdf() && abtn("PDF-Ausschnitt kopieren", () => void copyPdfCut(), false)}
          {parts.length > 0 && <span className="xnts-part" role="group" aria-label="Umfahrener Teil im Bild"><b>Teil im Bild</b>
            {abtn("Löschen", () => void editImagePart("delete"), false)}{abtn("Herauslösen", () => void editImagePart("lift"), false)}{abtn("Kopieren", () => void editImagePart("copy"), false)}</span>}
          {tool === "lasso" && sel.current.size > 0 && abtn("▭ In Rechteck", lassoToRect, false)}
          {inkSelected && abtn("📈 Als Graph", openFunctionForSelection, false)}
          {inkSelected && abtn("◬ Als Geometrie", geoFromSelection, false)}
          {inkSelected && abtn("▦ Als Tabelle", tableFromSelection, false)}
          {(sel.current.size > 0 || !!selImg) && abtn("💬 Kommentar", commentAtSelection, false)}
          {(sel.current.size > 0 || !!selImg || !parts.length) && abtn("Kopieren", copySel, sel.current.size === 0 && !selImg)}
          {abtn("Einfügen", pasteClip, !clipFilled)}
          {(sel.current.size > 0 || !!selImg || !parts.length) && abtn("Löschen", deleteSel, sel.current.size === 0 && !selImg)}
          {(sel.current.size > 0 || !!selImg || !parts.length) && abtn("Als Bild teilen", () => void exportSelectionImage(), sel.current.size === 0 && !selImg)}
          {(sel.current.size > 0 || !!selImg) && <>
            <span className="w-px self-stretch bg-slate-200 mx-1" aria-hidden="true" />
            {colorSlots.map((c) => (
              <button key={"sel-" + c} type="button" aria-label={`Auswahl ${c} färben`} title="Auswahl in dieser Farbe" style={{ touchAction: "manipulation", backgroundColor: c }}
                onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); if (selImg) tintSelImage(c); if (sel.current.size) recolorSel(c); }}
                className="w-12 h-12 rounded-full border-2 border-white shadow ring-1 ring-slate-300 active:scale-95" />
            ))}
            {selImg && imagesRef.current.find((im) => im.id === selImg)?.tint && abtn("Originalfarbe", () => tintSelImage(undefined), false)}
            {!selImg && imagesRef.current.some((im) => sel.current.has(im.id) && im.tint) && abtn("Originalfarbe", () => { const b0 = snap(); imagesRef.current = imagesRef.current.map((im) => (sel.current.has(im.id) ? { ...im, tint: undefined } : im)); pushHist(b0); bump(); schedule(); }, false)}
            {selImg && !sel.current.size && (() => { const im = imagesRef.current.find((x) => x.id === selImg); return im && <>
              {abtn("Teil bearbeiten", () => { setSelImg(null); lastLasso.current = null; flash("Jetzt einen Buchstaben, ein Zeichen oder einen Pfeil im Bild umfahren"); }, false)}
              {!im.anchor && abtn("✂ Zuschneiden", startCrop, false)}
              {!im.anchor && abtn("Seitenbreite", () => scaleSelImage("fit"), false)}
              {!im.anchor && abtn(im.free ? "Seitenverhältnis: frei" : "Seitenverhältnis: fest", toggleImgFree, false)}
            </>; })()}
            {(sel.current.size > 0 || !!selImg) && abtn(selAnchorState().any ? "⚓ Anker lösen" : "⚓ Anker setzen", toggleAnchor, false)}
            {sel.current.size > 0 && <>
              {abtn("Dünner", () => resizeSel(0.8), false)}
              {abtn("Dicker", () => resizeSel(1.25), false)}
              {abtn(selFillable().length && selFillable().every((x) => x.fill) ? "Leeren" : "Füllen", toggleFillSel, selFillable().length === 0)}
            </>}
          </>}
          </>}
        </div>
      )}
      {pageDialog && <PageSelectDialog {...pageDialog} />}
      {shareReady && <div className="xnts-psd-backdrop" role="presentation" onPointerDown={(e) => { if (e.target === e.currentTarget) setShareReady(null); }}>
        <div className="xnts-psd xnts-psd--small" role="dialog" aria-modal="true" aria-labelledby="xnts-share-title" onPointerDown={(e) => e.stopPropagation()}>
          <header className="xnts-psd__head">
            <div><h2 id="xnts-share-title">{shareReady.files.length === 1 ? "Bild ist fertig" : `${shareReady.files.length} Bilder sind fertig`}</h2>
              <p>Teilen öffnet das Menü des Geräts: WhatsApp, Fotos sichern, AirDrop, Mail …</p></div>
            <button type="button" className="xnts-psd__close" onClick={() => setShareReady(null)} aria-label="Schließen">✕</button>
          </header>
          <footer className="xnts-psd__foot">
            <span className="xnts-psd__spacer" />
            <button type="button" className="xnts-psd__btn" onClick={() => setShareReady(null)}>Schließen</button>
            <button type="button" className="xnts-psd__btn xnts-psd__btn--primary" autoFocus onClick={() => {
              const r = shareReady; setShareReady(null);
              void shareImages(r.files, async () => new Blob([buildZip(await Promise.all(r.files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.blob.arrayBuffer()) })))) as BlobPart], { type: "application/zip" }), r.zipName).catch(() => "cancelled").then((res) => { if (res !== "cancelled") setSaved(res === "shared" ? "Geteilt" : "Gespeichert"); });
            }}>{shareReady.files.length === 1 ? "Bild teilen" : `${shareReady.files.length} Bilder teilen`}</button>
          </footer>
        </div>
      </div>}
      {pwAsk && (() => { const answer = (pw: string | null) => { const r = pwAsk.resolve; setPwAsk(null); r(pw); }; return (
        <div className="xnts-modal" onPointerDown={(e) => { if (e.target === e.currentTarget) answer(null); }}>
          <form className="xnts-modal__card" role="dialog" aria-modal="true" aria-label="PDF-Passwort"
            onSubmit={(e) => { e.preventDefault(); const v = (e.currentTarget.elements.namedItem("pdfpw") as HTMLInputElement).value; if (v) answer(v); }}
            onKeyDown={(e) => { if (e.key === "Escape") answer(null); }}>
            <div className="xnts-modal__head"><div><small>Passwortgeschützte PDF</small><strong>{pwAsk.name}</strong></div><button type="button" onClick={() => answer(null)} aria-label="Abbrechen">✕</button></div>
            <div className="xnts-modal__body xnts-pw">
              <p className={pwAsk.wrong ? "is-wrong" : ""}>{pwAsk.wrong ? "Das Passwort stimmt nicht – bitte noch einmal eingeben." : "Einmal eingeben: XNTS merkt sich das Passwort auf diesem Gerät und öffnet die PDF danach ohne Nachfrage. Exporte und Drucke aus XNTS haben kein Passwort."}</p>
              <input name="pdfpw" type="password" autoFocus autoComplete="off" aria-label="Passwort der PDF" placeholder="Passwort" />
              <div className="xnts-pw__actions"><button type="button" onClick={() => answer(null)}>Abbrechen</button><button type="submit" className="is-primary">Öffnen</button></div>
            </div>
          </form>
        </div>); })()}
      {scanOpen && <ScanDialog page={activeBlock ?? blocks[0]?.id} onClose={() => setScanOpen(false)} onInsert={insertScans}
        pages={(() => { let n = 0; return blocks.map((b, i) => ({ id: b.id, label: b.kind === "pdf" ? `PDF-Seite ${pdfPageLabel(b)}` : i === blocks.length - 1 ? "Freier Bereich (Ende)" : `Notizblatt ${++n}` })); })()} />}
      {pendingImages && <ImagePlaceDialog count={pendingImages.length} onCancel={() => setPendingImages(null)} onChoose={(asPage) => { const f = pendingImages; setPendingImages(null); void insertImages(f, asPage); }} />}
    </div>
  );
}
