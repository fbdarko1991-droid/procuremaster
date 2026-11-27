import { expect, it } from "vitest";
import JSZip from "jszip";
import { exportRfp } from "@/lib/rfps/export-rfp";
import type { RfpDetail } from "@/types/procurement";
const rfp = {
  id: "id",
  code: "RFP-2026-0001",
  procurementCode: "PR-2026-0001",
  title: "Service sourcing",
  status: "DRAFT",
  versionNumber: 2,
  submissionDeadline: "2027-01-01T12:00:00Z",
  createdAt: "2026-11-20T12:00:00Z",
  updatedAt: "2026-11-20T12:00:00Z",
  generatedByAi: true,
  sections: [
    {
      key: "overview",
      title: "Overview",
      body: "All required content\nŽeljeni обим",
    },
  ],
  criteria: [{ name: "Price", weight: "100" }],
} as RfpDetail;
it("exports actual DOCX containing sections, criteria, reference and deadline", async () => {
  const file = await exportRfp(rfp, "docx");
  const zip = await JSZip.loadAsync(file.bytes);
  const xml = await zip.file("word/document.xml")!.async("string");
  for (const text of [
    "All required content",
    "Price",
    "100",
    "PR-2026-0001",
    "2027-01-01",
  ])
    expect(xml).toContain(text);
  expect(file.extension).toBe("docx");
});
it("exports a readable PDF package", async () => {
  const file = await exportRfp(rfp, "pdf");
  expect(new TextDecoder().decode(file.bytes.slice(0, 5))).toBe("%PDF-");
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: file.bytes, useSystemFonts: true });
  const pdf = await task.promise;
  const page = await pdf.getPage(1);
  const content = await page.getTextContent();
  const text = content.items
    .map((item) => ("str" in item ? item.str : ""))
    .join(" ");
  expect(text).toContain("All required content");
  expect(text).toContain("Price");
  expect(text).toContain("Željeni обим");
  await task.destroy();
  // Real font embedding and PDF.js cold initialization can exceed the default 5s on Windows.
}, 30_000);
