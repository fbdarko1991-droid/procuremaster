import "server-only";
import { requireSession } from "@/lib/auth/session";
import { requireVendorSession } from "@/lib/auth/vendor-session";
import { ProposalRepository } from "@/repositories/proposal-repository";
import { ProposalService } from "@/services/proposal-service";
import { ProposalDocumentService } from "@/services/proposal-document-service";
import { documentStorage } from "@/lib/supabase/document-storage";
export async function proposals(
  kind: "vendor" | "manager",
  permission = "proposals.read",
) {
  const { client } =
    kind === "vendor"
      ? await requireVendorSession()
      : await requireSession(permission);
  return new ProposalService(new ProposalRepository(client), kind);
}
export async function proposalDocuments(
  kind: "vendor" | "manager",
  id: string,
  clarificationId?: string,
) {
  const { client } =
    kind === "vendor"
      ? await requireVendorSession()
      : await requireSession("proposals.read");
  return new ProposalDocumentService(
    new ProposalRepository(client),
    documentStorage(),
    id,
    clarificationId,
  );
}
