# Release 2 identity database

The additive migration creates only identity/security infrastructure. SQL RPC interfaces match `docs/release-2-contracts.md`. Direct authenticated table mutations are revoked and denied by RLS; ordinary calls must use the caller's verified Supabase session. Read policies scope data to active internal identities. Audit/security streams are append-only, including for service-role clients.

`identity_disable_user(p_user_id uuid)` is a narrow additional RPC for the disable endpoint. It requires `identity.users.manage` without requiring list/read permissions, resolves current target names and grants under the organization lock, and delegates to the same transactional user-update safeguards and audit writer.

## Local verification

Use an exactly pinned Supabase CLI as development tooling. Start a disposable local Supabase stack, apply migrations with `supabase db reset`, then run:

```powershell
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f supabase/tests/identity_security.sql
```

The regression script requires an otherwise empty application database. It uses the actual `authenticated` database role and JWT settings consumed by `auth.uid()`, creates temporary fixtures and rolls everything back. It tests tenant/profile isolation, disabled/unprovisioned/vendor identities, permission denial, DML bypass denial, system-role immutability, bootstrap restrictions, cross-organization FKs, transactional audit failure and credential stripping. It does not substitute for an HTTP Auth/REST integration run or a two-connection concurrency test.

## Named administrator bootstrap

Do not commit credentials or create public signup. Provision a named account with Supabase Auth's administrative API on a trusted server first. Keep generated passwords and the service-role key in local ignored environment files or a secret store. Invoke `identity_bootstrap_admin` once with that Auth UUID, the matching email, the person's first/last names and organization name using the service-role client. It seeds the existing four business roles and assigns the named person `PROCUREMENT_MANAGER`; it never creates a fifth administrator role. An installation containing any organization or application user rejects bootstrap. Routine user/role operations use the administrator's own authenticated session and audited RPCs.

No SQL seed containing passwords is shipped. The migration seeds the five identity permissions; organization-specific role seeds are created transactionally during bootstrap. Department Head and Finance Approver receive no identity administration permissions and can read their own profile. Vendor-role identities are excluded from internal access. Internal identity creation rejects the vendor role; vendor contact provisioning belongs to its later release.

User/role mutation RPCs lock the organization row, recheck current actor permissions after acquiring the lock, and preserve an active identity administrator. All custom role grants and assigned roles must be a subset of the actor's current grants. Both user updates and role updates share the same lock. To verify concurrent changes, use two transactions against the same organization: hold the first mutation open and confirm the second blocks, then confirm it rechecks permissions and administrator availability after the first commits.

Hosted changes require an authenticated CLI/project connection and reviewed migration application. A public URL/key does not authorize migration. Do not infer that the SQL suite passed from application mocks or static checks.
