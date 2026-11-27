# ProcureMaster Vercel deployment plan

**Goal** Deploy Release 13 as one Next.js application on Vercel with hosted Supabase PostgreSQL, Auth, and private Storage.

**References** TechStackDocument §24, BackendSchemaDoc §1.5, ImplementationPlan Release 13, `docs/decisions.md`, and the Release 10–13 verification notes. The original specifications are in the project root.

## Prepare a release candidate

- [ ] Review the working tree, which contains modified and untracked release files on `feat/release-1-foundation`. Verify that the application, lockfile, `vercel.json`, and intended SQL are included and that credential files and demo passwords are excluded. Create a reproducible release commit and connect the approved private Git repository to Vercel. The current checkout has no Git remote configured.
- [ ] Run `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` with the repository's supported Node and pnpm versions. Confirm the release uses the same reviewed source as the passing checks.
- [ ] Fix the Gemini scoring request schema while retaining full server-side validation. Verify live RFP drafting, PDF extraction, scoring, and comparison with synthetic data before release signoff.

## Stand up hosted staging

- [ ] Use separate hosted Supabase targets and Vercel environment variables for staging and production. Confirm the target project and inspect its migration history. Rehearse the ordinary migrations through Release 9 followed by the eight held Release 10–12 SQL files in numeric order. Reconcile previously applied versions and review the fresh-install role permissions before granting real access.
- [ ] Install the schema and verify RLS, private buckets, and Auth on staging. Bootstrap the designated organization and admin. Use synthetic users, documents, and procurement records for staging. If production data must move, inventory database rows, Auth users, and Storage objects and agree on the import scope before copying anything.
- [ ] Configure `APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY` for the correct target. Configure `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_GEMINI_API_KEY`, and `CRON_SECRET` as server-only values. Set the Supabase Auth Site URL, callback and recovery allowlists, and custom SMTP. Redeploy after environment changes.
- [ ] Deploy a protected Vercel preview. Use controlled inboxes to verify invitations, activation and recovery. Exercise the signed-in lifecycle from intake to invoice tracking, reporting and audit history. Verify private downloads, revoked access and vendor isolation. Invoke the cron endpoints with authorization against staging and verify completed jobs and rejection of unauthorized requests.
- [ ] Verify automatic cron dispatch on a staging project with a production deployment or at controlled production cutover. Vercel Preview does not dispatch cron. Keep the schedules in `vercel.json`, which require Vercel Pro or Enterprise because AI and reporting run every minute and two other jobs run hourly. Confirm successful invocations and completed jobs for all five routes.

## Release and monitor

- [ ] Confirm the release commit, Vercel team, production Supabase project and launch window. Take a database backup, confirm restore access, and review how to recover Auth and Storage if an import is involved. Apply the approved migration batch to the confirmed production target after checking its history.
- [ ] Build the verified commit using Production variables. Configure the production domain and Auth callback URLs. Before opening access, verify staff and vendor login, invitation and recovery delivery, private files, a report download, AI generation, and scheduled job execution.
- [ ] Monitor Vercel errors and cron logs, Supabase Auth and database health, and job failures or backlog. If the release regresses, return traffic to the last compatible deployment or suspend access on a first launch. Treat schema recovery separately from application rollback and account for writes made after the backup before restoring data.

## Decisions before execution

- Which Vercel team and private Git repository should own the deployment, and is Vercel Pro approved if needed?
- Should the existing hosted Supabase project become staging or production, or should we create fresh hosted projects? Should production start clean or import specific records from local Supabase?

Production migration and cutover require approval of the confirmed target. The default `vercel.app` hostname can be used for staging while the production domain is decided.

[Vercel environments](https://vercel.com/docs/deployments/environments) · [Vercel cron limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) · [Managing Vercel cron jobs](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs) · [Supabase production checklist](https://supabase.com/docs/guides/deployment/going-into-prod) · [Supabase Auth redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
