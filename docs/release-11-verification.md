# Release 11 local verification

ProcureMaster adds a Messages panel and an activity view to supported records. Internal threads have explicit recipients, and continued access depends on the underlying record. Vendor-facing threads are tied to one authorized vendor and its Procurement Manager counterparts. The internal workspace also has a global Activity page. The inbox supports read and archive state and links to the related record.

## Disposable local database

Use the existing Supabase configuration and a disposable local stack. Apply the normal migrations through Release 9, then run the held local migrations in order with `LOCAL_DATABASE_URL` pointing to the local database.

```powershell
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/202611250001_performance_renewals.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/202611250002_communication_core.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/202611250003_communication_notifications.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/202611250004_communication_attachments.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/202611250005_communication_global_activity.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f supabase/tests/communication_security.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f supabase/tests/communication_attachments.sql
psql $env:LOCAL_DATABASE_URL -v ON_ERROR_STOP=1 -f supabase/tests/notification_security.sql
```

Run `pnpm test`, `pnpm lint`, `pnpm build`, and `pnpm exec playwright test tests/e2e/communication-access.spec.ts` from the project root. The browser access test exercises both portal boundaries. For a signed-in browser verification, point the app at the local Supabase stack and provision a procurement manager, a recipient with record access, and an onboarded vendor contact. Open a record, send a message, reply in the other session, check the notification deep link, and attach and download an allowed file.

Database fixtures are synthetic and roll back. File metadata fixtures verify database authorization and publication gates. The application pipeline separately checks file bytes in private storage before publishing. No hosted migration or external delivery is part of this run.

The inbox and discussion views refresh while open using authenticated polling. The existing clarification request and response alerts are available. The specifications leave the delay before a no-response clarification reminder and escalation unspecified, so this build has no scheduled clarification escalation.

Local verification passed 145 unit tests, 11 rollback SQL suites in PGlite, the production build, lint, and two Edge access checks. A signed-in browser workflow against a full Supabase stack remains outstanding.
