# Resource Ingestion Stage 2

Stage 2 retains internal resource ingestion and approval plumbing. The former
administrator HTTP routes have been removed; these capabilities are not exposed
through the application. The Stage 2 delivery itself stopped before
retrieval/RAG; later stages added internal retrieval and disabled grounding code.

## Included

- `Resource` and `ResourceChunk` Prisma models.
- Private Supabase Storage operations through a server-side service client.
- Processing states: `UPLOADED`, `PROCESSING`, `PROCESSED`, `FAILED`.
- Approval states: `PENDING_REVIEW`, `APPROVED`, `REJECTED`.
- Versioned active chunk sets through `Resource.activeChunkVersion`.
- Extraction adapters for plain text, Markdown, PDF, and DOCX.
- Structure-aware chunking for educational material.
- Internal approval/rejection service logic for future separately authorised tooling.
- Conservative legacy `PastQuestion` migration and reporting.

## Not Included

Embeddings, retrieval and grounded generation were outside the Stage 2 scope.
See the later-stage documents for their separate implementation and validation
status; this section is not a claim that those modules are absent today.

## Private Storage

Set:

```env
SUPABASE_RESOURCE_BUCKET="resources-private"
```

The bucket should be private. The application stores only bucket/path metadata in `Resource`; it does not store public resource URLs.

## Processing Flow

There is currently no HTTP processing flow. The internal service layer can
validate metadata, store a file privately, create an `UPLOADED` and
`PENDING_REVIEW` record, extract and chunk it, and record a separately reviewed
approval decision. Any future operator interface must add a newly reviewed
authorization and audit design before exposing these operations.

## Versioning And Reprocessing

`ResourceChunk.version` stores historical chunk sets. `Resource.activeChunkVersion` selects the active set. Processing creates replacement chunks under a new version and switches `activeChunkVersion` in the success transaction. If processing fails, the previous active chunk version remains addressable.

If extracted content changes, approval is reset to `PENDING_REVIEW`. If extracted content is unchanged, processing refreshes metadata without creating another duplicate chunk version.

Approval requires `PROCESSED`, non-failed extraction quality, and at least one chunk in the active chunk version. `LOW` quality resources, such as best-effort PDF/DOCX extraction, may be approved only through explicit human review in future separately authorised tooling.

## Extraction Quality

Plain text and Markdown can be high quality when text is usable. PDF and DOCX are best-effort adapters in v1 and include warnings. Scanned PDFs are marked failed and require a future OCR workflow.

Low-quality extraction is not automatically approved.

## Legacy Past Questions

Use the [environment mapping](DEPLOYMENT.md#database-changes) to confirm
which database the CLI will use. This operation copies content into resource
records. It is separate from applying Prisma schema migrations. Verify the
source rights and report destination before using
the [migration CLI](../scripts/migrate-past-questions-to-resources.ts). For
an isolated check, use synthetic records and start with a bounded preview.
The report is printed to the terminal even if you also save it.

```bash
npm run resources:migrate-past-questions -- --dry-run --limit=10
```

The preview skips resource creation. Check the reported scope. Pass one mode
flag only. The CLI takes the last of `--apply` and `--dry-run`, and an invalid
or non-positive limit can leave the run unbounded. A sample covers only the
selected questions.
For an approved migration, preview the entire intended scope and review the
report first. Only use `--apply` with separate write approval for that target
and scope. The optional `--report=` argument takes a file path and replaces
any existing file there. Use separate, fresh paths outside the checkout for
preview and apply. Keep reports and terminal output in restricted storage.

Auto-approval requires explicit checks for provenance, completeness, subject mapping, usable extracted content, duplication, and access/usage rights. Existing `PastQuestion` rows do not store provenance or usage-rights fields, so they normally migrate as `PENDING_REVIEW`.

## Rollback

Current Stage 3 embedding and Stage 4 citation records may depend on Stage 2
resources and chunks. Do not drop these tables as an isolated rollback. Stop
ingestion first and prepare a reviewed migration, backup and data-retention
plan for the deployed schema. Legacy `PastQuestion` rows remain separate.
