import type { Criterion, RfpSection } from "@/types/procurement";
export type VendorStatus =
  "INVITED" | "ACTIVE" | "SUSPENDED" | "BLACKLISTED" | "ARCHIVED";
export interface VendorCompany {
  id: string;
  code: string;
  legalName: string;
  displayName: string;
  website: string;
  taxId: string;
  country: string;
  state: string;
  city: string;
  address: string;
  status: VendorStatus;
  onboardingDate: string | null;
  revision: number;
  completionPercent: number;
}
export interface VendorContact {
  id: string;
  vendorId: string;
  email: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  title: string;
  isPrimaryContact: boolean;
  status: "INVITED" | "ACTIVE" | "SUSPENDED" | "DISABLED";
}
export interface VendorIdentity {
  company: VendorCompany;
  contact: VendorContact;
  onboardingComplete: boolean;
}
export interface VendorHistory {
  id: string;
  description: string;
  actorName: string;
  createdAt: string;
}
export interface VendorRecord extends VendorCompany {
  contacts: VendorContact[];
  history: VendorHistory[];
}
export interface VendorInvitation {
  id: string;
  rfpId: string;
  rfpCode: string;
  rfpTitle: string;
  status: string;
  submissionDeadline: string | null;
  invitedAt: string;
  viewedAt: string | null;
  respondedAt: string | null;
}
export interface VendorRfp {
  id: string;
  code: string;
  title: string;
  status: string;
  submissionDeadline: string | null;
  sections: RfpSection[];
  criteria: Criterion[];
  publishedAt: string;
  versionNumber: number;
  invitationId: string;
}
export interface VendorDashboard {
  activeInvitations: number;
  complianceDocuments: number;
  onboardingComplete: boolean;
  recentInvitations: VendorInvitation[];
}
export interface ActivationContext {
  companyName: string;
  email: string;
  firstName: string;
  lastName: string;
}
