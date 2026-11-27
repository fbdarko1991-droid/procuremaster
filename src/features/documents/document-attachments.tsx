"use client";
import { DocumentsScreen } from "@/features/documents/documents-screen";
import type { Identity } from "@/types/identity";
export function DocumentAttachments({
  identity,
  entityType,
  entityId,
  readOnly = false,
}: {
  identity: Identity;
  entityType: "PROCUREMENT_REQUEST" | "RFP";
  entityId: string;
  readOnly?: boolean;
}) {
  return (
    <DocumentsScreen
      identity={identity}
      entityType={entityType}
      entityId={entityId}
      readOnly={readOnly}
    />
  );
}
