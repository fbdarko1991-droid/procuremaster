import { describe, expect, it } from "vitest";
import { isInternalRecordHref, metricText } from "@/features/reporting/model";

describe("reporting display", () => {
  it("preserves exact monetary values and displays the currency", () => {
    expect(
      metricText({
        key: "spend",
        label: "Spend",
        unit: "currency",
        currency: "HUF",
        value: "9007199254740993.10",
      }),
    ).toBe("HUF 9007199254740993.10");
    expect(
      metricText({
        key: "spend",
        label: "Spend",
        unit: "currency",
        currency: "HUF",
        value: null,
      }),
    ).toBe("Unavailable");
  });

  it("links approved internal source records without accepting arbitrary links", () => {
    expect(
      isInternalRecordHref(
        "/procurements/11c33862-b20e-45a1-8db1-670e5795d932",
      ),
    ).toBe(true);
    for (const value of [
      "//unknown.invalid",
      "/contracts/../settings/users",
      "https://unknown.invalid",
      null,
    ]) {
      expect(isInternalRecordHref(value)).toBe(false);
    }
  });
});
