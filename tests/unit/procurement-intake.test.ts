import { describe, expect, it } from "vitest";
import {
  submissionError,
  draftPayload,
  safeNotificationHref,
} from "../../src/features/procurement/validation";
describe("procurement intake", () => {
  it("requires a positive decimal budget without losing precision", () => {
    const value = {
      title: "Equipment",
      description: "Need",
      businessJustification: "Growth",
      departmentId: "department",
      estimatedBudget: "9999999999999999.99",
      requiredDeliveryDate: "2027-01-01",
    };
    expect(submissionError(value)).toBe("");
    expect(submissionError({ ...value, estimatedBudget: "0" })).toContain(
      "budget",
    );
    expect(submissionError({ ...value, estimatedBudget: "00.50" })).toContain(
      "budget",
    );
    expect(
      submissionError({ ...value, requiredDeliveryDate: "2027-02-31" }),
    ).toContain("date");
  });
  it("preserves partial drafts and ordered nonempty requirement lines", () => {
    expect(
      draftPayload(
        {
          title: "",
          description: "",
          businessJustification: "",
          departmentId: "",
          estimatedBudget: "",
          requiredDeliveryDate: "",
          requirementLines: " first\n\nsecond ",
        },
        3,
      ),
    ).toMatchObject({
      title: "",
      requirements: ["first", "second"],
      wizardStep: 3,
      estimatedBudget: null,
    });
  });
  it("rejects external and protocol-relative notification links", () => {
    expect(safeNotificationHref("//evil.example")).toBe("/notifications");
    expect(safeNotificationHref("/procurements/abc")).toBe("/procurements/abc");
  });
});
