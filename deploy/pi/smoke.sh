#!/bin/sh
set -eu
cd "$(dirname "$0")"

docker compose exec -T db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" exec psql -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1' <<'SQL'
BEGIN;
CREATE TEMP TABLE finzen_smoke (message text NOT NULL);
INSERT INTO finzen_smoke VALUES ('Finzen test write OK');
SELECT message FROM finzen_smoke;
ROLLBACK;
SQL

docker compose exec -T auth wget -q -O /dev/null http://127.0.0.1:9999/health
printf '%s\n' 'Auth health check OK'
docker compose exec -T rest postgrest --ready
printf '%s\n' 'REST health check OK'
free -h
df -h /
