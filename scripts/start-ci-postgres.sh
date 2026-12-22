#!/bin/sh
# Only synthetic credentials and a loopback port for disposable test databases.
set -eu
: "${POSTGRES_PASSWORD:?Set the test-only PostgreSQL password}"
port=${E2E_POSTGRES_PORT:-5432}
case "$port" in ''|*[!0-9]*) echo 'Invalid local port' >&2; exit 1 ;; esac
[ "$port" -ge 1024 ] && [ "$port" -le 65535 ] || exit 1

image=$(docker build --quiet "$(dirname "$0")/ci-postgres")
container=$(docker run --detach --rm --env POSTGRES_PASSWORD \
  --publish "127.0.0.1:$port:5432" "$image")
# During initialization the server accepts socket connections before TCP.
for attempt in $(seq 1 60); do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d postgres -q; then
    if docker exec "$container" psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres \
      -c 'BEGIN; CREATE EXTENSION vector; SELECT vector_dims(ARRAY[1,2]::vector); ROLLBACK;' >/dev/null; then
      printf '%s\n' "$container"
      exit 0
    fi
    break
  fi
  sleep 1
done
docker stop "$container" >/dev/null
echo 'Disposable PostgreSQL failed its vector readiness check' >&2
exit 1
