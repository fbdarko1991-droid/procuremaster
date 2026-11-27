import { operationsRoute } from "@/lib/auth/operations-api";
export const GET = (r: Request) => operationsRoute("dashboard", "dashboard")(r);
