import { performanceRoute } from "@/lib/auth/performance-api";
export const GET = performanceRoute("renewals.list");
export const POST = performanceRoute("renewals.start");
