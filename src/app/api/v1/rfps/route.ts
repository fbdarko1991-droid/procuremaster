import { apiHandler } from "@/lib/auth/api-handler";
import { procurement } from "@/lib/auth/procurement";
import { readJson } from "@/lib/auth/request-security";
import { successResponse } from "@/lib/api-response";
import { rfpListSchema } from "@/schemas/procurement";
export const GET = apiHandler(async (request) => {
  const query = rfpListSchema.parse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  const result = await (await procurement()).listRfps(query);
  return successResponse(result.items, {
    page: query.page,
    pageSize: query.pageSize,
    totalRecords: result.total,
    totalPages: Math.ceil(result.total / query.pageSize),
  });
});
export const POST = apiHandler(
  async (request) =>
    (await procurement("rfps.manage")).createRfp(await readJson(request)),
  { mutation: true },
);
