// „Seite hier teilen“: eine PDF-Seite wird in zwei Blöcke (oben/unten) geschnitten, damit dazwischen Platz eingefügt werden kann
// (z. B. Handout mit zwei Folien pro Seite). Reine Logik ohne DOM/React – darum direkt mit node:test prüfbar.

/** Sichtbarer Ausschnitt einer PDF-Seite: `top` = Versatz in die Seite, `full` = Höhe der ganzen Seite (beides in Einheiten). */
export type Crop = { top: number; full: number };
export type PageBlock = { id: string; kind: "pdf" | "blank"; height: number; gap: number; docId?: string; pageNum?: number; crop?: Crop };

/** Mindesthöhe jeder Hälfte – schmalere Streifen lassen sich weder sinnvoll beschreiben noch treffen. */
export const MIN_PART = 40;

export const cropOf = (b: PageBlock): Crop => b.crop ?? { top: 0, full: b.height };

/** Welcher Teil der Seite ist zu sehen? undefined = ganze Seite. */
export const partOf = (b: PageBlock): "oben" | "unten" | "Mitte" | undefined => {
  if (b.kind !== "pdf" || !b.crop) return undefined;
  const c = b.crop, atTop = c.top <= 0.5, atBottom = c.top + b.height >= c.full - 0.5;
  if (atTop && atBottom) return undefined;
  return atTop ? "oben" : atBottom ? "unten" : "Mitte";
};

/**
 * Teilt den PDF-Block `id` bei `at` (Einheiten ab seiner Oberkante). Der obere Teil behält die id, der untere bekommt `newId`
 * und übernimmt den Platz (gap), der bisher unter der Seite lag. Liefert null, wenn die Stelle zu nah am Rand liegt.
 */
export const splitBlocks = <B extends PageBlock>(blocks: B[], id: string, at: number, newId: string, minGap: number): { blocks: B[]; upper: B; lower: B } | null => {
  const i = blocks.findIndex((b) => b.id === id), b = blocks[i];
  if (!b || b.kind !== "pdf") return null;
  const cut = Math.round(at);
  if (cut < MIN_PART || cut > b.height - MIN_PART) return null;
  const c = cropOf(b);
  const upper = { ...b, height: cut, gap: minGap, crop: { top: c.top, full: c.full } } as B;
  const lower = { ...b, id: newId, height: b.height - cut, gap: b.gap, crop: { top: c.top + cut, full: c.full } } as B;
  const next = blocks.slice();
  next.splice(i, 1, upper, lower);
  return { blocks: next, upper, lower };
};

/** Gehören Block i und i+1 zur selben PDF-Seite und schließen lückenlos aneinander an (oben + unten einer Teilung)? */
export const canMerge = (blocks: PageBlock[], i: number): boolean => {
  const a = blocks[i], b = blocks[i + 1];
  if (!a || !b || a.kind !== "pdf" || b.kind !== "pdf" || !a.crop || !b.crop) return false;
  return a.docId === b.docId && a.pageNum === b.pageNum && Math.abs(a.crop.full - b.crop.full) < 0.5 && Math.abs(a.crop.top + a.height - b.crop.top) < 0.5;
};

/** Fügt Block i und i+1 wieder zusammen (Umkehrung von splitBlocks). Der Platz unter dem unteren Teil bleibt erhalten. */
export const mergeBlocks = <B extends PageBlock>(blocks: B[], i: number): { blocks: B[]; upperId: string; lowerId: string; offset: number } | null => {
  if (!canMerge(blocks, i)) return null;
  const a = blocks[i], b = blocks[i + 1], top = a.crop!.top, height = a.height + b.height, full = a.crop!.full;
  const whole = top <= 0.5 && Math.abs(height - full) < 0.5;
  const merged = { ...a, height: whole ? full : height, gap: b.gap } as B;
  if (whole) delete merged.crop; else merged.crop = { top, full };
  const next = blocks.slice();
  next.splice(i, 2, merged);
  return { blocks: next, upperId: a.id, lowerId: b.id, offset: a.height };
};

/**
 * Vorschlag für die Schnittstelle: Mitte des breitesten weißen Querstreifens (z. B. zwischen zwei Folien), möglichst nahe der
 * Seitenmitte. `rowInk[r]` = Anteil dunkler Pixel in Zeile r (0 = leer). Liefert den Anteil 0–1 der Höhe, ohne Treffer 0,5.
 */
export const suggestSplit = (rowInk: ArrayLike<number>): number => {
  const n = rowInk.length;
  if (n < 10) return 0.5;
  const blank = (r: number) => rowInk[r] < 0.004, lo = Math.floor(n * 0.15), hi = Math.ceil(n * 0.85);
  let best = -1, bestScore = 0;
  for (let r = lo; r < hi; ) {
    if (!blank(r)) { r++; continue; }
    let e = r;
    while (e < hi && blank(e)) e++;
    const len = e - r, mid = (r + e) / 2, score = len * (1 - Math.abs(mid / n - 0.5) * 1.2);
    if (len >= Math.max(3, n * 0.01) && score > bestScore) { bestScore = score; best = mid; }
    r = e;
  }
  return best < 0 ? 0.5 : best / n;
};
