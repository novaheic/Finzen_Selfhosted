-- The pinned Supabase Postgres image creates these roles before this script runs.
\getenv postgres_password POSTGRES_PASSWORD
ALTER ROLE authenticator WITH PASSWORD :'postgres_password';
ALTER ROLE supabase_auth_admin WITH PASSWORD :'postgres_password';
