import { apiHandler } from "@/lib/auth/api-handler";
import { getAnalyticsDashboard } from "@/lib/auth/analytics-dashboard";

export const GET = apiHandler(getAnalyticsDashboard);
