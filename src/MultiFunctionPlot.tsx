import { useMemo, useRef, useState } from "react";
import { convolve, evaluateMathExpression, numberLiterals, paramNames, parseMathExpression, replaceLiteral, type MathNode } from "./mathExpression";
import { curvePoints, niceTicks } from "./curvePoints";

/** Eine Kurve der Funktionsliste: Name (f, g, h …), Term, Schalter für Ableitung und Stammfunktion, h = ausgeblendet. */
export type CurveFlags = { d: boolean; i: boolean; h?: boolean; sx?: number; sy?: number }; // sx/sy: mit dem Stift verschobene Kurve f(x − sx) + sy
export type Curve = { name: string; expression: string } & CurveFlags;

const PAD = { l: 42, r: 12, t: 12, b: 24 };
export const CURVE_COLORS = ["#5738df", "#dc2626", "#16a34a", "#c9952b", "#0891b2", "#db2777"];
const CONV_COLOR = "#0f766e", SHIFT_COLOR = "#ea580c";
const fmt = (n: number) => Number.isFinite(n) ? Number(n.toPrecision(4)).toString().replace(".", ",") : "—";

/** Liest alle Zeilen der Form „f(x) = …“ (oder g, h, …) aus einem Textfeld. */
export const curvesFromText = (text: string, flags: CurveFlags[] = []): Curve[] => {
  const out: Curve[] = [];
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*(?:([a-zA-Z])\s*\(\s*x\s*\)|(y))\s*=\s*(.+)$/);
    if (m) { const fl = flags[out.length]; out.push({ name: m[1] ?? m[2], expression: m[3].trim(), d: !!fl?.d, i: !!fl?.i, ...(fl?.h ? { h: true } : {}), ...(fl?.sx ? { sx: fl.sx } : {}), ...(fl?.sy ? { sy: fl.sy } : {}) }); }
  }
  return out;
};

type View = { x0: number; x1: number; y: [number, number] | null }; // y = null: Höhe automatisch
type Series = { key: string; label: string; color: string; dash?: string; width?: number; fn: (x: number) => number };
type Area = { key: string; color: string; fn: (x: number) => number };
type Marker = { x: number; y: number; color: string; label: string };
type Conv = { on: boolean; f: string; g: string; fCustom: string; gCustom: string; mode: "result" | "all"; split: boolean; t: number; a: string; b: string };
const DEFAULT_VIEW: View = { x0: -6, x1: 6, y: null };

const compile = (expression: string, params: Record<string, number> = {}): { fn: (x: number) => number; error: string; names: string[] } => {
  try { const tree: MathNode = parseMathExpression(expression, true); return { fn: (x) => evaluateMathExpression(tree, x, params), error: "", names: paramNames(tree) }; }
  catch (e) { return { fn: () => NaN, error: e instanceof Error ? e.message : "nicht lesbar", names: [] }; }
};
const signed = (n: number) => (n < 0 ? `− ${fmt(-n)}` : `+ ${fmt(n)}`);
/** Anzeige der Formel samt Verschiebung: f(x − 2) + 1 */
const shiftLabel = (c: Curve) => (c.sx || c.sy ? `  →  ${c.name}(x${c.sx ? ` ${signed(-c.sx)}` : ""})${c.sy ? ` ${signed(c.sy)}` : ""}` : "");

/**
 * Funktionsfenster mit mehreren Kurven in einem Koordinatensystem (eigene Farbe, Legende, einzeln ein-/ausblendbar).
 * – Im Plot: mit einem Finger/Stift ziehen = verschieben, zwei Finger = zoomen, Doppeltippen = Ansicht zurücksetzen.
 *   Antippen/Ziehen nahe einer Kurve setzt einen Punkt (x, f(x)), der der Kurve folgt.
 * – Pro Kurve: Ableitung f′ (zentrale Differenz) und Stammfunktion F(x) = ∫₀ˣ f (Trapezregel); Formel antippen = bearbeiten.
 * – Faltung f * g: (f*g)(t) = ∫ f(τ)·g(t−τ) dτ, mit t-Regler, gespiegelter/verschobener Kurve g(t−τ) und schraffierter Produktfläche.
 * Alle Zeigerereignisse bleiben im Fenster (stopPropagation) – der Stift zeichnet hier nie auf die Seite.
 */
