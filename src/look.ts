import { useSyncExternalStore } from "react";

/**
 * Erscheinungsbild „Glas“ (freigegebene Vorlage Dez. 2026): vier Themen und eine Akzentfarbe.
 * Neue, eigene Speicherschlüssel – die bestehenden Schlüssel (notizraum-theme usw.) bleiben unangetastet.
 * Graphit ist das dunkle Thema: es folgt dem bisherigen Hell/Dunkel-Schalter (darkMode).
 */
export type Look = "klar" | "graphit" | "perlmutt" | "gold";
export type BarLayout = "kompakt" | "standard";

export const LOOKS: { id: Look; name: string; hint: string; bg: string; ink: string; accent: string }[] = [
  { id: "klar", name: "Klar", hint: "Hell, neutral, wie iPadOS", bg: "#e9ebef", ink: "#1d1d1f", accent: "#0a84ff" },
  { id: "graphit", name: "Graphit", hint: "Dunkel – Papier bleibt hell", bg: "#2c2c2e", ink: "#f5f5f7", accent: "#7d7aff" },
  { id: "perlmutt", name: "Perlmutt", hint: "Kühles Violett-Weiß", bg: "#ebe8f4", ink: "#2b2540", accent: "#6e56cf" },
  { id: "gold", name: "Gold", hint: "Warmes Sand – dezent statt Gelb", bg: "#f1ece2", ink: "#2a2418", accent: "#8c6a2c" },
];

export const ACCENTS: { id: string; name: string }[] = [
  { id: "auto", name: "Auto (passend zum Thema)" },
  { id: "#0a84ff", name: "Blau" }, { id: "#5e5ce6", name: "Indigo" }, { id: "#6e56cf", name: "Violett" }, { id: "#8c6a2c", name: "Gold" },
  { id: "#248a3d", name: "Grün" }, { id: "#c93400", name: "Orange" }, { id: "#d70015", name: "Rot" },
];

const LOOK_KEY = "xnts-look", ACCENT_KEY = "xnts-accent", LAYOUT_KEY = "xnts-bar-layout";
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* gilt dann nur für diese Sitzung */ } };

let state = {
  look: ((): Look => { const v = read(LOOK_KEY); return v === "perlmutt" || v === "gold" || v === "klar" ? v : "klar"; })(),
  accent: ((): string => { const v = read(ACCENT_KEY); return v && (v === "auto" || /^#[0-9a-f]{6}$/i.test(v)) ? v : "auto"; })(),
  layout: ((): BarLayout => (read(LAYOUT_KEY) === "standard" ? "standard" : "kompakt"))(),
};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Helles Thema (Graphit wird über den Dunkel-Schalter gewählt) */
export const setLightLook = (look: Exclude<Look, "graphit">) => { state = { ...state, look }; write(LOOK_KEY, look); emit(); };
export const setAccent = (accent: string) => { state = { ...state, accent }; write(ACCENT_KEY, accent); emit(); };
export const setBarLayout = (layout: BarLayout) => { state = { ...state, layout }; write(LAYOUT_KEY, layout); emit(); };
export const useLookState = () => useSyncExternalStore(subscribe, () => state);

/** Wirksames Thema: im dunklen Modus immer Graphit */
export const effectiveLook = (look: Look, dark: boolean): Look => (dark ? "graphit" : look === "graphit" ? "klar" : look);
export const accentFor = (look: Look, accent: string) => (accent === "auto" ? LOOKS.find((l) => l.id === look)!.accent : accent);

/** Setzt Thema und Akzent als Attribut/Variable am <html>, damit alle Bereiche (Start, Bibliothek, Notiz) gleich aussehen */
export function applyLook(look: Look, accent: string, dark: boolean) {
  const eff = effectiveLook(look, dark), root = document.documentElement;
  root.dataset.look = eff;
  root.style.setProperty("--g-accent", accentFor(eff, accent));
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", LOOKS.find((l) => l.id === eff)!.bg);
}
