import { performanceRoute } from "@/lib/auth/performance-api";
export const POST = performanceRoute("renewals.decide", { id: "id" });
