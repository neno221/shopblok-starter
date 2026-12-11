// Unit & concurrency tests for `apps/storefront/scripts/locked-migrate.mjs` (M9 T141, ARCH-03).
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

type FakeClient = {
  connect: () => Promise<void>;
  query: (sql: string, params?: unknown[]) => Promise<{ rows?: Record<string, unknown>[] }>;
  end: () => Promise<void>;
  on?: (event: string, listener: (err: Error) => void) => void;
};

type LockedMigrateModule = {
  LOCK_KEY_1: number;
  LOCK_KEY_2: number;
  DEFAULT_LOCK_TIMEOUT_SECONDS: number;
  MAX_LOCK_TIMEOUT_SECONDS: number;
  parseLockTimeoutSeconds: (raw?: string) => number;
  resolveDatabaseUrl: (env?: Readonly<Record<string, string | undefined>>) => {
    variable: string;
    url: string;
    pooled: boolean;
  };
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
    keepAlive: boolean;
  };
  withMigrationLock: <T>(
    options: {
      url: string;
      env?: Readonly<Record<string, string | undefined>>;
      timeoutSeconds?: number;
      lockKey1?: number;
      lockKey2?: number;
      createClient?: (config: unknown) => FakeClient;
      log?: (line: string) => void;
    },
    fn: () => Promise<T>,
  ) => Promise<T>;
  runLockedMigrate: (options?: {
    env?: Readonly<Record<string, string | undefined>>;
    cwd?: string;
    createClient?: (config: unknown) => FakeClient;
    runCommand?: (input: { cwd: string; env: Record<string, string | undefined> }) => Promise<void>;
    log?: (line: string) => void;
  }) => Promise<void>;
};

const lockedMigratePath = path.resolve(
  import.meta.dirname,
  "../../apps/storefront/scripts/locked-migrate.mjs",
);
const mod = (await import(pathToFileURL(lockedMigratePath).href)) as LockedMigrateModule;

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

/**
 * In-memory Postgres advisory-lock simulator matching Postgres `lock_timeout` + `pg_advisory_lock`
 * + `pg_try_advisory_lock` + `pg_advisory_unlock` + release-on-`end()` semantics so concurrency
 * serialization, error cleanup, and lock timeouts are always proven in unit tests without a DB.
 */
function createAdvisoryLockBroker() {
  const held = new Map<string, number>();
  const waiters = new Map<string, Array<{ resolve: () => void; reject: (err: Error) => void }>>();
  let nextClientId = 0;

  const keyOf = (params?: unknown[]) => `${String(params?.[0])}:${String(params?.[1])}`;

  const releaseKey = (key: string, clientId: number) => {
    if (held.get(key) !== clientId) return;
    held.delete(key);
    const queue = waiters.get(key);
    const next = queue?.shift();
    if (next) next.resolve();
  };

  return {
    createClient(): FakeClient {
      const id = ++nextClientId;
      const ownedKeys = new Set<string>();
      let lockTimeoutMs = 0;
      let ended = false;

      return {
        async connect() {},
        async query(sql: string, params?: unknown[]) {
          if (ended) throw new Error("Client already ended");
          const setMatch = /^SET lock_timeout = '(\d+)ms'$/.exec(sql);
          if (setMatch) {
            lockTimeoutMs = Number(setMatch[1]);
            return { rows: [] };
          }
          if (sql === "RESET lock_timeout") {
            lockTimeoutMs = 0;
            return { rows: [] };
          }
          if (sql.includes("pg_try_advisory_lock")) {
            const key = keyOf(params);
            if (!held.has(key)) {
              held.set(key, id);
              ownedKeys.add(key);
              return { rows: [{ acquired: true }] };
            }
            return { rows: [{ acquired: false }] };
          }
          if (sql.includes("pg_advisory_lock")) {
            const key = keyOf(params);
            if (!held.has(key)) {
              held.set(key, id);
              ownedKeys.add(key);
              return { rows: [] };
            }
            await new Promise<void>((resolve, reject) => {
              const queue = waiters.get(key) ?? [];
              const entry = {
                resolve: () => {
                  clearTimeout(timer);
                  held.set(key, id);
                  ownedKeys.add(key);
                  resolve();
                },
                reject: (err: Error) => {
                  clearTimeout(timer);
                  reject(err);
                },
              };
              const timer =
                lockTimeoutMs > 0
                  ? setTimeout(() => {
                      const idx = queue.indexOf(entry);
                      if (idx !== -1) queue.splice(idx, 1);
                      const err = Object.assign(
                        new Error("canceling statement due to lock timeout"),
                        {
                          code: "55P03",
                        },
                      );
                      reject(err);
                    }, lockTimeoutMs)
                  : undefined;
              queue.push(entry);
              waiters.set(key, queue);
            });
            return { rows: [] };
          }
          if (sql.includes("pg_advisory_unlock")) {
            const key = keyOf(params);
            ownedKeys.delete(key);
            releaseKey(key, id);
            return { rows: [{ pg_advisory_unlock: true }] };
          }
          return { rows: [] };
        },
        async end() {
          ended = true;
          for (const key of ownedKeys) releaseKey(key, id);
          ownedKeys.clear();
        },
      };
    },
    isHeld: () => held.size > 0,
  };
}

