import { operationsRoute } from "@/lib/auth/operations-api";
export const POST = (r: Request) => operationsRoute("contracts", "sweep")(r);
