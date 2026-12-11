// Serialized Payload CMS database migration runner for Vercel builds (M9 T141, ARCH-03, D172).
//
// Concurrent Vercel builds (for example two rapid pushes or a manual redeploy alongside a merge)
// would otherwise run `payload migrate` at the same time and race on DDL and `payload_migrations`.
// This script acquires a Postgres session-level advisory lock (`pg_advisory_lock`) before spawning
// `pnpm exec payload migrate` and always releases the lock on exit, error, or termination signal.
//
// Connection URL precedence (direct/unpooled preferred so session locks and DDL bypass PgBouncer):
//   1. PAYLOAD_DATABASE_URL_DIRECT
//   2. DATABASE_URL_UNPOOLED (Neon's Vercel integration variable)
//   3. PAYLOAD_DATABASE_URL
//   4. DATABASE_URI
//
// Honors `sslmode=verify-full` / `verify-ca` and optional `PGSSLROOTCERT` / `sslrootcert`.
// `MIGRATE_LOCK_TIMEOUT_SECONDS` (default 300, bounded 0..3600) fails fast on lock contention.
// Prints variable names and status only — never a URL, password, or secret value.
import { spawn } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Fixed 32-bit advisory lock key pair (`"shbl"`, `"migr"`). */
export const LOCK_KEY_1 = 0x7368626c;
export const LOCK_KEY_2 = 0x6d696772;

export const DEFAULT_LOCK_TIMEOUT_SECONDS = 300;
export const MAX_LOCK_TIMEOUT_SECONDS = 3600;

export const DATABASE_URL_VARS = [
  "PAYLOAD_DATABASE_URL_DIRECT",
  "DATABASE_URL_UNPOOLED",
  "PAYLOAD_DATABASE_URL",
  "DATABASE_URI",
];

export function parseLockTimeoutSeconds(raw = process.env.MIGRATE_LOCK_TIMEOUT_SECONDS) {
  if (raw === undefined) return DEFAULT_LOCK_TIMEOUT_SECONDS;
  const trimmed = String(raw).trim();
  if (trimmed === "") return DEFAULT_LOCK_TIMEOUT_SECONDS;
  const seconds = Number(trimmed);
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > MAX_LOCK_TIMEOUT_SECONDS) {
    throw new Error(
      `MIGRATE_LOCK_TIMEOUT_SECONDS must be a finite number between 0 and ${MAX_LOCK_TIMEOUT_SECONDS} (got ${JSON.stringify(raw)})`,
    );
  }
  return seconds;
}

export function isPooledUrl(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const port = parsed.port;
    const pgbouncer = parsed.searchParams.get("pgbouncer")?.toLowerCase() === "true";
    return host.includes("-pooler.") || port === "6432" || port === "6543" || pgbouncer;
  } catch {
    return false;
  }
}

export function resolveDatabaseUrl(env = process.env) {
  for (const variable of DATABASE_URL_VARS) {
    const raw = (env[variable] ?? "").trim();
    if (raw === "") continue;
    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      throw new Error(`${variable} is not a valid postgres:// URL`);
    }
    if (!/^postgres(?:ql)?:$/.test(parsed.protocol) || parsed.hostname === "") {
      throw new Error(`${variable} must be a postgres:// or postgresql:// URL with a host`);
    }
    return { variable, url: raw, pooled: isPooledUrl(raw) };
  }
  throw new Error(`No Payload database URL is set (checked ${DATABASE_URL_VARS.join(", ")})`);
}

