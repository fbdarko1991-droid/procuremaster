# Release 5: vendor portal foundation

Status: sequencing approved by the user November 21, 2026. Release 4 integration verification must finish before dependent RFP invitation tests.

## Scope and sources

ImplementationPlan Release 5, PRD Module 3, AppFlow Part 4 and BackendSchema vendor/contact/invitation/security sections define the vendor experience. TechStack explicitly keeps both portals in one Next.js application/deployment with shared Supabase infrastructure. A separate `/vendor/*` layout, sessions and authorization boundary satisfies the separate vendor experience; no second application or deployment is introduced. Follow the existing DesignSystem and approved decisions.

## One sequencing decision requiring approval

Release 5 lists a Proposal List, Proposal Wizard and Messages, but actual proposal persistence/submission/clarifications are scheduled for Release 6 and messaging for Release 11. The implementation plan also prohibits placeholders.

**Recommendation:** complete the working vendor foundation, profile/compliance, activation/login/reset, dashboard and RFP invitation workflows in Release 5. Build proposal submission/clarification in Release 6 and conversations in Release 11 as scheduled. Do not display fake proposal/message data, active controls that cannot work, or count those later workflows as completed Release 5 features. The alternative is to bring those later modules forward, expanding this release substantially. Approval is requested only for this sequencing clarification, not for routine architecture already defined in the documents.

## Working behavior

- Procurement Managers manage supplier companies and contacts, invite contacts and invite vendors to published RFPs. Vendor company/contact details follow the prescribed schema, organization scope and statuses. Existing identity permission rules govern manager capabilities; no public sign-up.
- Keep account activation invitations (`vendor_contact_invitations`) separate from participation invitations (`vendor_invitations`). Create the provider account on invitation. Bind a single-use, expiring activation secret to the contact; retain only a digest in the database. Accepting the invitation sets a strong password through Supabase Auth. Invalid, expired, revoked or used invitations cannot activate another account or expose provider credentials.
- Implement an actual activation-email delivery path using the existing Supabase Auth capability, with controlled retry/failure status. Never claim email delivery succeeded if the provider rejects it. Development tests use generated test contacts and administrative test-link generation without sending mail to real people. Production email delivery is reported separately if SMTP is not configured.
- Vendor-only email/password login, logout, generic recovery and single-use reset. Use a distinct session cookie namespace and vendor session client; do not let internal logout clear vendor cookies or the vendor portal resolve internal identity. Every protected entry verifies the Auth user and active contact/company membership. Suspended, blacklisted or archived suppliers and disabled contacts are denied.
- Vendor profile/contact editing, explicit required-field validation, completion percentage, onboarding gate and immutable profile history. Never fabricate real company details or infer currency from sample documents.
- Compliance files use the universal registry, private Storage, authoritative file validation and retained originals/versions. Vendors access only their own company files; managers can review within their organization. Extend actor attribution explicitly for external contacts rather than creating fake internal users or attributing vendor actions to an administrator.
- Vendor dashboard and invitation list show actual authorized records, deadlines and supported states. A vendor sees only RFPs invited to its company, can acknowledge receipt, and can view/download the published RFP package. No competing vendor identities/proposals, internal request budget/notes, rankings, scores or approval history are returned.
- Vendor RFP reads use the latest published snapshot, never an in-progress revision. Published attachment access is similarly pinned to validated published document versions; new draft attachments/history stay internal until publication. Closed invitations remain historical according to policy and cannot imply a proposal submission capability exists yet.

## Architecture/security and verification

Use the existing route → Zod → service → repository → caller-session RPC pattern, private Supabase Storage, typed error envelopes, exact dependency pins and safe logging. Provider administration is server-only and limited to invitation/activation account capabilities. Ordinary business mutations never use an administrative client. Vendor entry points derive vendor/contact/organization IDs from verified membership, never submitted JSON; enforce all scope again in SQL/RLS. Invitation replay/concurrent acceptance, stale profile edits and duplicate RFP invitations need explicit database safeguards and durable audit events.

Tests must cover manager invitation → activation → vendor login/onboarding → invitation acknowledgment → published RFP/attachment viewing; cross-vendor/cross-organization attempts; internal/vendor session isolation; disabled membership; expired/replayed activation and reset; publication/revision snapshot isolation; compliance versions; profile history; email-provider failures; and preserved Release 2–4 workflows. Run unit, production build/typecheck/lint, live rollback SQL, browser journeys and desktop visual inspection. Report SMTP/live delivery and live AI limitations independently rather than presenting mocked checks as provider verification.

No deployment, shared-branch push, credential commit or email to real external recipients is part of development verification. The six original specifications remain unchanged.
