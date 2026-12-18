import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PDFName } from "pdf-lib";
import { buildPdfA, xmp } from "../src/pdfa.ts";

const icc = new Uint8Array(readFileSync(new URL("../public/pdfa/sRGB.icc", import.meta.url)));
const font = new Uint8Array(readFileSync(new URL("../public/pdfa/NotoSans-Regular.ttf", import.meta.url)));

test("XMP enthält PDF/A-2b-Kennung und Titel (maskiert)", () => {
  const x = xmp("A & B <Test>", new Date("2026-12-18T01:00:00Z"), "XNTS", "u");
  assert.match(x, /<pdfaid:part>2<\/pdfaid:part>/); assert.match(x, /<pdfaid:conformance>B</);
  assert.match(x, /A &amp; B &lt;Test&gt;/); assert.match(x, /2026-12-18T01:00:00Z/);
});

test("PDF/A: Profil, Metadaten, ID, eingebettete Schrift, Vektorpfad", async () => {
  const bytes = await buildPdfA({ title: "Übung 5 – Kräfte", icc, font, fontkit, pages: [{ wPt: 595, hPt: 842, paths: [{ d: "M 10 10 L 100 10 L 100 20 Z", color: [0, 0, 0] }, { d: "M 10 40 L 100 40 L 100 60 Z", color: [1, 0.9, 0], opacity: 0.4 }], texts: [{ x: 50, y: 80, size: 12, text: "F = m · a\nzweite Zeile" }] }] });
  const s = new TextDecoder("latin1").decode(bytes);
  assert.ok(s.startsWith("%PDF-1.7"), "Kopf");
  assert.match(s, /\/ID \[/); assert.match(s, /GTS_PDFA1/); assert.match(s, /\/FontFile2/); assert.match(s, /pdfaid:part>2/);
  assert.ok(!/\/Encrypt/.test(s) && !/\/JavaScript/.test(s));
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  assert.equal(doc.getTitle(), "Übung 5 – Kräfte");
  assert.ok(doc.catalog.get(PDFName.of("Metadata")) && doc.catalog.get(PDFName.of("OutputIntents")));
  assert.ok(doc.getPage(0).node.get(PDFName.of("Group")), "Transparenzgruppe bei Deckkraft < 1");
});