export function clientConfig(url, env = process.env) {
  const parsed = new URL(url);
  if (!/^postgres(?:ql)?:$/.test(parsed.protocol) || parsed.hostname === "") {
    throw new Error("Database URL must be a postgres:// or postgresql:// URL with a host");
  }
  const local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(parsed.hostname.toLowerCase());

  const sslModes = [];
  const sslParams = [];
  const rootCerts = [];
  for (const [rawKey, rawVal] of parsed.searchParams.entries()) {
    const key = rawKey.toLowerCase();
    const val = rawVal.trim();
    if (key === "host") {
      throw new Error("Database URL must not override host in query parameters");
    }
    if (key === "sslmode") sslModes.push(val.toLowerCase());
    else if (key === "ssl") sslParams.push(val.toLowerCase());
    else if (key === "sslrootcert") rootCerts.push(val);
  }
  if (sslModes.length > 1) {
    throw new Error("Database URL has duplicate sslmode query parameters");
  }
  if (sslParams.length > 1) {
    throw new Error("Database URL has duplicate ssl query parameters");
  }
  if (rootCerts.length > 1) {
    throw new Error("Database URL has duplicate sslrootcert query parameters");
  }

  const sslmode = sslModes[0] || (env.PGSSLMODE ?? "").trim().toLowerCase();
  const sslParam = sslParams[0] ?? "";
  const rootCertPath = rootCerts[0] || (env.PGSSLROOTCERT ?? "").trim();

  if (sslParam !== "" && !["true", "false", "1", "0"].includes(sslParam)) {
    throw new Error(`Unsupported ssl query parameter "${sslParam}"`);
  }
  if (sslmode !== "" && sslmode !== "disable" && (sslParam === "false" || sslParam === "0")) {
    throw new Error(`Conflicting ssl=${sslParam} and sslmode=${sslmode} in database URL`);
  }
  if (sslmode === "disable" && (sslParam === "true" || sslParam === "1")) {
    throw new Error(`Conflicting ssl=${sslParam} and sslmode=disable in database URL`);
  }

  // Strip libpq TLS query params so pg-connection-string does not override the explicit `ssl` object.
  for (const key of [...new Set(parsed.searchParams.keys())]) {
    if (["sslmode", "ssl", "sslrootcert", "uselibpqcompat"].includes(key.toLowerCase())) {
      parsed.searchParams.delete(key);
    }
  }

  let ssl;
  if (sslmode === "verify-full" || sslmode === "verify-ca") {
    const ca = rootCertPath !== "" ? readFileSync(rootCertPath, "utf8") : undefined;
    ssl = {
      rejectUnauthorized: true,
      ...(sslmode === "verify-ca" ? { checkServerIdentity: () => undefined } : {}),
      ...(ca !== undefined ? { ca } : {}),
    };
  } else if (sslmode === "disable") {
    ssl = false;
  } else if (sslmode === "require" || sslmode === "no-verify") {
    ssl = { rejectUnauthorized: false };
  } else if (sslmode === "" && (sslParam === "false" || sslParam === "0")) {
    ssl = false;
  } else if (sslmode === "" && (sslParam === "true" || sslParam === "1")) {
    ssl = { rejectUnauthorized: false };
  } else if (local && (sslmode === "" || sslmode === "prefer" || sslmode === "allow")) {
    ssl = false;
  } else if (sslmode === "prefer" || sslmode === "allow") {
    ssl = { rejectUnauthorized: false };
  } else if (sslmode === "") {
    // Internet-facing Postgres defaults to strict certificate verification.
    ssl = { rejectUnauthorized: true };
  } else {
    throw new Error(`Unsupported sslmode "${sslmode}"`);
  }

  return {
    connectionString: parsed.toString(),
    ssl,
    keepAlive: true,
  };
}

export function loadPg() {
  const req = createRequire(import.meta.url);
  try {
    const dbPostgresPath = req.resolve("@payloadcms/db-postgres");
    return createRequire(dbPostgresPath)("pg");
  } catch {
    return req("pg");
  }
}

function isLockTimeoutError(error) {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? error.code : undefined;
  return code === "55P03";
}

/**
 * Acquires a Postgres session-level advisory lock, invokes `fn`, and guarantees `pg_advisory_unlock`
 * and `client.end()` in `finally` regardless of success or failure.
 */
