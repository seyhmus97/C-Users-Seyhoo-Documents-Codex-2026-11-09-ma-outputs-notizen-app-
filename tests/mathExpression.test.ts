// Prüfungen für src/mathExpression.ts – handschriftliche Schreibweisen (x², √x, sin x, |x| …).
import test from "node:test"; import assert from "node:assert/strict";
import { parseMathExpression as P, evaluateMathExpression as E, functionExpressionFromText as F, integrateMathNode as I } from "../src/mathExpression.ts";
const v = (s: string, x: number) => E(P(s), x);
test("Schreibweisen", () => {
  assert.equal(v("x²", 3), 9); assert.equal(v("x³-2x", 2), 4); assert.equal(v("√x", 16), 4); assert.equal(v("√(x+1)", 8), 3);
  assert.ok(Math.abs(v("sin x", Math.PI / 2) - 1) < 1e-9); assert.ok(Math.abs(v("xsin(x)", Math.PI / 2) - Math.PI / 2) < 1e-9);
  assert.equal(v("|x-3|", 1), 2); assert.equal(v("2x+1", 3), 7); assert.ok(Math.abs(v("e^x", 1) - Math.E) < 1e-9);
  assert.equal(v("1/x", 4), 0.25); assert.equal(v("x^-1", 2), 0.5); assert.equal(v("-x²", 3), -9); assert.equal(v("2(x-3)^2-4", 5), 4);
  assert.equal(v("ln x", Math.E), 1); assert.ok(Math.abs(v("3sin(2x)", Math.PI / 4) - 3) < 1e-9);
  assert.equal(F("f(x) = x²"), "x²");
});
test("Fehler", () => { assert.throws(() => P("x +")); assert.throws(() => P("foo(x)")); });
test("numerische Integralgrenzen", () => {
  const x2 = P("x²"), sin = P("sin(x)");
  assert.ok(Math.abs(I(x2, -1, 1) - 2 / 3) < 0.001);
  assert.ok(Math.abs(I(x2, 1, -1) + 2 / 3) < 0.001, "Grenzen vertauschen das Vorzeichen");
  assert.ok(Math.abs(I(sin, 0, Math.PI) - 2) < 0.001);
  assert.equal(I(P("1/x"), -1, 1), NaN);
});

import { convolve } from "../src/mathExpression.ts";
test("Faltung: Rechteck * Rechteck = Dreieck, Gauß * Gauß = breiterer Gauß", () => {
  const rect = (x: number) => (Math.abs(x) <= 0.5 ? 1 : 0);
  const r = convolve(rect, rect, [-2, -1, -0.5, 0, 0.5, 1], -3, 3, 1200);
  [0, 0, 0.5, 1, 0.5, 0].forEach((v, i) => assert.ok(Math.abs(r[i] - v) < 0.01, `Dreieck bei Index ${i}: ${r[i]}`));
  const gauss = (s: number) => (x: number) => Math.exp(-(x * x) / (2 * s * s)) / (s * Math.sqrt(2 * Math.PI));
  const g = convolve(gauss(1), gauss(1), [0, 1, 2], -12, 12, 1200), want = [0, 1, 2].map(gauss(Math.SQRT2));
  g.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-4, `Gauß t=${i}: ${v} vs ${want[i]}`));
  // nicht definierte Werte (√x für x < 0) zählen als 0
  assert.ok(convolve((x) => Math.sqrt(x), rect, [1], -2, 3, 600).every(Number.isFinite));
});
import { numberLiterals, paramNames, replaceLiteral } from "../src/mathExpression.ts";
import { curvePoints, niceTicks } from "../src/curvePoints.ts";
test("Regler: Buchstaben und Zahlen im Term", () => {
  const t = P("A sin(x)+B", true); assert.deepEqual(paramNames(t), ["A", "B"]); assert.equal(E(t, 0, { A: 2, B: 3 }), 3);
  assert.equal(E(P("ax^2+bx+c", true), 2, { a: 1, b: 2, c: 3 }), 11); assert.throws(() => P("ax")); assert.ok(Math.abs(E(P("2πx", true), 1) - 2 * Math.PI) < 1e-9);
  const s = "x^2 - 3", l = numberLiterals(s); assert.deepEqual(l.map((q) => q.value), [2, 3]);
  assert.equal(replaceLiteral(s, l[1], 4.5), "x^2 - 4.5"); assert.equal(replaceLiteral(s, l[1], -2), "x^2 + 2"); assert.equal(replaceLiteral("2x", numberLiterals("2x")[0], -1), "(-1)x");
  assert.equal(E(P(replaceLiteral("x^2", numberLiterals("x^2")[0], -1)), 2), 0.5);
});
test("besondere Punkte und Achsenteilung", () => {
  const q = curvePoints([(x) => x * x - 4, (x) => x - 2], -10, 10), of = (k: string) => q.filter((p) => p.kind === k);
  assert.deepEqual(of("zero").map((p) => p.x), [-2, 2, 2]); assert.deepEqual(of("min").map((p) => [p.x, p.y]), [[0, -4]]); assert.deepEqual(of("cut").map((p) => p.x), [-1, 2]);
  assert.equal(curvePoints([(x) => 1 / x], -10, 10).length, 0, "Polstelle ist keine Nullstelle");
  assert.deepEqual(niceTicks(-10, 10, 5).ticks, [-10, -5, 0, 5, 10]);
});
