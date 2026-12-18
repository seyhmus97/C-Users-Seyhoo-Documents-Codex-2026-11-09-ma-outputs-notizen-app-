/**
 * PDF/A-2b-Export (1.0.40, erster Schritt): Archiv-PDF mit sRGB-Ausgabeprofil, XMP-Metadaten, Dokument-ID und eingebetteter Schrift.
 * Seiten kommen als Bild (genau wie auf dem Bildschirm); zusätzlich optional Vektorpfade und echter Text (Noto Sans, eingebettet).
 * Keine Verschlüsselung, keine Skripte, keine externen Verweise – das verlangt PDF/A.
 */
import { PDFDocument, PDFHexString, PDFName, PDFString, rgb, type PDFFont } from "pdf-lib";

export type PdfAPath = { d: string; color: [number, number, number]; opacity?: number }; // SVG-Pfad in Punkt (y nach unten)
export type PdfAText = { x: number; y: number; size: number; text: string; color?: [number, number, number]; invisible?: boolean }; // x/y oben links in Punkt
export type PdfAPage = { wPt: number; hPt: number; jpeg?: Uint8Array; paths?: PdfAPath[]; texts?: PdfAText[] };
export type PdfAInput = { title: string; pages: PdfAPage[]; icc: Uint8Array; font?: Uint8Array; fontkit?: unknown; now?: Date };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const isoNoMs = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

export function xmp(title: string, when: Date, producer: string, docId: string): string {
  const t = isoNoMs(when);
  return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/">
   <pdfaid:part>2</pdfaid:part>
   <pdfaid:conformance>B</pdfaid:conformance>
   <dc:format>application/pdf</dc:format>
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${esc(title)}</rdf:li></rdf:Alt></dc:title>
   <xmp:CreateDate>${t}</xmp:CreateDate>
   <xmp:ModifyDate>${t}</xmp:ModifyDate>
   <xmp:MetadataDate>${t}</xmp:MetadataDate>
   <xmp:CreatorTool>XNTS</xmp:CreatorTool>
   <pdf:Producer>${esc(producer)}</pdf:Producer>
   <xmpMM:DocumentID>uuid:${docId}</xmpMM:DocumentID>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}

const hex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");

export async function buildPdfA(inp: PdfAInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const when = new Date(Math.floor((inp.now ?? new Date()).getTime() / 1000) * 1000), producer = "XNTS (pdf-lib)";
  let font: PDFFont | undefined;
  if (inp.font && inp.fontkit) { doc.registerFontkit(inp.fontkit as Parameters<typeof doc.registerFontkit>[0]); font = await doc.embedFont(inp.font, { subset: true }); }
  for (const p of inp.pages) {
    const page = doc.addPage([p.wPt, p.hPt]);
    if (p.jpeg) { const img = await doc.embedJpg(p.jpeg); page.drawImage(img, { x: 0, y: 0, width: p.wPt, height: p.hPt }); }
    let transparent = false;
    for (const path of p.paths ?? []) {
      const op = path.opacity ?? 1; if (op < 1) transparent = true;
      page.drawSvgPath(path.d, { x: 0, y: p.hPt, color: rgb(...path.color), opacity: op, borderWidth: 0 });
    }
    if (font) for (const t of p.texts ?? []) {
      const lines = t.text.split("\n");
      lines.forEach((line, k) => {
        const clean = [...line].filter((ch) => font!.getCharacterSet().includes(ch.codePointAt(0)!)).join("");
        if (!clean) return;
        page.drawText(clean, { x: t.x, y: p.hPt - t.y - t.size * (0.95 + k * 1.3), size: t.size, font, color: rgb(...(t.color ?? [0.12, 0.16, 0.22])), opacity: t.invisible ? 0 : 1 });
        if (t.invisible) transparent = true;
      });
    }
    // Seiten mit Deckkraft < 1 brauchen eine Transparenzgruppe mit Farbraum (PDF/A-2)
    if (transparent) page.node.set(PDFName.of("Group"), doc.context.obj({ Type: "Group", S: "Transparency", CS: "DeviceRGB" }));
  }
  // Ausgabeprofil sRGB
  const icc = doc.context.register(doc.context.flateStream(inp.icc, { N: 3 }));
  const intent = doc.context.obj({ Type: "OutputIntent", S: "GTS_PDFA1", OutputConditionIdentifier: PDFString.of("sRGB IEC61966-2.1"), Info: PDFString.of("sRGB IEC61966-2.1"), DestOutputProfile: icc });
  doc.catalog.set(PDFName.of("OutputIntents"), doc.context.obj([intent]));
  // Metadaten: Info-Wörterbuch und XMP müssen übereinstimmen
  doc.setTitle(inp.title, { showInWindowTitleBar: true }); doc.setProducer(producer); doc.setCreator("XNTS");
  doc.setCreationDate(when); doc.setModificationDate(when);
  const id = hex(16), uuid = `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
  const meta = doc.context.stream(new TextEncoder().encode(xmp(inp.title, when, producer, uuid)), { Type: "Metadata", Subtype: "XML" });
  doc.catalog.set(PDFName.of("Metadata"), doc.context.register(meta));
  doc.context.trailerInfo.ID = doc.context.obj([PDFHexString.of(id), PDFHexString.of(id)]);
  return doc.save({ useObjectStreams: false });
}
