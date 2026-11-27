import { apiHandler } from "@/lib/auth/api-handler";
import { vendorPortal } from "@/lib/auth/vendor";
import { vendorInvitationListSchema } from "@/schemas/vendor";
import { successResponse } from "@/lib/api-response";
export const GET = apiHandler(async (request) => {
  const query = vendorInvitationListSchema.parse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  const result = await (await vendorPortal()).invitations(query);
  return successResponse(result.items, {
    page: query.page,
    pageSize: query.pageSize,
    totalRecords: result.total,
    totalPages: Math.ceil(result.total / query.pageSize),
  });
});
