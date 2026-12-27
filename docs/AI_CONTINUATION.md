# AI continuation checkpoint

Grounded tutor status checked: 26 December 2026. **DO_NOT_ENABLE** grounded chat.
Speech source comparison: 26 December 2026.

This is the public-safe entry point for someone resuming AI work without the
earlier conversation. It is a dated handoff, not a live approval or a substitute
for the restricted company evaluation record. Check the current branch, open
PRs, and that record before acting.

## What works now

| Area | Current boundary | Start here |
| --- | --- | --- |
| Learner `/chat` | Saved, general AI conversations; answers are not verified against Study Buddy resources | [AI experience guide](../AI_FEATURES_GUIDE.md) and [Stage 1 notes](AI_CHAT_STAGE_1_MIGRATION.md) |
| Learning resources | Private ingestion and approval services; not a public upload dashboard | [Stage 2 notes](RESOURCE_INGESTION_STAGE_2.md) |
| Resource search | Internal retrieval infrastructure; not an independent learner feature | [Stage 3 notes](RESOURCE_RETRIEVAL_STAGE_3.md) |
| Grounded TEACH | Implemented behind a disabled flag; Stage 4.1 capability work is for evaluation, not normal `/chat` traffic | [Stage 4 guide](GROUNDED_CHAT_STAGE_4.md) |
| HINT, SOLVE, MARK | Not part of the current grounded release | [Stage 4 guide](GROUNDED_CHAT_STAGE_4.md) |

Code existing in a branch does not prove that it was deployed, evaluated on the
same revision, or approved for learners. Keep `AI_GROUNDED_CHAT_ENABLED=false`;
the normal deployed pipeline remains `legacy`. Do not describe general chat as
resource-grounded or citation-backed.

## Read-aloud handoff

