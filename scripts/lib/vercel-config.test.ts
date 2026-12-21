// `apps/storefront/vercel.json` and its two scripts (M7 D135, D136, D148; T114), checked without
// Vercel: the region, the filtered install, and the build's order (doctor, then on Production
// only the migrations and the seed, then the packages and `next build`).
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const storefront = path.resolve(import.meta.dirname, "..", "..", "apps", "storefront");
const config = JSON.parse(readFileSync(path.join(storefront, "vercel.json"), "utf8")) as {
  framework: string;
  regions: string[];
  installCommand: string;
  buildCommand: string;
  ignoreCommand: string;
  functions?: Record<string, { maxDuration?: number }>;
};
const script = (name: string) => readFileSync(path.join(storefront, "scripts", name), "utf8");
/** The script's commands, comments and blank lines left out. */
const commands = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));

describe("vercel.json", () => {
  it("runs in one of the two regions next to Railway's Amsterdam (D132)", () => {
    expect(config.framework).toBe("nextjs");
    expect(config.regions).toHaveLength(1);
    expect(["fra1", "lhr1"]).toContain(config.regions[0]);
  });

  it("installs only the storefront, the scripts and what they use, from the lockfile", () => {
    expect(config.installCommand).toMatch(/^pnpm install --frozen-lockfile /);
    expect(config.installCommand).toContain('--filter "@shopblok/storefront..."');
    expect(config.installCommand).toContain('--filter "@shopblok/scripts..."');
  });

  it("configures bounded maxDuration for Payload API and job runner routes (ARCH-04)", () => {
    const duration = config.functions?.["src/app/(payload)/api/**/*.ts"]?.maxDuration;
    expect(duration).toBe(60);
  });

  it("builds and ignores through the scripts beside it, which are executable", () => {
    for (const [command, file] of [
      [config.buildCommand, "vercel-build.sh"],
      [config.ignoreCommand, "vercel-ignore.sh"],
    ] as const) {
      expect(command).toBe(`bash scripts/${file}`);
      // Git's mode, not the file system's: NTFS has no executable bit (windows-smoke).
      const stage = execFileSync("git", ["ls-files", "--stage", `scripts/${file}`], {
        cwd: storefront,
        encoding: "utf8",
      });
      expect(stage).toMatch(/^100755 /);
    }
  });
});

