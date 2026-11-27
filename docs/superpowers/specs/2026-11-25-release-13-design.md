# Release 13 system hardening and production readiness

Release 13 verifies that ProcureMaster's existing procurement lifecycle is ready for production use. The first milestone is local hardening and verification against a disposable database. It covers the security, performance and testing requirements in the implementation plan and honors the approved decisions in `docs/decisions.md`.

## Approaches

- **Local first, selected.** Run the regression suite and test realistic authorized workflows against local Supabase. Fix confirmed defects here and record any checks that require hosted infrastructure or credentials.
- **Hosted staging first.** Exercise deployed routing, scheduling, mail and external services earlier. This depends on a staging environment, approval to apply the held migrations there, and configured credentials.

## Local milestone

1. Establish a baseline from the current workspace and preserve existing release work. Apply the ordinary migrations through Release 9 and the held Release 10–12 SQL files in the documented order to a disposable local Supabase database. Use synthetic accounts, records and attachments.
2. Review role and organization scoping, RLS, audit records and API security. Test representative allowed and denied actions across the internal and vendor portals. Check that file access follows its parent record and that scheduled endpoints require server-only authentication. Confirm that approval and vendor selection remain human decisions.
3. Review search, dashboard, table and reporting performance. Use seeded datasets and representative filters. Record dataset sizes, timings and available query plans. Fix confirmed bottlenecks and repeat the affected measurement using the same data.
4. Run unit, database integration and browser end-to-end checks. Prioritize a signed-in reporting journey that creates, opens and downloads a report with real local Supabase Auth and Storage. Exercise the main procurement lifecycle with synthetic accounts and record passing, failing and unverified paths.
5. Run the production build, type checking and linting. Leave a verification record with reproducible commands, results, known limitations and any remaining production prerequisites.

Keep fixes within the existing product and architecture unless the user approves a change. Preserve role boundaries and audit history. Keep credentials in ignored server configuration and verification output free of credential values. Local vendor email tests use synthetic recipients with local mail capture or generated test links.

## Hosted follow-up

Completing the local milestone leaves production signoff pending. Production readiness depends on separate evidence for hosted migrations, live Gemini with a fresh key, vendor email delivery and deployed scheduler execution. Record any checks that need those services as pending. The local milestone uses disposable resources. Applying held migrations to hosted Supabase and deploying remain separate decisions.
