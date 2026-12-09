import { test } from "node:test";
import assert from "node:assert/strict";
import { buildZip, crc32 } from "../src/zipWriter.ts";
import { openZip } from "../src/zipReader.ts";

test("CRC32 bekannter Wert", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("ZIP lässt sich wieder lesen (Umlaute im Namen)", async () => {
  const a = new Uint8Array([137, 80, 78, 71, 1, 2, 3]), b = new TextEncoder().encode("Größe");
  const zip = buildZip([{ name: "Seite 1.png", data: a }, { name: "Übung.txt", data: b }]);
  const z = openZip(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer);
  assert.deepEqual(z.names, ["Seite 1.png", "Übung.txt"]);
  assert.deepEqual(await z.bytes("Seite 1.png"), a);
  assert.equal(await z.text("Übung.txt"), "Größe");
});
