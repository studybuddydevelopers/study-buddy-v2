# Maintainer reference

Use the [README](../README.md#start-here) to start a checkout or resume a task.
Use this page to find the command, service, or private record needed for the
next operation. The source and its tests describe what a revision implements.
The private release record gives the deployed revision and approval for each
environment.

## Find the code or configuration

| Area | Starting point |
| --- | --- |
| Page and API behaviour | [`app/`](../app), the [frontend guide](WEBSITE_GUIDE.md), the [API reference](../app/api/v1/README.md) and the [route contract registry](../tests/api-route-contracts.ts). |
| Headers, origin checks and path protection | [`next.config.js`](../next.config.js), [`proxy.ts`](../proxy.ts) and the [edge change process](DEPLOYMENT_SECURITY_CHANGE_PROCESS.md#edge-proxy-csp-headers-captcha-or-rate-limits). |
| Public metadata and indexing | [`app/sitemap.ts`](../app/sitemap.ts), [`app/robots.ts`](../app/robots.ts) and the page metadata. [Metadata checks](WEBSITE_GUIDE.md#metadata-accessibility-and-verification) |
| Shared design and styles | [`app/globals.css`](../app/globals.css), [`tailwind.config.js`](../tailwind.config.js), [`components/`](../components) and the [colour guide](UI_COLOUR_GUIDE.md). |
| Runtime and deployment | [`package.json`](../package.json), [`package-lock.json`](../package-lock.json), [`.nvmrc`](../.nvmrc), [`.npmrc`](../.npmrc), [Railway service recipes](DEPLOYMENT.md#railway-container-builds) and [CI workflows](../.github/workflows). |
| Data schema, migrations and seed | [`prisma/schema.prisma`](../prisma/schema.prisma), [`prisma/migrations/`](../prisma/migrations) and [`prisma/seed/`](../prisma/seed). |

## Development, test, and release commands

Install the pinned runtime and locked dependencies from the
[README](../README.md#install-dependencies). Commands below run from the repo
root. Use the target and credentials described in the linked procedure.

| Command | Purpose and prerequisites |
| --- | --- |
| `npm ci` | Install the lockfile and generate Prisma Client through `postinstall`. |
| `npm run dev` | Start the development app. Inspect its effective `DATABASE_URL` before using a feature or running data commands. [Local database choices](../README.md#connect-a-development-database-and-sign-in-provider) |
| `npm run build`, `npm start` (`npm run start`) | Generate Prisma Client, build Next.js, and start the built app. Deploy pending database migrations separately. [Build and start](DEPLOYMENT.md#build-and-start) |
| `npm run verify:node-runtime`, `npm run lint` | Check the pinned Node version and lint source. Run `npx --no-install next typegen` before `npx --no-install tsc --noEmit --pretty false`. [Verification](../README.md#choose-the-right-verification) |
| `npm test`, `npm run test:watch`, `npm run test:coverage` | Run Vitest once, watch locally, or run with CI coverage thresholds. `npm test -- path/to/test.ts` selects an existing test file. |
| `npm run test:policy`, `npm run test:scripts` | Check the test policy and run operational Node script tests. [CI baseline](testing/CI_BASELINE.md) |
| `npm run test:browser` | Start the isolated fixture browser suite. Install Chromium and WebKit first. [Verification](../README.md#choose-the-right-verification) |
| `npm run test:e2e:prepare`, `npm run test:e2e` | Recreate the approved disposable database, then test a built Next.js app using synthetic data. Run the build between preparation and the test. [Harness](testing/REAL_NEXT_E2E_HARNESS.md#local-execution) |
| `npm run test:database-security` | Check migration history, grants and RLS on disposable PostgreSQL. Requires the `psql` client. The gate drops its target and shadow databases. [Database gate](testing/DATABASE_MIGRATIONS_ROLES_RLS.md#ci-and-local-command) |
| `npm run security:audit-dependencies` | Apply the repository's dependency advisory gate to the locked dependency tree. [Dependency change process](DEPLOYMENT_SECURITY_CHANGE_PROCESS.md#dependency-or-security-advisory) |
| `npm run runtime:prune` | Build-image check only. Removes development dependencies and checks the runtime installation. Use a disposable build directory after compilation, never a shared development checkout. [CI baseline](testing/CI_BASELINE.md#what-the-gate-covers) |

GitHub runs Full CI, Real Next.js E2E, and the database migration and role gate
from the [CI workflow](../.github/workflows/ci.yml). Secret scanning and the
staging baseline scan have separate workflows. Check the exact revision and
run the affected protected-staging journey before promoting. [Testing and release evidence](testing/README.md#evidence-and-completion-rules)

Some maintainer workstations have a personal `git deploy` alias. Where available,
`git deploy --file README.md` scopes a commit and push to one path, and
`git deploy --files README.md AGENTS.md` selects several paths. It sends the
selected diffs to OpenAI for commit messages, makes one commit per changed path,
and pushes the current branch once. The no-flag form works across the working
tree. Review the diff before using the helper and use the normal PR and staging
checks after the push. `git deploy -h` shows the installed syntax, and configured
zsh workstations can press Tab after `git deploy --`. The alias and completion are
local shell configuration. Contributors without the helper can use ordinary Git.

## Database and operational commands

| Command | When to run and what it changes |
| --- | --- |
| `npx --no-install prisma migrate status` | Inspect the reviewed checkout's migration history and pending set in the approved environment. Resolve unexpected history before applying. |
| `npx --no-install prisma migrate deploy` | Apply every pending migration from the approved checkout. Use the migration runner and its `DIRECT_URL`, then check status and runtime access. [Migration runbook](DEPLOYMENT.md#database-changes) |
| `npx --no-install prisma generate` | Regenerate the local client after a schema change. Restart the dev server so its route modules use the new client. |
| `npx --no-install prisma db seed` | Load disposable development content. The existing [seed](../prisma/seed/index.ts) also removes legacy SAT subjects and related data, updates topic order and labels unclassified questions `placeholder`. Have a separate approved plan for a shared content update. [Content rights](compliance/LEARNING_CONTENT_RIGHTS_REGISTER.md) |
| `npm run security:verify-database` | Check schema protection and expected privileges using the approved runtime identity after a migration. Record the result privately. [Railway database authority](RAILWAY_SECURITY_OPERATIONS.md#database-runtime-authority) |
| `npm run security:backfill-auth-email-fingerprints` | Update existing app user fingerprints from the matching Supabase Auth project. This is a separate data operation. Verify the Auth project, DB target and `RATE_LIMIT_HASH_SECRET` together. Review a rerun when rotating that secret. [Backfill source](../scripts/backfill-auth-email-fingerprints.ts) |
| `npm run cron:account-lifecycle` | Start the isolated scheduled runner. It calls the web app's lifecycle handler and can send notices or process eligible account deletions. [Scheduled services](DEPLOYMENT.md#scheduled-services) |
| `npm run cron:security-operations-report` | Collect the monthly aggregates and send the report using the isolated reporting service. It records the run, including failures. [Reporting](RAILWAY_SECURITY_OPERATIONS.md#security-operations-reporting) |
| `npm run security:record-operations-evidence -- KIND VERIFIED_AT` | Record completed backup-restore or provider-access evidence in the target DB. `KIND` is `BACKUP_RESTORE_TEST` or `PROVIDER_ACCESS_REVIEW`. Use the actual ISO-8601 verification time. Optional reviewer and private reference fields follow the date. [Evidence recorder](../scripts/record-security-operations-evidence.mjs) |

Resource and AI commands have their own input and environment checks.

- `npm run resources:migrate-past-questions` prepares the legacy migration
  process and report. Review its mode and rights requirements first.
  [Ingestion and legacy migration](RESOURCE_INGESTION_STAGE_2.md#legacy-past-questions)
- `npm run resources:rebuild-search-text`, `npm run resources:embed-chunks`,
  `npm run resources:search`, and `npm run resources:evaluate-retrieval` are
  internal retrieval utilities. Review the target and provider before rebuild,
  embedding or evaluation. [Retrieval commands](RESOURCE_RETRIEVAL_STAGE_3.md#commands)
- `npm run ai:evaluate-grounding` is the controlled evaluation runner. Use the
  agreed candidate, fixture protocol and provider permissions from the approved
  evaluation record before running it. Consumed holdouts stay archived.
  [AI continuation](AI_CONTINUATION.md#how-to-resume-safely)

## Environment and provider ownership

Use [`.env.example`](../.env.example) for accepted setting names and development
placeholders. For a hosted environment, the private deployment record maps the
Railway project, environment, service and Git branch to its Supabase project,
origin, identity and secret reference. Ask the maintainer for the record and an
approved credential source. Match the actual hosts and project references before
touching a database, Auth users, storage or email configuration.

| Service | What to match and verify |
| --- | --- |
| Railway web | Environment, source branch, source revision, build and start commands, canonical origin, domain, health check, rollback artifact and variable owners. [Deployment guide](DEPLOYMENT.md) |
| Supabase Postgres and Storage | Same intended project for runtime and migration, separate roles, resource bucket and access. `DATABASE_URL` serves Prisma Client and `DIRECT_URL` serves migrations in this Prisma schema. [Database runbook](DEPLOYMENT.md#database-changes) |
| Supabase Auth and CAPTCHA | Browser URL and publishable key, matching server Auth configuration, canonical origin, redirect allowlist, email templates and CAPTCHA provider. A browser build must be redeployed after a public variable changes. [Email and Auth setup](../README.md#email-delivery-notes) |
| Resend | Auth email templates and SMTP are configured through Supabase. App-owned guardian, account and security messages use the application's separate Resend settings. Verify the approved sender and actual delivery for each flow. [Email delivery notes](../README.md#email-delivery-notes) |
| Cloudflare and DNS | Public domain routing, staging tunnel and access policy, approved operators, and expected destination. Verify fresh unauthenticated and approved authenticated access against the intended release. [Railway edge controls](RAILWAY_SECURITY_OPERATIONS.md#railway-edge-controls) |
| OpenAI and speech models | Environment-specific project for inference plus budget and timeouts. The reporting service can use a separate admin key for cost data. Read-aloud uses a local model runtime that needs host provisioning. [AI change process](AI_CHANGE_PROCESS.md) · [Speech setup](../scripts/speech/README.md) |
| Paystack and WhatsApp | Use the approved sandbox or provider configuration for the target. Verify callback scope and delivery only when the feature is approved. [Beta readiness](BETA_READINESS.md) · [Provider contract tests](testing/REAL_NEXT_E2E_HARNESS.md#payments-and-scheduled-jobs) |

Provider identifiers, real URLs, schedules, users, backup locations, defensive
settings, credentials and live evidence go in the restricted operational
record or secret store. Keep them out of Git, logs, public PRs and AI commit
message inputs.

Railway supplies runtime metadata and the listening `PORT` to the service.
Validate those in the live deployment record. Configure the application's
Supabase publishable and secret keys using `.env.example`; the code retains
`SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and
`SUPABASE_SERVICE_ROLE_KEY` as legacy key names for compatibility. Synthetic AI
provider controls and opt-in test log output belong to disposable test setup.
[Supabase configuration](../lib/supabase/config.ts) · [Server admin configuration](../lib/supabase/admin.ts) · [Test isolation](testing/REAL_NEXT_E2E_HARNESS.md#isolation-and-safety-controls)

## Recovery and access reviews

1. **Restore rehearsal.** Select an approved backup in the private record.
   Restore it into the isolated recovery environment. Verify schema history and
   a usable app read, confirm historically deleted data will remain excluded from
   ordinary processing, and record the outcome privately. Keep recovery data
   isolated from routine staging and production. [Restore gate](BETA_READINESS.md#required-before-inviting-beta-users)
2. **Provider access review.** Check the private provider owner and access list
   against actual provider accounts, service identities, roles, recovery access
   and MFA. Record approved changes and follow up on discrepancies. Changes to
   rotation or live access follow the existing approval and rollback process.
   [Deployment and security change process](DEPLOYMENT_SECURITY_CHANGE_PROCESS.md)
3. **Record completed evidence.** Use the actual completion date and the
   restricted record reference for the monthly report. Verify the next report
   reflects the evidence and reaches the approved recipients.
   [Security operations reporting](RAILWAY_SECURITY_OPERATIONS.md#security-operations-reporting)

## Release checkpoints

Repository comparison on 26 December 2026: `origin/main` at `3e74c81` and
`origin/staging` at `499b7c3`. Refresh the references and compare the files
before promotion. A shared environment check needs the deployed revision and
the relevant private evidence.

| Work | Verified source state | Next evidence |
| --- | --- | --- |
| Chat read-aloud | Staging only: private queue, progressive playback and opening preparation for British and American English. | Match the web and worker revisions and verify real playback before production. [Voice handoff](AI_CONTINUATION.md#read-aloud-handoff) |
| Mobile auth | The sign-in and sign-out changes from PR #88 are in both branches. | Verify physical-phone evidence on the candidate. Do not repeat the merge. [Deferred staging checks](../README.md#deferred-staging-checks) |
| Guardian withdrawal | Staging only: PRs #82 and #83 introduced withdrawal and follow-up decisions. | Verified restoration, intended migrations, operator access and protected smoke evidence before production release. [Guardian workflow](compliance/PARENTAL_AUTHORIZATION_RECORD.md#decisions-after-withdrawal) |
| Testing baseline | `docs/testing-baseline-and-roadmap` at `d4528ed` lacked the newer CI jobs, triggers and E2E work on staging at `499b7c3`. | [Check and refresh the baseline](testing/README.md#refresh-a-stale-testing-baseline) with the testing maintainer before starting a dependent test branch. |
| Beta | Readiness gates are tracked in the beta and private launch records. | Live email and alert checks, backup restoration, privacy readiness, accessibility and co-founder approval. [Beta readiness checklist](BETA_READINESS.md#required-before-inviting-beta-users) |

## Keep the docs in sync

When changing code, check the nearest feature guide and the
[README handoff](../README.md#leave-a-handoff). For a new route, update the
[API reference](../app/api/v1/README.md) and
[route contract registry](../tests/api-route-contracts.ts). For new settings,
update `.env.example` or the isolated test setup and state which service needs
them. For changes to commands, migrations or deployed service behavior, update
this reference or the linked procedure. Record the tested revision, exact
commands, environment and the next unfinished action in the handoff.
