#!/bin/sh
set -eu
cd "$(dirname "$0")"

# Validate inputs before opening a database session.
while IFS= read -r migration; do
    test -r "../../supabase/migrations/$migration"
done < migrations.txt

{
    cat schema-before.sql
    while IFS= read -r migration; do
        printf '\n\\echo %s\n' "$migration"
        cat "../../supabase/migrations/$migration"
        printf '\nSET search_path TO public, extensions;\n'
    done < migrations.txt
    cat schema-after.sql
} | docker compose exec -T db sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" exec psql -h 127.0.0.1 -U postgres -d postgres --single-transaction -v ON_ERROR_STOP=1 -qf -'
