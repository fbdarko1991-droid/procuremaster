export type ApprovalStatus =
  "IN_PROGRESS" | "APPROVED" | "REJECTED" | "CANCELLED";
export interface ApprovalSummary {
  priority: string;
  id: string;
  code: string;
  procurementId: string;
  procurementCode: string;
  title: string;
  status: ApprovalStatus;
  currentStepNumber: number;
  attemptNumber: number;
  revision: number;
  startedAt: string;
  completedAt: string | null;
  recommendedVendorName: string;
  budgetAmount: string;
  currencyCode: string;
  overdueCount: number;
  selectedProposalId: string | null;
}
export interface ApprovalTask {
  id: string;
  code: string;
  workflowId: string;
  stepNumber: number;
  stepName: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | "EXPIRED";
  assignedUserId: string;
  assignedName: string;
  dueAt: string;
  completedAt: string | null;
  decision: "APPROVED" | "REJECTED" | null;
  comments: string | null;
  slaStatus: "ON_TRACK" | "BREACHED" | "COMPLETED";
  elapsedHours: number;
  slaTargetHours: number;
}
export interface ApprovalCandidate {
  proposalId: string;
  proposalVersionId: string;
  proposalCode: string;
  vendorName: string;
  title: string;
  proposedValue: string;
  currencyCode: string;
}
export interface ApprovalPacket {
  businessJustification: string;
  comparisonSummary: string;
  budgetAmount: string;
  currencyCode: string;
  recommendedProposalId: string;
  shortlisted: ApprovalCandidate[];
  authorship: "HUMAN";
}
export interface ApprovalEvent {
  id: string;
  type: string;
  description: string;
  actorName: string;
  createdAt: string;
}
export interface ApprovalDetail extends ApprovalSummary {
  evaluationReport?: {
    evaluationId: string;
    reportId: string;
    version: number;
    summary: string;
    narrative: string;
    recommendation: string;
    confidence: number;
    vendors: {
      vendorName: string;
      proposedValue: string;
      currencyCode: string;
    }[];
  } | null;
  packet: ApprovalPacket;
  tasks: ApprovalTask[];
  history: ApprovalEvent[];
  canDecide: boolean;
  canSelect: boolean;
}
export interface ApprovalApprovers {
  departmentHeads: { id: string; name: string }[];
  financeApprovers: { id: string; name: string }[];
}
