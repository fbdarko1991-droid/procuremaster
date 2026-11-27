# ProcureMaster

B2B procurement platform with identity and permissions, private document infrastructure, procurement intake and RFP management, a separate vendor portal, versioned proposals, and Release 7 approval workflows.

## Local setup

Use Node.js 22.12 through 24 (Node 24 LTS recommended) and pnpm 11.25.0.

```powershell
pnpm install --frozen-lockfile
Copy-Item .env.example .env.local
pnpm dev
```

Set `APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`. The ANON_KEY variable accepts the project's publishable key. Never place private credentials in a `NEXT_PUBLIC_` variable. `.env.local` is ignored by Git. The previously shared Gemini credential must not be reused.

The development server runs at http://127.0.0.1:3000. The liveness endpoint is `/api/v1/health`; it does not check Supabase connectivity or authenticate users.

The user approved an exception to BackendSchemaDoc §16.38: public configuration is validated at startup; private credentials are required only when a feature needs them. `SUPABASE_SERVICE_ROLE_KEY` remains server-only and is required for account provisioning, reserved file transfers, validation and authorized file delivery. RFP generation uses Gemini when GOOGLE_GEMINI_API_KEY is configured; manual authoring remains available. Live AI generation has not been verified. Installation and startup do not apply migrations. Live browser tests explicitly create audit-retained QA documents/accounts; database security fixtures run inside rolled-back transactions.

Sign in at `/login`, then open `/documents`. The four demo accounts and generated passwords are recorded in ignored `.env.demo.local`; never commit or print that file. Account setup is documented in `docs/release-2-provisioning.md`.

## Document infrastructure

The private library supports PDF, DOCX, XLSX, PNG and JPEG up to 50 MiB. Uploads transfer directly to a private quarantine path, pass authoritative server signature/package validation, and publish atomically. New versions retain earlier originals. The library provides search, pagination, embedded previews, version history and download.

Only Procurement Managers receive document permissions by default. Custom roles can be granted explicit read/upload/download/version permissions. Workspace documents belong to the organization; other entity types remain unavailable until their actual parent modules implement authorization. Original file delivery always goes through a fresh, audited application authorization check; direct Storage reads and read-link signing are denied.

Office previews are readable DOCX text and cached XLSX worksheet values, with timeouts and truncation limits. They do not reproduce Word pagination or calculate formulas. Macros, external relationships and unsafe packages are rejected. If preview rendering fails, the original remains downloadable. See `docs/release-3-database.md` for cleanup of expired or abandoned transfers and `docs/release-3-dependencies.md` for parser review.

The identity and document migrations in `supabase/migrations` were applied to the configured ProcureMaster project. Use the Supabase CLI to dry-run/review subsequent migrations; do not edit applied migration files or run the empty-install identity fixture on the seeded project.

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

Database access remains server-only. Verified Supabase sessions resolve active application identities and database-driven permissions. Business mutations use narrow caller-session RPCs with organization checks and atomic audit writes. Principals must never be accepted from browser-submitted JSON. Administrative capabilities are limited to Auth provisioning, trusted file validation and exact-object transfer after session authorization.

Identity and document mutations write durable database audit rows in their transaction. Document views/downloads also write immutable access logs. No console or in-memory implementation is passed off as an audit store.

## Specifications

Read `AGENTS.md` and the relevant original DOCX before work. The six specification files currently live at the root, despite `AGENTS.md` referring to `ReferenceDocs`. They remain unchanged. Approved clarifications are recorded in `docs/decisions.md`. Release 1 execution is tracked in `docs/superpowers/plans/2026-11-19-release-1.md`.

## Current workflow

Procurement Managers manage requests and published RFP packages, invite vendors and review submitted proposals. Vendors activate at `/vendor/activate`, complete onboarding, open invitations and prepare private five-step proposal drafts. Explicit submission creates an immutable package with pinned proposal and compliance files. Clarifications are separate from that package. Editing after a deadline requires an audited, versioned, published RFP deadline extension.

Release 7 adds human-authored recommendation packages and manual shortlists, assigned Department Head → Finance decisions, rejection/re-evaluation and new attempts, immutable evidence/history, priority and SLA reminders/escalations. Final selection is a separate Procurement Manager action restricted to the approved recommendation. Selected procurement events and their proposals stay locked.

Open `/approvals` for the inbox/history, or start from a procurement's “Prepare approval recommendation” link. A department with a current Department Head, an active Finance Approver, submitted vendor packages and a closed response window are required.

The hourly Vercel Cron configuration calls `/api/cron/approval-sla`. Configure server-only `CRON_SECRET` before deployment; the endpoint rejects missing or incorrect bearer credentials. A local private secret is configured in ignored `.env.local`, and the authenticated endpoint was smoke tested. No scheduler has been deployed. Procurement Managers can also run the current-organization SLA check from the inbox.

AI analysis/scoring remains Release 8; contracts remain Release 9. No production deployment is included. See the release verification reports in `docs` for checks actually run and their limits.
