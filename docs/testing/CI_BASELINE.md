# CI testing baseline

Initial baseline: 24 November 2026. Workflow and local commands checked against
source on 26 December 2026.

This document describes the first implementation workstream from the
[testing roadmap](./TESTING_ROADMAP.md). It records repository behavior, not a
claim about a particular GitHub Actions run or deployed release.

## What the gate covers

The [workflow on staging](../../.github/workflows/ci.yml) includes pushes to
and pull requests targeting `main`, `staging` and
`docs/testing-baseline-and-roadmap`. Check the workflow on the actual target
before relying on these jobs. [Refresh a stale testing baseline](./README.md#refresh-a-stale-testing-baseline)
before starting work that depends on missing coverage.

The **Full CI** job checks:

1. the exact Node version shared by `package.json`, `.nvmrc` and the active CI
   runtime;
2. the locked dependency tree and the existing moderate-or-higher audit gate;
3. lint, generated Next.js route types and TypeScript;
4. test policy, including rejection of focused tests and reporting of skipped,
   todo, fixme or expected-failure tests;
5. Vitest with V8 coverage;
6. Node script tests with JUnit output;
7. the isolated Chromium/WebKit/touch Playwright suite with HTML and JSON
   results; and
8. the production application build and the same dependency pruning check
   used by the [web Dockerfile](../../ops/web/Dockerfile).

The web image runs `npm run runtime:prune` after compilation. The
[scheduled job image](../../ops/jobs/Dockerfile) copies only the selected
runtime files. Check the [service build recipes](../DEPLOYMENT.md#railway-container-builds)
when matching a CI result to a deployed image.

During the December staging rehearsal, the inherited npm production setting
kept development packages even with `--omit=dev`. Both preview builds stopped
at the dependency check. CI now exercises that setting. The pruning
command clears the inherited production and include options only for the
child npm process. The build keeps its full development toolchain.

The live package check found optional testing and build tools after ordinary
pruning. The build now temporarily omits development declarations from
`package.json` during npm pruning and restores the exact file in a finally
block. The lockfile stays unchanged. A test covers success and failure.
Verify that the optional tools are absent and a synthetic image still renders.
The check also verifies production dependencies, the generated Prisma Client and
both scheduled entry points without executing jobs. Run this step only in
a disposable build directory. Run `npm ci --include=dev`
to restore local development packages. The separate E2E job keeps its browser
dependencies. The retained [Railpack file](../../railpack.json) is a fallback.
Verify the actual image and runtime separately after a builder change.

Two additional jobs run in the same
[workflow](../../.github/workflows/ci.yml). **Real Next.js E2E** uses disposable
PostgreSQL, builds and starts the app, and exercises browser journeys with
synthetic provider services. **Database migrations, roles and RLS** applies the
migration chain and checks privileges in a disposable database. See the
[E2E harness](REAL_NEXT_E2E_HARNESS.md#ci-execution) and
[database gate](DATABASE_MIGRATIONS_ROLES_RLS.md#ci-and-local-command).
The [secret scan](../../.github/workflows/secret-scan.yml) reports `trufflehog`
separately on pull requests. Check it alongside the three CI jobs on the same
revision. Verify the current base branch and required checks on GitHub before
merging. Protected staging acceptance has separate provider and human evidence.

## Coverage baseline

The initial Node 24.22.3 measurement across `app`, `components`, `lib` and
`proxy.ts` was:

| Metric | Measured | Current minimum |
| --- | ---: | ---: |
| Statements | 61.21% | 61% |
| Branches | 56.85% | 56% |
| Functions | 64.76% | 64% |
| Lines | 62.87% | 62% |

Additional aggregate floors protect `lib/security/**`, `lib/supabase/**` and
`lib/ai/chats/**`. The exact floors live in `vitest.config.ts`, beside the
coverage scope, so changes are reviewable with the code they gate.

These are regression floors, not quality targets. Do not add meaningless tests
to improve a percentage, and do not lower a floor merely to make CI pass. Add
tests for the changed behavior first. If a justified architectural change
alters the denominator, record the old/new measurement and review the affected
negative paths before adjusting the floor. Raise floors when sustained coverage
improves.

## Evidence artifacts

CI retains a short-lived evidence bundle containing:

- the test-policy JSON result;
- Vitest JSON and coverage JSON/LCOV/Cobertura results;
- Node script-test JUnit output;
- Playwright JSON, HTML, traces and failure screenshots when produced;
- the production build log; and
- a bounded manifest naming the revision, runtime, step outcomes and which
  expected result files were present.

The bundle must not contain environment dumps, provider responses, credentials,
personal data or private security findings. Detailed staging/provider/manual
evidence remains in the restricted company register.

## Local verification

Activate the pinned Node version before running the local checks. Install
the fixture browsers once after installing dependencies. Leave runtime
pruning to a disposable build directory. The E2E and database jobs each
require their own disposable environment.

```bash
nvm use
npm ci
npm run verify:node-runtime
npm run security:audit-dependencies
npm run lint
npx --no-install next typegen
npx --no-install tsc --noEmit --pretty false
npm run test:policy
npm run test:coverage
npm run test:scripts
npx --no-install playwright install chromium webkit
npm run test:browser
npm run build
```

The default `npm test` remains the faster application-test command without
coverage. Generated coverage and CI evidence are ignored by Git.

## Failure rules

- A runtime mismatch, focused test, coverage regression, failed test, lint/type
  failure, blocking dependency finding or build failure blocks the pull request.
- Skipped/todo/fixme/expected-failure tests are reported. They require a named
  reason and follow-up if they affect a release gate.
- Artifacts are uploaded even after a failed step when files are available.
- A missing artifact is visible in the evidence manifest; it is not silently
  interpreted as a pass.
- A green repository gate cannot waive database, provider, staging, privacy,
  AI-quality, recovery or independent-review requirements.

