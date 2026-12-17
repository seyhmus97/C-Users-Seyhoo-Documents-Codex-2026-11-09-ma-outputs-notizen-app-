// Geometrie zum Anfassen: Körper (drehen, aufklappen, Flächen färben) und ebene Figuren (Ecken ziehen, Winkel, Umkreis …).
// Reine Rechnung ohne DOM – liefert Flächen, Linien und Texte, die Bildschirm (SVG) und PDF-Export (Canvas) gleich zeichnen.
export type V3 = [number, number, number];
export type P2 = { x: number; y: number };
export type SolidKind = "quader" | "prisma" | "pyramide" | "zylinder" | "kegel" | "kugel";
export type GeoData =
  | { kind: SolidKind; a: number; b: number; h: number; n: number; base?: P2[]; yaw: number; pitch: number; open: number; scale: number; colors: Record<string, string>; measures?: boolean; cut?: { pos: number; tilt: number }; walls?: boolean } // cut: ebener Schnitt (Lage 0–1, Neigung 0 = waagerecht … 1 = über Eck), walls: Dreitafelprojektion
  | { kind: "figur"; pts: P2[]; angles: boolean; sides: boolean; circum?: boolean; incircle?: boolean; heights?: boolean; lay?: number; fill?: string; fold?: number }; // fold: Viereck an der Diagonale AC falten (0–1)
export type Solid = Extract<GeoData, { kind: SolidKind }>;
export type Figure = Extract<GeoData, { kind: "figur" }>;
/** Längen in Zentimetern auf dem Blatt (794 px = 21 cm) */
export const CM = 794 / 21;
export const SOLID_NAMES: Record<SolidKind, string> = { quader: "Würfel / Quader", prisma: "Prisma", pyramide: "Pyramide", zylinder: "Zylinder", kegel: "Kegel", kugel: "Kugel" };

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const normal = (p: V3[]): V3 => { let n: V3 = [0, 0, 0]; for (let i = 0; i < p.length; i++) n = add(n, cross(p[i], p[(i + 1) % p.length])); return unit(n); };
/** Punkt um eine Achse (Punkt o, Richtung u) drehen – Rodrigues */
const turn = (p: V3, o: V3, u: V3, t: number): V3 => { const v = sub(p, o), c = Math.cos(t), s = Math.sin(t); return add(o, add(add(mul(v, c), mul(cross(u, v), s)), mul(u, dot(u, v) * (1 - c)))); };

/** Fläche eines Körpers: Ecken gegen den Uhrzeigersinn von außen; parent = Fläche, an deren Kante sie beim Aufklappen hängt; soft = Kante einer runden Fläche (nicht zeichnen) */
export type Face = { key: string; p: V3[]; parent: number; soft?: boolean };

const ring = (g: Solid): P2[] => {
  if (g.kind === "quader") return [{ x: -g.a / 2, y: -g.b / 2 }, { x: g.a / 2, y: -g.b / 2 }, { x: g.a / 2, y: g.b / 2 }, { x: -g.a / 2, y: g.b / 2 }];
  if (g.base && g.base.length > 2) { const s = area2(g.base) < 0 ? [...g.base].reverse() : g.base; return s; }
  const n = g.kind === "zylinder" || g.kind === "kegel" ? 40 : Math.max(3, Math.min(10, Math.round(g.n))), r = g.a / 2;
  return Array.from({ length: n }, (_, i) => { const t = (2 * Math.PI * i) / n - Math.PI / 2 + Math.PI / n; return { x: r * Math.cos(t), y: r * Math.sin(t) }; });
};
/** doppelte Fläche mit Vorzeichen */
const area2 = (p: P2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.y - b.x * a.y; }, 0);

/** Alle Flächen des geschlossenen Körpers (z = Höhe, Mitte im Ursprung). */
export const solidFaces = (g: Solid): Face[] => {
  if (g.kind === "kugel") return [];
  const q = ring(g), n = q.length, z0 = -g.h / 2, z1 = g.h / 2, round = g.kind === "zylinder" || g.kind === "kegel", tip = g.kind === "pyramide" || g.kind === "kegel", out: Face[] = [];
  const lo = q.map((p): V3 => [p.x, p.y, z0]), hi = q.map((p): V3 => [p.x, p.y, z1]);
  const c: V3 = [q.reduce((s, p) => s + p.x, 0) / n, q.reduce((s, p) => s + p.y, 0) / n, z1];
  const side = (i: number): V3[] => { const j = (i + 1) % n; return tip ? [lo[i], lo[j], c] : [lo[i], lo[j], hi[j], hi[i]]; };
  if (round) { // Mantel hängt als Streifen zusammen, Boden und Deckel an einem Mantelstück
    const m = n >> 1;
    for (let k = 0; k < n; k++) { const off = k === 0 ? 0 : k % 2 ? (k + 1) / 2 : -k / 2, i = (m + off + n) % n; out.push({ key: "mantel", p: side(i), parent: k === 0 ? -1 : k <= 2 ? 0 : k - 2, soft: true }); }
    out.push({ key: "boden", p: [...lo].reverse(), parent: 0 });
    if (!tip) out.push({ key: "deckel", p: hi, parent: 0 });
    return out;
  }
  out.push({ key: "boden", p: [...lo].reverse(), parent: -1 });
  for (let i = 0; i < n; i++) out.push({ key: `seite${i + 1}`, p: side(i), parent: 0 });
  if (!tip) out.push({ key: "deckel", p: hi, parent: 1 });
  return out;
};

