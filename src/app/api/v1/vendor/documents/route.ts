import { apiHandler } from "@/lib/auth/api-handler";
import { vendorDocuments } from "@/lib/auth/vendor";
import { documentListSchema } from "@/schemas/documents";
import { successResponse } from "@/lib/api-response";
export const GET = apiHandler(async (request) => {
  const q = documentListSchema.parse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  const r = await (await vendorDocuments()).list(q);
  return successResponse(r.items, {
    page: q.page,
    pageSize: q.pageSize,
    totalRecords: r.total,
    totalPages: Math.ceil(r.total / q.pageSize),
  });
});
