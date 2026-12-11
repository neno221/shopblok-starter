// What `pnpm run doctor` concludes (T14), as pure functions: the env of both apps and the answers
// of the servers come in, `Check`s come out. `doctor.ts` does the looking (reads the files, opens the
// sockets, calls the servers); every decision that can be wrong lives here, with a test.
import type { RunResult } from "./exec.ts";
import { describeUnreachable, jsonOf, request, type HttpResult } from "./http.ts";
import { corsProblems } from "./cors-check.ts";
import { isSet, type AppEnvs, type AppName, type IntegrationStatus } from "@shopblok/integrations";
import type { BackendMarkets } from "./markets-check.ts";
import { payloadDatabaseTlsCheck, secretFingerprintCheck } from "./deploy-secrets.ts";
import { r2KeyChecks } from "./r2-checks.ts";
import { signingSecretCheck, turnstileKeyChecks } from "./rate-limit-checks.ts";
import type { Check } from "./report.ts";

// What the `--online` checks are called: the table, `--json` and CI key on these.
const PAYLOAD_AUTH = { id: "payload-auth", title: "Payload accepts the integrations key" } as const;
const MEDUSA_MARKETS = {
  id: "medusa-markets",
  title: "Medusa answers the storefront's key",
} as const;
const MEDUSA_REVIEWS = {
  id: "medusa-reviews",
  title: "Medusa reviews module",
} as const;
const MEDUSA_WISHLIST = {
  id: "medusa-wishlist",
  title: "Medusa wishlist module",
} as const;
const MEDUSA_ORPHANS = { id: "medusa-orphans", title: "Medusa regions left over" } as const;
const SEARCH_INDEX = { id: "search-index", title: "Search index currencies" } as const;
const SEARCH_LOCALES = {
  id: "search-locales",
  title: "Meilisearch index per store locale",
} as const;
const RESEND_DOMAIN = { id: "resend-domain", title: "Resend sender domain" } as const;
const SENTRY_DSN = { id: "sentry-dsn", title: "Sentry DSN" } as const;
const SENTRY_ONLINE = { id: "sentry-envelope", title: "Sentry accepts the DSN" } as const;
const POSTHOG_KEY = { id: "posthog-key", title: "PostHog keys" } as const;
const POSTHOG_ONLINE = { id: "posthog-flags", title: "PostHog accepts the key" } as const;

// ---------------------------------------------------------------------------------------------
// From the environment alone

export type Context = {
  /** `NODE_ENV` as the backend would see it: the shell's, else the backend `.env`'s. */
  nodeEnv: string | undefined;
  /** Any of `VERCEL`, `VERCEL_ENV` or `VERCEL_URL` is set: the storefront is (or is built for) Vercel. */
  vercel: boolean;
  /**
   * `doctor --app=backend|storefront` (M7 D135): only this app's checks, from its own environment
   * (each platform's deploy holds one app's variables, never the other's). Unset: both apps.
   */
  app?: AppName;
  /**
   * The app (with `app`) or either app runs as staging or production (`productionStage`): a blank
   * secret is an error whatever `NODE_ENV` says, and the fingerprints and Payload's TLS are checked.
   */
  deployed?: boolean;
  /** Override current UTC time for deterministic date-bounded checks (`CSP_REPORT_ONLY_UNTIL`). */
  now?: Date;
};

const statusOf = (statuses: readonly IntegrationStatus[], id: IntegrationStatus["id"]) =>
  statuses.find((status) => status.id === id);

/** One warning for each integration that has some of its keys and not all (SPEC §10). */
function halfConfigured(statuses: readonly IntegrationStatus[]): Check[] {
  return statuses
    .filter((status) => status.half)
    .map((status) => ({
      id: `integration-${status.id}`,
      title: `${status.name} keys`,
      level: "warn",
      message: `${status.name} has some of its keys and not all of them, so it stays on ${status.fallback}.`,
      details: status.parts
        .filter((part) => part.missing.length > 0)
        .map((part) => `apps/${part.app}: ${part.missing.join(", ")} not set (${part.what})`),
      fix: "Set the missing keys, or remove the ones that are set.",
    }));
}

/**
 * Sign-up requires email verification (SPEC §10.2, M3), so the Medusa notification provider has to
 * deliver mail. Medusa sends through Resend whenever the backend has its two keys (T98, D121: the
 * `email` channel); without them the verification link is only printed in the backend's console.
 */
function emailVerification(statuses: readonly IntegrationStatus[], envs: AppEnvs): Check {
  const resend = statusOf(statuses, "resend");
  const backend = resend?.parts.find((part) => part.app === "backend");
  if (backend?.configured === true && resend?.wired === true) {
    return {
      id: "email-verification",
      title: "Email verification",
      level: "ok",
      message: "Resend delivers the verification emails (Medusa's email channel).",
    };
  }
  const staging = productionStage(envs.backend).stage === "staging";
  const unset = (backend?.set.length ?? 0) === 0;
  const acceptedOnStaging = staging && unset;
  return {
    id: "email-verification",
    title: "Email verification",
    level: acceptedOnStaging ? "note" : "warn",
    message:
      "Sign-up requires email verification, but the backend has no Resend key: verification links are only printed in the backend's console (notification-local).",
    fix: acceptedOnStaging
      ? "Accepted on staging without Resend (D133). Before running SEED_ON_DEPLOY=medusa, set RESEND_API_KEY and RESEND_FROM_EMAIL (e.g. onboarding@resend.dev on staging, DEPLOY.md); before opening customer sign-ups, verify a sending domain with Resend and set both apps' keys (GO-LIVE.md, step 5)."
      : "Fine for development. Before opening sign-ups, verify a sending domain with Resend and set RESEND_API_KEY and RESEND_FROM_EMAIL in both apps (GO-LIVE.md, step 5).",
  };
}

/**
 * Payload's files on Vercel (M6 D127) and on any deployment (M7 D148, 2; T111): Vercel's disk is
 * read-only, so the media, the CSV exports and the imports need R2 (every `S3_*` key of the
 * storefront's part, `S3_PRIVATE_BUCKET` included). An error on a deployment (staging or
 * production, `context.deployed`), a warning where the environment only looks like Vercel, silent
 * anywhere else.
 */
function vercelStorage(statuses: readonly IntegrationStatus[], context: Context): Check[] {
  const deployed = context.deployed === true;
  if (!context.vercel && !deployed) return [];
  const storefront = statusOf(statuses, "r2")?.parts.find((part) => part.app === "storefront");
  if (storefront?.configured === true) {
    return [
      {
        id: "vercel-storage",
        title: "Payload's files on a deployment",
        level: "ok",
        message: "The S3_* keys for Payload's media, exports and imports are set.",
      },
    ];
  }
  return [
    {
      id: "vercel-storage",
      title: "Payload's files on a deployment",
      level: deployed ? "error" : "warn",
      message: deployed
        ? "This deployment has no R2 keys for Payload: Vercel's file system is read-only, so an image upload, a CSV export and an import would all fail."
        : "This environment looks like Vercel but has no S3_* keys for Payload's media. Vercel's file system is read-only, so uploading an image will fail.",
      details: [`not set: ${storefront?.missing.join(", ") ?? "S3_*"}`],
      fix: "Set the S3_* keys of a Cloudflare R2 bucket, and S3_PRIVATE_BUCKET (a second bucket with no public access), in the Vercel project (SPEC §10.7, DEPLOY.md).",
    },
  ];
}

/**
 * With `REDIS_URL` blank the backend runs its in-memory event bus, workflow engine and locking. That
 * is for development: in production, events never leave the process, so a worker never sees them
 * (T06 item 7; nothing enforces it earlier, because `medusa build` loads the config without runtime
 * env). The opposite case, `REDIS_URL` set and Redis down, is the Redis probe's.
 */
function redisInProduction(statuses: readonly IntegrationStatus[], context: Context): Check[] {
  if (context.nodeEnv !== "production") return [];
  if (statusOf(statuses, "redis")?.configured === true) return [];
  return [
    {
      id: "redis-production",
      title: "Redis in production",
      level: "warn",
      message:
        "NODE_ENV is production and REDIS_URL is blank, so the backend boots on its in-memory event bus, workflow engine and locking (Medusa logs `A fake redis instance will be used`). Events never leave the process, so a separate worker would receive none, and sessions are lost on a restart.",
      fix: "Set REDIS_URL (SPEC §10.6).",
    },
  ];
}

/**
 * Scheduled publishing on a deployment (M7 D148, 1; T111): Medusa's worker calls Payload's
 * `/api/payload-jobs/run` every minute (`apps/backend/src/jobs/payload-jobs-tick.ts`) with the
 * backend's `CRON_SECRET`, which must be the storefront's (Payload's access, `cronOrAdmin`). On a
 * deployment a blank one is an error: nothing scheduled would ever be published; `pnpm
 * staging:secrets` sets it in both apps, and the fingerprints check it is the same there. In
 * development it is an accepted note: `next dev`'s own timer calls the endpoint (`jobs-timer.ts`),
 * and bootstrap leaves the backend's blank so only that timer calls it there. With both apps' files at
 * hand (no `--app`), two different values are an error: Payload refuses every tick.
 */
function payloadJobsTick(envs: AppEnvs, context: Context): Check {
  const base = { id: "payload-jobs-tick", title: "Scheduled publishing" } as const;
  const secret = (envs.backend.CRON_SECRET ?? "").trim();
  const server = (envs.backend.PAYLOAD_SERVER_URL ?? "").trim();
  const deployed = context.deployed === true;
  const missing = [
    ...(secret === "" ? ["CRON_SECRET"] : []),
    ...(server === "" ? ["PAYLOAD_SERVER_URL"] : []),
  ];
  if (missing.length > 0)
    return {
      ...base,
      level: deployed ? "error" : "note",
      message: deployed
        ? "Medusa's worker does not call Payload's jobs endpoint, so no scheduled page or post is ever published."
        : "Medusa's worker does not call Payload's jobs endpoint; in development `next dev` does, every minute (D148).",
      details: missing.map((name) => `not set: ${name} (apps/backend)`),
      fix: deployed
        ? "Run `pnpm staging:secrets`, which sets CRON_SECRET in both apps, and set PAYLOAD_SERVER_URL to the storefront's address (DEPLOY.md)."
        : "Nothing to do in development. To try the worker's tick, copy the storefront's CRON_SECRET into apps/backend/.env.",
    };
  const storefront = (envs.storefront.CRON_SECRET ?? "").trim();
  if (context.app === undefined && storefront !== "" && storefront !== secret)
    return {
      ...base,
      level: "error",
      message:
        "The backend's CRON_SECRET is not the storefront's: Payload refuses every call of Medusa's worker, so nothing scheduled is published.",
      details: ["CRON_SECRET differs between apps/backend and apps/storefront"],
      fix: "Use one value in both apps (on a deployment, `pnpm staging:secrets` sets both).",
    };
  return {
    ...base,
    level: "ok",
    message: `Medusa's worker calls ${server.replace(/\/+$/, "")}/api/payload-jobs/run every minute with CRON_SECRET.`,
  };
}

