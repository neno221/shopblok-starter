import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

type SchemaGateModule = {
  parseWaitSeconds: (raw?: string) => number;
  clientConfig: (
    url: string,
    env?: Readonly<Record<string, string | undefined>>,
  ) => {
    connectionString: string;
    ssl:
      | false
      | {
          rejectUnauthorized: boolean;
          checkServerIdentity?: () => undefined;
          ca?: string;
        };
  };
};

const schemaGatePath = path.resolve(
  import.meta.dirname,
  "../../apps/backend/docker/schema-gate.mjs",
);
const schemaGate = (await import(pathToFileURL(schemaGatePath).href)) as SchemaGateModule;

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("schema-gate.mjs", () => {
  describe("parseWaitSeconds", () => {
    it("defaults to 840 when unset or blank and accepts finite values in 0..3600", () => {
      expect(schemaGate.parseWaitSeconds(undefined)).toBe(840);
      expect(schemaGate.parseWaitSeconds("")).toBe(840);
      expect(schemaGate.parseWaitSeconds("  ")).toBe(840);
      expect(schemaGate.parseWaitSeconds("0")).toBe(0);
      expect(schemaGate.parseWaitSeconds("0.5")).toBe(0.5);
      expect(schemaGate.parseWaitSeconds("3600")).toBe(3600);
    });

    it("fails fast on non-numeric, infinite, negative, NaN, or out-of-range inputs", () => {
      for (const bad of ["abc", "6s", "-1", "3601", "Infinity", "-Infinity", "NaN"]) {
        expect(() => schemaGate.parseWaitSeconds(bad)).toThrow(/SCHEMA_WAIT_SECONDS/);
      }
    });

    it.each(["abc", "Infinity", "-1", "3601", "NaN"])(
      "CLI wait command exits immediately with code 1 when SCHEMA_WAIT_SECONDS=%s",
      (bad) => {
        const result = spawnSync("node", [schemaGatePath, "wait"], {
          env: {
            ...process.env,
            DATABASE_URL: "postgres://postgres:postgres@127.0.0.1:15432/medusa",
            SHOPBLOK_REVISION: "rev-test",
            SCHEMA_WAIT_SECONDS: bad,
          },
          encoding: "utf8",
          timeout: 15_000,
        });
        expect(result.status).toBe(1);
        expect(result.stderr).toContain("SCHEMA_WAIT_SECONDS");
      },
    );

    it("CLI exits with code 2 on unknown subcommands (GAP-05)", () => {
      const unknown = spawnSync("node", [schemaGatePath, "bogus"], {
        env: { ...process.env, SHOPBLOK_REVISION: "rev-test" },
        encoding: "utf8",
        timeout: 15_000,
      });
      expect(unknown.status).toBe(2);
      expect(unknown.stderr).toContain("mark or wait");
    });

    it("CLI wait is a no-op with exit code 0 when no revision is set (GAP-05)", () => {
      const envNoRev = { ...process.env };
      delete envNoRev.RAILWAY_GIT_COMMIT_SHA;
      delete envNoRev.SHOPBLOK_REVISION;
      const noRev = spawnSync("node", [schemaGatePath, "wait"], {
        env: envNoRev,
        encoding: "utf8",
        timeout: 15_000,
      });
      expect(noRev.status).toBe(0);
      expect(noRev.stdout).toContain("no revision");
    });

    it("CLI wait exits with code 1 when DATABASE_URL is missing (GAP-05)", () => {
      const envNoDb: NodeJS.ProcessEnv = {
        ...process.env,
        SHOPBLOK_REVISION: "rev-test",
        SCHEMA_WAIT_SECONDS: "0",
      };
      delete envNoDb.RAILWAY_GIT_COMMIT_SHA;
      delete envNoDb.DATABASE_URL;
      const noDb = spawnSync("node", [schemaGatePath, "wait"], {
        env: envNoDb,
        encoding: "utf8",
        timeout: 15_000,
      });
      expect(noDb.status).toBe(1);
      expect(noDb.stderr).toContain("DATABASE_URL is not set");
    });
  });

  describe("clientConfig TLS handling", () => {
    it("disables SSL for localhost, IPv6 [::1], explicit sslmode=disable, or ?ssl=false", () => {
      expect(
        schemaGate.clientConfig("postgres://postgres:postgres@localhost:15432/medusa", {}),
      ).toMatchObject({ ssl: false });
      expect(
        schemaGate.clientConfig("postgres://postgres:postgres@[::1]:15432/medusa", {}),
      ).toMatchObject({ ssl: false });
      expect(
        schemaGate.clientConfig("postgres://postgres:postgres@LOCALHOST:15432/medusa", {}),
      ).toMatchObject({ ssl: false });
      expect(
        schemaGate.clientConfig(
          "postgres://postgres:p@medusa-postgres.railway.internal:5432/medusa?sslmode=disable",
          {},
        ),
      ).toMatchObject({ ssl: false });
      expect(
        schemaGate.clientConfig("postgres://u:p@db.example.com:5432/medusa?ssl=false", {}),
      ).toMatchObject({ ssl: false });
    });

    it("keeps private network require fallback when sslmode is unset or require, and respects ?ssl= only without sslmode", () => {
      expect(
        schemaGate.clientConfig(
          "postgres://postgres:p@medusa-postgres.railway.internal:5432/medusa",
          {},
        ).ssl,
      ).toEqual({ rejectUnauthorized: false });
      expect(
        schemaGate.clientConfig("postgres://u:p@db.example.com:5432/medusa?sslmode=require", {})
          .ssl,
      ).toEqual({ rejectUnauthorized: false });

      const localWithSsl = schemaGate.clientConfig(
        "postgres://postgres:postgres@localhost:15432/medusa?ssl=true",
        {},
      );
      expect(localWithSsl.ssl).toEqual({ rejectUnauthorized: false });
      expect(localWithSsl.connectionString).not.toContain("ssl=");

      const disabledWithSsl = schemaGate.clientConfig(
        "postgres://u:p@db.example.com:5432/medusa?sslmode=disable&ssl=true",
        {},
      );
      expect(disabledWithSsl.ssl).toBe(false);
      expect(disabledWithSsl.connectionString).not.toContain("ssl=");

      const verifyCaWithSsl = schemaGate.clientConfig(
        "postgres://u:p@db.example.com:5432/medusa?sslmode=verify-ca&ssl=true",
        {},
      );
      expect(verifyCaWithSsl.ssl).toMatchObject({ rejectUnauthorized: true });
      expect(
        typeof (verifyCaWithSsl.ssl as { checkServerIdentity?: unknown }).checkServerIdentity,
      ).toBe("function");
      expect(verifyCaWithSsl.connectionString).not.toContain("ssl=");
    });

    it("enforces certificate verification for sslmode=verify-full and verify-ca with optional CA cert", () => {
      const dir = mkdtempSync(path.join(tmpdir(), "shopblok-schema-gate-ca-"));
      tempDirs.push(dir);
      const caPath = path.join(dir, "root.crt");
      writeFileSync(caPath, "-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n");

      const full = schemaGate.clientConfig(
        "postgres://u:p@db.example.com:5432/medusa?sslmode=verify-full",
        { PGSSLROOTCERT: caPath },
      );
      expect(full.ssl).toEqual({
        rejectUnauthorized: true,
        ca: "-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n",
      });
      expect((full.ssl as { checkServerIdentity?: unknown }).checkServerIdentity).toBeUndefined();

      const caOnly = schemaGate.clientConfig(
        `postgres://u:p@db.example.com:5432/medusa?sslmode=verify-ca&sslrootcert=${encodeURIComponent(caPath)}`,
        {},
      );
      expect(caOnly.ssl).toMatchObject({
        rejectUnauthorized: true,
        ca: "-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n",
      });
      expect(typeof (caOnly.ssl as { checkServerIdentity?: unknown }).checkServerIdentity).toBe(
        "function",
      );

      expect(() =>
        schemaGate.clientConfig("postgres://u:p@db.example.com:5432/medusa?sslmode=verify-full", {
          PGSSLROOTCERT: path.join(dir, "missing.crt"),
        }),
      ).toThrow(/ENOENT/);
    });
  });
});
