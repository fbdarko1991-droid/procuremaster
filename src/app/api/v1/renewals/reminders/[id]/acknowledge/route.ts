import { performanceRoute } from "@/lib/auth/performance-api";
export const POST = performanceRoute(
  "reminders.acknowledge",
  { id: "id" },
  false,
);
