import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ProcurementService } from "@/services/procurement-service";
import { ProcurementRepository } from "@/repositories/procurement-repository";
import type { Identity } from "@/types/identity";
import { z } from "zod";
const id = "63ba6f37-3221-443d-8096-eab01dc6e1b5";
function fixture(permissions: string[]) {
  const call = vi.fn().mockResolvedValue({});
  const identity = { user: { id, status: "ACTIVE" }, permissions } as Identity;
  return {
    call,
    service: new ProcurementService(identity, {
      call,
    } as unknown as ProcurementRepository),
  };
}
it("system-role assignment capability does not grant business request creation", async () => {
  const { service, call } = fixture([
    "identity.roles.assign_system",
    "procurements.review",
    "procurements.read_all",
  ]);
  expect(() => service.createRequest({ idempotencyKey: id })).toThrow(
    expect.objectContaining({ statusCode: 403 }),
  );
  expect(call).not.toHaveBeenCalled();
});
it("Department Heads cannot perform review or RFP publishing actions", () => {
  const { service, call } = fixture([
    "procurements.create",
    "procurements.edit_own",
    "procurements.submit",
    "procurements.read_own",
  ]);
  expect(() =>
    service.transitionRequest(id, { expectedRevision: 1, action: "approve" }),
  ).toThrow(expect.objectContaining({ statusCode: 403 }));
  expect(() =>
    service.transitionRfp(id, { expectedRevision: 1, action: "publish" }),
  ).toThrow(expect.objectContaining({ statusCode: 403 }));
  expect(call).not.toHaveBeenCalled();
});
it("rejects forged identity fields before RPC and passes trusted route IDs last", async () => {
  const { service, call } = fixture(["procurements.edit_own"]);
  expect(() =>
    service.saveRequest(id, { expectedRevision: 2, ownerId: id }),
  ).toThrow();
  await service.saveRequest(id, { expectedRevision: 2, title: "Update" });
  expect(call).toHaveBeenCalledWith(
    "requests.save",
    { id, expectedRevision: 2, title: "Update" },
    expect.anything(),
  );
});
it("never sends a published or ineligible RFP to AI", async () => {
  const { service, call } = fixture([
    "rfps.manage",
    "rfps.read",
    "procurements.read_all",
  ]);
  call.mockResolvedValueOnce({ status: "PUBLISHED", procurementRequestId: id });
  await expect(service.generationContext(id)).rejects.toMatchObject({
    statusCode: 409,
  });
  call
    .mockResolvedValueOnce({ status: "DRAFT", procurementRequestId: id })
    .mockResolvedValueOnce({ reviewStatus: "REJECTED" });
  await expect(service.generationContext(id)).rejects.toMatchObject({
    statusCode: 409,
  });
});
it("maps stale database revisions to safe conflicts without SQL details", async () => {
  const rpc = vi.fn().mockResolvedValue({
    error: { code: "40001", message: "private SQL details" },
    data: null,
  });
  const repository = new ProcurementRepository({
    rpc,
  } as unknown as SupabaseClient);
  await expect(
    repository.call("requests.save", {}, z.unknown()),
  ).rejects.toMatchObject({ statusCode: 409 });
  await expect(
    repository.call("requests.save", {}, z.unknown()),
  ).rejects.not.toThrow("private SQL details");
});
