// M9 T133 (ARCH-07): plain-Node-safe environment types and pure helpers shared by `next.config.ts`,
// `payload.config.ts` (loaded outside Next by the Payload CLI via tsx, D95), `proxy-env.ts`, and
// `"server-only"` `server-env.ts`. Never imports `"server-only"`, `react`/`taint.ts`, or `zod`.

/** The variables the app reads. All optional here; `medusaEnv()` says which ones a caller needs. */
export type RawEnv = {
  NODE_ENV?: string | undefined;
  /** `staging` or `production` on a deployment, unset elsewhere (M7 D133; `deployEnv()`). */
  DEPLOY_ENV?: string | undefined;
  /** Vercel's own: `production`, `preview` or `development` on Vercel, unset elsewhere. */
  VERCEL_ENV?: string | undefined;
  NEXT_PHASE?: string | undefined;
  NEXT_PUBLIC_BASE_URL?: string | undefined;
  NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY?: string | undefined;
  MEDUSA_BACKEND_URL?: string | undefined;
  PAYLOAD_DATABASE_URL?: string | undefined;
  /** Payload integrations API key (M9 T133, SEC-20). */
  PAYLOAD_API_KEY?: string | undefined;
  E2E_TEST_ROUTES?: string | undefined;
  /** Shared secret required on E2E routes whenever VERCEL_ENV or DEPLOY_ENV is set (M9 T130, SEC-07). */
  E2E_ROUTES_SECRET?: string | undefined;
  DESIGN_SYSTEM_ENABLED?: string | undefined;
  REVALIDATE_SECRET?: string | undefined;
  /** Previous revalidation secret accepted during zero-downtime rotation (M9 T141, GAP-02). */
  REVALIDATE_SECRET_PREVIOUS?: string | undefined;
  PAYLOAD_SECRET?: string | undefined;
  PREVIEW_SECRET?: string | undefined;
  CRON_SECRET?: string | undefined;
  STOREFRONT_PRERENDER_PRODUCTS?: string | undefined;
  STOREFRONT_LISTING_PAGE_SIZE?: string | undefined;
  STOREFRONT_BUILD_WORKERS?: string | undefined;
  /** Signs the calls to Medusa's rate-limit route and the visitor's address (M7 D142, T108). */
  STOREFRONT_SIGNING_SECRET?: string | undefined;
  /** Previous signing secret accepted by share-image verification during rotation (M9 T141, GAP-02). */
  STOREFRONT_SIGNING_SECRET_PREVIOUS?: string | undefined;
  /** Written only by `pnpm staging:secrets` (M7 D134, T114): the secrets' fingerprints. */
  SHOPBLOK_SECRET_FINGERPRINTS?: string | undefined;
  /** Staging's first deployment only (M7 D136, T111): the staff account the seed invites. */
  SEED_ADMIN_EMAIL?: string | undefined;
  /** Staging's first deployment only (M7 D136, T111): `payload` seeds Payload during the build. */
  SEED_ON_BUILD?: string | undefined;
  /** The CSP's mode (M7 D138, T106): `enforce` (the default) or `report-only`. */
  CSP_MODE?: string | undefined;
  /**
   * The static policy's header name and value (M7 D138, T106), which `next.config.ts` computes from
   * `CSP_MODE` and the build's keys and writes into the bundles; the proxy reads them
   * (`lib/security/static-csp.ts`). Never set by hand.
   */
  SHOPBLOK_CSP_HEADER?: string | undefined;
  SHOPBLOK_CSP_POLICY?: string | undefined;
  /** The nonce policy's template (M7 D139, T107), written in the same way. Never set by hand. */
  SHOPBLOK_CSP_NONCE_POLICY?: string | undefined;
  /** Turnstile (M7 D143, T108): both or neither. */
  NEXT_PUBLIC_TURNSTILE_SITE_KEY?: string | undefined;
  TURNSTILE_SECRET_KEY?: string | undefined;
  /** R2's private bucket, for Payload's CSV exports and imports (M7 D146, T111). */
  S3_PRIVATE_BUCKET?: string | undefined;
  /** Off-Vercel trusted reverse-proxy single-IP header name, e.g. `cf-connecting-ip` (M9 T133, SEC-05). */
  TRUSTED_PROXY_HEADER?: string | undefined;
  /** Off-Vercel right-anchored trusted proxy hop count into `x-forwarded-for` (M9 T133, SEC-05). */
  TRUSTED_PROXY_HOPS?: string | undefined;
  /** Vercel's own (M7 D136, T114): the shortest Production domain, without a scheme. */
  VERCEL_PROJECT_PRODUCTION_URL?: string | undefined;
  /** Vercel's own: a preview's branch domain (stable across its commits), without a scheme. */
  VERCEL_BRANCH_URL?: string | undefined;
  /** Vercel's own: this deployment's own domain, without a scheme. */
  VERCEL_URL?: string | undefined;
  /** Vercel's own, with "Protection Bypass for Automation" on: lets a request past protection. */
  VERCEL_AUTOMATION_BYPASS_SECRET?: string | undefined;
};

