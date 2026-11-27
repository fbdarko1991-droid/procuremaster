import "server-only";
import { requireSession } from "@/lib/auth/session";
import { ProcurementRepository } from "@/repositories/procurement-repository";
import { ProcurementService } from "@/services/procurement-service";
export async function procurement(permission?: string) {
  const { client, identity } = await requireSession(permission);
  return new ProcurementService(identity, new ProcurementRepository(client));
}
