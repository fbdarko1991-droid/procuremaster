import { apiHandler } from "@/lib/auth/api-handler";
import { vendorPortal } from "@/lib/auth/vendor";
export async function POST(
  request: Request,
  c: { params: Promise<{ id: string }> },
) {
  return apiHandler(
    async () => (await vendorPortal()).acknowledge((await c.params).id),
    { mutation: true },
  )(request);
}
