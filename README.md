# ProcureMaster

B2B procurement platform. Release 1 establishes the application and shared infrastructure. Authentication, organization setup, and procurement workflows belong to later releases; the startup page does not simulate them.

## Local setup

Use Node.js 22.12 or newer (Node 24 LTS recommended) and pnpm 11.25.0.

```powershell
pnpm install --frozen-lockfile
Copy-Item .env.example .env.local
pnpm dev
```

Set `APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`. The ANON_KEY variable accepts the project's publishable key. Never place private credentials in a `NEXT_PUBLIC_` variable. `.env.local` is ignored by Git. The previously shared Gemini credential must not be reused.

The development server runs at http://127.0.0.1:3000. The liveness endpoint is `/api/v1/health`; it does not check Supabase connectivity or authenticate users.

The user approved an exception to BackendSchemaDoc §16.38: public configuration is validated at startup; private credentials are required only when a feature needs them. `SUPABASE_SERVICE_ROLE_KEY` and `GOOGLE_GEMINI_API_KEY` remain server-side and are not needed for Release 1. No migration or remote database change is performed by installation, startup, or tests.

## Checks

```powershell
pnpm lint
pnpm typecheck
pnpm test
pnpm test:coverage
pnpm format:check
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

The browser tests launch the production build. Run `pnpm build` first. Set `$env:PLAYWRIGHT_CHANNEL='msedge'` to use an installed Edge browser instead of downloading Chromium. Set `$env:PLAYWRIGHT_EXTERNAL_SERVER='1'` when testing a separately started production server. If Node encounters an enterprise certificate-chain error on Windows, enable the system certificate store for that terminal with `$env:NODE_USE_SYSTEM_CA='1'`; TLS verification stays enabled.

Husky runs lint-staged on commit once this folder is a Git repository and `pnpm prepare` has installed the hooks. The supplied folder initially has no Git repository; hooks do not initialize one automatically.

## Architecture

- `src/app`: App Router pages and versioned API route handlers.
- `src/components`: shared presentation components; `ui` follows shadcn/ui conventions.
- `src/features`: feature-owned UI, validation, and types as each release is implemented.
- `src/services`: authorization and business orchestration.
- `src/repositories`: persistence contracts and adapters.
- `src/lib`: configuration, safe errors, logging, API helpers, and user-scoped Supabase factory.
- `src/schemas`: reusable Zod schemas.
- `src/types`: shared contracts.
- `src/hooks`: reusable React hooks as features require them.
- `tests`: unit, integration, and browser tests.

Database access remains server-only. The Supabase factory requires a caller access token and uses the publishable key, preserving RLS. It does not implement login or session verification; Release 2 will resolve verified sessions and database permissions before constructing service principals. Principals must never be accepted from browser-submitted JSON.

AuditService validates audit events and requires a durable repository. No console or in-memory implementation is passed off as an audit store. Release 2 supplies schema-backed persistence. Audit writes must participate in the same transaction as their business mutation; the contract alone does not provide transactionality.

## Specifications

Read `AGENTS.md` and the relevant original DOCX before work. The six specification files currently live at the root, despite `AGENTS.md` referring to `ReferenceDocs`. They remain unchanged. Approved clarifications are recorded in `docs/decisions.md`. Release 1 execution is tracked in `docs/superpowers/plans/2026-11-19-release-1.md`.

## Next release

Release 2 implements Supabase Auth, organizations, users, database-driven roles and permissions, RLS, and identity management. Live database authorization and audit persistence are not claimed by Release 1 tests. No production deployment is included.
