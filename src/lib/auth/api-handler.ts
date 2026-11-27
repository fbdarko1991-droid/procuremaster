import "server-only";
import { successResponse, errorResponse } from "@/lib/api-response";
import { parseEnvironment } from "@/lib/env";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { createLogger } from "@/lib/logger";
import { AppError } from "@/lib/errors";

export function apiHandler(
  action: (request: Request) => Promise<unknown>,
  options: { mutation?: boolean } = {},
) {
  return async (request: Request): Promise<Response> => {
    const requestId = crypto.randomUUID();
    try {
      if (options.mutation)
        assertSameOrigin(request, parseEnvironment(process.env).appUrl);
      const data = await action(request);
      if (data instanceof Response) {
        data.headers.set("X-Request-Id", requestId);
        return data;
      }
      return successResponse(data, {}, requestId);
    } catch (error) {
      createLogger().error({
        code: error instanceof AppError ? error.code : "INTERNAL_SERVER_ERROR",
        requestId,
        operation: "authorization",
      });
      return errorResponse(error, requestId);
    }
  };
}
