import { it, expect, vi, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DocumentStorage } from "@/services/document-service";
import { AiWorkerService } from "@/services/ai-worker-service";
const id = "744f1276-5c68-49fc-9f61-b16b7c92f5ee";
const claim = {
  job: {
    id,
    code: "QA-AI",
    jobType: "DOCUMENT_EXTRACTION",
    status: "PROCESSING",
    entityType: "PROPOSAL",
    entityId: id,
    entityLabel: "QA",
    proposalVersionId: id,
    revision: 2,
    attemptCount: 1,
    failureReason: null,
    createdAt: "2026-11-23T00:00:00Z",
    startedAt: "2026-11-23T00:00:00Z",
    completedAt: null,
  },
  leaseToken: id,
  executionId: id,
  modelName: "gemini-3.6-flash",
  prompt: { id, systemPrompt: "Database", userPromptTemplate: "Extract" },
  input: {},
  reviewContext: { proposalIds: [], criterionIds: [], proposalDocuments: {} },
  documents: [],
};
afterEach(() => vi.unstubAllEnvs());
it("records missing provider configuration without transferring private files", async () => {
  vi.stubEnv("GOOGLE_GEMINI_API_KEY", "");
  const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: claim, error: null })
      .mockResolvedValue({ data: { ok: true }, error: null }),
    content = vi.fn();
  const worker = new AiWorkerService(
    { rpc } as unknown as SupabaseClient,
    { content } as unknown as DocumentStorage,
  );
  expect(await worker.runOne(id, id)).toMatchObject({ completed: false });
  expect(content).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledWith(
    "ai_worker_fail",
    expect.objectContaining({ p_job_id: id, p_lease_token: id }),
  );
  expect(JSON.stringify(rpc.mock.calls)).not.toContain("GOOGLE_GEMINI_API_KEY");
});
it("does not download a source when the leased file capability is rejected", async () => {
  const row = {
    id,
    document_id: id,
    file_name: "qa.pdf",
    mime_type: "application/pdf",
    file_size_bytes: 10,
    version_number: 1,
    uploaded_at: "2026-11-23T00:00:00Z",
    storage_bucket: "attachments",
    storage_path: "private",
    sha256: "a".repeat(64),
  };
  const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: { ...claim, documents: [row] },
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: { code: "42501" } })
      .mockResolvedValue({ data: { ok: true }, error: null }),
    content = vi.fn(),
    generate = vi.fn();
  await new AiWorkerService(
    { rpc } as unknown as SupabaseClient,
    { content } as unknown as DocumentStorage,
    generate,
  ).runOne(id, id);
  expect(content).not.toHaveBeenCalled();
  expect(generate).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledWith(
    "ai_worker_document",
    expect.objectContaining({ p_lease_token: id, p_version_id: id }),
  );
});
