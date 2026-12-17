// Dokumentenscanner: Kanten finden, entzerren, Licht ausgleichen – alles auf dem Gerät, ohne KI (es wird nichts erfunden).
// Reine Pixelrechnung ohne DOM – direkt testbar.
export type Pt = { x: number; y: number };
export type ScanMode = "farbe" | "dokument" | "grau";
export type ScanSize = { id: string; label: string; mm: [number, number] }; // mm: kurze × lange Seite (Querformat wird gedreht)
export const SCAN_SIZES: ScanSize[] = [
  { id: "id1", label: "Ausweis / Karte", mm: [53.98, 85.6] }, { id: "visit", label: "Visitenkarte", mm: [55, 85] },
  { id: "pass", label: "Reisepass", mm: [88, 125] }, { id: "a6", label: "A6", mm: [105, 148] }, { id: "a5", label: "A5", mm: [148, 210] },
  { id: "a4", label: "A4", mm: [210, 297] }, { id: "letter", label: "US Letter", mm: [215.9, 279.4] },
];
export const DPI = 300;
export const mmToPx = (mm: number) => Math.round((mm / 25.4) * DPI);

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const area = (q: Pt[]) => Math.abs(q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;

/** Ecken in der Reihenfolge oben links, oben rechts, unten rechts, unten links */
export const orderCorners = (q: Pt[]): Pt[] => {
  const c = { x: q.reduce((s, p) => s + p.x, 0) / 4, y: q.reduce((s, p) => s + p.y, 0) / 4 };
  const s = [...q].sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x)); // im Uhrzeigersinn ab links
  let k = 0; for (let i = 1; i < 4; i++) if (s[i].x + s[i].y < s[k].x + s[k].y) k = i;
  return [0, 1, 2, 3].map((i) => s[(k + i) % 4]);
};

const hull = (p: Pt[]): Pt[] => {
  const s = [...p].sort((a, b) => a.x - b.x || a.y - b.y), cr = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x), h = (l: Pt[]) => { const o: Pt[] = []; for (const q of l) { while (o.length > 1 && cr(o[o.length - 2], o[o.length - 1], q) <= 0) o.pop(); o.push(q); } o.pop(); return o; };
  return [...h(s), ...h([...s].reverse())];
};

/**
 * Dokument im Bild finden: Hintergrundfarbe am Bildrand schätzen, alles deutlich Andere ist Dokument, das größte
 * zusammenhängende Stück zählt (Finger, Tischkanten am Rand fallen weg). Das größte Viereck in dessen Hülle = die Ecken.
 * rgba: Bild verkleinert (lange Seite ≈ 360 px). Ergebnis in denselben Koordinaten, oder null.
 */
