# Scheduled job image

Build from the repository root with `docker build -f ops/jobs/Dockerfile .`.
Select this file per scheduled service and keep its existing schedule.
Replace the npm start override with exactly one direct Node command.

- Account lifecycle runs `/usr/local/bin/node scripts/run-account-lifecycle-cron.mjs`.
- Security reporting runs `/usr/local/bin/node scripts/run-security-operations-report.mjs`.

The image refuses to start without an explicit job. It contains the generated
Prisma runtime for reporting and has no web server or package manager. Import
checks never execute either job. Keep the services private and provide only
the settings each job requires. Check exit status and delivery separately.

Use a traversable scripts directory even with a restrictive checkout. A
read-only copy without directory execute permission failed the non-root
module import during rehearsal. Keep the import check in the final layer.
