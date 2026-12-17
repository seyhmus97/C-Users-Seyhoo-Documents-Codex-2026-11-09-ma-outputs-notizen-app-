import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Gemeinsame oberste Ebene für Fenster und Menüs (Auftrag 17.12.2026, A1/A2).
 *
 * Warum: Die Glasleisten haben `backdrop-filter` und bilden dadurch eine eigene Ebene. Ein Fenster darin kann
 * nie über Inhalte gelegt werden, die später im Dokument stehen (Ordner, Notizen, Handschrift) – egal wie groß
 * sein z-index ist. Außerdem wirkt der Weichzeichner eines Glasfensters in einer Glasleiste nicht.
 *
 * Lösung: Das Fenster wird direkt unter <body> in `#xnts-layer` gezeichnet. Dort liegt ein unsichtbarer Kasten,
 * der genau über dem bisherigen Bezugselement (nächster positionierter Vorfahr) steht. Die bestehenden Regeln
 * (`position:absolute; top:calc(100% + 8px); left:50%` …) gelten deshalb unverändert.
 * Feste Reihenfolge der Ebenen: siehe `--xnts-z-*` in style.css.
 */
let rootEl: HTMLElement | null = null;
function layerRoot() {
  if (rootEl?.isConnected) return rootEl;
  rootEl = document.getElementById("xnts-layer");
  if (!rootEl) {
    rootEl = document.createElement("div");
    rootEl.id = "xnts-layer";
    rootEl.className = "xnts-layer";
    document.body.appendChild(rootEl);
  }
  return rootEl;
}

/** Nächster Vorfahr mit eigener Positionierung = bisheriges Bezugselement von `position:absolute`. */
function anchorOf(mark: HTMLElement) {
  let el = mark.parentElement;
  while (el && el !== document.body && getComputedStyle(el).position === "static") el = el.parentElement;
  return el ?? document.body;
}

export default function Layer({ children, className }: { children: ReactNode; className?: string }) {
  const mark = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => { setHost(layerRoot()); }, []);
  useLayoutEffect(() => {
    if (!host || !mark.current) return;
    const anchor = anchorOf(mark.current);
    let raf = 0, last = "";
    // Nur solange das Fenster offen ist: Lage des Bezugselements je Bild nachführen (Leiste ändert Breite, Bildlauf …).
    // Schreibt direkt ins DOM – kein React-Neuzeichnen.
    const place = () => {
      const b = box.current;
      if (b) {
        const r = anchor.getBoundingClientRect();
        const key = `${r.left}|${r.top}|${r.width}|${r.height}`;
        if (key !== last) {
          last = key;
          b.style.left = `${r.left}px`; b.style.top = `${r.top}px`; b.style.width = `${r.width}px`; b.style.height = `${r.height}px`;
        }
      }
      raf = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(raf);
  }, [host]);
  return <>
    <span ref={mark} className="xnts-layer__mark" hidden />
    {host && createPortal(<div ref={box} className={"xnts-layer__box" + (className ? ` ${className}` : "")}>{children}</div>, host)}
  </>;
}
