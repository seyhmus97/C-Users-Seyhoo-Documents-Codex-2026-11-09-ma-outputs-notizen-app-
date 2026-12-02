import { useId } from "react";
import type { PenKind } from "./penTypes";

/** Aussehen der Stiftablage (Einstellungen): ganzer Stift in seiner Farbe, helle Keramik mit Farbring oder feine Umrisse. */
export type PenDesign = "farbe" | "keramik" | "linie";
export type GlyphKind = PenKind | "tape";

type Shape = { body: string; wood?: string; metal: string; band?: string; tip: string; shine: string; detail?: string };
// Gezeichnet mit der Spitze nach unten (0..28 × 0..72) und um (14|54) gedreht: in der Ablage zeigt nur die Spitze nach oben.
const SHAPES: Record<GlyphKind, Shape> = {
  ballpoint: { body: "M9.5 6a4.5 4.5 0 0 1 9 0V50H9.5z M9.5 50h9l-3.2 12h-2.6z", metal: "M9.5 44h9v3.5h-9z M17 4h2.2v24H17z", band: "M9.5 40h9v3h-9z", tip: "M12.7 62h2.6l-1.3 5z", shine: "M11 7h1.6v36H11z" },
  fountain: { body: "M8.5 7a5.5 5.5 0 0 1 11 0V38H8.5z M9.5 42h9l-1.5 6h-6z", metal: "M8.5 38h11v4h-11z M18.4 5h1.8v22h-1.8z", band: "M8.5 33h11v3h-11z", tip: "M10.6 48h6.8L15 64l-1 4.5-1-4.5z", shine: "M10 8h1.8v28H10z", detail: "M14 52v12" },
  pencil: { body: "M9 4h10v44H9z", wood: "M9 48h10l-3.6 12h-2.8z", metal: "M9 4h10v4H9z", band: "M9 4h10v44H9z", tip: "M12.6 60h2.8L14 66z", shine: "M10.5 9h2v38h-2z", detail: "M14 9v38" },
  marker: { body: "M7 8a7 4 0 0 1 14 0V44H7z M9 44h10v10H9z", metal: "M7 38h14v3H7z", band: "M7 30h14v6H7z", tip: "M10.5 54h7v5l-7 4z", shine: "M8.6 9h2v28h-2z" },
  tape: { body: "M3 46a11 11 0 1 0 22 0a11 11 0 1 0-22 0z M9 46a5 5 0 1 1 10 0a5 5 0 1 1-10 0z", metal: "M9 46a5 5 0 1 0 10 0a5 5 0 1 0-10 0z", tip: "M14 35h12v9H14z", shine: "M6 42a8 8 0 0 1 6-6v2a6 6 0 0 0-4.5 4.5z", detail: "M26 35v9" },
};

/**
 * Stift in der Ablage: nur die Spitze ragt heraus, Spitze und Farbring zeigen die eigene Farbe des Stifts.
 * `ink` ist die Farbe der Linienkontur (passend zur hellen oder dunklen Leiste).
 */
export default function PenGlyph({ kind, color, className = "", design = "farbe", ink = "#191620" }: { kind: GlyphKind; color: string; className?: string; design?: PenDesign; ink?: string }) {
  const id = useId().replace(/:/g, "");
  const s = SHAPES[kind], tape = kind === "tape", line = design === "linie", ceramic = design === "keramik";
  const tipFill = tape ? "#e7eef8" : color;
  const bodyFill = tape ? (line ? "none" : "#cfdbea") : ceramic ? `url(#c${id})` : line ? "none" : color;
  const stroke = line ? ink : ceramic ? "rgb(0 0 0 / 28%)" : "none", sw = line ? 1.3 : ceramic ? 0.6 : 0;
  return <svg viewBox={tape ? "-6 28 40 62" : "-6 36 40 62"} className={className} aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`c${id}`} x1="0" x2="1"><stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="#ece8e1" /><stop offset="1" stopColor="#bdb6aa" /></linearGradient>
      <linearGradient id={`m${id}`} x1="0" x2="1"><stop offset="0" stopColor="#f4f5f7" /><stop offset=".5" stopColor="#a9adb6" /><stop offset="1" stopColor="#e3e5ea" /></linearGradient>
    </defs>
    <g transform={tape ? undefined : "rotate(180 14 54)"} strokeLinejoin="round">
      <path d={s.body} fill={bodyFill} stroke={stroke} strokeWidth={sw} fillRule="evenodd" />
      {s.wood && <path d={s.wood} fill={line ? "none" : "#e9cfa6"} stroke={stroke} strokeWidth={sw} />}
      <path d={s.metal} fill={line ? "none" : ceramic ? `url(#m${id})` : "rgb(255 255 255 / 85%)"} />
      {s.band && !line && <path d={s.band} fill={tipFill} />}
      <path d={s.tip} fill={tipFill} />
      {!line && <path d={s.shine} fill="#fff" fillOpacity={ceramic ? 0.55 : 0.3} />}
      {s.detail && <path d={s.detail} fill="none" stroke="#1b1822" strokeOpacity={0.45} strokeWidth={0.8} strokeLinecap="round" />}
    </g>
  </svg>;
}
