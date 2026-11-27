"use client";
import { RecordCommunication } from "@/features/communication/record-communication";
import { useCommunicationTab } from "@/features/communication/model";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DocumentsScreen } from "@/features/documents/documents-screen";
import {
  api,
  ApiRequestError,
  Empty,
  ErrorNotice,
  Field,
  inputClass,
  PageHeader,
  Panel,
  secondaryClass,
  Skeleton,
} from "@/features/identity/ui";
import type { Identity } from "@/types/identity";
import type { ApprovalDetail, ApprovalTask } from "@/types/approvals";
import { approvalDecisionPayload } from "./decision-payload";
const date = (value: string | null) =>
  value ? new Date(value).toLocaleString() : "Pending";
type Action = "decide" | "select" | "cancel";
export function ApprovalDetailScreen({
  id,
  identity,
}: {
  id: string;
  identity: Identity;
}) {
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: ["approval", id],
    queryFn: () => api<ApprovalDetail>(`approvals/${id}`),
  });
  const [tab, setTab] = useCommunicationTab(),
    [action, setAction] = useState<Action | null>(null),
    [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  const record = query.data.data,
    canManage = identity.permissions.includes("approvals.manage");
  const task = record.tasks.find(
    (item) =>
      item.stepNumber === record.currentStepNumber &&
      item.status === "PENDING" &&
      item.assignedUserId === identity.user.id,
  );
  const canDecide =
      record.canDecide &&
      !!task &&
      identity.permissions.includes("approvals.decide"),
    canSelect =
      record.canSelect &&
      identity.permissions.includes("approvals.select") &&
      !record.selectedProposalId;
  const recommended = record.packet.shortlisted.find(
    (item) => item.proposalId === record.packet.recommendedProposalId,
  );
  async function updated(result: { data: ApprovalDetail }) {
    cache.setQueryData(["approval", id], result);
    await cache.invalidateQueries({ queryKey: ["approvals"] });
    await cache.invalidateQueries({
      queryKey: ["procurement", record.procurementId],
    });
    setAction(null);
  }
  return (
    <>
      <PageHeader
        title={`${record.code} · ${record.title}`}
        description={`${record.procurementCode} · ${record.status.replaceAll("_", " ")}`}
        metadata={`Priority ${record.priority} · Attempt ${record.attemptNumber} · Started ${date(record.startedAt)} · ${record.currencyCode} ${record.budgetAmount}`}
      >
        <div className="flex flex-wrap gap-4">
          {canDecide ? (
            <Button type="button" onClick={() => setAction("decide")}>
              Review approval decision
            </Button>
          ) : null}
          {canSelect ? (
            <Button type="button" onClick={() => setAction("select")}>
              Select final vendor
            </Button>
          ) : null}
          {canManage &&
          (record.status === "IN_PROGRESS" ||
            (record.status === "APPROVED" && !record.selectedProposalId)) ? (
            <Button
              type="button"
              className={secondaryClass}
              onClick={() => setAction("cancel")}
            >
              Cancel workflow
            </Button>
          ) : null}
          {canManage && ["REJECTED", "CANCELLED"].includes(record.status) ? (
            <Link
              href={`/approvals/new?procurementId=${record.procurementId}`}
              className="rounded-lg bg-primary px-4 py-3 font-semibold"
            >
              Prepare corrected recommendation
            </Link>
          ) : null}
        </div>
      </PageHeader>
      <Link href="/approvals" className="mb-6 inline-block underline">
        Back to approval inbox
      </Link>
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        {[1, 2].map((step) => {
          const item = record.tasks.find((t) => t.stepNumber === step);
          return (
            <section key={step} className="rounded-xl border bg-white p-6">
              <h2 className="font-semibold">
                {step}. {step === 1 ? "Business approval" : "Finance approval"}
              </h2>
              <p className="mt-2">
                {item?.status.replaceAll("_", " ") ??
                  "Awaiting previous approval"}
              </p>
              {item ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  {item.assignedName} · Due {date(item.dueAt)}
                </p>
              ) : null}
            </section>
          );
        })}
        <section className="rounded-xl border bg-white p-6">
          <h2 className="font-semibold">Final manager selection</h2>
          <p className="mt-2">
            {record.selectedProposalId
              ? "Vendor selected"
              : record.status === "APPROVED"
                ? "Awaiting explicit manager selection"
                : "Available after Finance approval"}
          </p>
        </section>
      </div>
      {record.status === "REJECTED" ? (
        <p className="mb-6 rounded-lg border bg-white p-4">
          This attempt was rejected. Its recommendation, evidence and decisions
          remain unchanged. A corrected recommendation starts a new attempt.
        </p>
      ) : null}
      <div
        role="tablist"
        aria-label="Approval sections"
        className="mb-6 flex flex-wrap gap-2 border-b"
      >
        {["Overview", "Documents", "Timeline", "Messages"].map((name) => (
          <button
            type="button"
            role="tab"
            id={`approval-tab-${name}`}
            aria-controls="approval-tabpanel"
            aria-selected={tab === name}
            key={name}
            onClick={() => setTab(name)}
            className={`rounded-t-lg px-4 py-3 ${tab === name ? "bg-primary font-semibold" : "bg-white"}`}
          >
            {name === "Messages" ? "Messages · Decision comments" : name}
          </button>
        ))}
      </div>
      <section
        role="tabpanel"
        id="approval-tabpanel"
        aria-labelledby={`approval-tab-${tab}`}
      >
        {tab === "Overview" ? (
          <div className="space-y-6">
            <section className="rounded-xl border bg-white p-6">
              <h2 className="mb-4 text-xl font-semibold">
                Human-authored recommendation package
              </h2>
              <dl className="grid gap-6 md:grid-cols-3">
                <div>
                  <dt className="text-xs text-muted-foreground">Procurement</dt>
                  <dd className="mt-2">
                    {record.procurementCode} · {record.title}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Recommended vendor
                  </dt>
                  <dd className="mt-2">
                    {recommended?.vendorName ?? record.recommendedVendorName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Approval budget
                  </dt>
                  <dd className="mt-2">
                    {record.packet.currencyCode} {record.packet.budgetAmount}
                  </dd>
                </div>
              </dl>
              <h3 className="mb-2 mt-6 font-semibold">
                Business justification
              </h3>
              <p className="whitespace-pre-wrap">
                {record.packet.businessJustification}
              </p>
              <h3 className="mb-2 mt-6 font-semibold">
                Factual comparison summary
              </h3>
              <p className="whitespace-pre-wrap">
                {record.packet.comparisonSummary}
              </p>
              <p className="mt-6 text-xs text-muted-foreground">
                This assessment was authored by a person. Exact submitted
                proposal versions and evidence were pinned at workflow start.
              </p>
            </section>
            <section className="rounded-xl border bg-white p-6">
              <h2 className="mb-4 text-xl font-semibold">
                Pinned manual shortlist
              </h2>
              <ul className="space-y-4">
                {record.packet.shortlisted.map((candidate) => (
                  <li
                    key={candidate.proposalVersionId}
                    className="rounded-lg border p-4"
                  >
                    <p className="font-medium">
                      {candidate.vendorName} · {candidate.proposalCode}
                      {candidate.proposalId ===
                      record.packet.recommendedProposalId
                        ? " · Recommended"
                        : ""}
                      {candidate.proposalId === record.selectedProposalId
                        ? " · Selected"
                        : ""}
                    </p>
                    <p className="mt-2">
                      {candidate.title} · {candidate.currencyCode}{" "}
                      {candidate.proposedValue}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
            <section className="rounded-xl border bg-white p-6">
              <h2 className="mb-4 text-xl font-semibold">
                Assigned tasks and SLA
              </h2>
              <div className="space-y-4">
                {record.tasks.map((item) => (
                  <TaskCard key={item.id} task={item} now={now} />
                ))}
              </div>
              <p className="mt-6 text-xs text-muted-foreground">
                SLA expiry highlights overdue tasks and triggers recorded
                reminders. It does not approve or reassign decisions.
              </p>
            </section>
            {record.selectedProposalId ? (
              <p className="rounded-lg border bg-white p-4">
                Final vendor selection is recorded.
              </p>
            ) : null}
          </div>
        ) : null}
        {tab === "Documents" ? (
          <DocumentsScreen
            apiPrefix={`approvals/${id}/documents`}
            capabilities={{ upload: false, version: false, download: true }}
            versionsEnabled={false}
            readOnly
            title="Pinned approval evidence"
            description="Exact file versions from the shortlisted submitted packages. Access is limited to this approval context."
          />
        ) : null}
        {tab === "Timeline" ? (
          <section className="rounded-xl border bg-white p-6">
            <h2 className="mb-6 text-xl font-semibold">
              Immutable workflow history
            </h2>
            {record.history.length ? (
              <ol className="space-y-6">
                {record.history.map((event) => (
                  <li key={event.id} className="border-l pl-4">
                    <p className="text-xs text-muted-foreground">
                      {date(event.createdAt)} · {event.actorName}
                    </p>
                    <p className="mt-2">{event.description}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <Empty
                title="No history recorded"
                description="Workflow events and decisions appear here."
              />
            )}
          </section>
        ) : null}
        {tab === "Messages" ? (
          <div className="space-y-6">
            <RecordCommunication entityType="APPROVAL" entityId={id} />
            <section className="rounded-xl border bg-white p-6">
              <h2 className="mb-4 text-xl font-semibold">Decision comments</h2>
              {record.tasks.some((item) => item.comments) ? (
                <div className="space-y-6">
                  {record.tasks
                    .filter((item) => item.comments)
                    .map((item) => (
                      <article key={item.id} className="rounded-lg border p-4">
                        <h3 className="font-semibold">
                          {item.stepName} · {item.decision}
                        </h3>
                        <p className="my-2 text-xs text-muted-foreground">
                          {item.assignedName} · {date(item.completedAt)}
                        </p>
                        <p className="whitespace-pre-wrap">{item.comments}</p>
                      </article>
                    ))}
                </div>
              ) : (
                <Empty
                  title="No decision comments"
                  description="Comments accompany recorded approval decisions."
                />
              )}
            </section>
          </div>
        ) : null}
      </section>
      {action ? (
        <ApprovalAction
          key={`${action}:${record.revision}`}
          action={action}
          record={record}
          task={task}
          onClose={() => setAction(null)}
          onSaved={updated}
        />
      ) : null}
    </>
  );
}
function TaskCard({ task, now }: { task: ApprovalTask; now: number }) {
  const overdue =
    task.status === "PENDING" &&
    (task.slaStatus === "BREACHED" || new Date(task.dueAt).getTime() < now);
  const warning =
    task.status === "PENDING" &&
    !overdue &&
    new Date(task.dueAt).getTime() - now <=
      task.slaTargetHours * 0.25 * 3600000;
  return (
    <article className="rounded-lg border p-4">
      <div className="flex flex-wrap justify-between gap-4">
        <h3 className="font-semibold">
          {task.stepName} · {task.assignedName}
        </h3>
        <span
          className={`rounded-full px-3 py-1 text-xs ${overdue ? "bg-destructive/10 text-destructive" : "bg-muted"}`}
        >
          {overdue
            ? "SLA breached"
            : warning
              ? "Approaching SLA breach"
              : task.status === "PENDING"
                ? "On track"
                : task.status}
        </span>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {task.code} · Due {date(task.dueAt)} ·{" "}
        {Math.max(0, task.elapsedHours).toFixed(1)} elapsed hours
      </p>
      {task.completedAt ? (
        <p className="mt-2">
          {task.decision ?? task.status} · {date(task.completedAt)}
        </p>
      ) : null}
      {task.comments ? (
        <p className="mt-4 whitespace-pre-wrap">{task.comments}</p>
      ) : null}
    </article>
  );
}
type ActionValues = {
  decision: "APPROVED" | "REJECTED";
  comments: string;
  requestReevaluation: boolean;
  proposalId: string;
  comment: string;
  reason: string;
};
function ApprovalAction({
  action,
  record,
  task,
  onClose,
  onSaved,
}: {
  action: Action;
  record: ApprovalDetail;
  task?: ApprovalTask;
  onClose: () => void;
  onSaved: (result: { data: ApprovalDetail }) => Promise<void>;
}) {
  const cache = useQueryClient();
  const {
    register,
    control,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<ActionValues>({
    mode: "onChange",
    defaultValues: {
      decision: "APPROVED",
      comments: "",
      requestReevaluation: false,
      proposalId: record.packet.recommendedProposalId,
      comment: "",
      reason: "",
    },
  });
  const decision = useWatch({ control, name: "decision" }),
    reevaluation = useWatch({ control, name: "requestReevaluation" });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false);
  const pending = useRef<{
    path: string;
    body: Record<string, unknown>;
  } | null>(null);
  async function send(values: ActionValues) {
    setBusy(true);
    setError("");
    if (!pending.current) {
      const base = { expectedRevision: record.revision };
      pending.current = {
        path: `approvals/${record.id}/${action}`,
        body:
          action === "decide"
            ? approvalDecisionPayload(
                task!,
                record.revision,
                values,
                crypto.randomUUID(),
              )
            : action === "select"
              ? {
                  ...base,
                  proposalId: values.proposalId,
                  ...(values.comment.trim()
                    ? { comment: values.comment.trim() }
                    : {}),
                }
              : { ...base, reason: values.reason.trim() },
      };
    }
    try {
      const result = await api<ApprovalDetail>(
        pending.current.path,
        pending.current.body,
      );
      await onSaved(result);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to confirm this action.",
      );
      if (!(e instanceof ApiRequestError) || e.status >= 500)
        setUncertain(true);
      else {
        pending.current = null;
        setUncertain(false);
        if (e.status === 409)
          await cache.invalidateQueries({ queryKey: ["approval", record.id] });
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel
      title={
        action === "decide"
          ? "Confirm approval decision"
          : action === "select"
            ? "Confirm final vendor selection"
            : "Cancel approval workflow"
      }
      onClose={() => {
        if (!busy && !uncertain) onClose();
      }}
    >
      <form
        className="space-y-6"
        noValidate
        onSubmit={(event) => {
          if (uncertain) {
            event.preventDefault();
            void send(getValues());
          } else void handleSubmit(send)(event);
        }}
      >
        {error ? <ErrorNotice message={error} /> : null}
        {uncertain ? (
          <p role="status">
            Confirmation was not received. Editing is paused; retry the same
            recorded request to confirm its outcome.
          </p>
        ) : null}
        <fieldset disabled={busy || uncertain} className="space-y-6">
          {action === "decide" ? (
            <>
              <p>
                {task?.stepName} · Your decision is final for this task and will
                remain in workflow history.
              </p>
              <Field id="approval-decision" label="Decision" required>
                <select
                  id="approval-decision"
                  className={inputClass}
                  {...register("decision")}
                >
                  <option value="APPROVED">Approve</option>
                  <option value="REJECTED">Reject</option>
                </select>
              </Field>
              {task?.stepNumber === 1 && decision === "REJECTED" ? (
                <label className="flex items-start gap-3">
                  <input type="checkbox" {...register("requestReevaluation")} />
                  Request re-evaluation instead of returning to procurement
                  review
                </label>
              ) : null}
              <Field
                id="approval-comments"
                label={
                  decision === "REJECTED"
                    ? "Rejection / re-evaluation reason"
                    : "Decision comments"
                }
                required={decision === "REJECTED"}
                error={errors.comments?.message}
              >
                <textarea
                  id="approval-comments"
                  className={`${inputClass} h-auto py-3`}
                  rows={6}
                  {...register("comments", {
                    maxLength: {
                      value: 10000,
                      message: "Use at most 10,000 characters.",
                    },
                    validate: (value) =>
                      decision !== "REJECTED" ||
                      !!value.trim() ||
                      "Enter the reason for rejection or re-evaluation.",
                  })}
                />
              </Field>
              <p className="text-sm text-muted-foreground">
                {decision === "REJECTED"
                  ? reevaluation
                    ? "This rejected attempt routes the procurement back to vendor evaluation."
                    : "This rejected attempt routes the procurement back to procurement review."
                  : task?.stepNumber === 1
                    ? "Approval creates the assigned Finance task."
                    : "Approval enables a separate manager final vendor selection."}
              </p>
            </>
          ) : null}
          {action === "select" ? (
            <>
              <p>
                Finance approval is complete. Confirm the recommended vendor
                from the approved package. This records your final procurement
                decision.
              </p>
              <Field
                id="final-proposal"
                label="Final selected vendor"
                required
                error={errors.proposalId?.message}
              >
                <select
                  id="final-proposal"
                  className={inputClass}
                  {...register("proposalId", {
                    required: "Confirm the approved recommended vendor.",
                  })}
                >
                  {record.packet.shortlisted
                    .filter(
                      (item) =>
                        item.proposalId === record.packet.recommendedProposalId,
                    )
                    .map((item) => (
                      <option key={item.proposalId} value={item.proposalId}>
                        {item.vendorName} · {item.proposalCode} ·{" "}
                        {item.currencyCode} {item.proposedValue}
                      </option>
                    ))}
                </select>
              </Field>
              <Field id="selection-comment" label="Selection comment">
                <textarea
                  id="selection-comment"
                  rows={5}
                  className={`${inputClass} h-auto py-3`}
                  {...register("comment", { maxLength: 10000 })}
                />
              </Field>
              <p className="text-sm text-muted-foreground">
                The current proposal and shortlist are rechecked before
                selection. Selection does not create a contract.
              </p>
            </>
          ) : null}
          {action === "cancel" ? (
            <>
              <p>
                Cancel this workflow and its pending tasks. Recorded decisions
                and evidence remain in history. This action does not delete the
                procurement.
              </p>
              <Field
                id="cancellation-reason"
                label="Cancellation reason"
                required
                error={errors.reason?.message}
              >
                <textarea
                  id="cancellation-reason"
                  rows={5}
                  className={`${inputClass} h-auto py-3`}
                  {...register("reason", {
                    required: "Enter a cancellation reason.",
                    maxLength: 10000,
                    validate: (value) =>
                      !!value.trim() || "Enter a cancellation reason.",
                  })}
                />
              </Field>
            </>
          ) : null}
        </fieldset>
        <Button type="submit" disabled={busy}>
          {busy
            ? "Recording action…"
            : uncertain
              ? "Retry action confirmation"
              : action === "decide"
                ? "Confirm approval decision"
                : action === "select"
                  ? "Confirm final vendor selection"
                  : "Confirm workflow cancellation"}
        </Button>
        {!uncertain ? (
          <Button
            type="button"
            className={secondaryClass}
            disabled={busy}
            onClick={onClose}
          >
            Return to workflow
          </Button>
        ) : null}
      </form>
    </Panel>
  );
}
