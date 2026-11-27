import { operationsRoute } from "@/lib/auth/operations-api";
export const GET = (r: Request) =>
  operationsRoute("contracts", "list", false)(r);
export const POST = (r: Request) =>
  operationsRoute("contracts", "create", false)(r);
