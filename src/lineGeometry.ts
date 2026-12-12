export type LinePoint = { x: number; y: number; p?: number };

export type LineSpan = {
  start: LinePoint;
  end: LinePoint;
  length: number;
  unitX: number;
  unitY: number;
};

export type LineExtension = {
  joinedStart: LinePoint;
  joinedEnd: LinePoint;
  join: LinePoint;
  outer: LinePoint;
  side: "start" | "end";
  incomingNearAtStart: boolean;
  gap: number;
};

export type LineExtensionOptions = {
  maxGap: number;
  alignmentTolerance: number;
  minExtension: number;
  maxAngleDegrees?: number;
  minLength?: number;
};

/** Maximale Richtungsabweichung, bei der eine neue Linie als Verlängerung gilt. */
export const DEFAULT_JOIN_ANGLE_DEGREES = 2.5;

/** Winkel einer Linie in Grad, mathematisch (gegen den Uhrzeigersinn, y nach oben), 0–179. */
export const lineAngleDegrees = (a: LinePoint, b: LinePoint): number => {
  const deg = (-Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return Math.round(((deg % 180) + 180) % 180) % 180;
};

/** Rastet `free` um `fixed` auf ein Vielfaches von `stepDegrees` ein; die Länge bleibt erhalten. */
export const snapToAngle = (fixed: LinePoint, free: LinePoint, stepDegrees = 15): LinePoint => {
  const dx = free.x - fixed.x, dy = free.y - fixed.y, length = Math.hypot(dx, dy);
  if (length === 0) return { x: free.x, y: free.y };
  const step = (stepDegrees * Math.PI) / 180;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  return { x: fixed.x + Math.cos(angle) * length, y: fixed.y + Math.sin(angle) * length };
};

/** Rastet einen Drehwinkel (Bogenmaß) auf `stepDegrees` ein. */
export const snapRadians = (radians: number, stepDegrees = 15): number => {
  const step = (stepDegrees * Math.PI) / 180;
  return Math.round(radians / step) * step;
};

/** Return a straight span when the sampled path stays close to its endpoint chord. */
export const straightLineSpan = (points: LinePoint[], minLength = 12): LineSpan | null => {
  if (points.length < 2) return null;
  const start = points[0], end = points[points.length - 1];
  const dx = end.x - start.x, dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length < minLength) return null;

  let pathLength = 0, maxDeviation = 0;
  for (let i = 1; i < points.length; i++) {
    pathLength += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  for (const point of points) {
    const deviation = Math.abs((point.x - start.x) * dy - (point.y - start.y) * dx) / length;
    maxDeviation = Math.max(maxDeviation, deviation);
  }
  if (length / pathLength < 0.94 || maxDeviation > Math.max(3, length * 0.025)) return null;

  return { start, end, length, unitX: dx / length, unitY: dy / length };
};

/**
 * Join a new near-straight segment to an existing line only when it continues
 * beyond one endpoint, points in the same direction, and stays near its axis.
 */
export const extendCollinearLine = (
  existingPoints: LinePoint[],
  incomingPoints: LinePoint[],
  options: LineExtensionOptions,
): LineExtension | null => {
  const minLength = options.minLength ?? 12;
  const existing = straightLineSpan(existingPoints, minLength);
  const incoming = straightLineSpan(incomingPoints, minLength);
  if (!existing || !incoming) return null;

  // Nur nahezu exakt fluchtende Linien verbinden. Früher reichten 12° Abweichung:
  // Eine neu gezeichnete Linie wurde dadurch unbemerkt auf den Winkel der alten gezwungen.
  const dot = existing.unitX * incoming.unitX + existing.unitY * incoming.unitY;
  const maxAngle = ((options.maxAngleDegrees ?? DEFAULT_JOIN_ANGLE_DEGREES) * Math.PI) / 180;
  if (Math.abs(dot) < Math.cos(maxAngle)) return null;

  const project = (point: LinePoint) => (point.x - existing.start.x) * existing.unitX + (point.y - existing.start.y) * existing.unitY;
  const distanceToAxis = (point: LinePoint) => Math.abs((point.x - existing.start.x) * existing.unitY - (point.y - existing.start.y) * existing.unitX);
  if (distanceToAxis(incoming.start) > options.alignmentTolerance || distanceToAxis(incoming.end) > options.alignmentTolerance) return null;

  const candidates: LineExtension[] = [];
  for (const side of ["start", "end"] as const) {
    const endpoint = side === "start" ? existing.start : existing.end;
    const endpointProjection = side === "start" ? 0 : existing.length;
    for (const incomingNearAtStart of [true, false]) {
      const near = incomingNearAtStart ? incoming.start : incoming.end;
      const outerPoint = incomingNearAtStart ? incoming.end : incoming.start;
      const gap = Math.hypot(near.x - endpoint.x, near.y - endpoint.y);
      if (gap > options.maxGap) continue;

      const outerProjection = project(outerPoint);
      const extendsPastEndpoint = side === "start"
        ? outerProjection < endpointProjection - options.minExtension
        : outerProjection > endpointProjection + options.minExtension;
      if (!extendsPastEndpoint) continue;

      const outer = {
        x: existing.start.x + existing.unitX * outerProjection,
        y: existing.start.y + existing.unitY * outerProjection,
      };
      const join = { x: endpoint.x, y: endpoint.y };
      candidates.push({
        joinedStart: side === "start" ? outer : existing.start,
        joinedEnd: side === "end" ? outer : existing.end,
        join,
        outer,
        side,
        incomingNearAtStart,
        gap,
      });
    }
  }
  return candidates.sort((a, b) => a.gap - b.gap)[0] ?? null;
};

/* ───────── Gerade Linien einrasten (Tabellen, Rahmen) ───────── */
export type LineSeg = { a: LinePoint; b: LinePoint };

/** Winkel nahe 0°/45°/90°/135° (± tolDeg) exakt einrasten; der Startpunkt a bleibt, die Länge bleibt. */
export const snapLineAngle = (a: LinePoint, b: LinePoint, tolDeg = 5): LinePoint => {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
  if (!len) return b;
  const ang = Math.atan2(dy, dx), step = Math.PI / 4, snapped = Math.round(ang / step) * step;
  if (Math.abs(ang - snapped) > (tolDeg * Math.PI) / 180) return b;
  const ux = Math.abs(Math.cos(snapped)) < 1e-9 ? 0 : Math.cos(snapped), uy = Math.abs(Math.sin(snapped)) < 1e-9 ? 0 : Math.sin(snapped);
  return { ...b, x: a.x + ux * len, y: a.y + uy * len };
};

const nearestOnSeg = (p: LinePoint, s: LineSeg) => {
  const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, den = dx * dx + dy * dy;
  const t = den ? Math.max(0, Math.min(1, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / den)) : 0;
  return { x: s.a.x + t * dx, y: s.a.y + t * dy };
};

/**
 * Endpunkte einer geraden Linie an vorhandene gerade Linien einrasten (Abstand ≤ tol):
 * 1. an einen nahen Endpunkt (Ecken von Rahmen/Zellen schließen),
 * 2. sonst auf eine nahe Linie (Zellwand endet genau auf dem Rahmen),
 * 3. sonst bei waagerechten/senkrechten Linien auf die gleiche Länge wie eine parallele Linie (Zeilen gleich lang).
 * Waagerechte und senkrechte Linien bleiben dabei exakt waagerecht/senkrecht. `freeA` = false: Startpunkt bleibt (live beim Ziehen).
 */
export const snapLineEnds = (a0: LinePoint, b0: LinePoint, lines: LineSeg[], tol: number, freeA = true): { a: LinePoint; b: LinePoint; snapped: boolean } => {
  const horiz = a0.y === b0.y && a0.x !== b0.x, vert = a0.x === b0.x && a0.y !== b0.y;
  let snapped = false;
  // fixed = an einem Punkt/einer Linie eingerastet (beide Koordinaten festgelegt), axis = nur Länge an Parallele angeglichen
  const snapPoint = (p: LinePoint): { p: LinePoint; hit: boolean; fixed: boolean } => {
    let best: LinePoint | null = null, bd = tol;
    for (const l of lines) for (const e of [l.a, l.b]) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d <= bd) { bd = d; best = e; } }
    if (best) return { p: { ...p, x: best.x, y: best.y }, hit: true, fixed: true };
    bd = tol;
    for (const l of lines) { const q = nearestOnSeg(p, l), d = Math.hypot(q.x - p.x, q.y - p.y); if (d <= bd) { bd = d; best = q; } }
    if (best) return { p: { ...p, x: best.x, y: best.y }, hit: true, fixed: true };
    if (horiz || vert) { // gleiche Länge wie eine parallele Linie
      let bc: number | null = null; bd = tol;
      for (const l of lines) {
        const parallel = horiz ? l.a.y === l.b.y : l.a.x === l.b.x;
        if (!parallel) continue;
        for (const e of [l.a, l.b]) { const d = Math.abs(horiz ? e.x - p.x : e.y - p.y); if (d <= bd) { bd = d; bc = horiz ? e.x : e.y; } }
      }
      if (bc !== null) return { p: horiz ? { ...p, x: bc } : { ...p, y: bc }, hit: true, fixed: false };
    }
    return { p, hit: false, fixed: false };
  };
  let a = a0, b = b0;
  const sb = snapPoint(b0); b = sb.p; snapped ||= sb.hit;
  const sa = freeA ? snapPoint(a0) : { p: a0, hit: false, fixed: true }; a = sa.p; snapped ||= sa.hit;
  // waagerecht/senkrecht halten: der nicht fest eingerastete Punkt übernimmt die Höhe (bzw. x) des eingerasteten
  if (horiz && a.y !== b.y) { if (sa.fixed && !sb.fixed) b = { ...b, y: a.y }; else if (sb.fixed && !sa.fixed) a = { ...a, y: b.y }; }
  if (vert && a.x !== b.x) { if (sa.fixed && !sb.fixed) b = { ...b, x: a.x }; else if (sb.fixed && !sa.fixed) a = { ...a, x: b.x }; }
  return { a, b, snapped };
};
