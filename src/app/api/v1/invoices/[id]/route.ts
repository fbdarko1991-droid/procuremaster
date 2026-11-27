import { operationsRoute } from "@/lib/auth/operations-api";
export const GET = operationsRoute("invoices", "get", false);
export const PUT = operationsRoute("invoices", "save", false);
