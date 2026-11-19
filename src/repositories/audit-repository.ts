import type { AuditRecord } from "@/schemas/audit";

/** Supply a durable, transaction-bound adapter when database tables are introduced. */
export interface AuditRepository {
  append(event: AuditRecord): Promise<void>;
}