/** Aufklappen: jede Fläche dreht sich um die gemeinsame Kante, bis alle in einer Ebene liegen (t = 0 zu, 1 = flaches Netz). */
export const unfold = (faces: Face[], t: number): V3[][] => {
  const same = (a: V3, b: V3) => Math.hypot(...sub(a, b)) < 1e-6, done: V3[][] = new Array(faces.length), moves: ((p: V3) => V3)[] = new Array(faces.length);
  const visit = (i: number): ((p: V3) => V3) => {
    if (moves[i]) return moves[i];
    const f = faces[i];
    if (f.parent < 0) return (moves[i] = (p) => p);
    const up = visit(f.parent), par = faces[f.parent];
    let e: [V3, V3] | null = null;
    for (let k = 0; k < f.p.length && !e; k++) { const a = f.p[k], b = f.p[(k + 1) % f.p.length]; if (par.p.some((x, m) => same(x, b) && same(par.p[(m + 1) % par.p.length], a))) e = [a, b]; }
    if (!e) return (moves[i] = up);
    const u = unit(sub(e[1], e[0])), n1 = normal(f.p), n0 = normal(par.p), ang = Math.atan2(dot(cross(n1, n0), u), dot(n1, n0)) * t, o = e[0];
    return (moves[i] = (p) => up(turn(p, o, u, ang)));
  };
  faces.forEach((f, i) => { const m = visit(i); done[i] = f.p.map(m); });
  return done;
};

/** Volumen und Oberfläche (cm) */
export const solidValues = (g: Solid) => {
  if (g.kind === "kugel") { const r = g.a / 2; return { V: (4 / 3) * Math.PI * r ** 3, O: 4 * Math.PI * r * r }; }
  if (g.kind === "zylinder") { const r = g.a / 2; return { V: Math.PI * r * r * g.h, O: 2 * Math.PI * r * (r + g.h) }; }
  if (g.kind === "kegel") { const r = g.a / 2; return { V: (Math.PI * r * r * g.h) / 3, O: Math.PI * r * (r + Math.hypot(r, g.h)) }; }
  const faces = solidFaces(g), A = faces.map((f) => { let n: V3 = [0, 0, 0]; f.p.forEach((p, i) => (n = add(n, cross(p, f.p[(i + 1) % f.p.length])))); return Math.hypot(...n) / 2; });
  return { V: (A[0] * g.h) / (g.kind === "pyramide" ? 3 : 1), O: A.reduce((a, b) => a + b, 0) };
};

/** Eckpunkte des Körpers (Kugel: dichtes Punktnetz) – für Schnitt und Projektionen */
const cloud = (g: Solid): V3[] => {
  if (g.kind !== "kugel") { const out: V3[] = []; for (const f of solidFaces(g)) for (const p of f.p) if (!out.some((q) => Math.hypot(...sub(p, q)) < 1e-6)) out.push(p); return out; }
  const r = g.a / 2, out: V3[] = []; for (let i = 0; i <= 12; i++) for (let k = 0; k < 24; k++) { const t = (Math.PI * i) / 12, f = (Math.PI * k) / 12; out.push([r * Math.sin(t) * Math.cos(f), r * Math.sin(t) * Math.sin(f), r * Math.cos(t)]); } return out;
};
/** Schnittfläche mit einer Ebene: Ecken im Raum, wahre Gestalt (cm, in der Ebene) und Flächeninhalt. null = Ebene trifft den Körper nicht. */
export const section = (g: Solid, cut: { pos: number; tilt: number }): { p: V3[]; flat: P2[]; A: number } | null => {
  const pts = cloud(g), ext = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k])) || 1);
  const n = unit([cut.tilt / ext[0], cut.tilt / ext[1], 1 / ext[2]]), u = unit(Math.abs(n[0]) + Math.abs(n[1]) < 1e-6 ? [1, 0, 0] : cross([0, 0, 1], n)), v = cross(n, u);
  const all = pts.map((p) => dot(p, n)), lo = g.kind === "kugel" ? -g.a / 2 : Math.min(...all), hi = g.kind === "kugel" ? g.a / 2 : Math.max(...all), d = lo + (hi - lo) * Math.min(0.995, Math.max(0.005, cut.pos));
  let hit: V3[] = [];
  if (g.kind === "kugel") { const rr = Math.sqrt(Math.max(0, (g.a / 2) ** 2 - d * d)); hit = Array.from({ length: 48 }, (_, i) => { const t = (i / 48) * 2 * Math.PI; return add(mul(n, d), add(mul(u, rr * Math.cos(t)), mul(v, rr * Math.sin(t)))); }); }
  else for (const f of solidFaces(g)) for (let k = 0; k < f.p.length; k++) {
    const a = f.p[k], b = f.p[(k + 1) % f.p.length], da = dot(a, n) - d, db = dot(b, n) - d;
    if (da > 0 === db > 0) continue;
    const q = add(a, mul(sub(b, a), da / (da - db))); if (!hit.some((w) => Math.hypot(...sub(w, q)) < 1e-5)) hit.push(q);
  }
  if (hit.length < 3) return null;
  const c = mul(hit.reduce((a, b) => add(a, b)), 1 / hit.length), q = hit.map((p) => ({ p, x: dot(sub(p, c), u), y: dot(sub(p, c), v) })).sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
  const flat = q.map((e) => ({ x: e.x, y: -e.y })); return { p: q.map((e) => e.p), flat, A: Math.abs(area2(flat)) / 2 };
};
const hull = (p: P2[]): P2[] => { const s = [...p].sort((a, b) => a.x - b.x || a.y - b.y), half = (l: P2[]) => { const o: P2[] = []; for (const q of l) { while (o.length > 1 && (o[o.length - 1].x - o[o.length - 2].x) * (q.y - o[o.length - 2].y) - (o[o.length - 1].y - o[o.length - 2].y) * (q.x - o[o.length - 2].x) <= 1e-9) o.pop(); o.push(q); } o.pop(); return o; }; return [...half(s), ...half([...s].reverse())]; };

