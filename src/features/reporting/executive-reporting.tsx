"use client";

import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  api,
  ErrorNotice,
  secondaryClass,
  Skeleton,
} from "@/features/identity/ui";
import {
  formatReportTimestamp,
  metricText,
  type ReportingDashboard,
} from "./model";

export function ExecutiveReporting({ userId }: { userId: string }) {
  const query = useQuery({
    queryKey: ["reporting-dashboard", userId],
    queryFn: () => api<ReportingDashboard>("reporting/dashboard"),
    refetchInterval: 60_000,
  });
  const refresh = useMutation({
    mutationFn: () => api("reporting/dashboard/refresh", {}),
    onSuccess: () => query.refetch(),
  });
  const dashboard = query.isError ? undefined : query.data?.data;

  return (
    <section
      aria-labelledby="executive-reporting-title"
      className="mb-8 space-y-5 rounded-xl border bg-white p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 id="executive-reporting-title" className="text-2xl font-semibold">
            Executive reporting
          </h2>
          {dashboard?.generatedAt ? (
            <p className="text-sm text-muted-foreground">
              Updated {formatReportTimestamp(dashboard.generatedAt)}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link className="text-sm font-medium underline" href="/reports">
            Open reports
          </Link>
          {dashboard?.refreshAvailable ? (
            <Button
              className={secondaryClass}
              onClick={() => refresh.mutate()}
              disabled={refresh.isPending || query.isFetching}
            >
              {refresh.isPending ? "Refreshing…" : "Refresh KPIs"}
            </Button>
          ) : null}
        </div>
      </div>
      {refresh.isError ? <ErrorNotice message={refresh.error.message} /> : null}
      {query.isPending ? (
        <Skeleton />
      ) : query.isError ? (
        <ErrorNotice
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : dashboard?.widgets.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {dashboard.widgets.map((widget) => (
            <Link
              key={widget.key + ":" + (widget.currency ?? "")}
              href={"/reports/" + widget.reportCode}
              className="flex flex-col gap-2 rounded-lg border bg-muted/20 p-4 hover:bg-muted/50 focus-visible:outline-2"
            >
              <h3 className="text-sm font-medium">{widget.label}</h3>
              <p className="break-words text-2xl font-semibold tabular-nums">
                {metricText(widget)}
              </p>
              <span className="text-sm underline">View report</span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          KPI totals will appear after the first reporting refresh. You can
          generate individual reports now.
        </p>
      )}
    </section>
  );
}