export const detectDocument = (rgba: Uint8ClampedArray, w: number, h: number): Pt[] | null => {
  const n = w * h, lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = 0.3 * rgba[i * 4] + 0.59 * rgba[i * 4 + 1] + 0.11 * rgba[i * 4 + 2];
  // Hintergrund: Median am Rand (je Kanal)
  const border: number[][] = [[], [], []];
  const take = (x: number, y: number) => { const i = (y * w + x) * 4; border[0].push(rgba[i]); border[1].push(rgba[i + 1]); border[2].push(rgba[i + 2]); };
  for (let x = 0; x < w; x += 2) { take(x, 1); take(x, h - 2); }
  for (let y = 0; y < h; y += 2) { take(1, y); take(w - 2, y); }
  const bg = border.map((a) => a.sort((p, q) => p - q)[a.length >> 1]);
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = Math.hypot(rgba[i * 4] - bg[0], rgba[i * 4 + 1] - bg[1], rgba[i * 4 + 2] - bg[2]);
  // Schwelle nach Otsu über den Abstand zum Hintergrund
  const hist = new Float64Array(256); for (let i = 0; i < n; i++) hist[Math.min(255, d[i] | 0)]++;
  let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
  let wb = 0, sb = 0, best = 0, thr = 40;
  for (let t = 0; t < 256; t++) { wb += hist[t]; if (!wb) continue; const wf = n - wb; if (!wf) break; sb += t * hist[t]; const mb = sb / wb, mf = (sum - sb) / wf, v = wb * wf * (mb - mf) ** 2; if (v > best) { best = v; thr = t; } }
  // Der Rand selbst ist Hintergrund: was dort an Schwankung vorkommt (Schatten, Maserung), gilt nie als Dokument. Otsu allein
  // trennt bei hellem Papier zu hoch – farbige Kartenteile (blauer Kopf eines Ausweises) fielen sonst weg.
  const bd: number[] = []; for (let k = 0; k < border[0].length; k++) bd.push(Math.hypot(border[0][k] - bg[0], border[1][k] - bg[1], border[2][k] - bg[2]));
  bd.sort((p, q) => p - q);
  thr = Math.max(18, Math.min(thr, Math.max(28, bd[Math.floor(bd.length * 0.95)] * 1.4 + 10)));
  const fg = new Uint8Array(n); for (let i = 0; i < n; i++) fg[i] = d[i] > thr ? 1 : 0;
  // Lücken (Text, Linien im Dokument) schließen: 3 × 3 erweitern, dann größtes Stück
  const grown = new Uint8Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (fg[i] || fg[i - 1] || fg[i + 1] || fg[i - w] || fg[i + w]) grown[i] = 1; }
  const lab = new Int32Array(n), stack = new Int32Array(n); let bestId = 0, bestN = 0, id = 0;
  for (let s = 0; s < n; s++) {
    if (!grown[s] || lab[s]) continue;
    id++; let top = 0, cnt = 0; stack[top++] = s; lab[s] = id;
    while (top) { const i = stack[--top]; cnt++; const x = i % w; for (const j of [i - 1, i + 1, i - w, i + w]) { if (j < 0 || j >= n || (j === i - 1 && x === 0) || (j === i + 1 && x === w - 1)) continue; if (grown[j] && !lab[j]) { lab[j] = id; stack[top++] = j; } } }
    if (cnt > bestN) { bestN = cnt; bestId = id; }
  }
  if (bestN < n * 0.04 || bestN > n * 0.97) return null;
  // Löcher im Dokument (dunkle Bilder, Fotos auf dem Ausweis) zählen mit: Randpunkte je Zeile genügen für die Hülle
  const pts: Pt[] = [];
  for (let y = 0; y < h; y++) { let a = -1, b = -1; for (let x = 0; x < w; x++) if (lab[y * w + x] === bestId) { if (a < 0) a = x; b = x; } if (a >= 0) pts.push({ x: a, y }, { x: b + 1, y: y + 1 }); }
  let H = hull(pts);
  if (H.length < 4) return null;
  if (H.length > 48) { const step = H.length / 48; H = Array.from({ length: 48 }, (_, i) => H[Math.floor(i * step)]); }
  let bq: Pt[] = [], ba = 0;
  for (let a = 0; a < H.length; a++) for (let b = a + 1; b < H.length; b++) for (let c = b + 1; c < H.length; c++) for (let e = c + 1; e < H.length; e++) { const q = [H[a], H[b], H[c], H[e]], A = area(q); if (A > ba) { ba = A; bq = q; } }
  if (ba < n * 0.04) return null;
  return orderCorners(bq);
};

/** Ecken knapp innerhalb des Bildes, falls nichts gefunden wird */
export const defaultCorners = (w: number, h: number): Pt[] => { const m = 0.04; return [{ x: w * m, y: h * m }, { x: w * (1 - m), y: h * m }, { x: w * (1 - m), y: h * (1 - m) }, { x: w * m, y: h * (1 - m) }]; };

