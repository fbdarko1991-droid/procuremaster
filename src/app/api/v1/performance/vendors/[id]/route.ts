import { performanceRoute } from "@/lib/auth/performance-api";
export const GET = performanceRoute("profiles.get", { vendorId: "id" });
