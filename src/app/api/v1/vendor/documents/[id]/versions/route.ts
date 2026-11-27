import { apiHandler } from "@/lib/auth/api-handler";
import { vendorDocuments } from "@/lib/auth/vendor";
export async function GET(
  request: Request,
  c: { params: Promise<{ id: string }> },
) {
  return apiHandler(async () =>
    (await vendorDocuments()).versions((await c.params).id),
  )(request);
}