/** Seitenverhältnis des Vierecks (Mittel der gegenüberliegenden Seiten) */
export const quadAspect = (q: Pt[]) => (dist(q[0], q[1]) + dist(q[3], q[2])) / Math.max(1e-6, dist(q[0], q[3]) + dist(q[1], q[2]));
/** Passendes Format zum Seitenverhältnis (lange/kurze Seite). Karten ≈ 1,59, A-Reihe ≈ 1,41 */
export const guessSize = (aspect: number): string => { const r = aspect >= 1 ? aspect : 1 / aspect; return r > 1.5 && r < 1.7 ? "id1" : r > 1.33 && r < 1.5 ? "a4" : r >= 1.25 && r <= 1.33 ? "letter" : "frei"; };

/** Homographie (3 × 3, h33 = 1), die das Rechteck 0..W × 0..H auf das Viereck q abbildet */
export const homography = (q: Pt[], W: number, H: number): number[] => {
  const src = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i], { x: u, y: v } = q[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) { // Gauß mit Pivotsuche
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
  }
  return [...A.map((r, i) => r[8] / r[i]), 1];
};

/** Viereck q aus dem Bild auf ein gerades Rechteck W × H ziehen (bilinear). */
export const warp = (src: Uint8ClampedArray, sw: number, sh: number, q: Pt[], W: number, H: number): Uint8ClampedArray => {
  const m = homography(q, W, H), out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const yy = y + 0.5;
    for (let x = 0; x < W; x++) {
      const xx = x + 0.5, z = m[6] * xx + m[7] * yy + 1, u = (m[0] * xx + m[1] * yy + m[2]) / z - 0.5, v = (m[3] * xx + m[4] * yy + m[5]) / z - 0.5;
      const x0 = Math.max(0, Math.min(sw - 2, Math.floor(u))), y0 = Math.max(0, Math.min(sh - 2, Math.floor(v))), fx = Math.max(0, Math.min(1, u - x0)), fy = Math.max(0, Math.min(1, v - y0));
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4, o = (y * W + x) * 4;
      for (let k = 0; k < 3; k++) out[o + k] = (src[i00 + k] * (1 - fx) + src[i10 + k] * fx) * (1 - fy) + (src[i01 + k] * (1 - fx) + src[i11 + k] * fx) * fy;
      out[o + 3] = 255;
    }
  }
  return out;
};

/** Um 90° im Uhrzeigersinn drehen */
export const rotate90 = (p: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray => {
  const o = new Uint8ClampedArray(p.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y * w + x) * 4, d = (x * h + (h - 1 - y)) * 4; o[d] = p[s]; o[d + 1] = p[s + 1]; o[d + 2] = p[s + 2]; o[d + 3] = p[s + 3]; }
  return o;
};

/**
 * Licht ausgleichen: Die Helligkeit des Papiers wird auf einem groben Raster geschätzt (hellste Stellen, geglättet) und
 * herausgerechnet – Schatten und ungleichmäßige Beleuchtung verschwinden, Schrift, Stempel und Unterschriften bleiben.
 * farbe: Farben bleiben, nur Licht und Farbstich werden ausgeglichen · dokument: zusätzlich kräftiger Kontrast · grau: Graustufen.
 */
