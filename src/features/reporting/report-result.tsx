import Link from "next/link";
import type { Report, ReportCatalog, ReportFilters } from "./model";
import {
  formatReportPeriod,
  formatReportTimestamp,
  isInternalRecordHref,
  metricText,
} from "./model";

export function appliedFilters(filters: ReportFilters, catalog: ReportCatalog) {
  return [
    { label: "Date range", value: formatReportPeriod(filters) },
    {
      label: "Department",
      value: filters.departmentId
        ? (catalog.departments.find((item) => item.id === filters.departmentId)
            ?.name ?? "Selected department")
        : "All accessible departments",
    },
    {
      label: "Vendor",
      value: filters.vendorId
        ? (catalog.vendors.find((item) => item.id === filters.vendorId)?.name ??
          "Selected vendor")
        : "All accessible vendors",
    },
    {
      label: "Procurement manager",
      value: filters.managerId
        ? (catalog.managers.find((item) => item.id === filters.managerId)
            ?.name ?? "Selected manager")
        : "All accessible managers",
    },
  ];
}

const headCell = "whitespace-nowrap px-4 py-3 text-left font-medium";
const cell = "px-4 py-3 align-top";

export function ReportResult({
  report,
  catalog,
}: {
  report: Report;
  catalog: ReportCatalog;
}) {
  const filters = appliedFilters(report.filters, catalog);
  return (
    <section
      aria-labelledby="report-result"
      className="space-y-5 rounded-xl border bg-white p-5"
    >
      <div className="space-y-2">
        <h2 id="report-result" className="text-xl font-semibold">
          {report.title}
        </h2>
        <p className="text-sm text-muted-foreground">{report.description}</p>
        <p className="text-sm text-muted-foreground">
          Generated {formatReportTimestamp(report.generatedAt)}
        </p>
      </div>
      <dl className="grid gap-3 rounded-lg bg-muted/40 p-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
        {filters.map((filter) => (
          <div key={filter.label}>
            <dt className="font-medium">{filter.label}</dt>
            <dd className="text-muted-foreground">{filter.value}</dd>
          </div>
        ))}
      </dl>
      {report.summary.length ? (
        <dl
          aria-label="Report metrics"
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
        >
          {report.summary.map((metric) => (
            <div
              key={metric.key + ":" + (metric.currency ?? "")}
              className="rounded-lg border p-4"
            >
              <dt className="text-sm text-muted-foreground">{metric.label}</dt>
              <dd className="break-words text-xl font-semibold tabular-nums">
                {metricText(metric)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {report.trend.length ? (
        <section aria-labelledby="report-trend">
          <h3 id="report-trend" className="mb-2 font-semibold">
            Trend over time
          </h3>
          <div
            className="overflow-x-auto rounded-lg border"
            tabIndex={0}
            role="region"
            aria-label="Scrollable trend table"
          >
            <table className="w-full text-sm">
              <thead className="bg-muted/40">
                <tr>
                  <th scope="col" className={headCell}>
                    Period
                  </th>
                  <th scope="col" className={headCell}>
                    Metric
                  </th>
                  <th scope="col" className={headCell}>
                    Value
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.trend.map((point) => (
                  <tr
                    key={
                      point.period +
                      ":" +
                      point.key +
                      ":" +
                      (point.currency ?? "")
                    }
                  >
                    <td className={cell}>{point.period}</td>
                    <td className={cell}>{point.label}</td>
                    <td className={cell + " tabular-nums"}>
                      {point.value === null
                        ? "Unavailable"
                        : [point.currency, point.value]
                            .filter(Boolean)
                            .join(" ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
      <section aria-labelledby="source-records">
        <h3 id="source-records" className="mb-2 font-semibold">
          Source records
        </h3>
        {report.truncated ? (
          <p role="status" className="mb-3 text-sm text-muted-foreground">
            This report reached the source-record display limit. Narrow the
            filters to see more specific records.
          </p>
        ) : null}
        {report.rows.length ? (
          <div
            className="overflow-x-auto rounded-lg border"
            tabIndex={0}
            role="region"
            aria-label="Scrollable source records table"
          >
            <table className="w-full text-sm">
              <thead className="bg-muted/40">
                <tr>
                  <th scope="col" className={headCell}>
                    Record
                  </th>
                  {report.columns.map((column) => (
                    <th scope="col" key={column.key} className={headCell}>
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.rows.map((row, index) => (
                  <tr key={row.id + ":" + index}>
                    <th
                      scope="row"
                      className={cell + " min-w-40 text-left font-medium"}
                    >
                      {isInternalRecordHref(row.href) ? (
                        <Link href={row.href} className="underline">
                          {row.label}
                        </Link>
                      ) : (
                        row.label
                      )}
                    </th>
                    {report.columns.map((column) => (
                      <td className={cell + " tabular-nums"} key={column.key}>
                        {row.values[column.key] ?? "Unavailable"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No source records matched these filters.
          </p>
        )}
      </section>
    </section>
  );
}
