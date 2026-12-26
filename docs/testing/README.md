# Study Buddy testing programme

Original baseline: 24 November 2026. Branch and local checks reviewed on
26 December 2026.

Baseline branch: `docs/testing-baseline-and-roadmap`

Baseline production revision: `45fbb9d60279c0265dcaea1eb73de23fd376041b`

This directory is the public-safe source of truth for the Study Buddy testing
programme. The detailed gap analysis and implementation order are in
[Testing roadmap](./TESTING_ROADMAP.md).

This documentation does not claim that a listed test exists or has passed.
Statuses distinguish current evidence from planned work. Exact test accounts,
provider credentials, defensive thresholds, live findings, environment
identifiers, private evaluation cases and evidence links belong in the
restricted company test register, not this public repository.

## Branch rule

All new testing implementation branches must start from the latest accepted
commit on `docs/testing-baseline-and-roadmap`, not directly from an older
`main`, `staging` or feature branch.

Before branching, fetch and compare the testing baseline with the revision
you need to exercise. Check the relevant application files, tests and
[workflow](../../.github/workflows/ci.yml) at that ref. An up-to-date local
copy of the baseline can still lack work already merged to the release branches.
If required changes are missing, ask the maintainer to refresh the baseline
or confirm a different integration target. Do not recreate the missing work.

```bash
git fetch origin
git rev-list --left-right --count origin/docs/testing-baseline-and-roadmap...origin/staging
git diff --stat origin/docs/testing-baseline-and-roadmap origin/staging -- tests .github/workflows
```

