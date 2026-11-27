import { it, expect } from "vitest";
import { validateAiOutput } from "@/lib/intelligence/output";
const documentId = "744f1276-5c68-49fc-9f61-b16b7c92f5ee",
  versionId = "e3818f55-1335-4302-9f5b-b1aa18e94dc9";
const source = {
  documentId,
  versionId,
  locator: "paragraph:1",
  quote: "Service costs EUR 100",
  verified: true,
};
const output = {
  confidence: 85,
  summary: "Offer summary",
  data: {
    fields: [
      {
        key: "price",
        label: "Price",
        value: "EUR 100",
        confidence: 85,
        sources: [source],
      },
    ],
    missingInformation: [],
    risks: [],
  },
};
it("rejects a model citation to a file outside the pinned job", () => {
  expect(() =>
    validateAiOutput("DOCUMENT_EXTRACTION", output, { documents: [] }),
  ).toThrow();
});
it("does not trust provider-asserted verification without matching source text", () => {
  const result = validateAiOutput("DOCUMENT_EXTRACTION", output, {
    documents: [{ documentId, versionId }],
  });
  expect(
    (result.data.fields as { sources: { verified: boolean }[] }[])[0]!
      .sources[0]!.verified,
  ).toBe(false);
});
it("verifies exact Office citations against trusted extracted blocks", () => {
  const result = validateAiOutput("DOCUMENT_EXTRACTION", output, {
    documents: [{ documentId, versionId }],
    blocks: { [versionId + "|paragraph:1"]: "Service costs EUR 100" },
  });
  expect(
    (result.data.fields as { sources: { verified: boolean }[] }[])[0]!
      .sources[0]!.verified,
  ).toBe(true);
});
