import { deployEnv, EnvError, type RawEnv } from "../lib/env-shared";

export type PayloadDbEnv = RawEnv & {
  PAYLOAD_DB_PUSH?: string | undefined;
};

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
