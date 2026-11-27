import "server-only";
import { z } from "zod";
import * as s from "@/schemas/operations";
import * as r from "@/repositories/operations-repository";
import { paged } from "@/repositories/vendor-repository";
export type OperationResource = "contracts" | "pos" | "invoices";
const summaries = {
  contracts: r.contractResult,
  pos: r.poResult,
  invoices: r.invoiceResult,
};
const details = {
  contracts: r.contractDetailResult,
  pos: r.poDetailResult,
  invoices: r.invoiceDetailResult,
};
const lists = {
  contracts: s.contractListSchema,
  pos: s.poListSchema,
  invoices: s.invoiceListSchema,
};
const creates = {
  contracts: s.contractCreateSchema,
  pos: s.poCreateSchema,
  invoices: s.invoiceCreateSchema,
};
const saves = {
  contracts: s.contractSaveSchema,
  pos: s.poSaveSchema,
  invoices: s.invoiceSaveSchema,
};
export class OperationsService {
  constructor(
    private readonly repository: r.OperationsRepository,
    private readonly vendor = false,
  ) {}
  dashboard() {
    return this.repository.operation(
      "dashboard",
      {},
      r.operationsDashboardResult,
    );
  }
  list(resource: OperationResource, input: unknown) {
    const query = lists[resource].parse(input);
    return this.repository.operation(
      `${resource}.list`,
      query,
      paged(summaries[resource] as z.ZodType<unknown>),
      this.vendor,
    );
  }
  get(resource: OperationResource, id: string) {
    return this.repository.operation(
      `${resource}.get`,
      { id: z.uuid().parse(id) },
      details[resource] as z.ZodType<unknown>,
      this.vendor,
    );
  }
  eligible(input: unknown) {
    return this.repository.operation(
      "contracts.eligible",
      s.operationListSchema.parse(input),
      paged(r.eligibleProcurementResult),
    );
  }
  create(resource: OperationResource, input: unknown) {
    return this.repository.operation(
      `${resource}.create`,
      creates[resource].parse(input),
      details[resource] as z.ZodType<unknown>,
      this.vendor,
    );
  }
  save(resource: OperationResource, id: string, input: unknown) {
    return this.repository.operation(
      `${resource}.save`,
      { ...saves[resource].parse(input), id: z.uuid().parse(id) },
      details[resource] as z.ZodType<unknown>,
      this.vendor,
    );
  }
  action(
    resource: OperationResource,
    action: string,
    id: string,
    input: unknown,
  ) {
    const key = `${resource}.${action}`;
    const schemas: Record<string, z.ZodType<Record<string, unknown>>> = {
      "contracts.transition": s.contractTransitionSchema,
      "contracts.amend": s.contractAmendSchema,
      "contracts.renew": s.contractRenewSchema,
      "pos.issue": s.poIssueSchema,
      "pos.amend": s.poAmendSchema,
      "pos.transition": s.poTransitionSchema,
      "pos.acknowledge": s.poAcknowledgeSchema,
      "invoices.status": s.invoiceStatusChangeSchema,
    };
    const schema = schemas[key];
    if (!schema) throw new Error("Unsupported operations action");
    return this.repository.operation(
      key,
      { ...schema.parse(input), id: z.uuid().parse(id) },
      details[resource] as z.ZodType<unknown>,
      this.vendor,
    );
  }
  sweep() {
    return this.repository.operation(
      "reminders.sweep",
      {},
      z.object({ processed: z.number().int().nonnegative() }),
    );
  }
}
