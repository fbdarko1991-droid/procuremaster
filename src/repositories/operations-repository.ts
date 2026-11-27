import "server-only";
import { z } from "zod";
import { VendorRepository } from "@/repositories/vendor-repository";
import { AppError } from "@/lib/errors";
import {
  contractStatusSchema,
  poStatusSchema,
  invoiceStatusSchema,
} from "@/schemas/operations";
import { aiJobResult } from "@/repositories/intelligence-repository";
const id = z.uuid(),
  s = z.string(),
  nullable = s.nullable(),
  n = z.number().int();
const event = z.object({
  id,
  type: s,
  description: s,
  actorName: s,
  createdAt: s,
});
export const contractResult = z.object({
  id,
  code: s,
  procurementId: id,
  procurementCode: s,
  vendorId: id,
  vendorName: s,
  departmentName: nullable,
  title: s,
  description: s,
  notes: s,
  value: s,
  currencyCode: s,
  startDate: s,
  endDate: s,
  status: contractStatusSchema,
  version: n,
  revision: n,
  signedAt: nullable,
  terminatedAt: nullable,
  createdAt: s,
  updatedAt: s,
});
export const contractDetailResult = contractResult.extend({
  history: z.array(event),
  versions: z.array(
    z.object({
      id,
      version: n,
      snapshot: z.record(s, z.unknown()),
      reason: s,
      createdAt: s,
    }),
  ),
  amendments: z.array(
    z.object({
      id,
      code: s,
      number: n,
      reason: s,
      summary: s,
      previousValue: s,
      revisedValue: s,
      effectiveDate: s,
      status: s,
      createdAt: s,
    }),
  ),
  renewals: z.array(
    z.object({
      id,
      code: s,
      number: n,
      previousEndDate: s,
      renewedEndDate: s,
      reason: s,
      status: s,
      createdAt: s,
    }),
  ),
  financials: z.object({
    contractValue: s,
    totalPoValue: s,
    totalInvoiceValue: s,
    invoiceCount: n,
    currencyCode: s,
  }),
  aiJobs: z.array(aiJobResult),
});
export const poResult = z.object({
  id,
  code: s,
  contractId: id,
  contractCode: s,
  procurementId: id,
  vendorId: id,
  vendorName: s,
  title: s,
  description: s,
  notes: s,
  value: s,
  currencyCode: s,
  issueDate: nullable,
  expectedDeliveryDate: nullable,
  status: poStatusSchema,
  currentVersion: n,
  publishedVersion: n,
  revision: n,
  closedAt: nullable,
  createdAt: s,
  updatedAt: s,
});
export const poDetailResult = poResult.extend({
  history: z.array(event),
  versions: z.array(
    z.object({
      id,
      version: n,
      title: s,
      description: s,
      value: s,
      currencyCode: s,
      expectedDeliveryDate: nullable,
      reason: nullable,
      issuedAt: nullable,
      acknowledgedAt: nullable,
      acknowledgmentNotes: nullable,
    }),
  ),
});
export const invoiceResult = z.object({
  id,
  code: s,
  purchaseOrderId: id,
  poCode: s,
  contractId: id,
  contractCode: s,
  vendorId: id,
  vendorName: s,
  invoiceNumber: s,
  description: s,
  notes: s,
  value: s,
  currencyCode: s,
  invoiceDate: s,
  dueDate: nullable,
  status: invoiceStatusSchema,
  revision: n,
  receivedAt: s,
  createdAt: s,
  updatedAt: s,
});
export const invoiceDetailResult = invoiceResult.extend({
  history: z.array(event),
});
export const eligibleProcurementResult = z.object({
  procurementId: id,
  procurementCode: s,
  title: s,
  vendorId: id,
  vendorName: s,
  value: s,
  currencyCode: s,
});
export const operationsDashboardResult = z.object({
  contracts: z.object({ active: n, expiring: n, expired: n }),
  purchaseOrders: z.object({ active: n, overdue: n, completed: n }),
  invoices: z.object({ open: n, paid: n, total: n }),
  totals: z.array(
    z.object({
      currencyCode: s,
      contractValue: s,
      poValue: s,
      invoiceValue: s,
    }),
  ),
});
export class OperationsRepository extends VendorRepository {
  async operation<T>(
    operation: string,
    payload: Record<string, unknown>,
    schema: z.ZodType<T>,
    vendor = false,
  ): Promise<T> {
    const value = await this.rpc(
      vendor ? "vendor_operations_dispatch" : "operations_dispatch",
      { p_operation: operation, p_payload: payload },
    );
    const result = schema.safeParse(value);
    if (!result.success)
      throw new AppError(
        "INTERNAL_SERVER_ERROR",
        "This procurement record could not be loaded safely. Please refresh.",
        503,
      );
    return result.data;
  }
  override async rpc(name: string, args: Record<string, unknown>) {
    try {
      return await super.rpc(name, args);
    } catch (error) {
      if (error instanceof AppError && error.code === "CONFLICT")
        throw new AppError(
          "CONFLICT",
          "This record changed or the requested transition is unavailable. Refresh before continuing.",
          409,
        );
      throw error;
    }
  }
}
