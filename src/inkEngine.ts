// Stiftmodell von XNTS: Strichbreite je Stiftart, Eingabe-Stabilisierung, Nachglättung
// und Erkennung eckiger Leitungszüge. Reine Funktionen ohne DOM – separat testbar.

export type InkPoint = { x: number; y: number; p: number };
export type InkKind = "ballpoint" | "fountain" | "pencil" | "marker";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Druckwert mit der eingestellten Empfindlichkeit um die Mitte (0,5) spreizen oder stauchen. */
export const adjustPressure = (p: number, sensitivity: number) => clamp(0.5 + (p - 0.5) * sensitivity, 0.05, 1);

// Federstellung des Füllers: 45° wie bei einer Rechtshänder-Breitfeder.
// Aufstriche (nach rechts oben) werden fein, Abstriche (nach rechts unten) kräftig.
const NIB_X = Math.SQRT1_2, NIB_Y = -Math.SQRT1_2;

/**
 * Strichbreite eines Segments.
 * – Kugelschreiber: fast gleichmäßig, Druck ändert die Breite nur wenig.
 * – Füller: Breite hängt stark vom Druck UND von der Strichrichtung ab (Federstellung).
 * – Bleistift: dünn und gleichmäßig; der Druck steuert stattdessen die Deckkraft (siehe pencilLook).
 * `shaped` = Formen/geglättete Linien: dort bleibt die Breite richtungsunabhängig.
 */
export const inkWidth = (kind: InkKind | undefined, size: number, pressure: number, dx: number, dy: number, shaped: boolean): number => {
  if (kind === "fountain") {
    const len = Math.hypot(dx, dy);
    const cross = shaped || len === 0 ? 0.74 : Math.abs(dx * NIB_Y - dy * NIB_X) / len; // 0 = entlang der Feder, 1 = quer dazu
    return size * (0.25 + pressure * 1.5) * (0.42 + 0.78 * cross);
  }
  if (kind === "pencil") return size * (0.62 + pressure * 0.3);
  return size * (0.85 + pressure * 0.3);
};

/** Bleistift: eine gleichmäßige Breite und eine Deckkraft aus dem mittleren Druck des Strichs. */
export const pencilLook = (size: number, meanPressure: number) => ({
  width: size * (0.62 + meanPressure * 0.3),
  alpha: clamp(0.42 + meanPressure * 0.55, 0.3, 0.95),
});

/** Ein-/Auslauf des Füllers: 0,5 an den Strichenden, 1 in der Mitte. */
export const fountainTaper = (index: number, count: number, taperStart = true, taperEnd = true): number => {
  if (!taperStart && !taperEnd) return 1;
  const fromStart = taperStart ? index - 1 : Infinity;
  const fromFinish = taperEnd ? count - 1 - index : Infinity;
  const fromEnd = Math.min(fromStart, fromFinish);
  return fromEnd >= 3 ? 1 : 0.5 + (fromEnd / 3) * 0.5;
};

/**
 * Live-Stabilisierung: der neue Punkt folgt dem Stift verzögert (Tiefpass).
 * strength 0 = aus (Punkt = Stiftposition), 1 = sehr ruhig.
 */
export const stabilize = (last: { x: number; y: number }, target: { x: number; y: number }, strength: number, pxPerUnit?: number) => {
  let amount = clamp(strength, 0, 1) * 0.4;
  // Tempo-Ausgleich: ein fester Tiefpass JE PUNKT hinkt bei schneller Schrift (Punkte 5–12 px auseinander) mehrere Pixel
  // hinterher – Schlaufen werden gestaucht und beim Absetzen springt das Ende zum Stift (Haken). Darum wirkt er nur bei
  // kleinen Schritten (≤ 2 Bildschirm-px, langsame Züge = dort entsteht das Zittern) voll und lässt bei großen nach.
  if (pxPerUnit) {
    const stepPx = Math.hypot(target.x - last.x, target.y - last.y) * pxPerUnit;
    if (stepPx > 2) amount *= 2 / stepPx;
  }
  const k = 1 - amount;
  return { x: last.x + (target.x - last.x) * k, y: last.y + (target.y - last.y) * k };
};