/* ───── Zeichenliste ───── */
export type Draw =
  | { t: "poly"; p: P2[]; fill?: string; op?: number; key?: string }
  | { t: "line"; p: P2[]; color: string; w: number; dash?: number[]; close?: boolean }
  | { t: "circle"; c: P2; r: number; color: string; w: number; dash?: number[]; fill?: string; key?: string }
  | { t: "text"; at: P2; s: string; size: number; color: string };
const INK = "#1f2937", HIDDEN = "#94a3b8", SOFT = "#c7d2fe";
/** Punkt des Körpers (cm) → Bildfläche (px); z. B. auch für Beschriftungen */
/** Beim Aufklappen dreht sich der Blick mit, bis man senkrecht auf das flache Netz schaut. */
const look = (g: Solid) => {
  if (!g.open) return { yaw: g.yaw, pitch: g.pitch };
  const round = g.kind === "zylinder" || g.kind === "kegel", to = round ? Math.PI / 2 - (2 * Math.PI * 20.5) / 40 + Math.PI / 2 - Math.PI / 40 : 0, t = g.open * g.open * (3 - 2 * g.open);
  let d = to - g.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  const p1 = g.kind === "kegel" ? Math.atan2(g.a / 2, g.h) : round ? 0 : Math.PI / 2; return { yaw: g.yaw + d * t, pitch: g.pitch + (p1 - g.pitch) * t };
};
const view = (g: Solid) => { const v = look(g), cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), k = g.scale * CM; return (p: V3) => { const x = p[0] * cy - p[1] * sy, y = p[0] * sy + p[1] * cy; return { x: x * k, y: (y * sp - p[2] * cp) * k, d: y * cp + p[2] * sp }; }; };
const fmt = (n: number, d = 1) => n.toFixed(d).replace(".", ",");

