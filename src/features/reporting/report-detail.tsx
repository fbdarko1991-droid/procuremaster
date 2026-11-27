"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  api,
  ErrorNotice,
  PageHeader,
  Skeleton,
  secondaryClass,
} from "@/features/identity/ui";
import {
  formatReportPeriod,
  formatReportTimestamp,
  type ReportCode,
  type ReportFilters,
  type ReportFormat,
  type ReportRun,
} from "./model";
import { ReportFilterForm } from "./report-filter-form";
import { ReportComparison } from "./report-comparison";
import { ReportResult } from "./report-result";
import { useReportCatalog } from "./reports-home";

const runStatus = {
  QUEUED: "Queued",
  PROCESSING: "Processing",
  COMPLETED: "Completed",
  FAILED: "Failed",
} as const;

const formatName = { pdf: "PDF", xlsx: "Excel" } as const;

function inProgress(run: ReportRun | undefined) {
  return run?.status === "QUEUED" || run?.status === "PROCESSING";
}

export function ReportDetail({
  code,
  userId,
}: {
  code: ReportCode;
  userId: string;
}) {
  const catalog = useReportCatalog(userId);
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string>();
  const pendingRequest = useRef<{ key: string; idempotencyKey: string } | null>(
    null,
  );
  const historyKey = ["reporting-runs", userId, code];
  const runKey = (id?: string) => ["reporting-run", userId, id];

  const history = useQuery({
    queryKey: historyKey,
    enabled:
      catalog.data?.data.reports.some((report) => report.code === code) ??
      false,
    queryFn: () =>
      api<ReportRun[]>("reporting/runs?code=" + encodeURIComponent(code)),
  });
  const selected = useQuery({
    queryKey: runKey(selectedId),
    enabled: Boolean(selectedId),
    queryFn: () => api<ReportRun>("reporting/runs/" + selectedId),
    refetchInterval: (query) =>
      inProgress(query.state.data?.data) ? 2_000 : false,
  });
  const process = useMutation({
    mutationFn: (id: string) =>
      api<ReportRun>("reporting/runs/" + id + "/process", {}),
    onSuccess: (result) => {
      queryClient.setQueryData(runKey(result.data.id), result);
    },
    onSettled: (_, __, id) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: historyKey }),
        queryClient.invalidateQueries({ queryKey: runKey(id) }),
      ]),
  });
  const generate = useMutation({
    mutationFn: ({
      filters,
      format,
    }: {
      filters: ReportFilters;
      format?: ReportFormat;
    }) => {
      const key = JSON.stringify({ filters, format });
      if (pendingRequest.current?.key !== key) {
        pendingRequest.current = { key, idempotencyKey: crypto.randomUUID() };
      }
      return api<ReportRun>("reporting/runs", {
        code,
        filters,
        format,
        idempotencyKey: pendingRequest.current.idempotencyKey,
      });
    },
    onSuccess: (result) => {
      pendingRequest.current = null;
      queryClient.setQueryData(runKey(result.data.id), result);
      setSelectedId(result.data.id);
      void queryClient.invalidateQueries({ queryKey: historyKey });
      if (result.data.status === "QUEUED") process.mutate(result.data.id);
    },
  });
  const catalogData = catalog.data?.data;
  const definition = catalogData?.reports.find(
    (report) => report.code === code,
  );

  if (catalog.isPending) return <Skeleton />;
  if (catalog.isError)
    return (
      <ErrorNotice
        message={catalog.error.message}
        retry={() => void catalog.refetch()}
      />
    );
  if (!catalogData || !definition) {
    return (
      <>
        <PageHeader
          title="Report unavailable"
          description="This report is unavailable under your current access."
        />
        <Link href="/reports" className="underline">
          Back to reports
        </Link>
      </>
    );
  }

  const active = selected.data?.data;
  const isBusy = generate.isPending || process.isPending || inProgress(active);
  return (
    <div className="space-y-6">
      <PageHeader title={definition.title} description={definition.description}>
        <Link href="/reports" className="text-sm font-medium underline">
          All reports
        </Link>
      </PageHeader>
      <ReportFilterForm
        catalog={catalogData}
        busy={isBusy}
        onGenerate={(filters, format) => {
          process.reset();
          generate.mutate({ filters, format });
        }}
      />
      {generate.isError ? (
        <ErrorNotice message={generate.error.message} />
      ) : null}
      {selectedId ? (
        selected.isError ? (
          <ErrorNotice
            message={selected.error.message}
            retry={() => void selected.refetch()}
          />
        ) : selected.isPending || !active ? (
          <Skeleton />
        ) : (
          <>
            {inProgress(active) ? (
              <div className="flex flex-wrap items-center gap-4 rounded-xl border bg-white p-4">
                <p role="status">
                  {active.status === "QUEUED"
                    ? "Report queued."
                    : "Report generation in progress."}
                </p>
                {active.status === "QUEUED" ? (
                  <Button
                    className={secondaryClass}
                    disabled={process.isPending}
                    onClick={() => process.mutate(active.id)}
                  >
                    {process.isPending ? "Starting…" : "Process queued report"}
                  </Button>
                ) : null}
              </div>
            ) : null}
            {process.isError && inProgress(active) ? (
              <ErrorNotice message={process.error.message} />
            ) : null}
            {active.status === "FAILED" ? (
              <ErrorNotice
                message={
                  active.error ??
                  "Report generation failed. Generate a new run to try again."
                }
              />
            ) : null}
            {active.status === "COMPLETED" &&
            active.format &&
            active.hasFile ? (
              <a
                href={"/api/v1/reporting/runs/" + active.id + "/download"}
                className="inline-flex rounded-lg border bg-white px-4 py-3 text-sm font-medium underline"
              >
                Download {formatName[active.format]} export
              </a>
            ) : null}
            {active.status === "COMPLETED" && active.report ? (
              <ReportResult report={active.report} catalog={catalogData} />
            ) : null}
          </>
        )
      ) : null}
      {active?.status === "COMPLETED" &&
      active.report &&
      !selected.isError &&
      !history.isError &&
      history.data ? (
        <ReportComparison
          key={active.id}
          selected={active}
          runs={history.data.data}
          userId={userId}
        />
      ) : null}
      <section
        aria-labelledby="report-history"
        className="space-y-4 rounded-xl border bg-white p-5"
      >
        <h2 id="report-history" className="text-lg font-semibold">
          Your report history
        </h2>
        {history.isPending ? (
          <Skeleton />
        ) : history.isError ? (
          <ErrorNotice
            message={history.error.message}
            retry={() => void history.refetch()}
          />
        ) : history.data.data.length ? (
          <ul className="divide-y">
            {history.data.data.map((run) => (
              <li
                key={run.id}
                className="flex flex-wrap items-center justify-between gap-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium">
                    {formatReportTimestamp(run.requestedAt)} ·{" "}
                    {run.format ? formatName[run.format] : "Report"} ·{" "}
                    {runStatus[run.status]}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {formatReportPeriod(run.filters)}
                  </p>
                </div>
                <Button
                  className={secondaryClass}
                  aria-pressed={selectedId === run.id}
                  onClick={() => {
                    process.reset();
                    setSelectedId(run.id);
                  }}
                >
                  View run
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            Reports you generate will appear here.
          </p>
        )}
      </section>
    </div>
  );
}
