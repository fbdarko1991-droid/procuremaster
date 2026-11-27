import { operationsRoute } from "@/lib/auth/operations-api";
export const GET = (r: Request) =>
  operationsRoute("invoices", "list", false)(r);
export const POST = (r: Request) =>
  operationsRoute("invoices", "create", false)(r);
