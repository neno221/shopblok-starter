import { deployEnv, EnvError, type RawEnv } from "../lib/env";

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
