import { apiHandler } from "@/lib/auth/api-handler";
import { administration } from "@/lib/auth/administration";
import { readJson } from "@/lib/auth/request-security";
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return apiHandler(
    async (req) =>
      (await administration("identity.roles.manage")).updateRole(
        (await params).id,
        await readJson(req),
      ),
    { mutation: true },
  )(request);
}
