import "server-only";
import { auditEventSchema } from "@/schemas/audit";
import type { AuditRepository } from "@/repositories/audit-repository";

export class AuditService {
  constructor(private readonly repository: AuditRepository) {}

  async record(input: unknown): Promise<void> {
    const event = auditEventSchema.parse(input);
    await this.repository.append(event);
  }
}
