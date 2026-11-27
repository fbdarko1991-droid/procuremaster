# Release 6 browser verification

The opt-in suite is `tests/e2e/proposals-live.spec.ts`. It requires the approved hosted Release 6 migration, a fresh production build and completed Release 4/5 vendor fixtures. Browser plugin not available; use the repository Playwright workflow with Microsoft Edge and Node 24. Traces/videos are disabled, screenshot files stay outside the repository, and only synthetic procurement/vendor data is used. No email is sent.

## Intended coverage

The suite sets up an approved request, published RFP invitation and validated compliance file through authenticated APIs, then exercises the real vendor five-step wizard: title/summary, refresh recovery, main PDF upload, explicit pricing/currency, compliance and submission. It checks incomplete-submit rejection, manager-hidden and cross-company private drafts, manager review, private replacement isolation, explicit update submission, historical exact PDF bytes, preview/download, manager clarification, vendor response and closure. HTTP checks cover competing-vendor proposal/files/clarification denial and Finance denial. An intercepted first UI submit dispatches two concurrent requests with the same UUID, followed by concurrent replay checks for one immutable version and one confirmation code. Proposal and compliance file versions remain pinned until explicit update submission.

## Execution

Final integration on November 22: **complete Edge workflow PASS, 1 test in 1.1 minutes**, against the fresh production build and applied migrations through `202611220004`. This includes the previously failing clarification request/response/close, nonempty vendor names, historical PDF rendering/download, concurrent same-UUID submissions and replays, pinned replacement isolation, competing-vendor and Finance denials, and no browser runtime/console errors. The last dependency failure was the vendor filter API returning null company rows because a PL/pgSQL local `id` shadowed a column; migration 004 qualifies the projection and has an executable SQL regression.

Hosted rollback tests passed for proposal security and trusted recovery-code proof. Clean PGlite runs passed identity/document/procurement/vendor/proposal suites, including added search/date/empty-name/list-projection regressions. Independent reviews found and verified fixes for date bounds, private/published search, optional display names, recovery proof binding and list projection. Earlier production build, TypeScript, lint, formatting and unit checks passed; Release 7 introduces subsequent changes with its own verification.

Targeted ESLint and TypeScript checking passed after implementation. After the integrating agent applied the independently reviewed migration and hosted rollback checks, the first Edge run reached successful wizard submission, concurrent same-UUID submission/replay, repository search/status filtering, manager review, private proposal/compliance replacement isolation, explicit updated submission and historical exact-byte checks. It then failed because clicking “Send clarification request” issued no POST. Source inspection identified form action buttons using the shared Button's default `type="button"` instead of `type="submit"`; the integrating agent owns the fix and a fresh production build is required. Desktop inspection also found a blank vendor name when optional display name was saved as an empty string; the integrating agent owns an additive SQL fallback correction, and the browser suite now asserts a nonempty company name. Clarification completion, historical embedded preview/download and final cross-company/Finance checks were not reached. No passing complete Release 6 browser verdict is claimed yet.

```powershell
$env:NODE_USE_SYSTEM_CA='1'
$env:LIVE_PROPOSAL_TESTS='1'
$env:PLAYWRIGHT_CHANNEL='msedge'
$env:PLAYWRIGHT_EXTERNAL_SERVER='1'
node --env-file=.env.local --env-file=.env.demo.local --env-file=.env.vendor-demo.local node_modules/@playwright/test/cli.js test tests/e2e/proposals-live.spec.ts --workers=1
```

Keep raw Playwright failures private because request timeout logs can contain session headers; share sanitized status/error summaries. This browser suite does not replace rollback SQL for deadline expiry/extension, persistent late-attempt audit, post-deadline clarification/withdrawal, permission revocation, organization isolation or upload-finalization races. Hosted SQL, unit/build checks and independent review are separate evidence owned by the integrating agent. Mobile/browser diversity, external email and live AI analysis are not established by this suite; proposal AI processing belongs to a later release.
