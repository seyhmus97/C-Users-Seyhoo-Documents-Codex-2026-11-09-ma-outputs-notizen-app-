// Handgeschriebene Formeln lesen – vollständig auf dem Gerät, ohne Internet.
// Verfahren: 1) Striche zu Zeichen gruppieren, 2) jedes Zeichen mit Mustern vergleichen (Punktwolken-Vergleich, „$P“),
// 3) aus der Lage der Zeichen den Term bauen (Bruch, Wurzel, Hochzahl). Korrigiert der Nutzer ein Zeichen, wird seine eigene
// Schreibweise als zusätzliches Muster gemerkt. Ohne DOM – direkt testbar.
export type P = { x: number; y: number };
export type Guess = { label: string; score: number };
export type InkSymbol = { strokes: P[][]; x0: number; y0: number; x1: number; y1: number; guesses: Guess[]; label: string };
export type Sample = { label: string; pts: number[] }; // eigene Muster des Nutzers: x,y,Strichnummer flach gespeichert
type Cloud = { x: number; y: number; s: number }[];

const N = 36;
const len = (a: P, b: P) => Math.hypot(b.x - a.x, b.y - a.y);
const boxOf = (strokes: P[][]) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const s of strokes) for (const p of s) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; } return { x0, y0, x1, y1 }; };

/** N gleichmäßig verteilte Punkte über alle Striche, Größe und Lage normiert (Seitenverhältnis bleibt). */
export const toCloud = (strokes: P[][]): Cloud => {
  const total = strokes.reduce((a, s) => a + s.slice(1).reduce((l, p, i) => l + len(s[i], p), 0), 0), step = total / (N - strokes.length || 1), raw: Cloud = [];
  strokes.forEach((s, k) => {
    raw.push({ ...s[0], s: k });
    let carry = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], l = len(a, b); let d = step - carry;
      while (l > 0 && d <= l + 1e-9) { raw.push({ x: a.x + ((b.x - a.x) * d) / l, y: a.y + ((b.y - a.y) * d) / l, s: k }); d += step; }
      carry = l - (d - step);
    }
  });
  while (raw.length < N) raw.push({ ...raw[raw.length - 1] });
  const out = raw.slice(0, N), b = boxOf([out]), size = Math.max(b.x1 - b.x0, b.y1 - b.y0, 1e-6);
  const cx = out.reduce((a, p) => a + p.x, 0) / N, cy = out.reduce((a, p) => a + p.y, 0) / N;
  // schmale Zeichen etwas strecken: sonst sähen 3, s, 2 und 1 in der Punktwolke alle wie ein senkrechter Strich aus
  const sx = Math.sqrt(size * Math.max(b.x1 - b.x0, size * 0.3)), sy = Math.sqrt(size * Math.max(b.y1 - b.y0, size * 0.3));
  return out.map((p) => ({ x: (p.x - cx) / sx, y: (p.y - cy) / sy, s: p.s }));
};
const greedy = (a: Cloud, b: Cloud, start: number, best: number) => {
  const used = new Uint8Array(N); let sum = 0, i = start;
  do {
    let m = Infinity, idx = 0;
    for (let j = 0; j < N; j++) if (!used[j]) { const dx = a[i].x - b[j].x, dy = a[i].y - b[j].y, d = dx * dx + dy * dy; if (d < m) { m = d; idx = j; } }
    used[idx] = 1; sum += (1 - ((i - start + N) % N) / N) * Math.sqrt(m);
    if (sum >= best) return sum;
    i = (i + 1) % N;
  } while (i !== start);
  return sum;
};
export const cloudDistance = (a: Cloud, b: Cloud) => { let best = Infinity; for (let i = 0; i < N; i += 6) { best = Math.min(best, greedy(a, b, i, best)); best = Math.min(best, greedy(b, a, i, best)); } return best / N; };

/** Abstand entlang der Schreibrichtung (vorwärts oder rückwärts): trennt ähnliche Wolken mit anderem Verlauf (s/8, 9/1, n/p). */
/** Weglänge im Verhältnis zur Größe: 1 ≈ 1, 7 ≈ 1,5, 2 ≈ 2, 3 ≈ 2,3, 8 ≈ 3 */
const pathRatio = (c: Cloud) => { let l = 0; for (let i = 1; i < c.length; i++) if (c[i].s === c[i - 1].s) l += Math.hypot(c[i].x - c[i - 1].x, c[i].y - c[i - 1].y); const b = boxOf([c]); return l / Math.max(0.2, Math.hypot(b.x1 - b.x0, b.y1 - b.y0)); };
const orderedDistance = (a: Cloud, b: Cloud) => { let f = 0, r = 0; for (let i = 0; i < N; i++) { f += Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y); r += Math.hypot(a[i].x - b[N - 1 - i].x, a[i].y - b[N - 1 - i].y); } return Math.min(f, r) / N; };

