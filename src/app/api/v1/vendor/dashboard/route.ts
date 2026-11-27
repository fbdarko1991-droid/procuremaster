import { apiHandler } from "@/lib/auth/api-handler";
import { vendorPortal } from "@/lib/auth/vendor";
export const GET = apiHandler(async () =>
  (await vendorPortal(true)).dashboard(),
);
