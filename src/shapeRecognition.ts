// Formerkennung für frei gezeichnete Striche (Halten = glätten). Ohne DOM/React – darum direkt mit node:test prüfbar.

export type Shape = "rect" | "square" | "ellipse" | "circle" | "triangle" | "diamond" | "pentagon" | "star" | "axes" | "line" | "arrow";
type P = { x: number; y: number };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const simplifyPoints = <T extends P>(pts: T[], tolerance: number): T[] => {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length), stack: [number, number][] = [[0, pts.length - 1]];
  keep[0] = keep[pts.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const p = pts[a], q = pts[b], dx = q.x - p.x, dy = q.y - p.y, den = dx * dx + dy * dy;
    let far = tolerance, index = -1;
    for (let i = a + 1; i < b; i++) {
      const t = den ? clamp(((pts[i].x - p.x) * dx + (pts[i].y - p.y) * dy) / den, 0, 1) : 0;
      const dist = Math.hypot(pts[i].x - (p.x + t * dx), pts[i].y - (p.y + t * dy));
      if (dist > far) { far = dist; index = i; }
    }
    if (index >= 0) { keep[index] = 1; stack.push([a, index], [index, b]); }
  }
  return pts.filter((_, i) => keep[i] === 1);
};

/**
 * Zählt die scharfen Ecken eines geschlossenen Strichs. Je Punkt wird die Richtungsänderung über ein Fenster von 7 % des
 * Umfangs davor und danach gemessen: an einer gezeichneten Ecke knickt die Richtung um 60–120°, auf einem Kreis nur um ≈ 25°.
 * Benachbarte Treffer (näher als ein Fenster) zählen als eine Ecke. Der Strich wird als Ring behandelt (Start = Ende).
 */
export const closedCornerCount = (pts: P[]): number => {
  const n = pts.length;
  if (n < 8) return 0;
  const L = new Float64Array(n + 1);
  for (let i = 1; i < n; i++) L[i] = L[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const P = L[n - 1] + Math.hypot(pts[0].x - pts[n - 1].x, pts[0].y - pts[n - 1].y);
  if (P <= 0) return 0;
  const w = P * 0.07, along = (i: number, j: number) => ((L[j] - L[i]) % P + P) % P; // Weg von i nach j vorwärts im Ring
  const turn = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let j = (i - 1 + n) % n, k = (i + 1) % n, guard = 0;
    while (along(j, i) < w && guard++ < n) j = (j - 1 + n) % n;
    guard = 0;
    while (along(i, k) < w && guard++ < n) k = (k + 1) % n;
    const ax = pts[i].x - pts[j].x, ay = pts[i].y - pts[j].y, bx = pts[k].x - pts[i].x, by = pts[k].y - pts[i].y;
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    turn[i] = la && lb ? Math.acos(clamp((ax * bx + ay * by) / (la * lb), -1, 1)) : 0;
  }
  const limit = (50 * Math.PI) / 180;
  // Lokale Maxima über der Grenze sammeln, dann zu nahe beieinander liegende zusammenfassen (auch über Start/Ende hinweg)
  const peaks: number[] = [];
  for (let i = 0; i < n; i++) {
    if (turn[i] < limit) continue;
    const last = peaks[peaks.length - 1];
    if (last !== undefined && along(last, i) < w) { if (turn[i] > turn[last]) peaks[peaks.length - 1] = i; continue; }
    peaks.push(i);
  }
  if (peaks.length > 1 && along(peaks[peaks.length - 1], peaks[0]) < w) peaks.pop();
  return peaks.length;
};

