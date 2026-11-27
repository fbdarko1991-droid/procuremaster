# Release 6: proposal management

Status: deadline/unlock policy approved by the user November 22, 2026. Release 4/5 browser verification remains a prerequisite to dependent proposal integration.

## Scope and sources

ImplementationPlan Release 6, PRD Module 4 and the related Module 3 vendor rules, BackendSchemaDoc Part 6, and AppFlow proposal submission/clarification journeys define this release. Follow the existing TechStack/DesignSystem and approved decisions. Reuse the isolated vendor portal, published RFP packages, universal document registry, validated private uploads, actor-aware audit and notification foundations.

Deliver vendor draft/submit/update/withdrawal workflows, a manager proposal repository/review workspace, immutable version packages and clarification exchanges. AI extraction/scoring remains Release 8, the approval engine Release 7, and general messaging Release 11. No new library or deployment architecture is proposed.

## Approval requested: unlocking after a deadline

PRD FR-PM-043/044 allows Procurement Managers to unlock proposals, while FR-PM-029, BRULE-PM-003 and BRULE-VP-003 prohibit post-deadline modifications. Backend §6.18 gives a specific exception: the manager extends the RFP deadline.

**Recommendation:** reopening requires an explicit, published/versioned RFP deadline extension with a reason and durable audit. There is no silent per-proposal bypass and no unlogged exception. Vendors remain unable to submit or change proposal files until the new deadline is published. The alternative is a separate per-proposal override, which would weaken the deadline rule and needs a different policy decision.

## Working behavior

- One proposal and one recoverable active draft per vendor company/RFP, accessible only through the company's active invited contacts. Drafts autosave with revision conflict detection and refresh recovery. Procurement Managers see submitted packages, not private drafts or unsubmitted replacements. Finance/Department Head access is not granted merely because those roles appear in stakeholder lists.
- Submission requires an open published RFP invitation, complete onboarding, a validated proposal document, pricing information with explicit currency, an executive summary and uploaded company compliance documents (Backend §6.16 and BRULE-VP-005). Additional certifications/supporting documents remain optional unless actual RFP requirements say otherwise. Completeness is calculated from stored validated artifacts and fields, never self-ticked upload checkboxes.
- Atomically generate the submission confirmation and initial immutable version, record timestamps, notify authorized Procurement Managers and update invitation participation. Duplicate requests cannot create duplicate active proposals or versions. Pre-deadline replacements create a new submitted version only after explicit submission; manager reads stay on the last submitted package while the vendor edits a draft.
- Pin exact document-version and relevant compliance-version IDs into each submitted package. Later uploads cannot change historical packages. Preserve original binaries, author/contact attribution, change notes and every submission version. Archives and withdrawals preserve records; no hard deletion.
- Check the current published deadline in database reservation/publication and submission mutations, including transfers begun before but completed after it. Persist late-attempt audit evidence even when the business operation is rejected: return a typed rejection from the committing RPC and let the API map it to an error, rather than raising an exception that rolls the audit back.
- Withdrawal is allowed before final vendor selection (Backend §6.17), including after the submission deadline. It does not reopen editing. Withdrawal reason and history are retained; later selection/award workflows remain unavailable until their real releases.
- Managers can start review, request clarification with a subject/request, inspect responses and close an exchange. The proposal's vendor contacts can respond. Post-deadline clarification text is stored as its own record and cannot mutate the submitted proposal package. Any supporting clarification artifacts are separately versioned/attributed and do not replace submission files. These are contextual clarification records, not a premature general messaging engine.
- Vendor UI: proposal wizard, own draft/submitted lists, details, completeness, status, safe embedded files, historical packages and clarification responses. Manager UI: real search/filter/sort by vendor/RFP/status/submission date, review details/files, version history, notifications, audit and late attempts. Shortlist/selection statuses are reserved for later workflows; no fake scoring or awards.
- Display honest AI readiness metadata such as pending; do not claim processing/results exist before the extraction module is built.

## Security and verification

Keep route → strict Zod → service → caller-session repository/RPC, existing JSON envelopes and exact dependency pins. Scope every proposal, draft, artifact, clarification and access log by organization and actual parent/vendor membership. Business permission checks apply in UI/API/database. Recheck active membership and the published deadline at finalization, not only when issuing an upload token. Use explicit external-contact attribution rather than fake internal users.

Test vendor-private drafts, full submission, incomplete/invalid/late rejection, persistent late-attempt audit, simultaneous duplicate submission, updates while managers retain the old package, historical file integrity, deadline extension/reopening, withdrawal before selection, manager clarification and vendor response after deadline, forged IDs and cross-vendor/org access, disabled contacts and role revocation. Run unit/service tests, rollback-only live SQL, production build/typecheck/lint and Edge journeys, preserving Release 2–5 regressions and desktop visual checks. No real external email, shared-branch push, deployment or credential commit is part of development verification.

The read-only specification review found only the deadline/unlock issue above requiring a new approval. No additional business data is needed to start once that policy is confirmed; proposal currency is entered explicitly by the vendor.
