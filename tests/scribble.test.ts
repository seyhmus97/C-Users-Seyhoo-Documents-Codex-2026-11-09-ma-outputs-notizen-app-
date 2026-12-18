// Prüfungen für src/scribble.ts – Kritzelradierer: Knäuel und Zickzack löschen, Handschrift bleibt.
import test from "node:test"; import assert from "node:assert/strict";
import { scribbleCovers, scribbleCoversRect, scribbleInfo, shouldAttemptScribbleErase, type P } from "../src/scribble.ts";
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const sample = (f: (t: number) => P, n: number) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
const jitter = (pts: P[], a: number) => pts.map((p) => ({ x: p.x + (rnd() - 0.5) * a, y: p.y + (rnd() - 0.5) * a }));
const knot = jitter(sample((t) => { const a = t * Math.PI * 24; const r = 22 + 10 * Math.sin(t * 23); return { x: 45 + 18 * Math.sin(t * 9) + r * Math.cos(a), y: 40 + 14 * Math.cos(t * 7) + 0.85 * r * Math.sin(a) }; }, 700), 1.2);
const smallKnot = jitter(sample((t) => { const a = t * Math.PI * 14; const r = 9 + 4 * Math.sin(t * 17); return { x: 20 + 5 * Math.sin(t * 5) + r * Math.cos(a), y: 15 + 4 * Math.cos(t * 6) + r * Math.sin(a) }; }, 300), 0.6);
/** kein Zickzack/Knäuel; höchstens ein „wandernder Zickzack“, der nur dicht Übermaltes löscht (siehe Tests unten) */
const noZig = (i: ReturnType<typeof scribbleInfo>) => i === null || i.sweep === true;
const zigzag = jitter(sample((t) => { const k = t * 14, fr = k - Math.floor(k), tri = Math.floor(k) % 2 ? 1 - fr : fr; return { x: 10 + tri * 80 + t * 25, y: 10 + t * 30 }; }, 400), 0.5);

test("Kritzel werden erkannt", () => {
  assert.ok(scribbleInfo(knot), "runder Knäuel");
  assert.ok(scribbleInfo(smallKnot), "kleiner Knäuel über einem Buchstaben");
  assert.ok(scribbleInfo(zigzag), "Zickzack");
  assert.ok(scribbleInfo(knot.map((p) => ({ x: p.x / 2, y: p.y / 2 })), 0.5), "gezoomt (200 %)");
});

test("Kritzelradierer reagiert mit Stift und Marker, nicht mit Radierer oder Lasso", () => {
  assert.ok(shouldAttemptScribbleErase(true, "pen", "pen"));
  assert.equal(shouldAttemptScribbleErase(true, "highlighter", "highlighter"), false, "der Textmarker löscht nie");
  assert.equal(shouldAttemptScribbleErase(true, "pen", "highlighter"), false);
  assert.equal(shouldAttemptScribbleErase(false, "pen", "pen"), false);
  assert.equal(shouldAttemptScribbleErase(true, "eraser", "eraser"), false);
  assert.equal(shouldAttemptScribbleErase(true, "lasso", "pen"), false);
});

test("Handschrift und Formen sind keine Kritzel", () => {
  const cases: [string, P[]][] = [
    ["llllll", sample((t) => { const u = t * Math.PI * 12; return { x: 10 + u * 6 - 9 * Math.sin(u), y: 30 - 14 * Math.cos(u) }; }, 500)],
    ["mmmmmmm", sample((t) => { const u = t * 7; return { x: 10 + u * 14, y: 30 - 18 * Math.abs(Math.sin(u * Math.PI)) }; }, 400)],
    ["eeeee", sample((t) => { const u = t * Math.PI * 10; return { x: 10 + u * 4.5 + 7 * Math.cos(u + 1.2), y: 22 + 7 * Math.sin(u + 1.2) }; }, 400)],
    ["Kreis", sample((t) => ({ x: 50 + 30 * Math.cos(t * 6.4), y: 50 + 30 * Math.sin(t * 6.4) }), 200)],
    ["Ziffer 8", sample((t) => { const u = t * Math.PI * 2; return { x: 30 + 12 * Math.sin(2 * u), y: 30 + 26 * Math.sin(u) }; }, 200)],
    ["Spirale", sample((t) => ({ x: 60 + t * 50 * Math.cos(t * 20), y: 60 + t * 50 * Math.sin(t * 20) }), 400)],
    ["weite Schraffur", sample((t) => { const k = t * 10, fr = k - Math.floor(k); return { x: 10 + (Math.floor(k) % 2 ? 1 - fr : fr) * 80, y: 10 + t * 80 }; }, 400)],
  ];
  for (const [name, pts] of cases) assert.ok(noZig(scribbleInfo(pts)), name);
});