const CUT = "#e11d48";
/** Dreitafelprojektion: Grundriss, Aufriss und Seitenriss auf den drei hinteren Wänden */
const drawWalls = (g: Solid, pr: ReturnType<typeof view>, out: Draw[]) => {
  const pts = cloud(g), R = Math.max(...pts.map((p) => Math.max(...p.map(Math.abs)))) * 1.0 + 0.7, o = pr([0, 0, 0]);
  const names = ["Seitenriss", "Aufriss", "Grundriss"];
  ([2, 1, 0] as const).forEach((k) => {
    const e: V3 = [0, 0, 0]; e[k] = 1; const far = pr(e).d > o.d ? -R : R, [i, j] = k === 0 ? [1, 2] : k === 1 ? [0, 2] : [0, 1], at = (x: number, y: number): V3 => { const q: V3 = [0, 0, 0]; q[k] = far; q[i] = x; q[j] = y; return q; }, P = (x: number, y: number) => { const q = pr(at(x, y)); return { x: q.x, y: q.y }; };
    out.push({ t: "poly", p: [P(-R, -R), P(R, -R), P(R, R), P(-R, R)], fill: "#f1f5f9", op: 0.75 }, { t: "line", p: [P(-R, -R), P(R, -R), P(R, R), P(-R, R)], color: "#cbd5e1", w: 1.2, close: true });
    const h = hull(pts.map((p) => ({ x: p[i], y: p[j] }))).map((q) => P(q.x, q.y)); out.push({ t: "poly", p: h, fill: "#fb7185", op: 0.55 }, { t: "line", p: h, color: CUT, w: 1.3, close: true });
    const c = P(0, k === 2 ? -R * 0.88 : R * 0.86); out.push({ t: "text", at: { x: c.x, y: c.y + 4 }, s: names[k], size: 10.5, color: "#475569" });
  });
};
/** Schnittfläche in wahrer Größe rechts neben dem Körper */
const drawTrueShape = (g: Solid, s: NonNullable<ReturnType<typeof section>>, out: Draw[]) => {
  const b = geoBounds(out), k = g.scale * CM, w = Math.max(...s.flat.map((p) => p.x)) * k, l = -Math.min(...s.flat.map((p) => p.x)) * k, p = s.flat.map((q) => ({ x: b.x1 + 26 + l + q.x * k, y: q.y * k }));
  out.push({ t: "poly", p, fill: "#fda4af", op: 0.8 }, { t: "line", p, color: CUT, w: 2, close: true }, { t: "text", at: { x: b.x1 + 26 + l + (w - l) / 2, y: Math.max(...p.map((q) => q.y)) + 18 }, s: `Schnitt: ${fmt(s.A)} cm²`, size: 12, color: CUT });
};
export const drawSolid = (g: Solid): Draw[] => {
  const pr = view(g), out: Draw[] = [], cut = g.cut && g.open < 0.001 ? section(g, g.cut) : null;
  if (g.walls && g.open < 0.001) drawWalls(g, pr, out);
  if (g.kind === "kugel") {
    const r = (g.a / 2) * g.scale * CM, col = g.colors.kugel ?? SOFT;
    out.push({ t: "circle", c: { x: 0, y: 0 }, r, color: INK, w: 2, fill: col, key: "kugel" });
    const loop = (f: (t: number) => V3) => { // Großkreise: vorne durchgezogen, hinten gestrichelt
      let run: P2[] = [], front: boolean | null = null; const flush = () => { if (run.length > 1) out.push({ t: "line", p: run, color: front ? INK : HIDDEN, w: front ? 1.4 : 1.1, ...(front ? {} : { dash: [4, 4] }) }); };
      for (let i = 0; i <= 72; i++) { const q = pr(f((i / 72) * 2 * Math.PI)), v = q.d >= 0; if (front !== null && v !== front) { run.push(q); flush(); run = []; } front = v; run.push({ x: q.x, y: q.y }); }
      flush();
    };
    const R = g.a / 2; loop((t) => [R * Math.cos(t), R * Math.sin(t), 0]); loop((t) => [R * Math.cos(t), 0, R * Math.sin(t)]);
    if (cut) { const q = cut.p.map(pr); out.push({ t: "poly", p: q, fill: "#fb7185", op: 0.6 }, { t: "line", p: q, color: CUT, w: 2, close: true }); drawTrueShape(g, cut, out); return out; }
    const e = pr([R, 0, 0]); out.push({ t: "line", p: [{ x: 0, y: 0 }, e], color: "#dc2626", w: 1.6 });
    if (g.measures !== false) out.push({ t: "text", at: { x: e.x / 2, y: e.y / 2 - 8 }, s: `r = ${fmt(R)} cm`, size: 12, color: "#dc2626" });
    return out;
  }
  const faces = solidFaces(g), pos = unfold(faces, g.open), closed = g.open < 0.001;
  let shiftX = 0, shiftY = 0;
  if (!closed) { // Netz mittig halten
    const all = pos.flat().map(pr), x = all.map((p) => p.x), y = all.map((p) => p.y); shiftX = -((Math.min(...x) + Math.max(...x)) / 2) * g.open; shiftY = -((Math.min(...y) + Math.max(...y)) / 2) * g.open;
  }
  const P = (v: V3) => { const q = pr(v); return { x: q.x + shiftX, y: q.y + shiftY, d: q.d }; };
  const items = pos.map((p, i) => { const q = p.map(P), front = area2(q) > 0; return { q, front, i, d: q.reduce((s, v) => s + v.d, 0) / q.length, f: faces[i] }; });
  const order = closed ? [...items.filter((x) => !x.front), ...items.filter((x) => x.front)] : [...items].sort((a, b) => a.d - b.d);
  const edge = new Map<string, { a: P2; b: P2; fr: boolean[]; soft: number; mid: V3 }>();
  let cutDone = false;
  const putCut = () => { if (cut && !cutDone) { cutDone = true; out.push({ t: "poly", p: cut.p.map(P), fill: "#fb7185", op: 0.85 }); } };
  for (const it of order) {
    if (closed && it.front) putCut(); // liegt im Inneren: hinter den vorderen, vor den hinteren Flächen
    const col = g.colors[it.f.key];
    out.push({ t: "poly", p: it.q, fill: col ?? SOFT, op: closed ? (it.front ? (col ? 0.78 : 0.34) : col ? 0.5 : 0.12) : col ? 0.85 : 0.5, key: it.f.key });
    if (!closed) { // offen: jede Fläche bekommt ihren Rand gleich mit (richtige Verdeckung)
      if (it.f.soft) { const p = it.q, tri = p.length === 3; out.push({ t: "line", p: [p[0], p[1]], color: INK, w: 1.8 }); if (!tri) out.push({ t: "line", p: [p[2], p[3]], color: INK, w: 1.8 }); }
      else out.push({ t: "line", p: it.q, color: INK, w: 1.8, close: true });
    }
  }
  if (!closed) { const soft = items.filter((x) => x.f.soft); if (soft.length) { const a = soft[soft.length - 1].q, b = soft[soft.length - 2].q; const last = (q: P2[], right: boolean) => (q.length === 3 ? [right ? q[1] : q[0], q[2]] : right ? [q[1], q[2]] : [q[0], q[3]]); out.push({ t: "line", p: last(a, true), color: INK, w: 1.8 }, { t: "line", p: last(b, false), color: INK, w: 1.8 }); } return out; }
  const id = (v: V3) => v.map((c) => Math.round(c * 1e4)).join(",");
  for (const it of items) for (let k = 0; k < it.f.p.length; k++) {
    const a = it.f.p[k], b = it.f.p[(k + 1) % it.f.p.length], ka = id(a), kb = id(b), key = ka < kb ? ka + "|" + kb : kb + "|" + ka, e = edge.get(key);
    if (e) { e.fr.push(it.front); if (it.f.soft) e.soft++; } else edge.set(key, { a: it.q[k], b: it.q[(k + 1) % it.q.length], fr: [it.front], soft: it.f.soft ? 1 : 0, mid: mul(add(a, b), 0.5) });
  }
  const hidden: Draw[] = [], seen: Draw[] = [];
  for (const e of edge.values()) {
    const vis = e.fr.some(Boolean), sil = vis && e.fr.some((v) => !v);
    if (e.soft === 2 && !sil) continue; // Mantellinien nur am sichtbaren Umriss
    (vis ? seen : hidden).push({ t: "line", p: [e.a, e.b], color: vis ? INK : HIDDEN, w: vis ? 2.2 : 1.4, ...(vis ? {} : { dash: e.soft ? undefined : [6, 5] }) });
  }
  out.push(...hidden, ...seen);
  if (cut) { out.push({ t: "line", p: cut.p.map(P), color: CUT, w: 2, close: true }); }
  if (g.measures !== false) {
    const lab = (v: V3, s: string, dx = 0, dy = 0) => { const q = P(v); out.push({ t: "text", at: { x: q.x + dx, y: q.y + dy }, s, size: 12, color: "#4338ca" }); };
    const q = ring(g), far = q.map((p, i) => ({ i, v: P([p.x, p.y, -g.h / 2]) }));
    if (g.kind === "quader") { // an sichtbaren Außenkanten beschriften
      const low = [0, 1, 2, 3].map((i) => { const a = q[i], b = q[(i + 1) % 4], m = P([(a.x + b.x) / 2, (a.y + b.y) / 2, -g.h / 2]); return { i, y: m.y, x: m.x }; }).sort((a, b) => b.y - a.y);
      for (const e of low.slice(0, 2)) { const a = q[e.i], b = q[(e.i + 1) % 4]; lab([(a.x + b.x) / 2, (a.y + b.y) / 2, -g.h / 2], `${e.i % 2 ? `b = ${fmt(g.b)}` : `a = ${fmt(g.a)}`}`, e.x < 0 ? -26 : 26, 14); }
      const side = far.reduce((a, b) => (b.v.x > a.v.x ? b : a)); lab([q[side.i].x, q[side.i].y, 0], `h = ${fmt(g.h)}`, 34, 0);
    } else if (g.kind === "zylinder" || g.kind === "kegel") { lab([0, 0, -g.h / 2], `r = ${fmt(g.a / 2)}`, 0, 4); const side = far.reduce((a, b) => (b.v.x > a.v.x ? b : a)); lab([q[side.i].x, q[side.i].y, g.kind === "kegel" ? -g.h / 6 : 0], `h = ${fmt(g.h)}`, 34, 0); }
    else { const side = far.reduce((a, b) => (b.v.x > a.v.x ? b : a)); lab([q[side.i].x, q[side.i].y, g.kind === "pyramide" ? -g.h / 5 : 0], `h = ${fmt(g.h)}`, 34, 0); }
  }
  if (cut) drawTrueShape(g, cut, out);
  return out;
};