/**
 * Medusa's caching module (M7 D149, T112): on with `MEDUSA_FF_CACHING=true` and Redis
 * (`apps/backend/src/config/modules.ts` registers it only with both). T112's check found no stale
 * answer in 40 changes, so `.env.example`, CI and staging turn it on. The flag without Redis caches
 * nothing (a warning); the flag off is a warning on a deployment, where `railway.ts` sets it, and an
 * accepted note in development, where a `.env` written before T112 lacks it. Medusa reads the flag
 * as `isTruthy` does: "true" in any case, and untrimmed, so `true ` (a platform variable pasted with
 * a space, or a quoted value) is off there and off here (PR 150 review, item 1).
 */
function medusaCaching(envs: AppEnvs, statuses: readonly IntegrationStatus[]): Check {
  const raw = envs.backend.MEDUSA_FF_CACHING;
  const on = (raw ?? "").toLowerCase() === "true";
  const redis = statusOf(statuses, "redis")?.configured === true;
  const base = { id: "medusa-caching", title: "Medusa's caching" } as const;
  if (on && redis)
    return {
      ...base,
      level: "ok",
      message:
        "on (MEDUSA_FF_CACHING=true, on Redis): Medusa caches the Store API's reads and clears them on every change (D149).",
    };
  if (on)
    return {
      ...base,
      level: "warn",
      message:
        "MEDUSA_FF_CACHING is true but REDIS_URL is blank: the caching module runs only on Redis here, so nothing is cached.",
      details: ["apps/backend: MEDUSA_FF_CACHING=true, REDIS_URL blank"],
      fix: "Set REDIS_URL (the compose stack's is redis://localhost:6380), or remove MEDUSA_FF_CACHING.",
    };
  const stage = productionStage(envs.backend).stage;
  return {
    ...base,
    level: stage === undefined ? "note" : "warn",
    message:
      stage === undefined
        ? "off (MEDUSA_FF_CACHING is not true, exactly, spaces included): every Store API read goes to Postgres. CI and staging run with it on (D149)."
        : `off on ${stage} (MEDUSA_FF_CACHING is not true, exactly, spaces included): every Store API read goes to Postgres, unlike what CI tested (D149).`,
    details: [
      `apps/backend: MEDUSA_FF_CACHING is ${raw === undefined ? "not set" : JSON.stringify(raw)}`,
    ],
    fix: "Set MEDUSA_FF_CACHING=true in the backend's environment (apps/backend/.env.example has it) and restart Medusa.",
  };
}

/** The key the storefront sends to Medusa on every request. It is written into the build. */
function publishableKey(envs: AppEnvs): Check {
  const key = (envs.storefront.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? "").trim();
  if (key === "") {
    return {
      id: "publishable-key",
      title: "Medusa publishable key",
      level: "warn",
      message:
        "NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY is not set in the storefront, so Medusa refuses every request it makes (HTTP 400).",
      fix: "Run `pnpm bootstrap`, then build the storefront again: `next build` writes the key into it.",
    };
  }
  if (!key.startsWith("pk_")) {
    return {
      id: "publishable-key",
      title: "Medusa publishable key",
      level: "error",
      message:
        "NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY does not start with `pk_`. The `apk_…` value is the key's id; the storefront needs its token.",
      fix: "Run `pnpm bootstrap`, which writes the token, then build the storefront again.",
    };
  }
  return {
    id: "publishable-key",
    title: "Medusa publishable key",
    level: "ok",
    message: "set in the storefront.",
  };
}

/** What the Medusa → Payload sync (T60) signs in with. */
function payloadKey(envs: AppEnvs): Check {
  const missing = ["PAYLOAD_API_KEY", "PAYLOAD_SERVER_URL"].filter(
    (name) => !isSet(envs.backend, name),
  );
  if (missing.length === 0) {
    return {
      id: "payload-key",
      title: "Payload integrations key",
      level: "ok",
      message: "PAYLOAD_API_KEY and PAYLOAD_SERVER_URL are set in the backend.",
    };
  }
  return {
    id: "payload-key",
    title: "Payload integrations key",
    level: "warn",
    message: `${missing.join(" and ")} ${missing.length === 1 ? "is" : "are"} not set in the backend, so the Medusa → Payload sync could not sign in to Payload.`,
    fix: "Run `pnpm bootstrap`: it creates the `integrations` user and writes the key.",
  };
}

/**
 * The `NODE_ENV` values where the backend takes a blank secret and falls back to Medusa's public
 * default (`DEFAULT_SECRET_ENVS` in apps/backend/src/config/config.ts, which also allows none).
 * Anywhere else, production and staging alike, it refuses to start.
 */
const BLANK_SECRET_ENVS = ["development", "test"];

/**
 * The signing secrets. Outside development and test the backend refuses to start without them; in
 * development bootstrap fills them in, and Medusa falls back to a public default (with a warning)
 * when they are blank.
 */
function secrets(envs: AppEnvs, context: Context): Check {
  const own = {
    backend: ["JWT_SECRET", "COOKIE_SECRET"],
    storefront: ["PAYLOAD_SECRET"],
  } as const;
  const apps = context.app === undefined ? (["backend", "storefront"] as const) : [context.app];
  const named = apps.flatMap((app) => own[app]);
  const missing = apps.flatMap((app) =>
    own[app].filter((name) => !isSet(envs[app], name)).map((name) => `${name} (apps/${app})`),
  );
  if (missing.length === 0) {
    return {
      id: "secrets",
      title: "Signing secrets",
      level: "ok",
      message: `${named.length === 1 ? named[0] : `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`} ${named.length === 1 ? "is" : "are"} set.`,
    };
  }
  const refuses =
    context.deployed === true ||
    (context.nodeEnv !== undefined && !BLANK_SECRET_ENVS.includes(context.nodeEnv));
  return {
    id: "secrets",
    title: "Signing secrets",
    level: refuses ? "error" : "warn",
    message: refuses
      ? `NODE_ENV is ${context.nodeEnv} and these secrets are blank; the apps refuse to start.`
      : "These secrets are blank: Medusa falls back to a public default, and Payload refuses to start without its own.",
    details: missing.map((name) => `not set: ${name}`),
    fix: refuses
      ? "Set a fresh random value for each: `pnpm staging:secrets` on staging (DEPLOY.md), its production counterpart on production (GO-LIVE.md, steps 0 and 1)."
      : "Run `pnpm bootstrap`, which generates them.",
  };
}

/**
 * The preview and jobs secrets (T59, D74). Without `PREVIEW_SECRET` every `/next/preview` answers
 * 401, so editors cannot preview; without `CRON_SECRET` only an admin can run jobs, so nothing
 * scheduled is published. A warning in development and test (bootstrap generates both), an error
 * anywhere else, as for the signing secrets: production needs both for scheduled publishing and live preview.
 */
function previewAndCronSecrets(envs: AppEnvs, context: Context): Check {
  const missing = ["PREVIEW_SECRET", "CRON_SECRET"].filter((name) => !isSet(envs.storefront, name));
  if (missing.length === 0) {
    return {
      id: "preview-cron-secrets",
      title: "Preview and jobs secrets",
      level: "ok",
      message: "PREVIEW_SECRET and CRON_SECRET are set.",
    };
  }
  const production =
    context.deployed === true ||
    (context.nodeEnv !== undefined && !BLANK_SECRET_ENVS.includes(context.nodeEnv));
  return {
    id: "preview-cron-secrets",
    title: "Preview and jobs secrets",
    level: production ? "error" : "warn",
    message:
      "Blank: without PREVIEW_SECRET nobody can preview a draft, and without CRON_SECRET scheduled publishing never runs (only an admin may run jobs).",
    details: missing.map((name) => `not set: ${name} (apps/storefront)`),
    fix: production
      ? "Set a fresh random value for each, and the same CRON_SECRET in the backend, whose worker calls the jobs endpoint (`pnpm staging:secrets` sets both)."
      : "Run `pnpm bootstrap`, which generates them.",
  };
}

/**
 * Medusa Admin's two-factor key (M7 D146, T109): `AUTH_MFA_ENCRYPTION_KEY` encrypts the TOTP
 * secrets, and without it Medusa refuses every TOTP enrolment, so no admin can turn two-factor
 * sign-in on. An error on a deployment, a warning anywhere else (bootstrap generates it). Medusa
 * 2.23 can't require two-factor sign-in for every admin, and no admin route says whose is on, so
 * doctor checks only the key; GO-LIVE asks each admin to enrol.
 */
function mfaKey(envs: AppEnvs, context: Context): Check {
  const title = "Medusa Admin's two-factor key";
  if (isSet(envs.backend, "AUTH_MFA_ENCRYPTION_KEY"))
    return {
      id: "mfa-key",
      title,
      level: "ok",
      message: "AUTH_MFA_ENCRYPTION_KEY is set: admins can turn on two-factor sign-in.",
    };
  const deployed = context.deployed === true;
  return {
    id: "mfa-key",
    title,
    level: deployed ? "error" : "warn",
    message:
      "AUTH_MFA_ENCRYPTION_KEY is blank: Medusa refuses every TOTP enrolment, so no admin can turn on two-factor sign-in.",
    details: ["not set: AUTH_MFA_ENCRYPTION_KEY (apps/backend)"],
    fix: deployed
      ? "Set a fresh random value once (`pnpm staging:secrets` does). Changing it later locks every admin out of their codes."
      : "Run `pnpm bootstrap`, which generates it.",
  };
}

