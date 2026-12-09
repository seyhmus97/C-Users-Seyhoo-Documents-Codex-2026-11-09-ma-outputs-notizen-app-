import { Capacitor } from "@capacitor/core";

const asBase64 = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

/** Save via the platform share sheet in native mobile apps; use a browser download on desktop/web. */
export async function saveFile(blob: Blob, filename: string) {
  const safeName = filename.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").trim() || "XNTS-Datei";
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([
      import("@capacitor/filesystem"),
      import("@capacitor/share"),
    ]);
    const { uri } = await Filesystem.writeFile({ path: safeName, data: await asBase64(blob), directory: Directory.Cache });
    await Share.share({ title: safeName, url: uri, dialogTitle: "Datei speichern oder teilen" });
    return;
  }
  // iPad/iPhone: Teilen-Menü des Systems („In Dateien sichern“, AirDrop, Mail …). Ein normaler Download landet dort
  // oft in einer Vorschau ohne Rückweg in die App.
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios && typeof navigator.share === "function" && typeof navigator.canShare === "function") {
    const file = new File([blob], safeName, { type: blob.type || "application/octet-stream" });
    if (navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: safeName }); return; }
      catch (err) { if ((err as DOMException)?.name === "AbortError") return; /* sonst (z. B. Geste abgelaufen): normaler Download */ }
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = safeName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Mehrere Bilder teilen (WhatsApp, Fotos, AirDrop …): jedes als eigenes Bild, nicht als ZIP – WhatsApp zeigt sie dann als Bilder.
 * Muss direkt aus einem Fingertipp aufgerufen werden (Browser verlangen dafür eine frische Nutzergeste).
 * Rückgabe: "shared" | "cancelled" | "downloaded" (kein Teilen möglich → Download; mehrere Bilder dann als ZIP).
 */
export async function shareImages(files: { blob: Blob; name: string }[], zip: () => Promise<Blob>, zipName: string): Promise<"shared" | "cancelled" | "downloaded"> {
  const clean = (n: string) => n.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").trim() || "XNTS-Bild.png";
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
    const uris: string[] = [];
    for (const f of files) uris.push((await Filesystem.writeFile({ path: clean(f.name), data: await asBase64(f.blob), directory: Directory.Cache })).uri);
    try { await Share.share({ title: files.length === 1 ? clean(files[0].name) : `${files.length} Bilder`, files: uris, dialogTitle: "Bilder teilen" }); return "shared"; }
    catch { return "cancelled"; }
  }
  if (typeof navigator.share === "function" && typeof navigator.canShare === "function") {
    const list = files.map((f) => new File([f.blob], clean(f.name), { type: f.blob.type || "image/png" }));
    if (navigator.canShare({ files: list })) {
      try { await navigator.share({ files: list }); return "shared"; }
      catch (err) { if ((err as DOMException)?.name === "AbortError") return "cancelled"; /* sonst: Download */ }
    }
  }
  if (files.length === 1) await saveFile(files[0].blob, files[0].name);
  else await saveFile(await zip(), zipName);
  return "downloaded";
}