export const recognizeShape = (pts: P[]): Shape | null => {
  if (pts.length < 3) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, pathLength = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    if (i) pathLength += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
  }
  const w = x1 - x0, h = y1 - y0, diag = Math.hypot(w, h);
  if (diag < 16) return null;
  const closed = Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < Math.max(12, diag * 0.16);
  if (closed) {
    // Zuerst echte Ecken zählen: Vierecke und Fünfecke sind fast so „rund“ wie ein Kreis (Radius schwankt nur 7–11 %)
    // und wurden früher vom Kreistest geschluckt. Ein Kreis hat keine einzige scharfe Ecke.
    const sharp = closedCornerCount(pts);
    if (sharp === 3) return "triangle";
    if (sharp === 4) return "rect";
    if (sharp === 5) return "pentagon";
    if (sharp > 5) return null;
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length, cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const radii = pts.map((p) => Math.hypot(p.x - cx, p.y - cy)), mean = radii.reduce((a, b) => a + b, 0) / radii.length;
    const variation = Math.sqrt(radii.reduce((s, r) => s + (r - mean) ** 2, 0) / radii.length) / Math.max(1, mean);
    if (variation < 0.2 && w / Math.max(1, h) > 0.68 && w / Math.max(1, h) < 1.48) return "ellipse";
    const open = pts.slice(0, -1), corners = simplifyPoints([...open, open[0]], Math.max(3, diag * 0.055));
    const count = corners.length > 1 && Math.hypot(corners[0].x - corners[corners.length - 1].x, corners[0].y - corners[corners.length - 1].y) < diag * 0.1 ? corners.length - 1 : corners.length;
    if (count === 3) return "triangle";
    if (count === 4 || count === 5) return "rect";
    return null;
  }
  const direct = Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
  return pathLength > 0 && direct / pathLength > 0.91 ? "line" : null;
};

/**
 * Schneidet kurze Haken am Anfang und Ende eines OFFENEN Strichs ab (Aufsetzen und Abheben des Apple Pencil).
 * Sie machen eine gerade gemeinte Linie sonst „zu krumm“ für die Erkennung (Weg zu lang gegenüber Luftlinie) und kippen ihren Winkel.
 * Geschlossene Formen bleiben unverändert. Ein Haken = erstes/letztes Teilstück der Douglas-Peucker-Vereinfachung, kürzer als 15 % der Luftlinie.
 */
export const stripEndHooks = <T extends { x: number; y: number }>(pts: T[]): T[] => {
  const n = pts.length;
  if (n < 6) return pts;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const diag = Math.hypot(x1 - x0, y1 - y0), chord = Math.hypot(pts[n - 1].x - pts[0].x, pts[n - 1].y - pts[0].y);
  if (diag < 28 || chord < Math.max(12, diag * 0.16)) return pts; // zu klein oder geschlossen
  const tol = Math.max(3, diag * 0.03), keep = new Uint8Array(n), stack: [number, number][] = [[0, n - 1]];
  keep[0] = keep[n - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop()!, p = pts[a], q = pts[b], dx = q.x - p.x, dy = q.y - p.y, den = dx * dx + dy * dy;
    let far = tol, index = -1;
    for (let i = a + 1; i < b; i++) {
      const t = den ? clamp(((pts[i].x - p.x) * dx + (pts[i].y - p.y) * dy) / den, 0, 1) : 0;
      const dist = Math.hypot(pts[i].x - (p.x + t * dx), pts[i].y - (p.y + t * dy));
      if (dist > far) { far = dist; index = i; }
    }
    if (index >= 0) { keep[index] = 1; stack.push([a, index], [index, b]); }
  }
  const idx: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) idx.push(i);
  const seg = (i: number) => Math.hypot(pts[idx[i + 1]].x - pts[idx[i]].x, pts[idx[i + 1]].y - pts[idx[i]].y);
  const hook = Math.max(10, chord * 0.15);
  if (idx.length >= 3 && seg(0) < hook) idx.shift();
  if (idx.length >= 3 && seg(idx.length - 2) < hook) idx.pop();
  return idx[0] === 0 && idx[idx.length - 1] === n - 1 ? pts : pts.slice(idx[0], idx[idx.length - 1] + 1);
};

/* ───────── Formelzeichen per Halten: Wurzel √ und Summe Σ ───────── */
/** base (nur √): die eigenen Eckpunkte des Nutzers, begradigt: [Hakenanfang?, Beginn Abstrich, Spitze, obere Ecke, Ende Überstrich] */
export type FormulaMatch = { kind: "sqrt"; hook: boolean; anchor: P; pen: P; base: P[] } | { kind: "sigma"; hook: false; anchor: P; pen: P };

