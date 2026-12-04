// Prüfungen für src/pageSplit.ts („Seite hier teilen“)
// Ausführen: pnpm test
import test from "node:test";
import assert from "node:assert/strict";
import { canMerge, cropOf, mergeBlocks, partOf, splitBlocks, suggestSplit, type PageBlock } from "../src/pageSplit.ts";

const page = (id: string, pageNum: number, height = 1123, gap = 16): PageBlock => ({ id, kind: "pdf", docId: "d1", pageNum, height, gap });
const tail: PageBlock = { id: "tail", kind: "blank", height: 1200, gap: 0 };

test("splitBlocks: oben behält id, unten übernimmt den Platz unter der Seite, Höhen ergeben die Seite", () => {
  const r = splitBlocks([page("a", 1, 1123, 300), page("b", 2), tail], "a", 560, "a2", 16)!;
  assert.deepEqual(r.blocks.map((b) => b.id), ["a", "a2", "b", "tail"]);
  assert.equal(r.upper.height + r.lower.height, 1123);
  assert.deepEqual(r.upper.crop, { top: 0, full: 1123 });
  assert.deepEqual(r.lower.crop, { top: 560, full: 1123 });
  assert.equal(r.upper.gap, 16); // zwischen den Hälften zunächst kein Platz
  assert.equal(r.lower.gap, 300); // der bisherige Platz unter der Seite wandert mit nach unten
  assert.equal(r.lower.pageNum, 1);
  assert.equal(partOf(r.upper), "oben");
  assert.equal(partOf(r.lower), "unten");
});

test("splitBlocks: zu nah am Rand oder kein PDF → null", () => {
  assert.equal(splitBlocks([page("a", 1)], "a", 10, "x", 16), null);
  assert.equal(splitBlocks([page("a", 1)], "a", 1120, "x", 16), null);
  assert.equal(splitBlocks([tail], "tail", 600, "x", 16), null);
});

test("splitBlocks: eine Hälfte lässt sich erneut teilen (Mitte)", () => {
  const r1 = splitBlocks([page("a", 1), tail], "a", 700, "a2", 16)!;
  const r2 = splitBlocks(r1.blocks, "a", 350, "a3", 16)!;
  assert.deepEqual(r2.blocks.map((b) => [b.id, b.height, cropOf(b).top]), [["a", 350, 0], ["a3", 350, 350], ["a2", 423, 700], ["tail", 1200, 0]]);
  assert.equal(partOf(r2.blocks[1]), "Mitte");
});

test("mergeBlocks: Teilung aufheben ergibt wieder die ganze Seite ohne Ausschnitt", () => {
  const s = splitBlocks([page("a", 1, 1123, 250), tail], "a", 500, "a2", 16)!;
  const withSpace = s.blocks.map((b) => (b.id === "a" ? { ...b, gap: 216 } : b)); // dazwischen Platz eingefügt
  assert.ok(canMerge(withSpace, 0));
  const m = mergeBlocks(withSpace, 0)!;
  assert.equal(m.offset, 500);
  assert.deepEqual(m.blocks[0], page("a", 1, 1123, 250));
  assert.equal(m.blocks.length, 2);
});

test("canMerge: verschiedene Seiten, getauschte Reihenfolge oder ungeteilte Seiten passen nicht zusammen", () => {
  assert.equal(canMerge([page("a", 1), page("b", 2)], 0), false);
  const s = splitBlocks([page("a", 1), tail], "a", 500, "a2", 16)!;
  assert.equal(canMerge([s.blocks[1], s.blocks[0]], 0), false);
  assert.equal(canMerge(s.blocks, 1), false); // untere Hälfte + freier Bereich
});

test("suggestSplit: findet den weißen Streifen zwischen zwei Folien", () => {
  const rows = new Float32Array(1000);
  for (let r = 0; r < 1000; r++) rows[r] = (r > 60 && r < 450) || (r > 560 && r < 950) ? 0.2 : 0; // Folien 60–450 und 560–950
  const s = suggestSplit(rows);
  assert.ok(Math.abs(s - 0.505) < 0.01, `Vorschlag ${s}`);
  assert.equal(suggestSplit(new Float32Array(1000).fill(0.1)), 0.5); // kein Weiß → Mitte
});

test("suggestSplit: Ränder oben und unten zählen nicht, kleine Zeilenabstände auch nicht", () => {
  const rows = new Float32Array(1000).fill(0.1);
  for (let r = 0; r < 120; r++) rows[r] = 0; // breiter weißer Kopf
  for (let r = 300; r < 303; r++) rows[r] = 0; // Zeilenabstand 3 px
  for (let r = 640; r < 680; r++) rows[r] = 0; // echte Lücke
  assert.ok(Math.abs(suggestSplit(rows) - 0.66) < 0.01);
});
