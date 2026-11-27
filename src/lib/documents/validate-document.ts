import "server-only";
import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import JSZip from "jszip";
import { AppError } from "@/lib/errors";

export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;
const ENTRY_LIMIT = 25 * 1024 * 1024;
const TOTAL_LIMIT = 100 * 1024 * 1024;
const types: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};
function invalid(): never {
  throw new AppError(
    "FILE_UPLOAD_ERROR",
    "The document is corrupt, unsafe, or does not match its file type.",
    400,
  );
}

/** Preflight raw central AND local headers before any third-party decompression. ZIP64 and multi-disk packages fail closed. */
function preflight(bytes: Uint8Array) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let p = b.length - 22; p >= Math.max(0, b.length - 65557); p--)
    if (
      b.readUInt32LE(p) === 0x06054b50 &&
      p + 22 + b.readUInt16LE(p + 20) === b.length
    ) {
      end = p;
      break;
    }
  if (end < 0 || b.readUInt16LE(end + 4) !== 0 || b.readUInt16LE(end + 6) !== 0)
    invalid();
  const count = b.readUInt16LE(end + 10),
    size = b.readUInt32LE(end + 12),
    start = b.readUInt32LE(end + 16);
  if (
    count === 0 ||
    count > 2000 ||
    count !== b.readUInt16LE(end + 8) ||
    start + size !== end
  )
    invalid();
  let p = start,
    total = 0;
  const names = new Set<string>();
  const entries: {
    name: string;
    data: Buffer;
    method: number;
    expanded: number;
  }[] = [];
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || b.readUInt32LE(p) !== 0x02014b50) invalid();
    const flags = b.readUInt16LE(p + 8),
      method = b.readUInt16LE(p + 10),
      compressed = b.readUInt32LE(p + 20),
      expanded = b.readUInt32LE(p + 24);
    const n = b.readUInt16LE(p + 28),
      x = b.readUInt16LE(p + 30),
      c = b.readUInt16LE(p + 32),
      local = b.readUInt32LE(p + 42);
    if (
      p + 46 + n + x + c > end ||
      local + 30 > start ||
      b.readUInt16LE(p + 34) !== 0
    )
      invalid();
    const name = b.subarray(p + 46, p + 46 + n).toString("utf8");
    // Do not let Unicode-path or ZIP64 extra records reinterpret checked names/sizes.
    for (let extra = p + 46 + n; extra < p + 46 + n + x;) {
      if (extra + 4 > p + 46 + n + x) invalid();
      const tag = b.readUInt16LE(extra),
        length = b.readUInt16LE(extra + 2);
      if (
        tag === 0x7075 ||
        tag === 0x0001 ||
        extra + 4 + length > p + 46 + n + x
      )
        invalid();
      extra += 4 + length;
    }
    if (
      !name ||
      names.has(name.toLowerCase()) ||
      /[\\\u0000-\u001f:]/.test(name) ||
      name.startsWith("/") ||
      name.split("/").some((s) => s === ".." || s === ".")
    )
      invalid();
    names.add(name.toLowerCase());
    total += expanded;
    if (
      (flags & 1) !== 0 ||
      ![0, 8].includes(method) ||
      expanded > ENTRY_LIMIT ||
      total > TOTAL_LIMIT ||
      expanded / Math.max(1, compressed) > 200
    )
      invalid();
    if (
      b.readUInt32LE(local) !== 0x04034b50 ||
      b.readUInt16LE(local + 6) !== flags ||
      b.readUInt16LE(local + 8) !== method
    )
      invalid();
    const ln = b.readUInt16LE(local + 26),
      lx = b.readUInt16LE(local + 28),
      dataStart = local + 30 + ln + lx;
    if (
      dataStart + compressed > start ||
      !b
        .subarray(local + 30, local + 30 + ln)
        .equals(b.subarray(p + 46, p + 46 + n))
    )
      invalid();
    entries.push({
      name,
      data: b.subarray(dataStart, dataStart + compressed),
      method,
      expanded,
    });
    p += 46 + n + x + c;
  }
  if (p !== end) invalid();
  return entries;
}