/**
 * Plain-Node live view of `process.env` without `"server-only"` or React tainting, for build/CLI
 * entrypoints (`next.config.ts`, `payload.config.ts`, Payload hooks loaded via tsx) and as the
 * default `source` of the pure helpers below. Server/RSC/route code MUST use `server-env.ts`.
 */
export const rawEnv: RawEnv = {
  get NODE_ENV() {
    return process.env.NODE_ENV;
  },
  get DEPLOY_ENV() {
    return process.env.DEPLOY_ENV;
  },
  get VERCEL_ENV() {
    return process.env.VERCEL_ENV;
  },
  get NEXT_PHASE() {
    return process.env.NEXT_PHASE;
  },
  get NEXT_PUBLIC_BASE_URL() {
    return process.env.NEXT_PUBLIC_BASE_URL;
  },
  get NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY() {
    return process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY;
  },
  get MEDUSA_BACKEND_URL() {
    return process.env.MEDUSA_BACKEND_URL;
  },
  get PAYLOAD_DATABASE_URL() {
    return process.env.PAYLOAD_DATABASE_URL;
  },
  get PAYLOAD_API_KEY() {
    return process.env.PAYLOAD_API_KEY;
  },
  get E2E_TEST_ROUTES() {
    return process.env.E2E_TEST_ROUTES;
  },
  get E2E_ROUTES_SECRET() {
    return process.env.E2E_ROUTES_SECRET;
  },
  get DESIGN_SYSTEM_ENABLED() {
    return process.env.DESIGN_SYSTEM_ENABLED;
  },
  get REVALIDATE_SECRET() {
    return process.env.REVALIDATE_SECRET;
  },
  get REVALIDATE_SECRET_PREVIOUS() {
    return process.env.REVALIDATE_SECRET_PREVIOUS;
  },
  get PAYLOAD_SECRET() {
    return process.env.PAYLOAD_SECRET;
  },
  get PREVIEW_SECRET() {
    return process.env.PREVIEW_SECRET;
  },
  get CRON_SECRET() {
    return process.env.CRON_SECRET;
  },
  get STOREFRONT_PRERENDER_PRODUCTS() {
    return process.env.STOREFRONT_PRERENDER_PRODUCTS;
  },
  get STOREFRONT_LISTING_PAGE_SIZE() {
    return process.env.STOREFRONT_LISTING_PAGE_SIZE;
  },
  get STOREFRONT_BUILD_WORKERS() {
    return process.env.STOREFRONT_BUILD_WORKERS;
  },
  get STOREFRONT_SIGNING_SECRET() {
    return process.env.STOREFRONT_SIGNING_SECRET;
  },
  get STOREFRONT_SIGNING_SECRET_PREVIOUS() {
    return process.env.STOREFRONT_SIGNING_SECRET_PREVIOUS;
  },
  get SHOPBLOK_SECRET_FINGERPRINTS() {
    return process.env.SHOPBLOK_SECRET_FINGERPRINTS;
  },
  get SEED_ADMIN_EMAIL() {
    return process.env.SEED_ADMIN_EMAIL;
  },
  get SEED_ON_BUILD() {
    return process.env.SEED_ON_BUILD;
  },
  get CSP_MODE() {
    return process.env.CSP_MODE;
  },
  get SHOPBLOK_CSP_HEADER() {
    return process.env.SHOPBLOK_CSP_HEADER;
  },
  get SHOPBLOK_CSP_POLICY() {
    return process.env.SHOPBLOK_CSP_POLICY;
  },
  get SHOPBLOK_CSP_NONCE_POLICY() {
    return process.env.SHOPBLOK_CSP_NONCE_POLICY;
  },
  get NEXT_PUBLIC_TURNSTILE_SITE_KEY() {
    return process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  },
  get TURNSTILE_SECRET_KEY() {
    return process.env.TURNSTILE_SECRET_KEY;
  },
  get S3_PRIVATE_BUCKET() {
    return process.env.S3_PRIVATE_BUCKET;
  },
  get TRUSTED_PROXY_HEADER() {
    return process.env.TRUSTED_PROXY_HEADER;
  },
  get TRUSTED_PROXY_HOPS() {
    return process.env.TRUSTED_PROXY_HOPS;
  },
  get VERCEL_PROJECT_PRODUCTION_URL() {
    return process.env.VERCEL_PROJECT_PRODUCTION_URL;
  },
  get VERCEL_BRANCH_URL() {
    return process.env.VERCEL_BRANCH_URL;
  },
  get VERCEL_URL() {
    return process.env.VERCEL_URL;
  },
  get VERCEL_AUTOMATION_BYPASS_SECRET() {
    return process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  },
};

