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
import {
  ActionForm,
  Pagination,
  Status,
  surface,
  Tabs,
  Timeline,
} from "@/features/operations/ui";
import { createdId } from "@/features/operations/operation-create";
import {
  comparisonDataSchema,
  recommendationDataSchema,
} from "@/schemas/intelligence";
import { Items } from "./ai-result";
import type { Identity } from "@/types/identity";
import type { Procurement } from "@/types/procurement";
import type { EvaluationSummary, EvaluationDetail } from "@/types/intelligence";
export function EvaluationList({ identity }: { identity: Identity }) {
  const router = useRouter(),
    [page, setPage] = useState(1),
    [search, setSearch] = useState("");
  const params = new URLSearchParams({
    page: String(page),
    pageSize: "25",
    search,
  });
  const query = useQuery({
    queryKey: ["evaluations", params.toString()],
    queryFn: () => api<EvaluationSummary[]>(`evaluations?${params}`),
  });
  return (
    <>
      <PageHeader
        title="Vendor evaluations"
        description="Compare criteria-based scores and advisory recommendations against pinned proposal versions."
        metadata={`${query.data?.meta?.totalRecords ?? 0} evaluations`}
      >
        {identity.permissions.includes("evaluations.manage") ? (
          <Link
            className="rounded-lg bg-primary px-4 py-3 font-semibold"
            href="/evaluations/new"
          >
            Start evaluation
          </Link>
        ) : null}
      </PageHeader>
      <div className="mb-6 max-w-md">
        <Field id="evaluation-search" label="Search evaluations">
          <input
            id="evaluation-search"
            className={inputClass}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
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
            onSelect={(e) => router.push(`/evaluations/${e.id}`)}
            columns={[
              {
                key: "title",
                title: "Evaluation",
                render: (e) => (
                  <Link
                    className="font-medium underline"
                    href={`/evaluations/${e.id}`}
                  >
                    {e.title}
                  </Link>
                ),
              },
              {
                key: "procurement",
                title: "Procurement",
                render: (e) => e.procurementCode,
              },
              {
                key: "state",
                title: "Status",
                render: (e) => <Status value={e.status} />,
              },
              {
                key: "version",
                title: "Version",
                render: (e) => `v${e.version}${e.stale ? " · Stale" : ""}`,
              },
              {
                key: "created",
                title: "Created",
                render: (e) => new Date(e.createdAt).toLocaleString(),
              },
            ]}
          />
        </section>
      ) : (
        <Empty
          title="No evaluations yet"
          description="Close the response window, review extraction and complete compliance before starting evaluation."
        >
          <Link className="underline" href="/ai">
            Review AI jobs
          </Link>
        </Empty>
      )}
      <Pagination
        page={page}
        pages={Math.max(1, query.data?.meta?.totalPages ?? 1)}
        onChange={setPage}
      />
    </>
  );
}
export function EvaluationStart({
  procurementId,
  identity,
}: {
  procurementId?: string;
  identity: Identity;
}) {
  const router = useRouter(),
    [search, setSearch] = useState("");
  const query = useQuery({
    queryKey: ["evaluation-procurements", search],
    queryFn: () =>
      api<Procurement[]>(
        `procurements?${new URLSearchParams({ pageSize: "100", search, status: "APPROVED" })}`,
      ),
    enabled: !procurementId,
  });
  if (!identity.permissions.includes("evaluations.manage"))
    return (
      <ErrorNotice message="You do not have permission to start evaluations." />
    );
  return (
    <>
      <PageHeader
        title="Start vendor evaluation"
        description="Pin current submitted evidence and criteria for auditable scoring."
        metadata="The response window must be closed. Participating proposals need accepted extraction and completed compliance."
      />
      {procurementId ? (
        <section className={surface}>
          <ActionForm
            title="Start vendor evaluation"
            path="evaluations"
            base={{ procurementId }}
            idempotent
            onSuccess={(d) => {
              const id = createdId(d);
              if (id) router.push(`/evaluations/${id}`);
            }}
          >
            <p>
              Start scoring the eligible current submitted proposals for this
              procurement. Criteria weights must total 100. Eligibility is
              verified before work is queued.
            </p>
            <Link className="underline" href={`/procurements/${procurementId}`}>
              Review procurement
            </Link>
          </ActionForm>
        </section>
      ) : (
        <>
          <Field id="start-evaluation-search" label="Search procurement">
            <input
              id="start-evaluation-search"
              className={`${inputClass} mb-6 max-w-md`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </Field>
          {query.isPending ? (
            <Skeleton />
          ) : query.isError ? (
            <ErrorNotice message={query.error.message} />
          ) : query.data.data.length ? (
            <section className={surface}>
              <ul className="space-y-6">
                {query.data.data.map((p) => (
                  <li key={p.id}>
                    <Link
                      className="font-medium underline"
                      href={`/evaluations/new?procurementId=${p.id}`}
                    >
                      {p.code} · {p.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <Empty
              title="No matching procurements"
              description="An approved procurement with eligible submitted proposals is required."
            >
              <Link className="underline" href="/procurements">
                View procurements
              </Link>
            </Empty>
          )}
        </>
      )}
    </>
  );
}
export function EvaluationScreen({
  id,
  identity,
}: {
  id: string;
  identity: Identity;
}) {
  const query = useQuery({
    queryKey: ["evaluation", id],
    queryFn: () => api<EvaluationDetail>(`evaluations/${id}`),
    refetchInterval: (q) =>
      q.state.data?.data.status === "IN_PROGRESS" ? 5000 : false,
  });
  const [tab, setTab] = useState("Comparison"),
    [correction, setCorrection] = useState<{
      proposalId: string;
      criterionId: string;
      score: number;
    } | null>(null);
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  const e = query.data.data,
    manage = identity.permissions.includes("evaluations.manage"),
    recommendation = e.recommendation
      ? recommendationDataSchema.safeParse(e.recommendation.data)
      : null,
    report = e.report ? comparisonDataSchema.safeParse(e.report.data) : null,
    exportable =
      e.status === "COMPLETED" &&
      !e.stale &&
      !!e.report &&
      !e.report.stale &&
      e.report.reviewStatus !== "PENDING";
  return (
    <>
      <PageHeader
        title={e.title}
        description={`${e.procurementCode} · Version ${e.version}`}
        metadata="Scores and rankings are calculated from the pinned criteria and reviewed evidence."
      >
        <Status value={e.status} />
      </PageHeader>
      <Link className="mb-6 inline-block underline" href="/evaluations">
        Back to evaluations
      </Link>
      {e.stale ? (
        <p role="alert" className="mb-6 rounded-lg border border-warning p-4">
          This evaluation is stale because its effective evidence changed. Its
          report cannot be used as a current accepted comparison.
        </p>
      ) : null}
      <Tabs
        tabs={["Comparison", "Recommendation & report", "Timeline"]}
        active={tab}
        onChange={setTab}
      />
      {tab === "Comparison" ? (
        <>
          <section className={surface}>
            <h2 className="text-xl font-semibold">Side-by-side scorecards</h2>
            <p>
              Prices remain in each vendor&apos;s quoted currency. Ranking is
              based on validated weighted scores; no currency conversion is
              implied.
            </p>
            {e.vendors.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 h-12 bg-muted">
                    <tr>
                      <th className="px-4">Criterion</th>
                      {e.vendors.map((v) => (
                        <th key={v.proposalId} className="min-w-64 px-4 py-4">
                          <Link
                            href={`/proposals/${v.proposalId}`}
                            className="underline"
                          >
                            {v.vendorName}
                          </Link>
                          <p className="mt-2 font-normal">
                            Rank {v.ranking} · {v.overallScore}/100
                          </p>
                          <p className="mt-2 font-normal">
                            {v.confidence}% confidence
                          </p>
                          <p className="mt-2 font-normal">
                            {v.currencyCode} {v.proposedValue}
                          </p>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {e.criteria.map((c) => (
                      <tr key={c.id} className="border-b">
                        <th className="px-4 py-4 align-top font-medium">
                          {c.name}
                          <p className="mt-2 text-xs">Weight {c.weight}%</p>
                        </th>
                        {e.vendors.map((v) => {
                          const component = v.components.find(
                            (x) => x.criterionId === c.id,
                          );
                          return (
                            <td
                              key={v.proposalId}
                              className="space-y-2 px-4 py-4 align-top"
                            >
                              {component ? (
                                <>
                                  <p className="font-semibold">
                                    {component.score}/100 · weighted{" "}
                                    {component.weightedScore}
                                  </p>
                                  <p className="whitespace-pre-wrap">
                                    {component.explanation}
                                  </p>
                                  {manage &&
                                  e.status === "COMPLETED" &&
                                  !e.stale ? (
                                    <button
                                      type="button"
                                      className="underline"
                                      onClick={() =>
                                        setCorrection({
                                          proposalId: v.proposalId,
                                          criterionId: c.id,
                                          score: component.score,
                                        })
                                      }
                                    >
                                      Record human score correction
                                    </button>
                                  ) : null}
                                </>
                              ) : (
                                "Not yet scored"
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>
                No completed vendor scores are available yet. Review the
                processing queue for actual progress.
              </p>
            )}
            <Link className="inline-block underline" href="/ai">
              View AI processing
            </Link>
          </section>
          {correction ? (
            <section
              key={`${e.revision}:${correction.proposalId}:${correction.criterionId}`}
              className={`${surface} mt-6`}
            >
              <h2 className="text-xl font-semibold">
                Reasoned score correction
              </h2>
              <p>
                {
                  e.vendors.find((v) => v.proposalId === correction.proposalId)
                    ?.vendorName
                }{" "}
                ·{" "}
                {e.criteria.find((c) => c.id === correction.criterionId)?.name}
              </p>
              <ActionForm
                title="Record human score correction"
                path={`evaluations/${id}/override`}
                base={{
                  expectedRevision: e.revision,
                  proposalId: correction.proposalId,
                  criterionId: correction.criterionId,
                }}
                fields={[
                  {
                    name: "score",
                    label: "Criterion score (0–100)",
                    type: "number",
                    required: true,
                    min: "0",
                    max: "100",
                    value: String(correction.score),
                  },
                  {
                    name: "reason",
                    label: "Correction reason and comments",
                    type: "textarea",
                    required: true,
                  },
                ]}
                onSuccess={() => setCorrection(null)}
              >
                <p>
                  The database recalculates totals and rankings using the
                  original weights. Recommendation and comparison reports are
                  invalidated and refreshed.
                </p>
              </ActionForm>
            </section>
          ) : null}
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            {e.vendors.map((v) => (
              <section key={v.proposalId} className={surface}>
                <h2 className="text-lg font-semibold">{v.vendorName}</h2>
                <Items title="Strengths" values={v.strengths} />
                <Items title="Weaknesses" values={v.weaknesses} />
              </section>
            ))}
          </div>
        </>
      ) : null}
      {tab === "Recommendation & report" ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <section className={surface}>
            <h2 className="text-xl font-semibold">Comparison report</h2>
            {report?.success ? (
              <>
                <p className="whitespace-pre-wrap">
                  {report.data.executiveSummary}
                </p>
                <p className="whitespace-pre-wrap">{report.data.narrative}</p>
                <Status value={e.report!.reviewStatus} />
                <Link
                  className="inline-block underline"
                  href={`/ai/jobs/${e.report!.jobId}`}
                >
                  Review comparison output and history
                </Link>
              </>
            ) : (
              <p>No comparison report has completed for this evaluation.</p>
            )}
            {exportable ? (
              <div className="flex gap-6">
                <a
                  className="underline"
                  href={`/api/v1/evaluations/${id}/export?format=pdf`}
                >
                  Download PDF comparison
                </a>
                <a
                  className="underline"
                  href={`/api/v1/evaluations/${id}/export?format=xlsx`}
                >
                  Download Excel comparison
                </a>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Exports require the current completed evaluation and an accepted
                report.
              </p>
            )}
            {manage && e.status === "COMPLETED" && !e.stale ? (
              <ActionForm
                key={`report:${e.revision}`}
                title="Generate recommendation and comparison"
                path={`evaluations/${id}/report`}
                base={{ expectedRevision: e.revision }}
                idempotent
              >
                <p>
                  Queue an advisory recommendation and narrative report from the
                  current database-owned scores, ranks and prices.
                </p>
              </ActionForm>
            ) : null}
          </section>
          <aside className="space-y-6 rounded-xl border bg-ai-accent/10 p-6">
            <h2 className="text-lg font-semibold">Advisory recommendation</h2>
            {recommendation?.success ? (
              <>
                <p className="font-semibold">
                  {e.vendors.find(
                    (v) =>
                      v.proposalId ===
                      recommendation.data.recommendedProposalId,
                  )?.vendorName ?? "Recommended proposal"}
                </p>
                <p>
                  {e.recommendation!.confidence}% confidence
                  {e.recommendation!.stale ? " · Stale" : ""}
                </p>
                <p className="whitespace-pre-wrap">
                  {recommendation.data.reasoning}
                </p>
                <Items
                  title="Strengths"
                  values={recommendation.data.strengths}
                />
                <Items title="Risks" values={recommendation.data.risks} />
                <Link
                  className="inline-block underline"
                  href={`/ai/jobs/${e.recommendation!.jobId}`}
                >
                  Review recommendation
                </Link>
              </>
            ) : (
              <p>No recommendation is available yet.</p>
            )}
            <p>
              Business approval, finance approval and final vendor selection
              remain human decisions.
            </p>
            <Link
              className="inline-block underline"
              href={`/approvals/new?procurementId=${e.procurementId}${exportable && e.report ? `&reportId=${e.report.id}` : ""}`}
            >
              Prepare approval package
            </Link>
          </aside>
        </div>
      ) : null}
      {tab === "Timeline" ? <Timeline items={e.history} /> : null}
    </>
  );
}
