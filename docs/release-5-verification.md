# Release 5 verification

The opt-in live suite is `tests/e2e/vendor-live.spec.ts`. It runs serially with traces and videos disabled, using ignored internal demo credentials and two synthetic `.test` vendor fixtures. Auth administrative test links establish activation/recovery proof without sending email to external recipients. Screenshots are saved outside the repository. The Browser plugin is not available; the suite uses the repository Playwright workflow with Microsoft Edge, Node 24 and a production server at `http://127.0.0.1:3000`.

## Intended live coverage

The suite exercises provider-backed invitation activation, replay rejection, required-field onboarding and profile history, a real dashboard invitation/profile state, published RFP invitation acknowledgment, package preview/download, compliance versioning and internal manager review. HTTP assertions cover cross-vendor document/invitation denial, internal/vendor cookie and logout isolation, internal-account vendor-login rejection, published content/attachment pinning during a private revision, genuine recovery, ordinary-session recovery relabel rejection and single-use reset. RFP setup uses authenticated internal APIs. These are intended assertions; only reached assertions establish evidence.

## Execution

On November 22, 2026 targeted ESLint and TypeScript checking passed after correcting the live test helper to accept both browser `Response` and `APIResponse`. Required-field label locators account for the rendered asterisk, and activation now observes the actual POST response before checking navigation.

The first fresh production-server run failed during vendor A activation. Provider password change and database activation committed: a direct verified caller subsequently returned contact `ACTIVE`, company `INVITED`, and the final provider password worked. The browser remained on `/vendor/activate`; a subsequent application login returned 503. Direct context inspection identified nullable optional company/contact fields where application response schemas required strings. The integrating agent corrected the response boundary, rebuilt production and provisioned fresh fixtures.

The fresh-fixture retry passed both activation/replay flows, onboarding and history, real dashboard state, invitation acknowledgment, PDF preview/download, compliance versions and manager review. Its cross-vendor attachment assertion initially omitted the required published `versionId`, so it correctly received input validation 400. After the test supplied the actual package pin, the complete main portal journey passed in the next run. Every cross-vendor denial, internal/vendor cookie and logout isolation, internal-account denial and private-revision snapshot/pin assertion passed, with no browser runtime or console errors.

The main portal journey passed in a **42.8-second run**; that run's remaining recovery test rejected relabeled ordinary password sessions as expected, but genuine administratively generated recovery OTP confirmation returned 403. A direct provider check accepted a fresh recovery OTP and showed the signed session AMR method `otp`, rather than the application's assumed `recovery`. No provider tokens were logged during this investigation. The integrating agent corrected purpose validation to trust the successful server-side recovery OTP exchange without accepting arbitrary OTP sessions.

On the rebuilt production server, the recovery-only test then **passed in 19.8 seconds**, exit 0. It established ordinary-session relabel rejection, genuine provider recovery confirmation, successful reset through the browser UI, used-link rejection and subsequent reset denial, with no browser runtime or console errors. The test restored the synthetic vendor's configured password in its cleanup. Standard email delivery and the email/PKCE callback route remain independently unverified by this controlled token-hash test.

A subsequent review tightened the PDF page assertion to the preview dialog so it could not match document-table pagination. That run exposed a test assumption: the generated PDF has two pages, so expecting exactly `Page 1 of 1` was wrong. A focused screenshot showed the actual PDF rendered with `Page 1 of 2`. The test now accepts a positive parsed page count and also requires no preview loading/error status and a visible canvas.

With these stronger checks, the complete main portal journey **passed in 45.3 seconds**, exit 0. Combined with the separate 19.8-second recovery pass and the earlier fresh-fixture activation/replay evidence, the Release 5 browser dependency is verified. These are separate passing runs, not a claim of one combined two-test run. The PDF-preview issue required only a test correction.

Desktop screenshots of the dashboard, published package and compliance v2 list were inspected at 1280px width. Actual records, navigation, completion status and document controls rendered without clipping, overlap or framework overlays. Evidence is stored outside the repository in `C:/Users/Srdjan/.codex/visualizations/2026/11/17/01a1e97a-5e69-7710-8d7a-fbdf8d14587f/`: `vendor-dashboard.png`, `vendor-published-rfp.png`, and `vendor-compliance.png`.

Run against a fresh production server with the ignored fixtures:

```powershell
$env:NODE_USE_SYSTEM_CA='1'
$env:LIVE_VENDOR_TESTS='1'
$env:PLAYWRIGHT_CHANNEL='msedge'
$env:PLAYWRIGHT_EXTERNAL_SERVER='1'
node --env-file=.env.local --env-file=.env.demo.local --env-file=.env.vendor-demo.local node_modules/@playwright/test/cli.js test tests/e2e/vendor-live.spec.ts --workers=1
```

Playwright can include request headers in failure output. Keep raw failure output private and share only sanitized status/error summaries; do not publish traces, provider tokens or credential-bearing URLs. The suite does not establish external email/SMTP delivery, every disabled-membership state, cross-organization browser isolation, production concurrency or every manager invitation/resend failure path. Hosted rollback SQL and Release 2–4 regressions are separate evidence owned by the integrating agent. No production deployment is part of verification.
