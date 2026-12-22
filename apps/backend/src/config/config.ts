import type { InputConfigWithArrayModules } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";

import { deployEnv } from "./deploy-env";
import { buildModules, getRedisUrl, type Env } from "./modules";

/** `NODE_ENV` values where Medusa may fall back to its default secret (it warns when it does). */
const DEFAULT_SECRET_ENVS = ["", "development", "test"];

/** Outside any deployment, under a `NODE_ENV` where Medusa may use its default secret. */
const mayUseDefaultSecret = (env: Env): boolean =>
  deployEnv(env) === undefined && DEFAULT_SECRET_ENVS.includes(env.NODE_ENV ?? "");

/**
 * A secret from the environment. `.env.example` leaves `JWT_SECRET` and `COOKIE_SECRET` blank,
 * but `defineConfig` only falls back on `undefined` and hands a blank string to the User module,
 * which then refuses to start. So where Medusa may use its default (`deployEnv(env)` unset, AND
 * `NODE_ENV` is empty/development/test) a blank becomes `undefined`. Anywhere else it stays blank,
 * and `buildConfig` stops the start: Medusa itself reads `""` as missing and, unless `NODE_ENV` is
 * production, only warns and runs on its public `supersecret`.
 */
export function getSecret(env: Env, key: string): string | undefined {
  const value = (env[key] ?? "").trim();
  return mayUseDefaultSecret(env) ? value || undefined : value;
}

/** The three ways Medusa runs (M7 D135): one image, `MEDUSA_WORKER_MODE` per Railway service. */
const WORKER_MODES = ["shared", "worker", "server"] as const;
export type WorkerMode = (typeof WORKER_MODES)[number];

/**
 * `MEDUSA_WORKER_MODE` (Medusa's deployment guide): `server` answers HTTP and runs no jobs or
 * subscribers, `worker` runs them and answers only `/health`, `shared` (the default, development
 * and CI) does both. Any other value stops the start, so a typo never leaves staging with two
 * servers and no worker.
 */
export function workerMode(env: Env): WorkerMode {
  const value = (env.MEDUSA_WORKER_MODE ?? "").trim();
  if (value === "") return "shared";
  if ((WORKER_MODES as readonly string[]).includes(value)) return value as WorkerMode;
  throw new Error(
    `MEDUSA_WORKER_MODE must be shared, worker or server, or unset (it is "${value}").`,
  );
}

/**
 * Everything `medusa-config.ts` passes to `defineConfig`. Pure, like `buildModules`: it never
 * reads `process.env`, so a unit test can pass any object.
 */
export function buildConfig(env: Env): InputConfigWithArrayModules {
  // M7 D133: an invalid DEPLOY_ENV stops the start here, before anything is loaded.
  const stage = deployEnv(env);
  if (stage === "production" && (env.E2E_TEST_ROUTES ?? "").trim().toLowerCase() === "true") {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "E2E_TEST_ROUTES=true is forbidden when deployEnv is production.",
    );
  }
  const redisUrl = getRedisUrl(env);
  if (stage !== undefined && !redisUrl) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `REDIS_URL must be set when deployEnv is "${stage}".`,
    );
  }

  const blank = ["JWT_SECRET", "COOKIE_SECRET"].filter((key) => getSecret(env, key) === "");
  if (blank.length > 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `${blank.join(" and ")} must be set in a deployment.`,
    );
  }

  return {
    projectConfig: {
      databaseUrl: env.DATABASE_URL,
      workerMode: workerMode(env),
      // Sessions use Redis when REDIS_URL is set, otherwise Medusa's in-memory store.
      ...(redisUrl ? { redisUrl } : {}),
      http: {
        storeCors: env.STORE_CORS!,
        adminCors: env.ADMIN_CORS!,
        authCors: env.AUTH_CORS!,
        jwtSecret: getSecret(env, "JWT_SECRET"),
        cookieSecret: getSecret(env, "COOKIE_SECRET"),
        // Required e-mail verification (D64, SPEC §8.4): always on, no env gate. A customer who
        // logs in unverified gets `verification_required` and a restricted token.
        authVerificationsPerActor: {
          customer: [{ entity_type: "email", auth_provider: "emailpass" }],
        },
      },
    },
    // Baked into the admin bundle at build time, so turbo.json's `build` task lists it.
    // `DISABLE_MEDUSA_ADMIN=true` on the worker (M7 D135): the image is built with the admin, and
    // the worker, which answers no browser, does not serve it.
    admin: {
      storefrontUrl: env.STOREFRONT_URL,
      ...((env.DISABLE_MEDUSA_ADMIN ?? "").trim() === "true" ? { disable: true } : {}),
    },
    // The markets plugin (M4b, D89): `packages/medusa-markets`, built before the backend loads it
    // (`medusa plugin:build`, turbo's `^build`). Medusa registers its `markets` module, routes and
    // workflows from the package's `.medusa/server/src`; it takes no options.
    plugins: [{ resolve: "@shopblok/medusa-markets", options: {} }],
    // Translation needs no flag since Medusa 2.22.7, which removed it (M7 T105): the module is
    // registered by default and its routes always answer.
    modules: buildModules(env),
  };
}
