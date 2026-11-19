import "server-only";
import { ZodError } from "zod";
import { AppError } from "@/lib/errors";
import type { ApiFailure, ApiSuccess } from "@/types/api";

export function successResponse<T>(
  data: T,
  meta: Record<string, unknown> = {},
  requestId?: string,
): Response {
  const body: ApiSuccess<T> = { success: true, data, meta };
  return Response.json(body, { headers: responseHeaders(requestId) });
}

export function errorResponse(error: unknown, requestId: string): Response {
  const safeError =
    error instanceof AppError
      ? error
      : error instanceof ZodError
        ? new AppError(
            "VALIDATION_ERROR",
            "Check the information provided and try again.",
            400,
          )
        : new AppError(
            "INTERNAL_SERVER_ERROR",
            "Something went wrong. Please try again.",
            500,
          );
  const body: ApiFailure = {
    success: false,
    error: { code: safeError.code, message: safeError.message },
  };
  return Response.json(body, {
    status: safeError.statusCode,
    headers: responseHeaders(requestId),
  });
}

function responseHeaders(requestId?: string): HeadersInit {
  return {
    "Cache-Control": "no-store",
    ...(requestId ? { "X-Request-Id": requestId } : {}),
  };
}