/* ───── Muster ─────  Kleine Pfadsprache in einem Feld 10 × 10 (y nach unten): „x,y x,y …“ = Kurve durch die Punkte, „|“ = neuer Strich, „!“ davor = eckig */
const T: Record<string, string[]> = {
  "0": ["5,0 2,2 1,5 2,8 5,10 8,8 9,5 8,2 5,0", "5,0 3,2 2.5,5 3,8 5,10 7,8 7.5,5 7,2 5,0"],
  "1": ["!2,3 5,0 5,10", "!5,0 5,10", "!1,5 5,0 4.6,10", "!2,3 5,0 5,10|!2,10 8,10"],
  "2": ["2,2 4,0 7,0.5 8,3 6,6 2,10 5,9.8 9,10", "2,2.5 5,0 7.5,2 6,5.5 3,8 1.8,10 4,9 6,9.6 8.5,9.4", "!2,2 5,0 8,2 2,10 8.5,10"],
  "3": ["2,1 5,0 7.5,2 6,4.4 4,5 6.5,5.3 8,7.5 6,10 2,9", "!2,0 8,0 4.5,4 7.5,6 7,9 4,10 1.5,9", "2,1.5 5,0 7,2.2 4,4.8 7.5,7 5,10 1.5,8.5"],
  "4": ["!6,0 1,6.5 9,6.5|!6,3.5 6,10", "!3,0 2,5.5 8.5,5.5|!7,1 6.5,10", "!7,10 7,0 1,7 9,7", "!4,0 1,6 8,6|!6.5,3 5.5,10"],
  "5": ["!8,0 3,0 2.6,4 5.5,3.8 8,6 6.5,9.5 2,10", "!3,0 2.6,4 6,4 8,7 5.5,10 2,9|!3,0 8,0", "8,0.2 3.4,0.2 2.8,4.4 6,4 7.8,7 5.4,10 2,9.4"],
  "6": ["7,0 4,2 2,6 2.5,9 5,10 7.5,8.5 7,6 4.5,5.5 2.3,7.5", "6,0 3,4 2.2,8 5,10 7.4,7.6 5,5.6 2.6,7.6"],
  "7": ["!1.5,0 8,0 4,10", "!1.5,0.5 8,0 4,10|!3,5 8,5", "!1.5,1.6 2,0 8,0 5,5 4,10", "!1.5,0.5 8,0 3.5,10|!3,5.5 7.5,4.6"],
  "8": ["7.5,1.5 5,0 2.5,1.8 4,4.3 7,6 7.7,8.4 5,10 2.4,8.4 3.5,6 6.6,4 7.5,1.5", "5,4.6 2.8,2.4 5,0 7.2,2.4 5,4.6 2.4,7.4 5,10 7.6,7.4 5,4.6"],
  "9": ["7.5,2 5,0 2.6,2 3,4.6 5.5,5 7.5,2.5 7.4,6 6,10", "7.2,2 4.8,0 2.6,2.6 5,5 7.2,2.4 6.4,10", "7.4,2.4 5,0 2.6,2.4 5,5 7.4,2.4 7.2,7 5,10 2.6,9.2"],
  x: ["!1,0 9,10|!9,0 1,10", "1,1 3,0.4 5,5 7,9.6 9,9|9,0.6 7,0.6 5,5 3,9.4 1,9.6", "0.6,1 3.4,0.6 4.6,5 3,9.4 0.6,8.6|9.4,0.8 6.6,0.6 5,5 6.6,9.4 9.4,8.8", "0.6,0.6 3,1 4.8,5 3,9 0.6,9.4|9.4,0.6 7,1 5.2,5 7,9 9.4,9.4"],
  "+": ["!0,5 10,5|!5,0 5,10", "!5,0 5,10|!0,5 10,5", "!5,0.5 4.6,10|!0,5.6 10,4.6"],
  "-": ["!0,5 10,5", "!0,5.6 10,4.6", "!0,4.6 10,5.4"],
  "=": ["!0,3 10,3|!0,7 10,7", "!0,3.4 9.6,3|!0.4,6.4 10,6", "!0,2.4 10,2|!0,7.6 10,7"],
  "(": ["6.5,0 4.2,2.5 3.5,5 4.2,7.5 6.5,10", "6,0 4.4,3 4.2,7 6,10"],
  ")": ["3.5,0 5.8,2.5 6.5,5 5.8,7.5 3.5,10", "4,0 5.6,3 5.8,7 4,10"],
  "/": ["!8,0 2,10", "!6.6,0 3.4,10"],
  "√": ["!0,6 1.4,5 3,10 5,0 10,0", "!1,5 3,10 5.4,0 10,0", "!0,8 0.8,7 1.6,10 2.8,4 10,4", "!0.4,7 1.2,10 2.2,5 10,5"],
  a: ["7.5,2 4.5,0.4 2,4 2.6,8.6 5.4,9 7.4,4 7.6,1 7.4,7 9.6,10", "7.4,2 4,0.6 1.6,5 4,9.6 7.2,6 7.6,1.4|7.6,1 7.4,8 9,10"],
  b: ["2.6,0 2.4,10 2.6,6.4 5,4.6 7.4,6.8 6,9.8 2.6,9.6", "!3,0 2.6,9.6|2.8,6 6,4.6 7.4,7.4 5.4,10 2.6,9.4"],
  c: ["8,2 5,0.4 2.4,3 2.2,7 5,9.8 8,8.6", "7.6,1.4 4,0.6 2,5 4,9.6 7.8,8.6"],
  d: ["7,5 4.4,4.6 2.4,7.4 4,10 6.8,8.4 7.4,0 7.2,7 8.4,10", "7.4,0 7,10|7.2,5.4 4,4.6 2.2,7.6 4.4,10 7,8.6"],
  e: ["2.4,5.4 7,4.6 6.6,1.4 4,0.6 2,4.6 3,9 5.6,10 8.4,8", "1,6 6,4 6.4,1 4,0.4 2.2,5 4,9.8 8.6,7.6"],
  f: ["7.6,0.6 5.4,0 4.4,2.6 4,10|!2,4.4 7,4.2", "7.4,1 6,0 4.8,1.6 4.6,5 4.4,8.6 3,10 1.8,9|!2.4,4.4 7,4"],
  g: ["7,1 4,0.4 2.6,2.6 4.4,4.8 7,3 7.2,0.8 7,7 5,10 2.4,8.8"],
  h: ["2.6,0 2.6,10 3,6 5,4.6 6.8,6 7,10"],
  i: ["!5,3.6 5,10|!5,0.4 5.1,0.8", "!5,0.4 5.1,0.8|!5,3.6 5,10"],
  k: ["!2.6,0 2.6,10|!7,4 2.8,7 7.4,10"],
  l: ["2.6,6 6,2.4 5.4,0 4,2 3.8,7.4 5.2,10 7,8.6"],
  m: ["1,3 1.2,10 1.4,5 3,3.2 4.6,5 4.8,10 5,5 6.6,3.2 8.4,5 8.8,10"],
  n: ["2,2 2.2,10 2.6,4.4 5,2 7.4,4.4 7.6,10", "!2,2 2.2,10 2.4,5 5,2.4 7.6,5 7.8,10"],
  o: ["5,1 2,3 2,7 5,9 8,7 8,3 5,1"],
  p: ["!2.8,0 2.6,10|2.8,1.4 5.6,0 7.4,2.6 5.6,5.4 2.8,4.6", "2.8,0.6 2.6,10 2.8,2 5.6,0.4 7.4,3 5.2,5.4 2.8,4.6"],
  s: ["7.4,1.6 5,0.2 2.8,2 4.6,4.6 7.2,6.6 6,9.6 2.4,9"],
  t: ["!5,0 4.8,8.4 6,10 7.6,9|!2.4,3 7.8,2.8", "!5,0 5,10|!2,3.2 8,3"],
  u: ["2,1 2,7 4.4,9.4 7.4,7 7.8,1 7.8,8 9.4,9.6"],
  v: ["!1.6,0 5,10 8.4,0"],
  w: ["!0,1 2.6,10 5,3 7.4,10 10,1"],
  y: ["!2,0 5,5.4|!8,0 3,10", "2,0 2.6,4.6 5.4,5.4 7.6,0.4 7.2,7 5,10 2.4,8.6"],
  A: ["!1,10 5,0 9,10|!2.6,6.4 7.4,6.4", "!5,0 1,10|!5,0 9,10|!2.6,6.4 7.4,6.4"],
  B: ["!2,0 2,10|2,0.2 6.4,0.4 6.6,4 2.4,4.8 7,5.4 7.2,9.4 2,10"],
  "π": ["!1,1.6 9,1.4|!3.4,1.6 3,10|!6.8,1.6 7.2,10", "1,2.4 3,0.8 9,0.8|3.4,1 3.2,6 2,10|6.6,1 6.4,8 8.4,9.6"],
  "|": ["!5,0 5,10"],
};
const parsePath = (src: string): P[][] => src.split("|").filter(Boolean).map((part) => {
  const hard = part.startsWith("!"), c = (hard ? part.slice(1) : part).trim().split(" ").map((q) => { const [x, y] = q.split(",").map(Number); return { x, y }; });
  if (hard || c.length < 3) return c;
  const out: P[] = []; // Catmull-Rom
  for (let i = 0; i < c.length - 1; i++) { const p0 = c[Math.max(0, i - 1)], p1 = c[i], p2 = c[i + 1], p3 = c[Math.min(c.length - 1, i + 2)]; for (let k = 0; k < 8; k++) { const t = k / 8, f = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t); out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) }); } }
  return [...out, c[c.length - 1]];
});
type Template = { label: string; cloud: Cloud; n: number; own?: boolean; ratio?: number };
const BUILTIN: Template[] = Object.entries(T).filter(([l]) => l !== "|").flatMap(([label, v]) => v.map((s) => { const st = parsePath(s); return { label, cloud: toCloud(st), n: st.length }; }));
/** Im Zusammenhang seltene Buchstaben: kleiner Malus, damit z. B. eine 5 nicht zum s und eine 0 nicht zum o wird */
const RARE: Record<string, number> = { o: 0.03, s: 0.014, l: 0.02, i: 0.012, g: 0.016, u: 0.016, v: 0.016, w: 0.014, h: 0.01, k: 0.01, d: 0.012, B: 0.012, A: 0.004, c: 0.01, p: 0.01, y: 0.006, m: 0.01, f: 0.006, t: 0.01, "/": 0.004 };

