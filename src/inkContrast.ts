// Tinte immer in ihrer echten Farbe. Im Notiz-Modus bekommt schlecht sichtbare Tinte
// (Weiß auf Weiß, Schwarz auf dunklem Papier) nur in der Anzeige einen feinen Umriss.
// Im Zeichnen-Modus („art“) wird nichts angepasst – dort ist Weiß auf Weiß gewollt.

export type InkMode = "note" | "art";

/** Relative Leuchtdichte nach WCAG; null bei Farben, die nicht als #rrggbb vorliegen. */
export const luminance = (hex: string): number | null => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(m[1].slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Kontrastverhältnis 1 … 21 (WCAG); 21 = Schwarz auf Weiß. Unbekannte Farben gelten als gut sichtbar. */
export const contrastRatio = (a: string, b: string): number => {
  const la = luminance(a), lb = luminance(b);
  if (la === null || lb === null) return 21;
  const hi = Math.max(la, lb), lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
};

/** Unter diesem Kontrast gilt Handschrift als schlecht sichtbar (Gelb #f59e0b auf Weiß ≈ 2,1 bleibt ohne Umriss). */
export const LOW_CONTRAST = 1.6;

/**
 * Umrissfarbe für einen Notiz-Strich auf dem gegebenen Papier – oder null, wenn keiner nötig ist.
 * Zeichnungen (mode „art“) bekommen nie einen Umriss.
 */
export const inkHalo = (ink: string, paper: string, mode: InkMode | undefined): string | null => {
  if (mode === "art") return null;
  if (contrastRatio(ink, paper) >= LOW_CONTRAST) return null;
  const lp = luminance(paper) ?? 1;
  return lp > 0.4 ? "#64748b" : "#cbd5e1"; // helles Papier: grauer Rand · dunkles Papier: heller Rand
};

/** Gleicher Umriss als CSS text-shadow (Textfelder). */
export const haloShadow = (halo: string | null, px = 1) =>
  halo ? `0 0 ${px}px ${halo}, 0 0 ${px}px ${halo}, 0 0 ${px * 2}px ${halo}` : undefined;
