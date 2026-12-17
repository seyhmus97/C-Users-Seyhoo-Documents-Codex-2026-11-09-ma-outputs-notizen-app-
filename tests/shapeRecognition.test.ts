// Prüfungen für src/shapeRecognition.ts (Halten = glätten): Ecken zählen, Formen erkennen, Haken an Linienenden.
// Ausführen: pnpm test
import test from "node:test";
import assert from "node:assert/strict";
import { closedCornerCount, formulaPts, looksLikeLetter, recognizeFormula, recognizeShape, stripEndHooks, type Box } from "../src/shapeRecognition.ts";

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

/* ───────── Formelzeichen per Halten: √ und Σ ───────── */
/** Handgezeichneter Linienzug durch die Eckpunkte, dicht abgetastet, leicht zittrig. */
const pen = (corners: [number, number][], { step = 1.5, jitter = 0.8, seed = 3, scale = 1 } = {}): P[] => {
  const r = rng(seed), out: P[] = [];
  for (let k = 1; k < corners.length; k++) {
    const [a, b] = [corners[k - 1], corners[k]], n = Math.max(2, Math.round((Math.hypot(b[0] - a[0], b[1] - a[1]) * scale) / step));
    for (let i = k > 1 ? 1 : 0; i <= n; i++) out.push({ x: (a[0] + ((b[0] - a[0]) * i) / n) * scale + r() * jitter, y: (a[1] + ((b[1] - a[1]) * i) / n) * scale + r() * jitter, p: 0.5 });
  }
  return out;
};
const SQRT_HOOK: [number, number][] = [[0, 30], [6, 26], [16, 50], [30, 0], [90, 0]];
const SQRT_PLAIN: [number, number][] = [[4, 24], [14, 50], [28, 0], [80, 0]];
const SIGMA: [number, number][] = [[40, 0], [0, 0], [22, 25], [0, 50], [42, 50]];

test("recognizeFormula: Wurzel mit und ohne Haken, auch klein, groß und zittrig", () => {
  for (const scale of [0.5, 1, 2.5]) for (const seed of [1, 2, 3]) {
    const a = recognizeFormula(pen(SQRT_HOOK, { scale, seed, jitter: 0.6 * scale }));
    assert.equal(a?.kind, "sqrt", `mit Haken, Maßstab ${scale}, seed ${seed}`);
    assert.equal(a?.hook, true);
    const b = recognizeFormula(pen(SQRT_PLAIN, { scale, seed, jitter: 0.6 * scale }));
    assert.equal(b?.kind, "sqrt", `ohne Haken, Maßstab ${scale}, seed ${seed}`);
    assert.equal(b?.hook, false);
  }
});

test("recognizeFormula: Summenzeichen", () => {
  for (const scale of [0.6, 1, 2]) for (const seed of [4, 5]) assert.equal(recognizeFormula(pen(SIGMA, { scale, seed, jitter: 0.6 * scale }))?.kind, "sigma", `Maßstab ${scale}`);
  assert.equal(recognizeFormula(pen([[40, 0], [0, 0], [30, 25], [2, 52], [38, 49]]))?.kind, "sigma", "etwas schief gezeichnet");
});

test("recognizeFormula: Buchstaben, Ziffern und Linien werden NICHT ersetzt", () => {
  const cases: Record<string, [number, number][]> = {
    l: [[0, 0], [1, 40]], "1": [[0, 8], [8, 0], [8, 40]], V: [[0, 0], [12, 40], [24, 0]], "V mit Strich": [[0, 0], [12, 40], [24, 0], [26, 6]],
    Z: [[0, 0], [30, 0], [0, 40], [30, 40]], N: [[0, 40], [0, 0], [25, 40], [25, 0]], M: [[0, 40], [0, 0], [12, 25], [24, 0], [24, 40]],
    "2": [[0, 8], [10, 0], [22, 6], [0, 40], [24, 40]], L: [[0, 0], [0, 40], [24, 40]], "Haken ✓": [[0, 20], [10, 35], [35, 0]],
    "<": [[30, 0], [0, 20], [30, 40]], "Bruchstrich": [[0, 0], [80, 1]], W: [[0, 0], [8, 40], [16, 10], [24, 40], [32, 0]],
  };
  for (const [name, c] of Object.entries(cases)) assert.equal(recognizeFormula(pen(c)), null, name);
});