export const sampleOf = (label: string, strokes: P[][]): Sample => ({ label, pts: toCloud(strokes).flatMap((p) => [Math.round(p.x * 1000) / 1000, Math.round(p.y * 1000) / 1000, p.s]) });
const ownTemplates = (samples: Sample[]): Template[] => samples.map((s) => { const cloud: Cloud = []; for (let i = 0; i + 2 < s.pts.length; i += 3) cloud.push({ x: s.pts[i], y: s.pts[i + 1], s: s.pts[i + 2] }); return { label: s.label, cloud, n: Math.max(...cloud.map((c) => c.s)) + 1, own: true }; }).filter((t) => t.cloud.length === N);

/** Die besten Deutungen eines Zeichens, beste zuerst. Kleiner Wert = ähnlicher. */
export const readSymbol = (strokes: P[][], own: Template[] = []): Guess[] => {
  const cloud = toCloud(strokes), best = new Map<string, number>(), n = strokes.length, ratio = pathRatio(cloud);
  for (const t of [...own, ...BUILTIN]) {
    const cd = cloudDistance(cloud, t.cloud), d = Math.min(cd, t.n === n ? 0.45 * cd + 0.2 * orderedDistance(cloud, t.cloud) : cd) + (t.own ? -0.012 : RARE[t.label] ?? 0) + Math.min(2, Math.abs(t.n - n)) * 0.012 + Math.max(0, Math.abs(Math.log(ratio / (t.ratio ??= pathRatio(t.cloud)))) - 0.08) * 0.09;
    if (d < (best.get(t.label) ?? Infinity)) best.set(t.label, d);
  }
  return [...best].map(([label, score]) => ({ label, score })).sort((a, b) => a.score - b.score).slice(0, 8);
};

