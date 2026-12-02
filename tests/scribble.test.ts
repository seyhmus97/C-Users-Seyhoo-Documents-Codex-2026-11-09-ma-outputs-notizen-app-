// Prüfungen für src/scribble.ts – Kritzelradierer: Knäuel und Zickzack löschen, Handschrift bleibt.
import test from "node:test"; import assert from "node:assert/strict";
import { scribbleCovers, scribbleCoversRect, scribbleInfo, shouldAttemptScribbleErase, type P } from "../src/scribble.ts";
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const sample = (f: (t: number) => P, n: number) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
const jitter = (pts: P[], a: number) => pts.map((p) => ({ x: p.x + (rnd() - 0.5) * a, y: p.y + (rnd() - 0.5) * a }));
const knot = jitter(sample((t) => { const a = t * Math.PI * 24; const r = 22 + 10 * Math.sin(t * 23); return { x: 45 + 18 * Math.sin(t * 9) + r * Math.cos(a), y: 40 + 14 * Math.cos(t * 7) + 0.85 * r * Math.sin(a) }; }, 700), 1.2);
const smallKnot = jitter(sample((t) => { const a = t * Math.PI * 14; const r = 9 + 4 * Math.sin(t * 17); return { x: 20 + 5 * Math.sin(t * 5) + r * Math.cos(a), y: 15 + 4 * Math.cos(t * 6) + r * Math.sin(a) }; }, 300), 0.6);
const zigzag = jitter(sample((t) => { const k = t * 14, fr = k - Math.floor(k), tri = Math.floor(k) % 2 ? 1 - fr : fr; return { x: 10 + tri * 80 + t * 25, y: 10 + t * 30 }; }, 400), 0.5);

test("Kritzel werden erkannt", () => {
  assert.ok(scribbleInfo(knot), "runder Knäuel");
  assert.ok(scribbleInfo(smallKnot), "kleiner Knäuel über einem Buchstaben");
  assert.ok(scribbleInfo(zigzag), "Zickzack");
  assert.ok(scribbleInfo(knot.map((p) => ({ x: p.x / 2, y: p.y / 2 })), 0.5), "gezoomt (200 %)");
});

test("Kritzelradierer reagiert mit Stift und Marker, nicht mit Radierer oder Lasso", () => {
  assert.ok(shouldAttemptScribbleErase(true, "pen", "pen"));
  assert.ok(shouldAttemptScribbleErase(true, "highlighter", "highlighter"));
  assert.ok(shouldAttemptScribbleErase(true, "pen", "highlighter"));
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
  for (const [name, pts] of cases) assert.equal(scribbleInfo(pts), null, name);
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
  assert.equal(scribbleInfo(poly([[0, 0], [10, 30], [20, 0], [30, 30], [40, 0]], 300)), null, "W");
  assert.equal(scribbleInfo(poly([[0, 0], [30, 0], [0, 30], [30, 30]], 300)), null, "Z");
  assert.equal(scribbleInfo(poly([[0, 30], [0, 0], [20, 30], [20, 0], [40, 30], [40, 0]], 400)), null, "NN");
  assert.equal(scribbleInfo(sample((t) => ({ x: 10 + t * 150, y: 30 + 8 * Math.sin(t * Math.PI * 10) }), 500)), null, "Wellenlinie");
});

/* Dezember 2026: weniger kritzeln – drei dichte Züge oder vier bis fünf Züge über ein hohes Wort reichen */
test("drei dichte Züge und hohe Wörter löschen", () => {
  assert.ok(scribbleInfo(quick(3, 60, 10)), "3 dichte Züge");
  assert.ok(scribbleInfo(quick(3, 40, 5)), "3 Züge über einem kurzen Wort");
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
