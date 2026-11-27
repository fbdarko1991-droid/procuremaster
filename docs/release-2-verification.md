# Release 2 identity browser verification

Verified November 20, 2026 against the configured, seeded Supabase project and the local Next.js development server at `http://127.0.0.1:3000`.

## Results

- Live identity E2E: **4 passed**, 49.6 seconds, Microsoft Edge, one worker.
- Mocked identity E2E: **5 passed**, 16.9 seconds, Microsoft Edge, one worker.
- Browser plugin not available; used the repository Playwright workflow.
- Follow-up authenticated dashboard/roles/users visit recorded zero browser console errors and zero uncaught page errors.
- Desktop screenshot at 1280 × 720 checked after the authenticated dashboard heading rendered. Page title is `ProcureMaster`; the dashboard contains meaningful content and no framework error overlay.

The live cases exercised verified login, HTTP-only/SameSite session cookies, filtered navigation, sidebar collapse, logout and subsequent protected-route redirect; Department Head navigation restrictions and HTTP 403 API/page denial; custom-role creation/editing and user creation/editing/disabling, including rejected sign-in after disable; and a real recovery-link password change, successful sign-in with that password, and rejection of token reuse. The Finance demo password was restored in the recovery case's `finally` block. The denial case checks responses and UI; audit persistence requires separate database verification.

The mocked cases exercised unauthenticated redirects, client-side validation without API submission, failed-login error display with retry enabled, generic recovery confirmation, and strong matching reset passwords.

## Test maintenance

- Matched the seeded permission label `Read users`.
- Allowed password label matching to include decorative required-field markers while keeping each password field distinct.
- Scoped the login error assertion to the main content, avoiding Next.js's separate route-announcer alert.
- Allowed 180 seconds per live case and 90 seconds for post-login navigation because protected routes can compile slowly on a cold development server. No arbitrary sleeps were added.

Existing user-list server pagination and decorative required-marker accessibility changes were inspected. This run did not seed enough users to exercise a second results page.

## Reproduction

Use ignored `.env.local` and `.env.demo.local` files. Set `NODE_USE_SYSTEM_CA=1` for both server and runner. Start the local development server with its environment loaded before invoking Next.js. In this environment passing `--env-file` directly to the Next.js entry point caused Next.js to forward an unsupported flag into `NODE_OPTIONS`; a temporary bootstrap using `process.loadEnvFile('.env.local')` avoided that problem.

```powershell
$env:NODE_USE_SYSTEM_CA='1'
$env:PLAYWRIGHT_CHANNEL='msedge'
$env:PLAYWRIGHT_EXTERNAL_SERVER='1'
$env:LIVE_IDENTITY_TESTS='1'
node --env-file=.env.local --env-file=.env.demo.local node_modules/@playwright/test/cli.js test tests/e2e/identity-live.spec.ts --workers=1
node node_modules/@playwright/test/cli.js test tests/e2e/identity.spec.ts --workers=1 --trace=off
```

Live traces are disabled in the test file. Do not capture or publish recovery URLs, credentials, or private environment contents. The live administration case leaves a disabled QA user and a custom QA role in the authorized test organization.

## Limits

The first cold-server attempts timed out during route compilation; an authenticated warmup of dashboard/users/roles preceded the passing live run. These measurements do not establish production performance. Mobile layouts, other browser engines, email delivery, production build behavior, persisted audit rows, and multi-page user navigation were not verified by this browser run. No migrations, cloud configuration, or empty-install SQL suites were run.
