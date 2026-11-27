# Release 7 browser verification

The opt-in suite is `tests/e2e/approvals-live.spec.ts`. It requires the approved hosted Release 7 migration, a fresh production build and ignored synthetic internal/vendor credentials. Browser plugin not available; use the repository Playwright workflow with Microsoft Edge and Node 24. Traces and videos are disabled, screenshots remain outside the repository, and no external email is sent.

## Intended coverage

Authenticated setup creates a real department whose head is the assigned demo Department Head, approved request, two submitted vendor proposal packages and a closed RFP. The browser drives manager manual shortlist/human recommendation, mandatory-reason Department Head rejection, corrected new workflow attempt, assigned dashboard/inbox links, assigned evidence preview, business approval, Finance approval and separate explicit manager selection. Concurrent first decision requests and replays share one UUID and must retain one decision/Finance task/history transition. HTTP assertions check unassigned-manager and premature-Finance decision denial, premature selection denial, vendor workflow denial, Department Head denial of broad proposal access and final selection, exact evidence bytes and pinned compliance evidence after a company version update. Previous rejection/packet/decision history must remain unchanged.

## Execution

Integration checks by root: production build, TypeScript, repository-wide ESLint/formatting and 122 unit tests passed. The independently reviewed approval migration was applied to the configured Supabase project; hosted approval rollback tests and the earlier proposal security suite passed. The cron HTTP endpoint returned 401 for missing/incorrect bearer credentials and 200 with `{breached:0}` for the ignored local capability. This is local endpoint verification, not a deployed scheduler. Independent clean-engine verification covered all migrations and six SQL security suites, including terminal selection freezes, approval cancellation/restart and once-only reminders/breaches.

Targeted ESLint, TypeScript and formatting checks passed. On November 22, 2026, after the integrating agent applied the independently reviewed migration and passed hosted rollback SQL, the complete Edge journey passed: **1 passed in 1.0 minute**, exit 0, against the fresh production server. Every assertion described above was reached, with no browser runtime or console errors. Rejection required a reason in both the browser form and API; the original rejected attempt remained unchanged after the corrected attempt. Finance approval left selection empty until the separate manager confirmation.

Desktop screenshots were inspected at 1280px width. The human-authored package/manual shortlist, assigned Department Head PDF preview, Finance-approved/awaiting-selection state and manager-selected state rendered meaningful records without clipping or framework overlays. Due dates, elapsed time and on-track SLA state were visible; clock expiry and scheduled sweeps remain SQL/operational verification boundaries. Evidence is stored outside the repository in `C:/Users/Srdjan/.codex/visualizations/2026/11/17/01a1e97a-5e69-7710-8d7a-fbdf8d14587f/`: `release-7-human-recommendation.png`, `release-7-assigned-evidence.png`, `release-7-finance-approved.png`, and `release-7-manager-selected.png`.

The requested identity, document and Release 6 proposal live regressions initially ran with one worker: **9 passed, 1 failed in 3.0 minutes**. All four identity tests, four document tests and the proposal journey passed. The first document test initially missed its five-second post-upload UI transition; an unchanged isolated retry passed that transition and its PDF/history/idempotency checks, then exposed a reproducible workspace-list failure. Direct caller-session RPC input `{p_page:1,p_page_size:25,p_search:'',p_entity_type:'WORKSPACE',p_entity_id:null}` returned HTTP 400 / SQLSTATE 22023 (`Invalid document filter`); the same input with a short synthetic filename search also failed. The document service now derives the verified actor's organization ID for an omitted workspace parent, preserving the SQL's paired filter validation and rejecting forged workspace IDs.

On the final production build, the focused approval/document run **passed both tests in 1.4 minutes**, exit 0. The complete approval journey additionally verified that the assigned workflow appears in the Department Head's “Your pending approvals” dashboard region, follows its link to detail, and remains accessible through the inbox. The formerly failing document case passed upload, rendered PDF, retained version bytes, idempotent completion and workspace search. All requested regression scenarios now have passing evidence across these runs; this is not a claim that one combined ten-test run was repeated after the fix. No timeouts were increased and no existing document tests were modified.

```powershell
$env:NODE_USE_SYSTEM_CA='1'
$env:LIVE_APPROVAL_TESTS='1'
$env:PLAYWRIGHT_CHANNEL='msedge'
$env:PLAYWRIGHT_EXTERNAL_SERVER='1'
node --env-file=.env.local --env-file=.env.demo.local --env-file=.env.vendor-demo.local node_modules/@playwright/test/cli.js test tests/e2e/approvals-live.spec.ts --workers=1
```

Keep raw Playwright failures private because timeout diagnostics may contain session headers; share sanitized status/error summaries. This suite does not establish cron deployment, external email, SLA expiry/clock advancement, reassignment/revocation races, cross-organization isolation or every cancellation/re-evaluation path. Real-role rollback SQL, unit/build checks and independent review are separate evidence owned by the integrating agent. AI evaluation and contract creation remain outside Release 7.
