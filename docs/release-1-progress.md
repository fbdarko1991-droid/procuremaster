# Release 1 progress

Plan: `docs/superpowers/plans/2026-11-19-release-1.md`

- Source documents and AGENTS.md reviewed. Documents remain in the root; no ReferenceDocs folder exists.
- Approved product decisions recorded in docs/decisions.md.
- Initial repository created on feat/release-1-foundation.
- Tooling and dependency installation complete; all direct dependencies use exact versions and the peer dependency check passes.
- Tests written before shared foundation implementation.
- Registry certificate issue resolved using Node's Windows system CA store. TLS checks remain enabled.
- Browser plugin not available. Browser checks will use the project Playwright tests.
- No Supabase migration, privileged database access, Gemini call, or external deployment performed.
- User explicitly approved deferring private-key validation to capability boundaries. Startup now validates public configuration only. Tests verified the prior strict behavior failed the new requirement before implementing the exception. Test-only sentinel credentials are supplied to browser leak checks, not used for external calls.

## Scope interpretation

Release 1 delivers reusable permission and audit foundations, not the live identity or audit database introduced in later releases. The audit contract requires durable storage and propagates persistence failures. Production authentication, verified principal resolution, database-driven permissions, transactional audit writes, and RLS policies remain Release 2 work.

No replacement product design is introduced: the approved DesignSystem.docx governs the initial application surface. This release contains no business modules or simulated procurement records.

## Final verification

- Lint: passed with zero warnings.
- Type checking: passed independently and during the final production build.
- Unit/integration tests: 24 passed across four suites.
- Coverage: 92.75% statements, 94.23% branches across the configured shared modules; not a claim about future business workflows.
- Formatting check: passed.
- Production build: passed, with static startup and recovery pages and dynamic liveness endpoint.
- Browser tests: four passed with exit code 0 in installed Microsoft Edge, driven by Playwright. Startup tested at 1920, 1440, 1280 and 1024 widths; no horizontal overflow or console errors. 404 recovery, security headers, and browser credential-leak checks passed.
- Both TEST_ONLY_PRIVATE_GEMINI_SENTINEL and TEST_ONLY_PRIVATE_SUPABASE_SENTINEL were explicitly seeded in the final build and test server environment for the leak check. No external services were called.
- Startup screenshot visually inspected at 1024px.
- Independent static review completed; no important defects remain. Live RLS, verified sessions, durable audit persistence, and production connectivity are not implemented or verified in Release 1.
- Windows managed-server teardown stalled after the first browser run; final browser run used a separately managed server and PLAYWRIGHT_EXTERNAL_SERVER=1 and exited successfully. This option is documented.
- Husky hooks installed using explicit Git repository paths because normal discovery in elevated commands failed.

Release 1 is complete. Release 2 is identity and security; no Release 2 business functionality was started.
