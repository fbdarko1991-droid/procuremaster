# Release 2 integration contracts

## Permission codes

`identity.users.read`, `identity.users.manage`, `identity.roles.read`, `identity.roles.manage`, `identity.organization.read`. The database seeds and assigns permissions; application code checks permissions, not role names. Department Head and Finance Approver can read their own profiles but cannot administer identity. Procurement Manager has identity administration permissions. A named admin seed is a Procurement Manager, not an extra role.

## Database RPC interfaces

- `identity_context()` → `{user:{id,code,organization_id,email,first_name,last_name,status,roles:[{id,code,name,is_system_role}]},permissions:string[]}` or null for an unprovisioned/inactive caller.
- `identity_list_users(p_page integer,p_page_size integer,p_search text,p_status text)` → `{items: UserJson[],total:integer}`. Same organization only. `p_status` nullable.
- `identity_list_roles()` → `RoleJson[]`, each with `id,code,name,description,is_system_role,permissions:PermissionJson[]`.
- `identity_list_permissions()` → `PermissionJson[]`, fields `id,code,name,module`.
- `identity_create_user(p_auth_id uuid,p_email text,p_first_name text,p_last_name text,p_role_ids uuid[],p_status text)` → UserJson. Auth provider provisioning occurs first on the server; RPC creates only the application identity, never credentials. Status ACTIVE or INVITED.
- `identity_update_user(p_user_id uuid,p_first_name text,p_last_name text,p_role_ids uuid[],p_status text)` → UserJson. Status ACTIVE/SUSPENDED/DISABLED. Reject own role/status changes. No changes to auth identity/email through this RPC.
- `identity_create_role(p_code text,p_name text,p_description text,p_permission_ids uuid[])` → RoleJson.
- `identity_update_role(p_role_id uuid,p_name text,p_description text,p_permission_ids uuid[])` → RoleJson. System roles immutable; custom permission grants must not exceed actor's own permissions.
- `identity_record_event(p_event_type text,p_details jsonb)` → void. Actor derived from verified database identity; event types allowlisted, payload strips credentials. Login/logout/password reset/access denied events. Initial recovery requests for unknown users stay provider-owned to avoid enumeration.
- `identity_bootstrap_admin(p_auth_id uuid,p_email text,p_first_name text,p_last_name text,p_organization_name text)` → UserJson. Service-role-only, one-time empty-install bootstrap; never used by normal routes. Creates organization and database role/permission seeds. Ordinary administration thereafter uses the user's RLS-protected session.

Mutation RPCs must atomically persist immutable audit records and reject cross-organization changes. Authenticated callers cannot use table APIs to bypass RPC security invariants. Narrow security-definer helpers must have fixed search paths and no public/anonymous execution; scope always derives from `auth.uid()`. Only security/identity infrastructure is implemented in these functions; procurement workflow logic remains in services.

## HTTP request payloads

- POST `/api/v1/auth/login`: `{email,password}`.
- POST `/api/v1/auth/logout`: `{}`.
- POST `/api/v1/auth/forgot-password`: `{email}` → generic confirmation.
- POST `/api/v1/auth/reset-password`: `{password,confirmPassword}` → successful change signs out and redirects to `/login?password=updated`.
- GET `/auth/callback?code=...`: PKCE code exchange, redirects only to `/reset-password` or `/dashboard` (allowlisted).
- GET `/api/v1/users?page=1&pageSize=25&search=&status=`.
- POST `/api/v1/users`: `{email,firstName,lastName,password,roleIds}` → active user. Credentials handled only by Supabase Auth.
- PUT `/api/v1/users/:id`: `{firstName,lastName,roleIds,status}`.
- POST `/api/v1/users/:id/disable`: `{}`.
- GET/POST `/api/v1/roles`; POST body `{code,name,description,permissionIds}`.
- PUT `/api/v1/roles/:id`: `{name,description,permissionIds}`.
- GET `/api/v1/permissions`.

## UI types

UI identifiers are UUID strings. `UserSummary` uses camelCase `organizationId,firstName,lastName`, plus `id,code,email,status,roles`. `RoleSummary` has `id,code,name,description,isSystemRole,permissions`. `PermissionSummary` has `id,code,name,module`. `Identity` has `{user:UserSummary,permissions:string[]}`. RoleSummary.permissions can be an empty array in user summaries. API returns no provider tokens.