export function isProduction(source: RawEnv = rawEnv): boolean {
  return source.NODE_ENV === "production";
}

/** The two deployments `DEPLOY_ENV` names (M7 D133). */
export type DeployEnv = "staging" | "production";

/** Where Medusa is, and the key that lets a storefront read its Store API. */
export type MedusaEnv = {
  backendUrl: string;
  publishableKey: string;
};

/** Where `pnpm dev` runs the backend (SPEC §5); used outside production only. */
export const DEFAULT_MEDUSA_BACKEND_URL = "http://localhost:9000";

/** Thrown with every problem found, so one start-up shows them all. */
export class EnvError extends Error {
  override name = "EnvError";
}

/**
 * Which deployment this is (M7 D133), or `undefined` for none (development, tests, CI). The order
 * is fixed, and `doctor` (`productionStage`) and the backend (`src/config/deploy-env.ts`) follow
 * the same one:
 *
 * 1. `VERCEL_ENV=preview` is always staging: a `DEPLOY_ENV=production` set for every Vercel
 *    environment by mistake never makes a preview production;
 * 2. then `DEPLOY_ENV`, `staging` or `production`; any other value throws an `EnvError` (a typo
 *    must not open robots or let a live key through), which `doctor` reports first;
 * 3. then the rule before M7: `VERCEL_ENV=production` on Vercel, else `NODE_ENV=production`.
 *
 * Staging runs as Vercel's Production deployment of `main` (D132), so without `DEPLOY_ENV=staging`
 * it would count as production here.
 */
export function deployEnv(source: RawEnv = rawEnv): DeployEnv | undefined {
  const vercelEnv = (source.VERCEL_ENV ?? "").trim();
  if (vercelEnv === "preview") return "staging";
  const named = (source.DEPLOY_ENV ?? "").trim();
  if (named === "staging" || named === "production") return named;
  if (named !== "")
    throw new EnvError(
      `DEPLOY_ENV must be staging or production, or unset outside a deployment (it is "${named}")`,
    );
  if (vercelEnv !== "") return vercelEnv === "production" ? "production" : undefined;
  return isProduction(source) ? "production" : undefined;
}

