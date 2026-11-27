"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  api,
  Empty,
  ErrorNotice,
  Field,
  inputClass,
  PageHeader,
  secondaryClass,
  Skeleton,
} from "@/features/identity/ui";
import { RecordsTable } from "@/features/procurement/records-table";
import type { Identity } from "@/types/identity";
import type { ApprovalSummary } from "@/types/approvals";
export function ApprovalInbox({
  identity,
  history = false,
}: {
  identity: Identity;
  history?: boolean;
}) {
  const router = useRouter(),
    cache = useQueryClient();
  const [page, setPage] = useState(1),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [scope, setScope] = useState(
      history
        ? "history"
        : identity.permissions.includes("approvals.manage")
          ? "all"
          : "assigned",
    ),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [sweeping, setSweeping] = useState(false);
  const params = new URLSearchParams({
    page: String(page),
    pageSize: "25",
    search,
    scope,
    ...(status ? { status } : {}),
  });
  const query = useQuery({
    queryKey: ["approvals", params.toString()],
    queryFn: () => api<ApprovalSummary[]>(`approvals?${params}`),
  });
  const canManage = identity.permissions.includes("approvals.manage");
  const pages = Math.max(1, query.data?.meta?.totalPages ?? 1);
  return (
    <>
      <PageHeader
        title={history ? "Approval history" : "Approval inbox"}
        description="Review human-authored recommendations, assigned decisions and workflow progress."
        metadata={`${query.data?.meta?.totalRecords ?? 0} workflows`}
      >
        <div className="flex flex-wrap gap-4">
          <Link
            href={history ? "/approvals" : "/approvals/history"}
            className="underline"
          >
            {history ? "Open approval inbox" : "View completed history"}
          </Link>
          {canManage ? (
            <>
              <Link
                href="/approvals/new"
                className="rounded-lg bg-primary px-4 py-3 font-semibold"
              >
                Start approval workflow
              </Link>
              <Button
                type="button"
                className={secondaryClass}
                disabled={sweeping}
                onClick={async () => {
                  setSweeping(true);
                  setError("");
                  setNotice("");
                  try {
                    const result = await api<{ breached: number }>(
                      "approvals/sla/sweep",
                      {},
                    );
                    setNotice(
                      `SLA check completed. ${result.data.breached} newly overdue task${result.data.breached === 1 ? "" : "s"} recorded.`,
                    );
                    await cache.invalidateQueries({ queryKey: ["approvals"] });
                  } catch (e) {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Unable to run SLA check.",
                    );
                  } finally {
                    setSweeping(false);
                  }
                }}
              >
                {sweeping ? "Checking SLA…" : "Check overdue tasks"}
              </Button>
            </>
          ) : null}
        </div>
      </PageHeader>
      {error ? <ErrorNotice message={error} /> : null}
      {notice ? (
        <p role="status" className="mb-6 rounded-lg border bg-white p-4">
          {notice}
        </p>
      ) : null}
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <Field id="approval-search" label="Search approvals">
          <input
            id="approval-search"
            className={inputClass}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </Field>
        <Field id="approval-status" label="Workflow status">
          <select
            id="approval-status"
            className={inputClass}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {["IN_PROGRESS", "APPROVED", "REJECTED", "CANCELLED"].map((s) => (
              <option key={s} value={s}>
                {s.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </Field>
        <Field id="approval-scope" label="Show workflows">
          <select
            id="approval-scope"
            className={inputClass}
            value={scope}
            onChange={(e) => {
              setScope(e.target.value);
              setPage(1);
            }}
          >
            <option value="assigned">Assigned to me</option>
            <option value="history">Completed history</option>
            {canManage ? (
              <option value="all">All accessible workflows</option>
            ) : null}
          </select>
        </Field>
      </div>
      {query.isPending ? (
        <Skeleton />
      ) : query.isError ? (
        <ErrorNotice
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : query.data.data.length ? (
        <section className="rounded-xl border bg-white">
          <RecordsTable
            items={query.data.data}
            onSelect={(item) => router.push(`/approvals/${item.id}`)}
            columns={[
              {
                key: "workflow",
                title: "Workflow",
                render: (item) => (
                  <Link
                    className="font-medium underline"
                    href={`/approvals/${item.id}`}
                  >
                    {item.code} · {item.title}
                  </Link>
                ),
              },
              {
                key: "procurement",
                title: "Procurement",
                render: (item) => item.procurementCode,
              },
              {
                key: "priority",
                title: "Priority",
                render: (item) => item.priority,
              },
              {
                key: "recommended",
                title: "Recommended vendor",
                render: (item) => item.recommendedVendorName,
              },
              {
                key: "budget",
                title: "Budget",
                render: (item) => `${item.currencyCode} ${item.budgetAmount}`,
              },
              {
                key: "status",
                title: "Status",
                render: (item) => (
                  <span className="rounded-full bg-muted px-3 py-1 text-xs">
                    {item.status.replaceAll("_", " ")}
                  </span>
                ),
              },
              {
                key: "step",
                title: "Progress",
                render: (item) =>
                  `${item.status === "IN_PROGRESS" ? `Step ${item.currentStepNumber} · ` : ""}Attempt ${item.attemptNumber}`,
              },
              {
                key: "sla",
                title: "SLA",
                render: (item) =>
                  item.overdueCount ? (
                    <span className="font-medium text-destructive">
                      {item.overdueCount} overdue
                    </span>
                  ) : (
                    "On track"
                  ),
              },
              {
                key: "started",
                title: "Started",
                render: (item) => new Date(item.startedAt).toLocaleString(),
              },
            ]}
          />
        </section>
      ) : (
        <Empty
          title="No approval workflows found"
          description="Assigned decisions and recorded workflow attempts appear here."
        >
          {canManage ? (
            <Link href="/approvals/new" className="underline">
              Start approval workflow
            </Link>
          ) : (
            <Button
              type="button"
              className={secondaryClass}
              onClick={() => {
                setSearch("");
                setStatus("");
                setScope("assigned");
                setPage(1);
              }}
            >
              Reset inbox filters
            </Button>
          )}
        </Empty>
      )}
      <div className="mt-6 flex items-center gap-4">
        <Button
          type="button"
          className={secondaryClass}
          disabled={page <= 1 || query.isFetching}
          onClick={() => setPage(page - 1)}
        >
          Previous page
        </Button>
        <span>
          Page {page} of {pages}
        </span>
        <Button
          type="button"
          className={secondaryClass}
          disabled={page >= pages || query.isFetching}
          onClick={() => setPage(page + 1)}
        >
          Next page
        </Button>
      </div>
    </>
  );
}
