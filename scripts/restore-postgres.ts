// Verified restore CLI for encrypted Medusa Postgres backups from private R2 or local file (M9 T141, GAP-01).
//
//   node scripts/restore-postgres.ts (--file=<path> | --key=<r2-key> | --latest) [--verify-only] [--confirm-target=<db>]
import { runPostgresRestore } from "./lib/postgres-backup.ts";

process.exitCode = await runPostgresRestore({
  argv: process.argv.slice(2),
  env: process.env,
  fetch: (url, init) => fetch(url, init),
  log: (line) => console.log(line),
});
