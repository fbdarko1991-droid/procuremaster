import { z } from "zod";

const id = z.uuid();
const isoDate = z.iso.date();
export const reportCodeSchema = z.enum([
  "procurement-cycle-time",
  "vendor-evaluations",
  "productivity",
  "compliance",
  "renewals",
  "spend",
  "vendor-performance",
  "approvals",
  "contracts",
]);
export const reportFiltersSchema = z
  .strictObject({
    from: isoDate.optional(),
    to: isoDate.optional(),
    departmentId: id.optional(),
    vendorId: id.optional(),
    managerId: id.optional(),
  })
  .refine(
    (value) => !value.from || !value.to || value.from <= value.to,
    "The start date must be before or equal to the end date.",
  );
const normalizedReportFiltersSchema = z.strictObject({
  from: isoDate,
  to: isoDate,
  departmentId: id.optional(),
  vendorId: id.optional(),
  managerId: id.optional(),
});
export const reportFormatSchema = z.enum(["pdf", "xlsx"]);
export const reportRunInputSchema = z.strictObject({
  code: reportCodeSchema,
  filters: reportFiltersSchema,
  format: reportFormatSchema.optional(),
  idempotencyKey: id,
});
const bucket = z.object({
  key: z.string(),
  label: z.string(),
  value: z.string().nullable(),
  currency: z.string().optional(),
});
export const reportMetricSchema = bucket.extend({
  unit: z.enum(["count", "days", "hours", "percent", "currency"]),
});
export const reportResultSchema = z.object({
  code: reportCodeSchema,
  title: z.string(),
  description: z.string(),
  filters: normalizedReportFiltersSchema,
  generatedAt: z.string(),
  summary: z.array(reportMetricSchema),
  columns: z.array(z.object({ key: z.string(), label: z.string() })),
  rows: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      href: z
        .string()
        .regex(/^\/(?!\/)/)
        .nullable(),
      values: z.record(z.string(), z.string().nullable()),
    }),
  ),
  trend: z.array(bucket.extend({ period: z.string() })),
  truncated: z.boolean(),
});
export const reportRunSchema = z.object({
  id,
  code: reportCodeSchema,
  status: z.enum(["QUEUED", "PROCESSING", "COMPLETED", "FAILED"]),
  format: reportFormatSchema.nullable(),
  filters: normalizedReportFiltersSchema,
  requestedAt: z.string(),
  completedAt: z.string().nullable(),
  hasFile: z.boolean(),
  report: reportResultSchema.nullable(),
  error: z.string().nullable(),
});
const option = z.object({ id, name: z.string() });
export const reportCatalogSchema = z.object({
  reports: z.array(
    z.object({
      code: reportCodeSchema,
      title: z.string(),
      description: z.string(),
    }),
  ),
  departments: z.array(option),
  vendors: z.array(option),
  managers: z.array(option),
});
export type Report = z.infer<typeof reportResultSchema>;
export type ReportCode = z.infer<typeof reportCodeSchema>;
export type ReportFilters = z.infer<typeof reportFiltersSchema>;
export type ReportRun = z.infer<typeof reportRunSchema>;
export type ReportCatalog = z.infer<typeof reportCatalogSchema>;
