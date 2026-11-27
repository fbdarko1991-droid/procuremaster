import "server-only";
import { requireSession } from "@/lib/auth/session";
import { requireVendorSession } from "@/lib/auth/vendor-session";
import { OperationsRepository } from "@/repositories/operations-repository";
import {
  OperationsService,
  type OperationResource,
} from "@/services/operations-service";
import {
  OperationsDocumentService,
  type OperationsEntity,
} from "@/services/operations-document-service";
import { documentStorage } from "@/lib/supabase/document-storage";
const read = {
  contracts: "contracts.read",
  pos: "purchase_orders.read",
  invoices: "invoices.read",
};
const manage = {
  contracts: "contracts.manage",
  pos: "purchase_orders.manage",
  invoices: "invoices.manage",
};
export async function operations(
  resource: OperationResource | "dashboard",
  mutation = false,
  vendor = false,
) {
  const { client } = vendor
    ? await requireVendorSession()
    : await requireSession(
        resource === "dashboard"
          ? "operations.read"
          : mutation
            ? manage[resource]
            : read[resource],
      );
  return new OperationsService(new OperationsRepository(client), vendor);
}
export async function operationsDocuments(
  resource: OperationResource,
  id: string,
  mutation = false,
  vendor = false,
) {
  const { client } = vendor
    ? await requireVendorSession()
    : await requireSession(mutation ? manage[resource] : read[resource]);
  const entities: Record<OperationResource, OperationsEntity> = {
    contracts: "CONTRACT",
    pos: "PURCHASE_ORDER",
    invoices: "INVOICE",
  };
  return new OperationsDocumentService(
    new OperationsRepository(client),
    documentStorage(),
    entities[resource],
    id,
  );
}
