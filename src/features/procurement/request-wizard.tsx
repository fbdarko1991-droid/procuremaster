"use client";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import type { Identity } from "@/types/identity";
import type { Department, ProcurementDetail } from "@/types/procurement";
import { Button } from "@/components/ui/button";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { DocumentAttachments } from "@/features/documents/document-attachments";
import {
  api,
  PageHeader,
  Field,
  ErrorNotice,
  Skeleton,
  inputClass,
  secondaryClass,
} from "@/features/identity/ui";
import { draftPayload, submissionError, type DraftValues } from "./validation";
const steps = [
  "Business need",
  "Requirements",
  "Budget",
  "Attachments",
  "Review and submit",
];
const richFromPlain = (text: string) =>
  JSON.stringify({
    type: "doc",
    content: text.split("\n").map((line) => ({
      type: "paragraph",
      ...(line ? { content: [{ type: "text", text: line }] } : {}),
    })),
  });
export function RequestWizard({
  identity,
  draftId,
}: {
  identity: Identity;
  draftId?: string;
}) {
  const draft = useQuery({
    queryKey: ["procurement", draftId],
    queryFn: () => api<ProcurementDetail>(`procurements/${draftId}`),
    enabled: !!draftId,
  });
  const departments = useQuery({
    queryKey: ["departments"],
    queryFn: () => api<Department[]>("departments"),
  });
  if (departments.isPending || (draftId && draft.isPending))
    return <Skeleton />;
  if (departments.isError || draft.isError)
    return (
      <ErrorNotice
        message={
          departments.error?.message ??
          draft.error?.message ??
          "Unable to restore draft."
        }
      />
    );
  if (
    draft.data &&
    (draft.data.data.ownerId !== identity.user.id ||
      !["DRAFT", "CLARIFICATION_REQUIRED"].includes(
        draft.data.data.reviewStatus,
      ))
  )
    return (
      <ErrorNotice message="This request is no longer editable as a draft." />
    );
  return (
    <WizardForm
      key={draftId ?? "new"}
      identity={identity}
      initial={draft.data?.data}
      departments={departments.data?.data ?? []}
    />
  );
}
function WizardForm({
  identity,
  initial,
  departments,
}: {
  identity: Identity;
  initial?: ProcurementDetail;
  departments: Department[];
}) {
  const router = useRouter(),
    client = useQueryClient();
  const [record, setRecord] = useState(initial),
    [step, setStep] = useState(initial?.wizardStep ?? 1),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [richText, setRichText] = useState(
      initial?.descriptionRichText ?? richFromPlain(initial?.description ?? ""),
    );
  const revision = useRef(initial),
    key = useRef<string | null>(null),
    saving = useRef(false),
    blocked = useRef(false);
  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    control,
    formState: { errors, isDirty },
  } = useForm<DraftValues>({
    mode: "onChange",
    defaultValues: {
      title: initial?.title ?? "",
      description: initial?.description ?? "",
      businessJustification: initial?.businessJustification ?? "",
      departmentId: initial?.departmentId ?? "",
      estimatedBudget: initial?.estimatedBudget ?? "",
      requiredDeliveryDate: initial?.requiredDeliveryDate ?? "",
      requirementLines: initial?.requirements.join("\n") ?? "",
    },
  });
  async function save(nextStep = step) {
    if (saving.current || blocked.current) return undefined;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      key.current ??= crypto.randomUUID();
      const current = revision.current;
      const result = await api<ProcurementDetail>(
        current ? `procurements/${current.id}` : "procurements",
        {
          ...draftPayload(getValues(), nextStep),
          descriptionRichText: richText || null,
          ...(current
            ? { expectedRevision: current.revision }
            : { idempotencyKey: key.current }),
        },
        current ? "PUT" : "POST",
      );
      revision.current = result.data;
      setRecord(result.data);
      setNotice("Draft saved.");
      if (!current)
        window.history.replaceState(
          null,
          "",
          `/procurements/new?draft=${result.data.id}`,
        );
      await client.invalidateQueries({ queryKey: ["procurements"] });
      return result.data;
    } catch (e) {
      if (e instanceof Error) {
        setError(e.message);
        if ("status" in e && e.status === 409) blocked.current = true;
      }
      return undefined;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  const values = useWatch({ control });
  useEffect(() => {
    if (!isDirty) return;
    const timer = setTimeout(() => void saveRef.current(), 1500);
    return () => clearTimeout(timer);
  }, [values, richText, isDirty]);
  return (
    <>
      <PageHeader
        title={record ? `Edit ${record.code}` : "Create procurement request"}
        description="Save your business need and submit it to procurement for review."
        metadata={`Step ${step} of 5 · ${record?.reviewStatus === "CLARIFICATION_REQUIRED" ? "Clarification required" : "Draft"}`}
      />
      <ol aria-label="Request steps" className="mb-8 flex flex-wrap gap-4">
        {steps.map((name, i) => (
          <li
            key={name}
            className={`rounded-lg border px-4 py-3 ${step === i + 1 ? "bg-primary font-semibold" : "bg-white"}`}
            aria-current={step === i + 1 ? "step" : undefined}
          >
            {i + 1}. {name}
          </li>
        ))}
      </ol>
      <form
        className="max-w-[900px] space-y-6 rounded-xl border bg-white p-8"
        onSubmit={(event) =>
          void handleSubmit(async () => {
            const message = submissionError(getValues());
            if (message) {
              setError(message);
              return;
            }
            const saved = await save(5);
            if (!saved) return;
            setBusy(true);
            try {
              await api(`procurements/${saved.id}/actions`, {
                expectedRevision: saved.revision,
                action: "submit",
              });
              await client.invalidateQueries({ queryKey: ["procurements"] });
              router.push(`/procurements/${saved.id}`);
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Unable to submit request.",
              );
            } finally {
              setBusy(false);
            }
          })(event)
        }
      >
        {error ? (
          <ErrorNotice message={error} retry={() => window.location.reload()} />
        ) : null}
        {notice ? (
          <p role="status" className="text-xs text-muted-foreground">
            {notice}
          </p>
        ) : null}
        {step === 1 ? (
          <>
            <Field
              label="Request title"
              id="request-title"
              required
              error={errors.title?.message}
            >
              <input
                id="request-title"
                className={inputClass}
                {...register("title", {
                  maxLength: {
                    value: 255,
                    message: "Use no more than 255 characters.",
                  },
                })}
              />
            </Field>
            <Field label="Department" id="request-department" required>
              <select
                id="request-department"
                className={inputClass}
                {...register("departmentId")}
              >
                <option value="">Choose a department</option>
                {departments
                  .filter((d) => d.status === "ACTIVE")
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field
              label="Business justification"
              id="request-justification"
              required
            >
              <textarea
                id="request-justification"
                className={`${inputClass} h-32 py-4`}
                {...register("businessJustification")}
              />
            </Field>
          </>
        ) : null}
        {step === 2 ? (
          <>
            <Field
              label="Requirement description"
              id="request-description"
              required
            >
              <textarea
                id="request-description"
                className={`${inputClass} h-32 py-4`}
                {...register("description", {
                  onChange: (event) =>
                    setRichText(richFromPlain(event.target.value)),
                })}
              />
            </Field>
            <RichTextEditor
              label="Optional formatted description"
              value={richText}
              onChange={(value, plain) => {
                setRichText(value);
                setValue("description", plain, { shouldDirty: true });
              }}
            />
            <Field label="Requirement items (one per line)" id="request-items">
              <textarea
                id="request-items"
                className={`${inputClass} h-32 py-4`}
                {...register("requirementLines")}
              />
            </Field>
          </>
        ) : null}
        {step === 3 ? (
          <>
            <Field label="Estimated budget" id="request-budget" required>
              <input
                id="request-budget"
                inputMode="decimal"
                className={inputClass}
                {...register("estimatedBudget")}
              />
              <p className="text-xs text-muted-foreground">
                Enter a positive amount with up to two decimal places.
              </p>
            </Field>
            <Field
              label="Required delivery date"
              id="request-delivery"
              required
            >
              <input
                id="request-delivery"
                type="date"
                className={inputClass}
                {...register("requiredDeliveryDate")}
              />
            </Field>
          </>
        ) : null}
        {step === 4 ? (
          record ? (
            <DocumentAttachments
              identity={identity}
              entityType="PROCUREMENT_REQUEST"
              entityId={record.id}
              readOnly={
                record.ownerId !== identity.user.id ||
                !["DRAFT", "CLARIFICATION_REQUIRED"].includes(
                  record.reviewStatus,
                )
              }
            />
          ) : (
            <p>Save the draft to attach supporting documents.</p>
          )
        ) : null}
        {step === 5 ? (
          <div className="space-y-4">
            <h2 className="text-2xl font-semibold">Review your request</h2>
            <dl className="space-y-4">
              {[
                ["Title", values.title],
                [
                  "Department",
                  departments.find((d) => d.id === values.departmentId)?.name,
                ],
                ["Business justification", values.businessJustification],
                ["Description", values.description],
                ["Budget", values.estimatedBudget],
                ["Delivery date", values.requiredDeliveryDate],
                ["Requirement items", values.requirementLines],
              ].map(([name, value]) => (
                <div key={name}>
                  <dt className="text-xs text-muted-foreground">{name}</dt>
                  <dd className="whitespace-pre-wrap">
                    {value || "Not provided"}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-3 border-t pt-6">
          <Button
            className={secondaryClass}
            disabled={busy || step === 1}
            onClick={async () => {
              if (await save(step - 1)) setStep((s) => s - 1);
            }}
          >
            Previous step
          </Button>
          <Button
            className={secondaryClass}
            disabled={busy}
            onClick={() => void save()}
          >
            Save draft
          </Button>
          {step < 5 ? (
            <Button
              disabled={busy}
              onClick={async () => {
                if (await save(step + 1)) setStep((s) => s + 1);
              }}
            >
              Save and continue
            </Button>
          ) : (
            <Button type="submit" disabled={busy}>
              {record?.reviewStatus === "CLARIFICATION_REQUIRED"
                ? "Resubmit procurement request"
                : "Submit procurement request"}
            </Button>
          )}
        </div>
      </form>
    </>
  );
}
