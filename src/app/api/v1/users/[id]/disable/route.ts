import { apiHandler } from "@/lib/auth/api-handler";
import { administration } from "@/lib/auth/administration";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return apiHandler(
    async () =>
      (await administration("identity.users.manage")).disableUser(
        (await params).id,
      ),
    { mutation: true },
  )(request);
}