/**
 * Medusa's CORS lists on a deployment (M7 D136 (5), T109): `STORE_CORS`, `AUTH_CORS` and
 * `ADMIN_CORS` read the way Medusa 2.23 reads them (`cors-check.ts`), each entry an exact `https`
 * origin or an anchored pattern, none letting in a foreign origin. The browser never calls Medusa
 * (the storefront's server does), so the lists are a fence: an error when one is wrong. Nothing in
 * development, where they name `localhost`.
 */
function corsCheck(envs: AppEnvs): Check[] {
  if (productionStage(envs.backend).stage === undefined) return [];
  const problems = (["STORE_CORS", "AUTH_CORS", "ADMIN_CORS"] as const).flatMap((name) =>
    corsProblems(name, envs.backend[name]),
  );
  return [
    problems.length === 0
      ? {
          id: "cors",
          title: "Medusa's CORS",
          level: "ok",
          message:
            "STORE_CORS, AUTH_CORS and ADMIN_CORS hold only https origins and anchored patterns.",
        }
      : {
          id: "cors",
          title: "Medusa's CORS",
          level: "error",
          message: "A CORS list on this deployment is not what Medusa needs.",
          details: problems,
          fix: "Set them as DEPLOY.md's table says: the storefront's address and its previews' pattern (between slashes, with ^ and $), and Medusa's own address.",
        },
  ];
}

/**
 * Stripe's live keys, by their prefix (M6 D115): a secret key `sk_live_`, a restricted key
 * `rk_live_`, a publishable key `pk_live_`. The test ones start `sk_test_`, `rk_test_`, `pk_test_`.
 */
const STRIPE_LIVE_PREFIXES = ["sk_live_", "rk_live_", "pk_live_"] as const;
const STRIPE_KEYS: readonly { app: keyof AppEnvs; name: string }[] = [
  { app: "backend", name: "STRIPE_API_KEY" },
  { app: "storefront", name: "NEXT_PUBLIC_STRIPE_KEY" },
];

/** The two deployments `DEPLOY_ENV` names (M7 D133). Unset in development, tests and CI. */
export const DEPLOY_ENVS = ["staging", "production"] as const;
export type DeployEnv = (typeof DEPLOY_ENVS)[number];

const trimmed = (value: string | undefined) => (value ?? "").trim();

/**
 * Which deployment an app runs as, and what says so (M7 D133). The order is fixed, and the apps'
 * `deployEnv()` (`apps/storefront/src/lib/env.ts`, `apps/backend/src/config/deploy-env.ts`) follow
 * the same one:
 *
 * 1. `VERCEL_ENV=preview` is always staging, so a `DEPLOY_ENV=production` set for every Vercel
 *    environment by mistake never makes a preview production;
 * 2. then `DEPLOY_ENV` (`staging` or `production`; any other value is `invalid`, an error of
 *    `deployEnvCheck`, and counts as neither, so a live key is still refused);
 * 3. then the rule before M7: on Vercel `VERCEL_ENV` (only `production` counts: Vercel runs every
 *    deployment with `NODE_ENV=production`, PR 134 review, item 4), elsewhere `NODE_ENV`.
 *
 * Staging runs with `NODE_ENV=production` on Railway and `VERCEL_ENV=production` on Vercel, so only
 * `DEPLOY_ENV=staging` tells it from the live shop.
 */
export function productionStage(env: Record<string, string | undefined>): {
  stage: DeployEnv | undefined;
  production: boolean;
  said: string;
  invalid?: string;
} {
  const vercelEnv = trimmed(env.VERCEL_ENV);
  const named = trimmed(env.DEPLOY_ENV);
  if (vercelEnv === "preview")
    return {
      stage: "staging",
      production: false,
      said: named === "" ? "VERCEL_ENV preview" : `VERCEL_ENV preview, over DEPLOY_ENV ${named}`,
    };
  if (named !== "") {
    if (named === "staging" || named === "production")
      return { stage: named, production: named === "production", said: `DEPLOY_ENV ${named}` };
    return { stage: undefined, production: false, said: `DEPLOY_ENV ${named}`, invalid: named };
  }
  if (vercelEnv !== "") {
    const production = vercelEnv === "production";
    return {
      stage: production ? "production" : undefined,
      production,
      said: `VERCEL_ENV ${vercelEnv}`,
    };
  }
  const nodeEnv = trimmed(env.NODE_ENV);
  return {
    stage: nodeEnv === "production" ? "production" : undefined,
    production: nodeEnv === "production",
    said: `NODE_ENV ${nodeEnv === "" ? "not set" : nodeEnv}`,
  };
}

/**
 * `DEPLOY_ENV` (M7 D133): an error for a value that is neither `staging` nor `production`, and one
 * line saying which deployment each app runs as once one of them is staging or production by
 * `DEPLOY_ENV` or `VERCEL_ENV`. Nothing in development, where neither is set.
 */
function deployEnvCheck(envs: AppEnvs, only?: AppName): Check[] {
  const apps = (only === undefined ? (["backend", "storefront"] as const) : [only]).map((app) => ({
    app,
    ...productionStage(envs[app]),
  }));
  const invalid = apps.filter((each) => each.invalid !== undefined);
  if (invalid.length > 0)
    return [
      {
        id: "deploy-env",
        title: "Deployment",
        level: "error",
        message:
          "DEPLOY_ENV is neither staging nor production, so this deployment cannot be told apart: the backend refuses to start with it, and the storefront's deployEnv() throws.",
        details: invalid.map(({ app, invalid: value }) => `apps/${app}: DEPLOY_ENV is "${value}"`),
        fix: "Set DEPLOY_ENV to staging or production, or leave it unset in development (DEPLOY.md).",
      },
    ];
  const named = apps.filter(
    ({ app }) => trimmed(envs[app].DEPLOY_ENV) !== "" || trimmed(envs[app].VERCEL_ENV) !== "",
  );
  if (named.length === 0) return [];
  return [
    {
      id: "deploy-env",
      title: "Deployment",
      level: "ok",
      message: named
        .map(({ app, stage, said }) => `apps/${app} runs as ${stage ?? "development"} (${said})`)
        .join("; "),
    },
  ];
}

/**
 * M0's F6, in M7 D133's terms: the test-only routes under `/next/e2e` (`E2E_TEST_ROUTES=true`, ADR
 * 0001's checks) are an error where the storefront is production by name (`DEPLOY_ENV=production`
 * or `VERCEL_ENV=production`, staging's Vercel deployment included), allowed on a Vercel preview
 * (T116 runs ADR 0001's checks there), and a warning on any other production build
 * (`NODE_ENV=production`), which only CI's servers should be.
 */
function e2eRoutesCheck(envs: AppEnvs): Check[] {
  const env = envs.storefront;
  if (trimmed(env.E2E_TEST_ROUTES) !== "true") return [];
  const vercelEnv = trimmed(env.VERCEL_ENV);
  if (vercelEnv === "preview") return [];
  const named = vercelEnv === "production" || trimmed(env.DEPLOY_ENV) === "production";
  if (!named && trimmed(env.NODE_ENV) !== "production") return [];
  const said =
    vercelEnv === "production"
      ? "VERCEL_ENV production"
      : named
        ? "DEPLOY_ENV production"
        : "NODE_ENV production";
  return [
    {
      id: "e2e-test-routes",
      title: "Test-only routes",
      level: named ? "error" : "warn",
      message: named
        ? `E2E_TEST_ROUTES is true on a production deployment (${said}). The storefront ignores it there and keeps /next/e2e shut, but a flag left on a production deployment is a mistake to remove before it is copied anywhere else.`
        : `E2E_TEST_ROUTES is true with ${said}: /next/e2e answers. Only CI's test servers and Vercel previews should open it.`,
      details: ["apps/storefront: E2E_TEST_ROUTES=true"],
      fix: "Remove E2E_TEST_ROUTES from this environment; it belongs only on CI's servers and on a Vercel preview.",
    },
  ];
}

/**
 * Test mode only, outside production (M6 D115, M7 D133): a live Stripe key in development, in a test
 * run, in a cloud session, on staging or in a Vercel preview charges real cards. Each app is judged
 * by its own environment (the shell's, else its `.env`'s; `productionStage`), so a production
 * backend beside a development storefront is still caught. The value is never printed, only the
 * variable's name and the kind of key.
 */
function stripeLiveKeys(envs: AppEnvs, only?: AppName): Check[] {
  const live = STRIPE_KEYS.filter(({ app, name }) => {
    if (only !== undefined && app !== only) return false;
    const value = (envs[app][name] ?? "").trim();
    return (
      !productionStage(envs[app]).production &&
      STRIPE_LIVE_PREFIXES.some((p) => value.startsWith(p))
    );
  });
  if (live.length === 0) return [];
  return [
    {
      id: "stripe-live-key",
      title: "Stripe test mode",
      level: "error",
      message:
        "A live Stripe key is set outside production (DEPLOY_ENV=production; before M7's names, NODE_ENV=production, or VERCEL_ENV=production on Vercel). Development, tests, cloud sessions, staging and previews use test keys only, so that no real card is charged.",
      details: live.map(
        ({ app, name }) =>
          `apps/${app}: ${name} is a live key (${productionStage(envs[app]).said})`,
      ),
      fix: "Use the test keys from Stripe's Dashboard in test mode (sk_test_…, pk_test_…); live keys belong only in production's environment.",
    },
  ];
}

/** Maximum days ahead `CSP_REPORT_ONLY_UNTIL` may be set in production (GO-LIVE.md step 10). */
export const MAX_CSP_REPORT_ONLY_DAYS = 30;

/** Parses a strict `YYYY-MM-DD` calendar date in UTC, or `undefined` if malformed/impossible. */
export function parseIsoUtcDate(
  raw: string,
): { iso: string; startOfDayUtcMs: number; endOfDayUtcMs: number } | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (match === null) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }
  return {
    iso: raw,
    startOfDayUtcMs: Date.UTC(year, month - 1, day, 0, 0, 0, 0),
    endOfDayUtcMs: Date.UTC(year, month - 1, day, 23, 59, 59, 999),
  };
}

