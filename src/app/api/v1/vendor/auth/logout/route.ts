import { apiHandler } from "@/lib/auth/api-handler";
import { vendorAuth } from "@/lib/auth/vendor";
import { clearVendorSessionCookies } from "@/lib/supabase/vendor-session";
export const POST = apiHandler(
  async () => {
    try {
      return await (await vendorAuth()).logout();
    } finally {
      await clearVendorSessionCookies();
    }
  },
  { mutation: true },
);
