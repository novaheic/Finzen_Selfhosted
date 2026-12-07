-- Serialize bootstraps and refuse to apply the historical schema to an existing app.
SELECT pg_catalog.pg_advisory_xact_lock(80430121);
CREATE SCHEMA IF NOT EXISTS finzen_local;
CREATE TABLE IF NOT EXISTS finzen_local.bootstrap (
    name text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);
SELECT EXISTS (SELECT 1 FROM finzen_local.bootstrap WHERE name = 'finzen-app-v1') AS already_initialized \gset
\if :already_initialized
    \echo 'Finzen application schema already initialized.'
    \quit
\endif

DO $$
BEGIN
    IF to_regclass('public.accounts') IS NOT NULL OR to_regclass('public.users') IS NOT NULL
       OR to_regclass('public.transactions') IS NOT NULL THEN
        RAISE EXCEPTION 'This bootstrap requires an empty Finzen trial database.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        CREATE PUBLICATION supabase_realtime;
    END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE SCHEMA IF NOT EXISTS graphql;
CREATE SCHEMA IF NOT EXISTS vault;
