import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { describe, expect, it } from "vitest";
import { BUILD_DB_POOL_MAX } from "../lib/build-workers";
import { EnvError } from "../lib/env";
import {
  DEFAULT_LOCAL_DATABASE_URL,
  DEPLOYED_POOL_MAX,
  MAX_POOL_CAP,
  payloadDatabaseUrl,
  payloadDbSettings,
  payloadPoolConfig,
  payloadPoolOptions,
} from "./db-env";

describe("payloadDbSettings (SEC-15)", () => {
  it("allows PAYLOAD_DB_PUSH and database creation only when deployEnv() is undefined", () => {
    expect(payloadDbSettings({})).toEqual({ push: false, disableCreateDatabase: false });
    expect(payloadDbSettings({ NODE_ENV: "development", PAYLOAD_DB_PUSH: "true" })).toEqual({
      push: true,
      disableCreateDatabase: false,
    });
    expect(payloadDbSettings({ NODE_ENV: "test", PAYLOAD_DB_PUSH: "false" })).toEqual({
      push: false,
      disableCreateDatabase: false,
    });
  });

  it("enables disableCreateDatabase for any deployEnv(), even when NODE_ENV is development", () => {
    for (const source of [
      { DEPLOY_ENV: "staging", NODE_ENV: "development" },
      { DEPLOY_ENV: "production", NODE_ENV: "development" },
      { VERCEL_ENV: "preview", NODE_ENV: "development" },
      { VERCEL_ENV: "production", NODE_ENV: "test" },
      { NODE_ENV: "production" },
    ]) {
      expect(payloadDbSettings(source), JSON.stringify(source)).toEqual({
        push: false,
        disableCreateDatabase: true,
      });
    }
  });

  it("refuses PAYLOAD_DB_PUSH=true whenever deployEnv() is staging or production", () => {
    for (const source of [
      { DEPLOY_ENV: "staging", NODE_ENV: "development", PAYLOAD_DB_PUSH: "true" },
      { DEPLOY_ENV: "production", NODE_ENV: "development", PAYLOAD_DB_PUSH: "true" },
      { VERCEL_ENV: "preview", PAYLOAD_DB_PUSH: "TRUE" },
      { VERCEL_ENV: "production", PAYLOAD_DB_PUSH: " true " },
      { NODE_ENV: "production", PAYLOAD_DB_PUSH: "true" },
    ]) {
      expect(() => payloadDbSettings(source), JSON.stringify(source)).toThrow(EnvError);
    }
  });

  it("throws EnvError on an invalid DEPLOY_ENV", () => {
    expect(() => payloadDbSettings({ DEPLOY_ENV: "prod" })).toThrow(EnvError);
  });
});

describe("payloadPoolOptions (T131 / D172)", () => {
  it("omits -c jit=off for Neon pooled hosts, PgBouncer ports, and pgbouncer=true", () => {
    expect(
      payloadPoolOptions(
        "postgresql://user:pass@ep-cool-breeze-1234-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=verify-full",
      ),
    ).toBeUndefined();
    expect(
      payloadPoolOptions("postgresql://user:pass@db.example.com:6543/app?sslmode=verify-full"),
    ).toBeUndefined();
    expect(
      payloadPoolOptions("postgresql://user:pass@db.example.com:6432/app?sslmode=verify-full"),
    ).toBeUndefined();
    expect(
      payloadPoolOptions(
        "postgresql://user:pass@db.example.com/app?pgbouncer=true&sslmode=verify-full",
      ),
    ).toBeUndefined();
  });

  it("keeps -c jit=off for local and direct/unpooled connections", () => {
    expect(payloadPoolOptions(undefined)).toBe("-c jit=off");
    expect(payloadPoolOptions("postgres://payload:payload@localhost:5432/payload")).toBe(
      "-c jit=off",
    );
    expect(
      payloadPoolOptions(
        "postgresql://user:pass@ep-cool-breeze-1234.eu-central-1.aws.neon.tech/neondb?sslmode=verify-full",
      ),
    ).toBe("-c jit=off");
  });
});

