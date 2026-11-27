import { describe, expect, it } from "vitest";
import {
  proposalSaveSchema,
  proposalSubmitSchema,
  proposalCreateSchema,
  proposalListSchema,
  proposalClarificationResponseSchema,
  proposalVendorListSchema,
} from "@/schemas/proposals";
describe("proposal input boundaries", () => {
  it("parses submitted participation without treating false as true", () => {
    expect(
      proposalVendorListSchema.parse({ submittedOnly: "true" }).submittedOnly,
    ).toBe(true);
    expect(
      proposalVendorListSchema.parse({ submittedOnly: "false" }).submittedOnly,
    ).toBe(false);
    expect(
      proposalVendorListSchema.safeParse({ submittedOnly: "yes" }).success,
    ).toBe(false);
    expect(proposalListSchema.safeParse({ submittedOnly: true }).success).toBe(
      false,
    );
  });
  it("accepts partial drafts with exact decimal amounts", () => {
    expect(
      proposalSaveSchema.parse({
        expectedRevision: 1,
        proposedValue: "9007199254740991.12",
      }).proposedValue,
    ).toBe("9007199254740991.12");
    expect(
      proposalSaveSchema.safeParse({
        expectedRevision: 1,
        proposedValue: "0.00",
      }).success,
    ).toBe(false);
    expect(
      proposalSaveSchema.safeParse({ expectedRevision: 1, proposedValue: 12 })
        .success,
    ).toBe(false);
    expect(
      proposalSaveSchema.safeParse({
        expectedRevision: 1,
        proposedValue: "1.001",
      }).success,
    ).toBe(false);
  });
  it("rejects actor injection and ambiguous submission keys", () => {
    expect(
      proposalSubmitSchema.safeParse({
        expectedRevision: 1,
        idempotencyKey: crypto.randomUUID(),
        vendorId: crypto.randomUUID(),
      }).success,
    ).toBe(false);
    expect(
      proposalCreateSchema.safeParse({
        invitationId: crypto.randomUUID(),
        idempotencyKey: "retry",
      }).success,
    ).toBe(false);
  });
  it("bounds revisions, wizard steps, filters and clarification text", () => {
    expect(
      proposalSaveSchema.safeParse({ expectedRevision: 0, wizardStep: 6 })
        .success,
    ).toBe(false);
    expect(
      proposalListSchema.safeParse({ page: 1, pageSize: 1000 }).success,
    ).toBe(false);
    expect(
      proposalClarificationResponseSchema.safeParse({
        expectedRevision: 1,
        response: " ",
      }).success,
    ).toBe(false);
  });
});
