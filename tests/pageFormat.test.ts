import { test } from "node:test";
import assert from "node:assert/strict";
import { exportScale, formatMm, isFormat, pageHeightUnits } from "../src/pageFormat.ts";

test("A4 hoch bleibt bei 1123 Einheiten (ältere Notizen unverändert)", () => {
  assert.equal(pageHeightUnits(undefined), 1123);
  assert.equal(pageHeightUnits({ size: "A4", orient: "hoch" }), 1123);
  assert.equal(exportScale(undefined), 1);
});

test("Querformat: Seitenhöhe = Breite × 210/297", () => {
  assert.equal(pageHeightUnits({ size: "A4", orient: "quer" }), Math.round((794 * 210) / 297));
  assert.deepEqual(formatMm({ size: "A4", orient: "quer" }), [297, 210]);
});

test("A3 und A5: gleiches Seitenverhältnis wie A4, nur die Exportgröße ändert sich", () => {
  assert.ok(Math.abs(pageHeightUnits({ size: "A3", orient: "hoch" }) - 1123) <= 1);
  assert.ok(Math.abs(pageHeightUnits({ size: "A5", orient: "hoch" }) - 1123) <= 5);
  assert.ok(Math.abs(exportScale({ size: "A3", orient: "hoch" }) - 297 / 210) < 1e-9);
  assert.ok(Math.abs(exportScale({ size: "A5", orient: "hoch" }) - 148 / 210) < 1e-9);
});

test("isFormat lehnt Unsinn ab", () => {
  assert.equal(isFormat({ size: "A4", orient: "hoch" }), true);
  assert.equal(isFormat({ size: "B9", orient: "hoch" }), false);
  assert.equal(isFormat(null), false);
});

import { pageHeightUnits as PH, exportScale as ES } from "../src/pageFormat.ts";
test("Karteikarten und weitere Formate", () => {
  assert.equal(PH({ size: "A6", orient: "hoch" }), Math.round(794 * 148 / 105)); assert.equal(PH({ size: "A7", orient: "quer" }), Math.round(794 * 74 / 105));
  assert.ok(Math.abs(ES({ size: "Karte5x8", orient: "quer" }) - 203.2 / 210) < 1e-9); assert.equal(PH({ size: "Legal", orient: "hoch" }), Math.round(794 * 355.6 / 215.9));
});
