import { spreadsheetPreview } from "./preview-data";
self.onmessage = async (
  event: MessageEvent<{ bytes: ArrayBuffer; kind: "docx" | "xlsx" }>,
) => {
  try {
    if (event.data.bytes.byteLength > 50 * 1024 * 1024)
      throw new Error("File too large");
    if (event.data.kind === "docx") {
      const mammoth = await import("mammoth/mammoth.browser");
      const result = await mammoth.extractRawText({
        arrayBuffer: event.data.bytes,
      });
      self.postMessage({
        kind: "text",
        text: result.value.slice(0, 1_000_000),
        truncated: result.value.length > 1_000_000,
      });
    } else {
      const xlsx = await import("xlsx");
      const book = xlsx.read(event.data.bytes, {
        type: "array",
        sheetRows: 2001,
        cellFormula: false,
        cellHTML: false,
        cellStyles: false,
        bookVBA: false,
        bookDeps: false,
      });
      self.postMessage(spreadsheetPreview(book));
    }
  } catch {
    self.postMessage({
      error:
        "Preview could not be generated. You can still download the original.",
    });
  }
};
