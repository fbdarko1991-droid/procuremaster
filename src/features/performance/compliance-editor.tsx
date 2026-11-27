"use client";
import { useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  api,
  ApiRequestError,
  ErrorNotice,
  Field,
  inputClass,
  Skeleton,
} from "@/features/identity/ui";
import { performanceComplianceSchema } from "@/schemas/performance";
import type { DocumentSummary, DocumentVersion } from "@/types/documents";
import type { PerformanceProfile } from "@/types/performance";
type Requirement = PerformanceProfile["compliance"][number];
type Values = {
  name: string;
  documentId: string;
  versionId: string;
  validFrom: string;
  expiresAt: string;
  verified: boolean;
  reason: string;
};
export function ComplianceEditor({
  contractId,
  requirement,
  onSaved,
}: {
  contractId: string;
  requirement?: Requirement;
  onSaved: () => void;
}) {
  const cache = useQueryClient(),
    recorded = useRef<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<Values>({
    mode: "onChange",
    defaultValues: {
      name: requirement?.name ?? "",
      documentId: requirement?.documentId ?? "",
      versionId: requirement?.versionId ?? "",
      validFrom: requirement?.validFrom ?? "",
      expiresAt: requirement?.expiresAt ?? "",
      verified: requirement?.verified ?? false,
      reason: "",
    },
  });
  const [documentId, versionId, validFrom, expiresAt] = useWatch({
    control,
    name: ["documentId", "versionId", "validFrom", "expiresAt"],
  });
  const docs = useQuery({
    queryKey: ["performance", "compliance-documents", contractId],
    queryFn: () =>
      api<DocumentSummary[]>(
        `performance/contracts/${contractId}/compliance-documents`,
      ),
  });
  const versions = useQuery({
    queryKey: ["performance", "compliance-versions", contractId, documentId],
    queryFn: () =>
      api<DocumentVersion[]>(
        `performance/contracts/${contractId}/documents/${documentId}/versions`,
      ),
    enabled: !!documentId,
  });
  async function send(values?: Values) {
    setError("");
    setBusy(true);
    try {
      if (!recorded.current) {
        const parsed = performanceComplianceSchema.parse({
          contractId,
          ...(requirement
            ? { id: requirement.id, expectedRevision: requirement.revision }
            : {}),
          name: values!.name,
          verified: values!.verified,
          reason: values!.reason,
          ...(values!.documentId
            ? { documentId: values!.documentId, versionId: values!.versionId }
            : {}),
          ...(values!.validFrom ? { validFrom: values!.validFrom } : {}),
          ...(values!.expiresAt ? { expiresAt: values!.expiresAt } : {}),
          idempotencyKey: crypto.randomUUID(),
        });
        recorded.current = parsed;
      }
      await api("performance/compliance", recorded.current);
      recorded.current = null;
      setUncertain(false);
      await cache.invalidateQueries({ queryKey: ["performance"] });
      onSaved();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to confirm evidence change.",
      );
      if (!(e instanceof ApiRequestError) || e.status >= 500) {
        if (recorded.current) setUncertain(true);
      } else {
        recorded.current = null;
        setUncertain(false);
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="max-w-4xl space-y-6"
      noValidate
      onSubmit={(e) => {
        if (uncertain) {
          e.preventDefault();
          void send();
        } else void handleSubmit((v) => send(v))(e);
      }}
    >
      <h3 className="text-lg font-semibold">
        {requirement
          ? "Update compliance requirement"
          : "Add compliance requirement"}
      </h3>
      <p className="text-sm text-muted-foreground">
        Register an actual contractual obligation. Leave evidence empty to
        record a missing requirement. Verification requires a specific vendor
        compliance file version; validity and expiry affect the current preview.
      </p>
      {error ? <ErrorNotice message={error} /> : null}
      {uncertain ? (
        <p role="status">
          Outcome unconfirmed. Retry the recorded request before changing this
          evidence.
        </p>
      ) : null}
      <fieldset disabled={busy || uncertain} className="space-y-6">
        <Field
          id="compliance-name"
          label="Required document or obligation"
          required
          error={errors.name?.message}
        >
          <input
            id="compliance-name"
            className={inputClass}
            {...register("name", {
              required: "Enter a requirement.",
              maxLength: 255,
            })}
          />
        </Field>
        {docs.isPending ? (
          <Skeleton />
        ) : docs.isError ? (
          <ErrorNotice
            message={docs.error.message}
            retry={() => void docs.refetch()}
          />
        ) : (
          <Field id="compliance-document" label="Compliance document">
            <select
              id="compliance-document"
              className={inputClass}
              {...register("documentId", {
                onChange: () => {
                  setValue("versionId", "");
                  setValue("verified", false);
                },
              })}
            >
              <option value="">Missing document evidence</option>
              {docs.data.data.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} · {d.fileName}
                </option>
              ))}
            </select>
          </Field>
        )}
        {documentId ? (
          <>
            {versions.isPending ? (
              <Skeleton />
            ) : versions.isError ? (
              <ErrorNotice
                message={versions.error.message}
                retry={() => void versions.refetch()}
              />
            ) : (
              <Field
                id="compliance-version"
                label="Exact evidence version"
                required
                error={errors.versionId?.message}
              >
                <select
                  id="compliance-version"
                  className={inputClass}
                  {...register("versionId", {
                    validate: (v) =>
                      !documentId || !!v || "Choose an evidence version.",
                  })}
                >
                  <option value="">Choose a version</option>
                  {versions.data.data.map((v) => (
                    <option key={v.id} value={v.id}>
                      Version {v.versionNumber} · {v.fileName} ·{" "}
                      {v.uploadedAt.slice(0, 10)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </>
        ) : null}
        <Field id="compliance-valid-from" label="Valid from">
          <input
            id="compliance-valid-from"
            className={inputClass}
            type="date"
            {...register("validFrom")}
          />
        </Field>
        <Field
          id="compliance-expires"
          label="Expires on"
          error={errors.expiresAt?.message}
        >
          <input
            id="compliance-expires"
            className={inputClass}
            type="date"
            {...register("expiresAt", {
              validate: (v) =>
                !v ||
                !validFrom ||
                v >= validFrom ||
                "Expiry cannot precede validity.",
            })}
          />
        </Field>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            {...register("verified", {
              validate: (v) => {
                if (!v) return true;
                if (!documentId || !versionId)
                  return "Choose document evidence before verifying.";
                if (!validFrom || !expiresAt)
                  return "Enter validity and expiry dates before verifying.";
                return true;
              },
            })}
          />
          I verified this exact evidence version
        </label>
        {errors.verified?.message ? (
          <p role="alert">{errors.verified.message}</p>
        ) : null}
        <Field
          id="compliance-reason"
          label="Reason for evidence change"
          required
          error={errors.reason?.message}
        >
          <textarea
            id="compliance-reason"
            rows={4}
            className={`${inputClass} h-auto py-3`}
            {...register("reason", {
              required: "Enter a reason.",
              validate: (v) => !!v.trim() || "Enter a reason.",
              maxLength: 10000,
            })}
          />
        </Field>
      </fieldset>
      <Button type="submit" disabled={busy}>
        {busy
          ? "Recording…"
          : uncertain
            ? "Retry recorded request"
            : "Save compliance requirement"}
      </Button>
    </form>
  );
}
