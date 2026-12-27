# AI Bug and Fix History

Updated 21 December 2026. Older entries retain their recorded verification scope. This is a public-safe record of
AI-related defects and corrections found in the
tracked history of this checkout, plus
previously accepted review outcomes supplied for this project. Related commits
are grouped into incidents; this is not a claim that every past chat, test run,
or unrecorded report has been recovered. A commit or unit test proves source
history, not that a deployed environment was retested. The detailed historical
review artifacts are not all checked into this branch.

## Written mock exam starts · 21 December 2026

The credit reservation, attempt and answers used separate writes. A failed
answer write could leave an incomplete attempt and a deducted balance.
The [start route](../app/api/v1/mock-exams/start/route.ts) now commits these
together. The rollback test also exposed raw database diagnostics in server
logs. The route now handles transaction failure with a fixed event and a
non-cacheable error message. A pending start disables every template until the
request and navigation settle. Intentional new starts still cost five credits.
A lost response after commit remains ambiguous, so the client never retries
a start automatically.

The [lifecycle tests](../app/api/v1/mock-exams/written-paper-lifecycle.e2e.test.ts)
cover answer order and repeat charges. The [student journeys](../tests/e2e/student-journeys.spec.ts)
exercise rollback and concurrent starts using disposable PostgreSQL data.

## How to read this register

- **Fixed in HEAD:** the cited correction is reachable from this branch's
  `HEAD`. Live behavior still needs release verification.
- **Other branch:** the cited correction is tracked in Git but is not in this
  branch's `HEAD`; do not treat it as deployed or inherited here.
- **Open:** the reported behavior or validation gap lacks a completed acceptance
  result for the current candidate.
- **Historical limitation:** a product capability was added, rather than a
  proven regression being repaired.

Commit IDs are local Git evidence (`git show <id>`). Test links identify
regression coverage, not a substitute for the runtime and human-review gates.
The [deployment/security register](DEPLOYMENT_SECURITY_FIX_HISTORY.md) covers
cross-cutting security incidents; this document does not repeat private
operational evidence or instructions for reproducing abuse.
Use the [AI change process](AI_CHANGE_PROCESS.md) when adding a fix or changing
an AI release decision. The [AI continuation checkpoint](AI_CONTINUATION.md)
separates this branch's source from later, isolated validation evidence.

## Chat, access, and lifecycle

