// Prüfungen für das Einrasten gerader Linien (Tabellen, Rahmen) in src/lineGeometry.ts
import test from "node:test";
import assert from "node:assert/strict";
import { snapLineAngle, snapLineEnds, type LineSeg } from "../src/lineGeometry.ts";

const P = (x: number, y: number) => ({ x, y });
const close = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-9;

test("snapLineAngle: nahe 0°, 90° und 45° exakt, sonst Winkel wie gezeichnet", () => {
  assert.ok(close(snapLineAngle(P(0, 0), P(100, 4)), P(Math.hypot(100, 4), 0)), "4° → waagerecht");
  assert.ok(close(snapLineAngle(P(0, 0), P(-6, 120)), P(0, Math.hypot(6, 120))), "3° → senkrecht");
  const d = snapLineAngle(P(0, 0), P(100, 92)); assert.ok(Math.abs(d.x - d.y) < 1e-9, "43° → 45°");
  assert.deepEqual(snapLineAngle(P(0, 0), P(100, 20)), P(100, 20), "11° bleibt");
});

test("snapLineEnds: Tabellenzelle schließt sich – Enden rasten an Ecken und Linien", () => {
  const frame: LineSeg[] = [{ a: P(0, 0), b: P(200, 0) }, { a: P(0, 0), b: P(0, 100) }, { a: P(200, 0), b: P(200, 100) }];
  // Unterkante etwas zu kurz und zu lang gezogen → genau von Ecke zu Ecke
  const bottom = snapLineEnds(P(6, 100), P(193, 100), frame, 10);
  assert.deepEqual([bottom.a, bottom.b], [P(0, 100), P(200, 100)]); assert.ok(bottom.snapped);
  // Zellwand endet knapp vor dem Rahmen → genau auf der Rahmenlinie, bleibt senkrecht
  const wall = snapLineEnds(P(100, 7), P(100, 100), frame, 10);
  assert.deepEqual(wall.a, P(100, 0)); assert.equal(wall.a.x, wall.b.x);
});

test("snapLineEnds: parallele Zeilen bekommen gleiche Länge, weit Entferntes bleibt", () => {
  const rows: LineSeg[] = [{ a: P(0, 0), b: P(300, 0) }];
  const r = snapLineEnds(P(4, 60), P(306, 60), rows, 10);
  assert.deepEqual([r.a, r.b], [P(0, 60), P(300, 60)]);
  const far = snapLineEnds(P(50, 60), P(250, 60), rows, 10);
  assert.deepEqual([far.a, far.b], [P(50, 60), P(250, 60)]); assert.equal(far.snapped, false);
});

test("snapLineEnds: beim Ziehen (freeA = false) bleibt der Startpunkt", () => {
  const r = snapLineEnds(P(3, 50), P(196, 50), [{ a: P(200, 0), b: P(200, 100) }], 10, false);
  assert.deepEqual(r.a, P(3, 50)); assert.deepEqual(r.b, P(200, 50));
});

test("snapLineEnds: ein Ende an der Ecke, das andere nur an der Länge → bleibt exakt waagerecht", () => {
  const lines: LineSeg[] = [{ a: P(0, 0), b: P(300, 0) }, { a: P(0, 0), b: P(0, 70) }];
  const r = snapLineEnds(P(3, 72), P(304, 72), lines, 10);
  assert.deepEqual([r.a, r.b], [P(0, 70), P(300, 70)]);
});