test("nur Überdecktes wird gelöscht", () => {
  const info = scribbleInfo(knot)!;
  assert.ok(scribbleCovers(knot, info, sample((t) => ({ x: 15 + t * 50, y: 35 + 6 * Math.sin(t * 20) }), 60), 4), "Wort unter dem Knäuel");
  assert.ok(!scribbleCovers(knot, info, sample((t) => ({ x: -200 + t * 500, y: 40 }), 100), 4), "lange Linie, die nur hindurchläuft");
  assert.ok(!scribbleCovers(knot, info, sample((t) => ({ x: 300 + t * 40, y: 300 }), 20), 4), "weit entfernter Strich");
  assert.ok(scribbleCoversRect(info, { x0: 20, y0: 25, x1: 70, y1: 50 }), "Textfeld unter dem Knäuel");
  assert.ok(!scribbleCoversRect(info, { x0: 200, y0: 25, x1: 400, y1: 50 }), "Textfeld daneben");
});

/* Kurzes, schnelles Kritzeln wie in GoodNotes: runde Umkehrpunkte, dicht abgetastet (Apple Pencil, 240 Punkte/s) */
const quick = (strokes: number, w: number, h: number, angle = 0) => {
  const c = Math.cos(angle), s = Math.sin(angle);
  return jitter(sample((t) => { const u = (1 - Math.cos(t * strokes * Math.PI)) / 2, x = u * w, y = t * h; return { x: 50 + x * c - y * s, y: 50 + x * s + y * c }; }, Math.round((strokes * w) / 1.5)), 0.6);
};
test("schon vier bis fünf schnelle Hin- und Herzüge löschen", () => {
  assert.ok(scribbleInfo(quick(4, 60, 15)), "4 Züge über einem Wort");
  assert.ok(scribbleInfo(quick(4, 80, 10)), "4 flache Züge");
  assert.ok(scribbleInfo(quick(5, 40, 25)), "5 Züge über einem hohen Wort");
  assert.ok(scribbleInfo(quick(5, 60, 15, 0.7)), "schräg gekritzelt");
  assert.ok(scribbleInfo(quick(5, 30, 8).map((p) => ({ x: p.x / 2, y: p.y / 2 })), 0.5), "gezoomt (200 %)");
});
test("Buchstaben mit Zacken und Wellenlinien bleiben stehen", () => {
  const poly = (P: number[][], n: number) => sample((t) => { const k = t * (P.length - 1), i = Math.min(Math.floor(k), P.length - 2), fr = k - i; return { x: P[i][0] + (P[i + 1][0] - P[i][0]) * fr, y: P[i][1] + (P[i + 1][1] - P[i][1]) * fr }; }, n);
  assert.ok(noZig(scribbleInfo(poly([[0, 0], [10, 30], [20, 0], [30, 30], [40, 0]], 300))), "W");
  assert.ok(noZig(scribbleInfo(poly([[0, 0], [30, 0], [0, 30], [30, 30]], 300))), "Z");
  assert.ok(noZig(scribbleInfo(poly([[0, 30], [0, 0], [20, 30], [20, 0], [40, 30], [40, 0]], 400))), "NN");
  assert.ok(noZig(scribbleInfo(sample((t) => ({ x: 10 + t * 150, y: 30 + 8 * Math.sin(t * Math.PI * 10) }), 500))), "Wellenlinie");
});

