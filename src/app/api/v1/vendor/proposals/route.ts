import { proposalRoute } from "@/lib/auth/proposal-api";
export const GET = (request: Request) =>
  proposalRoute("vendor", "list")(request);
export const POST = (request: Request) =>
  proposalRoute("vendor", "create")(request);
