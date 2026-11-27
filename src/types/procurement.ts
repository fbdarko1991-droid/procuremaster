export interface Department {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: "ACTIVE" | "INACTIVE";
  headUserId: string | null;
}
export interface Criterion {
  id?: string;
  name: string;
  weight: string;
}
export type ReviewStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "CLARIFICATION_REQUIRED"
  | "APPROVED"
  | "REJECTED"
  | "ARCHIVED";
export interface Procurement {
  id: string;
  code: string;
  title: string;
  description: string;
  descriptionRichText: string | null;
  businessJustification: string;
  estimatedBudget: string | null;
  requiredDeliveryDate: string | null;
  departmentId: string | null;
  departmentName: string | null;
  ownerId: string;
  ownerName: string;
  reviewStatus: ReviewStatus;
  status: string;
  stage: string;
  revision: number;
  wizardStep: number;
  requirements: string[];
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
}
export interface ProcurementEvent {
  id: string;
  type: string;
  description: string;
  actorName: string;
  createdAt: string;
}
export interface Amendment {
  id: string;
  number: number;
  reason: string;
  summary: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  createdAt: string;
  decisionComment: string | null;
  changes?: Partial<
    Pick<
      Procurement,
      | "title"
      | "description"
      | "descriptionRichText"
      | "businessJustification"
      | "estimatedBudget"
      | "requiredDeliveryDate"
      | "requirements"
    >
  >;
}
export interface ProcurementDetail extends Procurement {
  timeline: ProcurementEvent[];
  amendments: Amendment[];
  criteria: Criterion[];
  rfpId: string | null;
}
export type RfpSectionKey =
  | "overview"
  | "objectives"
  | "scope"
  | "requirements"
  | "qualifications"
  | "evaluation"
  | "submission"
  | "timeline"
  | "terms";
export interface RfpSection {
  key: RfpSectionKey;
  title: string;
  body: string;
  richText?: string | null;
  aiGenerated?: boolean;
}
export interface Rfp {
  id: string;
  code: string;
  procurementRequestId: string;
  procurementCode: string;
  title: string;
  status: "DRAFT" | "UNDER_REVIEW" | "PUBLISHED" | "CLOSED" | "CANCELLED";
  submissionDeadline: string | null;
  revision: number;
  versionNumber: number;
  generatedByAi: boolean;
  sections: RfpSection[];
  criteria: Criterion[];
  createdAt: string;
  updatedAt: string;
}
export interface RfpVersion {
  id: string;
  versionNumber: number;
  title: string;
  sections: RfpSection[];
  criteria: Criterion[];
  submissionDeadline: string | null;
  generatedByAi: boolean;
  changeSummary: string;
  authorName: string;
  createdAt: string;
}
export interface RfpDetail extends Rfp {
  versions: RfpVersion[];
}
export interface Notification {
  id: string;
  title: string;
  message: string;
  href: string;
  createdAt: string;
  readAt: string | null;
}
export interface ProcurementDashboard {
  requestCounts: Record<string, number>;
  rfpCounts: Record<string, number>;
  recentRequests: Procurement[];
  recentRfps: Rfp[];
  unreadNotifications: number;
}
