// `pnpm staging:secrets` (M7 D134, T114; M9 T141): deployment secrets and Neon Payload Postgres'
// URI (plus, on staging only, test integration keys and Stripe's test webhook) written straight
// into Railway (`staging` or `production`) and Vercel through their APIs. Prints names only. The
// runner, and what it promises, is `lib/staging-secrets.ts`.
//
//   pnpm staging:secrets [--env=staging|production] [--dry-run] [--rotate=<NAME> [--force]] [--retire=<NAME>]
import { runStagingSecrets } from "./lib/staging-secrets.ts";

process.exitCode = await runStagingSecrets({
  argv: process.argv.slice(2),
  env: process.env,
  fetch: (url, init) => fetch(url, init),
  log: (line) => console.log(line),
});