/**
 * The site's address on a deployment (M7 D136, T114): `NEXT_PUBLIC_BASE_URL` when it is set, and on
 * Vercel without it, the address Vercel gives the deployment: a preview's branch domain
 * (`VERCEL_BRANCH_URL`, which stays the same across a branch's commits, else the deployment's own
 * `VERCEL_URL`), and Production's shortest domain (`VERCEL_PROJECT_PRODUCTION_URL`). `undefined`
 * elsewhere, where `siteOrigin()` falls back to the local one. `next.config.ts` writes the answer
 * into the bundle as `NEXT_PUBLIC_BASE_URL` (the canonical URLs, Payload's `serverURL` and its CSRF
 * list), and `payload migrate` and `payload run` outside Next read it from here.
 *
 * Set `NEXT_PUBLIC_BASE_URL` on Production once the shop has a domain of its own: Vercel's
 * shortest domain may be another one than the shop's.
 */
export function deploymentBaseUrl(source: RawEnv = rawEnv): string | undefined {
  const explicit = (source.NEXT_PUBLIC_BASE_URL ?? "").trim();
  if (explicit !== "") return explicit;
  const vercelEnv = (source.VERCEL_ENV ?? "").trim();
  const host = (value: string | undefined) => {
    const trimmed = (value ?? "")
      .trim()
      .replace(/^https?:\/\//, "")
      .replace(/\/+$/, "");
    return trimmed === "" ? undefined : `https://${trimmed}`;
  };
  if (vercelEnv === "production") return host(source.VERCEL_PROJECT_PRODUCTION_URL);
  if (vercelEnv === "preview") return host(source.VERCEL_BRANCH_URL) ?? host(source.VERCEL_URL);
  return undefined;
}

/**
 * The origins one deployment answers on, beyond `siteOrigin()` (PR 149's review, item 6): on a
 * preview, its own deployment address (`VERCEL_URL`, which Vercel's dashboard links) and its
 * branch's (`VERCEL_BRANCH_URL`), so Payload's CSRF and CORS lists accept the admin opened at
 * either. Empty elsewhere: Production answers on its domain.
 */
export function previewOrigins(source: RawEnv = rawEnv): string[] {
  if ((source.VERCEL_ENV ?? "").trim() !== "preview") return [];
  return [source.VERCEL_URL, source.VERCEL_BRANCH_URL].flatMap((value) => {
    const host = (value ?? "")
      .trim()
      .replace(/^https?:\/\//, "")
      .replace(/\/+$/, "");
    return host === "" ? [] : [`https://${host}`];
  });
}

/**
 * The header that lets the app's own requests to itself past Vercel's Deployment Protection (M7
 * D136): the proxy reads `/next/markets` and `/next/redirects` from its own origin, which a
 * protected preview would otherwise answer with Vercel's login page. Empty without the secret
 * (development, CI, an unprotected deployment). Never sent anywhere but this app's own origin.
 */
export function protectionBypassHeaders(source: RawEnv = rawEnv): Record<string, string> {
  const secret = (source.VERCEL_AUTOMATION_BYPASS_SECRET ?? "").trim();
  return secret === "" ? {} : { "x-vercel-protection-bypass": secret };
}

/**
 * Payload's first-user form (`/admin/create-first-user`) and its endpoint
 * (`/api/users/first-register`) are closed on every deployment (M7 D136, 6): with `DEPLOY_ENV` or
 * `VERCEL_ENV` set, an empty `users` table must not let the first visitor become an admin. The
 * staging seed makes the first admin instead (`src/scripts/seed-staging.ts`).
 */
export function firstUserClosed(source: RawEnv = rawEnv): boolean {
  return (source.DEPLOY_ENV ?? "").trim() !== "" || (source.VERCEL_ENV ?? "").trim() !== "";
}

/**
 * The test-only routes under `/next/e2e` (ADR 0001's checks, plan T17 step 4) answer only when
 * this is exactly `true`. CI's `e2e-smoke` sets it on the server it starts; a deployment never
 * does, and both run a production build, so the gate is read at run time (see `lib/e2e/gate.ts`).
 * Never on a production deployment by name (M0's F6, M7 D133: `DEPLOY_ENV=production` or
 * `VERCEL_ENV=production`, staging's Vercel deployment included, unless it is a preview), whatever
 * `E2E_TEST_ROUTES` says; `doctor` calls that an error. A Vercel preview may open them (T116).
 */
export function e2eRoutesEnabled(source: RawEnv = rawEnv): boolean {
  if (source.E2E_TEST_ROUTES !== "true") return false;
  const vercelEnv = (source.VERCEL_ENV ?? "").trim();
  const named = (source.DEPLOY_ENV ?? "").trim();
  if (vercelEnv === "preview") {
    return named === "" || named === "staging" || named === "production";
  }
  if (vercelEnv !== "" && vercelEnv !== "development") return false;
  // Fails closed (PR 147 review, item 3): a `DEPLOY_ENV` other than `staging` (`production`, or a
  // typo such as `Production`, which `deployEnv()` would refuse) keeps the routes shut. Not
  // `deployEnv()` itself: CI's `next start` has `NODE_ENV=production` and no `DEPLOY_ENV`.
  return named === "" || named === "staging";
}

/**
 * The design-system pages (`/design-system/[locale]/…`, D33) exist in `next dev`, and in a
 * production build only when `DESIGN_SYSTEM_ENABLED` was exactly `true` while `next build` ran.
 * The value is frozen into the bundle by `next.config.ts` (`designSystemBuildFlag`), which makes
 * `process.env.DESIGN_SYSTEM_ENABLED` a constant at build time: the environment of `next start` is
 * never consulted. That matters because a build without the flag prerenders one param per route and
 * renders every other DS path on request (Cache Components allows no `dynamicParams = false`); a
 * runtime read there would let a server started with the flag answer 200 for those paths and 404
 * for the prerendered one. Reading it per request (as `e2eRoutesEnabled` does) would also make
 * every page dynamic under Cache Components. When it is false every DS route calls `notFound()`.
 * On a deployment the pages a build has are also behind Payload's staff login (M7 D148, 4; T111):
 * `designSystemGated` below, checked per request in `proxy.ts`, so the pages stay prerendered.
 */
export function designSystemEnabled(source: RawEnv = rawEnv): boolean {
  return source.NODE_ENV === "development" || source.DESIGN_SYSTEM_ENABLED === "true";
}

/**
 * Whether the design-system pages answer only to a signed-in staff member (M7 D148, 4; T111): on
 * every deployment, as `firstUserClosed` names one (`DEPLOY_ENV` or `VERCEL_ENV` set, whatever
 * their value, so a typo keeps the gate shut), and never in `next dev`. Read at run time by
 * `proxy.ts`, which checks Payload's `payload-token` cookie without Payload
 * (`lib/security/payload-token.ts`) and answers 404 to anyone else. CI's `next start` has neither
 * variable, so its DS checks run without a sign-in; `e2e/ds-gate.spec.ts` starts one with
 * `DEPLOY_ENV=staging`.
 */
export function designSystemGated(source: RawEnv = rawEnv): boolean {
  return source.NODE_ENV !== "development" && firstUserClosed(source);
}

/**
 * What `next.config.ts` writes into the bundle for `process.env.DESIGN_SYSTEM_ENABLED`: `"true"`
 * only for the exact value `true` while `next build` runs, `"false"` otherwise (the variable unset
 * included, so the build never leaves the read to run time).
 */
export function designSystemBuildFlag(source: RawEnv = rawEnv): "true" | "false" {
  return source.DESIGN_SYSTEM_ENABLED === "true" ? "true" : "false";
}
