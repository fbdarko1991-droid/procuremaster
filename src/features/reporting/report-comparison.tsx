"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  api,
  ErrorNotice,
  Field,
  inputClass,
  Skeleton,
} from "@/features/identity/ui";
import {
  formatReportPeriod,
  formatReportTimestamp,
  metricText,
  type Metric,
  type ReportRun,
} from "./model";

export function ReportComparison({
  selected,
  runs,
  userId,
}: {
  selected: ReportRun;
  runs: ReportRun[];
  userId: string;
}) {
  const [comparisonId, setComparisonId] = useState("");
  const candidates = runs.filter(
    (run) => run.id !== selected.id && run.status === "COMPLETED",
  );
  const id = candidates.some((run) => run.id === comparisonId)
    ? comparisonId
    : "";
  const comparison = useQuery({
    queryKey: ["reporting-run", userId, id],
    enabled: Boolean(id),
    queryFn: () => api<ReportRun>("reporting/runs/" + id),
  });

  if (!candidates.length) return null;

  const metrics = new Map<string, [Metric | undefined, Metric | undefined]>();
  const addMetrics = (run: ReportRun | undefined, index: 0 | 1) => {
    for (const metric of run?.report?.summary ?? []) {
      const key = metric.key + ":" + (metric.currency ?? "");
      const entry = metrics.get(key) ?? [undefined, undefined];
      entry[index] = metric;
      metrics.set(key, entry);
    }
  };
  addMetrics(selected, 0);
  addMetrics(comparison.data?.data, 1);

  return (
    <section
      aria-labelledby="report-comparison"
      className="space-y-4 rounded-xl border bg-white p-5"
    >
      <h2 className="text-lg font-semibold" id="report-comparison">
        Compare reporting periods
      </h2>
      <Field id="compare-run" label="Compare with a completed run">
        <select
          id="compare-run"
          className={inputClass}
          value={id}
          onChange={(event) => setComparisonId(event.target.value)}
        >
          <option value="">Choose a report run</option>
          {candidates.map((run) => (
            <option key={run.id} value={run.id}>
              {formatReportPeriod(run.filters)} · Generated{" "}
              {formatReportTimestamp(run.requestedAt)}
            </option>
          ))}
        </select>
      </Field>
      {id ? (
        comparison.isError ? (
          <ErrorNotice
            message={comparison.error.message}
            retry={() => void comparison.refetch()}
          />
        ) : comparison.isPending ? (
          <Skeleton />
        ) : !comparison.data?.data.report ? (
          <p className="text-sm text-muted-foreground">
            The comparison report is unavailable.
          </p>
        ) : metrics.size === 0 ? (
          <p className="text-sm text-muted-foreground">
            These reports have no comparable metrics.
          </p>
        ) : (
          <div
            className="overflow-x-auto rounded-lg border"
            tabIndex={0}
            role="region"
            aria-label="Scrollable reporting period comparison"
          >
            <table className="w-full text-sm">
              <thead className="bg-muted/40">
                <tr>
                  <th scope="col" className="p-3 text-left">
                    Metric
                  </th>
                  <th scope="col" className="p-3 text-left">
                    {formatReportPeriod(selected.filters)}
                  </th>
                  <th scope="col" className="p-3 text-left">
                    {formatReportPeriod(comparison.data.data.filters)}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {[...metrics].map(([key, [current, historical]]) => (
                  <tr key={key}>
                    <th scope="row" className="p-3 text-left font-medium">
                      {(current ?? historical)?.label}
                    </th>
                    <td className="p-3 tabular-nums">
                      {current ? metricText(current) : "Unavailable"}
                    </td>
                    <td className="p-3 tabular-nums">
                      {historical ? metricText(historical) : "Unavailable"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}
    </section>
  );
}
