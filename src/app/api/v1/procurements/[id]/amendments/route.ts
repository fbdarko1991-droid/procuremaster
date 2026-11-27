import { apiHandler } from "@/lib/auth/api-handler";
import { procurement } from "@/lib/auth/procurement";
import { readJson } from "@/lib/auth/request-security";
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return apiHandler(
    async () =>
      (await procurement("procurements.amend")).amend(
        (await context.params).id,
        await readJson(request, 4 * 1024 * 1024),
      ),
    { mutation: true },
  )(request);
}
