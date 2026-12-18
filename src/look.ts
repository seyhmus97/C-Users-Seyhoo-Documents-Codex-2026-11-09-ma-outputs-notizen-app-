import { useSyncExternalStore } from "react";

/**
 * Erscheinungsbild „Glas“ (freigegebene Vorlage Dez. 2026): Themen (hell und dunkel) und eine Akzentfarbe.
 * Neue, eigene Speicherschlüssel – die bestehenden Schlüssel (notizraum-theme usw.) bleiben unangetastet.
 * Der bisherige Hell/Dunkel-Schalter (darkMode) entscheidet, ob das gewählte helle oder das gewählte dunkle Thema gilt.
 */
/** tint = Glasfarbe „r, g, b“ und muted: nur bei den neueren Themen; die vier ersten stehen in style.css. */
export type LookDef = { id: string; name: string; hint: string; group: "XNTS" | "iPhone Pro" | "MacBook"; dark: boolean; bg: string; ink: string; accent: string; tint?: string; muted?: string };
export type Look = string;
export type BarLayout = "kompakt" | "standard" | "desktop"; // desktop: Desktop- & Laptop-Modus (1.0.37) – alle Leisten offen, Klicken & Tippen mit der Maus

/** Gerätefarben sind eigene, für gute Lesbarkeit angepasste Annäherungen an die Farbnamen. */
export const LOOKS: LookDef[] = [
  { id: "klar", name: "Klar", hint: "Hell, neutral, wie iPadOS", group: "XNTS", dark: false, bg: "#e9ebef", ink: "#1d1d1f", accent: "#0a84ff" },
  { id: "graphit", name: "Graphit", hint: "Dunkel, neutral", group: "XNTS", dark: true, bg: "#2c2c2e", ink: "#f5f5f7", accent: "#7d7aff" },
  { id: "perlmutt", name: "Perlmutt", hint: "Kühles Violett-Weiß", group: "XNTS", dark: false, bg: "#ebe8f4", ink: "#2b2540", accent: "#6e56cf" },
  { id: "perlmutt-dunkel", name: "Perlmutt dunkel", hint: "Tiefes Violett", group: "XNTS", dark: true, bg: "#1d1a29", ink: "#f3f0fb", accent: "#8670e0", tint: "42, 37, 60", muted: "#bdb5d6" },
  { id: "gold", name: "Gold", hint: "Warmes Sand", group: "XNTS", dark: false, bg: "#f1ece2", ink: "#2a2418", accent: "#8c6a2c" },
  { id: "gold-dunkel", name: "Gold dunkel", hint: "Dunkles, warmes Gold", group: "XNTS", dark: true, bg: "#1f1a12", ink: "#f8f1e2", accent: "#a87a24", tint: "46, 38, 26", muted: "#c9bb9a" },
  { id: "burgund", name: "Burgund", hint: "iPhone 18 Pro", group: "iPhone Pro", dark: true, bg: "#2a1218", ink: "#fbeef0", accent: "#b5475f", tint: "66, 28, 38", muted: "#d9b3bb" },
  { id: "gletscher", name: "Gletscher", hint: "iPhone 18 Pro", group: "iPhone Pro", dark: false, bg: "#d6e6f0", ink: "#14232e", accent: "#2b7aab", tint: "238, 247, 252", muted: "#465a69" },
  { id: "silber", name: "Silber", hint: "iPhone und MacBook", group: "iPhone Pro", dark: false, bg: "#dcdde0", ink: "#1d1d1f", accent: "#5c6470", tint: "248, 248, 249", muted: "#55565b" },
  { id: "tiefschwarz", name: "Schwarz", hint: "iPhone 18 Pro", group: "iPhone Pro", dark: true, bg: "#0f0f11", ink: "#f5f5f7", accent: "#7c7c84", tint: "28, 28, 31", muted: "#b4b4b9" },
  { id: "cosmic-orange", name: "Cosmic Orange", hint: "iPhone 17 Pro", group: "iPhone Pro", dark: true, bg: "#2b1a10", ink: "#fdf1e8", accent: "#d0601c", tint: "74, 42, 24", muted: "#dfbda5" },
  { id: "tiefblau", name: "Tiefblau", hint: "iPhone 17 Pro", group: "iPhone Pro", dark: true, bg: "#141c2e", ink: "#eef3fc", accent: "#4a76d4", tint: "32, 43, 68", muted: "#aebbd6" },
  { id: "himmelblau", name: "Himmelblau", hint: "MacBook Air", group: "MacBook", dark: false, bg: "#e3ebf4", ink: "#1a2530", accent: "#47789f", tint: "245, 249, 253", muted: "#50606f" },
  { id: "polarstern", name: "Polarstern", hint: "MacBook Air", group: "MacBook", dark: false, bg: "#ece5d8", ink: "#29251d", accent: "#85704f", tint: "252, 249, 243", muted: "#635a49" },
  { id: "mitternacht", name: "Mitternacht", hint: "MacBook Air", group: "MacBook", dark: true, bg: "#151b25", ink: "#eff3f9", accent: "#557cae", tint: "34, 41, 54", muted: "#afbacb" },
  { id: "space-schwarz", name: "Space Schwarz", hint: "MacBook Pro", group: "MacBook", dark: true, bg: "#1e1d1f", ink: "#f5f5f7", accent: "#747e8e", tint: "44, 43, 46", muted: "#b7b6bb" },
  { id: "rose", name: "Rosé", hint: "MacBook Neo", group: "MacBook", dark: false, bg: "#f3dedd", ink: "#33201f", accent: "#b4566a", tint: "254, 245, 244", muted: "#6f5352" },
  { id: "zitrus", name: "Zitrus", hint: "MacBook Neo", group: "MacBook", dark: false, bg: "#e9ecc2", ink: "#26280f", accent: "#70780f", tint: "250, 251, 232", muted: "#575b2c" },
  { id: "indigo", name: "Indigo", hint: "MacBook Neo", group: "MacBook", dark: true, bg: "#1b1f3d", ink: "#f0f1fd", accent: "#6672e0", tint: "42, 47, 88", muted: "#b6bbe2" },
];
export const lookDef = (id: string): LookDef => LOOKS.find((l) => l.id === id) ?? LOOKS[0];

