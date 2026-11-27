import type { AiJob } from "@/types/intelligence";
export interface OperationEvent {
  id: string;
  type: string;
  description: string;
  actorName: string;
  createdAt: string;
}
export type ContractStatus =
  | "DRAFT"
  | "PENDING_SIGNATURE"
  | "ACTIVE"
  | "EXPIRING_SOON"
  | "EXPIRED"
  | "TERMINATED";
export interface Contract {
  id: string;
  code: string;
  procurementId: string;
  procurementCode: string;
  vendorId: string;
  vendorName: string;
  departmentName: string | null;
  title: string;
  description: string;
  notes: string;
  value: string;
  currencyCode: string;
  startDate: string;
  endDate: string;
  status: ContractStatus;
  version: number;
  revision: number;
  signedAt: string | null;
  terminatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface ContractDetail extends Contract {
  history: OperationEvent[];
  versions: {
    id: string;
    version: number;
    snapshot: Record<string, unknown>;
    reason: string;
    createdAt: string;
  }[];
  amendments: {
    id: string;
    code: string;
    number: number;
    reason: string;
    summary: string;
    previousValue: string;
    revisedValue: string;
    effectiveDate: string;
    status: string;
    createdAt: string;
  }[];
  renewals: {
    id: string;
    code: string;
    number: number;
    previousEndDate: string;
    renewedEndDate: string;
    reason: string;
    status: string;
    createdAt: string;
  }[];
  financials: {
    contractValue: string;
    totalPoValue: string;
    totalInvoiceValue: string;
    invoiceCount: number;
    currencyCode: string;
  };
  aiJobs: AiJob[];
}
export type PurchaseOrderStatus =
  | "DRAFT"
  | "ISSUED"
  | "ACKNOWLEDGED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";
export interface PurchaseOrder {
  id: string;
  code: string;
  contractId: string;
  contractCode: string;
  procurementId: string;
  vendorId: string;
  vendorName: string;
  title: string;
  description: string;
  notes: string;
  value: string;
  currencyCode: string;
  issueDate: string | null;
  expectedDeliveryDate: string | null;
  status: PurchaseOrderStatus;
  currentVersion: number;
  publishedVersion: number;
  revision: number;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface PurchaseOrderDetail extends PurchaseOrder {
  history: OperationEvent[];
  versions: {
    id: string;
    version: number;
    title: string;
    description: string;
    value: string;
    currencyCode: string;
    expectedDeliveryDate: string | null;
    reason: string | null;
    issuedAt: string | null;
    acknowledgedAt: string | null;
    acknowledgmentNotes: string | null;
  }[];
}
export type InvoiceStatus =
  "RECEIVED" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "PAID";
export interface Invoice {
  id: string;
  code: string;
  purchaseOrderId: string;
  poCode: string;
  contractId: string;
  contractCode: string;
  vendorId: string;
  vendorName: string;
  invoiceNumber: string;
  description: string;
  notes: string;
  value: string;
  currencyCode: string;
  invoiceDate: string;
  dueDate: string | null;
  status: InvoiceStatus;
  revision: number;
  receivedAt: string;
  createdAt: string;
  updatedAt: string;
}
export interface InvoiceDetail extends Invoice {
  history: OperationEvent[];
}
export interface OperationsDashboard {
  contracts: { active: number; expiring: number; expired: number };
  purchaseOrders: { active: number; overdue: number; completed: number };
  invoices: { open: number; paid: number; total: number };
  totals: {
    currencyCode: string;
    contractValue: string;
    poValue: string;
    invoiceValue: string;
  }[];
}
export interface EligibleProcurement {
  procurementId: string;
  procurementCode: string;
  title: string;
  vendorId: string;
  vendorName: string;
  value: string;
  currencyCode: string;
}
