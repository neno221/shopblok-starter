// Scheduled `pg_dump` backup to private encrypted Cloudflare R2 bucket and verified restore
// runner for Railway `medusa-postgres` (M9 T141, GAP-01, D172).
//
// Security & operational invariants:
// - Zero secrets in process `argv` or logs: Postgres credentials travel strictly via child `PG*`
//   environment variables (never a connection string on the command line), and every log line is
//   scrubbed through `maskKeys`.
// - Private bucket only: uses `BACKUP_S3_BUCKET` (falling back to `S3_PRIVATE_BUCKET`) and refuses
//   if the resolved bucket matches public `S3_BUCKET`.
// - Defense-in-depth encryption: streams `pg_dump --format=custom` into a `0o700` temp dir,
//   encrypts with AES-256-GCM (`BACKUP_ENCRYPTION_KEY`, required in production unless explicitly
//   overridden), sends `x-amz-server-side-encryption: AES256`, writes SHA-256 metadata + `.sha256`
//   sidecar, prunes expired backups only after upload succeeds (always retaining `BACKUP_MIN_KEEP`),
//   and cleans up all temporary files in `finally`.
import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { open } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { maskKeys } from "./no-keys.ts";
import { parseListObjectsXml, s3Url, signS3, type S3Keys } from "./s3.ts";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export type Env = Readonly<Record<string, string | undefined>>;

export const BACKUP_PREFIX_ROOT = "backups/medusa-postgres";
export const DEFAULT_RETENTION_DAYS = 30;
export const MAX_RETENTION_DAYS = 365;
export const BACKUP_MIN_KEEP = 7;

/** 8-byte magic header identifying shopblok's AES-256-GCM encrypted backup envelope. */
export const ENVELOPE_MAGIC = Buffer.from("SBLKPG1\0", "ascii");
const IV_BYTES = 12;
const TAG_BYTES = 16;

export const BACKUP_HELP = `node scripts/backup-postgres.ts [--dry-run] [--out=<dir>] [--allow-unencrypted]

Dumps Postgres (\`pg_dump --format=custom --compress=6 --no-owner --no-privileges\`), encrypts with
AES-256-GCM when BACKUP_ENCRYPTION_KEY (64 hex chars) is set, and uploads to the private R2 bucket
(BACKUP_S3_BUCKET or S3_PRIVATE_BUCKET) with SHA-256 verification and retention pruning.

  --dry-run            validate configuration and print planned backup key without running pg_dump
  --out=<dir>          write the backup archive + .sha256 sidecar locally instead of uploading to R2
  --allow-unencrypted  permit SSE-only backups in production without BACKUP_ENCRYPTION_KEY
  -h, --help           this text`;

export const RESTORE_HELP = `node scripts/restore-postgres.ts (--file=<path> | --key=<r2-key> | --latest) [--verify-only] [--confirm-target=<db>]

Downloads (or reads locally), verifies SHA-256, decrypts (.enc) if encrypted, and restores a
Postgres custom-format backup into TARGET_DATABASE_URL (or DATABASE_URL).

  --file=<path>          restore from a local .dump or .dump.enc file
  --key=<r2-key>         download and restore a specific R2 object key from the private bucket
  --latest               download and restore the newest backup under backups/medusa-postgres/<env>/
  --verify-only          verify checksum, decryption, and \`pg_restore --list\` TOC without writing DB
  --confirm-target=<db>  required when DEPLOY_ENV=production to confirm the target database name
  -h, --help             this text`;

export type SpawnCommand = (input: {
  command: string;
  args: string[];
  env: Record<string, string | undefined>;
}) => Promise<{ stdout: string; stderr: string }>;

const value = (env: Env, name: string): string | undefined => env[name]?.trim() || undefined;

/** Parses a `postgres://` URL into `PG*` env vars so credentials never appear in `argv`. */
export function parsePgConnectionEnv(url: string): {
  pgEnv: Record<string, string>;
  database: string;
  host: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    throw new Error("Database URL is not a valid postgres:// connection string.");
  }
  if (!/^postgres(?:ql)?:$/.test(parsed.protocol)) {
    throw new Error("Database URL must use postgres:// or postgresql://.");
  }
  if (parsed.hostname === "") {
    throw new Error("Database URL has no hostname.");
  }
  for (const [k] of parsed.searchParams.entries()) {
    if (k.toLowerCase() === "host") {
      throw new Error("Database URL must not override host in query parameters.");
    }
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  if (database === "") {
    throw new Error("Database URL must specify a database name.");
  }

  const host = parsed.hostname.replace(/^\[(.*)\]$/, "$1");
  const pgEnv: Record<string, string> = {
    PGHOST: host,
    PGPORT: parsed.port || "5432",
    PGDATABASE: database,
  };
  if (parsed.username !== "") pgEnv.PGUSER = decodeURIComponent(parsed.username);
  if (parsed.password !== "") pgEnv.PGPASSWORD = decodeURIComponent(parsed.password);
  const sslmode = parsed.searchParams.get("sslmode")?.trim();
  if (sslmode) pgEnv.PGSSLMODE = sslmode;
  const sslrootcert = parsed.searchParams.get("sslrootcert")?.trim();
  if (sslrootcert) pgEnv.PGSSLROOTCERT = sslrootcert;

  return { pgEnv, database, host };
}

