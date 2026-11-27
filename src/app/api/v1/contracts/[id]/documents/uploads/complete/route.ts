import { operationsDocumentRoute } from "@/lib/auth/operations-api";
export const maxDuration = 60;
export const POST = operationsDocumentRoute("contracts", "complete", false);
