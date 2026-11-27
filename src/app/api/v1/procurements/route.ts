import { apiHandler } from "@/lib/auth/api-handler";
import { procurement } from "@/lib/auth/procurement";
import { readJson } from "@/lib/auth/request-security";
import { successResponse } from "@/lib/api-response";
import { procurementListSchema } from "@/schemas/procurement";
export const GET = apiHandler(async (request) => {
  const query = procurementListSchema.parse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  const result = await (await procurement()).listRequests(query);
  return successResponse(result.items, {
    page: query.page,
    pageSize: query.pageSize,
    totalRecords: result.total,
    totalPages: Math.ceil(result.total / query.pageSize),
  });
});
export const POST = apiHandler(
  async (request) =>
    (await procurement("procurements.create")).createRequest(
      await readJson(request, 4 * 1024 * 1024),
    ),
  { mutation: true },
);
