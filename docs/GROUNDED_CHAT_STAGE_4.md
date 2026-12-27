# Grounded Chat Stage 4

Public status checked: 11 December 2026.

Status: **DO_NOT_ENABLE**. This document describes implemented code, not an
approved student-facing feature. The persistent general chatbot remains the
supported `/chat` experience. Do not market its answers as grounded in Study
Buddy resources or as carrying verified citations.

## What Exists

- Stage 4 adds a feature-gated TEACH path to the existing persistent chat
  lifecycle. The user message and empty pending assistant message are committed
  before generation; the result is saved in a separate transaction.
- The legacy grounded path retrieves only eligible approved, processed,
  active-version resource chunks. It can refuse when evidence is insufficient
  and validates structured output and server-assigned citation references.
- `AiGroundingAttempt` records bounded attempt metadata. `AiMessageCitation`
  links an accepted assistant response to authorised evidence. Citation
  previews are authenticated, ownership-checked, and bounded; original private
  files and storage locations are not returned.
- Stage 4.1 adds a capability-based pipeline for development evaluation. It
  extracts request requirements and evidence capabilities, decides whether the
  whole request can be answered, and uses a narrower output validator. Opted-in
  development chat can now test it through the same message, retry, and
  citation storage path. Production selection stays legacy. Grounded chat
  remains disabled; neither request bodies nor clients select a pipeline.

For an isolated development check use the [chat service tests](../lib/ai/chats/chat-service.test.ts)
with fake providers. In capability mode, unclassified questions cannot search
the corpus and titles are local. Only validated source mappings cross into
the existing persistence contract; evaluator diagnostics are not chat records.
Keep the pipeline fingerprint separate from the application revision and
record both when checking the integration. The evaluator never inherits the
chat service's development selection.

No HINT, SOLVE, or MARK tutor mode, unrestricted web search, or unrestricted
model-memory fallback is part of this release.

## Deployment State

Keep these settings in deployed environments:

```env
AI_GROUNDED_CHAT_ENABLED=false
AI_GROUNDING_PIPELINE=legacy
```

`AI_CHAT_PROVIDER` and `AI_CHAT_MODEL` configure general chat generation.
`AI_EMBEDDING_PROVIDER`, `AI_EMBEDDING_MODEL`, `AI_EMBEDDING_DIMENSIONS`, and
`AI_EMBEDDING_VERSION` configure internal embedding workflows. The current
vector column is sized for 1,536 dimensions. Changing the embedding model or
dimensions needs a controlled migration and re-indexing; changing environment
variables alone is not sufficient. Keep provider credentials server-side.

## Validation State

Disclosed suites and synthetic manual reviews have produced useful development
evidence, but they are not a substitute for fresh holdout and live-database
validation. Historical holdouts through v8 are consumed; v8 failed. Do not
repeat consumed splits as fresh acceptance runs or tune against them.
Previously accepted project reviews also record a **failed** Stage 4.1
database-backed property campaign. A later isolated, provider-free diagnostic
reproduced unresolved safety and false-refusal findings, but its final
required-field adjudication was **inconclusive**. Neither is a passing gate for
this checkout or a reason to enable the feature. The diagnostic source and
case-level artifacts are not part of this branch; verify candidate identity
and the restricted record before drawing conclusions from them. See the
[AI continuation checkpoint](AI_CONTINUATION.md) for the next decision and
safe resume steps.

The implementation must remain disabled until the relevant development,
adversarial, manual-quality, database-backed, and fresh-holdout gates pass and
an explicit enablement decision is made. Passing code checks or an isolated
schema audit does not satisfy those gates. Preserve historical reports and
one-shot records; do not overwrite them. Use synthetic, authorised material
for evaluations, never real student chats or unapproved documents.

The evaluation harness lives under `lib/ai/grounding/evaluation/` and is
disabled in production. Separate database diagnostics and their runner live
outside this checkout, not in the deployed application. Evaluation commands can
write to the configured database and, with real providers, incur cost; they
must be run only under an approved, bounded protocol against an approved
target. This public guide intentionally does not contain instructions for
rerunning consumed holdouts.

## Offline integration checks

On 26 December 2026 the evaluation-only calculation changes were reconciled
with staging at `9dab6c1`. The [readiness check](../lib/ai/grounding/calculation/calculation-readiness.ts)
verifies the calculation plan before generation. Missing authorised inputs
or methods must not be treated as successful answers, and an internal plan
error is distinct from insufficient evidence. The supporting evidence must
cover the operands and steps used, not just the result.

