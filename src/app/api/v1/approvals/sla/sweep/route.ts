import { approvalRoute } from "@/lib/auth/approval-api";
export const POST = (request: Request) => approvalRoute("sweep")(request);
