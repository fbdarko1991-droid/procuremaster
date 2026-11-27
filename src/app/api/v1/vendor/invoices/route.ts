import { operationsRoute } from "@/lib/auth/operations-api";
export const GET = (r: Request) => operationsRoute("invoices", "list", true)(r);
export const POST = (r: Request) =>
  operationsRoute("invoices", "create", true)(r);
