# Release 2 account provisioning

The reviewed script is `scripts/provision-demo.ts`. Running it without `--apply` creates random passwords in ignored `.env.demo.local` and prints only these proposed email addresses:

- admin@procuremaster.test — named Demo Administrator, existing Procurement Manager role.
- procurement@procuremaster.test — Procurement Manager.
- department@procuremaster.test — Department Head.
- finance@procuremaster.test — Finance Approver.

No invitation or password-reset emails are sent by the script. It calls Supabase Auth administrative account creation with email confirmation enabled, performs the one-time empty-install bootstrap, then creates the other profiles through the administrator's ordinary RLS-protected session. Existing accounts are not deleted or assigned new passwords. New Auth identities whose profile creation fails are compensated with provider deletion.

Private Auth access is a separate approval from CLI migration access. `--apply --use-cli-auth-key --store-auth-key` retrieves only this project's administrative Auth key through the authenticated CLI, holds it in process memory, and stores it in ignored `.env.local` for the server's account-provisioning capability. Neither passwords nor key values are printed or committed. The user explicitly approved that mode on November 19, 2026; the four accounts were provisioned successfully. Live login/administration/recovery browser verification passed on November 20; see `release-2-verification.md`. Passwords remain in ignored `.env.demo.local`.

Alternatively, configure `SUPABASE_SERVICE_ROLE_KEY` locally and use `--apply` without CLI key retrieval. The script refuses a target other than the supplied ProcureMaster project.
