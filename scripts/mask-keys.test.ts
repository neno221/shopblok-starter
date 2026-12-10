import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const scriptPath = fileURLToPath(new URL("./mask-keys.ts", import.meta.url));

describe("scripts/mask-keys.ts CLI (M9 T133, Opt-6)", () => {
  it("fails fast when --secrets-file or --env-file has no following path argument", () => {
    const trailing = spawnSync(process.execPath, [scriptPath, "--secrets-file"], {
      encoding: "utf8",
    });
    expect(trailing.status).toBe(1);
    expect(trailing.stderr).toContain("--secrets-file requires a file path argument");

    const flagAsArg = spawnSync(
      process.execPath,
      [scriptPath, "--secrets-file", "--secrets-file", "x"],
      { encoding: "utf8" },
    );
    expect(flagAsArg.status).toBe(1);
    expect(flagAsArg.stderr).toContain("--secrets-file requires a file path argument");

    // Passing `--` before `--env-file` keeps Node from pre-parsing it as its own flag.
    const envFlag = spawnSync(process.execPath, [scriptPath, "--", "--env-file"], {
      encoding: "utf8",
    });
    expect(envFlag.status).toBe(1);
    expect(envFlag.stderr).toContain("--env-file requires a file path argument");
  });

  it("ignores nonexistent --secrets-file paths without failing when bootstrap did not run", () => {
    const run = spawnSync(process.execPath, [scriptPath, "--secrets-file", "/nonexistent/.env"], {
      encoding: "utf8",
    });
    expect(run.status, run.stderr).toBe(0);
  });

  it("parses .env files with node:util parseEnv, masks SENTRY_DSN, and skips NEXT_PUBLIC_*", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "mask-keys-test-"));
    try {
      const envFile = path.join(dir, ".env");
      const logFile = path.join(dir, "server.log");
      const dsn = "https://privkey123456@o1.ingest.de.sentry.io/42";
      const publicDsn = "https://pubkey987654@o1.ingest.de.sentry.io/99";
      const quotedSecret = "alpha # not a comment";
      const commentedSecret = "beta_secret_value";

      writeFileSync(
        envFile,
        [
          `SENTRY_DSN=${dsn}`,
          `NEXT_PUBLIC_SENTRY_DSN=${publicDsn}`,
          `JWT_SECRET="${quotedSecret}"`,
          `COOKIE_SECRET=${commentedSecret} # inline comment`,
        ].join("\n"),
      );
      writeFileSync(
        logFile,
        [
          `private=${dsn}`,
          `public=${publicDsn}`,
          `quoted=${quotedSecret}`,
          `commented=${commentedSecret}`,
        ].join("\n"),
      );

      const run = spawnSync(process.execPath, [scriptPath, "--secrets-file", envFile, logFile], {
        encoding: "utf8",
      });
      expect(run.status, run.stderr).toBe(0);
      expect(readFileSync(logFile, "utf8")).toBe(
        ["private=***", `public=${publicDsn}`, "quoted=***", "commented=***"].join("\n"),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
