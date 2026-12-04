// Prüfungen für src/shapeRecognition.ts (Halten = glätten): Ecken zählen, Formen erkennen, Haken an Linienenden.
// Ausführen: pnpm test
import test from "node:test";
import assert from "node:assert/strict";
import { closedCornerCount, recognizeShape, stripEndHooks } from "../src/shapeRecognition.ts";

type P = { x: number; y: number; p: number };
/** Kleiner, wiederholbarer Zufallsgenerator – gleiche Eingabe bei jedem Lauf. */
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;

/** Geschlossener, von Hand gezeichneter Linienzug durch `corners` (Ende = Anfang), mit Zittern und optional runden Ecken. */
const polygon = (corners: [number, number][], { step = 3, jitter = 1.5, round = 0, seed = 7 } = {}): P[] => {
  const r = rng(seed), ring = [...corners, corners[0]], out: P[] = [];
  for (let k = 0; k < ring.length - 1; k++) {
    const [a, b] = [ring[k], ring[k + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(len / step));
    for (let i = 0; i < n; i++) out.push({ x: a[0] + ((b[0] - a[0]) * i) / n, y: a[1] + ((b[1] - a[1]) * i) / n, p: 0.5 });
  }
  out.push({ ...out[0] });
  // leicht runde Ecken: gleitendes Mittel über `round` Punkte (wie ein Stift, der in der Ecke nicht ganz anhält)
  let pts = out;
  if (round > 0) {
    pts = out.map((_, i) => {
      let sx = 0, sy = 0, c = 0;
      for (let d = -round; d <= round; d++) { const q = out[(i + d + out.length - 1) % (out.length - 1)]; sx += q.x; sy += q.y; c++; }
      return { x: sx / c, y: sy / c, p: 0.5 };
    });
    pts[pts.length - 1] = { ...pts[0] };
  }
  return pts.map((q) => ({ x: q.x + r() * jitter, y: q.y + r() * jitter, p: 0.5 }));
};
/** Ellipse mit Halbachsen rx/ry, um `rot` gedreht, mit Zittern; Ende überlappt den Anfang leicht (wie von Hand). */
const ellipse = (rx: number, ry: number, { rot = 0, jitter = 1.5, seed = 3, n = 90 } = {}): P[] => {
  const r = rng(seed), c = Math.cos(rot), s = Math.sin(rot), out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 2 * Math.PI * 1.02, x = rx * Math.cos(t), y = ry * Math.sin(t);
    out.push({ x: 200 + x * c - y * s + r() * jitter, y: 200 + x * s + y * c + r() * jitter, p: 0.5 });
  }
  return out;
};
const regular = (k: number, R: number, rot = 0, sx = 1, sy = 1): [number, number][] =>
  Array.from({ length: k }, (_, i) => { const t = rot - Math.PI / 2 + (i / k) * 2 * Math.PI; return [200 + R * sx * Math.cos(t), 200 + R * sy * Math.sin(t)] as [number, number]; });

/* ───────── Ecken zählen ───────── */
test("closedCornerCount: Dreieck 3, Viereck 4, Fünfeck 5, Kreis 0", () => {
  assert.equal(closedCornerCount(polygon(regular(3, 90))), 3);
  assert.equal(closedCornerCount(polygon([[100, 100], [300, 100], [300, 220], [100, 220]])), 4);
  assert.equal(closedCornerCount(polygon(regular(5, 90))), 5);
  assert.equal(closedCornerCount(ellipse(90, 90)), 0);
});

/* ───────── Formen erkennen ───────── */
test("recognizeShape: Dreieck → triangle (auch schief, verzerrt und mit runden Ecken)", () => {
  assert.equal(recognizeShape(polygon(regular(3, 90))), "triangle");
  assert.equal(recognizeShape(polygon(regular(3, 90, 0.4))), "triangle"); // gedreht
  assert.equal(recognizeShape(polygon([[100, 300], [330, 280], [160, 120]])), "triangle"); // ungleichseitig
  assert.equal(recognizeShape(polygon(regular(3, 90, 0.2), { round: 2, seed: 11 })), "triangle");
});