const isBar = (s: P[]) => { const b = boxOf([s]), w = b.x1 - b.x0, h = b.y1 - b.y0; return w > 0 && h < w * 0.28 && len(s[0], s[s.length - 1]) > w * 0.85; };

/** Striche zu Zeichen gruppieren: benachbarte Striche (bis drei) werden zusammengefasst, wenn das gemeinsame Zeichen besser passt. */
export const segment = (strokes: P[][], samples: Sample[] = []): InkSymbol[] => {
  const own = ownTemplates(samples), list = strokes.filter((s) => s.length).map((s) => (s.length === 1 ? [s[0], { x: s[0].x + 0.01, y: s[0].y }] : s));
  if (!list.length) return [];
  const boxes = list.map((s) => boxOf([s])), hs = boxes.map((b) => Math.max(b.y1 - b.y0, (b.x1 - b.x0) * 0.6)).sort((a, b) => a - b), unit = Math.max(4, hs[Math.floor(hs.length * 0.6)]);
  const order = list.map((_, i) => i).sort((a, b) => boxes[a].x0 - boxes[b].x0 || boxes[a].y0 - boxes[b].y0), done = new Set<number>(), out: InkSymbol[] = [];
  const gapX = (a: number, b: number) => Math.max(boxes[a].x0, boxes[b].x0) - Math.min(boxes[a].x1, boxes[b].x1), gapY = (a: number, b: number) => Math.max(boxes[a].y0, boxes[b].y0) - Math.min(boxes[a].y1, boxes[b].y1);
  const push = (ids: number[], forced?: string) => {
    ids.forEach((i) => done.add(i));
    const st = ids.sort((a, b) => a - b).map((i) => list[i]), b = boxOf(st), g = forced ? [{ label: forced, score: 0 }] : readSymbol(st, own);
    out.push({ strokes: st, ...b, guesses: g, label: g[0].label });
  };
  // eindeutig nach Lage: Punkt/Komma, Gleichheitszeichen, Bruchstrich
  const wide = (i: number) => boxes[i].x1 - boxes[i].x0, high = (i: number) => boxes[i].y1 - boxes[i].y0;
  for (const i of order) {
    if (done.has(i) || !isBar(list[i])) continue;
    const j = order.find((k) => k !== i && !done.has(k) && isBar(list[k]) && gapX(i, k) < 0 && -gapX(i, k) > Math.min(wide(i), wide(k)) * 0.55 && Math.max(wide(i), wide(k)) < Math.min(wide(i), wide(k)) * 2.2 && Math.abs(boxes[i].y0 - boxes[k].y0) < Math.max(wide(i), wide(k)) * 1.1
      && !order.some((m) => m !== i && m !== k && !isBar(list[m]) && boxes[m].y0 > Math.min(boxes[i].y0, boxes[k].y0) - 1 && boxes[m].y1 < Math.max(boxes[i].y1, boxes[k].y1) + 1 && gapX(i, m) < 0));
    if (j !== undefined) { push([i, j], "="); continue; }
    const above = order.some((k) => k !== i && boxes[k].y1 < boxes[i].y0 + unit * 0.15 && gapX(i, k) < 0 && high(k) > unit * 0.25 && boxes[i].y0 - boxes[k].y1 < unit * 1.2), below = order.some((k) => k !== i && boxes[k].y0 > boxes[i].y1 - unit * 0.15 && gapX(i, k) < 0 && high(k) > unit * 0.25 && boxes[k].y0 - boxes[i].y1 < unit * 1.2);
    if (above && below) push([i], "frac");
  }
  for (const i of order) if (!done.has(i) && Math.max(wide(i), high(i)) < unit * 0.24) {
    // i-Punkt: ein kurzer senkrechter Strich direkt darunter
    if (order.some((k) => k !== i && !done.has(k) && boxes[k].y0 > boxes[i].y1 && boxes[k].y0 - boxes[i].y1 < unit * 0.6 && gapX(i, k) < unit * 0.12 && wide(k) < unit * 0.4)) continue;
    push([i], ".");
  }
  // Rest: Gruppen aus Strichen, die sich berühren oder fast berühren; über alle Aufteilungen das beste Ergebnis
  for (const i of order) {
    if (done.has(i)) continue;
    const near = order.filter((k) => k !== i && !done.has(k) && gapX(i, k) < unit * 0.1 && gapY(i, k) < unit * 0.55).slice(0, 4);
    let best = { ids: [i], cost: readSymbol([list[i]], own)[0].score };
    const solo = new Map<number, number>(near.map((k) => [k, readSymbol([list[k]], own)[0].score]));
    const tryIds = (ids: number[]) => {
      // ein Zeichen unter einer Wurzel gehört nicht zur Wurzel
      const st = [...ids].sort((a, b) => a - b).map((k) => list[k]), g = readSymbol(st, own)[0], b = boxOf(st);
      if (Math.max(b.x1 - b.x0, b.y1 - b.y0) > unit * 2.6) return;
      const alone = ids.reduce((a, k) => a + (k === i ? readSymbol([list[i]], own)[0].score : solo.get(k)!), 0) / ids.length;
      const crossing = ids.slice(1).some((k) => gapX(ids[0], k) < -Math.min(wide(ids[0]), wide(k)) * 0.35 && gapY(ids[0], k) < 0);
      if (g.score < (crossing ? alone * 1.5 + 0.03 : alone * 1.02) && (best.ids.length === 1 || g.score < best.cost)) best = { ids, cost: g.score };
    };
    for (const a of near) { tryIds([i, a]); for (const b of near) if (b > a) tryIds([i, a, b]); }
    push(best.ids);
  }
  return out.sort((a, b) => a.x0 - b.x0);
};