async function validateOffice(bytes: Uint8Array, extension: string) {
  const entries = preflight(bytes);
  const required =
    extension === "docx" ? "word/document.xml" : "xl/workbook.xml";
  if (
    !entries.some((e) => e.name === required) ||
    !entries.some((e) => e.name === "[Content_Types].xml")
  )
    invalid();
  let actualTotal = 0;
  for (const entry of entries) {
    if (
      /(?:vbaproject|macrosheets|externallinks|embeddings|activex|connections\.xml|querytables)/i.test(
        entry.name,
      )
    )
      invalid();
    // zlib bounds the real output allocation, even when the header lies about expanded size.
    const expanded =
      entry.method === 8
        ? inflateRawSync(entry.data, { maxOutputLength: ENTRY_LIMIT })
        : entry.data;
    actualTotal += expanded.length;
    if (expanded.length !== entry.expanded || actualTotal > TOTAL_LIMIT)
      invalid();
    if (/(?:\.xml|\.rels)$/i.test(entry.name)) {
      let xml = expanded
        .toString("utf8")
        .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n: string) => {
          const value =
            n.startsWith("x") || n.startsWith("X")
              ? parseInt(n.slice(1), 16)
              : Number(n);
          return value <= 0x10ffff ? String.fromCodePoint(value) : "\ufffd";
        });
      // SheetJS writes an unused binary default even in ordinary XLSX. A default
      // is not an active macro part; allow it only when no matching entry exists.
      if (
        entry.name === "[Content_Types].xml" &&
        !entries.some((e) => /\.bin$/i.test(e.name))
      )
        xml = xml.replace(
          /<Default\b[^>]*ContentType=["'][^"']*macroEnabled[^"']*["'][^>]*\/?\s*>/gi,
          "",
        );
      if (
        /\u0000|<!DOCTYPE|<!ENTITY|TargetMode\s*=\s*["']\s*External|macroEnabled|vbaProject|<\s*(?:\w+:)?externalReference\b/i.test(
          xml,
        )
      )
        invalid();
      if (
        /\.rels$/i.test(entry.name) &&
        /Target\s*=\s*["']\s*(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(xml)
      )
        invalid();
      if (
        entry.name === "[Content_Types].xml" &&
        !xml.includes(
          extension === "docx"
            ? "wordprocessingml.document.main+xml"
            : "spreadsheetml.sheet.main+xml",
        )
      )
        invalid();
    }
  }
  // ZIP library verifies package integrity after bounded preflight and actual-size validation.
  await JSZip.loadAsync(bytes, { checkCRC32: true });
}

export async function validateDocument(
  bytes: Uint8Array,
  metadata: { fileName: string; mimeType: string; fileSizeBytes: number },
): Promise<{ sha256: string; extension: string }> {
  try {
    const extension = metadata.fileName.split(".").pop()?.toLowerCase() ?? "";
    if (
      !types[extension] ||
      metadata.mimeType !== types[extension] ||
      bytes.length === 0 ||
      bytes.length > MAX_DOCUMENT_BYTES ||
      metadata.fileSizeBytes !== bytes.length ||
      /[\\/\u0000-\u001f]/.test(metadata.fileName)
    )
      invalid();
    const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (extension === "docx" || extension === "xlsx")
      await validateOffice(bytes, extension);
    else if (extension === "pdf") {
      if (
        !b.subarray(0, 5).equals(Buffer.from("%PDF-")) ||
        !b.subarray(-1024).includes(Buffer.from("%%EOF")) ||
        /\/Encrypt\b/.test(b.toString("latin1"))
      )
        invalid();
    } else if (extension === "png") {
      if (
        !b
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
        b.length < 33 ||
        b.toString("ascii", 12, 16) !== "IHDR" ||
        !b.subarray(-12).includes(Buffer.from("IEND"))
      )
        invalid();
    } else if (
      b.length < 4 ||
      b[0] !== 255 ||
      b[1] !== 216 ||
      b[2] !== 255 ||
      b[b.length - 2] !== 255 ||
      b[b.length - 1] !== 217
    )
      invalid();
    return {
      sha256: createHash("sha256").update(bytes).digest("hex"),
      extension,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    invalid();
  }
}
