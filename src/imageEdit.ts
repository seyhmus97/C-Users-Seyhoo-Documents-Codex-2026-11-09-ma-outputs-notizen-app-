// Teile aus einem eingefügten Bild (z. B. PDF-Ausschnitt) herauslösen. Reine Pixelrechnung ohne DOM – direkt testbar.
export type EditPt = { x: number; y: number };

const inside = (x: number, y: number, poly: EditPt[]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
    if (poly[i].y > y !== poly[j].y > y && x < ((poly[j].x - poly[i].x) * (y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) c = !c;
  return c;
};

/** Lasso-Fläche als Pixelmaske (Scanline, Pixelmitte zählt) samt Rahmen. */
export const polyMask = (w: number, h: number, poly: EditPt[]) => {
  const mask = new Uint8Array(w * h);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  const ya = Math.max(0, Math.floor(Math.min(...poly.map((p) => p.y)))), yb = Math.min(h - 1, Math.ceil(Math.max(...poly.map((p) => p.y))));
  for (let y = ya; y <= yb; y++) {
    const cy = y + 0.5, xs: number[] = [];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (poly[i].y > cy !== poly[j].y > cy) xs.push(((poly[j].x - poly[i].x) * (cy - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x);
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x < Math.min(w, xs[k + 1] - 0.5); x++) {
      mask[y * w + x] = 1; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return { mask, x0, y0, x1, y1 };
};

/**
 * Welche Pixel gehören zum umfahrenen Teil? Ergebnis: Maske (1 = herauslösen) und Rahmen, oder null, wenn dort nichts ist.
 * – Bild mit durchsichtigem Papier (PDF-Ausschnitt): ganze Zeichen. Liegt ein Zeichen mindestens zur Hälfte in der Schleife,
 *   wird es vollständig genommen; ein nur gestreiftes Nachbarzeichen bleibt ganz. Ragt etwas Großes (Bruchstrich, langer Pfeil,
 *   Rahmen) weit über die Schleife hinaus, zählt nur das Stück darin.
 * – Deckendes Bild (Foto, Scan): genau die umfahrene Fläche.
 */
export const pickPart = (data: Uint8ClampedArray, w: number, h: number, poly: EditPt[], minAlpha = 20): { mask: Uint8Array; x0: number; y0: number; x1: number; y1: number } | null => {
  const m = polyMask(w, h, poly);
  if (m.x1 < 0) return null;
  let solid = 0, all = 0;
  for (let y = m.y0; y <= m.y1; y += 2) for (let x = m.x0; x <= m.x1; x += 2) if (m.mask[y * w + x]) { all++; if (data[(y * w + x) * 4 + 3] >= 250) solid++; }
  if (all && solid / all > 0.92) return m;
  const out = new Uint8Array(w * h), seen = new Uint8Array(w * h), lw = m.x1 - m.x0 + 1, lh = m.y1 - m.y0 + 1;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  let stack = new Int32Array(4096);
  for (let sy = m.y0; sy <= m.y1; sy++) for (let sx = m.x0; sx <= m.x1; sx++) {
    const s = sy * w + sx;
    if (!m.mask[s] || seen[s] || data[s * 4 + 3] < minAlpha) continue;
    // zusammenhängendes Zeichen (8er-Nachbarschaft) ab diesem Pixel einsammeln
    let top = 0, read = 0, n = 0, inn = 0, bx0 = w, by0 = h, bx1 = 0, by1 = 0;
    stack[top++] = s; seen[s] = 1;
    while (read < top) {
      const i = stack[read++], x = i % w, y = (i - x) / w;
      n++; if (m.mask[i]) inn++;
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (seen[j] || data[j * 4 + 3] < minAlpha) continue;
        seen[j] = 1;
        if (top === stack.length) { const b = new Int32Array(stack.length * 2); b.set(stack); stack = b; }
        stack[top++] = j;
      }
    }
    const whole = inn >= n * 0.5, large = !whole && (bx1 - bx0 + 1 > lw * 1.15 || by1 - by0 + 1 > lh * 1.15);
    if (!whole && !large) continue;
    for (let k = 0; k < top; k++) { const i = stack[k]; if (!whole && !m.mask[i]) continue; out[i] = 1; const x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return null;
  // blasser Rand der Kantenglättung (unter minAlpha) kommt mit, sonst bliebe ein Schatten des Zeichens stehen
  const grown = out.slice();
  for (let y = Math.max(0, y0 - 2); y <= Math.min(h - 1, y1 + 2); y++) for (let x = Math.max(0, x0 - 2); x <= Math.min(w - 1, x1 + 2); x++) {
    const i = y * w + x, a = data[i * 4 + 3];
    if (out[i] || !a || a >= minAlpha) continue;
    for (let dy = -2; dy <= 2 && !grown[i]; dy++) for (let dx = -2; dx <= 2; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h && out[ny * w + nx]) { grown[i] = 1; break; } }
  }
  return { mask: grown, x0: Math.max(0, x0 - 2), y0: Math.max(0, y0 - 2), x1: Math.min(w - 1, x1 + 2), y1: Math.min(h - 1, y1 + 2) };
};

/** Schneidet die Lasso-Schleife ein Rechteck (Bildrahmen)? Ecke innen, Punkt innen oder Kanten kreuzen sich. */
export const polyTouchesRect = (poly: EditPt[], r: { x0: number; y0: number; x1: number; y1: number }) => {
  if (poly.some((p) => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1)) return true;
  return inside((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, poly) || inside(r.x0, r.y0, poly) || inside(r.x1, r.y1, poly);
};
