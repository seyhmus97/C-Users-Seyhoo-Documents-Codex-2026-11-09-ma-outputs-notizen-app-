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
