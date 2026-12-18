/**
 * Tabelle aus Handschrift (1.0.38): waagerechte und senkrechte Linien in der Lasso-Auswahl → Zeilen- und Spaltengrenzen.
 * Auch ein in einem Zug gezeichnetes Rechteck oder ein Gitter aus Ecken-Strichen zählt: jeder Strich wird erst in gerade Stücke zerlegt.
 */
export type P = { x: number; y: number };
export type TableData = { cols: number[]; rows: number[]; cells: string[][] }; // Breiten, Höhen (Seiteneinheiten), Zelltexte [Zeile][Spalte]
export type TableGuess = { x: number; y: number; table: TableData; used: string[] }; // used: Striche, die nur aus Gitterlinien bestehen

/** Douglas-Peucker: Eckpunkte eines Strichs */
export function corners(pts: P[], tol: number): P[] {
  if (pts.length < 3) return pts.slice();
  const a = pts[0], b = pts[pts.length - 1];
  let best = -1, at = 0;
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const d = L < 1e-6 ? Math.hypot(p.x - a.x, p.y - a.y) : Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / L;
    if (d > best) { best = d; at = i; }
  }
  if (best <= tol) return [a, b];
  return [...corners(pts.slice(0, at + 1), tol).slice(0, -1), ...corners(pts.slice(at), tol)];
}

type Seg = { o: "h" | "v"; c: number; a: number; b: number }; // c: y (waagerecht) bzw. x (senkrecht); a..b Ausdehnung
/** Gerade Stücke eines Strichs; null, wenn er auch Schräges/Krummes enthält (dann ist er Schrift, keine Gitterlinie) */
export function axisSegments(pts: P[], minLen = 24): Seg[] | null {
  const cs = corners(pts, 6), out: Seg[] = [];
  let bad = 0, total = 0;
  for (let i = 1; i < cs.length; i++) {
    const p = cs[i - 1], q = cs[i], dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
    total += len;
    if (len < minLen) { bad += len; continue; }
    if (Math.abs(dy) <= 0.18 * Math.abs(dx)) out.push({ o: "h", c: (p.y + q.y) / 2, a: Math.min(p.x, q.x), b: Math.max(p.x, q.x) });
    else if (Math.abs(dx) <= 0.18 * Math.abs(dy)) out.push({ o: "v", c: (p.x + q.x) / 2, a: Math.min(p.y, q.y), b: Math.max(p.y, q.y) });
    else bad += len;
  }
  return out.length && bad <= Math.max(12, total * 0.15) ? out : null;
}

/** Werte zusammenfassen, die näher als tol beieinander liegen (Mittelwert je Gruppe) */
export function cluster(vals: number[], tol: number): number[] {
  const s = [...vals].sort((a, b) => a - b), out: number[][] = [];
  for (const v of s) { const g = out[out.length - 1]; if (g && v - g[g.length - 1] <= tol) g.push(v); else out.push([v]); }
  return out.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
}

export function guessTable(strokes: { id: string; pts: P[] }[], tol = 14): TableGuess | null {
  const hs: Seg[] = [], vs: Seg[] = [], used: string[] = [];
  for (const s of strokes) {
    const segs = axisSegments(s.pts);
    if (!segs) continue;
    used.push(s.id);
    for (const g of segs) (g.o === "h" ? hs : vs).push(g);
  }
  if (!hs.length || !vs.length || hs.length + vs.length < 3) return null;
  let ys = cluster(hs.map((g) => g.c), tol), xs = cluster(vs.map((g) => g.c), tol);
  // fehlende Außenränder aus der Ausdehnung der Linien ergänzen
  const x0 = Math.min(...hs.map((g) => g.a)), x1 = Math.max(...hs.map((g) => g.b)), y0 = Math.min(...vs.map((g) => g.a)), y1 = Math.max(...vs.map((g) => g.b));
  if (xs[0] - x0 > tol) xs = [x0, ...xs];
  if (x1 - xs[xs.length - 1] > tol) xs = [...xs, x1];
  if (ys[0] - y0 > tol) ys = [y0, ...ys];
  if (y1 - ys[ys.length - 1] > tol) ys = [...ys, y1];
  if (xs.length < 2 || ys.length < 2 || (xs.length - 1) * (ys.length - 1) < 2) return null;
  const cols = xs.slice(1).map((x, i) => x - xs[i]), rows = ys.slice(1).map((y, i) => y - ys[i]);
  if (cols.some((w) => w < 16) || rows.some((h) => h < 14)) return null;
  return { x: xs[0], y: ys[0], table: { cols, rows, cells: rows.map(() => cols.map(() => "")) }, used };
}

/** Zeile/Spalte nach Index einfügen (Größe wie die Nachbarin) bzw. entfernen */
export function insertRow(t: TableData, at: number): TableData {
  const h = t.rows[Math.min(at, t.rows.length - 1)] ?? 32;
  return { ...t, rows: [...t.rows.slice(0, at), h, ...t.rows.slice(at)], cells: [...t.cells.slice(0, at), t.cols.map(() => ""), ...t.cells.slice(at)] };
}
export function insertCol(t: TableData, at: number): TableData {
  const w = t.cols[Math.min(at, t.cols.length - 1)] ?? 80;
  return { ...t, cols: [...t.cols.slice(0, at), w, ...t.cols.slice(at)], cells: t.cells.map((r) => [...r.slice(0, at), "", ...r.slice(at)]) };
}
export function removeRow(t: TableData, i: number): TableData | null {
  if (t.rows.length <= 1) return null;
  return { ...t, rows: t.rows.filter((_, k) => k !== i), cells: t.cells.filter((_, k) => k !== i) };
}
export function removeCol(t: TableData, i: number): TableData | null {
  if (t.cols.length <= 1) return null;
  return { ...t, cols: t.cols.filter((_, k) => k !== i), cells: t.cells.map((r) => r.filter((_, k) => k !== i)) };
}
