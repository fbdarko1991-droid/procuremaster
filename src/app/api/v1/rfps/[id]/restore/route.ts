import { apiHandler } from "@/lib/auth/api-handler";
import { procurement } from "@/lib/auth/procurement";
import { readJson } from "@/lib/auth/request-security";
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return apiHandler(
    async () =>
      (await procurement("rfps.manage")).restoreRfp(
        (await context.params).id,
        await readJson(request),
      ),
    { mutation: true },
  )(request);
}
