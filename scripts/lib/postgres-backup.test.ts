// Unit tests for `scripts/lib/postgres-backup.ts` (M9 T141, GAP-01):
// PG* env-only credential handling, AES-256-GCM streaming encryption/decryption & tamper checks,
// private-bucket enforcement, retention pruning with min-keep floor, and verified restore.
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  BACKUP_MIN_KEEP,
  ENVELOPE_MAGIC,
  decryptFile,
  encryptFile,
  hashFile,
  listBucketPrefix,
  parseBackupArgs,
  parseEncryptionKey,
  parsePgConnectionEnv,
  parseRestoreArgs,
  parseRetentionDays,
  resolveBackupR2,
  runPostgresBackup,
  runPostgresRestore,
  selectExpiredBackups,
  type Fetch,
  type SpawnCommand,
} from "./postgres-backup.ts";

const tempDirs: string[] = [];
const makeTemp = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "shopblok-backup-test-"));
  tempDirs.push(dir);
  return dir;
};

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

const KEY_HEX = "0123456789abcdef".repeat(4);
const OTHER_KEY_HEX = "fedcba9876543210".repeat(4);
const DB_URL =
  "postgresql://medusa_user:pg-password-1234@medusa-postgres.railway.internal:5432/medusa?sslmode=require";

const BASE_R2_ENV = {
  DEPLOY_ENV: "production",
  DATABASE_URL: DB_URL,
  BACKUP_ENCRYPTION_KEY: KEY_HEX,
  S3_ENDPOINT: "https://acct.r2.cloudflarestorage.com",
  S3_REGION: "auto",
  S3_BUCKET: "shopblok-production",
  S3_PRIVATE_BUCKET: "shopblok-production-private",
  S3_ACCESS_KEY_ID: "r2-backup-access-key-id",
  S3_SECRET_ACCESS_KEY: "r2-backup-secret-access-key",
};

