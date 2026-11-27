import "server-only";
import { requireSession } from "@/lib/auth/session";
import { requireVendorSession } from "@/lib/auth/vendor-session";
import { VendorRepository } from "@/repositories/vendor-repository";
import {
  VendorAdministrationService,
  VendorPortalService,
} from "@/services/vendor-service";
import { VendorAuthService } from "@/services/vendor-auth-service";
import { parseEnvironment, requireSecret } from "@/lib/env";
import { createClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { VendorDocumentService } from "@/services/vendor-document-service";
import { documentStorage } from "@/lib/supabase/document-storage";
import { z } from "zod";
import {
  createVendorSessionClient,
  vendorFlowCookie,
  VENDOR_INVITATION_COOKIE,
  VENDOR_CLAIM_COOKIE,
  VENDOR_RECOVERY_COOKIE,
} from "@/lib/supabase/vendor-session";
export async function vendorAdministration(permission: string) {
  const { client, identity } = await requireSession(permission);
  return new VendorAdministrationService(
    identity,
    new VendorRepository(client),
  );
}
export async function vendorPortal(allowOnboarding = false) {
  const { repository } = await requireVendorSession({ allowOnboarding });
  return new VendorPortalService(repository);
}
export async function vendorDocuments(allowOnboarding = true) {
  const { repository } = await requireVendorSession({ allowOnboarding });
  return new VendorDocumentService(repository, documentStorage());
}
export async function vendorAuth() {
  const client = await createVendorSessionClient();
  const names: Record<string, string> = {
    invitation: VENDOR_INVITATION_COOKIE,
    claim: VENDOR_CLAIM_COOKIE,
    recovery: VENDOR_RECOVERY_COOKIE,
  };
  const config = parseEnvironment(process.env);
  return new VendorAuthService(
    client,
    new VendorRepository(client),
    config.appUrl,
    {
      get: (key) => vendorFlowCookie(names[key]!),
      set: (key, value) => vendorFlowCookie(names[key]!, value),
    },
    async (authId, sessionId, digest) => {
      const trusted = createClient(
        config.supabaseUrl,
        requireSecret(process.env, "SUPABASE_SERVICE_ROLE_KEY"),
        {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        },
      );
      const { error } = await trusted.rpc("vendor_recovery_issue", {
        p_auth_id: authId,
        p_session_id: sessionId,
        p_digest: digest,
        p_expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      });
      if (error)
        throw new AppError(
          "INTERNAL_SERVER_ERROR",
          "Recovery could not be confirmed. Request a fresh link.",
          503,
        );
    },
    async (code) => {
      const trusted = createClient(
        config.supabaseUrl,
        requireSecret(process.env, "SUPABASE_SERVICE_ROLE_KEY"),
        {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        },
      );
      const { data, error } = await trusted.rpc(
        "vendor_recovery_code_context",
        {
          p_auth_code: code,
        },
      );
      const proof = z.uuid().nullable().safeParse(data);
      if (error || !proof.success)
        throw new AppError(
          "INTERNAL_SERVER_ERROR",
          "Recovery could not be confirmed. Request a fresh link.",
          503,
        );
      return proof.data;
    },
  );
}
