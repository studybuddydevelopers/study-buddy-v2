# Resource Retrieval Stage 3

Stage 3 added retrieval infrastructure only. Later Stage 4 code can connect
it to `/chat` behind a disabled feature flag. Normal general chat does not
use approved resources or provide verified citations.

## Scope

Implemented:

- `ResourceEmbeddingConfiguration`
- `ResourceChunkEmbedding`
- `ResourceChunk.searchText`
- generated `ResourceChunk.searchVector`
- pgvector storage for exact vector search
- simple PostgreSQL full-text search
- provider-neutral embedding interface
- OpenAI embedding adapter
- fake embedding provider for tests
- CLI-only embedding, search-text rebuild, and evaluation tooling
- RRF hybrid ranking, deterministic tie-breaking, filter enforcement, and
  exact duplicate suppression with alternate provenance retained

Migrations:

- `20260729140000_add_resource_retrieval_stage_3`
- `20260729141000_stage_3_search_text_selected_metadata`

The second migration preserves migration history and rebuilds existing
`searchText` values using selected metadata keys only.

Outside the historical Stage 3 scope:

- chat integration
- grounded prompts
- citations or source previews
- embeddings for chat messages
- RAG answer generation
- query rewriting
- HINT, SOLVE, or MARK modes
- approximate vector indexes
- `pg_trgm`

## Retrieval Eligibility

Keyword search can use any chunk where:

- the parent resource is `PROCESSED`
- the parent resource is `APPROVED`
- `ResourceChunk.version = Resource.activeChunkVersion`

Vector search additionally requires:

- exactly one `ResourceEmbeddingConfiguration` with status `ACTIVE`
- a `COMPLETED` `ResourceChunkEmbedding`
- matching `configurationId`
- matching current `ResourceChunk.contentHash`

Hybrid search combines keyword and vector candidates, but keyword-only
candidates remain eligible when embeddings are incomplete.

Grounded chat checks the provider, model, dimensions and embedding version
against the active configuration before sending a query for embedding. The
vector lookup is pinned to that configuration. If it has been retired, the
request fails safely instead of using a different index. When **no** index
was active at query start, keyword-only retrieval remains available.

## Embedding Configuration Lifecycle

Configuration statuses:

- `BUILDING`
- `READY`
- `ACTIVE`
- `RETIRED`
- `FAILED`

Only one configuration may be `ACTIVE`, enforced by a partial unique index.
Activation recalculates coverage and does not retire the previous active
configuration unless the new one meets the requested coverage threshold and has
no failed active-chunk embeddings.

The previous active configuration remains in the database for rollback. To roll
back, activate the previous completed configuration after validating coverage.

## Dimension Limitation

The first release stores embeddings as `extensions.vector(1536)`, matching
`text-embedding-3-small`.

The metadata records provider, model, dimensions and version. The checked-in
vector column accepts 1,536 dimensions. A model change requires new embeddings
and a reviewed re-indexing and activation plan even at the same dimensions.
A dimension change also requires a schema migration.

## Commands

Confirm the [database target](DEPLOYMENT.md#database-changes) and authorised
inputs first. These scripts use the environment of the process that launches
them. Checking out `staging` does not select `.env.staging.local`. For local
checks use a disposable database and synthetic data. Keep command output private because
search results include the query and resource excerpts.

**Provider-free checks.** These examples preview search-text changes and
perform a keyword lookup. The rebuild preview counts would-be updates.
Omitting `--dry-run` from the [rebuild](../scripts/rebuild-resource-search-text.ts)
writes changed search text.

```bash
npm run resources:rebuild-search-text -- --dry-run
npm run resources:search -- --mode=keyword --query="Sample mathematics exercise"
```

**Database writes and provider use.** Verify the target, authorised corpus,
provider and budget before any operation that can generate embeddings.

| Command | Behaviour to check before running |
| --- | --- |
| [`npm run resources:embed-chunks`](../scripts/embed-resource-chunks.ts) | The [embedding service](../lib/resources/retrieval/embedding-service.ts) resolves provider configuration even with `--dry-run`. Preview skips embedding calls but can [write coverage counts](../lib/resources/retrieval/resource-embedding-repository.ts) for an existing configuration. Normal runs can send eligible chunks and store vectors. |
| [`npm run resources:search`](../scripts/search-resources.ts) | Defaults to keyword search. Vector mode embeds the query. Hybrid mode only embeds it when `--with-vector` is present. |
| [`npm run resources:evaluate-retrieval`](../scripts/evaluate-retrieval.ts) | Defaults to hybrid mode. Even keyword evaluation refreshes stored coverage when a configuration is active. Specify an approved split explicitly. An omitted or unrecognised split selects all cases. |

For both search and evaluation, `--mode=vector` calls the embedding provider
even without `--with-vector`. Use `--mode=keyword` without that flag to avoid
query embedding. Hybrid without vectors is not evidence of vector quality.
For disclosed development evaluation, use `--split=development` and verify
the selected cases first. Do not run a holdout as a setup check.

Activation is a separate approval decision after evaluation and coverage
review. The embedding CLI ignores `--activate` during a dry run. On a live
run, it processes chunks before attempting activation.
Check the returned activation result and active configuration explicitly.
An activation rejection can appear in the report even when the process exits
successfully.

## Evaluation

The runner reports:

- chunk Recall@1, @3, @5
- resource Recall@1, @3, @5
- MRR
- forbidden-result rate
- subject/topic filter accuracy
- correct no-evidence rate
- latency p50, p95, p99
- embedding coverage

Provisional holdout target:

- forbidden-result rate: `0`
- filter accuracy: `100%`
- holdout Recall@5: `>= 0.80`

These targets are provisional until the corpus and labelled development/holdout
sets are representative.

Stage 3 runtime acceptance used a temporary synthetic StudyBuddy-owned corpus
and the fake embedding provider. The fake provider is deterministic and lexical
so offline acceptance can check vector ordering and typo-tolerant cases without
calling paid APIs. It remains blocked in production by provider configuration.

## Full-Text Search

`ResourceChunk.searchText` is denormalized and rebuildable. It includes the
resource title, description, source kind, chunk title, chunk content, chunk type,
question number, page signals, and selected non-sensitive metadata.

`ResourceChunk.searchVector` is a generated tsvector from `searchText` using the
PostgreSQL `simple` config. If resource metadata changes, run the rebuild command
so chunk-local search text reflects the new metadata.

`pg_trgm` is intentionally not installed in Stage 3. Add it only after evaluation
shows a measured need for typo-tolerant title, question-identifier, or exact-term
matching.

## Rollback

Stage 4 grounding attempts and citations now reference Stage 3 data. The
original Stage 3 table-drop sequence is **not** an executable rollback for
today's schema. Stop embedding/evaluation jobs, preserve existing data, and
prepare a reviewed migration and dependency plan. Do not automatically remove
the shared `vector` extension. Stage 1 chats, Stage 2 resources/chunks, and
legacy past questions must be considered separately.