/**
 * `CSP_MODE` and `CSP_REPORT_ONLY_UNTIL` (M7 D140, T106; M9 T141, ARCH-03, GO-LIVE.md step 0):
 * the storefront's policy is enforced when blank. Any other value than `enforce` or `report-only`
 * is an error (the build refuses it: `lib/security/csp.ts`'s `cspMode`). `report-only` is accepted
 * as a note on staging (until its optional `CSP_REPORT_ONLY_UNTIL` date) and on production only
 * while a valid, bounded (`<= 30` days ahead) `CSP_REPORT_ONLY_UNTIL=YYYY-MM-DD` date has not
 * expired; once expired (or unset on production), it is a warning that fails `doctor --strict`.
 */
function cspModeCheck(envs: AppEnvs, now: Date = new Date()): Check[] {
  const env = envs.storefront;
  const mode = trimmed(env.CSP_MODE);
  const untilRaw = trimmed(env.CSP_REPORT_ONLY_UNTIL);
  if (mode === "" || mode === "enforce") {
    if (untilRaw === "") return [];
    return [
      {
        id: "csp-mode",
        title: "Content Security Policy",
        level: "note",
        message: `CSP is enforced, so CSP_REPORT_ONLY_UNTIL (${untilRaw}) is no longer used.`,
        details: [`apps/storefront: CSP_REPORT_ONLY_UNTIL=${untilRaw}`],
        fix: "Remove CSP_REPORT_ONLY_UNTIL from the storefront environment.",
      },
    ];
  }
  if (mode !== "report-only")
    return [
      {
        id: "csp-mode",
        title: "Content Security Policy",
        level: "error",
        message: `CSP_MODE is "${mode}", which is neither enforce nor report-only: next build refuses it.`,
        details: [`apps/storefront: CSP_MODE=${mode}`],
        fix: 'Leave CSP_MODE blank (enforce), or set it to report-only for a deployment\'s first week (SETUP.md, "Headers and the static CSP (T106)").',
      },
    ];

  const stage = productionStage(env).stage;
  if (untilRaw !== "") {
    const until = parseIsoUtcDate(untilRaw);
    if (until === undefined)
      return [
        {
          id: "csp-mode",
          title: "Content Security Policy",
          level: "error",
          message: `CSP_REPORT_ONLY_UNTIL is "${untilRaw}", which is not a valid YYYY-MM-DD calendar date.`,
          details: [
            "apps/storefront: CSP_MODE=report-only",
            `apps/storefront: CSP_REPORT_ONLY_UNTIL=${untilRaw}`,
          ],
          fix: "Set CSP_REPORT_ONLY_UNTIL to a valid UTC date (YYYY-MM-DD) within 30 days, or remove CSP_MODE to enforce CSP.",
        },
      ];

    const nowMs = now.getTime();
    if (nowMs > until.endOfDayUtcMs)
      return [
        {
          id: "csp-mode",
          title: "Content Security Policy",
          level: "warn",
          message: `CSP_MODE is report-only${stage === "production" ? " on production" : ""}, and CSP_REPORT_ONLY_UNTIL (${until.iso}) has expired: the policy reports to /next/csp-report and blocks nothing.`,
          details: [
            "apps/storefront: CSP_MODE=report-only",
            `apps/storefront: CSP_REPORT_ONLY_UNTIL=${until.iso} (expired)`,
          ],
          fix: "Review CSP reports in Sentry, remove CSP_MODE and CSP_REPORT_ONLY_UNTIL to enforce CSP, and rebuild (GO-LIVE.md step 10).",
        },
      ];

    const todayStartUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const daysAhead = Math.floor((until.startOfDayUtcMs - todayStartUtcMs) / 86_400_000);
    if (stage === "production" && daysAhead > MAX_CSP_REPORT_ONLY_DAYS)
      return [
        {
          id: "csp-mode",
          title: "Content Security Policy",
          level: "warn",
          message: `CSP_MODE is report-only on production with CSP_REPORT_ONLY_UNTIL (${until.iso}) more than ${MAX_CSP_REPORT_ONLY_DAYS} days away: keep the report-only window bounded.`,
          details: [
            "apps/storefront: CSP_MODE=report-only",
            `apps/storefront: CSP_REPORT_ONLY_UNTIL=${until.iso} (${daysAhead} days ahead)`,
          ],
          fix: `Set CSP_REPORT_ONLY_UNTIL within ${MAX_CSP_REPORT_ONLY_DAYS} days (typically 7 days for GO-LIVE.md step 10), or remove CSP_MODE to enforce CSP.`,
        },
      ];

    if (stage === "staging" || stage === "production")
      return [
        {
          id: "csp-mode",
          title: "Content Security Policy",
          level: "note",
          message: `CSP_MODE is report-only on ${stage} until ${until.iso}: the policy reports to /next/csp-report and blocks nothing (D140, GO-LIVE.md step 10).`,
          details: [
            "apps/storefront: CSP_MODE=report-only",
            `apps/storefront: CSP_REPORT_ONLY_UNTIL=${until.iso}`,
          ],
          fix: `Before ${until.iso} passes, review reports and remove CSP_MODE and CSP_REPORT_ONLY_UNTIL to enforce CSP.`,
        },
      ];
  }

  return [
    {
      id: "csp-mode",
      title: "Content Security Policy",
      level: stage === "staging" ? "note" : "warn",
      message:
        stage === "staging"
          ? "CSP_MODE is report-only: the policy reports to /next/csp-report and blocks nothing. Accepted on staging for its first week (D140)."
          : `CSP_MODE is report-only${stage === "production" ? " on production" : ""}: the policy reports to /next/csp-report and blocks nothing.`,
      details: ["apps/storefront: CSP_MODE=report-only"],
      fix:
        stage === "production"
          ? "Set CSP_REPORT_ONLY_UNTIL=YYYY-MM-DD (within 30 days) for production's first report-only week (GO-LIVE.md step 10), or remove CSP_MODE (enforce) and build again."
          : "Once a week of reports is clean, remove CSP_MODE (enforce) and build again.",
    },
  ];
}

/**
 * Everything the environment alone can tell, in the order the table shows it. With `context.app`
 * (M7 D135), only that app's checks: the other app's environment is empty there, so the checks
 * that compare the two apps (PostHog's one project, R2's one public URL, Stripe's two modes) find
 * nothing to compare, and the fingerprints (D134) stand in for them; `statuses` are that app's.
 */
export function configChecks(
  envs: AppEnvs,
  statuses: readonly IntegrationStatus[],
  context: Context,
): Check[] {
  const { app } = context;
  const backend = app !== "storefront";
  const storefront = app !== "backend";
  const deployed = context.deployed === true;
  const optional = (check: Check | undefined): Check[] => (check === undefined ? [] : [check]);
  return [
    ...deployEnvCheck(envs, app),
    ...stripeLiveKeys(envs, app),
    ...(storefront ? e2eRoutesCheck(envs) : []),
    ...(storefront ? cspModeCheck(envs, context.now) : []),
    secrets(envs, context),
    signingSecretCheck(
      envs,
      app === undefined ? ["backend", "storefront"] : [app],
      deployed || (context.nodeEnv !== undefined && !BLANK_SECRET_ENVS.includes(context.nodeEnv)),
    ),
    ...(storefront ? [previewAndCronSecrets(envs, context)] : []),
    ...(storefront
      ? turnstileKeyChecks(envs.storefront, productionStage(envs.storefront).production)
      : []),
    ...(storefront ? [publishableKey(envs)] : []),
    ...(backend ? [payloadKey(envs)] : []),
    ...(backend ? [mfaKey(envs, context)] : []),
    ...(backend ? corsCheck(envs) : []),
    ...(backend ? [emailVerification(statuses, envs)] : []),
    ...(app === undefined ? [] : optional(secretFingerprintCheck(envs[app], app, deployed))),
    ...(storefront ? optional(payloadDatabaseTlsCheck(envs.storefront, deployed)) : []),
    ...(storefront ? vercelStorage(statuses, context) : []),
    ...(backend ? redisInProduction(statuses, context) : []),
    ...(backend ? [medusaCaching(envs, statuses)] : []),
    ...(backend ? [payloadJobsTick(envs, context)] : []),
    ...halfConfigured(statuses),
    ...sentryDsnChecks(envs),
    ...posthogKeyChecks(envs),
    ...r2KeyChecks(envs),
  ];
}

// ---------------------------------------------------------------------------------------------
// From a server's answer

/** Whether the search index has a field for `currency`'s prices. */
export type SearchFieldState =
  | { state: "present" }
  /** The index has no such field: the currency was added without `db:migrate`. */
  | { state: "missing" }
  /** The answer does not say (another status, another message): do not guess. */
  | { state: "unknown"; detail: string };

/**
 * Reads the answer to `POST /store/search` with a `stats` facet on `min_price_<currency>` (T08, D17).
 * Measured on 2.21.2, `200` and `results[0].facets["min_price_eur"]` is `{"type":"stats",…}` when
 * the index has the field. When it has not, there are two answers, both `400`, depending on how far
 * the currency got:
 *
 * - the store does not know the currency at all: `Unknown field "min_price_brl" used in
 *   search_options.facets on search index "product"`;
 * - the store has the currency and its region (the seed ran) but the index was not migrated
 *   (`medusa db:migrate` plans a new index version; this is the case D17 is about):
 *   `Field "min_price_brl" is not facetable on the postgres search provider`.
 *
 * A `200` with no facet for the field also counts as missing, as the plan says ("fails or finds no
 * field"). Any other answer is `unknown`, because a different message may mean the request shape
 * changed (a body with a top-level `facets` gets `Field 'queries' is required`).
 */
export function classifySearchField(
  field: string,
  answer: { status: number; body: unknown },
): SearchFieldState {
  const body = answer.body as
    { results?: { facets?: Record<string, unknown> }[]; message?: unknown } | undefined;
  if (answer.status === 200) {
    return body?.results?.[0]?.facets?.[field] !== undefined
      ? { state: "present" }
      : { state: "missing" };
  }
  const message = typeof body?.message === "string" ? body.message : "";
  if (
    answer.status === 400 &&
    (message.includes(`Unknown field "${field}"`) ||
      message.includes(`Field "${field}" is not facetable`))
  ) {
    return { state: "missing" };
  }
  return {
    state: "unknown",
    detail: `HTTP ${answer.status}${message === "" ? "" : `: ${message.slice(0, 160)}`}`,
  };
}

export type LiveRegion = { name: string; currency: string; countries: string[] };

