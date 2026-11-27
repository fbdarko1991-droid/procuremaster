"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, ErrorNotice, Skeleton } from "@/features/identity/ui";
import type { ApprovalSummary } from "@/types/approvals";
export function ApprovalDashboard() {
  const query = useQuery({
    queryKey: ["approvals", "dashboard"],
    queryFn: () =>
      api<ApprovalSummary[]>(
        "approvals?scope=assigned&status=IN_PROGRESS&pageSize=5",
      ),
  });
  return (
    <section
      className="mb-8 rounded-xl border bg-white p-6"
      aria-label="Your pending approvals"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-semibold">Your pending approvals</h2>
        <Link href="/approvals" className="underline">
          Open approval inbox
        </Link>
      </div>
      {query.isPending ? (
        <Skeleton />
      ) : query.isError ? (
        <ErrorNotice
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : (
        <>
          <p className="mb-4 text-sm text-muted-foreground">
            {query.data.meta?.totalRecords ?? 0} assigned approval
            {query.data.meta?.totalRecords === 1 ? "" : "s"} awaiting your
            decision.
          </p>
          <ul className="divide-y">
            {query.data.data.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-4 py-4"
              >
                <Link
                  href={`/approvals/${item.id}`}
                  className="font-medium underline"
                >
                  {item.code} · {item.title}
                </Link>
                <span className="text-sm">
                  {item.priority} · {item.currencyCode} {item.budgetAmount}
                  {item.overdueCount ? " · Overdue" : ""}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
