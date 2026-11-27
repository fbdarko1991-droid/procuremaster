import { apiHandler } from "@/lib/auth/api-handler";
import { refreshAnalyticsDashboard } from "@/lib/auth/analytics-dashboard";

export const maxDuration = 60;
export const POST = apiHandler(refreshAnalyticsDashboard, { mutation: true });
