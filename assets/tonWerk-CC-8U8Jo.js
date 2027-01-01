// Ton-Baustein für Wiedergabe und Mikrofon. Läuft im eigenen Ton-Ablauf des Geräts (AudioWorklet), damit Schreiben und Zeichnen ihn nicht stören.
// Keine Abhängigkeiten: Diese Datei wird unverändert als eigenes Stück geladen und in den Prüfungen direkt eingelesen.

/** Umrechnen zwischen Abtastraten (gefenstertes Sinc), fortlaufend ohne Knackser an den Blockgrenzen */
export class Umrechner {
  constructor(von, nach) {
    this.k = von / nach; this.gleich = Math.abs(this.k - 1) < 1e-9; const H = (this.H = 12), P = (this.P = 128), g = Math.min(1, nach / von) * 0.96; this.t = new Float32Array((P + 1) * 2 * H);
    for (let p = 0; p <= P; p++) { let s = 0; for (let i = 0; i < 2 * H; i++) { const x = i - H + 1 - p / P, w = Math.abs(x) >= H ? 0 : 0.42 + 0.5 * Math.cos((Math.PI * x) / H) + 0.08 * Math.cos((2 * Math.PI * x) / H), v = (Math.abs(x) < 1e-9 ? g : Math.sin(Math.PI * g * x) / (Math.PI * x)) * w; this.t[p * 2 * H + i] = v; s += v; } for (let i = 0; i < 2 * H; i++) this.t[p * 2 * H + i] /= s; }
    this.rest = new Float32Array(2 * H); this.pos = H;
  }
  gib(ein) {
    if (this.gleich) return ein; const { H, P, t, k } = this, b = new Float32Array(this.rest.length + ein.length); b.set(this.rest); b.set(ein, this.rest.length); const aus = []; let x = this.pos;
    for (; x + H + 1 < b.length; x += k) { const i = Math.floor(x), f = (x - i) * P, p = Math.floor(f), q = f - p, a = p * 2 * H, c = a + 2 * H; let s = 0; for (let j = 0; j < 2 * H; j++) s += b[i - H + 1 + j] * (t[a + j] * (1 - q) + t[c + j] * q); aus.push(s); }
    const ab = Math.max(0, Math.floor(x) - H); this.rest = b.slice(ab); this.pos = x - ab; return Float32Array.from(aus);
  }
}

