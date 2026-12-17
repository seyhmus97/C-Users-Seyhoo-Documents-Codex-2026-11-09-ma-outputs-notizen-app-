import { useLayoutEffect, useRef, useState } from "react";
import { CM, drawGeo, figureValues, geoBounds, newFigure, newSolid, SOLID_NAMES, solidValues, type Draw, type Figure, type GeoData, type P2, type Solid, type SolidKind } from "./geometry";

const num = (n: number, d = 1) => n.toFixed(d).replace(".", ",");
const FACE_COLORS = ["#fbbf24", "#f87171", "#60a5fa", "#4ade80", "#c084fc", ""];

/** Eine Zeichenliste als SVG-Elemente (dieselbe Liste zeichnet auch der PDF-Export). */
const shape = (q: Draw, i: number, onFace?: (key: string) => void) => {
  const pts = (p: P2[]) => p.map((v) => `${v.x.toFixed(2)},${v.y.toFixed(2)}`).join(" ");
  if (q.t === "poly") return <polygon key={i} points={pts(q.p)} fill={q.fill} fillOpacity={q.op} stroke="none" data-face={q.key} onClick={onFace && q.key ? () => onFace(q.key!) : undefined} />;
  if (q.t === "line") return q.close ? <polygon key={i} points={pts(q.p)} fill="none" stroke={q.color} strokeWidth={q.w} strokeLinejoin="round" pointerEvents="none" /> : <polyline key={i} points={pts(q.p)} fill="none" stroke={q.color} strokeWidth={q.w} strokeDasharray={q.dash?.join(" ")} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />;
  if (q.t === "circle") return <circle key={i} cx={q.c.x} cy={q.c.y} r={q.r} fill={q.fill ?? "none"} fillOpacity={q.r > 5 ? 0.45 : 1} stroke={q.color} strokeWidth={q.w} strokeDasharray={q.dash?.join(" ")} pointerEvents={q.key ? undefined : "none"} onClick={onFace && q.key ? () => onFace(q.key!) : undefined} />;
  return <text key={i} x={q.at.x} y={q.at.y} fontSize={q.size} fill={q.color} textAnchor="middle" fontWeight="700" paintOrder="stroke" stroke="#fff" strokeWidth="3" strokeLinejoin="round" pointerEvents="none">{q.s}</text>;
};

/**
 * Geometrie-Objekt direkt auf dem Papier (ohne Fensterrahmen). Ausgewählt: Körper mit einem Finger/Stift drehen, mit zwei
 * Fingern vergrößern, Flächen antippen = färben; Figur: Ecken ziehen. Das Bedienfeld steht darunter und verdeckt nichts Gezeichnetes.
 * Während einer Geste ändert sich nur der lokale Stand (flüssig); gespeichert wird beim Loslassen (onChange = ein Rückgängig-Schritt).
 */
