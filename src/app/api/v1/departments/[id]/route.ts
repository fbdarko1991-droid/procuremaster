import { apiHandler } from "@/lib/auth/api-handler";
import { procurement } from "@/lib/auth/procurement";
import { readJson } from "@/lib/auth/request-security";
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return apiHandler(
    async () =>
      (await procurement("departments.manage")).saveDepartment(
        await readJson(request),
        (await context.params).id,
      ),
    { mutation: true },
  )(request);
}
