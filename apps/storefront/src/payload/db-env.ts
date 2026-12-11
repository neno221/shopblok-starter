import { BUILD_DB_POOL_MAX, isBuildPhase } from "../lib/build-workers";
import { deployEnv, EnvError, firstUserClosed, type RawEnv } from "../lib/env-shared";

export type PayloadDbEnv = RawEnv & {
  PAYLOAD_DB_PUSH?: string | undefined;
  PAYLOAD_DB_POOL_MAX?: string | undefined;
};

/**
 * D15: the compose stack's Postgres on its host port, used in local development/test only
 * (`deployEnv(source) === undefined`). Never used under `NODE_ENV=production` or deployments
 * (M9 T138, ARCH-09).
 */
export const DEFAULT_LOCAL_DATABASE_URL = "postgres://postgres:postgres@localhost:15432/payload";

/** Connections per function/server instance on a deployment or `NODE_ENV=production` (M7 D136, M9 T138). */
export const DEPLOYED_POOL_MAX = 3;

/** Upper bound for explicit `PAYLOAD_DB_POOL_MAX` overrides (M9 T138, ARCH-09). */
export const MAX_POOL_CAP = 50;

/**
 * Payload Postgres safety flags keyed on `deployEnv()` rather than `NODE_ENV` (M9 T130, SEC-15):
 * - Any deployment (`staging` or `production`) refuses `PAYLOAD_DB_PUSH=true` (schema changes are
 *   saved migrations, D9; DDL push in a deployment would risk destructive column/table drops).
 * - `disableCreateDatabase` is enabled on every deployment (`staging` or `production`), even if
 *   a CLI script runs with `NODE_ENV` unset or `development`.
 */
export function payloadDbSettings(source: PayloadDbEnv = process.env): {
  push: boolean;
  disableCreateDatabase: boolean;
} {
  const stage = deployEnv(source);
  const pushRequested = (source.PAYLOAD_DB_PUSH ?? "").trim().toLowerCase() === "true";
  if (stage !== undefined && pushRequested) {
    throw new EnvError(
      `PAYLOAD_DB_PUSH=true is forbidden when deployEnv is "${stage}" (schema changes must use migrations).`,
    );
  }
  return {
    push: stage === undefined && pushRequested,
    disableCreateDatabase: stage !== undefined,
  };
}

/**
 * Pool startup `options` for Payload Postgres (M9 T131 / D172):
 * Neon's PgBouncer pooler (`-pooler.` host, port 6432/6543, or `pgbouncer=true`) rejects
 * `options=-c jit=off` as an unsupported startup parameter, so omit `options` on pooled URIs
 * (disable JIT on the Neon role via `ALTER ROLE ... SET jit = off;`) and keep `-c jit=off`
 * for direct/local connections.
 */
export function payloadPoolOptions(connectionString: string | undefined): string | undefined {
  const raw = (connectionString ?? "").trim();
  if (raw === "") return "-c jit=off";
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    const port = parsed.port;
    const pgbouncer = parsed.searchParams.get("pgbouncer")?.toLowerCase() === "true";
    if (host.includes("-pooler.") || port === "6432" || port === "6543" || pgbouncer) {
      return undefined;
    }
  } catch {
    return "-c jit=off";
  }
  return "-c jit=off";
}

/**
 * Payload's database URL (M9 T138, ARCH-09): explicit `PAYLOAD_DATABASE_URL` when set, else the
 * local compose default ONLY outside deployments and `NODE_ENV=production` (`deployEnv() ===
 * undefined`). Under `NODE_ENV=production` or any deployment without `PAYLOAD_DATABASE_URL`,
 * returns `""` (empty on purpose so `next build` without `.env` still works, while runtime never
 * silently falls back to `localhost:15432`).
 */
export function payloadDatabaseUrl(source: PayloadDbEnv = process.env): string {
  const explicit = (source.PAYLOAD_DATABASE_URL ?? "").trim();
  if (explicit !== "") return explicit;
  return deployEnv(source) === undefined ? DEFAULT_LOCAL_DATABASE_URL : "";
}

function parsePoolMax(raw: string | undefined): number | undefined {
  const trimmed = (raw ?? "").trim();
  if (trimmed === "") return undefined;
  if (!/^\d+$/.test(trimmed)) {
    throw new EnvError(
      `PAYLOAD_DB_POOL_MAX must be a whole number between 1 and ${MAX_POOL_CAP} (it is "${trimmed}")`,
    );
  }
  const value = Number(trimmed);
  if (value < 1 || value > MAX_POOL_CAP) {
    throw new EnvError(
      `PAYLOAD_DB_POOL_MAX must be a whole number between 1 and ${MAX_POOL_CAP} (it is "${trimmed}")`,
    );
  }
  return value;
}

/**
 * Pool configuration passed to `postgresAdapter({ pool })` (M7 D136, M9 T131 / T138):
 * - Gates `DEFAULT_LOCAL_DATABASE_URL` to local dev/test only (`payloadDatabaseUrl`).
 * - Always bounds `connectionTimeoutMillis` (10 s) and applies `payloadPoolOptions`.
 * - During `next build` (`isBuildPhase`), caps `max` at `PAYLOAD_DB_POOL_MAX ?? BUILD_DB_POOL_MAX`.
 * - Under `NODE_ENV=production` or any deployment (`deployEnv() !== undefined || firstUserClosed()`),
 *   bounds `max` to `PAYLOAD_DB_POOL_MAX ?? DEPLOYED_POOL_MAX` with `idleTimeoutMillis: 5_000`.
 * - In local dev/test, honors an explicit `PAYLOAD_DB_POOL_MAX` if provided.
 */
export function payloadPoolConfig(source: PayloadDbEnv = process.env): {
  connectionString: string;
  connectionTimeoutMillis: number;
  options?: string;
  max?: number;
  idleTimeoutMillis?: number;
} {
  const connectionString = payloadDatabaseUrl(source);
  const options = payloadPoolOptions(connectionString);
  const explicitMax = parsePoolMax(source.PAYLOAD_DB_POOL_MAX);
  const deployed = deployEnv(source) !== undefined || firstUserClosed(source);

  const sizing = isBuildPhase(source)
    ? { max: explicitMax ?? BUILD_DB_POOL_MAX }
    : deployed
      ? { max: explicitMax ?? DEPLOYED_POOL_MAX, idleTimeoutMillis: 5_000 }
      : explicitMax !== undefined
        ? { max: explicitMax }
        : {};

  return {
    connectionString,
    connectionTimeoutMillis: 10_000,
    ...(options !== undefined ? { options } : {}),
    ...sizing,
  };
}