/**
 * Geschwindigkeitsabhängiger Eingabefilter („1-Euro-Filter“, Casiez et al. 2012).
 * Langsame Züge (lange Linien über das Raster, Schutzfolie) werden kräftig beruhigt – dort entsteht das
 * sichtbare Zittern. Schnelle Züge (normale Handschrift) werden kaum gefiltert und folgen dem Stift ohne
 * spürbare Verzögerung. Im Gegensatz zu einem festen Tiefpass ist das gleichzeitig ruhig UND direkt.
 */
export type InkFilter = { x: number; y: number; dx: number; dy: number; t: number; ready: boolean };
export const createInkFilter = (): InkFilter => ({ x: 0, y: 0, dx: 0, dy: 0, t: 0, ready: false });
const smoothingAlpha = (cutoffHz: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoffHz * dt));
/**
 * Filtert einen Stiftpunkt. `timeMs` = Zeitstempel des (gebündelten) Ereignisses, `strength` 0 = aus … 1 = sehr ruhig,
 * `pxPerUnit` = Bildschirm-Pixel je Dokumenteinheit (Zoom) – die Geschwindigkeit wird in Bildschirm-px/s gemessen,
 * damit sich der Filter bei jedem Zoom gleich anfühlt. Verändert `f` und liefert den geglätteten Punkt.
 */
export const filterInk = (f: InkFilter, x: number, y: number, timeMs: number, strength: number, pxPerUnit = 1, responsive = false): { x: number; y: number } => {
  const s = clamp(strength, 0, 1);
  if (!f.ready || s === 0) { f.x = x; f.y = y; f.dx = 0; f.dy = 0; f.t = timeMs; f.ready = true; return { x, y }; }
  let dt = (timeMs - f.t) / 1000;
  if (!(dt > 0)) dt = 1 / 240; // gleiche Zeitstempel (gebündelte Ereignisse) → Abtastrate des Apple Pencil annehmen
  dt = Math.min(dt, 0.1);
  f.t = timeMs;
  const aD = smoothingAlpha(1, dt); // Geschwindigkeit selbst leicht glätten
  f.dx += aD * ((x - f.x) / dt - f.dx);
  f.dy += aD * ((y - f.y) / dt - f.dy);
  const speed = Math.hypot(f.dx, f.dy) * pxPerUnit;
  // Grenzfrequenz steigt mit der Geschwindigkeit: ruhig bei langsamen Zügen, direkt bei schneller Schrift
  // responsive (Handschrift): nur das Mikro-Zittern weg, Verzug ≤ ≈ 1–2 px auch bei schneller Schrift – die eigentliche
  // Beruhigung macht danach beautifyInk über die Strichlänge (räumlich, ohne Zeitverzug). Sonst: kräftiger, aber träger.
  const minCutoff = responsive ? 5 - 2.5 * s : 2 - 0.8 * s, beta = responsive ? 0.08 : 0.02 - 0.016 * s; // Standard (0,5): 1,6 Hz + 0,012 je px/s
  const a = smoothingAlpha(minCutoff + beta * speed, dt);
  f.x += a * (x - f.x);
  f.y += a * (y - f.y);
  return { x: f.x, y: f.y };
};

/**
 * Nachglättung beim Absetzen: gewichtetes Mittel (1-2-1) über die Nachbarpunkte.
 * Start, Ende und echte Ecken bleiben stehen, damit Buchstaben und Winkel nicht verrunden.
 * `scale` = Länge von 1 Bildschirm-Pixel in Dokumenteinheiten (1 / Zoom).
 */