/** Validates a 256-bit hex encryption key (64 hex chars). Never echoes the key on error. */
export function parseEncryptionKey(raw: string | undefined): Buffer | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  if (!/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    throw new Error(
      "BACKUP_ENCRYPTION_KEY must be exactly 64 hexadecimal characters (32 random bytes, e.g. `openssl rand -hex 32`).",
    );
  }
  return Buffer.from(trimmed, "hex");
}

export function parseRetentionDays(raw: string | undefined): number {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_RETENTION_DAYS;
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(
      `BACKUP_RETENTION_DAYS must be an integer between 1 and ${MAX_RETENTION_DAYS}.`,
    );
  }
  const days = Number(trimmed);
  if (days < 1 || days > MAX_RETENTION_DAYS) {
    throw new Error(
      `BACKUP_RETENTION_DAYS must be an integer between 1 and ${MAX_RETENTION_DAYS}.`,
    );
  }
  return days;
}

export function backupPrefix(env: Env): string {
  const rawStage = (value(env, "DEPLOY_ENV") ?? "local").toLowerCase();
  const stage = /^[a-z0-9-]+$/.test(rawStage) ? rawStage : "local";
  return `${BACKUP_PREFIX_ROOT}/${stage}/`;
}

export function backupObjectKey(env: Env, now: Date, encrypted: boolean): string {
  const stamp = now
    .toISOString()
    .replace(/[:-]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
  return `${backupPrefix(env)}medusa-${stamp}.dump${encrypted ? ".enc" : ""}`;
}

/** Resolves private R2 credentials & bucket, refusing the public `S3_BUCKET`. */
export function resolveBackupR2(env: Env): { bucket: string; keys: S3Keys } {
  const bucket = value(env, "BACKUP_S3_BUCKET") ?? value(env, "S3_PRIVATE_BUCKET");
  const publicBucket = value(env, "S3_BUCKET");
  if (!bucket) {
    throw new Error("Neither BACKUP_S3_BUCKET nor S3_PRIVATE_BUCKET is set.");
  }
  if (publicBucket !== undefined && bucket === publicBucket) {
    throw new Error(
      "Backup bucket must not be the public S3_BUCKET: configure a private bucket in BACKUP_S3_BUCKET or S3_PRIVATE_BUCKET.",
    );
  }
  const endpoint = value(env, "BACKUP_S3_ENDPOINT") ?? value(env, "S3_ENDPOINT");
  const accessKeyId = value(env, "BACKUP_S3_ACCESS_KEY_ID") ?? value(env, "S3_ACCESS_KEY_ID");
  const secretAccessKey =
    value(env, "BACKUP_S3_SECRET_ACCESS_KEY") ?? value(env, "S3_SECRET_ACCESS_KEY");
  const region = value(env, "BACKUP_S3_REGION") ?? value(env, "S3_REGION") ?? "auto";
  const missing = [
    ...(endpoint ? [] : ["S3_ENDPOINT"]),
    ...(accessKeyId ? [] : ["S3_ACCESS_KEY_ID"]),
    ...(secretAccessKey ? [] : ["S3_SECRET_ACCESS_KEY"]),
  ];
  if (missing.length > 0) {
    throw new Error(`Missing R2 credentials for backup: ${missing.join(", ")}.`);
  }
  return {
    bucket,
    keys: {
      endpoint: endpoint!,
      region,
      accessKeyId: accessKeyId!,
      secretAccessKey: secretAccessKey!,
    },
  };
}

/** Computes SHA-256 hex digest and size of a file by streaming from disk. */
export async function hashFile(filePath: string): Promise<{ sha256: string; bytes: number }> {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(filePath)) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    hash.update(buf);
    bytes += buf.length;
  }
  return { sha256: hash.digest("hex"), bytes };
}

/**
 * Streams `inputPath` through AES-256-GCM into `outputPath` with format:
 * `[8-byte ENVELOPE_MAGIC][12-byte IV][ciphertext...][16-byte GCM auth tag]`.
 */
