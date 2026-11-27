# Release 9 database

The reviewed deployment candidate is held at `docs/202611240002_operations.sql`. It must remain outside `supabase/migrations` until Release 8 has been applied: Supabase CLI pushes every pending migration. This work has made no hosted change, deployment, email, payment, or signature execution.

## Source and contract

Implements the approved Release 9 plan, `docs/decisions.md`, BackendSchemaDoc Part 9, PRD Modules 9–11 and AppFlow contract/PO/invoice journeys. The public entry points are `operations_dispatch(text,jsonb)`, `vendor_operations_dispatch(text,jsonb)`, the seven `operations_document_*` RPCs, and the service-only `operations_reminder_sweep()`.

The dispatcher rejects unknown fields and derives organization, actor and financial parents from the caller and durable records. All API money is a decimal string; storage is `numeric(18,2)`. Mutation calls serialize with identity revocation through the organization transaction lock and check revisions. Actor-scoped idempotency includes the complete original request: a different payload with the same key conflicts; an exact replay returns the same entity after current authorization is checked.

Permissions: `operations.read`, `contracts.read/manage`, `purchase_orders.read/manage`, `invoices.read/manage`; vendor capabilities are `vendor.purchase_orders.read/acknowledge`, `vendor.invoices.read/create`. Actual database roles and current grants are checked, including custom role/revocation state. Procurement Managers manage operations. Finance has financial reads; Department Heads see requests they own or whose actual active department they lead. Vendors see only their own issued PO snapshots and invoices. Existing and future system roles receive the scoped defaults. There are no client or service direct table grants.

## Records and lifecycle

All Backend 9 tables are present, together with contract versions/document pins, PO versions/amendments/document pins, an append-only operational event ledger, idempotency, reminders and upload contexts. Composite organization foreign keys retain parent isolation. Histories/snapshots are immutable, and contracts, POs and invoices cannot be deleted or truncated.

A contract requires a durable `approval_selections` record, approved workflow and selected proposal, and is unique per procurement. Activation records an external signature timestamp, requires a real published signed contract document and current valid dates. Draft metadata changes, activation, amendments and renewals produce preserved snapshots. Amendments require a reason, summary and effective date; revised dates preserve current validity. Renewal records a later end date on the same contract. Contract signature execution and performance-driven renewal decisions are excluded.

Only currently valid active contracts can create or issue POs. Published PO content is insert-only. A reasoned amendment opens a separate draft; vendors continue seeing the previous issued title/value/delivery date/files. Explicit issuance publishes the new snapshot and resets acknowledgment. Acknowledgments bind to the exact published version and actual active vendor contact. Completing an order requires an acknowledged current version; closure adds `closedAt` while status remains `COMPLETED`.

Invoices derive PO, contract, vendor and currency from a real issued PO. Duplicate invoice numbers per vendor conflict. Vendor creation records the contact; PM creation records the internal user. Status changes preserve the original invoice and append history. `APPROVED`, `REJECTED` and `PAID` are tracking labels only; there is no approval routing, payment instruction or AP integration. Rejection requires a reason. Notifications retain links to invoice records.

Financial summaries keep contract commitments, current published noncancelled PO commitments, and all recorded invoice values as separate columns. Unpublished amendments do not change published PO totals. Dashboard totals group by currency and never convert or combine currencies.

## Documents and AI

Operations documents reuse the existing private reservation → trusted byte validation → caller completion → authorized content-transfer pipeline. Contract formats are PDF/DOCX; PO and invoice formats additionally allow XLSX. Document types follow the plan. Role, parent and actor checks run again on validation/completion. Vendors may upload documents only on their actual invoice record. Issued PO document versions are pinned and vendors cannot access newer unpublished binaries or version metadata.

All earlier generic document reserve/reservation/complete/cancel/version/access RPCs explicitly reject operations records. The generic parent authorizer also returns false for operations parents; its broad document list therefore cannot expose operations files. Trusted storage validation remains service-only and rechecks the original uploader's current authorization.

After verified contract publication, an optional R8 `ai_private.queue_contract(uuid,uuid,text,jsonb,jsonb,text,uuid)` receives the actual file version and contract revision metadata. Missing or unavailable AI infrastructure does not roll back publication; an immutable `AI_QUEUE_UNAVAILABLE` event records failure without inventing an AI output. Queue absence returns no fake jobs. Contract metadata/lifecycle changes requeue the currently published document set with the new contract revision, so activation does not leave only stale preactivation evidence. Contract detail includes real R8 jobs only for an authorized AI reader; financial/department readers receive an empty AI job list.

## Reminders

The service sweep traverses active organizations under the same transaction locks. PM manual sweep is restricted to their current organization. Contract status derives from dates, with expiry after the end date, and 90/60/30-day reminders recorded once per contract/end-date/threshold. If a first sweep occurs inside multiple thresholds, it records each reached threshold once. Renewed dates have independent reminder keys. PMs and the relevant Department Head receive in-app reminders. Overdue active PO deliveries use the currently published version and produce one alert per issued delivery date. Unpublished amendment dates cannot hide overdue orders or create delivery alerts. No cron deployment is claimed.

## Verification

`supabase/tests/operations_security.sql` is rollback-only and exercises actual authenticated/service roles: real submitted document evidence → DH and Finance decisions → explicit PM selection → signed-file activation → issued PO → vendor acknowledgment → private amendment and binary pins → reissue/reacknowledge → vendor and PM invoices → tracking history/financial totals/closure. It checks anonymous and cross-company denial, unassigned DH denial, scoped Finance, revisions/idempotency, exact decimal sums, separate currencies, all reminder thresholds/expiry, revoked actors, immutable snapshots and no deletion. Reporting-only EUR and date-clock adjustments are explicitly owner fixtures inside the rollback transaction.

Fresh PGlite verification uses the cached Node 24 runtime and existing isolated PGlite harness; no dependencies were added. The operations suite plus all prior approval, proposal, vendor, identity, document and procurement suites pass against the held migration. Hosted rollback verification and independent review remain root-owned deployment gates.