export const smoothInk = (pts: InkPoint[], strength: number, scale = 1): InkPoint[] => {
  const n = pts.length, passes = Math.round(clamp(strength, 0, 1) * 4);
  if (n < 4 || passes === 0) return pts;
  const reach = 6 * scale, corner = new Uint8Array(n);
  const cosLimit = Math.cos((62 * Math.PI) / 180);
  for (let i = 1; i < n - 1; i++) {
    let j = i - 1, k = i + 1;
    while (j > 0 && Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) < reach) j--;
    while (k < n - 1 && Math.hypot(pts[k].x - pts[i].x, pts[k].y - pts[i].y) < reach) k++;
    const ax = pts[i].x - pts[j].x, ay = pts[i].y - pts[j].y, bx = pts[k].x - pts[i].x, by = pts[k].y - pts[i].y;
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    if (la >= reach && lb >= reach && (ax * bx + ay * by) / (la * lb) < cosLimit) corner[i] = 1;
  }
  // Mittel über Nachbar-PUNKTE wirkt über eine Strecke, die mit dem Punktabstand wächst: bei schneller Schrift
  // (weit auseinanderliegende Punkte) würden kleine Schlaufen gestaucht und verbogen. Darum je Punkt nur so stark
  // mischen, wie die Nachbarn nah liegen – bei ≤ 1,5 Bildschirm-px voll (langsame Schrift wie bisher), darüber schwächer.
  // Hoch 3: bei 4 px Abstand bleiben ≈ 5 % Mischung – Schlaufen weichen dann ≤ 0,7 px ab (mit Hoch 2 waren es 0,85 px).
  const near = 1.5 * scale, mix = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const gap = (Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) + Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y)) / 2;
    mix[i] = gap <= near ? 1 : (near / gap) ** 3;
  }
  let cur = pts;
  for (let pass = 0; pass < passes; pass++) {
    const next: InkPoint[] = new Array(n);
    next[0] = cur[0]; next[n - 1] = cur[n - 1];
    for (let i = 1; i < n - 1; i++) {
      if (corner[i]) { next[i] = cur[i]; continue; }
      const m = mix[i], ax = (cur[i - 1].x + 2 * cur[i].x + cur[i + 1].x) / 4, ay = (cur[i - 1].y + 2 * cur[i].y + cur[i + 1].y) / 4;
      next[i] = { x: cur[i].x + (ax - cur[i].x) * m, y: cur[i].y + (ay - cur[i].y) * m, p: cur[i].p };
    }
    cur = next;
  }
  return cur;
};

/** Echte Ecken eines Strichs (Knick > 62° über mindestens `reach` Länge auf beiden Seiten). */
const findCorners = (pts: { x: number; y: number }[], reach: number): Uint8Array => {
  const n = pts.length, corner = new Uint8Array(n), cosLimit = Math.cos((62 * Math.PI) / 180);
  for (let i = 1; i < n - 1; i++) {
    let j = i - 1, k = i + 1;
    while (j > 0 && Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) < reach) j--;
    while (k < n - 1 && Math.hypot(pts[k].x - pts[i].x, pts[k].y - pts[i].y) < reach) k++;
    const ax = pts[i].x - pts[j].x, ay = pts[i].y - pts[j].y, bx = pts[k].x - pts[i].x, by = pts[k].y - pts[i].y;
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    if (la >= reach && lb >= reach && (ax * bx + ay * by) / (la * lb) < cosLimit) corner[i] = 1;
  }
  return corner;
};

/**
 * Glättung wie in GoodNotes: gewichtetes Mittel (Gauß) über ein festes Stück STRICHLÄNGE statt über eine feste Zahl
 * Nachbarpunkte. Dadurch glättet sie langsame Züge (Punkte liegen < 1 px auseinander) genauso wie schnelle.
 * – Start, Ende und echte Ecken bleiben exakt stehen; zu ihnen hin läuft die Glättung weich aus (kein Ziehen).
 * – Der Druck wird mitgeglättet → die Strichbreite flattert nicht.
 * – Ist schnell genug, um auch den entstehenden Strich in jedem Bild so zu zeigen: was man sieht, wird gespeichert.
 * `strength` 0 = aus … 1 = kräftig (≈ 1 … 3 Bildschirm-px), `scale` = 1 / Zoom.
 */
