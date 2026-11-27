import { afterEach, expect, it, vi } from "vitest";
import { generateRfpProposal } from "@/lib/rfps/generate-rfp";

const input = {
  request: {
    title: "Service",
    description: "Need service",
    businessJustification: "Efficiency",
    requirements: [],
    estimatedBudget: "100",
    requiredDeliveryDate: "2027-01-01",
  },
  rfp: {
    sections: [{ key: "overview" as const, title: "Overview", body: "Manual" }],
    criteria: [{ name: "Price", weight: "100" }],
  },
  sectionKey: "overview" as const,
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function response(section: unknown) {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [{ text: JSON.stringify({ sections: [section] }) }],
          },
        },
      ],
    }),
  );
}
it("returns a proposed section without altering manual source content", async () => {
  vi.stubEnv("GOOGLE_GEMINI_API_KEY", "test-private-key");
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        response({ key: "overview", title: "Overview", body: "Proposed" }),
      ),
  );
  const result = await generateRfpProposal(input);
  expect(result.sections[0]).toMatchObject({
    body: "Proposed",
    aiGenerated: true,
  });
  expect(input.rfp.sections[0]?.body).toBe("Manual");
});
it("rejects provider HTML or unexpected section keys and returns a safe failure", async () => {
  vi.stubEnv("GOOGLE_GEMINI_API_KEY", "test-private-key");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      response({
        key: "overview",
        title: "Overview",
        body: "<script>alert(1)</script>",
      }),
    ),
  );
  await expect(generateRfpProposal(input)).rejects.toMatchObject({
    code: "AI_PROCESSING_FAILED",
  });
});
it("allows manual fallback when private configuration is absent", async () => {
  vi.stubEnv("GOOGLE_GEMINI_API_KEY", "");
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await expect(generateRfpProposal(input)).rejects.toMatchObject({
    code: "AI_PROCESSING_FAILED",
  });
  expect(fetcher).not.toHaveBeenCalled();
});
it("never discloses provider errors or private keys", async () => {
  vi.stubEnv("GOOGLE_GEMINI_API_KEY", "test-private-key");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockRejectedValue(new Error("test-private-key provider detail")),
  );
  await expect(generateRfpProposal(input)).rejects.toThrow(
    "AI drafting is unavailable. Continue editing manually or try again.",
  );
});
it("rejects duplicate or unrequested sections even when the provider returns valid JSON", async () => {
  vi.stubEnv("GOOGLE_GEMINI_API_KEY", "test-private-key");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      response({
        key: "terms",
        title: "Terms",
        body: "Unexpected replacement",
      }),
    ),
  );
  await expect(generateRfpProposal(input)).rejects.toMatchObject({
    code: "AI_PROCESSING_FAILED",
  });
});
it("rejects bounded-stream overflow and provider truncation", async () => {
  vi.stubEnv("GOOGLE_GEMINI_API_KEY", "test-private-key");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(" ".repeat(2_000_001))),
  );
  await expect(generateRfpProposal(input)).rejects.toMatchObject({
    code: "AI_PROCESSING_FAILED",
  });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "MAX_TOKENS",
              content: { parts: [{ text: "{}" }] },
            },
          ],
        }),
      ),
    ),
  );
  await expect(generateRfpProposal(input)).rejects.toMatchObject({
    code: "AI_PROCESSING_FAILED",
  });
});
