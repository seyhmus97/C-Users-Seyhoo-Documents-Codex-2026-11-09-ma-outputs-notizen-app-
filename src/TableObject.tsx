import { useRef, useState } from "react";
import { insertCol, insertRow, removeCol, removeRow, type TableData } from "./tableInk";

/**
 * Tabelle auf dem Papier (1.0.38, aus einem Lasso-Gitter). Ruhend: nur Linien und Text – der Stift schreibt frei darüber (Handschrift in den Zellen).
 * Aktiv (▦ antippen): Zellen beschreibbar, jede Zeilen-/Spaltengrenze einzeln ziehen, ＋ an jeder Grenze fügt ein.
 * Maße in Seiteneinheiten; die Anzeige skaliert mit dem Zoom.
 */
export default function TableObject({ data, zoom, active, editable, onActivate, onEdit, onChange, onMoveStart, onDelete }: {
  data: TableData; zoom: number; active: boolean; editable: boolean; onActivate: (on: boolean) => void;
  onEdit: (t: TableData) => void; onChange: (t: TableData) => void; onMoveStart: (e: React.PointerEvent) => void; onDelete: () => void;
}) {
  const [cell, setCell] = useState<[number, number] | null>(null);
  const [live, setLive] = useState<TableData | null>(null); // während des Ziehens einer Grenze
  const t = live ?? data, z = zoom;
  const xs = [0], ys = [0];
  t.cols.forEach((w) => xs.push(xs[xs.length - 1] + w)); t.rows.forEach((h) => ys.push(ys[ys.length - 1] + h));
  const W = xs[xs.length - 1], H = ys[ys.length - 1];
  const drag = useRef<{ kind: "col" | "row"; i: number; start: number; orig: number } | null>(null);
  const startDrag = (e: React.PointerEvent, kind: "col" | "row", i: number) => {
    e.stopPropagation(); e.preventDefault();
    drag.current = { kind, i, start: kind === "col" ? e.clientX : e.clientY, orig: kind === "col" ? t.cols[i] : t.rows[i] };
    let last: TableData = t;
    const mv = (ev: PointerEvent) => {
      const d = drag.current; if (!d) return;
      const v = Math.max(d.kind === "col" ? 16 : 14, d.orig + ((d.kind === "col" ? ev.clientX : ev.clientY) - d.start) / z);
      last = d.kind === "col" ? { ...data, cols: data.cols.map((w, k) => (k === d.i ? v : w)) } : { ...data, rows: data.rows.map((h, k) => (k === d.i ? v : h)) };
      setLive(last);
    };
    const up = () => { window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); drag.current = null; setLive(null); if (last !== data) onChange(last); };
    window.addEventListener("pointermove", mv, true); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
  };
  const stop = (e: React.PointerEvent) => e.stopPropagation();
  const setText = (r: number, c: number, v: string) => onEdit({ ...t, cells: t.cells.map((row, k) => (k === r ? row.map((x, j) => (j === c ? v : x)) : row)) });
  return (
    <div className={"xnts-tbl" + (active ? " is-active" : "")} style={{ width: W * z, height: H * z }}>
      {/* Linien */}
      {xs.map((x, i) => <i key={"v" + i} className="xnts-tbl__v" style={{ left: x * z, height: H * z }} />)}
      {ys.map((y, i) => <i key={"h" + i} className="xnts-tbl__h" style={{ top: y * z, width: W * z }} />)}
      {/* Zellen */}
      {t.rows.map((_, r) => t.cols.map((__, c) => {
        const st = { left: xs[c] * z, top: ys[r] * z, width: t.cols[c] * z, height: t.rows[r] * z, fontSize: 14 * z };
        return active && editable
          ? <textarea key={r + ":" + c} className={"xnts-tbl__cell" + (cell?.[0] === r && cell?.[1] === c ? " is-on" : "")} style={st} value={t.cells[r]?.[c] ?? ""} aria-label={`Zelle Zeile ${r + 1}, Spalte ${c + 1}`}
            onPointerDown={stop} onFocus={() => setCell([r, c])} onChange={(e) => setText(r, c, e.target.value)} />
          : t.cells[r]?.[c] ? <div key={r + ":" + c} className="xnts-tbl__cell is-static" style={st}>{t.cells[r][c]}</div> : null;
      }))}
      {editable && !active && <button type="button" className="xnts-tbl__grip" style={{ transform: `scale(${Math.min(1, 1 / z)})` }} onPointerDown={stop} onClick={() => onActivate(true)} title="Tabelle bearbeiten: Zellen beschreiben, Zeilen und Spalten ziehen" aria-label="Tabelle bearbeiten">▦</button>}
      {active && editable && <>
        {/* Grenzen ziehen: jede Spalte/Zeile einzeln, die übrigen behalten ihre Größe */}
        {t.cols.map((_, i) => <span key={"cd" + i} className="xnts-tbl__drag xnts-tbl__drag--col" style={{ left: xs[i + 1] * z - 6, height: H * z }} onPointerDown={(e) => startDrag(e, "col", i)} title="Ziehen: Breite dieser Spalte" />)}
        {t.rows.map((_, i) => <span key={"rd" + i} className="xnts-tbl__drag xnts-tbl__drag--row" style={{ top: ys[i + 1] * z - 6, width: W * z }} onPointerDown={(e) => startDrag(e, "row", i)} title="Ziehen: Höhe dieser Zeile" />)}
        {/* ＋ an jeder Grenze: Spalte bzw. Zeile genau dort einfügen */}
        {xs.map((x, i) => <button key={"ca" + i} type="button" className="xnts-tbl__plus xnts-tbl__plus--col" style={{ left: x * z }} onPointerDown={stop} onClick={() => onChange(insertCol(t, i))} title="Spalte hier einfügen" aria-label={`Spalte an Stelle ${i + 1} einfügen`}>＋</button>)}
        {ys.map((y, i) => <button key={"ra" + i} type="button" className="xnts-tbl__plus xnts-tbl__plus--row" style={{ top: y * z }} onPointerDown={stop} onClick={() => onChange(insertRow(t, i))} title="Zeile hier einfügen" aria-label={`Zeile an Stelle ${i + 1} einfügen`}>＋</button>)}
        <div className="xnts-tbl__bar" onPointerDown={stop}>
          <button type="button" onPointerDown={(e) => { e.stopPropagation(); onMoveStart(e); }} title="Ziehen: Tabelle verschieben" aria-label="Tabelle verschieben">✥</button>
          {cell && <button type="button" onClick={() => { const n = removeRow(t, cell[0]); if (n) { onChange(n); setCell(null); } }} disabled={t.rows.length < 2}>Zeile löschen</button>}
          {cell && <button type="button" onClick={() => { const n = removeCol(t, cell[1]); if (n) { onChange(n); setCell(null); } }} disabled={t.cols.length < 2}>Spalte löschen</button>}
          <button type="button" className="is-danger" onClick={onDelete} title="Tabelle löschen" aria-label="Tabelle löschen">🗑</button>
          <button type="button" className="is-primary" onClick={() => { setCell(null); onActivate(false); }}>Fertig</button>
        </div>
      </>}
    </div>
  );
}