export const smoothStroke = (pts: InkPoint[], strength: number, scale = 1): InkPoint[] => {
  const n = pts.length, s = clamp(strength, 0, 1);
  if (n < 4 || s === 0) return pts;
  const sigma = (0.6 + 2.4 * s) * scale, reachMax = 2.5 * sigma, inv = 1 / (2 * sigma * sigma);
  const L = new Float64Array(n);
  for (let i = 1; i < n; i++) L[i] = L[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const fixed = findCorners(pts, 6 * scale);
  fixed[0] = fixed[n - 1] = 1;
  const out: InkPoint[] = new Array(n);
  let segStart = 0;
  for (let i = 0; i < n; i++) {
    if (fixed[i]) { out[i] = pts[i]; segStart = i; continue; }
    let segEnd = i + 1; while (!fixed[segEnd]) segEnd++;
    // symmetrisches Fenster, das zu festen Punkten hin schrumpft → Ecken und Enden werden nicht verschoben
    const r = Math.min(reachMax, L[i] - L[segStart], L[segEnd] - L[i]);
    if (r <= 0) { out[i] = pts[i]; continue; }
    let sx = 0, sy = 0, sp = 0, sw = 0;
    for (let j = i; j >= segStart && L[i] - L[j] <= r; j--) { const d = L[i] - L[j], w = Math.exp(-d * d * inv); sx += pts[j].x * w; sy += pts[j].y * w; sp += pts[j].p * w; sw += w; }
    for (let j = i + 1; j <= segEnd && L[j] - L[i] <= r; j++) { const d = L[j] - L[i], w = Math.exp(-d * d * inv); sx += pts[j].x * w; sy += pts[j].y * w; sp += pts[j].p * w; sw += w; }
    out[i] = { x: sx / sw, y: sy / sw, p: sp / sw };
  }
  return out;
};

/** Entfernt das Zittern am Strichende, das beim Stillhalten des Stifts entsteht. */
export const trimHoldTail = <T extends { x: number; y: number }>(pts: T[], radius: number): T[] => {
  if (pts.length < 3) return pts;
  const last = pts[pts.length - 1];
  let i = pts.length - 2;
  while (i > 0 && Math.hypot(pts[i].x - last.x, pts[i].y - last.y) <= radius) i--;
  return i === pts.length - 2 ? pts : [...pts.slice(0, i + 1), last];
};

/**
 * Haken beim Aufsetzen und Abheben des Stifts entfernen (Apple Pencil: der Stift rutscht beim Aufsetzen/Abheben 1–4 px
 * in eine andere Richtung – das sind die „komischen kleinen Haken“ an Buchstaben). Abgeschnitten wird nur ein sehr kurzes
 * Endstück (≤ 4,5 Bildschirm-px und ≤ 12 % des Strichs), das scharf (> 80°) von der weiteren Zugrichtung abknickt.
 * Punkte, Kommas und kurze Striche bleiben unangetastet. `scale` = 1 / Zoom.
 */
export const trimPenHooks = <T extends { x: number; y: number }>(pts: T[], scale = 1, start = true, end = true): T[] => {
  const n = pts.length;
  if (n < 5) return pts;
  const L = new Float64Array(n);
  for (let i = 1; i < n; i++) L[i] = L[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const total = L[n - 1];
  if (total < 14 * scale) return pts;
  const maxHook = Math.min(4.5 * scale, total * 0.12), reach = Math.min(9 * scale, total * 0.3), cosLimit = Math.cos((80 * Math.PI) / 180);
  const turnCos = (a: T, b: T, c: T) => {
    const ax = b.x - a.x, ay = b.y - a.y, bx = c.x - b.x, by = c.y - b.y, la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    return la > 0.3 * scale && lb > 0 ? (ax * bx + ay * by) / (la * lb) : 1;
  };
  // Ein Haken knickt AUF ENGSTEM RAUM (±1,5 px > 55°); ein enger Bogen (Schlaufe, kleines o) dreht gleichmäßig und bleibt.
  const sharpAt = (i: number) => {
    let j = i; while (j > 0 && L[i] - L[j] < 1.5 * scale) j--;
    let k = i; while (k < n - 1 && L[k] - L[i] < 1.5 * scale) k++;
    return j < i && k > i && turnCos(pts[j], pts[i], pts[k]) < Math.cos((55 * Math.PI) / 180);
  };
  const sharpNear = (i: number) => { for (let k = Math.max(1, i - 2); k <= Math.min(n - 2, i + 2); k++) if (sharpAt(k)) return true; return false; };
  let from = 0, to = n - 1;
  if (start) {
    for (let i = 1; i < n - 2 && L[i] <= maxHook; i++) {
      let k = i + 1; while (k < n - 1 && L[k] - L[i] < reach) k++;
      const c = turnCos(pts[0], pts[i], pts[k]);
      if (c < cosLimit && sharpNear(i)) from = i; // weitester Punkt, der noch scharf abknickt = Knickstelle des Hakens
    }
  }
  if (end) {
    for (let i = n - 2; i > from + 1 && total - L[i] <= maxHook; i--) {
      let k = i - 1; while (k > from && L[i] - L[k] < reach) k--;
      const c = turnCos(pts[k], pts[i], pts[n - 1]);
      if (c < cosLimit && sharpNear(i)) to = i;
    }
  }
  return from === 0 && to === n - 1 ? pts : pts.slice(from, to + 1);
};

/** Gleichmäßig nach Strichlänge neu abtasten (Abstand `step`); Punkte mit fixed[i] = 1 (Ecken, Enden) bleiben exakt erhalten. */
const resampleFixed = (pts: InkPoint[], fixed: Uint8Array, step: number): { pts: InkPoint[]; fixed: Uint8Array } => {
  const out: InkPoint[] = [pts[0]], fx: number[] = [1];
  let a = 0;
  for (let b = 1; b < pts.length; b++) {
    if (!fixed[b] && b !== pts.length - 1) continue;
    // Abschnitt a…b gleichmäßig unterteilen
    let len = 0; for (let i = a + 1; i <= b; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    // fester Abstand ab dem Abschnittsanfang (nicht auf die Länge verteilt): so bleiben schon gezeichnete Punkte
    // stehen, während der Strich live weiterwächst – nur das letzte Stück vor dem nächsten festen Punkt ist kürzer
    const k = Math.max(1, Math.ceil(len / step - 0.35)), d = step;
    let i = a, acc = 0;
    for (let s = 1; s < k; s++) {
      const target = s * d;
      while (i < b) { const seg = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y); if (acc + seg >= target) break; acc += seg; i++; }
      if (i >= b) break;
      const seg = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y), t = seg > 0 ? (target - acc) / seg : 0;
      out.push({ x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, y: pts[i].y + (pts[i + 1].y - pts[i].y) * t, p: pts[i].p + (pts[i + 1].p - pts[i].p) * t });
      fx.push(0);
    }
    out.push(pts[b]); fx.push(1);
    a = b;
  }
  return { pts: out, fixed: Uint8Array.from(fx) };
};

export type BeautifyOptions = { trimStart?: boolean; trimEnd?: boolean };
/**
 * Handschrift verschönern wie GoodNotes – ruhig „wie auf Schienen“, ohne die Buchstabenform zu verändern:
 * 1. Haken beim Aufsetzen/Abheben entfernen (trimPenHooks).
 * 2. Gleichmäßig nach Strichlänge neu abtasten: schnelle und langsame Schrift werden gleich behandelt (früher wurden
 *    schnelle, weit auseinanderliegende Punkte – also gerade lange Striche – fast gar nicht geglättet).
 * 3. Gauß-Glättung, deren Reichweite sich der Form anpasst: in engen Bögen (Buchstaben, Schlaufen) klein, auf geraden
 *    oder flach gebogenen Abschnitten (lange Striche, Unterstreichungen, Bögen) groß → keine Wellen mehr in langen Linien.
 * 4. Echte Ecken (Knick > 62°) und die Strichenden bleiben exakt stehen; der Druck wird mitgeglättet (ruhige Breite).
 * Jeder Ausgabepunkt hängt nur von seiner Umgebung ab → der live angezeigte Strich wächst stabil und springt beim Absetzen nicht.
 * `strength` 0 = aus … 1 = kräftig, `scale` = 1 / Zoom (Bildschirm-px → Dokumenteinheiten).
 */
export const beautifyInk = (input: InkPoint[], strength: number, scale = 1, options: BeautifyOptions = {}): InkPoint[] => {
  const s = clamp(strength, 0, 1);
  if (s === 0 || input.length < 4) return input;
  const pts = trimPenHooks(input, scale, options.trimStart ?? true, options.trimEnd ?? true);
  if (pts.length < 4) return pts;
  const corner = findCorners(pts, 6 * scale);
  corner[0] = corner[pts.length - 1] = 1;
  const r = resampleFixed(pts, corner, 1.1 * scale), P = r.pts, F = r.fixed, n = P.length;
  if (n < 4) return P;
  const L = new Float64Array(n);
  for (let i = 1; i < n; i++) L[i] = L[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
  /** Gauß-Mittel über Strichlänge (Reichweite sig[i] je Punkt) von Spalte `get`; das Fenster schrumpft zu festen Punkten hin. */
  const gauss = (sigAt: (i: number) => number, get: (j: number) => number, keepFixed = true): Float64Array => {
    const res = new Float64Array(n);
    let segStart = 0, segEnd = 0;
    for (let i = 0; i < n; i++) {
      if (F[i]) { segStart = i; if (keepFixed) { res[i] = get(i); continue; } }
      if (segEnd <= i) { segEnd = i + 1; while (segEnd < n - 1 && !F[segEnd]) segEnd++; }
      const sig = sigAt(i), inv = 1 / (2 * sig * sig);
      const rad = keepFixed ? Math.min(2.5 * sig, L[i] - L[segStart], L[Math.min(segEnd, n - 1)] - L[i]) : 2.5 * sig;
      let sv = 0, sw = 0;
      for (let j = i; j >= 0 && L[i] - L[j] <= rad; j--) { const d = L[i] - L[j], w = Math.exp(-d * d * inv); sv += get(j) * w; sw += w; if (keepFixed && j === segStart) break; }
      for (let j = i + 1; j < n && L[j] - L[i] <= rad; j++) { const d = L[j] - L[i], w = Math.exp(-d * d * inv); sv += get(j) * w; sw += w; if (keepFixed && j === segEnd) break; }
      res[i] = sw ? sv / sw : get(i);
    }
    return res;
  };
  // Zwei Reichweiten: fein (bewahrt jede Buchstabenform) und weit (beruhigt lange Striche). Wo die weite Glättung nur
  // Zittern/Wackeln entfernt, wird sie übernommen; wo sie die Form verändern würde (Bögen, Schlaufen, kleine Buchstaben),
  // bleibt die feine. So werden lange Linien ruhig, ohne dass Schrift gestaucht wird.
  const sigFine = (0.7 + 1.5 * s) * scale, sigWide = (2.5 + 4 * s) * scale;
  const X = (j: number) => P[j].x, Y = (j: number) => P[j].y;
  const ax = gauss(() => sigFine, X), ay = gauss(() => sigFine, Y);
  const bx = gauss(() => sigWide, X), by = gauss(() => sigWide, Y);
  // Unterschied weit − fein: bei Wackeln pendelt er von Seite zu Seite (im Mittel ≈ 0), in einem echten Bogen zeigt er
  // beständig nach innen. Darum wird er über ±6 px gemittelt: bleibt ein deutlicher Rest, ist es Form und keine Unruhe.
  const ox = gauss(() => 3.5 * scale, (j) => bx[j] - ax[j], false), oy = gauss(() => 3.5 * scale, (j) => by[j] - ay[j], false);
  const lo = 0.25 * scale, hi = 0.55 * scale, cap = 2.5 * scale;
  const t0 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const bias = Math.hypot(ox[i], oy[i]), raw = Math.hypot(bx[i] - ax[i], by[i] - ay[i]);
    t0[i] = raw > cap ? 0 : clamp((hi - bias) / (hi - lo), 0, 1);
  }
  // Erst „ausdünnen“ (Minimum über ±5 px: in der Nähe eines Bogens nie weit glätten), dann weich überblenden – keine Stufe im Strich
  const te = new Float64Array(n), er = 5 * scale;
  for (let i = 0, j = 0; i < n; i++) {
    while (L[i] - L[j] > er) j++;
    let m = 1; for (let k = j; k < n && L[k] - L[i] <= er; k++) if (t0[k] < m) m = t0[k];
    te[i] = m;
  }
  const t = gauss(() => 2.5 * scale, (j) => te[j], false);
  const pr = gauss(() => 4 * scale, (j) => P[j].p, false); // Druck ruhig → gleichmäßige Breite
  const out: InkPoint[] = new Array(n);
  for (let i = 0; i < n; i++) {
    if (F[i]) { out[i] = { x: P[i].x, y: P[i].y, p: pr[i] }; continue; }
    const k = Math.min(t[i], te[i] + 0.25);
    out[i] = { x: ax[i] + (bx[i] - ax[i]) * k, y: ay[i] + (by[i] - ay[i]) * k, p: pr[i] };
  }
  return out;
};

/**
 * Umriss eines Strichs mit gleitender Breite (für EINE gefüllte Fläche statt vieler einzelner Segmente mit runden Kappen –
 * die überlappenden Kappen ergaben Knubbel und Wackeln). Liefert linke und rechte Randpunkte (x, y abwechselnd).
 */
export const inkOutline = (pts: { x: number; y: number }[], widths: ArrayLike<number>): { left: Float64Array; right: Float64Array } => {
  const n = pts.length, left = new Float64Array(n * 2), right = new Float64Array(n * 2);
  let nx = 0, ny = -1;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty);
    if (l > 1e-9) { nx = -ty / l; ny = tx / l; }
    const h = widths[i] / 2;
    left[i * 2] = pts[i].x + nx * h; left[i * 2 + 1] = pts[i].y + ny * h;
    right[i * 2] = pts[i].x - nx * h; right[i * 2 + 1] = pts[i].y - ny * h;
  }
  return { left, right };
};

