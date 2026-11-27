import { performanceRoute } from "@/lib/auth/performance-api";
export const GET = performanceRoute("reviews.get", { id: "id" });
export const PUT = performanceRoute("reviews.save", { id: "id" });
