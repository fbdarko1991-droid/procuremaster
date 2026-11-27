import "server-only";
import { requireSession } from "@/lib/auth/session";
import { documentStorage } from "@/lib/supabase/document-storage";
import { DocumentRepository } from "@/repositories/document-repository";
import { DocumentService } from "@/services/document-service";

export async function documents(permission?: string) {
  const { client, identity } = await requireSession(permission);
  return new DocumentService(
    identity,
    new DocumentRepository(client),
    documentStorage(),
  );
}
