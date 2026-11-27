import { operationsRoute } from "@/lib/auth/operations-api";
export const GET = (r: Request) => operationsRoute("pos", "list", false)(r);
export const POST = (r: Request) => operationsRoute("pos", "create", false)(r);