export async function encryptFile(
  inputPath: string,
  outputPath: string,
  key: Buffer,
  iv: Buffer = randomBytes(IV_BYTES),
): Promise<{ sha256: string; bytes: number }> {
  if (key.length !== 32) throw new Error("AES-256-GCM encryption requires a 32-byte key.");
  if (iv.length !== IV_BYTES) throw new Error("AES-256-GCM requires a 12-byte IV.");

  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(ENVELOPE_MAGIC);
  const hash = createHash("sha256");
  const out = createWriteStream(outputPath, { mode: 0o600 });
  let streamError: unknown;
  out.on("error", (err) => {
    streamError = err;
  });
  let bytes = 0;

  const writeChunk = async (buf: Buffer) => {
    if (streamError !== undefined) throw streamError;
    hash.update(buf);
    bytes += buf.length;
    if (!out.write(buf)) {
      await new Promise<void>((resolve, reject) => {
        const onDrain = () => {
          out.off("error", onError);
          resolve();
        };
        const onError = (err: Error) => {
          out.off("drain", onDrain);
          reject(err);
        };
        out.once("drain", onDrain);
        out.once("error", onError);
      });
    }
    if (streamError !== undefined) throw streamError;
  };

  try {
    await writeChunk(ENVELOPE_MAGIC);
    await writeChunk(iv);
    for await (const chunk of createReadStream(inputPath)) {
      const enc = cipher.update(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      if (enc.length > 0) await writeChunk(enc);
    }
    const finalBuf = cipher.final();
    if (finalBuf.length > 0) await writeChunk(finalBuf);
    const tag = cipher.getAuthTag();
    await writeChunk(tag);
    await new Promise<void>((resolve, reject) => {
      if (streamError !== undefined) {
        reject(streamError);
        return;
      }
      const onFinish = () => {
        out.off("error", onError);
        resolve();
      };
      const onError = (err: Error) => {
        out.off("finish", onFinish);
        reject(err);
      };
      out.once("finish", onFinish);
      out.once("error", onError);
      out.end();
    });
    return { sha256: hash.digest("hex"), bytes };
  } catch (error) {
    out.destroy();
    rmSync(outputPath, { force: true });
    throw error;
  }
}

/** Decrypts and authenticates an `encryptFile` envelope into `outputPath` by streaming. */
export async function decryptFile(
  inputPath: string,
  outputPath: string,
  key: Buffer,
): Promise<void> {
  if (key.length !== 32) throw new Error("AES-256-GCM decryption requires a 32-byte key.");
  const totalBytes = statSync(inputPath).size;
  const headerBytes = ENVELOPE_MAGIC.length + IV_BYTES;
  if (totalBytes < headerBytes + TAG_BYTES) {
    throw new Error("Encrypted backup file is truncated or corrupt.");
  }

  const handle = await open(inputPath, "r");
  let magic: Buffer;
  let iv: Buffer;
  let tag: Buffer;
  try {
    magic = Buffer.alloc(ENVELOPE_MAGIC.length);
    iv = Buffer.alloc(IV_BYTES);
    tag = Buffer.alloc(TAG_BYTES);
    await handle.read(magic, 0, ENVELOPE_MAGIC.length, 0);
    await handle.read(iv, 0, IV_BYTES, ENVELOPE_MAGIC.length);
    await handle.read(tag, 0, TAG_BYTES, totalBytes - TAG_BYTES);
  } finally {
    await handle.close();
  }

  if (!magic.equals(ENVELOPE_MAGIC)) {
    throw new Error("Backup file header does not match SBLKPG1 encrypted format.");
  }

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(ENVELOPE_MAGIC);
  decipher.setAuthTag(tag);

  const ciphertextEnd = totalBytes - TAG_BYTES - 1;
  try {
    if (ciphertextEnd < headerBytes) {
      // Empty plaintext archive (still verifies auth tag).
      const tail = decipher.final();
      writeFileSync(outputPath, tail, { mode: 0o600 });
      return;
    }
    await pipeline(
      createReadStream(inputPath, { start: headerBytes, end: ciphertextEnd }),
      decipher,
      createWriteStream(outputPath, { mode: 0o600 }),
    );
  } catch (error) {
    rmSync(outputPath, { force: true });
    throw new Error(
      `Failed to decrypt backup (wrong BACKUP_ENCRYPTION_KEY or tampered archive): ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export type BackupObject = { key: string; lastModified: string; size: number };

const isArchiveKey = (key: string) => key.endsWith(".dump") || key.endsWith(".dump.enc");

/**
 * Chooses expired backup keys (and matching `.sha256` sidecars) to prune after a successful backup.
 * Always retains at least `minKeep` newest archive objects regardless of age.
 */
export function selectExpiredBackups(
  objects: readonly BackupObject[],
  now: Date,
  retentionDays: number = DEFAULT_RETENTION_DAYS,
  minKeep: number = BACKUP_MIN_KEEP,
): string[] {
  const archives = objects
    .filter((obj) => isArchiveKey(obj.key))
    .sort((a, b) => {
      const diff = Date.parse(b.lastModified) - Date.parse(a.lastModified);
      return Number.isFinite(diff) && diff !== 0 ? diff : b.key.localeCompare(a.key);
    });
  const allKeys = new Set(objects.map((obj) => obj.key));
  const cutoffMs = now.getTime() - retentionDays * 86_400_000;
  const toDelete: string[] = [];

  for (let i = minKeep; i < archives.length; i++) {
    const archive = archives[i]!;
    const modifiedMs = Date.parse(archive.lastModified);
    if (!Number.isFinite(modifiedMs) || modifiedMs < cutoffMs) {
      toDelete.push(archive.key);
      const sidecar = `${archive.key}.sha256`;
      if (allKeys.has(sidecar)) toDelete.push(sidecar);
    }
  }
  return toDelete;
}

export function defaultSpawnCommand(input: {
  command: string;
  args: string[];
  env: Record<string, string | undefined>;
}): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(input.command, input.args, {
      env: input.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => outChunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => errChunks.push(chunk));
    child.on("error", reject);
    child.on("close", (code, signal) => {
      const stdout = Buffer.concat(outChunks).toString("utf8");
      const stderr = Buffer.concat(errChunks).toString("utf8");
      if (signal) {
        reject(new Error(`${input.command} terminated by signal ${signal}`));
        return;
      }
      if (code !== 0) {
        reject(
          new Error(
            `${input.command} exited with code ${code ?? 1}${stderr.trim() ? `: ${stderr.trim().slice(0, 400)}` : ""}`,
          ),
        );
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

const MAX_LIST_PAGES = 100;

export async function listBucketPrefix(input: {
  fetch: Fetch;
  keys: S3Keys;
  bucket: string;
  prefix: string;
  now: Date;
}): Promise<BackupObject[]> {
  const objects: BackupObject[] = [];
  const seenTokens = new Set<string>();
  let token: string | undefined;
  let completed = false;
  for (let page = 0; page < MAX_LIST_PAGES; page++) {
    const query: Record<string, string> = { "list-type": "2", prefix: input.prefix };
    if (token !== undefined) query["continuation-token"] = token;
    const url = s3Url(input.keys.endpoint, input.bucket, "", query);
    const headers = signS3({ method: "GET", url, keys: input.keys, now: input.now });
    const response = await input.fetch(url, { method: "GET", headers });
    const xml = await response.text();
    if (!response.ok) {
      throw new Error(`R2 ListObjectsV2 answered ${response.status}: ${xml.slice(0, 200)}`);
    }
    const parsed = parseListObjectsXml(xml);
    objects.push(...parsed.objects);
    if (!parsed.isTruncated) {
      completed = true;
      break;
    }
    const nextToken = parsed.nextContinuationToken;
    if (!nextToken) {
      throw new Error("R2 ListObjectsV2 returned IsTruncated=true without NextContinuationToken.");
    }
    if (seenTokens.has(nextToken)) {
      throw new Error("R2 ListObjectsV2 repeated a continuation token before reaching the end.");
    }
    seenTokens.add(nextToken);
    token = nextToken;
  }
  if (!completed) {
    throw new Error(
      `R2 ListObjectsV2 pagination exceeded ${MAX_LIST_PAGES} pages; refusing truncated results.`,
    );
  }
  return objects;
}

export function validateBackupObjectKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed === "") throw new Error("--key requires a non-empty R2 object key.");
  if (trimmed.startsWith("/") || trimmed.startsWith("\\") || trimmed.includes("\0")) {
    throw new Error(`Invalid backup object key "${trimmed}".`);
  }
  const segments = trimmed.split(/[\\/]/);
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new Error(`Invalid backup object key "${trimmed}" (traversal or empty path segment).`);
  }
  return trimmed;
}

export function parseSha256Sidecar(content: string, label: string): string {
  const match = /^([0-9a-f]{64})(?:\s|$)/i.exec(content.trim());
  if (!match) {
    throw new Error(`Malformed SHA-256 sidecar for ${label}.`);
  }
  return match[1]!.toLowerCase();
}

export type BackupArgs = {
  dryRun: boolean;
  outDir: string | undefined;
  allowUnencrypted: boolean;
};

export function parseBackupArgs(argv: readonly string[]): BackupArgs | "help" | { error: string } {
  const parsed: BackupArgs = { dryRun: false, outDir: undefined, allowUnencrypted: false };
  for (const arg of argv) {
    if (arg === "--dry-run") parsed.dryRun = true;
    else if (arg === "--allow-unencrypted") parsed.allowUnencrypted = true;
    else if (arg.startsWith("--out=")) {
      const dir = arg.slice("--out=".length).trim();
      if (dir === "") return { error: "--out requires a directory path." };
      parsed.outDir = dir;
    } else if (arg === "-h" || arg === "--help") return "help";
    else return { error: `Unknown option ${arg}` };
  }
  return parsed;
}

export type RestoreArgs = {
  file: string | undefined;
  key: string | undefined;
  latest: boolean;
  verifyOnly: boolean;
  confirmTarget: string | undefined;
};

export function parseRestoreArgs(
  argv: readonly string[],
): RestoreArgs | "help" | { error: string } {
  const parsed: RestoreArgs = {
    file: undefined,
    key: undefined,
    latest: false,
    verifyOnly: false,
    confirmTarget: undefined,
  };
  for (const arg of argv) {
    if (arg === "--latest") parsed.latest = true;
    else if (arg === "--verify-only") parsed.verifyOnly = true;
    else if (arg.startsWith("--file=")) {
      const file = arg.slice("--file=".length).trim();
      if (file === "") return { error: "--file requires a file path." };
      parsed.file = file;
    } else if (arg.startsWith("--key=")) {
      const rawKey = arg.slice("--key=".length).trim();
      try {
        parsed.key = validateBackupObjectKey(rawKey);
      } catch (err) {
        return { error: err instanceof Error ? err.message : String(err) };
      }
    } else if (arg.startsWith("--confirm-target="))
      parsed.confirmTarget = arg.slice("--confirm-target=".length).trim();
    else if (arg === "-h" || arg === "--help") return "help";
    else return { error: `Unknown option ${arg}` };
  }
  const sources = [parsed.file !== undefined, parsed.key !== undefined, parsed.latest].filter(
    Boolean,
  ).length;
  if (sources !== 1) {
    return { error: "Specify exactly one of --file=<path>, --key=<r2-key>, or --latest." };
  }
  return parsed;
}

function secretMaskList(env: Env): string[] {
  const out: string[] = [];
  for (const [name, val] of Object.entries(env)) {
    if (val && val.trim().length >= 8 && /TOKEN|KEY|SECRET|PASSWORD|URL|URI|PASS/.test(name)) {
      out.push(val.trim());
    }
  }
  return out;
}

export async function runPostgresBackup(input: {
  argv: readonly string[];
  env: Env;
  fetch: Fetch;
  log: (line: string) => void;
  now?: Date;
  spawnCommand?: SpawnCommand;
  pgDumpBin?: string;
}): Promise<number> {
  const masked = secretMaskList(input.env);
  const say = (line: string) => input.log(maskKeys(line, masked));
  const parsed = parseBackupArgs(input.argv);
  if (parsed === "help") {
    say(BACKUP_HELP);
    return 0;
  }
  if ("error" in parsed) {
    say(`backup-postgres: ${parsed.error}\n\n${BACKUP_HELP}`);
    return 2;
  }

  const now = input.now ?? new Date();
  const spawnCmd = input.spawnCommand ?? defaultSpawnCommand;
  const pgDumpBin = input.pgDumpBin ?? value(input.env, "PG_DUMP_BIN") ?? "pg_dump";

  try {
    const dbUrl = value(input.env, "DATABASE_URL");
    if (!dbUrl) throw new Error("DATABASE_URL is not set.");
    const conn = parsePgConnectionEnv(dbUrl);
    if (conn.pgEnv.PGPASSWORD) masked.push(conn.pgEnv.PGPASSWORD);
    const encKey = parseEncryptionKey(input.env.BACKUP_ENCRYPTION_KEY);
    const isProd = (value(input.env, "DEPLOY_ENV") ?? "").toLowerCase() === "production";
    if (isProd && encKey === undefined && !parsed.allowUnencrypted && !parsed.outDir) {
      throw new Error(
        "BACKUP_ENCRYPTION_KEY is required for production R2 backups (pass --allow-unencrypted to rely on R2 SSE-S3 alone).",
      );
    }
    const retentionDays = parseRetentionDays(input.env.BACKUP_RETENTION_DAYS);
    const key = backupObjectKey(input.env, now, encKey !== undefined);
    const r2 = parsed.outDir ? undefined : resolveBackupR2(input.env);

    say(
      `backup-postgres: database "${conn.database}" -> ${
        parsed.outDir ? `local ${parsed.outDir}` : `R2 private bucket "${r2!.bucket}" (${key})`
      } (${encKey ? "AES-256-GCM + SSE" : "unencrypted/SSE-only"})`,
    );

    if (parsed.dryRun) {
      say("backup-postgres --dry-run: validated configuration; nothing dumped or uploaded.");
      return 0;
    }

    const workdir = mkdtempSync(path.join(tmpdir(), "shopblok-pg-backup-"));
    chmodSync(workdir, 0o700);
    try {
      const rawDumpPath = path.join(workdir, "backup.dump");
      const artifactPath = encKey ? path.join(workdir, "backup.dump.enc") : rawDumpPath;

      await spawnCmd({
        command: pgDumpBin,
        args: [
          "--format=custom",
          "--compress=6",
          "--no-owner",
          "--no-privileges",
          "--file",
          rawDumpPath,
        ],
        env: {
          PATH: input.env.PATH,
          HOME: input.env.HOME,
          TMPDIR: workdir,
          ...conn.pgEnv,
        },
      });

      const stats = encKey
        ? await encryptFile(rawDumpPath, artifactPath, encKey)
        : await hashFile(rawDumpPath);

      const fileName = path.basename(key);
      const sidecarText = `${stats.sha256}  ${fileName}\n`;

      if (parsed.outDir) {
        mkdirSync(parsed.outDir, { recursive: true });
        const destArchive = path.join(parsed.outDir, fileName);
        const destSidecar = `${destArchive}.sha256`;
        copyFileSync(artifactPath, destArchive);
        chmodSync(destArchive, 0o600);
        writeFileSync(destSidecar, sidecarText, { mode: 0o600 });
        say(
          `backup-postgres: wrote ${destArchive} (${stats.bytes} bytes, sha256=${stats.sha256.slice(0, 16)}...)`,
        );
        return 0;
      }

      // Stream archive + .sha256 sidecar to private R2 bucket (no full-archive RAM buffer).
      const archiveUrl = s3Url(r2!.keys.endpoint, r2!.bucket, key);
      const archiveHeaders = signS3({
        method: "PUT",
        url: archiveUrl,
        keys: r2!.keys,
        now,
        headers: {
          "content-type": "application/octet-stream",
          "content-length": String(stats.bytes),
          "x-amz-server-side-encryption": "AES256",
          "x-amz-meta-sha256": stats.sha256,
          "x-amz-meta-encrypted": encKey ? "aes-256-gcm" : "sse-only",
        },
        payloadHash: stats.sha256,
      });
      const archiveBody = Readable.toWeb(
        createReadStream(artifactPath),
      ) as unknown as RequestInit["body"];
      const putArchive = await input.fetch(archiveUrl, {
        method: "PUT",
        headers: archiveHeaders,
        body: archiveBody,
        ...({ duplex: "half" } as Record<string, unknown>),
      });
      if (!putArchive.ok) {
        const text = await putArchive.text();
        throw new Error(`R2 upload answered ${putArchive.status}: ${text.slice(0, 200)}`);
      }

      const sidecarUrl = s3Url(r2!.keys.endpoint, r2!.bucket, `${key}.sha256`);
      const sidecarHeaders = signS3({
        method: "PUT",
        url: sidecarUrl,
        keys: r2!.keys,
        now,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "x-amz-server-side-encryption": "AES256",
        },
        body: sidecarText,
      });
      const putSidecar = await input.fetch(sidecarUrl, {
        method: "PUT",
        headers: sidecarHeaders,
        body: sidecarText,
      });
      if (!putSidecar.ok) {
        const text = await putSidecar.text();
        throw new Error(`R2 sidecar upload answered ${putSidecar.status}: ${text.slice(0, 200)}`);
      }
      say(
        `backup-postgres: uploaded ${key} (${stats.bytes} bytes, sha256=${stats.sha256.slice(0, 16)}...)`,
      );

      // Retention pruning runs strictly after the new backup has been uploaded cleanly.
      const existing = await listBucketPrefix({
        fetch: input.fetch,
        keys: r2!.keys,
        bucket: r2!.bucket,
        prefix: backupPrefix(input.env),
        now,
      });
      const expired = selectExpiredBackups(existing, now, retentionDays, BACKUP_MIN_KEEP);
      for (const oldKey of expired) {
        const delUrl = s3Url(r2!.keys.endpoint, r2!.bucket, oldKey);
        const delHeaders = signS3({ method: "DELETE", url: delUrl, keys: r2!.keys, now });
        const delRes = await input.fetch(delUrl, { method: "DELETE", headers: delHeaders });
        if (!delRes.ok && delRes.status !== 404) {
          say(`backup-postgres: warning — failed to prune ${oldKey} (HTTP ${delRes.status})`);
        }
      }
      if (expired.length > 0) {
        say(
          `backup-postgres: pruned ${expired.length} expired backup object(s) (retention ${retentionDays} d, min keep ${BACKUP_MIN_KEEP}).`,
        );
      }
      return 0;
    } finally {
      rmSync(workdir, { recursive: true, force: true });
    }
  } catch (error) {
    say(`backup-postgres: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

export async function runPostgresRestore(input: {
  argv: readonly string[];
  env: Env;
  fetch: Fetch;
  log: (line: string) => void;
  now?: Date;
  spawnCommand?: SpawnCommand;
  pgRestoreBin?: string;
}): Promise<number> {
  const masked = secretMaskList(input.env);
  const say = (line: string) => input.log(maskKeys(line, masked));
  const parsed = parseRestoreArgs(input.argv);
  if (parsed === "help") {
    say(RESTORE_HELP);
    return 0;
  }
  if ("error" in parsed) {
    say(`restore-postgres: ${parsed.error}\n\n${RESTORE_HELP}`);
    return 2;
  }

  const now = input.now ?? new Date();
  const spawnCmd = input.spawnCommand ?? defaultSpawnCommand;
  const pgRestoreBin = input.pgRestoreBin ?? value(input.env, "PG_RESTORE_BIN") ?? "pg_restore";

  const workdir = mkdtempSync(path.join(tmpdir(), "shopblok-pg-restore-"));
  chmodSync(workdir, 0o700);
  try {
    let conn: ReturnType<typeof parsePgConnectionEnv> | undefined;
    if (!parsed.verifyOnly) {
      const targetUrl = value(input.env, "TARGET_DATABASE_URL") ?? value(input.env, "DATABASE_URL");
      if (!targetUrl) {
        throw new Error("TARGET_DATABASE_URL (or DATABASE_URL) is not set.");
      }
      conn = parsePgConnectionEnv(targetUrl);
      if (conn.pgEnv.PGPASSWORD) masked.push(conn.pgEnv.PGPASSWORD);
      if (parsed.confirmTarget !== undefined && parsed.confirmTarget !== conn.database) {
        throw new Error(
          `--confirm-target="${parsed.confirmTarget}" does not match target database "${conn.database}".`,
        );
      }
      const isProd = (value(input.env, "DEPLOY_ENV") ?? "").toLowerCase() === "production";
      if (isProd && parsed.confirmTarget !== conn.database) {
        throw new Error(
          `Refusing to restore into production database "${conn.database}" without --confirm-target=${conn.database}.`,
        );
      }
    }

    const encKey = parseEncryptionKey(input.env.BACKUP_ENCRYPTION_KEY);
    let sourceLabel = "";
    let downloadedPath = "";
    let expectedSha256: string | undefined;

    if (parsed.file !== undefined) {
      if (!existsSync(parsed.file)) {
        throw new Error(`Backup file not found: ${parsed.file}`);
      }
      sourceLabel = parsed.file;
      downloadedPath = path.resolve(parsed.file);
      const sidecarPath = `${parsed.file}.sha256`;
      if (existsSync(sidecarPath)) {
        expectedSha256 = parseSha256Sidecar(readFileSync(sidecarPath, "utf8"), sidecarPath);
      }
    } else {
      const r2 = resolveBackupR2(input.env);
      let objectKey = parsed.key;
      if (parsed.latest) {
        const prefix = backupPrefix(input.env);
        const objects = await listBucketPrefix({
          fetch: input.fetch,
          keys: r2.keys,
          bucket: r2.bucket,
          prefix,
          now,
        });
        const archives = objects
          .filter((obj) => isArchiveKey(obj.key))
          .sort((a, b) => {
            const diff = Date.parse(b.lastModified) - Date.parse(a.lastModified);
            return Number.isFinite(diff) && diff !== 0 ? diff : b.key.localeCompare(a.key);
          });
        if (archives.length === 0) {
          throw new Error(`No backups found under ${prefix} in bucket "${r2.bucket}".`);
        }
        objectKey = validateBackupObjectKey(archives[0]!.key);
      }
      const safeKey = validateBackupObjectKey(objectKey!);
      sourceLabel = `r2://${r2.bucket}/${safeKey}`;
      const getUrl = s3Url(r2.keys.endpoint, r2.bucket, safeKey);
      const getHeaders = signS3({ method: "GET", url: getUrl, keys: r2.keys, now });
      const res = await input.fetch(getUrl, { method: "GET", headers: getHeaders });
      if (!res.ok) {
        throw new Error(`R2 download of ${safeKey} answered ${res.status}.`);
      }

      const rawMetaSha = res.headers.get("x-amz-meta-sha256")?.trim().toLowerCase() || undefined;
      if (rawMetaSha !== undefined && !/^[0-9a-f]{64}$/.test(rawMetaSha)) {
        throw new Error(`Malformed x-amz-meta-sha256 metadata header on ${sourceLabel}.`);
      }

      downloadedPath = path.join(
        workdir,
        safeKey.endsWith(".enc") ? "downloaded.dump.enc" : "downloaded.dump",
      );
      if (res.body !== null) {
        await pipeline(
          Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]),
          createWriteStream(downloadedPath, { mode: 0o600 }),
        );
      } else {
        writeFileSync(downloadedPath, Buffer.from(await res.arrayBuffer()), { mode: 0o600 });
      }

      // Fetch and verify `.sha256` sidecar alongside `x-amz-meta-sha256` (fail closed if missing or mismatched).
      const sidecarKey = `${safeKey}.sha256`;
      const sidecarUrl = s3Url(r2.keys.endpoint, r2.bucket, sidecarKey);
      const sidecarHeaders = signS3({ method: "GET", url: sidecarUrl, keys: r2.keys, now });
      const sidecarRes = await input.fetch(sidecarUrl, { method: "GET", headers: sidecarHeaders });
      let sidecarSha: string | undefined;
      if (sidecarRes.ok) {
        sidecarSha = parseSha256Sidecar(await sidecarRes.text(), `r2://${r2.bucket}/${sidecarKey}`);
      } else if (sidecarRes.status !== 404) {
        throw new Error(`R2 download of ${sidecarKey} answered ${sidecarRes.status}.`);
      }

      if (rawMetaSha !== undefined && sidecarSha !== undefined && rawMetaSha !== sidecarSha) {
        throw new Error(
          `SHA-256 mismatch between x-amz-meta-sha256 and ${sidecarKey} on ${sourceLabel}.`,
        );
      }
      expectedSha256 = sidecarSha ?? rawMetaSha;
      if (expectedSha256 === undefined) {
        throw new Error(
          `Missing SHA-256 digest on ${sourceLabel} (neither x-amz-meta-sha256 nor .sha256 sidecar found).`,
        );
      }
    }

    const actual = await hashFile(downloadedPath);
    if (expectedSha256 !== undefined && actual.sha256 !== expectedSha256) {
      throw new Error(
        `SHA-256 mismatch on ${sourceLabel} (expected ${expectedSha256.slice(0, 16)}..., got ${actual.sha256.slice(0, 16)}...).`,
      );
    }
    say(
      `restore-postgres: verified ${sourceLabel} (${actual.bytes} bytes, sha256=${actual.sha256.slice(0, 16)}...)`,
    );

    const encrypted = downloadedPath.endsWith(".enc");
    let dumpPath = downloadedPath;
    if (encrypted) {
      if (encKey === undefined) {
        throw new Error("Backup archive is encrypted (.enc) but BACKUP_ENCRYPTION_KEY is not set.");
      }
      dumpPath = path.join(workdir, "decrypted.dump");
      await decryptFile(downloadedPath, dumpPath, encKey);
      say("restore-postgres: decrypted AES-256-GCM envelope cleanly.");
    }
    const resolvedDumpPath = path.resolve(dumpPath);

    if (parsed.verifyOnly) {
      const toc = await spawnCmd({
        command: pgRestoreBin,
        args: ["--list", resolvedDumpPath],
        env: { PATH: input.env.PATH, HOME: input.env.HOME, TMPDIR: workdir },
      });
      const entryCount = toc.stdout
        .split(/\r?\n/)
        .filter((line) => line.trim() !== "" && !line.startsWith(";")).length;
      say(`restore-postgres --verify-only: archive TOC valid (${entryCount} entries).`);
      return 0;
    }

    await spawnCmd({
      command: pgRestoreBin,
      args: [
        "--clean",
        "--if-exists",
        "--no-owner",
        "--no-privileges",
        "--exit-on-error",
        "--dbname",
        conn!.database,
        resolvedDumpPath,
      ],
      env: {
        PATH: input.env.PATH,
        HOME: input.env.HOME,
        TMPDIR: workdir,
        ...conn!.pgEnv,
      },
    });
    say(`restore-postgres: restored "${conn!.database}" from ${sourceLabel}.`);
    return 0;
  } catch (error) {
    say(`restore-postgres: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  } finally {
    rmSync(workdir, { recursive: true, force: true });
  }
}
