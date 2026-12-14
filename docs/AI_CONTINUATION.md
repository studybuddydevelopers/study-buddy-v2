# AI continuation checkpoint

Status checked: 11 December 2026. **DO_NOT_ENABLE** grounded chat.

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

## Nigerian read-aloud handoff

Checked on 13 December 2026. PR #99 merged the voice source, tests and migration
into protected staging at `b2702f9`. PR #102 adds background processing after
a Linux benchmark showed that longer replies can outlast a web request. Keep
read-aloud disabled until the separate staging worker and playback are verified. Use the
[speech guide](../scripts/speech/README.md) for setup and test commands. Keep
the local model cache and generated audio outside Git.

The supplied handover reports a passing run against disposable PostgreSQL and
the Mac's local speech runtime. That run generated WAVs for **Jude** and
**Idera**, exercised browser and server cache reuse, and confirmed the saved
voice preference after refresh. The `20261211090000_chat_voice` migration adds
`UserSettings.chatVoice` with Jude as the default. Staging Supabase has this
migration. Verify the chosen database's status before any future apply.
Human listening review is open.
The selected scope is general Nigerian English with two voices. Community
accent experiments remain deferred.

The voice branch's `.gitignore` keeps the local `output/nigerian-voices/`
collection out of Git. It still exists on the
original Mac, but will not travel with the source: it contains the runtime,
models, environments, samples and prototype materials. Obtain the assets
through the task owner and consult the setup notes; ignoring them does not
provision another machine.

1. **Locate the feature candidate.** Use the feature branch and match its commit
   to the test evidence before relying on the results. Ask the previous operator
   for the runtime artifact and its provenance if the local collection is
   unavailable. Install the speech runtime separately from the npm dependencies.
2. **Continue locally while staging is blocked.** Use the fixture browser test
   for playback controls when model assets are unavailable. On a host with
   the assets, use disposable PostgreSQL and the real speech E2E test. Get a
   listener to compare both generated clips with their source text, including
   missed words, numbers and maths. Record results privately.
3. **Prepare a staging playback trial.** Verify the intended staging service
   and deployment through the private deployment record. Provision and
   smoke-test the private Linux worker before enabling read-aloud. Apply
   `20261214090000_queue_chat_speech` to the verified staging database first.
   The default E2E job uses synthetic audio and a provisioned runner can use
   the real model. See the [speech test commands](../scripts/speech/README.md#local-verification)
   and the [migration runbook](DEPLOYMENT.md#database-changes).
4. **Verify the feature on staging.** Use a disposable account to play both
   voices from a completed chat response and confirm the preference survives
   refresh. Check cold and cached playback and validate wording, numbers, and
   longer answers with a human listener. Record the deployed revision and
   separate approval before any production release.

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

## How to resume safely

1. Run `git status --short --branch` and `git log -1 --oneline`. Preserve any
   existing changes. Read this page, the [Stage 4 guide](GROUNDED_CHAT_STAGE_4.md),
   [AI change process](AI_CHANGE_PROCESS.md), and [AI issue history](AI_BUG_AND_FIX_HISTORY.md).
2. Ask the AI workstream owner for the current restricted record: the approved
   task, candidate branch/commit/tree, behavior and fixture identities, saved
   result, reviewer decision, and stop conditions. Verify that the candidate
   and evidence are accessible and match before running anything. If they are
   unavailable or disagree, stop and report the gap; do not reconstruct a pass.
3. The next **decision**, not an already authorized code change, is the
   evidence-authority and formula-scoping policy for the unresolved diagnostic.
   After that decision, the owner may approve a bounded correction and its
   provider-free regression checks. Preserve both refusal and supported-answer
   controls. Do not infer the policy from one synthetic fixture.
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
