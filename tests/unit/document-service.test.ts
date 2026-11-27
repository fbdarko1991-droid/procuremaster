import { expect, it, vi } from "vitest";
import { DocumentService } from "@/services/document-service";
import type { DocumentRepository } from "@/repositories/document-repository";
import type { DocumentStorage } from "@/services/document-service";
import type { Identity } from "@/types/identity";

const id = "8fbd4d7a-3c51-4928-a861-9e78a2780902";
it("binds workspace library filters to the verified organization", async () => {
  const { service, repository } = fixture();
  const list = vi.fn().mockResolvedValue({ items: [], total: 0 });
  Object.assign(repository, { list });
  await service.list({ entityType: "WORKSPACE", search: "report" });
  expect(list).toHaveBeenCalledWith(
    expect.objectContaining({
      entityType: "WORKSPACE",
      entityId: id,
      search: "report",
    }),
  );
  await expect(
    service.list({
      entityType: "WORKSPACE",
      entityId: "e3818f55-1335-4302-9f5b-b1aa18e94dc9",
    }),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(list).toHaveBeenCalledTimes(1);
});
function fixture(
  permissions = [
    "documents.read",
    "documents.upload",
    "documents.download",
    "documents.version",
  ],
) {
  const reservation = {
    id,
    documentId: id,
    organizationId: id,
    storageBucket: "attachments",
    storagePath: `${id}/${id}/document.pdf`,
    fileName: "document.pdf",
    mimeType: "application/pdf",
    fileSizeBytes: 10,
    expiresAt: new Date(Date.now() + 100000).toISOString(),
    status: "PENDING",
  };
  const repository = {
    reserve: vi.fn().mockResolvedValue(reservation),
    reservation: vi.fn().mockResolvedValue(reservation),
    complete: vi.fn().mockResolvedValue({ id, fileName: "document.pdf" }),
    cancel: vi.fn().mockResolvedValue(undefined),
    access: vi.fn().mockResolvedValue({ ...reservation, versionNumber: 1 }),
  };
  const storage = {
    signedUpload: vi
      .fn()
      .mockResolvedValue("https://storage.example/upload?token=private"),
    validate: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
    content: vi.fn().mockResolvedValue(new Blob(["%PDF-1.7\n"])),
  };
  const identity = {
    user: { id, organizationId: id, status: "ACTIVE" },
    permissions,
  } as Identity;
  return {
    repository,
    storage,
    service: new DocumentService(
      identity,
      repository as unknown as DocumentRepository,
      storage as DocumentStorage,
    ),
  };
}
it("rejects upload without a permission before reserving or creating a storage token", async () => {
  const { service, repository, storage } = fixture(["documents.read"]);
  await expect(
    service.reserve({
      fileName: "document.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 10,
    }),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(repository.reserve).not.toHaveBeenCalled();
  expect(storage.signedUpload).not.toHaveBeenCalled();
});
it("requires version permission for an existing document and rejects unknown input", async () => {
  const { service, repository } = fixture(["documents.upload"]);
  await expect(
    service.reserve({
      fileName: "document.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 10,
      documentId: id,
    }),
  ).rejects.toMatchObject({ statusCode: 403 });
  await expect(
    service.reserve({
      fileName: "document.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 10,
      organizationId: id,
    }),
  ).rejects.toThrow();
  expect(repository.reserve).not.toHaveBeenCalled();
});
it("validates an owned reservation before publication and leaves retry possible on transient errors", async () => {
  const { service, repository, storage } = fixture();
  storage.validate.mockRejectedValueOnce(
    new Error("temporary provider failure"),
  );
  await expect(service.complete(id)).rejects.toThrow();
  expect(repository.complete).not.toHaveBeenCalled();
  expect(repository.cancel).not.toHaveBeenCalled();
  await service.complete(id);
  expect(storage.validate).toHaveBeenCalledTimes(2);
  expect(repository.complete).toHaveBeenCalledWith(id);
});
it("prevents forged cross-organization reservation use before privileged validation", async () => {
  const { service, repository, storage } = fixture();
  repository.reservation.mockResolvedValueOnce({ organizationId: "other" });
  await expect(service.complete(id)).rejects.toMatchObject({ statusCode: 403 });
  expect(storage.validate).not.toHaveBeenCalled();
});
it("requires read and download permission and records access before content retrieval", async () => {
  const { service, repository, storage } = fixture(["documents.read"]);
  await expect(
    service.content(id, undefined, "download"),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(repository.access).not.toHaveBeenCalled();
  await service.content(id, undefined, "view");
  expect(repository.access).toHaveBeenCalledWith(id, undefined, "VIEW");
  expect(repository.access.mock.invocationCallOrder[0]).toBeLessThan(
    storage.content.mock.invocationCallOrder[0]!,
  );
});
it("allows cancelling expired transfers but rejects publication before privileged validation", async () => {
  const { service, repository, storage } = fixture();
  const expired = {
    ...(await repository.reservation()),
    expiresAt: new Date(0).toISOString(),
  };
  repository.reservation.mockResolvedValue(expired);
  await expect(service.complete(id)).rejects.toMatchObject({ statusCode: 409 });
  expect(storage.validate).not.toHaveBeenCalled();
  await service.cancel(id);
  expect(repository.cancel).toHaveBeenCalledWith(id);
  expect(storage.remove).toHaveBeenCalledWith(expired);
});
