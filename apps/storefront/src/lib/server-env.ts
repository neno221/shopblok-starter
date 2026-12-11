// M9 T133 (ARCH-07): `"server-only"` environment reader for RSC, Route Handlers, Server Actions,
// and `instrumentation.ts`. Importing this module (or `lib/env.ts`) from a Client Component fails
// the Next.js build immediately. Secrets read through `env` are also tainted via React's taint API.
import "server-only";
import {
  DEFAULT_MEDUSA_BACKEND_URL,
  EnvError,
  deployEnv,
  deploymentBaseUrl,
  designSystemBuildFlag,
  designSystemEnabled,
  designSystemGated,
  e2eRoutesEnabled,
  firstUserClosed,
  isProduction,
  previewOrigins,
  protectionBypassHeaders,
  type DeployEnv,
  type MedusaEnv,
  type RawEnv,
} from "./env-shared";
import { taintSecret } from "./security/taint";

export {
  DEFAULT_MEDUSA_BACKEND_URL,
  EnvError,
  deployEnv,
  deploymentBaseUrl,
  designSystemBuildFlag,
  designSystemEnabled,
  designSystemGated,
  e2eRoutesEnabled,
  firstUserClosed,
  isProduction,
  previewOrigins,
  protectionBypassHeaders,
  type DeployEnv,
  type MedusaEnv,
  type RawEnv,
};

/**
 * Live server-only view of the process environment: each property reads `process.env` literally,
 * and every server secret is passed through `taintSecret` so rendering it into a Client Component
 * throws (`lib/security/taint.ts`).
 */
export const env: RawEnv = {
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
    return taintSecret("PAYLOAD_DATABASE_URL", process.env.PAYLOAD_DATABASE_URL);
  },
  get PAYLOAD_API_KEY() {
    return taintSecret("PAYLOAD_API_KEY", process.env.PAYLOAD_API_KEY);
  },
  get E2E_TEST_ROUTES() {
    return process.env.E2E_TEST_ROUTES;
  },
  get E2E_ROUTES_SECRET() {
    return taintSecret("E2E_ROUTES_SECRET", process.env.E2E_ROUTES_SECRET);
  },
  get DESIGN_SYSTEM_ENABLED() {
    return process.env.DESIGN_SYSTEM_ENABLED;
  },
  get REVALIDATE_SECRET() {
    return taintSecret("REVALIDATE_SECRET", process.env.REVALIDATE_SECRET);
  },
  get REVALIDATE_SECRET_PREVIOUS() {
    return taintSecret("REVALIDATE_SECRET_PREVIOUS", process.env.REVALIDATE_SECRET_PREVIOUS);
  },
  get PAYLOAD_SECRET() {
    return taintSecret("PAYLOAD_SECRET", process.env.PAYLOAD_SECRET);
  },
  get PREVIEW_SECRET() {
    return taintSecret("PREVIEW_SECRET", process.env.PREVIEW_SECRET);
  },
  get CRON_SECRET() {
    return taintSecret("CRON_SECRET", process.env.CRON_SECRET);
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
    return taintSecret("STOREFRONT_SIGNING_SECRET", process.env.STOREFRONT_SIGNING_SECRET);
  },
  get STOREFRONT_SIGNING_SECRET_PREVIOUS() {
    return taintSecret(
      "STOREFRONT_SIGNING_SECRET_PREVIOUS",
      process.env.STOREFRONT_SIGNING_SECRET_PREVIOUS,
    );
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
    return taintSecret("TURNSTILE_SECRET_KEY", process.env.TURNSTILE_SECRET_KEY);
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
    return taintSecret(
      "VERCEL_AUTOMATION_BYPASS_SECRET",
      process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
    );
  },
};

// A blank value in `.env` (`KEY=`) is "not set".
const blankIsUnset = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

/**
 * The Medusa settings, checked. The backend URL defaults to the local one outside production and is
 * required in production, where a missing value would otherwise send the shop to a localhost.
 */
export async function medusaEnv(source: RawEnv = env): Promise<MedusaEnv> {
  const { z } = await import("zod");
  const schema = z.object({
    MEDUSA_BACKEND_URL: z.preprocess(
      blankIsUnset,
      z
        .url({
          protocol: /^https?$/,
          error: "must be an http(s) URL such as http://localhost:9000",
        })
        .optional(),
    ),
    NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY: z.preprocess(
      blankIsUnset,
      z
        .string({
          error:
            "is empty. Run `pnpm bootstrap`, or copy the key that apps/backend/src/scripts/print-publishable-key.ts prints",
        })
        .trim()
        .startsWith("pk_", {
          error: "must be the publishable key's token (pk_…), not its id (apk_…)",
        }),
    ),
  });
  const parsed = schema.safeParse({
    MEDUSA_BACKEND_URL: source.MEDUSA_BACKEND_URL,
    NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY: source.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY,
  });
  const problems = parsed.success
    ? []
    : parsed.error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`);
  const url = parsed.success ? parsed.data.MEDUSA_BACKEND_URL : undefined;
  if (parsed.success && url === undefined && isProduction(source)) {
    problems.push("MEDUSA_BACKEND_URL is required in production (https://api.example.com)");
  }
  if (!parsed.success || problems.length > 0) {
    throw new EnvError(`Medusa is not configured:\n- ${problems.join("\n- ")}`);
  }
  return {
    backendUrl: url ?? DEFAULT_MEDUSA_BACKEND_URL,
    publishableKey: parsed.data.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY,
  };
}
