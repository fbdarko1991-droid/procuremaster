import { expect, it } from "vitest";
import { companyResult, contactResult } from "@/repositories/vendor-repository";
const id = "744f1276-5c68-49fc-9f61-b16b7c92f5ee";
it("loads an invited company with unprovided optional profile fields as empty form values", () => {
  const result = companyResult.parse({
    id,
    code: "VEN-2026-00001",
    legalName: "Invited supplier",
    displayName: null,
    website: null,
    taxId: null,
    country: null,
    state: null,
    city: null,
    address: null,
    status: "INVITED",
    onboardingDate: null,
    revision: 1,
    completionPercent: 25,
  });
  expect(result.country).toBe("");
  expect(result.website).toBe("");
  expect(result.legalName).toBe("Invited supplier");
});
it("allows nullable optional contact details without weakening identity fields", () => {
  const result = contactResult.parse({
    id,
    vendorId: id,
    email: "contact@example.test",
    firstName: "Test",
    lastName: "Contact",
    phoneNumber: null,
    title: null,
    isPrimaryContact: true,
    status: "ACTIVE",
  });
  expect(result.phoneNumber).toBe("");
  expect(result.title).toBe("");
  expect(contactResult.safeParse({ ...result, email: null }).success).toBe(
    false,
  );
});
