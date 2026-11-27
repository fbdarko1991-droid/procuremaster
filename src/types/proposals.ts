export type ProposalStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "UPDATED"
  | "UNDER_REVIEW"
  | "CLARIFICATION_REQUIRED"
  | "SHORTLISTED"
  | "SELECTED"
  | "NOT_SHORTLISTED"
  | "WITHDRAWN";
export type ProposalDocumentRole =
  "PROPOSAL" | "PRICING" | "TECHNICAL" | "SUPPORTING";
export interface ProposalDraft {
  title: string;
  executiveSummary: string;
  proposedValue: string | null;
  currencyCode: string;
  submissionNotes: string;
  revision: number;
  wizardStep: number;
  updatedAt: string;
}
export interface ProposalCompleteness {
  executiveSummary: boolean;
  pricing: boolean;
  proposalDocument: boolean;
  compliance: boolean;
  complete: boolean;
  missing: string[];
}
export interface ProposalSummary {
  id: string;
  code: string | null;
  rfpId: string;
  rfpCode: string;
  rfpTitle: string;
  vendorId: string;
  vendorName: string;
  title: string;
  status: ProposalStatus;
  currentVersionNumber: number;
  submittedAt: string | null;
  withdrawnAt: string | null;
  proposedValue: string | null;
  currencyCode: string;
  aiStatus: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
  revision: number;
  deadline: string;
  locked: boolean;
  completeness: ProposalCompleteness;
}
export interface ProposalEvent {
  id: string;
  type: string;
  description: string;
  actorName: string;
  createdAt: string;
}
export interface ProposalVersion {
  id: string;
  versionNumber: number;
  title: string;
  executiveSummary: string;
  proposedValue: string;
  currencyCode: string;
  submissionNotes: string;
  authorName: string;
  createdAt: string;
}
export interface ProposalClarification {
  id: string;
  subject: string;
  request: string;
  response: string | null;
  status: "OPEN" | "AWAITING_VENDOR_RESPONSE" | "RESPONDED" | "CLOSED";
  revision: number;
  requestedByName: string;
  respondedByName: string | null;
  requestedAt: string;
  respondedAt: string | null;
  closedAt: string | null;
}
export interface ProposalDetail extends ProposalSummary {
  invitationId: string;
  draft: ProposalDraft | null;
  versions: ProposalVersion[];
  clarifications: ProposalClarification[];
  history: ProposalEvent[];
  lateAttempts: ProposalEvent[];
}
