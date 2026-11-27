import { it, expect, vi } from "vitest";
import { GeminiProvider, type GeminiInput } from "@/lib/intelligence/gemini";
const input: GeminiInput = {
  jobType: "RFP_GENERATION",
  modelName: "gemini-3.6-flash",
  prompt: {
    systemPrompt: "Database prompt",
    userPromptTemplate: "Database user template",
  },
  input: { sections: [{ key: "overview", title: "Overview" }] },
  documents: [],
  context: { documents: [] },
};
it("uses database-held prompts and validates structured output", async () => {
  const transport = vi
    .fn()
    .mockResolvedValue(
      Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    confidence: 80,
                    summary: "Draft",
                    data: {
                      sections: [
                        {
                          key: "overview",
                          title: "Overview",
                          body: "Review the delivery requirements.",
                        },
                      ],
                    },
                  }),
                },
              ],
            },
          },
        ],
      }),
    );
  const provider = new GeminiProvider("private-test-key", transport);
  const result = await provider.generate(input);
  expect(result.output.confidence).toBe(80);
  const [url, init] = transport.mock.calls[0]!;
  expect(new URL(url).hostname).toBe("generativelanguage.googleapis.com");
  expect(JSON.parse(init.body).systemInstruction.parts[0].text).toBe(
    "Database prompt",
  );
});
it("never sends a credential to a provider-supplied hostile upload URL", async () => {
  const transport = vi
    .fn()
    .mockResolvedValue(
      new Response(null, {
        status: 200,
        headers: { "x-goog-upload-url": "https://hostile.example/upload" },
      }),
    );
  const document = {
    version: {
      id: "e3818f55-1335-4302-9f5b-b1aa18e94dc9",
      documentId: "744f1276-5c68-49fc-9f61-b16b7c92f5ee",
      fileName: "large.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 8 * 1024 * 1024 + 1,
      versionNumber: 1,
      uploadedBy: "744f1276-5c68-49fc-9f61-b16b7c92f5ee",
      uploadedAt: "2026-11-23T00:00:00Z",
      storageBucket: "attachments",
      storagePath: "qa/large.pdf",
      sha256: "a".repeat(64),
    },
    bytes: new Uint8Array(8 * 1024 * 1024 + 1),
    blocks: [],
  } as GeminiInput["documents"][number];
  await expect(
    new GeminiProvider("private-test-key", transport).generate({
      ...input,
      jobType: "DOCUMENT_EXTRACTION",
      documents: [document],
      context: {
        documents: [
          {
            documentId: document.version.documentId,
            versionId: document.version.id,
          },
        ],
      },
    }),
  ).rejects.toMatchObject({ code: "AI_PROCESSING_FAILED" });
  expect(transport).toHaveBeenCalledTimes(1);
  expect(new URL(transport.mock.calls[0]![0]).hostname).toBe(
    "generativelanguage.googleapis.com",
  );
});
it("rejects model-path injection and oversized provider responses", async () => {
  const transport = vi
    .fn()
    .mockResolvedValue(
      new Response("{}", {
        status: 200,
        headers: { "content-length": "2000001" },
      }),
    );
  await expect(
    new GeminiProvider("key", transport).generate({
      ...input,
      modelName: "../../escape",
    }),
  ).rejects.toThrow();
  expect(transport).not.toHaveBeenCalled();
  await expect(
    new GeminiProvider("key", transport).generate(input),
  ).rejects.toThrow();
});