Both `staging` at `e11807a` and `main` at `d6f6560` include the private speech
queue, progressive playback and opening preparation. PR #151 brought read-aloud
to `main`. To check a running environment, use the [release verification steps](../scripts/speech/README.md#release-verification).
The [speech guide](../scripts/speech/README.md)
covers Kokoro assets, British and American English voices, legacy preference
mapping and the paired web and worker rollout.

1. Match the feature candidate to the test record and check staging's current
   web and worker revisions.
2. Exercise both voice settings in the [disposable harness](testing/REAL_NEXT_E2E_HARNESS.md#local-execution).
   By default, its synthetic audio checks the queue and playback, not pronunciation.
   For listening checks, [provision the actual voices](../scripts/speech/README.md#local-verification)
   and compare both with synthetic replies including Nigerian place names, prices and maths.
3. Follow the speech guide and [migration runbook](DEPLOYMENT.md#database-changes)
   when changing the queue. Verify the database default and job constraint
   before changing the web and worker deployments.
4. On protected staging, check both voices, cancellation, stored preferences
   and cached playback. Verify that preparation alone never plays audio.
   Record the tested revisions, timing and listening results privately.

## Current Stage 4.1 checkpoint

Previously accepted project reviews record failed, permanently consumed
synthetic holdouts through v8 and a failed database-backed property campaign.
A later, separate provider-free diagnostic reproduced unresolved safety and
false-refusal findings; its final required-field adjudication was
**inconclusive**, not an acceptance pass. That diagnostic did not rerun the
original campaign or call a real model. Some automated report labels and later
manual adjudications differ; the restricted record must be read in full before
using either as evidence.

The isolated diagnostic branch, its frozen case suite, and its saved artifacts
are **not in this checkout**. Do not assume that a passing test here, a local
report, or a commit from another Git object store describes the same candidate.
The exact candidate identity, artifact manifest, case-level findings, and
approvals are held in the restricted company tracker, not this public repo.

## Independent engineering candidate

The local integration sequence starts at staging snapshot `9dab6c1`, then
`fix/ai-calculation-readiness` (`09919f5`), `fix/ai-formula-contract`
(`dd3ce28`), `fix/ai-formula-scope` (`7962be4`),
`fix/ai-answer-key-scope` (`263b640`) and `fix/ai-formula-terms` (`1753456`).
The follow-up stack continues with `fix/ai-calculation-integrity` (`52d4478`),
`fix/ai-evidence-boundaries` (`a3730ae`) and `fix/ai-formula-bindings`
(tested revision `18febbd`).
Each depends on the preceding branch.
See [offline checks](GROUNDED_CHAT_STAGE_4.md#offline-integration-checks).
These are independent fixes tested on synthetic inputs. They do not recreate
the missing tracing checkout or establish a pass on the original cases.
Reconcile the current candidate with the restricted record before any
shared-environment work. The scoped AI changes were promoted with grounding
disabled through staging PR #159 and production PR #160. This does not
mean the entire source branch was deployed.

### Latest offline candidate

The identity fixes start at main `83d4760` and run through `5479bc7`.
See the [issue register](AI_BUG_AND_FIX_HISTORY.md#identity-review-26-december-2026)
and [identity checks](GROUNDED_CHAT_STAGE_4.md#identity-review).
The dependent work continues through capability chat integration (`436e745`),
retry integrity (`72850ee`), current citation access (`04e9451`) and embedding
identity (`ba60d7a`). The citation navigation branch pointed to that same tip.

The staging integration at `8512c5c` combines that stack with the existing
staging changes. Its AI and retrieval implementations match `ba60d7a`.
Check the release PR and active Railway revision before inferring deployment.
The engineering review used synthetic examples, fake providers and an
isolated PostgreSQL database with pgvector. It covered paper and subpart
selection, contradictory evidence, calculations, search, citation ownership,
withdrawal, replay and retired indexes. It did not use a real model or rerun
a holdout. Grounded chat remains **DO_NOT_ENABLE**.

PR #163 merged at `ad7b807` with grounding disabled. A separate
[bounded synthetic diagnostic](GROUNDED_CHAT_STAGE_4.md#staging-integration-check-26-december-2026)
on that revision found incomplete answers and false refusals. The
`fix/ai-formula-completeness` branch addresses AI-061 through AI-070.
Independent review of `cd77872` found four regressions (6/10). The reviewer
confirmed 10/10 at `af4e31d8` but found six further failures in 14 additional
checks. The reviewer confirmed all 24 at `27d56780` and found six further
failures (22/28). The [formula identity changes](GROUNDED_CHAT_STAGE_4.md#formula-symbol-identity)
at `ff30ee96` reject unsupported operations and keep area separate from its
unit. The engineer replayed the unchanged saved-message checks on isolated
PostgreSQL with fake providers: 10/10, 14/14 and 28/28.

PR #165 merged at `a9dd86e3` after independent review confirmed all 52
cases. Of 32 additional cases, 31 passed. One existing middle-dot formula
failed locally before generation. The `fix/ai-formula-middle-dot` revision
`42283be0` addresses AI-071. An isolated engineering replay passed 10/10,
14/14, 28/28 and 32/32. Only the affected saved reply changed.

Next: obtain the restricted PR #165 formula replay bundle from the workstream
owner. Independently replay all four groups on the fix branch and inspect the
reloaded formula, citation and incorrect-operator refusals. Renew Cloudflare
Access through the normal sign-in flow for the protected staging browser
check; the prior session expired. Before release, verify the exact
integration revision with the
[offline checks](GROUNDED_CHAT_STAGE_4.md#offline-integration-checks).
Obtain separate approval for a fresh, bounded live-model check. The
original results still stand and normal learner chat remains general.

## How to resume safely

1. Run `git status --short --branch` and `git log -1 --oneline`. Preserve any
   existing changes. Read this page, the [Stage 4 guide](GROUNDED_CHAT_STAGE_4.md),
   [AI change process](AI_CHANGE_PROCESS.md), and [AI issue history](AI_BUG_AND_FIX_HISTORY.md).
2. Ask the AI workstream owner for the current restricted record: the approved
   task, candidate branch/commit/tree, behavior and fixture identities, saved
   result, reviewer decision, and stop conditions. Verify that the candidate
   and evidence are accessible and match before running anything. If they are
   unavailable or disagree, stop and report the gap; do not reconstruct a pass.
3. The first independent AI review requested changes. The initial isolated
   check stopped on misleading arithmetic. After corrections a new local
   check passed 48/48 with synthetic documents and fake providers. See
   [what was tested](GROUNDED_CHAT_STAGE_4.md#post-review-engineering-check).
   The later identity review led to additional corrections and an independent
   synthetic recheck. The 48-case result is for the earlier code only.
   Use the latest integration checkpoint above for the next action.
   Repeat the isolated database checks on any changed candidate.
   Preserve the earlier environment and rejected examples. This is not the
   missing historical diagnostic or acceptance of real model answers.
4. Only a separately approved protocol may authorize database or real-provider
   evaluation. Freeze the exact candidate and synthetic inputs first. Never
   rerun a consumed holdout as fresh acceptance, reuse real student data, or
   prepare another holdout merely because a disclosed suite passes.
5. Record the result and next unfinished step in the restricted tracker; update
   the public-safe status in this page and the [Stage 4 guide](GROUNDED_CHAT_STAGE_4.md).
   Follow the normal [deployment process](DEPLOYMENT.md) only after every
   applicable quality, privacy, security, and explicit enablement gate passes.

If you do not have the restricted record or an explicit task approval, you can
still work on independently scoped general-chat tests or documentation. You
cannot safely continue Stage 4.1 validation or turn on grounded chat.

## What counts as done

Stage 4.1 is **not** done when code compiles or disclosed cases pass. Completion
requires an approved, reproducible candidate; resolved evidence policy;
provider-free and database-backed regression evidence; bounded real-provider
and human educational review where authorized; fresh one-shot acceptance; and
an explicit release decision. Keep the historical failed and inconclusive
results intact. See the [testing roadmap](testing/TESTING_ROADMAP.md) for the
broader programme. No result currently documented here authorizes enablement.

This public page intentionally omits private prompts, answer keys, document
contents, credentials, environment identifiers, detailed failure recipes, and
operational evidence. Store those only in the restricted systems.
