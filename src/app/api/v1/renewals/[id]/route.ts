import { performanceRoute } from "@/lib/auth/performance-api";
export const GET = performanceRoute("renewals.get", { id: "id" });
