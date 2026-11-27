# Release 7: Approval engine

Sources: ImplementationPlan Release 7, PRD Module 8 (and Module 6 shortlisting prerequisite), BackendSchemaDoc Part 8, AppFlow Department Head/Finance journeys and orchestration, TechStackDocument, DesignSystem, AGENTS.md and approved decisions.

## Product behavior

Procurement Managers submit a recommendation for business approval. The assigned Department Head approves, rejects with a reason, or requests re-evaluation. Business approval creates the assigned Finance task. Finance approves or rejects with a reason. Finance approval enables a separate, explicit Procurement Manager final vendor selection; neither the engine nor AI selects automatically.

Deliver approval inbox/detail, a workflow timeline and completed history, priority/due dates, elapsed time, overdue indicators, notifications and an auditable SLA sweep. Corrections after rejection create a new workflow attempt; prior decisions and evidence remain immutable. Only assigned, currently authorized approvers can decide tasks. Organization boundaries, department scope, exact proposal-version evidence and competing submissions must be enforced in the database.

## Sequencing clarification requiring approval

The implementation plan schedules approvals in Release 7 but AI evaluation/comparison in Release 8. PRD requires a shortlist and comparison report before starting approvals, while the approval module itself must not evaluate vendors or generate comparison reports.

Recommended bridge: bring forward a narrowly scoped **human-authored recommendation package** and explicit manual shortlist of submitted proposals after the RFP deadline. A Procurement Manager records shortlisted proposal versions, the recommended vendor, business justification, factual comparison summary, budget/currency and supporting evidence. Label the package as human-authored; do not invent AI rankings, scores, compliance conclusions or generated reports. Pin the package and all evidence at workflow start. Release 8 can later supply its actual evaluated comparison report through the same evidence boundary.

Alternative: build the engine and screens now but prohibit real workflow initiation until Release 8 provides evaluated shortlist/report records. This preserves the original dependency exactly, but Department Head and Finance users cannot exercise the Release 7 acceptance workflow on ordinary application records yet.

Approval of the recommended bridge authorizes only this sequencing exception, not automatic vendor evaluation or selection.

## Implementation approach

Use the existing Next.js route → Zod → service → caller-session Supabase RPC architecture and shared design system. No new dependencies or second application. The database stores versioned workflow definitions and ordered steps, instances, tasks, immutable decisions/rejections/history, SLA tracking and timelines, plus the specified future delegation table without a delegation UI.

Backend Part 8 defines two approval steps (business and finance). Keep final Procurement Manager vendor selection as a separate gated human action after the workflow reaches APPROVED, satisfying PRD Module 8 without adding a contradictory third configured approval step. Re-evaluation is an auditable rejection outcome routed to evaluation, preserving the backend's APPROVED/REJECTED decision enum. Existing intake reviewStatus remains separate from procurement lifecycle approval stages.

Initial standard definitions use a documented 48-hour SLA per approval step stored in the database; definitions support different values and future versions without code changes. SLA breach never auto-approves or silently reassigns a task. Use the prescribed Vercel Cron capability with authenticated, idempotent sweeps; local verification does not deploy a scheduler or send external email.

## Verification before completion

Use real-role rollback SQL for sequential routing, assignment/role revocation, department and organization scope, mandatory rejection reasons, immutable decisions, duplicate/concurrent actions, correction/restart, evidence version isolation, SLA sweeps and final-selection gates. Verify the live manager → Department Head → Finance → manager journey in Edge, plus rejection/resubmission and competing-user denials. Run unit tests, TypeScript, lint, formatting and a production build. Keep secrets in ignored environment files and distinguish live checks from simulated fixtures.

## Current status

The user approved the human-authored package sequencing on November 22, 2026. Release 6 final browser verification passed. Release 7 is implemented and verified; see release-7-verification.md for actual evidence and limits.
