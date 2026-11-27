import { apiHandler } from "@/lib/auth/api-handler";
import { vendorAdministration } from "@/lib/auth/vendor";
import { readJson } from "@/lib/auth/request-security";
import { vendorListSchema } from "@/schemas/vendor";
import { successResponse } from "@/lib/api-response";
export const GET = apiHandler(async (request) => {
  const query = vendorListSchema.parse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  const result = await (await vendorAdministration("vendors.read")).list(query);
  return successResponse(result.items, {
    page: query.page,
    pageSize: query.pageSize,
    totalRecords: result.total,
    totalPages: Math.ceil(result.total / query.pageSize),
  });
});
export const POST = apiHandler(
  async (request) =>
    (await vendorAdministration("vendors.manage")).create(
      await readJson(request),
    ),
  { mutation: true },
);
