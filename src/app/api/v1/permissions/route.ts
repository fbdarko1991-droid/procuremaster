import { apiHandler } from "@/lib/auth/api-handler";
import { administration } from "@/lib/auth/administration";
export const GET = apiHandler(async () =>
  (await administration("identity.roles.read")).listPermissions(),
);
