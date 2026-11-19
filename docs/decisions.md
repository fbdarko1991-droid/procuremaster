# Confirmed product decisions

The user accepted these clarifications on November 18, 2026. Implementation was authorized on November 19, 2026.

- V1 serves one company per deployment. Business entities include organization IDs for future multi-tenancy.
- AI results and their version history are retained automatically for auditability.
- Invoices are tracking only. No invoice approval engine or payment execution in V1.
- Procurement cycle time runs from request submission to final vendor selection.
- Approval automation means routing and reminders. Approval and final vendor selection remain human decisions.

On November 19, 2026, the user explicitly approved an exception to BackendSchemaDoc §16.38: validate public Supabase configuration at startup, and require Gemini and Supabase private keys only when a feature needs them. Release 1 must run without private credentials. Future integrations must use `requireSecret` at the corresponding capability boundary and must not expose those keys to the browser.

These explicit decisions resolve the corresponding conflicts in the planning documents. Other material conflicts must be flagged before affected implementation.

The six original DOCX specifications currently reside in the project root. `ReferenceDocs` does not exist. Files have not been moved or edited. `Website Features.docx` and `projectMaster.txt` describe another product and do not define ProcureMaster scope.