The calculation integration passed 958 targeted offline tests and TypeScript.
Lint reported two pre-existing unused helpers. These checks do not reproduce
the private diagnostic, exercise a paid model or change the release decision.

The formula integration on top of that work restores the reviewed contract
from `2db6e42`. The provider selects server-issued formula and facet IDs;
the server renders the expression, symbol meanings, units, conditions and
source references. [Contract tests](../lib/ai/grounding/pv8-4-authoritative-formula.test.ts)
check that missing or invented fields do not become facts. The combined
candidate passed 1,683 offline tests and TypeScript. It retains the newer
staging provider adapter and is not the historical evaluation candidate.

The subsequent formula-scope candidate keeps qualifiers, output bindings and
the expression's operators when matching questions to evidence. A definition
from a different formula is not a substitute for a missing symbol meaning.
It distinguishes a method explanation from a request for a numeric result.
The combined candidate passed 1,027 focused and 1,704 repository tests with
two workers, plus TypeScript. This is independent offline regression evidence,
not a rerun of the historical campaign. See [AI-040](AI_BUG_AND_FIX_HISTORY.md).

## Answer-key boundary

The capability candidate separates question-specific material from lesson
evidence before selection. The active request must identify the question;
a topic title is not a request. A paper year, when specified, and a lettered
subpart must match. Ambiguous or unmatched keys cannot supply a lesson.

General resource approval does not confer authority to contradict another
lesson. A separately reviewed formula from an unrequested key may block an
incompatible answer in the same scope, but cannot support an answer or
receive a citation. The review is specific to the approved content version
and expression. The [scope policy](../lib/ai/grounding/pipelines/answer-key-scope.ts)
accepts reviews only from trusted server configuration. There is no production
review feed, and the default has no such reviews. Do not infer authority
from a prompt, text inside a document or an upload approval.

On the combined candidate, 1,725 offline tests passed with two workers.
TypeScript and the production build passed. Lint retained two existing
unused-helper warnings.
The candidate fingerprint now includes the shared evidence selector and
question-scope module. Freeze review inputs separately for any approved run.
This does not change the legacy chat path or authorize grounded answers.

## Formula presentation

A separate synthetic check on `263b640` found that some correctly scoped
answers repeated a word as its own definition. The follow-up changes only
how validated equations are displayed. Keep the formula contract intact:
removing fields before validation can hide missing variable meanings.
The revised renderer was checked against the saved formula outputs without
regenerating answers. All 1,729 local tests, TypeScript and the production
build passed; lint reported the same two unused helpers.

## Post-review engineering check

An independent AI review requested changes on `1753456`. The first isolated
check stopped because a displayed calculation lost its grouping. Keep that
failure separate from the subsequent [corrections](AI_BUG_AND_FIX_HISTORY.md)
to arithmetic, evidence scope and formula bindings.

On `18febbd`, 1,063 grounding and retrieval tests passed together. The full
suite passed 1,766 tests serially. TypeScript and production build passed;
lint retained two existing warnings. A fresh isolated PostgreSQL check passed
48/48 (24 answers, 24 expected refusals) with verified rollback. It used
real keyword and vector queries but synthetic documents, fake embeddings
and fake chat. Two insertion orders changed selected order in only two of
24 pairs. This is not evidence of general order independence or live model
quality. Keep grounding disabled pending further review and acceptance.

## Identity review

On 26 December 2026, the follow-up evaluation candidate `5479bc7` passed
1,807 offline tests in 140 files, TypeScript and the production build.
Lint retained the two existing unused-helper warnings. The original review
examples were checked with synthetic inputs. A separate AI reviewer verified
the follow-up corrections, not the quality of real model answers.

- An explicit formula identity limits which definitions can be selected.
  Requested meanings need their own evidence. Calculations check displayed
  values against executed steps before returning an answer.
- Lesson searches restrict source types. Question searches preserve distinct
  sources until paper and subpart checks. Multiple plausible papers require
  clarification. These checks operate on the retrieved candidates; they
  cannot establish uniqueness across the entire corpus.
- Eligible conflicts can veto an answer even outside the generation budget.
  Only budgeted evidence can support an answer. This is not proof that all
  contradictory material will be retrieved or recognized.

### Staging integration check, 26 December 2026

