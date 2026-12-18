// Kritzelradierer: erkennt, ob ein Strich „durchgekritzelt“ wurde (Knäuel oder Zickzack),
// und welche vorhandenen Elemente er überdeckt. Reine Geometrie, ohne React – dadurch testbar.
export type P = { x: number; y: number };

/** Kritzel-Löschen funktioniert nur mit Stiften. Der Textmarker löscht nie: mit ihm kreist und füllt man absichtlich. */
export function shouldAttemptScribbleErase(enabled: boolean, activeTool: string, strokeTool: string): boolean {
  return enabled && activeTool === "pen" && strokeTool === "pen";
}

export type ScribbleInfo = { bounds: { x0: number; y0: number; x1: number; y1: number }; overdraw: number; fill: number; zigzag: boolean; reversals?: number; loops?: boolean;
  /** Dichtes Auf-und-ab, das über ein Wort wandert (so streicht man meist ein Wort durch). Sieht aus wie Schreibschrift
   *  (m, ii, nun) – löscht deshalb nur, was es fast vollständig und dicht übermalt (siehe scribbleCovers). */
  sweep?: boolean };

/** Prüft, ob der Strich ein Kritzel ist. `unit` = Länge eines Bildschirmpixels in Dokumentkoordinaten (1/Zoom). */
export function scribbleInfo(pts: P[], unit = 1): ScribbleInfo | null {
  if (pts.length < 12) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, length = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
    if (i) length += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
  }
  const w = x1 - x0, h = y1 - y0, diag = Math.hypot(w, h);
  if (diag < 12 * unit || length / diag < 3) return null;

  // Übermalung: Pfad auf ein Raster legen. Handschrift besucht fast jede Zelle nur einmal,
  // ein Kritzel fährt dieselben Zellen immer wieder ab.
  const cell = Math.max(3 * unit, Math.min(14 * unit, diag / 9));
  const seen = new Set<number>();
  const key = (x: number, y: number) => Math.floor((x - x0) / cell) * 100003 + Math.floor((y - y0) / cell);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (cell / 2)));
    for (let k = 0; k <= n; k++) seen.add(key(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n));
  }
  const overdraw = length / (seen.size * cell);
  const fill = (seen.size * cell * cell) / ((w + cell) * (h + cell));

  // Zickzack: Umkehrpunkte auf einem gleichmäßig neu abgetasteten Pfad zählen. Früher wurden die Winkel zwischen
  // direkt aufeinanderfolgenden Messpunkten geprüft – der Apple Pencil liefert aber 240 Punkte/s, eine Umkehr verteilt sich
  // auf viele winzige Teilstücke mit flachem Winkel und zählte oft nicht. Man musste deshalb sehr lange kritzeln.
  const step = Math.max(3.5 * unit, diag / 24); // etwas gröber: schnelles, unruhiges Kritzeln (Zittern ±1–2 px) verwischt sonst die Umkehrpunkte
  const rs: P[] = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], seg = Math.hypot(b.x - a.x, b.y - a.y);
    let d = step - carry;
    while (d <= seg) { rs.push({ x: a.x + ((b.x - a.x) * d) / seg, y: a.y + ((b.y - a.y) * d) / seg }); d += step; }
    carry = seg - (d - step);
  }
  rs.push(pts[pts.length - 1]);
  let sharp = 0, alternating = 0, prevSign = 0;
  const turns: number[] = [];
  for (let i = 2; i < rs.length; i++) {
    // Richtung über zwei Schritte → eine runde, schnelle Umkehr zählt genauso wie eine spitze
    const p0 = rs[Math.max(0, i - 3)], p1 = rs[i - 1], p2 = rs[Math.min(rs.length - 1, i + 1)];
    const ax = p1.x - p0.x, ay = p1.y - p0.y, bx = p2.x - p1.x, by = p2.y - p1.y;
    const al = Math.hypot(ax, ay), bl = Math.hypot(bx, by);
    if (al < step || bl < step) continue;
    if ((ax * bx + ay * by) / (al * bl) < -0.3) { // mehr als ~107° gewendet
      sharp++; turns.push(i - 1);
      const s = Math.sign(ax * by - ay * bx);
      if (s && prevSign && s !== prevSign) alternating++;
      if (s) prevSign = s;
      i += 2; // dieselbe Umkehr nicht mehrfach zählen
    }
  }
  // Abstand der Züge zueinander: Ausdehnung quer zur Hauptrichtung (Hauptachse der Punktwolke) je Umkehr.
  // Kritzel liegen dicht (wenige Pixel), eine bewusste Schraffur hat weitere Abstände und bleibt stehen.
  let mx = 0, my = 0;
  for (const p of rs) { mx += p.x; my += p.y; }
  mx /= rs.length; my /= rs.length;
  let sxx = 0, sxy = 0, syy = 0;
  for (const p of rs) { const dx = p.x - mx, dy = p.y - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), nx = -Math.sin(ang), ny = Math.cos(ang);
  let q0 = Infinity, q1 = -Infinity;
  for (const p of rs) { const q = (p.x - mx) * nx + (p.y - my) * ny; if (q < q0) q0 = q; if (q > q1) q1 = q; }
  const spacing = (q1 - q0) / Math.max(1, sharp);
  // Wie in GoodNotes reichen wenige schnelle Hin- und Herzüge: drei Züge (zwei Umkehrpunkte), wenn sie dicht übereinander
  // liegen; vier bis sechs Züge dürfen auch über ein hohes Wort gehen (größerer Abstand). Viele weit auseinanderliegende
  // Züge sind dagegen eine bewusste Schraffur und bleiben stehen.
  // Beim Kritzeln laufen die Züge entlang der Hauptrichtung (hin und her). Bei Buchstaben wie „NN“ stehen die Striche
  // quer dazu – für sie gilt weiterhin der strenge Abstand.
  let along = 0, segs = 0;
  for (let i = 1; i < rs.length; i++) { const dx = rs[i].x - rs[i - 1].x, dy = rs[i].y - rs[i - 1].y, l = Math.hypot(dx, dy); if (l > 0) { along += Math.abs((dx * Math.cos(ang) + dy * Math.sin(ang)) / l); segs++; } }
  const aligned = segs > 0 && along / segs >= 0.75;
  const maxSpacing = (!aligned ? (sharp >= 3 ? 7.5 : 0) : sharp <= 2 ? 4.5 : sharp <= 5 ? 14 : 7.5) * unit;
  // Dezember 2026 (weniger empfindlich): erst ab VIER Zügen (drei Umkehrpunkte) – beim normalen Schreiben eines d, b, h, n
  // oder r entsteht durch den nachgezogenen Stamm höchstens ein bis zwei Umkehrungen, das löschte vorher Nachbarbuchstaben.
  // Jeder innere Zug muss fast die ganze Breite hin und her laufen (echtes Hin-und-her), Anfangs- und Endzug mindestens ein Drittel.
  // Wenige, senkrecht stehende Züge sind nachgezogene Buchstabenstämme und zählen nicht.
  let fullLegs = true;
  if (sharp <= 4 && Math.abs(Math.sin(ang)) > Math.sin((55 * Math.PI) / 180)) fullLegs = false;
  else {
    const cx = Math.cos(ang), cy = Math.sin(ang), proj = (p: P) => p.x * cx + p.y * cy;
    let e0 = Infinity, e1 = -Infinity;
    for (const p of rs) { const v = proj(p); if (v < e0) e0 = v; if (v > e1) e1 = v; }
    const bounds = [0, ...turns, rs.length - 1];
    for (let k = 1; k < bounds.length && fullLegs; k++) {
      let l0 = Infinity, l1 = -Infinity;
      for (let i = bounds[k - 1]; i <= bounds[k]; i++) { const v = proj(rs[i]); if (v < l0) l0 = v; if (v > l1) l1 = v; }
      const outer = k === 1 || k === bounds.length - 1;
      if (l1 - l0 < (outer ? 0.3 : 0.65) * (e1 - e0)) fullLegs = false;
    }
  }
  // Umkehrungen zusätzlich über die Lage entlang der Hauptrichtung zählen (Hysterese: über die halbe Breite hin und her) –
  // robust, wenn eine flache, zittrige Umkehr beim Winkeltest durchrutscht.
  let projRev = 0;
  {
    const cx = Math.cos(ang), cy = Math.sin(ang);
    let e0 = Infinity, e1 = -Infinity;
    for (const p of rs) { const v = p.x * cx + p.y * cy; if (v < e0) e0 = v; if (v > e1) e1 = v; }
    const hyst = 0.55 * (e1 - e0);
    // dir: +1 = läuft vorwärts (Maximum verfolgen), −1 = rückwärts (Minimum); 0 = Richtung noch offen
    let dir = 0, hi = rs[0].x * cx + rs[0].y * cy, lo = hi;
    for (const p of rs) {
      const v = p.x * cx + p.y * cy;
      if (v > hi) hi = v; if (v < lo) lo = v;
      if (dir === 0) { if (v > lo + hyst) { dir = 1; hi = v; } else if (v < hi - hyst) { dir = -1; lo = v; } continue; }
      if (dir > 0 && v < hi - hyst) { projRev++; dir = -1; lo = v; }
      else if (dir < 0 && v > lo + hyst) { projRev++; dir = 1; hi = v; }
    }
  }
  const legsOk = sharp >= 3 || (projRev >= 3 && sharp >= 2);
  const zigzag = length / diag > 3 && legsOk && alternating >= 1 && spacing <= (sharp < 3 ? maxSpacing * 2 : maxSpacing) && fullLegs;
  // Knäuel: kreist mehrfach IN DIESELBE RICHTUNG (Netto-Drehung ≥ 2,5 Umdrehungen) und übermalt sich dicht.
  // Schreibschrift (eee, lll) dreht zwar auch, wandert aber weiter und übermalt kaum. Wildes Kritzeln ohne Kreise zählt
  // erst mit vielen (≥ 6) Umkehrpunkten auf engem Raum.
  let turning = 0, signed = 0;
  for (let i = 2; i < rs.length; i++) {
    const a1 = Math.atan2(rs[i - 1].y - rs[i - 2].y, rs[i - 1].x - rs[i - 2].x), a2 = Math.atan2(rs[i].y - rs[i - 1].y, rs[i].x - rs[i - 1].x);
    let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    turning += Math.abs(d); signed += d;
  }
  const circling = Math.abs(signed) >= 5 * Math.PI && turning >= 6 * Math.PI;
  const knot = overdraw >= 1.9 && fill >= 0.22 && length / diag >= 4.5 && (circling || sharp >= 6);
  if (zigzag || knot) return { bounds: { x0, y0, x1, y1 }, overdraw, fill, zigzag, reversals: Math.max(sharp, projRev), loops: circling };
  // Wandernder Zickzack („Durchstreichen“ wie in GoodNotes): viele dichte Auf-und-ab-Züge quer zur Hauptrichtung, die
  // über ein Wort laufen. Mindestens sechs Züge (ein „m“ hat fünf), jeder über ≥ 60 % der Höhe, Vorschub je Zug ≤ 45 % der Höhe.
  {
    const cx = -Math.sin(ang), cy = Math.cos(ang), ux = Math.cos(ang), uy = Math.sin(ang);
    let m0 = Infinity, m1 = -Infinity, a0 = Infinity, a1 = -Infinity;
    for (const p of rs) { const v = p.x * cx + p.y * cy, u = p.x * ux + p.y * uy; if (v < m0) m0 = v; if (v > m1) m1 = v; if (u < a0) a0 = u; if (u > a1) a1 = u; }
    const H = m1 - m0, hyst = 0.6 * H;
    let legs = 0, dir = 0, hi = rs[0].x * cx + rs[0].y * cy, lo = hi;
    for (const p of rs) {
      const v = p.x * cx + p.y * cy;
      if (v > hi) hi = v; if (v < lo) lo = v;
      if (dir === 0) { if (v > lo + hyst) { dir = 1; hi = v; legs = 1; } else if (v < hi - hyst) { dir = -1; lo = v; legs = 1; } continue; }
      if (dir > 0 && v < hi - hyst) { legs++; dir = -1; lo = v; }
      else if (dir < 0 && v > lo + hyst) { legs++; dir = 1; hi = v; }
    }
    if (H >= 6 * unit && legs >= 6 && /* ein m hat genau 5 Züge */ (a1 - a0) / legs <= 0.45 * H && length / diag > 3)
      return { bounds: { x0, y0, x1, y1 }, overdraw, fill, zigzag: false, reversals: legs - 1, loops: false, sweep: true };
  }
  return null;
}

