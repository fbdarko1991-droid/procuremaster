import { describe, expect, test } from "vitest";
import {
  communicationCreateThreadSchema,
  communicationListSchema,
  communicationReadSchema,
  threadAttachmentUploadSchema,
} from "@/schemas/communication";

const uuid = "fca8e6d6-af93-4eef-8ce6-e94e41be2d4a";

describe("record communication inputs", () => {
  test("thread content cannot supply the caller or parent identity", () => {
    const valid = {
      title: "Terms",
      body: "Please review",
      vendorVisible: false,
      idempotencyKey: uuid,
    };
    expect(communicationCreateThreadSchema.safeParse(valid).success).toBe(true);
    expect(
      communicationCreateThreadSchema.safeParse({
        ...valid,
        senderUserId: uuid,
      }).success,
    ).toBe(false);
    expect(
      communicationCreateThreadSchema.safeParse({ ...valid, entityId: uuid })
        .success,
    ).toBe(false);
    expect(
      communicationCreateThreadSchema.safeParse({ ...valid, body: "  " })
        .success,
    ).toBe(false);
  });

  test("read acknowledgments and pagination are bounded", () => {
    expect(
      communicationReadSchema.safeParse({ messageIds: [uuid] }).success,
    ).toBe(true);
    expect(
      communicationReadSchema.safeParse({ messageIds: Array(101).fill(uuid) })
        .success,
    ).toBe(false);
    expect(communicationListSchema.parse({ limit: "12" }).limit).toBe(12);
    expect(communicationListSchema.safeParse({ limit: "101" }).success).toBe(
      false,
    );
  });
  test("thread attachments accept only configured document formats and a file payload", () => {
    const input = {
      fileName: "terms.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 10,
    };
    expect(threadAttachmentUploadSchema.safeParse(input).success).toBe(true);
    expect(
      threadAttachmentUploadSchema.safeParse({
        ...input,
        mimeType: "image/png",
      }).success,
    ).toBe(false);
    expect(
      threadAttachmentUploadSchema.safeParse({ ...input, entityId: uuid })
        .success,
    ).toBe(false);
  });
});
