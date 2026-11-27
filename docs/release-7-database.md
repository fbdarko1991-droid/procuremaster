# Release 7 database verification

Sources: approved human-authored bridge in `release-7-proposal.md` and `decisions.md`, the Release 7 shared implementation plan, original Backend Part 8, PRD Module 8, AppFlow Department Head/Finance journeys, TechStack and DesignSystem. This worker changed only the new approval migration, approval rollback tests and this report. Earlier applied migrations remain untouched.

## Implementation

`202611230001_approvals.sql` adds all Part 8 tables: workflow definitions/steps/instances, tasks, decisions, SLA tracking, rejections, activity logs, timelines and hidden future delegations. Additional immutable packet, candidate, evidence-pin and final-selection tables implement the approved manual recommendation bridge. Organization composite foreign keys, indexed parent scopes, RLS/no direct client grants and private security-definer helpers follow prior releases.

New and existing organizations receive a versioned two-step definition, Department Head then Finance, with a database-stored 48-hour SLA per step. Definitions cannot be rewritten; a new version supplies changed configuration. Active flags can select the configured version. System role seeds grant approvals.read/decide to PM/DH/Finance and approvals.manage/select to PM. Actual role membership, live department head, assignment and permissions remain mandatory beyond those defaults.

The strict camelCase dispatcher implements list/get, scoped approver selectors, current submitted candidates, start, decide, cancel, select and manual SLA sweep. Priority is an explicit optional LOW/NORMAL/HIGH/URGENT manager value, default NORMAL. Assigned approvers get narrow packet/evidence access without broad proposal, vendor or document grants.

Start requires approved intake, a department, eligible assigned approvers and a closed or past-published-deadline RFP. It locks the organization/request/RFP, pins actual current submitted proposal versions, immutable original file versions and human comparison/justification/budget, records the manual shortlist and creates only the first configured task. Start UUID replay returns its original attempt; one live/approved attempt per procurement is enforced by a partial unique index.

Each task has one immutable decision. Only its current, active, authorized assigned approver can decide; Finance cannot act before business approval. Rejection requires a reason. DH re-evaluation routes lifecycle to EVALUATION_IN_PROGRESS/EVALUATION; regular rejection returns UNDER_REVIEW/REQUIREMENT_INTAKE. Intake review_status stays separate. Corrections create new attempts with preserved earlier decisions and evidence. A PM can cancel an active or approved-but-unselected packet with a reason, then restart; selected workflows cannot be cancelled.

Finance approval enables a separate manager selection. Selection must match the packet's approved recommendation, current pinned version and active nonwithdrawn vendor, and the response window must still be closed. It writes immutable selection/audit, closes the RFP and advances the procurement to CONTRACT_PENDING/CONTRACTING without creating a contract. A durable selection guard denies later proposal content or new/withdrawn participation across the RFP even if a later administrative change reopens the RFP or changes mutable SELECTED status. Original R6 RPC contracts remain intact behind the additive content-gate guard.

SLA read indicators derive the clock before sweeps. Manual sweeps are current-org PM-only; service `approval_sla_sweep()` requires service-role Auth and scans active organizations. Sweeps serialize per organization, send one approaching reminder at 75% of the configured SLA target, and mark/notify/audit each breach once. The task DTO exposes slaTargetHours; reminders retain their own once-only timestamp. System activity has explicit SYSTEM attribution. No automatic approval, reassignment, mail or deployed scheduler is introduced.

## Verification

Temporary harness `%TEMP%/procuremaster-sqlcheck/check-r7.mjs` applies migrations through the R6 fixes (002–004) and the new approval migration to fresh PGlite, then runs rollback-only real-role SQL. Initial test failed because approval_dispatch did not exist. The final implementation passes `approval_security.sql` and existing proposal, vendor, identity, document and procurement suites.

The approval suite includes validated proposal/compliance setup and covers real candidates/eligible approvers, blank display-name fallback, private grants, start replay/active-attempt conflicts, immutable HUMAN packets, explicit priority, sequential assignment, unassigned/cross-organization/vendor denial, disabled and reassigned department heads, mandatory rejection reasons, narrow evidence access, rejection/re-evaluation/restart/cancel, finance gating, explicit selection, reopening-window denial, durable terminal proposal locks, preserved decisions and idempotent manual/service SLA sweeps.

PGlite verifies executable PostgreSQL and role behavior; it does not prove simultaneous hosted sessions, PostgREST transport or browser behavior. Root owns independent review, hosted migration application/rollback fixtures, live browser journeys and final integration checks. This worker performed no cloud, secret, mail, git or deployment actions.
