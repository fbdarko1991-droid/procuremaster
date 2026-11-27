import { apiHandler } from "@/lib/auth/api-handler";
import { administration } from "@/lib/auth/administration";
import { readJson } from "@/lib/auth/request-security";
import { successResponse } from "@/lib/api-response";
import { userListSchema } from "@/schemas/identity";
export const GET = apiHandler(async (request) => {
  const service = await administration("identity.users.read");
  const query = userListSchema.parse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  const result = await service.listUsers(query);
  return successResponse(result.items, {
    page: query.page,
    pageSize: query.pageSize,
    totalRecords: result.total,
    totalPages: Math.ceil(result.total / query.pageSize),
  });
});
export const POST = apiHandler(
  async (request) =>
    (await administration("identity.users.manage")).createUser(
      await readJson(request),
    ),
  { mutation: true },
);