/* ───── Ebene Figuren ───── */
const ANGLE_COLORS = ["#ef4444", "#22a06b", "#3b82f6", "#f59e0b", "#a855f7", "#0891b2", "#db2777", "#65a30d", "#7c3aed", "#ea580c"], NAMES = "ABCDEFGHIJ";
const side = (a: P2, b: P2) => Math.hypot(b.x - a.x, b.y - a.y);
/** Innenwinkel in Grad (auch einspringende Ecken > 180°); die Summe ist immer (n − 2) · 180° */
export const innerAngles = (p: P2[]): number[] => { const o = Math.sign(area2(p)) || 1; return p.map((v, i) => { const a = p[(i - 1 + p.length) % p.length], b = p[(i + 1) % p.length]; let t = Math.atan2(a.y - v.y, a.x - v.x) - Math.atan2(b.y - v.y, b.x - v.x); t *= o; while (t < 0) t += 2 * Math.PI; while (t >= 2 * Math.PI) t -= 2 * Math.PI; return (t * 180) / Math.PI; }); };
/** Auf ganze Grad gerundet, aber so, dass die Summe genau stimmt */
export const roundedAngles = (p: P2[]): number[] => { const a = innerAngles(p), want = (p.length - 2) * 180, f = a.map(Math.floor); let rest = Math.round(want - f.reduce((x, y) => x + y, 0)); a.map((v, i) => ({ i, r: v - f[i] })).sort((x, y) => y.r - x.r).forEach(({ i }) => { if (rest-- > 0) f[i]++; }); return f; };
export const figureValues = (p: P2[]) => ({ A: Math.abs(area2(p)) / 2 / CM / CM, U: p.reduce((s, a, i) => s + side(a, p[(i + 1) % p.length]), 0) / CM });
export const circumcircle = ([a, b, c]: P2[]) => { const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y)); if (Math.abs(d) < 1e-6) return null; const s = (p: P2) => p.x * p.x + p.y * p.y, x = (s(a) * (b.y - c.y) + s(b) * (c.y - a.y) + s(c) * (a.y - b.y)) / d, y = (s(a) * (c.x - b.x) + s(b) * (a.x - c.x) + s(c) * (b.x - a.x)) / d; return { c: { x, y }, r: Math.hypot(a.x - x, a.y - y) }; };
export const incircle = ([a, b, c]: P2[]) => { const la = side(b, c), lb = side(c, a), lc = side(a, b), u = la + lb + lc; return { c: { x: (la * a.x + lb * b.x + lc * c.x) / u, y: (la * a.y + lb * b.y + lc * c.y) / u }, r: Math.abs(area2([a, b, c])) / u }; };
const wedge = (c: P2, r: number, t0: number, sweep: number): P2[] => [c, ...Array.from({ length: 19 }, (_, k) => { const t = t0 + (sweep * k) / 18; return { x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) }; })];

