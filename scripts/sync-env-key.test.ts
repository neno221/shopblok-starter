import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getEnvValue } from "./lib/env-file.ts";

const script = path.resolve(import.meta.dirname, "sync-env-key.ts");
const temps: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "shopblok-sync-env-"));
  temps.push(dir);
  return dir;
}

function runSync(args: string[], env: Record<string, string | undefined> = {}) {
  return spawnSync(process.execPath, [script, ...args], {
    encoding: "utf8",
    env: { ...process.env, GITHUB_ACTIONS: undefined, ...env },
    timeout: 15_000,
  });
}

describe("scripts/sync-env-key.ts (M9 T140, Opt-1)", () => {
  afterEach(() => {
    while (temps.length > 0) {
      rmSync(temps.pop()!, { recursive: true, force: true });
    }
  });

  it("copies a secret with shell/sed metacharacters safely and enforces 0o600 mode", () => {
    const dir = makeTempDir();
    const from = path.join(dir, "from.env");
    const to = path.join(dir, "to.env");
    const tricky = `s3cr|t&\\$'"end`;
    writeFileSync(
      from,
      `OTHER=1\nCRON_SECRET="${tricky.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"\n`,
      "utf8",
    );
    writeFileSync(to, "DATABASE_URL=postgres://localhost/db\nCRON_SECRET=old\n", "utf8");

    const res = runSync([from, to, "CRON_SECRET"], { GITHUB_ACTIONS: "true" });
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toBe(`::add-mask::${tricky}\n`);
    const written = readFileSync(to, "utf8");
    expect(getEnvValue(written, "CRON_SECRET")).toBe(tricky);
    expect(getEnvValue(written, "DATABASE_URL")).toBe("postgres://localhost/db");
    if (process.platform !== "win32") {
      expect(statSync(to).mode & 0o777).toBe(0o600);
    }
  });

  it.each([
    { label: "missing arguments", args: () => [] as string[], expectedStatus: 2 },
    {
      label: "invalid key",
      args: (dir: string) => [path.join(dir, "from.env"), path.join(dir, "to.env"), "bad-key"],
      expectedStatus: 2,
    },
    {
      label: "missing source file",
      args: (dir: string) => [
        path.join(dir, "missing.env"),
        path.join(dir, "to.env"),
        "CRON_SECRET",
      ],
      expectedStatus: 1,
    },
    {
      label: "missing or empty key",
      args: (dir: string) => [path.join(dir, "from.env"), path.join(dir, "to.env"), "CRON_SECRET"],
      expectedStatus: 1,
    },
  ])("exits $expectedStatus on $label", ({ args, expectedStatus }) => {
    const dir = makeTempDir();
    writeFileSync(path.join(dir, "from.env"), "CRON_SECRET=\n", "utf8");
    expect(runSync(args(dir)).status).toBe(expectedStatus);
  });

  it("exits 1 without masking when the source value contains CR/LF", () => {
    const dir = makeTempDir();
    const from = path.join(dir, "from.env");
    const to = path.join(dir, "to.env");
    writeFileSync(from, 'MULTILINE="line1\\nline2"\n', "utf8");

    const ml = runSync([from, to, "MULTILINE"], { GITHUB_ACTIONS: "true" });
    expect(ml.status).toBe(1);
    expect(ml.stdout).toBe("");
    expect(ml.stderr).toContain("line break");
  });

  it("refuses symlinked source or target files", () => {
    if (process.platform === "win32") return;
    const dir = makeTempDir();
    const realFrom = path.join(dir, "real-from.env");
    const linkFrom = path.join(dir, "link-from.env");
    const realTo = path.join(dir, "real-to.env");
    const linkTo = path.join(dir, "link-to.env");
    writeFileSync(realFrom, "CRON_SECRET=abcdef123456\n", "utf8");
    writeFileSync(realTo, "CRON_SECRET=untouched\n", "utf8");
    symlinkSync(realFrom, linkFrom);
    symlinkSync(realTo, linkTo);

    expect(runSync([linkFrom, realTo, "CRON_SECRET"]).status).toBe(1);
    expect(runSync([realFrom, linkTo, "CRON_SECRET"]).status).toBe(1);
    expect(readFileSync(realTo, "utf8")).toBe("CRON_SECRET=untouched\n");
  });
});
