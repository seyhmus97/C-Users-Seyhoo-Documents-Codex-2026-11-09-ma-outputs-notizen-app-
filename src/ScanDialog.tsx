import { useEffect, useRef, useState } from "react";
import { defaultCorners, detectDocument, enhance, guessSize, layoutA4, mmToPx, orderCorners, quadAspect, rotate90, SCAN_SIZES, warp, type Pt, type ScanMode } from "./docScan";
import { saveFile } from "./saveFile";

/** Ein gescanntes Teil: fertiges Bild (300 dpi) und seine echte Größe in mm */
export type ScanResult = { blob: Blob; wMm: number; hMm: number };
type Shot = { id: string; bmp: ImageBitmap; w: number; h: number; corners: Pt[]; mode: ScanMode; size: string; rot: number; auto: boolean };
type Done = { canvas: HTMLCanvasElement; wMm: number; hMm: number };

const MAX_SRC = 4000;
const toCanvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const blobOf = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Bild konnte nicht erzeugt werden"))), "image/jpeg", 0.92));
const pixels = (bmp: ImageBitmap, w: number, h: number) => { const c = toCanvas(w, h), x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(bmp, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data; c.width = c.height = 0; return d; };
const MODES: [ScanMode, string][] = [["farbe", "Farbe"], ["dokument", "Dokument"], ["grau", "Graustufen"]];

/**
 * Dokumentenscanner: Fotos aufnehmen oder aus der Galerie wählen, Ecken prüfen (automatisch gefunden, ziehbar), Größe und
 * Farbmodus wählen. Ergebnis: Bilder in echter Größe, die untereinander auf eine frei wählbare Seite kommen – oder als A4-PDF.
 */
export default function ScanDialog({ pages, page, onInsert, onClose }: { pages: { id: string; label: string }[]; page: string; onInsert: (items: ScanResult[], pageId: string) => void; onClose: () => void }) {
  const [shots, setShots] = useState<Shot[]>([]);
  const [cur, setCur] = useState(0);
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState<Done[] | null>(null);
  const [target, setTarget] = useState(page);
  const camRef = useRef<HTMLInputElement>(null), galRef = useRef<HTMLInputElement>(null), boxRef = useRef<SVGSVGElement>(null);
  useEffect(() => () => shots.forEach((s) => s.bmp.close()), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy("Ränder werden gesucht …"); setDone(null);
    const next: Shot[] = [];
    for (const f of [...files]) {
      try {
        let bmp = await createImageBitmap(f);
        const k = Math.min(1, MAX_SRC / Math.max(bmp.width, bmp.height));
        if (k < 1) { const s = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * k), resizeHeight: Math.round(bmp.height * k), resizeQuality: "high" }); bmp.close(); bmp = s; }
        const w = bmp.width, h = bmp.height, s = 360 / Math.max(w, h), sw = Math.max(8, Math.round(w * s)), sh = Math.max(8, Math.round(h * s));
        const found = detectDocument(pixels(bmp, sw, sh), sw, sh), corners = found ? found.map((p) => ({ x: p.x / s, y: p.y / s })) : defaultCorners(w, h);
        next.push({ id: Math.random().toString(36).slice(2), bmp, w, h, corners, mode: "farbe", size: guessSize(quadAspect(corners)), rot: 0, auto: !!found });
      } catch { /* nicht lesbares Bild überspringen */ }
    }
    setShots((s) => { setCur(s.length); return [...s, ...next]; }); setBusy("");
  };
  const edit = (patch: Partial<Shot>) => { setDone(null); setShots((s) => s.map((x, i) => (i === cur ? { ...x, ...patch } : x))); };
  const remove = (i: number) => { setDone(null); setShots((s) => { s[i]?.bmp.close(); return s.filter((_, j) => j !== i); }); setCur((c) => Math.max(0, Math.min(c, shots.length - 2))); };

  /** Ecke ziehen (Koordinaten im Originalbild) */
  const drag = (e: React.PointerEvent, k: number) => {
    const svg = boxRef.current, s = shots[cur]; if (!svg || !s) return;
    e.preventDefault(); e.stopPropagation(); (e.target as Element).setPointerCapture?.(e.pointerId);
    const mv = (ev: PointerEvent) => { const r = svg.getBoundingClientRect(), x = Math.max(0, Math.min(s.w, ((ev.clientX - r.left) / r.width) * s.w)), y = Math.max(0, Math.min(s.h, ((ev.clientY - r.top) / r.height) * s.h)); setShots((all) => all.map((q, i) => (i === cur ? { ...q, corners: q.corners.map((c, j) => (j === k ? { x, y } : c)), auto: false } : q))); setDone(null); };
    const up = () => { window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); setShots((all) => all.map((q, i) => (i === cur ? { ...q, corners: orderCorners(q.corners) } : q))); };
    window.addEventListener("pointermove", mv, true); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
  };

  /** Alle Teile entzerren, drehen, Licht ausgleichen – in echter Größe mit 300 dpi */
  const render = async (): Promise<Done[]> => {
    if (done) return done;
    const out: Done[] = [];
    for (const [n, s] of shots.entries()) {
      setBusy(`Teil ${n + 1} von ${shots.length} wird bearbeitet …`); await new Promise((r) => setTimeout(r, 30));
      const q = orderCorners(s.corners), land = quadAspect(q) >= 1, preset = SCAN_SIZES.find((z) => z.id === s.size);
      // Maße vor dem Drehen: die längere Seite liegt dort, wo sie im Foto liegt
      let [a, b] = preset ? preset.mm : [150, 150 / Math.max(quadAspect(q), 1 / quadAspect(q))];
      if (!preset && !land) [a, b] = [b, a];
      const [wMm, hMm] = preset ? (land ? [b, a] : [a, b]) : [a, b];
      const W = mmToPx(wMm), H = mmToPx(hMm);
      let px = enhance(warp(pixels(s.bmp, s.w, s.h), s.w, s.h, q, W, H), W, H, s.mode), w = W, h = H;
      for (let r = 0; r < s.rot % 4; r++) { px = rotate90(px, w, h); [w, h] = [h, w]; }
      const c = toCanvas(w, h); c.getContext("2d")!.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
      out.push({ canvas: c, wMm: s.rot % 2 ? hMm : wMm, hMm: s.rot % 2 ? wMm : hMm });
    }
    setBusy(""); setDone(out); return out;
  };
  const insert = async () => { const d = await render(); setBusy("Wird eingefügt …"); const items = await Promise.all(d.map(async (x) => ({ blob: await blobOf(x.canvas), wMm: x.wMm, hMm: x.hMm }))); setBusy(""); onInsert(items, target); };
  const sharePdf = async () => {
    const d = await render(); setBusy("PDF wird erstellt …");
    const { jsPDF } = await import("jspdf"), pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
    layoutA4(d.map((x) => ({ w: x.wMm, h: x.hMm }))).forEach((pg, k) => { if (k) pdf.addPage("a4", "portrait"); for (const it of pg) pdf.addImage(d[it.i].canvas.toDataURL("image/jpeg", 0.92), "JPEG", it.x, it.y, it.w, it.h); });
    setBusy(""); await saveFile(pdf.output("blob"), "Scan.pdf");
  };

  const s = shots[cur], view = s ? Math.min(1, 560 / s.w, 380 / s.h) : 1;
  return <div className="xnts-psd-backdrop" role="presentation" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="xnts-psd xnts-scan" role="dialog" aria-modal="true" aria-labelledby="xnts-scan-title" onPointerDown={(e) => e.stopPropagation()}>
      <header className="xnts-psd__head"><div><h2 id="xnts-scan-title">Dokument scannen</h2><p>Auf dem Gerät bearbeitet · Ränder, Schräglage und Schatten werden ausgeglichen, nichts wird dazuerfunden</p></div>
        <button type="button" className="xnts-psd__close" onClick={onClose} aria-label="Schließen">✕</button></header>
      <div className="xnts-scan__add">
        <button type="button" className="xnts-psd__btn xnts-psd__btn--primary" onClick={() => camRef.current?.click()}><ScanIcon kind="cam" /> Foto aufnehmen</button>
        <button type="button" className="xnts-psd__btn" onClick={() => galRef.current?.click()}><ScanIcon kind="gal" /> Aus Galerie (mehrere)</button>
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
        <input ref={galRef} type="file" accept="image/*" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
        {!shots.length && <small>Tipp: Ausweis vorne und hinten nacheinander aufnehmen – beide kommen untereinander auf dieselbe Seite.</small>}
      </div>
      {shots.length > 0 && <div className="xnts-scan__thumbs" role="tablist" aria-label="Gescannte Teile">
        {shots.map((x, i) => <span key={x.id} className={"xnts-scan__thumb" + (i === cur ? " is-on" : "")}><button type="button" role="tab" aria-selected={i === cur} onClick={() => setCur(i)}>Teil {i + 1}</button><button type="button" aria-label={`Teil ${i + 1} entfernen`} onClick={() => remove(i)}>✕</button></span>)}
      </div>}
      {s && <div className="xnts-scan__work">
        <svg ref={boxRef} viewBox={`0 0 ${s.w} ${s.h}`} width={s.w * view} height={s.h * view} className="xnts-scan__img" style={{ touchAction: "none" }}>
          <ShotImage bmp={s.bmp} w={s.w} h={s.h} />
          <path d={`M0 0H${s.w}V${s.h}H0Z M${s.corners.map((p) => `${p.x} ${p.y}`).join(" L")}Z`} fillRule="evenodd" fill="rgb(15 23 42 / 45%)" />
          <polygon points={s.corners.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#5738df" strokeWidth={3 / view} />
          {s.corners.map((p, k) => <g key={k} onPointerDown={(e) => drag(e, k)} style={{ cursor: "grab" }}><circle cx={p.x} cy={p.y} r={26 / view} fill="transparent" /><circle cx={p.x} cy={p.y} r={10 / view} fill="#fff" stroke="#5738df" strokeWidth={3.5 / view} /></g>)}
        </svg>
        <div className="xnts-scan__opts">
          <small>{s.auto ? "Ränder automatisch gefunden – Ecken ziehen zum Korrigieren" : "Ecken auf die Ränder des Dokuments ziehen"}</small>
          <label>Größe<select value={s.size} onChange={(e) => edit({ size: e.target.value })}>
            {SCAN_SIZES.map((z) => <option key={z.id} value={z.id}>{z.label} ({z.mm[0]} × {z.mm[1]} mm)</option>)}<option value="frei">Frei (Seitenverhältnis behalten)</option></select></label>
          <div className="xnts-scan__seg" role="radiogroup" aria-label="Farbe">{MODES.map(([m, l]) => <button key={m} type="button" role="radio" aria-checked={s.mode === m} onClick={() => edit({ mode: m })}>{l}</button>)}</div>
          <small>{s.mode === "farbe" ? "Farben und Fotos bleiben, Schatten werden gemildert" : s.mode === "dokument" ? "Für Schrift: Schatten verschwinden, Papier wird weiß" : "Wie Dokument, ohne Farbe"}</small>
          <button type="button" className="xnts-psd__btn" onClick={() => edit({ rot: (s.rot + 1) % 4 })}>⟳ Drehen{s.rot ? ` (${s.rot * 90}°)` : ""}</button>
        </div>
      </div>}
      {done && <div className="xnts-scan__preview" aria-label="Vorschau in echter Größe">{done.map((d, i) => <img key={i} alt={`Teil ${i + 1}`} src={d.canvas.toDataURL("image/jpeg", 0.6)} style={{ width: d.wMm * 1.6, height: d.hMm * 1.6 }} />)}</div>}
      {shots.length > 0 && <footer className="xnts-psd__foot">
        <label className="xnts-scan__target">Auf Seite<select value={target} onChange={(e) => setTarget(e.target.value)}>{pages.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
        <span className="xnts-psd__spacer" />{busy && <small role="status">{busy}</small>}
        <button type="button" className="xnts-psd__btn" disabled={!!busy} onClick={() => void render()}>Vorschau</button>
        <button type="button" className="xnts-psd__btn" disabled={!!busy} onClick={() => void sharePdf()}>Als PDF (A4) teilen</button>
        <button type="button" className="xnts-psd__btn xnts-psd__btn--primary" disabled={!!busy} onClick={() => void insert()}>{shots.length > 1 ? `${shots.length} Teile einfügen` : "Einfügen"}</button>
      </footer>}
    </div>
  </div>;
}

function ShotImage({ bmp, w, h }: { bmp: ImageBitmap; w: number; h: number }) {
  const [url, setUrl] = useState("");
  useEffect(() => { const k = Math.min(1, 1400 / Math.max(w, h)), c = toCanvas(Math.round(w * k), Math.round(h * k)); c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height); setUrl(c.toDataURL("image/jpeg", 0.8)); c.width = c.height = 0; }, [bmp, w, h]);
  return url ? <image href={url} x={0} y={0} width={w} height={h} /> : null;
}
export function ScanIcon({ kind = "scan" }: { kind?: "scan" | "cam" | "gal" }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {kind === "scan" ? <><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><path d="M8 9h8M8 12h8M8 15h5" /></>
      : kind === "cam" ? <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></> : <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 16 5-5 4 4 3-3 6 6" /><circle cx="15.5" cy="9.5" r="1.5" /></>}</svg>;
}
