import { performanceRoute } from "@/lib/auth/performance-api";
export const GET = performanceRoute("compliance.documents", {
  contractId: "contractId",
});