/** The regions out of `GET /store/regions?fields=…,*countries`, or why they are not there. */
export function readRegions(answer: { status: number; body: unknown }): LiveRegion[] | string {
  if (answer.status === 400) {
    return "Medusa refused the publishable key (HTTP 400)";
  }
  if (answer.status !== 200) return `HTTP ${answer.status}`;
  const regions = (answer.body as { regions?: unknown } | undefined)?.regions;
  if (!Array.isArray(regions)) return "the answer has no `regions` list";
  return regions.map((region) => {
    const r = region as {
      name?: unknown;
      currency_code?: unknown;
      countries?: { iso_2?: unknown }[];
    };
    return {
      name: String(r.name ?? ""),
      currency: String(r.currency_code ?? ""),
      countries: (r.countries ?? []).flatMap((c) => (typeof c.iso_2 === "string" ? [c.iso_2] : [])),
    };
  });
}

const MAX_MEDUSA_PAGES = 100;

/**
 * Fetches every page of Medusa's `GET /store/regions` using `limit` and `offset`, returning a
 * merged `200` answer or the first unreachable / non-200 response so callers report the failure.
 */
export async function fetchAllRegions(
  medusaUrl: string,
  fields: string,
  headers: Readonly<Record<string, string>>,
  ask: (url: string) => Promise<HttpResult> = (url) => request(url, { headers, timeoutMs: 15_000 }),
  pageSize = 100,
): Promise<HttpResult> {
  const all: unknown[] = [];
  const seenIds = new Set<string>();
  let offset = 0;
  for (let page = 0; page < MAX_MEDUSA_PAGES; page++) {
    const params = new URLSearchParams({
      fields,
      limit: String(pageSize),
      offset: String(offset),
    });
    const answer = await ask(`${medusaUrl}/store/regions?${params}`);
    if (answer.kind !== "response" || answer.status !== 200) return answer;
    const body = jsonOf(answer) as
      { regions?: unknown; count?: unknown; limit?: unknown } | undefined;
    if (!Array.isArray(body?.regions)) return answer;
    if (body.regions.length === 0) break;
    const fresh: unknown[] = [];
    let addedNew = false;
    for (const item of body.regions) {
      const id = (item as { id?: unknown } | null | undefined)?.id;
      if (typeof id === "string" && id !== "") {
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        addedNew = true;
      } else {
        addedNew = true;
      }
      fresh.push(item);
    }
    if (!addedNew) break;
    all.push(...fresh);
    const total = typeof body.count === "number" ? body.count : undefined;
    const effectiveLimit =
      typeof body.limit === "number" && body.limit > 0 ? Math.min(pageSize, body.limit) : pageSize;
    if (total !== undefined ? all.length >= total : body.regions.length < effectiveLimit) {
      break;
    }
    offset += body.regions.length;
  }
  return {
    kind: "response",
    status: 200,
    text: JSON.stringify({ regions: all, count: all.length, offset: 0, limit: all.length }),
  };
}

/** The locale codes out of `GET /store/locales`, or why they are not there. */
export function readLocales(answer: { status: number; body: unknown }): string[] | string {
  if (answer.status !== 200) return `HTTP ${answer.status}`;
  const locales = (answer.body as { locales?: unknown } | undefined)?.locales;
  if (!Array.isArray(locales)) return "the answer has no `locales` list";
  return locales.flatMap((l) => {
    const code = (l as { code?: unknown } | null)?.code;
    return typeof code === "string" ? [code] : [];
  });
}

/**
 * Regions that Medusa has and `config/markets.ts` does not list: what is left after a market is taken
 * out of the file (`seed-markets.ts` adds regions and never removes one). They are found by their
 * countries, not their names, so an admin's rename does not hide one. A region with no country is
 * not counted: nothing can be sold through it.
 */
export function orphanRegions(live: readonly LiveRegion[], config: BackendMarkets): LiveRegion[] {
  const listed = new Set(config.regions.flatMap((region) => region.countries));
  return live.filter(
    (region) =>
      region.countries.length > 0 && region.countries.every((country) => !listed.has(country)),
  );
}

/** `GET {payload}/api/integrations/me` with the integrations key: who does Payload think this is? */
export function classifyPayloadAuth(answer: {
  status: number;
  body: unknown;
}): "ok" | "rejected" | "unknown" {
  const user = (answer.body as { user?: { collection?: unknown } | null } | null | undefined)?.user;
  if (answer.status === 200 && user?.collection === "integrations") return "ok";
  if (answer.status === 401 || answer.status === 403) return "rejected";
  // Payload answers 200 with `"user": null` for a key it does not know. A 200 that is not that JSON
  // (a proxy's HTML page, another app on the port) says nothing about the key.
  if (answer.status === 200 && user === null) return "rejected";
  return "unknown";
}

// ---------------------------------------------------------------------------------------------
// --online: the checks, from the answers

/**
 * The backend → Payload link. `answer` is `undefined` when there was no URL or key to ask with.
 * `fromBackendDeploy` (`doctor --app=backend`, Railway's predeploy, M7 D135): the backend deploys
 * first, before Vercel's first Production build has a Payload to answer, so an address that does
 * not answer, or answers with something other than Payload (Vercel's 404 `DEPLOYMENT_NOT_FOUND`
 * before the first deployment), is an accepted note there. A Payload that refuses the key (401,
 * 403, or 200 with `"user": null`) is still an error: the first Production build seeds the
 * integrations user before it goes live, so a live Payload without it is a wrong key.
 */
export function payloadAuthCheck(
  payloadUrl: string,
  answer: HttpResult | undefined,
  options: { fromBackendDeploy?: boolean } = {},
): Check {
  if (answer === undefined) {
    return {
      ...PAYLOAD_AUTH,
      level: "warn",
      message: "not checked: PAYLOAD_SERVER_URL or PAYLOAD_API_KEY is not set in the backend.",
      fix: "Run `pnpm bootstrap`.",
    };
  }
  const verdict =
    answer.kind === "response"
      ? classifyPayloadAuth({ status: answer.status, body: jsonOf(answer) })
      : undefined;
  if (options.fromBackendDeploy === true && verdict !== "ok" && verdict !== "rejected") {
    const what =
      answer.kind === "response"
        ? `answered HTTP ${answer.status}, not Payload`
        : describeUnreachable(answer);
    return {
      ...PAYLOAD_AUTH,
      level: "note",
      message: `not checked: ${payloadUrl} ${what}. The backend deploys before the storefront (DEPLOY.md, the first deployment's order), so the fingerprints stand in: they say PAYLOAD_API_KEY is the storefront's, whose Payload seed gives the integrations user that key.`,
    };
  }
  if (answer.kind !== "response") {
    return {
      ...PAYLOAD_AUTH,
      level: "warn",
      message: `not checked: ${payloadUrl} ${describeUnreachable(answer)}.`,
      fix: "Start the storefront (Payload is embedded in it) with `pnpm dev`.",
    };
  }
  if (verdict === "ok") {
    return {
      ...PAYLOAD_AUTH,
      level: "ok",
      message: `GET ${payloadUrl}/api/integrations/me answers as the integrations user.`,
    };
  }
  return verdict === "rejected"
    ? {
        ...PAYLOAD_AUTH,
        level: "error",
        message: `Payload at ${payloadUrl} does not accept PAYLOAD_API_KEY.`,
        fix: "Run `pnpm bootstrap`: it sets the key again on the `integrations` user (a wiped database or a new PAYLOAD_SECRET invalidates it).",
      }
    : {
        ...PAYLOAD_AUTH,
        level: "error",
        message: `GET ${payloadUrl}/api/integrations/me answered HTTP ${answer.status}, not a user.`,
        fix: "Check that PAYLOAD_SERVER_URL is the storefront's own address (not a proxy or another app on that port); `pnpm bootstrap` sets it.",
      };
}

function localesOf(answer: HttpResult): string[] | string {
  return answer.kind === "response"
    ? readLocales({ status: answer.status, body: jsonOf(answer) })
    : `Medusa ${describeUnreachable(answer)}`;
}

/**
 * Whether the running Medusa answers the storefront's publishable key with its regions and locales
 * (`GET /store/regions`, `/store/locales`). `answers` is `undefined` when the storefront has no key
 * to ask with. The regions come back when the later checks (the leftover regions, the search index)
 * can go on. It does not compare them with the market map: `marketsCheck` does that, from the same
 * Medusa, and a second comparison reported one gap twice in different words (T75 review, item 6).
 */
export function medusaMarketsCheck(
  medusaUrl: string,
  answers: { regions: HttpResult; locales: HttpResult } | undefined,
): { check: Check; regions?: LiveRegion[] } {
  const check = (c: Omit<Check, "id" | "title">): Check => ({ ...MEDUSA_MARKETS, ...c });

  if (answers === undefined) {
    return {
      check: check({
        level: "warn",
        message: "not checked: the storefront has no publishable key.",
        fix: "Run `pnpm bootstrap`.",
      }),
    };
  }
  if (answers.regions.kind !== "response") {
    return {
      check: check({
        level: "warn",
        message: `not checked: Medusa at ${medusaUrl} ${describeUnreachable(answers.regions)}.`,
        fix: "Start it with `pnpm dev`.",
      }),
    };
  }
  const regions = readRegions({ status: answers.regions.status, body: jsonOf(answers.regions) });
  if (typeof regions === "string") {
    return {
      check: check({
        level: "error",
        message: `GET /store/regions with the storefront's key failed: ${regions}.`,
        fix: "The key belongs to the database. Run `pnpm bootstrap` (it writes the current key), then build the storefront again.",
      }),
    };
  }

  const locales = localesOf(answers.locales);
  if (typeof locales === "string") {
    return {
      regions,
      check: check({
        level: "warn",
        message: "Medusa's regions answer, but its locales could not be read.",
        details: [
          `could not read Medusa's locales (${locales}); /store/locales is served by Medusa's Translation Module`,
        ],
      }),
    };
  }
  return {
    regions,
    check: check({
      level: "ok",
      message: `${regions.length} regions and ${locales.length} locales answer the storefront's key.`,
    }),
  };
}

/**
 * Whether Medusa's reviews module and its `review` table are migrated and serving
 * (`GET /store/reviews?limit=1`, M8 T120). Skipped on `--app=backend` (no storefront publishable key)
 * and omitted when Medusa itself is unreachable or has no publishable key.
 */