const segDist = (p: P, a: P, b: P) => {
  const dx = b.x - a.x, dy = b.y - a.y, den = dx * dx + dy * dy;
  const t = den ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / den)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};

/** Wird ein vorhandener Strich vom Kritzel überdeckt? Er muss berührt werden UND größtenteils im Kritzelbereich liegen –
 *  so löscht ein Kritzel über einem Wort nicht gleich eine lange Linie, die den Bereich nur kreuzt (mind. 35 % des Strichs im Bereich). */
export function scribbleCovers(scratch: P[], info: ScribbleInfo, target: P[], radius: number): boolean {
  if (!target.length) return false;
  const { x0, y0, x1, y1 } = info.bounds, m = radius;
  let inside = 0;
  for (const p of target) if (p.x >= x0 - m && p.x <= x1 + m && p.y >= y0 - m && p.y <= y1 + m) inside++;
  // Dicht übermalt: liegt das Ziel größtenteils im Kritzel und sind die meisten seiner Punkte vom Kritzel bedeckt, ist es
  // eindeutig durchgestrichen – auch wenn die Züge parallel zu seinen Linien laufen (kaum echte Kreuzungen, z. B. „l“).
  const dense = inside / target.length >= 0.6 && coveredShare(scratch, target, radius) >= 0.6;
  if (info.sweep) { // wandernder Zickzack: nur, was er wirklich übermalt (Schreibschrift daneben bleibt)
    // 18.12.2026: ein enges, kleines „m“ direkt neben einem „I“ löschte das I (Bildschirmaufnahme „Im“). Beim echten
    // Durchstreichen liegt das Wort INNERHALB des Kritzels; ein Nachbarbuchstabe liegt daneben (nur im Toleranzrand).
    let strict = 0;
    for (const p of target) if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) strict++;
    return dense && strict / target.length >= 0.6;
  }
  if (dense) return true;
  // Ein nachgezogener Buchstabe (n, r, d, e …) sieht für die Erkennung wie ein kurzes Kritzel aus. Damit er den
  // Nachbarbuchstaben, den er beim Schreiben nur berührt, nicht löscht (Schrift verschwand), muss ein Kritzel sein Ziel
  // wirklich durchstreichen (mehrfach kreuzen) – oder fast vollständig darüberliegen.
  // „Kurz“ = nur vier bis fünf Züge ohne Kreisen: dann muss das Ziel zur Hälfte darunterliegen, sonst genügt gut ein Drittel.
  const short = (info.reversals ?? 6) <= 4 && !info.loops, share = inside / target.length;
  if (share < (short ? 0.5 : 0.35)) return false;
  const step = Math.max(1, Math.ceil(scratch.length / 220)), tStep = Math.max(1, Math.ceil(target.length / 120));
  let touched = false;
  for (let j = 0; j < target.length && !touched; j += tStep) {
    const q = target[j];
    for (let i = step; i < scratch.length; i += step) if (segDist(q, scratch[i - step], scratch[i]) <= radius) { touched = true; break; }
  }
  if (!touched) return false;
  // Ein Buchstabe, den das Kritzel nur am Rand streift, bleibt: das Ziel muss mindestens zweimal durchgestrichen werden
  // (liegt es fast ganz unter dem Kritzel, genügt einmal).
  const needed = share >= 0.8 ? 1 : short ? 3 : 2;
  let crossings = 0;
  for (let i = step; i < scratch.length; i += step) {
    const a = scratch[i - step], b = scratch[i];
    for (let j = tStep; j < target.length; j += tStep) if (segmentsCross(a, b, target[j - tStep], target[j]) && ++crossings >= needed) return true;
  }
  if (target.length <= tStep) return !short; // Punkt: Berühren genügt (außer beim kurzen Kritzel)
  return false;
}

