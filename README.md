# Study Buddy v2

Study Buddy v2 is a Next.js learning platform for exam preparation. Learners
can practise questions, take mock exams, track progress, and use saved general
AI chat. Billing integrations exist in the code, but paid launch has separate
release gates. The app does not provide school, teacher, or general
administrator accounts.

This repository is public. Report vulnerabilities privately through
[`SECURITY.md`](./SECURITY.md); do not open a public issue containing security
details, credentials, personal data, or production evidence.

**Quick navigation:** [Start here](#start-here) ·
[Resume a task](#resume-an-unfinished-task) ·
[Next work](#where-to-pick-up) · [Code entry points](#where-to-make-a-change) ·
[Local setup](#local-setup) · [Verification](#choose-the-right-verification) ·
[Operations guides](#operate-and-support-the-site) · [Maintainer reference](./docs/MAINTAINER_REFERENCE.md) ·
[Handoff template](#leave-a-handoff) · [All guides](#recommended-docs)

## Start here

Study Buddy helps learners prepare for exams. A typical journey is to sign in,
pick a subject under **Materials**, answer practice questions, and check
**Progress**. Use the [website walkthrough](./docs/WEBSITE_GUIDE.md#page-map-and-behaviour)
to try the app and the [codebase map](./CODEBASE_BREAKDOWN.md) to find the code.

For a new contributor or an agent without the earlier conversation:

1. **Identify the checkout before editing.** Read [AGENTS.md](./AGENTS.md),
   then run the commands below. Preserve existing edits and inspect worktrees
   so you do not switch a shared checkout underneath another task.

   ```bash
   git status --short --branch
   git log -1 --oneline
   git worktree list
   ```

2. **Find the task and its acceptance criteria.** Read [Where to pick up](#where-to-pick-up)
   and the relevant [feature guide](#where-to-make-a-change). Check open PRs and
   the restricted company tracker for the current owner, remaining step and
   evidence. For unfinished work, use the [resume checklist](#resume-an-unfinished-task).
   With repository access, refresh the normal remote references:

   ```bash
   git fetch origin
   git log --oneline origin/main..origin/staging
   ```

   `main` is the production release branch; `staging` is the protected test
   branch. Use the repository's GitHub **Pull requests** tab, or
   `gh pr list --state open` if GitHub CLI is authenticated. If access is
   unavailable, label the status as a local snapshot. A remote branch's commit
   does not prove which revision the running website has deployed.

3. **Choose a scoped branch and working mode.** Start application work from
   `origin/main`, or `origin/staging` when it depends on an unreleased change.
   Use `feature/`, `fix/` or `docs/` names appropriate to the task. Dedicated
   testing work uses the [testing branch rule](./docs/testing/README.md#branch-rule)
   instead. For example, in a clean, unshared checkout,
   `git switch -c fix/short-task origin/main` creates a new fix branch. Continue
   an agreed in-progress branch when that is the task; check its existing work
   first. The maintainer handles staging and commits unless they delegate them.

4. **Reproduce, change, verify, hand off.** Choose a local mode below, reproduce
   the issue or agree an observable result, and use the installed Next.js
   guides required by `AGENTS.md` before changing framework code. Run checks
   appropriate to the affected boundary and leave a [handoff](#leave-a-handoff).
   Application releases follow the [staging-first promotion process](./docs/DEPLOYMENT.md#continuous-integration-and-promotion).
   Permission to edit does not itself authorize a migration, push, merge or
   deployment.

### Resume an unfinished task

Use this checklist for any inherited task, including a handoff received in
chat. Start with the relevant issue, PR, feature guide or restricted task
record. Ask the owner for the current handoff if the available record is vague.

1. **Find the exact candidate.** Match the handoff's branch or PR and revision
   to your checkout. Check for required changes or new files that still live in
   another worktree. If the candidate is only on the original machine, ask
   for that worktree, a reviewed branch, or a scoped patch before relying on
   its test results.
2. **Check what travelled with it.** Identify dependencies, generated assets,
   migration files, test fixtures, and any service configuration that the
   feature needs. Use the feature guide or the task owner's approved source
   for assets held outside Git. Verify that a new runner can reproduce the
   next check from those instructions.
3. **Confirm the state and the next action.** Tie each result to its revision
   and its environment. A local test, a merged PR, and a live check answer
   different questions. Pick the first unfinished action that matches the
   user's request and available access. For Railway and Supabase work, confirm
   the target and approval using the [migration runbook](./docs/DEPLOYMENT.md#database-changes).
   If a shared step is blocked, say which mapping, access, asset or approval
   is missing and continue with safe local checks where possible.
4. **Save the continuation.** Update the issue, PR or existing feature guide
   using the [handoff template](#leave-a-handoff). Record where the next person
   can obtain the exact candidate and its prerequisites, plus the command or
   manual steps for the next check. Keep live credentials and evidence in the
   restricted record.

### Choose a local working mode

| What you have | Start with | What it lets you verify |
| --- | --- | --- |
| Source and Node.js, without provider accounts | [Install dependencies](#install-dependencies), then use unit tests or the [fixture browser suite](#choose-the-right-verification) | Logic and isolated UI with synthetic dependencies; no real login or database journey |
| Docker and Node.js, without provider accounts | Follow the [real Next.js harness setup](./docs/testing/REAL_NEXT_E2E_HARNESS.md#local-execution) | Built app, disposable PostgreSQL and synthetic accounts with local provider fakes |
| Approved development Supabase/database access | Follow [Local Setup](#local-setup) | Interactive app on port 3000 with disposable accounts; optional features need their own development provider configuration |

The harness is the route to use when you need an assembled app but have no live
credentials. Its setup recreates its disposable database: follow that guide in
a separate terminal or worktree, and keep its environment separate from normal
development. Credentials and live access come from the maintainer through the
approved private channel; never infer the database environment from a filename
such as `.env` or `.env.staging.local`.

Here, a **branch** is a separate line of code changes; a **PR** (pull request)
asks someone to review and merge one. **Staging** is the protected rehearsal
site, **CI** is the automated check run on a PR, and a database **migration**
changes database structure. None of these words means a feature is live.

## Where to pick up

The **26 December 2026** comparison used `main` at `d6f6560` and `staging`
at `e11807a` before the documentation merges. Check
the [release checkpoints](./docs/MAINTAINER_REFERENCE.md#release-checkpoints)
before selecting changes for a release.
This is a dated handoff, not a live task board or a fresh deployment check.
The manual acceptance items below remain open in this documentation; consult
the restricted tracker before repeating checks that another maintainer may
have completed. Record live results and approvals there; keep credentials in
the secret manager.

1. **Check the physical-phone evidence.** The mobile sign-in and sign-out
   changes from PR #88 are already in both branches. No repeat release PR
   is needed. If the private record lacks a device check for the candidate,
   follow the [phone steps](#deferred-staging-checks) on protected staging
   with an approved account. Record the actual revision and device tested.
2. **Finish the beta checks.** Verify real account emails, monitoring alerts,
   keyboard navigation and the slow-connection experience on the release
   candidate. Complete the isolated backup restore before inviting beta
   users or releasing production database changes.
   [Deferred staging checks](#deferred-staging-checks) ·
   [Deferred production checks](#deferred-production-checks) ·
   [Beta readiness checklist](./docs/BETA_READINESS.md#required-before-inviting-beta-users)
3. **Keep guardian withdrawal on staging until its release checks pass.**
   In PRs #82 and #83, an authorised operator records a verified withdrawal.
   The guardian then confirms either fresh study permission or a deletion
   request. Verify the restore, migrations and operator access before release.
   [Guardian authorisation workflow](./docs/compliance/PARENTAL_AUTHORIZATION_RECORD.md) ·
   [Database release procedure](./docs/DEPLOYMENT.md#database-changes)
4. **Continue testing and content work.** Check the [testing baseline](./docs/testing/README.md#branch-rule)
   before starting a test branch. Use the [roadmap](./docs/testing/TESTING_ROADMAP.md#current-evidence-by-test-type)
   to choose the next coverage gap, or work on obtaining and verifying rights for
   contractor material and genuine past papers. When the deferred privacy work
   resumes, use the private tracker for the request workflow and secure export
   delivery. Keep AI and WhatsApp unavailable to under-18s until the assessment
   and approvals are complete.
   [Compliance work queue](./docs/compliance/NEXT_IMPLEMENTATION_TODOS.md)
5. **Verify read-aloud after a speech change.** PR #151 reached `main`.
   Match the deployed web and worker revisions to the release record and
   exercise both English voices on protected staging with a disposable account.
   [Read-aloud handoff](./docs/AI_CONTINUATION.md#read-aloud-handoff)

**If you can only work locally:** run the disposable end-to-end harness and
check **Materials → Practice Questions by Topic → answer a question →
Progress** with the keyboard. Confirm focus stays visible, every step works
without a mouse, and the answer is reflected in progress. Start from the
existing student-journey test and add a regression case if you find a bug.
Record this as local evidence and leave the physical-phone and live-provider
checks open for a maintainer with access.
[Harness setup](./docs/testing/REAL_NEXT_E2E_HARNESS.md) ·
[Student journey test](./tests/e2e/student-journeys.spec.ts)

**If you are working on AI:** `/chat` is saved general chat, not a grounded
tutor. Start with the [AI continuation checkpoint](./docs/AI_CONTINUATION.md),
including the [read-aloud handoff](./docs/AI_CONTINUATION.md#read-aloud-handoff)
if you are picking up that feature. Then follow the
[AI change process](./docs/AI_CHANGE_PROCESS.md). Grounded chat remains
**DO_NOT_ENABLE**; do not flip its flag, reuse consumed holdouts, or treat a
result from another branch as validation of this checkout. Case-level evidence
and approvals stay in the restricted tracker.

### Where to make a change

Use this as an entry map, then follow the imports and API calls for the specific
journey. A change to a shared component can affect every page that uses it.

| Work area | Code to open first | Guide and verification starting point |
| --- | --- | --- |
| Page layout, navigation, icons and responsive UI | [Shared shell](./app/ClientLayoutWrapper.tsx), [components](./components), and the affected route under [app](./app) | [Frontend process](./docs/FRONTEND_CHANGE_PROCESS.md), [UI checklist](./docs/DMCTN_UI_TASTE_GATE.md), [colour guide](./docs/UI_COLOUR_GUIDE.md) |
| Materials, practice, dashboard and progress | [Materials](./app/materials), [dashboard](./app/dashboard), [progress UI](./app/progress/ProgressClient.tsx), [progress calculations](./lib/progress/report.ts) | [Website walkthrough](./docs/WEBSITE_GUIDE.md), [student journey tests](./tests/e2e/student-journeys.spec.ts) |
| Saved chat, titles, rendering and response reports | [Chat UI](./app/chat/ChatClient.tsx), [chat service](./lib/ai/chats/chat-service.ts), [Markdown renderer](./components/ChatMarkdown.tsx), [report service](./lib/ai/chat-report-service.ts) | [AI continuation](./docs/AI_CONTINUATION.md), [report workflow](./docs/CHAT_RESPONSE_REPORTS.md), [chat browser tests](./tests/browser/chat-report-loading.spec.ts) |
| Mock exams, marking, reviews and notifications | [Exam UI](./app/exams), [exam API](./app/api/v1/mock-exams), [review service](./lib/marking-review.ts), [notifications](./lib/notifications.ts) | [AI experience guide](./AI_FEATURES_GUIDE.md), [review operations](./docs/MARKING_REVIEW_OPERATIONS.md), [student journey tests](./tests/e2e/student-journeys.spec.ts) |
| Sign-in, guardian decisions and account lifecycle | [Login](./app/login), [profile](./app/profile), [account lifecycle](./lib/account-lifecycle.ts), [guardian follow-up](./lib/guardian-withdrawal-follow-up.ts) | [Guardian workflow](./docs/compliance/PARENTAL_AUTHORIZATION_RECORD.md), [account lifecycle tests](./tests/e2e/account-lifecycle.spec.ts), [email contract tests](./tests/e2e/provider-email.spec.ts) |
| APIs, database changes and test infrastructure | [API reference](./app/api/v1/README.md), [Prisma schema](./prisma/schema.prisma), [migrations](./prisma/migrations), [CI workflow](./.github/workflows/ci.yml) | [Testing programme](./docs/testing/README.md), [database verification](./docs/testing/DATABASE_MIGRATIONS_ROLES_RLS.md), [deployment process](./docs/DEPLOYMENT.md) |

The source and tests explain what this checkout implements. The feature guides
explain intended behaviour, while GitHub and the restricted release record
establish review and deployment status. Older bug histories and roadmap entries
are dated evidence; check their revision before treating an item as missing or
finished. If those records disagree, record the uncertainty and verify the
affected boundary rather than declaring the feature complete.

### Operate and support the site

Start with the guide for the task. Ask a maintainer for access to the matching
restricted record when you need live environment details, approval, or a named
owner. Confirm the target environment before using provider access.

| Task | Where to start |
| --- | --- |
| Release to staging or production, or roll back a release | [Promotion procedure](./docs/DEPLOYMENT.md#continuous-integration-and-promotion) and [rollback conditions](./docs/DEPLOYMENT_SECURITY_CHANGE_PROCESS.md#stop-and-rollback-conditions) |
| Apply a migration or plan a database recovery | [Database release procedure](./docs/DEPLOYMENT.md#database-changes), [isolated migration checks](./docs/testing/DATABASE_MIGRATIONS_ROLES_RLS.md) and [restore acceptance](#deferred-production-checks) |
| Change a secret, domain, provider, or email configuration | [Secret rotation process](./docs/DEPLOYMENT_SECURITY_CHANGE_PROCESS.md#secret-creation-or-rotation) and [provider change process](./docs/DEPLOYMENT_SECURITY_CHANGE_PROCESS.md#provider-dns-domain-or-transactional-email) |
| Triage a failed scheduled job, alert, or monthly report | [Railway monitoring and incident response](./docs/RAILWAY_SECURITY_OPERATIONS.md#monitoring-and-incident-response) and [security reporting guide](./docs/RAILWAY_SECURITY_OPERATIONS.md#security-operations-reporting) |
| Handle a privacy request, suspected breach, or vulnerability report | [Privacy request procedure](./docs/compliance/DATA_SUBJECT_RIGHTS_REQUEST_PROCEDURE.md), [breach response plan](./docs/compliance/PERSONAL_DATA_BREACH_RESPONSE_PLAN.md) and [vulnerability reporting](./SECURITY.md#report-a-vulnerability) |
| Add exam material or prepare for beta | [Content rights register](./docs/compliance/LEARNING_CONTENT_RIGHTS_REGISTER.md) and [beta readiness checklist](./docs/BETA_READINESS.md) |

### Leave a handoff

Update the affected guide and bug history when behaviour changes. For a code
fix, add focused regression coverage where it verifies a meaningful failure.
For documentation-only work, validate links, commands and status claims; do
not claim an application test run that did not happen. Use this template in
the task handoff so the next contributor does not need the chat history:

```text
Task and expected result:
Branch / PR / tested commit (include any uncommitted changes):
Files or artifacts the next checkout needs and where to obtain them:
Implemented changes and relevant files:
Checks run, environment and results:
Checks not run, and why:
Release state: local / PR / merged to staging / verified on staging / production
For an environment change, approved target and private configuration reference:
Next concrete action and how to verify it:
Dependencies, owner or access needed:
Documentation updated:
```

Keep live test identities, logs, private findings and evidence links in the
restricted tracker. For a blocked step, identify the missing input and continue
independent work where possible. Deployment, security, AI and personal-data
changes retain the review gates in their linked process guides.

## Frontend documentation

Frontend documentation was checked against the working tree on **1 November
2026**, with accessibility behaviour and verification updated on **12 November
2026**. Start with the [website guide](docs/WEBSITE_GUIDE.md) for current page
behaviour, branding and breakpoints; the [codebase map](CODEBASE_BREAKDOWN.md)
for responsibilities; the [AI experience guide](AI_FEATURES_GUIDE.md) for saved
chat/rendering; and the [UI checklist](docs/DMCTN_UI_TASTE_GATE.md) for verification.

The [frontend bug and fix history](docs/FRONTEND_BUG_AND_FIX_HISTORY.md) records
recovered UI regressions, accepted corrections, evidence and unresolved reports.
Follow the [frontend change process](docs/FRONTEND_CHANGE_PROCESS.md) for scoped
implementation, verification, documentation and staging-first handoff.
The [UI colour guide](docs/UI_COLOUR_GUIDE.md) lists colour names, hex values,
predominant locations and purposes, including theme tokens and SVG palettes.

These describe code, not deployment or accessibility certification.
Verify the notifications migration and learner inbox behaviour in the target
environment when touching that feature. Temporary icon audits and design
previews are internal. Public examples and screenshots must use
synthetic data and omit recovery URLs, credentials and operational evidence.

## Stack

- Next.js 16 App Router
- React 18
- TypeScript
- Tailwind CSS
- Prisma + PostgreSQL
- Supabase Auth
- OpenAI API
- Streamdown + KaTeX for AI response rendering

## Core Product Areas

- Study materials: subject/topic browsing and topic-level practice drills
- Past questions: answer submission, grading, and explanations
- Mock exams: start, save progress, submit, and grade full exam instances
- Progress: subject progress, practice accuracy, and exam history
- AI: persistent general chat, legacy AI question threads, study recommendations, and written-paper marking
- AI Chat Stage 1: persistent general chat threads with provider-neutral generation, idempotent sends, retry-safe failures, and refresh-safe history. This is not yet resource-grounded RAG.
- AI Chat presentation: Markdown, syntax-highlighted code, and inline/block LaTeX render through Streamdown and KaTeX. The current renderer uses static mode; robust Markdown handling does not imply token-streamed transport. Chat-title actions use white pencil and bin icons.
- AI Chat launch mode: the current `/chat` experience is persistent general chat. Keep grounded/resource-backed WAEC tutor mode disabled until the grounding validation gates pass.
- Resource Ingestion Stage 2: internal service and CLI plumbing for private resource extraction, chunking, approval workflows, and legacy past-question migration reports. There is no HTTP administration surface; later stages added separate retrieval and disabled grounding code.
- Grounded Chat Stage 4: feature-gated TEACH responses that retrieve approved active StudyBuddy evidence, validate segment-based structured output, persist grounding attempts/citations, and show safe source previews. Disabled by default until evaluations pass.
- Accounts and billing: auth, profile, subscription records and payment verification. Paid launch remains gated.
- Notifications: a mobile/desktop bell with an unread count, a paginated inbox, and question-specific marking-review decisions.

### In-app marking-review notifications

`/notifications` replaces the placeholder bell. Support decisions (both upheld
and adjusted marks) create one notification per review, in the same database
transaction as the decision, audit event and any score/progress changes.
`/marking-reviews/[id]` shows only the signed-in learner's case, answer, mark and
support explanation, with a link to that exact question in the marked paper.

Learners can mark individual notifications read/unread or mark all existing
notifications read. Opening a decision marks its notification read after the
page mounts, not during prefetch. Bulk marking uses the inbox's server timestamp
so newer notifications are not silently dismissed. The bell checks the unread
count on entry, focus and every 60 seconds while visible. It combines overlapping
checks, skips repeat focus checks within five seconds and uses the count returned
by the inbox. Marking a notification still triggers an immediate refresh.

Mock exams check for edits every 15 seconds and automatically save only changed
answers. Save now and final submission send a complete snapshot. If a save fails,
the next attempt sends the full snapshot to reconcile any uncertain writes.
Topic practice keeps local drafts. When cloud sync is enabled, transient failures
get up to five retries with increasing delays. A subsequent edit can retry sync.
See [on-demand services](docs/DEPLOYMENT.md#on-demand-services) before testing
file scanning or staging read-aloud.

Deployment requirements:

- Verify that `20261027090000_add_review_notifications` is applied in the target environment. For a pending migration follow the [database runbook](docs/DEPLOYMENT.md#database-changes) before deploying dependent code. The build regenerates Prisma Client but does not deploy migrations.
- Confirm the server's database role can select/insert/update/delete `Notification`. Browser-facing `anon` and `authenticated` roles deliberately have no access; RLS is enabled.
- Notifications begin with decisions made after deployment. Existing decisions remain in Marking reviews and are not retrospectively backfilled.
- Records contain a review link and read state, not another copy of the learner's answer. They cascade-delete with their account or review.
- Check an upheld and an adjusted decision on staging with separate support/learner sessions, then verify the unread badge, exact-question link and read controls. The [browser journey](docs/testing/REAL_NEXT_E2E_HARNESS.md#student-journeys) exercises the learner inbox with a disposable database and a seeded decision. The live support action and delivery still need verification.

## Product Strategy Reminders

- Human tutoring strategy: consider an Uber/Airbnb-style marketplace model for human tutors. The platform can match students with vetted tutors, handle scheduling, trust signals, ratings, and payments, while letting tutor supply scale without Study Buddy directly employing every tutor.

## Product TODOs

- AI Study Buddy Tutor/chat safeguards: message-specific reporting and support review are implemented in source ([release prerequisites](docs/CHAT_RESPONSE_REPORTS.md)). Misuse detection and decisions about repeated unresolved misuse remain separate work.
- AI Study Buddy Tutor/chat relevance: stop the AI from answering unrelated questions and keep responses focused on supported study/tutoring use cases.
- AI Study Buddy Tutor/chat UI: the conversation workspace is in `main`, with a collapsible history, mobile drawer, growing composer and long-thread browser coverage. Exercise the chat composer on a real phone and on a slow connection when checking a release candidate. [Chat UI guide](docs/WEBSITE_GUIDE.md#chat)
- AI Study Buddy Tutor visual identity: change/update the AI Study Buddy Tutor image.
- AI activity: verify counters across persistent chats and legacy threads before reporting an unresolved counting bug.
- Progress follow-up: validate the implemented separate metrics, daily trends, filters, mobile carousels and compact mock results against learner feedback.
- Sheets data integration: integrate data from sheets into the app through a controlled import/sync workflow, with validation and duplicate handling before records are saved.
- Dashboard follow-up: validate the implemented continuation action, daily tasks, weekly activity and focus-topic layout rather than treating the whole revamp as unstarted.
- Frontend acceptance: retain the single-main-landmark regression guard and record browser, keyboard, zoom and low-bandwidth checks using the UI checklist. The November accessibility cleanup is implemented; tests alone do not establish site-wide conformance.

## Immediate Implementation Queue

The next legal/content action is for Chijindu Oreh to obtain the signed
contractor rights agreement. No contractor material, textbook, or genuine past
examination question may be imported or published until its item-level rights
evidence passes the documented content gate.

The public-safe compliance and engineering work categories are in
[`NEXT_IMPLEMENTATION_TODOS.md`](./docs/compliance/NEXT_IMPLEMENTATION_TODOS.md).
Exact weaknesses, priorities, owners, dates, and remediation evidence belong in
the restricted company tracker, not this public repository.

The recommended free invite-only beta scope, launch checks and
exit criteria are in
[`BETA_READINESS.md`](./docs/BETA_READINESS.md).

The quote-ready scope, provider shortlist, rules of engagement, deliverables and
large-public/paid-launch penetration-test gate are in
[`INDEPENDENT_SECURITY_REVIEW.md`](./docs/INDEPENDENT_SECURITY_REVIEW.md).

### Deferred staging checks

Run these with disposable accounts and inboxes on protected staging. The
automated suite uses simulated email, so the live delivery checks remain open.

- [ ] Register and verify an adult account by email. Reset its password and
  sign in with the new password.
- [ ] Verify a synthetic learner account aged 13–17. Confirm access is
  restricted, then approve ordinary study from the guardian email. Confirm
  the learner can study and AI remains unavailable to under-18s.
- [ ] With an approved operator, verify [guardian withdrawal and both follow-up
  decisions](./docs/compliance/PARENTAL_AUTHORIZATION_RECORD.md#withdrawal-and-disputes)
  using separate synthetic accounts. Check notices, access restrictions,
  reauthorisation and deletion cancellation. Keep live evidence private.
- [ ] Request permanent deletion, follow the confirmation email, check that
  the pending-deletion email arrives, then sign in and cancel the request.
- [ ] Verify that staging alerts for a simulated scheduled-job failure and
  authentication rate limiting reach the designated company inbox.
- [ ] On a physical phone, open **Log In** from the staging homepage, submit
  with the phone keyboard, then sign out from **Profile**. Confirm the
  dashboard requires sign-in again. Browser emulation alone is not this check.
- [ ] On the beta release candidate, use a desktop keyboard to navigate through
  sign-in and a study session. Repeat on a slow connection and confirm that
  loading, failure and retry states let the learner continue.

See the [protected staging smoke checklist](./docs/testing/REAL_NEXT_E2E_HARNESS.md#protected-staging-smoke).

### Deferred production checks

- [ ] Restore a recent production database backup into an isolated environment.
  Verify that the restored data is usable and that previously deleted data stays
  out of live use. Record the result in the restricted operations register.
  This check remains required before inviting beta users and before deploying
  production database changes. See the
  [beta readiness checklist](./docs/BETA_READINESS.md#required-before-inviting-beta-users)
  and [database release procedure](./docs/DEPLOYMENT.md#database-changes).

## Legal And Compliance Status

The repository contains a practical compliance draft for the current product,
not a declaration that Study Buddy has completed legal review or regulatory
registration. Public wording must remain aligned with the production service.
The company identity and registered office have been confirmed from the CAC
incorporation records. The public privacy mailbox and joint privacy leads,
Nick Efe Oni and Chijindu Oreh, are confirmed. A strict no-routine-
reading rule for individual AI and WhatsApp conversations is also confirmed,
with only narrow documented exceptions and an audited break-glass workflow
still to be implemented. Optional OpenAI API-data sharing for model improvement
is confirmed as disabled. Future use of separately opted-in, de-identified
conversation data to train or evaluate Study Buddy's own AI is approved in
principle but disabled for the current beta until its consent, child-safety,
DPIA, security, withdrawal and testing gates are complete. Supabase's production
primary project region is confirmed as North EU (Stockholm), Sweden
(`eu-north-1`). A working international-transfer policy is adopted: strictly
necessary core-service transfers use section 43(1)(b) contractual necessity,
with guardian requirements for child processing and separate consent for
optional transfers, backed by provider DPAs and technical safeguards. Exact
destination mapping, provider-specific assessments, certified-DPO validation,
and any required NDPC-approved transfer instrument remain open. A separate,
formally designated qualified DPO is required; Chijindu Oreh owns the work of
identifying or engaging that person and coordinating the children-and-AI DPIA
and NDPC work. The remaining retention periods and payment rules require
qualified Nigerian legal/privacy review. For the current direct-to-user
service, Study Buddy is the data controller and meets the NDPC's DCPMI
designation through the education-sector criterion regardless of the current
sub-200 user forecast. The working
tier is MDP-OHL, subject to written confirmation by a licensed DPCO or qualified
Nigerian privacy adviser. Registration is required but has not yet been filed;
the company must also formally designate a qualified DPO.
Supabase Auth with Resend custom SMTP is the approved production provider path
for account verification and password recovery. Production custom SMTP and live
delivery have been verified; re-test the app-owned callbacks after their next
deployment. The beta uses no advertising, session replay, or behavioural/product
analytics. Only essential application, Cloudflare, Railway, Supabase, and Resend
operational/security logging is approved.

### Public pages

| Page | Current status | Why it must be updated later |
| --- | --- | --- |
| [`/privacy-policy`](app/privacy-policy/page.tsx) | Identifies the registered controller, verified privacy mailbox, current Railway/Cloudflare hosting and Supabase Stockholm primary region; covers current data flows and approved age, access, AI-improvement, retention, international-transfer and email-first privacy-rights policies | Add remaining retention periods and verified provider/Supabase processing locations after the provider assessments |
| [`/terms-of-service`](app/terms-of-service/page.tsx) | Identifies the contracting legal entity and covers minors, AI, user content, payments, consumer rights, Nigerian law, and the current absence of textbooks or genuine past-question claims | Add the final commercial terms; legal review is required before paid/school launch |
| [`/refund-policy`](app/refund-policy/page.tsx) | Future paid subscriptions automatically renew after clear disclosure; same-day cancellation automatically refunds prorated unused time; other refunds are limited to duplicate payment, paid service not provided, Study Buddy discontinuation, or Nigerian-law requirements | Implement and test renewal, cancellation, refund and confirmation-email controls and confirm processing targets before accepting payment |
| [`/parent-student-privacy`](app/parent-student-privacy/page.tsx) | Implemented as an age-appropriate summary of the live 13+ rule, guardian email decision flow, and disabled future conversation-improvement choice | Re-review the future opt-in with students, parents and a qualified Nigerian privacy adviser before activation or after any material workflow change |
| [`/ai-safety`](app/ai-safety/page.tsx) | Implemented with limitations, privacy, academic-integrity, prohibited-use, narrow staff-review authority, future AI-improvement safeguards, and reporting rules | Update after child-safety evaluation, reporting UI, staff-access tooling, escalation owners and any new AI model/use case are implemented |
| [`/cookie-policy`](app/cookie-policy/page.tsx) | Accurate for essential auth, local drafts and CAPTCHA; states that advertising/behavioural cookies are not currently used | Update and implement consent controls before adding non-essential analytics, advertising pixels, session replay or similar tracking |
| [`/accessibility`](app/accessibility/page.tsx) | Implemented without making an unsupported conformance claim | Add tested WCAG version, scope, methods, failures and remediation dates after an independent accessibility audit |
| [`/content-policy`](app/content-policy/page.tsx) | Covers permitted use, rights complaints, the current absence of displayed textbooks/genuine past questions, and the absence of a current WAEC relationship | Update only after each future resource has recorded provenance/licensing or an executed WAEC agreement changes the current position |

All pages are linked from the responsive footer. The Privacy Policy and Terms
also link directly to the detailed notices relevant to their sections.

### Compliance documents

The repository contains public-safe policy templates and working compliance
summaries under [`docs/compliance`](./docs/compliance). They cover data
protection assessment, guardian authorisation, retention/deletion, incident
response, conversation access, vendor processing, international transfers,
data-subject rights, future school processing, content rights, and processing
records.

These documents are not legal sign-off and do not contain the live registers,
executed agreements, production evidence, provider-console screenshots,
personal contact details, current findings, or detailed remediation tickets.
Those records must be held in the restricted company compliance system.

### Non-document launch work

Policies alone do not make the service ready. The public-safe work categories
and launch gates are in
[`NEXT_IMPLEMENTATION_TODOS.md`](./docs/compliance/NEXT_IMPLEMENTATION_TODOS.md).
Exact gaps, owners, target dates, test accounts, evidence, and accepted risks
belong in the private tracker so this public repository does not advertise the
current defensive posture.

## Deployment Security Baseline

- Browser-delivered Supabase configuration contains only the public project URL
  and publishable key.
- Server credentials are stored in the deployment secret manager, rotated when
  exposure is suspected, and separated between staging and production.
- The production web service uses a dedicated runtime database identity without
  schema ownership, DDL, role/database creation, replication, or superuser
  authority. Migration authority is kept out of the normal web runtime.

## Deployment Security Operations

- Cookie-authenticated mutations require trusted-origin validation, sensitive
  requests have bounded inputs and timeouts, and server-side authorization is
  required independently of UI visibility.
- The web runtime uses a dedicated least-privilege database identity. Migration
  authority, provider administration keys, scheduled jobs, and malware scanning
  are isolated from the public web service.
- Dormant ingestion libraries are not an approved upload surface. Any future
  upload route must pass a new threat review and staging verification before it
  is enabled.
- Application-level AI budgets and account-aware abuse limits remain in place
  even when edge protections or CAPTCHA are enabled.
- Dependabot, secret scanning, and an approved non-production ZAP baseline form
  part of the release checks. Authenticated or active penetration testing needs
  separately signed rules of engagement.
- The 24 November 2026 dependency release used the runtime pinned at that
  revision, not necessarily the one in today's checkout. Its protected
  staging and production gates passed, and GitHub reported no open Dependabot
  security alerts after release. The advisory behind the earlier exact
  transitive audit exception was withdrawn, so the obsolete exception and its
  special-case tests were removed. Every current moderate-or-higher audit
  finding now fails the gate.
- Exact production values, internal service addresses, thresholds, access
  rosters, scan evidence, and open findings are deliberately not documented in
  this public repository. See the public-safe [deployment guide](./docs/DEPLOYMENT.md),
  [Railway operations standard](./docs/RAILWAY_SECURITY_OPERATIONS.md), and
  [security policy](./SECURITY.md).

## Bandwidth And Low-Data Improvements

Current implementation and rules for future work (not proof of measured data savings):

- Low Data Mode lives in Settings and should reduce mobile-data usage across study flows.
- `UserSettings` stores low-data mode and cloud draft sync preferences per user. Existing users were backfilled with default settings in migration `20260726090000_add_query_performance_indexes`.
- Practice answers are saved locally first. Cloud draft sync only runs when the user enables it and Low Data Mode is off.
- Practice and mock-exam question images should be suppressed by default in Low Data Mode and replaced with a small `Load image` button so users only download heavy media when they choose to.
- Shared image rendering should use [`components/Image.tsx`](components/Image.tsx) instead of raw `<img>` elements. It uses the custom loader in [`lib/optimized-image.ts`](lib/optimized-image.ts), lazy loading, async decoding, responsive `srcSet`s, and bounded quality settings.
- Supabase public storage image URLs are rewritten from `/storage/v1/object/public/...` to `/storage/v1/render/image/public/...` with width, quality, and resize parameters so browsers can choose smaller images for smaller screens.
- Non-transformable images, such as SVGs or unknown external hosts, fall back to their original URL but still go through the shared lazy/async image component.
- Heavy navigation links such as practice routes, mock exam routes, and progress pages should use `prefetch={false}` so Next.js does not silently download route payloads in the background.
- Topic practice should load questions in small pages instead of pulling the full topic bank at once. The user should be able to load more questions deliberately.
- Cloud draft fetching should request drafts only for loaded question IDs, not every draft in a topic.
- User-facing history lists, such as progress mock-exam history, should be paginated with bounded `pageSize` limits.
- User-facing chat, subscription, review and notification lists should use bounded pagination. This rule does not imply that a school or general administrator interface exists.
- Dashboard and progress summary APIs should use database aggregates (`count`, `groupBy`, or raw aggregate SQL) instead of fetching full attempt/mock rows into application memory.
- Dashboard weekly activity uses a lightweight CSS-rendered bar chart instead of shipping a heavier charting dependency for that widget.

Future low-data work:

- Add an offline/light cache for the current topic's loaded questions and user answers.
- Add compressed image variants or thumbnails for question images, ideally WebP/AVIF where supported.
- Replace remaining external avatar/image requests with local assets or initials-based placeholders.
- Keep using [`docs/PERFORMANCE_AND_LOW_DATA_RULEBOOK.md`](docs/PERFORMANCE_AND_LOW_DATA_RULEBOOK.md) as the rulebook for future changes.

## Payment Notes

- The [verification route](app/api/v1/payments/verify/route.ts) and [webhook](app/api/v1/payments/webhook/route.ts) share a payment reference so repeated deliveries record a successful charge once. The webhook checks the signature over the bounded raw body before parsing JSON.
- Recording a payment does not create a subscription. See the [simulated payment checks](docs/testing/REAL_NEXT_E2E_HARNESS.md#payments-and-scheduled-jobs) and [paid launch requirements](docs/BETA_READINESS.md#required-before-public-or-paid-launch).

## Email Delivery Notes

- The [processing register](docs/compliance/RECORD_OF_PROCESSING_ACTIVITIES.md) records Resend as the production Supabase Auth SMTP provider. Verify the target project's sender and callback delivery before release.
- Resend SMTP settings for Supabase:
  - host: `smtp.resend.com`
  - port: `587` for STARTTLS, or `465` for implicit TLS
  - username: `resend`
  - password: the Resend API key
  - sender email: use a verified auth-only sending address, for example `no-reply@auth.yourdomain.com`
  - sender name: `Study Buddy`
- Configure the Auth SMTP credential in Supabase. Keep the separate application email credential in the server's secret store. Never commit either value.
- Verify the sending domain in Resend and configure SPF, DKIM, and DMARC before relying on password reset or verification emails in production.
- Guardian authorisation email is sent directly by the app through Resend. Set
  `RESEND_API_KEY`, `TRANSACTIONAL_EMAIL_FROM` (for example,
  `Study Buddy Privacy <no-reply@updates.studybuddyng.com>`),
  `TRANSACTIONAL_EMAIL_REPLY_TO=privacy@studybuddyng.com`, and
  `GUARDIAN_AUTHORIZATION_TTL_HOURS=72` in Railway. The sender domain must be
  verified in Resend. Prefer a dedicated sending subdomain such as
  `updates.studybuddyng.com` so the existing Microsoft 365 mail domain keeps its
  own reputation and DNS configuration. These values are separate from the
  Supabase custom-SMTP settings used for account verification and password
  recovery.
- Prefer a Supabase recovery email template that uses `token_hash`; it works even when users open reset links in a different browser or device from where they requested the email:

Set **Authentication → URL Configuration** to these production values:

- Site URL: `https://studybuddyng.com`
- Redirect URL: `https://studybuddyng.com/auth/password-reset`

Keep localhost entries only for local development; never use a localhost URL as
the production Site URL. In Railway, set `APP_ORIGIN=https://studybuddyng.com`
without quotes, a trailing path, or a localhost port.

Set the **Confirm signup** template's button/link target to:

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">
  Confirm email
</a>
```

Set the **Reset password** template's button/link target to:

```html
<a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery">
  Reset password
</a>
```

## Repo Shape

```text
study-buddy-v2/
├── app/                 # Pages and API routes
├── components/          # Shared UI components
├── lib/                 # Auth, Prisma, Supabase, and feature helpers
├── prisma/              # Schema, migrations, and seed data
├── docs/                # Supporting documentation
└── public/              # Static assets
```

## Main App Routes

- `/` landing page
- `/dashboard`
- `/materials`
- `/materials/practice/[topicId]`
- `/exams`
- `/exams/category/[category]`
- `/exams/[instanceId]`
- `/progress`
- `/chat`
- `/profile` and `/settings` (profile details, study preferences, account management)
- `/marking-reviews` and `/marking-reviews/[id]`
- `/notifications` (implemented; staging verification pending)
- auth pages under `/login`, `/sign-up`, `/forgot-password`, `/reset-password/update`

The [website guide](docs/WEBSITE_GUIDE.md) also covers public policies,
age/guardian, account-security and deletion-state screens.

## API Surface

Versioned endpoints live under [`app/api/v1`](app/api/v1). The process health
check is `/api/health`, and the browser email callbacks live under `/auth`.

Main domains:

- auth and account
- profile
- AI
- past questions
- mock exams
- progress
- subscriptions
- payments
- case-specific support for marking, chat reports and guardian withdrawal
- scheduled lifecycle and recommendation callbacks and provider webhooks

See [`app/api/v1/README.md`](app/api/v1/README.md) for the route-level reference.

## Database

The schema is defined in [`prisma/schema.prisma`](prisma/schema.prisma).

For any migration, first match the Railway environment to the correct
Supabase project. Use the migration runner's credentials and check the pending
set before applying. The runbook shows where to find each environment's
configuration, how to load an explicit staging env file, and what to verify
after release. [Database migration runbook](./docs/DEPLOYMENT.md#database-changes)

Key models:

- `User`, `UserProfile`
- `Subject`, `Topic`, `PastQuestion`
- `PastQuestionAttempt`
- `MockExamTemplate`, `MockExamInstance`, `MockExamAnswer`
- `AiChat`, `AiChatMessage`, `AiGenerationRequest`
- `Resource`, `ResourceChunk`
- `ResourceEmbeddingConfiguration`, `ResourceChunkEmbedding`
- `AiGroundingAttempt`, `AiMessageCitation`
- `AiQuestion`, `AiQuestionMessage`, `Recommendation`
- `ProgressTrack`
- `Subscription`, `Transaction`

## AI Chat Stage 1

Implemented persistent general chat:

- New Stage 1 models: `AiChat`, `AiChatMessage`, and `AiGenerationRequest`.
- Legacy `AiQuestion`, `AiQuestionMessage`, and `/api/v1/ai/questions/*` are unchanged.
- `/chat` now loads saved chat threads and messages after refresh.
- Chat classification is stored at chat level with optional `subjectId` and `topicId`.
- Message sends use `clientRequestId` idempotency on `AiGenerationRequest`.
- Pending assistant placeholders are stored with empty `content` and `status = PENDING`.
- Failed generations store only safe failure codes and can be retried without duplicating the user message.
- New chat routes are thin and delegate lifecycle, transactions, retries, and provider calls to `ChatService`.
- OpenAI-specific code lives in [`lib/ai/chat/openai-provider.ts`](lib/ai/chat/openai-provider.ts); tests use `FakeChatModelProvider`.

Stage 1 general chat is not resource-grounded. Later stages added internal resource and grounding code, but that code is not enabled for ordinary chat.

Migration and rollback notes: [`docs/AI_CHAT_STAGE_1_MIGRATION.md`](docs/AI_CHAT_STAGE_1_MIGRATION.md).

## Resource Ingestion Stage 2

Implemented internal resource-ingestion infrastructure (not exposed over HTTP):

- New Stage 2 models: `Resource` and `ResourceChunk`.
- The service layer stores files in a private Supabase Storage bucket configured by `SUPABASE_RESOURCE_BUCKET` (default: `resources-private`). No public resource URLs are stored.
- Ingestion creates `Resource.processingStatus = UPLOADED`; extraction/chunking is available to separately controlled CLI/internal tooling only.
- Chunks are versioned. `Resource.activeChunkVersion` points at the only active chunk set; replacement chunks become active only after successful processing, and failed reprocessing preserves the previous active chunks.
- Changed extracted content resets approval to `PENDING_REVIEW`; unchanged reprocessing does not create duplicate chunk versions.
- Supported extraction adapters exist for plain text, Markdown, PDF, and DOCX. PDF/DOCX extraction is deliberately best-effort and marked low/failed quality when structure cannot be trusted. OCR is not included in Stage 2.
- Chunking preserves educational structures where possible, including past-question blocks, answer/solution material, headings, syllabus/objective sections, formulas, and mark schemes. Generic token chunking is only a fallback for long ordinary sections.
- Approval is separate from processing. Only `PROCESSED` resources with a usable active chunk set can be approved, and low-quality extraction still requires human review through future separately authorised tooling.
- Legacy `PastQuestion` records can be migrated into `Resource`/`ResourceChunk` using a conservative report-first workflow. Existing past questions are not automatically approved unless explicit provenance, completeness, subject mapping, usable content, duplication, and usage-rights checks all pass. The current legacy model lacks provenance and usage-rights fields, so migrated records normally remain `PENDING_REVIEW`.

Start with the [legacy migration report](docs/RESOURCE_INGESTION_STAGE_2.md#legacy-past-questions).
Keep reports outside the checkout. Review the proposed changes and obtain
approval before applying them to the selected database.

That was the Stage 2 delivery boundary; later stages added retrieval and feature-gated grounding code. The ingestion service is still internal-only.

## Resource Retrieval Stage 3

Implemented retrieval infrastructure:

- New Stage 3 models: `ResourceEmbeddingConfiguration` and `ResourceChunkEmbedding`.
- `ResourceChunk.searchText` stores denormalized searchable text; `ResourceChunk.searchVector` is a generated PostgreSQL `simple` full-text vector.
- The migration installs `vector` in Supabase's `extensions` schema and stores embeddings as `extensions.vector(1536)` for the first release.
- Embedding configuration lifecycle uses `BUILDING`, `READY`, `ACTIVE`, `RETIRED`, and `FAILED`; only one configuration may be `ACTIVE`.
- Exact vector search only. No HNSW/IVFFlat index is added in Stage 3.
- Stage 3 migrations do not require `pg_trgm`. Check the target database separately before making claims about installed extensions.
- Keyword retrieval works for approved processed active chunks even when embeddings are incomplete.
- Vector retrieval requires the active configuration, completed embedding rows, and matching current chunk content hashes.
- Hybrid retrieval uses Reciprocal Rank Fusion, deterministic tie-breaking, subject/topic filters, and exact duplicate suppression with alternate provenance retained.
- OpenAI-specific embedding code lives in [`lib/ai/embeddings/openai-provider.ts`](lib/ai/embeddings/openai-provider.ts); tests use `FakeEmbeddingProvider`.

Stage 3 itself was retrieval-only. Later Stage 4 code can connect retrieval to `/chat` behind a disabled feature flag; normal chat does not use it.

Read the [retrieval command guide](docs/RESOURCE_RETRIEVAL_STAGE_3.md#commands)
before selecting a command. An embedding dry run can update coverage counts,
and vector search can call a provider even without `--with-vector`. These
operations require an approved target and are separate from normal app setup.

## Grounded Chat Stage 4

Implemented behind `AI_GROUNDED_CHAT_ENABLED=false` by default:

- Persistent `/chat` can run a grounded TEACH pipeline after the Stage 1 user-message and pending-assistant transaction commits.
- Message classification is deterministic: substantive educational questions require retrieval, conversational messages get fixed non-factual copy, and unsupported modes such as HINT, SOLVE, and MARK are unavailable.
- Retrieval uses the Stage 3 repository and only approved, processed, active-version resources/chunks.
- Evidence sufficiency is versioned and considers result count, keyword/vector signals, RRF rank, exact signals, subject/topic match, score separation, selected-evidence coverage, and citation availability.
- Insufficient evidence uses deterministic refusal and skips the model call.
- The chat provider contract now supports structured generation without importing OpenAI inside routes or services.
- `AiGroundingAttempt` stores retrieval and decision metadata, versions, timing and selected evidence metadata. Raw model diagnostics are not part of this record.
- `AiMessageCitation` stores validated server-controlled labels, historical chunk IDs, content hashes, ranks, and scores.
- Citation previews require the chat owner, current answer and still-approved active evidence. A withdrawn or changed source no longer returns an excerpt.

Stage 4 still does not add HINT, SOLVE, MARK, public web search, external browsing, unrestricted fallback, or official WAEC marking claims.

Current status: **DO_NOT_ENABLE**. Earlier synthetic holdouts, including v8,
are consumed and cannot be reused as fresh acceptance evidence. Stage 4.1's
capability pipeline can exercise the chat lifecycle in isolated development
checks, not production. Historical database-backed work has not produced an accepted
passing gate, and a later isolated diagnostic remains inconclusive. Passing
disclosed tests or a schema inspection does not authorize enablement.

Keep `AI_GROUNDED_CHAT_ENABLED=false` and `AI_GROUNDING_PIPELINE=legacy` in deployed environments. Do not describe general-chat answers as citation-backed or based on approved Study Buddy resources. Grounded launch requires a separately approved evaluation, human answer review, security review, and deployment decision. See the [AI continuation checkpoint](docs/AI_CONTINUATION.md) for the current public-safe handoff and [`docs/GROUNDED_CHAT_STAGE_4.md`](docs/GROUNDED_CHAT_STAGE_4.md) for the architecture; do not run consumed holdout splits again.

## Database And Query Optimizations

Applied DB optimization migration: [`20260726090000_add_query_performance_indexes`](prisma/migrations/20260726090000_add_query_performance_indexes/migration.sql). It was deployed to the configured Supabase database on July 27, 2026.

Implemented DB/query optimizations:

- Added indexes for dashboard and progress queries, practice materials, legacy AI questions and replies, mock exams, recommendations, subscriptions, accounts, subject/topic lookup and payment verification. The saved-chat tables arrived in a later migration.
- Added `Transaction.reference` as a unique DB constraint so Paystack duplicate-prevention is enforced by the database, not only by application code.
- Added `ProgressTrack(userId, subjectId)` as a unique DB constraint so each user has one progress row per subject.
- Updated progress update APIs to use direct composite upserts against `ProgressTrack(userId, subjectId)`.
- Backfilled missing `UserSettings` rows for existing users and updated signup to create default settings for future users.
- The July audit refreshed PostgreSQL planner statistics and found no missing optimisation indexes, duplicate payment references, duplicate user/subject progress rows or orphaned foreign keys in the database checked at that time.

The audit also found recommendations older than 30 days and two empty
Mathematics topics. These are historical observations. Recheck the authorised
target before planning any cleanup. The [retention schedule](docs/compliance/DATA_RETENTION_AND_DELETION_SCHEDULE.md)
requires a separate decision on active-account recommendation expiry.

## Code Quality And CI Reliability Optimizations

- Removed explicit `any` lint debt from API routes and WhatsApp parsing. Shared helpers live in [`lib/type-utils.ts`](lib/type-utils.ts).
- API request bodies now parse through `unknown` plus small type guards before field access.
- Caught errors now use a shared `getErrorMessage` helper instead of `err: any`.
- The former admin upload routes have since been removed. [Resource ingestion](docs/RESOURCE_INGESTION_STAGE_2.md) remains internal.
- Internal client navigation warnings were fixed by using `useRouter().push()` instead of `window.location.href` for app routes.
- App request interception uses the Next.js 16 [`proxy.ts`](proxy.ts) convention.
- `npm run lint`, `npx tsc --noEmit --pretty false`, `git diff --check`, and `npm run build` were verified after the cleanup.

## Frontend Accessibility, Metadata, And Form Feedback

- The shared layout keeps the navbar and footer outside its single page-content `<main>` and provides a keyboard-visible skip link. Account/settings duplicates have been removed; a source regression test guards against their return.
- Shared controls include labelled field errors, native keyboard-operable choices, visible focus, and reduced-motion-safe text. Navigation styled as a Button uses its `href` prop rather than wrapping a button in a link. Chat deletion uses a native modal dialog. These improvements are not a claim of complete accessibility conformance.
- Every page route has metadata through its page or route-specific layout using [lib/site-metadata.ts](lib/site-metadata.ts). A coverage test checks adoption of the shared policy, not the quality of every description.
- The shared metadata policy keeps the `| Study Buddy` title suffix consistent and generates matching Open Graph and X/Twitter titles and descriptions.
- Public pages are indexable. Protected learning routes, authentication states, account pages and the 404 page use non-indexing metadata. Temporary audit/preview routes have been removed.
- [app/robots.ts](app/robots.ts) contains crawler directives, while [app/sitemap.ts](app/sitemap.ts) lists public pages. Neither is an access-control mechanism.
- `APP_ORIGIN` supplies the production metadata base, canonical URLs, sitemap URLs, and robots host. Canonical and sitemap URLs are deliberately omitted when that trusted origin is not configured.
- Login and sign-up failures render inside accessible `role="alert"` regions instead of disruptive browser `alert()` dialogs. CAPTCHA, rate-limit, API, and connection failures use the same inline treatment.

The [12 November accessibility change record](docs/FRONTEND_BUG_AND_FIX_HISTORY.md#accessibility-cleanup--12-november-2026)
lists the corrections, automated/browser evidence and outstanding acceptance
work. The cleanup and browser fixtures are now in `main`. Verify deployed
acceptance separately for the release candidate. Keep the
[shared-control regression tests](components/Accessibility.test.tsx) and
[Button tests](components/Button.test.tsx) passing when changing these controls.
Repeatable Chromium/WebKit accessibility and keyboard checks plus Chromium touch
tests are available through `npm run test:browser` in this checkout.
See the [browser-test setup and scope](docs/FRONTEND_CHANGE_PROCESS.md#repeatable-isolated-browser-regressions).
They use real UI components with synthetic data, not live accounts or the Next
server. The [12 November verification follow-up](docs/FRONTEND_BUG_AND_FIX_HISTORY.md#native-browser-zoom-and-user-voiceover-follow-up--12-november-2026)
records actual 200% Chrome zoom checks on 25 local fixture pages and the user's
manual confirmation that VoiceOver worked on the pages they checked. VoiceOver
speech was not independently verified by the agent. Physical-device checks,
mathematical diagram alternatives and acceptance on the exact staging candidate
remain outstanding; these local results are not site-wide certification.

- [`components/FormErrorMessage.tsx`](components/FormErrorMessage.tsx) provides the shared visual and assistive-technology treatment, and [`lib/client-response-error.ts`](lib/client-response-error.ts) safely prefers human-readable API messages over machine error codes.

## Local Setup

### Install dependencies

With NVM installed, use the Node.js version pinned in `.nvmrc` and install the
locked dependencies. `npm ci` generates the Prisma client on install.

```bash
nvm install
nvm use
npm ci
```

### Connect a development database and sign-in provider

- **Normal development (`npm run dev`).** The app runs on your computer and
  connects to the database selected by `DATABASE_URL`. In a Supabase-backed
  checkout, `.env` can point to hosted PostgreSQL through the session pooler.
  Use `.env.staging.local` only when explicitly selecting the separate staging
  environment. [Database target and migration runbook](./docs/DEPLOYMENT.md#choose-the-database-and-find-its-configuration)
- **Isolated end-to-end tests.** The harness runs a disposable Docker
  PostgreSQL database with pgvector named `studybuddy_e2e` at
  `127.0.0.1:55432`. [Start the test database](./docs/testing/REAL_NEXT_E2E_HARNESS.md#start-the-disposable-database)

Copy [`.env.example`](./.env.example) to `.env` if you do not already have one.
Use a disposable PostgreSQL database with pgvector and a development Supabase
project for a new development configuration. Set these values before trying
to sign in.

| Setting | Development value |
| --- | --- |
| `DATABASE_URL`, `DIRECT_URL` | The development runtime and migration connections for the same database |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_URL` | The development Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_PUBLISHABLE_KEY` | The publishable key for that project |
| `APP_ORIGIN` | The browser origin you use for the local app, usually `http://localhost:3000` |

Keep `.env` out of source control. Configure server-only credentials and any
optional provider keys only for the development features you need. Use the
[isolated harness](./docs/testing/REAL_NEXT_E2E_HARNESS.md#local-execution) if
you lack a development project or need synthetic email delivery.

Confirm both the database URL in your shell and any existing env files point
to the intended disposable development database before running Prisma or
seeding. Next.js and the Prisma CLI load env files differently. For a shared
environment, use the [database migration runbook](./docs/DEPLOYMENT.md#database-changes).
Apply the migrations and start the app only after confirming the local target.

```bash
npx prisma migrate deploy
npm run dev
```

Open `http://localhost:3000` or the URL printed by Next.js and try **Log In**
or **Sign Up** with a disposable account. For an isolated walkthrough with
synthetic accounts and simulated email delivery, use the
[end-to-end test harness](./docs/testing/REAL_NEXT_E2E_HARNESS.md).

Generate Prisma client if the schema has changed:

```bash
npx prisma generate
```

After regenerating the client, restart any running development server so API
routes load the updated generated code. The development client cache also checks
the generated schema before reusing a connection. An applied migration alone
does not refresh an already-running application's Prisma client.

Seed only your disposable development database. The current seed also cleans
up legacy catalogue data, so treat seeding as a write operation separate from a
schema migration. [What the seed changes](./docs/MAINTAINER_REFERENCE.md#database-and-operational-commands)

```bash
npx prisma db seed
```

## Choose the right verification

Use the pinned Node.js version and locked dependencies from [Local Setup](#local-setup).
Start with the smallest check that reproduces the affected behaviour, then run
the applicable wider checks. The [testing programme](./docs/testing/README.md)
defines the evidence required for each layer.

| Change or question | Starting command or procedure | What a pass establishes |
| --- | --- | --- |
| Documentation only | `git diff --check`; check changed relative links, headings, script names and dated claims against their sources | The edited documentation is consistent; no application behaviour was exercised |
| Logic, service, component or route handler | `npm test -- path/to/file.test.ts` using the affected existing test file; `npm test` for the full suite | The cases covered by those tests; many replace Auth, Prisma or providers |
| Operational scripts | `npm run test:scripts` | Script tests, with the dependencies described in each test |
| Interactive UI, focus, responsive layout or dialogs | `npm run test:browser` | Real components in Chromium/WebKit fixture browsers, with synthetic requests; it does not start Next.js |
| Cookies, routing, persistence or a whole student journey | Follow the [harness setup](./docs/testing/REAL_NEXT_E2E_HARNESS.md#local-execution), then `npm run test:e2e -- student-journeys.spec.ts` or the relevant spec | The built Next.js app and disposable database work together; external providers are faked |
| Migrations, grants or database isolation | Follow the [database gate setup](./docs/testing/DATABASE_MIGRATIONS_ROLES_RLS.md) | Actual disposable database checks, with the roles and limitations stated in that guide |
| Email delivery, physical-device behaviour or a release | [Deferred staging checks](#deferred-staging-checks) and the [promotion procedure](./docs/DEPLOYMENT.md#continuous-integration-and-promotion) | Evidence for the exact deployed candidate and tested provider/device |

For the fixture browser suite, install its browsers once with
`npx --no-install playwright install chromium webkit`. It starts its own server
on port 3105; the real Next.js E2E harness uses port 3200. Neither uses the
ordinary development server on port 3000. Stop your own conflicting test server
or coordinate with its owner before rerunning a suite.

For application changes, the common static/build checks are:

```bash
npm run verify:node-runtime
npm run lint
npx --no-install next typegen
npx --no-install tsc --noEmit --pretty false
npm run build
git diff --check
```

Generate the Next.js route types before TypeScript on a fresh checkout. Run
builds with the intended development or isolated test configuration. The
[CI workflow](./.github/workflows/ci.yml) additionally enforces dependency,
test-policy, coverage, browser and database-backed journey checks. Report
exactly what ran; an isolated test pass does not close live acceptance.

## Dependency Notes

- Treat `package-lock.json` as the deployable dependency record. Review
  Dependabot and `npm audit` results, then run the full test, lint, and production
  build checks before dependency deployments. Do not deploy with an unresolved
  critical/high advisory affecting the production runtime.
- Use the exact Node.js version declared by `package.json` and `.nvmrc`; CI and
  Railway builds must use that same runtime contract. The current baseline is
  Node.js 24.24.0. CI reads `.nvmrc`. When updating Node, refresh `.nvmrc`,
  the engine in both npm manifests and every Node image pin in the
  [web, job and speech builds](docs/DEPLOYMENT.md#railway-container-builds).
  Run `npm run verify:node-runtime` and the script tests before opening a PR.
- The production dependency release at commit `69bb2bbc` passed locked install,
  provenance checks, the fail-closed dependency audit, application and script
  tests, 210 isolated browser checks, production build, protected staging, and
  live production health/header verification. GitHub showed no open Dependabot
  security alerts after release.
- GitHub withdrew the earlier `picomatch` advisory on 18 November 2026. Its
  temporary exception and special-case tests have been removed; the audit gate
  now blocks every current moderate-or-higher finding without package-specific
  allowances.
- Tailwind 4 and Prisma 7 are intentionally not routine dependency bumps.
  Tailwind requires a visual/build migration; Prisma requires the CLI and
  client to move together with generator, driver, pooling, migration, staging,
  and rollback validation. Keep the current matched versions until those
  dedicated migrations are approved.

## Environment

Use [`.env.example`](./.env.example) as the configuration schema. Its values are
placeholders or development examples, not production recommendations. Store real
values in the deployment secret manager and keep production limits, internal
addresses, alert routing, and access lists in the restricted operations record.
Use the [environment and provider map](./docs/MAINTAINER_REFERENCE.md#environment-and-provider-ownership)
to identify the owner and service for a setting.

The app expects environment variables for:

- Supabase URL and publishable key (a valid legacy anon key is supported where configured)
- database connection strings
- OpenAI API key
- Stage 1 AI chat config:
  - `AI_CHAT_PROVIDER=openai`
  - `AI_CHAT_MODEL=gpt-4o-mini`
- Production ungrounded chatbot config:
  - `AI_GROUNDED_CHAT_ENABLED=false`
  - `AI_GROUNDING_PIPELINE=legacy`
  - Do not market this mode as resource-grounded, citation-backed, or guaranteed WAEC-source-backed. It is the persistent general chatbot.
- Stage 3 embedding config:
  - `AI_EMBEDDING_PROVIDER=openai`
  - `AI_EMBEDDING_MODEL=text-embedding-3-small`
  - `AI_EMBEDDING_DIMENSIONS=1536`
  - `AI_EMBEDDING_VERSION=1`
- payment provider secrets
- optional cron secret for recommendation generation
- CAPTCHA frontend config when Supabase Auth CAPTCHA is enabled:
  - `NEXT_PUBLIC_CAPTCHA_PROVIDER=hcaptcha` or `NEXT_PUBLIC_CAPTCHA_PROVIDER=turnstile`
  - `NEXT_PUBLIC_CAPTCHA_SITE_KEY=...`
- production application origin and optional additional CSRF origins:
  - `APP_ORIGIN=https://app.example.com`
  - `CSRF_TRUSTED_ORIGINS=`
- password-reset account, shared-network, and global abuse limits;
- private malware scanning and document reconstruction settings;
- AI usage budgets and provider timeouts; and
- security-reporting and scheduled-job settings.

Only `NEXT_PUBLIC_*` values are intended for browser delivery, and they must
never contain a secret. Never paste a real environment export into an issue,
README, screenshot, or commit.

## Recommended Docs

- [`MAINTAINER_REFERENCE.md`](./docs/MAINTAINER_REFERENCE.md): command inventory, provider ownership, recovery and release checkpoints
- [`SECURITY.md`](./SECURITY.md): vulnerability reporting and public-repository safety
- [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md): public-safe deployment process and release gates
- [`docs/DEPLOYMENT_SECURITY_CHANGE_PROCESS.md`](./docs/DEPLOYMENT_SECURITY_CHANGE_PROCESS.md): required process for changing deployment, security, infrastructure, providers, configuration, and recovery controls
- [`docs/DEPLOYMENT_SECURITY_FIX_HISTORY.md`](./docs/DEPLOYMENT_SECURITY_FIX_HISTORY.md): public-safe record of deployment/security bugs, fixes, verification and open follow-up
- [`docs/RAILWAY_SECURITY_OPERATIONS.md`](./docs/RAILWAY_SECURITY_OPERATIONS.md): public-safe Railway operating standard
- [`docs/BETA_READINESS.md`](./docs/BETA_READINESS.md): public-safe beta gates
- [`docs/testing/README.md`](./docs/testing/README.md): testing programme, branch workflow, environment rules and evidence standard
- [`docs/testing/TESTING_ROADMAP.md`](./docs/testing/TESTING_ROADMAP.md): repository-backed test inventory, gaps, priorities and acceptance gates
- [`CODEBASE_BREAKDOWN.md`](./CODEBASE_BREAKDOWN.md): broad codebase map
- [`docs/WEBSITE_GUIDE.md`](./docs/WEBSITE_GUIDE.md): path-by-path app walkthrough
- [`docs/UI_COLOUR_GUIDE.md`](./docs/UI_COLOUR_GUIDE.md): complete source-backed colour inventory, predominant uses and purposes
- [`docs/FRONTEND_CHANGE_PROCESS.md`](./docs/FRONTEND_CHANGE_PROCESS.md): process for frontend changes, regression checks, documentation and staging-first handoff
- [`docs/FRONTEND_BUG_AND_FIX_HISTORY.md`](./docs/FRONTEND_BUG_AND_FIX_HISTORY.md): frontend bugs, UX corrections, evidence and unresolved reports
- [`docs/DMCTN_UI_TASTE_GATE.md`](./docs/DMCTN_UI_TASTE_GATE.md): Study Buddy responsive, accessibility and UI-state checklist
- [`docs/QUY_TRINH_CURSOR.md`](./docs/QUY_TRINH_CURSOR.md): scoped frontend contributor workflow and prompt template
- [`docs/PERFORMANCE_AND_LOW_DATA_RULEBOOK.md`](./docs/PERFORMANCE_AND_LOW_DATA_RULEBOOK.md): mandatory performance, bandwidth, low-data, and resilience rules for future LLM/code changes
- [`docs/AI_CHAT_STAGE_1_MIGRATION.md`](./docs/AI_CHAT_STAGE_1_MIGRATION.md): persistent chat migration, lifecycle, retry, and rollback notes
- [`docs/AI_CONTINUATION.md`](./docs/AI_CONTINUATION.md): current public-safe AI checkpoint, next decision, and safe resume steps
- [`docs/AI_BUG_AND_FIX_HISTORY.md`](./docs/AI_BUG_AND_FIX_HISTORY.md): public-safe AI issue history, fixes and open validation gaps
- [`docs/AI_CHANGE_PROCESS.md`](./docs/AI_CHANGE_PROCESS.md): required process for changing AI behavior, providers, resources, evaluation or release claims
- [`docs/RESOURCE_INGESTION_STAGE_2.md`](./docs/RESOURCE_INGESTION_STAGE_2.md): resource ingestion, extraction, approval, and migration notes
- [`docs/RESOURCE_RETRIEVAL_STAGE_3.md`](./docs/RESOURCE_RETRIEVAL_STAGE_3.md): retrieval, embeddings, evaluation, activation, and rollback notes
- [`AI_FEATURES_GUIDE.md`](./AI_FEATURES_GUIDE.md): learner-facing chat, maths rendering, marking and review behaviour
- [`app/api/v1/README.md`](./app/api/v1/README.md): API contracts
