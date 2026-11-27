# Release 4 dependency and integration review

Reviewed November 20, 2026 against the approved Release 4 proposal and dependency policy.

| Group                 | Exact direct package                                          | Purpose and boundary                                                                                                                                                                                                                             |
| --------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| UI                    | `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/pm` `3.34.0` | Established MIT editor, JSON document model; official latest GitHub release reviewed. React 19-compatible peers; editor loaded only for editing screens, with immediate SSR rendering disabled. Links/images and caller HTML rendering excluded. |
| Utilities / documents | `jspdf` `4.2.1`                                               | Established MIT PDF writer. Server-only import on export, plaintext drawing only; no HTML conversion, remote assets, JavaScript actions or document imports.                                                                                     |
| Utilities / documents | `docx` `9.16.0`                                               | Established MIT TypeScript DOCX writer. Server-only, escaped text runs, no templates, imported documents or external relationships. User explicitly approved its repository-star threshold exception.                                            |

Exact direct versions and transitive integrity hashes are retained in `pnpm-lock.yaml`. Existing dependency versions were preserved. `pnpm-workspace.yaml` explicitly denies the transitive `core-js` postinstall; it is unnecessary for these runtimes. Installation used the bundled Node 24 runtime with system certificate authorities and verified TLS. `pnpm install --frozen-lockfile` passed; Husky reported that sandbox permissions prevent editing `.git/config`, which does not affect compilation or package installation. Production `pnpm audit --prod --json` returned zero known vulnerabilities in all severities on the review date; this is not a guarantee against undisclosed issues.

The embedded PDF font is unmodified Noto Sans Regular from the official `notofonts/noto-fonts` repository, licensed under SIL OFL 1.1. The accompanying license is retained at `src/lib/rfps/assets/OFL.txt`. PDF exports embed this font for Latin, Greek and Cyrillic content. Other scripts need a matching font before claiming full language coverage. DOCX preserves Unicode text and lets the document reader select fonts. The Next export route explicitly traces the font assets.

Sources reviewed:

- [Tiptap 3.34.0 release](https://github.com/ueberdosis/tiptap/releases/tag/v3.34.0), [Tiptap security advisories](https://github.com/ueberdosis/tiptap/security/advisories).
- [jsPDF 4.2.1 release](https://github.com/parallax/jsPDF/releases/tag/v4.2.1), [jsPDF security advisories](https://github.com/parallax/jsPDF/security/advisories).
- [docx 9.16.0 release](https://github.com/dolanmiu/docx/releases/tag/9.16.0), [docx security advisories](https://github.com/dolanmiu/docx/security/advisories).
- [Official Noto fonts and license](https://github.com/notofonts/noto-fonts).

## Gemini boundary

`generateRfpProposal` in `src/lib/rfps/generate-rfp.ts` uses official `generateContent` REST with `gemini-3.6-flash`, documented as available for production use. The official model documentation marks Gemini 2.5 Flash deprecated and restricts new-account access, so it was excluded. No additional AI SDK dependency was installed. The API key is required through `requireSecret` only when generation is requested, sent through the provider's API-key header, and never included in provider URLs, prompts, logs or client responses.

Generation has a 30-second abort, bounded input, 2 MB streamed response limit, 12,000 output-token cap, strict local Zod validation, exactly the requested unique section keys, and nonempty bounded plain text. Provider failures, filtering, truncation, malformed content and absent credentials produce the same safe manual-fallback error. No database mutation or publication occurs in the helper. The calling API must first authorize and load the RFP and its approved parent; proposed sections must be explicitly accepted in the builder and saved through revision-checked APIs. Confidence is not fabricated: the drafting model does not supply a calibrated confidence value.

- [Production Gemini 3.6 Flash](https://aistudio.google.com/docs/models/gemini-3.6-flash).
- [Official models and deprecation notices](https://aistudio.google.com/docs/models).
- [Official generateContent REST fields and limits](https://aistudio.google.com/api-reference/generate-content).

Live generation has not been tested with fresh credentials. Unit tests mock provider transport and exercise validation/failure boundaries; they do not establish live model availability for this deployment.
