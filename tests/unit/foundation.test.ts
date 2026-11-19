import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { errorResponse, successResponse } from "@/lib/api-response";
import { paginationSchema } from "@/schemas/pagination";
import {
  requirePermission,
  type Principal,
} from "@/services/authorization-service";
import { AuditService } from "@/services/audit-service";
import { createLogger } from "@/lib/logger";

const principal: Principal = {
  id: "cab51c1d-80de-4f3e-a1c8-08dff21b76dd",
  organizationId: "cc728080-2682-49e6-8055-90eb73012b36",
  kind: "internal",
  permissions: ["contract.view"],
};

describe("API responses", () => {
  it("does not leak unexpected exception messages", async () => {
    const response = errorResponse(
      new Error("private database connection string"),
      "request-1",
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      success: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Something went wrong. Please try again.",
      },
    });
    expect(response.headers.get("x-request-id")).toBe("request-1");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("returns safe application failures and structured success", async () => {
    const failure = errorResponse(
      new AppError(
        "FORBIDDEN",
        "You do not have permission to access this resource.",
        403,
      ),
      "request-2",
    );
    expect(failure.status).toBe(403);
    expect((await failure.json()).error.code).toBe("FORBIDDEN");
    expect(await successResponse({ status: "ok" }, { page: 1 }).json()).toEqual(
      { success: true, data: { status: "ok" }, meta: { page: 1 } },
    );
  });
  it("normalizes validation errors without exposing input", async () => {
    const result = paginationSchema.safeParse({ page: "private-input" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const response = errorResponse(result.error, "request-3");
      expect(response.status).toBe(400);
      expect(JSON.stringify(await response.json())).not.toContain(
        "private-input",
      );
    }
  });
});

describe("pagination", () => {
  it("uses 25 rows by default and caps requests at 100", () => {
    expect(paginationSchema.parse({})).toEqual({ page: 1, pageSize: 25 });
    expect(paginationSchema.parse({ page: "2", pageSize: "100" })).toEqual({
      page: 2,
      pageSize: 100,
    });
    for (const value of [0, -1, 1.5, 101, "invalid"]) {
      expect(paginationSchema.safeParse({ pageSize: value }).success).toBe(
        false,
      );
    }
  });
});

describe("authorization", () => {
  it("rejects unauthenticated callers before checking permissions", () => {
    expect(() =>
      requirePermission(null, "contract.view", principal.organizationId),
    ).toThrow(expect.objectContaining({ statusCode: 401 }));
  });
  it("allows an explicitly granted permission within the same organization", () => {
    expect(
      requirePermission(principal, "contract.view", principal.organizationId),
    ).toBe(principal);
  });
  it("rejects missing permissions and cross-organization access", () => {
    expect(() =>
      requirePermission(principal, "contract.create", principal.organizationId),
    ).toThrow(expect.objectContaining({ statusCode: 403 }));
    expect(() =>
      requirePermission(principal, "contract.view", "another-org"),
    ).toThrow(expect.objectContaining({ statusCode: 403 }));
  });
  it("does not allow a vendor contact to perform internal-only operations", () => {
    expect(() =>
      requirePermission(
        { ...principal, kind: "vendor" },
        "contract.view",
        principal.organizationId,
        "internal",
      ),
    ).toThrow(expect.objectContaining({ statusCode: 403 }));
  });
  it("fails closed for malformed identities and empty organization scopes", () => {
    expect(() =>
      requirePermission(
        { ...principal, id: "" },
        "contract.view",
        principal.organizationId,
      ),
    ).toThrow(AppError);
    expect(() =>
      requirePermission(
        { ...principal, organizationId: "" },
        "contract.view",
        "",
      ),
    ).toThrow(AppError);
  });
});

describe("audit contract", () => {
  const event = {
    organization_id: principal.organizationId,
    event_category: "CONTRACT" as const,
    event_type: "CONTRACT_UPDATED",
    entity_type: "CONTRACT" as const,
    entity_id: "b9430467-e804-4b82-9f7a-cffdfcb33f4f",
    actor_user_id: principal.id,
    action_description: "Contract updated",
    old_value: { status: "DRAFT" },
    new_value: { status: "ACTIVE" },
  };
  it("validates and forwards an event to durable storage", async () => {
    const append = vi.fn().mockResolvedValue(undefined);
    await new AuditService({ append }).record(event);
    expect(append).toHaveBeenCalledWith(expect.objectContaining(event));
  });
  it("fails closed if storage rejects an audit write", async () => {
    const failure = new Error("audit store unavailable");
    const append = vi.fn().mockRejectedValue(failure);
    await expect(new AuditService({ append }).record(event)).rejects.toThrow(
      failure,
    );
  });
  it("requires exactly one valid actor and rejects malformed records", async () => {
    const append = vi.fn();
    await expect(
      new AuditService({ append }).record({
        ...event,
        actor_user_id: undefined,
      }),
    ).rejects.toThrow();
    await expect(
      new AuditService({ append }).record({
        ...event,
        actor_vendor_contact_id: principal.id,
      }),
    ).rejects.toThrow();
    await expect(
      new AuditService({ append }).record({ ...event, entity_id: "invalid" }),
    ).rejects.toThrow();
    expect(append).not.toHaveBeenCalled();
  });
});

describe("logging", () => {
  it("emits only allowlisted metadata, never payloads or error messages", () => {
    const write = vi.fn();
    const logger = createLogger(write);
    logger.error({
      code: "INTERNAL_SERVER_ERROR",
      requestId: principal.id,
      operation: "health",
      token: "private-sentinel",
      message: "secret",
    } as Parameters<typeof logger.error>[0]);
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({
        level: "error",
        code: "INTERNAL_SERVER_ERROR",
        requestId: principal.id,
        operation: "health",
      }),
    );
    expect(JSON.stringify(write.mock.calls)).not.toContain("private-sentinel");
    expect(JSON.stringify(write.mock.calls)).not.toContain("secret");
  });
  it("drops unsafe values even in allowlisted fields", () => {
    const write = vi.fn();
    createLogger(write).error({
      code: "private-sentinel",
      operation: "private-sentinel\nforged",
      requestId: "private-sentinel",
    } as unknown as Parameters<ReturnType<typeof createLogger>["error"]>[0]);
    expect(JSON.stringify(write.mock.calls)).not.toContain("private-sentinel");
  });
});