/** Richtung eines Teilstücks in Grad (Bildschirm: y nach unten → positive Winkel zeigen nach unten). */
const dirDeg = (a: P, b: P) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
const inRange = (v: number, lo: number, hi: number) => v >= lo && v <= hi;

/**
 * Wurzelzeichen √ direkt an seinem Aufbau erkennen: Spitze unten → Aufstrich → obere Ecke → Überstrich, davor ein kurzer Abstrich
 * (mit oder ohne Haken). Alle Maße beziehen sich auf die HÖHE des Zeichens. Früher hing die Toleranz an der Gesamtlänge – bei einem
 * langen Überstrich war der kleine Abstrich dann „Zittern“, fiel weg, und aus der Wurzel wurde eine Leitung mit Knick (Γ).
 * `strict` (automatisch beim Absetzen, ohne Halten): nur eindeutige Wurzeln mit deutlichem Überstrich.
 */
export const recognizeRoot = (pts: P[], strict = false): Extract<FormulaMatch, { kind: "sqrt" }> | null => {
  const n = pts.length;
  if (n < 5) return null;
  const end = pts[n - 1], d = (a: P, b: P) => Math.hypot(b.x - a.x, b.y - a.y);
  let grain = 0; // Zittern unter dieser Länge zählt nicht zum Weg (hohe Abtastrate des Stifts)
  const way = (i: number, j: number) => { let l = 0, q = pts[i]; for (let k = i + 1; k <= j; k++) if (k === j || d(q, pts[k]) >= grain) { l += d(q, pts[k]); q = pts[k]; } return l; };
  const away = (p: P, a: P, b: P) => { const l = d(a, b); return l ? Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l : d(p, a); };
  let ib = 0; for (let i = 1; i < n; i++) if (pts[i].y > pts[ib].y) ib = i; // Spitze = tiefster Punkt
  if (ib < 1 || ib > n - 3) return null;
  const B = pts[ib];
  let ic = -1, far = 0; for (let i = ib + 1; i < n - 1; i++) { const a = away(pts[i], B, end); if (a > far) { far = a; ic = i; } } // obere Ecke
  if (ic < 0) return null;
  const C = pts[ic], rise = B.y - C.y;
  grain = rise * 0.07;
  if (rise < 8 || C.y > end.y + rise * 0.45) return null;
  // Aufstrich: steil nach oben (auch leicht nach links geneigt) und gerade
  if (!inRange(dirDeg(B, C), -112, -28) || way(ib, ic) > d(B, C) * 1.18) return null;
  // Überstrich: waagerecht, gerade, nach rechts
  const over = d(C, end);
  if (!inRange(dirDeg(C, end), -22, 22) || over < rise * (strict ? 0.8 : 0.25) || way(ic, n - 1) > over * 1.15) return null;
  for (let i = ic; i < n; i++) if (away(pts[i], C, end) > Math.max(rise * 0.22, over * 0.05)) return null;
  // Abstrich davor: deutlich kürzer als der Aufstrich (sonst wäre es ein r, n oder v)
  let it = 0; for (let i = 1; i <= ib; i++) if (pts[i].y < pts[it].y) it = i;
  const T = pts[it], down = B.y - T.y;
  if (down < Math.max(2.5, rise * 0.08) || down > rise * (strict ? 0.72 : 0.82)) return null;
  if (!inRange(dirDeg(T, B), 35, 125) || way(it, ib) > d(T, B) * 1.35 || T.x > B.x + rise * 0.15) return null;
  const S = pts[0], hook = it > 0 && d(S, T) > rise * 0.06;
  if (hook && (S.x > T.x + rise * 0.05 || d(S, T) > rise * 0.8 || way(0, it) > d(S, T) * 1.5)) return null;
  const topY = over > rise * 3 ? C.y * 0.5 + end.y * 0.5 : C.y * 0.7 + end.y * 0.3; // waagerecht, auf mittlerer Höhe des gezeichneten Überstrichs
  const c = { x: Math.max(C.x, B.x + rise * 0.04), y: topY }, t = { x: Math.min(T.x, B.x - rise * 0.07), y: T.y };
  const base = [...(hook ? [{ x: Math.min(S.x, t.x - rise * 0.04), y: S.y }] : []), t, { x: B.x, y: B.y }, c, { x: end.x, y: topY }];
  return { kind: "sqrt", hook, anchor: { x: B.x, y: B.y }, pen: { x: end.x, y: topY }, base };
};

