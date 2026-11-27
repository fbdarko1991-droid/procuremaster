import { apiHandler } from "@/lib/auth/api-handler";
import { vendorAdministration } from "@/lib/auth/vendor";
import { readJson } from "@/lib/auth/request-security";
export async function POST(
  request: Request,
  c: { params: Promise<{ id: string }> },
) {
  return apiHandler(
    async () =>
      (await vendorAdministration("vendors.invite")).inviteContact(
        (await c.params).id,
        await readJson(request),
      ),
    { mutation: true },
  )(request);
}