describe("locked-migrate.mjs (M9 T141, ARCH-03)", () => {
  describe("parseLockTimeoutSeconds", () => {
    it("defaults to 300 and accepts finite values in 0..3600", () => {
      expect(mod.parseLockTimeoutSeconds(undefined)).toBe(300);
      expect(mod.parseLockTimeoutSeconds("")).toBe(300);
      expect(mod.parseLockTimeoutSeconds("0")).toBe(0);
      expect(mod.parseLockTimeoutSeconds("0.5")).toBe(0.5);
      expect(mod.parseLockTimeoutSeconds("3600")).toBe(3600);
    });

    it("rejects non-numeric, negative, NaN, infinite, or out-of-range values", () => {
      for (const bad of ["abc", "10s", "-1", "3601", "Infinity", "NaN"]) {
        expect(() => mod.parseLockTimeoutSeconds(bad)).toThrow(/MIGRATE_LOCK_TIMEOUT_SECONDS/);
      }
    });
  });

  describe("resolveDatabaseUrl", () => {
    const direct = "postgresql://u:pw@ep-1.eu-central-1.aws.neon.tech/neondb?sslmode=verify-full";
    const unpooled = "postgresql://u:pw@ep-2.eu-central-1.aws.neon.tech/neondb?sslmode=verify-full";
    const pooled =
      "postgresql://u:pw@ep-1-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=verify-full";
    const fallback = "postgres://postgres:postgres@localhost:15432/payload";

    it("prefers PAYLOAD_DATABASE_URL_DIRECT > DATABASE_URL_UNPOOLED > PAYLOAD_DATABASE_URL > DATABASE_URI", () => {
      expect(
        mod.resolveDatabaseUrl({
          PAYLOAD_DATABASE_URL_DIRECT: direct,
          DATABASE_URL_UNPOOLED: unpooled,
          PAYLOAD_DATABASE_URL: pooled,
          DATABASE_URI: fallback,
        }),
      ).toEqual({ variable: "PAYLOAD_DATABASE_URL_DIRECT", url: direct, pooled: false });

      expect(
        mod.resolveDatabaseUrl({
          DATABASE_URL_UNPOOLED: unpooled,
          PAYLOAD_DATABASE_URL: pooled,
        }),
      ).toEqual({ variable: "DATABASE_URL_UNPOOLED", url: unpooled, pooled: false });

      expect(mod.resolveDatabaseUrl({ PAYLOAD_DATABASE_URL: pooled })).toEqual({
        variable: "PAYLOAD_DATABASE_URL",
        url: pooled,
        pooled: true,
      });

      expect(mod.resolveDatabaseUrl({ DATABASE_URI: fallback })).toEqual({
        variable: "DATABASE_URI",
        url: fallback,
        pooled: false,
      });
    });

    it("throws on missing or invalid URLs without leaking credentials", () => {
      expect(() => mod.resolveDatabaseUrl({})).toThrow(/No Payload database URL/);
      expect(() =>
        mod.resolveDatabaseUrl({ PAYLOAD_DATABASE_URL: "https://user:secret@example.com/db" }),
      ).toThrow(/PAYLOAD_DATABASE_URL/);
    });
  });

  describe("clientConfig TLS handling", () => {
    it("honors verify-full, verify-ca, optional CA cert, disable, localhost, and strict remote default", () => {
      const dir = mkdtempSync(path.join(tmpdir(), "shopblok-locked-migrate-ca-"));
      tempDirs.push(dir);
      const caPath = path.join(dir, "ca.pem");
      writeFileSync(caPath, "-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n");

      const full = mod.clientConfig(
        "postgresql://u:p@ep-1.aws.neon.tech/neondb?sslmode=verify-full",
        { PGSSLROOTCERT: caPath },
      );
      expect(full.ssl).toEqual({
        rejectUnauthorized: true,
        ca: "-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n",
      });
      expect(full.connectionString).not.toContain("sslmode=");
      expect(full.keepAlive).toBe(true);

      const verifyCa = mod.clientConfig(
        `postgresql://u:p@ep-1.aws.neon.tech/neondb?sslmode=verify-ca&sslrootcert=${encodeURIComponent(caPath)}`,
        {},
      );
      expect(verifyCa.ssl).toMatchObject({ rejectUnauthorized: true });
      expect(typeof (verifyCa.ssl as { checkServerIdentity?: unknown }).checkServerIdentity).toBe(
        "function",
      );

      expect(mod.clientConfig("postgres://postgres:postgres@localhost:15432/payload", {}).ssl).toBe(
        false,
      );
      expect(
        mod.clientConfig("postgresql://u:p@ep-1.aws.neon.tech/neondb?sslmode=disable", {}).ssl,
      ).toBe(false);
      expect(mod.clientConfig("postgresql://u:p@ep-1.aws.neon.tech/neondb", {}).ssl).toEqual({
        rejectUnauthorized: true,
      });

      // Case-insensitive SSLMODE / SSLROOTCERT and fail-closed on duplicates, conflicts, and ?host=.
      expect(
        mod.clientConfig("postgresql://u:p@ep-1.neon.example/neondb?SSLMODE=VERIFY-FULL", {}).ssl,
      ).toEqual({ rejectUnauthorized: true });
      expect(() =>
        mod.clientConfig(
          "postgresql://u:p@ep-1.neon.example/neondb?sslmode=verify-full&SSLMODE=disable",
          {},
        ),
      ).toThrow(/duplicate sslmode/i);
      expect(() =>
        mod.clientConfig(
          "postgresql://u:p@ep-1.neon.example/neondb?sslmode=verify-full&SSL=false",
          {},
        ),
      ).toThrow(/Conflicting ssl=false/);
      expect(() =>
        mod.clientConfig("postgresql://u:p@ep-1.neon.example/neondb?sslmode=disable&ssl=1", {}),
      ).toThrow(/Conflicting ssl=1/);
      expect(() =>
        mod.clientConfig(
          "postgresql://u:p@ep-1.neon.example/neondb?HOST=localhost&sslmode=verify-full",
          {},
        ),
      ).toThrow(/override host/i);
    });

    it("rejects invalid timeoutSeconds passed directly to withMigrationLock (MF-7)", async () => {
      const broker = createAdvisoryLockBroker();
      for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY, 3601, ""]) {
        await expect(
          mod.withMigrationLock(
            {
              url: "postgresql://u:p@ep-1.neon.example/neondb?sslmode=verify-full",
              timeoutSeconds: bad as unknown as number,
              createClient: () => broker.createClient(),
              log: () => {},
            },
            async () => "never",
          ),
        ).rejects.toThrow(/MIGRATE_LOCK_TIMEOUT_SECONDS/);
      }
    });
  });

  describe("concurrency serialization, cleanup, and fail-fast timeout", () => {
    const directUrl =
      "postgresql://u:secret-pw@ep-1.eu-central-1.neon.example/neondb?sslmode=verify-full";

    it("serializes two simultaneous runLockedMigrate invocations so they never overlap, and passes direct URL to child env without logging secrets", async () => {
      const broker = createAdvisoryLockBroker();
      const events: string[] = [];
      const logs: string[] = [];
      let active = 0;
      let maxConcurrent = 0;
      const seenChildUrls: string[] = [];

      const runOne = (label: string) =>
        mod.runLockedMigrate({
          env: {
            PAYLOAD_DATABASE_URL_DIRECT: directUrl,
            PAYLOAD_DATABASE_URL:
              "postgresql://u:secret-pw@ep-1-pooler.eu-central-1.neon.example/neondb?sslmode=verify-full",
            MIGRATE_LOCK_TIMEOUT_SECONDS: "5",
          },
          createClient: () => broker.createClient(),
          log: (line) => logs.push(line),
          runCommand: async ({ env }) => {
            seenChildUrls.push(env.PAYLOAD_DATABASE_URL ?? "");
            active += 1;
            maxConcurrent = Math.max(maxConcurrent, active);
            events.push(`start:${label}`);
            await new Promise((resolve) => setTimeout(resolve, 60));
            events.push(`end:${label}`);
            active -= 1;
          },
        });

      await Promise.all([runOne("A"), runOne("B")]);

      expect(maxConcurrent).toBe(1);
      expect(events).toEqual(["start:A", "end:A", "start:B", "end:B"]);
      expect(seenChildUrls).toEqual([directUrl, directUrl]);
      expect(broker.isHeld()).toBe(false);
      for (const line of logs) {
        expect(line).not.toContain("secret-pw");
      }
    });

    it("releases the advisory lock cleanly when migration throws, unblocking the next waiter", async () => {
      const broker = createAdvisoryLockBroker();
      const first = mod.withMigrationLock(
        {
          url: directUrl,
          timeoutSeconds: 2,
          createClient: () => broker.createClient(),
          log: () => {},
        },
        async () => {
          await new Promise((resolve) => setTimeout(resolve, 30));
          throw new Error("migration boom");
        },
      );

      // Start second slightly after first acquires lock.
      await new Promise((resolve) => setTimeout(resolve, 5));
      const second = mod.withMigrationLock(
        {
          url: directUrl,
          timeoutSeconds: 2,
          createClient: () => broker.createClient(),
          log: () => {},
        },
        async () => "recovered",
      );

      await expect(first).rejects.toThrow("migration boom");
      await expect(second).resolves.toBe("recovered");
      expect(broker.isHeld()).toBe(false);
    });

    it("fails fast on lock timeout (both timeout=0 try-lock and timeout>0 lock_timeout)", async () => {
      const broker = createAdvisoryLockBroker();
      let releaseHolder!: () => void;
      const holderReady = new Promise<void>((resolve) => {
        void mod.withMigrationLock(
          {
            url: directUrl,
            timeoutSeconds: 2,
            createClient: () => broker.createClient(),
            log: () => {},
          },
          () =>
            new Promise<void>((done) => {
              releaseHolder = done;
              resolve();
            }),
        );
      });
      await holderReady;

      await expect(
        mod.withMigrationLock(
          {
            url: directUrl,
            timeoutSeconds: 0,
            createClient: () => broker.createClient(),
            log: () => {},
          },
          async () => "never",
        ),
      ).rejects.toThrow(/timed out after 0 s/);

      await expect(
        mod.withMigrationLock(
          {
            url: directUrl,
            timeoutSeconds: 0.04,
            createClient: () => broker.createClient(),
            log: () => {},
          },
          async () => "never",
        ),
      ).rejects.toThrow(/timed out after 0\.04 s/);

      releaseHolder();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(broker.isHeld()).toBe(false);
    });
  });
});
