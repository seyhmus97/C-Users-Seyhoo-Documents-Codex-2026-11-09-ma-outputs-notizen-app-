// Erzeugt die eigenständige, installierbare MINT-Labor-App (PWA) unter public/mint-labor/
// aus MINT-Labor-Test/index.html. Aufruf: node scripts/build-mint-labor.mjs
// XNTS selbst wird dabei nicht verändert; die Labor-App läuft unter …/mint-labor/ mit eigenem Service Worker.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";

const src = readFileSync("MINT-Labor-Test/index.html", "utf8");
const outDir = "public/mint-labor";
mkdirSync(outDir, { recursive: true });

const head = `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#c8952c">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="MINT-Labor">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="description" content="XNTS MINT-Labor: Fehlerrechnung, Ausgleichsgerade, Gnuplot und Versuchs-Rechner fürs Physikpraktikum – auch offline.">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png" type="image/png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">`;

// iPad/iPhone: Ränder um Notch/Home-Leiste freihalten, kein Gummiband-Scrollen der ganzen Seite,
// größere Tippflächen bei Fingerbedienung.
const css = `<style>
/* Eigenständige App (PWA) */
html, body { overscroll-behavior: none; -webkit-text-size-adjust: 100%; }
body { padding: env(safe-area-inset-top) env(safe-area-inset-right) 0 env(safe-area-inset-left); }
#toast { bottom: calc(20px + env(safe-area-inset-bottom)); }
/* Touch-Geräte (iPad, Handy): keine schwebenden Fenster in einem festen Rahmen, sondern eine normal
   scrollbare Seite mit Karten untereinander – Wischen und Zwei-Finger-Zoom macht der Browser selbst. */
@media (pointer: coarse) {
  html, body { height: auto; min-height: 100%; overscroll-behavior: auto; }
  body { display: block; }
  .bar { position: sticky; top: 0; grid-template-columns: auto 1fr auto; padding: 6px 12px; }
  .brand .badge, .tbtn.ghost, .sep { display: none; }
  .tools { justify-self: center; }
  .tbtn { width: 48px; height: 48px; }
  .right label { display: none; }
  .right select { max-width: 42vw; padding: 10px; }
  #mint-pop { position: fixed; top: calc(70px + env(safe-area-inset-top)); }
  .pop-row { padding: 14px 12px; }
  #desk { overflow: visible; display: flex; flex-direction: column; gap: 14px; padding: 12px 12px calc(24px + env(safe-area-inset-bottom)); }
  .win { position: static !important; width: auto !important; max-height: none; box-shadow: 0 4px 16px rgb(25 22 32 / 14%); }
  .win-body { overflow: visible; padding: 12px 14px 18px; }
  .win-head { cursor: default; touch-action: auto; position: sticky; top: calc(62px + env(safe-area-inset-top)); z-index: 5; }
  .grip { display: none; }
  .note { position: static; width: auto; inset: auto; order: 99; max-height: 60vh; display: flex; }
  .note-empty { font-size: 14px; }
  input, select, textarea { font-size: 16px; min-height: 44px; } /* 16 px verhindert Auto-Zoom in iPad-Safari */
  table.edit input { min-height: 40px; }
  .win-x { width: 44px; height: 44px; }
  .mini { padding: 8px 12px; }
  .tabs { position: sticky; top: calc(116px + env(safe-area-inset-top)); z-index: 4; background: var(--card); padding-top: 6px; }
  .tabs button { padding: 10px 14px; }
  .btn { padding: 12px 16px; }
  .checks label { padding: 8px 0; }
  .tw { -webkit-overflow-scrolling: touch; }
}
</style>`;

const sw = `<script>
// Touch-Geräte: neu geöffnete Fenster als oberste Karte einreihen und dorthin scrollen.
if (matchMedia("(pointer: coarse)").matches) {
  addEventListener("DOMContentLoaded", () => {
    const desk = document.getElementById("desk");
    if (!desk) return;
    new MutationObserver((list) => {
      for (const m of list) for (const n of m.addedNodes) {
        if (n.nodeType === 1 && n.classList.contains("win") && desk.firstElementChild !== n) {
          desk.prepend(n);
          requestAnimationFrame(() => scrollTo({ top: 0, behavior: "smooth" }));
        }
      }
    }).observe(desk, { childList: true });
  });
}
if ("serviceWorker" in navigator) {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {}));
}
</script>`;

let html = src
  .replace(/<meta name="viewport"[^>]*>/, head)
  .replace(/<title>[^<]*<\/title>/, "<title>XNTS MINT-Labor</title>")
  .replace("</head>", css + "\n" + sw + "\n</head>")
  .replace("Testversion · getrennt von der App", "Eigenständige App");
if (!html.includes('rel="manifest"')) throw new Error("Viewport-Tag nicht gefunden – Kopf konnte nicht ergänzt werden.");
writeFileSync(`${outDir}/index.html`, html);

const manifest = {
  id: "./",
  name: "XNTS MINT-Labor",
  short_name: "MINT-Labor",
  description: "Fehlerrechnung, Ausgleichsgerade, Gnuplot und Versuchs-Rechner fürs Physikpraktikum – auch offline.",
  lang: "de-DE",
  start_url: "./",
  scope: "./",
  display: "standalone",
  orientation: "any",
  background_color: "#f3efe3",
  theme_color: "#c8952c",
  icons: [
    { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};
writeFileSync(`${outDir}/manifest.webmanifest`, JSON.stringify(manifest, null, 2) + "\n");

// Service Worker: App-Dateien vorab speichern (offline), Schriften beim ersten Laden zwischenspeichern.
const version = createHash("sha256").update(html).digest("hex").slice(0, 10);
const files = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "maskable-512.png", "apple-touch-icon.png"];
writeFileSync(`${outDir}/sw.js`, `// MINT-Labor Service Worker – automatisch erzeugt von scripts/build-mint-labor.mjs
const CACHE = "mint-labor-${version}";
const FONTS = "mint-labor-fonts";
const FILES = ${JSON.stringify(files)};
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k.startsWith("mint-labor-") && k !== CACHE && k !== FONTS).map((k) => caches.delete(k))
  )).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(caches.open(FONTS).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      try { const res = await fetch(req); if (res.ok || res.type === "opaque") c.put(req, res.clone()); return res; }
      catch { return new Response("", { status: 504 }); }
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  // Seite: erst Netz (neueste Fassung), offline aus dem Speicher
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("index.html", copy)); }
      return res;
    }).catch(() => caches.match("index.html", { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
`);

console.log(`MINT-Labor-App erzeugt: ${outDir}/ (Version ${version})`);
