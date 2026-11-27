# Release 4 database review and verification

Reviewed November 21, 2026 against the approved Release 4 proposal/implementation plan, decisions.md, and BackendSchemaDoc Part 5. The unapplied migration is `202611200002_procurement_core.sql`. No cloud application was performed during this review.

The only public procurement entry point is `procurement_dispatch(text,jsonb)`. Its camelCase payload/result contract remains the implementation plan contract. No changes to application DTOs or repository calls are required by this review.

## Corrections from independent review

- Replaced global flat criteria defaults with organization-scoped `evaluation_criteria_templates` headers and `evaluation_criteria_template_items`, matching Backend §§5.10–11. Existing and subsequently created organizations receive the four database-owned criteria. Request creation copies only the active default template belonging to the actor organization. Tables have RLS and no authenticated/anonymous table access.
- Added request parent/lifecycle/soft-delete columns and persistent created/updated actor fields required by §5.4. Added RFP published timestamp and persistent actor fields from §5.13. Trigger-based actor capture covers all existing mutation paths and rejects missing/cross-organization business actors. These internal additions preserve the approved DTO contract.
- Added rollback assertions for template isolation/weights, direct-table denial, request/RFP audit actors, publication timestamp, and published-RFP attachment mutation denial.

## Security findings

The reviewed assignment exception applies only to existing own-organization internal system roles (Procurement Manager, Department Head, Finance Approver). Vendor and cross-organization role assignment remain invalid; custom roles retain the existing grant-subset check. The unchanged identity entry points still enforce self-change and last-administrator restrictions.

Dispatcher mutations lock the organization and re-read the actor before authorization, serializing with identity revocation. Payload allowlists reject forged owner/organization keys. Department Head reads are owner scoped; Procurement Manager reads exclude drafts. Request and RFP mutations check expected revisions, amendment approval checks the recorded base revision, and version/event rows reject updates/deletes/truncation. RFP history snapshots sections, criteria and deadline; restore appends a version. Parent document checks run at reservation, completion, history and content access; published RFPs deny attachment uploads/versions. Amendments do not modify saved RFP content.

## Verification evidence

The existing temporary PGlite harness completed successfully after all review changes: all three migrations applied to an isolated in-memory database, then `identity_security.sql`, `document_security.sql`, and `procurement_security.sql` passed. No dependencies were installed. This verifies SQL syntax and rollback assertions with harness Auth/Storage stubs; it does not establish hosted Supabase behavior, actual Storage byte validation, or concurrent-client behavior. Root integration owns hosted application and live rollback execution.

Publication timestamps record the most recent publication after an explicit revision; immutable version and audit records retain prior content/history. Request lifecycle completion fields are present for later workflow releases and are not exposed as new Release 4 transitions.
