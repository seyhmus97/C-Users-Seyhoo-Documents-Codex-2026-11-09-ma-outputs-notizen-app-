import test from "node:test"; import assert from "node:assert/strict";
import { circumcircle, drawGeo, geoBounds, guessGeo, incircle, innerAngles, newFigure, newSolid, roundedAngles, section, solidFaces, solidValues, unfold, type Solid, type SolidKind, type V3 } from "../src/geometry.ts";
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);
test("Aufklappen: flaches Netz liegt in einer Ebene, Flächen behalten ihre Größe und überdecken sich nicht", () => {
  for (const s of [newSolid("quader"), { ...newSolid("quader"), a: 4, b: 2, h: 3 }, newSolid("prisma"), { ...newSolid("prisma"), n: 6 }, newSolid("pyramide"), { ...newSolid("pyramide"), n: 5 }, newSolid("zylinder"), newSolid("kegel")] as Solid[]) {
    const f = solidFaces(s), flat = unfold(f, 1), A = (p: V3[]) => { let x = 0, y = 0, z = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; x += a[1] * b[2] - a[2] * b[1]; y += a[2] * b[0] - a[0] * b[2]; z += a[0] * b[1] - a[1] * b[0]; }); return [x / 2, y / 2, z / 2]; };
    const n0 = A(flat[f.findIndex((q) => q.parent < 0)]), l0 = Math.hypot(...n0);
    flat.forEach((p, i) => { const n = A(p), l = Math.hypot(...n); near(l, Math.hypot(...A(f[i].p)), 1e-6); near((n[0] * n0[0] + n[1] * n0[1] + n[2] * n0[2]) / l / l0, 1, 1e-6); });
    const c = flat.map((p) => [0, 1, 2].map((k) => p.reduce((q, v) => q + v[k], 0) / p.length)); // Mittelpunkte verschieden
    for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) assert.ok(Math.hypot(c[i][0] - c[j][0], c[i][1] - c[j][1], c[i][2] - c[j][2]) > 0.05, s.kind);
    unfold(f, 0).forEach((p, i) => p.forEach((v, k) => v.forEach((q, m) => near(q, f[i].p[k][m]))));
  }
});
test("Volumen und Oberfläche", () => {
  const q = solidValues({ ...newSolid("quader"), a: 2, b: 3, h: 4 }); near(q.V, 24); near(q.O, 52);
  const k = solidValues({ ...newSolid("kugel"), a: 2 }); near(k.V, (4 / 3) * Math.PI); const z = solidValues({ ...newSolid("zylinder"), a: 2, h: 3 }); near(z.V, 3 * Math.PI); near(z.O, 8 * Math.PI);
  const p = solidValues({ ...newSolid("pyramide"), a: 2 * Math.SQRT2, h: 3, n: 4 }); near(p.V, 12 / 3 * 1, 1e-6);
});
test("Dreieck: Winkelsumme, Umkreis, Inkreis – in beiden Umlaufrichtungen", () => {
  const t = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 0, y: 4 }]; for (const p of [t, [...t].reverse()]) { near(innerAngles(p).reduce((a, b) => a + b), 180); assert.equal(roundedAngles(p).reduce((a, b) => a + b), 180); near(circumcircle(p)!.r, 2.5); near(incircle(p).r, 1); }
  const dent = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 4 }]; near(innerAngles(dent).reduce((a, b) => a + b), 360); assert.ok(innerAngles(dent)[2] > 180);
});
test("Zeichenliste ohne ungültige Zahlen", () => {
  for (const k of ["quader", "prisma", "pyramide", "zylinder", "kegel", "kugel"] as SolidKind[]) for (const open of [0, 0.4, 1]) { const b = geoBounds(drawGeo({ ...newSolid(k), open })); assert.ok(Object.values(b).every(Number.isFinite), k); }
  for (const lay of [0, 0.5, 1]) assert.ok(Object.values(geoBounds(drawGeo({ ...newFigure(3), lay, circum: true, incircle: true, heights: true }))).every(Number.isFinite));
});
test("Skizze deuten", () => {
  const L = (...c: [number, number][]) => { const p = c.map(([x, y]) => ({ x, y })); return { closed: false, round: false, corners: p, box: box(p) }; }, box = (p: { x: number; y: number }[]) => ({ x0: Math.min(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), x1: Math.max(...p.map((q) => q.x)), y1: Math.max(...p.map((q) => q.y)) });
  const C = (...c: [number, number][]) => ({ ...L(...c), closed: true }), O = (x: number, y: number, rx: number, ry: number) => ({ closed: true, round: true, corners: [], box: { x0: x - rx, y0: y - ry, x1: x + rx, y1: y + ry } });
  const kind = (p: Parameters<typeof guessGeo>[0]) => guessGeo(p)?.data.kind;
  assert.equal(kind([C([0, 40], [80, 40], [80, 120], [0, 120]), C([30, 0], [110, 0], [110, 80], [30, 80]), L([0, 40], [30, 0]), L([80, 40], [110, 0]), L([80, 120], [110, 80])]), "quader");
  assert.equal(kind([C([0, 100], [80, 100], [40, 0]), L([80, 100], [110, 70], [40, 0])]), "pyramide");
  assert.equal(kind([O(50, 10, 40, 10), O(50, 110, 40, 10), L([10, 10], [10, 110]), L([90, 10], [90, 110])]), "zylinder");
  assert.equal(kind([O(50, 110, 40, 10), L([10, 110], [50, 0]), L([50, 0], [90, 110])]), "kegel"); assert.equal(kind([O(50, 50, 40, 41)]), "kugel");
  assert.equal(kind([C([0, 100], [80, 100], [40, 0])]), "figur"); assert.equal(guessGeo([L([0, 0], [5, 5])]), null);
});
test("Würfel von schräg oben: Deckel sichtbar, Boden verdeckt", () => {
  const d = drawGeo(newSolid("quader")).filter((q) => q.t === "poly"); // zuletzt gezeichnet = vorne
  const keys = d.map((q) => (q.t === "poly" ? q.key : "")); assert.ok(keys.indexOf("deckel") >= 3, keys.join()); assert.ok(keys.indexOf("boden") < 3);
});
test("Schnitt: Würfel über Eck = regelmäßiges Sechseck, waagerecht = Quadrat, Kugelmitte = Großkreis", () => {
  const c = { ...newSolid("quader"), a: 2, b: 2, h: 2 }, hex = section(c, { pos: 0.5, tilt: 1 })!; assert.equal(hex.p.length, 6); near(hex.A, (3 * Math.sqrt(3) / 2) * 2, 1e-6);
  const sq = section(c, { pos: 0.3, tilt: 0 })!; assert.equal(sq.p.length, 4); near(sq.A, 4); assert.equal(section(c, { pos: 0.1, tilt: 1 })!.p.length, 3);
  near(section({ ...newSolid("kugel"), a: 2 }, { pos: 0.5, tilt: 0.7 })!.A, Math.PI, 0.02);
  for (const k of ["quader", "prisma", "pyramide", "zylinder", "kegel", "kugel"] as SolidKind[]) assert.ok(Object.values(geoBounds(drawGeo({ ...newSolid(k), cut: { pos: 0.5, tilt: 0.5 }, walls: true }))).every(Number.isFinite), k);
  assert.ok(Object.values(geoBounds(drawGeo({ ...newFigure(4), fold: 0.5 }))).every(Number.isFinite));
});
