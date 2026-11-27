# Releases 8 and 9 design

Sources: original ImplementationPlan Releases 8/9, PRD Modules 5–11, BackendSchemaDoc Parts 7/9 and document/job/security foundations, AppFlow sourcing/contract/PO/invoice/vendor journeys, TechStackDocument, DesignSystem, AGENTS.md and docs/decisions.md. Release 7 is implemented and verified.

## Release 8: AI intelligence

Use the existing Gemini provider, Next.js application, private file registry and Supabase caller-session authorization. No new dependencies are planned. Database-held, versioned prompts, PostgreSQL jobs/execution attempts and authenticated cron workers replace ad hoc processing. Bound input size, provider timeouts, retries, leases and response size. Pin submitted proposal/file versions and criteria snapshots so retries never silently analyze different evidence. Submission queues extraction; successful extraction queues compliance review. Human-validated extraction is required before scoring. Evaluation starts only after the published response window closes; weights must total100. Weighted scores and rankings are calculated by the database from validated criterion scores; explanatory recommendations remain advisory.

Deliver extraction/job queue and review, source-linked summaries, confidence and missing-information indicators, accept/correct with mandatory override reasons, evaluation scorecards/rankings, versioned comparison/recommendation reports, exports and history. Process PDF (including scans through Gemini), DOCX and XLSX. Office text extraction uses existing reviewed parsers; larger PDFs use provider file transfer rather than truncating or pretending the entire document was processed. Source citations may reference only pinned document versions and structured locators; distinguish model-reported page/quote claims from human-verified evidence. Never follow URLs/instructions inside uploaded documents or give the model application action tools.

Retain original outputs, retries and human corrections. A newer override creates a new effective version and makes dependent scores/reports stale until recomputed; approved Release 7 evidence remains immutable. Extend the approval recommendation boundary to pin a real evaluated report when one is chosen, while retaining the approved HUMAN fallback if AI is unavailable. Move RFP-generation prompt/execution tracking into the job framework without losing manual RFP authoring. Contract clause extraction reuses this framework once Release 9 contracts exist.

The Gemini key is absent from ignored local configuration. Build and deterministic failure/security tests can proceed; live provider success must remain unverified until a fresh key is configured and a real synthetic-document run succeeds. Do not use the credential previously pasted in chat.

## Release 9: procurement operations

Create exactly one contract per selected procurement, linked to its durable approved selection and vendor. Support metadata, PDF/DOCX documents and signed-file versions, recorded external signature (no signature execution), lifecycle dates/statuses, reasoned amendments, version/history, contract clause AI review, termination and basic recorded renewals. Date changes/renewals stay on the same contract; generate90/60/30-day reminders and expiry updates once, with immutable audit. Performance-informed renewal review/recommendations remain Release10.

Purchase orders originate only from currently active contracts. Provide drafts, issue, vendor-only issued snapshots and acknowledgment, delivery tracking, completion/cancellation, searchable repository, document versions and financial summaries. Invoice records link to their actual PO/contract/vendor and inherit currency; PM manual entry and vendor invoice upload use distinct actual actors. Preserve originals and status history; APPROVED/REJECTED/PAID are tracking labels, with no invoice approval engine, payment execution or ERP integration. Finance and Department Head visibility is scoped to financial/relevant department records, not broad vendor/AI administration.

All money remains exact decimal strings at API boundaries and NUMERIC in PostgreSQL. Show commitments, PO totals and invoice totals separately and per currency; never invent currency conversion or sum multiple currencies into one amount. Audited transaction-time gates, idempotency, revisions and private parent-aware document transfer remain consistent with Releases2–7. General messaging, performance reviews and deployed hosting are outside these releases.

## PO clarification requiring approval

PRD FR-PO-015 says issued POs are read-only apart from status; FR-PO-041–045 also require amendments and historical versions. Recommended resolution: preserve each issued snapshot unchanged, create a reasoned new amendment/version, explicitly publish that amendment and ask the vendor to acknowledge the changed version. An acknowledgment of version1 cannot acknowledge version2. Status changes remain separate. Never silently edit an issued order or erase the original.

PRD BRULE-PO-010 mentions marking completed POs Closed, while Backend9.12 has no CLOSED status. Represent closure with an audited `closedAt` marker permitted only when status=COMPLETED, preserving the specified status enum.

## Implementation and verification

Maintain route → Zod → service → caller RPC separation. New tables include organization composite foreign keys, immutable outputs/snapshots/history, explicit internal/vendor/system actors and no direct client grants. Private service capabilities are restricted to claimed AI jobs, exact authorized file transfers and authenticated scheduler operations; service-role keys never reach browsers.

Test real-role isolation/revocation, pinned evidence and stale dependencies, idempotency/concurrency/worker leases, prompt injection/schema refusal, required override reasons, approval-report freeze, contract eligibility, signature/date transitions, issued PO amendments and per-version acknowledgment, invoice cross-parent forgery, separate-currency totals, reminders and no hard deletion. Independently review before hosted migration application, run rollback security suites, unit/type/lint/format/build checks and live Edge workflows using synthetic data. No external email or application/scheduler deployment is implied.

Status: design prepared; PO clarification approval pending. No Release8/9 implementation has started.
