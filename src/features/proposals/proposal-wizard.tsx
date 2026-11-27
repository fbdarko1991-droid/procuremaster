"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { DocumentsScreen } from "@/features/documents/documents-screen";
import {
  api,
  ApiRequestError,
  ErrorNotice,
  Field,
  inputClass,
  PageHeader,
  secondaryClass,
  Skeleton,
} from "@/features/identity/ui";
import type { VendorIdentity } from "@/types/vendor";
import type { ProposalDetail } from "@/types/proposals";
import { SaveQueue } from "./save-queue";
import { useClock } from "./use-clock";
import {
  proposalDraftPayload,
  proposalSubmissionError,
  validProposalAmount,
} from "./validation";
const steps = ["Summary", "Proposal files", "Pricing", "Compliance", "Review"];
type Values = {
  title: string;
  executiveSummary: string;
  proposedValue: string;
  currencyCode: string;
  submissionNotes: string;
  wizardStep: number;
};
export function ProposalWizard({
  identity,
  invitationId,
  proposalId,
}: {
  identity: VendorIdentity;
  invitationId?: string;
  proposalId?: string;
}) {
  const creation = useRef<string | null>(null);
  const query = useQuery({
    queryKey: ["proposal-wizard", proposalId, invitationId],
    queryFn: async () => {
      if (proposalId)
        return api<ProposalDetail>(`vendor/proposals/${proposalId}`);
      creation.current ??= crypto.randomUUID();
      return api<ProposalDetail>("vendor/proposals", {
        invitationId,
        idempotencyKey: creation.current,
      });
    },
    retry: false,
  });
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  return (
    <WizardForm
      key={query.data.data.id}
      initial={query.data.data}
      identity={identity}
    />
  );
}
function WizardForm({
  initial,
  identity,
}: {
  initial: ProposalDetail;
  identity: VendorIdentity;
}) {
  const now = useClock();
  const [pendingSubmission] = useState(() =>
    typeof window === "undefined"
      ? null
      : sessionStorage.getItem(`proposal-submit:${initial.id}`),
  );
  const router = useRouter(),
    cache = useQueryClient();
  const [record, setRecord] = useState(initial),
    [step, setStep] = useState(initial.draft?.wizardStep ?? 1),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(!!pendingSubmission),
    [blocked, setBlocked] = useState(false);
  const revision = useRef(initial.revision),
    submissionKey = useRef<string | null>(pendingSubmission),
    frozen = useRef(!!pendingSubmission),
    unsaved = useRef(false);
  const {
    register,
    getValues,
    subscribe,
    formState: { errors },
    trigger,
  } = useForm<Values>({
    mode: "onChange",
    defaultValues: {
      title: initial.draft?.title ?? "",
      executiveSummary: initial.draft?.executiveSummary ?? "",
      proposedValue: initial.draft?.proposedValue ?? "",
      currencyCode: initial.draft?.currencyCode ?? "",
      submissionNotes: initial.draft?.submissionNotes ?? "",
      wizardStep: initial.draft?.wizardStep ?? 1,
    },
  });
  const queue = useRef<SaveQueue<Values, ProposalDetail> | null>(null);
  useEffect(() => {
    queue.current = new SaveQueue(async (snapshot) => {
      const result = await api<ProposalDetail>(
        `vendor/proposals/${initial.id}`,
        {
          ...proposalDraftPayload(snapshot),
          expectedRevision: revision.current,
        },
        "PUT",
      );
      revision.current = result.data.revision;
      const fingerprint = (values: Values) =>
        JSON.stringify([
          values.title,
          values.executiveSummary,
          values.proposedValue,
          values.currencyCode,
          values.submissionNotes,
        ]);
      if (fingerprint(snapshot) === fingerprint(getValues()))
        unsaved.current = false;
      setRecord(result.data);
      setNotice(
        (snapshot.proposedValue &&
          !validProposalAmount(snapshot.proposedValue)) ||
          (snapshot.currencyCode && !/^[A-Z]{3}$/.test(snapshot.currencyCode))
          ? "Text saved. Finish valid pricing and currency to save those fields."
          : "Draft saved",
      );
      return result.data;
    });
  }, [initial.id, getValues]);
  const locked =
    record.locked ||
    ["WITHDRAWN", "SELECTED", "NOT_SHORTLISTED"].includes(record.status) ||
    new Date(record.deadline).getTime() <= now;
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (unsaved.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const unsubscribe = subscribe({
      formState: { values: true },
      callback: () => {
        unsaved.current = true;
        setNotice("Unsaved changes");
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!frozen.current && !locked)
            void queue
              .current!.save({ ...getValues(), wizardStep: step })
              .catch((e: Error) => {
                setError(e.message);
                setBlocked(true);
              });
        }, 800);
      },
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [subscribe, getValues, step, locked]);
  async function save(next = step) {
    setBusy(true);
    setError("");
    try {
      await queue.current!.save({ ...getValues(), wizardStep: next });
      setStep(next);
      await cache.invalidateQueries({ queryKey: ["proposals"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save draft.");
      setBlocked(true);
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (!uncertain) {
      const validation = proposalSubmissionError(getValues());
      if (validation) {
        setError(validation);
        return;
      }
    }
    if (!uncertain && !(await trigger())) return;
    frozen.current = true;
    setBusy(true);
    setError("");
    try {
      if (!submissionKey.current) {
        await queue.current!.save({ ...getValues(), wizardStep: 5 });
        await queue.current!.flush();
        submissionKey.current = crypto.randomUUID();
        sessionStorage.setItem(
          `proposal-submit:${initial.id}`,
          submissionKey.current,
        );
      }
      const result = await api<ProposalDetail>(
        `vendor/proposals/${initial.id}/submit`,
        {
          expectedRevision: revision.current,
          idempotencyKey: submissionKey.current,
        },
      );
      sessionStorage.removeItem(`proposal-submit:${initial.id}`);
      setRecord(result.data);
      await cache.invalidateQueries({ queryKey: ["proposals"] });
      router.push(`/vendor/proposals/${initial.id}`);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Submission confirmation was not received.",
      );
      if (
        submissionKey.current &&
        (!(e instanceof ApiRequestError) || e.status >= 500)
      ) {
        setUncertain(true);
      } else {
        sessionStorage.removeItem(`proposal-submit:${initial.id}`);
        submissionKey.current = null;
        frozen.current = false;
        setUncertain(false);
      }
    } finally {
      setBusy(false);
    }
  }
  const disabled = locked || uncertain || busy || blocked;
  return (
    <>
      <PageHeader
        title="Prepare proposal"
        description={`${record.rfpCode} · ${record.rfpTitle}`}
        metadata={`Published deadline: ${new Date(record.deadline).toLocaleString()}`}
      >
        <Link
          className="underline"
          href={`/vendor/proposals/${record.id}`}
          onClick={(event) => {
            if (!uncertain && !locked) {
              event.preventDefault();
              void save().then(() => {
                if (!unsaved.current)
                  router.push(`/vendor/proposals/${record.id}`);
              });
            }
          }}
        >
          View proposal
        </Link>
      </PageHeader>
      {locked ? (
        <p className="mb-6 rounded-lg border bg-white p-4">
          Proposal content is locked. Editing can reopen only after a published
          RFP deadline extension. Clarifications and withdrawal remain separate
          actions.
        </p>
      ) : null}
      {error ? <ErrorNotice message={error} /> : null}
      {blocked ? (
        <p className="my-4">
          Saving stopped to protect your draft. Copy any unsaved text before
          refreshing to restore the latest saved revision.
        </p>
      ) : null}
      {uncertain ? (
        <div role="status" className="my-6 rounded-lg border p-4">
          Submission confirmation is pending. Editing is paused. Retry
          confirmation with the same submission request.
          <Button disabled={busy} onClick={() => void submit()}>
            Retry submission confirmation
          </Button>
        </div>
      ) : null}
      <ol aria-label="Proposal steps" className="mb-8 flex flex-wrap gap-4">
        {steps.map((label, i) => (
          <li key={label}>
            <button
              type="button"
              aria-current={step === i + 1 ? "step" : undefined}
              disabled={disabled}
              onClick={() => void save(i + 1)}
              className={`rounded-lg border px-4 py-3 ${step === i + 1 ? "bg-primary font-semibold" : "bg-white"}`}
            >
              {i + 1}. {label}
            </button>
          </li>
        ))}
      </ol>
      <div className="space-y-6">
        <fieldset
          disabled={disabled}
          className="max-w-4xl space-y-6 rounded-xl border bg-white p-6"
        >
          <legend className="px-2 text-lg font-semibold">
            {steps[step - 1]}
          </legend>
          {step === 1 ? (
            <>
              <Field
                id="title"
                label="Proposal title"
                required
                error={errors.title?.message}
              >
                <input
                  id="title"
                  className={inputClass}
                  {...register("title", {
                    required: "Enter a proposal title.",
                    maxLength: {
                      value: 255,
                      message: "Use at most 255 characters.",
                    },
                  })}
                />
              </Field>
              <Field
                id="executiveSummary"
                label="Executive summary"
                required
                error={errors.executiveSummary?.message}
              >
                <textarea
                  id="executiveSummary"
                  rows={10}
                  className={`${inputClass} h-auto py-3`}
                  {...register("executiveSummary", {
                    required: "Enter an executive summary.",
                    maxLength: 100000,
                  })}
                />
              </Field>
            </>
          ) : null}
          {step === 2 ? (
            <p>
              Upload the main proposal document. Technical and supporting files
              are optional. Files are validated before they count toward
              submission.
            </p>
          ) : null}
          {step === 3 ? (
            <>
              <Field
                id="proposedValue"
                label="Total proposed value"
                required
                error={errors.proposedValue?.message}
              >
                <input
                  id="proposedValue"
                  inputMode="decimal"
                  className={inputClass}
                  {...register("proposedValue", {
                    required: "Enter pricing.",
                    validate: (value) =>
                      (/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(value) &&
                        Number(value) > 0) ||
                      "Enter a positive amount with at most two decimal places.",
                  })}
                />
              </Field>
              <Field
                id="currencyCode"
                label="Currency code"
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
            </>
          ) : null}
          {step === 4 ? (
            <>
              <p>
                Company compliance documents are required. Completeness reflects
                validated stored files.
              </p>
              <p>
                {identity.company.legalName} · Profile{" "}
                {identity.onboardingComplete
                  ? "complete"
                  : "requires attention"}
              </p>
              <Link className="underline" href="/vendor/profile">
                Review company profile
              </Link>
            </>
          ) : null}
          {step === 5 ? (
            <>
              <dl className="space-y-4">
                <div>
                  <dt className="text-muted-foreground">Title</dt>
                  <dd>{getValues("title") || "Missing"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Executive summary</dt>
                  <dd className="whitespace-pre-wrap">
                    {getValues("executiveSummary") || "Missing"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Pricing</dt>
                  <dd>
                    {getValues("currencyCode")}{" "}
                    {getValues("proposedValue") || "Missing"}
                  </dd>
                </div>
              </dl>
              <Field id="submissionNotes" label="Submission / change notes">
                <textarea
                  id="submissionNotes"
                  rows={4}
                  className={`${inputClass} h-auto py-3`}
                  {...register("submissionNotes", { maxLength: 10000 })}
                />
              </Field>
              <p>
                Submitting publishes an immutable package. Later draft edits
                remain private until you explicitly submit an updated version.
              </p>
            </>
          ) : null}
        </fieldset>
        {step === 2
          ? (["PROPOSAL", "TECHNICAL", "SUPPORTING"] as const).map((role) => (
              <DocumentsScreen
                key={role}
                apiPrefix={`vendor/proposals/${record.id}/documents`}
                uploadRole={role}
                documentRole={role}
                title={`${role.charAt(0)}${role.slice(1).toLowerCase()} files`}
                capabilities={{
                  upload: !disabled,
                  version: !disabled,
                  download: true,
                }}
                readOnly={disabled}
              />
            ))
          : null}
        {step === 3 ? (
          <DocumentsScreen
            apiPrefix={`vendor/proposals/${record.id}/documents`}
            uploadRole="PRICING"
            documentRole="PRICING"
            title="Pricing files"
            capabilities={{
              upload: !disabled,
              version: !disabled,
              download: true,
            }}
            readOnly={disabled}
          />
        ) : null}
        {step === 4 ? (
          <DocumentsScreen
            apiPrefix="vendor/documents"
            entityType="COMPLIANCE_DOCUMENT"
            title="Company compliance documents"
            capabilities={{
              upload: !disabled,
              version: !disabled,
              download: true,
            }}
            readOnly={disabled}
          />
        ) : null}
        {step === 5 ? (
          <div className="rounded-xl border bg-white p-6">
            <h2 className="mb-4 text-xl font-semibold">
              Stored submission completeness
            </h2>
            <ul className="space-y-2">
              {Object.entries({
                "Executive summary": record.completeness.executiveSummary,
                Pricing: record.completeness.pricing,
                "Proposal document": record.completeness.proposalDocument,
                "Company compliance": record.completeness.compliance,
              }).map(([label, complete]) => (
                <li key={label}>
                  {complete ? "Complete" : "Missing"} · {label}
                </li>
              ))}
            </ul>
            <Button
              className={`${secondaryClass} mt-4`}
              disabled={disabled}
              onClick={() => void save()}
            >
              Refresh completeness and save
            </Button>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-4">
          <Button
            className={secondaryClass}
            disabled={disabled}
            onClick={() => void save()}
          >
            Save draft
          </Button>
          {step > 1 ? (
            <Button
              className={secondaryClass}
              disabled={disabled}
              onClick={() => void save(step - 1)}
            >
              Previous step
            </Button>
          ) : null}
          {step < 5 ? (
            <Button disabled={disabled} onClick={() => void save(step + 1)}>
              Save and continue
            </Button>
          ) : (
            <Button
              disabled={disabled || !identity.onboardingComplete}
              onClick={() => void submit()}
            >
              Submit proposal{record.currentVersionNumber ? " update" : ""}
            </Button>
          )}
          <span role="status" className="text-xs text-muted-foreground">
            {busy ? "Saving…" : notice}
          </span>
        </div>
      </div>
    </>
  );
}
