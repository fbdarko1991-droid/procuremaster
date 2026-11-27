# Confirmed product decisions

The user accepted these clarifications on November 18, 2026. Implementation was authorized on November 19, 2026.

- V1 serves one company per deployment. Business entities include organization IDs for future multi-tenancy.
- AI results and their version history are retained automatically for auditability.
- Invoices are tracking only. No invoice approval engine or payment execution in V1.
- Procurement cycle time runs from request submission to final vendor selection.
- Approval automation means routing and reminders. Approval and final vendor selection remain human decisions.

On November 19, 2026, the user explicitly approved an exception to BackendSchemaDoc §16.38: validate public Supabase configuration at startup, and require Gemini and Supabase private keys only when a feature needs them. Release 1 must run without private credentials. Future integrations must use `requireSecret` at the corresponding capability boundary and must not expose those keys to the browser.

These explicit decisions resolve the corresponding conflicts in the planning documents. Other material conflicts must be flagged before affected implementation.

The user explicitly approved local administrative Auth-key use, provisioning the four demo accounts, and storing the private key only in ignored `.env.local` for server-side user management and auth tests on November 19, 2026. Do not disclose or commit private credentials.

On November 20, 2026, the user approved `docs/release-3-proposal.md`: organization-parented `WORKSPACE` documents before procurement modules exist; explicit document permissions initially granted only to Procurement Managers; PNG/JPEG alongside PDF/DOCX/XLSX; and architectural review/addition of Mammoth and SheetJS for safe readable Office previews, including the stated dependency-star exception for Mammoth. Previews are generated on demand, not stored; Word-identical pagination and spreadsheet recalculation are not promised. Other business document types must still inherit actual parent permissions and remain unavailable until their modules implement them.

The six original DOCX specifications currently reside in the project root. `ReferenceDocs` does not exist. Files have not been moved or edited. `Website Features.docx` and `projectMaster.txt` describe another product and do not define ProcureMaster scope.

The user approved `docs/release-4-proposal.md` on November 20, 2026: separate intake review status from procurement lifecycle status/stage; bring forward the required recipient-scoped in-app notifications; add narrowly scoped `identity.roles.assign_system` for organization-local internal system-role assignment while preserving custom grant-subset/self/last-admin/vendor restrictions; review/add Tiptap, jsPDF and docx for constrained rich text and exports, with an explicit docx dependency-star threshold exception. RFP generation belongs in Release 4 (PRD Module 2), with human review/manual fallback; later analysis/scoring remains Release 8. No email delivery or production deployment is implied.

On November 21, 2026, the user approved `docs/release-5-proposal.md` sequencing: Release 5 delivers vendor activation/login, company profile/compliance, dashboard and RFP invitations; proposal submission remains Release 6 and messaging Release 11. Do not display fake working proposal or messaging features. Both portals remain isolated experiences within the single Next.js deployment prescribed by TechStack. Vendor email delivery is an application feature; development tests must not send email to real external recipients.

On November 22, 2026, the user approved `docs/release-6-proposal.md` deadline policy: proposal editing reopens only through an explicitly published, versioned RFP deadline extension with a reason and durable audit. No silent per-proposal override. Withdrawal before final selection remains separate from content editing; post-deadline clarification records cannot rewrite submitted packages.

On November 22, 2026, the user approved `docs/release-7-proposal.md` sequencing: bring forward a clearly labeled human-authored recommendation package and manual shortlist so Release 7 business/finance approvals can run before Release 8 AI comparison reports. Pin submitted proposal versions and human evidence; do not invent AI evaluation results. Finance approval enables a separate explicit Procurement Manager final selection.

On November 23, 2026, the user approved the PO clarification in `docs/releases-8-9-proposal.md`: issued PO snapshots remain immutable; reasoned amendments create a newly issued version requiring fresh vendor acknowledgment. Closure is an audited closedAt marker on COMPLETED orders, preserving the backend status enum. The user explicitly chose to proceed with Releases8/9 code while live Gemini verification waits for a fresh locally configured key.

On November 24, 2026, the user approved adding `VENDOR` and `APPROVAL` thread parents to BackendSchemaDoc §11.14 for local Release 11, matching the AppFlow record conversations. Vendor-facing threads are limited to authorized Procurement Managers and contacts of the vendor tied to the authorized parent record. Approval threads are internal.

On November 24, 2026, the user approved adding `REPORT_EXECUTION` as a document parent for Release 12. Generated PDF and Excel exports are private, versioned documents. Report execution access governs each download.
