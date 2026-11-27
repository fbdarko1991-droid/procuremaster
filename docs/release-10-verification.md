# Release 10 local verification

Vendor Performance and Renewals are available at `/performance` and `/renewals` to authorized internal users. The workspace sidebar and contract detail link to both workflows. The existing operations cron entry point picks up the renewal reminder changes through the database migration.

## Database setup

The Release 10 migration is held at `docs/202611250001_performance_renewals.sql`. Apply it only to a disposable local Supabase database for this verification. Start the existing local Supabase stack and apply the normal migrations through Release 9 first. Set `LOCAL_DATABASE_URL` to that local database, then run these commands from the project root.

```powershell
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/202611250001_performance_renewals.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f supabase/tests/ai_security.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f supabase/tests/operations_security.sql
```

Point the app at that local Supabase stack for a signed-in browser run. Provision internal accounts using the existing local identity setup. The rollback SQL uses temporary data and does not leave records for browser testing.

## Verification scope

The operations suite runs additional Release 10 assertions when the held migration is installed. It covers delivery evidence from the issued PO, unavailable scores, the 50/50 calculation, review completion and replay, preserved snapshots after source correction, scoped department and finance access, advisory job enqueueing, same-contract renewal and recipient-only acknowledgment. The unit suite checks request validation, permissions, and PDF and XLSX output. The browser access test checks the new routes without a signed-in session.

The hosted migration and signed-in Supabase browser journey require separate verification. Genuine Gemini processing requires a fresh `GOOGLE_GEMINI_API_KEY`, the variable the existing worker reads from ignored local configuration.

This workspace passed 140 unit tests, eight rollback SQL suites in PGlite, the production build, repository lint, and the Edge test for unauthenticated page and API access. The SQL fixture also completed a renewal AI job and verified that a later renewal decision made its output stale. An authenticated browser run against a full Supabase stack and a real Gemini request remain outstanding.