| ID | Observed problem or limitation | Correction and evidence | Status |
| --- | --- | --- | --- |
| AI-033 | General saved-chat replies had a small output allowance and discarded the provider's completion reason, so a cut-off answer could be saved as complete. | The adapter retains the reason; the service allows more output and regenerates once after a length stop. A second incomplete result fails cleanly, without storing partial text as complete. Usage is accounted for across both calls. [Adapter](../lib/ai/chat/openai-provider.test.ts) and [lifecycle tests](../lib/ai/chats/chat-service.test.ts) cover normal stop, length, filtered/unknown output and budget failure. | Implemented locally; live-provider verification pending |
| AI-034 | Learners had no tracked way to report an individual saved-chat response. | Owned-response reports, references, restricted support review and learner-visible review notes are implemented with [report tests](../lib/ai/chat-report.test.ts). [Operations](CHAT_RESPONSE_REPORTS.md) records deployment verification and remaining acceptance checks. | Migration verified on staging and production, 22 November 2026; application deployment/live acceptance unverified |
| AI-035 | Default saved-chat titles copied the first message instead of summarising its subject. | Untitled chats request a short AI topic title alongside an answer. Manual renames win; duplicate sends and answer retries do not repeat naming. Once named, later turns keep the title. Deferred naming for unclear openings is recorded in AI-036. [Lifecycle tests](../lib/ai/chats/chat-service.test.ts), [title validation](../lib/ai/chats/chat-title.test.ts) and [provider deadline checks](../lib/ai/chat/openai-provider-timeout.test.ts) cover these cases. | Implemented locally; live-provider title quality and deployment unverified |
| AI-036 | Naming immediately after a greeting could lock a conversation into an unhelpful generic title. | Greeting-only chats retain **New chat**. AI considers recent learner messages and can defer until a clear topic appears. A later message can complete naming after a deferral or failure, including after reopening; existing titles and manual renames remain stable. [Title](../lib/ai/chats/chat-title.test.ts) and [lifecycle tests](../lib/ai/chats/chat-service.test.ts) cover greetings, mixed greeting/topic messages, deferral, recovery and bounded context. | Implemented locally; synthetic-provider coverage |
| AI-037 | The report form's initial status lookup failed despite the migration being applied because the local server retained an older generated database client. | The development client cache now invalidates when the generated schema changes, and the local server was restarted. [Regression tests](../lib/prisma.test.ts) cover stale models, changed fields and ordinary hot reload. Fresh-client report lookups passed against both databases. The learner confirmed the form opened; authenticated lookup, submission and subsequent lookup returned successful responses locally. | Local signed-in lookup and submission verified; deployed application and authenticated support-review acceptance remain unverified |
| AI-001 | The original visible chat did not retain a conversation after refresh. | Stage 1 introduced persisted chats, messages, generation requests and an owned chat API (`eed49eb`); [service tests](../lib/ai/chats/chat-service.test.ts) cover the lifecycle. The separate legacy quick-chat endpoint remains stateless. | Historical limitation addressed in HEAD |
| AI-002 | Duplicate sends, pending generations and retries needed one logical user message and safe state transitions. | Transactional request creation, idempotency and conditional retry acquisition were added in Stage 1 (`eed49eb`); [tests](../lib/ai/chats/chat-service.test.ts) cover completed/pending duplicates, concurrent retries, invalid output and record ownership. | Fixed in HEAD |
| AI-003 | The client could lose the generation request reference after a failed send, making immediate retry unreliable. | Send/error responses now carry request metadata for both messages (`84d0328`); [chat service tests](../lib/ai/chats/chat-service.test.ts) and current client state handling cover retry. | Fixed in HEAD |
| AI-004 | Persisted turns could appear in the wrong order after a hard refresh. | Client ordering/state handling was corrected (`95fa0b3`), and the service supplies stable message ordering and separated timestamps (`84d0328`); [two-turn ordering test](../lib/ai/chats/chat-service.test.ts). | Fixed in HEAD |
| AI-005 | Subject/topic controls could change a conversation's classification after the first question. | The service reports started-chat state and rejects later classification changes while allowing rename (`84d0328`); [tests](../lib/ai/chats/chat-service.test.ts) cover empty and started chats. | Fixed in HEAD |
| AI-006 | Provider failures and validation codes appeared as raw-looking technical text in the chat UI. | Safe, learner-facing failure copy and clearer error handling were added (`7f80623`, `7cf1733`); [copy tests](../components/chatFailureCopy.test.ts). | Fixed in HEAD |
| AI-007 | Test-provider behavior could be confused with a deployable chat provider. | Production resolution now rejects the fake provider (`55923d2`); [fake-provider tests](../lib/ai/chat/fake-provider.test.ts) also cover controlled failure/invalid-output behavior. | Fixed in HEAD |
| AI-008 | A stale browser authentication key configuration prevented normal review-account login. | Public-key resolution and offline configuration tests were added (`14d8c64`, `94f6e31`). Ordinary login uses a public/publishable key, not an administrator key. Live provider settings must still be verified privately. | Fixed in HEAD; live config separate |
| AI-009 | AI routes needed a consistent authenticated-user check after account-access rules evolved. | The chat and legacy AI routes were updated to the shared AI-user requirement (representative commits `48d3a6b`, `44a9076`, `0d22420`); route tests cover access checks. | Fixed in HEAD |
| AI-010 | The progress view could show zero AI threads even after a saved chat had started. | The AI activity summary counts started persistent chats alongside legacy threads (`d25bf6c`); [summary tests](../lib/progress/ai-activity.test.ts). | Fixed in HEAD |
| AI-011 | Conversation deletion/retention behavior needed to match the approved privacy controls. | Chat and related lifecycle handling, UI confirmation and tests were updated (`a980071`); see [Stage 1 notes](AI_CHAT_STAGE_1_MIGRATION.md). Current chat deletion is permanent in the live database, not the original Stage 1 soft-delete design. | Fixed in HEAD; provider/backups separate |

## Chat presentation

