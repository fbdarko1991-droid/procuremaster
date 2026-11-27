# Release 4 verification

The opt-in live suite is `tests/e2e/procurement-live.spec.ts`. It uses existing ignored demo credentials, runs serially with tracing disabled, and creates synthetic departments, requests, RFPs and one tiny PNG attachment. It does not provision Auth accounts or send email.

Browser plugin was not available; validation uses the repository Playwright workflow with Microsoft Edge, Node 24 and the existing localhost server at `http://127.0.0.1:3000`.

## Live coverage

The test exercises Department Head five-step draft creation and refresh/step recovery, incomplete submission rejection, owner attachment upload, submission, Procurement Manager clarification, owner budget correction/resubmission, approval, amendment submission/approval and manual RFP creation. RFP sections are populated through the authenticated API; the browser verifies title editing/autosave, version restoration, publication/read-only state and closure. It checks stale revision rejection, default criteria, recipient-scoped notifications, Finance access denial and authorized parent attachment delivery. Export assertions inspect actual PDF bytes and all nine manual section bodies in the DOCX archive. A published-RFP screenshot is saved outside the repository for visual inspection after a successful run.

## Execution

Targeted ESLint and formatting passed for the live suite. Two development-server attempts were interrupted before producing a browser verdict: Turbopack stalled compiling instrumentation, then the webpack development server intermittently returned dashboard 500s with an empty-manifest cache error. The integrating agent requested pausing retries until a production server is available. No passing browser result or procurement product failure is claimed from these attempts.

On November 22, 2026 the first fresh production-server run reached RFP autosave after successfully exercising draft refresh/step recovery, incomplete-submit rejection, request attachment upload, clarification/resubmission, approval, amendment approval and manual RFP creation. The intentional stale RFP update then exceeded the 20-second API timeout instead of returning 409. A separate fresh-login probe reproduced the stale PUT timeout with a 60-second cap. A direct authenticated Supabase SDK probe read the same RFP successfully, then the stale `procurement_dispatch` call exceeded a 20-second abort limit, isolating the failure below the browser/Next route.

After the integrating agent applied the additive hosted `PT409` conflict fix and rebuilt production, the complete Edge suite passed: **1 passed in 1.2 minutes**, exit 0. This run reached every assertion described above, including HTTP 409 for stale saves, version restoration, publication/read-only controls, actual PDF/DOCX exports, closure, Finance denial and notification isolation, with no browser runtime or console errors. The preceding retry completed all functional assertions but recorded one generic console-error event; it did not recur in the diagnostic rerun. Targeted ESLint and Prettier checks passed for both live suites.

The published-RFP desktop screenshot was inspected at 1280px width: populated content and criteria, disabled published editing, export/revision/close controls and navigation rendered without clipping, overlap or a framework overlay. Evidence: `C:/Users/Srdjan/.codex/visualizations/2026/11/17/01a1e97a-5e69-7710-8d7a-fbdf8d14587f/release-4-published-rfp.png`.

Run against an already running local server with Node 24 on PATH:

```powershell
$env:NODE_USE_SYSTEM_CA='1'
$env:LIVE_PROCUREMENT_TESTS='1'
$env:PLAYWRIGHT_CHANNEL='msedge'
$env:PLAYWRIGHT_EXTERNAL_SERVER='1'
node --env-file=.env.local --env-file=.env.demo.local node_modules/@playwright/test/cli.js test tests/e2e/procurement-live.spec.ts --workers=1
```

Release 2/3 regression suites, production build, full lint/typecheck/unit checks and hosted SQL verification are recorded by the integrating agent. This suite does not establish successful live Gemini generation, cross-organization browser isolation, concurrent client behavior or every amendment/rejection path; those need their own evidence. No production deployment is part of verification.
