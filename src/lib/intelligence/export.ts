import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { AppError } from "@/lib/errors";
import type { EvaluationDetail } from "@/types/intelligence";
export function spreadsheetLiteral(value: string) {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
export async function exportEvaluation(
  record: EvaluationDetail,
  format: "pdf" | "xlsx",
) {
  if (
    record.stale ||
    record.status !== "COMPLETED" ||
    !record.report ||
    record.report.stale ||
    record.report.reviewStatus === "PENDING"
  )
    throw new AppError(
      "WORKFLOW_ERROR",
      "Review a current comparison report before exporting it.",
      409,
    );
  const report = record.report,
    paragraphs = [
      `${record.procurementCode} · ${record.title}`,
      `Evaluation version ${record.version}; report version ${report.version}`,
      "Advisory AI analysis, reviewed by a procurement manager.",
      report.summary,
      String(report.data.executiveSummary ?? ""),
      String(report.data.narrative ?? ""),
      record.recommendation?.summary ?? "",
      String(record.recommendation?.data.reasoning ?? ""),
    ];
  if (paragraphs.join("").length > 1_000_000)
    throw new AppError(
      "VALIDATION_ERROR",
      "This report is too large for a single export.",
      413,
    );
  if (format === "xlsx") {
    const xlsx = await import("xlsx"),
      book = xlsx.utils.book_new();
    const overview: string[][] = [];
    for (const text of paragraphs)
      for (let p = 0; p < Math.max(text.length, 1); p += 30000)
        overview.push([spreadsheetLiteral(text.slice(p, p + 30000))]);
    xlsx.utils.book_append_sheet(
      book,
      xlsx.utils.aoa_to_sheet(overview),
      "Report",
    );
    const rows: unknown[][] = [
      [
        "Rank",
        "Vendor",
        "Proposal",
        "Amount",
        "Currency",
        "Overall score",
        "Confidence",
        "Strengths",
        "Weaknesses",
      ],
    ];
    record.vendors.forEach((v) =>
      rows.push([
        v.ranking,
        spreadsheetLiteral(v.vendorName),
        v.proposalId,
        spreadsheetLiteral(v.proposedValue),
        v.currencyCode,
        v.overallScore,
        v.confidence,
        spreadsheetLiteral(v.strengths.join("; ")),
        spreadsheetLiteral(v.weaknesses.join("; ")),
      ]),
    );
    xlsx.utils.book_append_sheet(
      book,
      xlsx.utils.aoa_to_sheet(rows),
      "Comparison",
    );
    const scores: unknown[][] = [
      [
        "Vendor",
        "Criterion",
        "Weight",
        "Score",
        "Weighted score",
        "Explanation",
      ],
    ];
    for (const v of record.vendors)
      for (const c of v.components)
        scores.push([
          spreadsheetLiteral(v.vendorName),
          spreadsheetLiteral(c.name),
          spreadsheetLiteral(c.weight),
          c.score,
          c.weightedScore,
          spreadsheetLiteral(c.explanation),
        ]);
    xlsx.utils.book_append_sheet(
      book,
      xlsx.utils.aoa_to_sheet(scores),
      "Criteria",
    );
    const bytes = xlsx.write(book, {
      type: "buffer",
      bookType: "xlsx",
      bookSST: false,
    }) as Buffer;
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="comparison-${record.id}.xlsx"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  const { jsPDF } = await import("jspdf"),
    pdf = new jsPDF(),
    font = await readFile(
      join(process.cwd(), "src/lib/rfps/assets/NotoSans-Regular.ttf"),
    );
  pdf.addFileToVFS("NotoSans-Regular.ttf", font.toString("base64"));
  pdf.addFont("NotoSans-Regular.ttf", "NotoSans", "normal");
  pdf.setFont("NotoSans");
  pdf.setFontSize(10);
  let y = 18;
  const line = (text: string) => {
    for (const row of pdf.splitTextToSize(text, 178) as string[]) {
      if (y > 278) {
        pdf.addPage();
        y = 18;
      }
      pdf.text(row, 16, y);
      y += 5;
    }
    y += 3;
  };
  paragraphs.forEach(line);
  for (const vendor of record.vendors) {
    line(
      `Rank ${vendor.ranking}: ${vendor.vendorName} · ${vendor.currencyCode} ${vendor.proposedValue} · ${vendor.overallScore}/100 · confidence ${vendor.confidence}%`,
    );
    vendor.components.forEach((c) =>
      line(
        `${c.name}: ${c.score}/100 × ${c.weight}% = ${c.weightedScore}. ${c.explanation}`,
      ),
    );
    line(`Strengths: ${vendor.strengths.join("; ")}`);
    line(`Weaknesses: ${vendor.weaknesses.join("; ")}`);
  }
  return new Response(new Uint8Array(pdf.output("arraybuffer")), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="comparison-${record.id}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
