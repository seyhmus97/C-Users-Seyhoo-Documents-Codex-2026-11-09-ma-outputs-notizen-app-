import { test } from "node:test";
import assert from "node:assert/strict";
import { contrastRatio, inkHalo } from "../src/inkContrast.ts";

test("Kontrast: Schwarz auf Weiß = 21, gleiche Farbe = 1", () => {
  assert.equal(Math.round(contrastRatio("#000000", "#ffffff")), 21);
  assert.equal(contrastRatio("#ffffff", "#ffffff"), 1);
});

test("Notiz: Weiß auf Weiß bekommt grauen Umriss", () => {
  assert.equal(inkHalo("#ffffff", "#ffffff", "note"), "#64748b");
  assert.equal(inkHalo("#ffffff", "#ffffff", undefined), "#64748b"); // alte Striche ohne Modus = Notiz
});

test("Notiz: Schwarz auf dunklem Papier bekommt hellen Umriss", () => {
  assert.equal(inkHalo("#111111", "#111827", "note"), "#cbd5e1");
  assert.equal(inkHalo("#1f2937", "#111827", "note"), "#cbd5e1");
});

test("Notiz: gut sichtbare Farben bleiben ohne Umriss", () => {
  for (const ink of ["#1f2937", "#2563eb", "#dc2626", "#16a34a", "#f59e0b", "#9333ea", "#0891b2"]) assert.equal(inkHalo(ink, "#ffffff", "note"), null, ink);
  assert.equal(inkHalo("#ffffff", "#111827", "note"), null);
});

test("Zeichnen: nie ein Umriss, auch nicht Weiß auf Weiß", () => {
  assert.equal(inkHalo("#ffffff", "#ffffff", "art"), null);
  assert.equal(inkHalo("#111111", "#111827", "art"), null);
});