| ID | Observed problem | Correction and evidence | Status |
| --- | --- | --- | --- |
| AI-012 | Oversized avatars disrupted message alignment and narrow layouts. | Avatar sizing and bubble layout were constrained (`37f8a7e`, `8ed7b36`); current components are [ChatMessage](../components/ChatMessage.tsx) and [ChatMessageContainer](../components/ChatMessageContainer.tsx). | Fixed in HEAD; browser regression remains useful |
| AI-013 | Pending and failed replies were visually disconnected from the assistant turn. | Status-aware message rendering and loading presentation were improved (`740a3b7`, `8ed7b36`); failure copy is covered by [tests](../components/chatFailureCopy.test.ts). | Fixed in HEAD |
| AI-014 | Bullets, tables, code and some maths in AI answers were not rendered consistently. | Rich Markdown/KaTeX rendering and normalization were added and refined (`f265663`, `8b05be2`, `bc90a19`, `da74837`); [renderer](../components/ChatMarkdown.test.ts) and [math](../lib/markdown-math.test.ts) tests cover representative output. | Fixed in HEAD for covered formats; malformed model output remains a regression risk |
| AI-015 | Chat's page structure contained a duplicate main landmark. | The extra landmark was removed (`283bbdd`). | Fixed in HEAD |
| AI-016 | Chat table borders were hard to distinguish against white surfaces. | Table styling was adjusted (`a7e9f1c`); check desktop and mobile contrast during UI review. | Fixed in HEAD |

## Resources, retrieval, and evaluation infrastructure

| ID | Observed problem | Correction and evidence | Status |
| --- | --- | --- | --- |
| AI-017 | Some DOCX content did not extract reliably. | Extraction handling was corrected (`85742cd`); [extraction tests](../lib/resources/extraction.test.ts). Extraction quality still requires human approval before retrieval eligibility. | Fixed in HEAD for covered files |
| AI-018 | Resource metadata could record an incorrect file byte count. | Resource-service assignment was corrected (`3351092`); [resource tests](../lib/resources/resource-service.test.ts). | Fixed in HEAD |
| AI-019 | Resource approval used the wrong user identifier in a service path. | The identifier mapping was corrected (`cd2b887`); [resource tests](../lib/resources/resource-service.test.ts). | Fixed in HEAD |
| AI-020 | A retrieval SQL operator was incompatible with the intended repository query. | The repository query was corrected (`f7ed085`); [search repository tests](../lib/resources/retrieval/postgres-resource-search-repository.test.ts). | Fixed in HEAD |
| AI-021 | Evaluation splits could include resources outside the selected case scope. | Resource selection and split filtering were tightened (`7e50d89`, `c1a31d5`); [runtime runner tests](../lib/ai/grounding/evaluation/runtime-runner.test.ts). This is evaluator isolation, not a change to student chat access. | Fixed in HEAD for covered splits |
| AI-022 | Evaluation setup did not always represent valid case metadata independently from selected resources. | Metadata/topology handling was added (`8be5f39`); [runner tests](../lib/ai/grounding/evaluation/runtime-runner.test.ts) cover setup without provider calls. Historical one-shot results stay consumed. | Fixed in HEAD for covered topology |
| AI-023 | Early live-database campaign attempts were blocked by preflight/permission compatibility checks. | Separate validation branches contain runner and database-access corrections (`92ba1af`, `dfddba4`, `6bec22b`). Previously accepted reviews later recorded a completed but **failed** database-backed property campaign and an inconclusive provider-free diagnostic. Those candidate trees and detailed artifacts are **not in this branch's HEAD**. | Historical failure; no accepted passing gate |

## Grounded answers and model quality

Grounded TEACH code and the Stage 4.1 capability pipeline are development
work. `AI_GROUNDED_CHAT_ENABLED=false` and the default production pipeline is
legacy; none of the entries below authorizes source-grounded claims to users.