The two counts show commits unique to the baseline and to staging, respectively.
Check file differences too, since a release may include equivalent changes
under different commits. If the baseline lacks required work, follow the
[refresh procedure](#refresh-a-stale-testing-baseline) first. Once the base is confirmed, choose an unused branch
and directory. This example leaves other contributors' checkouts alone:

```bash
git worktree add --no-track -b test/example-journey ../study-buddy-example-journey origin/docs/testing-baseline-and-roadmap
```

Each `test/*` pull request should normally target
`docs/testing-baseline-and-roadmap`. Merge one foundational workstream before
creating a workstream that depends on it. Independent workstreams may proceed
in parallel, but must be refreshed from the latest testing baseline before
approval.

The [CI workflow](../../.github/workflows/ci.yml) on staging includes the
testing branch, but an older baseline may not. Check the workflow at the
target revision and record the actual jobs and results in the restricted
test register. A missing check is not a pass.

When a coherent testing batch is complete:

1. merge its passing `test/*` pull requests into the testing baseline;
2. open the testing baseline into `staging`;
3. require complete CI and the applicable protected-staging checks;
4. smoke-test the deployed staging revision with synthetic accounts;
5. promote that exact reviewed revision to `main`; and
6. run only the bounded, non-destructive production smoke checks approved for
   that release.

Application feature branches must not use this long-lived testing branch as a
general development base. This branch is an integration line for test harnesses,
test cases and their public-safe documentation.

### Refresh a stale testing baseline

On 26 December 2026 the baseline at `d4528ed` had no unique commits and was
559 commits behind staging (`499b7c3`) and 191 behind main (`3e74c81`). Its
workflow did not list the testing branch for push or pull request events.
Use fresh counts, not this snapshot, for the next decision.

1. Recheck the counts above. If the baseline has unique commits, stop and
   review them with the testing maintainer. Do not reset or replace the branch.
2. For staging-dependent work, ask the maintainer to review a refresh from
   the approved staging revision **into** `docs/testing-baseline-and-roadmap`.
   Record the exact source commit. This is separate from promoting a release.
3. Require the [current CI jobs](./CI_BASELINE.md#what-the-gate-covers) on
   the candidate. If they do not start, obtain equivalent reviewed checks on
   that revision before accepting the refresh.
4. Fetch again after approval and integration. For a history-preserving
   refresh, check ancestry and compare the relevant files. Replace the
   example revision with the approved one and include the application paths
   under test. Investigate any difference before branching.

```bash
git fetch origin
git merge-base --is-ancestor 499b7c3 origin/docs/testing-baseline-and-roadmap
git diff --exit-code 499b7c3 origin/docs/testing-baseline-and-roadmap -- tests .github/workflows package.json package-lock.json
```

## Test labels must describe reality

Use these terms consistently:

- **Unit test**: one function or small module with collaborators replaced.
- **Component test**: a rendered component with controlled dependencies.
- **Handler test**: a route handler called in process. It is not proof of HTTP,
  proxy, cookie, database or deployed behavior.
- **Integration test**: at least two real application layers work together.
  Name every replaced boundary.
- **Database integration test**: migrations and queries execute against a
  disposable PostgreSQL database using the intended role and grants.
- **Contract test**: verifies the request/response agreement at a provider or
  service boundary, normally against a controlled fake and, where approved, a
  bounded provider sandbox.
- **Fixture browser test**: Playwright renders real components through the
  [isolated fixture server](../../playwright.config.ts) with simulated requests.
- **End-to-end test**: the [separate Playwright harness](../../playwright.e2e.config.ts)
  exercises the built Next.js app and disposable database over HTTP. State
  which external providers are simulated and which journeys use a browser.
- **Staging acceptance test**: exercises the deployed, access-protected staging
  release with synthetic accounts and separately scoped provider credentials.
- **Production smoke test**: a narrow, non-destructive check of the released
  service. It is not a place for load, fuzz, active security or deletion tests.

In particular,
`app/api/v1/mock-exams/written-paper-lifecycle.e2e.test.ts` is valuable
in-process workflow coverage, but it mocks authentication, Prisma, the AI
provider and audit logging. Treat it as handler/workflow integration, not a
network, browser or database end-to-end test.

## Test environments and data

| Layer | Permitted use | Required isolation |
| --- | --- | --- |
| Local and ordinary CI | Static checks, unit/component/handler tests, fixture browser tests, deterministic AI evaluation | No production credentials or personal data; external network denied unless a reviewed job requires it |
| Ephemeral integration environment | Built Next server, disposable PostgreSQL, migration/grant checks, controlled provider fakes | Fresh database and synthetic seed per run; deterministic cleanup; no production provider keys |
| Protected staging | Release-candidate journeys, provider sandbox contracts, accessibility/manual acceptance, bounded security checks | Separate Supabase/database/provider projects, synthetic accounts, Cloudflare Access, named test window |
| Production | Health, TLS/headers and narrow disposable-account smoke checks approved by the release owner | No load, fuzz, destructive lifecycle, active DAST or broad security testing |

Do not copy customer, child, conversation, payment or production log data into a
test environment. Test fixtures must be synthetic, licensed for this purpose,
and free of live secrets. Malware/CDR tests must use controlled inert fixtures
inside an isolated scanner environment; public upload routes remain disabled
until their separate launch gate passes.

### Test-only configuration

Synthetic AI providers have controls for responses, delays and failure cases.
Use these settings only in disposable runners.

- `AI_FAKE_CHAT_MODE`, `AI_FAKE_STRUCTURED_CHAT_MODE`, `AI_FAKE_CHAT_DELAY_MS`,
  `AI_FAKE_CHAT_FAILURE_CODE` and `AI_FAKE_CHAT_CONTROL_FILE` configure the
  [chat fake](../../lib/ai/chat/fake-provider.ts).
- `AI_FAKE_EMBEDDING_MODE` configures the
  [embedding fake](../../lib/ai/embeddings/provider.ts).
- `SECURITY_EVENT_LOGGING` can enable console event output in tests. See
  [audit logging](../../lib/security/audit-log.ts) for the persistence rules.

Use the configuration supplied by the affected test or its harness. Keep test
provider configuration separate from live provider credentials.

## Current local commands

Run with the repository-pinned Node.js version from `package.json`.

```bash
npm ci
npm run security:audit-dependencies
npm run lint
npx --no-install next typegen
npx --no-install tsc --noEmit --pretty false
npm test
npm run test:scripts
npx --no-install playwright install chromium webkit
npm run test:browser
npm run build
```

The commands above are a local subset. Follow [Full CI](CI_BASELINE.md#local-verification)
for test policy, coverage and browser setup. The separate [migration and role
gate](DATABASE_MIGRATIONS_ROLES_RLS.md#ci-and-local-command) removes its test
databases, so never run it against an active E2E database.

Before the production-build harness, follow the [local setup](REAL_NEXT_E2E_HARNESS.md#local-execution)
for disposable PostgreSQL, the synthetic environment and Chromium. Preparation
recreates the test database.

```bash
npm run test:e2e:prepare
npm run build
npm run test:e2e
```

Follow the harness cleanup steps even if a check fails.
`npm run test:browser` uses a test-only component server and mocked requests. It
does not start Next.js or prove real authentication, database, middleware,
provider or deployment behavior.

### Page loading on small screens

Run `npm run test:browser -- page-loading.spec.ts` to keep the actual page
fallback visible in the browser fixture. The test checks that the loading
mark stays square, fits the available space and keeps its desktop size.
Check a fresh navigation as well. Measuring only the settled page can miss
horizontal scrolling while the loading mark is visible.

## Evidence and completion rules

Every testing workstream needs:

- a named purpose, owner and reviewer;
- the exact revision and environment class tested;
- deterministic setup and cleanup instructions;
- explicit positive, rejection, timeout, retry and recovery cases where
  applicable;
- a machine-readable result or CI artifact for automated tests;
- a private evidence entry for provider, staging, manual, security or recovery
  work;
- a documented failure triage and rollback path; and
- an update to the roadmap when scope or status changes.

A workstream is not complete because tests were written. Its tests must fail
for the intended regression, pass after the correction, be stable on repeat
runs, and run at the appropriate cadence. Skipped, quarantined or flaky tests
need an owner, reason and expiry; they cannot silently satisfy a release gate.

## Release principles

- Fast deterministic checks run on every relevant pull request.
- Database and real-Next integration tests run before staging promotion.
- Provider sandbox, authenticated staging and manual acceptance checks run on
  release candidates or when their boundary changes.
- Scheduled security, recovery, drift, performance and AI-quality checks do not
  replace per-change regression tests.
- No critical or high-severity security/privacy defect may be accepted for a
  public or paid launch. Other accepted risk requires a private owner, reason,
  approval and review date.
- Existing grounded-chat `DO_NOT_ENABLE`, payment, child-AI, school and upload
  gates remain in force. Adding tests does not enable a dormant feature.

## Related documentation

- [Testing roadmap](./TESTING_ROADMAP.md)
- [CI testing baseline](./CI_BASELINE.md)
- [Real Next.js E2E harness](./REAL_NEXT_E2E_HARNESS.md)
- [Database migration, role and RLS gate](./DATABASE_MIGRATIONS_ROLES_RLS.md)
- [API authorization and input validation matrix](./API_AUTHORIZATION_MATRIX.md)
- [Deployment and security change process](../DEPLOYMENT_SECURITY_CHANGE_PROCESS.md)
- [Frontend change process](../FRONTEND_CHANGE_PROCESS.md)
- [AI continuation checkpoint](../AI_CONTINUATION.md)
- [AI change process](../AI_CHANGE_PROCESS.md)
- [Beta readiness](../BETA_READINESS.md)
- [Independent security review](../INDEPENDENT_SECURITY_REVIEW.md)
- [Railway security operations](../RAILWAY_SECURITY_OPERATIONS.md)

