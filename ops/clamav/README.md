# Scanner releases

Build only this directory as the Docker context. Use its Dockerfile on the
matching environment branch. An image tag in the provider settings can replace
the reviewed build during a later rollout. Verify the saved source as well as
the running build after each change. Keep the scanner private and preserve the
signature volume.

Review the official base digest and signed package versions together.
Build for Linux amd64 from a clean cache, scan the finished image, and record
the package comparison privately. Check signature freshness and test clean
and standard antivirus fixtures on staging before promotion. Confirm the
application can reach the daemon. Keep test fixtures outside this repository.
Repeat the checks after a redeployment and retain the previous tested build
for rollback. If a pin becomes unavailable, refresh and review the pins before
rebuilding. Never fall back to a floating tag.

## Planned scanning sessions

Keep scanning mandatory even when the daemon is stopped. The application must
reject a file if it cannot scan it. Start the private scanner before an import
or upload test. Wait for current definitions and the daemon startup message,
then check reachability and the clean and antivirus fixtures on staging.
Stop intake, finish any scans and remove only the running deployment. Verify
that the signature volume remains attached. Recheck all upload entry points
and restore continuous operation before enabling any always-available uploads.
See the [deployment procedure](../../docs/DEPLOYMENT.md#on-demand-services).