describe("scripts/vercel-build.sh", () => {
  const lines = commands(script("vercel-build.sh"));
  const at = (pattern: RegExp) => {
    const index = lines.findIndex((line) => pattern.test(line));
    expect(index, String(pattern)).toBeGreaterThanOrEqual(0);
    return index;
  };

  it("stops at the first failure", () => {
    expect(lines).toContain("set -euo pipefail");
  });

  it("checks first, strictly, and online on Production", () => {
    const doctor = at(/doctor=\(node .*doctor\.ts" --app=storefront --strict\)/);
    expect(lines[doctor + 1]).toBe('[ "$production" = true ] && doctor+=(--online)');
    expect(doctor).toBeLessThan(at(/node scripts\/locked-migrate\.mjs/));
  });

  it("builds the packages before the database changes, migrates via advisory lock and seeds on Production only, then builds", () => {
    const packages = at(/turbo run build --filter="@shopblok\/storefront\^\.\.\."/);
    const production = at(/^if \[ "\$production" = true \]; then$/);
    const migrate = at(/node scripts\/locked-migrate\.mjs/);
    const seed = at(/payload run src\/scripts\/seed-staging\.ts/);
    const close = lines.findIndex((line, index) => index > seed && line === "fi");
    expect(packages).toBeLessThan(production);
    expect(production).toBeLessThan(migrate);
    expect(migrate).toBeLessThan(seed);
    expect(lines[seed - 2]).toBe('if [ "$seed" = "payload" ]; then');
    expect(lines.indexOf('(cd "$STOREFRONT" && pnpm exec next build)')).toBeGreaterThan(close);
    expect(lines.at(-1)).toBe('(cd "$STOREFRONT" && pnpm exec next build)');
    expect(script("locked-migrate.mjs")).toContain("pg_advisory_lock");
  });

  it("refuses an unknown SEED_ON_BUILD", () => {
    at(/if \[ "\$seed" != "" \] && \[ "\$seed" != "payload" \]; then/);
  });
});

describe("scripts/vercel-ignore.sh", () => {
  const lines = commands(script("vercel-ignore.sh"));

  it("asks turbo about the storefront and the scripts against the last deployment", () => {
    expect(lines.join("\n")).toMatch(
      /query affected --packages @shopblok\/storefront @shopblok\/scripts \\\n--base "\$base" --head HEAD --exit-code/,
    );
  });

  it("builds whenever it cannot tell: exit 0 only when turbo says nothing changed", () => {
    expect(lines.filter((line) => line === "exit 0")).toHaveLength(1);
    expect(lines[lines.indexOf("exit 0") - 2]).toBe("0)");
  });
});

type Git = (cwd: string, ...args: string[]) => string;

// Real git, a shallow clone as Vercel makes it, and a stand-in for turbo that, like it, needs a
// merge base to tell what changed.
describe.skipIf(process.platform === "win32")("scripts/vercel-ignore.sh in a shallow clone", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  /** A shallow clone of 20 commits, turbo stood in for, and the script run against `baseOf`'s. */
  function ignoreStep(baseOf: (git: Git, origin: string) => string, fetched = false): void {
    const dir = mkdtempSync(path.join(tmpdir(), "shopblok-vercel-ignore-"));
    dirs.push(dir);
    const env = {
      ...process.env,
      PATH: `${dir}${path.delimiter}${process.env.PATH}`,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.invalid",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.invalid",
    };
    const git: Git = (cwd, ...args) =>
      execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
    const origin = path.join(dir, "origin");
    const clone = path.join(dir, "clone");
    git(dir, "init", "--quiet", "--initial-branch=main", origin);
    git(origin, "config", "uploadpack.allowReachableSHA1InWant", "true");
    for (let n = 0; n < 20; n++)
      git(origin, "commit", "--quiet", "--allow-empty", "--message", `c${n}`);
    const base = baseOf(git, origin);
    git(dir, "clone", "--quiet", "--depth=10", `file://${origin}`, clone);
    if (fetched) git(clone, "fetch", "--quiet", "--depth=1", "origin", base);
    const npx = path.join(dir, "npx");
    writeFileSync(npx, '#!/bin/sh\ngit merge-base "$VERCEL_GIT_PREVIOUS_SHA" HEAD >/dev/null\n');
    chmodSync(npx, 0o755);

    // Exit 0 is the script's "skip": the stand-in found the merge base.
    execFileSync("bash", [path.join(storefront, "scripts", "vercel-ignore.sh")], {
      cwd: clone,
      env: { ...env, VERCEL_GIT_PREVIOUS_SHA: base },
    });
  }

  it.each([
    ["is not in the clone", false],
    ["is in the clone without the history between", true],
  ])("reaches a merge base when the last deployment's commit %s", (_name, fetched) => {
    ignoreStep((git, origin) => git(origin, "rev-parse", "HEAD~15"), fetched);
  });

  it.each([
    ["inside", 3],
    ["outside", 15],
  ])(
    "builds when a force-push dropped the last deployment's commit, forked %s the clone",
    (_n, back) => {
      // Exit 1 is the script's "build", though a merge base exists.
      expect(() =>
        ignoreStep((git, origin) => {
          const tree = git(origin, "rev-parse", "HEAD^{tree}");
          const dropped = git(origin, "commit-tree", tree, "-p", `HEAD~${back}`, "-m", "dropped");
          git(origin, "branch", "dropped", dropped);
          return dropped;
        }),
      ).toThrow(expect.objectContaining({ status: 1 }));
    },
  );
});