PR #163 merged the reviewed stack at `ad7b807`. The engineering review
included isolated database checks. A separate bounded diagnostic on that
revision used synthetic lessons, local PostgreSQL with the application
migrations and real model adapters. All expected refusals were safe, but
some supported requests were declined or only partly answered. This is
not release acceptance or a test through a deployed learner session.

The [issue register](AI_BUG_AND_FIX_HISTORY.md#grounded-answers-and-model-quality)
tracks the follow-up corrections (AI-061 through AI-071). The revised
formula branch passed 10/10 saved-message checks on disposable PostgreSQL
with fake providers, compared with 6/10 on the first submission and 8/10
on staging. Named units require individual support. A formula can include
its own symbol definitions, but the single-formula answer format declines
independent tasks together rather than saving a partial reply.

Independent review of `af4e31d8` confirmed the original ten cases but only
8/14 new cases passed. Independent review of `27d56780` confirmed both sets
(10/10 and 14/14) but found six failures across 28 additional checks.
The engineer reproduced 22/28, then replayed all three unchanged groups on
`ff30ee96` with disposable PostgreSQL and fake providers: 10/10, 14/14 and
28/28. PR #165 independently confirmed these 52 cases and passed 31 of
32 additional cases. It merged to staging at `a9dd86e3` with grounding off.
The remaining example concerned multiplication notation (AI-071), not a
live model response. See the [continuation checkpoint](AI_CONTINUATION.md#latest-offline-candidate).

### Formula symbol identity

The capability pipeline keeps the original notation separate from meaning.
For example, in a mechanics lesson, `F = ma` and `F = m x a` identify
`physics.mechanics.newtons_second_law`. The variable `a` identifies
`physics.mechanics.acceleration`, even though it is also an English article.
The server still gives the model a temporary formula reference, not the
authority to supply a definition, choose a unit or change the equation.

The [resolver](../lib/ai/grounding/formula-symbols.ts) uses a bounded set of
equation signatures and topic contexts plus local declarations. A letter
alone is not a universal alias. The same symbol can have different meanings
in separate lessons, and different letter cases can coexist. Subject and
topic IDs still restrict eligible evidence; broad subject names alone do not
exclude applied examples. Unknown notation requires explicit evidence.
Missing or contradictory requested information must not produce a partial
answer. This does not introduce a new retrieval index or a complete syllabus
dictionary. Cover new identities with positive, ambiguous, missing-evidence
and wrong-scope examples, and keep the behavior manifest current.

For known binary relations, the resolver checks the output, both input
quantities and the operation together. Products allow reversed factors;
quotients preserve numerator and denominator. Definitions and units cannot
authorize an incompatible operation. This is not a general equation solver:
different input quantities can describe a different valid relation.
In `P = F / A`, the quantity in "area in m²" is area. The measurement stays
attached to that quantity and remains `m²` in the answer. Missing requested
units and conflicting definitions still require refusal.

For a product such as `F = a · m`, normalize the operator before checking
the equation and constructing the formula contract. The middle dot and the
mathematical dot operator represent multiplication between operands, not a
decimal point. Preserve the source expression separately so the saved answer
shows the lesson's notation. Test retrieval of that answer and its citation,
not just the intermediate formula identity.

Independent re-review and live validation are separate. A live result on
the parent revision does not validate the fixes. Keep the legacy default
and grounded chat disabled. See the
[continuation checkpoint](AI_CONTINUATION.md#latest-offline-candidate).

## Boundaries And Operations

- Stage 1 general chat is persistent and provider-neutral, but not
  resource-grounded. See [AI chat migration](AI_CHAT_STAGE_1_MIGRATION.md).
- Stage 2 resource ingestion is internal-only and stores files privately.
  Approval and processing are separate. See [resource ingestion](RESOURCE_INGESTION_STAGE_2.md).
- Stage 3 retrieval uses approved active chunks and a versioned embedding
  configuration. It is not independently student-facing. See
  [resource retrieval](RESOURCE_RETRIEVAL_STAGE_3.md).
- AI routes require normal application authentication and ownership checks.
  Internal evaluation is not an alternative student access path.
- Human review must check whether cited evidence actually supports each
  answer, not merely whether citation identifiers are syntactically valid.

If grounded behavior appears unexpectedly, disable it using the feature flag
and investigate before resuming. Do not drop Stage 1 chats, resource tables,
embeddings, or citation history as a first-line rollback. Database rollback,
if ever needed, requires a reviewed migration and retention plan.
