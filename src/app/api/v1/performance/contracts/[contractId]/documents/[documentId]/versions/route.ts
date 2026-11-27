import { performanceRoute } from "@/lib/auth/performance-api";
export const GET = performanceRoute("compliance.versions", {
  contractId: "contractId",
  documentId: "documentId",
});
