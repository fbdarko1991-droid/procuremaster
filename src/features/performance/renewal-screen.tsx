"use client";
import { RecordCommunication } from "@/features/communication/record-communication";
import { useCommunicationTab } from "@/features/communication/model";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
  Fact,
  Facts,
  label,
  Status,
  surface,
  Tabs,
  Timeline,
  type FormField,
} from "@/features/operations/ui";
import { RecordsTable } from "@/features/procurement/records-table";
import type { Identity } from "@/types/identity";
import type { RenewalDetail } from "@/types/performance";
import { NoRecords, Scorecard } from "./ui";
const recommendations = [
  "RENEW",
  "RENEW_WITH_CONDITIONS",
  "DO_NOT_RENEW",
  "REVIEW_LATER",
];
export function RenewalScreen({
  id,
  identity,
}: {
  id: string;
  identity: Identity;
}) {
  const query = useQuery({
    queryKey: ["performance", "renewal", id],
    queryFn: () => api<RenewalDetail>(`renewals/${id}`),
  });
  const [tab, setTab] = useCommunicationTab(),
    [decision, setDecision] = useState("");
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  const r = query.data.data,
    manage = identity.permissions.includes("renewals.manage"),
    contribute = identity.permissions.includes("renewals.contribute"),
    terminal =
      !r.currentTerm || r.status === "RENEWED" || r.status === "NOT_RENEWED",
    ai = r.aiRecommendation;
  const fields: FormField[] = [
    {
      name: "comments",
      label: "Decision reason and comments",
      type: "textarea",
      required: true,
    },
    ...(decision === "RENEW"
      ? [
          {
            name: "renewedEndDate",
            label: "Actual extended contract end date",
            type: "date" as const,
            required: true,
            min: r.endDate,
            hint: "This explicit decision records a same-contract extension and retains the previous end date.",
          },
        ]
      : decision === "REVIEW_LATER"
        ? [
            {
              name: "reviewLaterOn",
              label: "Next review date",
              type: "date" as const,
              required: true,
              min: new Date().toISOString().slice(0, 10),
              hint: "Scheduling another review does not extend this agreement.",
            },
          ]
        : []),
  ];
  return (
    <>
      <PageHeader
        title={`${r.contractCode} · Renewal review`}
        description={`${r.title} · ${r.vendorName}`}
        metadata={`Original contract end ${r.endDate} · revision ${r.revision}`}
      >
        <Status value={r.status} />
        {!r.currentTerm ? (
          <span className="text-muted-foreground">Previous contract term</span>
        ) : null}
        <Link className="underline" href={`/contracts/${r.contractId}`}>
          View contract
        </Link>
      </PageHeader>
      <Tabs
        tabs={[
          "Overview",
          "Assessments",
          "Decision",
          "Reminders",
          "AI recommendation",
          "Timeline",
          "Documents",
          "Messages",
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "Overview" ? (
        <>
          <section className={surface}>
            <Facts>
              <Fact name="Contract value">
                {r.currencyCode} {r.value}
              </Fact>
              <Fact name="Original end date">{r.endDate}</Fact>
              <Fact name="Decision">
                {r.decision ? label(r.decision) : "Pending human decision"}
              </Fact>
              <Fact name="Actual renewed end date">{r.renewedEndDate}</Fact>
              <Fact name="Next review date">{r.reviewLaterOn}</Fact>
              <Fact name="Review opened">
                {new Date(r.createdAt).toLocaleString()}
              </Fact>
            </Facts>
            {r.status === "EXPIRED" ? (
              <p className="rounded-lg border border-warning p-4">
                This contract end date has passed. Any manual renewal requires
                an actual later end date and a recorded reason. No extension
                occurs until the Procurement Manager executes a decision.
              </p>
            ) : null}
          </section>
          <Scorecard item={r.performance} />
          <Link
            className="underline"
            href={`/performance/vendors/${r.vendorId}`}
          >
            Inspect performance reviews and source evidence
          </Link>
        </>
      ) : null}
      {tab === "Assessments" ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">Renewal assessments</h2>
          <p>
            Current relevant Department Heads and Procurement Managers may add
            assessments. Contributions are retained as history; the Procurement
            Manager executes the decision separately.
          </p>
          {r.contributions.length ? (
            <ol className="space-y-6">
              {r.contributions.map((c) => (
                <li key={c.id} className="rounded-lg border p-4">
                  <p className="font-semibold">{label(c.recommendation)}</p>
                  <p className="mt-2 whitespace-pre-wrap">{c.notes}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {c.authorName} · {label(c.role)} ·{" "}
                    {new Date(c.createdAt).toLocaleString()}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <NoRecords>
              No assessments have been recorded for this renewal review.
            </NoRecords>
          )}
          {contribute && !terminal ? (
            <ActionForm
              key={`contribute-${r.revision}`}
              title="Add renewal assessment"
              path={`renewals/${id}/contribute`}
              base={{ expectedRevision: r.revision }}
              fields={[
                {
                  name: "recommendation",
                  label: "Your recommendation",
                  type: "select",
                  required: true,
                  options: recommendations.map((v) => ({
                    value: v,
                    label: label(v),
                  })),
                },
                {
                  name: "notes",
                  label: "Assessment notes and conditions",
                  type: "textarea",
                  required: true,
                },
              ]}
            />
          ) : null}
        </section>
      ) : null}
      {tab === "Decision" ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">
            Procurement Manager decision
          </h2>
          <p>
            Renew records an actual same-contract date extension. Do Not Renew
            preserves current validity and supports replacement planning; it
            does not terminate early. Review Later schedules another review
            without extending the contract. AI advice never executes these
            actions.
          </p>
          {!r.currentTerm ? (
            <p>
              This review belongs to a previous contract term. Open the current
              term to record a decision.
            </p>
          ) : terminal ? (
            <p>
              This case is complete. The decision and history are retained. A
              later contract end date has its own renewal review case.
            </p>
          ) : manage ? (
            <>
              <Field id="renewal-decision" label="Decision" required>
                <select
                  id="renewal-decision"
                  className={inputClass}
                  value={decision}
                  onChange={(e) => setDecision(e.target.value)}
                >
                  <option value="">Choose an explicit decision</option>
                  {["RENEW", "DO_NOT_RENEW", "REVIEW_LATER"].map((v) => (
                    <option key={v} value={v}>
                      {label(v)}
                    </option>
                  ))}
                </select>
              </Field>
              {decision ? (
                <ActionForm
                  key={`decision-${r.revision}-${decision}`}
                  title={
                    decision === "RENEW"
                      ? "Renew contract and record extension"
                      : decision === "DO_NOT_RENEW"
                        ? "Record do not renew decision"
                        : "Schedule later review"
                  }
                  path={`renewals/${id}/decide`}
                  base={{ expectedRevision: r.revision, decision }}
                  idempotent
                  fields={fields}
                  onSuccess={() => setDecision("")}
                />
              ) : null}
            </>
          ) : (
            <p>
              Only Procurement Managers execute renewal decisions. Add an
              assessment if your current role permits it.
            </p>
          )}
        </section>
      ) : null}
      {tab === "Reminders" ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">
            Reminder delivery and acknowledgment
          </h2>
          {r.reminders.length ? (
            <RecordsTable
              items={r.reminders}
              columns={[
                {
                  key: "type",
                  title: "Reminder",
                  render: (m) => label(m.type),
                },
                {
                  key: "scheduled",
                  title: "Scheduled date",
                  render: (m) => m.scheduledDate,
                },
                {
                  key: "delivered",
                  title: "Delivered",
                  render: (m) =>
                    m.sentAt
                      ? new Date(m.sentAt).toLocaleString()
                      : "Not delivered",
                },
                {
                  key: "ack",
                  title: "Acknowledged",
                  render: (m) =>
                    m.acknowledgedAt
                      ? new Date(m.acknowledgedAt).toLocaleString()
                      : "Not acknowledged",
                },
                {
                  key: "action",
                  title: "Action",
                  render: (m) =>
                    m.sentAt && !m.acknowledgedAt ? (
                      <ActionForm
                        title="Acknowledge reminder"
                        path={`renewals/reminders/${m.id}/acknowledge`}
                      />
                    ) : null,
                },
              ]}
            />
          ) : (
            <NoRecords>
              No reminder deliveries are recorded for this review. Only actual
              recipients may acknowledge their reminder.
            </NoRecords>
          )}
          <p className="text-sm text-muted-foreground">
            Acknowledgment is checked against your actual recipient record.
            Earlier schedules remain in history when a contract end date
            changes.
          </p>
        </section>
      ) : null}
      {tab === "AI recommendation" ? (
        <section className={`${surface} border-ai/30`}>
          <h2 className="text-xl font-semibold">Advisory AI recommendation</h2>
          <p>
            Manual assessment and decisions remain available independently of
            AI. Provider success verification is deferred while the required key
            is unavailable.
          </p>
          {ai ? (
            <section className="space-y-4 rounded-lg border bg-ai/10 p-6">
              <p className="font-semibold">
                {ai.stale
                  ? "Stale recommendation · parent evidence has changed"
                  : "Recommendation for the recorded contract and performance evidence"}
              </p>
              <p>
                {ai.confidence}% confidence · version {ai.version}
              </p>
              <p className="whitespace-pre-wrap">{ai.summary}</p>
              <details>
                <summary>
                  Inspect recommendation, strengths and concerns
                </summary>
                <pre className="mt-4 overflow-auto whitespace-pre-wrap text-sm">
                  {JSON.stringify(ai.data, null, 2)}
                </pre>
              </details>
              <Link className="underline" href={`/ai/jobs/${ai.jobId}`}>
                Review sources, confidence and human override
              </Link>
            </section>
          ) : (
            <p>
              No AI recommendation is available. Record a manual assessment or
              execute an authorized decision.
            </p>
          )}
          {r.aiJobs.length ? (
            <ul className="space-y-4">
              {r.aiJobs.map((j) => (
                <li key={j.id}>
                  <Link className="underline" href={`/ai/jobs/${j.id}`}>
                    {j.code} · {label(j.status)}
                  </Link>
                  {j.failureReason ? (
                    <p className="mt-2 text-sm">{j.failureReason}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {manage && !terminal ? (
            <ActionForm
              key={`ai-${r.revision}`}
              title="Request advisory renewal analysis"
              path={`renewals/${id}/ai`}
              base={{ expectedRevision: r.revision }}
              idempotent
            />
          ) : null}
        </section>
      ) : null}
      {tab === "Timeline" ? <Timeline items={r.history} /> : null}
      {tab === "Documents" ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">
            Contract and performance evidence
          </h2>
          <p>
            Inspect the authorized contract documents and exact compliance
            versions used in performance reviews.
          </p>
          <div className="flex flex-wrap gap-4">
            <Link className="underline" href={`/contracts/${r.contractId}`}>
              View contract documents
            </Link>
            <Link
              className="underline"
              href={`/performance/vendors/${r.vendorId}`}
            >
              View performance evidence
            </Link>
          </div>
        </section>
      ) : null}
      {tab === "Messages" ? (
        <RecordCommunication entityType="RENEWAL" entityId={id} />
      ) : null}
    </>
  );
}
