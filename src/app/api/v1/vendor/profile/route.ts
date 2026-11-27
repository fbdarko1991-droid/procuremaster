import { apiHandler } from "@/lib/auth/api-handler";
import { vendorPortal } from "@/lib/auth/vendor";
import { readJson } from "@/lib/auth/request-security";
export const GET = apiHandler(async () => (await vendorPortal(true)).profile());
export const PUT = apiHandler(
  async (request) =>
    (await vendorPortal(true)).saveProfile(await readJson(request)),
  { mutation: true },
);
