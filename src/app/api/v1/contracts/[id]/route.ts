import { operationsRoute } from "@/lib/auth/operations-api";
export const GET = operationsRoute("contracts", "get", false);
export const PUT = operationsRoute("contracts", "save", false);
