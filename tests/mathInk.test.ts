import test from "node:test"; import assert from "node:assert/strict";
import { readFormula, readSymbol, segment, layoutFormula, sampleOf, type P } from "../src/mathInk.ts";
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
/** Handschrift nachstellen: Glyph als Polylinien (eigene Formen, nicht die Muster der App), verzerrt, geneigt und zittrig */
const G: Record<string, [number, number][][]> = {
  "0": [[[5, 0], [2, 3], [2, 7], [5, 10], [8, 7], [8, 2], [5.4, 0.2]]], "1": [[[2, 3.4], [5.4, 0], [5, 10]]], "2": [[[2, 2], [3, 0.5], [6, 0], [7.6, 2], [6.4, 5], [2, 9.6], [8.4, 9.8]]],
  "3": [[[2, 0.8], [5, 0], [7.2, 1.8], [5, 4.6], [7.8, 6.6], [6, 9.8], [2, 9.4]]], "4": [[[4.4, 0], [1.4, 6], [8.6, 6.2]], [[6.4, 3], [6, 10]]], "5": [[[3.2, 0], [2.8, 4.2], [6, 4], [7.8, 7], [5, 10], [2, 9.4]], [[3.2, 0], [8, 0.2]]],
  "6": [[[6.4, 0], [3, 3.6], [2.2, 7.6], [4.6, 10], [7.4, 8], [6, 5.6], [2.6, 7]]], "7": [[[1.6, 0.4], [8.2, 0], [4, 10]]], "8": [[[7, 1.4], [4.6, 0], [2.8, 2], [7, 6], [6.8, 9.4], [3.4, 9.6], [2.8, 7], [6.8, 3.4], [7, 1.4]]], "9": [[[7.2, 2], [4.6, 0.2], [2.8, 3], [5.4, 4.8], [7.4, 2], [6.8, 7], [5.4, 10]]],
  x: [[[1.4, 0.6], [8.4, 9.6]], [[8.6, 0.2], [1.2, 9.8]]], "+": [[[0.4, 5.2], [9.6, 4.8]], [[5.2, 0.4], [4.8, 9.6]]], "-": [[[0, 5.2], [10, 4.8]]], "=": [[[0, 3], [10, 2.8]], [[0, 7], [10, 6.8]]],
  "(": [[[6.4, 0], [4, 3.4], [4, 6.6], [6.2, 10]]], ")": [[[3.6, 0], [6, 3.4], [6, 6.6], [3.8, 10]]], s: [[[7, 1.4], [4.4, 0.4], [3, 2.6], [7, 6.4], [6, 9.4], [2.6, 9.4]]], i: [[[5, 3.4], [5.2, 10]], [[5, 0.2], [5.2, 0.6]]], n: [[[2.2, 1.6], [2.4, 10], [2.8, 4], [5.4, 1.8], [7.4, 4.4], [7.6, 10]]],
  a: [[[7.2, 1.6], [4, 0.8], [2, 4.6], [3.4, 9], [6.6, 6.6], [7.4, 1], [7.4, 7.6], [9, 9.6]]], e: [[[1.8, 5.2], [6.8, 4.4], [6, 1], [3.4, 1], [2, 5], [3.8, 9.6], [8, 8.4]]], f: [[[7.2, 0.8], [5.4, 0.2], [4.6, 3], [4.2, 10]], [[2.2, 4.6], [7, 4.4]]],
};
type Put = [string, number, number, number, number?]; // Zeichen, x, y, Höhe, Breite
const write = (items: Put[], seed = 5, jitter = 0.35) => { const r = rng(seed), out: P[][] = []; for (const [g, x, y, h, w = h * 0.75] of items) { const sl = r() * 0.12, sx = 1 + r() * 0.16; for (const st of G[g]) { const pts: P[] = []; for (let i = 1; i < st.length; i++) for (let k = i > 1 ? 1 : 0; k <= 6; k++) { const a = st[i - 1], b = st[i], u = a[0] + ((b[0] - a[0]) * k) / 6, v = a[1] + ((b[1] - a[1]) * k) / 6; pts.push({ x: x + (u / 10) * w * sx + (1 - v / 10) * h * sl + r() * jitter, y: y + (v / 10) * h + r() * jitter }); } out.push(pts); } } return out; };
const row = (text: string, h = 30): Put[] => { let x = 0; const out: Put[] = []; for (const c of text) { if (c === " ") { x += h * 0.3; continue; } if ("-+=".includes(c)) { out.push([c, x, h * 0.28, h * 0.5, h * 0.55]); x += h * 0.85; } else { const low = "xnae".includes(c); out.push([c, x, low ? h * 0.35 : 0, low ? h * 0.65 : h, low ? h * 0.6 : h * 0.62]); x += h * 0.82; } } return out; };

test("Einzelzeichen: andere Handschrift als die Muster", () => {
  let ok = 0, all = 0; const miss: string[] = [];
  for (const g of Object.keys(G)) for (const seed of [2, 3, 4, 5]) { all++; const s = write([[g, 0, 0, 40]], seed, 1), r = g === "i" ? segment(s)[0].label : readSymbol(s)[0].label; if (r === g) ok++; else miss.push(`${g}→${r}`); }
  assert.ok(ok / all >= 0.92, `${ok}/${all}: ${miss.join(" ")}`);
});
test("Formeln mit Hochzahl, Bruch und Wurzel", () => {
  const sup = (b: Put[], g: string): Put[] => { const l = b[b.length - 1]; return [...b, [g, l[1] + 19, -8, 15]]; };
  const shift = (p: Put[], dx: number, dy = 0): Put[] => p.map(([g, x, y, h, w]) => [g, x + dx, y + dy, h, w]);
  for (const seed of [1, 2, 3, 4]) {
    assert.equal(readFormula(write([...sup(row("x"), "2"), ...shift(row("-3"), 40)], seed)).expr, "x^2-3", `x²−3, seed ${seed}`);
    assert.equal(readFormula(write(row("2x+1"), seed)).expr, "2x+1", `seed ${seed}`);
    assert.equal(readFormula(write(row("f(x)=3x-4"), seed)).expr, "3x-4", `f(x) = …, seed ${seed}`);
    assert.equal(readFormula(write(row("sin(x)"), seed)).expr, "sin(x)", `sin, seed ${seed}`);
    const frac = [...write([["1", 12, 0, 28, 18]], seed), [{ x: 0, y: 36 }, { x: 25, y: 36.4 }, { x: 50, y: 36 }], ...write([["x", 14, 44, 20]], seed)];
    assert.equal(readFormula(frac).expr, "1/x", `Bruch, seed ${seed}`);
    const root = [[[0, 18], [4, 15], [10, 34], [16, -6], [100, -7]].flatMap((p, i, a) => (i ? Array.from({ length: 6 }, (_, k) => ({ x: a[i - 1][0] + ((p[0] - a[i - 1][0]) * (k + 1)) / 6, y: a[i - 1][1] + ((p[1] - a[i - 1][1]) * (k + 1)) / 6 })) : [{ x: p[0], y: p[1] }])), ...write(shift(row("x+1"), 20), seed)];
    assert.equal(readFormula(root).expr, "sqrt(x+1)", `Wurzel, seed ${seed}`);
  }
});
test("eigene Schreibweise wird gelernt", () => {
  const odd = [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 20]].map(([x, y]) => ({ x, y }))];
  assert.equal(readSymbol(odd, [])[0].label === "k", false);
  assert.equal(segment(odd, [sampleOf("k", odd)])[0].label, "k"); assert.equal(layoutFormula(segment(odd, [sampleOf("k", odd)])), "k");
});
