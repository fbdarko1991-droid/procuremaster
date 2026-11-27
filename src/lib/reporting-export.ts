import "server-only";
import { exportPerformance } from "@/lib/performance-export";
import type { Report } from "@/schemas/reporting";

export function exportReport(report: Report, format: "pdf" | "xlsx") {
  const about = [
    [report.title],
    [report.description],
    ["Generated", report.generatedAt],
    ["From", report.filters.from ?? ""],
    ["To", report.filters.to ?? ""],
    [
      "Department ID",
      report.filters.departmentId ?? "All authorized departments",
    ],
    ["Vendor ID", report.filters.vendorId ?? "All authorized vendors"],
    [
      "Procurement Manager ID",
      report.filters.managerId ?? "All authorized managers",
    ],
    ...(report.truncated
      ? [
          [
            "The source record table was limited. Summary and trends cover all matching records.",
          ],
        ]
      : []),
  ];
  return exportPerformance(
    [
      { title: "Report", rows: about },
      {
        title: "Summary",
        rows: [
          ["Metric", "Value", "Unit", "Currency"],
          ...report.summary.map((value) => [
            value.label,
            value.value ?? "Unavailable",
            value.unit,
            value.currency ?? "",
          ]),
        ],
      },
      {
        title: "Source records",
        rows: [
          ["Record", ...report.columns.map((column) => column.label), "Link"],
          ...report.rows.map((row) => [
            row.label,
            ...report.columns.map(
              (column) => row.values[column.key] ?? "Unavailable",
            ),
            row.href ?? "",
          ]),
        ],
      },
      {
        title: "Trend",
        rows: [
          ["Period", "Metric", "Value", "Currency"],
          ...report.trend.map((point) => [
            point.period,
            point.label,
            point.value ?? "Unavailable",
            point.currency ?? "",
          ]),
        ],
      },
    ],
    report.code,
    format,
  );
}
