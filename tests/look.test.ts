import test from "node:test";
import assert from "node:assert/strict";
import { LOOKS, effectiveLook } from "../src/look.ts";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("Jedes Thema: Schrift gut lesbar (4,5:1), weißes Symbol auf der Akzentfarbe erkennbar (3:1)", () => {
  for (const l of LOOKS) {
    assert.ok(contrast(rgb(l.ink), rgb(l.bg)) >= 4.5, `${l.name}: Schrift auf Hintergrund`);
    assert.ok(contrast([255, 255, 255], rgb(l.accent)) >= 3, `${l.name}: Weiß auf Akzent`);
    if (!l.tint) continue;
    const tint = l.tint.split(",").map(Number);
    for (const [was, farbe] of [["Schrift", l.ink], ["Nebentext", l.muted!]]) for (const [wo, flaeche] of [["Fenster", tint], ["Hintergrund", rgb(l.bg)]] as const)
      assert.ok(contrast(rgb(farbe), flaeche) >= 4.5, `${l.name}: ${was} auf ${wo}`);
  }
});

test("Glas auch bei geringster Tönung: Symbole bleiben lesbar (4,5:1), auch wo der Verlauf die Akzentfarbe zeigt (3:1)", () => {
  for (const l of LOOKS.filter((x) => x.tint)) {
    const tint = l.tint!.split(",").map(Number), a = 0.15, mix = (x: number[], y: number[], t: number) => x.map((v, i) => v * t + y[i] * (1 - t));
    const verlauf = mix(rgb(l.accent), rgb(l.bg), 0.42);
    assert.ok(contrast(rgb(l.ink), mix(tint, rgb(l.bg), a)) >= 4.5, l.name);
    assert.ok(contrast(rgb(l.ink), mix(tint, verlauf, a)) >= 3, `${l.name} im Verlauf`);
  }
});

test("Hell/Dunkel-Schalter wählt das jeweils gemerkte Thema; Kennungen sind eindeutig", () => {
  assert.equal(effectiveLook({ look: "gold", darkLook: "burgund" }, true), "burgund");
  assert.equal(effectiveLook({ look: "gold", darkLook: "burgund" }, false), "gold");
  assert.equal(new Set(LOOKS.map((l) => l.id)).size, LOOKS.length);
});