/* Dezember 2026 (v2): weniger empfindlich – erst ab vier Zügen; drei Züge sind meist ein nachgezogener Buchstabe */
test("drei Züge löschen nicht mehr, vier bis fünf über hohe Wörter schon", () => {
  assert.equal(scribbleInfo(quick(3, 60, 10)), null, "3 dichte Züge");
  assert.equal(scribbleInfo(quick(3, 40, 5)), null, "3 Züge über einem kurzen Wort");
  assert.ok(scribbleInfo(quick(4, 60, 30)), "4 Züge über einem hohen Wort");
  assert.ok(scribbleInfo(quick(4, 100, 40)), "4 Züge über einem langen, hohen Wort");
  assert.ok(scribbleInfo(quick(5, 60, 35)), "5 Züge über zwei Zeilen");
});
test("Schreibschrift bleibt auch mit den lockereren Schwellen stehen", () => {
  const cases: [string, P[]][] = [
    ["uuuu", sample((t) => { const u = t * 4; return { x: 10 + u * 16, y: 10 + 16 * Math.abs(Math.sin(u * Math.PI)) }; }, 300)],
    ["nnnn", sample((t) => { const u = t * 4; return { x: 10 + u * 16, y: 30 - 16 * Math.abs(Math.sin(u * Math.PI)) }; }, 300)],
    ["Schleifen lll", sample((t) => { const u = t * Math.PI * 6; return { x: 10 + u * 7 - 8 * Math.sin(u), y: 30 - 22 * Math.abs(Math.sin(u / 2)) }; }, 300)],
    ["Unterstreichung hin und zurück", sample((t) => ({ x: 10 + 120 * (t < 0.5 ? t * 2 : 2 - t * 2), y: 40 + (t < 0.5 ? 0 : 6) }), 200)],
  ];
  for (const [name, pts] of cases) assert.equal(scribbleInfo(pts), null, name);
  const info = scribbleInfo(knot)!;
  assert.ok(scribbleCovers(knot, info, sample((t) => ({ x: 20 + t * 80, y: 40 }), 80), 4), "Wort, das zu gut einem Drittel unter dem Knäuel liegt");
});

/* Dezember 2026: beim Schreiben verschwanden Buchstaben – ein nachgezogener Buchstabe galt als kurzes Kritzel
   und löschte den Nachbarbuchstaben, den er nur berührte. */
test("nachgezogene Buchstaben löschen den Nachbarbuchstaben nicht", () => {
  // „n“ mit nachgezogenem Abstrich, direkt neben einem „g“-Bogen, den es am Rand berührt
  const n = jitter(sample((t) => {
    if (t < 0.3) return { x: 40, y: 10 + (t / 0.3) * 30 };
    if (t < 0.6) return { x: 40.6, y: 40 - ((t - 0.3) / 0.3) * 26 };
    const u = (t - 0.6) / 0.4; return { x: 40.6 + u * 18, y: u < 0.5 ? 14 - 4 * Math.sin(Math.PI * u) : 10 + (u - 0.5) * 60 };
  }, 260), 0.4);
  const neighbour = sample((t) => ({ x: 24 + 15 * Math.sin(t * Math.PI), y: 12 + t * 28 }), 80);
  const info = scribbleInfo(n);
  assert.ok(!info || !scribbleCovers(n, info, neighbour, 6), "Nachbarbuchstabe bleibt");
  // echtes kurzes Kritzel (fünf dichte Züge) über einem Wort löscht weiterhin
  const scratch = quick(5, 60, 10), word = sample((t) => ({ x: 55 + t * 50, y: 54 + 3 * Math.sin(t * 12) }), 60);
  const si = scribbleInfo(scratch)!;
  assert.ok(si && scribbleCovers(scratch, si, word, 6), "5 Züge über einem Wort");
});
test("schmal nachgezogene Buchstaben (d, h, n, r) sind keine Kritzel", () => {
  const poly = (P: number[][]) => { const out: P[] = []; for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.3); for (let k = 0; k < n; k++) out.push({ x: a[0] + ((b[0] - a[0]) * k) / n + (rnd() - 0.5) * 0.6, y: a[1] + ((b[1] - a[1]) * k) / n + (rnd() - 0.5) * 0.6 }); } return out; };
  assert.equal(scribbleInfo(poly([[0, 30], [0, 5], [0.5, 30], [0.8, 12], [4, 6], [9, 6]])), null, "r");
  assert.equal(scribbleInfo(poly([[0, 30], [0, 5], [0.6, 30], [1, 12], [5, 5], [9, 8], [10, 30]])), null, "n");
  assert.equal(scribbleInfo(poly([[10, 0], [10, 30], [10.5, 2], [10.5, 30], [12, 28]])), null, "d-Stamm");
  assert.equal(scribbleInfo(poly([[0, 30], [0, 0], [0.6, 30], [1, 15], [6, 10], [10, 15], [10, 30]])), null, "h");
  assert.equal(scribbleInfo(quick(3, 60, 6)), null, "drei Züge sind (noch) kein Kritzel");
  assert.ok(scribbleInfo(quick(5, 60, 6)), "fünf dichte Züge sind ein Kritzel");
});

