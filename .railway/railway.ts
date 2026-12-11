// Railway's staging and production environments as code (M7 D132, D135, T114; M9 D172, T131,
// T140, T141). Railway retired `railway.json` (Config as Code), so the deploy configuration lives
// here, in Railway's Infrastructure as Code:
//
//   railway config plan      (reads only: what would change in the linked environment)
//   railway config apply     (after you read the plan; DEPLOY.md / GO-LIVE.md)
//
// The CLI evaluates this file with the `railway` package (the root's devDependency). It describes
// the `staging` and `production` environments only, and refuses any other, so a plan linked to
// another environment by mistake stops before it shows a change. No value of a secret is here:
// every secret is `preserve()`, which keeps what `pnpm staging:secrets [--env=staging|production]`
// or the owner (GO-LIVE.md step 4) set, and the addresses Railway knows are references (`${{…}}`)
// it fills in itself. `scripts/lib/railway-config.test.ts` checks both graphs.
import {
  database,
  defineRailway,
  github,
  group,
  image,
  preserve,
  project,
  service,
  volume,
  type VariableValue,
} from "railway/iac";

/** The environments this file describes; any other is refused (M9 T141, GO-LIVE.md step 0). */
export const ENVIRONMENTS = ["staging", "production"] as const;
export type RailwayEnvironment = (typeof ENVIRONMENTS)[number];

/** Default environment when evaluated without a linked environment name (backwards-compatible). */
export const ENVIRONMENT: RailwayEnvironment = "staging";

/** Which git branch each Railway environment deploys from (`GO-LIVE.md`, step 0). */
export const BRANCH_BY_ENV: Readonly<Record<RailwayEnvironment, string>> = {
  staging: "main",
  production: "production",
};

/** Railway's EU West region (Amsterdam), D132. */
export const REGION = "europe-west4-drams3a";

/** This repository, from which Railway builds Medusa's image on each push. */
export const REPOSITORY = "neno221/shopblok-starter";

/**
 * The files Medusa's image is built from (`.dockerignore`'s list): a push that changes none of
 * them builds nothing. A storefront-only change never redeploys Medusa.
 */
export const WATCH_PATTERNS = [
  "apps/backend/**",
  "packages/config/**",
  "packages/emails/**",
  "packages/fixtures/**",
  "packages/i18n/**",
  "packages/integrations/**",
  "packages/medusa-markets/**",
  "packages/registry/**",
  "packages/ui/**",
  "packages/*/package.json",
  "apps/*/package.json",
  "scripts/*.ts",
  "scripts/lib/**",
  "scripts/package.json",
  "scripts/tsconfig.json",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  ".dockerignore",
  ".npmrc",
  ".nvmrc",
];

/** The files the private `medusa-backup` cron image is built from (M9 T141, GAP-01). */
export const BACKUP_WATCH_PATTERNS = [
  "infra/backup/**",
  "scripts/backup-postgres.ts",
  "scripts/restore-postgres.ts",
  "scripts/lib/postgres-backup.ts",
  "scripts/lib/s3.ts",
  "scripts/lib/no-keys.ts",
];

/** The image's entry point (`apps/backend/docker/shopblok.sh`); Railway's start command replaces it. */
const SHOPBLOK = "/usr/local/bin/shopblok";

/**
 * The variables Medusa's server and worker share. The secrets and the integrations' keys are
 * `preserve()`: `pnpm staging:secrets` (or the owner in production, GO-LIVE.md step 4) sets them
 * in both services, and a plan never shows or changes them.
 *
 * Shared variables set once per Railway environment:
 * - `staging`: `STOREFRONT_URL` (Production storefront origin) and `STOREFRONT_PREVIEW_ORIGINS`
 *   (Medusa CORS `/regex/` pattern for previews);
 * - `production`: `STOREFRONT_URL` (main storefront origin) and `STOREFRONT_ORIGINS` (comma-separated
 *   list of the main domain plus any market domains; no preview regex).
 */
