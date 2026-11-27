import { expect, test } from "vitest";
import { performanceOperations } from "@/services/performance-operations";

test("client payloads cannot supply actor or route IDs", () => {
  const input = { expectedRevision: 1, summary: "Reviewed" };
  expect(performanceOperations["reviews.save"].input.parse(input)).toEqual(
    input,
  );
  expect(
    performanceOperations["reviews.save"].input.safeParse({
      ...input,
      id: crypto.randomUUID(),
    }).success,
  ).toBe(false);
  expect(
    performanceOperations["reviews.save"].input.safeParse({
      ...input,
      actorId: crypto.randomUUID(),
    }).success,
  ).toBe(false);
});

test("renewal actions use their own permissions", () => {
  expect(performanceOperations["renewals.contribute"].permission).toBe(
    "renewals.contribute",
  );
  expect(performanceOperations["renewals.decide"].permission).toBe(
    "renewals.manage",
  );
});

test("exports preserve long text and write formula-like values as text", async () => {
  const { exportPerformance } = await import("@/lib/performance-export");
  const xlsx = await import("xlsx");
  const text = "a".repeat(32000) + "retained tail";
  const tables = [{ title: "Renewals", rows: [["=1+1", text]] }];
  const response = await exportPerformance(tables, "renewals", "xlsx");
  const workbook = xlsx.read(await response.arrayBuffer(), { type: "array" });
  const sheet = workbook.Sheets.Renewals;
  expect(sheet).toBeDefined();
  expect(sheet?.A1.f).toBeUndefined();
  expect(sheet?.A1.v).toBe("'=1+1");
  expect(String(sheet?.B1.v) + String(sheet?.B2.v)).toBe(text);

  const pdf = await exportPerformance(
    [{ title: "Renewals", rows: [["Contract report"]] }],
    "renewals",
    "pdf",
  );
  expect(pdf.headers.get("content-type")).toBe("application/pdf");
  expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe(
    "%PDF-",
  );
});
