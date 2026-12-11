// Scheduled or manual encrypted `pg_dump` backup for Medusa Postgres to private R2 (M9 T141, GAP-01).
// Zero secrets in argv or logs: credentials travel via child PG* env vars and output is masked.
//
//   node scripts/backup-postgres.ts [--dry-run] [--out=<dir>] [--allow-unencrypted]
import { runPostgresBackup } from "./lib/postgres-backup.ts";

process.exitCode = await runPostgresBackup({
  argv: process.argv.slice(2),
  env: process.env,
  fetch: (url, init) => fetch(url, init),
  log: (line) => console.log(line),
});
