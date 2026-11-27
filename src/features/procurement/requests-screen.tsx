"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Identity } from "@/types/identity";
import type { Procurement } from "@/types/procurement";
import { Button } from "@/components/ui/button";
import {
  api,
  PageHeader,
  ErrorNotice,
  Empty,
  Skeleton,
  inputClass,
  secondaryClass,
  Panel,
} from "@/features/identity/ui";
import { RecordsTable } from "./records-table";
import { RequestDetail } from "./request-detail";
export const reviewStatuses = [
  "DRAFT",
  "SUBMITTED",
  "UNDER_REVIEW",
  "CLARIFICATION_REQUIRED",
  "APPROVED",
  "REJECTED",
  "ARCHIVED",
];
export const label = (s: string) => s.toLowerCase().replaceAll("_", " ");
export function RequestsScreen({
  identity,
  initialStatus = "",
}: {
  identity: Identity;
  initialStatus?: string;
}) {
  const [search, setSearch] = useState(""),
    [status, setStatus] = useState(
      reviewStatuses.includes(initialStatus) ? initialStatus : "",
    ),
    [sort, setSort] = useState("updated"),
    [direction, setDirection] = useState("desc"),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState<string | null>(null),
    [showBudget, setShowBudget] = useState(true);
  const q = useQuery({
    queryKey: ["procurements", page, search, status, sort, direction],
    queryFn: () =>
      api<Procurement[]>(
        `procurements?${new URLSearchParams({ page: String(page), pageSize: "25", search, ...(status ? { status } : {}), sort, direction })}`,
      ),
  });
  const columns = [
    {
      key: "request",
      title: "Request",
      render: (r: Procurement) => (
        <button
          className="text-left font-medium underline"
          onClick={() => setSelected(r.id)}
        >
          {r.code}
          <span className="block font-normal">
            {r.title || "Untitled draft"}
          </span>
        </button>
      ),
    },
    {
      key: "department",
      title: "Department",
      render: (r: Procurement) => r.departmentName ?? "Unassigned",
    },
    {
      key: "status",
      title: "Review status",
      render: (r: Procurement) => (
        <span className="rounded-full bg-muted px-3 py-1 capitalize">
          {label(r.reviewStatus)}
        </span>
      ),
    },
    ...(showBudget
      ? [
          {
            key: "budget",
            title: "Estimated budget",
            render: (r: Procurement) => r.estimatedBudget ?? "—",
          },
        ]
      : []),
    {
      key: "updated",
      title: "Updated",
      render: (r: Procurement) => new Date(r.updatedAt).toLocaleDateString(),
    },
  ];
  return (
    <>
      <PageHeader
        title="Procurement requests"
        description="Track requirements, review decisions and sourcing readiness."
        metadata={
          q.data
            ? `${q.data.meta?.totalRecords ?? 0} requests`
            : "Your authorized requests"
        }
      >
        {identity.permissions.includes("procurements.create") ? (
          <Link href="/procurements/new">
            <Button>Create procurement request</Button>
          </Link>
        ) : null}
      </PageHeader>
      <div className="rounded-xl border bg-white shadow-sm">
        <div className="flex flex-wrap gap-4 border-b p-6">
          <input
            aria-label="Search requests"
            placeholder="Search request ID, title or department"
            className={`${inputClass} max-w-md`}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <select
            aria-label="Review status"
            className={`${inputClass} w-auto`}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All review statuses</option>
            {reviewStatuses.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort requests"
            className={`${inputClass} w-auto`}
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
          >
            <option value="updated">Last updated</option>
            <option value="created">Creation date</option>
            <option value="budget">Budget</option>
          </select>
          <select
            aria-label="Sort direction"
            className={`${inputClass} w-auto`}
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
          >
            <option value="desc">Descending</option>
            <option value="asc">Ascending</option>
          </select>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={showBudget}
              onChange={(e) => setShowBudget(e.target.checked)}
            />
            Show budget
          </label>
        </div>
        {q.isPending ? (
          <Skeleton />
        ) : q.isError ? (
          <ErrorNotice
            message={q.error.message}
            retry={() => void q.refetch()}
          />
        ) : q.data.data.length ? (
          <RecordsTable
            items={q.data.data}
            columns={columns}
            onSelect={(r) => setSelected(r.id)}
          />
        ) : (
          <Empty
            title="No procurement requests"
            description="Requests matching your access and filters will appear here."
          />
        )}
        <div className="flex items-center justify-between border-t p-6">
          <span className="text-xs">
            Page {page} of {q.data?.meta?.totalPages || 1}
          </span>
          <div className="flex gap-2">
            <Button
              className={secondaryClass}
              disabled={page === 1 || q.isFetching}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <Button
              className={secondaryClass}
              disabled={page >= (q.data?.meta?.totalPages || 1) || q.isFetching}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </div>
      {selected ? (
        <Panel title="Procurement request" onClose={() => setSelected(null)}>
          <RequestDetail identity={identity} id={selected} />
        </Panel>
      ) : null}
    </>
  );
}
