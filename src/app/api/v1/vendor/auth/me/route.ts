import { apiHandler } from "@/lib/auth/api-handler";
import { requireVendorSession } from "@/lib/auth/vendor-session";
export const GET = apiHandler(
  async () => (await requireVendorSession({ allowOnboarding: true })).identity,
);
