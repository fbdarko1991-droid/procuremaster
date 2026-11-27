import { describe, expect, it } from "vitest";
import { OperationIntent } from "@/features/operations/operation-intent";
describe("operations form request intent", () => {
  it("retains the exact amount and request key across an ambiguous retry even if form values change", () => {
    let keys = 0;
    const intent = new OperationIntent(() => `stable-${++keys}`);
    const first = intent.prepare(
      { contractId: "selected-contract" },
      { value: "9999999999999999.99", title: "Initial order" },
      [],
      true,
    );
    const retry = intent.prepare(
      { contractId: "other-contract" },
      { value: "1.00", title: "Changed order" },
      [],
      true,
    );
    expect(retry).toBe(first);
    expect(retry).toMatchObject({
      contractId: "selected-contract",
      value: "9999999999999999.99",
      title: "Initial order",
      idempotencyKey: "stable-1",
    });
    expect(keys).toBe(1);
    intent.clear();
    expect(intent.prepare({}, { value: "2.00" }, [], true)).toMatchObject({
      value: "2.00",
      idempotencyKey: "stable-2",
    });
  });
  it("converts scores and actual signature timestamps while retaining decimal strings and blank editable notes", () => {
    const intent = new OperationIntent(() => "key");
    const body = intent.prepare(
      { expectedRevision: 3 },
      {
        score: "92.5",
        signedAt: "2026-11-23T12:00:00Z",
        value: "100.10",
        notes: "",
        dueDate: "",
      },
      [
        { name: "score", type: "number" },
        { name: "signedAt", type: "datetime-local" },
        { name: "value", type: "decimal" },
        { name: "notes", type: "textarea" },
        { name: "dueDate", type: "date" },
      ],
      false,
    );
    expect(body).toEqual({
      expectedRevision: 3,
      score: 92.5,
      signedAt: "2026-11-23T12:00:00.000Z",
      value: "100.10",
      notes: "",
    });
  });
});