export const ACCENTS: { id: string; name: string }[] = [
  { id: "auto", name: "Auto (passend zum Thema)" },
  { id: "#0a84ff", name: "Blau" }, { id: "#5e5ce6", name: "Indigo" }, { id: "#6e56cf", name: "Violett" }, { id: "#8c6a2c", name: "Gold" },
  { id: "#248a3d", name: "Grün" }, { id: "#c93400", name: "Orange" }, { id: "#d70015", name: "Rot" },
];

const LOOK_KEY = "xnts-look", DARK_KEY = "xnts-look-dark", ACCENT_KEY = "xnts-accent", LAYOUT_KEY = "xnts-bar-layout";
/** Glas (Auftrag 17.12.2026): Deckkraft der Leisten 20–100 %, Liquid-Glass-Effekt 0–100 (0 = flach, ohne Weichzeichner). Neue Schlüssel. */
const ALPHA_KEY = "xnts-glass-alpha", FX_KEY = "xnts-glass-fx";
const num = (v: string | null, lo: number, hi: number, def: number) => { const n = Number(v); return v !== null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : def; };
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* gilt dann nur für diese Sitzung */ } };

let state = {
  look: ((): Look => { const l = LOOKS.find((x) => x.id === read(LOOK_KEY)); return l && !l.dark ? l.id : "klar"; })(),
  darkLook: ((): Look => { const l = LOOKS.find((x) => x.id === read(DARK_KEY)); return l?.dark ? l.id : "graphit"; })(),
  accent: ((): string => { const v = read(ACCENT_KEY); return v && (v === "auto" || /^#[0-9a-f]{6}$/i.test(v)) ? v : "auto"; })(),
  layout: ((): BarLayout => { const v = read(LAYOUT_KEY); return v === "standard" || v === "desktop" ? v : "kompakt"; })(),
  glassAlpha: num(read(ALPHA_KEY), 20, 100, 60),
  glassFx: num(read(FX_KEY), 0, 100, 80),
};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Thema wählen; helles und dunkles Thema werden getrennt gemerkt. Den Hell/Dunkel-Schalter stellt der Aufrufer um. */
export const setLook = (id: Look) => {
  const d = lookDef(id).dark;
  state = d ? { ...state, darkLook: id } : { ...state, look: id };
  write(d ? DARK_KEY : LOOK_KEY, id); emit();
};
export const setAccent = (accent: string) => { state = { ...state, accent }; write(ACCENT_KEY, accent); emit(); };
export const setBarLayout = (layout: BarLayout) => { state = { ...state, layout }; write(LAYOUT_KEY, layout); emit(); };
export const setGlassAlpha = (v: number) => { state = { ...state, glassAlpha: num(String(v), 20, 100, 60) }; write(ALPHA_KEY, String(state.glassAlpha)); applyGlass(); emit(); };
export const setGlassFx = (v: number) => { state = { ...state, glassFx: num(String(v), 0, 100, 80) }; write(FX_KEY, String(state.glassFx)); applyGlass(); emit(); };

/**
 * Setzt --g-alpha (Leisten), --g-pop-alpha (Fenster mit Text, nie unter 90 %) und --g-blur am <html>.
 * Die Leisten liegen nie über dem Papier; durch das Glas schimmert der Farbverlauf des Themas (.xnts-topbar).
 */
export function applyGlass() {
  const root = document.documentElement, fx = state.glassFx;
  const a = fx === 0 ? 1 : Math.max(0.15, (state.glassAlpha / 100) * (1 - 0.35 * (fx / 100)));
  root.style.setProperty("--g-alpha", a.toFixed(3));
  // Fenster über dem hellen Papier: gleiches Glas wie die Leiste, aber mit Mindest-Deckkraft – dunkles Glas über Weiß
  // wirkt sonst grau-trüb (Rückmeldung 18.12.2026). Hell ≥ 60 %, dunkel ≥ 82 %.
  root.style.setProperty("--g-win-alpha-light", Math.max(a, 0.6).toFixed(3));
  root.style.setProperty("--g-win-alpha-dark", Math.max(a, 0.82).toFixed(3));
  root.style.setProperty("--g-pop-alpha", String(Math.max(0.9, Math.min(1, state.glassAlpha / 100 + 0.12))));
  root.style.setProperty("--g-fx", String(fx / 100));
  root.style.setProperty("--g-blur", fx === 0 ? "none" : `blur(${Math.round(10 + fx * 0.1)}px) saturate(${Math.round(120 + fx * 0.8)}%)`);
  root.style.setProperty("--g-pop-blur", fx === 0 ? "none" : `blur(${Math.round(26 + fx * 0.14)}px) saturate(${Math.round(150 + fx * 0.5)}%)`);
  root.dataset.glassFlat = fx === 0 ? "true" : "false";
}
export const useLookState = () => useSyncExternalStore(subscribe, () => state);

/** Wirksames Thema zum Hell/Dunkel-Schalter */
export const effectiveLook = (st: { look: Look; darkLook: Look }, dark: boolean): Look => (dark ? st.darkLook : st.look);
export const accentFor = (look: Look, accent: string) => (accent === "auto" ? lookDef(look).accent : accent);

const VARS = ["--g-bg", "--g-ink", "--g-muted", "--g-glass-rgb", "--g-pop-rgb", "--g-pop-ink", "--g-pop-muted", "--g-chip-solid"];
/** Setzt Thema und Akzent als Attribut/Variable am <html>, damit alle Bereiche (Start, Bibliothek, Notiz) gleich aussehen */
export function applyLook(st: { look: Look; darkLook: Look; accent: string }, dark: boolean) {
  const l = lookDef(effectiveLook(st, dark)), root = document.documentElement;
  root.dataset.look = l.id;
  root.dataset.tone = l.dark ? "dark" : "light";
  const solid = `color-mix(in srgb, ${l.ink} 8%, ${l.bg})`;
  const vals = l.tint ? [l.bg, l.ink, l.muted!, l.tint, l.tint, l.ink, l.muted!, solid] : null;
  VARS.forEach((k, i) => (vals ? root.style.setProperty(k, vals[i]) : root.style.removeProperty(k)));
  applyGlass();
  root.style.setProperty("--g-accent", accentFor(l.id, st.accent));
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", l.bg);
}
