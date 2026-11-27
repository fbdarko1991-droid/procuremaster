"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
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
import type { Procurement } from "@/types/procurement";
import type {
  ApprovalCandidate,
  ApprovalDetail,
  ApprovalApprovers,
} from "@/types/approvals";
type StartValues = {
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  proposalIds: string[];
  recommendedProposalId: string;
  businessJustification: string;
  comparisonSummary: string;
  budgetAmount: string;
  currencyCode: string;
  departmentHeadId: string;
  financeApproverId: string;
};
export function ApprovalStartScreen({
  procurementId,
  identity,
}: {
  procurementId?: string;
  identity: Identity;
}) {
  const [search, setSearch] = useState("");
  const query = useQuery({
    queryKey: ["approval-procurement-options", search],
    queryFn: () =>
      api<Procurement[]>(
        `procurements?${new URLSearchParams({ status: "APPROVED", pageSize: "100", search })}`,
      ),
    enabled:
      !procurementId && identity.permissions.includes("approvals.manage"),
  });
  if (!identity.permissions.includes("approvals.manage"))
    return (
      <ErrorNotice message="You do not have permission to start approval workflows." />
    );
  if (procurementId)
    return <StartForm key={procurementId} procurementId={procurementId} />;
  return (
    <>
      <PageHeader
        title="Start approval workflow"
        description="Choose an approved procurement to prepare a human-authored recommendation package."
      />
      <div className="mb-6 max-w-md">
        <Field id="approval-procurement-search" label="Find procurement">
          <input
            id="approval-procurement-search"
            className={inputClass}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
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
        <section className="rounded-xl border bg-white p-6">
          <ul className="space-y-4">
            {query.data.data.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/approvals/new?procurementId=${item.id}`}
                  className="font-medium underline"
                >
                  {item.code} · {item.title}
                </Link>
                <p className="mt-2 text-xs text-muted-foreground">
                  {item.departmentName} · {item.status.replaceAll("_", " ")}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-xs text-muted-foreground">
            Search to narrow available procurements. Submitted proposals become
            eligible after the published RFP deadline or closure.
          </p>
        </section>
      ) : (
        <Empty
          title="No matching approved procurements"
          description="Complete procurement review and collect submitted proposals before preparing a recommendation."
        >
          <Link href="/procurements" className="underline">
            View procurements
          </Link>
        </Empty>
      )}
    </>
  );
}
function StartForm({ procurementId }: { procurementId: string }) {
  const router = useRouter(),
    cache = useQueryClient();
  const procurement = useQuery({
    queryKey: ["procurement", procurementId],
    queryFn: () => api<Procurement>(`procurements/${procurementId}`),
  });
  const candidates = useQuery({
    queryKey: ["approval-candidates", procurementId],
    queryFn: () =>
      api<ApprovalCandidate[]>(
        `approvals/candidates?procurementId=${procurementId}`,
      ),
  });
  const approvers = useQuery({
    queryKey: ["approval-approvers", procurementId],
    queryFn: () =>
      api<ApprovalApprovers>(
        `approvals/approvers?procurementId=${procurementId}`,
      ),
  });
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<StartValues>({
    mode: "onChange",
    defaultValues: {
      proposalIds: [],
      recommendedProposalId: "",
      businessJustification: "",
      comparisonSummary: "",
      budgetAmount: "",
      priority: "NORMAL",
      currencyCode: "",
      departmentHeadId: "",
      financeApproverId: "",
    },
  });
  const shortlisted = useWatch({ control, name: "proposalIds" }) ?? [];
  const [confirmation, setConfirmation] = useState<StartValues | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [uncertain, setUncertain] = useState(false);
  const request = useRef<
    (StartValues & { procurementId: string; idempotencyKey: string }) | null
  >(null);
  async function start() {
    if (!confirmation) return;
    setBusy(true);
    setError("");
    request.current ??= {
      ...confirmation,
      procurementId,
      idempotencyKey: crypto.randomUUID(),
    };
    try {
      const result = await api<ApprovalDetail>("approvals", request.current);
      await cache.invalidateQueries({ queryKey: ["approvals"] });
      router.push(`/approvals/${result.data.id}`);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to confirm workflow creation.",
      );
      if (!(e instanceof ApiRequestError) || e.status >= 500)
        setUncertain(true);
      else {
        request.current = null;
        setUncertain(false);
        setConfirmation(null);
      }
    } finally {
      setBusy(false);
    }
  }
  if (procurement.isPending || candidates.isPending || approvers.isPending)
    return <Skeleton />;
  if (procurement.isError || candidates.isError || approvers.isError)
    return (
      <ErrorNotice
        message={
          procurement.error?.message ??
          candidates.error?.message ??
          approvers.error?.message ??
          "Unable to load approval inputs."
        }
      />
    );
  const candidateItems = candidates.data.data;
  return (
    <>
      <PageHeader
        title="Prepare approval recommendation"
        description={`${procurement.data.data.code} · ${procurement.data.data.title}`}
        metadata="Human-authored package · Submitted proposal versions are pinned when the workflow starts."
      />
      <Link
        href={`/procurements/${procurementId}`}
        className="mb-6 inline-block underline"
      >
        View procurement
      </Link>
      {error ? <ErrorNotice message={error} /> : null}
      {!candidateItems.length ? (
        <Empty
          title="No eligible submitted proposals"
          description="Candidates must have a current submitted package and an RFP that is closed or past its published deadline."
        >
          <Link href="/proposals" className="underline">
            View proposal repository
          </Link>
        </Empty>
      ) : (
        <form
          noValidate
          onSubmit={handleSubmit((values) => {
            setError("");
            if (!values.proposalIds.includes(values.recommendedProposalId)) {
              setError(
                "Choose the recommended vendor from your manual shortlist.",
              );
              return;
            }
            setConfirmation({
              ...values,
              proposalIds: [...values.proposalIds],
            });
          })}
          className="max-w-4xl space-y-6"
        >
          <fieldset
            disabled={busy || uncertain || !!confirmation}
            className="space-y-6 rounded-xl border bg-white p-6"
          >
            <legend className="px-2 text-lg font-semibold">
              Human-authored recommendation package
            </legend>
            <p>
              Record your factual comparison and manual shortlist. This package
              contains your assessment and submitted vendor evidence. Approval
              decisions do not automatically select a vendor.
            </p>
            <fieldset className="space-y-4">
              <legend className="mb-4 font-medium">
                Manual shortlist <span className="text-destructive">*</span>
              </legend>
              {candidateItems.map((candidate) => (
                <label
                  key={candidate.proposalId}
                  className="flex items-start gap-3 rounded-lg border p-4"
                >
                  <input
                    type="checkbox"
                    className="mt-1"
                    value={candidate.proposalId}
                    {...register("proposalIds", {
                      validate: (value) =>
                        value.length > 0 ||
                        "Select at least one submitted proposal.",
                    })}
                  />
                  <span>
                    <span className="font-medium">
                      {candidate.vendorName} · {candidate.proposalCode}
                    </span>
                    <span className="mt-2 block">
                      {candidate.title} · {candidate.currencyCode}{" "}
                      {candidate.proposedValue}
                    </span>
                  </span>
                </label>
              ))}
              {errors.proposalIds?.message ? (
                <p role="alert" className="text-xs text-destructive">
                  {errors.proposalIds.message}
                </p>
              ) : null}
            </fieldset>
            <Field
              id="recommendedProposalId"
              label="Recommended vendor"
              required
              error={errors.recommendedProposalId?.message}
            >
              <select
                id="recommendedProposalId"
                className={inputClass}
                {...register("recommendedProposalId", {
                  required: "Select a recommended vendor.",
                })}
              >
                <option value="">Select from your shortlist</option>
                {candidateItems
                  .filter((item) => shortlisted.includes(item.proposalId))
                  .map((item) => (
                    <option key={item.proposalId} value={item.proposalId}>
                      {item.vendorName} · {item.proposalCode}
                    </option>
                  ))}
              </select>
            </Field>
            <Field
              id="businessJustification"
              label="Business justification"
              required
              error={errors.businessJustification?.message}
            >
              <textarea
                id="businessJustification"
                rows={6}
                className={`${inputClass} h-auto py-3`}
                {...register("businessJustification", {
                  required: "Explain the business justification.",
                  maxLength: {
                    value: 10000,
                    message: "Use at most 10,000 characters.",
                  },
                  validate: (value) =>
                    !!value.trim() || "Explain the business justification.",
                })}
              />
            </Field>
            <Field
              id="comparisonSummary"
              label="Factual comparison summary"
              required
              error={errors.comparisonSummary?.message}
            >
              <textarea
                id="comparisonSummary"
                rows={8}
                className={`${inputClass} h-auto py-3`}
                {...register("comparisonSummary", {
                  required: "Record your comparison summary.",
                  maxLength: {
                    value: 100000,
                    message: "Use at most 100,000 characters.",
                  },
                  validate: (value) =>
                    !!value.trim() || "Record your comparison summary.",
                })}
              />
            </Field>
            <Field
              id="budgetAmount"
              label="Approval budget amount"
              required
              error={errors.budgetAmount?.message}
            >
              <input
                id="budgetAmount"
                inputMode="decimal"
                className={inputClass}
                {...register("budgetAmount", {
                  required: "Enter the budget amount.",
                  validate: (value) =>
                    (/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(value) &&
                      /[1-9]/.test(value)) ||
                    "Enter a positive amount with at most two decimal places.",
                })}
              />
            </Field>
            <Field
              id="currencyCode"
              label="Budget currency code"
              required
              error={errors.currencyCode?.message}
            >
              <input
                id="currencyCode"
                placeholder="EUR"
                className={inputClass}
                {...register("currencyCode", {
                  required: "Enter a currency code.",
                  pattern: {
                    value: /^[A-Z]{3}$/,
                    message: "Use three uppercase letters, such as EUR.",
                  },
                })}
              />
            </Field>
            <Field
              id="departmentHeadId"
              label="Assigned Department Head"
              required
              error={errors.departmentHeadId?.message}
            >
              <select
                id="departmentHeadId"
                className={inputClass}
                {...register("departmentHeadId", {
                  required: "Select the department's authorized head.",
                })}
              >
                <option value="">Select Department Head</option>
                {approvers.data.data.departmentHeads.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="approval-priority" label="Approval priority">
              <select
                id="approval-priority"
                className={inputClass}
                {...register("priority")}
              >
                {["LOW", "NORMAL", "HIGH", "URGENT"].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              id="financeApproverId"
              label="Assigned Finance Approver"
              required
              error={errors.financeApproverId?.message}
            >
              <select
                id="financeApproverId"
                className={inputClass}
                {...register("financeApproverId", {
                  required: "Select an authorized Finance Approver.",
                })}
              >
                <option value="">Select Finance Approver</option>
                {approvers.data.data.financeApprovers.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </select>
            </Field>
            {!approvers.data.data.departmentHeads.length ||
            !approvers.data.data.financeApprovers.length ? (
              <p role="alert" className="rounded-lg border p-4">
                An eligible Department Head and Finance Approver are required.
                Ask your administrator to confirm current department and role
                assignments.
              </p>
            ) : null}
          </fieldset>
          <Button type="submit" disabled={busy || uncertain || !!confirmation}>
            Review and start approval
          </Button>
          <p className="text-xs text-muted-foreground">
            The first task goes to the assigned Department Head. Finance starts
            after business approval. Package evidence and decisions remain in
            workflow history.
          </p>
        </form>
      )}
      {confirmation ? (
        <Panel
          title="Confirm approval workflow"
          onClose={() => {
            if (!busy && !uncertain) {
              setConfirmation(null);
              request.current = null;
            }
          }}
        >
          <form
            className="space-y-6"
            onSubmit={(event) => {
              event.preventDefault();
              void start();
            }}
          >
            <p>
              Start the workflow with {confirmation.proposalIds.length}{" "}
              shortlisted proposal
              {confirmation.proposalIds.length === 1 ? "" : "s"} and budget{" "}
              {confirmation.currencyCode} {confirmation.budgetAmount}?
            </p>
            <p>
              Recommended vendor:{" "}
              <strong>
                {
                  candidateItems.find(
                    (item) =>
                      item.proposalId === confirmation.recommendedProposalId,
                  )?.vendorName
                }
              </strong>
            </p>
            <p>
              The human-authored recommendation and exact submitted evidence are
              pinned for this attempt. Changes after rejection require a new
              workflow attempt.
            </p>
            {uncertain ? (
              <p role="status">
                Creation confirmation was not received. Retry this exact request
                before making another recommendation.
              </p>
            ) : null}
            {error ? <ErrorNotice message={error} /> : null}
            <Button type="submit" disabled={busy}>
              {busy
                ? "Starting workflow…"
                : uncertain
                  ? "Retry workflow confirmation"
                  : "Confirm and start workflow"}
            </Button>
            {!uncertain ? (
              <Button
                type="button"
                className={secondaryClass}
                disabled={busy}
                onClick={() => {
                  setConfirmation(null);
                  request.current = null;
                }}
              >
                Return to recommendation
              </Button>
            ) : null}
          </form>
        </Panel>
      ) : null}
    </>
  );
}