const FN = ["sinh", "cosh", "tanh", "sqrt", "asin", "acos", "atan", "sin", "cos", "tan", "exp", "log", "abs", "ln"];
const LOOKS: Record<string, string> = { "5": "s", "0": "o", "1": "l", "9": "g", "(": "c", "6": "o", c: "c", "/": "l", "|": "l", "+": "t", r: "n", u: "n", i: "i", l: "l", x: "x", d: "a", "2": "a", h: "n", m: "n" };

/** Term aus Zeichen bauen: Bruchstriche und Wurzeln zuerst, dann die Zeile mit Hochzahlen. */
export const layoutFormula = (symbols: InkSymbol[]): string => {
  const build = (list: InkSymbol[], depth = 0): string => {
    if (!list.length || depth > 8) return "";
    const items: { text: string; kind: "atom" | "op" | "dot"; x0: number; x1: number; y0: number; y1: number; label: string }[] = [], used = new Set<InkSymbol>();
    const fracs = list.filter((s) => s.label === "frac").sort((a, b) => b.x1 - b.x0 - (a.x1 - a.x0));
    const mid = (s: InkSymbol) => ({ x: (s.x0 + s.x1) / 2, y: (s.y0 + s.y1) / 2 });
    const roots = list.filter((s) => s.label === "√").sort((a, b) => b.x1 - b.x0 - (a.x1 - a.x0));
    const doRoot = (r: InkSymbol) => {
      if (used.has(r)) return;
      const inn = list.filter((s) => s !== r && !used.has(s) && mid(s).x > r.x0 + (r.y1 - r.y0) * 0.1 && mid(s).x < r.x1 + (r.y1 - r.y0) * 0.1 && mid(s).y > r.y0 && s.y0 < r.y1);
      used.add(r); inn.forEach((s) => used.add(s));
      items.push({ text: `sqrt(${build(inn, depth + 1)})`, kind: "atom", x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y1, label: "√" });
    };
    const big = roots.filter((r) => !fracs.some((f) => f.x1 - f.x0 > r.x1 - r.x0)); big.forEach(doRoot);
    for (const f of fracs) {
      if (used.has(f)) continue;
      const w = f.x1 - f.x0, inX = (s: InkSymbol) => mid(s).x > f.x0 - w * 0.08 && mid(s).x < f.x1 + w * 0.08;
      const up = list.filter((s) => s !== f && !used.has(s) && inX(s) && mid(s).y < f.y0), down = list.filter((s) => s !== f && !used.has(s) && inX(s) && mid(s).y > f.y1);
      used.add(f); [...up, ...down].forEach((s) => used.add(s));
      const y0 = Math.min(f.y0, ...up.map((s) => s.y0)), y1 = Math.max(f.y1, ...down.map((s) => s.y1));
      items.push({ text: `((${build(up, depth + 1)})/(${build(down, depth + 1)}))`, kind: "atom", x0: f.x0, x1: f.x1, y0, y1, label: "frac" });
    }
    roots.forEach(doRoot);
    for (const s of list) if (!used.has(s)) items.push({ text: s.label === "π" ? "pi" : s.label === "." ? "." : s.label, kind: s.label === "." ? "dot" : "+-=/".includes(s.label) ? "op" : "atom", x0: s.x0, x1: s.x1, y0: s.y0, y1: s.y1, label: s.label });
    items.sort((a, b) => a.x0 - b.x0);
    const tall = items.filter((s) => s.kind === "atom").map((s) => s.y1 - s.y0).sort((a, b) => a - b), unit = tall[Math.floor(tall.length * 0.7)] || 10;
    // Grundlinie wandert mit: Hochzahl = Unterkante deutlich über der Mitte des Zeichens davor
    let out = "", base: (typeof items)[number] | null = null, sup: typeof items = [], prev: (typeof items)[number] | null = null;
    const flush = () => { if (sup.length) { out += `^(${line(sup, unit)})`; sup = []; } };
    for (const s of items) {
      const cy = (s.y0 + s.y1) / 2;
      if (base && base.kind === "atom" && s.kind !== "dot" && !"(".includes(base.label) && s.label !== "=" ) {
        const h = base.y1 - base.y0, small = s.kind === "op" || s.y1 - s.y0 < Math.max(h, unit * 0.7) * 0.92;
        const raised = s.kind === "op" ? cy < base.y0 + h * 0.12 && sup.length + 1 > 0 : s.y1 < base.y0 + h * (h < unit * 0.8 ? 0.62 : 0.52);
        if (small && raised && s.x0 > base.x0 + (base.x1 - base.x0) * 0.4) { sup.push(s); prev = s; continue; }
      }
      flush();
      if (s.kind === "dot") { // Komma/Dezimalpunkt unten zwischen Ziffern, Malpunkt auf halber Höhe
        const low = prev ? cy > prev.y0 + (prev.y1 - prev.y0) * 0.72 : true; out += low ? "." : "*"; prev = s; continue;
      }
      out += s.text; base = s; prev = s;
    }
    flush();
    return tidy(out);
  };
  const line = (list: { text: string; kind: string }[], _u: number) => list.map((s) => s.text).join("");
  return build(symbols);
};

