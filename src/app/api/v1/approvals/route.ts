import { approvalRoute } from "@/lib/auth/approval-api";
export const GET = (request: Request) => approvalRoute("list")(request);
export const POST = (request: Request) => approvalRoute("start")(request);