export function medusaReviewsCheck(
  medusaUrl: string,
  answer: HttpResult | undefined,
): Check | undefined {
  if (answer === undefined) return undefined;
  const check = (c: Omit<Check, "id" | "title">): Check => ({ ...MEDUSA_REVIEWS, ...c });
  if (answer.kind !== "response") {
    return check({
      level: "warn",
      message: `not checked: Medusa at ${medusaUrl} ${describeUnreachable(answer)}.`,
      fix: "Start it with `pnpm dev`.",
    });
  }
  const body = jsonOf(answer) as { reviews?: unknown; message?: unknown } | undefined;
  if (answer.status === 200 && Array.isArray(body?.reviews)) {
    return check({
      level: "ok",
      message: `GET /store/reviews?limit=1 answers (${body.reviews.length} featured; review table is migrated).`,
    });
  }
  const message = typeof body?.message === "string" ? body.message : "";
  if (answer.status === 500 || /relation "review" does not exist/i.test(message)) {
    return check({
      level: "error",
      message: `GET /store/reviews?limit=1 failed (HTTP ${answer.status}): the \`review\` table is missing or Medusa's reviews module is not migrated.`,
      ...(message ? { details: [message.slice(0, 200)] } : {}),
      fix: "Run `pnpm bootstrap` (or `medusa db:migrate`) and restart the backend.",
    });
  }
  return check({
    level: "error",
    message: `GET /store/reviews?limit=1 answered HTTP ${answer.status}, expected { reviews: [...] }.`,
    ...(message ? { details: [message.slice(0, 200)] } : {}),
    fix: "Ensure the reviews module (`apps/backend/src/modules/reviews`) is migrated and deployed.",
  });
}

/**
 * Whether Medusa's wishlist module and its `wishlist` / `wishlist_item` tables are migrated and
 * serving (`GET /shopblok/wishlist-health`, M8 T125). Skipped on `--app=backend` or when
 * `STOREFRONT_SIGNING_SECRET` is blank.
 */
export function medusaWishlistCheck(
  medusaUrl: string,
  answer: HttpResult | undefined,
): Check | undefined {
  if (answer === undefined) return undefined;
  const check = (c: Omit<Check, "id" | "title">): Check => ({ ...MEDUSA_WISHLIST, ...c });
  if (answer.kind !== "response") {
    return check({
      level: "warn",
      message: `not checked: Medusa at ${medusaUrl} ${describeUnreachable(answer)}.`,
      fix: "Start it with `pnpm dev`.",
    });
  }
  const body = jsonOf(answer) as { ok?: unknown; tables?: unknown; message?: unknown } | undefined;
  if (answer.status === 200 && body?.ok === true && Array.isArray(body.tables)) {
    return check({
      level: "ok",
      message: `GET /shopblok/wishlist-health answers (wishlist and wishlist_item tables are migrated).`,
    });
  }
  const message = typeof body?.message === "string" ? body.message : "";
  if (
    answer.status === 500 ||
    /relation "(?:wishlist|wishlist_item)" does not exist/i.test(message)
  ) {
    return check({
      level: "error",
      message: `GET /shopblok/wishlist-health failed (HTTP ${answer.status}): a wishlist table is missing or Medusa's wishlist module is not migrated.`,
      ...(message ? { details: [message.slice(0, 200)] } : {}),
      fix: "Run `pnpm bootstrap` (or `medusa db:migrate`) and restart the backend.",
    });
  }
  return check({
    level: "error",
    message: `GET /shopblok/wishlist-health answered HTTP ${answer.status}, expected { ok: true, tables: [...] }.`,
    ...(message ? { details: [message.slice(0, 200)] } : {}),
    fix: "Ensure the wishlist module (`apps/backend/src/modules/wishlist`) is migrated and deployed.",
  });
}

/** The leftover regions as one warning, or `undefined` when there are none. */
export function orphanRegionsCheck(orphans: readonly LiveRegion[]): Check | undefined {
  if (orphans.length === 0) return undefined;
  return {
    ...MEDUSA_ORPHANS,
    level: "warn",
    message: `Medusa has ${orphans.length === 1 ? "a region" : "regions"} that apps/backend/src/config/markets.ts does not list: the seed adds regions and never removes one.`,
    details: orphans.map(
      (region) => `"${region.name}" (${region.currency}): ${region.countries.join(", ")}`,
    ),
    fix: "Delete them in the Medusa admin (Settings → Regions), or add the market back to the file.",
  };
}

/**
 * The currencies whose price fields the search index must have (T08, D17): those of the regions that
 * are in the file. A leftover region's currency is not in the file, so the index does not have it
 * and should not; but a currency that a region in the file also uses still counts.
 */
export function searchCurrencies(
  regions: readonly LiveRegion[],
  orphans: readonly LiveRegion[],
): string[] {
  return [
    ...new Set(
      regions
        .filter((region) => !orphans.includes(region))
        .map((region) => region.currency)
        .filter((currency) => currency !== ""),
    ),
  ];
}

/** What `POST /store/search` with a `min_price_<currency>` facet says about `currency`. */
export function searchFieldOf(currency: string, answer: HttpResult): SearchFieldState {
  return answer.kind === "response"
    ? classifySearchField(`min_price_${currency}`, {
        status: answer.status,
        body: jsonOf(answer),
      })
    : { state: "unknown", detail: "Medusa did not answer" };
}

/** Whether the search index has a price field for every currency that was asked about. */
export function searchIndexCheck(
  entries: readonly { currency: string; state: SearchFieldState }[],
): Check {
  const missing = entries.filter((e) => e.state.state === "missing").map((e) => e.currency);
  const unknown = entries.flatMap((e) =>
    e.state.state === "unknown" ? [`${e.currency}: ${e.state.detail}`] : [],
  );
  if (missing.length > 0) {
    const one = missing.length === 1;
    return {
      ...SEARCH_INDEX,
      level: "warn",
      message: `Medusa has regions in ${missing.join(", ")}, but the search index has no price fields for ${one ? "it" : "them"}, so price filtering and sorting in ${one ? "that currency" : "those currencies"} fail.`,
      fix: "Run `medusa db:migrate` (or `pnpm bootstrap`, which does) and restart the backend: a new currency only reaches the index through a migration (D17, T08).",
    };
  }
  if (entries.length === 0) {
    // "ok" for nothing would vouch for what was never asked.
    return {
      ...SEARCH_INDEX,
      level: "warn",
      message:
        "not checked: Medusa has no region with a currency of the market list, so there is no price field to look for.",
      fix: "Run `pnpm bootstrap`: it seeds the regions from apps/backend/src/config/markets.ts.",
    };
  }
  if (unknown.length > 0) {
    return {
      ...SEARCH_INDEX,
      level: "warn",
      message:
        "could not tell whether the search index has a price field for every region's currency.",
      details: unknown,
    };
  }
  return {
    ...SEARCH_INDEX,
    level: "ok",
    message: `min_price_<currency> exists for ${entries.map((e) => e.currency).join(", ")}.`,
  };
}

// ---------------------------------------------------------------------------------------------
// Meilisearch (T94)

