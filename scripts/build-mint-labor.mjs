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
@media (pointer: coarse) {
  input, select, textarea { font-size: 16px; } /* verhindert Auto-Zoom in iPad-Safari */
  .win-x { width: 40px; height: 40px; }
  .mini { padding: 6px 10px; }
  .tabs button { padding: 9px 12px; }
}
</style>`;

const sw = `<script>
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
