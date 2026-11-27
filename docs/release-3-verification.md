# Release 3 verification — November 20, 2026

## Implemented behavior

Organization-parented private document library with search and traditional pagination; drag/drop direct uploads with progress; server validation before publication; immutable version history; PDF, DOCX, XLSX, PNG/JPEG viewing; original downloads; per-action permissions and durable upload/version/access audit records. Office previews are on-demand readable text or cached worksheet values, with bounded output and parsing deadlines.

The approved proposal and exceptions are in `release-3-proposal.md` and `decisions.md`. No procurement parent records or workflows were invented. Other business entity types remain unavailable until their actual modules implement parent authorization.

## Executed checks

- Node 24.22.3 optimized Next.js production build: passed, including TypeScript and worker bundling.
- Automated unit/integration suite: 60 tests across nine files passed on Node 24.
- ESLint: passed with zero warnings.
- Supabase migration `202611200001_documents.sql`: dry-run passed, then applied successfully to the configured ProcureMaster project. Existing identity migration was not edited.
- `supabase/tests/document_security.sql`: passed live under database owner and real authenticated-role contexts, inside BEGIN/ROLLBACK. Random fixtures preserve the seeded application data. The first run caught a fixture enum cast error, which was corrected before the passing run.
- Client bundle private-credential check: configured private values absent from all 33 generated static JS/MJS/JSON files; values were never printed.
- Git whitespace and ignored-file checks: passed; `.env.local` and `.env.demo.local` remain ignored.
- Live production browser suite: all 18 tests passed in 1.8 minutes on installed Microsoft Edge against the Node 24 production server. Five document tests, four live identity tests, four foundation tests and five mocked identity interactions passed. An older asset-inspection test was corrected to ignore redirect responses, which have no readable body; the full rerun passed.

Live document checks include real direct signed-upload transfer, authoritative completion, PDF rendering and download, retained historical bytes, completion replay, safe DOCX/XLSX/PNG rendering, department denial, concurrent version allocation, invalid-upload quarantine, forged-Origin denial, and denial of direct Storage download/read-link signing. Generated QA files are retained under `release3-*` names rather than hard-deleted, consistent with version/audit retention.

The cross-organization SQL fixture gives the outsider all four document permissions in its own organization, then verifies it cannot access the first organization's document, reservation, or version-upload target. Its own library remains empty; direct Storage reads are denied. This strengthened fixture also passed live inside rollback.

## Review fixes

Independent security review identified and resolved:

1. Direct Storage SELECT would also permit reusable signed read URLs. All caller attachment SELECT/signing is now denied. The content API first authorizes/logs the exact version using the caller session, then performs the exact-object transfer through a server-only capability.
2. Expired upload lookup prevented cancellation. Owners can inspect expired reservations for cancellation; application and SQL publication still reject expired transfers. Unit regression reproduced the failure before the fix.
3. Lost completion responses could cause duplicate uploads. The modal retains the transferred reservation and retries that same completion ID. A live browser regression first reproduced two reservations, then passed after the fix with one reservation, two completion attempts, and one published document/version.

Desktop library and PDF/history viewer screenshots were inspected at 1280px. The production browser startup checks also cover 1024/1280/1440/1920px viewport overflow. Broader cross-browser, mobile, exact Office layout fidelity, production load and SMTP email delivery are outside these checks. Cleanup of abandoned/expired objects has a documented trusted-job procedure in `release-3-database.md`; no scheduled cloud cleanup job is installed.

No production deployment or Git commit was performed. Existing Release 2 workspace changes are preserved alongside Release 3; their live identity checks are recorded separately in `release-2-verification.md`.
