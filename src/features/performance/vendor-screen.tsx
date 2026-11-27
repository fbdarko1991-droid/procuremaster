"use client";
import { RecordCommunication } from "@/features/communication/record-communication";
import { useCommunicationTab } from "@/features/communication/model";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  api,
  ErrorNotice,
  Field,
  inputClass,
  PageHeader,
  Skeleton,
} from "@/features/identity/ui";
import {
  ActionForm,
  Status,
  surface,
  Tabs,
  Timeline,
} from "@/features/operations/ui";
import { RecordsTable } from "@/features/procurement/records-table";
import type { Identity } from "@/types/identity";
import type { PerformanceProfile } from "@/types/performance";
import { ComplianceEditor } from "./compliance-editor";
import { Exports, NoRecords, reason, score, Scorecard } from "./ui";
function Trends({ items }: { items: PerformanceProfile["trends"] }) {
  if (!items.length)
    return (
      <NoRecords>
        Complete measurable reviews to build immutable monthly performance
        history.
      </NoRecords>
    );
  const x = (i: number) =>
      items.length === 1 ? 300 : 24 + i * (552 / (items.length - 1)),
    y = (v: number) => 176 - v * 1.52;
  return (
    <section className={surface}>
      <h2 className="text-xl font-semibold">Completed review trends</h2>
      <p className="text-sm text-muted-foreground">
        Historical values are frozen at review completion. Source corrections
        affect future reviews.
      </p>
      <svg
        viewBox="0 0 600 208"
        className="h-64 w-full"
        role="img"
        aria-label="Overall performance across completed review months; exact delivery, compliance and overall values follow in the table"
      >
        <line x1="24" y1="24" x2="24" y2="176" stroke="currentColor" />
        <line x1="24" y1="176" x2="576" y2="176" stroke="currentColor" />
        <text x="0" y="20" fontSize="10">
          100%
        </text>
        <text x="0" y="192" fontSize="10">
          0%
        </text>
        <polyline
          fill="none"
          stroke="var(--color-primary, #27E4F5)"
          strokeWidth="3"
          points={items.map((m, i) => `${x(i)},${y(m.overallScore)}`).join(" ")}
        />
        {items.map((m, i) => (
          <g key={m.month}>
            <circle cx={x(i)} cy={y(m.overallScore)} r="4" fill="currentColor">
              <title>
                {m.month}: {score(m.overallScore)}
              </title>
            </circle>
          </g>
        ))}
      </svg>
      <RecordsTable
        items={items.map((m) => ({ ...m, id: m.month }))}
        columns={[
          { key: "month", title: "Month", render: (m) => m.month },
          {
            key: "delivery",
            title: "Delivery",
            render: (m) => score(m.deliveryScore),
          },
          {
            key: "compliance",
            title: "Compliance",
            render: (m) => score(m.complianceScore),
          },
          {
            key: "overall",
            title: "Overall",
            render: (m) => score(m.overallScore),
          },
        ]}
      />
    </section>
  );
}
export function PerformanceVendorScreen({
  id,
  identity,
}: {
  id: string;
  identity: Identity;
}) {
  const router = useRouter();
  const query = useQuery({
    queryKey: ["performance", "vendor", id],
    queryFn: () => api<PerformanceProfile>(`performance/vendors/${id}`),
  });
  const [tab, setTab] = useCommunicationTab(),
    [editor, setEditor] = useState<{ contractId: string; id?: string } | null>(
      null,
    ),
    [correction, setCorrection] = useState<string | null>(null),
    [contractId, setContractId] = useState("");
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  const p = query.data.data,
    manage = identity.permissions.includes("performance.manage"),
    evidence = identity.permissions.includes("performance.evidence.read");
  return (
    <>
      <PageHeader
        title={`${p.vendorCode} · ${p.vendorName}`}
        description="Review contract-linked delivery, compliance obligations and immutable score history."
        metadata={`${p.reviewCount} completed reviews`}
      >
        <Exports path={`performance/vendors/${id}/export`} />
      </PageHeader>
      <Tabs
        tabs={[
          "Overview",
          "Deliveries",
          "Documents",
          "Reviews",
          "Trends",
          "Timeline",
          "Messages",
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "Overview" ? (
        <>
          <Scorecard item={p} />
          <section className={surface}>
            <h2 className="text-xl font-semibold">Contracts</h2>
            {p.contracts.length ? (
              <RecordsTable
                items={p.contracts}
                columns={[
                  {
                    key: "contract",
                    title: "Contract",
                    render: (c) => (
                      <Link className="underline" href={`/contracts/${c.id}`}>
                        {c.code} · {c.title}
                      </Link>
                    ),
                  },
                  {
                    key: "status",
                    title: "Status",
                    render: (c) => <Status value={c.status} />,
                  },
                  {
                    key: "actions",
                    title: "Actions",
                    render: (c) =>
                      manage ? (
                        <div className="flex flex-wrap gap-4">
                          <Link
                            className="underline"
                            href={`/performance/reviews/new?contractId=${c.id}`}
                          >
                            Create review
                          </Link>
                          <ActionForm
                            title="Start renewal review"
                            path="renewals"
                            base={{ contractId: c.id }}
                            idempotent
                            onSuccess={(result) => {
                              const detail = result as { id: string };
                              router.push(`/renewals/${detail.id}`);
                            }}
                          />
                        </div>
                      ) : (
                        <Link
                          className="underline"
                          href={`/renewals?vendorId=${id}`}
                        >
                          View renewal reviews
                        </Link>
                      ),
                  },
                ]}
              />
            ) : (
              <NoRecords>
                No authorized vendor contracts are available.
              </NoRecords>
            )}
          </section>
        </>
      ) : null}
      {tab === "Deliveries" ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">Delivery evidence</h2>
          <p>
            Expected dates come from issued purchase order versions. Unknown
            dates remain unavailable. Reasoned corrections preserve earlier
            evidence and completed review snapshots.
          </p>
          {p.deliveries.length ? (
            <RecordsTable
              items={p.deliveries}
              columns={[
                {
                  key: "po",
                  title: "Purchase order",
                  render: (d) => (
                    <Link
                      className="underline"
                      href={`/purchase-orders/${d.purchaseOrderId}`}
                    >
                      {d.poCode}
                    </Link>
                  ),
                },
                {
                  key: "expected",
                  title: "Issued expected date",
                  render: (d) => d.expectedDate ?? "Unavailable",
                },
                {
                  key: "actual",
                  title: "Actual delivery",
                  render: (d) => d.actualDate ?? "Unavailable",
                },
                {
                  key: "on-time",
                  title: "On time",
                  render: (d) =>
                    d.onTime === null ? "Unavailable" : d.onTime ? "Yes" : "No",
                },
                ...(manage
                  ? [
                      {
                        key: "correction",
                        title: "Evidence action",
                        render: (
                          d: PerformanceProfile["deliveries"][number],
                        ) => (
                          <Button
                            type="button"
                            onClick={() => setCorrection(d.purchaseOrderId)}
                          >
                            Record actual delivery correction
                          </Button>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          ) : (
            <NoRecords>
              Completed purchase orders will provide delivery evidence. Missing
              completion dates cannot be inferred.
            </NoRecords>
          )}
          {manage && correction ? (
            <ActionForm
              key={correction}
              title="Record delivery correction"
              path="performance/deliveries"
              base={{ purchaseOrderId: correction }}
              idempotent
              fields={[
                {
                  name: "actualDeliveryDate",
                  label: "Actual delivery date",
                  type: "date",
                  required: true,
                  max: new Date().toISOString().slice(0, 10),
                },
                reason,
              ]}
              onSuccess={() => setCorrection(null)}
            />
          ) : null}
        </section>
      ) : null}
      {tab === "Documents" ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">
            Compliance requirements and evidence
          </h2>
          <p>
            Each requirement belongs to a real contract. Missing files,
            verification and validity affect the current compliance preview. No
            configured requirements means an unavailable score.
          </p>
          {p.compliance.length ? (
            <RecordsTable
              items={p.compliance}
              columns={[
                { key: "name", title: "Requirement", render: (c) => c.name },
                {
                  key: "contract",
                  title: "Contract",
                  render: (c) =>
                    p.contracts.find((x) => x.id === c.contractId)?.code ??
                    "Contract",
                },
                {
                  key: "valid",
                  title: "Validity",
                  render: (c) =>
                    `${c.validFrom ?? "No start recorded"} · ${c.expiresAt ?? "No expiry recorded"}`,
                },
                {
                  key: "status",
                  title: "Status",
                  render: (c) => <Status value={c.status} />,
                },
                {
                  key: "verified",
                  title: "Verified",
                  render: (c) => (c.verified ? "Yes" : "No"),
                },
                {
                  key: "source",
                  title: "Evidence",
                  render: (c) =>
                    c.documentId && c.versionId ? (
                      evidence ? (
                        <a
                          className="underline"
                          href={`/api/v1/performance/contracts/${c.contractId}/documents/${c.documentId}/content?versionId=${encodeURIComponent(c.versionId)}&disposition=view`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          View private evidence version
                        </a>
                      ) : (
                        "Restricted source evidence"
                      )
                    ) : (
                      "Missing evidence"
                    ),
                },
                ...(manage
                  ? [
                      {
                        key: "edit",
                        title: "Actions",
                        render: (
                          c: PerformanceProfile["compliance"][number],
                        ) => (
                          <Button
                            type="button"
                            onClick={() =>
                              setEditor({ contractId: c.contractId, id: c.id })
                            }
                          >
                            Edit requirement
                          </Button>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          ) : (
            <NoRecords>
              No contractual compliance requirements have been configured.
              Procurement Managers can register the actual obligations below.
            </NoRecords>
          )}
          {manage ? (
            <>
              <Field
                id="requirement-contract"
                label="Contract for a new requirement"
              >
                <select
                  id="requirement-contract"
                  className={inputClass}
                  value={contractId}
                  onChange={(e) => setContractId(e.target.value)}
                >
                  <option value="">Choose a contract</option>
                  {p.contracts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} · {c.title}
                    </option>
                  ))}
                </select>
              </Field>
              <Button
                type="button"
                disabled={!contractId}
                onClick={() => setEditor({ contractId })}
              >
                Add requirement
              </Button>
              {editor ? (
                <ComplianceEditor
                  key={`${editor.contractId}-${editor.id ?? "new"}`}
                  contractId={editor.contractId}
                  requirement={p.compliance.find((c) => c.id === editor.id)}
                  onSaved={() => setEditor(null)}
                />
              ) : null}
            </>
          ) : null}
        </section>
      ) : null}
      {tab === "Reviews" ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">Performance review history</h2>
          {p.reviews.length ? (
            <RecordsTable
              items={p.reviews}
              columns={[
                {
                  key: "review",
                  title: "Review",
                  render: (r) => (
                    <Link
                      className="underline"
                      href={`/performance/reviews/${r.id}`}
                    >
                      {r.code}
                    </Link>
                  ),
                },
                {
                  key: "period",
                  title: "Period",
                  render: (r) => `${r.periodStart} to ${r.periodEnd}`,
                },
                {
                  key: "contract",
                  title: "Contract",
                  render: (r) => r.contractCode,
                },
                {
                  key: "status",
                  title: "Status",
                  render: (r) => <Status value={r.status} />,
                },
                {
                  key: "delivery",
                  title: "Delivery",
                  render: (r) => score(r.deliveryScore),
                },
                {
                  key: "compliance",
                  title: "Compliance",
                  render: (r) => score(r.complianceScore),
                },
                {
                  key: "overall",
                  title: "Overall",
                  render: (r) => score(r.overallScore),
                },
              ]}
            />
          ) : (
            <NoRecords>
              Create a contract-linked draft review to inspect its source
              evidence before completion.
            </NoRecords>
          )}
          {manage ? (
            <Link className="underline" href="/performance/reviews/new">
              Create performance review
            </Link>
          ) : null}
        </section>
      ) : null}
      {tab === "Trends" ? <Trends items={p.trends} /> : null}
      {tab === "Timeline" ? <Timeline items={p.history} /> : null}
      {tab === "Messages" ? (
        <RecordCommunication entityType="VENDOR" entityId={id} />
      ) : null}
    </>
  );
}