/* Dezember 2026: beim Schreiben von d und b verschwanden mehrere Buchstaben. Ganze Buchstaben mit Bauch und nachgezogenem
   Stamm, auch schnell und zittrig geschrieben, sind keine Kritzel – und löschen ihre Nachbarn nicht. */
test("d und b (Bauch + nachgezogener Stamm) sind keine Kritzel und löschen keine Nachbarn", () => {
  const letter = (bowlFirst: boolean, x0: number, seedShift: number) => {
    seed = 31 + seedShift;
    const bowl = sample((t) => { const a = Math.PI * 0.1 + t * Math.PI * 2; return { x: x0 + 8 - 8 * Math.cos(a), y: 30 - 8 * Math.sin(a) * (bowlFirst ? 1 : -1) }; }, 70);
    const stemX = bowlFirst ? x0 + 16 : x0;
    const up = sample((t) => ({ x: stemX, y: 36 - t * 34 }), 50), down = sample((t) => ({ x: stemX + 0.6, y: 2 + t * 36 }), 50);
    return jitter(bowlFirst ? [...bowl, ...up, ...down] : [...up, ...down, ...bowl.map((p) => ({ x: p.x + 0.5, y: p.y }))], 0.7);
  };
  const neighbours = [sample((t) => ({ x: -14 + 10 * Math.sin(t * Math.PI), y: 22 + t * 16 }), 60), sample((t) => ({ x: 20 + t * 14, y: 30 + 5 * Math.sin(t * 9) }), 60)];
  for (const [name, pts] of [["d", letter(true, 0, 0)], ["b", letter(false, 0, 1)], ["d schnell", letter(true, 0, 2).filter((_, i) => i % 3 === 0)], ["dd", [...letter(true, 0, 3), ...letter(true, 20, 4)]]] as [string, P[]][]) {
    const info = scribbleInfo(pts);
    assert.ok(!info || neighbours.every((n) => !scribbleCovers(pts, info, n, 6)), name);
    assert.equal(info, null, name + " gilt nicht als Kritzel");
  }
});

/* Bildschirmaufnahme 7. Dez.: in „Ableitung“ verschwand das „un“, in „bequem“ das „m“ – Schreibschrift mit mehreren
   Auf-und-ab-Bögen (u, n, m, i) galt als Kritzel und löschte sich selbst. */
test("Schreibschrift mit Auf-und-ab-Bögen (un, m, nun, ii, uuu) ist kein Kritzel", () => {
  seed = 11;
  const path = (wp: number[][], s: number) => { const o: P[] = []; for (let k = 1; k < wp.length; k++) for (let i = 0; i < 10; i++) { const t = i / 10; o.push({ x: (wp[k - 1][0] + (wp[k][0] - wp[k - 1][0]) * t) * s + (rnd() - 0.5) * 0.5, y: (wp[k - 1][1] + (wp[k][1] - wp[k - 1][1]) * t) * s + (rnd() - 0.5) * 0.5 }); } return o; };
  const H = 10, words: Record<string, number[][]> = {
    un: [[0, 0], [0, 8], [2, H], [5, 8], [6, 0], [6, 8], [7, H], [9, 4], [10, 0], [12, 0], [13, 3], [13, H], [13.3, 3], [16, 0], [18, 2], [18, H], [20, 9]],
    m: [[0, H], [0, 0], [0.3, H], [0.5, 2], [3, 0], [5, 2], [5, H], [5.2, 2], [8, 0], [10, 2], [10, H]],
    nun: [[0, H], [0, 0], [0.3, H], [0.5, 2], [3, 0], [5, 2], [5, H], [6, 8], [7, 0], [7, 8], [9, H], [11, 8], [12, 0], [12, 8], [13, H], [14, 3], [14, 0], [14.3, H], [14.5, 2], [17, 0], [19, 2], [19, H]],
    ii: [[0, 0], [0, H], [2, H], [3, 0], [3, H], [5, H], [6, 0], [6, H]],
    uuu: [[0, 0], [0, 8], [2, H], [5, 8], [6, 0], [6, H], [8, 8], [9, 0], [9, 8], [11, H], [14, 8], [15, 0], [15, H]],
  };
  for (const [name, wp] of Object.entries(words)) for (const zoom of [1, 2.5, 4]) assert.ok(noZig(scribbleInfo(path(wp, zoom * 2), 1 / zoom)), `${name} bei ${zoom * 100} %`);
});

