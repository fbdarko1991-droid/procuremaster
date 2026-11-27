export type AiJobType =
  | "DOCUMENT_EXTRACTION"
  | "COMPLIANCE_REVIEW"
  | "VENDOR_SCORING"
  | "VENDOR_RECOMMENDATION"
  | "COMPARISON_REPORT"
  | "RFP_GENERATION"
  | "CONTRACT_EXTRACTION"
  | "RENEWAL_RECOMMENDATION";
export type AiJobStatus =
  "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED" | "CANCELLED";
export interface AiJob {
  id: string;
  code: string;
  jobType: AiJobType;
  status: AiJobStatus;
  entityType: string;
  entityId: string;
  entityLabel: string;
  proposalVersionId: string | null;
  revision: number;
  attemptCount: number;
  failureReason: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}
export interface AiSource {
  documentId: string;
  versionId: string;
  locator: string;
  quote: string;
  verified: boolean;
}
export interface AiField {
  key: string;
  label: string;
  value: string | null;
  confidence: number;
  sources: AiSource[];
}
export interface AiResult {
  id: string;
  jobId: string;
  type: AiJobType;
  version: number;
  confidence: number;
  summary: string;
  data: Record<string, unknown>;
  reviewStatus: "PENDING" | "ACCEPTED" | "OVERRIDDEN";
  revision: number;
  stale: boolean;
  createdAt: string;
}
export interface AiEvent {
  id: string;
  type: string;
  description: string;
  actorName: string;
  createdAt: string;
}
export interface AiJobDetail extends AiJob {
  reviewContext: {
    proposalIds: string[];
    criterionIds: string[];
    proposalDocuments: Record<string, string[]>;
  };
  documents: {
    id: string;
    versionId: string;
    fileName: string;
    mimeType: string;
  }[];
  results: AiResult[];
  executions: {
    id: string;
    number: number;
    status: AiJobStatus;
    modelName: string;
    startedAt: string;
    completedAt: string | null;
    failureReason: string | null;
  }[];
  history: AiEvent[];
}
export interface EvaluationSummary {
  id: string;
  procurementId: string;
  procurementCode: string;
  title: string;
  status: "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";
  revision: number;
  version: number;
  stale: boolean;
  createdAt: string;
}
export interface EvaluationDetail extends EvaluationSummary {
  criteria: { id: string; name: string; weight: string }[];
  vendors: {
    proposalId: string;
    proposalVersionId: string;
    vendorId: string;
    vendorName: string;
    proposedValue: string;
    currencyCode: string;
    overallScore: number;
    ranking: number;
    confidence: number;
    components: {
      criterionId: string;
      name: string;
      weight: string;
      score: number;
      weightedScore: number;
      explanation: string;
    }[];
    strengths: string[];
    weaknesses: string[];
  }[];
  recommendation: AiResult | null;
  report: AiResult | null;
  history: AiEvent[];
}
