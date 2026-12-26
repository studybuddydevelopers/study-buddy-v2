<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Study Buddy task continuation

Start with the [README](./README.md#start-here). When inheriting unfinished
work, follow the [resume checklist](./README.md#resume-an-unfinished-task)
before editing. Verify the candidate branch, commit and any uncommitted files
against the handoff. Confirm which checks ran on that candidate and identify
the first unfinished action. Use the [maintainer reference](./docs/MAINTAINER_REFERENCE.md)
to find the command, owner or release checkpoint.

For Railway or database work, use the
[migration and environment runbook](./docs/DEPLOYMENT.md#database-changes).
Verify the environment mapping and operation approval before using shared
credentials. If access or a dependency is missing, continue with applicable
isolated checks and record exactly what is needed for the shared step.

Leave a [handoff](./README.md#leave-a-handoff) with the revision, how to obtain
required assets, checks and outcomes, the release state, and the next action.
Keep sensitive configuration and evidence in the restricted task record.