/* Wort durchstreichen wie in GoodNotes: dichtes Auf-und-ab, das über das Wort wandert (Bildschirmaufnahme 16. Dez.) */
const sweepOver = (x0: number, w: number, y0: number, h: number, legs: number, zoom = 1) =>
  jitter(sample((t) => { const k = t * legs, fr = k - Math.floor(k), tri = Math.floor(k) % 2 ? 1 - fr : fr; return { x: (x0 + t * w + tri * 4) / zoom, y: (y0 + tri * h) / zoom }; }, legs * 30), 0.8 / zoom);
const word = (x0: number, w: number, y0: number, h: number, zoom = 1): P[][] => Array.from({ length: 5 }, (_, i) =>
  sample((t) => ({ x: (x0 + (i + 0.5) * (w / 5) + 3 * Math.sin(t * 6)) / zoom, y: (y0 + 2 + t * (h - 4)) / zoom }), 30)); // fünf Buchstaben
test("dichtes Durchstreichen über ein Wort löscht das Wort (auch parallele Striche wie l)", () => {
  for (const zoom of [1, 2, 4]) {
    const sc = sweepOver(10, 70, 10, 26, 14, zoom), info = scribbleInfo(sc, 1 / zoom);
    assert.ok(info, `erkannt bei ${zoom * 100} %`);
    for (const letter of word(10, 70, 10, 26, zoom)) assert.ok(scribbleCovers(sc, info!, letter, (4 + 1) / zoom), `Buchstabe gelöscht bei ${zoom * 100} %`);
  }
});
test("Schreibschrift (m, ii, nun) neben einem Wort löscht dieses nicht", () => {
  const m = sample((t) => { const u = t * 3; return { x: 100 + u * 8, y: 36 - 22 * Math.abs(Math.sin(u * Math.PI)) }; }, 200), info = scribbleInfo(m);
  if (info) for (const letter of word(10, 80, 10, 26)) assert.ok(!scribbleCovers(m, info, letter, 5), "Nachbarwort bleibt");
  const touching = sample((t) => { const u = t * 4; return { x: 79 + u * 6, y: 36 - 24 * Math.abs(Math.sin(u * Math.PI)) }; }, 250), i2 = scribbleInfo(touching);
  if (i2) for (const letter of word(10, 70, 10, 26)) assert.ok(!scribbleCovers(touching, i2, letter, 5), "angrenzendes Wort bleibt");
});
test("enges kleines m direkt neben einem I löscht das I nicht (Aufnahme 18.12., 441 %)", () => {
  const z = 4.41, u = 1 / z, I = sample((t) => ({ x: 100, y: 100 + t * 9 }), 30);
  for (const [w, h, gap] of [[3, 6, 0.8], [3.5, 6, 0.5], [4, 7, 1], [3, 5, 0.3]]) {
    seed = 3;
    const x = 100 + gap, b = 109, tp = b - h; // m in einem Zug: runter, zurück hoch, Bogen, runter, hoch, Bogen, runter
    const wp = [[x, b], [x, tp + 0.5], [x + 0.1, b - 0.3], [x + 0.2, tp + 1], [x + w / 2, tp], [x + w, tp + 1], [x + w, b], [x + w + 0.1, tp + 1], [x + 1.5 * w, tp], [x + 2 * w, tp + 1], [x + 2 * w, b]];
    const m: P[] = []; for (let k = 1; k < wp.length; k++) for (let i = 0; i < 14; i++) { const t = i / 14; m.push({ x: wp[k - 1][0] + (wp[k][0] - wp[k - 1][0]) * t + (rnd() - 0.5) * 0.15, y: wp[k - 1][1] + (wp[k][1] - wp[k - 1][1]) * t + (rnd() - 0.5) * 0.15 }); }
    const info = scribbleInfo(m, u);
    if (info) assert.ok(!scribbleCovers(m, info, I, Math.max(1.5, 9 / z) + 0.5), `I bleibt stehen (m ${w}×${h}, Abstand ${gap})`);
  }
});