/** √ beim Weiterziehen: die Spitze bleibt stehen, die Stifthöhe bestimmt die Höhe (Haken und Aufstrich wachsen mit), Stift-x die Länge. */
export const rootPts = (base: P[], pen: P, minSize = 8): P[] => {
  const n = base.length, B = base[n - 3], C = base[n - 2], rise = Math.max(1, B.y - C.y), k = Math.max(minSize, B.y - pen.y) / rise;
  const out = base.slice(0, n - 1).map((p) => ({ x: B.x + (p.x - B.x) * k, y: B.y + (p.y - B.y) * k })), c = out[n - 2];
  return [...out, { x: Math.max(pen.x, c.x + rise * k * 0.25), y: c.y }];
};

/**
 * Erkennt ein gezeichnetes Wurzel- oder Summenzeichen. Der Strich wird mit Douglas-Peucker auf seine Eckpunkte reduziert,
 * fast gleich gerichtete Nachbarstücke werden zusammengefasst, dann werden Anzahl, Richtung und Längen der Teilstücke geprüft.
 * Im Zweifel null – lieber nichts ersetzen als falsch ersetzen.
 * - √: (kleiner Haken nach rechts oben) → steil nach unten → lang nach rechts oben → waagerecht nach rechts.
 * - Σ: waagerecht nach links → schräg nach rechts unten zur Mitte → schräg nach links unten → waagerecht nach rechts.
 * anchor = Ankerpunkt (√: Startpunkt links unten, Σ: obere linke Ecke), pen = Strichende (dort hält der Stift).
 */
export const recognizeFormula = (pts: P[]): FormulaMatch | null => {
  if (pts.length < 5) return null;
  const root = recognizeRoot(pts);
  if (root) return root;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const w = x1 - x0, h = y1 - y0, diag = Math.hypot(w, h);
  if (diag < 14) return null;
  let v = simplifyPoints(pts, Math.max(1.5, diag * 0.055));
  // fast gleich gerichtete Nachbarstücke (< 22°) zusammenfassen
  for (let changed = true; changed && v.length > 2; ) {
    changed = false;
    for (let i = 1; i < v.length - 1; i++) {
      let d = Math.abs(dirDeg(v[i - 1], v[i]) - dirDeg(v[i], v[i + 1])); if (d > 180) d = 360 - d;
      if (d < 22) { v = [...v.slice(0, i), ...v.slice(i + 1)]; changed = true; break; }
    }
  }
  const len = (a: P, b: P) => Math.hypot(b.x - a.x, b.y - a.y);
  // winziges Endstück (Abheben/Halten) ignorieren
  if (v.length > 3 && len(v[v.length - 2], v[v.length - 1]) < diag * 0.05) v = v.slice(0, -1);
  const segs = v.slice(1).map((b, i) => ({ a: v[i], b, deg: dirDeg(v[i], b), len: len(v[i], b) }));

  // Σ
  if (segs.length === 4) {
    const [top, d1, d2, bot] = segs;
    if (Math.abs(top.deg) < 155 || !inRange(d1.deg, 15, 80) || !inRange(d2.deg, 100, 165) || !inRange(bot.deg, -25, 25)) return null;
    const h1 = d1.b.y - d1.a.y, h2 = d2.b.y - d2.a.y;
    if (h1 < h * 0.2 || h2 < h * 0.2 || h1 / h2 > 2.5 || h2 / h1 > 2.5) return null;
    if (top.len / bot.len > 2.8 || bot.len / top.len > 2.8) return null;
    if (d1.b.x - top.b.x < w * 0.2 || Math.abs(d2.b.x - top.b.x) > w * 0.35) return null; // Mitte rechts, unten wieder links
    return { kind: "sigma", hook: false, anchor: top.b, pen: bot.b };
  }
  return null;
};