/** Documents per index out of Meilisearch's `GET /stats`, or why they are not there. */
export function readMeilisearchStats(answer: {
  status: number;
  body: unknown;
}): Record<string, number> | string {
  if (answer.status === 401 || answer.status === 403) {
    return `Meilisearch refused MEILISEARCH_API_KEY (HTTP ${answer.status})`;
  }
  if (answer.status !== 200) return `HTTP ${answer.status}`;
  const indexes = (answer.body as { indexes?: unknown } | undefined)?.indexes;
  if (indexes === null || typeof indexes !== "object") return "the answer has no `indexes`";
  return Object.fromEntries(
    Object.entries(indexes as Record<string, { numberOfDocuments?: unknown } | null>).map(
      ([uid, stats]) => [
        uid,
        typeof stats?.numberOfDocuments === "number" ? stats.numberOfDocuments : 0,
      ],
    ),
  );
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Whether each store locale has its own Meilisearch index with documents (ADR 0002's B, T94): the
 * product index is `<MEILISEARCH_INDEX_PREFIX>_product_v<N>__<locale>`, made on a locale's first
 * write. A locale with none still searches, in the default locale's index, so it is a warning. The
 * version looked at is the highest one there: Medusa keeps the previous version after a swap, and
 * during a reindex the newest one may still be filling, so run doctor again after it.
 */
export function meilisearchLocalesCheck(input: {
  host: string;
  prefix: string | undefined;
  /** `GET /store/locales`, or `undefined` when the storefront has no key to ask with. */
  locales: HttpResult | undefined;
  stats: HttpResult;
}): Check {
  const check = (c: Omit<Check, "id" | "title">): Check => ({ ...SEARCH_LOCALES, ...c });

  if (input.stats.kind !== "response") {
    return check({
      level: "warn",
      message: `not checked: Meilisearch at ${input.host} ${describeUnreachable(input.stats)}.`,
      fix: "Start it with `docker compose -f infra/docker-compose.yml up -d meilisearch`.",
    });
  }
  const stats = readMeilisearchStats({ status: input.stats.status, body: jsonOf(input.stats) });
  if (typeof stats === "string") {
    return check({
      level: input.stats.status === 401 || input.stats.status === 403 ? "error" : "warn",
      message: `GET /stats failed: ${stats}.`,
      fix: "MEILISEARCH_API_KEY in apps/backend/.env must be the server's master key: for the local stack, the one in infra/docker-compose.yml and apps/backend/.env.example.",
    });
  }
  if (input.locales === undefined) {
    return check({
      level: "warn",
      message:
        "not checked: the storefront has no publishable key to read the store's locales with.",
      fix: "Run `pnpm bootstrap`.",
    });
  }
  const locales = localesOf(input.locales);
  if (typeof locales === "string") {
    return check({
      level: "warn",
      message: `not checked: the store's locales could not be read (${locales}).`,
    });
  }

  const root = input.prefix ? `${input.prefix}_product` : "product";
  const pattern = new RegExp(`^${escapeRegExp(root)}_v(\\d+)__(.+)$`);
  const found = Object.entries(stats).flatMap(([uid, documents]) => {
    const match = pattern.exec(uid);
    return match ? [{ version: Number(match[1]), locale: match[2]!, documents }] : [];
  });
  if (found.length === 0) {
    return check({
      level: "warn",
      message: `Meilisearch has no product index named ${root}_v<N>__<locale> yet.`,
      fix: "Start the backend (`pnpm dev`): after `medusa db:migrate` it fills the index on its first start.",
    });
  }

  const version = Math.max(...found.map((entry) => entry.version));
  const physical = `${root}_v${version}`;
  const documents = new Map(
    found
      .filter((entry) => entry.version === version)
      .map((entry) => [entry.locale, entry.documents]),
  );
  // Every locale's index holds the whole catalog (the provider makes one only in a seed): the
  // fullest one is the catalog's size.
  const full = Math.max(0, ...documents.values());
  const missing = locales.filter((locale) => !documents.has(locale));
  const short = locales.filter((locale) => documents.has(locale) && documents.get(locale)! < full);
  const rebuild =
    "The backend's `search-locale-indexes` job rebuilds the index within five minutes while it runs; or rebuild it now (`POST /admin/search-indexes/product/reindex`).";
  if (short.length > 0) {
    return check({
      level: "warn",
      message: `${physical} has fewer documents for ${short.join(", ")} than for its fullest locale (${full}), so searches in ${short.length === 1 ? "that locale" : "those locales"} miss products.`,
      details: [
        ...short.map((locale) => `${physical}__${locale}: ${documents.get(locale)} of ${full}`),
        ...missing.map((locale) => `no index ${physical}__${locale}`),
      ],
      fix: rebuild,
    });
  }
  if (missing.length > 0) {
    const one = missing.length === 1;
    return check({
      level: "warn",
      message: `${physical} has no index for ${missing.join(", ")}, so ${one ? "that locale searches" : "those locales search"} the default locale's index, with its texts, until the index is rebuilt.`,
      details: missing.map((locale) => `no index ${physical}__${locale}`),
      fix: rebuild,
    });
  }
  return check({
    level: "ok",
    message: `${physical} has an index with documents for each of the ${locales.length} store locales.`,
  });
}

// ---------------------------------------------------------------------------------------------
// --online: Resend's sender domain (T98, M6 D121)

/** Resend's shared test domain: it sends only to the account's own address and Resend's test ones. */
const RESEND_TEST_DOMAIN = "resend.dev";

/**
 * The domain of a sender as `RESEND_FROM_EMAIL` holds it (`shop@example.com` or
 * `Shop <shop@example.com>`), in lower case, or `undefined` when it holds no address.
 */
export function senderDomain(from: string | undefined): string | undefined {
  const value = (from ?? "").trim();
  const address = /<([^<>]+)>\s*$/.exec(value)?.[1] ?? value;
  const domain = /^[^\s@]+@([^\s@]+\.[^\s@]+)$/.exec(address.trim())?.[1];
  return domain?.toLowerCase();
}

/** The state of `domain` in Resend's `GET /domains`, or why it could not be read. */
export function resendDomainState(
  domain: string,
  answer: HttpResult,
):
  | { kind: "verified" | "not-verified"; status: string }
  | { kind: "missing" }
  | { kind: "restricted" }
  | { kind: "transient"; reason: string }
  | { kind: "unknown"; reason: string } {
  if (answer.kind !== "response")
    return { kind: "transient", reason: `Resend ${describeUnreachable(answer)}` };
  const body = jsonOf(answer) as { name?: unknown; data?: unknown } | undefined;
  // A key with sending access only (Resend's "restricted_api_key") cannot list the domains.
  if (answer.status === 401 && body?.name === "restricted_api_key") return { kind: "restricted" };
  if (answer.status === 429 || answer.status >= 500)
    return { kind: "transient", reason: `Resend answered HTTP ${answer.status}` };
  if (answer.status !== 200)
    return { kind: "unknown", reason: `Resend answered HTTP ${answer.status}` };
  if (!Array.isArray(body?.data))
    return { kind: "transient", reason: "Resend answered HTTP 200 without a domain list" };
  const found = (body.data as { name?: unknown; status?: unknown }[]).find(
    (entry) => typeof entry?.name === "string" && entry.name.toLowerCase() === domain,
  );
  if (found === undefined) return { kind: "missing" };
  const status = typeof found.status === "string" ? found.status : "unknown";
  // `partially_verified`: sending works (only receiving, or a second record, waits).
  return status === "verified" || status === "partially_verified"
    ? { kind: "verified", status }
    : { kind: "not-verified", status };
}

/**
 * `doctor --online`: is `RESEND_FROM_EMAIL`'s domain verified with Resend, so the shop can e-mail its
 * customers (M6 D121)? A warning in development, an error in production (sign-ups need the
 * verification e-mail, GO-LIVE.md step 5): production as `productionStage` says for any of `apps`, so
 * a Vercel preview is not production (PR 135 review, item 6). On staging (M7 D133: `DEPLOY_ENV=staging`
 * or a Vercel preview) Resend's test sender is one of staging's accepted notes, which `--strict`
 * leaves alone: staging may run without a domain of yours. One check per sender and key: `apps` are
 * the apps that send with them (both, when their `.env` files agree). `answer` is Resend's
 * `GET /domains` with the key; doctor asks nothing (`undefined`) only for a sender without an
 * address or at Resend's test domain, which this check settles before it reads the answer.
 */
export function resendDomainCheck(
  apps: readonly AppName[],
  from: string | undefined,
  answer: HttpResult | undefined,
  envs: Readonly<Partial<Record<AppName, Record<string, string | undefined>>>>,
): Check {
  const production = apps.some((app) => productionStage(envs[app] ?? {}).production);
  const staging =
    !production && apps.some((app) => productionStage(envs[app] ?? {}).stage === "staging");
  const notReady = production ? "error" : "warn";
  const check = (c: Omit<Check, "id" | "title">): Check => ({
    id: [RESEND_DOMAIN.id, ...apps].join("-"),
    title: `${RESEND_DOMAIN.title} (${apps.map((app) => `apps/${app}`).join(" and ")})`,
    ...c,
  });
  const domain = senderDomain(from);
  const fix =
    'Add your domain in Resend (Domains), publish its DNS records, and set RESEND_FROM_EMAIL to an address of it (SETUP.md, "E-mails and Resend (T98)").';
  if (domain === undefined)
    return check({
      level: "error",
      message: "RESEND_FROM_EMAIL is not an e-mail address, so Resend refuses every e-mail.",
      fix,
    });
  if (domain === RESEND_TEST_DOMAIN)
    return check({
      level: staging ? "note" : notReady,
      message: `RESEND_FROM_EMAIL is Resend's test sender (@${RESEND_TEST_DOMAIN}): Resend delivers only to the account's own address and its test addresses, so customers get no e-mail.`,
      fix: production
        ? fix
        : staging
          ? `Accepted on staging (M7 D133). Before go-live: ${fix}`
          : `Fine for development. ${fix}`,
    });
  if (answer === undefined)
    throw new Error(`resendDomainCheck: doctor did not ask Resend about ${domain}.`);
  const state = resendDomainState(domain, answer);
  switch (state.kind) {
    case "verified":
      return check({
        level: "ok",
        message: `${domain} is verified with Resend (${state.status}).`,
      });
    case "not-verified":
      return check({
        level: notReady,
        message: `${domain} is in Resend but not verified (${state.status}), so Resend refuses e-mails from it.`,
        fix: "Publish the DNS records Resend shows for the domain and press Verify DNS Records.",
      });
    case "missing":
      return check({
        level: notReady,
        message: `${domain} is not a domain of this Resend account, so Resend refuses e-mails from it.`,
        fix,
      });
    case "restricted":
      return check({
        level: "warn",
        byHand: true,
        message: `not checked: this RESEND_API_KEY can only send, so it cannot list the domains to find ${domain}.`,
        fix: "Look in Resend's Domains page, or run doctor once with a full-access key.",
      });
    case "transient":
      return check({
        level: "warn",
        ...(apps.includes("storefront") && !apps.includes("backend")
          ? { byHand: true as const }
          : {}),
        message: `not checked: ${state.reason}.`,
      });
    default:
      return check({
        level: "warn",
        message: `not checked: ${state.reason}.`,
      });
  }
}

// ---------------------------------------------------------------------------------------------
// Sentry's DSN (T96, M6 D125)

/** Where each app reads its DSN. */
export const SENTRY_DSN_KEYS: readonly { app: AppName; name: string }[] = [
  { app: "backend", name: "SENTRY_DSN" },
  { app: "storefront", name: "NEXT_PUBLIC_SENTRY_DSN" },
];

export type SentryDsn = {
  publicKey: string;
  /** Where the envelopes go: `<scheme>://<host><path>api/<project>/envelope/`. */
  envelopeUrl: string;
  /** Host and project only: what doctor may print (the key is a credential). */
  label: string;
};

/**
 * A Sentry DSN, `https://<public key>@<host>[/<path>]/<project id>`, or `undefined` when `value` is
 * not one (Sentry's SDKs then send nothing, silently).
 */
export function parseSentryDsn(value: string | undefined): SentryDsn | undefined {
  const match =
    /^(https?):\/\/([A-Za-z0-9]+)(?::[A-Za-z0-9]*)?@([^/?#@\s]+)((?:\/[^/?#\s]+)*)\/(\d+)\/?$/.exec(
      (value ?? "").trim(),
    );
  if (match === null) return undefined;
  const [, scheme, publicKey, host, path, project] = match as unknown as string[];
  return {
    publicKey: publicKey!,
    envelopeUrl: `${scheme}://${host}${path}/api/${project}/envelope/`,
    label: `${host}, project ${project}`,
  };
}

/**
 * From the environment alone: each DSN that is set is a DSN (an error otherwise: the app reports
 * nothing, and says nothing about it), and a traces' rate that is set is a number from 0 to 1 (a
 * warning: the apps read anything else as 0, no tracing). Never prints a DSN.
 */
export function sentryDsnChecks(envs: AppEnvs): Check[] {
  const checks: Check[] = [];
  const bad = SENTRY_DSN_KEYS.filter(
    ({ app, name }) => isSet(envs[app], name) && parseSentryDsn(envs[app][name]) === undefined,
  );
  if (bad.length > 0)
    checks.push({
      ...SENTRY_DSN,
      level: "error",
      message: "A Sentry DSN is set but is not a DSN, so that app reports no error at all.",
      details: bad.map(
        ({ app, name }) => `apps/${app}: ${name} is not https://<key>@<host>/<project>`,
      ),
      fix: "Copy the DSN from Sentry (Settings → Projects → your project → Client Keys (DSN)).",
    });
  const rates = (["backend", "storefront"] as const).filter((app) => {
    const value = (envs[app].SENTRY_TRACES_SAMPLE_RATE ?? "").trim();
    const rate = Number(value);
    return value !== "" && !(Number.isFinite(rate) && rate >= 0 && rate <= 1);
  });
  if (rates.length > 0)
    checks.push({
      id: "sentry-traces-rate",
      title: "Sentry traces' sample rate",
      level: "warn",
      message:
        "SENTRY_TRACES_SAMPLE_RATE is not a number from 0 to 1, so it is read as 0: no tracing.",
      details: rates.map((app) => `apps/${app}`),
      fix: "Set a rate such as 0.1, or leave it blank for none.",
    });
  return checks;
}

/** The envelope `doctor --online` posts: a header and no item, which Sentry accepts and stores nothing of. */
export function emptyEnvelope(dsn: string): string {
  return `${JSON.stringify({ dsn: dsn.trim(), sent_at: new Date(0).toISOString() })}\n`;
}

/**
 * `doctor --online`: does Sentry take envelopes with this DSN (T96)? One check per DSN, naming the
 * apps that use it; `answer` is Sentry's answer to `emptyEnvelope` posted to the DSN's envelope URL.
 */
export function sentryEnvelopeCheck(
  apps: readonly AppName[],
  dsn: SentryDsn,
  answer: HttpResult,
): Check {
  const check = (c: Omit<Check, "id" | "title">): Check => ({
    id: [SENTRY_ONLINE.id, ...apps].join("-"),
    title: `${SENTRY_ONLINE.title} (${apps.map((app) => `apps/${app}`).join(" and ")})`,
    ...c,
  });
  if (answer.kind !== "response")
    return check({
      level: "warn",
      message: `not checked: Sentry (${dsn.label}) ${describeUnreachable(answer)}.`,
    });
  if (answer.status >= 200 && answer.status < 300)
    return check({
      level: "ok",
      message: `Sentry (${dsn.label}) accepts envelopes with this DSN.`,
    });
  if ([401, 403, 404].includes(answer.status))
    return check({
      level: "error",
      message: `Sentry (${dsn.label}) refuses this DSN (HTTP ${answer.status}): the key was revoked, or the project is gone, so no error is reported.`,
      fix: "Copy the DSN again from Sentry (Settings → Projects → your project → Client Keys (DSN)).",
    });
  return check({
    level: "warn",
    message: `not checked: Sentry (${dsn.label}) answered HTTP ${answer.status}.`,
  });
}

// ---------------------------------------------------------------------------------------------
// PostHog's keys (T97, M6 D124)

/** Where each app reads its PostHog key and host. */
export const POSTHOG_KEYS: readonly { app: AppName; key: string; host: string }[] = [
  { app: "backend", key: "POSTHOG_EVENTS_API_KEY", host: "POSTHOG_HOST" },
  { app: "storefront", key: "NEXT_PUBLIC_POSTHOG_KEY", host: "NEXT_PUBLIC_POSTHOG_HOST" },
];

/** PostHog's EU ingest host, both apps' default (D124). */
export const POSTHOG_EU = "https://eu.i.posthog.com";

/** A project API key: `phc_` and its characters. A personal key (`phx_`) is a secret. */
export const POSTHOG_PROJECT_KEY = /^phc_[A-Za-z0-9_-]{8,}$/;

/** An app's PostHog host: its own, else the EU's, without a trailing slash. */
export function posthogHost(envs: AppEnvs, app: AppName): string {
  const entry = POSTHOG_KEYS.find((each) => each.app === app)!;
  return (envs[app][entry.host]?.trim() || POSTHOG_EU).replace(/\/+$/, "");
}

/**
 * From the environment alone (never printing a key): each key that is set is a project key (an
 * error otherwise: PostHog drops every event, and a personal key in `NEXT_PUBLIC_POSTHOG_KEY` would
 * be published in the browser's bundle); each host that is set is an http(s) URL; and the two apps
 * send to one project (a warning otherwise: Medusa's order events would not join the visitor's).
 */
export function posthogKeyChecks(envs: AppEnvs): Check[] {
  const checks: Check[] = [];
  const details: string[] = [];
  for (const { app, key, host } of POSTHOG_KEYS) {
    const value = envs[app][key]?.trim() ?? "";
    if (value !== "" && !POSTHOG_PROJECT_KEY.test(value))
      details.push(
        value.startsWith("phx_")
          ? `apps/${app}: ${key} is a personal API key (phx_…), a secret: use the project's key (phc_…)`
          : `apps/${app}: ${key} is not a project API key (phc_…)`,
      );
    const url = envs[app][host]?.trim() ?? "";
    if (url !== "" && !/^https?:\/\/[^/\s]+\/?$/.test(url))
      details.push(`apps/${app}: ${host} is not a host such as ${POSTHOG_EU}`);
  }
  if (details.length > 0)
    checks.push({
      ...POSTHOG_KEY,
      level: "error",
      message:
        "A PostHog key or host is set but is not one, so PostHog gets nothing from that app.",
      details,
      fix: "Copy the project API key from PostHog (Settings → Project → Project API key) and leave the hosts blank for the EU.",
    });
  const keys = POSTHOG_KEYS.map(({ app, key }) => envs[app][key]?.trim() ?? "");
  if (details.length === 0 && keys.every((key) => key !== "") && new Set(keys).size > 1)
    checks.push({
      ...POSTHOG_KEY,
      id: "posthog-projects",
      level: "warn",
      message:
        "The backend and the storefront send to two PostHog projects, so the server's order events do not join the visitor's.",
      fix: "Use the same project API key in POSTHOG_EVENTS_API_KEY and NEXT_PUBLIC_POSTHOG_KEY.",
    });
  return checks;
}

/**
 * `doctor --online`: does PostHog take this key (T97)? One check per key and host, naming the apps
 * that use it; `answer` is PostHog's answer to a feature-flags request (`/flags/?v=2`), which
 * checks the key and records no event: 200 takes it, 401 refuses it.
 */
export function posthogFlagsCheck(
  apps: readonly AppName[],
  host: string,
  answer: HttpResult,
): Check {
  const check = (c: Omit<Check, "id" | "title">): Check => ({
    id: [POSTHOG_ONLINE.id, ...apps].join("-"),
    title: `${POSTHOG_ONLINE.title} (${apps.map((app) => `apps/${app}`).join(" and ")})`,
    ...c,
  });
  const where = new URL(host).host;
  if (answer.kind !== "response")
    return check({
      level: "warn",
      message: `not checked: PostHog (${where}) ${describeUnreachable(answer)}.`,
    });
  if (answer.status >= 200 && answer.status < 300)
    return check({ level: "ok", message: `PostHog (${where}) accepts the project key.` });
  if (answer.status === 401 || answer.status === 403)
    return check({
      level: "error",
      message: `PostHog (${where}) refuses the key (HTTP ${answer.status}): it is not this host's project key, or it was revoked, so no event is recorded.`,
      fix: "Copy the project API key again from PostHog (Settings → Project), and set the host of the project's region (blank for the EU).",
    });
  return check({
    level: "warn",
    message: `not checked: PostHog (${where}) answered HTTP ${answer.status}.`,
  });
}

// ---------------------------------------------------------------------------------------------
// From `medusa exec`

/** How long doctor lets `medusa exec src/scripts/doctor-markets.ts` take. */
export const MEDUSA_RUN_TIMEOUT_MS = 90_000;

/** Why `medusa exec src/scripts/doctor-markets.ts` did not give its result: the run itself, then its log. */
export function explainMedusaRun(result: RunResult): { cause: string; fix: string } {
  if (result.error !== undefined) {
    return {
      cause: `pnpm could not be started (${result.error})`,
      fix: "Check that pnpm is installed and on the PATH (`corepack enable`).",
    };
  }
  if (result.prompt !== undefined) {
    return { cause: `Medusa asked "${result.prompt}"`, fix: "Run `pnpm bootstrap`." };
  }
  if (result.timedOut) {
    return {
      cause: `Medusa did not start within ${MEDUSA_RUN_TIMEOUT_MS / 1000} s`,
      fix: "Check that the database and Redis answer (`pnpm infra:up`).",
    };
  }
  return explainMedusaFailure(result.output, result.code);
}

/** Why `medusa exec src/scripts/doctor-markets.ts` failed, from its log: the known causes, else its last line. */
export function explainMedusaFailure(
  output: string,
  code?: number | null,
): { cause: string; fix: string } {
  const text = output;
  if (/Cannot find module '@shopblok\/medusa-markets/.test(text)) {
    return {
      cause: "the markets plugin is not built",
      fix: "Run `pnpm bootstrap` (it builds `packages/medusa-markets` first), or `pnpm --filter @shopblok/medusa-markets build`.",
    };
  }
  if (/database "[^"]*" does not exist/.test(text)) {
    return {
      cause: "the medusa database does not exist",
      fix: "Run `pnpm bootstrap`.",
    };
  }
  if (/relation "[^"]*" does not exist/.test(text)) {
    return {
      cause: "the medusa database is not migrated (or the markets module's tables are missing)",
      fix: "Run `pnpm bootstrap` (it builds the plugin and runs `medusa db:migrate`).",
    };
  }
  if (/(password authentication failed|ECONNREFUSED|Pg connection failed)/i.test(text)) {
    return {
      cause: "Medusa could not connect to its database or Redis",
      fix: "Check DATABASE_URL and REDIS_URL in apps/backend/.env and that `pnpm infra:up` has run.",
    };
  }
  const last = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("at "))
    .at(-1);
  const exit =
    code === undefined ? "" : code === null ? " (stopped by a signal)" : ` (exit code ${code})`;
  return {
    cause: last ? `Medusa failed: ${last.slice(0, 200)}` : `Medusa failed without a message${exit}`,
    fix: "Run `pnpm --filter @shopblok/backend exec medusa exec ./src/scripts/doctor-markets.ts` to see the full log.",
  };
}
