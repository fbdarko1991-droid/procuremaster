"use client";

import Link from "next/link";
import {
  api,
  Empty,
  ErrorNotice,
  PageHeader,
  Skeleton,
} from "@/features/identity/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReportCatalog } from "./model";

export function useReportCatalog(userId: string) {
  return useQuery({
    queryKey: ["reporting-catalog", userId],
    queryFn: () => api<ReportCatalog>("reporting"),
  });
}

export function ReportsHome({ userId }: { userId: string }) {
  const query = useReportCatalog(userId);

  return (
    <>
      <PageHeader
        title="Reports"
        description="View procurement metrics, examine source records, and export filtered results."
      />
      {query.isPending ? (
        <Skeleton />
      ) : query.isError ? (
        <ErrorNotice
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : query.data.data.reports.length ? (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {query.data.data.reports.map((report) => (
            <li key={report.code}>
              <Link
                href={"/reports/" + report.code}
                className="flex h-full flex-col gap-2 rounded-xl border bg-white p-5 hover:bg-muted/30 focus-visible:outline-2"
              >
                <h2 className="text-lg font-semibold underline">
                  {report.title}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {report.description}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          title="No reports available"
          description="Your current permissions do not grant access to any report."
        />
      )}
    </>
  );
}
