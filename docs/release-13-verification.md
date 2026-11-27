# Release 13 local verification

Status as of November 25, 2026. The baseline and access checks passed. Signed-in integration and production signoff are pending.

| Check                 | Result                 | Command or scope                                                                                                                          |
| --------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Unit regression       | 149 passed in 34 files | `pnpm test --maxWorkers=2`                                                                                                                |
| Type checking         | Passed                 | `next typegen`, then `tsc --noEmit`                                                                                                       |
| Lint                  | Passed                 | `eslint . --max-warnings=0`                                                                                                               |
| Production build      | Passed                 | `next build` with `NODE_OPTIONS=--use-system-ca`                                                                                          |
| SQL migrations        | 20 applied             | 12 ordinary migrations through Release 9, followed by eight held SQL files in numeric order                                               |
| SQL rollback checks   | 14 passed              | All files in `supabase/tests` against PGlite. The recovery proof uses its own disposable database with a synthetic Auth flow-state table. |
| Browser access checks | 13 passed              | Playwright on Microsoft Edge, one worker, against the production build                                                                    |
| Scheduler API         | Passed                 | All five `/api/cron` routes returned `401` and `Cache-Control: no-store` for both missing and invalid authorization.                      |
| Local credential file | Verified               | `git check-ignore -v -- "API Keys.txt"` reports the root ignore rule and `git ls-files -- "API Keys.txt"` returns no entry.               |

The browser run included `foundation.spec.ts`, `identity.spec.ts`, `reporting-access.spec.ts`, `communication-access.spec.ts` and `performance-access.spec.ts`. The app pointed at a loopback Supabase URL and used synthetic configuration values.

The SQL suite ran against a disposable embedded PostgreSQL instance with minimal Auth and Storage schema fixtures. It covered role and organization isolation, vendor permissions, audit records, worker leases, and authorized report download metadata. The browser suite covered unauthenticated pages and APIs, including access to saved report downloads. The checks exercised separate database and HTTP boundaries.

## Database performance

The disposable PGlite fixture had two organizations with 1,000 submitted requests each. Each manager could see only their own organization. The benchmark used `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` around the database functions. The first execution and three subsequent executions used the same initialized database. These timings exclude browser rendering and network overhead.

| Operation                                                          | Before        | After         |
| ------------------------------------------------------------------ | ------------- | ------------- |
| Productivity report with department and manager filters            | 7.65–9.30 s   | 0.185–0.200 s |
| First analytics dashboard refresh                                  | 41.8 s        | 2.06 s        |
| Cached analytics dashboard                                         | 11.74–28.36 s | 0.057–0.064 s |
| Procurement search for `laptop`, submitted status, page 2, 25 rows | 1.67–3.07 s   | 2.70–3.13 s   |
| Unfiltered procurement table, page 2, 25 rows                      | 4.77–9.19 s   | 4.78–6.67 s   |

The filtered productivity report returned 1,000 in-scope source rows and zero out-of-scope rows. Search matched 500 requests and returned 25 rows. The unfiltered table returned 25 of 1,000 visible requests. The report and dashboard changes reuse the viewer's resolved organization, roles and active departments. Cached reads still check current access to each source. The SQL rollback suite passed again, including cache invalidation after moving a procurement out of the viewer's department. Search and table code were unchanged, and their timings vary with benchmark load.

To repeat the benchmark, use the organization, manager and department setup from `supabase/tests/analytics_dashboard.sql` for two organizations. Insert 1,000 submitted requests per organization, alternating titles between `Benchmark laptop` and `Benchmark supplies`. Measure `public.procurement_dispatch('requests.list', ...)` as one manager. Measure `analytics_private.report_data` with the `productivity` code and that manager's department and user IDs. Run `public.analytics_refresh_dashboard` with a service-role claim for the same manager. Roll back the fixture.

## Release acceptance

Release 13 signoff requires every capability below. The evidence column records the checks run so far. The remaining check describes what still needs to be demonstrated.

| Capability                     | Current evidence                                                     | Remaining check                                                                                  |
| ------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Complete procurement lifecycle | Regression suites cover individual stages.                           | Run one connected signed-in journey and trace the same procurement through downstream records.   |
| Requirement intake             | Procurement unit and SQL suites.                                     | Submit and review a request with the assigned roles.                                             |
| AI RFP generation              | RFP generation unit coverage.                                        | Generate a draft with live Gemini, then review and publish it.                                   |
| Vendor portal                  | Vendor SQL and browser access checks.                                | Activate and sign in as a vendor, then open its invitation and package.                          |
| Proposal management            | Proposal unit and SQL suites.                                        | Submit a proposal and verify the internal reviewer sees its submitted version.                   |
| AI document extraction         | AI worker, output validation, and SQL suites.                        | Extract fields from a supported document using live Gemini and review the retained result.       |
| AI vendor scoring              | AI worker, provider, and SQL suites.                                 | Score submitted proposals with live Gemini and verify the retained evidence.                     |
| Vendor comparison              | AI and approval regression suites.                                   | Open the comparison for submitted proposals and verify source links and review history.          |
| Approval workflow              | Approval unit and SQL suites.                                        | Route a decision through business and finance approval and record the manager's final selection. |
| Contract management            | Operations SQL suite.                                                | Create and transition a contract from an eligible selection.                                     |
| Purchase orders                | Operations SQL suite.                                                | Issue an order and record the vendor's acknowledgment.                                           |
| Invoice tracking               | Operations SQL suite.                                                | Record an invoice and verify its tracking status and history.                                    |
| Vendor performance             | Performance unit, operations SQL, and browser access checks.         | Record delivery or compliance evidence and complete a vendor review.                             |
| Renewals                       | Operations SQL and browser access checks.                            | Review an upcoming renewal and verify its recorded decision.                                     |
| Notifications                  | Notification SQL suite.                                              | Trigger a notification and verify recipient visibility and read state.                           |
| Messaging                      | Communication and attachment SQL suites and browser access checks.   | Exchange a message on an authorized record and verify vendor isolation.                          |
| Reporting                      | Reporting execution SQL and browser access checks.                   | Create, reopen and download a report, then retry after source access is removed.                 |
| Analytics                      | Analytics dashboard SQL suite and embedded performance measurements. | Verify scoped KPI totals and refresh behavior on full Supabase with representative data.         |
| Audit logging                  | SQL checks cover append-only logs and authorized export access.      | Trace actor, action, record and timestamp across the signed-in lifecycle.                        |

## Pending verification

- The Supabase CLI could not inspect or start the local database because Docker and Podman were unavailable. The signed-in lifecycle and reporting journey still require a disposable Supabase stack with Auth and Storage. Verify creating, reopening and downloading a report, then retry the download after removing source access.
- Measure dashboard refresh, cached dashboard reads, search, and table pagination on full Supabase with representative data before production signoff.
- Hosted migration application, live Gemini with a fresh key, vendor email delivery and deployed scheduler execution still require separate verification.
- The inherited feature checkout contains uncommitted earlier releases, so the baseline ran in that checkout. The sandbox denied writes to the Git index.
