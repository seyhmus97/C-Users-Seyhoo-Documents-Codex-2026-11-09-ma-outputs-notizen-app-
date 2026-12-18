import test from "node:test";
import assert from "node:assert/strict";
import { guessTable, insertCol, insertRow, removeCol, removeRow, axisSegments } from "../src/tableInk.ts";

const line = (id: string, a: [number, number], b: [number, number], wob = 1.5) => ({ id, pts: Array.from({ length: 20 }, (_, i) => ({ x: a[0] + ((b[0] - a[0]) * i) / 19 + (i % 2 ? wob : -wob) * (a[1] === b[1] ? 0 : 1), y: a[1] + ((b[1] - a[1]) * i) / 19 + (i % 2 ? wob : -wob) * (a[0] === b[0] ? 0 : 1) })) });

test("Gitter aus einzelnen Linien: 3 Zeilen × 2 Spalten, Außenränder fehlen teils", () => {
  const s = [line("h1", [100, 100], [300, 102]), line("h2", [98, 140], [302, 139]), line("h3", [101, 180], [299, 181]), line("h4", [100, 220], [300, 221]), line("v1", [200, 98], [201, 222])];
  const g = guessTable([...s, { id: "schrift", pts: [{ x: 120, y: 120 }, { x: 130, y: 110 }, { x: 140, y: 125 }, { x: 150, y: 112 }] }])!;
  assert.ok(g, "erkannt");
  assert.equal(g.table.cols.length, 2); assert.equal(g.table.rows.length, 3);
  assert.ok(Math.abs(g.x - 100) < 4 && Math.abs(g.y - 100) < 4);
  assert.ok(!g.used.includes("schrift"), "Schrift bleibt stehen");
});

test("Rechteck in einem Zug + Mittellinie = 2 Spalten", () => {
  const rect = { id: "r", pts: [[0, 0], [200, 0], [200, 100], [0, 100], [0, 0]].flatMap(([x, y], i, a) => i ? Array.from({ length: 10 }, (_, k) => ({ x: a[i - 1][0] + ((x - a[i - 1][0]) * (k + 1)) / 10, y: a[i - 1][1] + ((y - a[i - 1][1]) * (k + 1)) / 10 })) : [{ x, y }]) };
  const g = guessTable([rect, line("v", [100, 0], [100, 100])])!;
  assert.deepEqual([g.table.cols.length, g.table.rows.length], [2, 1]);
  assert.ok(Math.abs(g.table.cols[0] - 100) < 3);
});

test("Schrift oder ein Kreis ist keine Tabelle", () => {
  const circle = { id: "c", pts: Array.from({ length: 40 }, (_, i) => ({ x: 100 + 50 * Math.cos(i / 6), y: 100 + 50 * Math.sin(i / 6) })) };
  assert.equal(axisSegments(circle.pts), null);
  assert.equal(guessTable([circle]), null);
  assert.equal(guessTable([line("h", [0, 0], [100, 0])]), null);
});

test("Zeilen und Spalten einfügen und entfernen", () => {
  let t = { cols: [80, 60], rows: [30, 30], cells: [["a", "b"], ["c", "d"]] };
  t = insertRow(t, 1); assert.deepEqual(t.cells, [["a", "b"], ["", ""], ["c", "d"]]);
  t = insertCol(t, 0); assert.deepEqual(t.cells[0], ["", "a", "b"]); assert.equal(t.cols[0], 80);
  t = removeCol(t, 0)!; t = removeRow(t, 1)!; assert.deepEqual(t.cells, [["a", "b"], ["c", "d"]]);
  assert.equal(removeRow({ cols: [1], rows: [1], cells: [[""]] }, 0), null);
});