function medusaEnv(
  envName: RailwayEnvironment,
  refs: {
    database: VariableValue;
    redis: VariableValue;
    meilisearchHost: string;
    backendUrl: string;
  },
): Record<string, string | VariableValue> {
  const secret = preserve();
  const storeCors =
    envName === "staging"
      ? "${{shared.STOREFRONT_URL}},${{shared.STOREFRONT_PREVIEW_ORIGINS}}"
      : "${{shared.STOREFRONT_ORIGINS}}";
  const authCors =
    envName === "staging"
      ? `\${{shared.STOREFRONT_URL}},\${{shared.STOREFRONT_PREVIEW_ORIGINS}},${refs.backendUrl}`
      : `\${{shared.STOREFRONT_ORIGINS}},${refs.backendUrl}`;
  return {
    NODE_ENV: "production",
    DEPLOY_ENV: envName,
    PORT: "9000",
    DATABASE_URL: refs.database,
    REDIS_URL: refs.redis,
    // Medusa's caching module on the same Redis (D149, T112).
    MEDUSA_FF_CACHING: "true",
    MEILISEARCH_HOST: refs.meilisearchHost,
    MEDUSA_BACKEND_URL: refs.backendUrl,
    STOREFRONT_URL: "${{shared.STOREFRONT_URL}}",
    STORE_CORS: storeCors,
    ADMIN_CORS: refs.backendUrl,
    AUTH_CORS: authCors,
    PAYLOAD_SERVER_URL: "${{shared.STOREFRONT_URL}}",
    PAYLOAD_USER_COLLECTION: "integrations",
    // D134's secrets, set and sealed by `pnpm staging:secrets [--env=staging|production]`.
    JWT_SECRET: secret,
    COOKIE_SECRET: secret,
    PAYLOAD_API_KEY: secret,
    REVALIDATE_SECRET: secret,
    STOREFRONT_SIGNING_SECRET: secret,
    // M9 T141 (GAP-02): optional previous secrets preserved during zero-downtime rotation windows.
    STOREFRONT_SIGNING_SECRET_PREVIOUS: secret,
    CRON_SECRET: secret,
    AUTH_MFA_ENCRYPTION_KEY: secret,
    MEILISEARCH_API_KEY: secret,
    SHOPBLOK_SECRET_FINGERPRINTS: secret,
    // Integrations' keys (copied on staging by `staging:secrets`; entered by hand on production).
    STRIPE_API_KEY: secret,
    STRIPE_WEBHOOK_SECRET: secret,
    STRIPE_WEBHOOK_SECRET_PREVIOUS: secret,
    RESEND_API_KEY: secret,
    RESEND_FROM_EMAIL: secret,
    POSTHOG_EVENTS_API_KEY: secret,
    POSTHOG_HOST: secret,
    SENTRY_DSN: secret,
    SENTRY_TRACES_SAMPLE_RATE: secret,
    SENTRY_RELEASE: secret,
    S3_ENDPOINT: secret,
    S3_REGION: secret,
    S3_BUCKET: secret,
    S3_PRIVATE_BUCKET: secret,
    S3_ACCESS_KEY_ID: secret,
    S3_SECRET_ACCESS_KEY: secret,
    S3_PUBLIC_URL: secret,
    SENTRY_ENVIRONMENT: envName,
  };
}

/** The build both Medusa services share: one image (D135), built from the repo root. */
const medusaBuild = {
  builder: "DOCKERFILE" as const,
  dockerfilePath: "apps/backend/Dockerfile",
  watchPatterns: WATCH_PATTERNS,
};