| ID | Observed problem | Correction and evidence | Status |
| --- | --- | --- | --- |
| AI-024 | A model could refuse despite sufficient selected evidence, or produce unsupported answer segments. | Grounded service handling and bounded repair/fail-closed tests were added (`94a95f7`, `eb0857a`); [grounding service tests](../lib/ai/chats/chat-service.test.ts). | Fixed in HEAD for covered cases; feature disabled |
| AI-025 | Related concepts, symbols and phrasing could be matched too loosely or too narrowly, causing wrong answers or false refusals. | Concept and symbol normalization were revised (`9416104`, `26df359`, `d042940`); [capability tests](../lib/ai/grounding/capability-model-refinement.test.ts) cover representative distinctions. | Improved in HEAD; fresh-holdout risk open |
| AI-026 | Multi-part/comparison requests could be answered from incomplete evidence. | Missing-side handling and scoped semantic rules were strengthened (`e5ceae7`, `2367e9e`); [answerability tests](../lib/ai/grounding/answerability/answerability-decider.test.ts). | Improved in HEAD; feature disabled |
| AI-027 | Numeric roles, units, formula symbols and method selection caused repeated false refusals or misleading calculations in development reviews. | Calculation readiness and support checks from `d099ffa` and `d655bef` are included in this candidate. See [readiness tests](../lib/ai/grounding/pv8-3-calculation-readiness.test.ts) and [evidence coverage](../lib/ai/grounding/pv8-3-support-closure.test.ts). | Offline checks only; acceptance open |
| AI-028 | Disclosed suites repeatedly looked stronger than fresh synthetic holdouts. Previously accepted project reviews record failed/consumed holdouts through v8; the detailed reports are not all in this checkout and cannot be reused as fresh acceptance evidence. | The capability redesign, broader property tests and post-v8 remediation addressed classes of false refusals and unsafe acceptance. The current [Stage 4 guide](GROUNDED_CHAT_STAGE_4.md) records the gate. No fix is accepted merely because a disclosed suite passes. | Open: **DO_NOT_ENABLE** |
| AI-029 | A provider-free test pass did not establish answer quality, citation relevance or safe behavior against changed wording. | The evaluation harness includes separate runtime, adversarial and human-review paths under [evaluation](../lib/ai/grounding/evaluation/). Historical database-backed work did not pass, and no fresh acceptance result authorizes this candidate. | Open validation gap |
| AI-038 | A separate provider-free diagnostic found unresolved conflict and supported-answer results. Its automated summary was not sufficient to close the required-field review. | The final adjudication is **inconclusive**; source, cases and detailed evidence remain outside this checkout. See the [public-safe handoff](AI_CONTINUATION.md). Independent fixes do not supersede that result. | Open; no enablement authorized |
| AI-039 | A model-supplied formula could omit or introduce details even after the server had selected supporting evidence. | The evaluation pipeline now renders from the server contract. See [formula contract tests](../lib/ai/grounding/pv8-4-authoritative-formula.test.ts) and [pipeline tests](../lib/ai/grounding/pipelines/capability-grounding-pipeline.test.ts). | Recovered from `2db6e42`; offline candidate only |
| AI-040 | Questions with shared symbols or qualified formula names could use a different expression's meaning or lose the requested scope. | Bind meanings to the relevant equation, preserve its operators, and require matching output and unit evidence. [Decision tests](../lib/ai/grounding/answerability/capability-contract.test.ts) and [pipeline tests](../lib/ai/grounding/pipelines/capability-grounding-pipeline.test.ts) cover positive, refusal and citation paths. | Offline candidate only; independent review pending |
| AI-041 | Unrelated answer material could influence lesson selection, and the reported conflicts did not always reflect the decision. | Separate [question scope and reviewed conflicts](GROUNDED_CHAT_STAGE_4.md#answer-key-boundary) before generation. The [pipeline tests](../lib/ai/grounding/pipelines/capability-grounding-pipeline.test.ts) check subject, topic, identifier, review and provider boundaries. | Offline checks only; no live review source or enablement |
| AI-042 | Word equations could repeat a term as its own definition. | Omit redundant lines from rendered equations without changing required fields or meaningful definitions. See [formula rendering tests](../lib/ai/grounding/pipelines/capability-grounding-pipeline.test.ts). | Offline presentation check passed; no live enablement |
| AI-043 | The tutor could display incorrect arithmetic steps, use an example or identifier as an operand, or cite a method outside validated support. | Preserve arithmetic grouping, bind rates and measured values to the request, and check that each method uses validated evidence. See [calculation tests](../lib/ai/grounding/calculation/deterministic-calculation-executor.test.ts). | 1,009 offline grounding tests passed. The earlier isolated check failed; no release approval. |
| AI-044 | Question-specific keys could be treated as lesson evidence, and order or shared symbols could hide or misapply conflicts. | Check paper and subpart identity across titles and content; retain contrary evidence for the capability decision; preserve mathematical distinctions during deduplication. | Synthetic boundary, order, scoped conflict and fingerprint tests. Grounded chat remains disabled. |
| AI-045 | Formula answers could swap unit meanings, mix definitions across equations, omit requested terms, or reject addition and subtraction. | Bind variables to quantities and scoped equation references, cite validated definitions, and retain additive expressions. See [formula evidence tests](../lib/ai/grounding/pipelines/capability-grounding-pipeline.test.ts). | 1,063 offline grounding and retrieval tests passed. Not release approval. |
| AI-046 | General requests for symbol meanings could import a definition from a different equation. | Resolve each symbol against the selected formula and preserve the expression's letter case. Reject incomplete symbolic explanations before generation. | Offline regression tests; no activation. |
| AI-047 | Different papers could supply the same question number or lose their identity during deduplication. | Preserve candidates for question lookups, match numbered papers and ask for clarification across ambiguous paper or year references. | Offline regression tests; no activation. |
| AI-048 | Unnumbered exam material could support general lessons. | Check source and chunk type independently of printed question numbers. Keep specific questions eligible for matching requests and reviewed keys restricted to conflict checks. | Offline regression tests; no activation. |
| AI-049 | A printed result could contradict its calculation but reach generation readiness or be attributed to a provider. | Check arithmetic during readiness, reuse the trace, reject inconsistent worked percentages and classify local failures separately. | Offline regression tests; no activation. |
| AI-050 | A contradiction could disappear when evidence was trimmed for generation. | Check eligible retrieved chunks for conflicts before applying the answer budget. Only selected chunks can support an answer. | Offline regression tests; no activation. |
| AI-051 | Printed results could disagree with executed steps, and example operands could replace a requested calculation. | Check numeric and fraction displays, keep request-bound plans separate and validate grouped amounts by operation. | Offline regression tests; no activation. |
| AI-052 | An adjacent equation could add optional variables, or a word formula could pass without requested explanations. | Prefer explicit formula identities and require support for each named operand, excluding numeric constants. | Offline regression tests; no activation. |
| AI-053 | Multiple requested paper identities could fall back to a lesson, and unnumbered uploaded exam solutions could support one. | Clarify conflicting references without retrieval and keep exam-labelled evidence out of ordinary lesson support. | Offline regression tests; no activation. |
| AI-054 | Formatting could split decimal working or hide an inconsistent price. A mention of a rate could look like a method. | Preserve decimal spans, normalize currency prefixes for arithmetic checks and require a percentage method with an identified base or worked example. | Offline regression tests; no activation. |
| AI-055 | Roman and Arabic paper labels could be confused, and monetary amounts could be treated as exam years. | Normalize numbered papers and distinguish contextual year references from numeric answers and labelled money. | Offline regression tests; no activation. |
| AI-056 | The capability evaluator did not exercise chat persistence. A refusal could still send text for naming, and replay could lose citation data. | Connect development chat through the server selector, use local titles there, store mapped citations and reload them on replay. Unexpected errors finish as retryable failures. | Offline regression tests; no activation. |
| AI-057 | Older retries could see later turns, and unavailable grounding metadata could prevent saving failure. | Bound context to earlier messages and condition failure writes on the pending attempt. Roll back and save the terminal state without optional metadata when necessary. | Offline regression tests; no activation. |
| AI-058 | Citation previews needed current access checks on each read. | Check the selected answer, evidence scope, version, approval and content identity before returning any excerpt. | Offline regression tests; no activation. |
| AI-059 | Grounded queries could mix incompatible embedding models of the same size. | Compare provider, model, dimensions and version before embedding. Require the same configuration ID during vector lookup; do not silently change indexes. | Offline regression tests; no activation. |
| AI-060 | Retirement between configuration selection and vector search could return stale matches. | Check active configuration and select hits in one database snapshot; distinguish no eligible rows from a retired configuration. | Offline regression tests; no activation. |
| AI-061 | A combined law and units request could be treated as units only. | Keep the law in the formula contract and require all requested units; retain units-only lookups. | Offline coverage; live recheck outstanding. |
| AI-062 | A second sentence asking for variable meanings could drop the quantity from a shape-specific request. | Resolve the qualified formula from its own clause; reject another shape. | Offline coverage; live recheck outstanding. |
| AI-063 | Equivalent verbal and symbolic definitions could appear contradictory. | Normalize a per-unit denominator while preserving genuine denominator and operand conflicts. | Offline coverage; live recheck outstanding. |
| AI-064 | A law and units answer could omit a requested unit or require one the learner never asked for. | Check each named quantity against its own unit evidence, regardless of sentence boundaries. Render just the requested units. | Original cases independently verified at `af4e31d8`; see AI-066 to AI-068. |
| AI-065 | A cited formula could be saved as a complete reply while a second question went unanswered. | Keep variable follow-ups with the formula. Decline independent tasks together until the answer format can cover both. | Original cases independently verified at `af4e31d8`; see AI-067. |
| AI-066 | One quantity could be reported with contradictory measurements, particularly in grouped statements. | Compare individual measurements across eligible evidence, deduplicate equivalent units and decline conflicting support. | Independently verified at `27d56780`. |
| AI-067 | Putting a unit request first could hide an independent question. | Identify the formula clause regardless of order and check all other clauses before choosing an answer format. | Independently verified at `27d56780`. |
| AI-068 | A displayed letter could be mistaken for an article, another variable or a quantity belonging to a different equation. | [Resolve formula symbols](../lib/ai/grounding/formula-symbols.ts) in their lesson context and preserve spelling through rendering. Check [identity tests](../lib/ai/grounding/formula-symbols.test.ts) and [pipeline tests](../lib/ai/grounding/pipelines/capability-grounding-pipeline.test.ts). | Original cases independently verified at `27d56780`; see AI-069 and AI-070. |
| AI-069 | A locally defined glossary could make an incorrect force or power equation appear supported. | Check the operator and operand order against the identified quantities before using the formula or its attached evidence. Refuse incompatible support without citing or inventing a correction. | Independently verified in PR #165; merged to staging at `a9dd86e3`. |
| AI-070 | Adding a square-metre unit to an area definition made the symbol appear ambiguous. | Separate the quantity from a complete unit expression, check dimensions and preserve the source notation, including exponents. | Independently verified in PR #165; merged to staging at `a9dd86e3`. |
| AI-071 | A middle-dot product could be recognized as a law but dropped when building the answer, reporting a provider error before generation. | Normalize multiplication dots between operands in both requests and evidence. Keep the original notation in the cited [saved reply](../lib/ai/chats/chat-service.test.ts). | Reproduced on `a9dd86e3`. The additional database group passed 32/32 at `42283be0`; independent review pending. |

### Identity review, 26 December 2026

First observed during the independent review and follow-up checks.
These are dependent branch tips, in order, all included in `5479bc7`.
The first five address the original review and open questions; the rest
cover variations found on recheck. See the [pipeline regressions](../lib/ai/grounding/pipelines/capability-grounding-pipeline.test.ts),
[ranking checks](../lib/resources/retrieval/ranking.test.ts) and
[calculation contract tests](../lib/ai/grounding/task-output.test.ts).
No runtime or activation approval is implied.

| Issue | Branch under `fix/ai-` | Tip |
| --- | --- | --- |
| AI-046 | formula-identity | `b083e4d` |
| AI-047 | question-identity | `98b3fb0` |
| AI-048 | resource-eligibility | `989cc41` |
| AI-049 | calculation-consistency | `44b90ff` |
| AI-050 | conflict-precedence | `9376ba8` |
| AI-051 | calculation-results | `0352a0e` |
| AI-052 | formula-facets | `7b16013` |
| AI-053 | exam-reference-scope | `4d7c89c` |
| AI-054 | numeric-evidence | `86d11a0` |
| AI-055 | paper-metadata | `5479bc7` |

## AI-assisted written marking

| ID | Observed problem | Correction and evidence | Status |
| --- | --- | --- | --- |
| AI-030 | A retried written-exam flow could charge or reserve AI marking credit twice. | Credit reservation was reused for the same attempt (`009291b`); [written-paper lifecycle tests](../app/api/v1/mock-exams/written-paper-lifecycle.e2e.test.ts). | Fixed in HEAD; live billing smoke test remains useful |
| AI-031 | Marking-review cases needed stronger linkage to the exact answer being disputed. | Case references and related tests were tightened (`40be323`); [review route tests](../app/api/v1/support/marking-reviews/[id]/route.test.ts). | Fixed in HEAD; live acceptance remains separate |
| AI-032 | Legacy AI-question and recommendation routes had uneven error handling and type safety. | Bounded validation and safe error handling were improved (`6045939`, `4b331de`, `c4c6890`); see [API reference](../app/api/v1/README.md). | Fixed in HEAD for covered routes |

## Remaining follow-up

1. Keep grounded chat disabled until the current candidate passes its required
   database-backed, adversarial, human-quality and fresh-holdout gates. Start
   from the [AI continuation checkpoint](AI_CONTINUATION.md). Do not
   reinterpret a historical consumed holdout as a new pass.
2. Reconcile validation-branch-only changes before treating them as part of a
   release candidate. A clean test run on a different tree is not equivalence.
3. Preserve a separate private incident/evaluation record for case-level
   evidence, exact prompts, provider diagnostics and operational findings.
   This public register deliberately omits those details.
4. For each new AI defect, append a symptom, first observation, correcting
   commit, regression test, current-branch reachability and runtime status.
   Do not change a status to fixed solely from a passing unit test.
5. A verified recovery procedure for interrupted pending generations remains
   an operational follow-up; do not infer one from idempotency or retry tests.
