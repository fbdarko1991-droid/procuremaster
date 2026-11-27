import { apiHandler } from "@/lib/auth/api-handler";
import { administration } from "@/lib/auth/administration";
import { readJson } from "@/lib/auth/request-security";
export const GET = apiHandler(async () =>
  (await administration("identity.roles.read")).listRoles(),
);
export const POST = apiHandler(
  async (request) =>
    (await administration("identity.roles.manage")).createRole(
      await readJson(request),
    ),
  { mutation: true },
);
