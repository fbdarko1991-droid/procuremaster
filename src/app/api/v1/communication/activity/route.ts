import { apiHandler } from "@/lib/auth/api-handler";
import { communicationRepository } from "@/lib/auth/communication-api";
import { AppError } from "@/lib/errors";
import {
  communicationListSchema,
  globalActivityResultSchema,
} from "@/schemas/communication";

export const GET = apiHandler(async (request) => {
  const repository = await communicationRepository(false);
  const query = communicationListSchema.parse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  const result = globalActivityResultSchema.safeParse(
    await repository.rpc("communication_global_activity", {
      p_before: query.before ?? null,
      p_limit: query.limit,
    }),
  );
  if (!result.success)
    throw new AppError(
      "INTERNAL_SERVER_ERROR",
      "The activity feed is unavailable. Please try again.",
      503,
    );
  return result.data;
});
