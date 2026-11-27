import { apiHandler } from "@/lib/auth/api-handler";
import { procurement } from "@/lib/auth/procurement";
import { readJson } from "@/lib/auth/request-security";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  return apiHandler(async () =>
    (await procurement()).getRequest((await context.params).id),
  )(request);
}
export async function PUT(request: Request, context: Context) {
  return apiHandler(
    async () =>
      (await procurement("procurements.edit_own")).saveRequest(
        (await context.params).id,
        await readJson(request, 4 * 1024 * 1024),
      ),
    { mutation: true },
  )(request);
}