/** Für PDF-/Bild-Export: Linien und Zelltext auf die Zeichenfläche (Seiteneinheiten) */
export function paintTable(ctx: CanvasRenderingContext2D, t: TableData, ox: number, oy: number) {
  const xs = [ox], ys = [oy];
  t.cols.forEach((w) => xs.push(xs[xs.length - 1] + w)); t.rows.forEach((h) => ys.push(ys[ys.length - 1] + h));
  ctx.save(); ctx.strokeStyle = "#1f2937"; ctx.lineWidth = 1.4; ctx.beginPath();
  for (const x of xs) { ctx.moveTo(x, ys[0]); ctx.lineTo(x, ys[ys.length - 1]); }
  for (const y of ys) { ctx.moveTo(xs[0], y); ctx.lineTo(xs[xs.length - 1], y); }
  ctx.stroke(); ctx.fillStyle = "#1f2937"; ctx.font = "14px Inter, system-ui, sans-serif"; ctx.textBaseline = "top";
  t.cells.forEach((row, r) => row.forEach((v, c) => { if (!v) return; v.split("\n").forEach((line, k) => { if (ys[r] + 5 + k * 18 + 14 <= ys[r + 1]) ctx.fillText(line, xs[c] + 5, ys[r] + 5 + k * 18, t.cols[c] - 10); }); }));
  ctx.restore();
}
