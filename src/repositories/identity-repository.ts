import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  identityRowSchema,
  userRowSchema,
  roleRowSchema,
  permissionRowSchema,
} from "@/schemas/identity";
import type {
  Identity,
  RoleSummary,
  UserSummary,
  PermissionSummary,
} from "@/types/identity";
import type {
  CreateRoleInput,
  UpdateRoleInput,
  UpdateUserInput,
} from "@/schemas/identity";

export function mapRole(input: unknown): RoleSummary {
  const row = roleRowSchema.parse(input);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description ?? null,
    isSystemRole: row.is_system_role,
    permissions: row.permissions,
  };
}
export function mapUser(input: unknown): UserSummary {
  const row = userRowSchema.parse(input);
  return {
    id: row.id,
    code: row.code,
    organizationId: row.organization_id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    status: row.status,
    roles: row.roles.map(mapRole),
  };
}
export class IdentityRepository {
  constructor(private readonly client: SupabaseClient) {}
  private async call(
    name: string,
    parameters?: Record<string, unknown>,
  ): Promise<unknown> {
    const { data, error } = await this.client.rpc(name, parameters);
    if (error) {
      if (error.code === "42501" || error.code === "P0001")
        throw new AppError(
          "FORBIDDEN",
          "You do not have permission to perform this action.",
          403,
        );
      if (error.code === "23505")
        throw new AppError(
          "CONFLICT",
          "A record with these details already exists.",
          409,
        );
      if (error.code === "P0002")
        throw new AppError(
          "NOT_FOUND",
          "The requested record is unavailable.",
          404,
        );
      throw new AppError(
        "INTERNAL_SERVER_ERROR",
        "The workspace could not complete this request. Please try again.",
        503,
      );
    }
    return data;
  }
  async current(): Promise<Identity | null> {
    const data = await this.call("identity_context");
    if (!data) return null;
    const row = identityRowSchema.parse(data);
    return { user: mapUser(row.user), permissions: row.permissions };
  }
  async listUsers(query: {
    page: number;
    pageSize: number;
    search: string;
    status?: string;
  }) {
    const row = z
      .object({
        items: z.array(userRowSchema),
        total: z.number().int().nonnegative(),
      })
      .parse(
        await this.call("identity_list_users", {
          p_page: query.page,
          p_page_size: query.pageSize,
          p_search: query.search,
          p_status: query.status ?? null,
        }),
      );
    return { items: row.items.map(mapUser), total: row.total };
  }
  async listRoles(): Promise<RoleSummary[]> {
    return z
      .array(roleRowSchema)
      .parse(await this.call("identity_list_roles"))
      .map(mapRole);
  }
  async listPermissions(): Promise<PermissionSummary[]> {
    return z
      .array(permissionRowSchema)
      .parse(await this.call("identity_list_permissions"));
  }
  async createUser(
    authId: string,
    input: {
      email: string;
      firstName: string;
      lastName: string;
      roleIds: string[];
    },
  ) {
    return mapUser(
      await this.call("identity_create_user", {
        p_auth_id: authId,
        p_email: input.email,
        p_first_name: input.firstName,
        p_last_name: input.lastName,
        p_role_ids: input.roleIds,
        p_status: "ACTIVE",
      }),
    );
  }
  async updateUser(id: string, input: UpdateUserInput) {
    return mapUser(
      await this.call("identity_update_user", {
        p_user_id: id,
        p_first_name: input.firstName,
        p_last_name: input.lastName,
        p_role_ids: input.roleIds,
        p_status: input.status,
      }),
    );
  }
  async disableUser(id: string) {
    return mapUser(await this.call("identity_disable_user", { p_user_id: id }));
  }
  async createRole(input: CreateRoleInput) {
    return mapRole(
      await this.call("identity_create_role", {
        p_code: input.code,
        p_name: input.name,
        p_description: input.description,
        p_permission_ids: input.permissionIds,
      }),
    );
  }
  async updateRole(id: string, input: UpdateRoleInput) {
    return mapRole(
      await this.call("identity_update_role", {
        p_role_id: id,
        p_name: input.name,
        p_description: input.description,
        p_permission_ids: input.permissionIds,
      }),
    );
  }
  async recordEvent(type: string, details: Record<string, string> = {}) {
    await this.call("identity_record_event", {
      p_event_type: type,
      p_details: details,
    });
  }
}
