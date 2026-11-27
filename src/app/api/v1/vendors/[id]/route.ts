import { apiHandler } from "@/lib/auth/api-handler";
import { vendorAdministration } from "@/lib/auth/vendor";
import { readJson } from "@/lib/auth/request-security";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, c: Context) {
  return apiHandler(async () =>
    (await vendorAdministration("vendors.read")).get((await c.params).id),
  )(request);
}
export async function PUT(request: Request, c: Context) {
  return apiHandler(
    async () =>
      (await vendorAdministration("vendors.manage")).save(
        (await c.params).id,
        await readJson(request),
      ),
    { mutation: true },
  )(request);
}
