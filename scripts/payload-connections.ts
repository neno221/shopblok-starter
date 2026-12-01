// `node scripts/payload-connections.ts [--base <origin>] [--seconds 60] [--concurrency 50]`
// (M7 T118, D136 (4)): Payload's Postgres connections under load. `--concurrency` loops each ask
// the shop's pages at `--base` (default http://localhost:8000) one after the other, round the list
// below, for `--seconds`; meanwhile the number of connections to the `payload` database is read once
// a second from the compose stack's Postgres (`pg_stat_activity`, through `docker compose exec`).
// Prints the requests by status, their times and the connections (min, mean, max, and the server's
// `max_connections`), and the same as one JSON line. Exits 1 when no sample was read.
//
// D136's pool (`max` 3, idle connections closed after 5 s) applies only when `DEPLOY_ENV` or
// `VERCEL_ENV` is set (`firstUserClosed()` in payload.config.ts), so the `next start` measured
// runs with `DEPLOY_ENV=staging` (Lighthouse's own job, lighthouse.yml). Without it, pg's default
// pool (10) is what is counted. One `next start` is one instance; on Vercel many instances share
// the database, which T116 counts.
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { summarise, type LoadResult } from "./lib/load-summary.ts";

function option(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? (process.argv[at + 1] ?? fallback) : fallback;
}

const base = option("base", "http://localhost:8000").replace(/\/+$/, "");
const seconds = Number(option("seconds", "60"));
const concurrency = Number(option("concurrency", "50"));
const root = path.resolve(import.meta.dirname, "..");

/** The shop's pages in two markets, the dynamic ones (cart, sign-in) and Payload's own read. */
const PATHS = [
  "/",
  "/us",
  "/store",
  "/us/store",
  "/products/demo-heritage-hoodie",
  "/us/products/demo-classic-tee",
  "/privacy",
  "/us/privacy",
  "/journal",
  "/us/journal",
  "/cart",
  "/us/cart",
  "/us/login",
  "/us/search?q=tee",
  "/api/pages?limit=1&depth=0",
];

const run = promisify(execFile);

/** One query on the compose stack's Postgres, without blocking the loops it measures. */
async function psql(sql: string): Promise<string> {
  const { stdout } = await run(
    "docker",
    ["compose", "exec", "-T", "postgres", "psql", "-U", "postgres", "-d", "postgres", "-tAc", sql],
    { cwd: root, encoding: "utf8" },
  );
  return stdout.trim();
}

const connections = async () =>
  Number(await psql("select count(*) from pg_stat_activity where datname = 'payload'"));

const results: LoadResult[] = [];
const samples: number[] = [];
const deadline = Date.now() + seconds * 1000;

async function loop(start: number): Promise<void> {
  for (let n = start; Date.now() < deadline; n += 1) {
    const url = `${base}${PATHS[n % PATHS.length]}`;
    const began = performance.now();
    try {
      const response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(30_000),
      });
      await response.arrayBuffer();
      results.push({ status: response.status, ms: Math.round(performance.now() - began) });
    } catch {
      results.push({ status: 0, ms: Math.round(performance.now() - began) });
    }
  }
}

const before = await connections();
// One sample a second, never two at once; a sample that failed is left out (none at all fails the
// run below).
let sampling = false;
const sampler = setInterval(() => {
  if (sampling) return;
  sampling = true;
  connections()
    .then((count) => samples.push(count))
    .catch(() => undefined)
    .finally(() => {
      sampling = false;
    });
}, 1000);
await Promise.all(Array.from({ length: concurrency }, (_, n) => loop(n)));
clearInterval(sampler);
await new Promise((resolve) => setTimeout(resolve, 10_000));
const after = await connections();
const limit = Number(await psql("show max_connections"));
const summary = summarise(results, samples);

console.log(
  `Payload's connections: ${concurrency} concurrent loops for ${seconds} s against ${base} (${PATHS.length} paths)`,
);
console.log(
  `  requests ${summary.requests}: ${Object.entries(summary.byStatus)
    .map(([status, count]) => `${status} × ${count}`)
    .join(", ")}; p50 ${summary.p50Ms} ms, p95 ${summary.p95Ms} ms, max ${summary.maxMs} ms`,
);
console.log(
  `  connections to payload: ${before} before, during min ${summary.connections.min} / mean ${summary.connections.mean} / max ${summary.connections.max} (${summary.connections.samples} samples), ${after} 10 s after; max_connections ${limit}`,
);
console.log(JSON.stringify({ base, seconds, concurrency, before, after, limit, ...summary }));
// A notice on the run, which a cloud session reads through GitHub's API (its logs it cannot).
if (process.env["GITHUB_ACTIONS"] === "true")
  console.log(
    `::notice title=Payload's connections::${summary.requests} requests (${Object.entries(
      summary.byStatus,
    )
      .map(([status, count]) => `${status} × ${count}`)
      .join(
        ", ",
      )}), p95 ${summary.p95Ms} ms; connections to payload min ${summary.connections.min}, mean ${summary.connections.mean}, max ${summary.connections.max} of max_connections ${limit}; ${before} before, ${after} 10 s after`,
  );
if (summary.connections.samples === 0) process.exit(1);
