import "server-only";
import { createClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { parseEnvironment, requireSecret } from "@/lib/env";
import { createLogger } from "@/lib/logger";
import { requirePermission } from "@/services/authorization-service";
import {
  createUserSchema,
  updateUserSchema,
  createRoleSchema,
  updateRoleSchema,
  userListSchema,
  uuidSchema,
} from "@/schemas/identity";
import type { IdentityRepository } from "@/repositories/identity-repository";
import type { Identity } from "@/types/identity";

export class IdentityAdministrationService {
  constructor(
    private readonly identity: Identity,
    private readonly repository: IdentityRepository,
  ) {}
  private guard(permission: string) {
    return requirePermission(
      {
        id: this.identity.user.id,
        organizationId: this.identity.user.organizationId,
        kind: "internal",
        permissions: this.identity.permissions,
      },
      permission,
      this.identity.user.organizationId,
    );
  }
  async listUsers(input: unknown) {
    this.guard("identity.users.read");
    return this.repository.listUsers(userListSchema.parse(input));
  }
  async listRoles() {
    this.guard("identity.roles.read");
    return this.repository.listRoles();
  }
  async listPermissions() {
    this.guard("identity.roles.read");
    return this.repository.listPermissions();
  }
  async createUser(input: unknown) {
    this.guard("identity.users.manage");
    const data = createUserSchema.parse(input);
    const config = parseEnvironment(process.env);
    // Administrative credential is used only for the Auth provider, never application queries.
    const provider = createClient(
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
    const created = await provider.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      app_metadata: { organization_id: this.identity.user.organizationId },
    });
    if (created.error || !created.data.user)
      throw new AppError(
        "VALIDATION_ERROR",
        "The account could not be created. Check the email and password requirements.",
        400,
      );
    try {
      return await this.repository.createUser(created.data.user.id, data);
    } catch (error) {
      const rollback = await provider.deleteUser(created.data.user.id);
      if (rollback.error)
        createLogger().error({
          code: "WORKFLOW_ERROR",
          operation: "authorization",
        });
      throw error;
    }
  }
  async updateUser(id: unknown, input: unknown) {
    this.guard("identity.users.manage");
    return this.repository.updateUser(
      uuidSchema.parse(id),
      updateUserSchema.parse(input),
    );
  }
  async disableUser(id: unknown) {
    this.guard("identity.users.manage");
    const target = uuidSchema.parse(id);
    return this.repository.disableUser(target);
  }
  async createRole(input: unknown) {
    this.guard("identity.roles.manage");
    return this.repository.createRole(createRoleSchema.parse(input));
  }
  async updateRole(id: unknown, input: unknown) {
    this.guard("identity.roles.manage");
    return this.repository.updateRole(
      uuidSchema.parse(id),
      updateRoleSchema.parse(input),
    );
  }
}