export default function GeoObject({ data, zoom, active, editable, onActivate, onChange, onMoveStart, onDelete, onCopy }: {
  data: GeoData; zoom: number; active: boolean; editable: boolean; onActivate: (on: boolean) => void; onChange: (d: GeoData) => void; onMoveStart: (e: React.PointerEvent) => void; onDelete: () => void; onCopy: () => void;
}) {
  const [live, setLive] = useState<GeoData | null>(null), g = live ?? data;
  const [paint, setPaint] = useState(FACE_COLORS[0]);
  const ptrs = useRef(new Map<number, P2>()), start = useRef<null | { x: number; y: number; d: GeoData; dist: number; moved: boolean }>(null), latest = useRef<GeoData | null>(null);
  const svg = useRef<SVGSVGElement | null>(null);
  const put = (d: GeoData) => { latest.current = d; setLive(d); }, commit = () => { const d = latest.current; latest.current = null; setLive(null); if (d) onChange(d); };
  const set = (patch: Partial<Solid> | Partial<Figure>) => onChange({ ...data, ...patch } as GeoData);
  const drawing = drawGeo(g), b = geoBounds(drawing), pad = 14;
  // Rahmen: Mittelpunkt des Objekts bleibt beim Drehen und Aufklappen an derselben Stelle des Blatts
  const x0 = Math.min(b.x0, -30) - pad, y0 = Math.min(b.y0, -30) - pad, w = Math.max(b.x1, 30) + pad - x0, h = Math.max(b.y1, 30) + pad - y0;
  // Bedienfeld: bleibt beim Ziehen eines Reglers an seiner Stelle (rückt höchstens nach unten) und immer im sichtbaren Bereich
  const low = useRef(0), panel = useRef<HTMLDivElement | null>(null), [shift, setShift] = useState(0);
  low.current = active ? Math.max(low.current, (y0 + h) * zoom) : 0;
  useLayoutEffect(() => {
    const el = panel.current, area = el?.closest("[data-note-scroller], .overflow-auto")?.getBoundingClientRect(); if (!active || !el) return;
    const q = el.getBoundingClientRect(), l = (area?.left ?? 0) + 8, rr = (area?.right ?? window.innerWidth) - 8, left = q.left - shift;
    const want = left < l ? l - left : left + q.width > rr ? rr - left - q.width : 0; if (Math.abs(want - shift) > 1) setShift(want);
  }, [active, zoom, shift, data.kind]);
  const solid = g.kind !== "figur";
  const face = (key: string) => { if (!active || !editable || start.current?.moved) return; if (data.kind === "figur") { onChange({ ...data, fill: paint || undefined }); return; } const colors = { ...data.colors }; if (!paint || colors[key] === paint) delete colors[key]; else colors[key] = paint; onChange({ ...data, colors }); };

  const down = (e: React.PointerEvent) => {
    if (!active || !editable) return;
    e.stopPropagation();
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [p, q] = [...ptrs.current.values()];
    start.current = { x: e.clientX, y: e.clientY, d: latest.current ?? data, dist: q ? Math.hypot(p.x - q.x, p.y - q.y) : 0, moved: !!q };
  };
  const move = (e: React.PointerEvent) => {
    const s = start.current; if (!s || !ptrs.current.has(e.pointerId)) return;
    e.stopPropagation(); ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [p, q] = [...ptrs.current.values()];
    if (q && s.dist) { // zwei Finger: Größe
      const k = Math.hypot(p.x - q.x, p.y - q.y) / s.dist;
      if (s.d.kind === "figur") put({ ...s.d, pts: s.d.pts.map((v) => ({ x: v.x * k, y: v.y * k })) }); else put({ ...s.d, scale: Math.min(4, Math.max(0.3, s.d.scale * k)) });
      return;
    }
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.moved) { if (Math.hypot(dx, dy) < 5) return; s.moved = true; try { svg.current?.setPointerCapture(e.pointerId); } catch { /* ohne Capture */ } }
    if (s.d.kind !== "figur") put({ ...s.d, yaw: s.d.yaw - dx * 0.011, pitch: Math.max(-1.55, Math.min(1.55, s.d.pitch + dy * 0.011)) });
  };
  const up = (e: React.PointerEvent) => {
    if (!ptrs.current.delete(e.pointerId)) return;
    e.stopPropagation();
    if (!ptrs.current.size) { if (latest.current) commit(); const s = start.current; window.setTimeout(() => { if (start.current === s) start.current = null; }, 0); }
  };
  const corner = (e: React.PointerEvent, i: number) => {
    if (data.kind !== "figur" || !editable) return;
    e.stopPropagation(); e.preventDefault();
    const fig = data, cx = e.clientX, cy = e.clientY, o = fig.pts[i];
    const mv = (ev: PointerEvent) => {
      let q = { x: o.x + (ev.clientX - cx) / zoom, y: o.y + (ev.clientY - cy) / zoom };
      const n = fig.pts.length, a = fig.pts[(i - 1 + n) % n], c = fig.pts[(i + 1) % n]; // rastet nahe 90° exakt ein (Thaleskreis)
      const m = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, r = Math.hypot(a.x - c.x, a.y - c.y) / 2, d = Math.hypot(q.x - m.x, q.y - m.y);
      if (d > 1 && Math.abs(d - r) * zoom < 6) q = { x: m.x + ((q.x - m.x) * r) / d, y: m.y + ((q.y - m.y) * r) / d };
      put({ ...fig, pts: fig.pts.map((v, k) => (k === i ? q : v)) });
    };
    const end = () => { window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerup", end, true); window.removeEventListener("pointercancel", end, true); commit(); };
    window.addEventListener("pointermove", mv, true); window.addEventListener("pointerup", end, true); window.addEventListener("pointercancel", end, true);
  };
  const slide = (label: string, value: number, min: number, max: number, step: number, text: string, patch: (v: number) => Partial<Solid> | Partial<Figure>) => <label className="xnts-geo__slide" key={label}><b>{label}</b>
    <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onPointerDown={(e) => e.stopPropagation()} onChange={(e) => put({ ...data, ...patch(+e.target.value) } as GeoData)} onPointerUp={commit} onPointerCancel={commit} onTouchEnd={commit} onKeyUp={commit} onBlur={() => { if (latest.current) commit(); }} /><output>{text}</output></label>;
  const toggle = (label: string, on: boolean, click: () => void) => <button type="button" key={label} aria-pressed={on} className={on ? "is-on" : ""} onClick={click}>{label}</button>;

  const convert = (kind: SolidKind) => { // Maße behalten, wo es geht
    if (data.kind === "figur") { const p = data.pts.map((q) => ({ x: q.x / CM, y: q.y / CM })), c = { x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length }, v = figureValues(data.pts); onChange({ ...newSolid(kind), a: Math.max(1, Math.round(Math.sqrt(v.A) * 10) / 10), h: Math.max(2, Math.round(Math.sqrt(v.A) * 12) / 10), n: p.length, base: p.map((q) => ({ x: q.x - c.x, y: q.y - c.y })) }); }
    else onChange({ ...newSolid(kind), a: data.a, h: data.h, yaw: data.yaw, pitch: data.pitch, scale: data.scale, ...(kind === data.kind ? { b: data.b } : {}) });
  };
  const info = (() => { if (g.kind === "figur") { const v = figureValues(g.pts); return `A = ${num(v.A)} cm² · U = ${num(v.U)} cm`; } const v = solidValues(g); return `V = ${num(v.V)} cm³ · O = ${num(v.O)} cm²`; })();

  return <div className={"xnts-geo xnts-plot-win" + (active ? " is-active" : "")} style={{ left: x0 * zoom, top: y0 * zoom, width: w * zoom }} onPointerDown={(e) => { if (active) e.stopPropagation(); }}>
    <svg ref={svg} viewBox={`${x0} ${y0} ${w} ${h}`} width={w * zoom} height={h * zoom} style={{ pointerEvents: active ? "auto" : "none", touchAction: active ? "none" : undefined }} role="img" aria-label={g.kind === "figur" ? `Figur mit ${g.pts.length} Ecken` : SOLID_NAMES[g.kind]}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {active && solid && <rect x={x0} y={y0} width={w} height={h} fill="transparent" />}
      {drawing.map((q, i) => shape(q, i, active ? face : undefined))}
      {active && g.kind === "figur" && !g.lay && !g.fold && g.pts.map((p, i) => <g key={"c" + i} onPointerDown={(e) => corner(e, i)} style={{ cursor: "grab", touchAction: "none" }}><circle cx={p.x} cy={p.y} r={20 / zoom} fill="transparent" /><circle cx={p.x} cy={p.y} r={7.5 / zoom} fill="#fff" stroke="#5738df" strokeWidth={2.6 / zoom} /></g>)}
    </svg>
    {editable && <button type="button" className="xnts-geo__grip" title={active ? "Ziehen = verschieben · antippen = fertig" : "Antippen = bearbeiten · ziehen = verschieben"} aria-label={active ? "Geometrie fertig bearbeiten" : "Geometrie bearbeiten oder verschieben"} aria-expanded={active}
      onPointerDown={(e) => { e.stopPropagation(); const sx = e.clientX, sy = e.clientY; onMoveStart(e); const end = (ev: PointerEvent) => { window.removeEventListener("pointerup", end, true); if (ev.type === "pointerup" && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) onActivate(!active); }; window.addEventListener("pointerup", end, true); }}>✥</button>}
    {active && editable && <div ref={panel} className="xnts-geo__panel" style={{ top: low.current - y0 * zoom + 10, left: -x0 * zoom + shift }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="xnts-geo__row"><select value={data.kind === "figur" ? "figur" : data.kind} aria-label="Art des Körpers" onChange={(e) => { const v = e.target.value; if (v === "figur") onChange(newFigure(data.kind !== "figur" && data.kind !== "quader" ? Math.round(data.n) : 4)); else convert(v as SolidKind); }}>
        <option value="figur">Ebene Figur</option>{(Object.keys(SOLID_NAMES) as SolidKind[]).map((k) => <option key={k} value={k}>{SOLID_NAMES[k]}</option>)}</select>
        <span className="xnts-geo__info">{info}</span>
        <button type="button" onClick={onCopy} title="Duplizieren" aria-label="Duplizieren">⧉</button><button type="button" className="is-danger" onClick={onDelete} aria-label="Geometrie löschen" title="Löschen">✕</button></div>
      {g.kind === "figur" ? <>
        <div className="xnts-geo__row">{toggle("Winkel", g.angles, () => set({ angles: !g.angles }))}{toggle("Seiten", g.sides, () => set({ sides: !g.sides }))}
          {g.pts.length === 3 && <>{toggle("Umkreis", !!g.circum, () => set({ circum: !g.circum }))}{toggle("Inkreis", !!g.incircle, () => set({ incircle: !g.incircle }))}{toggle("Höhen", !!g.heights, () => set({ heights: !g.heights }))}</>}</div>
        {g.pts.length === 3 && slide("Winkel anlegen", g.lay ?? 0, 0, 1, 0.01, `${Math.round((g.lay ?? 0) * 100)} %`, (v) => ({ lay: v }))}
        {g.pts.length === 4 && slide("Falten (AC)", g.fold ?? 0, 0, 0.95, 0.01, `${Math.round(180 - (g.fold ?? 0) * 180)}°`, (v) => ({ fold: v }))}
        <div className="xnts-geo__row">{[3, 4, 5, 6].map((n) => toggle(`${n} Ecken`, g.pts.length === n, () => onChange({ ...newFigure(n), angles: g.angles, sides: g.sides })))}<button type="button" onClick={() => convert("prisma")}>3D: Prisma</button><button type="button" onClick={() => convert("pyramide")}>3D: Pyramide</button></div>
      </> : <>
        {g.kind !== "kugel" && slide("Aufklappen", g.open, 0, 1, 0.01, `${Math.round(g.open * 100)} %`, (v) => ({ open: v }))}
        {g.cut && slide("Schnitt: Lage", g.cut.pos, 0.02, 0.98, 0.01, `${Math.round(g.cut.pos * 100)} %`, (v) => ({ cut: { ...(data as Solid).cut!, pos: v }, open: 0 }))}
        {g.cut && slide("Schnitt: kippen", g.cut.tilt, 0, 1, 0.01, `${Math.round(g.cut.tilt * 100)} %`, (v) => ({ cut: { ...(data as Solid).cut!, tilt: v }, open: 0 }))}
        {slide(g.kind === "quader" ? "a" : g.kind === "zylinder" || g.kind === "kegel" || g.kind === "kugel" ? "Radius" : "Grundfläche", g.a, 1, 10, 0.1, g.kind === "zylinder" || g.kind === "kegel" || g.kind === "kugel" ? `${num(g.a / 2)} cm` : `${num(g.a)} cm`, (v) => { const base = data.kind !== "figur" ? data.base?.map((p) => ({ x: (p.x * v) / (data as Solid).a, y: (p.y * v) / (data as Solid).a })) : undefined; return { a: v, ...(base ? { base } : {}) }; })}
        {g.kind === "quader" && slide("b", g.b, 1, 10, 0.1, `${num(g.b)} cm`, (v) => ({ b: v }))}
        {g.kind !== "kugel" && slide("Höhe", g.h, 1, 10, 0.1, `${num(g.h)} cm`, (v) => ({ h: v }))}
        {(g.kind === "prisma" || g.kind === "pyramide") && !g.base && slide("Ecken", g.n, 3, 10, 1, String(g.n), (v) => ({ n: v }))}
        {slide("Größe", g.scale, 0.3, 4, 0.05, `${Math.round(g.scale * 100)} %`, (v) => ({ scale: v }))}
        <div className="xnts-geo__row">{toggle("Maße", g.measures !== false, () => set({ measures: g.measures === false }))}{toggle("Schnitt", !!g.cut, () => set({ cut: g.cut ? undefined : { pos: 0.5, tilt: g.kind === "quader" ? 1 : 0.4 }, open: 0 }))}{toggle("3 Ansichten", !!g.walls, () => set({ walls: !g.walls, open: 0 }))}<button type="button" onClick={() => set({ yaw: 0.55, pitch: 0.42, open: 0 })}>⟲ Ansicht</button></div>
      </>}
      <div className="xnts-geo__row" role="group" aria-label="Farbe zum Antippen einer Fläche"><span className="xnts-geo__info">Färben:</span>{FACE_COLORS.map((c) => <button type="button" key={c || "ohne"} className={"xnts-geo__color" + (paint === c ? " is-on" : "")} style={c ? { background: c } : undefined} aria-label={c ? `Farbe ${c}` : "Farbe entfernen"} aria-pressed={paint === c} onClick={() => setPaint(c)}>{c ? "" : "⌫"}</button>)}</div>
    </div>}
  </div>;
}
