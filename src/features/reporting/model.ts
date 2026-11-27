import type { Report, ReportFilters, ReportRun } from "@/schemas/reporting";

export type {
  Report,
  ReportCatalog,
  ReportCode,
  ReportFilters,
  ReportRun,
} from "@/schemas/reporting";
export type ReportFormat = NonNullable<ReportRun["format"]>;
export type Metric = Report["summary"][number];

export interface ReportingDashboard {
  generatedAt: string | null;
  widgets: (Metric & { reportCode: Report["code"] })[];
  refreshAvailable: boolean;
}

export function defaultReportFilters() {
  const today = new Date();
  const start = new Date(today);
  start.setUTCDate(today.getUTCDate() - 89);
  return {
    from: start.toISOString().slice(0, 10),
    to: today.toISOString().slice(0, 10),
  };
}

export function metricText(metric: Metric) {
  if (metric.value === null) return "Unavailable";
  switch (metric.unit) {
    case "currency":
      return [metric.currency, metric.value].filter(Boolean).join(" ");
    case "days":
    case "hours":
      return metric.value + " " + metric.unit;
    case "percent":
      return metric.value + "%";
    default:
      return metric.value;
  }
}

export function formatReportPeriod({ from, to }: ReportFilters) {
  return from && to ? from + " to " + to : "Date range unavailable";
}

export function formatReportTimestamp(value: string) {
  return new Date(value).toLocaleString();
}

export function isInternalRecordHref(href: string | null): href is string {
  return Boolean(
    href &&
    /^\/(procurements|vendors|purchase-orders|invoices|contracts|approvals|evaluations|renewals|performance|proposals|rfps)\/[a-z\d/-]+$/i.test(
      href,
    ),
  );
}
