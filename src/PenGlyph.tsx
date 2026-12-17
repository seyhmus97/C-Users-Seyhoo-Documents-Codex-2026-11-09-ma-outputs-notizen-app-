import { useId } from "react";
import type { PenKind } from "./penTypes";

/** Aussehen der Stiftablage (Einstellungen): ganzer Stift in seiner Farbe, helle Keramik mit Farbring oder feine Umrisse. */
export type PenDesign = "farbe" | "keramik" | "linie";
export type GlyphKind = PenKind | "tape";

/**
 * Gezeichnet mit der Spitze nach oben in 40 × 62. Jede Art hat eine eigene, breite Form, damit sie auch klein erkennbar ist:
 * Kugelschreiber (Kegel + feine Mine), Füller (Feder mit Schlitz), Bleistift (Holzkegel + Kanten), Marker (breite Schrägspitze).
 * neck = heller Teil zwischen Spitze und Schaft, band = breiter Farbring, lines = feine Innenlinien.
 */
type Shape = { body: string; neck: string; band: string; tip: string; shine: string; lines?: string; wood?: boolean };
const SHAPES: Record<PenKind, Shape> = {
  ballpoint: { tip: "M18 3.5Q20 1 22 3.5L23.4 11H16.6z", neck: "M16.6 11h6.8L29 25H11z", body: "M11 25h18v38H11z", band: "M11 30h18v9H11z", shine: "M14 41h3v22h-3z", lines: "M11 25h18" },
  fountain: { tip: "M20 2l7.5 15q1 5-2 9h-11q-3-4-2-9z", neck: "M13.5 26h13l2 6h-17z", body: "M9 35q0-3 3-3h16q3 0 3 3v28H9z", band: "M9 37h22v8H9z", shine: "M12.5 47h3.2v16h-3.2z", lines: "M20 4v11" },
  pencil: { tip: "M20 2l4.4 9.5h-8.8z", neck: "M15.6 11.5h8.8L31 26l-3.6-2.2L23.6 26 20 23.8 16.4 26l-3.8-2.2L9 26z", body: "M9 26l3.6-2.2 3.8 2.2 3.6-2.2 3.6 2.2 3.8-2.2L31 26v37H9z", band: "M9 34h22v8H9z", shine: "M11.5 44h3v19h-3z", lines: "M16.4 26v37M23.6 26v37", wood: true },
  marker: { tip: "M13 12L27 4v14H13z", neck: "M11 18h18l2 8H9z", body: "M6 29q0-3 3-3h22q3 0 3 3v34H6z", band: "M6 32h28v11H6z", shine: "M9.5 45h4v18h-4z" },
};

/** Die Kontur ist immer doppelt: außen hell, innen dunkel. So hebt sich der Stift von dunklem wie hellem Glas ab, egal welche Tinte. */
export default function PenGlyph({ kind, color, className = "", design = "farbe" }: { kind: GlyphKind; color: string; className?: string; design?: PenDesign }) {
  const id = useId().replace(/:/g, "");
  const line = design === "linie", edge = "#23252b", halo = "#ffffff";
  if (kind === "tape") return <svg viewBox="0 0 40 62" className={className} aria-hidden="true" focusable="false">
    <path d="M20 16a17 17 0 1 0 0 34H38V39H35.6A17 17 0 0 0 20 16z" fill={line ? "none" : "#dbe6f4"} stroke={line ? "currentColor" : halo} strokeWidth={line ? 1.8 : 3.4} strokeLinejoin="round" />
    <path d="M20 16a17 17 0 1 0 0 34H38V39H35.6A17 17 0 0 0 20 16z" fill={line ? "none" : "#dbe6f4"} stroke={line ? "currentColor" : edge} strokeWidth="1.4" strokeLinejoin="round" />
    <circle cx="20" cy="33" r="7.5" fill={line ? "none" : "#8fa6c2"} stroke={line ? "currentColor" : edge} strokeWidth="1.4" />
    <path d="M27 50h11" stroke={line ? "currentColor" : "#5f7ea6"} strokeWidth="2.4" />
  </svg>;
  const s = SHAPES[kind], all = s.tip + s.neck + s.body;
  return <svg viewBox="0 0 40 62" className={className} aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`c${id}`} x1="0" x2="1"><stop offset="0" stopColor="#ffffff" /><stop offset=".6" stopColor="#f1efeb" /><stop offset="1" stopColor="#c9c4bb" /></linearGradient>
    </defs>
    <g strokeLinejoin="round" strokeLinecap="round">
      {!line && <path d={all} fill={halo} stroke={halo} strokeWidth={4} />}
      {line ? <path d={all} fill="none" stroke="currentColor" strokeWidth={1.7} /> : <>
        <path d={s.body} fill={design === "keramik" ? `url(#c${id})` : color} />
        <path d={s.neck} fill={s.wood ? "#efcf9c" : "#d5d8de"} />
        <path d={s.shine} fill="#fff" fillOpacity={design === "keramik" ? 0.8 : 0.35} />
      </>}
      <path d={s.band} fill={color} />
      <path d={s.tip} fill={color} />
      {!line && <path d={all} fill="none" stroke={edge} strokeWidth={1.3} />}
      {s.lines && <path d={s.lines} fill="none" stroke={line ? "currentColor" : kind === "fountain" ? "#fff" : edge} strokeOpacity={line ? 1 : kind === "fountain" ? 0.9 : 0.45} strokeWidth={1.1} />}
    </g>
  </svg>;
}
