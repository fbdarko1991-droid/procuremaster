import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { RfpDetail } from "@/types/procurement";

function content(rfp: RfpDetail): { heading: string; text: string }[] {
  return [
    {
      heading: rfp.title,
      text: [
        `RFP: ${rfp.code}`,
        `Procurement reference: ${rfp.procurementCode}`,
        `Status: ${rfp.status}`,
        `Version: ${rfp.versionNumber}`,
        `Submission deadline: ${rfp.submissionDeadline ?? "Not set"}`,
        `Created: ${rfp.createdAt}`,
        `Updated: ${rfp.updatedAt}`,
        `AI assisted: ${rfp.generatedByAi ? "Yes — human review required" : "No"}`,
      ].join("\n"),
    },
    ...rfp.sections.map((section) => ({
      heading: section.title,
      text: section.body,
    })),
    {
      heading: "Evaluation criteria",
      text: rfp.criteria
        .map((criterion) => `${criterion.name}: ${criterion.weight}%`)
        .join("\n"),
    },
  ];
}
export async function exportRfp(
  rfp: RfpDetail,
  format: "pdf" | "docx",
): Promise<{ bytes: Uint8Array; mimeType: string; extension: string }> {
  const blocks = content(rfp);
  if (format === "docx") {
    const { Document, Packer, Paragraph, HeadingLevel, TextRun } =
      await import("docx");
    const document = new Document({
      creator: "ProcureMaster",
      title: rfp.title,
      sections: [
        {
          children: blocks.flatMap((block) => [
            new Paragraph({
              text: block.heading,
              heading: HeadingLevel.HEADING_1,
            }),
            ...block.text
              .split("\n")
              .map((text) => new Paragraph({ children: [new TextRun(text)] })),
          ]),
        },
      ],
    });
    return {
      bytes: new Uint8Array(await Packer.toBuffer(document)),
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      extension: "docx",
    };
  }
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const font = await readFile(
    join(process.cwd(), "src/lib/rfps/assets/NotoSans-Regular.ttf"),
  );
  pdf.addFileToVFS("NotoSans.ttf", font.toString("base64"));
  pdf.addFont("NotoSans.ttf", "NotoSans", "normal");
  pdf.setFont("NotoSans");
  let y = 20;
  for (const block of blocks) {
    for (const [text, size] of [
      [block.heading, 16],
      [block.text, 10],
    ] as const) {
      pdf.setFontSize(size);
      const lines = pdf.splitTextToSize(text, 170) as string[];
      for (const line of lines) {
        if (y > 275) {
          pdf.addPage();
          y = 20;
        }
        pdf.text(line, 20, y);
        y += size === 16 ? 8 : 5;
      }
      y += 4;
    }
    y += 4;
  }
  return {
    bytes: new Uint8Array(pdf.output("arraybuffer")),
    mimeType: "application/pdf",
    extension: "pdf",
  };
}