test("formulaPts: Wurzel skaliert vom Anker aus – Höhe aus dem Abstand nach oben, Überstrich aus der x-Position", () => {
  const A = { x: 100, y: 200 };
  const small = formulaPts("sqrt", true, A, { x: 180, y: 200 - 0.55 * 40 }), big = formulaPts("sqrt", true, A, { x: 300, y: 200 - 0.55 * 80 });
  assert.deepEqual(small[0], A); assert.deepEqual(big[0], A); // Anker bleibt fest
  assert.ok(Math.abs((small[2].y - small[3].y) - 40) < 1e-9 && Math.abs((big[2].y - big[3].y) - 80) < 1e-9, "Höhe folgt dem Stift");
  assert.equal(small[small.length - 1].x, 180); assert.equal(big[big.length - 1].x, 300); // Überstrich bis zum Stift
  assert.ok(Math.abs((big[1].x - A.x) / (small[1].x - A.x) - 2) < 1e-9, "Haken skaliert mit (gleiche Proportionen)");
  const flat = formulaPts("sqrt", false, A, { x: 90, y: 260 }); // Stift links unterhalb: Mindestgröße, Überstrich nie rückwärts
  assert.ok(flat[flat.length - 1].x > flat[flat.length - 2].x);
});

test("formulaPts: Summe – obere linke Ecke fest, Stift = untere rechte Ecke", () => {
  const s = formulaPts("sigma", false, { x: 10, y: 20 }, { x: 70, y: 100 });
  assert.deepEqual(s, [{ x: 70, y: 20 }, { x: 10, y: 20 }, { x: 43, y: 60 }, { x: 10, y: 100 }, { x: 70, y: 100 }]);
});

/* ───────── Automatisches Begradigen: Buchstaben bleiben ───────── */
const boxOf = (ps: P[]): Box => ({ x0: Math.min(...ps.map((p) => p.x)), y0: Math.min(...ps.map((p) => p.y)), x1: Math.max(...ps.map((p) => p.x)), y1: Math.max(...ps.map((p) => p.y)) });
test("looksLikeLetter: l, t, 1, I und Querstriche bleiben Handschrift", () => {
  assert.equal(looksLikeLetter(pen([[0, 0], [1, 45]]), []), true, "l (45 px)");
  assert.equal(looksLikeLetter(pen([[0, 0], [1, 90]]), []), true, "großes l (90 px)");
  assert.equal(looksLikeLetter(pen([[0, 0], [40, 0]]), []), true, "Querstrich/Bindestrich (40 px)");
  // t: Querstrich (70 px) kreuzt den Stamm
  const stem = pen([[35, 0], [36, 70], [44, 74]]);
  assert.equal(looksLikeLetter(pen([[0, 20], [70, 21]]), [boxOf(stem)]), true, "Querstrich vom t");
  // l mitten im Wort: Nachbarbuchstaben direkt daneben
  const word = [pen([[0, 80], [10, 70], [20, 80], [10, 90], [0, 80]]), pen([[150, 80], [160, 70], [170, 80]])].map(boxOf);
  assert.equal(looksLikeLetter(pen([[130, 0], [131, 110]]), word, 1), true, "langes l neben Buchstaben");
  // herausgezoomt (unit = 1/Zoom): ein l von 30 Einheiten ist bei 41 % nur 12 px lang
  assert.equal(looksLikeLetter(pen([[0, 0], [0, 150]]), [], 1 / 0.41), true, "l herausgezoomt");
});
test("looksLikeLetter: gemeinte Linien werden begradigt", () => {
  assert.equal(looksLikeLetter(pen([[0, 0], [200, 2]]), []), false, "lange Linie");
  assert.equal(looksLikeLetter(pen([[0, 0], [2, 160]]), []), false, "lange senkrechte Linie");
  const text = [pen([[0, 0], [10, 20], [20, 0]]), pen([[30, 0], [40, 20], [50, 0]])].map(boxOf);
  assert.equal(looksLikeLetter(pen([[0, 30], [120, 31]]), text), false, "Unterstreichung unter Text");
  const num = pen([[30, 0], [40, 20]]), den = pen([[30, 50], [40, 70]]);
  assert.equal(looksLikeLetter(pen([[0, 35], [90, 35]]), [boxOf(num), boxOf(den)]), false, "Bruchstrich zwischen Zähler und Nenner");
  const wire = pen([[100, -50], [100, 250]]); // lange Leitung kreuzt → keine Handschrift
  assert.equal(looksLikeLetter(pen([[0, 40], [200, 40]]), [boxOf(wire)]), false, "Linie kreuzt eine lange Leitung");
});

