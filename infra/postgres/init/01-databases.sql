-- One Postgres instance, two databases (SPEC §5): Medusa and Payload.
--
-- The Postgres image runs this file only when it starts with an empty data
-- directory, that is, on a new volume. Editing it later changes nothing for an
-- existing volume: run `pnpm infra:reset` to recreate it (this deletes the data).

-- Least-privilege non-superuser app roles for local isolation (SEC-09). Local `.env.example`,
-- `.env.test` (which creates temporary integration-test databases), and `boot-test.sh` continue
-- using `postgres` so bootstrap and tests keep working unchanged; developers wishing to run local
-- apps without superuser privileges can point DATABASE_URL / PAYLOAD_DATABASE_URL at these roles.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'medusa_app') THEN
    CREATE ROLE medusa_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION PASSWORD 'medusa_app_dev';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'payload_app') THEN
    CREATE ROLE payload_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION PASSWORD 'payload_app_dev';
  END IF;
END
$$;

SELECT 'CREATE DATABASE medusa'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'medusa')\gexec
SELECT 'CREATE DATABASE payload'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'payload')\gexec

REVOKE ALL ON DATABASE medusa FROM PUBLIC;
REVOKE ALL ON DATABASE payload FROM PUBLIC;
GRANT CONNECT ON DATABASE medusa TO medusa_app;
GRANT CONNECT ON DATABASE payload TO payload_app;

-- Medusa's `db:migrate` also creates both extensions, so this is a safety net.
\connect medusa
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
GRANT USAGE, CREATE ON SCHEMA public TO medusa_app;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO medusa_app;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO medusa_app;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO medusa_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO medusa_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL PRIVILEGES ON SEQUENCES TO medusa_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL PRIVILEGES ON FUNCTIONS TO medusa_app;

\connect payload
GRANT USAGE, CREATE ON SCHEMA public TO payload_app;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO payload_app;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO payload_app;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO payload_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO payload_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL PRIVILEGES ON SEQUENCES TO payload_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL PRIVILEGES ON FUNCTIONS TO payload_app;
