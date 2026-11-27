"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  api,
  Empty,
  ErrorNotice,
  Field,
  inputClass,
  PageHeader,
  Skeleton,
} from "@/features/identity/ui";
import { RecordsTable } from "@/features/procurement/records-table";
import { Pagination, Status, label, surface } from "@/features/operations/ui";
import type { Identity } from "@/types/identity";
import type { AiJob } from "@/types/intelligence";
export function AiQueue({ identity }: { identity: Identity }) {
  const router = useRouter(),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [jobType, setType] = useState(""),
    [page, setPage] = useState(1);
  const params = new URLSearchParams({
    page: String(page),
    pageSize: "25",
    search,
    ...(status ? { status } : {}),
    ...(jobType ? { jobType } : {}),
  });
  const query = useQuery({
    queryKey: ["ai", "jobs", params.toString()],
    queryFn: () => api<AiJob[]>(`ai/jobs?${params}`),
    enabled: identity.permissions.includes("ai.read"),
    refetchInterval: 15000,
  });
  if (!identity.permissions.includes("ai.read"))
    return (
      <ErrorNotice message="You do not have permission to read AI jobs." />
    );
  return (
    <>
      <PageHeader
        title="AI processing queue"
        description="Review extraction, compliance and evaluation work with retained attempts and human control."
        metadata={`${query.data?.meta?.totalRecords ?? 0} jobs · Actual processing states`}
      >
        <Link className="underline" href="/evaluations">
          View evaluations
        </Link>
      </PageHeader>
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <Field id="ai-search" label="Search jobs">
          <input
            id="ai-search"
            className={inputClass}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </Field>
        <Field id="ai-status" label="Processing status">
          <select
            id="ai-status"
            className={inputClass}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {["QUEUED", "PROCESSING", "COMPLETED", "FAILED", "CANCELLED"].map(
              (s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ),
            )}
          </select>
        </Field>
        <Field id="ai-type" label="Job type">
          <select
            id="ai-type"
            className={inputClass}
            value={jobType}
            onChange={(e) => {
              setType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All job types</option>
            {[
              "DOCUMENT_EXTRACTION",
              "COMPLIANCE_REVIEW",
              "VENDOR_SCORING",
              "VENDOR_RECOMMENDATION",
              "COMPARISON_REPORT",
              "RFP_GENERATION",
              "CONTRACT_EXTRACTION",
            ].map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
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
            onSelect={(j) => router.push(`/ai/jobs/${j.id}`)}
            columns={[
              {
                key: "job",
                title: "Job",
                render: (j) => (
                  <Link
                    className="font-medium underline"
                    href={`/ai/jobs/${j.id}`}
                  >
                    {j.code}
                  </Link>
                ),
              },
              {
                key: "entity",
                title: "Evidence",
                render: (j) => (
                  <>
                    <p>{j.entityLabel}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {label(j.jobType)}
                    </p>
                  </>
                ),
              },
              {
                key: "status",
                title: "Status",
                render: (j) => <Status value={j.status} />,
              },
              {
                key: "attempts",
                title: "Attempts",
                render: (j) => j.attemptCount,
              },
              {
                key: "created",
                title: "Created",
                render: (j) => new Date(j.createdAt).toLocaleString(),
              },
            ]}
          />
        </section>
      ) : (
        <Empty
          title="No matching AI jobs"
          description="Submitted proposals queue extraction. Change your filters or review a submitted proposal."
        >
          <Link href="/proposals" className="underline">
            View proposals
          </Link>
        </Empty>
      )}
      <Pagination
        page={page}
        pages={Math.max(1, query.data?.meta?.totalPages ?? 1)}
        onChange={setPage}
      />
      <section className={`${surface} mt-6`}>
        <h2 className="text-lg font-semibold">
          Human decisions remain in control
        </h2>
        <p>
          Review pinned source evidence before accepting results. Failures
          remain visible and can be retried; existing manual approvals remain
          available.
        </p>
        <Link className="underline" href="/approvals">
          Open approval inbox
        </Link>
      </section>
    </>
  );
}