test("looksLikeLetter: Tabellenstriche, die eine gerade Linie berühren, werden begradigt (auch kurz)", () => {
  const frame = [{ a: { x: 0, y: 0 }, b: { x: 300, y: 0 } }];
  assert.equal(looksLikeLetter(pen([[100, 2], [101, 50]]), [], 1, frame), false, "kurze Zellwand am Rahmen");
  assert.equal(looksLikeLetter(pen([[100, 30], [101, 80]]), [], 1, frame), true, "freies l bleibt Buchstabe");
});

/* ───────── Wurzel mit langem Überstrich (Bildschirmaufnahme des Nutzers vom 17.12.2026) ───────── */
import { recognizeRoot, rootPts } from "../src/shapeRecognition.ts";
test("recognizeRoot: sehr langer Überstrich, fast deckungsgleicher Ab- und Aufstrich", () => {
  const real: [number, number][][] = [
    [[147, 232], [152, 262], [151, 200], [158, 194], [230, 191], [320, 189], [457, 186]],
    [[148, 1062], [156, 1092], [164, 1028], [172, 1021], [260, 1017], [330, 1010], [424, 1015]],
    [[0, 30], [4, 24], [10, 60], [16, 0], [260, -8]],
  ];
  for (const [k, c] of real.entries()) for (const scale of [0.4, 1, 2]) for (const seed of [1, 2, 3]) {
    const m = recognizeRoot(pen(c, { scale, seed, jitter: 0.8 * scale }), true);
    assert.ok(m, `Aufnahme ${k}, Maßstab ${scale}, seed ${seed}`);
    const b = m!.base, n = b.length;
    assert.ok(b[n - 3].y > b[n - 4].y && b[n - 4].x < b[n - 3].x, "der kleine Abstrich bleibt sichtbar");
    assert.equal(b[n - 1].y, b[n - 2].y, "Überstrich waagerecht");
  }
});
test("recognizeRoot: automatisch (strict) bleiben Buchstaben, Ziffern und Leitungen unverändert", () => {
  const cases: Record<string, [number, number][]> = {
    r: [[0, 0], [1, 30], [2, 6], [10, 0], [18, 2]], n: [[0, 0], [1, 30], [4, 6], [14, 0], [20, 30]], v: [[0, 0], [10, 30], [20, 0], [30, 0]], y: [[0, 0], [10, 20], [20, 0], [8, 40]],
    "Γ-Leitung": [[0, 80], [0, 0], [200, 0]], "U-Leitung": [[0, 0], [0, 60], [80, 60], [80, 0]], "5": [[20, 0], [4, 0], [2, 16], [16, 18], [14, 36], [0, 36]], u: [[0, 0], [2, 28], [18, 28], [20, 0], [22, 30]],
    "Haken ✓": [[0, 20], [10, 35], [35, 0]], Stufe: [[0, 60], [60, 60], [60, 0], [160, 0]],
  };
  for (const [name, c] of Object.entries(cases)) assert.equal(recognizeRoot(pen(c), true), null, name);
});
test("rootPts: Spitze bleibt stehen, Höhe und Länge folgen dem Stift", () => {
  const base = [{ x: 0, y: 30 }, { x: 5, y: 60 }, { x: 10, y: 0 }, { x: 100, y: 0 }];
  assert.deepEqual(rootPts(base, { x: 100, y: 0 }), base);
  const big = rootPts(base, { x: 300, y: -60 });
  assert.deepEqual(big[1], base[1]); assert.equal(big[3].x, 300); assert.equal(big[2].y, -60); assert.equal(big[0].x, -5);
});