export default function MultiFunctionPlot({ curves, params, onParams, onFlags, onClose, onEdit, onMoveStart, width = 460, height = 230 }: {
  params?: Record<string, number>; onParams?: (params: Record<string, number>) => void;
  curves: Curve[]; onFlags?: (flags: CurveFlags[]) => void; onClose?: () => void; onEdit?: (index: number, expression: string) => void;
  onMoveStart?: (e: React.PointerEvent) => void; width?: number; height?: number;
}) {
  const [view, setView] = useState<View>(DEFAULT_VIEW);
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [trace, setTrace] = useState<{ x: number; key: string } | null>(null);
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [conv, setConv] = useState<Conv>({ on: false, f: "0", g: curves.length > 1 ? "1" : "0", fCustom: "", gCustom: "", mode: "all", split: false, t: 0, a: "", b: "" });

  /* Regler: Buchstaben (a, b, A …) und Zahlen im Term. Während des Ziehens nur lokal (flüssig), gespeichert beim Loslassen. */
  const [liveParams, setLiveParams] = useState<Record<string, number> | null>(null);
  const [liveNum, setLiveNum] = useState<{ curve: number; k: number; value: number } | null>(null);
  const [liveShift, setLiveShift] = useState<{ idx: number; sx: number; sy: number } | null>(null);
  const [grab, setGrab] = useState(false); // Kurve mit dem Stift verschieben
  const [points, setPoints] = useState(false); // Nullstellen, Extrema, Schnittpunkte
  const [area, setArea] = useState<{ a: number; b: number } | null>(null); // Fläche zwischen zwei Grenzen
  const [sliders, setSliders] = useState(true);
  const vals = { ...params, ...liveParams };
  const valKey = JSON.stringify(vals);
  const terms = curves.map((c, i) => { if (liveNum?.curve !== i) return c.expression; const lit = numberLiterals(c.expression)[liveNum.k]; return lit ? replaceLiteral(c.expression, lit, liveNum.value) : c.expression; });
  const termKey = terms.join("\n");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rawFns = useMemo(() => termKey.split("\n").map((t) => compile(t, vals)), [termKey, valKey]);
  const fns = useMemo(() => rawFns.map((f, i) => { const sx = liveShift?.idx === i ? liveShift.sx : curves[i]?.sx ?? 0, sy = liveShift?.idx === i ? liveShift.sy : curves[i]?.sy ?? 0; return sx || sy ? { ...f, fn: (x: number) => f.fn(x - sx) + sy } : f; }), [rawFns, curves, liveShift]);
  const names = [...new Set(rawFns.flatMap((f) => f.names))];

  /* ───── Kurven des normalen Modus ───── */
  const baseSeries = useMemo(() => {
    const out: Series[] = [];
    curves.forEach((c, idx) => {
      if (c.h || fns[idx].error) return;
      const f = fns[idx].fn, color = CURVE_COLORS[idx % CURVE_COLORS.length];
      out.push({ key: c.name, label: `${c.name}(x)`, color, fn: f });
      if (c.d) { const h = Math.max(1e-5, (view.x1 - view.x0) * 1e-4); out.push({ key: c.name + "'", label: `${c.name}′(x)`, color, dash: "7 4", width: 2, fn: (x) => (f(x + h) - f(x - h)) / (2 * h) }); }
      if (c.i) {
        // F(x) = ∫₀ˣ f(t) dt (Trapezregel)
        const F = (x: number) => { const n = 160, dx = x / n; let s = 0; for (let k = 0; k < n; k++) { const y0 = f(k * dx), y1 = f((k + 1) * dx); if (!Number.isFinite(y0) || !Number.isFinite(y1)) return NaN; s += ((y0 + y1) / 2) * dx; } return s; };
        out.push({ key: c.name + "I", label: `${c.name.toUpperCase()}(x)`, color, dash: "1.5 5", width: 2, fn: F });
      }
    });
    return out;
  }, [curves, fns, view.x0, view.x1]);

  /* ───── Faltung ───── */
  const pick = (sel: string, custom: string) => (sel === "custom" ? { label: custom || "?", ...compile(custom || "0", vals) } : { label: curves[+sel] ? `${curves[+sel].name}` : "?", ...(fns[+sel] ?? compile("0")) });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cf = useMemo(() => (conv.on ? pick(conv.f, conv.fCustom) : null), [conv.on, conv.f, conv.fCustom, fns, curves]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cg = useMemo(() => (conv.on ? pick(conv.g, conv.gCustom) : null), [conv.on, conv.g, conv.gCustom, fns, curves]);
  const tauA = Number.isFinite(parseFloat(conv.a.replace(",", "."))) ? parseFloat(conv.a.replace(",", ".")) : view.x0;
  const tauB = Number.isFinite(parseFloat(conv.b.replace(",", "."))) ? parseFloat(conv.b.replace(",", ".")) : view.x1;
  const convResult = useMemo(() => {
    if (!cf || !cg || cf.error || cg.error || !(tauB > tauA)) return null;
    const N = 260, ts = Array.from({ length: N + 1 }, (_, k) => view.x0 + ((view.x1 - view.x0) * k) / N);
    const ys = convolve(cf.fn, cg.fn, ts, tauA, tauB, 360);
    const at = (t: number) => { const u = ((t - view.x0) / (view.x1 - view.x0)) * N, k = Math.floor(u); if (k < 0 || k >= N) return k === N ? ys[N] : NaN; return ys[k] + (ys[k + 1] - ys[k]) * (u - k); };
    return { ts, ys, at };
  }, [cf, cg, tauA, tauB, view.x0, view.x1]);
  const tVal = Math.min(view.x1, Math.max(view.x0, conv.t));
  const convNames = cf && cg ? `${cf.label} * ${cg.label}` : "f * g";
  const convParts = useMemo(() => {
    if (!conv.on || !cf || !cg || !convResult) return null;
    const res: Series = { key: "conv", label: `(${convNames})(t)`, color: CONV_COLOR, width: 3, fn: convResult.at };
    const top: Series[] = [
      { key: "cf", label: `${cf.label}(τ)`, color: CURVE_COLORS[0], fn: cf.fn },
      { key: "cg", label: `${cg.label}(τ)`, color: CURVE_COLORS[1], width: 1.6, dash: "5 4", fn: cg.fn },
      { key: "cgs", label: `${cg.label}(t−τ)`, color: SHIFT_COLOR, fn: (x) => cg.fn(tVal - x) },
    ];
    const area: Area = { key: "prod", color: CONV_COLOR, fn: (x) => { if (x < tauA || x > tauB) return NaN; const y = cf.fn(x) * cg.fn(tVal - x); return Number.isFinite(y) ? y : 0; } };
    const mark: Marker = { x: tVal, y: convResult.at(tVal), color: CONV_COLOR, label: `(${convNames})(${fmt(tVal)}) = ${fmt(convResult.at(tVal))}` };
    return { res, top, area, mark };
  }, [conv.on, cf, cg, convResult, tVal, tauA, tauB, convNames]);

  /* ───── Was in welchem Plot steht ───── */
  const plots: { key: string; series: Series[]; areas: Area[]; markers: Marker[]; h: number; main: boolean }[] = [];
  if (!convParts) plots.push({ key: "main", series: baseSeries, areas: [], markers: [], h: height, main: true });
  else if (conv.mode === "result") plots.push({ key: "main", series: [convParts.res], areas: [], markers: [convParts.mark], h: height, main: true });
  else if (!conv.split) plots.push({ key: "main", series: [...convParts.top, convParts.res], areas: [convParts.area], markers: [convParts.mark], h: height, main: true });
  else {
    plots.push({ key: "main", series: convParts.top, areas: [convParts.area], markers: [], h: Math.round(height * 0.62), main: true });
    plots.push({ key: "result", series: [convParts.res], areas: [], markers: [convParts.mark], h: Math.round(height * 0.5), main: false });
  }

  /** Abtastung, Höhe (automatisch oder gezogen) und Bildschirm-Umrechnung für einen Plot. */
  const layout = (p: (typeof plots)[number]) => {
    const N = 360, xs = Array.from({ length: N + 1 }, (_, k) => view.x0 + ((view.x1 - view.x0) * k) / N);
    const vals = p.series.map((s) => xs.map(s.fn)), avals = p.areas.map((a) => xs.map(a.fn));
    let y0 = -1, y1 = 1;
    if (p.main && view.y) [y0, y1] = view.y;
    else {
      const finite = [...vals, ...avals].flat().filter((y) => Number.isFinite(y) && Math.abs(y) < 1e7).sort((a, b) => a - b);
      if (finite.length > 1) { const q = (t: number) => finite[Math.floor((finite.length - 1) * t)]; const e = conv.on ? 0.03 : 0.12; y0 = q(e); y1 = q(1 - e); }
      if (y1 - y0 < 1e-8) { y0 -= 1; y1 += 1; }
      const m = (y1 - y0) * 0.12; y0 = Math.min(0, y0 - m); y1 = Math.max(0, y1 + m);
    }
    const W = width, H = p.h, iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b;
    const px = (x: number) => PAD.l + ((x - view.x0) / (view.x1 - view.x0)) * iw, py = (y: number) => H - PAD.b - ((y - y0) / (y1 - y0)) * ih;
    const ix = (sx: number) => view.x0 + ((sx - PAD.l) / iw) * (view.x1 - view.x0), iy = (sy: number) => y0 + ((H - PAD.b - sy) / ih) * (y1 - y0);
    const path = (v: number[]) => { let d = "", on = false; v.forEach((y, k) => { const ok = Number.isFinite(y) && Math.abs(y) < 1e7 && y >= y0 - (y1 - y0) && y <= y1 + (y1 - y0); if (!ok) { on = false; return; } d += `${on ? "L" : "M"}${px(xs[k]).toFixed(1)} ${py(y).toFixed(1)} `; on = true; }); return d; };
    const fill = (v: number[]) => { // geschlossene Fläche zwischen Kurve und Achse
      const pts = v.map((y, k) => (Number.isFinite(y) ? `${px(xs[k]).toFixed(1)} ${py(Math.max(y0, Math.min(y1, y))).toFixed(1)}` : null));
      const runs: string[] = []; let cur: string[] = [], firstX = 0, lastX = 0;
      pts.forEach((p2, k) => { if (p2) { if (!cur.length) firstX = px(xs[k]); cur.push(p2); lastX = px(xs[k]); } else if (cur.length) { runs.push(`M${firstX} ${py(0)} L${cur.join(" L")} L${lastX} ${py(0)} Z`); cur = []; } });
      if (cur.length) runs.push(`M${firstX} ${py(0)} L${cur.join(" L")} L${lastX} ${py(0)} Z`);
      return runs.join(" ");
    };
    const gx = niceTicks(view.x0, view.x1, iw / 60), gy = niceTicks(y0, y1, ih / 42);
    return { gx, gy, xs, vals, y0, y1, W, H, px, py, ix, iy, paths: vals.map(path), fills: avals.map(fill) };
  };
  const layouts = plots.map(layout);

  const marks = useMemo(() => {
    if (!points || conv.on) return [];
    const base = baseSeries.filter((q) => !q.dash), L = layouts[0], seen = (y: number) => y >= L.y0 && y <= L.y1;
    return curvePoints(base.map((q) => q.fn), view.x0, view.x1).filter((m) => seen(m.y)).slice(0, 24).map((m) => ({ ...m, color: m.kind === "cut" ? "#111827" : base[m.curve].color, tag: m.kind === "zero" ? "N" : m.kind === "max" ? "H" : m.kind === "min" ? "T" : "S" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, conv.on, baseSeries, view]);

  /* ───── Gesten im Plot ───── */
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gest = useRef<null | { mode: "pan" | "trace" | "pinch" | "shift" | "limit"; idx?: number; which?: "a" | "b"; s0?: { x: number; y: number }; v0: View & { y: [number, number] }; sx: number; sy: number; d0?: number; cx?: number; cy?: number; key?: string }>(null);
  const lastTap = useRef({ t: 0, x: 0, y: 0 });
  const local = (e: React.PointerEvent<SVGSVGElement>, L: ReturnType<typeof layout>) => { const r = e.currentTarget.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * L.W, y: ((e.clientY - r.top) / r.height) * L.H }; };
  const resolved = (L: ReturnType<typeof layout>): View & { y: [number, number] } => ({ x0: view.x0, x1: view.x1, y: [L.y0, L.y1] });
  const nearestCurve = (L: ReturnType<typeof layout>, series: Series[], p: { x: number; y: number }, reach = 16) => {
    let best: string | null = null, bd = reach;
    // echter Abstand zur Kurve (auch an steilen Stellen), nicht nur senkrecht
    for (const s of series) for (let o = -reach; o <= reach; o += 3) { const y = s.fn(L.ix(p.x + o)); if (!Number.isFinite(y)) continue; const d = Math.hypot(o, L.py(y) - p.y); if (d < bd) { bd = d; best = s.key; } }
    return best;
  };
  const handlers = (pi: number) => {
    const L = layouts[pi], P = plots[pi];
    return {
      onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => {
        e.stopPropagation(); e.preventDefault();
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ohne Capture */ }
        const p = local(e, L); ptrs.current.set(e.pointerId, p);
        if (ptrs.current.size === 2) { // zwei Finger: zoomen
          const [a, b] = [...ptrs.current.values()];
          gest.current = { mode: "pinch", v0: resolved(L), sx: 0, sy: 0, d0: Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)), cx: L.ix((a.x + b.x) / 2), cy: L.iy((a.y + b.y) / 2) };
          return;
        }
        const now = performance.now(), lt = lastTap.current;
        if (now - lt.t < 320 && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 26) { setView(DEFAULT_VIEW); setTrace(null); lastTap.current = { t: 0, x: 0, y: 0 }; gest.current = null; return; } // Doppeltippen
        lastTap.current = { t: now, x: e.clientX, y: e.clientY };
        if (area && P.main) { // Integrationsgrenze greifen
          const da = Math.abs(L.px(area.a) - p.x), db = Math.abs(L.px(area.b) - p.x);
          if (Math.min(da, db) < 18) { gest.current = { mode: "limit", which: da <= db ? "a" : "b", v0: resolved(L), sx: p.x, sy: p.y }; return; }
        }
        const hit = nearestCurve(L, P.series, p, grab ? 30 : 16);
        const gi = grab && hit ? curves.findIndex((c) => c.name === hit) : -1;
        if (gi >= 0) { setTrace(null); gest.current = { mode: "shift", idx: gi, s0: { x: curves[gi].sx ?? 0, y: curves[gi].sy ?? 0 }, v0: resolved(L), sx: p.x, sy: p.y }; if (P.main && !view.y) setView({ ...view, y: [L.y0, L.y1] }); return; } // Höhe festhalten, sonst wandert die Achse mit
        if (hit) { gest.current = { mode: "trace", v0: resolved(L), sx: p.x, sy: p.y, key: hit }; setTrace({ x: L.ix(p.x), key: hit }); }
        else gest.current = { mode: "pan", v0: resolved(L), sx: p.x, sy: p.y };
      },
      onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
        e.stopPropagation();
        const p = local(e, L);
        if (!ptrs.current.has(e.pointerId)) { setHoverX(L.ix(p.x)); return; }
        ptrs.current.set(e.pointerId, p);
        const g = gest.current; if (!g) return;
        const iw = L.W - PAD.l - PAD.r, ih = L.H - PAD.t - PAD.b;
        if (g.mode === "pinch" && ptrs.current.size >= 2) {
          const [a, b] = [...ptrs.current.values()], k = Math.min(20, Math.max(0.05, g.d0! / Math.max(8, Math.hypot(a.x - b.x, a.y - b.y))));
          const v = g.v0, cx = g.cx!, cy = g.cy!;
          setView({ x0: cx - (cx - v.x0) * k, x1: cx + (v.x1 - cx) * k, y: [cy - (cy - v.y[0]) * k, cy + (v.y[1] - cy) * k] });
        } else if (g.mode === "pan") {
          const dx = ((p.x - g.sx) / iw) * (g.v0.x1 - g.v0.x0), dy = ((p.y - g.sy) / ih) * (g.v0.y[1] - g.v0.y[0]);
          setView({ x0: g.v0.x0 - dx, x1: g.v0.x1 - dx, y: P.main ? [g.v0.y[0] + dy, g.v0.y[1] + dy] : view.y });
        } else if (g.mode === "shift") {
          const round = (v: number, step: number) => { const q = Math.round(v / step) * step; return Math.abs(v - q) < step * 0.12 ? q : v; }; // rastet sanft auf Gitterlinien ein
          const gx = niceTicks(g.v0.x0, g.v0.x1, L.W / 60), gy = niceTicks(g.v0.y[0], g.v0.y[1], L.H / 42);
          const sx = round(g.s0!.x + ((p.x - g.sx) / iw) * (g.v0.x1 - g.v0.x0), gx.step / 2), sy = round(g.s0!.y - ((p.y - g.sy) / ih) * (g.v0.y[1] - g.v0.y[0]), gy.step / 2);
          setLiveShift({ idx: g.idx!, sx: Number(sx.toPrecision(3)), sy: Number(sy.toPrecision(3)) });
        } else if (g.mode === "limit") { const t = niceTicks(g.v0.x0, g.v0.x1, L.W / 60).step / 10, v = Number((Math.round(L.ix(p.x) / t) * t).toFixed(6)); setArea((q) => (q ? { ...q, [g.which!]: v } : q)); }
        else if (g.mode === "trace") setTrace({ x: L.ix(p.x), key: g.key! });
      },
      onPointerUp: (e: React.PointerEvent<SVGSVGElement>) => { e.stopPropagation(); ptrs.current.delete(e.pointerId); endShift(); if (!ptrs.current.size) gest.current = null; else if (gest.current?.mode === "pinch") gest.current = null; },
      onPointerCancel: (e: React.PointerEvent<SVGSVGElement>) => { ptrs.current.delete(e.pointerId); endShift(); if (!ptrs.current.size) gest.current = null; },
      onPointerLeave: () => setHoverX(null),
    };
  };
  const zoom = (k: number) => setView((v) => {
    const c = (v.x0 + v.x1) / 2, h = Math.min(1e5, Math.max(1e-3, ((v.x1 - v.x0) * k) / 2));
    const L = layouts[0], y = v.y ?? [L.y0, L.y1], cy = (y[0] + y[1]) / 2, hy = Math.max(1e-6, ((y[1] - y[0]) * k) / 2);
    return { x0: c - h, x1: c + h, y: [cy - hy, cy + hy] };
  });

  const flagsOf = (patch: (c: Curve, j: number) => Partial<CurveFlags>) => curves.map((c, j) => { const n: CurveFlags = { d: c.d, i: c.i, h: c.h, sx: c.sx, sy: c.sy, ...patch(c, j) }; return { d: n.d, i: n.i, ...(n.h ? { h: true } : {}), ...(n.sx ? { sx: n.sx } : {}), ...(n.sy ? { sy: n.sy } : {}) }; });
  const endShift = () => { if (liveShift) { onFlags?.(flagsOf((_, j) => (j === liveShift.idx ? { sx: liveShift.sx, sy: liveShift.sy } : {}))); if (onFlags) setLiveShift(null); } };
  const setFlag = (idx: number, key: "d" | "i" | "h") => onFlags?.(flagsOf((c, j) => (j === idx ? { [key]: !c[key] } : {})));
  const commitEdit = () => { if (editIdx !== null && editText.trim() && onEdit) onEdit(editIdx, editText.trim()); setEditIdx(null); };

  const readout = (() => {
    const all = plots.flatMap((p) => p.series);
    if (area && baseSeries.length) { const s = baseSeries[0], n = 400, dx = (area.b - area.a) / n; let sum = 0, abs = 0; for (let k = 0; k < n; k++) { const y = (s.fn(area.a + k * dx) + s.fn(area.a + (k + 1) * dx)) / 2; sum += y * dx; abs += Math.abs(y * dx); } return `∫ ${s.label} von ${fmt(area.a)} bis ${fmt(area.b)} = ${fmt(sum)} · Fläche ${fmt(abs)}`; }
    if (liveShift) return `${curves[liveShift.idx].name}: ${fmt(liveShift.sx)} nach rechts, ${fmt(liveShift.sy)} nach oben`;
    if (grab) return "Kurve anfassen und ziehen";
    if (trace) { const s = all.find((q) => q.key === trace.key); if (s) return `${s.label.replace("(x)", "").replace("(t)", "")}: (${fmt(trace.x)} | ${fmt(s.fn(trace.x))})`; }
    if (hoverX !== null) return `x = ${fmt(hoverX)} · ` + all.slice(0, 4).map((s) => `${s.label} = ${fmt(s.fn(hoverX))}`).join(" · ");
    return "Ziehen · zwei Finger = Zoom · Kurve antippen = Punkt";
  })();

  const select = (value: string, custom: string, onSel: (v: string) => void, onCustom: (v: string) => void, label: string) => <span className="xnts-conv__pick">
    <select value={value} onChange={(e) => onSel(e.target.value)} aria-label={label}>
      {curves.map((c, i) => <option key={i} value={String(i)}>{c.name}(x) = {c.expression}</option>)}
      <option value="custom">eigene Funktion …</option>
    </select>
    {value === "custom" && <input type="text" value={custom} placeholder="z. B. exp(-x^2)" onChange={(e) => onCustom(e.target.value)} aria-label={`${label}: eigene Funktion`} />}
  </span>;

  return <section className="xnts-function-plot xnts-multi-plot" role="group" aria-label="Interaktiver Graph mehrerer Funktionen" tabIndex={-1} style={{ touchAction: "none" }}
    onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.focus({ preventScroll: true }); }} onPointerMove={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
    onKeyDown={(e) => { if (e.key === "Escape" && onClose && editIdx === null) { e.stopPropagation(); onClose(); } }}>
    <header className={onMoveStart ? "xnts-plot-drag" : undefined} title={onMoveStart ? "Am Kopf ziehen = Fenster verschieben" : undefined}
      onPointerDown={(e) => { if ((e.target as HTMLElement).closest("button, input, select, label")) return; e.stopPropagation(); onMoveStart?.(e); }}>
      {onMoveStart && <span className="xnts-plot-drag__grip" aria-hidden="true">⠿</span>}
      <strong>{convParts ? `Faltung ${convNames}` : curves.map((c) => c.name + "(x)").join(", ")}</strong>
      <span className="xnts-function-plot__readout">{readout}</span>
      <div className="xnts-function-plot__controls">
        <button type="button" onClick={() => zoom(0.65)} aria-label="Graph vergrößern">＋</button>
        <button type="button" onClick={() => zoom(1.55)} aria-label="Graph verkleinern">−</button>
        <button type="button" onClick={() => { setView(DEFAULT_VIEW); setTrace(null); }} aria-label="Ansicht zurücksetzen">⟲</button>
        {onFlags && <button type="button" className={grab ? "is-on" : ""} aria-pressed={grab} onClick={() => setGrab((v) => !v)} title="Kurve mit Stift oder Finger verschieben" aria-label="Kurve verschieben">✥</button>}
        <button type="button" className={points ? "is-on" : ""} aria-pressed={points} onClick={() => setPoints((v) => !v)} title="Nullstellen (N, Punkt antippen zeigt den Wert), Hoch- und Tiefpunkte (H, T), Schnittpunkte (S)" aria-label="Besondere Punkte zeigen">◉</button>
        <button type="button" className={area ? "is-on" : ""} aria-pressed={!!area} onClick={() => setArea((q) => (q ? null : { a: 0, b: Number(((view.x1 - view.x0) / 8 + Math.max(0, view.x0)).toPrecision(2)) }))} title="Fläche unter der ersten Kurve – Grenzen a und b ziehen" aria-label="Fläche berechnen">∫ab</button>
        <button type="button" className={conv.on ? "is-on" : ""} aria-pressed={conv.on} onClick={() => setConv((c) => ({ ...c, on: !c.on }))} title="Faltung f * g zweier Funktionen">f∗g</button>
        {onClose && <button type="button" className="xnts-function-plot__close" onClick={onClose} aria-label="Graph schließen" title="Schließen (Esc)">✕</button>}
      </div>
    </header>
    {plots.map((P, pi) => { const L = layouts[pi], tr = trace && P.series.find((s) => s.key === trace.key), ty = tr ? tr.fn(trace.x) : NaN;
      return <svg key={P.key} viewBox={`0 0 ${L.W} ${L.H}`} width="100%" style={{ display: "block", height: L.H, touchAction: "none" }} className="xnts-function-plot__svg xnts-multi-plot__svg" role="img" aria-label={P.main ? "Graph" : "Ergebnis der Faltung"} {...handlers(pi)}>
        <defs><pattern id={`xnts-hatch-${P.key}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill={CONV_COLOR} fillOpacity=".12" /><line x1="0" y1="0" x2="0" y2="6" stroke={CONV_COLOR} strokeOpacity=".55" strokeWidth="2" /></pattern>
          <clipPath id={`xnts-clip-${P.key}`}><rect x={PAD.l} y={PAD.t} width={L.W - PAD.l - PAD.r} height={L.H - PAD.t - PAD.b} /></clipPath></defs>
        {L.gx.ticks.map((x) => <line key={`gx${x}`} x1={L.px(x)} x2={L.px(x)} y1={PAD.t} y2={L.H - PAD.b} className={x === 0 ? "xnts-function-plot__axis" : "xnts-function-plot__grid"} />)}
        {L.gy.ticks.map((y) => <line key={`gy${y}`} x1={PAD.l} x2={L.W - PAD.r} y1={L.py(y)} y2={L.py(y)} className={y === 0 ? "xnts-function-plot__axis" : "xnts-function-plot__grid"} />)}
        <g clipPath={`url(#xnts-clip-${P.key})`}>
          {P.main && area && baseSeries[0] && (() => { const n = 120, lo = Math.min(area.a, area.b), hi = Math.max(area.a, area.b), q = Array.from({ length: n + 1 }, (_, k) => lo + ((hi - lo) * k) / n).map((x) => { const y = baseSeries[0].fn(x); return `${L.px(x).toFixed(1)} ${L.py(Math.max(L.y0, Math.min(L.y1, Number.isFinite(y) ? y : 0))).toFixed(1)}`; });
            return <g><path d={`M${L.px(lo)} ${L.py(0)} L${q.join(" L")} L${L.px(hi)} ${L.py(0)} Z`} fill={baseSeries[0].color} fillOpacity=".2" />
              {([["a", area.a], ["b", area.b]] as const).map(([n2, x]) => <g key={n2}><line x1={L.px(x)} x2={L.px(x)} y1={PAD.t} y2={L.H - PAD.b} stroke={baseSeries[0].color} strokeWidth="2" /><circle cx={L.px(x)} cy={L.H - PAD.b - 10} r="9" fill="#fff" stroke={baseSeries[0].color} strokeWidth="2" /><text x={L.px(x)} y={L.H - PAD.b - 6.5} textAnchor="middle" className="xnts-multi-plot__trace">{n2}</text></g>)}</g>; })()}
          {L.fills.map((d, k) => <path key={P.areas[k].key} d={d} fill={`url(#xnts-hatch-${P.key})`} stroke="none" />)}
          {L.paths.map((d, k) => { const s = P.series[k]; return <path key={s.key} d={d} fill="none" stroke={s.color} strokeWidth={s.width ?? 2.6} strokeDasharray={s.dash} strokeLinecap="round" strokeLinejoin="round" />; })}
          {P.markers.map((m) => Number.isFinite(m.y) && <g key={m.label}><line x1={L.px(m.x)} x2={L.px(m.x)} y1={PAD.t} y2={L.H - PAD.b} className="xnts-function-plot__cursor" /><circle cx={L.px(m.x)} cy={L.py(m.y)} r="5" fill="#fff" stroke={m.color} strokeWidth="2.5" /></g>)}
          {convParts && P.main && conv.mode === "all" && <line x1={L.px(tVal)} x2={L.px(tVal)} y1={PAD.t} y2={L.H - PAD.b} stroke={SHIFT_COLOR} strokeDasharray="3 3" />}
          {hoverX !== null && !trace && <line x1={L.px(hoverX)} x2={L.px(hoverX)} y1={PAD.t} y2={L.H - PAD.b} className="xnts-function-plot__cursor" />}
          {P.main && marks.map((m, k) => { const X = L.px(m.x), Y = L.py(m.y); return <g key={`${m.kind}${k}`}><circle cx={X} cy={Y} r="4.5" fill={m.color} stroke="#fff" strokeWidth="1.5" />{!marks.slice(0, k).some((o) => Math.abs(L.px(o.x) - X) < 78 && Math.abs(L.py(o.y) + (o.kind === "min" ? 17 : -9) - Y - (m.kind === "min" ? 17 : -9)) < 13) && <text x={Math.max(PAD.l + 34, Math.min(L.W - 46, X))} y={Y + (m.kind === "min" ? 17 : -9)} textAnchor="middle" className="xnts-multi-plot__trace">{m.tag} ({fmt(m.x)} | {fmt(m.y)})</text>}</g>; })}
          {tr && Number.isFinite(ty) && <g><circle cx={L.px(trace!.x)} cy={L.py(ty)} r="5" fill="#fff" stroke={tr.color} strokeWidth="2.5" />
            <text x={Math.min(L.W - PAD.r - 4, L.px(trace!.x) + 8)} y={Math.max(PAD.t + 10, L.py(ty) - 8)} textAnchor={L.px(trace!.x) > L.W - 110 ? "end" : "start"} className="xnts-multi-plot__trace">({fmt(trace!.x)} | {fmt(ty)})</text></g>}
        </g>
        {L.gx.ticks.map((x) => <text key={`tx${x}`} x={L.px(x)} y={L.H - 8} textAnchor="middle">{fmt(x)}</text>)}
        {L.gy.ticks.map((y) => <text key={`ty${y}`} x={PAD.l - 5} y={L.py(y) + 3.5} textAnchor="end">{fmt(y)}</text>)}
      </svg>; })}
    {conv.on && <div className="xnts-conv">
      <div className="xnts-conv__row">
        <b>Faltung</b>{select(conv.f, conv.fCustom, (v) => setConv((c) => ({ ...c, f: v })), (v) => setConv((c) => ({ ...c, fCustom: v })), "Erste Funktion f")}
        <span aria-hidden="true">∗</span>{select(conv.g, conv.gCustom, (v) => setConv((c) => ({ ...c, g: v })), (v) => setConv((c) => ({ ...c, gCustom: v })), "Zweite Funktion g")}
      </div>
      <div className="xnts-conv__row">
        <span className="xnts-conv__seg" role="group" aria-label="Anzeige">
          <button type="button" aria-pressed={conv.mode === "result"} onClick={() => setConv((c) => ({ ...c, mode: "result" }))}>Nur Ergebnis</button>
          <button type="button" aria-pressed={conv.mode === "all"} onClick={() => setConv((c) => ({ ...c, mode: "all" }))}>Alle Kurven</button>
        </span>
        {conv.mode === "all" && <label><input type="checkbox" checked={conv.split} onChange={(e) => setConv((c) => ({ ...c, split: e.target.checked }))} /> 2 Plots übereinander</label>}
        <label>τ von <input type="text" inputMode="decimal" value={conv.a} placeholder={fmt(view.x0)} onChange={(e) => setConv((c) => ({ ...c, a: e.target.value }))} aria-label="Integrationsbereich von" /></label>
        <label>bis <input type="text" inputMode="decimal" value={conv.b} placeholder={fmt(view.x1)} onChange={(e) => setConv((c) => ({ ...c, b: e.target.value }))} aria-label="Integrationsbereich bis" /></label>
      </div>
      {conv.mode === "all" && <label className="xnts-conv__t">t = {fmt(tVal)}
        <input type="range" min={view.x0} max={view.x1} step={(view.x1 - view.x0) / 400} value={tVal} onChange={(e) => setConv((c) => ({ ...c, t: +e.target.value }))} onPointerDown={(e) => e.stopPropagation()} aria-label="t verschieben" /></label>}
      {(cf?.error || cg?.error) && <p className="xnts-function-plot__error">{cf?.error ? `f: ${cf.error}` : `g: ${cg!.error}`}</p>}
      {convParts && conv.mode === "all" && <small>(f∗g)(t) = ∫ f(τ)·g(t−τ) dτ · schraffiert: Produkt f(τ)·g(t−τ), seine Fläche ist der markierte Wert · {convParts.mark.label}</small>}
    </div>}
    <div className="xnts-multi-plot__legend">
      {curves.map((c, idx) => { const color = CURVE_COLORS[idx % CURVE_COLORS.length]; return <div key={idx} className="xnts-multi-plot__row">
        <button type="button" className="xnts-multi-plot__dot" style={{ background: c.h ? "transparent" : color, borderColor: color }} aria-pressed={!c.h} disabled={!onFlags}
          onClick={() => setFlag(idx, "h")} title={c.h ? `${c.name}(x) einblenden` : `${c.name}(x) ausblenden`} aria-label={c.h ? `${c.name}(x) einblenden` : `${c.name}(x) ausblenden`} />
        {editIdx === idx
          ? <input className="xnts-multi-plot__edit" autoFocus value={editText} onChange={(e) => setEditText(e.target.value)} onBlur={commitEdit} aria-label={`${c.name}(x) bearbeiten`}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") commitEdit(); if (e.key === "Escape") setEditIdx(null); }} />
          : <b role={onEdit ? "button" : undefined} tabIndex={onEdit ? 0 : undefined} className={onEdit ? "is-editable" : undefined} style={{ opacity: c.h ? 0.5 : 1 }}
            onClick={() => { if (onEdit) { setEditIdx(idx); setEditText(c.expression); } }} title={onEdit ? "Antippen = Formel bearbeiten" : undefined}>{c.name === "y" ? "y" : `${c.name}(x)`} = {terms[idx]}{shiftLabel(liveShift?.idx === idx ? { ...c, ...liveShift } : c)}</b>}
        {onFlags && <>
          {!!(c.sx || c.sy) && <button type="button" onClick={() => onFlags(flagsOf((_, j) => (j === idx ? { sx: 0, sy: 0 } : {})))} title="Verschiebung zurücksetzen">⟲ Lage</button>}
          <button type="button" aria-pressed={c.d} onClick={() => setFlag(idx, "d")} title={`Ableitung ${c.name}′(x) zeigen (gestrichelt)`}>{c.name}′ ableiten</button>
          <button type="button" aria-pressed={c.i} onClick={() => setFlag(idx, "i")} title={`Stammfunktion ${c.name.toUpperCase()}(x) = ∫₀ˣ ${c.name}(t) dt zeigen (gepunktet)`}>∫ integrieren</button>
        </>}
        {fns[idx].error && <p className="xnts-function-plot__error">{c.name}(x): {fns[idx].error}</p>}
      </div>; })}
      {(() => { // Regler: erst Buchstaben, dann Zahlen im Term
        const letters = onParams ? names.map((n) => ({ key: n, label: n, value: vals[n] ?? 1, live: (v: number) => setLiveParams({ ...liveParams, [n]: v }), done: (v: number) => { onParams({ ...params, [n]: v }); setLiveParams(null); } })) : [];
        const nums = onEdit ? curves.flatMap((c, i) => numberLiterals(c.expression).slice(0, 4).map((l, k) => ({ key: `${i}-${k}`, label: `${c.name}: ${c.expression.slice(l.at, l.at + l.len)}`, value: liveNum?.curve === i && liveNum.k === k ? liveNum.value : l.value,
          live: (v: number) => setLiveNum({ curve: i, k, value: v }), done: (v: number) => { onEdit(i, replaceLiteral(c.expression, l, v)); setLiveNum(null); } }))) : [];
        const all = [...letters, ...nums];
        if (!all.length) return null;
        return <div className="xnts-plot-sliders">
          <button type="button" className="xnts-plot-sliders__toggle" aria-expanded={sliders} onClick={() => setSliders((v) => !v)}>{sliders ? "▾" : "▸"} Regler</button>
          {sliders && all.map((q) => <PlotSlider key={q.key} label={q.label} value={q.value} onLive={q.live} onDone={q.done} />)}
        </div>; })()}
    </div>
  </section>;
}

/** Schieberegler mit Wert: Bereich wächst mit großen Zahlen; gespeichert wird beim Loslassen. */
function PlotSlider({ label, value, onLive, onDone }: { label: string; value: number; onLive: (v: number) => void; onDone: (v: number) => void }) {
  const span = useRef(Math.max(5, Math.ceil(Math.abs(value) * 2))), last = useRef(value), dirty = useRef(false);
  if (!dirty.current && Math.abs(value) > span.current) span.current = Math.ceil(Math.abs(value) * 2);
  const done = () => { if (dirty.current) { dirty.current = false; onDone(last.current); } };
  return <label className="xnts-plot-slider"><b>{label}</b>
    <input type="range" min={-span.current} max={span.current} step={span.current > 20 ? 1 : 0.1} value={value} aria-label={`Regler ${label}`} onPointerDown={(e) => e.stopPropagation()}
      onChange={(e) => { last.current = +e.target.value; dirty.current = true; onLive(last.current); }} onPointerUp={done} onPointerCancel={done} onTouchEnd={done} onKeyUp={done} onBlur={done} />
    <output>{fmt(value)}</output></label>;
}