describe("postgres-backup helpers (M9 T141, GAP-01)", () => {
  it("parses DATABASE_URL into PG* env vars, strips IPv6 brackets, and never exposes credentials in argv", () => {
    const parsed = parsePgConnectionEnv(DB_URL);
    expect(parsed).toEqual({
      database: "medusa",
      host: "medusa-postgres.railway.internal",
      pgEnv: {
        PGHOST: "medusa-postgres.railway.internal",
        PGPORT: "5432",
        PGDATABASE: "medusa",
        PGUSER: "medusa_user",
        PGPASSWORD: "pg-password-1234",
        PGSSLMODE: "require",
      },
    });

    // IPv6 host brackets stripped for libpq PGHOST (MF-6).
    const ipv6 = parsePgConnectionEnv("postgresql://medusa:pw123456@[::1]:15432/medusa");
    expect(ipv6.host).toBe("::1");
    expect(ipv6.pgEnv.PGHOST).toBe("::1");

    expect(() => parsePgConnectionEnv("https://example.com/db")).toThrow(/postgres/);
    expect(() => parsePgConnectionEnv("postgresql://u:p@host:5432/")).toThrow(/database name/);
    expect(() => parsePgConnectionEnv(`${DB_URL}&host=localhost`)).toThrow(/override host/);
  });

  it("validates 64-hex BACKUP_ENCRYPTION_KEY without echoing bad values", () => {
    expect(parseEncryptionKey(undefined)).toBeUndefined();
    expect(parseEncryptionKey(KEY_HEX)?.length).toBe(32);
    expect(() => parseEncryptionKey("not-a-valid-secret-value")).toThrow(/64 hexadecimal/);
    try {
      parseEncryptionKey("super-secret-bad-key");
    } catch (error) {
      expect(String(error)).not.toContain("super-secret-bad-key");
    }
  });

  it("validates BACKUP_RETENTION_DAYS bounds", () => {
    expect(parseRetentionDays(undefined)).toBe(30);
    expect(parseRetentionDays("90")).toBe(90);
    for (const bad of ["0", "-5", "366", "30d", "NaN"]) {
      expect(() => parseRetentionDays(bad)).toThrow(/BACKUP_RETENTION_DAYS/);
    }
  });

  it("refuses uploading backups to the public S3_BUCKET", () => {
    expect(resolveBackupR2(BASE_R2_ENV).bucket).toBe("shopblok-production-private");
    expect(resolveBackupR2({ ...BASE_R2_ENV, BACKUP_S3_BUCKET: "shopblok-backups" }).bucket).toBe(
      "shopblok-backups",
    );
    expect(() =>
      resolveBackupR2({ ...BASE_R2_ENV, BACKUP_S3_BUCKET: "shopblok-production" }),
    ).toThrow(/public S3_BUCKET/);
  });

  it("encrypts and decrypts streams with AES-256-GCM + AAD and rejects wrong keys, tampered bytes, or missing AAD", async () => {
    const dir = makeTemp();
    const plain = path.join(dir, "plain.dump");
    const enc = path.join(dir, "plain.dump.enc");
    const dec = path.join(dir, "restored.dump");
    const payload = Buffer.concat([Buffer.from("PGDMP"), randomBytes(65_536)]);
    writeFileSync(plain, payload);

    const key = Buffer.from(KEY_HEX, "hex");
    const stats = await encryptFile(plain, enc, key);
    expect(stats.bytes).toBeGreaterThan(payload.length);
    expect(stats.sha256).toBe((await hashFile(enc)).sha256);
    expect(readFileSync(enc).includes(payload.subarray(0, 32))).toBe(false);

    await decryptFile(enc, dec, key);
    expect(readFileSync(dec).equals(payload)).toBe(true);

    // Wrong key fails authentication and leaves no partial file.
    const decBad = path.join(dir, "bad.dump");
    await expect(decryptFile(enc, decBad, Buffer.from(OTHER_KEY_HEX, "hex"))).rejects.toThrow(
      /Failed to decrypt/,
    );
    expect(existsSync(decBad)).toBe(false);

    // Tampered ciphertext byte fails GCM auth tag verification.
    const tampered = readFileSync(enc);
    tampered[30] = tampered[30]! ^ 0xff;
    const tamperedPath = path.join(dir, "tampered.dump.enc");
    writeFileSync(tamperedPath, tampered);
    await expect(decryptFile(tamperedPath, decBad, key)).rejects.toThrow(/Failed to decrypt/);

    // Tampered magic header fails header validation (Opt-4).
    const badHeader = readFileSync(enc);
    badHeader[0] = badHeader[0]! ^ 0xff;
    const badHeaderPath = path.join(dir, "bad-header.dump.enc");
    writeFileSync(badHeaderPath, badHeader);
    await expect(decryptFile(badHeaderPath, decBad, key)).rejects.toThrow(/SBLKPG1/);

    // Envelope encrypted WITHOUT ENVELOPE_MAGIC as GCM AAD fails authentication (Opt-4).
    const iv = randomBytes(12);
    const noAadCipher = createCipheriv("aes-256-gcm", key, iv);
    const noAadBody = Buffer.concat([noAadCipher.update(payload), noAadCipher.final()]);
    const noAadPath = path.join(dir, "no-aad.dump.enc");
    writeFileSync(
      noAadPath,
      Buffer.concat([ENVELOPE_MAGIC, iv, noAadBody, noAadCipher.getAuthTag()]),
    );
    await expect(decryptFile(noAadPath, decBad, key)).rejects.toThrow(/Failed to decrypt/);
  });

  it("prunes only backups older than retention while always retaining BACKUP_MIN_KEEP newest archives", () => {
    const now = new Date("2026-12-10T03:00:00Z");
    const objs = Array.from({ length: 10 }, (_, idx) => {
      const daysOld = idx * 10;
      const dt = new Date(now.getTime() - daysOld * 86_400_000).toISOString();
      const key = `backups/medusa-postgres/production/medusa-${String(idx).padStart(2, "0")}.dump.enc`;
      return [
        { key, lastModified: dt, size: 1024 },
        { key: `${key}.sha256`, lastModified: dt, size: 80 },
      ];
    }).flat();

    // Days old: 0, 10, 20, 30, 40, 50, 60 (7 kept by minKeep=7), 70, 80, 90 (3 expired + 3 sidecars = 6 deleted).
    const expired = selectExpiredBackups(objs, now, 30, BACKUP_MIN_KEEP);
    expect(expired).toEqual([
      "backups/medusa-postgres/production/medusa-07.dump.enc",
      "backups/medusa-postgres/production/medusa-07.dump.enc.sha256",
      "backups/medusa-postgres/production/medusa-08.dump.enc",
      "backups/medusa-postgres/production/medusa-08.dump.enc.sha256",
      "backups/medusa-postgres/production/medusa-09.dump.enc",
      "backups/medusa-postgres/production/medusa-09.dump.enc.sha256",
    ]);
  });

  it("parses backup and restore CLI flags cleanly and rejects invalid --key paths (MF-6)", () => {
    expect(parseBackupArgs(["--dry-run", "--out=/tmp/b"])).toEqual({
      dryRun: true,
      outDir: "/tmp/b",
      allowUnencrypted: false,
    });
    expect(parseBackupArgs(["--bad"])).toHaveProperty("error");
    expect(parseRestoreArgs(["--latest", "--verify-only"])).toEqual({
      file: undefined,
      key: undefined,
      latest: true,
      verifyOnly: true,
      confirmTarget: undefined,
    });
    expect(parseRestoreArgs([])).toHaveProperty("error");
    expect(parseRestoreArgs(["--latest", "--file=x.dump"])).toHaveProperty("error");
    expect(parseRestoreArgs(["--file="])).toHaveProperty("error");
    for (const badKey of ["", "/abs/key.dump", "../escape.dump", "a/../b.dump", "a//b.dump"]) {
      expect(parseRestoreArgs([`--key=${badKey}`]), badKey).toHaveProperty("error");
    }
  });

  it("listBucketPrefix fails closed on repeated continuation tokens or >100 pages (Opt-3)", async () => {
    const r2 = resolveBackupR2(BASE_R2_ENV);
    const repeatFetch: Fetch = async () =>
      new Response(
        `<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>same-tok</NextContinuationToken></ListBucketResult>`,
        { status: 200 },
      );
    await expect(
      listBucketPrefix({
        fetch: repeatFetch,
        keys: r2.keys,
        bucket: r2.bucket,
        prefix: "backups/",
        now: new Date("2026-12-10T03:00:00Z"),
      }),
    ).rejects.toThrow(/repeated a continuation token/);

    let page = 0;
    const overflowFetch: Fetch = async () => {
      page += 1;
      return new Response(
        `<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>tok-${page}</NextContinuationToken></ListBucketResult>`,
        { status: 200 },
      );
    };
    await expect(
      listBucketPrefix({
        fetch: overflowFetch,
        keys: r2.keys,
        bucket: r2.bucket,
        prefix: "backups/",
        now: new Date("2026-12-10T03:00:00Z"),
      }),
    ).rejects.toThrow(/exceeded 100 pages/);
  });
});

