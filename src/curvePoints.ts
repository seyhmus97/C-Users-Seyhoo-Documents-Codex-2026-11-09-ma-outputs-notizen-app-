// Besondere Punkte und Achsenteilung für das Funktionsfenster. Ohne DOM – direkt testbar.
export type CurvePoint = { kind: "zero" | "max" | "min" | "cut"; x: number; y: number; curve: number };
type F = (x: number) => number;

/** „Schöne“ Achsenteilung (1, 2, 5 · 10ⁿ) mit höchstens etwa `want` Strichen. */
export const niceTicks = (a: number, b: number, want: number): { step: number; ticks: number[] } => {
  const raw = (b - a) / Math.max(2, want), p = 10 ** Math.floor(Math.log10(raw)), m = raw / p, step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p, ticks: number[] = [];
  if (!(step > 0) || !Number.isFinite(step)) return { step: 1, ticks };
  for (let k = Math.ceil(a / step - 1e-9); k * step <= b + step * 1e-9 && ticks.length < 60; k++) ticks.push(k === 0 ? 0 : Number((k * step).toPrecision(12)));
  return { step, ticks };
};

const bisect = (f: F, a: number, b: number) => { let fa = f(a); for (let i = 0; i < 60; i++) { const m = (a + b) / 2, fm = f(m); if (fm === 0) return m; if (fa > 0 !== fm > 0) b = m; else { a = m; fa = fm; } } return (a + b) / 2; };
const clean = (v: number, span: number) => { const r = Math.round(v * 1e6) / 1e6; return Math.abs(r - Math.round(r)) < span * 1e-5 ? Math.round(r) || 0 : r; };

/** Nullstellen, Hoch-/Tiefpunkte und Schnittpunkte im Bereich [a, b]. Polstellen (Vorzeichenwechsel über ∞) zählen nicht. */
export const curvePoints = (fns: F[], a: number, b: number, n = 600): CurvePoint[] => {
  const out: CurvePoint[] = [], span = b - a, dx = span / n, xs = Array.from({ length: n + 1 }, (_, k) => a + k * dx);
  const add = (p: CurvePoint) => { if (!out.some((q) => q.kind === p.kind && q.curve === p.curve && Math.abs(q.x - p.x) < dx * 1.5)) out.push(p); };
  const roots = (f: F, hit: (x: number) => void) => {
    const ys = xs.map(f);
    if (ys.every((y) => Math.abs(y) < 1e-12)) return; // überall null: keine einzelnen Punkte
    for (let k = 0; k < n; k++) {
      if (ys[k] === 0) { hit(xs[k]); continue; }
      if (!Number.isFinite(ys[k]) || !Number.isFinite(ys[k + 1]) || ys[k] > 0 === ys[k + 1] > 0 || ys[k + 1] === 0) continue;
      const x = bisect(f, xs[k], xs[k + 1]); if (Math.abs(f(x)) < Math.max(1e-6, Math.min(Math.abs(ys[k]), Math.abs(ys[k + 1])))) hit(x);
    }
    if (ys[n] === 0) hit(xs[n]);
  };
  fns.forEach((f, c) => {
    roots(f, (x) => add({ kind: "zero", x: clean(x, span), y: 0, curve: c }));
    for (let k = 1; k < n; k++) { // Extrema: lokales Maximum/Minimum, per Goldenem Schnitt verfeinert
      const l = f(xs[k - 1]), m = f(xs[k]), r = f(xs[k + 1]);
      if (![l, m, r].every(Number.isFinite)) continue;
      const up = m >= l && m > r, down = m <= l && m < r;
      if (!up && !down) continue;
      let lo = xs[k - 1], hi = xs[k + 1]; const s = up ? 1 : -1;
      for (let i = 0; i < 50; i++) { const p = lo + (hi - lo) * 0.382, q = lo + (hi - lo) * 0.618; if (s * f(p) > s * f(q)) hi = q; else lo = p; }
      const x = clean((lo + hi) / 2, span), y = f(x);
      if (Number.isFinite(y) && Math.abs(y - m) <= Math.abs(l - m) + Math.abs(r - m) + 1e-9) add({ kind: up ? "max" : "min", x, y: clean(y, 1), curve: c });
    }
  });
  for (let i = 0; i < fns.length; i++) for (let j = i + 1; j < fns.length; j++) roots((x) => fns[i](x) - fns[j](x), (x) => { const y = fns[i](x); if (Number.isFinite(y)) add({ kind: "cut", x: clean(x, span), y: clean(y, 1), curve: i }); });
  return out;
};
