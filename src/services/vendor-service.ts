import "server-only";
import { randomBytes, createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { parseEnvironment, requireSecret } from "@/lib/env";
import * as schemas from "@/schemas/vendor";
import {
  companyResult,
  contactResult,
  invitationResult,
  vendorDashboardResult,
  vendorIdentityResult,
  vendorRecordResult,
  vendorRfpResult,
  paged,
  okResult,
  type VendorRepository,
} from "@/repositories/vendor-repository";
import type { Identity } from "@/types/identity";
export class VendorAdministrationService {
  constructor(
    private readonly identity: Identity,
    private readonly repository: VendorRepository,
  ) {}
  private guard(permission: string) {
    if (
      this.identity.user.status !== "ACTIVE" ||
      !this.identity.permissions.includes(permission)
    )
      throw new AppError(
        "FORBIDDEN",
        "You do not have permission to manage vendors.",
        403,
      );
  }
  list(input: unknown) {
    this.guard("vendors.read");
    return this.repository.call(
      "companies.list",
      schemas.vendorListSchema.parse(input),
      paged(companyResult),
      true,
    );
  }
  get(id: string) {
    this.guard("vendors.read");
    return this.repository.call(
      "companies.get",
      { id: z.uuid().parse(id) },
      vendorRecordResult,
      true,
    );
  }
  create(input: unknown) {
    this.guard("vendors.manage");
    return this.repository.call(
      "companies.create",
      schemas.vendorCreateSchema.parse(input),
      vendorRecordResult,
      true,
    );
  }
  save(id: string, input: unknown) {
    this.guard("vendors.manage");
    return this.repository.call(
      "companies.save",
      { ...schemas.vendorSaveSchema.parse(input), id: z.uuid().parse(id) },
      vendorRecordResult,
      true,
    );
  }
  async inviteContact(id: string, input: unknown) {
    this.guard("vendors.invite");
    const data = schemas.vendorContactInviteSchema.parse(input),
      token = randomBytes(32).toString("base64url"),
      invitationDigest = createHash("sha256").update(token).digest("hex");
    const reserved = await this.repository.call(
      "contacts.reserve",
      {
        ...data,
        vendorId: z.uuid().parse(id),
        invitationDigest,
        expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
      },
      z.object({ contact: contactResult, invitationId: z.uuid() }),
      true,
    );
    try {
      const config = parseEnvironment(process.env),
        provider = createClient(
          config.supabaseUrl,
          requireSecret(process.env, "SUPABASE_SERVICE_ROLE_KEY"),
          {
            auth: {
              persistSession: false,
              autoRefreshToken: false,
              detectSessionInUrl: false,
            },
          },
        ).auth.admin;
      const redirect = new URL("/vendor/auth/callback", config.appUrl);
      redirect.searchParams.set("invitation", token);
      const invited = await provider.inviteUserByEmail(data.email, {
        redirectTo: redirect.toString(),
      });
      if (invited.error || !invited.data.user)
        throw new AppError(
          "INTERNAL_SERVER_ERROR",
          "The activation email could not be sent. Check the email address and delivery configuration, then retry.",
          503,
        );
      await this.repository.call(
        "contacts.bind",
        { contactId: reserved.contact.id, authId: invited.data.user.id },
        okResult,
        true,
      );
      return { sent: true };
    } catch (error) {
      await this.repository
        .call(
          "contacts.invitation_failed",
          { invitationId: reserved.invitationId },
          okResult,
          true,
        )
        .catch(() => undefined);
      throw error;
    }
  }
  inviteRfp(id: string, input: unknown) {
    this.guard("vendors.invite");
    return this.repository.call(
      "rfps.invite",
      {
        ...schemas.vendorRfpInviteSchema.parse(input),
        vendorId: z.uuid().parse(id),
      },
      invitationResult,
      true,
    );
  }
}
export class VendorPortalService {
  constructor(private readonly repository: VendorRepository) {}
  dashboard() {
    return this.repository.call("dashboard", {}, vendorDashboardResult);
  }
  profile() {
    return this.repository.call("profile.get", {}, vendorRecordResult);
  }
  saveProfile(input: unknown) {
    return this.repository.call(
      "profile.save",
      schemas.vendorProfileSchema.parse(input),
      vendorIdentityResult,
    );
  }
  invitations(input: unknown) {
    return this.repository.call(
      "invitations.list",
      schemas.vendorInvitationListSchema.parse(input),
      paged(invitationResult),
    );
  }
  invitation(id: string) {
    return this.repository.call(
      "invitations.get",
      { id: z.uuid().parse(id) },
      vendorRfpResult,
    );
  }
  acknowledge(id: string) {
    return this.repository.call(
      "invitations.acknowledge",
      { id: z.uuid().parse(id) },
      invitationResult,
    );
  }
}
