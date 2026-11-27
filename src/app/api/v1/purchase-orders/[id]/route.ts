import { operationsRoute } from "@/lib/auth/operations-api";
export const GET = operationsRoute("pos", "get", false);
export const PUT = operationsRoute("pos", "save", false);