/** Viereck, an der Diagonale AC aus der Ebene geklappt: Schrägbild mit dem Winkel zwischen beiden Hälften */
const drawFold = (p: P2[], fold: number, fill?: string): Draw[] => {
  const [a, b, c, d] = p, l = side(a, c) || 1, u = { x: (c.x - a.x) / l, y: (c.y - a.y) / l }, th = fold * Math.PI, out: Draw[] = [];
  const k = (d.x - a.x) * u.x + (d.y - a.y) * u.y, f = { x: a.x + u.x * k, y: a.y + u.y * k }, v = { x: d.x - f.x, y: d.y - f.y }, dist = Math.hypot(v.x, v.y);
  const S = (x: number, y: number, z = 0): P2 => ({ x: x + y * 0.25, y: y * 0.62 - z * 0.85 }), A = S(a.x, a.y), B = S(b.x, b.y), C = S(c.x, c.y), D0 = S(d.x, d.y), D = S(f.x + v.x * Math.cos(th), f.y + v.y * Math.cos(th), dist * Math.sin(th));
  out.push({ t: "poly", p: [A, B, C], fill: fill ?? SOFT, op: 0.5 }, { t: "line", p: [A, D0, C], color: HIDDEN, w: 1.3, dash: [5, 5] }, { t: "line", p: [A, B, C], color: INK, w: 2.2, close: true }, { t: "poly", p: [A, D, C], fill: "#fb7185", op: 0.7 }, { t: "line", p: [A, D, C], color: INK, w: 2.2, close: true });
  // Winkel am Fußpunkt, senkrecht zur Faltkante gemessen
  const r = Math.min(dist, 46) / (dist || 1), arc = Array.from({ length: 21 }, (_, i) => { const t = th + ((Math.PI - th) * i) / 20; return S(f.x + v.x * r * Math.cos(t), f.y + v.y * r * Math.cos(t), dist * r * Math.sin(t)); }), m = arc[10], F = S(f.x, f.y), ml = side(F, m) || 1;
  out.push({ t: "line", p: arc, color: "#2563eb", w: 2 }, { t: "line", p: [F, D], color: "#2563eb", w: 1.2, dash: [4, 4] }, { t: "text", at: { x: m.x + ((m.x - F.x) / ml) * 16, y: m.y + ((m.y - F.y) / ml) * 12 + 4 }, s: `${Math.round(180 - fold * 180)}°`, size: 14, color: "#2563eb" });
  ([[A, "A"], [B, "B"], [C, "C"], [D, "D"]] as const).forEach(([q, n]) => out.push({ t: "text", at: { x: q.x + (q.x < F.x ? -12 : 12), y: q.y + (q.y < F.y ? -6 : 14) }, s: n, size: 13, color: INK }));
  return out;
};

