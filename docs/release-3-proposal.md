# Release 3: document infrastructure proposal

Status: approved by the user on November 20, 2026. Implementation is authorized.

## Intent and source requirements

Build the reusable document platform before Release 4 procurement workflows. ImplementationPlan Release 3 requires documents, document_versions, document_access_logs, upload, download, retained versions, permissions, preview generation, and a Document Library, Upload Modal, Document Viewer, and Version History. Supported viewing formats are PDF, DOCX, XLSX, and images.

Consulted sources: the six root DOCX specifications, their extracted relevant sections, AGENTS.md, and docs/decisions.md. BackendSchemaDoc §§4.15–4.18 defines the universal registry and entity/document types; §13.27 requires parent-entity permissions. TechStackDocument §11 specifies private Supabase storage, six buckets, PDF/DOCX/XLSX, and a 50 MB upload limit. Its dependency policy requires architectural review for additions. The implementation plan additionally requires images, so explicit clarification is needed rather than silently widening the upload policy.

## Decisions requested

1. **Workspace documents before procurement entities exist.** Add `WORKSPACE` to document entity types, with the organization as its parent. Default access is limited to Procurement Managers through explicit database permissions (`documents.read`, `documents.upload`, `documents.download`, `documents.version`). Administrators can delegate these through the existing role editor. Other internal roles receive no document access by default; vendors cannot access workspace documents. Business-entity documents will inherit their actual parent's permissions as those modules arrive. No arbitrary entity UUID or absent parent grants access.
2. **Complete preview support.** Allow PNG/JPEG uploads alongside PDF/DOCX/XLSX, and approve architectural review and addition of established DOCX and XLSX parsing libraries. Proposed candidates are Mammoth for readable DOCX content and SheetJS for worksheet previews. Mammoth needs an explicit exception to the 10,000-star dependency threshold if it remains below that threshold at review. Exact versions and current security/maintenance status must be checked before installation. Browser-isolated workers with resource limits parse Office files; no document HTML, macros, formulas, external references, or scripts execute. DOCX content is a readable preview rather than a promise of Word-identical pagination; XLSX shows worksheet values rather than recalculating formulas. Original files remain available for download. PDF uses the already approved PDF.js; PNG/JPEG use native image viewing. No external document conversion service or AI processing is introduced.

Mammoth's official documentation warns that HTML conversion is not sanitized and that untrusted parsing should be isolated. Implementation must use safe structured/text output rendered through React, keep external access disabled, and terminate parsing on timeout. References: https://github.com/mwilliamson/mammoth.js and https://github.com/mwilliamson/mammoth.js/blob/master/NEWS. SheetJS formula documentation: https://docs.sheetjs.com/docs/csf/features/formulae/.

## Alternatives considered

- **Recommended: workspace parent plus local previews.** Meets the Release 3 upload/view/download/version acceptance criteria before procurement records exist; requires the two explicit clarifications above.
- **Strict current entity list.** Build the infrastructure but deny uploads until actual parent records and their authorization arrive in later releases. Preserves the existing list but cannot deliver the interactive Release 3 acceptance criteria now.
- **External Office conversion service.** Could offer higher layout fidelity, but introduces another processor, credentials, cost, and a deployment dependency not in the approved architecture. Not recommended for this release.

## Implementation boundaries

- First finish verification of the existing Release 2 identity foundation; do not assume its uncompleted browser checks passed.
- Preserve Next.js App Router, route → Zod → service → repository architecture, Supabase Auth/Storage/Postgres, and existing response/error contracts.
- Add a new migration after the already applied identity migration. Never edit applied migration history.
- Relational document registry, immutable versions and access logs, organization-qualified foreign keys, UTC timestamps, human document codes, and soft deletion. Version numbering is serialized per document; historical objects cannot be overwritten.
- Private storage only. User-session authorization and RLS govern access; no client service-role key, public object URLs, or trust in caller-supplied organization/actor identities.
- Separate authorization/reservation, direct authorized storage transfer, and completion steps avoid routing 50 MB uploads through Vercel request bodies. Failed or abandoned transfers never become visible document versions. Completion checks the stored object and validated metadata; retries cannot duplicate versions. Expired reservations and orphan objects have a documented cleanup path.
- Enforce 50 MB, allowed extension/MIME/signature agreement, safe generated object paths, and bounded Office parsing. Server-side validation is authoritative: uploaded objects remain quarantined until signature and package checks succeed. Office ZIP packages must reject traversal paths and enforce limits on entry count, expanded bytes, and compression ratio before publication; document exact limits in the implementation plan and test boundary cases. Reject unsupported, encrypted, corrupt, or unsafe files with a clear error; preserve the original when preview generation alone fails.
- Generate previews on demand from authorized immutable versions. Preview output is transient in this proposal; original versions are the persisted source of truth. Do not imply a background conversion job or persisted preview artifact exists. Browser workers permit cancellation and timeouts but are not a memory or security sandbox: package expansion limits, bounded rendering, safe text output, disabled external access, and current patched parsers remain required.
- Record metadata changes and upload/version actions atomically with audit events; record authorized view/download access without logging contents, signed URLs, or secrets. Recheck authorization for every version and preview request.
- Follow the existing design system and workspace shell: paginated/searchable library, upload progress and retry, embedded viewer with loading/error states, version history, keyboard-accessible modal, and permission-controlled actions. No invented procurement records or sample documents in production.

## Verification and completion criteria

Run identity regression checks before document work. Then test valid uploads and each supported preview; invalid types/signatures/oversize files; interrupted transfers and retries; immutable previous versions and concurrent numbering; unauthorized/cross-organization/disabled-user access; direct storage denial; malicious Office content and parsing timeouts; preview failure with original download recovery; and safe filenames. Exercise the complete browser upload → view → download → upload version → view historical version journey. Run typecheck, lint, unit/integration tests, production build, applicable live RLS/storage tests, and desktop browser checks. Report which checks were actually executed.

After approval, record these decisions in docs/decisions.md and create a task-level implementation plan before product changes. Keep Release 2 and Release 3 changes reviewable as separate changesets. No additional user data is required to start; ordinary sample files can be generated for testing. A real non-sensitive DOCX/XLSX example is optional for later preview fidelity checks.