describe("payloadDatabaseUrl and payloadPoolConfig (M9 T138, ARCH-09)", () => {
  it("gates DEFAULT_LOCAL_DATABASE_URL strictly to local dev/test and returns empty string in production/deployments", () => {
    expect(payloadDatabaseUrl({})).toBe(DEFAULT_LOCAL_DATABASE_URL);
    expect(payloadDatabaseUrl({ NODE_ENV: "development" })).toBe(DEFAULT_LOCAL_DATABASE_URL);
    expect(payloadDatabaseUrl({ NODE_ENV: "test" })).toBe(DEFAULT_LOCAL_DATABASE_URL);

    for (const source of [
      { NODE_ENV: "production" },
      { DEPLOY_ENV: "staging" },
      { DEPLOY_ENV: "production" },
      { VERCEL_ENV: "preview" },
      { VERCEL_ENV: "production" },
    ]) {
      expect(payloadDatabaseUrl(source), JSON.stringify(source)).toBe("");
    }

    expect(
      payloadDatabaseUrl({
        NODE_ENV: "production",
        PAYLOAD_DATABASE_URL: "postgresql://u:p@db.example.com/payload?sslmode=verify-full",
      }),
    ).toBe("postgresql://u:p@db.example.com/payload?sslmode=verify-full");
  });

  it("bounds pool max under self-hosted NODE_ENV=production as well as Vercel/DEPLOY_ENV, and honors PAYLOAD_DB_POOL_MAX", () => {
    // Self-hosted NODE_ENV=production (no DEPLOY_ENV / VERCEL_ENV) gets bounded pool + idle timeout.
    expect(
      payloadPoolConfig({
        NODE_ENV: "production",
        PAYLOAD_DATABASE_URL: "postgresql://u:p@ep-1-pooler.aws.neon.tech/neondb",
      }),
    ).toEqual({
      connectionString: "postgresql://u:p@ep-1-pooler.aws.neon.tech/neondb",
      connectionTimeoutMillis: 10_000,
      max: DEPLOYED_POOL_MAX,
      idleTimeoutMillis: 5_000,
    });

    // Explicit PAYLOAD_DB_POOL_MAX overrides default bound in production and dev.
    expect(
      payloadPoolConfig({
        NODE_ENV: "production",
        PAYLOAD_DATABASE_URL: "postgresql://u:p@db.example.com/payload",
        PAYLOAD_DB_POOL_MAX: "8",
      }),
    ).toMatchObject({ max: 8, idleTimeoutMillis: 5_000, options: "-c jit=off" });

    expect(payloadPoolConfig({ NODE_ENV: "development", PAYLOAD_DB_POOL_MAX: "4" })).toEqual({
      connectionString: DEFAULT_LOCAL_DATABASE_URL,
      connectionTimeoutMillis: 10_000,
      options: "-c jit=off",
      max: 4,
    });

    // Local dev without PAYLOAD_DB_POOL_MAX leaves max unset (pg default).
    expect(payloadPoolConfig({ NODE_ENV: "development" })).toEqual({
      connectionString: DEFAULT_LOCAL_DATABASE_URL,
      connectionTimeoutMillis: 10_000,
      options: "-c jit=off",
    });

    // Build phase uses BUILD_DB_POOL_MAX unless overridden.
    expect(
      payloadPoolConfig({ NODE_ENV: "production", NEXT_PHASE: PHASE_PRODUCTION_BUILD }),
    ).toMatchObject({ connectionString: "", max: BUILD_DB_POOL_MAX });
  });

  it("throws EnvError when PAYLOAD_DB_POOL_MAX is out of range or non-numeric", () => {
    for (const bad of ["0", "-1", "abc", "1.5", String(MAX_POOL_CAP + 1)]) {
      expect(() => payloadPoolConfig({ PAYLOAD_DB_POOL_MAX: bad }), bad).toThrow(EnvError);
    }
  });
});