export const drawFigure = (g: Figure): Draw[] => {
  if (g.fold && g.pts.length === 4) return drawFold(g.pts, g.fold, g.fill);
  const p = g.pts, n = p.length, out: Draw[] = [], o = Math.sign(area2(p)) || 1, ang = innerAngles(p), shown = roundedAngles(p), mid = { x: p.reduce((s, q) => s + q.x, 0) / n, y: p.reduce((s, q) => s + q.y, 0) / n };
  out.push({ t: "poly", p, fill: g.fill ?? SOFT, op: 0.35, key: "flaeche" });
  const tri = n === 3, lay = tri ? g.lay ?? 0 : 0, maxY = Math.max(...p.map((q) => q.y)), minSide = Math.min(...p.map((q, i) => side(q, p[(i + 1) % n]))), r = Math.max(14, Math.min(34, minSide * 0.3));
  if (g.circum && tri) { const k = circumcircle(p); if (k) out.push({ t: "circle", c: k.c, r: k.r, color: "#2563eb", w: 1.6 }, { t: "circle", c: k.c, r: 2.5, color: "#2563eb", w: 1, fill: "#2563eb" }, { t: "text", at: { x: k.c.x, y: k.c.y + k.r + 15 }, s: `R = ${fmt(k.r / CM)} cm`, size: 11, color: "#2563eb" }); }
  if (g.incircle && tri) { const k = incircle(p); out.push({ t: "circle", c: k.c, r: k.r, color: "#16a34a", w: 1.6 }, { t: "circle", c: k.c, r: 2.5, color: "#16a34a", w: 1, fill: "#16a34a" }, { t: "text", at: { x: k.c.x, y: k.c.y + 14 }, s: `r = ${fmt(k.r / CM)} cm`, size: 11, color: "#16a34a" }); }
  if (g.heights && tri) for (let i = 0; i < 3; i++) { const a = p[i], b = p[(i + 1) % 3], c = p[(i + 2) % 3], l = side(b, c) ** 2 || 1, t = ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) / l, f = { x: b.x + t * (c.x - b.x), y: b.y + t * (c.y - b.y) }; if (t < 0 || t > 1) out.push({ t: "line", p: [t < 0 ? b : c, f], color: HIDDEN, w: 1, dash: [4, 4] }); out.push({ t: "line", p: [a, f], color: "#b45309", w: 1.5, dash: [6, 4] }); }
  let used = 0;
  for (let i = 0; i < n; i++) { // Winkelbögen; bei „Winkel anlegen“ wandern die drei Ecken auf eine Gerade
    const v = p[i], b = p[(i + 1) % n], t0 = Math.atan2(b.y - v.y, b.x - v.x), sw = ((ang[i] * Math.PI) / 180) * o, col = ANGLE_COLORS[i % 10];
    if (g.angles || lay > 0) {
      const R = r * (1 + lay * 0.9), c1 = { x: mid.x, y: maxY + r * 1.9 + 52 }, want = Math.PI + (o > 0 ? used : used + (ang[i] * Math.PI) / 180);
      let dt = want - t0; while (dt > Math.PI) dt -= 2 * Math.PI; while (dt < -Math.PI) dt += 2 * Math.PI;
      const c = { x: v.x + (c1.x - v.x) * lay, y: v.y + (c1.y - v.y) * lay }, a0 = t0 + dt * lay;
      if (lay > 0) out.push({ t: "poly", p: wedge(v, r, t0, sw), fill: col, op: 0.15 });
      if (Math.abs(ang[i] - 90) < 0.5 && lay === 0) { const e = r * 0.62, u = { x: Math.cos(t0) * e, y: Math.sin(t0) * e }, w = { x: Math.cos(t0 + sw) * e, y: Math.sin(t0 + sw) * e }; out.push({ t: "line", p: [{ x: v.x + u.x, y: v.y + u.y }, { x: v.x + u.x + w.x, y: v.y + u.y + w.y }, { x: v.x + w.x, y: v.y + w.y }], color: col, w: 1.8 }); }
      else out.push({ t: "poly", p: wedge(c, R, a0, sw), fill: col, op: 0.45 });
      const tm = a0 + sw / 2, rr = R + 13; out.push({ t: "text", at: { x: c.x + Math.cos(tm) * rr, y: c.y + Math.sin(tm) * rr + 4 }, s: `${shown[i]}°`, size: 12.5, color: col });
      used += (ang[i] * Math.PI) / 180;
    }
  }
  if (lay > 0.98) { const y = maxY + r * 1.9 + 52, R = r * 1.9; out.push({ t: "line", p: [{ x: mid.x - R * 1.5, y }, { x: mid.x + R * 1.5, y }], color: INK, w: 2 }, { t: "text", at: { x: mid.x, y: y + 18 }, s: `${shown.join("° + ")}° = 180°`, size: 13, color: INK }); }
  out.push({ t: "line", p, color: INK, w: 2.2, close: true });
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n], l = side(a, b) || 1, nx = ((b.y - a.y) / l) * o, ny = (-(b.x - a.x) / l) * o;
    if (g.sides) out.push({ t: "text", at: { x: (a.x + b.x) / 2 + nx * 17, y: (a.y + b.y) / 2 + ny * 13 + 4 }, s: `${fmt(l / CM)} cm`, size: 11.5, color: INK });
    const d = side(a, mid) || 1; out.push({ t: "text", at: { x: a.x + ((a.x - mid.x) / d) * 16, y: a.y + ((a.y - mid.y) / d) * 16 + 4 }, s: NAMES[i], size: 13, color: INK });
  }
  return out;
};
export const drawGeo = (g: GeoData): Draw[] => (g.kind === "figur" ? drawFigure(g) : drawSolid(g));
/** Rahmen der Zeichnung */
export const geoBounds = (d: Draw[]) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const at = (x: number, y: number) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }; for (const q of d) { if (q.t === "poly" || q.t === "line") q.p.forEach((p) => at(p.x, p.y)); else if (q.t === "circle") { at(q.c.x - q.r, q.c.y - q.r); at(q.c.x + q.r, q.c.y + q.r); } else { at(q.at.x - q.s.length * q.size * 0.3, q.at.y - q.size); at(q.at.x + q.s.length * q.size * 0.3, q.at.y + 4); } } return { x0, y0, x1, y1 }; };

