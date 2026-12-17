import test from "node:test"; import assert from "node:assert/strict";
import { detectDocument, enhance, guessSize, homography, layoutA4, orderCorners, quadAspect, warp } from "../src/docScan.ts";
const near = (a: number, b: number, e: number, m = "") => assert.ok(Math.abs(a - b) <= e, `${m} ${a} ≈ ${b}`);
/** Bild 360 × 270: dunkler Tisch, schräg liegende helle Karte mit Schrift, ein Finger am Rand */
const scene = () => {
  const w = 360, h = 270, p = new Uint8ClampedArray(w * h * 4), q = [{ x: 70, y: 60 }, { x: 280, y: 40 }, { x: 300, y: 175 }, { x: 85, y: 205 }];
  const inside = (x: number, y: number) => q.every((a, i) => { const b = q[(i + 1) % 4]; return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0; });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, on = inside(x, y), text = on && y % 14 < 3 && x % 9 < 6, finger = x > 330 && y > 100 && y < 140;
    const v = finger ? [200, 150, 120] : on ? (text ? [30, 30, 40] : [235 - x * 0.12, 232 - x * 0.12, 220 - x * 0.12]) : [70, 60, 50]; p[i] = v[0]; p[i + 1] = v[1]; p[i + 2] = v[2]; p[i + 3] = 255; }
  return { w, h, p, q };
};
test("Dokument finden: schräge Karte auf dunklem Tisch, Finger am Rand stört nicht", () => {
  const s = scene(), c = detectDocument(s.p, s.w, s.h)!;
  assert.ok(c); c.forEach((p, i) => near(Math.hypot(p.x - s.q[i].x, p.y - s.q[i].y), 0, 6, `Ecke ${i}`));
  assert.equal(guessSize(quadAspect(c)), "a4"); // 215:155 ≈ 1,39
  assert.equal(detectDocument(new Uint8ClampedArray(100 * 80 * 4).fill(128), 100, 80), null, "leeres Bild");
});
test("Entzerren: Homographie trifft die Ecken, Ergebnis ist gerade", () => {
  const q = [{ x: 10, y: 5 }, { x: 90, y: 12 }, { x: 80, y: 70 }, { x: 4, y: 60 }], m = homography(q, 200, 100);
  const map = (x: number, y: number) => { const z = m[6] * x + m[7] * y + 1; return [(m[0] * x + m[1] * y + m[2]) / z, (m[3] * x + m[4] * y + m[5]) / z]; };
  [[0, 0], [200, 0], [200, 100], [0, 100]].forEach(([x, y], i) => { const [u, v] = map(x, y); near(u, q[i].x, 1e-6); near(v, q[i].y, 1e-6); });
  const s = scene(), out = warp(s.p, s.w, s.h, s.q, 300, 200);
  const dark = (y: number) => { let c = 0; for (let x = 20; x < 280; x++) if (out[(y * 300 + x) * 4] < 120) c++; return c; };
  assert.ok(Math.max(...Array.from({ length: 200 }, (_, y) => dark(y))) > 150, "Textzeilen laufen waagerecht durch");
  assert.deepEqual(orderCorners([q[2], q[0], q[3], q[1]]), q);
});
test("Licht ausgleichen: Schatten weg, Schrift bleibt dunkel", () => {
  const w = 120, h = 80, p = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, shade = 0.55 + 0.45 * Math.min(1, Math.max(0, (x - 30) / 60)), ink = y % 10 < 2 && x % 7 < 4; const v = (ink ? 40 : 240) * shade; p[i] = v; p[i + 1] = v; p[i + 2] = v * 0.9; p[i + 3] = 255; }
  for (const mode of ["farbe", "dokument", "grau"] as const) {
    const o = enhance(p, w, h, mode), at = (x: number, y: number) => o[(y * w + x) * 4];
    const lo = mode === "farbe" ? 170 : 215; // Farbe mildert Schatten nur (Farben und Bilder bleiben), Dokument entfernt sie assert.ok(at(10, 5) > lo && at(60, 5) > lo && at(110, 5) > lo, `${mode}: Papier links (Schatten) und rechts gleich hell`); assert.ok(at(7, 0) < 110 && at(105, 0) < 110, `${mode}: Schrift dunkel`);
  }
});
test("A4-Anordnung: Ausweis vorne/hinten untereinander, A4 eigene Seite", () => {
  const p = layoutA4([{ w: 85.6, h: 53.98 }, { w: 85.6, h: 53.98 }, { w: 210, h: 297 }]);
  assert.equal(p.length, 2); assert.deepEqual(p[0].map((q) => [q.x, Math.round(q.y)]), [[10, 10], [10, 70]]); assert.ok(p[1][0].w <= 190);
});
test("Farbe: große farbige Flächen und Fotos bleiben erhalten", () => {
  const w = 400, h = 250, p = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, head = y < 45, photo = x > 30 && x < 130 && y > 70 && y < 200; const v = head ? [30, 70, 140] : photo ? [150, 140, 130] : [235, 238, 230]; p[i] = v[0]; p[i + 1] = v[1]; p[i + 2] = v[2]; p[i + 3] = 255; }
  const o = enhance(p, w, h, "farbe"), at = (x: number, y: number) => [o[(y * w + x) * 4], o[(y * w + x) * 4 + 1], o[(y * w + x) * 4 + 2]];
  const [r, g, b] = at(200, 20); assert.ok(b > r + 60 && r < 90, `Kopf bleibt blau ${r},${g},${b}`); assert.ok(at(80, 130)[0] < 200, "Foto wird nicht weiß");
});
