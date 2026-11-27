import { proposalRoute } from "@/lib/auth/proposal-api";
export const GET = (request: Request) =>
  proposalRoute("manager", "list")(request);