/** Neue Körper mit sinnvollen Maßen */
export const newSolid = (kind: SolidKind, size = 3): Solid => ({ kind, a: kind === "pyramide" || kind === "prisma" ? size * 1.1 : size, b: size, h: kind === "quader" || kind === "kugel" ? size : size * 1.25, n: kind === "prisma" ? 3 : 4, yaw: kind === "prisma" ? 0.2 : 0.55, pitch: 0.42, open: 0, scale: 1, colors: {} });
export const newFigure = (n: number, r = 90): Figure => ({ kind: "figur", pts: n === 3 ? [{ x: -r, y: r * 0.7 }, { x: r * 1.1, y: r * 0.7 }, { x: r * 0.25, y: -r * 0.8 }] : Array.from({ length: n }, (_, i) => { const t = (2 * Math.PI * i) / n + Math.PI / 2 + Math.PI / n; return { x: r * Math.cos(t), y: r * Math.sin(t) }; }), angles: true, sides: true });

/* ───── Skizze → Körper oder Figur ───── */
export type Sketch = { closed: boolean; corners: P2[]; round: boolean; box: { x0: number; y0: number; x1: number; y1: number } };
/** Deutet eine Skizze: eine geschlossene Form → Figur, Kreis → Kugel, mehrere Linien → Quader, Pyramide, Prisma, Zylinder oder Kegel. */
export const guessGeo = (parts: Sketch[]): { data: GeoData; center: P2 } | null => {
  if (!parts.length) return null;
  const b = { x0: Math.min(...parts.map((s) => s.box.x0)), y0: Math.min(...parts.map((s) => s.box.y0)), x1: Math.max(...parts.map((s) => s.box.x1)), y1: Math.max(...parts.map((s) => s.box.y1)) }, w = b.x1 - b.x0, h = b.y1 - b.y0, center = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  if (Math.max(w, h) < 20) return null;
  const rounds = parts.filter((s) => s.round), cm = (v: number) => Math.max(1, Math.round((v / CM) * 10) / 10);
  if (parts.length === 1) {
    const s = parts[0];
    if (s.round && h < w * 0.62) return { data: { ...newSolid("kegel"), a: cm(w), h: cm(w * 1.1), pitch: Math.asin(Math.min(0.8, Math.max(0.2, h / w))) }, center }; // flache Ellipse = Grundkreis von schräg oben
    if (s.round) return { data: { ...newSolid("kugel"), a: cm((w + h) / 2) }, center };
    if (s.closed && s.corners.length >= 3 && s.corners.length <= 10) return { data: { ...newFigure(3), pts: s.corners.map((p) => ({ x: p.x - center.x, y: p.y - center.y })) }, center };
  }
  // Kanten: alle geraden Teilstücke der Skizze
  const edges = parts.filter((s) => !s.round).flatMap((s) => { const c = s.closed ? [...s.corners, s.corners[0]] : s.corners; return c.slice(1).map((p, i) => ({ a: c[i], b: p })); }).filter((e) => side(e.a, e.b) > Math.max(w, h) * 0.12);
  const tops = edges.flatMap((e) => [e.a, e.b]).filter((p) => p.y < b.y0 + h * 0.15), spread = tops.length ? Math.max(...tops.map((p) => p.x)) - Math.min(...tops.map((p) => p.x)) : w;
  const pointed = spread < w * 0.22; // oben laufen die Linien in einem Punkt zusammen
  if (rounds.length) {
    const rw = Math.max(...rounds.map((s) => s.box.x1 - s.box.x0)), rh = Math.max(...rounds.map((s) => s.box.y1 - s.box.y0));
    if (!edges.length) return { data: { ...newSolid("kugel"), a: cm(Math.max(w, h)) }, center };
    const k = rounds.length < 2 && pointed ? "kegel" : "zylinder"; return { data: { ...newSolid(k), a: cm(rw), h: cm(Math.max(h * 0.3, h - rh)), pitch: Math.asin(Math.min(0.8, Math.max(0.2, rh / rw))) }, center };
  }
  if (edges.length < 4) return null;
  if (pointed) return { data: { ...newSolid("pyramide"), a: cm(w * 0.95), h: cm(h * 0.85), n: edges.length <= 6 ? 3 : 4 }, center };
  const dirs: number[] = []; for (const e of edges) { let t = (Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x) * 180) / Math.PI; t = ((t % 180) + 180) % 180; if (!dirs.some((d) => Math.min(Math.abs(d - t), 180 - Math.abs(d - t)) < 17)) dirs.push(t); }
  if (dirs.length > 3 && edges.length <= 9) return { data: { ...newSolid("prisma"), a: cm(w * 0.8), h: cm(h * 0.7) }, center };
  return { data: { ...newSolid("quader"), a: cm(w * 0.72), b: cm(Math.min(w, h) * 0.6), h: cm(h * 0.7) }, center };
};
