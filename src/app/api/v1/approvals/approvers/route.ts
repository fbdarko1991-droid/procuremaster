import { approvalRoute } from "@/lib/auth/approval-api";
export const GET = (request: Request) => approvalRoute("approvers")(request);
