import { apiHandler } from "@/lib/auth/api-handler";
import { vendorPortal } from "@/lib/auth/vendor";
export async function GET(
  request: Request,
  c: { params: Promise<{ id: string }> },
) {
  return apiHandler(async () =>
    (await vendorPortal()).invitation((await c.params).id),
  )(request);
}
