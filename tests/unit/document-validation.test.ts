import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { validateDocument } from "@/lib/documents/validate-document";

const mime =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
async function office(extra: Record<string, string> = {}) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<Types><Override ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file("word/document.xml", "<document>Hello</document>");
  for (const [key, value] of Object.entries(extra)) zip.file(key, value);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
const check = (bytes: Uint8Array, fileName = "report.docx", mimeType = mime) =>
  validateDocument(bytes, { fileName, mimeType, fileSizeBytes: bytes.length });
describe("authoritative document validation", () => {
  it("accepts a bounded Office package and hashes original bytes", async () => {
    expect(await check(await office())).toEqual({
      extension: "docx",
      sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
  });
  it("rejects mismatched types and signatures", async () => {
    await expect(check(new Uint8Array([1, 2, 3]))).rejects.toThrow();
    await expect(
      check(await office(), "report.pdf", "application/pdf"),
    ).rejects.toThrow();
    await expect(
      check(await office(), "report.docx", "application/pdf"),
    ).rejects.toThrow();
  });
  it.each<Record<string, string>>([
    { "word/vbaProject.bin": "macro" },
    {
      "word/_rels/document.xml.rels":
        '<Relationship TargetMode="External" Target="https://example.com"/>',
    },
    {
      "word/document.xml":
        '<!DOCTYPE document [<!ENTITY x SYSTEM "file:///etc/passwd">]><document>&x;</document>',
    },
    { "xl/externalLinks/externalLink1.xml": "external" },
    { "word/bomb.xml": "a".repeat(1000000) },
  ])("rejects unsafe package content %o", async (extra) => {
    await expect(check(await office(extra))).rejects.toThrow();
  });
  it("enforces original size and declared size", async () => {
    await expect(
      validateDocument(new Uint8Array(1), {
        fileName: "a.pdf",
        mimeType: "application/pdf",
        fileSizeBytes: 50 * 1024 * 1024 + 1,
      }),
    ).rejects.toThrow();
  });
  it.each([
    "traversal",
    "duplicate",
    "encrypted",
    "entryLimit",
    "expandedLimit",
    "ratio",
    "corrupt",
  ])("rejects ZIP %s before publication", async (kind) => {
    const bytes = Buffer.from(await office());
    const central = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (kind === "entryLimit") {
      bytes.writeUInt16LE(2001, end + 8);
      bytes.writeUInt16LE(2001, end + 10);
    }
    if (kind === "expandedLimit")
      bytes.writeUInt32LE(25 * 1024 * 1024 + 1, central + 24);
    if (kind === "ratio") {
      bytes.writeUInt32LE(1, central + 20);
      bytes.writeUInt32LE(201, central + 24);
    }
    if (kind === "encrypted")
      bytes.writeUInt16LE(bytes.readUInt16LE(central + 8) | 1, central + 8);
    if (kind === "traversal") bytes.write("../", central + 46, "utf8");
    if (kind === "duplicate") {
      // Two central entries now share a name; local header disagreement also fails closed.
      const next = bytes.indexOf(
        Buffer.from([0x50, 0x4b, 0x01, 0x02]),
        central + 4,
      );
      const length = bytes.readUInt16LE(next + 28);
      bytes
        .subarray(central + 46, central + 46 + length)
        .copy(bytes, next + 46);
    }
    if (kind === "corrupt") bytes[31] = (bytes[31] ?? 0) ^ 1;
    await expect(check(bytes)).rejects.toThrow();
  });
  it("validates a real XLSX workbook", async () => {
    const xlsx = await import("xlsx");
    const book = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(
      book,
      xlsx.utils.aoa_to_sheet([["Value", 42]]),
      "Values",
    );
    const bytes = new Uint8Array(
      xlsx.write(book, { type: "array", bookType: "xlsx" }),
    );
    await expect(
      check(
        bytes,
        "values.xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ),
    ).resolves.toHaveProperty("extension", "xlsx");
  });
});