/** Douglas-Peucker: liefert die INDIZES der Stützpunkte, die innerhalb der Toleranz die Form beschreiben. */
const rdpIndices = (pts: { x: number; y: number }[], tolerance: number): number[] => {
  const keep = new Uint8Array(pts.length), stack: [number, number][] = [[0, pts.length - 1]];
  keep[0] = keep[pts.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const p = pts[a], q = pts[b], dx = q.x - p.x, dy = q.y - p.y, den = dx * dx + dy * dy;
    let far = tolerance, index = -1;
    for (let i = a + 1; i < b; i++) {
      const t = den ? clamp(((pts[i].x - p.x) * dx + (pts[i].y - p.y) * dy) / den, 0, 1) : 0;
      const dist = Math.hypot(pts[i].x - (p.x + t * dx), pts[i].y - (p.y + t * dy));
      if (dist > far) { far = dist; index = i; }
    }
    if (index >= 0) { keep[index] = 1; stack.push([a, index], [index, b]); }
  }
  const out: number[] = [];
  for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(i);
  return out;
};

type FitLine = { x: number; y: number; ux: number; uy: number };
/** Ausgleichsgerade durch den mittleren Teil eines Segments (die verrundeten Ecken zählen nicht mit). */
const fitSegment = (pts: { x: number; y: number }[], from: number, to: number): FitLine => {
  const trim = Math.floor((to - from) * 0.2), a = from + trim, b = to - trim;
  const chord = () => { const dx = pts[to].x - pts[from].x, dy = pts[to].y - pts[from].y, l = Math.hypot(dx, dy) || 1; return { x: pts[from].x, y: pts[from].y, ux: dx / l, uy: dy / l }; };
  if (b - a < 3) return chord();
  let mx = 0, my = 0; const n = b - a + 1;
  for (let i = a; i <= b; i++) { mx += pts[i].x; my += pts[i].y; }
  mx /= n; my /= n;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = a; i <= b; i++) { const dx = pts[i].x - mx, dy = pts[i].y - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy); // Hauptachse der Punktwolke
  return { x: mx, y: my, ux: Math.cos(angle), uy: Math.sin(angle) };
};

