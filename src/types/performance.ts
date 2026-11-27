import type { AiJob, AiResult } from "@/types/intelligence";
export interface PerformanceEvent {
  id: string;
  type: string;
  description: string;
  actorName: string;
  createdAt: string;
}
export interface PerformanceSummary {
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  reviewCount: number;
  deliveryScore: number | null;
  complianceScore: number | null;
  overallScore: number | null;
  trend: "IMPROVING" | "DECLINING" | "STABLE" | null;
  activeContracts: number;
  activePos: number;
  risks: string[];
}
export interface PerformanceReview {
  id: string;
  code: string;
  vendorId: string;
  contractId: string;
  contractCode: string;
  periodStart: string;
  periodEnd: string;
  status: "DRAFT" | "COMPLETED";
  revision: number;
  deliveryScore: number | null;
  complianceScore: number | null;
  overallScore: number | null;
  summary: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
  snapshot: Record<string, unknown>;
}
export interface PerformanceProfile extends PerformanceSummary {
  contracts: { id: string; code: string; title: string; status: string }[];
  deliveries: {
    id: string;
    purchaseOrderId: string;
    poCode: string;
    contractId: string;
    expectedDate: string | null;
    actualDate: string | null;
    onTime: boolean | null;
  }[];
  compliance: {
    id: string;
    contractId: string;
    name: string;
    documentId: string | null;
    versionId: string | null;
    validFrom: string | null;
    expiresAt: string | null;
    verified: boolean;
    status: "VALID" | "MISSING" | "EXPIRED" | "NOT_YET_VALID" | "NEEDS_REVIEW";
    revision: number;
  }[];
  reviews: PerformanceReview[];
  trends: {
    month: string;
    deliveryScore: number | null;
    complianceScore: number | null;
    overallScore: number;
  }[];
  history: PerformanceEvent[];
}
export type RenewalStatus =
  | "UPCOMING"
  | "IN_REVIEW"
  | "REVIEW_LATER"
  | "RENEWED"
  | "NOT_RENEWED"
  | "EXPIRED";
export interface RenewalSummary {
  id: string;
  contractId: string;
  contractCode: string;
  vendorId: string;
  vendorName: string;
  title: string;
  endDate: string;
  value: string;
  currencyCode: string;
  status: RenewalStatus;
  currentTerm: boolean;
  revision: number;
  reviewLaterOn: string | null;
  decision: "RENEW" | "DO_NOT_RENEW" | "REVIEW_LATER" | null;
  renewedEndDate: string | null;
  createdAt: string;
}
export interface RenewalDetail extends RenewalSummary {
  performance: PerformanceSummary;
  contributions: {
    id: string;
    authorName: string;
    role: string;
    recommendation:
      "RENEW" | "RENEW_WITH_CONDITIONS" | "DO_NOT_RENEW" | "REVIEW_LATER";
    notes: string;
    createdAt: string;
  }[];
  reminders: {
    id: string;
    type: string;
    scheduledDate: string;
    sentAt: string | null;
    acknowledgedAt: string | null;
  }[];
  history: PerformanceEvent[];
  aiJobs: AiJob[];
  aiRecommendation: AiResult | null;
}
