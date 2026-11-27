import { it, expect } from "vitest";
import {
  contractCreateSchema,
  poAcknowledgeSchema,
  invoiceCreateSchema,
  invoiceStatusChangeSchema,
  poAmendSchema,
} from "@/schemas/operations";
const id = "744f1276-5c68-49fc-9f61-b16b7c92f5ee";
it("requires valid contract dates and preserves exact monetary values", () => {
  const input = {
    procurementId: id,
    title: "Managed service",
    value: "9999999999999999.99",
    currencyCode: "EUR",
    startDate: "2026-11-01",
    endDate: "2027-11-01",
    idempotencyKey: id,
  };
  expect(contractCreateSchema.parse(input).value).toBe(input.value);
  expect(
    contractCreateSchema.safeParse({ ...input, endDate: input.startDate })
      .success,
  ).toBe(false);
  expect(
    contractCreateSchema.safeParse({ ...input, vendorId: id }).success,
  ).toBe(false);
});
it("binds acknowledgments to an explicit published version and amendments to reasons", () => {
  expect(
    poAcknowledgeSchema.safeParse({ expectedVersion: 0, idempotencyKey: id })
      .success,
  ).toBe(false);
  expect(
    poAcknowledgeSchema.safeParse({ expectedVersion: 1, idempotencyKey: id })
      .success,
  ).toBe(true);
  expect(
    poAmendSchema.safeParse({
      expectedRevision: 1,
      idempotencyKey: id,
      reason: " ",
    }).success,
  ).toBe(false);
});
it("does not accept forged invoice vendor/currency or rejected status without reason", () => {
  const input = {
    purchaseOrderId: id,
    invoiceNumber: "INV-1",
    value: "12.50",
    invoiceDate: "2026-11-23",
    idempotencyKey: id,
  };
  expect(invoiceCreateSchema.safeParse(input).success).toBe(true);
  expect(
    invoiceCreateSchema.safeParse({
      ...input,
      vendorId: id,
      currencyCode: "USD",
    }).success,
  ).toBe(false);
  expect(
    invoiceStatusChangeSchema.safeParse({
      expectedRevision: 1,
      status: "REJECTED",
    }).success,
  ).toBe(false);
});