/**
 * Perfekte Form zu einem erkannten Zeichen. anchor bleibt fest, pen bestimmt die Größe (live beim Weiterziehen):
 * √: Höhe aus dem senkrechten Abstand Anker → Stift, Länge des Überstrichs aus der Stift-x-Position; der Haken skaliert mit.
 * Σ: obere linke Ecke = Anker, Stift = untere rechte Ecke (Breite und Höhe frei).
 */
export const formulaPts = (kind: "sqrt" | "sigma", hook: boolean, anchor: P, pen: P, minSize = 8): P[] => {
  const A = anchor;
  if (kind === "sigma") {
    const R = Math.max(pen.x, A.x + minSize), B = Math.max(pen.y, A.y + minSize), W = R - A.x, H = B - A.y;
    return [{ x: R, y: A.y }, { x: A.x, y: A.y }, { x: A.x + 0.55 * W, y: A.y + 0.5 * H }, { x: A.x, y: B }, { x: R, y: B }];
  }
  // Maße in Einheiten der Höhe H, bezogen auf den Anker (mit Haken: Hakenanfang, ohne: Beginn des Abstrichs)
  const shape = hook
    ? { pts: [[0, 0], [0.12, -0.07], [0.32, 0.45], [0.62, -0.55]], top: -0.55 }
    : { pts: [[0, 0], [0.2, 0.52], [0.5, -0.48]], top: -0.48 };
  const H = Math.max(minSize, (A.y - pen.y) / -shape.top);
  const out = shape.pts.map(([u, w]) => ({ x: A.x + u * H, y: A.y + w * H }));
  const t = out[out.length - 1];
  out.push({ x: Math.max(pen.x, t.x + 0.15 * H), y: t.y });
  return out;
};

/* ───────── Automatisches Begradigen: Buchstaben (l, t, 1, I) erkennen ───────── */
export type Box = { x0: number; y0: number; x1: number; y1: number };
/**
 * Ist ein fast gerader Freihandstrich eher ein Buchstabe als eine gemeinte Linie? Dann wird er beim Absetzen NICHT begradigt.
 * - Tabelle/Rahmen: berührt ein Ende eine schon gerade Linie (≤ 10 Bildschirm-px), ist es nie ein Buchstabe → begradigen;
 * - zu kurz: senkrecht unter 100, sonst unter 60 Bildschirm-px (l, t, 1, I, Querstrich vom t, Bindestrich);
 * - mitten in Handschrift: ein kleinerer Freihandstrich kreuzt ihn (Stamm des t) oder steht direkt daneben (Nachbarbuchstaben).
 * `neighbours` = Rahmen der übrigen Freihandstriche, `lines` = vorhandene gerade Linien (je Anfang/Ende), `unit` = 1 / Zoom.
 */
export const looksLikeLetter = (pts: P[], neighbours: Box[], unit = 1, lines: { a: P; b: P }[] = []): boolean => {
  const a = pts[0], b = pts[pts.length - 1], len = Math.hypot(b.x - a.x, b.y - a.y);
  const touchesLine = (p: P) => lines.some((l) => {
    const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, den = dx * dx + dy * dy, t = den ? clamp(((p.x - l.a.x) * dx + (p.y - l.a.y) * dy) / den, 0, 1) : 0;
    return Math.hypot(p.x - (l.a.x + t * dx), p.y - (l.a.y + t * dy)) <= 10 * unit;
  });
  if (touchesLine(a) || touchesLine(b)) return false;
  const vertical = Math.abs(b.y - a.y) > Math.abs(b.x - a.x) * 1.4;
  if (len < (vertical ? 100 : 60) * unit) return true;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  // senkrecht: Nachbarbuchstaben links/rechts derselben Zeile; waagerecht: nur was ihn wirklich kreuzt oder berührt
  const padX = vertical ? Math.max(12 * unit, len * 0.35) : 2 * unit, padY = vertical ? 2 * unit : 2 * unit;
  return neighbours.some((n) => {
    if (Math.hypot(n.x1 - n.x0, n.y1 - n.y0) > len * 1.2) return false; // größere Striche (Leitungen, Zeichnungen) sind keine Buchstaben
    return n.x1 >= x0 - padX && n.x0 <= x1 + padX && n.y1 >= y0 - padY && n.y0 <= y1 + padY;
  });
};
