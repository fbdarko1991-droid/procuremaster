import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { AppError } from "@/lib/errors";
import { spreadsheetLiteral } from "@/lib/intelligence/export";
import type { PerformanceProfile, RenewalSummary } from "@/types/performance";

const score = (value: number | null) =>
  value === null ? "Unavailable" : String(value);
type Table = { title: string; rows: string[][] };

export function performanceTables(profile: PerformanceProfile): Table[] {
  return [
    {
      title: "Scorecard",
      rows: [
        [
          "Vendor",
          "Completed reviews",
          "Delivery (%)",
          "Compliance (%)",
          "Overall (%)",
        ],
        [
          profile.vendorName,
          String(profile.reviewCount),
          score(profile.deliveryScore),
          score(profile.complianceScore),
          score(profile.overallScore),
        ],
        ...profile.risks.map((risk) => [risk]),
      ],
    },
    {
      title: "Completed reviews",
      rows: [
        [
          "Review",
          "Contract",
          "Start",
          "End",
          "Delivery (%)",
          "Compliance (%)",
          "Overall (%)",
          "Summary",
        ],
        ...profile.reviews
          .filter((review) => review.status === "COMPLETED")
          .map((review) => [
            review.code,
            review.contractCode,
            review.periodStart,
            review.periodEnd,
            score(review.deliveryScore),
            score(review.complianceScore),
            score(review.overallScore),
            review.summary,
          ]),
      ],
    },
    {
      title: "Trends",
      rows: [
        ["Month", "Delivery (%)", "Compliance (%)", "Overall (%)"],
        ...profile.trends.map((trend) => [
          trend.month,
          score(trend.deliveryScore),
          score(trend.complianceScore),
          score(trend.overallScore),
        ]),
      ],
    },
  ];
}

export function renewalTables(renewals: RenewalSummary[]): Table[] {
  return [
    {
      title: "Renewals",
      rows: [
        [
          "Contract",
          "Vendor",
          "Title",
          "End date",
          "Value",
          "Currency",
          "Status",
          "Decision",
          "Review date",
          "Renewed end date",
        ],
        ...renewals.map((renewal) => [
          renewal.contractCode,
          renewal.vendorName,
          renewal.title,
          renewal.endDate,
          renewal.value,
          renewal.currencyCode,
          renewal.status,
          renewal.decision ?? "",
          renewal.reviewLaterOn ?? "",
          renewal.renewedEndDate ?? "",
        ]),
      ],
    },
  ];
}

export async function exportPerformance(
  tables: Table[],
  name: string,
  format: "pdf" | "xlsx",
) {
  const size = tables.reduce(
    (total, table) =>
      total + table.rows.flat().reduce((count, cell) => count + cell.length, 0),
    0,
  );
  if (size > 1_000_000)
    throw new AppError(
      "VALIDATION_ERROR",
      "The report is too large for a single export.",
      413,
    );
  const headers = {
    "Content-Disposition": 'attachment; filename="' + name + "." + format + '"',
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (format === "xlsx") {
    const xlsx = await import("xlsx");
    const book = xlsx.utils.book_new();
    for (const { title, rows } of tables) {
      const splitRows = rows.flatMap((row) =>
        Array.from(
          {
            length: Math.max(
              1,
              ...row.map((cell) => Math.ceil(cell.length / 30000)),
            ),
          },
          (_, index) =>
            row.map((cell) =>
              spreadsheetLiteral(
                cell.slice(index * 30000, (index + 1) * 30000),
              ),
            ),
        ),
      );
      xlsx.utils.book_append_sheet(
        book,
        xlsx.utils.aoa_to_sheet(splitRows),
        title,
      );
    }
    const bytes = xlsx.write(book, {
      type: "buffer",
      bookType: "xlsx",
    }) as Buffer;
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...headers,
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    });
  }
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF();
  const font = await readFile(
    join(process.cwd(), "src/lib/rfps/assets/NotoSans-Regular.ttf"),
  );
  pdf.addFileToVFS("NotoSans-Regular.ttf", font.toString("base64"));
  pdf.addFont("NotoSans-Regular.ttf", "NotoSans", "normal");
  pdf.setFont("NotoSans");
  pdf.setFontSize(10);
  let y = 18;
  for (const { title, rows } of tables) {
    for (const row of [[title], ...rows]) {
      const lines = pdf.splitTextToSize(row.join(" · "), 178) as string[];
      for (const line of lines) {
        if (y > 278) {
          pdf.addPage();
          y = 18;
        }
        pdf.text(line, 16, y);
        y += 5;
      }
      y += 2;
    }
    y += 4;
  }
  return new Response(pdf.output("arraybuffer"), {
    headers: { ...headers, "Content-Type": "application/pdf" },
  });
}
