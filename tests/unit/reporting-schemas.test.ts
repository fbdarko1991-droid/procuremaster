import { expect, test } from "vitest";
import { reportRunInputSchema } from "@/schemas/reporting";

const idempotencyKey = "6980345c-512f-4da0-89bd-3ef1f4c84b21";
const input = {
  code: "spend",
  filters: { from: "2026-10-01", to: "2026-10-31" },
  idempotencyKey,
};

test("report runs accept combined filters and keep identity server-owned", () => {
  expect(
    reportRunInputSchema.safeParse({
      ...input,
      filters: {
        ...input.filters,
        vendorId: idempotencyKey,
        managerId: idempotencyKey,
      },
    }).success,
  ).toBe(true);
  expect(
    reportRunInputSchema.safeParse({
      ...input,
      requestedByUserId: idempotencyKey,
    }).success,
  ).toBe(false);
  expect(
    reportRunInputSchema.safeParse({
      ...input,
      filters: { ...input.filters, organizationId: idempotencyKey },
    }).success,
  ).toBe(false);
  expect(
    reportRunInputSchema.safeParse({
      ...input,
      filters: { from: input.filters.to, to: input.filters.from },
    }).success,
  ).toBe(false);
});

test("report exports include applied filters, exact currency text and formula-like labels as text", async () => {
  const { exportReport } = await import("@/lib/reporting-export");
  const xlsx = await import("xlsx");
  const report = {
    code: "spend" as const,
    title: "Spend",
    description: "Source amounts",
    filters: input.filters,
    generatedAt: "2026-11-01T00:00:00Z",
    truncated: false,
    summary: [
      {
        key: "spend",
        label: "Invoices",
        value: "1234567890123456.78",
        unit: "currency" as const,
        currency: "USD",
      },
    ],
    columns: [{ key: "value", label: "Amount" }],
    rows: [
      {
        id: idempotencyKey,
        label: "=1+1",
        href: null,
        values: { value: "1234567890123456.78" },
      },
    ],
    trend: [],
  };
  const result = await exportReport(report, "xlsx");
  const workbook = xlsx.read(await result.arrayBuffer(), { type: "array" });
  expect(workbook.Sheets.Report?.B4.v).toBe(input.filters.from);
  expect(workbook.Sheets.Summary?.B2.v).toBe(report.summary[0]?.value);
  expect(workbook.Sheets["Source records"]?.A2.f).toBeUndefined();
  expect(workbook.Sheets["Source records"]?.A2.v).toBe("'=1+1");
  const pdf = await exportReport(report, "pdf");
  expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe(
    "%PDF-",
  );
}, 15000);
