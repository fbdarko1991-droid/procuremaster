"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  api,
  ErrorNotice,
  Field,
  inputClass,
  Panel,
} from "@/features/identity/ui";
import { DocumentPreview } from "@/features/documents/preview-document";
import { ActionForm, Status, surface } from "@/features/operations/ui";
import {
  extractionDataSchema,
  complianceDataSchema,
  recommendationDataSchema,
  comparisonDataSchema,
  scoringDataSchema,
} from "@/schemas/intelligence";
import type { AiJobDetail, AiResult, AiSource } from "@/types/intelligence";

export function Sources({
  sources,
  job,
}: {
  sources: AiSource[];
  job: AiJobDetail;
}) {
  const [selected, setSelected] = useState<AiSource | null>(null);
  const document = job.documents.find(
    (d) => d.id === selected?.documentId && d.versionId === selected?.versionId,
  );
  return (
    <>
      <ul className="mt-4 space-y-4">
        {sources.map((s, i) => (
          <li
            key={`${s.documentId}:${s.versionId}:${s.locator}:${i}`}
            className="rounded-lg border p-4"
          >
            <p className="text-xs font-medium">
              {s.verified
                ? "Mechanically verified source"
                : "Model-reported citation · verify against the original"}
            </p>
            <blockquote className="my-2 whitespace-pre-wrap">
              {s.quote}
            </blockquote>
            <button
              type="button"
              className="text-left underline"
              onClick={() => setSelected(s)}
            >
              {job.documents.find(
                (d) => d.id === s.documentId && d.versionId === s.versionId,
              )?.fileName ?? "Pinned source"}{" "}
              · {s.locator}
            </button>
          </li>
        ))}
      </ul>
      {selected ? (
        <Panel title="Pinned source preview" onClose={() => setSelected(null)}>
          <p className="mb-4">
            {selected.locator} ·{" "}
            {selected.verified
              ? "Mechanically verified"
              : "Model-reported; human verification required"}
          </p>
          {document ? (
            <DocumentPreview
              url={`/api/v1/ai/jobs/${job.id}/documents/${selected.documentId}/content?${new URLSearchParams({ versionId: selected.versionId })}`}
              mimeType={document.mimeType}
              fileName={document.fileName}
            />
          ) : (
            <ErrorNotice message="The source is not in this job's pinned document set." />
          )}
        </Panel>
      ) : null}
    </>
  );
}
export function ResultCard({
  result: r,
  job,
  canReview,
}: {
  result: AiResult;
  job: AiJobDetail;
  canReview: boolean;
}) {
  const [override, setOverride] = useState(false);
  const extraction = extractionDataSchema.safeParse(r.data),
    compliance = complianceDataSchema.safeParse(r.data),
    recommendation = recommendationDataSchema.safeParse(r.data),
    comparison = comparisonDataSchema.safeParse(r.data),
    scoring = scoringDataSchema.safeParse(r.data);
  return (
    <article className="space-y-6 rounded-xl border border-ai-accent/60 bg-white p-6">
      <header className="flex flex-wrap justify-between gap-4">
        <h2 className="text-lg font-semibold">
          {r.type.replaceAll("_", " ")} · version {r.version}
        </h2>
        <Status value={r.reviewStatus} />
      </header>
      <p className="rounded-lg bg-ai-accent/20 p-4 font-semibold">
        {r.confidence}% confidence
        {r.stale ? " · Stale result; dependent evidence has changed" : ""}
      </p>
      <p className="whitespace-pre-wrap">{r.summary}</p>
      {extraction.success ? (
        <>
          <h3 className="font-semibold">Extracted fields</h3>
          {extraction.data.fields.map((f) => (
            <section key={f.key} className="rounded-lg border p-4">
              <h4 className="font-medium">{f.label}</h4>
              <p className="mt-2 whitespace-pre-wrap">
                {f.value ?? "Missing information"}
              </p>
              <p className="mt-2 text-xs">{f.confidence}% confidence</p>
              <Sources sources={f.sources} job={job} />
            </section>
          ))}
          <Items
            title="Missing information"
            values={extraction.data.missingInformation}
          />
          <Items title="Risks" values={extraction.data.risks} />
        </>
      ) : compliance.success ? (
        <>
          <p>
            {compliance.data.status.replaceAll("_", " ")} · Compliance score{" "}
            {compliance.data.score}/100
          </p>
          <Items title="Risks" values={compliance.data.risks} />
          <Items
            title="Missing documents"
            values={compliance.data.missingDocuments}
          />
          <Sources sources={compliance.data.sources} job={job} />
        </>
      ) : recommendation.success ? (
        <>
          <h3 className="font-semibold">Recommendation reasoning</h3>
          <p className="whitespace-pre-wrap">{recommendation.data.reasoning}</p>
          <Items title="Strengths" values={recommendation.data.strengths} />
          <Items title="Risks" values={recommendation.data.risks} />
        </>
      ) : comparison.success ? (
        <>
          <h3 className="font-semibold">Executive summary</h3>
          <p className="whitespace-pre-wrap">
            {comparison.data.executiveSummary}
          </p>
          <p className="whitespace-pre-wrap">{comparison.data.narrative}</p>
        </>
      ) : scoring.success ? (
        <>
          {scoring.data.vendors.map((v) => (
            <section key={v.proposalId} className={surface}>
              <h3 className="font-semibold">
                Proposal {v.proposalId} · {v.confidence}% confidence
              </h3>
              {v.components.map((c) => (
                <div key={c.criterionId}>
                  <p>
                    Criterion {c.criterionId} · {c.score}/100
                  </p>
                  <p>{c.explanation}</p>
                  <Sources sources={c.sources} job={job} />
                </div>
              ))}
              <Items title="Strengths" values={v.strengths} />
              <Items title="Weaknesses" values={v.weaknesses} />
            </section>
          ))}
          <p>Weighted totals and ranks are available on the evaluation.</p>
        </>
      ) : (
        <p>
          The original output is retained. Review this job in its originating
          workflow.
        </p>
      )}
      {canReview && !r.stale ? (
        <div className="space-y-6 border-t pt-6">
          {r.reviewStatus === "PENDING" ? (
            <ActionForm
              title="Accept reviewed result"
              path={`ai/results/${r.id}/review`}
              base={{ expectedRevision: r.revision, action: "ACCEPT" }}
            >
              <p>
                Confirm that you have reviewed this output and its pinned source
                evidence.
              </p>
            </ActionForm>
          ) : null}
          {extraction.success ||
          compliance.success ||
          recommendation.success ||
          comparison.success ? (
            <Button
              type="button"
              className="border bg-white text-foreground"
              onClick={() => setOverride(!override)}
            >
              Correct result with a reason
            </Button>
          ) : null}
          {scoring.success ? (
            <p>
              Use the evaluation scorecard to record a reasoned human score
              correction.
            </p>
          ) : null}
          {override ? (
            <OverrideForm
              key={`${r.id}:${r.revision}`}
              result={r}
              onSuccess={() => setOverride(false)}
            />
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
export function Items({ title, values }: { title: string; values: string[] }) {
  return (
    <section>
      <h3 className="font-semibold">{title}</h3>
      {values.length ? (
        <ul className="mt-2 list-disc space-y-2 pl-6">
          {values.map((v, i) => (
            <li key={i}>{v}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-muted-foreground">None reported.</p>
      )}
    </section>
  );
}

function OverrideForm({
  result,
  onSuccess,
}: {
  result: AiResult;
  onSuccess: () => void;
}) {
  const extraction = extractionDataSchema.safeParse(result.data),
    compliance = complianceDataSchema.safeParse(result.data),
    recommendation = recommendationDataSchema.safeParse(result.data),
    comparison = comparisonDataSchema.safeParse(result.data);
  const defaults: Record<string, string> = {
    reason: "",
    summary: result.summary,
  };
  if (extraction.success) {
    extraction.data.fields.forEach(
      (f, i) => (defaults[`field_${i}`] = f.value ?? ""),
    );
    defaults.missing = extraction.data.missingInformation.join("\n");
    defaults.risks = extraction.data.risks.join("\n");
  }
  if (compliance.success) {
    defaults.status = compliance.data.status;
    defaults.score = String(compliance.data.score);
    defaults.risks = compliance.data.risks.join("\n");
    defaults.missing = compliance.data.missingDocuments.join("\n");
  }
  if (recommendation.success) {
    defaults.reasoning = recommendation.data.reasoning;
    defaults.strengths = recommendation.data.strengths.join("\n");
    defaults.risks = recommendation.data.risks.join("\n");
  }
  if (comparison.success) {
    defaults.executiveSummary = comparison.data.executiveSummary;
    defaults.narrative = comparison.data.narrative;
  }
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Record<string, string>>({
    mode: "onChange",
    defaultValues: defaults,
  });
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lines = (v: string | undefined) =>
    (v ?? "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
  async function save(v: Record<string, string>) {
    setBusy(true);
    setError("");
    let data: Record<string, unknown> = {};
    if (extraction.success)
      data = {
        ...extraction.data,
        fields: extraction.data.fields.map((f, i) => ({
          ...f,
          value: v[`field_${i}`]?.trim() || null,
        })),
        missingInformation: lines(v.missing),
        risks: lines(v.risks),
      };
    else if (compliance.success)
      data = {
        ...compliance.data,
        status: v.status,
        score: Number(v.score),
        risks: lines(v.risks),
        missingDocuments: lines(v.missing),
      };
    else if (recommendation.success)
      data = {
        ...recommendation.data,
        reasoning: v.reasoning,
        strengths: lines(v.strengths),
        risks: lines(v.risks),
      };
    else if (comparison.success)
      data = { executiveSummary: v.executiveSummary, narrative: v.narrative };
    try {
      await api(`ai/results/${result.id}/review`, {
        expectedRevision: result.revision,
        action: "OVERRIDE",
        reason: v.reason,
        summary: v.summary,
        data,
      });
      await cache.invalidateQueries();
      onSuccess();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to record correction. Refresh the job before retrying an unconfirmed result.",
      );
    } finally {
      setBusy(false);
    }
  }
  const fields = [
    { name: "summary", label: "Reviewed summary" },
    ...(extraction.success
      ? extraction.data.fields.map((f, i) => ({
          name: `field_${i}`,
          label: f.label,
        }))
      : []),
    ...(extraction.success || compliance.success
      ? [
          {
            name: "missing",
            label: extraction.success
              ? "Missing information (one per line)"
              : "Missing documents (one per line)",
          },
        ]
      : []),
    ...(extraction.success || compliance.success || recommendation.success
      ? [{ name: "risks", label: "Risks (one per line)" }]
      : []),
    ...(recommendation.success
      ? [
          { name: "reasoning", label: "Recommendation reasoning" },
          { name: "strengths", label: "Strengths (one per line)" },
        ]
      : []),
    ...(comparison.success
      ? [
          { name: "executiveSummary", label: "Executive summary" },
          { name: "narrative", label: "Comparison narrative" },
        ]
      : []),
    { name: "reason", label: "Correction reason and comments" },
  ];
  return (
    <form noValidate className="space-y-6" onSubmit={handleSubmit(save)}>
      <h3 className="font-semibold">Record a human correction</h3>
      <p>
        Original output and pinned source references remain in history.
        Dependent evaluations and reports become stale.
      </p>
      {error ? <ErrorNotice message={error} /> : null}
      <fieldset disabled={busy} className="space-y-6">
        {compliance.success ? (
          <>
            <Field id="review-compliance-status" label="Compliance status">
              <select
                id="review-compliance-status"
                className={inputClass}
                {...register("status")}
              >
                <option value="COMPLIANT">Compliant</option>
                <option value="NEEDS_REVIEW">Needs review</option>
                <option value="INCOMPLETE">Incomplete</option>
              </select>
            </Field>
            <Field
              id="review-score"
              label="Compliance score"
              error={errors.score?.message}
            >
              <input
                id="review-score"
                type="number"
                min="0"
                max="100"
                className={inputClass}
                {...register("score", {
                  required: "Enter a score.",
                  min: { value: 0, message: "Use 0–100." },
                  max: { value: 100, message: "Use 0–100." },
                })}
              />
            </Field>
          </>
        ) : null}
        {fields.map((f) => (
          <Field
            key={f.name}
            id={`review-${result.id}-${f.name}`}
            label={f.label}
            required={f.name === "reason"}
            error={errors[f.name]?.message}
          >
            <textarea
              id={`review-${result.id}-${f.name}`}
              className={`${inputClass} h-auto py-3`}
              rows={f.name.startsWith("field_") ? 2 : 4}
              {...register(f.name, {
                required:
                  f.name === "reason" ? "Explain the correction." : false,
                validate: (v) =>
                  f.name !== "reason" ||
                  !!v.trim() ||
                  "Explain the correction.",
                maxLength: {
                  value: 100000,
                  message: "Use at most 100,000 characters.",
                },
              })}
            />
          </Field>
        ))}
      </fieldset>
      <Button type="submit" disabled={busy}>
        {busy ? "Recording correction…" : "Record reasoned correction"}
      </Button>
    </form>
  );
}