/**
 * Erkennt einen offenen, eckigen Linienzug (typisch: Leitung mit ein bis sieben Knicken)
 * und liefert dessen Eckpunkte. Bögen und Handschrift mit flachen Richtungswechseln
 * werden abgelehnt (null), damit Buchstaben nicht versehentlich begradigt werden.
 */
export type PolylineOptions = {
  /** Höchstzahl gerader Teilstücke (Leitung mit n−1 Knicken). */
  maxSegments?: number;
  /** Kürzestes erlaubtes Teilstück in Dokumenteinheiten; kürzere Züge (typisch Handschrift) werden abgelehnt. */
  minSegment?: number;
  /** Nur Züge, deren Teilstücke höchstens so viele Grad von waagerecht/senkrecht abweichen (typische Schaltbild-Leitung). */
  axisDegrees?: number;
};
export const recognizePolyline = <T extends { x: number; y: number }>(pts: T[], options: PolylineOptions = {}): { x: number; y: number }[] | null => {
  if (pts.length < 4) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const diag = Math.hypot(x1 - x0, y1 - y0);
  if (diag < 28) return null;
  let idx = rdpIndices(pts, Math.max(4, diag * 0.04));
  // kleine Haken am Anfang/Ende (Aufsetzen und Absetzen des Stifts) verwerfen
  const minSeg = Math.max(12, diag * 0.07);
  const segLen = (i: number) => Math.hypot(pts[idx[i + 1]].x - pts[idx[i]].x, pts[idx[i + 1]].y - pts[idx[i]].y);
  while (idx.length > 3 && segLen(0) < minSeg) idx = [idx[0], ...idx.slice(2)];
  while (idx.length > 3 && segLen(idx.length - 2) < minSeg) idx = [...idx.slice(0, -2), idx[idx.length - 1]];
  if (idx.length < 3 || idx.length > 9) return null;
  for (let i = 0; i < idx.length - 1; i++) if (segLen(i) < minSeg) return null;
  for (let i = 1; i < idx.length - 1; i++) {
    const p = pts[idx[i - 1]], c = pts[idx[i]], q = pts[idx[i + 1]];
    const ax = c.x - p.x, ay = c.y - p.y, bx = q.x - c.x, by = q.y - c.y;
    const turn = (Math.acos(clamp((ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by)), -1, 1)) * 180) / Math.PI;
    if (turn < 48 || turn > 150) return null;
  }
  // Ecken dort setzen, wo sich die Ausgleichsgeraden benachbarter Segmente schneiden – so bleiben
  // verrundet gezeichnete Knicke nicht als schiefe Stücke stehen.
  const lines = idx.slice(0, -1).map((from, i) => fitSegment(pts, from, idx[i + 1]));
  const project = (p: { x: number; y: number }, l: FitLine) => { const t = (p.x - l.x) * l.ux + (p.y - l.y) * l.uy; return { x: l.x + l.ux * t, y: l.y + l.uy * t }; };
  const corners: { x: number; y: number }[] = [project(pts[0], lines[0])];
  for (let i = 1; i < idx.length - 1; i++) {
    const a = lines[i - 1], b = lines[i], den = a.ux * b.uy - a.uy * b.ux, raw = pts[idx[i]];
    let corner = { x: raw.x, y: raw.y };
    if (Math.abs(den) > 0.2) {
      const t = ((b.x - a.x) * b.uy - (b.y - a.y) * b.ux) / den, hit = { x: a.x + a.ux * t, y: a.y + a.uy * t };
      if (Math.hypot(hit.x - raw.x, hit.y - raw.y) <= Math.max(minSeg, 16)) corner = hit;
    }
    corners.push(corner);
  }
  corners.push(project(pts[pts.length - 1], lines[lines.length - 1]));
  // Strengere Bedingungen für automatisches Begradigen: nur wenige, lange, achsenparallele Teilstücke
  const segments = corners.length - 1;
  if (options.maxSegments !== undefined && segments > options.maxSegments) return null;
  for (let i = 0; i < segments; i++) {
    const dx = corners[i + 1].x - corners[i].x, dy = corners[i + 1].y - corners[i].y, len = Math.hypot(dx, dy);
    if (options.minSegment !== undefined && len < options.minSegment) return null;
    if (options.axisDegrees !== undefined) {
      const off = (Math.min(Math.abs(Math.atan2(dy, dx)) % (Math.PI / 2), Math.PI / 2 - (Math.abs(Math.atan2(dy, dx)) % (Math.PI / 2))) * 180) / Math.PI;
      if (off > options.axisDegrees) return null;
    }
  }
  return corners;
};