export const enhance = (p: Uint8ClampedArray, w: number, h: number, mode: ScanMode): Uint8ClampedArray => {
  // Dokument/Grau: feines Raster, räumt Schatten gründlich weg. Farbe: grobes Raster (4 × 4) – sonst hielte es große farbige
  // Flächen (Foto, blauer Kopf eines Ausweises) für Papier und bleichte sie aus. Farben und Bilder bleiben so erhalten.
  const G = mode === "farbe" ? Math.max(16, Math.ceil(Math.max(w, h) / 4)) : 16, gw = Math.max(2, Math.ceil(w / G)), gh = Math.max(2, Math.ceil(h / G)), cell = new Float32Array(gw * gh * 3);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const vals: number[][] = [[], [], []]; // hellstes Zehntel je Zelle = Papier
    for (let y = gy * G; y < Math.min(h, gy * G + G); y += 2) for (let x = gx * G; x < Math.min(w, gx * G + G); x += 2) { const i = (y * w + x) * 4; vals[0].push(p[i]); vals[1].push(p[i + 1]); vals[2].push(p[i + 2]); }
    for (let k = 0; k < 3; k++) { const v = vals[k].sort((a, b) => a - b); cell[(gy * gw + gx) * 3 + k] = v[Math.floor(v.length * 0.9)] ?? 255; }
  }
  const sm = new Float32Array(cell.length); // weich zeichnen: 3 × 3 Mittel, dunkle Ausreißer (Bilder) zählen weniger
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) for (let k = 0; k < 3; k++) {
    let s = 0, c = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = gx + dx, y = gy + dy; if (x < 0 || y < 0 || x >= gw || y >= gh) continue; const v = cell[(y * gw + x) * 3 + k], wgt = v / 255; s += v * wgt; c += wgt; }
    sm[(gy * gw + gx) * 3 + k] = Math.max(60, s / Math.max(1e-6, c));
  }
  const out = new Uint8ClampedArray(p.length);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(gh - 1.001, Math.max(0, y / G - 0.5)), y0 = Math.floor(fy), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(gw - 1.001, Math.max(0, x / G - 0.5)), x0 = Math.floor(fx), tx = fx - x0, i = (y * w + x) * 4;
      const ill = [0, 1, 2].map((k) => { const a = sm[(y0 * gw + x0) * 3 + k], b = sm[(y0 * gw + x0 + 1) * 3 + k], c = sm[((y0 + 1) * gw + x0) * 3 + k], d = sm[((y0 + 1) * gw + x0 + 1) * 3 + k]; return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty; });
      if (mode === "farbe") { const top = 0.97 * 255; for (let k = 0; k < 3; k++) ill[k] = Math.min(top, ill[k] * 0.85 + top * 0.15); }
      let r = (p[i] / ill[0]) * 255, g = (p[i + 1] / ill[1]) * 255, b = (p[i + 2] / ill[2]) * 255;
      if (mode !== "farbe") { const l = 0.3 * r + 0.59 * g + 0.11 * b, k = (v: number) => Math.max(0, Math.min(255, (v - 40) * 1.22)); if (mode === "grau") { r = g = b = k(l); } else { r = k(r); g = k(g); b = k(b); } }
      else { const k = (v: number) => Math.max(0, Math.min(255, (v - 12) * 1.06)); r = k(r); g = k(g); b = k(b); }
      out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255;
    }
  }
  return out;
};

/**
 * Anordnung auf DIN A4 (mm): kleine Teile (bis A5) linksbündig untereinander, so viele wie passen; größere je auf eine eigene
 * Seite. Rand 10 mm, Abstand 6 mm. Ergebnis: Seiten mit Positionen in mm.
 */
export const layoutA4 = (items: { w: number; h: number }[]): { i: number; x: number; y: number; w: number; h: number }[][] => {
  const M = 10, GAP = 6, W = 210, H = 297, pages: { i: number; x: number; y: number; w: number; h: number }[][] = [];
  let cur: (typeof pages)[number] = [], y = M;
  items.forEach((it, i) => {
    let { w, h } = it; const k = Math.min(1, (W - 2 * M) / w, (H - 2 * M) / h); w *= k; h *= k; // zu groß → auf die Seite einpassen
    const big = w * h > 148 * 210 * 1.02;
    if (big) { if (cur.length) pages.push(cur); pages.push([{ i, x: M, y: M, w, h }]); cur = []; y = M; return; }
    if (y + h > H - M && cur.length) { pages.push(cur); cur = []; y = M; }
    cur.push({ i, x: M, y, w, h }); y += h + GAP;
  });
  if (cur.length) pages.push(cur);
  return pages;
};
