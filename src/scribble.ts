// Kritzelradierer: erkennt, ob ein Strich „durchgekritzelt“ wurde (Knäuel oder Zickzack),
// und welche vorhandenen Elemente er überdeckt. Reine Geometrie, ohne React – dadurch testbar.
export type P = { x: number; y: number };

/** Kritzel-Löschen funktioniert mit beiden Zeichenwerkzeugen, aber nie mit Auswahl- oder Radierwerkzeugen. */
export function shouldAttemptScribbleErase(enabled: boolean, activeTool: string, strokeTool: string): boolean {
  const drawing = (tool: string) => tool === "pen" || tool === "highlighter";
  return enabled && drawing(activeTool) && drawing(strokeTool);
}

export type ScribbleInfo = { bounds: { x0: number; y0: number; x1: number; y1: number }; overdraw: number; fill: number; zigzag: boolean };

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
  for (let i = 2; i < rs.length; i++) {
    // Richtung über zwei Schritte → eine runde, schnelle Umkehr zählt genauso wie eine spitze
    const p0 = rs[Math.max(0, i - 3)], p1 = rs[i - 1], p2 = rs[Math.min(rs.length - 1, i + 1)];
    const ax = p1.x - p0.x, ay = p1.y - p0.y, bx = p2.x - p1.x, by = p2.y - p1.y;
    const al = Math.hypot(ax, ay), bl = Math.hypot(bx, by);
    if (al < step || bl < step) continue;
    if ((ax * bx + ay * by) / (al * bl) < -0.3) { // mehr als ~107° gewendet
      sharp++;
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
  const zigzag = length / diag > 2.6 && sharp >= 2 && alternating >= 1 && spacing <= maxSpacing;
  const knot = overdraw >= 1.9 && fill >= 0.22 && length / diag >= 4;
  return zigzag || knot ? { bounds: { x0, y0, x1, y1 }, overdraw, fill, zigzag } : null;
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
  if (inside / target.length < 0.35) return false; // schon gut ein Drittel unter dem Kritzel genügt (vorher die Hälfte → man musste das ganze Wort zukritzeln)
  const step = Math.max(1, Math.ceil(scratch.length / 220)), tStep = Math.max(1, Math.ceil(target.length / 120));
  for (let j = 0; j < target.length; j += tStep) {
    const q = target[j];
    for (let i = step; i < scratch.length; i += step) if (segDist(q, scratch[i - step], scratch[i]) <= radius) return true;
  }
  return false;
}

/** Textfeld gilt als überdeckt, wenn der Kritzelbereich mindestens 30 % seiner Fläche abdeckt. */
export function scribbleCoversRect(info: ScribbleInfo, r: { x0: number; y0: number; x1: number; y1: number }): boolean {
  const b = info.bounds;
  const ix = Math.max(0, Math.min(b.x1, r.x1) - Math.max(b.x0, r.x0)), iy = Math.max(0, Math.min(b.y1, r.y1) - Math.max(b.y0, r.y0));
  const area = Math.max(1, (r.x1 - r.x0) * (r.y1 - r.y0));
  return (ix * iy) / area >= 0.3;
}
