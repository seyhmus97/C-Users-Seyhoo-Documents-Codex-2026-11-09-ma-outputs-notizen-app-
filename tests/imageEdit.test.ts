import test from "node:test"; import assert from "node:assert/strict";
import { pickPart, polyTouchesRect } from "../src/imageEdit.ts";
const W = 60, H = 30;
const img = (rects: [number, number, number, number][], bg = 0) => { const d = new Uint8ClampedArray(W * H * 4); for (let i = 3; i < d.length; i += 4) d[i] = bg; for (const [x, y, w, h] of rects) for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) d[(j * W + i) * 4 + 3] = 255; return d; };
const box = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const count = (m: Uint8Array) => m.reduce((a, b) => a + b, 0);
test("ganzes Zeichen, auch wenn die Schleife es knapp anschneidet – Nachbar bleibt", () => {
  const d = img([[5, 5, 8, 10], [16, 5, 8, 10]]), r = pickPart(d, W, H, box(3, 3, 11, 18))!;
  assert.equal(count(r.mask), 80); assert.equal(r.mask[10 * W + 18], 0);
  const r2 = pickPart(d, W, H, box(3, 3, 18, 18))!; assert.equal(count(r2.mask), 80, "Nachbar nur gestreift");
});
test("langer Strich: nur das Stück in der Schleife; leere Stelle: null; Foto: genau die Fläche", () => {
  const d = img([[2, 14, 56, 2]]); assert.equal(count(pickPart(d, W, H, box(20, 10, 30, 20))!.mask), 20);
  assert.equal(pickPart(d, W, H, box(20, 0, 30, 8)), null);
  assert.equal(count(pickPart(img([], 255), W, H, box(10, 10, 20, 20))!.mask), 100);
});
test("polyTouchesRect", () => { const r = { x0: 0, y0: 0, x1: 10, y1: 10 }; assert.ok(polyTouchesRect(box(5, 5, 20, 20), r)); assert.ok(polyTouchesRect(box(-5, -5, 20, 20), r)); assert.ok(!polyTouchesRect(box(11, 11, 20, 20), r)); });
