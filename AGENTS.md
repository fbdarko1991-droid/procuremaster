# Project Guidance

Procuremaster is a B2B SaaS platform that helps procurement teams manage vendors, track purchase orders, analyse spend, and run RFP workflows. It uses AI to surface insights, flag anomalies, and automate approval routing.

All planning documents are in the `ReferenceDocs` folder. Read the relevant file before starting any work.

- Product requirements are in `ProcureMaster_PRD.docx`
- User flows are in `AppFlow.docx`
- Tech stack is in `TechStackDocument.docx`
- Database and tables are in `BackendSchemaDoc.docx`
- The design system is in `DesignSystem.docx`
- The implementation plan is in `ImplementationPlan.docx`

Do not make architectural or feature decisions without consulting these docs, and do not make decisions that contradict these documents. If a task requires deviating from them, flag it and seek approval before proceeding.

Read `docs/decisions.md` alongside the planning documents for explicitly approved clarifications and exceptions, including private-key validation when a feature needs it. These user-approved decisions take precedence for the specific conflicts they resolve.

The six DOCX files currently reside in the project root; use those files until they are moved into `ReferenceDocs`. `Website Features.docx` and `projectMaster.txt` describe another product and do not define ProcureMaster scope.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
