/**
 * Seitenformat einer Notiz (freigegebene Vorlage „Neue Notiz“, Dez. 2026).
 * Die Notizfläche bleibt immer 794 Einheiten breit (bewährt für Schrift, Zoom, PDF-Seiten). Das Format bestimmt nur
 *  – das Seitenverhältnis (wo eine Druckseite endet, wie hoch eine neue Seite ist) und
 *  – die echte Größe in mm beim PDF-Export/Druck.
 * A5, A4 und A3 haben dasselbe Seitenverhältnis → gleiche Seitenhöhe, nur der Export wird kleiner/größer.
 */
export type PaperSize = "A7" | "A6" | "A5" | "B5" | "A4" | "A3" | "Letter" | "Legal" | "Karte5x8" | "Endlos" | "Flaeche"; // A7/A6/5×8″: Karteikarten · Flaeche: Unendliche Fläche (1.0.39, nur neue Notizen; wächst nach rechts und unten)
export type Orientation = "hoch" | "quer";
export type PaperKind = "blank" | "lined" | "grid" | "gridL" | "dots" | "mm";
export type PageFormat = { size: PaperSize; orient: Orientation };
export type NoteTemplate = { id: string; name: string; size: PaperSize; orient: Orientation; paper: PaperKind };

export const PAGE_UNITS_W = 794;
export const DEFAULT_FORMAT: PageFormat = { size: "A4", orient: "hoch" };
export const SIZES: { id: PaperSize; label: string; mm: [number, number] }[] = [
  { id: "A7", label: "Karte A7", mm: [74, 105] }, { id: "A6", label: "Karte A6", mm: [105, 148] }, { id: "Karte5x8", label: "Karte 5×8″", mm: [127, 203.2] },
  { id: "A5", label: "DIN A5", mm: [148, 210] }, { id: "B5", label: "B5", mm: [176, 250] }, { id: "A4", label: "DIN A4", mm: [210, 297] }, { id: "A3", label: "DIN A3", mm: [297, 420] },
  { id: "Letter", label: "US Letter", mm: [215.9, 279.4] }, { id: "Legal", label: "US Legal", mm: [215.9, 355.6] }, { id: "Endlos", label: "Endlos", mm: [210, 297] },
  { id: "Flaeche", label: "Unendliche Fläche", mm: [210, 297] },
];
export const PAPERS: { id: PaperKind; label: string }[] = [
  { id: "gridL", label: "Kariert" }, { id: "grid", label: "Karo 5 mm" }, { id: "lined", label: "Liniert" }, { id: "dots", label: "Punkte" }, { id: "mm", label: "Millimeter" }, { id: "blank", label: "Blanko" },
];

/** Breite × Höhe in mm, passend zur Ausrichtung */
export function formatMm(f: PageFormat): [number, number] {
  const [a, b] = SIZES.find((s) => s.id === f.size)?.mm ?? [210, 297];
  return f.orient === "quer" ? [b, a] : [a, b];
}
/** Höhe einer Druckseite in Notiz-Einheiten (bei 794 Breite). A4 hoch = 1123 wie bisher. */
export function pageHeightUnits(f: PageFormat | undefined): number {
  if (!f) return 1123;
  const [w, h] = formatMm(f);
  return f.size === "A4" && f.orient === "hoch" ? 1123 : Math.round((PAGE_UNITS_W * h) / w);
}
/** Faktor für den PDF-Export: 794 Einheiten = Seitenbreite in mm (A4 hoch = 1, A3 hoch ≈ 1,414, A4 quer ≈ 1,414) */
export function exportScale(f: PageFormat | undefined): number {
  return f ? formatMm(f)[0] / 210 : 1;
}
export const isFormat = (v: unknown): v is PageFormat => !!v && typeof v === "object"
  && SIZES.some((s) => s.id === (v as PageFormat).size) && ((v as PageFormat).orient === "hoch" || (v as PageFormat).orient === "quer");

/* ───── Eigene Vorlagen (lokal gespeichert) ───── */
const TPL_KEY = "xnts-note-templates";
export const BUILTIN_TEMPLATES: NoteTemplate[] = [
  { id: "tm", name: "TM-Übung", size: "A4", orient: "quer", paper: "gridL" },
  { id: "vl", name: "Vorlesung", size: "A4", orient: "hoch", paper: "lined" },
  { id: "bt", name: "Bauteilskizze", size: "A3", orient: "quer", paper: "mm" },
];
export function readTemplates(): NoteTemplate[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(TPL_KEY) ?? "null");
    if (Array.isArray(v)) return (v as NoteTemplate[]).filter((t) => t && typeof t.id === "string" && typeof t.name === "string" && isFormat(t) && PAPERS.some((p) => p.id === t.paper));
  } catch { /* beschädigt → Standardvorlagen */ }
  return BUILTIN_TEMPLATES;
}
export function writeTemplates(list: NoteTemplate[]) {
  try { localStorage.setItem(TPL_KEY, JSON.stringify(list.slice(0, 24))); } catch { /* nur für diese Sitzung */ }
}

/* ───── Übergabe an die neue Notiz: Format + Papier werden beim ersten Öffnen übernommen und dann in der Notiz gespeichert ───── */
const pendingKey = (id: string) => "xnts-new-note:" + id;
export function setPendingFormat(noteId: string, f: PageFormat, paper: PaperKind) {
  try { localStorage.setItem(pendingKey(noteId), JSON.stringify({ ...f, paper })); } catch { /* dann A4 hoch */ }
}
export function takePendingFormat(noteId: string): (PageFormat & { paper: PaperKind }) | null {
  try {
    const raw = localStorage.getItem(pendingKey(noteId));
    if (!raw) return null;
    localStorage.removeItem(pendingKey(noteId));
    const v = JSON.parse(raw) as PageFormat & { paper?: PaperKind };
    return isFormat(v) ? { size: v.size, orient: v.orient, paper: v.paper && PAPERS.some((p) => p.id === v.paper) ? v.paper : "blank" } : null;
  } catch { return null; }
}
