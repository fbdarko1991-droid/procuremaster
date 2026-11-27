import "server-only";
import { createHash } from "node:crypto";
import { AppError } from "@/lib/errors";
import { validateDocument } from "@/lib/documents/validate-document";
import type { StoredDocumentVersion } from "@/types/documents";
export interface PreparedAiDocument {
  version: StoredDocumentVersion;
  bytes: Uint8Array;
  blocks: { locator: string; text: string }[];
}
export async function prepareAiDocument(
  version: StoredDocumentVersion,
  blob: Blob,
): Promise<PreparedAiDocument> {
  if (blob.size !== version.fileSizeBytes || blob.size > 50 * 1024 * 1024)
    throw new AppError(
      "AI_PROCESSING_FAILED",
      "A pinned document could not be read safely.",
      503,
    );
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== version.sha256)
    throw new AppError(
      "AI_PROCESSING_FAILED",
      "A pinned document no longer matches its recorded evidence.",
      503,
    );
  await validateDocument(bytes, {
    fileName: version.fileName,
    mimeType: version.mimeType,
    fileSizeBytes: version.fileSizeBytes,
  });
  const blocks: PreparedAiDocument["blocks"] = [];
  if (version.mimeType.includes("wordprocessingml")) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    result.value
      .split(/\n\s*\n/)
      .filter((value) => value.trim())
      .forEach((value, index) =>
        blocks.push({ locator: `paragraph:${index + 1}`, text: value.trim() }),
      );
  } else if (version.mimeType.includes("spreadsheetml")) {
    const xlsx = await import("xlsx"),
      book = xlsx.read(bytes, {
        type: "array",
        cellFormula: false,
        cellHTML: false,
        cellStyles: false,
        bookVBA: false,
        bookDeps: false,
      });
    for (const name of book.SheetNames) {
      const sheet = book.Sheets[name];
      if (!sheet) continue;
      for (const [address, cell] of Object.entries(sheet)) {
        if (
          !/^[A-Z]+[1-9]\d*$/.test(address) ||
          !cell ||
          typeof cell !== "object" ||
          !("v" in cell)
        )
          continue;
        const value = cell.v;
        if (
          typeof value !== "string" &&
          typeof value !== "number" &&
          typeof value !== "boolean"
        )
          continue;
        blocks.push({
          locator: `sheet:${name};cell:${address}`,
          text: String(value),
        });
      }
    }
  } else if (version.mimeType !== "application/pdf")
    throw new AppError(
      "AI_PROCESSING_FAILED",
      "This document format is not supported for extraction.",
      400,
    );
  if (
    blocks.length > 100000 ||
    blocks.reduce((total, b) => total + b.text.length + b.locator.length, 0) >
      750000
  )
    throw new AppError(
      "AI_PROCESSING_FAILED",
      "This document exceeds the safe extraction context. Continue with manual review.",
      400,
    );
  return { version, bytes, blocks };
}
