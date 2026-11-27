import { apiHandler } from "@/lib/auth/api-handler";
import { vendorAuth } from "@/lib/auth/vendor";
import { readJson } from "@/lib/auth/request-security";
export const POST = apiHandler(
  async (request) => (await vendorAuth()).confirm(await readJson(request)),
  { mutation: true },
);