export async function withMigrationLock(options, fn) {
  const {
    url,
    env = process.env,
    timeoutSeconds: rawTimeoutSeconds,
    lockKey1 = LOCK_KEY_1,
    lockKey2 = LOCK_KEY_2,
    createClient,
    log = (line) => console.log(line),
  } = options;

  if (rawTimeoutSeconds !== undefined && String(rawTimeoutSeconds).trim() === "") {
    throw new Error(
      `MIGRATE_LOCK_TIMEOUT_SECONDS must be a finite number between 0 and ${MAX_LOCK_TIMEOUT_SECONDS} (got ${JSON.stringify(rawTimeoutSeconds)})`,
    );
  }
  const timeoutSeconds =
    rawTimeoutSeconds === undefined
      ? parseLockTimeoutSeconds(env.MIGRATE_LOCK_TIMEOUT_SECONDS)
      : parseLockTimeoutSeconds(rawTimeoutSeconds);

  const config = clientConfig(url, env);
  const client = createClient ? createClient(config) : new (loadPg().Client)(config);

  let connectionLostError;
  if (typeof client.on === "function") {
    client.on("error", (err) => {
      connectionLostError = err;
    });
  }

  await client.connect();
  let locked = false;
  try {
    if (timeoutSeconds === 0) {
      const result = await client.query(
        "SELECT pg_try_advisory_lock($1::int4, $2::int4) AS acquired",
        [lockKey1, lockKey2],
      );
      if (result.rows?.[0]?.acquired !== true) {
        throw new Error(
          `timed out after 0 s waiting for the migration advisory lock (another build is migrating)`,
        );
      }
      locked = true;
    } else {
      const timeoutMs = Math.max(1, Math.round(timeoutSeconds * 1000));
      await client.query(`SET lock_timeout = '${timeoutMs}ms'`);
      try {
        await client.query("SELECT pg_advisory_lock($1::int4, $2::int4)", [lockKey1, lockKey2]);
        locked = true;
      } catch (error) {
        if (isLockTimeoutError(error)) {
          throw new Error(
            `timed out after ${timeoutSeconds} s waiting for the migration advisory lock (another build is migrating)`,
          );
        }
        throw error;
      } finally {
        try {
          await client.query("RESET lock_timeout");
        } catch {
          // Best-effort reset if connection is already broken.
        }
      }
    }

    log("locked-migrate: advisory lock acquired");
    const result = await fn({ client });
    if (connectionLostError !== undefined) {
      throw new Error(
        `advisory lock connection dropped during migration (${connectionLostError instanceof Error ? connectionLostError.message : String(connectionLostError)})`,
      );
    }
    return result;
  } finally {
    if (locked) {
      try {
        await client.query("SELECT pg_advisory_unlock($1::int4, $2::int4)", [lockKey1, lockKey2]);
        log("locked-migrate: advisory lock released");
      } catch {
        // Closing the session below also releases any Postgres session advisory lock.
      }
    }
    try {
      await client.end();
    } catch {
      // Best-effort close.
    }
  }
}

function defaultRunMigrate({ cwd, env }) {
  return new Promise((resolve, reject) => {
    const child = spawn("pnpm", ["exec", "payload", "migrate"], {
      cwd,
      env,
      stdio: "inherit",
      shell: process.platform === "win32",
    });

    const forward = (signal) => {
      if (!child.killed) {
        try {
          child.kill(signal);
        } catch {
          // Ignore if child already exited.
        }
      }
    };
    const onSigint = () => forward("SIGINT");
    const onSigterm = () => forward("SIGTERM");
    process.on("SIGINT", onSigint);
    process.on("SIGTERM", onSigterm);

    const cleanupSignals = () => {
      process.off("SIGINT", onSigint);
      process.off("SIGTERM", onSigterm);
    };

    child.on("error", (error) => {
      cleanupSignals();
      reject(error);
    });
    child.on("close", (code, signal) => {
      cleanupSignals();
      if (signal) {
        reject(new Error(`payload migrate terminated by signal ${signal}`));
        return;
      }
      if (code !== 0) {
        reject(new Error(`payload migrate exited with code ${code ?? 1}`));
        return;
      }
      resolve();
    });
  });
}

export async function runLockedMigrate(options = {}) {
  const {
    env = process.env,
    cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
    createClient,
    runCommand = defaultRunMigrate,
    log = (line) => console.log(line),
    lockKey1 = LOCK_KEY_1,
    lockKey2 = LOCK_KEY_2,
  } = options;

  const timeoutSeconds = parseLockTimeoutSeconds(env.MIGRATE_LOCK_TIMEOUT_SECONDS);
  const resolved = resolveDatabaseUrl(env);
  log(
    `locked-migrate: acquiring Postgres advisory lock via ${resolved.variable} (timeout ${timeoutSeconds} s)`,
  );
  if (resolved.pooled) {
    log(
      "locked-migrate: note — using a pooled URL; set PAYLOAD_DATABASE_URL_DIRECT or DATABASE_URL_UNPOOLED to run session locks and DDL directly against Neon.",
    );
  }

  const childEnv = {
    ...env,
    PAYLOAD_DATABASE_URL: resolved.url,
  };

  return withMigrationLock(
    {
      url: resolved.url,
      env,
      timeoutSeconds,
      lockKey1,
      lockKey2,
      createClient,
      log,
    },
    async () => {
      await runCommand({ cwd, env: childEnv });
    },
  );
}

function isDirectRun() {
  const entry = process.argv[1];
  if (typeof entry !== "string" || entry === "") return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  try {
    await runLockedMigrate();
  } catch (error) {
    console.error(`locked-migrate: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
