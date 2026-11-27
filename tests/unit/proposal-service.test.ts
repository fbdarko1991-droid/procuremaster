import { describe, expect, it, vi } from "vitest";
import { ProposalService } from "@/services/proposal-service";
import {
  ProposalRepository,
  assertProposalBusinessResult,
} from "@/repositories/proposal-repository";
import type { SupabaseClient } from "@supabase/supabase-js";
const id = "744f1276-5c68-49fc-9f61-b16b7c92f5ee";
describe("proposal capability boundaries", () => {
  it("rejects untrusted actor fields before calling the database", async () => {
    const proposal = vi.fn(),
      s = new ProposalService(
        { proposal } as unknown as ProposalRepository,
        "vendor",
      );
    expect(() => s.save(id, { expectedRevision: 1, vendorId: id })).toThrow();
    expect(proposal).not.toHaveBeenCalled();
  });
  it("passes stable submission key and expected revision to caller-scoped RPC", async () => {
    const proposal = vi.fn().mockResolvedValue({ id }),
      s = new ProposalService(
        { proposal } as unknown as ProposalRepository,
        "vendor",
      );
    await s.submit(id, { expectedRevision: 2, idempotencyKey: id });
    expect(proposal).toHaveBeenCalledWith(
      "vendor.submit",
      { id, expectedRevision: 2, idempotencyKey: id },
      expect.anything(),
    );
  });
  it("turns a committed late audit result into safe workflow error", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        businessError: {
          code: "DEADLINE_PASSED",
          message: "untrusted provider content",
        },
      },
      error: null,
    });
    const repository = new ProposalRepository({
      rpc,
    } as unknown as SupabaseClient);
    await expect(
      repository.proposal(
        "vendor.submit",
        { id },
        await import("zod").then((m) => m.z.unknown()),
      ),
    ).rejects.toMatchObject({
      code: "WORKFLOW_ERROR",
      statusCode: 409,
      message: "The published submission deadline has passed.",
    });
    expect(() =>
      assertProposalBusinessResult({
        businessError: { code: "DEADLINE_PASSED", message: "provider" },
      }),
    ).toThrow("The published submission deadline has passed.");
  });
  it("maps database optimistic conflicts immediately to 409", async () => {
    const repository = new ProposalRepository({
      rpc: vi.fn().mockResolvedValue({ data: null, error: { code: "PT409" } }),
    } as unknown as SupabaseClient);
    await expect(repository.rpc("proposal_dispatch", {})).rejects.toMatchObject(
      { code: "CONFLICT", statusCode: 409 },
    );
  });
});
