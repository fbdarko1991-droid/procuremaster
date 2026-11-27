import { describe, expect, it } from "vitest";
import { spreadsheetPreview } from "@/features/documents/preview-data";
describe("spreadsheet preview", () => {
  it("renders cached values as text without calculating formulas or HTML", () => {
    const preview = spreadsheetPreview({
      SheetNames: ["Values"],
      Sheets: {
        Values: {
          "!ref": "A1:B1",
          A1: { t: "s", v: "<script>alert(1)</script>", f: "DANGEROUS()" },
          B1: { t: "n", v: 42, f: "1+41" },
        },
      },
    });
    expect(preview).toEqual({
      kind: "sheets",
      sheets: [{ name: "Values", rows: [["<script>alert(1)</script>", "42"]] }],
      truncated: false,
    });
  });
  it("caps sheets, rows, columns and aggregate rendered cells", () => {
    const preview = spreadsheetPreview({
      SheetNames: Array.from({ length: 21 }, (_, i) => String(i)),
      Sheets: Object.fromEntries(
        Array.from({ length: 21 }, (_, i) => [
          String(i),
          { "!ref": "A1:XFD1048576" },
        ]),
      ),
    });
    expect(preview.truncated).toBe(true);
    if (preview.kind !== "sheets") throw new Error("Unexpected preview");
    expect(preview.sheets).toHaveLength(20);
    expect(
      preview.sheets
        .flatMap((s) => s.rows)
        .reduce((sum, row) => sum + row.length, 0),
    ).toBeLessThanOrEqual(50_000);
    expect(
      preview.sheets.every(
        (s) => s.rows.length <= 2000 && s.rows.every((r) => r.length <= 100),
      ),
    ).toBe(true);
  });
  it("caps the text payload", () => {
    const preview = spreadsheetPreview({
      SheetNames: ["Values"],
      Sheets: {
        Values: { "!ref": "A1", A1: { t: "s", v: "x".repeat(1_000_001) } },
      },
    });
    expect(preview.truncated).toBe(true);
    if (preview.kind === "sheets")
      expect(preview.sheets[0]?.rows[0]?.[0]).toHaveLength(1_000_000);
  });
});
