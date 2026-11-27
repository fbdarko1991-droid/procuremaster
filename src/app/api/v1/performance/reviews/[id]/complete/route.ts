import { performanceRoute } from "@/lib/auth/performance-api";
export const POST = performanceRoute("reviews.complete", { id: "id" });
