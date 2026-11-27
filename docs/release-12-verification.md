# Release 12 local setup and verification

Open **Reports** from the workspace sidebar. The executive dashboard reads cached KPI data. Refresh the dashboard to populate a new local account. The report catalog shows reports available to the signed-in role. Each report run stores its filters, source-derived values and audit metadata. Use the report history to reopen or compare completed runs and download their saved PDF or Excel exports.

## Disposable database

Use the local Supabase stack. Apply the ordinary migrations through Release 9 and the held Release 10 and 11 migrations in the order documented below. Point `LOCAL_DATABASE_URL` at the disposable local database, then apply Release 12.

```powershell
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/202611250006_analytics_facts.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/202611250007_analytics_dashboard.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/202611250008_analytics_report_executions.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f supabase/tests/operations_security.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f supabase/tests/analytics_dashboard.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f supabase/tests/reporting_executions.sql
```

See [Release 11 local setup](release-11-verification.md) for its migration chain and Release 10 prerequisite. The app uses its existing Supabase and server-only storage configuration for the local report worker. The analytics and reporting cron routes use the existing `CRON_SECRET` bearer check. The same worker processes runs from the local app.

## Reporting conventions

The default period includes the previous 90 days through today. Dates are inclusive. Cycle time runs from submission to final vendor selection. Each spend source and currency is shown separately. Drill-downs are limited to the first 1,000 matching source rows and flagged when limited. Summary and trend calculations use the full filtered set. Retained files remain private and available only while the caller can access their original report sources.

The rollback tests cover source-derived KPIs, combined filters, cache reuse and scope changes, report retry and lease fencing, private document publication, owner-only downloads, and immutable history. Browser access checks verify the page, API and scheduler boundaries without a signed-in session. A signed-in browser journey with real Supabase Auth and Storage is a separate verification step.

The local run passed 149 unit tests with two workers, 13 rollback SQL suites in PGlite, TypeScript, lint, formatting checks for the Release 12 files, the standard production build, and the Edge access test.

The Windows build needed the system certificate store for the existing Inter font download. Set `NODE_OPTIONS=--use-system-ca` for that build session if Node cannot verify the Google Fonts certificate.