test("recognizeShape: Viereck → rect (Rechteck, Quadrat, schief, Trapez, runde Ecken)", () => {
  assert.equal(recognizeShape(polygon([[100, 100], [300, 100], [300, 220], [100, 220]])), "rect");
  assert.equal(recognizeShape(polygon([[100, 100], [250, 100], [250, 250], [100, 250]])), "rect");
  assert.equal(recognizeShape(polygon(regular(4, 100, 0.3))), "rect"); // um 17° gedrehtes Quadrat
  assert.equal(recognizeShape(polygon([[120, 100], [280, 110], [320, 240], [90, 230]])), "rect"); // verzerrt
  assert.equal(recognizeShape(polygon([[100, 100], [300, 100], [300, 220], [100, 220]], { round: 2, seed: 5 })), "rect");
});

test("recognizeShape: Fünfeck → pentagon (früher fälschlich Kreis)", () => {
  assert.equal(recognizeShape(polygon(regular(5, 90))), "pentagon");
  assert.equal(recognizeShape(polygon(regular(5, 90, 0.3))), "pentagon");
  assert.equal(recognizeShape(polygon(regular(5, 90, 0, 1.25, 0.9), { seed: 13 })), "pentagon"); // gestreckt
  assert.equal(recognizeShape(polygon(regular(5, 90, 0.1), { round: 1, seed: 17 })), "pentagon");
});

test("recognizeShape: Kreis und Ellipse → ellipse (auch schief und verzerrt)", () => {
  assert.equal(recognizeShape(ellipse(90, 90)), "ellipse");
  assert.equal(recognizeShape(ellipse(100, 80, { seed: 4 })), "ellipse");
  assert.equal(recognizeShape(ellipse(110, 80, { rot: 0.6, seed: 9 })), "ellipse"); // schief
  assert.equal(recognizeShape(ellipse(90, 90, { jitter: 4, seed: 21 })), "ellipse"); // zittrig
});

/* ───────── Haken an Linienenden ───────── */
/** Gerade Linie von (100,200) nach (400,260) mit kleinem Haken am Anfang und/oder Ende (Aufsetzen/Abheben des Stifts). */
const hookedLine = (start: boolean, end: boolean): P[] => {
  const r = rng(5), out: P[] = [];
  if (start) for (let i = 0; i < 4; i++) out.push({ x: 100 + 8 - i * 2, y: 200 - 9 + i * 2.25, p: 0.5 }); // kurzer Aufstrich von oben rechts
  for (let i = 0; i <= 75; i++) out.push({ x: 100 + i * 4 + r() * 0.8, y: 200 + i * 0.8 + r() * 0.8, p: 0.5 });
  if (end) for (let i = 1; i <= 4; i++) out.push({ x: 400 - i * 2.2, y: 260 + i * 2.4, p: 0.5 }); // Abheben nach unten links
  return out;
};

test("stripEndHooks: Haken am Anfang und Ende werden abgeschnitten, die Linie bleibt", () => {
  for (const [s, e] of [[true, false], [false, true], [true, true]] as const) {
    const raw = hookedLine(s, e), cut = stripEndHooks(raw);
    assert.ok(cut.length < raw.length, `Haken nicht entfernt (${s}/${e})`);
    assert.ok(cut.length >= raw.length - 10, "zu viel abgeschnitten");
    assert.ok(Math.hypot(cut[0].x - 100, cut[0].y - 200) < 4 && Math.hypot(cut[cut.length - 1].x - 400, cut[cut.length - 1].y - 260) < 4);
    assert.equal(recognizeShape(cut), "line");
  }
});

test("stripEndHooks: gerade Linie ohne Haken und geschlossene Formen bleiben unverändert", () => {
  const plain = hookedLine(false, false);
  assert.equal(stripEndHooks(plain), plain);
  const box = polygon([[100, 100], [300, 100], [300, 220], [100, 220]]);
  assert.equal(stripEndHooks(box), box);
});
