import type { WorkBook } from "xlsx";
export type OfficePreview =
  | { kind: "text"; text: string; truncated: boolean }
  | {
      kind: "sheets";
      sheets: { name: string; rows: string[][] }[];
      truncated: boolean;
    };
export function spreadsheetPreview(book: WorkBook): OfficePreview {
  let remaining = 1_000_000,
    cellsRemaining = 50_000,
    truncated = book.SheetNames.length > 20;
  const sheets = book.SheetNames.slice(0, 20).map((name) => {
    const sheet = book.Sheets[name];
    const rows: string[][] = [];
    const ref = sheet?.["!ref"] ?? "A1";
    const match = /([A-Z]+)(\d+)$/.exec(ref);
    let endColumn = 0;
    for (const char of match?.[1] ?? "A")
      endColumn = endColumn * 26 + char.charCodeAt(0) - 64;
    const endRow = Number(match?.[2] ?? 1);
    if (endRow > 2000 || endColumn > 100 || sheet?.["!fullref"])
      truncated = true;
    for (
      let r = 0;
      r < Math.min(endRow, 2000) && remaining > 0 && cellsRemaining > 0;
      r++
    ) {
      const row: string[] = [];
      for (
        let c = 0;
        c < Math.min(endColumn, 100) && remaining > 0 && cellsRemaining > 0;
        c++
      ) {
        cellsRemaining--;
        let column = "",
          n = c + 1;
        while (n > 0) {
          column = String.fromCharCode(65 + ((n - 1) % 26)) + column;
          n = Math.floor((n - 1) / 26);
        }
        const cell = sheet?.[`${column}${r + 1}`];
        // Only cached scalar values; formulas and hyperlinks are never evaluated or rendered as markup.
        const value = cell?.v == null ? "" : String(cell.v);
        if (value.length > remaining) truncated = true;
        const text = value.slice(0, remaining);
        remaining -= text.length;
        row.push(text);
      }
      rows.push(row);
    }
    if (remaining === 0 || cellsRemaining === 0) truncated = true;
    return { name, rows };
  });
  return { kind: "sheets", sheets, truncated };
}