/** Anteil der Zielpunkte, die höchstens `radius` vom Kritzelpfad entfernt sind. */
function coveredShare(scratch: P[], target: P[], radius: number): number {
  const step = Math.max(1, Math.ceil(scratch.length / 260)), tStep = Math.max(1, Math.ceil(target.length / 120));
  let n = 0, hit = 0;
  for (let j = 0; j < target.length; j += tStep) {
    const q = target[j]; n++;
    for (let i = step; i < scratch.length; i += step) if (segDist(q, scratch[i - step], scratch[i]) <= radius) { hit++; break; }
  }
  return n ? hit / n : 0;
}

const segmentsCross = (a: P, b: P, c: P, d: P) => {
  const o = (p: P, q: P, r: P) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)) && d1 !== 0 && d2 !== 0 && d3 !== 0 && d4 !== 0;
};

/** Textfeld gilt als überdeckt, wenn der Kritzelbereich mindestens 30 % seiner Fläche abdeckt. */
export function scribbleCoversRect(info: ScribbleInfo, r: { x0: number; y0: number; x1: number; y1: number }): boolean {
  const b = info.bounds;
  const ix = Math.max(0, Math.min(b.x1, r.x1) - Math.max(b.x0, r.x0)), iy = Math.max(0, Math.min(b.y1, r.y1) - Math.max(b.y0, r.y0));
  const area = Math.max(1, (r.x1 - r.x0) * (r.y1 - r.y0));
  return (ix * iy) / area >= (info.sweep ? 0.6 : 0.3);
}
