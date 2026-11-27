"use client";
import { RecordCommunication } from "@/features/communication/record-communication";
import { useCommunicationTab } from "@/features/communication/model";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import type { Identity } from "@/types/identity";
import type { ProcurementDetail, RfpDetail } from "@/types/procurement";
import { Button } from "@/components/ui/button";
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
export function RequestDetail({
  identity,
  id,
}: {
  identity: Identity;
  id: string;
}) {
  const client = useQueryClient(),
    router = useRouter();
  const [tab, setTab] = useCommunicationTab(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [amending, setAmending] = useState(false);
  const { register, handleSubmit, getValues } = useForm<{ comment: string }>({
    defaultValues: { comment: "" },
  });
  const q = useQuery({
    queryKey: ["procurement", id],
    queryFn: () => api<ProcurementDetail>(`procurements/${id}`),
  });
  async function mutate(path: string, body: unknown) {
    setError("");
    setBusy(true);
    try {
      const result = await api<ProcurementDetail>(path, body);
      client.setQueryData(["procurement", id], result);
      await client.invalidateQueries({ queryKey: ["procurements"] });
      await client.invalidateQueries({ queryKey: ["procurement-dashboard"] });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update request.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  if (q.isPending) return <Skeleton />;
  if (q.isError)
    return (
      <ErrorNotice message={q.error.message} retry={() => void q.refetch()} />
    );
  const r = q.data.data;
  const owner = r.ownerId === identity.user.id,
    review = identity.permissions.includes("procurements.review"),
    editable =
      owner && ["DRAFT", "CLARIFICATION_REQUIRED"].includes(r.reviewStatus),
    reviewable =
      review && ["SUBMITTED", "UNDER_REVIEW"].includes(r.reviewStatus);
  async function transition(action: string) {
    const comment = getValues("comment").trim();
    if (["reject", "clarify"].includes(action) && !comment) {
      setError("Enter a reason before requesting clarification or rejecting.");
      return;
    }
    await mutate(`procurements/${id}/actions`, {
      expectedRevision: r.revision,
      action,
      ...(comment ? { comment } : {}),
    });
  }
  return (
    <>
      <PageHeader
        title={r.title || "Untitled draft"}
        description={`${r.code} · ${r.departmentName ?? "Department not selected"}`}
        metadata={`${r.reviewStatus.toLowerCase().replaceAll("_", " ")} · Owner: ${r.ownerName}`}
      >
        {editable ? (
          <Link
            className="font-medium underline"
            href={`/procurements/new?draft=${id}`}
          >
            Continue editing
          </Link>
        ) : null}
      </PageHeader>
      {error ? (
        <div className="mb-6">
          <ErrorNotice message={error} retry={() => void q.refetch()} />
        </div>
      ) : null}
      <div
        role="tablist"
        aria-label="Request detail"
        className="mb-6 flex flex-wrap gap-3 border-b pb-4"
      >
        {["Overview", "Documents", "Timeline", "Messages", "Amendments"].map(
          (t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-4 py-3 ${tab === t ? "bg-primary font-medium" : "bg-white"}`}
            >
              {t}
            </button>
          ),
        )}
      </div>
      <div role="tabpanel" aria-label={tab} className="space-y-6">
        {tab === "Overview" ? (
          <>
            <dl className="space-y-4">
              {[
                ["Business justification", r.businessJustification],
                ["Requirements", r.description],
                ["Estimated budget", r.estimatedBudget],
                ["Required delivery date", r.requiredDeliveryDate],
                ["Lifecycle", `${r.status} · ${r.stage}`],
              ].map(([name, value]) => (
                <div key={name}>
                  <dt className="text-xs text-muted-foreground">{name}</dt>
                  <dd className="whitespace-pre-wrap">
                    {value || "Not provided"}
                  </dd>
                </div>
              ))}
            </dl>
            {r.requirements.length ? (
              <ul className="list-disc space-y-2 pl-6">
                {r.requirements.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            ) : null}
            {reviewable ? (
              <form
                className="space-y-4 rounded-xl border p-6"
                onSubmit={handleSubmit(() => transition("approve"))}
              >
                <Field
                  label="Review comment / decision reason"
                  id="review-comment"
                >
                  <textarea
                    id="review-comment"
                    className={`${inputClass} h-32 py-4`}
                    {...register("comment")}
                  />
                </Field>
                <div className="flex flex-wrap gap-3">
                  {r.reviewStatus === "SUBMITTED" ? (
                    <Button
                      className={secondaryClass}
                      disabled={busy}
                      onClick={() => void transition("start_review")}
                    >
                      Start review
                    </Button>
                  ) : null}
                  <Button type="submit" disabled={busy}>
                    Approve for RFP
                  </Button>
                  <Button
                    className={secondaryClass}
                    disabled={busy}
                    onClick={() => void transition("clarify")}
                  >
                    Request clarification
                  </Button>
                  <Button
                    className="bg-destructive text-white"
                    disabled={busy}
                    onClick={() => void transition("reject")}
                  >
                    Reject request
                  </Button>
                </div>
              </form>
            ) : null}
            {r.rfpId ? (
              <Link href={`/rfps/${r.rfpId}`} className="font-medium underline">
                Open RFP
              </Link>
            ) : review && r.reviewStatus === "APPROVED" ? (
              <Button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    const result = await api<RfpDetail>("rfps", {
                      procurementRequestId: id,
                    });
                    router.push(`/rfps/${result.data.id}`);
                  } catch (e) {
                    setError(
                      e instanceof Error ? e.message : "Unable to create RFP.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Create RFP
              </Button>
            ) : null}
            {r.rfpId && identity.permissions.includes("approvals.manage") ? (
              <Link
                href={`/approvals/new?procurementId=${id}`}
                className="font-medium underline"
              >
                Prepare approval recommendation
              </Link>
            ) : null}
            {(owner && ["DRAFT", "REJECTED"].includes(r.reviewStatus)) ||
            (review &&
              !r.rfpId &&
              [
                "SUBMITTED",
                "UNDER_REVIEW",
                "CLARIFICATION_REQUIRED",
                "APPROVED",
                "REJECTED",
              ].includes(r.reviewStatus)) ? (
              <Button
                className={secondaryClass}
                disabled={busy}
                onClick={() => void transition("archive")}
              >
                Archive request
              </Button>
            ) : null}
          </>
        ) : null}
        {tab === "Documents" ? (
          <DocumentAttachments
            identity={identity}
            entityType="PROCUREMENT_REQUEST"
            entityId={id}
            readOnly={!editable}
          />
        ) : null}
        {tab === "Timeline" ? (
          <ol className="space-y-4">
            {r.timeline.length ? (
              r.timeline.map((event) => (
                <li key={event.id} className="rounded-lg border p-4">
                  <p className="text-xs text-muted-foreground">
                    {new Date(event.createdAt).toLocaleString()} ·{" "}
                    {event.actorName}
                  </p>
                  <p className="mt-2 font-medium">
                    {event.type.replaceAll("_", " ")}
                  </p>
                  <p className="mt-2 whitespace-pre-wrap">
                    {event.description}
                  </p>
                </li>
              ))
            ) : (
              <li>No events recorded yet.</li>
            )}
          </ol>
        ) : null}
        {tab === "Messages" ? (
          <RecordCommunication entityType="PROCUREMENT_REQUEST" entityId={id} />
        ) : null}
        {tab === "Amendments" ? (
          <>
            {owner &&
            identity.permissions.includes("procurements.amend") &&
            ![
              "DRAFT",
              "CLARIFICATION_REQUIRED",
              "REJECTED",
              "ARCHIVED",
            ].includes(r.reviewStatus) ? (
              <Button onClick={() => setAmending((v) => !v)}>
                {amending ? "Cancel amendment" : "Request amendment"}
              </Button>
            ) : null}
            {amending ? (
              <AmendmentForm
                request={r}
                onSave={async (body) => {
                  if (await mutate(`procurements/${id}/amendments`, body))
                    setAmending(false);
                }}
              />
            ) : null}
            {r.amendments.length ? (
              r.amendments.map((a) => (
                <div key={a.id} className="space-y-3 rounded-lg border p-4">
                  <h3 className="font-semibold">
                    Amendment {a.number} · {a.status}
                  </h3>
                  <p>{a.reason}</p>
                  <p>{a.summary}</p>
                  {a.changes ? (
                    <dl className="space-y-2">
                      {Object.entries(a.changes).map(([k, v]) => (
                        <div key={k}>
                          <dt className="text-xs text-muted-foreground">{k}</dt>
                          <dd className="whitespace-pre-wrap">
                            {Array.isArray(v)
                              ? v.join("\n")
                              : (v ?? "Not provided")}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {new Date(a.createdAt).toLocaleString()}
                  </p>
                  {a.decisionComment ? <p>{a.decisionComment}</p> : null}
                  {review && a.status === "PENDING" ? (
                    <div className="space-y-3">
                      <label className="block text-sm">
                        Decision comment
                        <textarea
                          className={`${inputClass} mt-2 h-24 py-4`}
                          {...register("comment")}
                        />
                      </label>
                      <div className="flex gap-3">
                        <Button
                          disabled={busy}
                          onClick={() =>
                            void mutate(
                              `procurements/${id}/amendments/${a.id}/decision`,
                              {
                                expectedRevision: r.revision,
                                approve: true,
                                comment: getValues("comment") || undefined,
                              },
                            )
                          }
                        >
                          Approve amendment
                        </Button>
                        <Button
                          className={secondaryClass}
                          disabled={busy}
                          onClick={() =>
                            void mutate(
                              `procurements/${id}/amendments/${a.id}/decision`,
                              {
                                expectedRevision: r.revision,
                                approve: false,
                                comment: getValues("comment") || undefined,
                              },
                            )
                          }
                        >
                          Reject amendment
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ))
            ) : (
              <p>No amendments submitted.</p>
            )}
          </>
        ) : null}
      </div>
    </>
  );
}
function AmendmentForm({
  request,
  onSave,
}: {
  request: ProcurementDetail;
  onSave: (body: unknown) => Promise<void>;
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<{
    reason: string;
    summary: string;
    title: string;
    description: string;
    businessJustification: string;
    estimatedBudget: string;
    requiredDeliveryDate: string;
    requirements: string;
  }>({
    mode: "onChange",
    defaultValues: {
      reason: "",
      summary: "",
      title: request.title,
      description: request.description,
      businessJustification: request.businessJustification,
      estimatedBudget: request.estimatedBudget ?? "",
      requiredDeliveryDate: request.requiredDeliveryDate ?? "",
      requirements: request.requirements.join("\n"),
    },
  });
  return (
    <form
      className="max-w-[900px] space-y-4 rounded-xl border p-6"
      onSubmit={handleSubmit(async (v) => {
        await onSave({
          expectedRevision: request.revision,
          idempotencyKey,
          reason: v.reason,
          summary: v.summary,
          changes: {
            title: v.title,
            description: v.description,
            descriptionRichText: null,
            businessJustification: v.businessJustification,
            estimatedBudget: v.estimatedBudget || null,
            requiredDeliveryDate: v.requiredDeliveryDate || null,
            requirements: v.requirements
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean),
          },
        });
      })}
    >
      <Field
        label="Reason for amendment"
        id="amend-reason"
        required
        error={errors.reason?.message}
      >
        <textarea
          id="amend-reason"
          className={`${inputClass} h-24 py-4`}
          {...register("reason", { required: "Enter a reason." })}
        />
      </Field>
      <Field
        label="Change summary"
        id="amend-summary"
        required
        error={errors.summary?.message}
      >
        <input
          id="amend-summary"
          className={inputClass}
          {...register("summary", {
            required: "Describe your proposed changes.",
          })}
        />
      </Field>
      {(
        [
          "title",
          "description",
          "businessJustification",
          "estimatedBudget",
          "requiredDeliveryDate",
          "requirements",
        ] as const
      ).map((name) => (
        <Field
          key={name}
          id={`amend-${name}`}
          label={`Proposed ${name.replace(/([A-Z])/g, " $1").toLowerCase()}`}
        >
          <textarea
            id={`amend-${name}`}
            className={`${inputClass} h-24 py-4`}
            {...register(name)}
          />
        </Field>
      ))}
      <Button type="submit" disabled={isSubmitting}>
        Submit amendment for review
      </Button>
    </form>
  );
}