describe("runPostgresBackup + runPostgresRestore end-to-end against mock R2", () => {
  function mockR2() {
    const store = new Map<
      string,
      { body: Buffer; headers: Record<string, string>; lastModified: string }
    >();
    const fetch: Fetch = async (url, init = {}) => {
      const parsed = new URL(url);
      const method = init.method ?? "GET";
      const parts = parsed.pathname.replace(/^\/+/, "").split("/");
      const key = parts.slice(1).map(decodeURIComponent).join("/");

      if (method === "PUT") {
        const buf = Buffer.from(
          await new Response(init.body as ConstructorParameters<typeof Response>[0]).arrayBuffer(),
        );
        const headers = Object.fromEntries(
          Object.entries((init.headers as Record<string, string>) ?? {}).map(([k, v]) => [
            k.toLowerCase(),
            v,
          ]),
        );
        expect(headers["x-amz-server-side-encryption"]).toBe("AES256");
        expect(headers.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=/);
        store.set(key, { body: buf, headers, lastModified: "2026-12-10T03:00:00.000Z" });
        return new Response("", { status: 200 });
      }
      if (method === "GET" && parsed.searchParams.get("list-type") === "2") {
        const prefix = parsed.searchParams.get("prefix") ?? "";
        const contents = [...store.entries()]
          .filter(([k]) => k.startsWith(prefix))
          .map(
            ([k, v]) =>
              `<Contents><Key>${k}</Key><LastModified>${v.lastModified}</LastModified><Size>${v.body.length}</Size></Contents>`,
          )
          .join("");
        return new Response(
          `<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated>${contents}</ListBucketResult>`,
          { status: 200 },
        );
      }
      if (method === "GET") {
        const found = store.get(key);
        if (!found) return new Response("NoSuchKey", { status: 404 });
        return new Response(new Uint8Array(found.body), {
          status: 200,
          headers: {
            ...(found.headers["x-amz-meta-sha256"]
              ? { "x-amz-meta-sha256": found.headers["x-amz-meta-sha256"] }
              : {}),
          },
        });
      }
      if (method === "DELETE") {
        store.delete(key);
        return new Response("", { status: 204 });
      }
      return new Response("unexpected", { status: 500 });
    };
    return { store, fetch };
  }

  it("runs pg_dump with PG* env only, streams encrypted archive + sidecar to R2, and restores with --latest & --confirm-target", async () => {
    const r2 = mockR2();
    const logs: string[] = [];
    const dumpBytes = Buffer.from("PGDMP-synthetic-custom-archive-contents-0123456789");

    const spawnDump: SpawnCommand = async ({ command, args, env }) => {
      expect(command).toBe("pg_dump");
      // Credentials MUST NEVER appear in argv.
      for (const arg of args) {
        expect(arg).not.toContain("pg-password-1234");
        expect(arg).not.toContain("postgresql://");
      }
      expect(env.PGPASSWORD).toBe("pg-password-1234");
      expect(env.PGDATABASE).toBe("medusa");
      const fileIdx = args.indexOf("--file");
      writeFileSync(args[fileIdx + 1]!, dumpBytes);
      return { stdout: "", stderr: "" };
    };

    const backupCode = await runPostgresBackup({
      argv: [],
      env: BASE_R2_ENV,
      fetch: r2.fetch,
      log: (l) => logs.push(l),
      now: new Date("2026-12-10T03:00:00Z"),
      spawnCommand: spawnDump,
    });
    expect(backupCode, logs.join("\n")).toBe(0);
    const expectedKey = "backups/medusa-postgres/production/medusa-20261210T030000Z.dump.enc";
    expect(r2.store.has(expectedKey)).toBe(true);
    expect(r2.store.has(`${expectedKey}.sha256`)).toBe(true);
    const uploadedSha = createHash("sha256").update(r2.store.get(expectedKey)!.body).digest("hex");
    expect(r2.store.get(expectedKey)!.headers["x-amz-meta-sha256"]).toBe(uploadedSha);
    // Zero secrets in logs.
    for (const line of logs) {
      expect(line).not.toContain("pg-password-1234");
      expect(line).not.toContain(KEY_HEX);
      expect(line).not.toContain("r2-backup-secret-access-key");
    }

    // Production restore without --confirm-target is refused.
    const refusedLogs: string[] = [];
    const refusedCode = await runPostgresRestore({
      argv: ["--latest"],
      env: BASE_R2_ENV,
      fetch: r2.fetch,
      log: (l) => refusedLogs.push(l),
      spawnCommand: async () => {
        throw new Error("should not spawn pg_restore");
      },
    });
    expect(refusedCode).toBe(1);
    expect(refusedLogs.join("\n")).toContain("--confirm-target=medusa");

    // Off-production restore still refuses mismatched --confirm-target (MF-6).
    const mismatchLogs: string[] = [];
    const mismatchCode = await runPostgresRestore({
      argv: ["--latest", "--confirm-target=other_db"],
      env: { ...BASE_R2_ENV, DEPLOY_ENV: "staging" },
      fetch: r2.fetch,
      log: (l) => mismatchLogs.push(l),
      spawnCommand: async () => {
        throw new Error("should not spawn pg_restore");
      },
    });
    expect(mismatchCode).toBe(1);
    expect(mismatchLogs.join("\n")).toContain('does not match target database "medusa"');

    // --verify-only downloads, verifies SHA-256 (metadata + sidecar), decrypts, and runs `pg_restore --list`.
    const verifyLogs: string[] = [];
    const verifyCode = await runPostgresRestore({
      argv: ["--latest", "--verify-only"],
      env: BASE_R2_ENV,
      fetch: r2.fetch,
      log: (l) => verifyLogs.push(l),
      spawnCommand: async ({ command, args }) => {
        expect(command).toBe("pg_restore");
        expect(args[0]).toBe("--list");
        expect(path.isAbsolute(args[1]!)).toBe(true);
        expect(readFileSync(args[1]!).equals(dumpBytes)).toBe(true);
        return { stdout: "; Archive\n1; 1234 TABLE public product\n", stderr: "" };
      },
    });
    expect(verifyCode, verifyLogs.join("\n")).toBe(0);
    expect(verifyLogs.join("\n")).toContain("archive TOC valid (1 entries)");

    // Full restore with --confirm-target=medusa passes decrypted dump & PG* env (zero secrets in argv).
    const restoreLogs: string[] = [];
    const restoreCode = await runPostgresRestore({
      argv: ["--latest", "--confirm-target=medusa"],
      env: BASE_R2_ENV,
      fetch: r2.fetch,
      log: (l) => restoreLogs.push(l),
      spawnCommand: async ({ command, args, env }) => {
        expect(command).toBe("pg_restore");
        for (const arg of args) expect(arg).not.toContain("pg-password-1234");
        expect(env.PGPASSWORD).toBe("pg-password-1234");
        expect(path.isAbsolute(args.at(-1)!)).toBe(true);
        expect(readFileSync(args.at(-1)!).equals(dumpBytes)).toBe(true);
        return { stdout: "", stderr: "" };
      },
    });
    expect(restoreCode, restoreLogs.join("\n")).toBe(0);
    expect(restoreLogs.join("\n")).toContain('restored "medusa"');
  });

  it("verifies R2 .sha256 sidecar, rejects mismatched/malformed/missing digests, resolves dash-prefixed local files, and masks decoded PGPASSWORD (MF-6)", async () => {
    const r2 = mockR2();
    const dumpBytes = Buffer.from("PGDMP-sidecar-check-payload");
    const dumpSha = createHash("sha256").update(dumpBytes).digest("hex");
    const key = "backups/medusa-postgres/production/medusa-20261210T030000Z.dump";

    // 1. Missing both x-amz-meta-sha256 and .sha256 sidecar -> fails closed.
    r2.store.set(key, { body: dumpBytes, headers: {}, lastModified: "2026-12-10T03:00:00.000Z" });
    const missingLogs: string[] = [];
    const missingCode = await runPostgresRestore({
      argv: [`--key=${key}`, "--verify-only"],
      env: BASE_R2_ENV,
      fetch: r2.fetch,
      log: (l) => missingLogs.push(l),
    });
    expect(missingCode).toBe(1);
    expect(missingLogs.join("\n")).toContain("Missing SHA-256 digest");

    // 2. Malformed R2 .sha256 sidecar -> fails closed.
    r2.store.set(`${key}.sha256`, {
      body: Buffer.from("not-a-sha256\n"),
      headers: {},
      lastModified: "2026-12-10T03:00:00.000Z",
    });
    const badSidecarLogs: string[] = [];
    const badSidecarCode = await runPostgresRestore({
      argv: [`--key=${key}`, "--verify-only"],
      env: BASE_R2_ENV,
      fetch: r2.fetch,
      log: (l) => badSidecarLogs.push(l),
    });
    expect(badSidecarCode).toBe(1);
    expect(badSidecarLogs.join("\n")).toContain("Malformed SHA-256 sidecar");

    // 3. Metadata vs sidecar SHA-256 mismatch -> fails closed.
    r2.store.set(key, {
      body: dumpBytes,
      headers: { "x-amz-meta-sha256": "a".repeat(64) },
      lastModified: "2026-12-10T03:00:00.000Z",
    });
    r2.store.set(`${key}.sha256`, {
      body: Buffer.from(`${dumpSha}  medusa.dump\n`),
      headers: {},
      lastModified: "2026-12-10T03:00:00.000Z",
    });
    const mismatchLogs: string[] = [];
    const mismatchCode = await runPostgresRestore({
      argv: [`--key=${key}`, "--verify-only"],
      env: BASE_R2_ENV,
      fetch: r2.fetch,
      log: (l) => mismatchLogs.push(l),
    });
    expect(mismatchCode).toBe(1);
    expect(mismatchLogs.join("\n")).toContain("mismatch between x-amz-meta-sha256");

    // 4. Local dash-prefixed filename is resolved to an absolute path before pg_restore, and URL-decoded PGPASSWORD is masked.
    const dir = makeTemp();
    const dashFile = path.join(dir, "-evil.dump");
    writeFileSync(dashFile, dumpBytes);
    writeFileSync(`${dashFile}.sha256`, `${dumpSha}  -evil.dump\n`);
    const decodedLogs: string[] = [];
    const encodedPwUrl = "postgresql://medusa:dec%40ded-secret-pw@127.0.0.1:15432/medusa";
    const failRestore = await runPostgresRestore({
      argv: [`--file=${path.relative(process.cwd(), dashFile)}`],
      env: { ...BASE_R2_ENV, DEPLOY_ENV: "staging", TARGET_DATABASE_URL: encodedPwUrl },
      fetch: r2.fetch,
      log: (l) => decodedLogs.push(l),
      spawnCommand: async ({ args }) => {
        expect(path.isAbsolute(args.at(-1)!)).toBe(true);
        expect(args.at(-1)!).not.toMatch(/^-/);
        throw new Error("pg_restore failed with dec@ded-secret-pw");
      },
    });
    expect(failRestore).toBe(1);
    expect(decodedLogs.join("\n")).not.toContain("dec@ded-secret-pw");
  });

  it("refuses production R2 backup when BACKUP_ENCRYPTION_KEY is missing unless --allow-unencrypted is set", async () => {
    const r2 = mockR2();
    const { BACKUP_ENCRYPTION_KEY: _drop, ...noKeyEnv } = BASE_R2_ENV;
    const logs: string[] = [];
    const code = await runPostgresBackup({
      argv: ["--dry-run"],
      env: noKeyEnv,
      fetch: r2.fetch,
      log: (l) => logs.push(l),
    });
    expect(code).toBe(1);
    expect(logs.join("\n")).toContain("BACKUP_ENCRYPTION_KEY is required");
  });
});
