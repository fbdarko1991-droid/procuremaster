import { apiHandler } from "@/lib/auth/api-handler";
import { vendorAuth } from "@/lib/auth/vendor";
export const GET = apiHandler(async () =>
  (await vendorAuth()).activationContext(),
);
