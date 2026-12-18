import { ACCENTS, LOOKS, accentFor, effectiveLook, setAccent, setBarLayout, setGlassAlpha, setGlassFx, setLook, useLookState, type LookDef } from "./look";

/** Einstellungen › Darstellung: Thema, Akzentfarbe und (in der Notiz) die Leistenform. Gilt sofort für die ganze App. */
export default function LookPicker({ dark, onDark, showLayout = true }: { dark: boolean; onDark: (dark: boolean) => void; showLayout?: boolean }) {
  const st = useLookState(), eff = effectiveLook(st, dark);
  const pick = (l: LookDef) => { setLook(l.id); if (l.dark !== dark) onDark(l.dark); };
  return <div className="xnts-look">
    {(["XNTS", "iPhone Pro", "MacBook"] as const).map((g) => <div key={g} className="xnts-look__group">
      <div className="xnts-look__label">{g === "XNTS" ? "Thema" : `${g}-Farben`}</div>
      <div className="xnts-look__themes" role="radiogroup" aria-label={g === "XNTS" ? "Thema" : `${g}-Farben`}>
        {LOOKS.filter((l) => l.group === g).map((l) => <button key={l.id} type="button" role="radio" aria-checked={eff === l.id} className="xnts-look__theme" onClick={() => pick(l)} title={`${l.name} – ${l.hint}`}>
          <span className="xnts-look__swatch" style={{ background: l.bg }} aria-hidden="true">
            <i style={{ background: l.tint ? `rgb(${l.tint})` : l.dark ? "rgb(52,52,56)" : "rgba(255,255,255,.8)" }} />
            <b style={{ background: st.accent === "auto" ? l.accent : st.accent }} />
            <em />
          </span>
          <strong>{l.name}</strong><small>{l.hint}</small>
        </button>)}
      </div>
    </div>)}
    <div className="xnts-look__label">Akzentfarbe</div>
    <div className="xnts-look__accents" role="radiogroup" aria-label="Akzentfarbe">
      {ACCENTS.map((a) => <button key={a.id} type="button" role="radio" aria-checked={st.accent === a.id} aria-label={a.name} title={a.name}
        className={"xnts-look__accent" + (a.id === "auto" ? " is-auto" : "")} style={{ background: a.id === "auto" ? accentFor(eff, "auto") : a.id }} onClick={() => setAccent(a.id)}>
        {a.id === "auto" ? "A" : ""}
      </button>)}
    </div>
    {showLayout && <>
      <div className="xnts-look__label">Leiste und Gerät</div>
      <div className="xnts-look__seg" role="radiogroup" aria-label="Leistenform">
        <button type="button" role="radio" aria-checked={st.layout === "kompakt"} onClick={() => setBarLayout("kompakt")}><b>Kompakt</b><small>Alles in einer Zeile – mehr Platz fürs Papier</small></button>
        <button type="button" role="radio" aria-checked={st.layout === "standard"} onClick={() => setBarLayout("standard")}><b>Standard</b><small>Stifte und Farben groß in einer zweiten Zeile</small></button>
        <button type="button" role="radio" aria-checked={st.layout === "desktop"} onClick={() => setBarLayout("desktop")}><b>🖥 Desktop & Laptop</b><small>Alle Leisten offen, Menü mit beschrifteten Knöpfen · mit der Maus irgendwo klicken und lostippen · Kommentare am Rand</small></button>
      </div>
    </>}
    <div className="xnts-look__label">Glas</div>
    <label className="xnts-look__range"><span>Deckkraft der Leisten <b>{st.glassAlpha} %</b></span>
      <input type="range" min={20} max={100} step={1} value={st.glassAlpha} onChange={(e) => setGlassAlpha(+e.target.value)} aria-valuetext={`${st.glassAlpha} Prozent`} />
      <small><span>durchsichtig</span><span>deckend</span></small></label>
    <label className="xnts-look__range"><span>Liquid-Glass-Effekt <b>{st.glassFx === 0 ? "aus" : `${st.glassFx} %`}</b></span>
      <input type="range" min={0} max={100} step={1} value={st.glassFx} onChange={(e) => setGlassFx(+e.target.value)} aria-valuetext={st.glassFx === 0 ? "aus" : `${st.glassFx} Prozent`} />
      <small><span>aus (flach)</span><span>stark</span></small></label>
    <p className="xnts-look__note">Die Leisten liegen nie über dem Papier; durch das Glas schimmert die Farbe des Themas. Fenster mit Text bleiben mindestens 90 % deckend. Ist auf dem iPad „Transparenz reduzieren“ an, sind alle Flächen deckend.</p>
    <p className="xnts-look__note">Das Papier bleibt in jedem Thema hell und unverändert. Gespeichert wird nur auf diesem Gerät.</p>
  </div>;
}
