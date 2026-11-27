import { expect, it } from "vitest";
import {
  procurementCreateSchema,
  procurementSaveSchema,
  rfpSaveSchema,
  requestTransitionSchema,
} from "@/schemas/procurement";
const id = "ab33c995-5c13-43b1-8c68-46f33d6de8f6";
it("allows partial draft creation while rejecting forged ownership and invalid decimal amounts", () => {
  expect(procurementCreateSchema.parse({ idempotencyKey: id }).title).toBe("");
  expect(
    procurementCreateSchema.safeParse({ idempotencyKey: id, ownerId: id })
      .success,
  ).toBe(false);
  expect(
    procurementCreateSchema.safeParse({
      idempotencyKey: id,
      estimatedBudget: "1e20",
    }).success,
  ).toBe(false);
  expect(
    procurementCreateSchema.safeParse({
      idempotencyKey: id,
      estimatedBudget: "12.345",
    }).success,
  ).toBe(false);
  expect(
    procurementCreateSchema.safeParse({
      idempotencyKey: id,
      estimatedBudget: "9999999999999999.99",
    }).success,
  ).toBe(true);
});
it("requires explicit revision and known transition actions", () => {
  expect(
    procurementSaveSchema.safeParse({ title: "Lost revision" }).success,
  ).toBe(false);
  expect(
    requestTransitionSchema.safeParse({
      expectedRevision: 1,
      action: "APPROVED",
      organizationId: id,
    }).success,
  ).toBe(false);
  expect(
    requestTransitionSchema.safeParse({
      expectedRevision: 1,
      action: "reject",
      comment: "",
    }).success,
  ).toBe(false);
});
it("rejects rich text with executable nodes, unsafe attributes or excessive structure", () => {
  const base = { idempotencyKey: id };
  expect(
    procurementCreateSchema.safeParse({
      ...base,
      descriptionRichText: JSON.stringify({
        type: "doc",
        content: [
          { type: "iframe", attrs: { src: "https://outside.example" } },
        ],
      }),
    }).success,
  ).toBe(false);
  expect(
    procurementCreateSchema.safeParse({
      ...base,
      descriptionRichText: JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", attrs: { onclick: "run()" } }],
      }),
    }).success,
  ).toBe(false);
  expect(
    procurementCreateSchema.safeParse({
      ...base,
      descriptionRichText: JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Safe", marks: [{ type: "bold" }] },
            ],
          },
        ],
      }),
    }).success,
  ).toBe(true);
});
it("requires unique section keys and bounded decimal evaluation weights", () => {
  const base = {
    expectedRevision: 1,
    title: "RFP",
    changeSummary: "Draft",
    sections: [{ key: "overview", title: "Overview", body: "Work" }],
    criteria: [{ name: "Price", weight: "100" }],
  };
  expect(rfpSaveSchema.safeParse(base).success).toBe(true);
  expect(
    rfpSaveSchema.safeParse({
      ...base,
      sections: [base.sections[0], base.sections[0]],
    }).success,
  ).toBe(false);
  expect(
    rfpSaveSchema.safeParse({
      ...base,
      criteria: [{ name: "Price", weight: "100.01" }],
    }).success,
  ).toBe(false);
});
