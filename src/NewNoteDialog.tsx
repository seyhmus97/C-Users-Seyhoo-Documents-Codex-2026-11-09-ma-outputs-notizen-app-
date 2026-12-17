import { useEffect, useRef, useState } from "react";
import { PAPERS, SIZES, formatMm, readTemplates, writeTemplates, type NoteTemplate, type Orientation, type PaperKind, type PaperSize } from "./pageFormat";

/** „Neue Notiz“: Name, Format, Ausrichtung und Papier wählen – oder eine eigene Vorlage mit einem Tipp übernehmen. */
export default function NewNoteDialog({ onCancel, onCreate }: { onCancel: () => void; onCreate: (name: string, size: PaperSize, orient: Orientation, paper: PaperKind) => void }) {
  const [templates, setTemplates] = useState<NoteTemplate[]>(readTemplates);
  const [name, setName] = useState("");
  const [size, setSize] = useState<PaperSize>("A4");
  const [orient, setOrient] = useState<Orientation>("hoch");
  const [paper, setPaper] = useState<PaperKind>("gridL");
  const [usedTpl, setUsedTpl] = useState<string | null>(null);
  const [saveName, setSaveName] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => { nameRef.current?.focus(); }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onCancel]);
  const useTpl = (t: NoteTemplate) => { setSize(t.size); setOrient(t.orient); setPaper(t.paper); setUsedTpl(t.id); };
  const changed = <T,>(set: (v: T) => void) => (v: T) => { set(v); setUsedTpl(null); };
  const keepTemplates = (list: NoteTemplate[]) => { setTemplates(list); writeTemplates(list); };
  const saveTemplate = () => {
    const n = (saveName ?? "").trim();
    if (!n) return;
    const t: NoteTemplate = { id: Math.random().toString(36).slice(2, 10), name: n, size, orient, paper };
    keepTemplates([...templates.filter((x) => x.name !== n), t]); setUsedTpl(t.id); setSaveName(null);
  };
  const [wmm, hmm] = formatMm({ size, orient }), endless = size === "Endlos";
  const ratio = endless ? 1.9 : hmm / wmm, pw = ratio > 1 ? 150 / ratio : 170, ph = endless ? 190 : pw * ratio;
  const paperBg: Record<PaperKind, string> = {
    blank: "none",
    lined: "repeating-linear-gradient(transparent 0 7px, #cbd5e1 7px 8px)",
    gridL: "linear-gradient(90deg, #d6d7d9 1px, transparent 1px) 0 0/8px 8px, linear-gradient(#d6d7d9 1px, transparent 1px) 0 0/8px 8px",
    grid: "linear-gradient(90deg, #d6d7d9 1px, transparent 1px) 0 0/5.4px 5.4px, linear-gradient(#d6d7d9 1px, transparent 1px) 0 0/5.4px 5.4px",
    dots: "radial-gradient(circle, #b8bcc4 0.8px, transparent 1px) 0 0/8px 8px",
    mm: "linear-gradient(90deg, #f0b9a8 1px, transparent 1px) 0 0/10px 10px, linear-gradient(#f0b9a8 1px, transparent 1px) 0 0/10px 10px, linear-gradient(90deg, #f8dcd2 1px, transparent 1px) 0 0/2px 2px, linear-gradient(#f8dcd2 1px, transparent 1px) 0 0/2px 2px",
  };
  const create = () => onCreate(name.trim() || "Neues Thema", size, orient, paper);
  return <div className="xnts-modal xnts-newnote" role="presentation" onPointerDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
    <form className="xnts-newnote__card" role="dialog" aria-modal="true" aria-labelledby="xnts-newnote-title" onSubmit={(e) => { e.preventDefault(); create(); }}>
      <header className="xnts-newnote__head">
        <h2 id="xnts-newnote-title">Neue Notiz</h2>
        <button type="button" className="xnts-newnote__x" onClick={onCancel} aria-label="Schließen">✕</button>
      </header>
      <div className="xnts-newnote__body">
        <div className="xnts-newnote__form">
          <label className="xnts-newnote__label" htmlFor="xnts-newnote-name">Name</label>
          <input id="xnts-newnote-name" ref={nameRef} className="xnts-newnote__input" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. TM 2 – Übung 5" enterKeyHint="done" autoCapitalize="sentences" />
          <div className="xnts-newnote__label">Meine Vorlagen</div>
          <div className="xnts-newnote__chips">
            {templates.map((t) => <span key={t.id} className="xnts-newnote__tpl">
              <button type="button" aria-pressed={usedTpl === t.id} onClick={() => useTpl(t)} title={`${SIZES.find((s) => s.id === t.size)?.label} · ${t.orient} · ${PAPERS.find((p) => p.id === t.paper)?.label}`}>
                <b>{t.name}</b><small>{SIZES.find((s) => s.id === t.size)?.label ?? t.size} {t.size === "Endlos" ? "" : t.orient} · {PAPERS.find((p) => p.id === t.paper)?.label.toLowerCase()}</small>
              </button>
              <button type="button" className="xnts-newnote__tpl-del" onClick={() => keepTemplates(templates.filter((x) => x.id !== t.id))} aria-label={`Vorlage „${t.name}“ entfernen`} title="Vorlage entfernen">×</button>
            </span>)}
            {!templates.length && <small className="xnts-newnote__muted">Noch keine eigenen Vorlagen</small>}
          </div>
          <div className="xnts-newnote__label">Format</div>
          <div className="xnts-newnote__seg" role="radiogroup" aria-label="Format">
            {SIZES.map((s) => <button key={s.id} type="button" role="radio" aria-checked={size === s.id} onClick={() => changed(setSize)(s.id)}>{s.label}</button>)}
          </div>
          <div className="xnts-newnote__label">Ausrichtung</div>
          <div className="xnts-newnote__seg" role="radiogroup" aria-label="Ausrichtung">
            {(["hoch", "quer"] as const).map((o) => <button key={o} type="button" role="radio" aria-checked={orient === o} disabled={endless} onClick={() => changed(setOrient)(o)}>
              <span className={"xnts-newnote__orient is-" + o} aria-hidden="true" />{o === "hoch" ? "Hochformat" : "Querformat"}</button>)}
          </div>
          <div className="xnts-newnote__label">Papier</div>
          <div className="xnts-newnote__papers" role="radiogroup" aria-label="Papier">
            {PAPERS.map((p) => <button key={p.id} type="button" role="radio" aria-checked={paper === p.id} onClick={() => changed(setPaper)(p.id)}>
              <span style={{ background: paperBg[p.id] }} aria-hidden="true" />{p.label}</button>)}
          </div>
        </div>
        <div className="xnts-newnote__preview" aria-label="Vorschau">
          <div className="xnts-newnote__sheet" style={{ width: pw, height: ph, background: paperBg[paper] === "none" ? "#fff" : `${paperBg[paper]}, #fff` }} />
          <small>{endless ? "Endlos · ohne Seitenumbruch" : `${SIZES.find((s) => s.id === size)?.label} ${orient === "hoch" ? "hoch" : "quer"} · ${Math.round(wmm)} × ${Math.round(hmm)} mm`}</small>
        </div>
      </div>
      <footer className="xnts-newnote__foot">
        {saveName === null
          ? <button type="button" className="xnts-newnote__ghost" onClick={() => setSaveName(name.trim())}>☆ Als Vorlage speichern</button>
          : <span className="xnts-newnote__save">
              <input autoFocus value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder="Name der Vorlage" aria-label="Name der Vorlage"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveTemplate(); } if (e.key === "Escape") { e.stopPropagation(); setSaveName(null); } }} />
              <button type="button" onClick={saveTemplate} disabled={!saveName.trim()}>Speichern</button>
              <button type="button" className="xnts-newnote__ghost" onClick={() => setSaveName(null)}>Abbrechen</button>
            </span>}
        <span className="xnts-newnote__spacer" />
        <button type="button" className="xnts-newnote__ghost" onClick={onCancel}>Abbrechen</button>
        <button type="submit" className="xnts-newnote__primary">Notiz erstellen</button>
      </footer>
    </form>
  </div>;
}
