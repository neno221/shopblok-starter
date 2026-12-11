// The `gate` job of `.github/workflows/ci.yml` (M2 plan, D53; T27): decides which of `e2e-smoke`,
// `design-system`, `windows-smoke` and `integrations-live` run, through `lib/ci-gate.ts`, and writes
// the answer to `$GITHUB_OUTPUT`. Run with plain `node scripts/ci-gate.ts` from the repo root, with
// the event in `EVENT` (and, on a schedule, the cron in `SCHEDULE`); a pull request also needs `PULL`, `REPO` and `GH_TOKEN`, because its files come from the
// API (`gh api --paginate`, as `windows-gate` did). Without `GITHUB_OUTPUT` (a local run) it only
// prints. `node scripts/ci-gate.ts --files a b c` decides for a list of files instead of a PR.
import { execFileSync } from "node:child_process";
import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  MAX_PR_FILES,
  decideJobs,
  outputLines,
  runtimeImports,
  type Importer,
} from "./lib/ci-gate.ts";

const root = path.resolve(import.meta.dirname, "..");

// Where code that imports a DS-only folder can live. Tests are left out: a unit test runs in
// `check`, whatever the gate says.
const scanned = ["apps", "packages"];
const skippedFolders = new Set(["node_modules", ".next", ".turbo", "dist", "coverage", ".medusa"]);
const sourceFile = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|css)$/;
const testFile = /\.test\.(?:ts|tsx|mts|js|jsx|mjs)$/;

function sources(folder: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(path.join(root, folder), {
    withFileTypes: true,
  })) {
    const relative = path.posix.join(folder, entry.name);
    if (entry.isDirectory()) {
      if (!skippedFolders.has(entry.name)) found.push(...sources(relative));
    } else if (entry.isFile() && sourceFile.test(entry.name) && !testFile.test(entry.name)) {
      found.push(relative);
    }
  }
  return found;
}

/**
 * Every run-time import in `apps/` and `packages/`, the DS-only areas' own too: `sharedAreas`
 * follows an import chain from outside the DS through them (a page, an organism, its molecules).
 */
function importers(): Importer[] {
  return scanned.flatMap(sources).flatMap((file) =>
    runtimeImports(readFileSync(path.join(root, file), "utf8")).map((specifier) => ({
      file,
      specifier,
    })),
  );
}

/** The PR's changed files, both names of a rename, from the API, plus whether it hit the 3,000-file cap. */
function pullRequestFiles(repo: string, pull: string): { files: string[]; truncated: boolean } {
  const output = execFileSync(
    "gh",
    [
      "api",
      "--paginate",
      `repos/${repo}/pulls/${pull}/files?per_page=100`,
      "--jq",
      '.[] | [.filename, (.previous_filename // "")] | @tsv',
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const rows = output.split("\n").filter((line) => line !== "");
  const files: string[] = [];
  for (const row of rows) {
    const [filename, previous] = row.split("\t");
    if (filename) files.push(filename);
    if (previous) files.push(previous);
  }
  return { files, truncated: rows.length >= MAX_PR_FILES };
}

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") throw new Error(`ci-gate: ${name} is not set.`);
  return value;
}

const listed = process.argv.indexOf("--files");
const event = listed === -1 ? required("EVENT") : "pull_request";
const pr =
  listed !== -1
    ? { files: process.argv.slice(listed + 1), truncated: false }
    : event === "pull_request"
      ? pullRequestFiles(required("REPO"), required("PULL"))
      : { files: [], truncated: false };

const decision = decideJobs({
  event,
  files: pr.files,
  truncated: pr.truncated,
  importers: event === "pull_request" ? importers() : [],
  updateBaselines: process.env["UPDATE_BASELINES"] === "true",
  // As the jobs' own conditions read it (`inputs.vercel-url != ''`): a blank one is still given.
  vercelChecks: (process.env["VERCEL_CHECKS_URL"] ?? "") !== "",
  ...(process.env["SCHEDULE"] ? { schedule: process.env["SCHEDULE"] } : {}),
});
if (event === "pull_request") {
  console.log(`${pr.files.length} changed files${pr.truncated ? " (truncated at API cap)" : ""}`);
}
for (const reason of decision.reasons) console.log(reason);
const outputFile = process.env["GITHUB_OUTPUT"];
if (outputFile !== undefined && outputFile !== "" && listed === -1) {
  appendFileSync(outputFile, outputLines(decision).join("\n") + "\n");
}
