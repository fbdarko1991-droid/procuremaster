import { describe, expect, it } from "vitest";
import { SaveQueue } from "@/features/proposals/save-queue";
import {
  proposalDraftPayload,
  proposalSubmissionError,
} from "@/features/proposals/validation";
describe("proposal draft persistence", () => {
  it("retains newer edits until the preceding revision is saved", async () => {
    let release!: () => void;
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    const saved: string[] = [];
    const queue = new SaveQueue(async (value: string) => {
      if (value === "first") await wait;
      saved.push(value);
      return saved.length;
    });
    const first = queue.save("first"),
      second = queue.save("edited during transfer");
    await Promise.resolve();
    expect(saved).toEqual([]);
    release();
    await Promise.all([first, second]);
    await queue.flush();
    expect(saved).toEqual(["first", "edited during transfer"]);
  });
  it("blocks subsequent writes and submission flush after a revision conflict", async () => {
    const writes: string[] = [];
    const queue = new SaveQueue(async (value: string) => {
      writes.push(value);
      throw new Error("Refresh to restore the current revision");
    });
    await expect(queue.save("stale")).rejects.toThrow("Refresh");
    await expect(queue.save("later")).rejects.toThrow("Refresh");
    await expect(queue.flush()).rejects.toThrow("Refresh");
    expect(writes).toEqual(["stale"]);
  });
});
describe("proposal wizard recovery and validation", () => {
  const values = {
    title: "Office supply agreement",
    executiveSummary: "Delivery and service coverage",
    proposedValue: "9999999999999999.99",
    currencyCode: "EUR",
    submissionNotes: "",
    wizardStep: 5,
  };
  it("preserves exact decimal pricing without floating point conversion", () => {
    expect(proposalDraftPayload(values)).toHaveProperty(
      "proposedValue",
      "9999999999999999.99",
    );
    expect(proposalSubmissionError(values)).toBeNull();
  });
  it("keeps incomplete pricing input from preventing unrelated partial draft recovery", () => {
    const payload = proposalDraftPayload({
      ...values,
      proposedValue: "23.",
      currencyCode: "E",
    });
    expect(payload).not.toHaveProperty("proposedValue");
    expect(payload).not.toHaveProperty("currencyCode");
    expect(payload.title).toBe(values.title);
    expect(
      proposalSubmissionError({ ...values, proposedValue: "23." }),
    ).toMatch(/Pricing/);
  });
  it("validates every required field even when a restored wizard opens directly on review", () => {
    expect(
      proposalSubmissionError({ ...values, executiveSummary: "" }),
    ).toMatch(/summary/);
    expect(proposalSubmissionError({ ...values, currencyCode: "" })).toMatch(
      /currency/,
    );
    expect(
      proposalDraftPayload({ ...values, proposedValue: "", currencyCode: "" }),
    ).toMatchObject({ proposedValue: null });
  });
});
