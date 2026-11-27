"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { api, ErrorNotice, PageHeader, Skeleton } from "@/features/identity/ui";
import {
  ActionForm,
  Fact,
  Facts,
  Status,
  surface,
} from "@/features/operations/ui";
import type { Identity } from "@/types/identity";
import type { Contract } from "@/types/operations";
import type { PerformanceReview } from "@/types/performance";
import { score } from "./ui";
export function PerformanceReviewCreate({
  contractId,
  identity,
}: {
  contractId?: string;
  identity: Identity;
}) {
  const router = useRouter();
  const contracts = useQuery({
    queryKey: ["performance", "contract-choices"],
    queryFn: () =>
      api<Contract[]>(
        "contracts?page=1&pageSize=100&sort=endDate&direction=asc",
      ),
    enabled: identity.permissions.includes("performance.manage"),
  });
  if (!identity.permissions.includes("performance.manage"))
    return (
      <ErrorNotice message="You do not have permission to create performance reviews." />
    );
  return (
    <>
      <PageHeader
        title="Create performance review"
        description="Choose the contract and inclusive review period. Scores are calculated from recorded delivery and compliance evidence."
        metadata="Draft review · delivery 50% / compliance 50%"
      />
      <section className={surface}>
        {contracts.isPending ? (
          <Skeleton />
        ) : contracts.isError ? (
          <ErrorNotice
            message={contracts.error.message}
            retry={() => void contracts.refetch()}
          />
        ) : (
          <ActionForm
            title="Create draft review"
            path="performance/reviews"
            idempotent
            fields={[
              {
                name: "contractId",
                label: "Contract",
                type: "select",
                required: true,
                value: contractId,
                options: contracts.data.data.map((c) => ({
                  value: c.id,
                  label: `${c.code} · ${c.title} · ${c.vendorName}`,
                })),
              },
              {
                name: "periodStart",
                label: "Period start",
                type: "date",
                required: true,
                max: new Date().toISOString().slice(0, 10),
              },
              {
                name: "periodEnd",
                label: "Period end",
                type: "date",
                required: true,
                max: new Date().toISOString().slice(0, 10),
              },
              { name: "summary", label: "Review summary", type: "textarea" },
            ]}
            onSuccess={(result) =>
              router.push(
                `/performance/reviews/${(result as PerformanceReview).id}`,
              )
            }
          />
        )}
      </section>
    </>
  );
}
export function PerformanceReviewScreen({
  id,
  identity,
}: {
  id: string;
  identity: Identity;
}) {
  const query = useQuery({
    queryKey: ["performance", "review", id],
    queryFn: () => api<PerformanceReview>(`performance/reviews/${id}`),
  });
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  const r = query.data.data,
    manage = identity.permissions.includes("performance.manage"),
    complete = r.status === "COMPLETED";
  return (
    <>
      <PageHeader
        title={r.code}
        description={`${r.contractCode} · ${r.periodStart} to ${r.periodEnd}`}
        metadata={`Revision ${r.revision} · ${complete ? "Immutable completed review" : "Source-derived draft preview"}`}
      >
        <Status value={r.status} />
        <Link className="underline" href={`/performance/vendors/${r.vendorId}`}>
          View vendor scorecard
        </Link>
      </PageHeader>
      <section className={surface}>
        <Facts>
          <Fact name="Delivery · 50%">{score(r.deliveryScore)}</Fact>
          <Fact name="Compliance · 50%">{score(r.complianceScore)}</Fact>
          <Fact name="Overall">{score(r.overallScore)}</Fact>
          <Fact name="Reviewed by">{r.reviewedByName}</Fact>
          <Fact name="Reviewed at">
            {r.reviewedAt ? new Date(r.reviewedAt).toLocaleString() : null}
          </Fact>
          <Fact name="Summary">{r.summary}</Fact>
        </Facts>
        {complete ? (
          <p>
            Completed scores, metric weights and source evidence are retained
            permanently. Record a new review for subsequent corrections.
          </p>
        ) : (
          <p>
            Completing this review recalculates the current evidence and freezes
            its snapshot. At least one measurable completed delivery and a
            configured compliance requirement set are required. Missing inputs
            cannot be replaced by an entered score.
          </p>
        )}
      </section>
      {identity.permissions.includes("performance.evidence.read") ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">
            {complete
              ? "Frozen source evidence"
              : "Period source evidence preview"}
          </h2>
          <p className="text-sm text-muted-foreground">
            Exact issued purchase order versions, completion evidence,
            compliance document versions, validity and calculation inputs
            retained with this review.
          </p>
          <details>
            <summary className="cursor-pointer font-medium">
              Inspect source snapshot and calculation
            </summary>
            <pre className="mt-4 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-4 text-xs">
              {JSON.stringify(r.snapshot, null, 2)}
            </pre>
          </details>
        </section>
      ) : null}
      {manage && !complete ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">Review actions</h2>
          <ActionForm
            key={`save-${r.revision}`}
            title="Save review summary"
            path={`performance/reviews/${id}`}
            method="PUT"
            base={{ expectedRevision: r.revision }}
            fields={[
              {
                name: "summary",
                label: "Review summary",
                type: "textarea",
                value: r.summary,
              },
            ]}
          />
          <ActionForm
            key={`complete-${r.revision}`}
            title="Complete and freeze review"
            path={`performance/reviews/${id}/complete`}
            base={{ expectedRevision: r.revision }}
            idempotent
          />
        </section>
      ) : null}
    </>
  );
}