export default defineRailway((ctx) => {
  let envName: RailwayEnvironment = ENVIRONMENT;
  if (ctx.environment !== undefined) {
    if (ctx.isEnvironment("staging")) envName = "staging";
    else if (ctx.isEnvironment("production")) envName = "production";
    else
      throw new Error(
        `.railway/railway.ts describes the "${ENVIRONMENTS.join('" and "')}" environments only, not "${ctx.environment}": link staging or production (railway link) and plan again.`,
      );
  }

  const branch = BRANCH_BY_ENV[envName];

  // Medusa's data: private, no public address (D132).
  const medusaDb = database("medusa-postgres", "postgres", {
    // Railway's Postgres with TLS, on the major version the compose stack runs (infra/).
    image:
      "ghcr.io/railwayapp-templates/postgres-ssl:17@sha256:992f69e270cb4131eddb5ff712c3dc1cea2757849252e14cc509d7c1412235f2",
    output: "DATABASE_URL",
    defaultMountPath: "/var/lib/postgresql/data",
    region: REGION,
  });
  const cache = database("redis", "redis", {
    image:
      "railwayapp/redis:8.2@sha256:04c8ba59905a22ac2c526dad211c78af5cf29f93eb9a465fe4ef32869e4605f9",
    output: "REDIS_URL",
    defaultMountPath: "/bitnami",
    region: REGION,
  });
  const searchData = volume("meilisearch-data", { region: REGION, sizeMB: 1024 });
  const search = service("meilisearch", {
    source: image(
      "getmeili/meilisearch:v1.56.2@sha256:9600db22be3fcbf3d506176d3a73dd70a65c5719d9aa1d2837355b75afb8f4fb",
    ),
    volumeMounts: { "/meili_data": searchData },
    replicas: { [REGION]: 1 },
    // M9 T141 (ARCH-03): healthcheck ensures Railway verifies readiness and MEILI_UPGRADE_DB
    // upgrades existing volumes in place on minor/patch bumps.
    healthcheck: "/health",
    healthcheckTimeout: 120,
    deploy: { restartPolicyType: "ON_FAILURE", restartPolicyMaxRetries: 10 },
    env: {
      MEILI_ENV: "production",
      MEILI_NO_ANALYTICS: "true",
      MEILI_UPGRADE_DB: "true",
      // Set and sealed by `pnpm staging:secrets`, with the backend's MEILISEARCH_API_KEY (D134).
      MEILI_MASTER_KEY: preserve(),
    },
  });

  // Payload Postgres lives on Neon (D172 / SEC-09) so every Railway data store stays private.

  const searchHost = "http://${{meilisearch.RAILWAY_PRIVATE_DOMAIN}}:7700";
  const shared = {
    source: github(REPOSITORY, { branch, checkSuites: true }),
    build: medusaBuild,
    replicas: { [REGION]: 1 },
  };

  // The HTTP server: the store API, Medusa Admin, Stripe's webhooks. The predeploy migrates, runs
  // the deployment seed while SEED_ON_DEPLOY=medusa is set, runs `doctor --app=backend --strict --online`,
  // and only then marks the revision for the worker in `schema-gate.mjs`.
  const server = service("medusa", {
    ...shared,
    start: `${SHOPBLOK} start`,
    preDeploy: `${SHOPBLOK} predeploy`,
    healthcheck: "/health",
    healthcheckTimeout: 300,
    deploy: {
      restartPolicyType: "ON_FAILURE",
      restartPolicyMaxRetries: 10,
      preDeployTimeoutSeconds: 900,
      drainingSeconds: 30,
    },
    env: {
      ...medusaEnv(envName, {
        database: medusaDb.env.DATABASE_URL,
        redis: cache.env.REDIS_URL,
        meilisearchHost: searchHost,
        backendUrl: "https://${{RAILWAY_PUBLIC_DOMAIN}}",
      }),
      MEDUSA_WORKER_MODE: "server",
      // First deployment only (D148, 5; DEPLOY.md / GO-LIVE.md): SEED_DEMO exists on staging only.
      SEED_ON_DEPLOY: preserve(),
      ...(envName === "staging" ? { SEED_DEMO: preserve() } : {}),
      SEED_ADMIN_EMAIL: preserve(),
    },
  });

  // The worker: subscribers and scheduled jobs, no public domain and no admin (D132). Built from
  // the same push as the server; its predeploy waits for `schema-gate.mjs`, and `/health` guards
  // each deploy on the private WireGuard port (M9 T141, ARCH-03).
  const worker = service("medusa-worker", {
    ...shared,
    start: `${SHOPBLOK} start`,
    preDeploy: `${SHOPBLOK} predeploy-worker`,
    healthcheck: "/health",
    healthcheckTimeout: 300,
    deploy: {
      restartPolicyType: "ON_FAILURE",
      restartPolicyMaxRetries: 10,
      preDeployTimeoutSeconds: 900,
      drainingSeconds: 60,
    },
    env: {
      ...medusaEnv(envName, {
        database: medusaDb.env.DATABASE_URL,
        redis: cache.env.REDIS_URL,
        meilisearchHost: searchHost,
        // The links in the e-mails the worker sends point at the server's public address.
        backendUrl: "https://${{medusa.RAILWAY_PUBLIC_DOMAIN}}",
      }),
      MEDUSA_WORKER_MODE: "worker",
      DISABLE_MEDUSA_ADMIN: "true",
    },
  });

  // M9 T141 (GAP-01): scheduled daily encrypted `pg_dump` of private `medusa-postgres` to the
  // private R2 bucket (runs inside Railway's WireGuard network at 03:00 UTC on production).
  const backup =
    envName === "production"
      ? service("medusa-backup", {
          source: github(REPOSITORY, { branch, checkSuites: true }),
          build: {
            builder: "DOCKERFILE",
            dockerfilePath: "infra/backup/Dockerfile",
            watchPatterns: BACKUP_WATCH_PATTERNS,
          },
          replicas: { [REGION]: 1 },
          deploy: {
            cronSchedule: "0 3 * * *",
            restartPolicyType: "NEVER",
          },
          env: {
            NODE_ENV: "production",
            DEPLOY_ENV: envName,
            DATABASE_URL: medusaDb.env.DATABASE_URL,
            BACKUP_RETENTION_DAYS: "30",
            BACKUP_S3_ENDPOINT: preserve(),
            BACKUP_S3_REGION: preserve(),
            BACKUP_S3_BUCKET: preserve(),
            BACKUP_S3_ACCESS_KEY_ID: preserve(),
            BACKUP_S3_SECRET_ACCESS_KEY: preserve(),
            BACKUP_ENCRYPTION_KEY: preserve(),
            S3_ENDPOINT: preserve(),
            S3_REGION: preserve(),
            S3_PRIVATE_BUCKET: preserve(),
            S3_ACCESS_KEY_ID: preserve(),
            S3_SECRET_ACCESS_KEY: preserve(),
          },
        })
      : undefined;

  return project(ctx.projectName ?? "shopblok", {
    resources: [
      group("Medusa", [
        server,
        worker,
        medusaDb,
        cache,
        search,
        searchData,
        ...(backup ? [backup] : []),
      ]),
    ],
  });
});
