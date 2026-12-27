# Deployment Guide

Runtime instructions reviewed 26 December 2026

This is the public-safe deployment guide for Study Buddy. It deliberately omits
real environment values, internal network names, service identifiers, account
lists, defensive thresholds, and provider-console evidence. Store those details
in the company's restricted operations system, not this repository.

## Deployment model

Study Buddy is a Next.js service backed by PostgreSQL/Supabase and external
providers. A deployment should use separate, isolated environments for local
development, staging, and production.

- Production exposes only the browser-facing web service.
- Databases, scanners, scheduled jobs, and operational services stay private.
- Staging uses synthetic data, separate provider projects/keys, and an access
  control in front of the site.
- Preview or test deployments must not inherit production credentials.
- The canonical public origin uses HTTPS. Redirect and CSRF allowlists contain
  only intentional exact origins.

The current hosting provider is Railway, but these boundaries apply on any
platform.

### Railway container builds

Select the Dockerfile builder per service. Use the repository root as the
build context for web, scheduled jobs and speech. Keep the scanner on its
own source directory. Avoid a root Dockerfile that changes every service.

| Service | Build recipe | Startup |
| --- | --- | --- |
| Web | [ops/web/Dockerfile](../ops/web/Dockerfile) | Use the image command and the platform port. Check `/api/health` before switching traffic. |
| Scheduled jobs | [ops/jobs/Dockerfile](../ops/jobs/Dockerfile) | Set one [job command](#scheduled-services) per service. Preserve its schedule. |
| Speech | [scripts/speech/Dockerfile.railway](../scripts/speech/Dockerfile.railway) | Use the image command. Follow the [voice checks](../scripts/speech/README.md#worker-base-images). |
| Malware scanner | [ops/clamav/Dockerfile](../ops/clamav/Dockerfile) | Preserve the approved private service and signature volume. |

Clear old build overrides when selecting a recipe. Change a job's start
command in the same operation. npm is a build tool and is absent from the
final application images. The retained [Railpack configuration](../railpack.json)
is for compatibility with previous deployments. Roll back both the builder
and the corresponding start command together if necessary.

Keep the image digests pinned. Update the Node pin across every builder,
the repository version files and the lock together. Test the Linux images
as their default non-root users. Verify the [web runtime checks](../ops/web/README.md),
the [job entry points](../ops/jobs/README.md), private worker health and
the next scheduled executions. Use only public browser variables as web
build arguments. Keep server secrets at runtime.

Scan the actual final images and compare package versions, advisory IDs and
severities with the last reviewed inventory. Compare vendor releases by digest
for infrastructure outside this repository. Preserve the original findings
when affected files are absent or a vendor patch is pending. Keep deployment
IDs, runtime inventories and review evidence in restricted storage.

### On-demand services

In Railway, confirm the project, environment and service before each change.
The private scanner in both environments and the staging speech worker run
only for a planned session. Production speech stays warm. A request does
not start a stopped service.

1. Leave the repository source, Dockerfile, private networking and volumes
   attached. Keep automatic deploy triggers off for these manual services.
2. Start a deployment from the reviewed commit running on the corresponding
   web service. Record the revision and check the service-specific readiness
   steps for [scanning](../ops/clamav/README.md) or
   [speech](../scripts/speech/README.md#staging-sessions).
3. Close intake and drain work before removing only the running deployment.
   Keep the service and storage intact. Check web health, confirm there are
   no active replicas and verify that the next push leaves it paused.
4. To restore continuous operation, run the same startup checks and restore
   the original branch trigger and watch paths from the private operations
   record. Record who ran the checks, the outcome and the next action there.
   Keep identifiers, service credentials and operational logs out of Git.

### Set up a Railway environment

1. Start from the approved environment and provider mapping. Select the GitHub
   source branch for the Railway web service and the separate Supabase project
   for that environment. Keep staging access restricted before using it for
   any test. [Provider ownership and configuration](MAINTAINER_REFERENCE.md#environment-and-provider-ownership)
2. Select the matching [service recipe](#railway-container-builds). Confirm Node, the build and start commands, the listener port and
   the variables on the intended Railway service. The framework build generates
   the Prisma client. Run the database procedure separately from the web build.
3. Set the canonical HTTPS origin and match the project's Supabase Auth Site
   URL, allowed redirects, email templates and CAPTCHA settings. Rebuild after
   changing browser-exposed `NEXT_PUBLIC_*` settings. [Email and callback configuration](../README.md#email-delivery-notes)
4. Use `GET /api/health` as the process health check. HTTP 200 confirms that the
   process responds. Verify login and the affected database read/write flow
   separately on the deployed revision. [Staging smoke tests](testing/REAL_NEXT_E2E_HARNESS.md#protected-staging-smoke)
5. Configure any approved jobs, scanning services and external providers in
   their own service scopes. Record the web revision, migration result, provider
   delivery checks and rollback target privately before considering promotion.

## Build and start

Install the locked dependencies and build the production application:

```bash
nvm use
npm ci
npm run build
```

Use the exact Node.js version declared by `package.json` and `.nvmrc`. CI and
the hosting platform must use the same runtime contract; a dependency upgrade
that changes its minimum Node.js version is a coordinated runtime release, not
an isolated lockfile edit. The project-level npm configuration rejects an
unsupported runtime before installation instead of continuing with a partial
or unreliable dependency tree. FNM users can run
`fnm use --install-if-missing`; use one active Node version manager rather than
loading both NVM and FNM in the same shell.

For a local production build with npm installed, start it with the following command.

```bash
npm start
```

The platform supplies the listening port. Do not commit a production `.env`
file or inject secrets into the client bundle.

## Continuous integration and promotion

The protected pull-request workflow installs locked dependencies, audits the
resolved dependency graph, lints, generates framework route types, type-checks,
runs the application and operational-script suites, and builds the production
application. Secret scanning runs in a separate workflow. Tests that use
a non-Node command must declare and install that command in CI rather than rely
on a maintainer workstation or a mutable runner image.

Changes move through protected branches in this order:

1. Run the complete pull-request checks for the staging candidate.
2. Satisfy the review and status-check requirements shown on the GitHub PR.
   Obtain any separate approval required for the change and record it privately.
3. Merge the exact passing revision into staging and wait for deployment.
4. Exercise the affected staging journeys and record evidence privately.
5. Rerun the complete checks on the staging-to-production pull request.
6. Obtain production approval, merge the immutable revision, and verify the
   production health and affected journeys.

Never bypass an approval or failed check merely to complete a deployment. If a
runner lacks a test prerequisite, correct the runner definition and rerun the
same tests; do not remove or silently skip the test.

If a clean hosted runner stalls on an external download without a code failure,
cancel that run, retain the earlier evidence, and rerun the unchanged revision
on a fresh runner. Do not treat the stalled run as a pass or bypass the required
check.

## Environment configuration

`.env.example` is the schema for configuration. It contains placeholders and
development-oriented examples only. Classify variables before setting them:

- `NEXT_PUBLIC_*` values are intentionally delivered to browsers and must never
  contain secrets.
- Server credentials, signing secrets, database URLs, provider keys, and cron
  authentication values belong in the platform's secret store.
- Migration-owner credentials belong only in a trusted migration job or
  controlled administrative environment, never in the normal web runtime.
- Staging and production must use different credentials, databases, buckets,
  provider projects, signing secrets, and rate-limit hash secrets.
- Production security limits, budgets, recipients, internal addresses, and
  alert thresholds are approved and recorded privately.

Seal or otherwise protect production variables after validation. Rotate a value
immediately if it appears in logs, chat, screenshots, source control, build
artifacts, or an unauthorised environment.

## Database changes

### Choose the database and find its configuration

**Railway runs the web app. Supabase hosts its PostgreSQL database.** Select
the target using the authorised release record. It should map each Railway
environment to its Supabase project reference, database, runtime identity,
migration identity, credential location and operator. Get the matching record
from a maintainer before connecting to a shared database.

| Task | Database | Where to get the configuration |
| --- | --- | --- |
| Develop or rehearse | Disposable development PostgreSQL with pgvector | Create a new local `.env` from [`.env.example`](../.env.example) after checking for existing files, or use the [disposable test database](./testing/REAL_NEXT_E2E_HARNESS.md#start-the-disposable-database) |
| Release to staging | Supabase project assigned to the protected Railway `staging` environment | Use the staging migration job or approved staging credential store. An authorised workstation can use an ignored `.env.staging.local` populated from that store |
| Release to production | Supabase project assigned to the production Railway environment | Use the production migration job or approved administrative runner with the production migration secret injected for that run |

An env filename or a Git branch alone cannot identify the database. `.env` may
already contain shared credentials on a maintainer's machine. `.env.example`
lists settings and placeholders. A fresh clone gets its live configuration
through the approved private access process.

For a new feature, use disposable PostgreSQL for local verification and the
mapped staging database for the first authorised shared trial. If a handoff
says “default” or leaves the target open, carry on locally and ask the release
owner for the approved staging mapping before any shared migration. Production
has a separate release decision.

In Railway, select the project and intended environment, open the web service,
and check its **Variables** and active deployment revision against the release
record. Check the database target through the configuration owner or secret
store if a variable is sealed. Use that step to confirm where the app reads and
writes. Obtain migration credentials through the separate migration runner or
secret store. [Railway service variables](https://docs.railway.com/variables)

In Supabase, open the matching project and select **Connect**. For a migration,
use the approved direct PostgreSQL connection, or the **Session pooler** if
the runner needs IPv4. Match the project reference, database, schema and role
against the private record for both URLs. Project references can appear in a
direct hostname or a shared-pooler username. A database called `postgres` or a
shared host name alone is insufficient to identify a project. Use the issued
role credentials and approved TLS settings. [Supabase connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres)

| Variable | How Study Buddy uses it |
| --- | --- |
| `DATABASE_URL` | Prisma Client uses this for normal reads and writes. The Railway web service uses its dedicated runtime identity here |
| `DIRECT_URL` | The pinned Prisma CLI uses this for migration status and deployment. Set the migration role's direct or session-mode URL in the migration runner. Avoid transaction pooling for migration commands |

Give the migration runner both variables for the same target. Keep the
migration role's credential out of the web service variables, including its
`DIRECT_URL`. Supabase browser and API keys serve separate application APIs.
[Repository datasource](../prisma/schema.prisma) ·
[Prisma `directUrl` reference](https://www.prisma.io/docs/orm/v7/reference/prisma-config-reference#datasourcedirecturl-removed)

### Check before applying

1. Identify the exact approved release commit and use a clean checkout of it.
   Run `git status --short` and `git rev-parse HEAD`. Review `prisma/migrations/`
   for the planned changes. `migrate deploy` applies **every pending migration**
   it finds there, including a migration in a dirty checkout. Keep new SQL
   compatible with the currently deployed app while it is still serving traffic.
2. Rehearse the migration in the [isolated database gate](./testing/DATABASE_MIGRATIONS_ROLES_RLS.md).
   For a shared release, confirm the intended backup and restoration evidence.
   Stage first. Production requires its own approval and verified restore
   evidence before the database change.
3. In the authorised runner with the intended database variables, check the
   target and pending set. Use the repository-pinned version installed with
   `npm ci`.

   ```bash
   npx --no-install prisma migrate status --schema=prisma/schema.prisma
   ```

   Compare the datasource and each pending migration privately with the approved
   plan. `migrate status` can exit with code 1 for expected pending migrations
   as well as connection or migration-history errors. An unexpected target,
   additional pending migration, failed migration or divergent history must
   be resolved before applying. [Prisma CLI status](https://www.prisma.io/docs/orm/v6/reference/prisma-cli-reference#migrate-status)

#### Load an explicit staging env file

Use this option when an authorised maintainer is running the staging check on a
workstation. Run it at the repo root of the reviewed checkout. Set up the file
from approved credentials and confirm `git check-ignore -- .env.staging.local`
lists it. Prisma 5 can auto-load `.env`. This command reads both connection
strings from the named file and supplies them explicitly to the CLI. It stops
if either value is missing or invalid and leaves the shell's environment alone.

```bash
node --input-type=module - .env.staging.local status <<'NODE'
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const [file, action] = process.argv.slice(2);
if (!['status', 'deploy'].includes(action)) {
  throw new Error('Choose status or deploy.');
}
const { DATABASE_URL, DIRECT_URL } = parseEnv(readFileSync(file, 'utf8'));
for (const [name, value] of Object.entries({ DATABASE_URL, DIRECT_URL })) {
  const url = value && URL.parse(value);
  if (!url || !['postgresql:', 'postgres:'].includes(url.protocol) || !url.hostname) {
    throw new Error(`The selected file must define a PostgreSQL URL for ${name}.`);
  }
}
const result = spawnSync(
  'npx', ['--no-install', 'prisma', 'migrate', action, '--schema=prisma/schema.prisma'],
  { stdio: 'inherit', env: { ...process.env, DATABASE_URL, DIRECT_URL } },
);
process.exitCode = result.status ?? 1;
NODE
```

Review the status output and project mapping before choosing `deploy`. Use
the same reviewed checkout and env file for the apply and the final status
check. Keep the output private because it includes database metadata.

### Apply and verify the Railway release

1. With the target, pending set and approval verified, run the migration from
   the migration job or controlled runner before releasing dependent web code.
   The repository's `npm run build` generates Prisma Client. Check the chosen
   Railway environment and its service settings for any separately configured
   migration hook before starting. Railway pre-deploy commands receive that
   service's variables, so a web hook would need access to the migration
   credential. Use the separate approved migration runner. [Railway pre-deploy commands](https://docs.railway.com/deployments/pre-deploy-command)

   ```bash
   npx --no-install prisma migrate deploy --schema=prisma/schema.prisma &&
     npx --no-install prisma migrate status --schema=prisma/schema.prisma
   ```

2. Confirm the planned migration names have completed in `_prisma_migrations`
   and the approved checkout reports no pending migrations. Verify grants
   using `npm run security:verify-database` with the normal runtime credentials
   for the same target. Stop promotion on any failed migration or grant check
   and follow the [recovery procedure](#rollback).
3. Deploy the compatible app revision in Railway and confirm the environment,
   commit, deployment health and impacted read/write journeys. Record the
   migration result, revision, runtime check, smoke-test outcome and rollback
   owner in the restricted release record. Monitor errors and scheduled work
   after release.

Use `migrate dev`, `db push`, and reset commands only on disposable development
databases. Apply reviewed migration files on staging and production. Review
seeding, backfills, and migration repairs as separate operations.

## Scheduled services

Account lifecycle and security reporting run as isolated scheduled services.
Each service receives only the variables needed for its job and has no public
domain. The private operations record contains the schedule, destination,
authentication value, timeout, retry policy, failure alert, and last successful
test.

| Job | Start command and configuration boundary |
| --- | --- |
| Account lifecycle | `/usr/local/bin/node scripts/run-account-lifecycle-cron.mjs`. The scheduler calls the web service using the matching `ACCOUNT_DELETION_CRON_SECRET`. For a Railway private origin, set `ACCOUNT_LIFECYCLE_CRON_ORIGIN` to the approved same-environment private HTTP origin and include the web service's listener port. `APP_ORIGIN` remains the public browser origin. |
| Monthly security report | `/usr/local/bin/node scripts/run-security-operations-report.mjs`. Give the runner the reporting database connection, Resend configuration and recipients. Add the organisation cost key and project filter only when authorised for the report. [Reporting and evidence](RAILWAY_SECURITY_OPERATIONS.md#security-operations-reporting) |
| Recommendations callback | The separate server callback uses `RECOMMENDATIONS_CRON_SECRET`. Check the private deployment record for whether this job is configured and for its approved scheduler. |

For a failed lifecycle invocation, confirm the Railway environment, private
service destination and listener port before retrying. Verify the matching web
deployment responds, then check the job's success event and the expected staged
outcome on synthetic data. Keep the job authentication isolated and the live
network address private.

Do not document those live values in GitHub. A successful process exit is not
enough: verify the intended database or email outcome and record privacy-safe
evidence privately.

## Upload-processing services

If a release exposes file upload, production must fail closed when required
malware scanning or content reconstruction is unavailable. Scanner and
reconstruction services remain private and least privileged. Test harmless,
malformed, oversized, compressed, and known antivirus test fixtures in staging
before enabling the upload surface.

Dormant ingestion code does not count as an approved upload surface. Re-run the
threat review whenever upload routes, accepted formats, or storage behaviour
change.

## Security and availability gates

Before switching traffic, verify privately that:

- the expected commit and migration set are deployed;
- staging contains no production personal data;
- authentication, account recovery, authorisation, deletion, AI-budget, and
  payment-test journeys work as intended;
- security headers and origin protections are present;
- health checks and external uptime monitoring are active;
- scheduled jobs have alerts and a recent successful test;
- backups, restoration, and rollback were exercised;
- dependency and secret scans passed; and
- the approved staging security scan has no unresolved release-blocking result.

Production payment, child AI access, public uploads, and other high-risk
features remain disabled until their separate legal, privacy, safety, and
security gates pass.

## Current dependency baseline

The 24 November 2026 production release uses the exact Node.js version in the
repository runtime files and OpenAI SDK 7.62.0. The same immutable dependency
revision passed protected staging and production pull-request checks, the
post-merge production workflow, Railway deployment, and narrow live health and
security-header checks. GitHub reported no open Dependabot security alerts
after release.

GitHub withdrew the earlier `picomatch` advisory on 18 November 2026. The
temporary exception and its special-case tests were removed; the audit policy
now blocks every current moderate-or-higher finding without package-specific
allowances.

The 20 December 2026 audit update resolves development-only Vite and semver
findings using patched versions in the lockfile. CI verifies a clean install
and the audit with the repository-pinned Node.js before staging promotion.

Direct Tailwind 4 and client-only Prisma 7 proposals were not released. They
require separate migration changes and full staging/rollback validation; in
particular, Prisma CLI and client versions must remain coordinated.

## Rollback

Every release needs a rollback owner and an identified previously known-good
artifact. Prefer backward-compatible migrations so application rollback does
not require destructive database rollback. If a release may have exposed data
or secrets, invoke the incident procedure rather than treating rollback alone
as resolution.

## Documentation boundary

The following stay in the private operations system:

- environment exports and real values;
- internal network maps, service names, IDs, and provider-console URLs;
- exact schedules, thresholds, quotas, budgets, alert routing, and access
  rosters;
- backup locations and recovery credentials;
- deployment, scan, and restoration evidence; and
- open vulnerability details, incident records, and penetration-test reports.

Public documentation may record that a control exists and how it is verified,
but not the live value or evidence that would help bypass it.

See also [Security Policy](../SECURITY.md),
[Deployment and Security Change Process](./DEPLOYMENT_SECURITY_CHANGE_PROCESS.md),
[Deployment and Security Fix History](./DEPLOYMENT_SECURITY_FIX_HISTORY.md),
[Railway Security Operations](./RAILWAY_SECURITY_OPERATIONS.md), and
[Beta Readiness](./BETA_READINESS.md).