/** Wiedergabepuffer für eine Person (48 kHz). Passt seinen Vorrat an das Netz an und holt auf, ohne die Tonhöhe zu ändern. */
export class Puffer {
  constructor() { this.b = new Float32Array(48000 * 4); this.r = 2000; this.w = 2000; this.laeuft = false; this.soll = 0.09; this.weg = []; this.start = 0; this.ruhe = 0; this.blende = 0; this.ausfall = 0; this.letzt = 0; this.gezogen = 0; this.ende = false; this.g = 1; }
  get vorrat() { return (this.w - this.r) / 48000; }
  /** nr: laufende Nummer in Einheiten von 20 ms (läuft auch in Sprechpausen weiter), n: Einheiten im Paket, jetzt: Sekunden */
  rein(nr, n, pcm, jetzt, anfang, ende) {
    const lauf = jetzt - nr * 0.02; if (this.weg.length && Math.abs(lauf - this.weg[this.weg.length - 1][1]) > 3) this.weg = []; /* andere Uhr: neue Person oder Neustart */ this.weg.push([jetzt, lauf]); while (this.weg.length > 400 || (this.weg.length > 2 && jetzt - this.weg[0][0] > 20)) this.weg.shift();
    let m = Infinity; for (const q of this.weg) if (q[1] < m) m = q[1]; const s = this.weg.map((q) => q[1] - m).sort((a, b) => a - b), z = s[Math.floor((s.length - 1) * 0.96)], neu = Math.min(0.8, Math.max(0.06, z + 0.045));
    this.soll = neu > this.soll ? neu : this.soll * 0.97 + neu * 0.03; this.ende = !!ende; if (anfang && !this.laeuft && this.w === this.r) this.start = jetzt;
    if (this.w + pcm.length > this.b.length) { const l = this.b.subarray(Math.max(0, this.r - 2000), this.w), v = Math.min(2000, this.r); if (l.length + pcm.length > this.b.length) { this.r = this.w = 2000; } else { const k = l.slice(); this.b.set(k); this.r = v; this.w = k.length; } }
    if (this.w === this.r && !this.start) this.start = jetzt; this.b.set(pcm, this.w); this.w += pcm.length; void n;
  }
  aehnlich() { // bester Versatz (2,5–15 ms), an dem sich der Ton wiederholt
    const b = this.b, r = this.r, W = 240; let e0 = 1e-9; for (let i = 0; i < W; i += 2) e0 += b[r + i] * b[r + i]; if (e0 < 1e-5) return [480, 1]; let best = -1, L = 0;
    const miss = (l) => { let c = 0, e = 1e-9; for (let i = 0; i < W; i += 2) { const y = b[r + l + i]; c += b[r + i] * y; e += y * y; } return c / Math.sqrt(e0 * e); }; for (let l = 120; l <= 720; l += 6) { const c = miss(l); if (c > best) { best = c; L = l; } } for (let l = L - 5; l <= L + 5; l++) { const c = miss(l); if (c > best) { best = c; L = l; } } return [L, best];
  }
  kuerzen() { if (this.w - this.r < 1200) return; const [L, c] = this.aehnlich(); if (c < 0.55) return; const b = this.b, r = this.r; for (let i = 0; i < 240; i++) { const t = i / 240; b[r + L + i] = b[r + i] * (1 - t) + b[r + L + i] * t; } this.r += L; this.gezogen -= L; }
  dehnen() { if (this.w - this.r < 1200 || this.r < 800) return; const [L, c] = this.aehnlich(); if (c < 0.7) return; const b = this.b, r = this.r, k = b.slice(r, r + L + 240); for (let i = 0; i < L; i++) b[r - L + i] = k[i]; for (let i = 0; i < 240; i++) { const t = i / 240; b[r + i] = k[L + i] * (1 - t) + k[i] * t; } this.r -= L; this.gezogen += L; }
  /** Füllt aus (addiert) und liefert true, wenn etwas zu hören ist */
  raus(aus, jetzt) {
    const n = aus.length; let da = this.w - this.r; if (!this.laeuft) { if (!da) return false; if (da / 48000 < this.soll && jetzt - this.start < this.soll && !this.ende) return false; this.laeuft = true; this.blende = 0; this.ruhe = 0; }
    this.ruhe += n; if (this.ruhe > 1440) { const v = da / 48000; if (v > this.soll + 0.05) { this.kuerzen(); this.ruhe = v > this.soll + 0.25 ? 960 : 0; } else if (!this.ende && v < this.soll * 0.45 && v > 0.025) { this.dehnen(); this.ruhe = 0; } da = this.w - this.r; }
    const m = Math.min(n, da), knapp = da < n + 240; for (let i = 0; i < m; i++) { this.blende += knapp ? -1 / 240 : 1 / 240; this.blende = this.blende < 0 ? 0 : this.blende > 1 ? 1 : this.blende; aus[i] += b_(this.b[this.r + i]) * this.blende; } this.r += m;
    if (m < n || this.r >= this.w) { this.laeuft = false; this.r = this.w; this.start = 0; if (!this.ende) { this.ausfall++; this.letzt = jetzt; } }
    return true;
  }
}
const b_ = (v) => (v === v ? v : 0);

if (typeof registerProcessor === "function") {
  registerProcessor("xnts-mikro", class extends AudioWorkletProcessor {
    constructor() { super(); this.b = new Float32Array(480); this.n = 0; this.zu = false; this.port.onmessage = () => { this.zu = true; }; }
    process(e) { const x = e[0][0]; if (x) for (let i = 0; i < x.length; i++) { this.b[this.n++] = x[i]; if (this.n === 480) { this.port.postMessage(this.b, [this.b.buffer]); this.b = new Float32Array(480); this.n = 0; } } return !this.zu; }
  });
  registerProcessor("xnts-hoeren", class extends AudioWorkletProcessor {
    constructor() { super(); this.leute = new Map(); this.um = new Umrechner(48000, sampleRate); this.fertig = new Float32Array(0); this.t = 0; this.port.onmessage = (e) => { const d = e.data; if (d.weg !== undefined) { this.leute.delete(d.weg); return; } let p = this.leute.get(d.von); if (!p) this.leute.set(d.von, (p = new Puffer())); p.rein(d.nr, d.n, d.pcm, currentTime, d.anfang, d.ende); }; }
    process(_e, a) { const o = a[0], n = o[0].length; while (this.fertig.length < n) { const m = new Float32Array(480); for (const p of this.leute.values()) p.raus(m, currentTime); const x = this.um.gib(m), k = new Float32Array(this.fertig.length + x.length); k.set(this.fertig); k.set(x, this.fertig.length); this.fertig = k; } for (const c of o) c.set(this.fertig.subarray(0, n)); this.fertig = this.fertig.slice(n);
      if (++this.t % 375 === 0) this.port.postMessage([...this.leute].map(([id, p]) => ({ id, vorrat: p.vorrat, soll: p.soll, ausfall: p.ausfall }))); return true; }
  });
}