/** Schreibweise säubern: sin/cos/ln aus verwechselten Zeichen retten, „f(x) =“ und „y =“ abtrennen. */
export const tidy = (text: string): string => {
  let s = text.replace(/^[ft+][(c]x\)=/, "f(x)=")
    .replace(/[s58](?:[1il|/](?:\^\([^()]*\))?)n(?=[(x\d])/g, "sin").replace(/[s5](?:\^\([^()]*\))?ln(?=[(x\d])/g, "sin").replace(/[c(][0o6a][s5](?=\()/g, "cos").replace(/(?<![a-z\d])[1l|][nu](?=\()/g, "ln");
  for (const fn of FN) { // Folge aus Zeichen, die wie die Buchstaben von fn aussehen: „5in“, „c0s“, „1n“, „co5“
    const re = new RegExp([...fn].map((c) => `[${[c, ...Object.keys(LOOKS).filter((k) => LOOKS[k] === c && k !== c)].map((q) => q.replace(/[()|+/^\]\\-]/g, "\\$&")).join("")}]`).join(""), "g");
    s = s.replace(re, (m, at: number) => { const letters = [...m].filter((c, i) => c === fn[i]).length; return m === fn || (letters >= fn.length - 1 && letters >= 1 && !/[a-z]$/i.test(s.slice(0, at)) && (fn.length > 2 || /^[(x\d]/.test(s.slice(at + m.length)))) ? fn : m; });
  }
  return s.replace(/(sin|cos|tan|ln|log|exp)(\d*[a-z](?:\^\([^()]*\))?)(?![a-z(])/g, "$1($2)");
};
/** Linke Seite („f(x) =“, „y =“) vom Term trennen. */
export const splitEquation = (text: string): { name: string; expr: string } => {
  const i = text.lastIndexOf("=");
  if (i < 0) return { name: "f", expr: text };
  const left = text.slice(0, i), m = left.match(/^([a-zA-Z])/);
  return { name: m && m[1] !== "x" ? m[1] : "f", expr: text.slice(i + 1) };
};
/** Runde Klammern ohne Nutzen weglassen: x^(2) → x^2, ((1)/(x)) → (1/x) */
export const pretty = (text: string) => text.replace(/\^\((\w)\)/g, "^$1").replace(/\(\((\w+)\)\/\((\w+)\)\)/g, "($1/$2)").replace(/^\(([^()]*)\)$/, "$1");

export const readFormula = (strokes: P[][], samples: Sample[] = []) => {
  const symbols = segment(strokes, samples), raw = layoutFormula(symbols), eq = splitEquation(raw);
  return { symbols, raw, name: eq.name, expr: pretty(eq.expr) };
};
